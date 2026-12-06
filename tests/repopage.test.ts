// Git repo page (repopage.ts): per-state (?) card matching drawn buttons, Check again when up to date (in-sight quiet note
// staying until the next act there or leaving, joined-check announcement and focus), the not-connected address hover and sign-in/Managed-set words,
// which copy each row's mark opens under the row (this computer's, or the repo's at the commit shown), a file let go on
// Disconnect, and the shorter words: Push's hover when Pull comes first, a gone branch, removal rows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ConnectedRepoView, FileRead, HomeView, RepoChange, RepoView } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
const shownFiles: string[] = [];
const api: { repo: (check?: boolean) => Promise<RepoView | null>; repoItemFile: (commit: string, key: string, file?: string) => Promise<FileRead | null>; instructionBase: () => Promise<unknown>; showFile: (path: string) => Promise<void> } = {
  repo: async () => null, repoItemFile: async () => null, instructionBase: async () => null, showFile: async path => { shownFiles.push(path); },
};
const { announcement } = installDom(api as unknown as Record<string, unknown>, { byId: id => findById(rendered, id) ?? null });

const { setRenderer, showPage, state: app } = await import('../src/app.ts');
const { forgetRepoPrompts, loadRepo, repo, repoPage } = await import('../src/repopage.ts');

const UP_TO_DATE_CARD = 'Nothing to pull or push. Check again asks the repo for new commits now.';
const BRANCH_GONE_CARD = 'That branch is no longer in the repo. Push puts this computer’s saved commit back as the branch.';
const URL_INFO_CARD = 'The address you’d give git clone. SSH works too: git@gitlab.com:you/agent-config.git';
const SIGN_IN_NOTE = 'Uses this computer’s git sign-in (HTTPS or SSH); never asks for a password or token.';
const REPO_SCOPE = 'Library skills, MCP servers and agents (On or Off, excluding plugin items) and base instructions';
const CONNECT_SCOPE = 'Connect makes a local copy and changes nothing in the repo or your tools. You choose when to Pull or Push.';
const LIBRARY_NOTE = `Only ${REPO_SCOPE} go to the repo. Push skips items it can’t read or copy and leaves their repo copies as they are.`;
const PULL_FIRST = 'The repo has changes this computer doesn’t have yet. Pull them first, then push.';

const commit = (id: string, subject = 'Update') => ({ id, subject, at: '2026-11-27T10:00:00.000Z' });
const connected = (more: Partial<ConnectedRepoView> = {}): ConnectedRepoView => ({
  connected: true,
  access: { allowed: true, reason: '' },
  url: '/tmp/example.git',
  branch: 'main',
  localPath: '/tmp/example-home/.central-knot/repo',
  base: commit('1111111111111'),
  latest: commit('1111111111111'),
  checkedAt: '2026-11-27T10:00:00.000Z',
  incoming: [],
  outgoing: [],
  ...more,
});
const change = (more: Partial<RepoChange> = {}): RepoChange => ({
  key: 'review', kind: 'skill', name: 'review', change: 'changed', pull: 'moves', ...more,
});

const renderRepo = () => {
  rendered = repoPage() as unknown as FakeNode;
  return rendered;
};
const settled = async () => { for (let round = 0; round < 10; round++) await new Promise(done => setImmediate(done)); };

