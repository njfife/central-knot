// MCP sign-in page file marks and inline entry panel (mcpsigninpage.ts): own servers (managed with a capitalised name or
// found) and plugin servers get the file mark after their name and open their entry in a full-width table row under that row
// (a server of your own sharing a plugin server's name opens its own entry); an open panel is forgotten on an empty or
// no-managed-tools draw.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellKey, followView, signinKey, signinRows } from '../src/mcpsignin.ts';
import { timeOrDay } from '../src/model.ts';
import type { HarnessId, HomeView, LibraryFacts, SigninAnswer } from '../src/types.ts';
import { findById, findNode, installDom, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
let checkHandler: (tool: HarnessId, home: string, names: string[]) => Promise<SigninAnswer | null> = async () => null;
let startHandler: (tool: HarnessId, home: string, row: string, copy: string) => Promise<unknown> = async () => ({ signedIn: true });
installDom({
  serverEntry: async (_home: string, key: string) => ({ files: ['.claude.json'], directory: '/tmp/signin-page', holder: 'mcpServers', text: `"${key}": { "url": "https://own.example/${key}" }` }),
  pluginItemTexts: async (plugin: string, _market: string, _kind: string, name: string) => [{ tool: 'claude-cli', text: `{\n  "url": "https://plugin.example/${plugin}/${name}"\n}` }],
  checkSignin: (tool: HarnessId, home: string, names: string[]) => checkHandler(tool, home, names),
  startSignin: (tool: HarnessId, home: string, row: string, copy: string) => startHandler(tool, home, row, copy),
}, { byId: id => (rendered ? findById(rendered, id) ?? null : null) });
// In the order the page's entry (renderer.ts) loads them: settingspage.ts first.
await import('../src/settingspage.ts');
const { setRenderer, state } = await import('../src/app.ts');
const { mcpSigninPage } = await import('../src/mcpsigninpage.ts');

const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
const fact = (name: string): LibraryFacts => {
  const key = name.toLowerCase();
  return {
    key, name, description: '', on: key === 'oauth', except: [], cannot: {}, edited: [],
    copies: {
      'claude-cli': { folder: name, hash: `${key}#1`, directory: '/tmp/signin-page/.claude.json' },
      ...(key === 'oauth' ? { 'codex-cli': { folder: name, hash: `${key}#1`, directory: '/tmp/signin-page/.codex/config.toml' } } : {}),
    },
  } as unknown as LibraryFacts;
};
const makeHome = (empty = false, managed: HarnessId[] = tools): HomeView => {
  const kind = { tools: managed, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
  const stored = { key: 'oauth', name: 'OAuth', on: true, hash: 'oauth#1', versions: [], except: [], applied: {}, own: {} };
  return {
    home: '/tmp/signin-page', mode: 'custom', label: 'Test', readId: 1, syncOn: true,
    snapshots: tools.map(harness => ({ harness, probe: { state: 'ok' } })),
    sync: { managed, present: tools, leftOut: tools.filter(tool => !managed.includes(tool)), access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
    skills: kind, agents: kind,
    mcp: { ...kind, items: empty ? [] : [fact('OAuth'), fact('plain'), fact('issues')], library: empty ? {} : { oauth: stored } },
    pluginItems: empty ? [] : [{ tool: 'claude-cli', plugin: 'tracker', marketName: 'probe-market', version: '1.0.0', listed: true, items: [{ kind: 'mcp', name: 'issues', description: '', runs: 'http://127.0.0.1:47212/mcp' }] }],
  } as unknown as HomeView;
};

const draw = () => (rendered = mcpSigninPage() as unknown as FakeNode);
setRenderer(() => { draw(); });
state.page = 'mcpsignin';
const bodyRows = (page: FakeNode) => (findNode(page, el => el.tag === 'tbody')?.children ?? []) as FakeNode[];
const rowById = (page: FakeNode, id: string) => bodyRows(page).find(tr => tr.dataset.row === id)!;

test('MCP sign-in marks own servers and plugin servers, opens each row’s own entry in a full-width row under it, and forgets it when drawn without managed tools or servers', async () => {
  state.home = makeHome();
  state.mcpSignin = { home: state.home.home, columns: {} };
  let page = draw();
  const markOf = (id: string) => findNode(rowById(page, id), el => el.classList.contains('row-file-btn'));
  const pluginIssues = 'tracker@probe-market/issues';
  assert.deepEqual(['oauth', 'plain', 'issues', pluginIssues].map(id => !!markOf(id)), [true, true, true, true]);
  markOf('oauth')!.click();
  page = draw();
  const afterOauth = bodyRows(page);
  const fileRow = afterOauth[afterOauth.indexOf(rowById(page, 'oauth')) + 1];
  const fileCell = fileRow?.children[0] as FakeNode | undefined;
  assert.deepEqual([rowById(page, 'oauth').classList.contains('file-anchored'), fileRow?.classList.contains('signin-file'), fileCell?.tag, fileCell?.attrs.colspan, !!findById(fileCell, 'file-panel-mcpsignin')],
    [true, true, 'td', '3', true]);
  // Own `issues` opens his entry; plugin `issues` opens the plugin's formatted entry naming the plugin and its version.
  markOf('issues')!.click();
  await new Promise(done => setImmediate(done));
  page = draw();
  assert.deepEqual([textOf(findNode(findById(page, 'file-panel-mcpsignin'), el => el.tag === 'pre')), !!findNode(findById(page, 'file-panel-mcpsignin'), el => el.classList.contains('file-open-foot'))],
    ['"issues": { "url": "https://own.example/issues" }', true]);
  markOf(pluginIssues)!.click();
  await new Promise(done => setImmediate(done));
  page = draw();
  const afterPlugin = bodyRows(page);
  const pluginFileRow = afterPlugin[afterPlugin.indexOf(rowById(page, pluginIssues)) + 1];
  const pluginPanel = findById(pluginFileRow, 'file-panel-mcpsignin');
  assert.deepEqual([rowById(page, pluginIssues).classList.contains('file-anchored'), pluginFileRow?.classList.contains('signin-file'), (pluginFileRow?.children[0] as FakeNode | undefined)?.attrs.colspan,
    textOf(findNode(pluginPanel, el => el.classList.contains('file-open-now'))), textOf(findNode(pluginPanel, el => el.classList.contains('file-open-name'))), textOf(findNode(pluginPanel, el => el.tag === 'pre'))],
  [true, true, '3', 'tracker 1.0.0', 'Claude Code’s copy', '{\n  "url": "https://plugin.example/tracker/issues"\n}']);
  // Drawing with no managed tools (the early return) or no servers forgets the open panel on the same home and visit.
  for (const gone of [makeHome(false, []), makeHome(true)]) {
    if (!findById(page, 'file-panel-mcpsignin')) markOf('oauth')!.click();
    state.home = gone;
    draw();
    state.home = makeHome();
    page = draw();
    assert.equal(bodyRows(page).filter(tr => tr.classList.contains('signin-file')).length, 0);
  }
});

test('MCP sign-in renders the shared pluginTag on plugin rows and muted .signin-when beside Signed in', () => {
  state.home = makeHome();
  const oauth = signinRows(state.home).find(row => row.id === 'oauth')!;
  const at = '2026-11-27T10:05:00Z', expectedWhen = timeOrDay(at);
  state.mcpSignin = {
    home: state.home.home,
    columns: {},
    signins: { [signinKey('codex-cli', oauth.id)]: { tool: 'codex-cli', row: oauth.id, copy: cellKey(oauth, oauth.cells['codex-cli']!), at, end: { signedIn: true } } },
  };
  const page = draw();
  const pluginRow = rowById(page, 'tracker@probe-market/issues');
  const tag = findNode(pluginRow, el => el.classList.contains('row-tag') && el.classList.contains('row-part'));
  assert.deepEqual([!!tag, tag?.attrs.title, textOf(tag), !!findNode(tag, el => el.tag === 'svg'), !!findNode(pluginRow, el => el.classList.contains('signin-plugin')), !!findNode(rowById(page, 'issues'), el => el.classList.contains('row-tag'))],
    [true, 'From the plugin tracker', 'from tracker', true, false, false]);
  const words = findNode(findById(page, 'signin-cell-codex-cli-oauth'), el => el.classList.contains('signin-words'));
  const when = findNode(words, el => el.classList.contains('signin-when'));
  assert.deepEqual([!!when, textOf(when), textOf(words)], [true, expectedWhen, `Signed in ${expectedWhen}`]);
});

test('MCP sign-in wraps column heads in .signin-head-box, gives each session-only column In a session + (?), hides repeated Signed-in time, and tightens wording', () => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'];
  const full = makeHome(false, allTools);
  full.snapshots = allTools.map(harness => ({ harness, probe: { state: 'ok' } })) as unknown as HomeView['snapshots'];
  full.mcp.items[0].copies['copilot-cli'] = { folder: 'OAuth', hash: 'oauth#1', directory: '/tmp/signin-page/.copilot/mcp-config.json' } as never;
  full.mcp.items[0].copies['antigravity-cli'] = { folder: 'OAuth', hash: 'oauth#1', directory: '/tmp/signin-page/.gemini/config/mcp_config.json' } as never;
  state.home = full;
  const rows = signinRows(state.home), oauth = rows.find(row => row.id === 'oauth')!;
  const today = (minutes: number, seconds = 0) => { const d = new Date(); d.setHours(10, minutes, seconds, 0); return d.toISOString(); };
  const asked = (tool: HarnessId) => rows.flatMap(row => (row.cells[tool] ? [cellKey(row, row.cells[tool]!)] : []));
  state.mcpSignin = {
    home: state.home.home,
    columns: {
      'codex-cli': { at: today(0, 10), answer: { servers: { OAuth: { is: 'needs-sign-in' }, plain: { is: 'not-known' } } }, asked: asked('codex-cli') },
      'claude-cli': { at: today(0, 12), answer: { servers: { OAuth: { is: 'needs-sign-in' } } }, asked: asked('claude-cli') },
    },
    signins: { [signinKey('codex-cli', oauth.id)]: { tool: 'codex-cli', row: oauth.id, copy: cellKey(oauth, oauth.cells['codex-cli']!), at: today(0, 45), end: { signedIn: true } } },
  };
  let page = draw();
  // Every column head wraps its tool name and bottom control/session label in .signin-head-box.
  const headOf = (tool: HarnessId) => findNode(page, el => el.tag === 'th' && el.dataset.tool === tool)!;
  for (const tool of allTools) {
    const box = headOf(tool).children[0] as FakeNode | undefined;
    assert.equal(box?.classList.contains('signin-head-box'), true, tool);
    assert.equal(!!findNode(box, el => el.classList.contains('signin-tool')), true, tool);
  }
  const labelText = (el: FakeNode | undefined): string => (el?.children ?? []).map(c => (typeof c === 'string' ? c : c && typeof c === 'object' && 'classList' in c ? ((c as FakeNode).classList.contains('info-wrap') ? '' : labelText(c as FakeNode)) : '')).join('').trim();
  // Both session-only columns show "In a session" and each carries its own (?) with its instruction and • / blank meaning.
  assert.deepEqual([labelText(findNode(headOf('copilot-cli'), el => el.classList.contains('signin-when'))),
    labelText(findNode(headOf('antigravity-cli'), el => el.classList.contains('signin-when')))], ['In a session', 'In a session']);
  assert.equal(textOf(findById(page, 'signin-session-copilot-cli-card')), 'Sign in inside a session with /mcp auth <name>. • means the tool has the server; blank means it doesn’t.');
  assert.equal(textOf(findById(page, 'signin-session-antigravity-cli-card')), 'Sign-in shows only inside a session. • means the tool has the server; blank means it doesn’t.');
  // Signed in omits .signin-when when its time matches the column header's time (ownTime, or Check all's time),
  // and keeps .signin-when while Checking… or a check failure replaces the column header time.
  const codexOauth = () => findNode(findById(page, 'signin-cell-codex-cli-oauth'), el => el.classList.contains('signin-words'));
  assert.deepEqual([!!findNode(codexOauth(), el => el.classList.contains('signin-when')), textOf(codexOauth())], [false, 'Signed in']);
  state.mcpSignin.all = today(0, 50);
  page = draw();
  assert.deepEqual([!!findNode(codexOauth(), el => el.classList.contains('signin-when')), textOf(codexOauth())], [false, 'Signed in']);
  // Checkable headers with no own time reserve height with an aria-hidden .signin-when-slot.
  const codexSlot = findNode(headOf('codex-cli'), el => el.classList.contains('signin-when-slot'));
  assert.deepEqual([!!codexSlot, codexSlot?.attrs['aria-hidden'], !!findNode(headOf('codex-cli'), el => el.classList.contains('signin-when'))], [true, 'true', false]);
  state.mcpSignin.checking = { tool: 'codex-cli', asked: [] };
  page = draw();
  assert.deepEqual([!!findNode(codexOauth(), el => el.classList.contains('signin-when')), textOf(codexOauth())], [true, `Signed in ${timeOrDay(today(0, 45))}`]);
  state.mcpSignin.checking = undefined;
  state.mcpSignin.failed = { 'codex-cli': 'Refused' };
  page = draw();
  assert.deepEqual([!!findNode(codexOauth(), el => el.classList.contains('signin-when')), textOf(codexOauth())], [true, `Signed in ${timeOrDay(today(0, 45))}`]);
  delete state.mcpSignin.failed;
  // When the sign-in time differs from the header time, muted .signin-when stays.
  state.mcpSignin.signins![signinKey('codex-cli', oauth.id)].at = today(5);
  page = draw();
  assert.deepEqual([!!findNode(codexOauth(), el => el.classList.contains('signin-when')), textOf(codexOauth())], [true, `Signed in ${timeOrDay(today(5))}`]);
  // Quiet cell wording: Not reported, Can't tell with hover title, and count without "At least" (At least moved to its (?)).
  assert.equal(textOf(findNode(findById(page, 'signin-cell-claude-cli-plain'), el => el.classList.contains('signin-words'))), 'Not reported');
  full.mcp.items[1].copies['codex-cli'] = { folder: 'plain', hash: 'plain#1', directory: '/tmp/signin-page/.codex/config.toml' } as never;
  delete state.mcpSignin.columns['codex-cli'];
  // Codex unchecked: 1 sign-in needed in Claude Code, "At least 1: still to check Codex" behind the (?).
  page = draw();
  assert.equal(labelText(findById(page, 'signin-needed')), '1 sign-in needed');
  assert.equal(textOf(findById(page, 'signin-needed-mark-card')), 'At least 1: still to check Codex');
  // Codex checked with not-known on plain: "Can’t tell" with full sentence as title.
  state.mcpSignin.columns['codex-cli'] = { at: today(0, 10), answer: { servers: { OAuth: { is: 'needs-sign-in' }, plain: { is: 'not-known' } } },
    asked: signinRows(full).flatMap(row => (row.cells['codex-cli'] ? [cellKey(row, row.cells['codex-cli']!)] : [])) };
  page = draw();
  const cantTell = findById(page, 'signin-cell-codex-cli-plain')!;
  assert.deepEqual([textOf(findNode(cantTell, el => el.classList.contains('signin-words'))), cantTell.attrs.title],
    ['Can’t tell', 'Codex can’t tell if it needs a sign-in']);
});

test('MCP sign-in wires Copilot CLI Check on Linux actual homes, reverts head+cells+count+Connected card+Check all together on fallback, rechecks between Check all turns, and fences stale Refresh replies', async () => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'antigravity-cli'];
  const mkActual = (copilotVersion = '1.0.114'): HomeView => {
    const kind = { tools: allTools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
    return {
      home: '/tmp/signin-actual', mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
      snapshots: [
        { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
        { harness: 'copilot-cli', probe: { state: 'ok', version: copilotVersion } },
        { harness: 'antigravity-cli', probe: { state: 'ok', version: '1.5.14' } },
      ],
      sync: { managed: allTools, present: allTools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
      skills: kind, agents: kind,
      mcp: {
        ...kind,
        items: [
          { key: 'plain', name: 'plain', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http', copies: { 'claude-cli': { folder: 'plain', hash: 'p#1', transport: 'http', remoteUrl: true }, 'copilot-cli': { folder: 'plain', hash: 'p#1', transport: 'http', remoteUrl: true }, 'antigravity-cli': { folder: 'plain', hash: 'p#1', transport: 'http' } } },
          { key: 'exp', name: 'exp', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http', copies: { 'copilot-cli': { folder: 'exp', hash: 'e#1', transport: 'http', remoteUrl: true } } },
          { key: 'notes', name: 'notes', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'stdio', copies: { 'copilot-cli': { folder: 'notes', hash: 'n#1', transport: 'stdio' } } },
        ],
        library: {},
      },
      pluginItems: [],
    } as unknown as HomeView;
  };
  const labelText = (el: FakeNode | undefined): string => (el?.children ?? []).map(c => (typeof c === 'string' ? c : c && typeof c === 'object' && 'classList' in c ? ((c as FakeNode).classList.contains('info-wrap') ? '' : labelText(c as FakeNode)) : '')).join('').trim();
  const flush = () => new Promise(done => setImmediate(done));

  state.home = mkActual('1.0.114');
  state.mcpSignin = { home: state.home.home, columns: {} };
  let page = draw();
  assert.ok(findById(page, 'signin-check-copilot-cli'), 'Copilot CLI has Check button on Linux actual home >= 1.0.113');
  assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-plain'), el => el.classList.contains('signin-words'))), 'Not checked');
  assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-notes'), el => el.classList.contains('signin-words'))), '•');

  // Protocol-4 check: expired + connected, Connected card names Copilot CLI, count includes expired.
  const calls: [HarnessId, string[]][] = [];
  checkHandler = async (tool, _home, names) => {
    calls.push([tool, names]);
    return { servers: { plain: { is: 'connected' }, exp: { is: 'expired' } } };
  };
  findById(page, 'signin-check-copilot-cli')!.click();
  await flush();
  page = rendered!;
  assert.deepEqual(calls, [['copilot-cli', ['exp', 'plain']]]);
  assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-words'))), 'Sign-in expired');
  assert.equal(findById(page, 'signin-cell-copilot-cli-exp')!.classList.contains('tone-warning'), true);
  assert.equal(textOf(findById(page, 'signin-connected-mark-card')), 'The server answered. Claude Code and Copilot CLI don’t say whether it needed a sign-in.');
  assert.equal(labelText(findById(page, 'signin-needed')), '1 sign-in needed');

  // Fallback reverts head, cells, count, Connected card, and Check all together in the same render.
  checkHandler = async (tool, _home, names) => {
    calls.push([tool, names]);
    return tool === 'copilot-cli'
      ? { fallback: true, reason: 'unsupported-protocol', version: '1.0.114' }
      : { servers: { plain: { is: 'connected' } } };
  };
  findById(page, 'signin-check-copilot-cli')!.click();
  await flush();
  page = rendered!;
  assert.equal(findById(page, 'signin-check-copilot-cli'), undefined);
  assert.ok(findById(page, 'signin-session-copilot-cli'));
  assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-words'))), '•');
  assert.equal(findById(page, 'signin-needed'), undefined);
  // Check all omits Copilot CLI after fallback, and Connected card stops naming Copilot CLI.
  calls.length = 0;
  findById(page, 'signin-check-all')!.click();
  await flush();
  page = rendered!;
  assert.deepEqual(calls.map(([t]) => t), ['claude-cli']);
  assert.equal(textOf(findById(page, 'signin-connected-mark-card')), 'The server answered. Claude Code doesn’t say whether it needed a sign-in.');

  // Explicit Refresh clears fallback even at same version; rechecking between Check all turns skips Copilot if version drops mid-flight.
  followView(state.mcpSignin, state.home, { refresh: true });
  page = draw();
  assert.ok(findById(page, 'signin-check-copilot-cli'));
  let finishClaude!: (ans: SigninAnswer) => void;
  calls.length = 0;
  checkHandler = async (tool, _home, names) => {
    calls.push([tool, names]);
    if (tool === 'claude-cli') return new Promise(resolve => { finishClaude = resolve; });
    return { servers: { plain: { is: 'connected' } } };
  };
  findById(page, 'signin-check-all')!.click();
  // Downgrade Copilot snapshot while Claude is running in Check all.
  state.home = mkActual('1.0.112');
  followView(state.mcpSignin, state.home);
  finishClaude({ servers: { plain: { is: 'connected' } } });
  await flush();
  await flush();
  assert.deepEqual(calls.map(([t]) => t), ['claude-cli'], 'Check all rechecks capability between turns and skips now-ineligible Copilot');

  // Fencing: explicit Refresh while Copilot check is in flight discards the late reply.
  state.home = mkActual('1.0.114');
  state.mcpSignin = { home: state.home.home, columns: {} };
  page = draw();
  let finishCopilot!: (ans: SigninAnswer) => void;
  checkHandler = async () => new Promise(resolve => { finishCopilot = resolve; });
  findById(page, 'signin-check-copilot-cli')!.click();
  followView(state.mcpSignin, state.home, { refresh: true });
  finishCopilot({ fallback: true, reason: 'unsupported-protocol', version: '1.0.114' });
  await flush();
  assert.equal(state.mcpSignin.columns['copilot-cli'], undefined, 'late reply after Refresh invalidation is discarded');
});

test('Check all skips Copilot CLI cleanly while a sign-in is active (before start or started mid-batch) without calling main, setting an error, or stamping Check all', async () => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const kind = { tools: allTools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
  const actualHome = {
    home: '/tmp/signin-actual-busy', mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
    snapshots: [
      { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
      { harness: 'copilot-cli', probe: { state: 'ok', version: '1.0.114' } },
      { harness: 'codex-cli', probe: { state: 'ok', version: '0.172.0' } },
    ],
    sync: { managed: allTools, present: allTools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
    skills: kind, agents: kind,
    mcp: {
      ...kind,
      items: [{
        key: 'oauth', name: 'oauth', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
        copies: {
          'claude-cli': { folder: 'oauth', hash: 'o#1', transport: 'http', remoteUrl: true },
          'copilot-cli': { folder: 'oauth', hash: 'o#1', transport: 'http', remoteUrl: true },
          'codex-cli': { folder: 'oauth', hash: 'o#1', transport: 'http', remoteUrl: true },
        },
      }],
      library: {},
    },
    pluginItems: [],
  } as unknown as HomeView;
  const flush = () => new Promise(done => setImmediate(done));
  const oauthRow = signinRows(actualHome)[0]!;
  const codexAsked = [cellKey(oauthRow, oauthRow.cells['codex-cli']!)];

  // (a) Sign in active before clicking Check all: Claude and Codex run; Copilot is skipped without IPC, error, or Check all stamp.
  state.home = actualHome;
  state.mcpSignin = {
    home: actualHome.home,
    columns: { 'codex-cli': { at: '2026-11-29T10:00:00Z', answer: { servers: { oauth: { is: 'needs-sign-in' } } }, asked: codexAsked } },
  };
  let finishSignin!: (end: unknown) => void;
  startHandler = () => new Promise(resolve => { finishSignin = resolve; });
  let page = draw();
  findById(page, 'signin-act-codex-cli-oauth')!.click();
  page = rendered!;
  assert.equal(findById(page, 'signin-check-copilot-cli')!.attrs.disabled, '');
  const calls: HarnessId[] = [];
  checkHandler = async tool => {
    calls.push(tool);
    if (tool === 'copilot-cli') throw new Error('Another sign-in is running');
    return { servers: { oauth: { is: 'connected' } } };
  };
  findById(page, 'signin-check-all')!.click();
  await flush();
  await flush();
  page = rendered!;
  assert.deepEqual(calls, ['claude-cli', 'codex-cli']);
  assert.equal(state.mcpSignin.failed?.['copilot-cli'], undefined);
  assert.equal(state.mcpSignin.all, undefined);
  assert.equal(findById(page, 'signin-checked'), undefined);
  assert.equal(findById(page, 'signin-when-copilot-cli'), undefined);
  finishSignin({ signedIn: true });
  await flush();

  // (b) Sign in starts during Claude's check before Check all reaches Copilot: skips Copilot cleanly, runs Codex, no error, no Check all stamp.
  state.mcpSignin = {
    home: actualHome.home,
    columns: { 'codex-cli': { at: '2026-11-29T10:00:00Z', answer: { servers: { oauth: { is: 'needs-sign-in' } } }, asked: codexAsked } },
  };
  startHandler = () => new Promise(resolve => { finishSignin = resolve; });
  let finishClaude!: (ans: SigninAnswer) => void;
  calls.length = 0;
  checkHandler = async tool => {
    calls.push(tool);
    if (tool === 'claude-cli') return new Promise(resolve => { finishClaude = resolve; });
    if (tool === 'copilot-cli') throw new Error('Another sign-in is running');
    return { servers: { oauth: { is: 'connected' } } };
  };
  page = draw();
  findById(page, 'signin-check-all')!.click();
  page = rendered!;
  assert.equal(state.mcpSignin.checking?.tool, 'claude-cli');
  // While Claude is checking, start a Codex sign-in.
  findById(page, 'signin-act-codex-cli-oauth')!.click();
  finishClaude({ servers: { oauth: { is: 'connected' } } });
  await flush();
  await flush();
  page = rendered!;
  assert.deepEqual(calls, ['claude-cli', 'codex-cli']);
  assert.equal(state.mcpSignin.failed?.['copilot-cli'], undefined);
  assert.equal(state.mcpSignin.all, undefined);
  assert.equal(findById(page, 'signin-checked'), undefined);
  assert.ok(state.mcpSignin.columns['claude-cli']);
  assert.ok(state.mcpSignin.columns['codex-cli']);
  finishSignin({ signedIn: true });
  await flush();
});

test('MCP sign-in discards stale Copilot sign-in completion (Signed in or Try again) after Refresh discovers a new version while keeping live Stop until it ends', async () => {
  const allTools: HarnessId[] = ['copilot-cli'];
  const mkActual = (copilotVersion: string): HomeView => {
    const kind = { tools: allTools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
    return {
      home: '/tmp/signin-stale-copilot', mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
      snapshots: [{ harness: 'copilot-cli', probe: { state: 'ok', version: copilotVersion } }],
      sync: { managed: allTools, present: allTools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
      skills: kind, agents: kind,
      mcp: {
        ...kind,
        items: [{
          key: 'exp', name: 'exp', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
          copies: { 'copilot-cli': { folder: 'exp', hash: 'e#1', transport: 'http', remoteUrl: true } },
        }],
        library: {},
      },
      pluginItems: [],
    } as unknown as HomeView;
  };
  const flush = () => new Promise(done => setImmediate(done));

  for (const outcome of [{ signedIn: true }, { unfinished: 'Copilot CLI reported that sign-in failed.' }] as const) {
    const h114 = mkActual('1.0.114'), h115 = mkActual('1.0.115');
    const [expRow] = signinRows(h114);
    state.home = h114;
    state.mcpSignin = {
      home: h114.home,
      copilotVersion: '1.0.114',
      columns: {
        'copilot-cli': {
          at: '2026-11-29T10:00:00Z',
          answer: { servers: { exp: { is: 'expired' as const } } },
          asked: [cellKey(expRow, expRow.cells['copilot-cli']!)],
          version: '1.0.114',
        },
      },
    };
    let finishSignin!: (end: unknown) => void;
    startHandler = () => new Promise(resolve => { finishSignin = resolve; });
    let page = draw();
    assert.equal(textOf(findById(page, 'signin-act-copilot-cli-exp')), 'Sign in');
    findById(page, 'signin-act-copilot-cli-exp')!.click();
    page = rendered!;
    assert.equal(textOf(findById(page, 'signin-act-copilot-cli-exp')), 'Stop');

    // Refresh discovers a new Copilot CLI version while Sign in is still running: live Stop stays visible.
    state.home = h115;
    followView(state.mcpSignin, h115, { refresh: true });
    page = draw();
    assert.equal(textOf(findById(page, 'signin-act-copilot-cli-exp')), 'Stop');

    // Once the stale sign-in completes, neither Signed in nor Try again nor the sign-in count is restored.
    finishSignin(outcome);
    await flush();
    page = rendered!;
    assert.equal(state.mcpSignin.signins?.[signinKey('copilot-cli', 'exp')], undefined);
    assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-words'))), 'Not checked');
    assert.equal(findById(page, 'signin-act-copilot-cli-exp'), undefined);
    assert.equal(findById(page, 'signin-needed'), undefined);
  }

  // Same-version Refresh preserves a non-fallback Signed in completion while still discarding a late fallback.
  {
    const h114 = mkActual('1.0.114');
    const [expRow] = signinRows(h114);
    const seedChecks = () => ({
      home: h114.home,
      copilotVersion: '1.0.114',
      columns: {
        'copilot-cli': {
          at: '2026-11-29T10:00:00Z',
          answer: { servers: { exp: { is: 'expired' as const } } },
          asked: [cellKey(expRow, expRow.cells['copilot-cli']!)],
          version: '1.0.114',
        },
      },
    });
    state.home = h114;
    state.mcpSignin = seedChecks();
    let finishSignin!: (end: unknown) => void;
    startHandler = () => new Promise(resolve => { finishSignin = resolve; });
    let page = draw();
    findById(page, 'signin-act-copilot-cli-exp')!.click();
    followView(state.mcpSignin, h114, { refresh: true });
    finishSignin({ signedIn: true });
    await flush();
    page = rendered!;
    assert.ok(textOf(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-words'))).startsWith('Signed in'));
    assert.equal(findById(page, 'signin-needed'), undefined);

    state.mcpSignin = seedChecks();
    startHandler = () => new Promise(resolve => { finishSignin = resolve; });
    page = draw();
    findById(page, 'signin-act-copilot-cli-exp')!.click();
    followView(state.mcpSignin, h114, { refresh: true });
    finishSignin({ fallback: true, reason: 'unexpected-server', version: '1.0.114' });
    await flush();
    page = rendered!;
    assert.ok(findById(page, 'signin-check-copilot-cli'), 'late fallback after same-version Refresh does not revert column to manual');
    assert.equal(state.mcpSignin.signins?.[signinKey('copilot-cli', 'exp')], undefined);
  }
});
