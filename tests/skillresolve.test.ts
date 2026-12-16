// Resolve skills' plan as worked examples on the rows' facts alone (src/skillresolve.ts), plus end-to-end mixed synthetic tool
// homes on disk (src/skillresolve.ts + src/skilltakeover.ts): which skills are offered and why not, the newest copy picked only
// where it is told and loads everywhere another does, the presets, what the preview says, the plan it builds, the snapshot Apply
// checks each skill against, and full Apply + exact Undo restoration (including adopt, exclusions, post-preview edits, and
// regressions). Single-copy Take over internals live in tests/skilltakeover.test.ts.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, readlink, symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { newItem, type LibraryItem } from '../src/library.ts';
import { canTakeSharedFor, eligibleLinksFor, initialDraft, isPresetActive, previewResolution, resolvableSkills, sameSnapshot, snapshotOf, withPreset } from '../src/skillresolve.ts';
import { applySkills, skillsView } from '../src/skills.ts';
import { resolveSkills, undoResolution } from '../src/skilltakeover.ts';
import type { HarnessId, HomeView, LibraryFacts, SkillWay, ToolCopy } from '../src/types.ts';
import { lockPath, lockSkip } from './fslock.ts';
import { bytes, folderOf, inTool, itemOf, pass, put, remove, roots, sandbox, skillText, turnOn, type Box, type Tool } from './skillclicks.ts';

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