test('not-connected page keeps sign-in under Repo address, moves clone/SSH into its (?) card, leaves Connect’s note to its hover, and replaces See what’s Managed', () => {
  forgetRepoPrompts(true);
  repo.view = { connected: false, access: { allowed: true, reason: '' } };
  repo.layoutOpen = true;
  const page = renderRepo();

  const url = findById(page, 'repo-url');
  assert.equal(url?.attrs['aria-describedby'], 'repo-url-below repo-url-info-card');
  assert.equal(textOf(findById(page, 'repo-url-below')), SIGN_IN_NOTE);
  assert.equal(textOf(findById(page, 'repo-url-info-card')), URL_INFO_CARD);
  // Connect card states the 1-line sync scope before Connect; Connect's hover says what connecting changes.
  assert.equal(textOf(findById(page, 'repo-connect-scope')), CONNECT_SCOPE);
  assert.equal(findById(page, 'repo-connect')?.attrs.title, 'Connecting changes nothing in your tools. You choose when to Pull or Push.');
  assert.equal(page.querySelector('.repo-connect-note'), null);

  const fold = textOf(findById(page, 'repo-what-goes-where'));
  assert.ok(fold.includes('skills/<folder>/'));
  assert.ok(fold.includes('instructions/base.md'));
  assert.ok(fold.includes('one MCP server, in Claude Code’s format'), 'the layout names a server’s format as an agent’s');
  assert.ok(!fold.includes(SIGN_IN_NOTE), 'sign-in sentence must not repeat inside What goes where');
  assert.ok(fold.includes(LIBRARY_NOTE), `expected Library scope sentence in What goes where, got: ${fold}`);
  assert.doesNotMatch(textOf(page), /Managed set/, 'not-connected page must use Library, not Managed set');
  assert.equal(findById(page, 'repo-see-library'), undefined, 'See what’s Managed link should be gone');
  assert.equal(findById(page, 'repo-show-folder'), undefined, 'Show in folder is absent when disconnected');
});

test('connected page appends folded What goes where inside #repo-scroll and uses Library wording everywhere', () => {
  forgetRepoPrompts(true);
  repo.view = connected();
  let page = renderRepo();
  const scroll = findById(page, 'repo-scroll');
  const fold = findById(scroll, 'repo-what-goes-where') as (FakeNode & { ontoggle?: (e: { currentTarget: { open: boolean } }) => void }) | undefined;
  assert.ok(fold, 'connected page includes #repo-what-goes-where inside #repo-scroll');
  assert.equal('open' in fold.attrs, false, 'What goes where starts folded when connected');
  assert.equal(scroll!.children[scroll!.children.length - 1], fold, 'What goes where sits at the bottom of #repo-scroll');
  const foldText = textOf(fold);
  assert.ok(foldText.includes('skills/<folder>/') && foldText.includes('instructions/base.md'));
  assert.ok(foldText.includes(LIBRARY_NOTE), `expected Library scope sentence in connected What goes where, got: ${foldText}`);

  fold.ontoggle?.({ currentTarget: { open: true } });
  assert.equal(repo.layoutOpen, true);
  page = renderRepo();
  assert.equal('open' in findById(page, 'repo-what-goes-where')!.attrs, true, 'opened fold stays open across redraw');
  forgetRepoPrompts();
  assert.equal(repo.layoutOpen, false, 'leaving page resets layoutOpen');

  for (const view of [
    connected({ latest: commit('2222222222222'), pushBlocked: PULL_FIRST }),
    connected({ latest: undefined, base: undefined, outgoing: [change()] }),
    connected({ outgoing: [change()] }),
  ]) {
    forgetRepoPrompts(true);
    repo.view = view;
    const drawn = renderRepo();
    assert.doesNotMatch(textOf(drawn), /Managed set/, 'connected page text must not say Managed set');
    const pushBtn = findById(drawn, 'repo-push');
    if (pushBtn?.attrs.title) assert.doesNotMatch(pushBtn.attrs.title, /Managed set/, 'Push tooltip must not say Managed set');
  }

  // Empty repo with only held outgoing items draws no Push button, so its empty-repo text does not tell the user to Push.
  forgetRepoPrompts(true);
  repo.view = connected({ latest: undefined, base: undefined, outgoing: [change({ held: 'Contains a symlink.' })] });
  renderRepo();
  assert.equal(findById(rendered, 'repo-push'), undefined);
  assert.equal(textOf(side('repo-incoming')?.querySelector('.repo-empty-side')), 'The repo is empty.');

  // Empty repo with a ready outgoing item offers Push and explains what Push puts in it.
  forgetRepoPrompts(true);
  repo.view = connected({ latest: undefined, base: undefined, outgoing: [change()] });
  renderRepo();
  assert.equal(textOf(side('repo-incoming')?.querySelector('.repo-empty-side')), 'The repo is empty. Push to put your Library items and base instructions in it.');
  assert.equal(findById(rendered, 'repo-push')?.attrs.title, 'Commit this computer’s ready Library and base changes to main and push it.');

  // Zero-change branch-restore Push tooltip describes putting the saved commit back, not committing changes.
  forgetRepoPrompts(true);
  repo.view = connected({ outgoing: [], branchGone: true });
  renderRepo();
  assert.equal(findById(rendered, 'repo-push')?.attrs.title, 'Put this computer’s saved commit back as main.');

  // Branch-gone with a ready outgoing change commits and pushes that change.
  forgetRepoPrompts(true);
  repo.view = connected({ outgoing: [change()], branchGone: true });
  renderRepo();
  assert.equal(findById(rendered, 'repo-push')?.attrs.title, 'Commit this computer’s ready Library and base changes to main and push it.');

  forgetRepoPrompts(true);
});

