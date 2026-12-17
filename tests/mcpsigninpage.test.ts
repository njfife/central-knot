// MCP sign-in page file marks and inline entry panel (mcpsigninpage.ts): own servers (managed with a capitalised name or
// found) and plugin servers get the file mark after their name and open their entry in a full-width table row under that row
// (a server of your own sharing a plugin server's name opens its own entry); an open panel is forgotten on an empty or
// no-managed-tools draw.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyCopilotFallback, cellKey, followView, launchBlockedTools, neededInHome, signinKey, signinRows } from '../src/mcpsignin.ts';
import { entriesNow, libraryAction } from '../src/historyactions.ts';
import { timeOrDay } from '../src/model.ts';
import type { HarnessId, HomeView, LibraryFacts, SigninAnswer, SigninSaid } from '../src/types.ts';
import { findById, findNode, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
let checkHandler: (tool: HarnessId, home: string, names: string[]) => Promise<SigninAnswer | null> = async () => null;
let startHandler: (tool: HarnessId, home: string, row: string, copy: string) => Promise<unknown> = async () => ({ signedIn: true });
let keptWrites: [string, unknown][] = [];
let nextHomeView: HomeView | null = null;
installDom({
  serverEntry: async (_home: string, key: string) => ({ files: ['.claude.json'], directory: '/tmp/signin-page', holder: 'mcpServers', text: `"${key}": { "url": "https://own.example/${key}" }` }),
  pluginItemTexts: async (plugin: string, _market: string, _kind: string, name: string) => [{ tool: 'claude-cli', text: `{\n  "url": "https://plugin.example/${plugin}/${name}"\n}` }],
  checkSignin: (tool: HarnessId, home: string, names: string[]) => checkHandler(tool, home, names),
  startSignin: (tool: HarnessId, home: string, row: string, copy: string) => startHandler(tool, home, row, copy),
  keepSignin: async (home: string, records: unknown) => { keptWrites.push([home, records]); },
  selectHome: async () => nextHomeView,
  readUsage: async () => ({ at: '2026-11-29T00:00:00Z', tools: [] }),
  repo: async () => ({ connected: false }),
  sources: async () => ({ sources: [] }),
  pluginUpdates: async () => ({ updates: [] }),
}, { byId: id => (rendered ? findById(rendered, id) ?? null : null) });
// In the order the page's entry (renderer.ts) loads them: settingspage.ts first.
await import('../src/settingspage.ts');
const { drawPage, loadHome, pinnedRows, rerender, setRenderer, state, unpin } = await import('../src/app.ts');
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
// The legacy grid contract is exercised via its visible Compare tools action.
state.home = makeHome();
state.mcpSignin = { home: state.home.home, columns: {} };
findById(draw(), 'signin-compare')!.click();
setRenderer(() => { draw(); });
state.page = 'mcpsignin';
const bodyRows = (page: FakeNode) => (findNode(page, el => el.tag === 'tbody')?.children ?? []) as FakeNode[];
const rowById = (page: FakeNode, id: string) => bodyRows(page).find(tr => tr.dataset.row === id)!;
/** The table's bodies: the rows, then Local servers' fold and, opened, its rows. */
const bodies = (page: FakeNode) => (findNode(page, el => el.tag === 'table')?.children ?? []).filter(el => (el as FakeNode).tag === 'tbody') as FakeNode[];
/** The servers' ids in a body, in their order. */
const idsIn = (body: FakeNode | undefined) => ((body?.children ?? []) as FakeNode[]).flatMap(tr => (tr.dataset?.row ? [tr.dataset.row] : []));
/** Local servers opened or closed as its summary's press does (dom.ts fold ontoggle), the page drawn again: that page. */
const openLocal = (page: FakeNode, open = true) => {
  (findById(page, 'signin-local-fold') as unknown as { ontoggle: (event: unknown) => void }).ontoggle({ currentTarget: { open } });
  return rendered!;
};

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

test('MCP sign-in renders the shared pluginTag on plugin rows, the plugin’s name in a box of its own so a line breaks before it, and muted .signin-when beside Signed in', () => {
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
  assert.deepEqual([!!tag, tag?.attrs.title, textOf(tag), textOf(findNode(tag, el => el.classList.contains('row-tag-name'))), !!findNode(tag, el => el.tag === 'svg'), !!findNode(pluginRow, el => el.classList.contains('signin-plugin')), !!findNode(rowById(page, 'issues'), el => el.classList.contains('row-tag'))],
    [true, 'From the plugin tracker', 'from tracker', 'tracker', true, false, false]);
  const words = findNode(findById(page, 'signin-cell-codex-cli-oauth'), el => el.classList.contains('signin-words'));
  const when = findNode(words, el => el.classList.contains('signin-when'));
  const ok = findNode(words, el => el.classList.contains('signin-ok'));
  assert.deepEqual([!!when, textOf(when), textOf(findById(page, 'signin-ok-codex-cli-oauth-card')), ok?.tag, ok?.attrs['aria-label'], findById(page, 'signin-cell-codex-cli-oauth')?.attrs.title],
    [true, expectedWhen, 'Signed in', 'button', 'Signed in', 'Signed in']);
  // Signed in draws the quiet check icon inside .signin-ok with accessible label Signed in.
  const check = ok?.children[0] as FakeNode | undefined;
  assert.deepEqual([check?.tag, check?.className], ['svg', 'icon ']);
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
  assert.equal(textOf(findById(page, 'signin-session-copilot-cli-card')), 'Sign in inside a session with /mcp auth <name>. — means the tool has the server; Local means a local server; blank means it doesn’t.');
  assert.equal(textOf(findById(page, 'signin-session-antigravity-cli-card')), 'Sign-in shows only inside a session. — means the tool has the server; Local means a local server; blank means it doesn’t.');
  // Signed in omits .signin-when only when its time matches visible Check all summary (`all`),
  // keeping .signin-when when per-tool time is tooltip-only or while Checking… / a check failure stands.
  const codexOauth = () => findNode(findById(page, 'signin-cell-codex-cli-oauth'), el => el.classList.contains('signin-words'));
  const signedSummary = () => [!!findNode(codexOauth(), el => el.classList.contains('signin-when')), findNode(codexOauth(), el => el.classList.contains('signin-ok'))?.attrs['aria-label'], textOf(findNode(codexOauth(), el => el.classList.contains('signin-when')))];
  assert.deepEqual(signedSummary(), [true, 'Signed in', timeOrDay(today(0, 45))]);
  state.mcpSignin.all = today(0, 50);
  page = draw();
  assert.deepEqual(signedSummary(), [false, 'Signed in', '']);
  // Compact checkable headers omit any .signin-when-slot or visible .signin-when and carry Checked time in the Check button tooltip.
  assert.deepEqual([!!findNode(headOf('codex-cli'), el => el.classList.contains('signin-when-slot')), !!findNode(headOf('codex-cli'), el => el.classList.contains('signin-when')),
    findById(page, 'signin-check-codex-cli')?.attrs.title?.includes(`Checked ${timeOrDay(today(0, 10))}`)], [false, false, true]);
  state.mcpSignin.checking = { tool: 'codex-cli', asked: [] };
  page = draw();
  assert.deepEqual(signedSummary(), [true, 'Signed in', timeOrDay(today(0, 45))]);
  state.mcpSignin.checking = undefined;
  state.mcpSignin.failed = { 'codex-cli': 'Refused' };
  page = draw();
  assert.deepEqual(signedSummary(), [true, 'Signed in', timeOrDay(today(0, 45))]);
  delete state.mcpSignin.failed;
  // When the sign-in time differs from the header time, muted .signin-when stays.
  state.mcpSignin.signins![signinKey('codex-cli', oauth.id)].at = today(5);
  page = draw();
  assert.deepEqual(signedSummary(), [true, 'Signed in', timeOrDay(today(5))]);
  // Quiet cell wording: Not reported, Can't tell with hover title, and count without "At least" (At least moved to its (?)).
  assert.equal(textOf(findNode(findById(page, 'signin-cell-claude-cli-plain'), el => el.classList.contains('signin-words'))), 'Not reported');
  full.mcp.items[1].copies['codex-cli'] = { folder: 'plain', hash: 'plain#1', directory: '/tmp/signin-page/.codex/config.toml' } as never;
  delete state.mcpSignin.columns['codex-cli'];
  // Codex unchecked: 1 sign-in needed in Claude Code, "At least 1: still to check Codex" behind the (?).
  page = draw();
  assert.equal(findById(page, 'signin-needed-filter')?.attrs['aria-label'], 'Needs sign-in 1');
  assert.equal(textOf(findById(page, 'signin-needed-mark-card')), 'At least 1: still to check Codex');
  // Codex checked with not-known on plain: "Can’t tell" with full sentence as title.
  state.mcpSignin.columns['codex-cli'] = { at: today(0, 10), answer: { servers: { OAuth: { is: 'needs-sign-in' }, plain: { is: 'not-known' } } },
    asked: signinRows(full).flatMap(row => (row.cells['codex-cli'] ? [cellKey(row, row.cells['codex-cli']!)] : [])) };
  page = draw();
  const cantTell = findById(page, 'signin-cell-codex-cli-plain')!;
  assert.deepEqual([textOf(findNode(cantTell, el => el.classList.contains('signin-words'))), cantTell.attrs.title],
    ['Can’t tell', 'Codex can’t tell if it needs a sign-in']);
});

test('MCP sign-in wires Copilot CLI Check on actual homes, reverts head+cells+count+Connected card+Check all together on fallback with its reason first in the card, rechecks between Check all turns, and fences stale Refresh replies', async () => {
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
  assert.ok(findById(page, 'signin-check-copilot-cli'), 'Copilot CLI has Check button on an actual home >= 1.0.105');
  const uncheckedOf = (root: FakeNode | undefined, id: string) => {
    const words = findNode(findById(root, id), el => el.classList.contains('signin-words'));
    const dot = findNode(words, el => el.classList.contains('signin-unchecked'));
    return [textOf(words), dot?.attrs.role, dot?.attrs['aria-label']];
  };
  assert.deepEqual(uncheckedOf(page, 'signin-cell-copilot-cli-plain'), ['•', 'img', 'Not checked']);
  // notes, a local server, is folded under Local servers; opened, before check Copilot CLI shows quiet unchecked bullet like neighbours.
  assert.equal(findById(page, 'signin-cell-copilot-cli-notes'), undefined);
  page = openLocal(page);
  assert.deepEqual([...uncheckedOf(page, 'signin-cell-copilot-cli-notes'), findById(page, 'signin-cell-copilot-cli-notes')?.attrs.title],
    ['•', 'img', 'Not checked', 'Not checked']);

  // Protocol-4 check: expired + connected, Connected card names Copilot CLI, count includes expired, and stdio now says Local.
  const calls: [HarnessId, string[]][] = [];
  checkHandler = async (tool, _home, names) => {
    calls.push([tool, names]);
    return { servers: { plain: { is: 'connected' }, exp: { is: 'expired' } } };
  };
  findById(page, 'signin-check-copilot-cli')!.click();
  await flush();
  page = rendered!;
  assert.deepEqual(calls, [['copilot-cli', ['exp', 'plain']]]);
  const copilotLocalBtn = findById(page, 'signin-local-copilot-cli-notes')!;
  assert.deepEqual([textOf(copilotLocalBtn), copilotLocalBtn?.classList.contains('signin-local-cell'), copilotLocalBtn?.attrs['aria-label'], findNode(copilotLocalBtn, el => el.tag === 'svg'),
    textOf(findById(page, 'signin-local-copilot-cli-notes-card')), findById(page, 'signin-ok-copilot-cli-notes'), findById(page, 'signin-cell-copilot-cli-notes')?.attrs.title],
    ['Local', true, 'Local server', undefined, 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.', undefined, 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.']);
  assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-words'))), 'Sign-in expired');
  assert.equal(findById(page, 'signin-cell-copilot-cli-exp')!.classList.contains('tone-warning'), true);
  assert.equal(findById(page, 'signin-connected-mark'), undefined);
  assert.match(textOf(findById(page, 'signin-line-mark-card')), /Connected: The server answered\. Claude Code and Copilot CLI don’t say whether it needed a sign-in\./);
  assert.equal(findById(page, 'signin-needed-filter')?.attrs['aria-label'], 'Needs sign-in 1');
  assert.equal(findById(page, 'signin-unconfirmed-copilot-cli'), undefined);
  // A check whose session Copilot CLI didn't confirm removing: a (?) after its name says so.
  checkHandler = async () => ({ servers: { plain: { is: 'connected' }, exp: { is: 'expired' } }, unconfirmed: true });
  findById(page, 'signin-check-copilot-cli')!.click();
  await flush();
  page = rendered!;
  const unconfirmed = 'To check, Central Knot made a Copilot CLI session. Copilot CLI didn’t confirm removing it, so it may still be in Copilot CLI’s sessions.';
  assert.equal(textOf(findById(page, 'signin-unconfirmed-copilot-cli-card')), unconfirmed);
  // So does one that ran out of time.
  checkHandler = async () => ({ failed: 'timeout', unconfirmed: true });
  findById(page, 'signin-check-copilot-cli')!.click();
  await flush();
  page = rendered!;
  assert.equal(textOf(findById(page, 'signin-unconfirmed-copilot-cli-card')), unconfirmed);
  checkHandler = async () => ({ servers: { plain: { is: 'connected' }, exp: { is: 'expired' } } });
  findById(page, 'signin-check-copilot-cli')!.click();
  await flush();
  page = rendered!;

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
  // Its head says it gave up, unlike Antigravity's, which never could check; its card says why first.
  const headWords = (tool: HarnessId) => labelText(findNode(findNode(page, el => el.tag === 'th' && el.dataset.tool === tool), el => el.classList.contains('signin-when')));
  assert.deepEqual([headWords('copilot-cli'), headWords('antigravity-cli')], ['Can’t check here', 'In a session']);
  assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-words'))), '—');
  assert.equal(findById(page, 'signin-needed'), undefined);
  assert.equal(textOf(findById(page, 'signin-session-copilot-cli-card')),
    'Central Knot doesn’t support this version of Copilot CLI yet. Sign in inside a session with /mcp auth <name>. — means the tool has the server; Local means a local server; blank means it doesn’t.');
  assert.equal(textOf(findById(page, 'signin-session-antigravity-cli-card')), 'Sign-in shows only inside a session. — means the tool has the server; Local means a local server; blank means it doesn’t.');
  // Check all omits Copilot CLI after fallback, and Connected card stops naming Copilot CLI.
  calls.length = 0;
  findById(page, 'signin-check-all')!.click();
  await flush();
  page = rendered!;
  assert.deepEqual(calls.map(([t]) => t), ['claude-cli']);
  assert.match(textOf(findById(page, 'signin-line-mark-card')), /Connected: The server answered\. Claude Code doesn’t say whether it needed a sign-in\./);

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
  state.home = mkActual('1.0.104');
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
    const expDot = findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-unchecked'));
    assert.deepEqual([textOf(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-words'))), expDot?.attrs['aria-label']], ['•', 'Not checked']);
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
    assert.equal(findNode(findById(page, 'signin-cell-copilot-cli-exp'), el => el.classList.contains('signin-ok'))?.attrs['aria-label'], 'Signed in');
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

// ---------- The needed-only view, Local servers, and the cells' words ----------

/** A server of the person's own that runs on this computer in each of `managed`. */
const localFact = (name: string, managed: HarnessId[] = tools): LibraryFacts => ({
  key: name, name, description: '', on: false, except: [], cannot: {}, edited: [], transport: 'stdio',
  copies: Object.fromEntries(managed.map(tool => [tool, { folder: name, hash: `${name}#1`, transport: 'stdio', directory: '/tmp/signin-page/.claude.json' }])),
}) as unknown as LibraryFacts;
/** Each column's check of `home` with `servers` answered, holding for every cell it has. */
const checksOf = (home: HomeView, servers: Partial<Record<HarnessId, Record<string, SigninSaid>>>) => {
  const rows = signinRows(home);
  return { home: home.home, columns: Object.fromEntries(Object.entries(servers).map(([tool, said]) => [tool,
    { at: '2026-11-27T10:00:00Z', answer: { servers: said }, asked: rows.flatMap(row => (row.cells[tool as HarnessId] ? [cellKey(row, row.cells[tool as HarnessId]!)] : [])) }])) };
};
const heads = (page: FakeNode) => ((findNode(page, el => el.tag === 'thead')?.children[0] as FakeNode | undefined)?.children ?? []).map(th => (th as FakeNode).dataset.tool ?? '');
const signedIn = (row: string, tool: HarnessId = 'codex-cli') => {
  const each = signinRows(state.home!).find(one => one.id === row)!;
  return { [signinKey(tool, row)]: { tool, row, copy: cellKey(each, each.cells[tool]!), at: '2026-11-27T10:05:00Z', end: { signedIn: true as const } } };
};

test('The Needs sign-in chip is a switch: pressed, only the rows with a sign-in to make, every column kept; one signed in meanwhile stays, with Show all, until it is let go', () => {
  state.home = makeHome();
  state.mcpSignin = checksOf(state.home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'no-sign-in' } },
    'claude-cli': { OAuth: { is: 'connected' }, plain: { is: 'connected' }, issues: { is: 'connected' }, 'plugin:tracker:issues': { is: 'connected' } } });
  let page = draw();
  const all = idsIn(bodies(page)[0]).sort();
  const filter = () => findById(page, 'signin-needed-filter');
  /** The filter as the Library draws a chip (matrix.ts chipOf): its classes, its words and count, its name, its hover, whether it is pressed. */
  const chip = () => [['chip', 'chip-warn', 'chip-on'].filter(name => filter()?.classList.contains(name)), textOf(findNode(filter(), el => el.classList.contains('chip-label'))),
    textOf(findNode(filter(), el => el.classList.contains('chip-count'))), filter()?.attrs['aria-label'], filter()?.attrs.title, filter()?.attrs['aria-pressed']];
  assert.deepEqual([chip(), !!findNode(page, el => el.classList.contains('signin-need-btn')), !!findById(page, 'signin-show-all'), all.length],
    [[['chip', 'chip-warn'], 'Needs sign-in', '1', 'Needs sign-in 1', '1 sign-in on 1 server', 'false'], false, false, 4]);
  filter()!.click();
  page = rendered!;
  assert.deepEqual([idsIn(bodies(page)[0]), heads(page), chip(), !!findById(page, 'signin-show-all')],
    [['oauth'], ['', 'claude-cli', 'codex-cli'], [['chip', 'chip-warn', 'chip-on'], 'Needs sign-in', '1', 'Needs sign-in 1', '1 sign-in on 1 server', 'true'], true]);
  // Its sign-in made (as one that ends while he waits): no sign-in needed now, the row stays, signed in, the head saying none is left.
  state.mcpSignin.signins = signedIn('oauth');
  page = draw();
  const signedCell = findById(page, 'signin-cell-codex-cli-oauth');
  const zeroDone = findById(page, 'signin-needed-done');
  assert.deepEqual([idsIn(bodies(page)[0]), findNode(signedCell, el => el.classList.contains('signin-ok'))?.attrs['aria-label'], textOf(findNode(signedCell, el => el.classList.contains('signin-when'))), !!filter(),
    textOf(zeroDone), zeroDone?.attrs.title, !!findById(page, 'signin-show-all')], [['oauth'], 'Signed in', timeOrDay('2026-11-27T10:05:00Z'), false, '0 left to sign in', 'The filtered servers stay in view until Show all.', true]);
  // Show all: every row again; the count gone with what it counted, the focus goes to Check all.
  findById(page, 'signin-show-all')!.click();
  page = rendered!;
  assert.deepEqual([idsIn(bodies(page)[0]).sort(), !!findById(page, 'signin-show-all'), !!findById(page, 'signin-needed-done'), (document.activeElement as unknown as FakeNode)?.attrs.id], [all, false, false, 'signin-check-all']);
  // While a sign-in is still needed, Show all gives the focus back to the count, and pressing the count again lets go too.
  delete state.mcpSignin.signins;
  draw().querySelector('#signin-needed-filter')!.click();
  findById(rendered!, 'signin-show-all')!.click();
  page = rendered!;
  assert.deepEqual([idsIn(bodies(page)[0]).length, (document.activeElement as unknown as FakeNode)?.attrs.id, filter()?.attrs['aria-pressed']], [4, 'signin-needed-filter', 'false']);
  findById(rendered!, 'signin-needed-filter')!.click();
  assert.deepEqual(idsIn(bodies(rendered!)[0]), ['oauth']);
  findById(rendered!, 'signin-needed-filter')!.click();
  page = rendered!;
  assert.deepEqual([idsIn(bodies(page)[0]).length, !!findById(page, 'signin-show-all')], [4, false]);
});

test('While only the needed rows show: a row a later check finds needing a sign-in joins them; every row gone from the tools lets the view go; another home’s checks start with all rows', () => {
  state.home = makeHome();
  state.mcpSignin = checksOf(state.home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' } } });
  draw().querySelector('#signin-needed-filter')!.click();
  assert.deepEqual(idsIn(bodies(rendered!)[0]), ['oauth']);
  // Claude Code checked meanwhile: plain needs a sign-in there, and joins; once it needs none again it stays until he lets go.
  Object.assign(state.mcpSignin.columns, checksOf(state.home, { 'claude-cli': { plain: { is: 'needs-sign-in' } } }).columns);
  assert.deepEqual(idsIn(bodies(draw())[0]), ['oauth', 'plain']);
  Object.assign(state.mcpSignin.columns, checksOf(state.home, { 'claude-cli': { plain: { is: 'connected' } } }).columns);
  assert.deepEqual(idsIn(bodies(draw())[0]), ['oauth', 'plain']);
  // The same checks made again (another home opened, or this one again): all rows, the count not pressed.
  state.mcpSignin = { ...state.mcpSignin, columns: { ...state.mcpSignin.columns } };
  let page = draw();
  assert.deepEqual([idsIn(bodies(page)[0]).length, findById(page, 'signin-needed-filter')?.attrs['aria-pressed']], [4, 'false']);
  // Pressed, then both rows it holds removed from the tools: every row there is shows, and nothing says the view is on.
  findById(page, 'signin-needed-filter')!.click();
  const home = makeHome();
  home.mcp.items = home.mcp.items.filter(fact => !['oauth', 'plain'].includes(fact.key));
  state.home = home;
  page = draw();
  assert.deepEqual([idsIn(bodies(page)[0]), !!findById(page, 'signin-show-all'), !!findById(page, 'signin-needed-done')], [['issues', 'tracker@probe-market/issues'], false, false]);
});

test('While only the needed rows show, a redraw that takes away the focused count (or its (?)) gives the focus to Show all, never taking it from another control', async () => {
  const { runAfterLayout } = await import('../src/dom.ts');
  const doc = document as unknown as { activeElement: unknown; body: unknown };
  state.home = makeHome();
  // Claude Code not checked yet: the count's (?) says it is still to check.
  state.mcpSignin = checksOf(state.home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' } } });
  for (const [focused, other] of [['signin-needed-filter', false], ['signin-needed-mark', false], ['signin-needed-filter', true]] as const) {
    state.mcpSignin = { home: state.home.home, columns: { 'codex-cli': state.mcpSignin.columns['codex-cli']! } };
    draw().querySelector('#signin-needed-filter')!.click();
    findById(rendered!, focused)!.focus();
    // Its sign-in made while he waits: the count goes, and the (?) with it.
    state.mcpSignin.signins = signedIn('oauth');
    draw();
    // The browser puts the focus on the body when its control goes; or he had moved it to Check all.
    doc.activeElement = other ? findById(rendered!, 'signin-check-all') : doc.body;
    runAfterLayout();
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, other ? 'signin-check-all' : 'signin-show-all', `${focused}${other ? ', the focus elsewhere' : ''}`);
  }
});

test('Local servers fold under the others in the same table, closed at first: opened, their rows in a body of their own; an entry open under one closes with them', async () => {
  const home = makeHome();
  home.mcp.items.push(localFact('notes'), localFact('search'));
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  let page = draw();
  const [rows, fold, opened] = bodies(page);
  assert.deepEqual([idsIn(rows), fold?.className, textOf(findById(fold, 'signin-local-toggle')), !!findById(fold, 'signin-local-mark'), opened, findById(fold, 'signin-local-toggle')?.attrs['aria-controls']],
    [['issues', 'tracker@probe-market/issues', 'oauth', 'plain'], 'signin-local-group', 'Local servers (2)', true, undefined, 'signin-local-rows']);
  assert.equal((findNode(fold, el => el.tag === 'td') as FakeNode).attrs.colspan, '3');
  page = openLocal(page);
  const local = bodies(page)[2];
  // Opened: its rows omit repeated Local sublabel (Local servers fold carries Local's (?)).
  assert.deepEqual([local?.attrs.id, idsIn(local), findNode(local, el => el.classList.contains('signin-local')), !!findNode(local, el => el.classList.contains('info-mark'))],
    ['signin-local-rows', ['notes', 'search'], undefined, false]);
  findNode(findNode(local, el => el.dataset.row === 'notes'), el => el.classList.contains('row-file-btn'))!.click();
  await new Promise(done => setImmediate(done));
  page = draw();
  const afterOpen = bodies(page)[2]!.children as FakeNode[];
  assert.deepEqual(afterOpen.map(tr => tr.dataset.row ?? tr.className), ['notes', 'signin-file', 'search']);
  // Closed with the entry open under notes: the entry goes, and stays gone when they open again.
  page = openLocal(page, false);
  assert.deepEqual([bodies(page).length, !!findById(page, 'file-panel-mcpsignin')], [2, false]);
  page = openLocal(page);
  assert.deepEqual([idsIn(bodies(page)[2]), !!findById(page, 'file-panel-mcpsignin')], [['notes', 'search'], false]);
});

test('A local server with a sign-in to make, or one under way, stands with the others; a home of local servers alone has no fold; the needed-only view has none', () => {
  const home = makeHome(true);
  home.mcp.items.push(localFact('notes'), localFact('search'));
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  let page = draw();
  // Local servers alone: drawn as they are, the first with Local's card.
  assert.deepEqual([bodies(page).length, idsIn(bodies(page)[0]), findNode(bodies(page)[0], el => el.classList.contains('info-mark'))?.attrs.id], [1, ['notes', 'search'], 'signin-local-mark']);
  // One with a sign-in to make in Codex: it stands alone above Local servers (1), the card on the fold's (?).
  state.mcpSignin = checksOf(home, { 'codex-cli': { notes: { is: 'needs-sign-in' } } });
  page = draw();
  assert.deepEqual([idsIn(bodies(page)[0]), textOf(findById(page, 'signin-local-toggle')), findNode(bodies(page)[1], el => el.classList.contains('info-mark'))?.attrs.id, !!findNode(bodies(page)[0], el => el.classList.contains('info-mark') && el.attrs.id === 'signin-local-mark')],
    [['notes'], 'Local servers (1)', 'signin-local-mark', false]);
  // Pressed, the needed-only view: no fold.
  findById(page, 'signin-needed-filter')!.click();
  page = rendered!;
  assert.deepEqual([bodies(page).length, idsIn(bodies(page)[0])], [1, ['notes']]);
  // A sign-in under way on search's Codex copy, switched off there since: no count, but its Stop stays in sight with the others.
  const off = makeHome(true);
  off.mcp.items.push(localFact('notes'), { ...localFact('search'), switchedOff: ['codex-cli'] } as LibraryFacts);
  state.home = off;
  const search = signinRows(home).find(row => row.id === 'search')!;
  state.mcpSignin = { home: off.home, columns: {}, signins: { [signinKey('codex-cli', 'search')]: { tool: 'codex-cli', row: 'search', copy: cellKey(search, search.cells['codex-cli']!) } } };
  page = draw();
  assert.deepEqual([idsIn(bodies(page)[0]), textOf(findById(page, 'signin-local-toggle')), !!findById(page, 'signin-needed'), textOf(findById(page, 'signin-act-codex-cli-search'))],
    [['search'], 'Local servers (1)', false, 'Stop']);
});

test('“sign-in” keeps whole on its line in a cell’s words, the words still read as they are', () => {
  state.home = makeHome();
  state.mcpSignin = checksOf(state.home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' } } });
  // Its Copy beside the words (this home offers no Sign in).
  const words = findNode(findById(draw(), 'signin-cell-codex-cli-oauth'), el => el.classList.contains('signin-words'))!;
  const [first, kept, copy] = words.children as [string, FakeNode, FakeNode];
  assert.deepEqual([first, kept.className, textOf(kept), copy.attrs.id], ['Needs ', 'signin-keep', 'sign-in', 'signin-copy-codex-cli-oauth']);
});

/** A home of this computer's with Copilot CLI alone at `version`, its one server exp remote and eligible, checked to say its sign-in expired. */
const copilotOnly = (version: string): HomeView => {
  const managed: HarnessId[] = ['copilot-cli'], kind = { tools: managed, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
  return {
    home: '/tmp/signin-copilot-only', mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
    snapshots: [{ harness: 'copilot-cli', probe: { state: 'ok', version } }],
    sync: { managed, present: managed, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
    skills: kind, agents: kind,
    mcp: { ...kind, items: [{ key: 'exp', name: 'exp', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
      copies: { 'copilot-cli': { folder: 'exp', hash: 'e#1', transport: 'http', remoteUrl: true } } }], library: {} },
    pluginItems: [],
  } as unknown as HomeView;
};
const copilotChecked = (home: HomeView) => {
  const [exp] = signinRows(home);
  return { home: home.home, copilotVersion: '1.0.114', columns: { 'copilot-cli': { at: '2026-11-29T10:00:00Z', answer: { servers: { exp: { is: 'expired' as const } } }, asked: [cellKey(exp, exp.cells['copilot-cli']!)], version: '1.0.114' } } };
};

test('The count stays on the page while a cell needs a sign-in though no column can be checked now: Copilot CLI’s version drops while its sign-in waits', async () => {
  state.home = copilotOnly('1.0.114');
  state.mcpSignin = copilotChecked(state.home);
  let finish!: (end: unknown) => void;
  startHandler = () => new Promise(resolve => { finish = resolve; });
  findById(draw(), 'signin-act-copilot-cli-exp')!.click();
  // Copilot CLI found at 1.0.104 while it waits: no column has a Check now; its Stop stays, and the count with it, as the sidebar's.
  state.home = copilotOnly('1.0.104');
  followView(state.mcpSignin, state.home);
  const page = draw();
  assert.deepEqual([!!findById(page, 'signin-check-all'), !!findById(page, 'signin-check-copilot-cli'), textOf(findById(page, 'signin-act-copilot-cli-exp')),
    findById(page, 'signin-needed-filter')?.attrs['aria-label'], neededInHome(state.home, state.mcpSignin, 'linux')?.words], [false, false, 'Stop', 'Needs sign-in 1', '1 sign-in needed']);
  finish({ signedIn: true });
  await new Promise(done => setImmediate(done));
});

test('Pressed, with no sign-in left, the head says “0 left to sign in” only once every tool that has a server said whether it needs one; before that, “No known sign-ins needed”, its hover saying what is unknown', () => {
  state.home = makeHome();
  // Codex checked, Claude Code not; Codex's one sign-in made while only the needed rows show.
  state.mcpSignin = checksOf(state.home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'no-sign-in' } } });
  draw();
  findById(rendered!, 'signin-needed-filter')!.click();
  state.mcpSignin.signins = signedIn('oauth');
  let page = draw();
  const done = () => findById(page, 'signin-needed-done');
  assert.deepEqual([textOf(done()), done()?.attrs.title, !!findById(page, 'signin-show-all')],
    ['No known sign-ins needed', 'Still to check Claude Code. The filtered servers stay in view until Show all.', true]);
  // Claude Code checked too, but it can't tell for one server: still not known, said on the hover.
  state.mcpSignin.columns = { ...state.mcpSignin.columns, ...checksOf(state.home, { 'claude-cli': { OAuth: { is: 'connected' }, plain: { is: 'not-known' }, issues: { is: 'connected' } } }).columns };
  page = draw();
  assert.deepEqual([textOf(done()), done()?.attrs.title], ['No known sign-ins needed', 'Claude Code couldn’t say for every server. The filtered servers stay in view until Show all.']);
  // Every tool that has a server says whether it needs a sign-in (Claude Code the tracker plugin's too): none is left, and the head says so.
  state.mcpSignin.columns = { ...state.mcpSignin.columns, ...checksOf(state.home, { 'claude-cli': { OAuth: { is: 'connected' }, plain: { is: 'connected' }, issues: { is: 'connected' }, 'plugin:tracker:issues': { is: 'connected' } } }).columns };
  page = draw();
  assert.deepEqual([textOf(done()), done()?.attrs.title], ['0 left to sign in', 'The filtered servers stay in view until Show all.']);
  findById(page, 'signin-show-all')!.click();
  delete state.mcpSignin.signins;
});

test('Show all never leaves the focus on the page’s body: on the count, else Check all while it can be pressed, else Refresh, else the page’s row in the sidebar', () => {
  /** The page drawn as renderer.ts frames it: the header's Refresh (`refreshOff`: drawn disabled) and the sidebar's row for this page. */
  const inFrame = (refreshOff: boolean) => setRenderer(() => {
    const frame = makeElement('div'), refresh = makeElement('button'), nav = makeElement('button');
    refresh.setAttribute('id', 'header-refresh');
    if (refreshOff) refresh.setAttribute('disabled', '');
    nav.setAttribute('id', 'nav-mcpsignin');
    frame.append(mcpSigninPage(), refresh, nav);
    rendered = frame;
  });
  const focusedId = () => (document.activeElement as unknown as FakeNode | null)?.attrs?.id;
  try {
    // Copilot CLI alone, pressed, then its check falls back to In a session: no column has a Check, no count; Show all goes to Refresh.
    for (const [refreshOff, expected] of [[false, 'header-refresh'], [true, 'nav-mcpsignin']] as const) {
      inFrame(refreshOff);
      state.home = copilotOnly('1.0.114');
      state.mcpSignin = copilotChecked(state.home);
      rerender();
      findById(rendered!, 'signin-needed-filter')!.click();
      applyCopilotFallback(state.mcpSignin, { fallback: true, reason: 'unsupported-protocol', version: '1.0.114' }, '2026-11-29T10:01:00Z');
      rerender();
      assert.deepEqual([!!findById(rendered!, 'signin-check-all'), !!findById(rendered!, 'signin-needed-filter'), textOf(findById(rendered!, 'signin-needed-done')), findById(rendered!, 'signin-needed-done')?.attrs.title],
        [false, false, 'No known sign-ins needed', 'Copilot CLI: sign in inside a session. The filtered servers stay in view until Show all.']);
      findById(rendered!, 'signin-show-all')!.click();
      assert.equal(focusedId(), expected, refreshOff ? 'Refresh off' : 'Refresh on');
    }
    // Two columns, a check running (Check all off), the count gone with its sign-in made: Show all goes past Check all to Refresh.
    inFrame(false);
    state.home = makeHome();
    state.mcpSignin = checksOf(state.home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' } } });
    rerender();
    findById(rendered!, 'signin-needed-filter')!.click();
    Object.assign(state.mcpSignin, { signins: signedIn('oauth'), checking: { tool: 'claude-cli', asked: [] } });
    rerender();
    assert.equal(findById(rendered!, 'signin-check-all')?.attrs.disabled, '');
    findById(rendered!, 'signin-show-all')!.click();
    assert.equal(focusedId(), 'header-refresh');
  } finally {
    setRenderer(() => { draw(); });
  }
});

test('W10: compact sticky thead omits hidden placeholder slot, keeps Check/Checking… in one button with checked time in tooltip and refusal outside thead', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.equal(css.includes('.signin-when-slot'), false, 'hidden placeholder slot CSS removed');
  assert.equal(css.includes('flex-wrap: wrap-reverse'), false, 'wrap-reverse header gap CSS removed');
  state.home = makeHome();
  const rows = signinRows(state.home), oauth = rows.find(row => row.id === 'oauth')!;
  const at = '2026-11-28T10:00:00Z';
  state.mcpSignin = {
    home: state.home.home,
    columns: { 'codex-cli': { at, answer: { servers: { OAuth: { is: 'needs-sign-in' } } }, asked: [cellKey(oauth, oauth.cells['codex-cli']!)] } },
  };
  let page = draw();
  const headOf = (tool: HarnessId) => findNode(page, el => el.tag === 'th' && el.dataset.tool === tool)!;
  assert.equal(findNode(headOf('claude-cli'), el => el.classList.contains('signin-when-slot')), undefined, 'no .signin-when-slot in unchecked head');
  assert.equal(findNode(headOf('codex-cli'), el => el.classList.contains('signin-when')), undefined, 'no visible .signin-when inside checked head');
  assert.match(findById(page, 'signin-check-codex-cli')?.attrs.title ?? '', new RegExp(`Checked ${timeOrDay(at).replace(/\u00a0/g, '[\\s\\u00a0]')}`), 'checked time moves to button tooltip');
  state.mcpSignin.checking = { tool: 'codex-cli', asked: [] };
  page = draw();
  assert.equal(textOf(findById(page, 'signin-check-codex-cli')), 'Checking…', 'button label switches to Checking… while pending');
  assert.equal(findNode(headOf('codex-cli'), el => el.classList.contains('signin-when')), undefined, 'pending state adds no extra line inside thead');
  state.mcpSignin.checking = undefined;
  state.mcpSignin.failed = { 'codex-cli': 'Refused' };
  page = draw();
  assert.equal(findNode(headOf('codex-cli'), el => el.classList.contains('signin-when')), undefined, 'refused check does not inflate thead');
  assert.match(textOf(findById(page, 'signin-failed-codex-cli')), /Refused/, 'refused check renders cleanly outside thead');
});

test('W10: Copilot CLI stdio cells say Not checked before check and Local after a usable check', async () => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const kind = { tools: allTools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
  state.home = {
    home: '/tmp/signin-copilot-precheck', mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
    snapshots: [
      { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
      { harness: 'copilot-cli', probe: { state: 'ok', version: '1.0.114' } },
    ],
    sync: { managed: allTools, present: allTools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
    skills: kind, agents: kind,
    mcp: {
      ...kind,
      items: [
        { key: 'plain', name: 'plain', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http', copies: { 'claude-cli': { folder: 'plain', hash: 'p#1', transport: 'http', remoteUrl: true }, 'copilot-cli': { folder: 'plain', hash: 'p#1', transport: 'http', remoteUrl: true } } },
        { key: 'notes', name: 'notes', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'stdio', copies: { 'claude-cli': { folder: 'notes', hash: 'n#1', transport: 'stdio' }, 'copilot-cli': { folder: 'notes', hash: 'n#1', transport: 'stdio' } } },
      ],
      library: {},
    },
    pluginItems: [],
  } as unknown as HomeView;
  state.mcpSignin = { home: state.home.home, columns: {} };
  let page = openLocal(draw());
  assert.deepEqual([
    textOf(findNode(findById(page, 'signin-cell-copilot-cli-notes'), el => el.classList.contains('signin-words'))),
    findNode(findById(page, 'signin-cell-copilot-cli-notes'), el => el.classList.contains('signin-unchecked'))?.attrs['aria-label'],
  ], ['•', 'Not checked'], 'pre-check Copilot stdio cell matches neighbours');
  checkHandler = async () => ({ servers: { plain: { is: 'connected' } } });
  findById(page, 'signin-check-copilot-cli')!.click();
  await new Promise(done => setImmediate(done));
  page = rendered!;
  const copilotLocal = findById(page, 'signin-local-copilot-cli-notes')!;
  assert.deepEqual([
    textOf(copilotLocal),
    copilotLocal?.classList.contains('signin-local-cell'),
    copilotLocal?.attrs['aria-label'],
    findNode(copilotLocal, el => el.tag === 'svg'),
    textOf(findById(page, 'signin-local-copilot-cli-notes-card')),
    findById(page, 'signin-ok-copilot-cli-notes'),
    findById(page, 'signin-cell-copilot-cli-notes')?.attrs.title,
  ], ['Local', true, 'Local server', undefined, 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.', undefined, 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.'], 'post-check Copilot stdio cell renders quiet Local button without check SVG');
});

test('W10: persisted MCP sign-in answers hydrate on home open without spawning tools, prune changed/Off/removed entries, and show Last checked summary', async () => {
  const prevHome = makeHome();
  const [oauth, plain] = [signinRows(prevHome).find(r => r.id === 'oauth')!, signinRows(prevHome).find(r => r.id === 'plain')!];
  const checkedAt = '2026-11-28T09:30:00Z';
  const saved = [
    { serverKey: cellKey(oauth, oauth.cells['codex-cli']!), tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt },
    { serverKey: cellKey(plain, plain.cells['claude-cli']!), tool: 'claude-cli', outcome: 'connected', checkedAt },
    { serverKey: JSON.stringify(['removed', 'removed', 'gone#1 ']), tool: 'claude-cli', outcome: 'needs-sign-in', checkedAt },
  ];
  const reopened = makeHome();
  // Mutate plain's hash in Claude Code so it must prune, while oauth in Codex stays valid.
  reopened.mcp.items[1].copies['claude-cli'] = { folder: 'plain', hash: 'plain#2', directory: '/tmp/signin-page/.claude.json' } as never;
  (reopened as unknown as Record<string, unknown>).signinKept = saved;
  let spawned = 0;
  checkHandler = async () => { spawned++; return { servers: {} }; };
  keptWrites = [];
  nextHomeView = reopened;
  await loadHome('custom');
  const page = draw();
  assert.equal(spawned, 0, 'hydrating saved results never spawns tool commands');
  assert.equal(textOf(findNode(findById(page, 'signin-cell-codex-cli-oauth'), el => el.classList.contains('signin-words'))).startsWith('Needs sign-in'), true, 'unchanged saved entry hydrated');
  assert.deepEqual([
    textOf(findNode(findById(page, 'signin-cell-claude-cli-plain'), el => el.classList.contains('signin-words'))),
    findNode(findById(page, 'signin-cell-claude-cli-plain'), el => el.classList.contains('signin-unchecked'))?.attrs['aria-label'],
  ], ['•', 'Not checked'], 'changed server pruned to quiet unchecked bullet');
  assert.match(textOf(findById(page, 'signin-checked')), /Last checked /, 'page summary shows Last checked date for persisted answers');
  const need = neededInHome(state.home!, state.mcpSignin, 'linux');
  assert.equal(need?.count, 1, 'sidebar badge counts only surviving needed entries');
  assert.equal((need as { savedAt?: string } | undefined)?.savedAt, checkedAt, 'sidebar badge age comes from surviving contributing entry');
  assert.equal(keptWrites.length, 1, 'pruned compact record list persisted back once');
});

test('W10 fix: mixed saved tool dates align #signin-checked with sidebar badge, and live Sign in in same minute as visible Last checked omits .signin-when', async () => {
  const prevHome = makeHome();
  const [oauth, plain] = [signinRows(prevHome).find(r => r.id === 'oauth')!, signinRows(prevHome).find(r => r.id === 'plain')!];
  const nov20 = '2026-11-20T09:00:00Z', nov29 = '2026-11-29T09:00:00Z';
  const mixed = makeHome();
  (mixed as unknown as Record<string, unknown>).signinKept = [
    { serverKey: cellKey(plain, plain.cells['claude-cli']!), tool: 'claude-cli', outcome: 'connected', checkedAt: nov20 },
    { serverKey: cellKey(oauth, oauth.cells['codex-cli']!), tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: nov29 },
  ];
  nextHomeView = mixed;
  await loadHome('custom');
  let page = draw();
  const need = neededInHome(state.home!, state.mcpSignin, 'linux');
  assert.equal(need?.savedAt, nov29);
  assert.equal(textOf(findById(page, 'signin-checked')), `Last checked ${timeOrDay(nov29)}`, 'page summary matches contributing badge date Nov 29 instead of older connected Nov 20');

  // Live Sign in completing in the same minute as the visible Last checked summary omits duplicate .signin-when on the cell.
  const nowIso = new Date().toISOString();
  state.home = { ...makeHome(), mode: 'actual' } as unknown as HomeView;
  state.mcpSignin = {
    home: state.home.home, columns: {},
    saved: [{ serverKey: cellKey(oauth, oauth.cells['codex-cli']!), tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: nowIso }],
  };
  startHandler = async () => ({ signedIn: true });
  page = draw();
  findById(page, 'signin-act-codex-cli-oauth')!.click();
  await new Promise(done => setImmediate(done));
  page = rendered!;
  const cell = findById(page, 'signin-cell-codex-cli-oauth')!;
  assert.deepEqual([findNode(cell, el => el.classList.contains('signin-ok'))?.attrs['aria-label'], textOf(findById(cell, 'signin-ok-codex-cli-oauth-card'))], ['Signed in', 'Signed in']);
  assert.equal(findNode(cell, el => el.classList.contains('signin-when')), undefined, 'live Signed in in same minute as visible Last checked omits duplicate cell timestamp');
  assert.equal(textOf(findById(page, 'signin-checked')), `Last checked ${timeOrDay(state.mcpSignin.signins![`codex-cli oauth`]!.at!)}`);
});

test('W15: quiet unchecked dots + summary/legend gated on rendered dots & columnCheckedAt, filter glyph on needed pill, alphabetical order restore on both explicit exits, and rail numeric badge CSS', async () => {
  const { readFileSync } = await import('node:fs');
  // 1. Fresh page: unchecked cells render · with role="img" aria-label="Not checked", top strip says "Not checked yet" (no #signin-checked).
  const home = makeHome();
  home.mcp.items.push(localFact('notes'));
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  let page = draw();
  const uncheckedDot = findNode(findById(page, 'signin-cell-claude-cli-plain'), el => el.classList.contains('signin-unchecked'));
  assert.deepEqual([textOf(uncheckedDot), uncheckedDot?.attrs.role, uncheckedDot?.attrs['aria-label']], ['•', 'img', 'Not checked']);
  assert.deepEqual([textOf(findById(page, 'signin-unchecked-note')), findById(page, 'signin-checked')], ['Not checked yet', undefined]);

  // 2. Live single-column check (columnCheckedAt set while summaryCheckedAt is undefined): switches legend to "• Not checked" without adding #signin-checked; the filter is the Needs sign-in chip.
  state.mcpSignin = checksOf(home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'connected' }, issues: { is: 'connected' }, notes: { is: 'connected' } } });
  page = draw();
  const filterBtn = findById(page, 'signin-needed-filter')!;
  assert.deepEqual([textOf(findById(page, 'signin-unchecked-note')), findById(page, 'signin-checked')], ['• Not checked', undefined],
    'live single-column check chooses "• Not checked" legend via columnCheckedAt while keeping #signin-checked absent');
  assert.deepEqual([filterBtn.attrs['aria-label'], !!findNode(filterBtn, el => el.tag === 'svg' && el.classList.contains('icon')), filterBtn.attrs['aria-pressed']],
    ['Needs sign-in 1', false, 'false'], 'the filter chip says Needs sign-in 1 without the profile sliders icon');

  // 3. Only folded Local rows have unchecked dots: legend hidden while Local is closed, appears once opened.
  const mainChecked = checksOf(home, {
    'claude-cli': { OAuth: { is: 'connected' }, plain: { is: 'connected' }, issues: { is: 'connected' } },
    'codex-cli': { OAuth: { is: 'connected' }, plain: { is: 'connected' }, issues: { is: 'connected' } },
  });
  // Exclude local `notes` from asked so only folded Local row `notes` is unchecked.
  for (const col of Object.values(mainChecked.columns)) col.asked = col.asked.filter(k => !k.includes('notes'));
  state.mcpSignin = mainChecked;
  page = draw();
  assert.equal(findById(page, 'signin-unchecked-note'), undefined, 'no legend while only folded Local rows have unchecked dots');
  page = openLocal(page);
  assert.equal(textOf(findById(page, 'signin-unchecked-note')), '• Not checked', 'opening Local reveals unchecked bullets and summons legend');

  // 4. Alphabetical order restored on BOTH explicit exits (Show all AND second press of count pill), keeping Local fold state and surviving subsequent redraws.
  // First pin oauth at rank 0 via saved need (out of alphabetical order: oauth ahead of issues & plain).
  const home2 = makeHome();
  home2.mcp.items.push(localFact('notes'));
  const oauthRow = signinRows(home2).find(r => r.id === 'oauth')!;
  const savedChecks = {
    home: home2.home,
    columns: {},
    saved: [{ serverKey: cellKey(oauthRow, oauthRow.cells['codex-cli']!), tool: 'codex-cli' as const, outcome: 'needs-sign-in' as const, checkedAt: '2026-11-29T09:00:00Z' }],
  };
  const drawPinned = () => {
    drawPage(() => { rendered = mcpSigninPage() as unknown as FakeNode; });
    return rendered!;
  };
  setRenderer(() => { drawPinned(); });
  try {
    state.home = home2;
    state.mcpSignin = savedChecks;
    unpin();
    page = drawPinned();
    assert.equal(idsIn(bodies(page)[0])[0], 'oauth', 'saved need pins oauth ahead of alphabetical order initially');
    // Open Local, filter to needed, sign into oauth, then click Show all -> alphabetical order + Local stays open.
    page = openLocal(page);
    findById(page, 'signin-needed-filter')!.click();
    state.mcpSignin.signins = signedIn('oauth');
    page = drawPinned();
    findById(page, 'signin-show-all')!.click();
    page = rendered!;
    assert.deepEqual([idsIn(bodies(page)[0]), !!findById(page, 'signin-local-rows')],
      [['issues', 'tracker@probe-market/issues', 'oauth', 'plain'], true], 'Show all restores alphabetical main order and preserves Local fold open state');

    // Second press of count pill while needs STILL remain also restores alphabetical order (never re-groups needs first), and a subsequent redraw keeps it pinned alphabetically.
    unpin();
    delete state.mcpSignin.signins;
    page = drawPinned();
    assert.equal(idsIn(bodies(page)[0])[0], 'oauth', 're-pinned with oauth first while need stands');
    findById(page, 'signin-needed-filter')!.click();
    findById(rendered!, 'signin-needed-filter')!.click();
    page = rendered!;
    assert.deepEqual(idsIn(bodies(page)[0]), ['issues', 'tracker@probe-market/issues', 'oauth', 'plain'],
      'second press of count pill restores alphabetical order even while needs remain');
    page = drawPinned();
    assert.deepEqual(idsIn(bodies(page)[0]), ['issues', 'tracker@probe-market/issues', 'oauth', 'plain'],
      'subsequent redraw preserves alphabetical pins without jumping oauth back to the top');
  } finally {
    setRenderer(() => { rendered = mcpSigninPage() as unknown as FakeNode; });
  }

  // 5. Rail numeric badge replaces .nav-alert-dot in renderer.ts and style.css.
  const rendererSrc = readFileSync(new URL('../src/renderer.ts', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.doesNotMatch(rendererSrc, /nav-alert-dot/, 'renderer drops numeric-free .nav-alert-dot');
  assert.doesNotMatch(css, /nav-alert-dot/, 'stylesheet drops numeric-free .nav-alert-dot');
  assert.match(css, /\.rail #nav-mcpsignin \.nav-count-warn\s*\{/, 'rail shows numeric #nav-mcpsignin .nav-count-warn badge');
});

test('MCP sign-in unifies unchecked and session-only cells on • with accessible labels, gives blank cells Not in <Tool> hover, draws a quiet tick for Connected / No sign-in needed / Signed in while keeping Local, Connected (?), signed-in time and failures, and labels the filter Filter sign-ins (N)', () => {
  const allTools: HarnessId[] = ['claude-cli', 'codex-cli', 'antigravity-cli'];
  const home = makeHome(false, allTools);
  home.snapshots = allTools.map(harness => ({ harness, probe: { state: 'ok' } })) as unknown as HomeView['snapshots'];
  home.mcp.items[0].copies['antigravity-cli'] = { folder: 'OAuth', hash: 'oauth#1', directory: '/tmp/signin-page/.gemini/config/mcp_config.json' } as never;
  home.mcp.items.push(localFact('notes', ['claude-cli', 'codex-cli', 'antigravity-cli']));
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  let page = draw();

  // 1. Unchecked cells and session-only cells both use • with their own accessible labels; blank cells say Not in <Tool>.
  const uncheckedDot = findNode(findById(page, 'signin-cell-claude-cli-plain'), el => el.classList.contains('signin-unchecked'));
  const sessionDot = findNode(findById(page, 'signin-cell-antigravity-cli-oauth'), el => el.classList.contains('signin-session-mark'));
  assert.deepEqual([textOf(uncheckedDot), uncheckedDot?.attrs.role, uncheckedDot?.attrs['aria-label'], findById(page, 'signin-cell-claude-cli-plain')?.attrs.title],
    ['•', 'img', 'Not checked', 'Not checked']);
  assert.deepEqual([textOf(sessionDot), sessionDot?.attrs.role, sessionDot?.attrs['aria-label'], findById(page, 'signin-cell-antigravity-cli-oauth')?.attrs.title],
    ['—', 'img', 'In Antigravity. Sign-in shows only inside a session.', 'In Antigravity. Sign-in shows only inside a session.']);
  // Blank absence cell (plain is not in Codex or Antigravity) has Not in <Tool> hover and accessible name.
  const plainRow = rowById(page, 'plain');
  const codexBlank = plainRow.children[2] as FakeNode;
  const agyBlank = plainRow.children[3] as FakeNode;
  assert.deepEqual([textOf(codexBlank), codexBlank.attrs.title, codexBlank.attrs['aria-label']], ['', 'Not in Codex', 'Not in Codex']);
  assert.deepEqual([textOf(agyBlank), agyBlank.attrs.title, agyBlank.attrs['aria-label']], ['', 'Not in Antigravity', 'Not in Antigravity']);

  // Single-column check with Antigravity keeps legend plain "• Not checked" because Antigravity draws "—".
  state.mcpSignin = checksOf(home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' } } });
  page = draw();
  assert.equal(textOf(findById(page, 'signin-unchecked-note')), '• Not checked');

  // 2. Quiet focusable tick for Connected (Connected note in Check all (?)), No sign-in needed, and Signed in (preserving .signin-when).
  const at = '2026-11-27T10:05:00Z';
  // Give plain a Codex copy too so No sign-in needed renders.
  home.mcp.items[1].copies['codex-cli'] = { folder: 'plain', hash: 'plain#1', directory: '/tmp/signin-page/.codex/config.toml' } as never;
  state.mcpSignin = {
    ...checksOf(home, {
      'claude-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'connected' }, issues: { is: 'unreachable', why: 'ECONNREFUSED' } },
      'codex-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'no-sign-in' } },
    }),
    signins: { [signinKey('codex-cli', 'oauth')]: { tool: 'codex-cli', row: 'oauth', copy: cellKey(signinRows(home).find(r => r.id === 'oauth')!, signinRows(home).find(r => r.id === 'oauth')!.cells['codex-cli']!), at, end: { signedIn: true } } },
  };
  page = draw();
  const okMarkOf = (id: string) => findNode(findById(page, id), el => el.classList.contains('signin-ok'));
  const connCell = findById(page, 'signin-cell-claude-cli-plain')!;
  const noNeedCell = findById(page, 'signin-cell-codex-cli-plain')!;
  const signedCell = findById(page, 'signin-cell-codex-cli-oauth')!;
  const failCell = findById(page, 'signin-cell-claude-cli-issues')!;
  assert.deepEqual([okMarkOf('signin-cell-claude-cli-plain')?.attrs['aria-label'], connCell.attrs.title, findById(connCell, 'signin-connected-mark')],
    ['Connected', 'Connected', undefined], 'Connected renders quiet focusable tick without per-cell (?) mark');
  assert.deepEqual([okMarkOf('signin-cell-codex-cli-plain')?.attrs['aria-label'], noNeedCell.attrs.title, textOf(findById(noNeedCell, 'signin-ok-codex-cli-plain-card'))],
    ['No sign-in needed', 'No sign-in needed', 'No sign-in needed'], 'No sign-in needed renders quiet focusable tick with reachable card');
  assert.deepEqual([okMarkOf('signin-cell-codex-cli-oauth')?.attrs['aria-label'], signedCell.attrs.title, textOf(findNode(signedCell, el => el.classList.contains('signin-when')))],
    ['Signed in', 'Signed in', timeOrDay(at)], 'Signed in renders quiet tick, hover and preserved timestamp');
  assert.equal(textOf(findNode(failCell, el => el.classList.contains('signin-words'))).startsWith('Couldn’t reach'), true, 'failure words stay visible');

  // 3. The filter chip reads "Needs sign-in 1" without the profile sliders icon, keeping pressed state & Show all.
  const filterBtn = findById(page, 'signin-needed-filter')!;
  assert.deepEqual([filterBtn.attrs['aria-label'], findNode(filterBtn, el => el.tag === 'svg'), filterBtn.attrs['aria-pressed']],
    ['Needs sign-in 1', undefined, 'false']);
  filterBtn.click();
  page = rendered!;
  assert.deepEqual([findById(page, 'signin-needed-filter')?.attrs['aria-pressed'], !!findById(page, 'signin-show-all')], ['true', true]);
  findById(page, 'signin-show-all')!.click();
});

test('MCP sign-in qualifies partial-check legend with session bullets, gives checked ok ticks and quiet Local buttons focusable cards, moves Connected note into Check all (?), drops repeated Local inside Local servers, and labels the filter chip Needs sign-in N', () => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'];
  const home = makeHome(false, allTools);
  home.mode = 'actual';
  home.pluginItems = [];
  home.snapshots = [
    { harness: 'claude-cli', probe: { state: 'ok' } },
    { harness: 'copilot-cli', probe: { state: 'ok', version: '1.0.114' } },
    { harness: 'codex-cli', probe: { state: 'ok' } },
    { harness: 'antigravity-cli', probe: { state: 'ok' } },
  ] as unknown as HomeView['snapshots'];
  home.mcp.items[0].copies['antigravity-cli'] = { folder: 'OAuth', hash: 'oauth#1', directory: '/tmp/signin-page/.gemini/config/mcp_config.json' } as never;
  home.mcp.items[0].copies['copilot-cli'] = { folder: 'OAuth', hash: 'oauth#1', transport: 'http', remoteUrl: true, directory: '/tmp/signin-page/.copilot/mcp-config.json' } as never;
  home.mcp.items[1].copies['codex-cli'] = { folder: 'plain', hash: 'plain#1', directory: '/tmp/signin-page/.codex/config.toml' } as never;
  home.mcp.items.push(localFact('notes', ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli']));
  state.home = home;

  // Partial check with Antigravity keeps legend plain "• Not checked" because session-only cells draw a quiet dash "—";
  // ineligible Copilot CLI remote copies also draw "—" with their per-server command hover; Codex-only omits Connected note.
  home.mcp.items[1].copies['copilot-cli'] = { folder: 'plain', hash: 'plain#1', transport: 'http', remoteUrl: false, directory: '/tmp/signin-page/.copilot/mcp-config.json' } as never;
  state.mcpSignin = checksOf(home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' } } });
  let page = draw();
  assert.equal(textOf(findById(page, 'signin-unchecked-note')), '• Not checked');
  assert.equal(textOf(findNode(findById(page, 'signin-cell-antigravity-cli-oauth'), el => el.classList.contains('signin-session-mark'))), '—');
  assert.equal(textOf(findNode(findById(page, 'signin-cell-copilot-cli-plain'), el => el.classList.contains('signin-session-mark'))), '—');
  assert.equal(findById(page, 'signin-cell-copilot-cli-plain')?.attrs.title, 'In Copilot CLI. Sign in inside a session: /mcp auth plain');
  const codexOnly = makeHome(false, ['codex-cli']);
  codexOnly.snapshots = [{ harness: 'codex-cli', probe: { state: 'ok' } }] as unknown as HomeView['snapshots'];
  codexOnly.mcp.items[0].copies['codex-cli'] = { folder: 'OAuth', hash: 'oauth#1', transport: 'http', directory: '/tmp/signin-page/.codex/config.toml' } as never;
  state.home = codexOnly;
  state.mcpSignin = { home: codexOnly.home, columns: {} };
  assert.doesNotMatch(textOf(findById(draw(), 'signin-line-mark-card')), /Connected:/, 'Codex-only Check all (?) omits Connected note');
  state.home = home;

  // Checked cells render focusable .info-mark.signin-ok ticks for Connected, No sign-in needed, and Signed in (without duplicate aria-describedby);
  // Connected note moves into Check all (?) and disappears from individual cells; the filter chip says Needs sign-in N.
  const at = '2026-11-27T10:05:00Z';
  state.mcpSignin = {
    ...checksOf(home, {
      'claude-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'connected' }, notes: { is: 'connected' } },
      'copilot-cli': { OAuth: { is: 'connected' } },
      'codex-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'no-sign-in' }, notes: { is: 'no-sign-in' } },
    }),
    signins: { [signinKey('codex-cli', 'oauth')]: { tool: 'codex-cli', row: 'oauth', copy: cellKey(signinRows(home).find(r => r.id === 'oauth')!, signinRows(home).find(r => r.id === 'oauth')!.cells['codex-cli']!), at, end: { signedIn: true } } },
  };
  page = draw();
  assert.equal(findById(page, 'signin-connected-mark'), undefined, 'no lone (?) mark on Connected tick cell');
  assert.match(textOf(findById(page, 'signin-line-mark-card')), /Connected: The server answered\. Claude Code and Copilot CLI don’t say whether it needed a sign-in\./, 'Check all (?) holds Connected explanation');
  assert.equal(findById(page, 'signin-needed-filter')?.attrs['aria-label'], 'Needs sign-in 1');

  const claudeTick = findById(page, 'signin-ok-claude-cli-plain')!;
  const codexTick = findById(page, 'signin-ok-codex-cli-plain')!;
  const signedTick = findById(page, 'signin-ok-codex-cli-oauth')!;
  assert.equal(claudeTick?.tag, 'button', 'Connected tick is a focusable button');
  assert.equal(claudeTick?.attrs['aria-describedby'], undefined, 'tick omits duplicate aria-describedby');
  assert.equal(textOf(findById(page, 'signin-ok-claude-cli-plain-card')), 'Connected');
  assert.equal(textOf(findById(page, 'signin-ok-codex-cli-plain-card')), 'No sign-in needed');
  assert.equal(textOf(findById(page, 'signin-ok-codex-cli-oauth-card')), 'Signed in');
  assert.equal(codexTick?.classList.contains('info-mark'), true);
  assert.equal(signedTick?.classList.contains('info-mark'), true);

  // Open Local servers (1): both Copilot CLI and Antigravity Local cells draw quiet focusable Local text buttons (zero SVGs, no #signin-ok-*), and rows omit repeated "Local" sublabel.
  page = openLocal(page);
  const localBody = findById(page, 'signin-local-rows')!;
  assert.equal(findNode(localBody, el => el.classList.contains('signin-local')), undefined, 'rows inside Local servers omit repeated Local sublabel');
  for (const [tool, title] of [['copilot-cli', 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.'], ['antigravity-cli', 'In Antigravity. Runs on this computer. Central Knot doesn’t check this server here.']] as const) {
    const localBtn = findById(localBody, `signin-local-${tool}-notes`)!;
    assert.deepEqual([localBtn?.tag, localBtn?.classList.contains('signin-local-cell'), textOf(localBtn), localBtn?.attrs['aria-label'], localBtn?.attrs['aria-describedby'],
      findNode(localBtn, el => el.tag === 'svg'), textOf(findById(localBody, `signin-local-${tool}-notes-card`)), findById(localBody, `signin-ok-${tool}-notes`)],
      ['button', true, 'Local', 'Local server', undefined, undefined, title, undefined], `${tool} Local cell renders quiet focusable Local button`);
  }
});

test('Copilot CLI unconfirmed Signed in renders paired check and info marks inside .signin-keep with Signed in cell title and conditional timestamp', () => {
  const managed: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const kind = { tools: managed, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
  const home = {
    home: '/tmp/signin-ok-why', mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
    snapshots: [
      { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
      { harness: 'copilot-cli', probe: { state: 'ok', version: '1.0.114' } },
    ],
    sync: { managed, present: managed, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
    skills: kind, agents: kind,
    mcp: {
      ...kind,
      items: [{
        key: 'oauth', name: 'oauth', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
        copies: {
          'claude-cli': { folder: 'oauth', hash: 'o#1', transport: 'http', remoteUrl: true },
          'copilot-cli': { folder: 'oauth', hash: 'o#1', transport: 'http', remoteUrl: true },
        },
      }],
      library: {},
    },
    pluginItems: [],
  } as unknown as HomeView;
  const [oauth] = signinRows(home);
  const today = (minutes: number, seconds = 0) => { const d = new Date(); d.setHours(10, minutes, seconds, 0); return d.toISOString(); };
  const unconfirmed = 'To check, Central Knot made a Copilot CLI session. Copilot CLI didn’t confirm removing it, so it may still be in Copilot CLI’s sessions.';

  // (a) Matching Check all summary time: paired ✓ (?) inside .signin-keep, no duplicate .signin-when, no plain "Signed in" text.
  state.home = home;
  state.mcpSignin = {
    home: home.home, copilotVersion: '1.0.114', all: today(0, 10), columns: {},
    signins: { [signinKey('copilot-cli', 'oauth')]: { tool: 'copilot-cli', row: 'oauth', copy: cellKey(oauth, oauth.cells['copilot-cli']!), at: today(0, 45), end: { signedIn: true, unconfirmed: true }, version: '1.0.114' } },
  };
  let page = draw();
  const assertPaired = (root: FakeNode, expectWhen: string | null) => {
    const td = findById(root, 'signin-cell-copilot-cli-oauth')!;
    const words = findNode(td, el => el.classList.contains('signin-words'))!;
    const keep = findNode(words, el => el.classList.contains('signin-keep'))!;
    const okBtn = findById(keep, 'signin-ok-copilot-cli-oauth')!;
    const whyBtn = findById(keep, 'signin-why-copilot-cli-oauth')!;
    const plainText = words.children.filter(c => typeof c === 'string').join('').trim();
    const when = findNode(words, el => el.classList.contains('signin-when'));
    assert.deepEqual([td.attrs.title, 'data-info-block' in td.attrs, plainText], ['Signed in', true, '']);
    assert.deepEqual([okBtn?.tag, okBtn?.classList.contains('signin-ok'), okBtn?.attrs['aria-label'], okBtn?.attrs.title, textOf(findById(keep, 'signin-ok-copilot-cli-oauth-card'))],
      ['button', true, 'Signed in', '', 'Signed in']);
    assert.deepEqual([whyBtn?.tag, whyBtn?.attrs['aria-label'], whyBtn?.attrs.title, textOf(findById(keep, 'signin-why-copilot-cli-oauth-card'))],
      ['button', 'About Copilot CLI’s sign-in', '', unconfirmed]);
    assert.equal(when ? textOf(when) : null, expectWhen);
  };
  assertPaired(page, null);

  // (b) Differing timestamp: .signin-when renders beside the paired ✓ (?) mark.
  state.mcpSignin.all = today(5, 0);
  page = draw();
  assertPaired(page, timeOrDay(today(0, 45)));
});

test('Hydrated Copilot CLI unconfirmed records restore header (?) for Check records and paired cell ✓ (?) for signed-in records, clear on confirmed Check, and stay absent when not checkable', async () => {
  const managed: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const mkActual = (version: string, mode: 'actual' | 'fixture' = 'actual'): HomeView => {
    const kind = { tools: managed, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] };
    return {
      home: '/tmp/signin-hydrate-unconfirmed', mode, label: 'This computer’s home', readId: 1, syncOn: true,
      snapshots: [
        { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
        { harness: 'copilot-cli', probe: { state: 'ok', version } },
      ],
      sync: { managed, present: managed, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
      skills: kind, agents: kind,
      mcp: {
        ...kind,
        items: [
          { key: 'plain', name: 'plain', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http', copies: { 'claude-cli': { folder: 'plain', hash: 'p#1', transport: 'http', remoteUrl: true }, 'copilot-cli': { folder: 'plain', hash: 'p#1', transport: 'http', remoteUrl: true } } },
          { key: 'oauth', name: 'oauth', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http', copies: { 'copilot-cli': { folder: 'oauth', hash: 'o#1', transport: 'http', remoteUrl: true } } },
        ],
        library: {},
      },
      pluginItems: [],
    } as unknown as HomeView;
  };
  const base = mkActual('1.0.114');
  const rows = signinRows(base), plain = rows.find(r => r.id === 'plain')!, oauth = rows.find(r => r.id === 'oauth')!;
  const plainKey = JSON.stringify(['1.0.114', ...JSON.parse(cellKey(plain, plain.cells['copilot-cli']!))]);
  const oauthKey = JSON.stringify(['1.0.114', ...JSON.parse(cellKey(oauth, oauth.cells['copilot-cli']!))]);
  const unconfirmed = 'To check, Central Knot made a Copilot CLI session. Copilot CLI didn’t confirm removing it, so it may still be in Copilot CLI’s sessions.';
  const flush = () => new Promise(done => setImmediate(done));

  // 1. Hydrated unconfirmed Check record restores #signin-unconfirmed-copilot-cli with 0 spawns, then clears on confirmed live Check and stays gone on second hydration.
  let spawns = 0;
  checkHandler = async () => { spawns++; return { servers: { plain: { is: 'connected' }, oauth: { is: 'connected' } } }; };
  keptWrites = [];
  const withCheck = mkActual('1.0.114');
  (withCheck as unknown as Record<string, unknown>).signinKept = [
    { serverKey: plainKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T09:00:00Z', unconfirmed: true },
  ];
  nextHomeView = withCheck;
  await loadHome('actual');
  let page = draw();
  assert.equal(spawns, 0);
  assert.equal(textOf(findById(page, 'signin-unconfirmed-copilot-cli-card')), unconfirmed);
  // Live confirmed Check removes the header (?) and writes rewritten records without unconfirmed.
  findById(page, 'signin-check-copilot-cli')!.click();
  await flush();
  page = rendered!;
  assert.equal(findById(page, 'signin-unconfirmed-copilot-cli'), undefined);
  assert.ok(keptWrites.length >= 1);
  const rewritten = keptWrites.at(-1)![1] as unknown[];
  const secondLoad = mkActual('1.0.114');
  (secondLoad as unknown as Record<string, unknown>).signinKept = rewritten;
  nextHomeView = secondLoad;
  await loadHome('actual');
  page = draw();
  assert.equal(findById(page, 'signin-unconfirmed-copilot-cli'), undefined, 'second hydration from rewritten records keeps header (?) gone');

  // 2. Hydrated unconfirmed signed-in record alone renders paired ✓ (?) in its cell with no spurious header (?).
  const withSigned = mkActual('1.0.114');
  (withSigned as unknown as Record<string, unknown>).signinKept = [
    { serverKey: oauthKey, tool: 'copilot-cli', outcome: 'signed-in', checkedAt: '2026-11-29T09:05:00Z', unconfirmed: true },
  ];
  nextHomeView = withSigned;
  await loadHome('actual');
  page = draw();
  assert.equal(findById(page, 'signin-unconfirmed-copilot-cli'), undefined, 'signed-in record alone adds no header (?)');
  const td = findById(page, 'signin-cell-copilot-cli-oauth')!;
  const keep = findNode(td, el => el.classList.contains('signin-keep'))!;
  assert.deepEqual([td.attrs.title, findById(keep, 'signin-ok-copilot-cli-oauth')?.attrs['aria-label'], findById(keep, 'signin-why-copilot-cli-oauth')?.attrs['aria-label'],
    textOf(findById(keep, 'signin-why-copilot-cli-oauth-card'))],
    ['Signed in', 'Signed in', 'About Copilot CLI’s sign-in', unconfirmed]);

  // 3. When Copilot CLI is not checkable (unsupported version or Practice), header (?) stays absent even if signinKept had unconfirmed records.
  for (const blocked of [mkActual('1.0.104'), mkActual('1.0.114', 'fixture')]) {
    (blocked as unknown as Record<string, unknown>).signinKept = [
      { serverKey: plainKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T09:00:00Z', unconfirmed: true },
    ];
    nextHomeView = blocked;
    await loadHome(blocked.mode);
    page = draw();
    assert.equal(findById(page, 'signin-unconfirmed-copilot-cli'), undefined);
  }
});

test('Unchecked page with Local servers open shows quiet Local buttons on both Antigravity and session-only Copilot CLI while explaining Local in both session cards, and the Needs sign-in chip counts each tool’s sign-in', () => {
  const allTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'antigravity-cli'];
  const home = makeHome(false, allTools);
  home.mode = 'actual';
  home.snapshots = [
    { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
    { harness: 'copilot-cli', probe: { state: 'ok', version: '1.0.104' } },
    { harness: 'codex-cli', probe: { state: 'ok', version: '0.171.0' } },
    { harness: 'antigravity-cli', probe: { state: 'ok', version: '1.5.14' } },
  ] as unknown as HomeView['snapshots'];
  home.mcp.items[0].copies['copilot-cli'] = { folder: 'OAuth', hash: 'oauth#1', transport: 'http', remoteUrl: true } as never;
  home.mcp.items[0].copies['antigravity-cli'] = { folder: 'OAuth', hash: 'oauth#1', transport: 'http' } as never;
  home.mcp.items[1].copies['codex-cli'] = { folder: 'plain', hash: 'plain#1', transport: 'http' } as never;
  home.mcp.items[2].copies['codex-cli'] = { folder: 'issues', hash: 'issues#1', transport: 'http' } as never;
  home.mcp.items.push(localFact('notes', allTools));
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  let page = openLocal(draw());
  // Checkable tools show quiet unchecked dot on local row while both session-only tools show quiet Local text buttons (zero SVGs).
  for (const tool of ['claude-cli', 'codex-cli'] as const) {
    const dot = findNode(findById(page, `signin-cell-${tool}-notes`), el => el.classList.contains('signin-unchecked'));
    assert.deepEqual([textOf(dot), dot?.attrs['aria-label']], ['•', 'Not checked'], tool);
  }
  for (const [tool, title] of [['copilot-cli', 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.'], ['antigravity-cli', 'In Antigravity. Runs on this computer. Central Knot doesn’t check this server here.']] as const) {
    const btn = findById(page, `signin-local-${tool}-notes`)!;
    assert.deepEqual([
      textOf(btn),
      btn?.classList.contains('signin-local-cell'),
      btn?.attrs['aria-label'],
      findNode(btn, el => el.tag === 'svg'),
      textOf(findById(page, `signin-local-${tool}-notes-card`)),
      findById(page, `signin-ok-${tool}-notes`),
      findById(page, `signin-cell-${tool}-notes`)?.attrs.title,
    ], ['Local', true, 'Local server', undefined, title, undefined, title], tool);
  }
  assert.match(textOf(findById(page, 'signin-session-antigravity-cli-card')), /Local means a local server/);
  assert.match(textOf(findById(page, 'signin-session-copilot-cli-card')), /Local means a local server/);

  // 5 tool×server cells needing sign-in across Claude Code & Codex: the chip reads "Needs sign-in 5", its count the cells and its hover the 3 servers they
  // are on (OAuth, plain, issues), while Antigravity Local stays a quiet Local button after Check.
  state.mcpSignin = checksOf(home, {
    'claude-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'needs-sign-in' }, issues: { is: 'needs-sign-in' }, notes: { is: 'connected' } },
    'codex-cli': { OAuth: { is: 'needs-sign-in' }, plain: { is: 'needs-sign-in' }, issues: { is: 'no-sign-in' }, notes: { is: 'no-sign-in' } },
  });
  page = openLocal(draw());
  assert.deepEqual([textOf(findNode(findById(page, 'signin-needed-filter'), el => el.classList.contains('chip-count'))), findById(page, 'signin-needed-filter')?.attrs['aria-label'],
    findById(page, 'signin-needed-filter')?.attrs.title], ['5', 'Needs sign-in 5', '5 sign-ins on 3 servers']);
  assert.equal(textOf(findById(page, 'signin-local-antigravity-cli-notes')), 'Local');
  assert.equal(findById(page, 'signin-ok-antigravity-cli-notes'), undefined);
  assert.equal(findById(page, 'signin-ok-claude-cli-notes')?.attrs['aria-label'], 'Connected');
  assert.equal(findById(page, 'signin-ok-codex-cli-notes')?.attrs['aria-label'], 'No sign-in needed');
});

const byServer = () => {
  const page = draw();
  if (findNode(page, node => node.classList.contains('signin-table'))) findById(page, 'signin-compare')!.click();
  return draw();
};

test('Connections checks on entry once, including folded tools, with manual override and a per-copy freshness window', async () => {
  const { runAfterLayout } = await import('../src/dom.ts');
  const settle = async () => { runAfterLayout(); await new Promise(done => setImmediate(done)); };
  const home = makeHome();
  home.mcp.items = [fact('OAuth'), localFact('notes')];
  home.pluginItems = [];
  delete home.mcp.items[0].copies['claude-cli'];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const calls: string[] = [];
  checkHandler = async tool => { calls.push(tool); return { servers: {} }; };
  const page = byServer();
  const oauth = findById(page, 'server-oauth');
  assert.ok(oauth);
  assert.match(textOf(oauth), /All tools/);
  assert.match(textOf(oauth), /Not checked/);
  assert.ok(findById(oauth, 'connection-check-codex-cli-oauth'));
  assert.ok(findById(page, 'enable-mcp-oauth-codex-cli'));
  assert.equal(findById(page, 'server-tools-oauth'), undefined);
  assert.equal(findById(page, 'server-notes'), undefined);
  assert.equal(findById(page, 'signin-auto')?.attrs['aria-checked'], 'true');
  await settle();
  assert.deepEqual(calls, tools);
  await settle();
  state.visit++;
  await settle();
  assert.deepEqual(calls, tools, 'redraw and quick return reuse both reports');
  const saved = state.mcpSignin.saved;
  state.mcpSignin = { home: home.home, saved, columns: {} };
  await settle();
  assert.deepEqual(calls, tools, 'a reopened home also uses recent saved reports');
  for (const entry of saved!) if (entry.tool === 'codex-cli') entry.checkedAt = new Date(Date.now() - 16 * 60_000).toISOString();
  state.visit++;
  await settle();
  assert.deepEqual(calls.splice(2), ['codex-cli'], 'only the expired tool runs');
  home.mcp.items[0].copies['codex-cli']!.hash += '-edited';
  followView(state.mcpSignin, home);
  checkHandler = async tool => { calls.push(tool); throw new Error('unavailable'); };
  state.visit++;
  await settle();
  state.visit++;
  await settle();
  assert.deepEqual(calls.splice(2), ['codex-cli'], 'an edited server is checked but a failed request is not retried on a quick revisit');
  findById(draw(), 'signin-check-all')!.click();
  await settle();
  assert.deepEqual(calls.splice(2), tools, 'Check all always forces a fresh run');
  findById(draw(), 'signin-auto')!.click();
  state.mcpSignin = { home: home.home, columns: {} };
  state.visit++;
  await settle();
  assert.deepEqual(calls, tools, 'preference off');
  findById(draw(), 'signin-auto')!.click();
});

test('Automatic checks skip unsupported and unsafe copies, keep fresh results for siblings and stop on navigation or home change', async () => {
  const { runAfterLayout } = await import('../src/dom.ts');
  const settle = async () => { byServer(); runAfterLayout(); await new Promise(done => setImmediate(done)); };
  const home = makeHome();
  const calls: string[] = [];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {}, all: new Date().toISOString() };
  checkHandler = async tool => { calls.push(tool); return { failed: 'timeout' }; };
  home.pluginItems![0].items[0].launchProblem = 'It starts bare node with no script or arguments.';
  followView(state.mcpSignin, home);
  await settle();
  assert.equal(state.mcpSignin.all, undefined);
  assert.deepEqual(calls, ['codex-cli'], 'a broken installed plugin blocks even a healthy sibling’s Claude check');
  const plugin = findById(draw(), 'server-tracker@probe-market/issues')!;
  assert.match(textOf(plugin), /Update the plugin/);
  assert.ok(findById(plugin, 'enable-mcp-tracker@probe-market/issues-claude-cli'));
  findById(plugin, 'connection-repair-claude-cli-tracker@probe-market/issues')!.querySelector('.row-file-btn')!.click();
  await new Promise(done => setImmediate(done));
  assert.match(textOf(findById(draw(), 'file-panel-mcpsignin')), /plugin.example/);
  state.visit++;
  await settle();
  assert.deepEqual(calls.splice(0), ['codex-cli'], 'the timeout also has a cooldown');
  for (const mode of ['fixture', 'custom'] as const) {
    const other = makeHome();
    other.mode = mode;
    if (mode === 'custom') other.sync.access = { allowed: false, reason: 'Preview only' };
    state.home = other;
    state.mcpSignin = { home: other.home, columns: {} };
    await settle();
    assert.deepEqual(calls, []);
  }
  const current = makeHome();
  state.home = current;
  state.mcpSignin = { home: current.home, columns: {} };
  let release!: () => void;
  checkHandler = tool => new Promise(resolve => { calls.push(tool); release = () => resolve({ servers: {} }); });
  await settle();
  await settle();
  assert.deepEqual(calls, ['claude-cli'], 'one at a time');
  state.page = 'library';
  state.visit++;
  release();
  await settle();
  assert.deepEqual(calls, ['claude-cli'], 'no new requests on the Library');
  state.page = 'mcpsignin';
  state.visit++;
  await settle();
  assert.deepEqual(calls, tools, 'only the remaining tool on return');
  state.home = { ...current, home: '/tmp/other-home' };
  state.mcpSignin = { home: state.home.home, columns: {} };
  release();
  await new Promise(done => setImmediate(done));
  assert.deepEqual(state.mcpSignin.columns, {}, 'a late answer never appears in another home');
});

test('A healthy direct copy cannot hide a linked plugin’s malformed launch command', () => {
  const home = makeHome(), direct = home.mcp.items.find(item => item.key === 'issues')!;
  direct.fromSource = { link: 'plugin:tracker@probe-market' };
  home.pluginItems![0].items[0].launchProblem = 'It starts bare node with no script or arguments.';
  const rows = signinRows(home);
  assert.ok(launchBlockedTools(home, rows.filter(row => !row.plugin))['claude-cli'], 'launch checks are independent of row folding');
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const page = byServer();
  assert.ok(findById(page, 'connection-repair-claude-cli-tracker@probe-market/issues'));
  assert.ok(findById(page, 'connection-check-claude-cli-issues')!.disabled);
  assert.equal(findById(page, 'connection-remove-claude-cli-issues'), undefined);
  home.pluginItems![0].serversOff = ['issues'];
  assert.deepEqual(launchBlockedTools(home, []), {});
});

test('Undo never promises to re-install a broken definition and returns after repair', () => {
  const home = makeHome(), fact = home.mcp.items[0];
  home.mcp.library.oauth.except = ['claude-cli'];
  const event = { id: 'test', at: '', of: 'mcp', key: 'mcp:oauth', item: 'OAuth', kind: 'off', cause: 'switch', only: 'claude-cli', losers: [], orderProved: true } as const;
  const offer = () => {
    const entry = { ...event, losers: [] }, { item, now } = entriesNow(home)(entry);
    return libraryAction(entry, item, now);
  };
  fact.storedLaunchProblem = 'It has no URL.';
  assert.equal(offer(), undefined);
  delete fact.storedLaunchProblem;
  assert.ok(offer());
});

test('A changed copy while another tool answers cannot earn a fresh Check all time', async () => {
  const home = makeHome();
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  checkHandler = async tool => {
    if (tool === 'codex-cli') {
      home.mcp.items[0].copies['claude-cli']!.hash += '-edited';
      followView(state.mcpSignin, home);
    }
    return { servers: {} };
  };
  findById(byServer(), 'signin-check-all')!.click();
  await new Promise(done => setImmediate(done));
  assert.ok(state.mcpSignin.columns['codex-cli']);
  assert.equal(state.mcpSignin.all, undefined);
  assert.match(textOf(findById(draw(), 'connection-result-claude-cli-oauth')), /Not checked/);
});

test('A removed server’s pending login still offers Stop, including when it was the last server', () => {
  const home = makeHome(true);
  state.home = home;
  const tool = 'codex-cli', row = 'oauth';
  state.mcpSignin = { home: home.home, columns: {}, signins: { [signinKey(tool, row)]: { tool, row, copy: 'gone', gone: true } } };
  assert.ok(findById(byServer(), 'connection-stop'));
});

test('An Off Library server with no entries remains in Connections, and a preview offers manual sign-in only', () => {
  const home = makeHome(), checks = checksOf(home, { 'codex-cli': { OAuth: { is: 'needs-sign-in' } } });
  state.home = home;
  state.mcpSignin = checks;
  const page = byServer();
  assert.ok(findById(page, 'connection-copy-codex-cli-oauth'));
  assert.equal(findById(page, 'connection-act-codex-cli-oauth'), undefined);
  assert.match(textOf(findById(page, 'connection-result-codex-cli-oauth')), /codex mcp login -- OAuth/);
  home.mcp.items = [{ ...fact('OAuth'), copies: {}, on: false }];
  home.mcp.library.oauth.on = false;
  followView(checks, home);
  const off = byServer();
  assert.ok(findById(off, 'switch-mcp-oauth'));
  assert.equal(findById(off, 'connection-result-codex-cli-oauth'), undefined);
  assert.match(textOf(findById(off, 'server-oauth')), /No configured copies/);
});

test('A folded plugin copy opens its own entry even when another tool still shows a standalone plugin row', async () => {
  const home = makeHome();
  const plugin = home.pluginItems![0];
  home.pluginItems = [plugin, { ...plugin, tool: 'codex-cli' }];
  home.mcp.items = [{ ...fact('issues'), copies: {}, plugin: { 'claude-cli': { plugin: 'tracker', marketplace: 'probe-market' } } }];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const page = byServer();
  assert.ok(findById(page, 'server-tracker@probe-market/issues'));
  const source = findById(page, 'server-issues');
  findNode(source, el => el.classList.contains('row-file-btn'))!.click();
  await new Promise(done => setImmediate(done));
  const entry = findById(findById(draw(), 'server-issues'), 'file-panel-mcpsignin');
  assert.equal(textOf(findNode(entry, el => el.classList.contains('file-open-name'))), 'Claude Code’s copy');
  assert.match(textOf(findNode(entry, el => el.tag === 'pre')), /plugin.example\/tracker\/issues/);
});

test('A direct name shaped like a plugin key keeps its own entry, switch and command target', async () => {
  const home = makeHome(), name = 'tracker@probe-market/issues';
  home.mcp.items = [fact(name)];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const rows = signinRows(home), plugin = rows.find(row => row.plugin)!;
  assert.equal(new Set(rows.map(row => row.id)).size, 2);
  const page = byServer(), article = findById(page, `server-${plugin.id}`)!;
  assert.ok(findById(article, `switch-mcp-${plugin.id}`));
  assert.ok(findById(findById(page, `server-${name}`), `add-mcp-${name}`));
  findNode(article, el => el.classList.contains('row-file-btn'))!.click();
  await new Promise(done => setImmediate(done));
  assert.match(textOf(findById(draw(), 'file-panel-mcpsignin')), /plugin.example\/tracker\/issues/);
  assert.equal(plugin.cells['claude-cli']?.name, 'plugin:tracker:issues');
});

test('An exclusion whose removal is waiting still shows a configured entry, not an independent copy', () => {
  const home = makeHome(), item = home.mcp.library.oauth, row = home.mcp.items[0];
  item.except = row.except = ['codex-cli'];
  row.plan = { current: ['claude-cli'], remove: ['codex-cli'], ownCopy: [], write: [], keep: [] } as unknown as LibraryFacts['plan'];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const held = textOf(findById(byServer(), 'server-oauth'));
  assert.match(held, /Removal pending/);
  assert.doesNotMatch(held, /Own copy/);
  row.plan = { ...row.plan!, remove: [], ownCopy: ['codex-cli'] };
  home.mcp.items = [...home.mcp.items];
  assert.match(textOf(findById(byServer(), 'server-oauth')), /Excluded · Own copy/);
});

test('Malformed MCP settings name the unreadable tool and explain how to try again, even with no rows', () => {
  const home = makeHome(true);
  home.mcp.unread = ['codex-cli'];
  home.mcp.unreadReasons = { 'codex-cli': 'Broken TOML in config.toml' };
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const words = textOf(byServer());
  assert.match(words, /Codex/);
  assert.match(words, /Broken TOML/);
  assert.match(words, /Refresh/);
  assert.doesNotMatch(words, /No MCP servers in your tools/);
});

test('OpenCode with an occupied sign-in port offers retry without the unusable command', () => {
  const home = makeHome(true, ['opencode-cli']), tool = 'opencode-cli';
  const server = fact('OAuth');
  server.copies = { [tool]: server.copies['claude-cli'] };
  home.mcp.items = [server];
  state.home = home;
  const row = signinRows(home)[0], copy = cellKey(row, row.cells[tool]!);
  state.mcpSignin = { home: home.home, columns: {}, signins: {
    [signinKey(tool, row.id)]: { row: row.id, tool, copy, at: '2026-12-09T10:02:00Z', end: { portInUse: 19876 } },
  } };
  const page = byServer();
  assert.match(textOf(findById(page, 'connection-act-opencode-cli-oauth')), /Try again/);
  assert.equal(findById(page, 'connection-copy-opencode-cli-oauth'), undefined);
});

test('A sign-in on one Library row still offers Stop in another row’s inline panel', async () => {
  const { inlineConnections } = await import('../src/mcpconnections.ts');
  const home = makeHome(), tool = 'claude-cli', row = 'tracker@probe-market/issues';
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {}, signins: { [signinKey(tool, row)]: { tool, row, copy: 'run' } } };
  const other = () => inlineConnections('oauth') as unknown as FakeNode;
  findById(other(), 'connections-oauth')!.click();
  const panel = other();
  assert.ok(findById(panel, 'connection-stop'));
  assert.match(textOf(panel), /Signing in to issues in Claude Code/);
  assert.doesNotMatch(textOf(panel), /tracker@probe-market/);
});

test('Only active destinations appear as exceptions, with no future tools promise for a restricted item', () => {
  const home = makeHome(), stored = home.mcp.library.oauth;
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const scope = () => findNode(findById(byServer(), 'server-oauth'), el => el.classList.contains('connection-rule'))!;
  stored.except = ['codex-cli', 'pi-cli'];
  assert.equal(textOf(scope()), 'Except Codex');
  stored.except = ['pi-cli'];
  assert.equal(textOf(scope()), 'Selected tools');
  assert.equal(scope().attrs.title, undefined);
});

test('A session-only local server says Local and never suggests a remote login', () => {
  const managed: HarnessId[] = ['copilot-cli', 'antigravity-cli'];
  const home = makeHome(true, managed);
  home.mcp.items = [localFact('helper', managed)];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };
  const page = byServer();
  for (const tool of managed) {
    const report = textOf(findById(page, `connection-result-${tool}-helper`));
    assert.match(report, /Local.*Runs on this computer/);
    assert.doesNotMatch(report, /auth|Check in a session/);
  }
});

test('An inline sign-in keeps Stop after the last entry is removed', async () => {
  const { inlineConnections } = await import('../src/mcpconnections.ts');
  const home = makeHome(), row = 'oauth', tool = 'codex-cli';
  home.mcp.items = [{ ...fact('OAuth'), copies: {}, on: false }];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {}, signins: { [signinKey(tool, row)]: { tool, row, copy: 'gone', gone: true } } };
  const drawInline = () => inlineConnections(row) as unknown as FakeNode;
  assert.ok(findById(drawInline(), 'connection-stop'));
  findById(drawInline(), 'connections-oauth')!.click();
  assert.equal(textOf(findById(drawInline(), 'connection-act-codex-cli-oauth')), 'Stop');
});

test('Copilot CLI plugin-only and folded remote servers work in By server, Compare tools, inline Connections and Check all without mislabelling a direct copy beside a disabled plugin', async () => {
  const { inlineConnections } = await import('../src/mcpconnections.ts');
  const { activityWords } = await import('../src/activityview.ts');
  const managed: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const home = makeHome(false, managed);
  home.mode = 'actual';
  home.snapshots = [
    { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
    { harness: 'copilot-cli', probe: { state: 'ok', version: '1.0.113' } },
  ] as unknown as HomeView['snapshots'];
  home.mcp.items = [
    // Folded copy: Claude has direct copy, Copilot has it through enabled plugin `demo@sample`.
    {
      key: 'atlassian', name: 'atlassian', description: 'HTTP · https://mcp.atlassian.com/v1/mcp', on: true, except: [], cannot: {}, edited: [], transport: 'http',
      copies: { 'claude-cli': { folder: 'atlassian', hash: 'atl#1', directory: '/tmp/.claude.json', transport: 'http', remoteUrl: true } } as never,
      plugin: { 'copilot-cli': { plugin: 'demo', marketplace: 'sample', version: '1.0.0', name: 'atlassian', hash: 'atl#p1' } },
    },
    // Direct copy sharing bare name `shared` with a cleanly disabled plugin `old@sample`.
    {
      key: 'shared', name: 'shared', description: 'HTTP · https://shared.example.test/mcp', on: true, except: [], cannot: {}, edited: [], transport: 'http',
      copies: { 'copilot-cli': { folder: 'shared', hash: 'sh#1', directory: '/tmp/.copilot/mcp-config.json', transport: 'http', remoteUrl: true } } as never,
    },
  ];
  home.pluginItems = [
    {
      tool: 'copilot-cli', plugin: 'demo', marketName: 'sample', version: '1.0.0', listed: true,
      items: [
        { kind: 'mcp', name: 'atlassian', description: '', runs: 'https://mcp.atlassian.com/v1/mcp', transport: 'http', remoteUrl: true, hash: 'atl#p1' },
        { kind: 'mcp', name: 'events', description: '', runs: 'https://mcp.atlassian.com/v1/sse', transport: 'sse', remoteUrl: true, hash: 'ev#p1' },
      ],
    },
    {
      tool: 'copilot-cli', plugin: 'old', marketName: 'sample', version: '1.0.0', off: true, listed: true,
      items: [{ kind: 'mcp', name: 'shared', description: '', runs: 'https://old.example.test/mcp', transport: 'http', remoteUrl: true, hash: 'old#p1' }],
    },
  ];
  state.home = home;
  state.mcpSignin = { home: home.home, columns: {} };

  const checkedCalls: { tool: string; names: string[]; off: string[] }[] = [];
  const prevCheck = window.centralKnot.checkSignin;
  window.centralKnot.checkSignin = async (tool, _h, names, off): Promise<SigninAnswer> => {
    checkedCalls.push({ tool, names: names ?? [], off: off ?? [] });
    if (tool === 'copilot-cli') {
      return { servers: { atlassian: { is: 'needs-sign-in' }, events: { is: 'connected' }, shared: { is: 'connected' } } };
    }
    return { servers: { atlassian: { is: 'connected' } } };
  };
  try {
    // 1. By server shows Check Copilot CLI for both folded `atlassian` and plugin-only `events` (`demo@sample/events`), and runs Check all.
    let listPage = byServer();
    assert.ok(findById(listPage, 'connection-check-copilot-cli-atlassian'), 'folded Copilot plugin copy has Check button');
    assert.ok(findById(listPage, 'connection-check-copilot-cli-demo@sample/events'), 'plugin-only Copilot row has Check button');
    findById(listPage, 'signin-check-all')!.click();
    for (let i = 0; i < 20 && state.mcpSignin.checking; i++) await new Promise(r => setTimeout(r, 10));
    const copilotCall = checkedCalls.find(c => c.tool === 'copilot-cli')!;
    assert.deepEqual(copilotCall.names.sort(), ['atlassian', 'events', 'shared']);
    assert.equal(copilotCall.off.includes('shared'), false, 'disabled plugin sharing bare name never marks active direct copy off in Recent events');
    const activity = activityWords({
      kind: 'check', tool: 'copilot-cli', names: copilotCall.names, off: copilotCall.off,
      answer: { servers: { atlassian: { is: 'needs-sign-in' }, events: { is: 'connected' }, shared: { is: 'connected' } } },
    });
    assert.ok(activity.details.includes('atlassian · Needs sign-in'));
    assert.ok(activity.details.includes('events · Connected'));
    assert.ok(activity.details.includes('shared · Connected'));

    // 2. By server shows Needs sign-in + Sign in on folded `atlassian` and Connected on plugin-only `events`.
    listPage = byServer();
    assert.match(textOf(findById(listPage, 'connection-result-copilot-cli-atlassian')), /Needs sign-in/);
    assert.equal(textOf(findById(listPage, 'connection-act-copilot-cli-atlassian')), 'Sign in');
    assert.match(textOf(findById(listPage, 'connection-result-copilot-cli-demo@sample/events')), /Connected/);

    // 3. Compare tools grid shows live status, Sign in action, and Needs sign-in 1 chip across both rows.
    findById(listPage, 'signin-compare')!.click();
    const gridPage = draw();
    assert.match(textOf(findById(gridPage, 'signin-cell-copilot-cli-atlassian')), /Needs sign-in/);
    assert.equal(textOf(findById(gridPage, 'signin-act-copilot-cli-atlassian')), 'Sign in');
    assert.equal(findById(gridPage, 'signin-ok-copilot-cli-demo@sample/events')?.attrs['aria-label'], 'Connected');
    assert.equal(findById(gridPage, 'signin-needed-filter')?.attrs['aria-label'], 'Needs sign-in 1');

    // 4. Inline Connections on both folded row and plugin-only row exposes action in place with details one click.
    const inlineFolded = () => inlineConnections('atlassian') as unknown as FakeNode;
    assert.match(textOf(findById(inlineFolded(), 'connections-atlassian')), /Connections · 1 sign-in needed/);
    findById(inlineFolded(), 'connections-atlassian')!.click();
    assert.equal(textOf(findById(inlineFolded(), 'connection-act-copilot-cli-atlassian')), 'Sign in');
    const inlinePlugin = () => inlineConnections('demo@sample/events') as unknown as FakeNode;
    findById(inlinePlugin(), 'connections-demo@sample/events')!.click();
    assert.match(textOf(findById(inlinePlugin(), 'connection-result-copilot-cli-demo@sample/events')), /Connected/);
  } finally { window.centralKnot.checkSignin = prevCheck; }
});

test('Copilot CLI plugin flag disagreement shows Plugin settings disagree without Check/Sign in or a misleading On/Off switch, keeping configuration one click away', async () => {
  const { inlineConnections } = await import('../src/mcpconnections.ts');
  const shown: string[] = [];
  const prevShow = window.centralKnot.showFile;
  window.centralKnot.showFile = async (path: string) => { shown.push(path); };
  try {
    for (const [label, off] of [['config-on-settings-off', undefined], ['config-off-settings-on', true]] as const) {
      const managed: HarnessId[] = ['claude-cli', 'copilot-cli'];
      const home = makeHome(false, managed);
      home.mode = 'actual';
      home.snapshots = [
        { harness: 'claude-cli', root: '/tmp/signin-page/.claude', probe: { state: 'ok', version: '2.1.330' } },
        { harness: 'copilot-cli', root: '/tmp/signin-page/.copilot', probe: { state: 'ok', version: '1.0.113' } },
      ] as unknown as HomeView['snapshots'];
      home.mcp.items = [{
        key: 'atlassian', name: 'atlassian', description: 'HTTP · https://mcp.atlassian.com/v1/mcp', on: true, except: [], cannot: {}, edited: [], transport: 'http',
        copies: { 'claude-cli': { folder: 'atlassian', hash: 'atl#1', directory: '/tmp/.claude.json', transport: 'http', remoteUrl: true } } as never,
        plugin: { 'copilot-cli': { plugin: 'demo', marketplace: 'sample', version: '1.0.0', name: 'atlassian', hash: 'atl#p1', ...(off ? { off } : {}) } },
      }];
      home.mcp.library = { atlassian: { key: 'atlassian', name: 'atlassian', on: true, hash: 'atl#1', versions: [], except: [], applied: {}, own: {} } as never };
      home.pluginItems = [
        {
          tool: 'claude-cli', plugin: 'demo', marketName: 'sample', version: '1.0.0', listed: true, source: 'team/sample',
          items: [{ kind: 'mcp', name: 'shared-ev', description: '', runs: 'https://mcp.atlassian.com/v1/shared', transport: 'http', remoteUrl: true, hash: 'sh#p1' }],
        },
        {
          tool: 'copilot-cli', plugin: 'demo', marketName: 'sample', version: '1.0.0', listed: true, source: 'team/sample',
          ...(off ? { off } : { mcpOff: true as const }), mcpFlagDisagrees: true as const,
          items: [
            { kind: 'mcp', name: 'atlassian', description: '', runs: 'https://mcp.atlassian.com/v1/mcp', transport: 'http', remoteUrl: true, hash: 'atl#p1' },
            { kind: 'mcp', name: 'events', description: '', runs: 'https://mcp.atlassian.com/v1/sse', transport: 'sse', remoteUrl: true, hash: 'ev#p1' },
            { kind: 'mcp', name: 'shared-ev', description: '', runs: 'https://mcp.atlassian.com/v1/shared', transport: 'http', remoteUrl: true, hash: 'sh#p1' },
          ],
        },
      ];
      state.home = home;
      state.mcpSignin = { home: home.home, columns: {} };
      state.page = 'mcpsignin';

      const listPage = byServer();
      for (const id of ['atlassian', 'demo@sample/events', 'demo@sample/shared-ev']) {
        const card = findById(listPage, `server-${id}`)!;
        const resultText = textOf(findById(card, `connection-result-copilot-cli-${id}`));
        assert.match(resultText, /Plugin settings disagree/, `${label} ${id}: says settings disagree`);
        assert.doesNotMatch(resultText, /Off in Copilot CLI/, `${label} ${id}: no misleading Off`);
        assert.equal(findById(card, `connection-check-copilot-cli-${id}`), undefined, `${label} ${id}: no Check button`);
        assert.equal(findById(card, `connection-act-copilot-cli-${id}`), undefined, `${label} ${id}: no Sign in button`);
        const copilotLine = findNode(card, el => el.classList.contains('connection-line') && el.dataset.tool === 'copilot-cli')!;
        assert.equal(findNode(copilotLine, el => el.classList.contains('tool-switch')), undefined, `${label} ${id}: no misleading per-server toggle`);
        assert.doesNotMatch(textOf(copilotLine), /Click to turn/, `${label} ${id}: never pretends server switch enables plugin`);
        assert.ok(findNode(copilotLine, el => el.tag === 'button' && /Open plugin/.test(textOf(el))), `${label} ${id}: Open plugin one click away`);
        assert.ok(findNode(copilotLine, el => el.tag === 'button' && /Show settings/.test(textOf(el))), `${label} ${id}: Show settings one click away`);
      }
      // Folded Library row keeps its Library sync toggle; Copilot-only and multi-tool plugin rows omit misleading row-level toggles while keeping other tools' per-tool toggles.
      const foldedCard = findById(listPage, 'server-atlassian')!;
      assert.ok(findNode(foldedCard, el => el.classList.contains('connection-head')) && findById(foldedCard, 'switch-mcp-atlassian'), `${label}: folded Library row keeps its sync switch`);
      const pluginCard = findById(listPage, 'server-demo@sample/events')!;
      assert.equal(findNode(pluginCard, el => el.classList.contains('tool-switch')), undefined, `${label}: plugin-only row omits misleading row toggle`);
      assert.doesNotMatch(textOf(pluginCard), /Click to turn the plugin/, `${label}: no misleading plugin-enable effect`);
      const sharedCard = findById(listPage, 'server-demo@sample/shared-ev')!;
      const sharedHead = findNode(sharedCard, el => el.classList.contains('connection-head'))!;
      assert.equal(findNode(sharedHead, el => el.classList.contains('tool-switch')), undefined, `${label}: multi-tool plugin row omits aggregate switch when Copilot flags disagree`);
      const claudeLine = findNode(sharedCard, el => el.classList.contains('connection-line') && el.dataset.tool === 'claude-cli')!;
      assert.ok(findNode(claudeLine, el => el.classList.contains('tool-switch')), `${label}: other tool retains its own per-tool switch`);

      // One-click Show settings reveals Copilot CLI's config folder; Open plugin navigates to Plugins.
      shown.length = 0;
      const showBtn = findNode(pluginCard, el => el.tag === 'button' && /Show settings/.test(textOf(el)))!;
      showBtn.click();
      assert.deepEqual(shown, ['/tmp/signin-page/.copilot'], `${label}: Show settings reveals Copilot config folder`);

      // Compare tools grid shows warning Plugin settings disagree with (?) details one click away.
      findById(listPage, 'signin-compare')!.click();
      const gridPage = draw();
      const gridCell = findById(gridPage, 'signin-cell-copilot-cli-demo@sample/events')!;
      assert.match(textOf(gridCell), /Plugin settings disagree/, `${label}: grid says Plugin settings disagree`);
      assert.ok(findById(gridCell, 'signin-why-copilot-cli-demo@sample/events'), `${label}: grid keeps details one click behind (?)`);

      // Inline Connections on folded row shows the same status without Check/Sign in.
      const inlineFolded = () => inlineConnections('atlassian') as unknown as FakeNode;
      findById(inlineFolded(), 'connections-atlassian')!.click();
      const panel = inlineFolded();
      assert.match(textOf(findById(panel, 'connection-result-copilot-cli-atlassian')), /Plugin settings disagree/, `${label}: inline says Plugin settings disagree`);
      assert.equal(findById(panel, 'connection-check-copilot-cli-atlassian'), undefined, `${label}: inline omits Check`);
    }
  } finally {
    window.centralKnot.showFile = prevShow;
    state.page = 'mcpsignin';
  }
});