test('Presets: Manage linked skills and Manage shared skills turn on every one that can be picked, and off again; a link that leads to a shared copy picked goes with it; Skip all leaves everything', () => {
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

test('Add all to managed fills a skipped draft once, keeps choices, and leaves unresolved or incompatible copies for the person', () => {
  const different = { copies: { 'claude-cli': copy('a'), 'codex-cli': copy('b') }, takeInAnswers: differ('a') };
  const blocked = { 'claude-cli': [{ tool: 'codex-cli' as const, reason: 'no description' }] };
  const uniform = { way: { 'claude-cli': link('a') }, takeInAnswers: same('claude-cli', 'a') };
  const both = { 'claude-cli': link('s'), 'pi-cli': shared('s', { links: [{ tool: 'claude-cli', path: '/h/.claude/skills/x', linkTo: '../../.agents/skills/x' }] }) };
  const view = home([
    fact('newer', different), fact('picked', different), fact('linked', uniform), fact('both', { on: true, way: both }),
    fact('tie', { ...different, takeInAnswers: differ(), way: both }), fact('blocked', { ...different, choiceAllBlocks: blocked }),
    fact('incompatible', { ...uniform, choiceAllBlocks: blocked }),
  ], { both: item('both', 'old') });
  const skills = resolvableSkills(view), draft = withPreset(skills, initialDraft(skills), 'skip-all');
  draft.picked!.copy = { tool: 'codex-cli', hash: 'b' };
  draft.both!.takeLinks = ['claude-cli'];
  draft.both!.adopt = 'claude-cli';
  const all = withPreset(skills, draft, 'all');
  assert.deepEqual(withPreset(skills, all, 'all'), all);
  assert.deepEqual(previewResolution(skills, all, view).plan.map(p => [p.key, p.takeIn?.hash, p.takeOver?.map(step => step.kind), p.adopt]), [
    ['newer', 'a', undefined, undefined], ['picked', 'b', undefined, undefined], ['linked', 'a', ['link'], undefined], ['both', undefined, ['shared'], 'pi-cli'],
  ]);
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

// ---------- Real disk: mixed synthetic tool home, Apply + exact Undo, and regressions ----------

const posixOnly = process.platform === 'win32' && 'links and modes as POSIX keeps them';
type DiskEntry = { is: 'dir' | 'file' | 'link'; mode?: number; text?: string; to?: string; at?: number };
async function treeSnapshot(root: string, found: Record<string, DiskEntry> = {}, prefix = ''): Promise<Record<string, DiskEntry>> {
  for (const entry of (await readdir(root, { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(root, entry.name), info = await lstat(path), name = `${prefix}${entry.name}`;
    if (info.isSymbolicLink()) found[name] = { is: 'link', to: await readlink(path) };
    else if (info.isDirectory()) { found[name] = { is: 'dir', mode: info.mode & 0o777, at: info.mtimeMs }; await treeSnapshot(path, found, `${name}/`); }
    else found[name] = { is: 'file', mode: info.mode & 0o777, text: await readFile(path, 'utf8'), at: info.mtimeMs };
  }
  return found;
}
const allRoots = { ...roots, 'antigravity-cli': '.gemini/config/skills' } as Record<HarnessId, string>;
const diskHome = async (box: Box) => Object.fromEntries(await Promise.all(
  [...box.tools.map(tool => allRoots[tool]), '.agents/skills'].map(async rel => [rel, await treeSnapshot(join(box.home, rel))] as const)));
const realHomeOf = async (box: Box): Promise<HomeView> => {
  const view = await skillsView(box.context, box.tools);
  return { skills: view, sync: { managed: view.tools, writes: {} } } as unknown as HomeView;
};
const stamp = async (dir: string, when: Date, files: string[] = ['SKILL.md']) => {
  for (const rel of files) await utimes(join(dir, rel), when, when);
  await utimes(dir, when, when);
};

test('Mixed synthetic tool home: shared-newer copy, 3-step adopt (shared + link + make current), skipped skill, and post-preview edits; Undo restores every byte, mode, link and time, and a post-Apply edit blocks all 3 steps together', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli']);
  box.tools.push('antigravity-cli');
  await mkdir(join(box.home, allRoots['antigravity-cli']), { recursive: true });
  try {
    const jan1 = new Date(Date.UTC(2026, 0, 1, 2, 3, 4)), jan3 = new Date(Date.UTC(2026, 0, 3, 2, 3, 4)), jan5 = new Date(Date.UTC(2026, 0, 5, 2, 3, 4));
    // 1) Found skill where shared copy in ~/.agents/skills is NEWER than Claude Code's own older copy (takeIn from shared + takeOver shared).
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Claude older.', 'shared-wins') }, [], 'shared-wins');
    await stamp(folderOf(box, 'claude-cli', 'shared-wins'), jan1);
    const sharedWins = join(box.home, '.agents/skills/shared-wins');
    await mkdir(join(sharedWins, 'scripts'), { recursive: true });
    await writeFile(join(sharedWins, 'SKILL.md'), skillText('Shared newer.', 'shared-wins'));
    await writeFile(join(sharedWins, 'scripts/run.sh'), '#!/bin/sh\necho ok\n', { mode: 0o755 });
    await writeFile(join(sharedWins, '.DS_Store'), 'finder');
    await stamp(sharedWins, jan5, ['scripts/run.sh', 'scripts', 'SKILL.md', '.DS_Store']);

    // 2) On-library skill with a differing newer shared folder (read by Copilot/Codex/Pi) AND an external Claude link -> takeShared + takeLinks + adopt: 'shared'.
    const adoptedShared = join(box.home, '.agents/skills/adopted');
    await mkdir(join(adoptedShared, 'bin'), { recursive: true });
    await writeFile(join(adoptedShared, 'SKILL.md'), skillText('Adopted shared body.', 'adopted'));
    await writeFile(join(adoptedShared, 'bin/tool.sh'), '#!/bin/sh\necho adopted\n', { mode: 0o755 });
    await writeFile(join(adoptedShared, '.DS_Store'), 'mac');
    await stamp(adoptedShared, jan5, ['bin/tool.sh', 'bin', 'SKILL.md', '.DS_Store']);
    const extAdopted = join(box.home, 'ext/adopted');
    await mkdir(extAdopted, { recursive: true });
    await writeFile(join(extAdopted, 'SKILL.md'), skillText('Claude link body.', 'adopted'));
    await stamp(extAdopted, jan3);
    await symlink(extAdopted, folderOf(box, 'claude-cli', 'adopted'));
    const agAdopted = join(box.home, allRoots['antigravity-cli'], 'adopted');
    await mkdir(agAdopted, { recursive: true });
    await writeFile(join(agAdopted, 'SKILL.md'), skillText('Library original body.', 'adopted'));
    await stamp(agAdopted, jan1);
    const agAdoptedHash = (await skillsView(box.context, box.tools)).items.find(i => i.key === 'adopted')!.copies['antigravity-cli']!.hash;
    await applySkills(box.context, box.tools, [{ key: 'adopted', on: true, except: [], seenOn: false, use: 'antigravity-cli', useHash: agAdoptedHash }]);

    // 3) Differing skill explicitly excluded (skipped) by the user.
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Skip Claude.', 'excluded') }, [], 'excluded');
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Skip Codex.', 'excluded') }, [], 'excluded');
    await stamp(folderOf(box, 'claude-cli', 'excluded'), jan5);
    await stamp(folderOf(box, 'codex-cli', 'excluded'), jan1);

    // 4) Differing skill where a new copy appears in an empty tool after preview -> Apply leaves it alone as 'changed'.
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Arrive Claude.', 'arrived') }, [], 'arrived');
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Arrive Codex.', 'arrived') }, [], 'arrived');
    await stamp(folderOf(box, 'claude-cli', 'arrived'), jan5);
    await stamp(folderOf(box, 'codex-cli', 'arrived'), jan1);

    const before = await diskHome(box);
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    assert.deepEqual(skills.map(s => s.key), ['adopted', 'arrived', 'excluded', 'shared-wins']);
    const draft = withPreset(skills, initialDraft(skills), 'all');
    draft.adopted = { ...draft.adopted!, adopt: 'shared' };
    draft.excluded = { copy: 'skip', takeShared: false, takeLinks: [] };
    const preview = previewResolution(skills, draft, view);
    assert.deepEqual(preview.plan.map(p => [p.key, !!p.takeIn, p.takeOver?.map(t => t.kind), p.adopt]), [
      ['adopted', false, ['shared', 'link'], 'copilot-cli'],
      ['arrived', true, undefined, undefined],
      ['shared-wins', true, ['shared'], undefined],
    ]);
    assert.equal(preview.skipped, 1, 'excluded skill counted as skipped');

    // Post-preview arrival in previously empty Copilot CLI invalidates only `arrived`.
    await put(box, 'copilot-cli', { 'SKILL.md': skillText('Late arrival.', 'arrived') }, [], 'arrived');
    const lateArrival = await bytes(folderOf(box, 'copilot-cli', 'arrived'));
    const done = await resolveSkills(box.context, box.tools, preview.plan);
    assert.deepEqual(done.items.map(i => [i.key, i.status, i.made.length]), [
      ['adopted', 'done', 3],
      ['arrived', 'changed', 0],
      ['shared-wins', 'done', 2],
    ]);
    assert.deepEqual(await bytes(folderOf(box, 'copilot-cli', 'arrived')), lateArrival, 'late arrival untouched by Apply');
    // Adopted content reaches Claude, Copilot, Codex, Pi, Antigravity (OpenCode reads Claude's copy); external target untouched; shared folders moved away.
    for (const tool of ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'antigravity-cli'] as const) {
      assert.equal(await readFile(join(box.home, allRoots[tool], 'adopted/SKILL.md'), 'utf8'), skillText('Adopted shared body.', 'adopted'), tool);
      assert.equal(await readFile(join(box.home, allRoots[tool], 'shared-wins/SKILL.md'), 'utf8'), skillText('Shared newer.', 'shared-wins'), tool);
    }
    assert.deepEqual(await readdir(join(box.home, '.agents/skills')), [], 'both shared folders moved into keeping');
    assert.equal(await readFile(join(extAdopted, 'SKILL.md'), 'utf8'), skillText('Claude link body.', 'adopted'), 'external link target untouched');
    assert.equal(await readFile(join(folderOf(box, 'codex-cli', 'excluded'), 'SKILL.md'), 'utf8'), skillText('Skip Codex.', 'excluded'), 'excluded skill untouched');

    // Full Undo restores every byte, mode, symlink and mtime across tools and ~/.agents/skills; a pass after Undo changes nothing.
    const undone = await undoResolution(box.context, box.tools, done.items.filter(i => i.made.length));
    assert.deepEqual([undone.skipped, undone.undone.length], [[], 5]);
    assert.equal((await pass(box)).writes, 0);
    assert.deepEqual(await bytes(folderOf(box, 'copilot-cli', 'arrived')), lateArrival, 'late arrival survived Undo byte for byte');
    const afterUndo = await diskHome(box);
    delete afterUndo[allRoots['copilot-cli']]!['arrived'];
    delete afterUndo[allRoots['copilot-cli']]!['arrived/SKILL.md'];
    assert.deepEqual(afterUndo['.agents/skills'], before['.agents/skills'], 'shared folders restored with modes, .DS_Store and mtimes');
    assert.deepEqual(afterUndo[allRoots['claude-cli']]!['adopted'], before[allRoots['claude-cli']]!['adopted'], 'Claude symlink restored exactly');
    assert.equal(afterUndo[allRoots['antigravity-cli']]!['adopted/SKILL.md']?.text, skillText('Library original body.', 'adopted'));
    assert.equal(afterUndo[allRoots['claude-cli']]!['shared-wins/SKILL.md']?.text, skillText('Claude older.', 'shared-wins'));
    assert.ok(Math.abs(afterUndo[allRoots['claude-cli']]!['shared-wins/SKILL.md']!.at! - jan1.getTime()) <= 2, 'Claude older copy keeps its Jan 1 mtime');
    assert.equal(await itemOf(box, 'shared-wins').then(i => !!i?.deleted), true);

    // Re-apply `adopted`, then hand-edit Antigravity's copy and sync: Undo refuses all 3 steps together (never half-undoing takeOver beneath a changed version).
    const view2 = await realHomeOf(box), adoptedOnly = resolvableSkills(view2).filter(s => s.key === 'adopted');
    const draft2 = withPreset(adoptedOnly, withPreset(adoptedOnly, initialDraft(adoptedOnly), 'links'), 'shared');
    draft2.adopted = { ...draft2.adopted!, adopt: 'shared' };
    const applied2 = await resolveSkills(box.context, box.tools, previewResolution(adoptedOnly, draft2, view2).plan);
    assert.deepEqual(applied2.items.map(i => [i.status, i.made.length]), [['done', 3]]);
    await writeFile(join(agAdopted, 'SKILL.md'), skillText('Edited after adopt.', 'adopted'));
    await pass(box);
    const refused = await undoResolution(box.context, box.tools, applied2.items);
    assert.deepEqual([refused.undone, refused.skipped.length], [[], 3]);
    assert.match(refused.skipped[0]!.reason, /changed since/);
    assert.match(refused.skipped[1]!.reason, /waits for its later step to be undone first/);
    assert.match(refused.skipped[2]!.reason, /waits for its later step to be undone first/);
    assert.equal(await readFile(join(folderOf(box, 'codex-cli', 'adopted'), 'SKILL.md'), 'utf8'), skillText('Edited after adopt.', 'adopted'));
  } finally { await box.cleanup(); }
});

test('Undo of Resolve skills succeeds when a second tool also held the winning copy with .git inside: give-back leaves it untouched and restores the older copy', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Newer winning.', 'repo-skill') }, [], 'repo-skill');
    await put(box, 'copilot-cli', { 'SKILL.md': skillText('Newer winning.', 'repo-skill'), '.git/HEAD': 'ref: refs/heads/main\n' }, [], 'repo-skill');
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Older losing.', 'repo-skill') }, [], 'repo-skill');
    await stamp(folderOf(box, 'claude-cli', 'repo-skill'), recent);
    await stamp(folderOf(box, 'copilot-cli', 'repo-skill'), recent);
    await stamp(folderOf(box, 'codex-cli', 'repo-skill'), old);
    const copilotBefore = await bytes(folderOf(box, 'copilot-cli', 'repo-skill'));
    const codexBefore = await treeSnapshot(folderOf(box, 'codex-cli', 'repo-skill'));
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, initialDraft(skills), view).plan);
    assert.deepEqual(done.items.map(i => [i.key, i.status]), [['repo-skill', 'done']]);
    assert.deepEqual(await bytes(folderOf(box, 'copilot-cli', 'repo-skill')), copilotBefore, '.git in co-winner untouched by Apply');
    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([undone.skipped, undone.undone.length], [[], done.made.length]);
    assert.deepEqual(await bytes(folderOf(box, 'copilot-cli', 'repo-skill')), copilotBefore, '.git in co-winner preserved by Undo');
    assert.deepEqual(await treeSnapshot(folderOf(box, 'codex-cli', 'repo-skill')), codexBefore, 'Codex older copy and mtime restored');
  } finally { await box.cleanup(); }
});

test('Resolve skills and its Undo ignore a kept-out tool’s own copy holding .git during shared take-over and adopt', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  box.tools.push('antigravity-cli');
  await mkdir(join(box.home, allRoots['antigravity-cli']), { recursive: true });
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    const sharedDir = join(box.home, '.agents/skills/adopted');
    await mkdir(sharedDir, { recursive: true });
    await writeFile(join(sharedDir, 'SKILL.md'), skillText('Shared newer.', 'adopted'));
    await stamp(sharedDir, recent);
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Library older.', 'adopted') }, [], 'adopted');
    await stamp(folderOf(box, 'claude-cli', 'adopted'), old);
    const hash = (await skillsView(box.context, box.tools)).items.find(i => i.key === 'adopted')!.copies['claude-cli']!.hash;
    await applySkills(box.context, box.tools, [{ key: 'adopted', on: true, except: ['antigravity-cli'], seenOn: false, use: 'claude-cli', useHash: hash }]);
    // Antigravity is kept out (`except`) and holds its own personal copy with .git.
    const agDir = join(box.home, allRoots['antigravity-cli'], 'adopted');
    await mkdir(join(agDir, '.git'), { recursive: true });
    await writeFile(join(agDir, 'SKILL.md'), skillText('Antigravity personal.', 'adopted'));
    await writeFile(join(agDir, '.git/HEAD'), 'ref: refs/heads/main\n');
    const agBefore = await bytes(agDir);
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    const draft = withPreset(skills, initialDraft(skills), 'shared');
    draft.adopted = { ...draft.adopted!, adopt: 'shared' };
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, draft, view).plan);
    assert.deepEqual(done.items.map(i => [i.key, i.status, i.made.length]), [['adopted', 'done', 2]]);
    assert.deepEqual(await bytes(agDir), agBefore, 'kept-out tool untouched by Apply');
    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([undone.skipped, undone.undone.length], [[], 2]);
    assert.deepEqual(await bytes(agDir), agBefore, 'kept-out tool untouched by Undo');
    assert.equal(await readFile(join(folderOf(box, 'claude-cli', 'adopted'), 'SKILL.md'), 'utf8'), skillText('Library older.', 'adopted'));
    assert.equal(await readFile(join(sharedDir, 'SKILL.md'), 'utf8'), skillText('Shared newer.', 'adopted'));
  } finally { await box.cleanup(); }
});

