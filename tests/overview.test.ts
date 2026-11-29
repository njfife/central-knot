// The Overview's words, drawn from real skill files in a temp home (overview.ts overviewPage, firstsetup.ts setupLead and
// copiesLine): what first setup's question says of one found item, what the cards say where no tool can tell use, Yes with
// Automatic sync off, and choosing copies on the Overview itself. Fit, focus and order in a real window are scripts/e2e.mjs
// firstSetupFlow's and syncEverythingFlow's.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ShareContext } from '../src/share.ts';
import { skillsView } from '../src/skills.ts';
import type { HarnessId, HomeView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
/** The home main answers with once the question is answered (setSyncEverything). */
let answered: HomeView | undefined;
/** What a copy's choice does on disk before main reads the home again (applySkills, refresh: homeView). */
let chosen: (() => Promise<void>) | undefined;
let reread: (() => Promise<HomeView>) | undefined;
const api = {
  setSyncEverything: async () => ({ view: answered }), onSyncChanged() {}, onSaid() {}, onNavigate() {},
  applySkills: async () => { await chosen?.(); return { results: [{ item: 'review', harness: 'claude-cli', outcome: 'written', message: '' }], writes: 1, made: [], reloads: [] }; },
  refresh: async () => (reread ? reread() : state.home),
  skillFoundFile: async (key: string, tool: string) => ({ files: ['SKILL.md'], text: `Found ${key} in ${tool}` }),
};
const { dispatch } = installDom(api, { byId: id => (rendered ? findById(rendered, id) ?? null : null) });

const { closeResult, setRenderer, state } = await import('../src/app.ts');
const { overviewPage } = await import('../src/overview.ts');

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
  await utimes(skillFile(base, root, name), new Date(at), new Date(at));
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
    assert.equal(textOf(findById(rendered, 'setup-question-title')), 'Add the 1 item found in your tools to every tool that can take it, and new ones as they turn up?');
    assert.equal(textOf(findById(rendered, 'setup-question-info-card')), 'It goes to the tools that lack it and can take it. Undo takes back the items it added, but for any changed since.');
    assert.equal(textOf(findById(rendered, 'overview-skills-usage')), '');
    assert.equal(findById(rendered, 'overview-kept'), undefined);
  } finally {
    state.usage = { state: 'reading', gen: 0 };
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
    findById(rendered, 'setup-yes')!.click();
    await idle();
    draw();
    assert.equal(state.outcome?.act?.id, 'outcome-sync-once');
    assert.equal(findById(rendered, 'overview-sync-off'), undefined);
    assert.equal(state.outcome?.text, 'Synchronize everything is on. Nothing is added until you press Sync once or turn on Automatic sync.');
    assert.doesNotMatch(textOf(rendered), /Open one below|Central Knot keeps/);
    assert.equal(findNode(rendered, el => el.classList.contains('overview-more')), undefined, 'no empty box under the tools');
    state.outcome = { ...state.outcome!, page: 'settings' };
    draw();
    assert.ok(findById(rendered, 'overview-sync-now'));
    closeResult();
    assert.ok(findById(rendered, 'overview-sync-now'));
  } finally {
    answered = undefined;
    state.outcome = undefined;
    await rm(base, { recursive: true, force: true });
  }
});

test('Choose copies on the Overview: the walkthrough takes the line’s place, a copy’s file opens inside its question, a choice goes on to the next item’s latest copy, and Skip at the last ends it back on the line', async () => {
  const base = await mkdtemp('/tmp/ck-overview-walk-');
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const focused = () => (document.activeElement as unknown as FakeNode | null)?.attrs.id;
  const band = () => findById(rendered, 'walkthrough');
  const at = () => textOf(findNode(band(), el => el.classList.contains('walk-place')));
  try {
    state.page = 'overview';
    state.home = await homeWithCopies(base);
    reread = () => homeView(base);
    draw();
    assert.equal(textOf(findById(rendered, 'setup-choosing')), '2 found items have copies that differ and stay as they are until you choose. Choose copies');
    findById(rendered, 'setup-choose')!.click();
    assert.deepEqual([state.page, at(), !!findById(band(), 'walk-use-skills-review-claude-cli'), findById(rendered, 'setup-choosing'), focused()],
      ['overview', ' · 1 of 2', true, undefined, 'walk-use-skills-review-codex-cli']);
    // Codex's card mark opens its copy inside the question, in the page's one file place; Escape closes it back to the mark.
    findById(band(), 'file-skills-review-walk-codex-cli')!.click();
    await settle();
    const panel = findById(findNode(band(), el => el.classList.contains('compare-block')), 'file-panel-overview');
    assert.equal(textOf(findNode(panel, el => el.tag === 'pre')), 'Found review in codex-cli');
    dispatch('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.deepEqual([findById(rendered, 'file-panel-overview'), !!band(), focused()], [undefined, true, 'file-skills-review-walk-codex-cli']);
    // Codex's copy chosen: review is taken in, and the walkthrough goes on to tidy, still on the Overview, its latest copy focused.
    chosen = async () => writeFile(skillFile(base, '.claude/skills', 'review'), await readFile(skillFile(base, '.codex/skills', 'review'), 'utf8'));
    findById(band(), 'walk-use-skills-review-codex-cli')!.click();
    await idle();
    await settle();
    assert.deepEqual([state.page, at(), focused()], ['overview', ' · 2 of 2', 'walk-use-skills-tidy-codex-cli']);
    // Skip (pressed, so focused) at the last item ends the walk: the line is back, counting what still waits, the focus on its Choose copies.
    const skip = findById(band(), 'walk-skip')!;
    skip.focus();
    skip.click();
    assert.deepEqual([band(), textOf(findById(rendered, 'setup-choosing')), focused()],
      [undefined, '1 found item has copies that differ and stays as it is until you choose. Choose copies', 'setup-choose']);
  } finally {
    chosen = undefined;
    reread = undefined;
    state.outcome = undefined;
    await rm(base, { recursive: true, force: true });
  }
});
