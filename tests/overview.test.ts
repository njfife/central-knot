// The Overview's words, drawn from real skill files in a temp home (overview.ts overviewPage, firstsetup.ts setupLead): what
// first setup's question says of one found item, what the cards say where no tool can tell use, and Yes with Automatic sync
// off. Fit, focus and order in a real window are scripts/e2e.mjs firstSetupFlow's and syncEverythingFlow's.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ShareContext } from '../src/share.ts';
import { skillsView } from '../src/skills.ts';
import type { HarnessId, HomeView } from '../src/types.ts';
import { findById, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
/** The home main answers with once the question is answered (setSyncEverything). */
let answered: HomeView | undefined;
const api = { setSyncEverything: async () => ({ view: answered }), onSyncChanged() {}, onSaid() {}, onNavigate() {} };
installDom(api, { byId: id => (rendered ? findById(rendered, id) ?? null : null) });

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
  const context: ShareContext = { home, mode: 'custom', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0 };
  return {
    home, mode: 'custom', label: 'Test home', readId: 1, syncOn: false,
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

test('Yes with Automatic sync off: the band’s Sync once is the only one, and no lead sends him below; that band said on Settings, or closed, leaves the Overview’s own', async () => {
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
    assert.doesNotMatch(textOf(rendered), /Open one below/);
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