test('Resolve skills reports partial when a co-reader of a shared folder is held during take-over instead of silently reporting done', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  try {
    await mkdir(join(box.home, '.agents/skills/shared'), { recursive: true });
    await writeFile(join(box.home, '.agents/skills/shared/SKILL.md'), skillText('Shared copy.', 'shared'));
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    const plan = previewResolution(skills, withPreset(skills, initialDraft(skills), 'shared'), view).plan;
    // During takeOver's closing pass, Codex's skills folder gains a colliding folder with .git right before rename into Codex.
    let writes = 0;
    box.context.fault = step => {
      if (step === 'before-rename' && ++writes === 3) {
        mkdirSync(join(folderOf(box, 'codex-cli', 'shared'), '.git'), { recursive: true });
        writeFileSync(join(folderOf(box, 'codex-cli', 'shared'), 'SKILL.md'), skillText('Arrived in Codex.', 'shared'));
      }
    };
    const done = await resolveSkills(box.context, box.tools, plan);
    box.context.fault = undefined;
    assert.equal(done.items[0]!.status, 'partial', 'co-reader held write must surface as partial, never done');
    assert.match(done.items[0]!.message, /Codex:/);
  } finally { await box.cleanup(); }
});

test('Found skill with differing loadable/unloadable copies: a valid newer shared copy is still offered over an older broken copy, and choosing an unloadable copy blocks taking over a link for a tool that cannot load it', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli', 'pi-cli']);
  box.tools.push('antigravity-cli');
  await mkdir(join(box.home, allRoots['antigravity-cli']), { recursive: true });
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), mid = new Date(Date.UTC(2026, 0, 3)), recent = new Date(Date.UTC(2026, 0, 5));
    // Case A: older Claude copy lacks description; newer ~/.agents/skills copy is valid in every tool.
    await put(box, 'claude-cli', { 'SKILL.md': '---\nname: recoverable\ndescription: ""\n---\n\nOld broken.\n' }, [], 'recoverable');
    await stamp(folderOf(box, 'claude-cli', 'recoverable'), old);
    const sharedRec = join(box.home, '.agents/skills/recoverable');
    await mkdir(sharedRec, { recursive: true });
    await writeFile(join(sharedRec, 'SKILL.md'), skillText('Valid shared.', 'recoverable'));
    await stamp(sharedRec, recent);

    // Case B: valid Codex copy, unloadable Antigravity copy (no description), and valid Pi symlink.
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Valid Codex.', 'blocked-link') }, [], 'blocked-link');
    await stamp(folderOf(box, 'codex-cli', 'blocked-link'), old);
    const agDir = join(box.home, allRoots['antigravity-cli'], 'blocked-link');
    await mkdir(agDir, { recursive: true });
    await writeFile(join(agDir, 'SKILL.md'), '---\nname: blocked-link\ndescription: ""\n---\n\nNo desc.\n');
    await stamp(agDir, recent);
    const extBlocked = join(box.home, 'ext/blocked-link');
    await mkdir(extBlocked, { recursive: true });
    await writeFile(join(extBlocked, 'SKILL.md'), skillText('Valid Pi link.', 'blocked-link'));
    await stamp(extBlocked, mid);
    await symlink(extBlocked, folderOf(box, 'pi-cli', 'blocked-link'));

    const view = await realHomeOf(box), skills = resolvableSkills(view);
    const rec = skills.find(s => s.key === 'recoverable')!;
    const blk = skills.find(s => s.key === 'blocked-link')!;
    // Case A: valid shared copy is newest and eligible for Take over, while switching to Claude's broken copy makes Take over ineligible.
    assert.ok(rec.shared && rec.newest && rec.newest.hash === rec.shared.hash, 'valid newer shared copy offered for Take over');
    const recDraft = initialDraft([rec]);
    assert.equal(canTakeSharedFor(rec, recDraft.recoverable!), true);
    const brokenClaude = rec.groups.find(g => g.tool === 'claude-cli')!;
    assert.equal(canTakeSharedFor(rec, { copy: { tool: 'claude-cli', hash: brokenClaude.hash }, takeShared: false, takeLinks: [] }), false);
    const recDone = await resolveSkills(box.context, box.tools, previewResolution([rec], withPreset([rec], recDraft, 'shared'), view).plan);
    assert.deepEqual(recDone.items.map(i => [i.status, i.made.length]), [['done', 2]]);
    const recUndone = await undoResolution(box.context, box.tools, recDone.items);
    assert.deepEqual([recUndone.skipped, recUndone.undone.length], [[], 2]);

    // Case B: choosing Antigravity's unloadable copy excludes Pi's link in planner, and a forced plan is refused before touching disk.
    const agGroup = blk.groups.find(g => g.tool === 'antigravity-cli')!;
    const badChoice = { copy: { tool: 'antigravity-cli' as const, hash: agGroup.hash }, takeShared: false, takeLinks: ['pi-cli' as const] };
    assert.deepEqual(eligibleLinksFor(blk, badChoice), []);
    assert.deepEqual(previewResolution([blk], { 'blocked-link': badChoice }, view).plan.map(p => p.takeOver), [undefined]);
    const forced = await resolveSkills(box.context, box.tools, [{
      key: 'blocked-link', name: 'blocked-link', expected: blk.expected,
      takeIn: { tool: 'antigravity-cli', hash: agGroup.hash },
      takeOver: [{ tool: 'pi-cli', kind: 'link', path: blk.links[0]!.path, hash: blk.links[0]!.hash, linkTo: blk.links[0]!.linkTo }],
    }]);
    assert.deepEqual(forced.items.map(i => [i.status, i.made]), [['failed', []]], 'refused before Step 1 mutates disk');
    assert.equal(await itemOf(box, 'blocked-link'), undefined, 'nothing added to library');
    assert.equal((await lstat(folderOf(box, 'pi-cli', 'blocked-link'))).isSymbolicLink(), true, 'Pi link untouched');
  } finally { await box.cleanup(); }
});