const SHA = '2222222222222222222222222222222222222222';
/** A home whose Central Knot holds review (a skill), GitHub (an MCP server, keyed github) and helper (an agent), on the Git repo page. */
function libraryHome() {
  const kind = (key: string, name: string) => ({ tools: ['claude-cli'], items: [{ key, name, on: true, copies: {}, except: [] }], notices: [], problems: [], unread: [], access: { allowed: true }, gate: { state: 'ready' },
    library: { [key]: { key, name, on: true, hash: `h-${key}`, versions: [], except: [], applied: {}, own: {} } } });
  app.home = {
    home: '/home', mode: 'actual', readId: 1, snapshots: [], pluginItems: [], pluginRecordsUnread: [], profiles: { profiles: [] }, otherApps: [],
    sync: { present: ['claude-cli'], managed: ['claude-cli'], writes: {}, caughtUp: [], arrived: [], access: { allowed: true }, gate: { state: 'ready' } },
    skills: kind('review', 'review'), mcp: kind('github', 'GitHub'), agents: kind('helper', 'helper'),
  } as unknown as HomeView;
  app.page = 'repo';
  setRenderer(() => { renderRepo(); });
  forgetRepoPrompts(true);
}
const side = (id: string) => findNode(rendered, el => el.attrs['aria-labelledby'] === id);
const markOf = (row?: FakeNode) => findNode(row, el => el.classList.contains('row-file-btn'));
const rowAt = (id: string, key: string) => findNode(side(id), el => el.attrs['data-key'] === key);
/** Each row of a side, by key, with the hover of its mark where it has one. */
const marked = (id: string) => (side(id)?.querySelectorAll('.repo-row') ?? []).map(row => `${row.attrs['data-key']}${markOf(row) ? ` ▤ ${markOf(row)!.attrs.title}` : ''}`);