test('Undo of an adopted version preflights planned removals beside a new shared namesake: .git inside Codex’s applied copy refuses before changing the current version or earlier tools', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    const sharedDir = join(box.home, '.agents/skills/adopted');
    await mkdir(sharedDir, { recursive: true });
    await writeFile(join(sharedDir, 'SKILL.md'), skillText('Shared adopted.', 'adopted'));
    await stamp(sharedDir, recent);
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Original lib.', 'adopted') }, [], 'adopted');
    await stamp(folderOf(box, 'claude-cli', 'adopted'), old);
    const origHash = (await skillsView(box.context, box.tools)).items.find(i => i.key === 'adopted')!.copies['claude-cli']!.hash;
    await applySkills(box.context, box.tools, [{ key: 'adopted', on: true, except: [], seenOn: false, use: 'claude-cli', useHash: origHash }]);
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    const draft = withPreset(skills, initialDraft(skills), 'shared');
    draft.adopted = { ...draft.adopted!, adopt: 'shared' };
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, draft, view).plan);
    assert.deepEqual(done.items.map(i => [i.status, i.made.length]), [['done', 2]]);

    // A new shared namesake arrives and Codex's applied copy gains .git -> library.ts decide() schedules Codex for removal.
    await mkdir(sharedDir, { recursive: true });
    await writeFile(join(sharedDir, 'SKILL.md'), skillText('New shared namesake.', 'adopted'));
    await mkdir(join(folderOf(box, 'codex-cli', 'adopted'), '.git'), { recursive: true });
    await writeFile(join(folderOf(box, 'codex-cli', 'adopted'), '.git/HEAD'), 'ref: refs/heads/main\n');
    const hashBefore = (await itemOf(box, 'adopted'))!.hash;
    const claudeBefore = await bytes(folderOf(box, 'claude-cli', 'adopted'));
    const codexBefore = await bytes(folderOf(box, 'codex-cli', 'adopted'));

    const refused = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([refused.undone, refused.skipped.length], [[], 2]);
    assert.match(refused.skipped[0]!.reason, /Codex’s copy holds \.git, which Undo would take with it/);
    assert.equal((await itemOf(box, 'adopted'))!.hash, hashBefore, 'current version unchanged before refusal');
    assert.deepEqual(await bytes(folderOf(box, 'claude-cli', 'adopted')), claudeBefore, 'earlier tool untouched before refusal');
    assert.deepEqual(await bytes(folderOf(box, 'codex-cli', 'adopted')), codexBefore, 'Codex .git copy untouched');
  } finally { await box.cleanup(); }
});

test('Manually choosing a no-YAML Claude copy does not reject for a differing .git copy in incompatible Codex: Apply and Undo both leave Codex untouched', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  box.tools.push('antigravity-cli');
  await mkdir(join(box.home, allRoots['antigravity-cli']), { recursive: true });
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    await put(box, 'claude-cli', { 'SKILL.md': '# Plain markdown skill\nNo frontmatter.\n' }, [], 'no-yaml');
    await stamp(folderOf(box, 'claude-cli', 'no-yaml'), recent);
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Codex valid with git.', 'no-yaml'), '.git/HEAD': 'ref: refs/heads/main\n' }, [], 'no-yaml');
    await stamp(folderOf(box, 'codex-cli', 'no-yaml'), old);
    const codexBefore = await bytes(folderOf(box, 'codex-cli', 'no-yaml'));

    const view = await realHomeOf(box), [skill] = resolvableSkills(view);
    const claudeGroup = skill!.groups.find(g => g.tool === 'claude-cli')!;
    assert.equal(skill!.newest, undefined, 'never auto-selected when Codex cannot load it');
    assert.equal(claudeGroup.overwrites, undefined, 'Codex cannot load it, so choosing it does not overwrite Codex’s .git copy');

    const draft = { 'no-yaml': { copy: { tool: 'claude-cli' as const, hash: claudeGroup.hash }, takeShared: false, takeLinks: [] } };
    const done = await resolveSkills(box.context, box.tools, previewResolution([skill!], draft, view).plan);
    assert.deepEqual(done.items.map(i => [i.status, i.made.length]), [['done', 1]]);
    assert.equal(await readFile(join(box.home, allRoots['antigravity-cli'], 'no-yaml/SKILL.md'), 'utf8'), '# Plain markdown skill\nNo frontmatter.\n');
    assert.deepEqual(await bytes(folderOf(box, 'codex-cli', 'no-yaml')), codexBefore, 'Codex .git copy untouched by Apply');

    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([undone.skipped, undone.undone.length], [[], 1]);
    assert.equal(await bytes(join(box.home, allRoots['antigravity-cli'], 'no-yaml')), undefined, 'Antigravity copy removed by Undo');
    assert.deepEqual(await bytes(folderOf(box, 'codex-cli', 'no-yaml')), codexBefore, 'Codex .git copy untouched by Undo');
  } finally { await box.cleanup(); }
});