test('every row has a mark: where the copy that differs is this computer’s, it opens that copy (the Library’s, or the base instructions here); else the repo’s own, at the commit the page shows', async () => {
  libraryHome();
  const asked: unknown[][] = [];
  api.repoItemFile = async (...args) => { asked.push(['repo', ...args]); return { files: ['GitHub.json'], text: '{ "command": "in the repo" }' }; };
  api.instructionBase = async () => { asked.push(['here']); return { path: '/home/.central-knot/instructions/base.md', text: 'Be brief.\n', hash: 'b1' }; };
  const view = connected({
    // Coming in: the repo deleted review (this computer's copy differs); the repo's GitHub, helper and base instructions are the repo's copies.
    incoming: [change({ change: 'removed' }), change({ key: 'mcp:GitHub', kind: 'mcp', name: 'GitHub', change: 'changed' }), change({ key: 'agent:helper', kind: 'agent', name: 'helper', change: 'added' }),
      change({ key: 'instructions:base', kind: 'base', name: 'Base instructions', change: 'added' })],
    // Going: this computer's GitHub, helper and base instructions differ; notes, deleted here, is only the repo's.
    outgoing: [change({ key: 'mcp:GitHub', kind: 'mcp', name: 'GitHub', change: 'changed' }), change({ key: 'agent:helper', kind: 'agent', name: 'helper', change: 'added' }),
      change({ key: 'notes', name: 'notes', change: 'removed' }), change({ key: 'instructions:base', kind: 'base', name: 'Base instructions', change: 'changed' })],
    latest: commit(SHA), pushBlocked: PULL_FIRST,
  });
  repo.view = view;
  renderRepo();
  const library = 'Open the current version', here = 'Open this computer’s copy', theRepo = 'Open the repo’s copy';
  assert.deepEqual([marked('repo-incoming'), marked('repo-outgoing')], [
    [`review ▤ ${library}`, `mcp:GitHub ▤ ${theRepo}`, `agent:helper ▤ ${theRepo}`, `instructions:base ▤ ${theRepo}`],
    [`mcp:GitHub ▤ ${library}`, `agent:helper ▤ ${library}`, `notes ▤ ${theRepo}`, `instructions:base ▤ ${here}`]]);
  // Pressed, GitHub's outgoing mark opens Central Knot's entry inside its own row, which is marked as the row a file is open under.
  markOf(rowAt('repo-outgoing', 'mcp:GitHub'))!.click();
  assert.deepEqual([rowAt('repo-outgoing', 'mcp:GitHub')!.classList.contains('file-anchored'), textOf(findById(rowAt('repo-outgoing', 'mcp:GitHub'), 'file-panel-repo')).includes('GitHub')], [true, true]);
  // The incoming one reads the repo's copy at the commit shown, by its key alone; the outgoing base row reads this computer's base.
  markOf(rowAt('repo-incoming', 'mcp:GitHub'))!.click();
  await settled();
  assert.ok(textOf(findById(rowAt('repo-incoming', 'mcp:GitHub'), 'file-panel-repo')).includes('in the repo'));
  markOf(rowAt('repo-outgoing', 'instructions:base'))!.click();
  await settled();
  assert.ok(textOf(findById(rowAt('repo-outgoing', 'instructions:base'), 'file-panel-repo')).includes('Be brief.'));
  assert.deepEqual(asked, [['repo', SHA, 'mcp:GitHub', undefined], ['here']]);
  // Before the repo has a commit (an empty repo's first Push) only this computer's copies have marks.
  repo.view = connected({ latest: undefined, base: undefined, outgoing: [change({ key: 'instructions:base', kind: 'base', name: 'Base instructions', change: 'added' }), change({ key: 'notes', name: 'notes', change: 'removed' })] });
  renderRepo();
  assert.deepEqual(marked('repo-outgoing'), [`instructions:base ▤ ${here}`, 'notes']);
  app.home = undefined;
});

test('a file open on the page is let go on Disconnect: connecting again shows the same rows with none open, and a read still out then never reopens it', async () => {
  libraryHome();
  let finish: ((read: FileRead) => void) | undefined;
  api.repoItemFile = () => new Promise(resolve => { finish = resolve; });
  const view = connected({ outgoing: [change({ key: 'mcp:GitHub', kind: 'mcp', name: 'GitHub', change: 'changed' })], incoming: [change({ key: 'notes', name: 'notes', change: 'added' })], latest: commit(SHA), pushBlocked: PULL_FIRST });
  const disconnectThenConnect = () => {
    repo.view = { connected: false, access: { allowed: true, reason: '' } };
    renderRepo();
    repo.view = view;
    return renderRepo();
  };
  repo.view = view;
  renderRepo();
  markOf(rowAt('repo-outgoing', 'mcp:GitHub'))!.click();
  assert.ok(findById(rendered, 'file-panel-repo'), 'open before Disconnect');
  disconnectThenConnect();
  assert.deepEqual([findById(rendered, 'file-panel-repo'), markOf(rowAt('repo-outgoing', 'mcp:GitHub'))!.attrs['aria-pressed']], [undefined, 'false']);
  // The repo's copy, its read still out across Disconnect and Connect.
  markOf(rowAt('repo-incoming', 'notes'))!.click();
  disconnectThenConnect();
  finish!({ files: ['SKILL.md'], text: 'late' });
  await settled();
  renderRepo();
  assert.equal(findById(rendered, 'file-panel-repo'), undefined);
  app.home = undefined;
});