test('Re-adding a deleted skill checks even a tool that was excluded before deletion', async () => {
  const box = await sandbox(['claude-cli', 'codex-cli']);
  try {
    await put(box, 'claude-cli');
    await turnOn(box);
    await inTool(box, 'codex-cli', true);
    await remove(box);
    const removed = await itemOf(box);
    assert.ok(removed?.deleted);
    assert.deepEqual(removed.except, ['codex-cli']);

    await put(box, 'claude-cli', { 'SKILL.md': skillText('Found again.') });
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Personal.'), '.git/HEAD': 'ref: refs/heads/main\n' });
    const [skill] = resolvableSkills(await realHomeOf(box));
    const choice = skill!.groups.find(group => group.tool === 'claude-cli')!;
    assert.match(choice.overwrites ?? '', /Codex.*\.git/);
    // Bypass the disabled choice to check the same protection at Apply time.
    const result = await resolveSkills(box.context, box.tools, [{
      key: skill!.key, name: skill!.name, expected: skill!.expected, takeIn: { tool: choice.tool, hash: choice.hash },
    }]);
    assert.deepEqual(result.items.map(row => [row.status, row.made]), [['failed', []]]);
    assert.deepEqual(await itemOf(box), removed);
  } finally { await box.cleanup(); }
});

test('Resolve skills uses the chosen copy’s loadability for standing holds: Pi write-time collision on a valid Codex copy reports partial despite an older broken Claude copy', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'codex-cli', 'pi-cli']);
  try {
    const old = new Date(Date.UTC(2026, 0, 1)), recent = new Date(Date.UTC(2026, 0, 5));
    await put(box, 'claude-cli', { 'SKILL.md': '---\nname: notes\ndescription: ""\n---\n\nOld broken.\n' });
    await stamp(folderOf(box, 'claude-cli'), old);
    await put(box, 'codex-cli', { 'SKILL.md': skillText('Valid newer.') });
    await stamp(folderOf(box, 'codex-cli'), recent);
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    assert.ok(skills[0]!.expected.cannot['pi-cli'], 'row cannot reflects arbitrary older broken shape');
    const plan = previewResolution(skills, initialDraft(skills), view).plan;
    let writes = 0;
    box.context.fault = step => {
      if (step === 'before-rename' && ++writes === 2) {
        mkdirSync(join(folderOf(box, 'pi-cli'), '.git'), { recursive: true });
        writeFileSync(join(folderOf(box, 'pi-cli'), 'SKILL.md'), skillText('Arrived in Pi.'));
      }
    };
    const done = await resolveSkills(box.context, box.tools, plan);
    box.context.fault = undefined;
    assert.equal(done.items[0]!.status, 'partial', 'Pi write-time collision must report partial, not done');
    assert.match(done.items[0]!.message, /Pi:/);
  } finally { await box.cleanup(); }
});