test('removal rows say what Pull does; the Pull result, not each row, says History can undo it', () => {
  libraryHome();
  repo.view = connected({ latest: commit(SHA), pushBlocked: PULL_FIRST, incoming: [
    change({ key: 'gone', name: 'gone', change: 'removed' }), change({ key: 'instructions:base', kind: 'base', name: 'Base instructions', change: 'removed' }),
    change({ key: 'agent:waiting', kind: 'agent', name: 'waiting', change: 'removed', pull: 'waits', sync: 'waits' }),
    change({ key: 'agent:ready', kind: 'agent', name: 'ready', change: 'removed', sync: 'ready' })] });
  renderRepo();
  const note = (key: string) => textOf(rowAt('repo-incoming', key)?.querySelector('.repo-row-note'));
  assert.deepEqual(['gone', 'instructions:base', 'agent:waiting', 'agent:ready'].map(note), [
    'Pull deletes it from your tools.', 'Pull empties the base instructions and takes them out of the tools that get them.',
    'Waits for Automatic sync.', 'Automatic sync is on now: Pull again deletes it from your tools.']);
  app.home = undefined;
});

test('connected state (?) card matches the buttons actually drawn in every state, Check again appears only when up to date, a gone branch’s fact is one word, and Push waiting on Pull says why in its hover', () => {
  const cases: { label: string; view: ConnectedRepoView; checking?: boolean; want: RegExp }[] = [
    { label: 'up to date', view: connected(), want: new RegExp(`^${UP_TO_DATE_CARD.replaceAll('.', '\\.')}$`) },
    { label: 'checking from up to date', view: connected(), checking: true, want: /^Asking the repo for its latest commit\. Nothing in your tools or the repo changes\.$/ },
    { label: 'checking with incoming', view: connected({ incoming: [change()], latest: commit('2222222222222'), pushBlocked: PULL_FIRST }), checking: true, want: /Nothing in your tools or the repo changes\./ },
    { label: 'held', view: connected({ held: 'plugins.json is damaged.' }), want: /Pull and Push stay paused/ },
    { label: 'unreachable', view: connected({ problem: 'Could not reach origin.' }), want: /wait until the repo can be reached/ },
    { label: 'pull only', view: connected({ incoming: [change()], latest: commit('2222222222222'), pushBlocked: PULL_FIRST }), want: /Pull brings the repo’s changes.*Nothing moves until you click Pull\./ },
    { label: 'retry only', view: connected({ incoming: [change({ pull: 'again', retry: true, held: 'busy' })] }), want: /Pull again retries.*Nothing moves until you click Pull again\./ },
    { label: 'push only', view: connected({ outgoing: [change()] }), want: /Push commits this computer’s ready Library and base changes.*Nothing moves until you click Push\./ },
    { label: 'push with branch gone', view: connected({ outgoing: [change()], branchGone: true }), want: /branch is no longer in the repo\. Push commits this computer’s ready Library and base changes/ },
    { label: 'both, push blocked', view: connected({ incoming: [change()], outgoing: [change({ key: 'notes', name: 'notes' })], latest: commit('2222222222222'), pushBlocked: PULL_FIRST }), want: /Pull brings the repo’s changes.*then Push/ },
    { label: 'both, retry with push', view: connected({ incoming: [change({ pull: 'again', retry: true, held: 'busy' })], outgoing: [change({ key: 'notes', name: 'notes' })] }), want: /Pull again retries.*Push sends/ },
    { label: 'both, retry with push and branch gone', view: connected({ incoming: [change({ pull: 'again', retry: true, held: 'busy' })], outgoing: [change({ key: 'notes', name: 'notes' })], branchGone: true }), want: /Pull again retries.*Push commits.*puts the branch back/ },
    { label: 'both, unfinished pull with branch gone and nothing to send', view: connected({ incoming: [change({ pull: 'again', retry: true, held: 'busy' })], branchGone: true }), want: /Pull again retries.*Push puts this computer’s saved commit back as the branch\./ },
    { label: 'push only, blocked by newer commit', view: connected({ outgoing: [change()], latest: commit('2222222222222'), pushBlocked: PULL_FIRST }), want: /Pull moves this computer to the repo’s latest commit first, then Push/ },
    { label: 'branch gone, nothing to send', view: connected({ branchGone: true }), want: new RegExp(`^${BRANCH_GONE_CARD.replaceAll('.', '\\.')}$`) },
    { label: 'newer commit only', view: connected({ latest: commit('2222222222222'), pushBlocked: PULL_FIRST }), want: /^The repo has a newer commit\. Pull moves this computer to it\.$/ },
    { label: 'stuck items only', view: connected({ incoming: [change({ pull: 'stuck', held: 'Bad front matter.' })] }), want: /Only items that can’t move differ/ },
  ];
  for (const { label, view, checking = false, want } of cases) {
    forgetRepoPrompts(true);
    repo.view = view;
    repo.checking = checking;
    const page = renderRepo();
    const card = textOf(findById(page, 'repo-state-info-card'));
    const pullBtn = findById(page, 'repo-pull');
    const pushBtn = findById(page, 'repo-push');
    const checkBtn = findById(page, 'repo-check');
    assert.match(card, want, `${label}: ${card}`);

    const upToDate = !view.held && !view.problem && !view.branchGone && !view.pushBlocked && !view.incoming.length && !view.outgoing.length;
    assert.equal(Boolean(checkBtn), upToDate, `${label}: Check again visibility`);

    if (view.branchGone && !view.held && !view.problem) {
      const latest = page.querySelector('.repo-facts')?.querySelectorAll('dd')[1];
      assert.deepEqual([textOf(latest), !!findNode(latest, el => el.classList.contains('tone-warning'))], ['Gone', true], `${label}: Repo’s latest says only Gone, in warning ink`);
    }
    // Waiting on Pull, Push's hover says so; no standing sentence under its list does.
    if (pushBtn && view.pushBlocked) {
      assert.deepEqual([pushBtn.attrs.title, pushBtn.attrs['aria-describedby'], findById(page, 'repo-outgoing-blocked')], [PULL_FIRST, undefined, undefined], `${label}: Push’s hover`);
    }
    // Card against drawn buttons: never promise an absent Pull, Push or Check again, and name every offered one.
    if (checking) {
      assert.doesNotMatch(card, /\b(Pull|Push|Check again)\b/, `${label}: checking card promises a button: ${card}`);
    } else if (!view.held && !view.problem) {
      assert.equal(/\bPull\b/.test(card), Boolean(pullBtn), `${label}: Pull mention vs button (${card})`);
      assert.equal(/\bPush\b/.test(card), Boolean(pushBtn), `${label}: Push mention vs button (${card})`);
      assert.equal(/\bCheck again\b/.test(card), Boolean(checkBtn), `${label}: Check again mention vs button (${card})`);
    }
  }
});

test('Push waiting on Pull: "after Pull" stands beside the disabled Push, and the state line says only which way changes wait', () => {
  const sideHead = (page: FakeNode, id: string) => textOf(findNode(findNode(page, el => el.attrs['aria-labelledby'] === id), el => el.classList.contains('repo-side-head')));
  const outgoing = [change({ key: 'notes', name: 'notes' }), change({ key: 'tidy', name: 'tidy' })];

  forgetRepoPrompts(true);
  repo.view = connected({ incoming: [change()], outgoing, latest: commit('2222222222222'), pushBlocked: PULL_FIRST });
  let page = renderRepo();
  assert.deepEqual([sideHead(page, 'repo-outgoing'), findById(page, 'repo-push')?.attrs.disabled, findById(page, 'repo-push')?.attrs.title],
    ['From this computerPush 2after Pull', '', PULL_FIRST]);
  assert.equal(sideHead(page, 'repo-incoming'), 'From the repoPull 1', 'Pull, which can run, has no such words');
  // The counts are on the buttons; the line says only which way.
  assert.equal(textOf(findById(page, 'repo-state')), 'Changes to pull and push');

  // Push free to run: nothing beside it.
  forgetRepoPrompts(true);
  repo.view = connected({ outgoing });
  page = renderRepo();
  assert.equal(sideHead(page, 'repo-outgoing'), 'From this computerPush 2');
  assert.equal(textOf(findById(page, 'repo-state')), 'Changes to push');

  forgetRepoPrompts(true);
  repo.view = connected({ incoming: [change()], latest: commit('2222222222222'), pushBlocked: PULL_FIRST });
  assert.equal(textOf(findById(renderRepo(), 'repo-state')), 'Changes to pull');

  // The repo out of reach: the note above both lists says why neither runs, so Push has no words of its own, and the line
  // names the problem alone (the disabled buttons keep the counts last seen).
  forgetRepoPrompts(true);
  repo.view = connected({ incoming: [change()], outgoing, latest: commit('2222222222222'), pushBlocked: PULL_FIRST, problem: 'Couldn’t reach the repo.' });
  page = renderRepo();
  assert.doesNotMatch(sideHead(page, 'repo-outgoing'), /after Pull/);
  assert.equal(textOf(findById(page, 'repo-state')), 'Couldn’t reach the repo');
});