test('Undo of an adopted version does not block on an unrelated empty locked skills root with no applied copy', { skip: lockSkip || posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'copilot-cli', 'codex-cli']);
  box.tools.push('antigravity-cli');
  const agRoot = join(box.home, allRoots['antigravity-cli']);
  await mkdir(agRoot, { recursive: true });
  let unlock: (() => Promise<void>) | undefined;
  try {
    const sharedDir = join(box.home, '.agents/skills/adopted');
    await mkdir(sharedDir, { recursive: true });
    await writeFile(join(sharedDir, 'SKILL.md'), skillText('Shared new.', 'adopted'));
    await put(box, 'claude-cli', { 'SKILL.md': skillText('Lib old.', 'adopted') }, [], 'adopted');
    unlock = await lockPath(agRoot, 'dir-readonly');
    const hash = (await skillsView(box.context, box.tools)).items.find(i => i.key === 'adopted')!.copies['claude-cli']!.hash;
    await applySkills(box.context, box.tools, [{ key: 'adopted', on: true, except: [], seenOn: false, use: 'claude-cli', useHash: hash }]);
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    const draft = withPreset(skills, initialDraft(skills), 'shared');
    draft.adopted = { ...draft.adopted!, adopt: 'shared' };
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, draft, view).plan);
    assert.deepEqual(done.items.map(i => [i.status, i.made.length]), [['done', 2]]);
    const undone = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([undone.skipped, undone.undone.length], [[], 2]);
    assert.equal(await readFile(join(folderOf(box, 'claude-cli', 'adopted'), 'SKILL.md'), 'utf8'), skillText('Lib old.', 'adopted'));
    assert.equal(await readFile(join(sharedDir, 'SKILL.md'), 'utf8'), skillText('Shared new.', 'adopted'));
  } finally { if (unlock) await unlock(); await box.cleanup(); }
});

test('Undo of an adopted version preflights when the prior version cannot load in a tool that now holds the adopted version: refuses before changing any tool or current hash', { skip: posixOnly }, async () => {
  const box = await sandbox(['claude-cli', 'pi-cli']);
  box.tools.push('antigravity-cli');
  await mkdir(join(box.home, allRoots['antigravity-cli']), { recursive: true });
  try {
    await put(box, 'claude-cli', { 'SKILL.md': '---\nname: adopted\ndescription: ""\n---\n\nV_old no desc.\n' }, [], 'adopted');
    const ext = join(box.home, 'ext/adopted');
    await mkdir(ext, { recursive: true });
    await writeFile(join(ext, 'SKILL.md'), skillText('V_new valid.', 'adopted'));
    await symlink(ext, join(box.home, allRoots['antigravity-cli'], 'adopted'));
    const origHash = (await skillsView(box.context, box.tools)).items.find(i => i.key === 'adopted')!.copies['claude-cli']!.hash;
    await applySkills(box.context, box.tools, [{ key: 'adopted', on: true, except: [], seenOn: false, use: 'claude-cli', useHash: origHash }]);
    const view = await realHomeOf(box), skills = resolvableSkills(view);
    const draft = withPreset(skills, initialDraft(skills), 'links');
    draft.adopted = { ...draft.adopted!, adopt: 'antigravity-cli' };
    const done = await resolveSkills(box.context, box.tools, previewResolution(skills, draft, view).plan);
    assert.deepEqual(done.items.map(i => [i.status, i.made.length]), [['done', 2]]);
    await pass(box);
    const hashBefore = (await itemOf(box, 'adopted'))!.hash;
    const claudeBefore = await bytes(folderOf(box, 'claude-cli', 'adopted'));
    const piBefore = await bytes(folderOf(box, 'pi-cli', 'adopted'));
    assert.ok(piBefore, 'Pi now holds an applied copy of V_new');
    const refused = await undoResolution(box.context, box.tools, done.items);
    assert.deepEqual([refused.undone, refused.skipped.length], [[], 2]);
    assert.match(refused.skipped[0]!.reason, /Pi will not load it/);
    assert.equal((await itemOf(box, 'adopted'))!.hash, hashBefore, 'current version unchanged before refusal');
    assert.deepEqual(await bytes(folderOf(box, 'claude-cli', 'adopted')), claudeBefore, 'Claude untouched before refusal');
    assert.deepEqual(await bytes(folderOf(box, 'pi-cli', 'adopted')), piBefore, 'Pi applied copy untouched before refusal');
  } finally { await box.cleanup(); }
});