test('This computer is at names its commit without a time (Activity says when it got there); Repo’s latest keeps its time', () => {
  forgetRepoPrompts(true);
  repo.view = connected({ incoming: [change()], latest: commit('2222222222222', 'Newer'), pushBlocked: PULL_FIRST });
  const [base, latest] = renderRepo().querySelector('.repo-facts')!.querySelectorAll('dd');
  assert.deepEqual([textOf(base), base!.querySelector('.repo-when')], ['1111111 Update', null]);
  assert.ok(latest!.querySelector('.repo-when'), 'Repo’s latest says when its commit was made');
});

test('Check again runs loadRepo(true), shows an in-sight quiet note that stays until Check again finds something new, Pull or leaving the page, and lands focus and announcement after a joined check', async t => {
  app.page = 'repo';
  app.busy = undefined;
  setRenderer(() => { renderRepo(); });

  // Disabled when read-only.
  forgetRepoPrompts(true);
  repo.view = connected({ access: { allowed: false, reason: 'Preview only.' } });
  const roButton = findById(renderRepo(), 'repo-check');
  assert.ok(roButton, 'Check again is shown when up to date in preview');
  assert.equal(roButton.attrs.disabled, '', 'Check again is disabled when read-only');

  // Clicking Check again runs api().repo(true), disables the button while in flight, shows the in-sight note, and restores keyboard focus.
  const calls: boolean[] = [];
  let finishFetch: ((view: RepoView) => void) | undefined;
  let nextView: ConnectedRepoView = connected();
  api.repo = async check => {
    calls.push(!!check);
    if (!check) return repo.view ?? nextView;
    return await new Promise<RepoView>(resolve => { finishFetch = resolve; });
  };
  forgetRepoPrompts(true);
  repo.view = connected();
  renderRepo();
  const checkBtn = findById(rendered, 'repo-check');
  assert.ok(checkBtn);
  assert.equal(textOf(checkBtn), 'Check again');
  assert.equal(checkBtn.attrs.disabled, undefined);
  assert.equal(findById(rendered, 'repo-checked-note'), undefined, 'no quiet note before Check again is pressed');

  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    checkBtn.onclick!({ detail: 0 });
    await settled();
    assert.deepEqual(calls, [false, true]);
    assert.equal(repo.checking, true);
    assert.equal(findById(rendered, 'repo-check')?.attrs.disabled, '', 'Check again is disabled while checking');

    finishFetch!(connected({ checkedAt: '2026-11-27T10:05:00.000Z' }));
    await settled();
    assert.equal(repo.checking, false);
    assert.equal(announcement.textContent, 'Checked the repo: up to date.');
    assert.equal(textOf(findById(rendered, 'repo-checked-note')), 'Checked just now: nothing new.');
    assert.equal(findById(rendered, 'repo-check')?.focused, 1, 'keyboard Check again returns focus to #repo-check when still up to date');

    // The note has no timer: it is still there a minute on.
    t.mock.timers.tick(60_000);
    assert.equal(textOf(findById(rendered, 'repo-checked-note')), 'Checked just now: nothing new.', 'quiet note stays a minute on');
  } finally {
    t.mock.timers.reset();
  }

  // When Check again discovers a new commit, #repo-check goes away, no quiet note shows, and keyboard focus moves to #repo-state.
  calls.length = 0;
  nextView = connected({ incoming: [change()], latest: commit('2222222222222'), pushBlocked: PULL_FIRST });
  findById(rendered, 'repo-check')!.onclick!({ detail: 0 });
  await settled();
  finishFetch!(nextView);
  await settled();
  assert.equal(findById(rendered, 'repo-check'), undefined, 'Check again disappears once changes are found');
  assert.equal(findById(rendered, 'repo-checked-note'), undefined, 'the quiet note goes when Check again finds something new');
  // The status bar says only that there is something to move: the state line and the buttons give the counts.
  assert.equal(announcement.textContent, 'Checked the repo: changes to pull or push.');
  assert.equal(findById(rendered, 'repo-state')?.focused, 1, 'keyboard Check again moves focus to #repo-state when #repo-check goes away');

  // An overlapping loadRepo(false) joining an in-flight keyboard Check again draws enabled #repo-check, announces, shows the quiet note and lands focus.
  const currentView = connected();
  api.repo = async check => {
    if (!check) return currentView;
    return await new Promise<RepoView>(resolve => { finishFetch = resolve; });
  };
  forgetRepoPrompts(true);
  repo.view = currentView;
  renderRepo();
  announcement.textContent = '';
  findById(rendered, 'repo-check')!.onclick!({ detail: 0 });
  await settled();
  assert.equal(repo.checking, true);
  const joined = loadRepo(false);
  finishFetch!(currentView);
  await joined;
  await settled();
  assert.equal(repo.checking, false);
  assert.equal(findById(rendered, 'repo-check')?.attrs.disabled, undefined);
  assert.equal(findById(rendered, 'repo-check')?.focused, 1, 'keyboard focus lands once the joining read enables #repo-check');
  assert.equal(announcement.textContent, 'Checked the repo: up to date.');
  assert.equal(textOf(findById(rendered, 'repo-checked-note')), 'Checked just now: nothing new.');
  // Leaving the page lets it go: the page opened again has none of it.
  showPage('library');
  showPage('repo');
  await settled();
  assert.equal(findById(renderRepo(), 'repo-checked-note'), undefined, 'the quiet note goes when the page is left');
  forgetRepoPrompts(true);
});

test('connected Git repo groups Show in folder beside Check again only when up to date, keeps it in .repo-where elsewhere, and calls showFile(localPath)', () => {
  forgetRepoPrompts(true);
  shownFiles.length = 0;
  repo.view = connected();
  const upToDate = renderRepo();
  const upInSync = findNode(upToDate, el => el.classList.contains('repo-in-sync'))!;
  const upWhere = findNode(upToDate, el => el.classList.contains('repo-where'))!;
  assert.ok(findById(upInSync, 'repo-show-folder') && findById(upInSync, 'repo-check'), 'up-to-date groups Show in folder beside Check again in .repo-in-sync');
  assert.equal(findById(upWhere, 'repo-show-folder'), undefined, 'up-to-date omits duplicate Show in folder inside .repo-where');

  for (const view of [
    connected({ outgoing: [change()] }),
    connected({ branchGone: true }),
    connected({ latest: commit('2222222222222'), pushBlocked: 'Pull first.' }),
    connected({ held: 'Plugins record has a problem.' }),
    connected({ problem: 'Couldn’t reach the repo.' }),
  ]) {
    repo.view = view;
    const page = renderRepo();
    const where = findNode(page, el => el.classList.contains('repo-where'))!;
    const inSync = findNode(page, el => el.classList.contains('repo-in-sync'));
    const btn = findById(where, 'repo-show-folder');
    assert.ok(btn, 'non-up-to-date phases keep #repo-show-folder inside .repo-where');
    assert.equal(inSync ? findById(inSync, 'repo-show-folder') : undefined, undefined, 'non-up-to-date phases do not move #repo-show-folder into .repo-in-sync');
    assert.equal(textOf(btn), 'Show in folder');
    assert.match(String(btn.attrs['aria-label'] ?? ''), /Show in folder.*this computer’s copy/i);
  }
  const clonePath = '/tmp/custom-home/.central-knot/repo';
  repo.view = connected({ localPath: clonePath });
  const page = renderRepo();
  findById(page, 'repo-show-folder')!.click();
  assert.deepEqual(shownFiles, [clonePath]);
});
