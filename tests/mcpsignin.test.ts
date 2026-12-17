// MCP sign-in: each tool's own answer read and put in words (mcpsignin.ts), on what the tools printed for four stand-in servers
// (tests/mcpsignin/: a server that needs nothing, one that needs a sign-in, one that is down and one that never answers, measured
// 2026-11-21 with Claude Code 2.1.330, Codex 0.169.1, Pi 1.6.0 and OpenCode 1.19.6, each in a throwaway home, never signed in;
// a plugin's server beside a direct one of the same name with Claude Code 2.1.330 and Codex 0.171.0; names holding ": " and a
// quote, and OpenCode with no servers, the same way); the page's rows from the view the Library has, those that need him first,
// which cells an answer still holds for as views come, the time a column shows of its own, and the line saying what a check does
// for each mix of tools; and one check run for a home (mcpsigninrun.ts), on stand-in commands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { reportedAt, answerFor, applyCopilotFallback, askedNow, callbackPort, canCheckSignin, cannotRun, cellCheckable, cellKey, cellNow, cellSays, cellTools, checkedNames, checkLine, columnCheckedAt, columnFellBack, columnUnconfirmed, connectedCard, COPILOT_MIN_VERSION, createSigninKeeper, followView, grouped, hasOwnPort, inSessionWhy, isCheckableTool, isLocalRow, isSupportedCopilotVersion, lastSaid, listCommand, mergeSavedSignin, neededInHome, offersSignin, readAnswer, readSavedSignin, readSavedSigninMap, rowNeedsSignin, savedCellKey, shellLine, signInArgs, signInCommand,
  signinColumns, signinEnd, signinKey, signinRows, signinsNeeded, signinStarted, snapshotVersion, summaryCheckedAt, syncSaved, UNCONFIRMED, type SigninCell, type SigninChecks, type SigninRow, type SigninRun } from '../src/mcpsignin.ts';
import { harnessIds } from '../src/harnesses.ts';
import { timeOrDay } from '../src/model.ts';
import { checkLimit, checkSignin, signinRefusal, startSignin, stopChecks, stopCopilotCheck, stopSignin, type SigninAsk, type SigninNow } from '../src/mcpsigninrun.ts';
import { readPluginItems } from '../src/pluginitems.ts';
import { serversView } from '../src/servers.ts';
import type { HarnessId, HomeMode, HomeView, InstalledPlugin, LibraryFacts, SigninAnswer, SigninEnd } from '../src/types.ts';
import { standIn } from './standin.ts';

const captured = (file: string) => readFileSync(join(import.meta.dirname, 'mcpsignin', file), 'utf8');
/** A server every tool has under its name, Off there or not, its transport not known. */
const server = (name: string, off = false): SigninRow => ({ id: name, name, cells: Object.fromEntries(harnessIds.map(tool => [tool, { name, off }])) });
/** What each named server's cell says in `tool`'s column, after its command printed `stdout`: its words, then the tool's own behind its (?). */
const words = (tool: HarnessId, stdout: string, names: string[]) => {
  const answer = readAnswer(tool, stdout, stdout, names);
  return Object.fromEntries(names.map(name => { const said = cellSays(tool, server(name), answer, true); return [name, said.why ? `${said.words} (?) ${said.why}` : said.words]; }));
};
const four = ['plain', 'oauth', 'down', 'silent'];

test('Codex’s three statuses become three words: no sign-in needed, needs sign-in, can’t tell', () => {
  const codex = readAnswer('codex-cli', captured('codex-list.stdout'), '', four);
  assert.deepEqual(words('codex-cli', captured('codex-list.stdout'), four), {
    plain: 'No sign-in needed', oauth: 'Needs sign-in', down: 'Can’t tell', silent: 'Can’t tell',
  });
  assert.equal(cellSays('codex-cli', server('down'), codex, true).title, 'Codex can’t tell if it needs a sign-in');
  // Signed in, as the groundwork of 2026-11-20 saw it (not captured again: no sign-in is made here): o_auth and bearer_token.
  const signedIn = JSON.stringify([{ name: 'a', auth_status: 'o_auth' }, { name: 'b', auth_status: 'bearer_token' }]);
  assert.deepEqual(words('codex-cli', signedIn, ['a', 'b']), { a: 'Signed in', b: 'Signed in' });
});

test('Claude Code’s failure line keeps its reason, and a server that never answers says Claude Code’s own words for it', () => {
  assert.deepEqual(words('claude-cli', captured('claude-list.stdout'), four), {
    plain: 'Connected', oauth: 'Needs sign-in',
    down: 'Couldn’t reach (?) ECONNREFUSED: Unable to connect. Is the computer able to access the url?',
    silent: 'Couldn’t reach (?) MCP server "silent" connection timed out after 30000ms',
  });
});

test('Claude Code’s line is its server’s by the longest name it starts with: foo and “foo: bar” each keep their own', () => {
  assert.deepEqual(words('claude-cli', captured('claude-colon-names.stdout'), ['foo', 'foo: bar', 'O\'Reilly', 'with space']), {
    foo: 'Connected', 'foo: bar': 'Needs sign-in', 'O\'Reilly': 'Needs sign-in', 'with space': 'Needs sign-in',
  });
  assert.deepEqual(words('opencode-cli', captured('opencode-colon-names.stdout'), ['foo', 'foo: bar', 'with space']), {
    foo: 'Not reported', 'foo: bar': 'Needs sign-in', 'with space': 'Needs sign-in',
  });
});

test('Pi’s answer is read though it ended with exit code 1 for its failed servers: the others keep their words', () => {
  assert.deepEqual(words('pi-cli', captured('pi-list.stdout'), four), {
    plain: 'Connected', oauth: 'Needs sign-in', down: 'Couldn’t reach (?) fetch failed', silent: 'Couldn’t reach (?) MCP request timed out after 60000ms',
  });
});

test('OpenCode’s text is read line by line, its colours left out, a failed server’s reason from the line under it', () => {
  assert.deepEqual(words('opencode-cli', captured('opencode-list.stdout'), four), {
    plain: 'Connected', oauth: 'Needs sign-in',
    down: 'Couldn’t reach (?) SSE error: ECONNREFUSED: Unable to connect. Is the computer able to access the url?',
    silent: 'Couldn’t reach (?) Operation timed out after 30000ms',
  });
  // With no servers it says so, and that is a whole answer.
  assert.deepEqual(readAnswer('opencode-cli', captured('opencode-empty.stdout'), '', ['plain']), { servers: {} });
});

test('What a reader could not read is never made into a status: a state it doesn’t know is that server’s unread line', () => {
  const claude = readAnswer('claude-cli', 'Checking MCP server health…\n\nplain: http://127.0.0.1:1/mcp (HTTP) - ⏳ Pending approval\noauth: http://127.0.0.1:2/mcp (HTTP) - ✔ Connected\n', '', ['plain', 'oauth']);
  assert.deepEqual(['plain', 'oauth'].map(name => cellSays('claude-cli', server(name), claude, true)), [{ words: 'Couldn’t read Claude Code’s answer', line: 'plain: http://127.0.0.1:1/mcp (HTTP) - ⏳ Pending approval', heed: true }, { words: 'Connected', need: false }]);
  const openCode = readAnswer('opencode-cli', '┌  MCP Servers\n│\n●  ○ plain needs client registration\n│      http://127.0.0.1:1/mcp\n│\n└  1 server(s)\n', '', ['plain']);
  assert.deepEqual(cellSays('opencode-cli', server('plain'), openCode, true), { words: 'Couldn’t read OpenCode’s answer', line: '●  ○ plain needs client registration', heed: true });
  // OpenCode's heading and then an error is no list: the whole answer is unread, its first line kept for every cell.
  const cut = readAnswer('opencode-cli', '\u001b[0m┌  MCP Servers\n│\n\u001b[91mError: Unexpected end of JSON input\u001b[0m\n', '', ['plain']);
  assert.deepEqual(cellSays('opencode-cli', server('plain'), cut, true), { words: 'Couldn’t read OpenCode’s answer', line: 'Error: Unexpected end of JSON input', heed: true });
  // Claude Code's heading is no listing either: followed by an error, or by lines naming none of the servers asked about, it is unread.
  assert.deepEqual(readAnswer('claude-cli', 'Checking MCP server health…\n\nError: Failed to read the configuration\n', '', ['plain']), { unreadable: 'Error: Failed to read the configuration' });
  assert.deepEqual(readAnswer('claude-cli', 'Checking MCP server health…\n\nplain → reachable\n', '', ['plain']), { unreadable: 'plain → reachable' });
  // A server named like an object's own member is a server like any other.
  assert.equal(cellSays('codex-cli', server('__proto__'), readAnswer('codex-cli', JSON.stringify([{ name: '__proto__', auth_status: 'unsupported' }]), ''), true).words, 'No sign-in needed');
});

test('An answer in a shape the reader doesn’t know says so for every server, with the first line the tool printed', () => {
  const unreadable = readAnswer('pi-cli', '', 'Error: unknown command "mcp"\nRun pi --help.');
  assert.deepEqual(unreadable, { unreadable: 'Error: unknown command "mcp"' });
  assert.deepEqual(cellSays('pi-cli', server('plain'), unreadable, true), { words: 'Couldn’t read Pi’s answer', line: 'Error: unknown command "mcp"', heed: true });
  assert.deepEqual(readAnswer('codex-cli', '{"servers": []}', '{"servers": []}'), { unreadable: '{"servers": []}' });
  assert.deepEqual(readAnswer('codex-cli', JSON.stringify([{ name: 'a', auth_status: 'a_new_state' }]), ''), { unreadable: '[{"name":"a","auth_status":"a_new_state"}]' });
  assert.deepEqual(readAnswer('opencode-cli', 'Usage: opencode mcp list', 'Usage: opencode mcp list'), { unreadable: 'Usage: opencode mcp list' });
  assert.deepEqual(readAnswer('pi-cli', JSON.stringify({ servers: [{ name: 'a', state: 'starting' }] }), ''), { unreadable: '{"servers":[{"name":"a","state":"starting"}]}' });
  // A server Pi has switched off is left out, whatever it says of it: the others are still read.
  assert.deepEqual(readAnswer('pi-cli', JSON.stringify({ servers: [{ name: 'a', enabled: false, state: 'disabled' }, { name: 'b', enabled: true, state: 'connected' }] }), ''), { servers: { b: { is: 'connected' } } });
  assert.deepEqual(readAnswer('claude-cli', 'Something else entirely', 'Something else entirely'), { unreadable: 'Something else entirely' });
  // Claude Code with no servers at all says so, and that is an answer: every server is then one it doesn't report.
  assert.deepEqual(readAnswer('claude-cli', 'No MCP servers configured. Use `claude mcp add` to add a server.\n', ''), { servers: {} });
});

test('A cell says what its tool’s answer says of it, and only that: not checked, not reported, switched off, the column’s failure', () => {
  const answer = readAnswer('claude-cli', captured('claude-list.stdout'), '', four);
  assert.deepEqual(cellSays('claude-cli', server('plain'), undefined, true), { words: 'Not checked', tone: 'muted' });
  assert.equal(cellSays('claude-cli', server('elsewhere'), answer, true).words, 'Not reported');
  assert.equal(cellSays('claude-cli', { id: 'unnamed', name: 'unnamed', cells: { 'claude-cli': { off: false } } }, answer, true).words, 'Not reported');
  // A name that is also a member every object has is a server like any other.
  assert.equal(cellSays('claude-cli', server('constructor'), answer, true).words, 'Not reported');
  // Switched off with the tool's own switch: said so, never matched against the answer.
  assert.deepEqual(cellSays('claude-cli', server('oauth', true), answer, true), { words: 'Off in Claude Code', tone: 'muted', need: false });
  assert.equal(cellSays('codex-cli', server('plain'), { failed: 'missing' }, true).words, 'No Codex command line here');
  assert.equal(cellSays('codex-cli', server('plain'), { failed: 'timeout' }, true).words, 'Didn’t answer in 70 s');
  // Couldn't reach in two words, the tool's own behind the cell's (?).
  assert.deepEqual(cellSays('claude-cli', server('down'), answer, true), { words: 'Couldn’t reach', why: 'ECONNREFUSED: Unable to connect. Is the computer able to access the url?', heed: true });
  // Needs sign-in offers the tool's own command; it and every fault above need him (heed), the good answers and Not checked don't.
  assert.deepEqual(cellSays('claude-cli', server('oauth'), answer, true), { words: 'Needs sign-in', tone: 'warning', command: 'claude mcp login oauth', heed: true, need: true });
  assert.deepEqual([cellSays('codex-cli', server('plain'), { failed: 'missing' }, true).heed, cellSays('claude-cli', server('elsewhere'), answer, true).heed, cellSays('claude-cli', server('plain'), answer, true).heed], [true, true, undefined]);
  assert.deepEqual(cellSays('copilot-cli', server('github', true), undefined, false), { words: 'Off in Copilot CLI', tone: 'muted', need: false });
  // Connected's card names only the checkable columns whose Connected can't tell a sign-in from none needed (including Copilot CLI when checkable, and omitting it on fallback).
  assert.equal(connectedCard(['codex-cli', 'pi-cli']), 'The server answered. Pi doesn’t say whether it needed a sign-in.');
  assert.equal(connectedCard(['claude-cli', 'pi-cli', 'opencode-cli']), 'The server answered. Claude Code, Pi and OpenCode don’t say whether it needed a sign-in.');
  assert.equal(connectedCard(['claude-cli', 'copilot-cli', 'pi-cli', 'opencode-cli']), 'The server answered. Claude Code, Copilot CLI, Pi and OpenCode don’t say whether it needed a sign-in.');
});

/** A row named `name` whose copy runs by `transport` in each of `tools`, switched off there or not. */
const row = (name: string, transport: SigninRow['transport'], tools: HarnessId[], off = false): SigninRow => ({
  id: name, name, transport,
  cells: Object.fromEntries(tools.map(tool => [tool, {
    name, off,
    ...(transport ? { transport, ...(transport !== 'stdio' ? { remoteUrl: true } : {}) } : {}),
  }])),
});

test('A session-only tool’s cell is a mark: its hover says where that tool’s sign-in shows, or that the server is a local one', () => {
  const tools: HarnessId[] = ['copilot-cli', 'antigravity-cli'];
  assert.deepEqual(tools.map(tool => cellSays(tool, row('github', 'http', tools), undefined, false)), [
    { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth github' },
    // Antigravity has no command known for its sign-in: none is named.
    { words: '—', tone: 'muted', title: 'In Antigravity. Sign-in shows only inside a session.' },
  ]);
  assert.deepEqual(tools.map(tool => cellSays(tool, row('notes', 'stdio', tools), undefined, false)), [
    { words: 'Local', tone: 'muted', title: 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.' },
    { words: 'Local', tone: 'muted', title: 'In Antigravity. Runs on this computer. Central Knot doesn’t check this server here.' },
  ]);
});

test('What a check does is said before it is pressed, each part only where it is true, for every mix of tools', () => {
  const all: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const mixed = [row('docs', 'http', all), row('notes', 'stdio', all)];
  // OpenCode's version decides what it leaves: 1.x adds $schema, 2.x leaves its service running; either, where it isn't known.
  assert.equal(checkLine(mixed, all, '1.19.6'), 'Check starts local servers in Claude Code, Pi and OpenCode; OpenCode adds $schema to its config files.');
  assert.equal(checkLine(mixed, all, '2.2.5'), 'Check starts local servers in Claude Code, Pi and OpenCode; OpenCode leaves a service running.');
  assert.equal(checkLine(mixed, all, undefined), 'Check starts local servers in Claude Code, Pi and OpenCode; OpenCode may leave a service running or add $schema to its config files (its version isn’t known).');
  // Codex starts no local server; a tool is named for one only where it has one, or one whose transport isn't known.
  assert.equal(checkLine([row('docs', 'http', ['codex-cli', 'pi-cli']), row('tickets', 'stdio', ['pi-cli'])], ['codex-cli', 'pi-cli'], undefined), 'Check starts local servers in Pi.');
  assert.equal(checkLine([row('docs', 'http', ['claude-cli']), row('odd', undefined, ['claude-cli'])], ['claude-cli'], undefined), 'Check starts local servers in Claude Code.');
  // No local server in any checked column: it contacts the remote ones, in each column that has one.
  assert.equal(checkLine([row('docs', 'http', ['codex-cli'])], ['codex-cli'], undefined), 'Check contacts remote servers in Codex.');
  assert.equal(checkLine([row('docs', 'sse', ['claude-cli', 'codex-cli'])], ['claude-cli', 'codex-cli'], undefined), 'Check contacts remote servers in Claude Code and Codex.');
  assert.equal(checkLine([row('docs', 'http', ['opencode-cli'])], ['opencode-cli'], '1.19.6'), 'Check contacts remote servers in OpenCode; OpenCode adds $schema to its config files.');
  // A server switched off in a tool is neither started nor contacted there: the tool is named by its other servers alone.
  assert.equal(checkLine([row('notes', 'stdio', ['claude-cli'], true), row('docs', 'http', ['claude-cli'])], ['claude-cli'], undefined), 'Check contacts remote servers in Claude Code.');
  // OpenCode's clause stands wherever OpenCode is checked, its only server off too: its command writes or starts that as it runs.
  assert.equal(checkLine([row('notes', 'stdio', ['opencode-cli'], true)], ['opencode-cli'], '1.19.6'), 'OpenCode adds $schema to its config files.');
  // Only session-only tools, or a check that would start and contact nothing: no line.
  assert.equal(checkLine([row('docs', 'http', ['copilot-cli', 'antigravity-cli'])], [], undefined), undefined);
  assert.equal(checkLine([row('notes', 'stdio', ['codex-cli'])], ['codex-cli'], undefined), undefined);
});

test('columnCheckedAt prefers a live non-fallback check time and falls back to saved; summaryCheckedAt aligns with needed saved age or newest surviving saved check without a live column', () => {
  const day = (back: number, hours: number, minutes: number, seconds = 0) => { const at = new Date(); at.setDate(at.getDate() - back); at.setHours(hours, minutes, seconds, 0); return at.toISOString(); };
  const at = (iso: string) => ({ at: iso, answer: { servers: {} }, asked: [] });
  const key = JSON.stringify(['oauth', 'oauth', 'h#1 ']);
  const checks: SigninChecks = {
    home: '/h',
    columns: { 'claude-cli': at(day(0, 10, 0, 5)), 'copilot-cli': { at: day(0, 10, 1), answer: { fallback: true, reason: 'old' }, asked: [] } },
    saved: [
      { serverKey: key, tool: 'pi-cli', outcome: 'connected', checkedAt: day(1, 10, 0) },
      { serverKey: key, tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: day(0, 9, 30) },
    ],
  };
  assert.deepEqual((['claude-cli', 'codex-cli', 'pi-cli', 'copilot-cli', 'opencode-cli'] as HarnessId[]).map(tool => columnCheckedAt(checks, tool)),
    [day(0, 10, 0, 5), day(0, 9, 30), day(1, 10, 0), undefined, undefined]);
  // Order-independent newest per-tool saved timestamp.
  const outOfOrder: SigninChecks = {
    home: '/h', columns: {},
    saved: [
      { serverKey: key, tool: 'codex-cli', outcome: 'connected', checkedAt: day(2, 8, 0) },
      { serverKey: JSON.stringify(['plain', 'plain', 'p#1 ']), tool: 'codex-cli', outcome: 'connected', checkedAt: day(0, 11, 0) },
    ],
  };
  assert.equal(columnCheckedAt(outOfOrder, 'codex-cli'), day(0, 11, 0));
  // With contributing saved need date, summaryCheckedAt matches badge; without one, picks newest surviving saved check without a live column; Check all wins.
  assert.deepEqual(summaryCheckedAt(checks, ['claude-cli', 'codex-cli', 'pi-cli'], day(0, 9, 30)), { at: day(0, 9, 30), kind: 'saved' });
  assert.deepEqual(summaryCheckedAt(checks, ['claude-cli', 'codex-cli', 'pi-cli']), { at: day(0, 9, 30), kind: 'saved' });
  assert.equal(summaryCheckedAt(checks, ['claude-cli']), undefined);
  assert.deepEqual(summaryCheckedAt({ ...checks, all: day(0, 10, 5) }, ['claude-cli', 'codex-cli', 'pi-cli'], day(0, 9, 30)), { at: day(0, 10, 5), kind: 'all' });
});

test('The rows that need him come first, each group in the order given: a sign-in to make, then a check that went wrong', () => {
  const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
  const home = view(tools, ['calendar', 'docs', 'notes', 'oauth', 'plain'].map(name => fact(name, { 'claude-cli': name, 'copilot-cli': name })));
  const rows = signinRows(home);
  const answer = readAnswer('claude-cli', ['calendar: x - ✔ Connected', 'docs: x - ✘ Failed to connect — refused', 'oauth: x - ! Needs authentication', 'plain: x - ✔ Connected'].join('\n'), '', rows.map(each => each.name));
  const checks: SigninChecks = { home: '/h', columns: { 'claude-cli': { at: '2026-11-21T10:00:00Z', answer, asked: [] } } };
  // Before the answer holds for any cell, nothing needs him: the order is the one given.
  assert.deepEqual(grouped(rows, checks, ['claude-cli']).map(each => each.name), ['calendar', 'docs', 'notes', 'oauth', 'plain']);
  checks.columns['claude-cli']!.asked = askedNow(home, 'claude-cli');
  // oauth needs a sign-in; then docs, which couldn't be reached, and notes, which isn't reported; Copilot CLI's marks need nothing.
  assert.deepEqual(grouped(rows, checks, ['claude-cli']).map(each => each.name), ['oauth', 'docs', 'notes', 'calendar', 'plain']);
});

const windows = process.platform === 'win32';
const posixShellSkip = windows && 'POSIX /bin/sh quoting check; covered on macOS and Linux (Windows PowerShell quoting is step 18 under Later).';

test('The tool’s own sign-in command, with the server as one literal argument a shell accepts', async t => {
  assert.equal(signInCommand('claude-cli', 'plugin:tracker:issues'), 'claude mcp login plugin:tracker:issues');
  assert.equal(signInCommand('codex-cli', 'oauth'), 'codex mcp login -- oauth');
  assert.equal(signInCommand('pi-cli', 'team.docs_v2@corp/one-two'), 'pi mcp login team.docs_v2@corp/one-two');
  assert.equal(signInCommand('opencode-cli', 'my server'), 'opencode mcp auth \'my server\'');
  await t.test('POSIX /bin/sh round-trips every quoted server name', { skip: posixShellSkip }, () => {
    for (const name of ['O\'Reilly', 'my server', '$(touch x)', 'a"b\'c', '']) {
      const said = spawnSync('/bin/sh', ['-c', `set -- ${signInCommand('claude-cli', name)}; printf '%s|%s' "$#" "$4"`], { encoding: 'utf8' });
      assert.equal(said.stdout, `4|${name}`, name);
    }
  });
});

test('Claude Code’s sign-in is one command line for /bin/sh (util-linux script -c hands it to a shell): its binary and each argument one literal word', { skip: posixShellSkip }, () => {
  for (const name of ['team\'s "docs"', 'my server', '$(touch x)', '']) {
    const line = shellLine('/opt/my tools/claude', signInArgs('claude-cli', name)!);
    const said = spawnSync('/bin/sh', ['-c', `set -- ${line}; printf '%s|' "$#" "$@"`], { encoding: 'utf8' });
    assert.equal(said.stdout, `4|/opt/my tools/claude|mcp|login|${name}|`, name);
  }
});

// ---------- A sign-in started on a click: its cell ----------

/** Sign-ins as the page keeps them, each in its cell's place (mcpsignin.ts SigninRun). */
const kept = (...runs: SigninRun[]) => Object.fromEntries(runs.map(run => [signinKey(run.tool, run.row), run]));
/** The checks of '/h' with Codex's answer that `names` need a sign-in, holding for `rows`, and the sign-ins started there. */
const needing = (rows: SigninRow[], signins: SigninRun[] = []): SigninChecks => ({ home: '/h', signins: kept(...signins), columns: { 'codex-cli': {
  at: '2026-11-27T10:00:00Z', answer: { servers: Object.fromEntries(rows.map(each => [each.name, { is: 'needs-sign-in' }])) }, asked: rows.map(each => cellKey(each, each.cells['codex-cli']!)) } } });

test('The command a Sign in runs and the one its Copy gives are one table’s: the arguments as given, the command with the name one shell word', () => {
  assert.deepEqual(signInArgs('codex-cli', 'team\'s docs'), ['mcp', 'login', '--', 'team\'s docs']);
  assert.equal(signInCommand('codex-cli', 'team\'s docs'), 'codex mcp login -- \'team\'\\\'\'s docs\'');
  assert.equal(signInArgs('copilot-cli', 'github'), undefined);
});

test('How a sign-in ended is its tool’s own words where its exit code alone doesn’t say: Pi’s and OpenCode’s line, a whole line; why not, the line that says it', () => {
  const frame = (...lines: string[]) => `┌  MCP OAuth Authentication\n│\n${lines.join('\n│\n')}\n│\n└  Done\n`;
  assert.deepEqual(signinEnd('opencode-cli', 'docs', 0, frame('◇  Authorize in your browser:', '●  http://127.0.0.1:47202/authorize', '\x1b[32m◇\x1b[39m  Authentication successful!')), { signedIn: true });
  // Refused at the browser, OpenCode still ends with exit 0 and Done: why is its last line marked an error, its mark left out;
  // a server whose name holds its words is no sign of it.
  assert.deepEqual(signinEnd('opencode-cli', 'docs', 0, frame('●  Authentication successful! docs', '■  Authentication failed', '\x1b[31m■\x1b[39m  access_denied')), { unfinished: 'access_denied' });
  // A server that needs a client registered: why is OpenCode's reason, not the end of the example it prints after it.
  assert.deepEqual(signinEnd('opencode-cli', 'docs', 0, frame('■  Authentication failed', '■  Dynamic client registration failed', '●  Add clientId to your MCP server config:', '●  \n  "mcp": {\n  }')),
    { unfinished: 'Dynamic client registration failed' });
  // Its own bind failure: the port it listens on, in use.
  assert.deepEqual(signinEnd('opencode-cli', 'docs', 0, frame('■  Authentication failed', '■  listen EADDRINUSE: address already in use 127.0.0.1:19876'), 19876), { portInUse: 19876 });
  // Pi: its own line says it, as it ends 0 after its help too, given a server named --help.
  assert.deepEqual([signinEnd('pi-cli', 'team', 0, 'Signed in to MCP server "team" (3 tools).\n'), signinEnd('pi-cli', 'team', 0, 'Already signed in to MCP server "team" (3 tools).\n'),
    signinEnd('pi-cli', 'team', 0, 'Usage: pi mcp <command>\n  login <server>          Sign in through the browser\n'), signinEnd('pi-cli', 'team', 1, 'Sign-in to MCP server "team" failed: access_denied\n')],
  [{ signedIn: true }, { signedIn: true }, { unfinished: 'login <server>          Sign in through the browser' }, { unfinished: 'Sign-in to MCP server "team" failed: access_denied' }]);
  // Codex's exit code says it, as before; a line of its holding EADDRINUSE is only its last line.
  assert.deepEqual([signinEnd('codex-cli', 'oauth', 0, 'Successfully logged in\n'), signinEnd('codex-cli', 'oauth', 1, 'listen EADDRINUSE\n')], [{ signedIn: true }, { unfinished: 'listen EADDRINUSE' }]);
});

test('A sign-in’s reason never shows an address its tool printed: Pi’s last line its address, OpenCode’s error line holding one', () => {
  // Pi ended after printing the address to sign in at, saying nothing more: no reason, so no (?).
  assert.deepEqual(signinEnd('pi-cli', 'team', 1, 'Sign in to MCP server "team" in your browser:\nhttp://127.0.0.1:1/authorize?client_id=ck&state=s1\n'), { unfinished: '' });
  // OpenCode's reason with the address in it: the words left when the address is taken off.
  assert.deepEqual(signinEnd('opencode-cli', 'docs', 0, '■  Authentication failed\n│\n■  Could not reach https://auth.example.com/token?code=abc: ECONNREFUSED\n│\n└  Done\n'), { unfinished: 'Could not reach: ECONNREFUSED' });
});

test('Claude Code’s sign-in, in a terminal, as 2.1.332 printed it (tests/mcpsignin/claude-login-*.pty): Signed in on its line naming that server; why not, its reason without the paste prompt before it', () => {
  const said = (file: string) => captured(`claude-login-${file}.pty`);
  // `Authenticated with "oauthy". Its tools are now available in Claude Code.`, on a line of its own, exit 0.
  assert.deepEqual(signinEnd('claude-cli', 'oauthy', 0, said('signed-in')), { signedIn: true });
  // Refused in the browser, and a server that takes no sign-in: the reason comes on the paste prompt's line, in red.
  assert.deepEqual([signinEnd('claude-cli', 'oauthy', 1, said('refused')), signinEnd('claude-cli', 'plain', 1, said('no-oauth'))],
    [{ unfinished: 'Couldn\'t complete authentication for "oauthy": OAuth error: access_denied - The user refused' },
      { unfinished: 'Couldn\'t complete authentication for "plain": SDK auth failed: Dynamic Client Registration rejected (HTTP 404):' }]);
  // Its line names the server: other words after "Authenticated with", another server's line, or the line with an exit code
  // that isn't 0 (script -e ends with Claude Code's own) are no sign-in of this one.
  const line = (name: string) => `Authenticated with "${name}". Its tools are now available in Claude Code.\r\n`;
  for (const [code, text] of [[0, 'Authenticated with errors pending\r\n'], [0, line('other')], [0, line('oauthy-two')], [1, line('oauthy')]] as const) {
    assert.equal('signedIn' in signinEnd('claude-cli', 'oauthy', code, text), false, `${code} ${text}`);
  }
});

test('A reason never shows an address a terminal link holds: in its escape, or as its words, wrapped over two lines too; a link’s other words stay', () => {
  // OSC 8, ended by BEL or by ESC \, with a charset escape beside.
  assert.deepEqual(signinEnd('claude-cli', 'oauthy', 1, '\x1b(BError: \x1b]8;;https://auth.example.com/x?code=1\x07the sign-in page\x1b]8;;\x07 refused access\r\n'), { unfinished: 'Error: the sign-in page refused access' });
  assert.deepEqual(signinEnd('claude-cli', 'oauthy', 1, 'Open \x1b]8;;https://auth.example.com/a\x1b\\https://auth.example.com/a\x1b]8;;\x1b\\ to finish.\r\n'), { unfinished: 'Open to finish.' });
  // Its words an address wrapped at the terminal's width: no part of it is a line of its own.
  assert.deepEqual(signinEnd('claude-cli', 'oauthy', 1, 'If the browser didn\'t open, visit:\r\n  \x1b]8;;https://example.test/authorize?state=demo\x07\x1b[94mhttps://example.test/authorize?\r\nstate=demo\x1b[39m\x1b]8;;\x07\r\n'),
    { unfinished: 'If the browser didn\'t open, visit:' });
});

test('A sign-in that ended signed in reads Signed in, an EADDRINUSE in what it printed (in an address) notwithstanding; the port is read only from one that failed', () => {
  const said = '◇  Authorize in your browser:\n│\n●  http://127.0.0.1:1/authorize?state=EADDRINUSE\n│\n◇  Authentication successful!\n│\n└  Done\n';
  assert.deepEqual(signinEnd('opencode-cli', 'docs', 0, said, 19876), { signedIn: true });
  assert.deepEqual(signinEnd('opencode-cli', 'docs', 0, '■  Authentication failed\n│\n■  listen EADDRINUSE: address already in use 127.0.0.1:19876\n│\n└  Done\n', 19876), { portInUse: 19876 });
});

test('The port OpenCode’s sign-in listens on is the server’s own: its redirectUri’s, else its callbackPort, else 19876; no other tool listens on one of its own', () => {
  const port = (oauth?: unknown) => callbackPort(oauth === undefined ? {} : { oauth });
  assert.deepEqual([port(), port({ callbackPort: 19999 }), port({ redirectUri: 'http://127.0.0.1:8123/cb' }), port({ callbackPort: 19999, redirectUri: 'http://localhost:8124/cb' }),
    port({ redirectUri: 'https://127.0.0.1/cb' }), port({ redirectUri: 'not an address' }), port(false), callbackPort(undefined)], [19876, 19999, 8123, 8124, 443, 19876, 19876, 19876]);
  assert.deepEqual(harnessIds.filter(hasOwnPort), ['opencode-cli']);
});

test('Where a sign-in is needed the cell offers Sign in on this computer’s home: Codex off Windows, Claude Code, Pi and OpenCode on Linux alone; elsewhere, and in every other tool, Copy', () => {
  const platforms = ['linux', 'darwin', 'win32'];
  const offered = (here: boolean) => Object.fromEntries(harnessIds.map(tool => [tool, platforms.filter(platform => offersSignin(tool, here, platform))]));
  assert.deepEqual(offered(true), { 'claude-cli': ['linux'], 'copilot-cli': [], 'codex-cli': ['linux', 'darwin'], 'pi-cli': ['linux'], 'opencode-cli': ['linux'], 'antigravity-cli': [] });
  assert.deepEqual(Object.values(offered(false)).flat(), []);
  const oauth = server('oauth'), checks = needing([oauth]);
  assert.deepEqual(cellNow(checks, 'codex-cli', oauth, true, true), { words: 'Needs sign-in', tone: 'warning', act: { label: 'Sign in', runs: 'codex mcp login -- oauth' }, heed: true, need: true });
  assert.deepEqual(cellNow(checks, 'codex-cli', oauth, false, true), { words: 'Needs sign-in', tone: 'warning', command: 'codex mcp login -- oauth', heed: true, need: true });
  // Only a cell that needs a sign-in has one: an answer that needs nothing offers nothing.
  assert.deepEqual(cellNow({ ...checks, columns: {} }, 'codex-cli', oauth, true, true), { words: 'Not checked', tone: 'muted' });
});

test('A sign-in’s cell: Stop while it waits, Signed in (omitting a time already in its head), and on any other end what happened, in amber, Try again and the command to copy', () => {
  const oauth = server('oauth'), copy = cellKey(oauth, oauth.cells['codex-cli']!), at = '2026-11-28T10:05:00Z';
  const says = (end?: SigninEnd, runAt = at, more: Partial<SigninChecks> = {}) => cellNow({ ...needing([oauth], [{ tool: 'codex-cli', row: 'oauth', copy, ...(end ? { at: runAt, end } : {}) }]), ...more }, 'codex-cli', oauth, true, true);
  const again = { tone: 'warning', command: 'codex mcp login -- oauth', act: { label: 'Try again', runs: 'codex mcp login -- oauth' }, heed: true, need: true };
  assert.deepEqual(says(), { words: 'Finish in your browser…', act: { label: 'Stop' }, heed: true, need: true });
  assert.deepEqual(says({ signedIn: true }), { words: 'Signed in', when: timeOrDay(at), need: false });
  // Same formatted time as visible Check all summary omits `when`; tooltip-only per-tool time keeps `when` visible.
  const today = (minutes: number, seconds = 0) => { const d = new Date(); d.setHours(10, minutes, seconds, 0); return d.toISOString(); };
  const sameMinute = (extra: Partial<SigninChecks> = {}) => {
    const checks: SigninChecks = { ...needing([oauth], [{ tool: 'codex-cli', row: 'oauth', copy, at: today(0, 45), end: { signedIn: true } }]), ...extra };
    checks.columns['codex-cli']!.at = today(0, 10);
    return cellNow(checks, 'codex-cli', oauth, true, true);
  };
  assert.deepEqual(sameMinute(), { words: 'Signed in', when: timeOrDay(today(0, 45)), need: false });
  assert.deepEqual(sameMinute({ all: today(0, 50) }), { words: 'Signed in', need: false });
  // When Checking… or a check failure replaces this column's state, keep `when` visible even if Check all's summary matches.
  assert.deepEqual(sameMinute({ checking: { tool: 'codex-cli', asked: [] } }), { words: 'Signed in', when: timeOrDay(today(0, 45)), need: false });
  assert.deepEqual(sameMinute({ all: today(0, 50), checking: { tool: 'codex-cli', asked: [] } }), { words: 'Signed in', when: timeOrDay(today(0, 45)), need: false });
  assert.deepEqual(sameMinute({ failed: { 'codex-cli': 'Refused' } }), { words: 'Signed in', when: timeOrDay(today(0, 45)), need: false });
  assert.deepEqual(sameMinute({ all: today(0, 50), failed: { 'codex-cli': 'Refused' } }), { words: 'Signed in', when: timeOrDay(today(0, 45)), need: false });
  // Another tool checking or failing does not hide the visible Check all summary time.
  assert.deepEqual(sameMinute({ all: today(0, 50), checking: { tool: 'claude-cli', asked: [] }, failed: { 'pi-cli': 'Refused' } }), { words: 'Signed in', need: false });
  assert.deepEqual(says({ signedIn: true }, today(5), { all: today(0, 50), columns: { 'codex-cli': { ...needing([oauth]).columns['codex-cli']!, at: today(0, 10) } } }), { words: 'Signed in', when: timeOrDay(today(5)), need: false });
  // What Codex said last is behind a (?) after the words, not a line under it.
  assert.deepEqual(says({ unfinished: 'Error: the server refused the sign-in' }), { words: 'Sign-in didn’t finish', why: 'Error: the server refused the sign-in', ...again });
  assert.deepEqual(says({ failed: 'timeout' }), { words: 'Not finished in 3 minutes', ...again });
  assert.deepEqual(says({ failed: 'stopped' }), { words: 'Stopped', ...again });
  assert.deepEqual(says({ failed: 'missing' }), { words: 'No Codex command line here', ...again });
  assert.deepEqual(says({ notStarted: 'Another sign-in is running' }), { words: 'Another sign-in is running', ...again });
  // An end kept for another copy of the server isn't this cell's: it says the column's answer. One under way is the row's, with
  // its Stop, whatever became of the copy meanwhile.
  const moved = { ...oauth, cells: { 'codex-cli': { name: 'oauth', copy: 'other#2', off: false } } };
  assert.equal(cellNow(needing([moved], [{ tool: 'codex-cli', row: 'oauth', copy, at, end: { signedIn: true } }]), 'codex-cli', moved, true, true).words, 'Needs sign-in');
  assert.deepEqual(cellNow(needing([moved], [{ tool: 'codex-cli', row: 'oauth', copy }]), 'codex-cli', moved, true, true), { words: 'Finish in your browser…', act: { label: 'Stop' }, heed: true, need: true });
  // Codex's copy gone from a row another tool still has, while its sign-in waits: the row's Codex cell keeps its Stop, needing none.
  const elsewhere = { ...oauth, cells: { 'claude-cli': { name: 'oauth', off: false } } };
  assert.deepEqual(cellNow(needing([oauth], [{ tool: 'codex-cli', row: 'oauth', copy }]), 'codex-cli', elsewhere, true, true), { words: 'Finish in your browser…', act: { label: 'Stop' }, heed: true, need: false });
  // A Check of the column begun after it ended says what Codex answers then; one begun before it ended doesn't.
  const checked = (began: string) => ({ ...needing([oauth], [{ tool: 'codex-cli', row: 'oauth', copy, at, end: { signedIn: true } }]), columns: { 'codex-cli': { ...needing([oauth]).columns['codex-cli']!, began } } });
  assert.deepEqual([cellNow(checked('2026-11-28T10:06:00Z'), 'codex-cli', oauth, true, true).words, cellNow(checked('2026-11-28T10:04:00Z'), 'codex-cli', oauth, true, true)], ['Needs sign-in', { words: 'Signed in', when: timeOrDay(at), need: false }]);
  // Signed in needs nothing more of him: its row isn't put first; one that didn't finish is.
  const plain = server('plain');
  assert.deepEqual(grouped([plain, oauth], needing([plain, oauth], [{ tool: 'codex-cli', row: 'oauth', copy, at, end: { signedIn: true } }]), ['codex-cli']).map(each => each.name), ['plain', 'oauth']);
  assert.deepEqual(grouped([plain, oauth], { ...needing([oauth], [{ tool: 'codex-cli', row: 'oauth', copy, at, end: { failed: 'stopped' } }]) }, ['codex-cli']).map(each => each.name), ['oauth', 'plain']);
  // One that waits stands with the rows that need him too, as one that offers Sign in does.
  assert.deepEqual(grouped([plain, oauth], { home: '/h', columns: {}, signins: kept({ tool: 'codex-cli', row: 'oauth', copy }) }, ['codex-cli']).map(each => each.name), ['oauth', 'plain']);
  assert.deepEqual(grouped([plain, oauth], needing([oauth]), ['codex-cli']).map(each => each.name), ['oauth', 'plain']);
});

test('Whether a cell needs a sign-in now, for each thing its column can say of it: yes, no, or not known (absent)', () => {
  const claude = readAnswer('claude-cli', captured('claude-list.stdout'), '', four), codex = readAnswer('codex-cli', captured('codex-list.stdout'), '', four);
  const unread = readAnswer('claude-cli', 'plain: http://127.0.0.1:1/mcp (HTTP) - ⏳ Pending approval', '', ['plain']);
  /** What cellNow says of the need of `name`'s cell in `tool`, its column's `answer` holding for it (none: not checked). */
  const need = (tool: HarnessId, name: string, answer?: SigninAnswer, off = false) => {
    const each = server(name, off);
    return cellNow({ home: '/h', columns: answer ? { [tool]: { at: '2026-11-27T10:00:00Z', answer, asked: [cellKey(each, each.cells[tool]!)] } } : {} }, tool, each, false, !!listCommand[tool]).need;
  };
  // Needed: its tool says so.
  assert.deepEqual([need('claude-cli', 'oauth', claude), need('codex-cli', 'oauth', codex)], [true, true]);
  // Not needed: the server answered, needs none, is signed in, or is off in that tool.
  assert.deepEqual([need('claude-cli', 'plain', claude), need('codex-cli', 'plain', codex), need('codex-cli', 'a', readAnswer('codex-cli', JSON.stringify([{ name: 'a', auth_status: 'o_auth' }]), '', ['a'])),
    need('claude-cli', 'oauth', claude, true)], [false, false, false, false]);
  // Not known: not checked, a session-only tool, a tool that can't tell, and every fault (not reached, not reported, a line not
  // read, an answer not read, no answer in time, no command line).
  assert.deepEqual([need('claude-cli', 'plain'), need('copilot-cli', 'plain'), need('codex-cli', 'down', codex), need('claude-cli', 'down', claude), need('claude-cli', 'elsewhere', claude),
    need('claude-cli', 'plain', unread), need('claude-cli', 'plain', { unreadable: 'Error' }), need('claude-cli', 'plain', { failed: 'timeout' }), need('claude-cli', 'plain', { failed: 'missing' })], Array(9).fill(undefined));
});

test('The head counts the sign-ins needed: each cell that needs one, “At least” while a column that can be checked here isn’t, or its check failed', () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli', 'copilot-cli'], at = '2026-11-27T10:00:00Z';
  const oauth = row('oauth', 'http', tools), down = row('down', 'http', ['claude-cli']);
  const asked = (tool: HarnessId, rows: SigninRow[]) => rows.map(each => cellKey(each, each.cells[tool]!));
  const claude = readAnswer('claude-cli', 'oauth: x - ! Needs authentication\ndown: x - ✘ Failed to connect — refused\n', '', ['oauth', 'down']);
  const checks: SigninChecks = { home: '/h', columns: { 'claude-cli': { at, answer: claude, asked: asked('claude-cli', [oauth, down]) },
    'codex-cli': { at, answer: { servers: { oauth: { is: 'needs-sign-in' } } }, asked: asked('codex-cli', [oauth]) } } };
  // Claude Code and Codex both need oauth signed in; Claude Code couldn't reach down, which isn't counted. Pi, which can be checked
  // here, isn't yet: its (?) holds "At least 2: still to check Pi". Copilot CLI's sign-in shows only in its own sessions: it is never waited for.
  assert.deepEqual(signinsNeeded([down, oauth], checks, ['claude-cli', 'codex-cli', 'pi-cli']), { count: 2, words: '2 sign-ins needed', stillToCheck: 'At least 2: still to check Pi' });
  // Pi's check failed, or its answer couldn't be read: still to check.
  for (const answer of [{ failed: 'timeout' }, { unreadable: 'Error' }] as const) {
    checks.columns['pi-cli'] = { at, answer, asked: asked('pi-cli', [oauth]) };
    assert.deepEqual(signinsNeeded([down, oauth], checks, ['claude-cli', 'codex-cli', 'pi-cli']), { count: 2, words: '2 sign-ins needed', stillToCheck: 'At least 2: still to check Pi' }, Object.keys(answer)[0]);
  }
  // Pi answered, needing nothing; a fault and the session-only column leave the count whole.
  checks.columns['pi-cli'] = { at, answer: { servers: { oauth: { is: 'connected' } } }, asked: asked('pi-cli', [oauth]) };
  assert.deepEqual(signinsNeeded([down, oauth], checks, ['claude-cli', 'codex-cli', 'pi-cli']), { count: 2, words: '2 sign-ins needed' });
  // Codex's sign-in of oauth made: one.
  checks.signins = kept({ tool: 'codex-cli', row: 'oauth', copy: cellKey(oauth, oauth.cells['codex-cli']!), at: '2026-11-27T10:05:00Z', end: { signedIn: true } });
  assert.deepEqual(signinsNeeded([down, oauth], checks, ['claude-cli', 'codex-cli', 'pi-cli']), { count: 1, words: '1 sign-in needed' });
  // None needed (another home opened: its checks start empty): nothing is said.
  assert.equal(signinsNeeded([down, oauth], { home: '/h', columns: {} }, ['claude-cli', 'codex-cli', 'pi-cli']), undefined);
});

test('A sign-in that waits keeps its Stop whatever became of its copy; the cell and the count take the need of the copy there now', () => {
  const tools: HarnessId[] = ['claude-cli', 'codex-cli'], oauth = row('oauth', 'http', tools), copy = cellKey(oauth, oauth.cells['codex-cli']!);
  const checks = needing([oauth], [{ tool: 'codex-cli', row: 'oauth', copy }]);
  /** oauth with its Codex copy as `cell` (none: Codex no longer has it, Claude Code still does). */
  const now = (cell?: SigninCell): SigninRow => ({ ...oauth, cells: cell ? { ...oauth.cells, 'codex-cli': cell } : { 'claude-cli': oauth.cells['claude-cli'] } });
  const stop = { words: 'Finish in your browser…', act: { label: 'Stop' }, heed: true };
  for (const [what, each, need, count] of [
    ['the copy it started on', now(oauth.cells['codex-cli']), true, { count: 1, words: '1 sign-in needed' }],
    ['switched off in Codex', now({ name: 'oauth', off: true }), false, undefined],
    ['another copy, not checked', now({ name: 'oauth', copy: 'oauth#2', off: false }), undefined, undefined],
    ['gone from Codex', now(), false, undefined],
  ] as const) {
    assert.deepEqual(cellNow(checks, 'codex-cli', each, true, true), { ...stop, ...(need === undefined ? {} : { need }) }, what);
    // The page draws a Codex cell, with its Stop, and the count reads that cell.
    assert.equal(cellTools(checks, each).includes('codex-cli'), true, what);
    assert.deepEqual(signinsNeeded([each], checks, ['codex-cli']), count, what);
  }
  // Switched off and on again while it waits: neither its column's answer nor the sign-in holds for that copy any more (SigninRun
  // gone), so the cell keeps its Stop and counts nothing.
  const homeOf = (off: boolean) => view(['codex-cli'], [fact('oauth', { 'codex-cli': 'oauth' }, off ? { switchedOff: ['codex-cli'] as HarnessId[] } : {})]);
  const [first] = signinRows(homeOf(false)), key = cellKey(first, first.cells['codex-cli']!);
  const again: SigninChecks = { home: '/h', signins: kept({ tool: 'codex-cli', row: first.id, copy: key }),
    columns: { 'codex-cli': { at: '2026-11-27T10:00:00Z', answer: { servers: { oauth: { is: 'needs-sign-in' } } }, asked: [key] } } };
  for (const each of [homeOf(true), homeOf(false)]) followView(again, each);
  const [back] = signinRows(homeOf(false));
  assert.deepEqual([cellNow(again, 'codex-cli', back, true, true), signinsNeeded([back], again, ['codex-cli'])], [stop, undefined]);
});

test('What Codex said last is text: its colours and every other control character left out, cut past 200 characters', () => {
  assert.equal(lastSaid('Opening the browser\n\x1b[31mError:\x1b[0m the server\x07 refused\x00 it\n\n'), 'Error: the server refused it');
  assert.equal(lastSaid(`Error: ${'word '.repeat(60)}`).length <= 201, true);
});

test('What a sign-in ended with is kept for its copy alone: dropped at a view where that copy is changed, gone or Off; one under way is kept', () => {
  const home = (hash: string, off = false) => view(['codex-cli'], [fact('oauth', { 'codex-cli': 'oauth' }, { copies: { 'codex-cli': { folder: 'oauth', hash } } as LibraryFacts['copies'], ...(off ? { switchedOff: ['codex-cli'] as HarnessId[] } : {}) })]);
  const [before] = signinRows(home('oauth#1')), copy = cellKey(before, before.cells['codex-cli']!);
  const ended = (): SigninRun => ({ tool: 'codex-cli', row: 'oauth', copy, at: '2026-11-27T10:05:00Z', end: { signedIn: true } });
  for (const [what, now, stays] of [['unchanged', home('oauth#1'), true], ['another copy', home('oauth#2'), false], ['Off', home('oauth#1', true), false], ['gone', view(['codex-cli'], []), false]] as const) {
    const checks: SigninChecks = { home: '/h', columns: {}, signins: kept(ended()) }, waiting: SigninChecks = { home: '/h', columns: {}, signins: kept({ tool: 'codex-cli', row: 'oauth', copy }) };
    followView(checks, now);
    followView(waiting, now);
    assert.deepEqual([Object.keys(checks.signins!).length, Object.keys(waiting.signins!).length], [stays ? 1 : 0, 1], what);
  }
  // A sign-in started again in a cell takes the place of the one before there (Try again): the page keeps one a cell.
  const started: SigninChecks = { home: '/h', columns: {} };
  const first = signinStarted(started, 'codex-cli', before);
  Object.assign(first, ended());
  const second = signinStarted(started, 'codex-cli', before);
  assert.deepEqual(Object.values(started.signins!), [second]);
  // One under way at a view without its copy on (Off; gone, then back), that then ends: its end is never shown.
  for (const [what, between] of [['Off', [home('oauth#1', true)]], ['gone and back', [view(['codex-cli'], []), home('oauth#1')]]] as const) {
    const run: SigninRun = { tool: 'codex-cli', row: 'oauth', copy }, checks: SigninChecks = { home: '/h', columns: {}, signins: kept(run) };
    for (const each of between) followView(checks, each);
    Object.assign(run, { at: '2026-11-27T10:05:00Z', end: { signedIn: true } });
    const [now] = signinRows(between.at(-1)!);
    assert.equal(cellNow(checks, 'codex-cli', now, true, true).words, what === 'Off' ? 'Off in Codex' : 'Not checked', what);
  }
});

test('Main starts a sign-in only for the home open, a managed tool it starts sign-ins for, and the very copy the page showed', () => {
  const oauth = server('oauth'), copy = cellKey(oauth, oauth.cells['codex-cli']!);
  const ask: SigninAsk = { home: '/h', tool: 'codex-cli', row: 'oauth', copy };
  const now: SigninNow = { where: { home: '/h', actual: true, toolsHome: '/h', searchPath: '' }, writable: true, managed: ['codex-cli', 'pi-cli'], rows: [oauth], listensOn: async () => undefined };
  const where = (more: Partial<SigninNow['where']>) => ({ where: { ...now.where, ...more } });
  const cases: [string, Partial<SigninAsk>, Partial<SigninNow>, string, string | undefined][] = [
    ['the server as the page showed it', {}, {}, 'linux', undefined],
    ['another home open', { home: '/other' }, {}, 'linux', 'Another home is open'],
    ['the Practice copy or another folder', {}, where({ actual: false }), 'linux', 'Central Knot doesn’t start Codex’s sign-in here'],
    ['Windows', {}, {}, 'win32', 'Central Knot doesn’t start Codex’s sign-in here'],
    ['a tool whose sign-in it doesn’t start', { tool: 'antigravity-cli', copy: cellKey(oauth, oauth.cells['antigravity-cli']!) }, {}, 'linux', 'Central Knot doesn’t start Antigravity’s sign-in here'],
    ['Claude Code on macOS', { tool: 'claude-cli', copy: cellKey(oauth, oauth.cells['claude-cli']!) }, { managed: ['claude-cli'] }, 'darwin', 'Central Knot doesn’t start Claude Code’s sign-in here'],
    ['Claude Code on Linux', { tool: 'claude-cli', copy: cellKey(oauth, oauth.cells['claude-cli']!) }, { managed: ['claude-cli'] }, 'linux', undefined],
    ['Pi on macOS', { tool: 'pi-cli', copy: cellKey(oauth, oauth.cells['pi-cli']!) }, { managed: ['pi-cli'] }, 'darwin', 'Central Knot doesn’t start Pi’s sign-in here'],
    ['Pi on Linux', { tool: 'pi-cli', copy: cellKey(oauth, oauth.cells['pi-cli']!) }, { managed: ['pi-cli'] }, 'linux', undefined],
    ['a tool not managed', {}, { managed: ['pi-cli'] }, 'linux', 'Codex isn’t managed here'],
    ['a home Central Knot may only preview', {}, { writable: false }, 'linux', 'Central Knot doesn’t start Codex’s sign-in here'],
    ['the server gone', {}, { rows: [] }, 'linux', 'Changed since the page showed it'],
    ['the server switched off there', {}, { rows: [server('oauth', true)] }, 'linux', 'Changed since the page showed it'],
    ['another copy of it now', {}, { rows: [{ ...oauth, cells: { 'codex-cli': { name: 'oauth', copy: 'oauth#2', off: false } } }] }, 'linux', 'Changed since the page showed it'],
    ['a copy the tool’s list doesn’t name', {}, { rows: [{ ...oauth, cells: { 'codex-cli': { off: false } } }] }, 'linux', 'Changed since the page showed it'],
  ];
  for (const [what, asked, has, platform, refused] of cases) assert.equal(signinRefusal({ ...ask, ...asked }, { ...now, ...has }, platform), refused, what);
});

// ---------- The rows, from the view the Library has ----------

const fact = (name: string, copies: Partial<Record<HarnessId, string>>, more: Partial<LibraryFacts> = {}): LibraryFacts => ({
  key: name.toLowerCase(), name, description: '', on: true, except: [], cannot: {}, edited: [],
  copies: Object.fromEntries(Object.entries(copies).map(([tool, folder]) => [tool, { folder, hash: `${folder}#1` }])) as LibraryFacts['copies'], ...more,
});
const install = (tool: HarnessId, more: Partial<InstalledPlugin> = {}): InstalledPlugin => ({
  tool, plugin: 'tracker', marketName: 'probe-market', version: '1.0.0', listed: true, items: [{ kind: 'mcp', name: 'issues', description: '', runs: 'http://127.0.0.1:47312/mcp' }], ...more,
});
const view = (tools: HarnessId[], items: LibraryFacts[], pluginItems: InstalledPlugin[] = []) => {
  const empty = { tools, items: [], library: {} };
  return { mcp: { tools, items, library: {} }, skills: empty, agents: empty, pluginItems, snapshots: [] } as unknown as HomeView;
};
/** A row's cells by what they name and whether they are off (`copy`, what each copy is, aside). */
const named = (cells: Partial<Record<HarnessId, SigninCell>>) => Object.fromEntries(Object.entries(cells).map(([tool, { name, off }]) => [tool, name === undefined ? { off } : { name, off }]));

test('A plugin’s server in Claude Code beside a direct server of the same bare name: two rows, each with its own status', () => {
  const home = view(['claude-cli', 'codex-cli'], [fact('issues', { 'claude-cli': 'issues', 'codex-cli': 'issues' })], [install('claude-cli'), install('codex-cli')]);
  const rows = signinRows(home);
  assert.deepEqual(rows.map(row => [row.name, row.plugin, named(row.cells)]), [
    ['issues', undefined, { 'claude-cli': { name: 'issues', off: false }, 'codex-cli': { name: 'issues', off: false } }],
    // Claude Code names a plugin's server plugin:<plugin>:<server>; Codex's list doesn't name a plugin's server at all.
    ['issues', 'tracker', { 'claude-cli': { name: 'plugin:tracker:issues', off: false }, 'codex-cli': { off: false } }],
  ]);
  const claude = readAnswer('claude-cli', captured('claude-plugin-list.stdout'), '', ['issues', 'plugin:tracker:issues']);
  assert.deepEqual(rows.map(row => cellSays('claude-cli', row, claude, true).words), ['Connected', 'Needs sign-in']);
  // Codex reports only the direct server: the plugin's row isn't given the direct one's status.
  const codex = readAnswer('codex-cli', JSON.stringify([{ name: 'issues', enabled: true, auth_status: 'unsupported' }]), '');
  assert.deepEqual(rows.map(row => cellSays('codex-cli', row, codex, true).words), ['No sign-in needed', 'Not reported']);
});

test('A row runs as its Library row or its plugin’s copy says, and isn’t said to where neither does', () => {
  const home = view(['claude-cli'], [fact('notes', { 'claude-cli': 'notes' }, { transport: 'stdio' }), fact('odd', { 'claude-cli': 'odd' })],
    [install('claude-cli', { items: [{ kind: 'mcp', name: 'issues', description: '', runs: 'http://127.0.0.1:47312/mcp', transport: 'http' }, { kind: 'mcp', name: 'broken', description: '', runs: '' }] })]);
  assert.deepEqual(signinRows(home).map(each => [each.name, each.transport]), [['broken', undefined], ['issues', 'http'], ['notes', 'stdio'], ['odd', undefined]]);
});

test('A tool whose check can’t run on this computer: its last check found no command line, or, before one, its probe found none', () => {
  const home = { snapshots: [{ harness: 'claude-cli', probe: { state: 'missing' } }, { harness: 'pi-cli', probe: { state: 'ok', version: '1.6.0' } }] } as unknown as HomeView;
  const checks: SigninChecks = { home: '/h', columns: {} };
  assert.deepEqual([cannotRun(checks, home, 'claude-cli'), cannotRun(checks, home, 'pi-cli')], [true, false]);
  // A check's answer is the later word: Claude Code's command found since, Pi's gone.
  checks.columns['claude-cli'] = { at: '2026-11-21T10:00:00Z', answer: { servers: {} }, asked: [] };
  checks.columns['pi-cli'] = { at: '2026-11-21T10:00:00Z', answer: { failed: 'missing' }, asked: [] };
  assert.deepEqual([cannotRun(checks, home, 'claude-cli'), cannotRun(checks, home, 'pi-cli')], [false, true]);  // Pi installed since, and a Refresh: the view's probe finds it, which is newer than the check; its old answer goes.
  const after = { snapshots: [{ harness: 'pi-cli', probe: { state: 'ok', version: '1.6.0' } }], mcp: { tools: [], items: [] } } as unknown as HomeView;
  followView(checks, after);
  assert.deepEqual([cannotRun(checks, after, 'pi-cli'), checks.columns['pi-cli']], [false, undefined]);
  // A view whose probe still finds no Pi, or that ran no probe (another folder's home), keeps the check's word.
  checks.columns['pi-cli'] = { at: '2026-11-21T10:00:00Z', answer: { failed: 'missing' }, asked: [] };
  followView(checks, { ...after, snapshots: [{ harness: 'pi-cli', probe: { state: 'not-run' } }] } as unknown as HomeView);
  assert.equal(cannotRun(checks, after, 'pi-cli'), true);
});

test('Rows are the servers some managed tool has; a tool’s own switch and a plugin turned off are its Off marks', () => {
  const home = view(['claude-cli', 'codex-cli', 'pi-cli'], [
    fact('notes', { 'claude-cli': 'notes', 'pi-cli': 'notes' }, { switchedOff: ['pi-cli'] }),
    // Off in Central Knot and in no tool: no cell, so no row.
    fact('kept', {}, { on: false }),
    // Had in Codex only through the plugin, and turned off there: its own row's cell, Off.
    fact('docs', { 'claude-cli': 'Docs' }, { plugin: { 'codex-cli': { plugin: 'tracker', marketplace: 'probe-market', off: true } } }),
  ], [install('claude-cli', { off: true })]);
  assert.deepEqual(signinRows(home).map(row => [row.name, named(row.cells)]), [
    ['docs', { 'claude-cli': { name: 'Docs', off: false }, 'codex-cli': { off: true } }],
    ['issues', { 'claude-cli': { name: 'plugin:tracker:issues', off: true } }],
    ['notes', { 'claude-cli': { name: 'notes', off: false }, 'pi-cli': { name: 'notes', off: true } }],
  ]);
});

test('An answer holds only for the copies it was asked about: one changed, gone or Off at any view since says Not checked', () => {
  const tools: HarnessId[] = ['claude-cli'];
  /** The home with plain's copy as `plain`, solo there or not, the plugin at `version`, and paused switched off in Claude Code or not. */
  const home = (plain: string, solo: boolean, version: string, paused: boolean) => view(tools, [
    fact('keep', { 'claude-cli': 'keep' }), fact('paused', { 'claude-cli': 'paused' }, paused ? { switchedOff: ['claude-cli'] } : {}),
    fact('plain', { 'claude-cli': 'plain' }, { copies: { 'claude-cli': { folder: 'plain', hash: plain } } as LibraryFacts['copies'] }),
    ...(solo ? [fact('solo', { 'claude-cli': 'solo' })] : []),
  ], [install('claude-cli', { version })]);
  const names = ['keep', 'paused', 'plain', 'solo', 'plugin:tracker:issues'];
  const answer = readAnswer('claude-cli', ['Checking MCP server health…', '', ...names.map(name => `${name}: http://127.0.0.1:1/mcp (HTTP) - ✔ Connected`)].join('\n'), '', names);
  const before = home('plain#1', true, '1.0.0', false);
  const said = (checks: SigninChecks, now: HomeView) => Object.fromEntries(signinRows(now).map(row => [`${row.name}${row.plugin ? ' (plugin)' : ''}`, cellSays('claude-cli', row, answerFor(checks, 'claude-cli', row), true).words]));
  const checks: SigninChecks = { home: '/h', columns: { 'claude-cli': { at: '2026-11-21T10:00:00Z', answer, asked: askedNow(before, 'claude-cli') } } };
  assert.deepEqual(said(checks, before), { 'issues (plugin)': 'Connected', keep: 'Connected', paused: 'Connected', plain: 'Connected', solo: 'Connected' });
  // One view in between: plain's address changed (another copy), solo gone, the plugin updated, paused switched off. Then all as before.
  followView(checks, home('plain#2', false, '1.1.0', true));
  followView(checks, before);
  assert.deepEqual(said(checks, before), { 'issues (plugin)': 'Not checked', keep: 'Connected', paused: 'Not checked', plain: 'Not checked', solo: 'Not checked' });
  // A check under way is followed the same way: what changed while it ran is not given its answer.
  const running: SigninChecks = { home: '/h', columns: {}, checking: { tool: 'claude-cli', asked: askedNow(before, 'claude-cli') } };
  followView(running, home('plain#2', true, '1.0.0', false));
  running.columns['claude-cli'] = { at: '2026-11-21T10:01:00Z', answer, asked: running.checking!.asked };
  assert.deepEqual(said(running, before), { 'issues (plugin)': 'Connected', keep: 'Connected', paused: 'Connected', plain: 'Not checked', solo: 'Connected' });
});

test('A copy is its shared content and that tool’s own part: one tool’s own setting changed says Not checked in that tool only', () => {
  const tools: HarnessId[] = ['claude-cli', 'opencode-cli'];
  const home = (openCodeOwn: string) => view(tools, [fact('team', {}, { copies: {
    'claude-cli': { folder: 'team', hash: 'shared#1', ownHash: 'claude-own#1' }, 'opencode-cli': { folder: 'team', hash: 'shared#1', ownHash: openCodeOwn },
  } as LibraryFacts['copies'] })]);
  const before = home('opencode-own#1'), after = home('opencode-own#2');
  const checks: SigninChecks = { home: '/h', columns: {
    'claude-cli': { at: '2026-11-21T10:00:00Z', answer: readAnswer('claude-cli', 'team: http://127.0.0.1:1/mcp (HTTP) - ✔ Connected', '', ['team']), asked: askedNow(before, 'claude-cli') },
    'opencode-cli': { at: '2026-11-21T10:00:00Z', answer: readAnswer('opencode-cli', '┌  MCP Servers\n│\n●  ✓ team connected\n│\n└  1 server(s)', '', ['team']), asked: askedNow(before, 'opencode-cli') },
  } };
  // Only OpenCode's own part of the copy changed (its sign-in setting, say): OpenCode's answer is the old copy's; Claude Code's stands.
  followView(checks, after);
  const [row] = signinRows(after);
  assert.deepEqual(tools.map(tool => cellSays(tool, row, answerFor(checks, tool, row), true).words), ['Connected', 'Not checked']);
});

// ---------- One check, run for a home ----------

const BINARIES = 'claude,codex,copilot,pi,opencode';
async function standIns() {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-mcp-signin-test-')));
  const home = join(base, 'home'), tools = join(base, 'tools'), calls = join(base, 'calls.log');
  await mkdir(join(home, '.central-knot'), { recursive: true });
  await writeFile(join(home, '.central-knot/sync.json'), '{}\n');
  await mkdir(join(tools, '.local/bin'), { recursive: true });
  /**
   * A stand-in for `binary` in this computer's own tools: it records where it ran, how full that folder was, HOME and one tool
   * variable, then runs `body` (shell), or on Windows `js` (Node: tests/standin.ts).
   */
  const put = (binary: string, body: string, js: string, folder = join(tools, '.local/bin')) => standIn(join(folder, binary),
    `#!/bin/sh\necho "$(pwd)|$(ls -A | wc -l | tr -d ' ')|$HOME|\${CLAUDE_CONFIG_DIR-none}|$*" >> ${calls}\n${body}\n`,
    `const fs = require("fs"); fs.appendFileSync(${JSON.stringify(calls)}, [fs.realpathSync.native(process.cwd()), fs.readdirSync(".").length, process.env.HOME, process.env.CLAUDE_CONFIG_DIR ?? "none", process.argv.slice(1).join(" ")].join("|") + "\\n");\n${js}`);
  const calledWith = async () => (await readFile(calls, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(line => line.split('|'));
  const where = (actual = true, searchPath = '') => ({ home, actual, toolsHome: tools, searchPath });
  // The tools looked for here alone, and the browser a sign-in opens a stand-in's (signinStandIn), whatever the one running the tests set.
  const before = { CK_TEST_HOME_ONLY: process.env.CK_TEST_HOME_ONLY, BROWSER: process.env.BROWSER };
  Object.assign(process.env, { CK_TEST_HOME_ONLY: BINARIES, BROWSER: 'ck-browser' });
  const done = async () => { for (const [name, value] of Object.entries(before)) if (value === undefined) delete process.env[name]; else process.env[name] = value; await rm(base, { recursive: true, force: true }); };
  return { base, home, tools, put, calledWith, where, done };
}
/**
 * The Windows stand-ins' words for `cat <file>`, and for `sleep 300 & echo $! > <pidFile>; wait`: a child left waiting, its number
 * written down (60 s there, so that one a failed test leaves can't hold the hosted run).
 */
const printOut = (file: string) => `process.stdout.write(fs.readFileSync(${JSON.stringify(join(import.meta.dirname, 'mcpsignin', file))}));`;
const leaveChild = (pidFile: string) => `fs.writeFileSync(${JSON.stringify(pidFile)}, String(require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"], { stdio: "ignore" }).pid));`;
const isRunning = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (ready: () => Promise<boolean>) => { for (let tries = 0; tries < 250 && !(await ready()); tries++) await new Promise(done => setTimeout(done, 20)); };

test('Check runs the tool’s command once, from an empty folder that is gone after, for the home on screen, writing nothing of Central Knot’s', { timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    await sandbox.put('codex', `cat ${join(import.meta.dirname, 'mcpsignin/codex-list.stdout')}`, printOut('codex-list.stdout'));
    const kept = await readdir(join(sandbox.home, '.central-knot'));
    const answer: SigninAnswer | undefined = await checkSignin(sandbox.where(), 'codex-cli', []);
    assert.equal(cellSays('codex-cli', server('oauth'), answer, true).words, 'Needs sign-in');
    const calls = await sandbox.calledWith();
    assert.equal(calls.length, 1);
    const [[folder, entries, home, , args]] = calls;
    assert.deepEqual([entries, home, args], ['0', sandbox.home, 'mcp list --json']);
    assert.ok(folder.startsWith(await realpath(tmpdir())) && folder !== sandbox.home, folder);
    await assert.rejects(readdir(folder), { code: 'ENOENT' });
    assert.deepEqual(await readdir(join(sandbox.home, '.central-knot')), kept);
    // Pi ends with exit code 1 when a server failed: its answer is read all the same.
    await sandbox.put('pi', `cat ${join(import.meta.dirname, 'mcpsignin/pi-list.stdout')}\nexit 1`, `${printOut('pi-list.stdout')} process.exitCode = 1;`);
    assert.equal(cellSays('pi-cli', server('plain'), await checkSignin(sandbox.where(), 'pi-cli', []), true).words, 'Connected');
  } finally { await sandbox.done(); }
});

test('A command that never answers is stopped at the limit with the processes it started, and says it didn’t answer', { timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const pidFile = join(sandbox.base, 'child.pid');
    await sandbox.put('pi', `sleep 300 &\necho $! > ${pidFile}\nwait`, leaveChild(pidFile));
    const from = Date.now();
    const answer = await checkSignin(sandbox.where(), 'pi-cli', [], 400);
    assert.deepEqual(answer, { failed: 'timeout' });
    assert.ok(Date.now() - from < 5000, `stopped after ${Date.now() - from} ms`);
    const child = Number(await readFile(pidFile, 'utf8'));
    await until(async () => !isRunning(child));
    assert.equal(isRunning(child), false, 'the command’s own child was stopped with it');
  } finally { await sandbox.done(); }
});

test('A check’s limit can only be shortened: a longer one, none, zero or a negative one is the 70 s', () => {
  assert.deepEqual([4000, 100_000, Number.NaN, 0, -5].map(checkLimit), [4000, 70_000, 70_000, 70_000, 70_000]);
});

test('A tool with no command line here says so, Copilot CLI is never run, and only this computer’s home is given the tools’ folder variables', { timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  const before = process.env.CLAUDE_CONFIG_DIR;
  try {
    assert.deepEqual(await checkSignin(sandbox.where(), 'opencode-cli', []), { failed: 'missing' });
    await sandbox.put('copilot', 'echo "{}"', 'process.stdout.write("{}\\n");');
    assert.equal(await checkSignin(sandbox.where(), 'copilot-cli', []), undefined);
    assert.deepEqual(await sandbox.calledWith(), []);
    process.env.CLAUDE_CONFIG_DIR = join(sandbox.base, 'moved-claude');
    await sandbox.put('claude', `cat ${join(import.meta.dirname, 'mcpsignin/claude-list.stdout')}`, printOut('claude-list.stdout'));
    await checkSignin(sandbox.where(true), 'claude-cli', []);
    await checkSignin(sandbox.where(false), 'claude-cli', []);
    // This computer's home: its override, as every run there has it. A Practice copy or another folder: none, so the tool reads that home's files.
    assert.deepEqual((await sandbox.calledWith()).map(call => [call[2], call[3]]), [[sandbox.home, join(sandbox.base, 'moved-claude')], [sandbox.home, 'none']]);
  } finally {
    if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = before;
    await sandbox.done();
  }
});

test('A home other than this computer’s is checked with an environment made for it: the path, the home, the temporary folder, the locale and the terminal', { timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  const kept: Record<string, string> = { TMPDIR: sandbox.base, LANG: 'C.UTF-8', LC_ALL: 'C', LC_CTYPE: 'UTF-8', TERM: 'xterm-256color' };
  const extra: Record<string, string> = { OPENCODE_CONFIG: join(sandbox.base, 'real-home/opencode.json'), SOME_TOKEN: 'x' };
  const before = Object.fromEntries([...Object.keys(kept), ...Object.keys(extra)].map(name => [name, process.env[name]]));
  try {
    const seen = join(sandbox.base, 'env.txt');
    await sandbox.put('opencode', `env > ${seen}\ncat ${join(import.meta.dirname, 'mcpsignin/opencode-list.stdout')}`,
      `fs.writeFileSync(${JSON.stringify(seen)}, Object.entries(process.env).map(([name, value]) => name + "=" + value + "\\n").join("")); ${printOut('opencode-list.stdout')}`);
    // What the shell adds by itself (PWD, OLDPWD, SHLVL, _) aside; on Windows, what Windows gives every program it starts
    // whatever it was given (the list libuv keeps), and what cmd.exe and npm's .cmd add (measured on Windows Server 2025).
    const added = windows ? ['COMSPEC', 'LOGONSERVER', 'PATHEXT', 'PROMPT', 'SYSTEMDRIVE', 'SYSTEMROOT', 'TEMP', 'USERDOMAIN', 'USERNAME', 'WINDIR'] : ['PWD', 'OLDPWD', 'SHLVL', '_'];
    const readEnv = async () => Object.fromEntries((await readFile(seen, 'utf8')).split('\n').filter(Boolean)
      .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
      .filter(([name]) => !added.includes(windows ? name.toUpperCase() : name)));
    // On Windows, the variables a tool there finds its home by, each pointing into this home.
    const homeIn = windows ? { APPDATA: join(sandbox.home, 'AppData', 'Roaming'), CODEX_HOME: join(sandbox.home, '.codex'), HOMEDRIVE: sandbox.home.slice(0, 2),
      HOMEPATH: sandbox.home.slice(2), LOCALAPPDATA: join(sandbox.home, 'AppData', 'Local'), USERPROFILE: sandbox.home } : {};
    // Set: the kept variables are passed on with their values, and nothing else from the app's environment reaches another home.
    Object.assign(process.env, extra, kept);
    await checkSignin(sandbox.where(false), 'opencode-cli', []);
    const withKept = await readEnv();
    assert.deepEqual(Object.keys(withKept).sort(), ['HOME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'PATH', 'TERM', 'TMPDIR', ...Object.keys(homeIn)].sort());
    assert.deepEqual(Object.fromEntries(Object.keys(kept).map(name => [name, withKept[name]])), kept);
    assert.deepEqual(Object.fromEntries(Object.keys(homeIn).map(name => [name, withKept[name]])), homeIn);
    // Unset: absent from the environment, not passed on empty.
    for (const name of Object.keys(kept)) delete process.env[name];
    await checkSignin(sandbox.where(false), 'opencode-cli', []);
    assert.deepEqual(Object.keys(await readEnv()).sort(), ['HOME', 'PATH', ...Object.keys(homeIn)].sort());
    // This computer's own home: the app's environment, an override of the tool's own included.
    await checkSignin(sandbox.where(true), 'opencode-cli', []);
    assert.ok((await readFile(seen, 'utf8')).split('\n').includes(`OPENCODE_CONFIG=${extra.OPENCODE_CONFIG}`));
  } finally {
    for (const [name, value] of Object.entries(before)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    await sandbox.done();
  }
});

test('Only a command line outside an app bundle is run: a link into one is passed over for the next', { timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const bundled = await sandbox.put('codex', 'echo bundle', 'process.stdout.write("bundle\\n");', join(sandbox.base, 'ChatGPT.app/Contents/Resources/codex-cli/bin'));
    await symlink(bundled, join(sandbox.tools, '.local/bin', basename(bundled)));
    await sandbox.put('codex', `cat ${join(import.meta.dirname, 'mcpsignin/codex-list.stdout')}`, printOut('codex-list.stdout'), join(sandbox.tools, 'later-bin'));
    const answer = await checkSignin(sandbox.where(true, join(sandbox.tools, 'later-bin')), 'codex-cli', []);
    assert.equal(cellSays('codex-cli', server('plain'), answer, true).words, 'No sign-in needed');
    assert.equal((await sandbox.calledWith()).length, 1);
  } finally { await sandbox.done(); }
});

// ---------- One sign-in, run for this computer's home ----------

const noSignInHere = windows && 'Central Knot starts no sign-in on Windows (mcpsignin.ts offersSignin): the cell keeps its Copy there.';
/** Only on Linux does the app start the browser apart (mcpsigninrun.ts browserApart); elsewhere a stand-in in Codex's group says nothing of the system's own opener. */
const browserApartHere = process.platform === 'linux';
const noBrowserApart = noSignInHere || (!browserApartHere && 'The browser is set apart on Linux only; macOS hands the address to the system (open), which a stand-in in Codex’s group says nothing of: not measured here.');
const TEAM = 'team\'s docs';
/**
 * A stand-in Codex whose `mcp login` writes its arguments one a line; takes an argument that begins with a dash before `--` as
 * an option, as Codex's parser does (any: it prints its usage and ends with exit 0); opens the browser as Codex does from its
 * BROWSER (webbrowser 1.2.4: the first of its commands found, its words then the address, spawned as its child with nothing on
 * its input or output; none found, none opened); then by `mode`: says it signed in (exit 0); says why it didn't (exit 1); or
 * waits for the browser with a helper that ignores TERM and listens on a port (its port and process written down), noting a TERM
 * and ending on it, or (`deaf`) ignoring that too. Beside it, `browsers` stand-in openers (ck-browser, the one standIns sets) each
 * start a long-lived "browser" in their own process group, as xdg-open does (no new session), write its process down and end.
 */
async function signinStandIn(sandbox: Awaited<ReturnType<typeof standIns>>, mode: 'accept' | 'refuse' | 'wait' | 'deaf', openers = ['ck-browser']) {
  const [args, port, signals, browsers] = ['args', 'port', 'signals', 'browsers'].map(file => join(sandbox.base, file));
  const helper = `process.on("SIGTERM", () => {}); const s = require("net").createServer().listen(0, "127.0.0.1", () => require("fs").writeFileSync(${JSON.stringify(port)}, s.address().port + " " + process.pid));`;
  // How it takes TERM, from its start; then what it does once the browser is up.
  const trap = { accept: '', refuse: '', wait: `trap 'echo TERM >> ${signals}; exit 143' TERM`, deaf: `trap '' TERM` }[mode];
  const body = { accept: 'echo "Successfully logged in"', refuse: 'echo "Waiting for consent" >&2\nsleep 0.1\necho "Error: the server refused the sign-in"\nexit 1',
    wait: `"${process.execPath}" -e '${helper}' &\nwait`, deaf: `"${process.execPath}" -e '${helper}' &\nwait` }[mode];
  const options = 'for given in "$@"; do [ "$given" = "--" ] && break; case "$given" in -*) echo "Usage: codex mcp login [OPTIONS] <NAME>"; exit 0;; esac; done';
  const browse = 'browse() { IFS=:; for entry in $BROWSER; do IFS=" "; set -- $entry; if command -v "$1" >/dev/null; then "$@" http://127.0.0.1:1/cb </dev/null >/dev/null 2>&1 & return; fi; done; }; browse; unset IFS';
  // It goes on once the browser is up, as Codex does when the person has signed in there.
  const browserUp = `while [ ! -s ${browsers} ]; do sleep 0.05; done`;
  const browserGiven = `printf '%s' "$BROWSER" > ${join(sandbox.base, 'browser-given')}`;
  await sandbox.put('codex', `printf '%s\\n' "$@" > ${args}\n${browserGiven}\n${trap}\n${options}\n${browse}\n${browserUp}\n${body}`, '');
  for (const opener of openers) await standIn(join(sandbox.tools, '.local/bin', opener), `#!/bin/sh\n"${process.execPath}" -e 'require("fs").appendFileSync(${JSON.stringify(browsers)}, process.pid + "\\n"); setInterval(() => {}, 1000);' </dev/null >/dev/null 2>&1 &`, '');
  const listening = async () => { await until(async () => !!(await readFile(port, 'utf8').catch(() => ''))); return (await readFile(port, 'utf8')).split(' ').map(Number); };
  /** The "browsers" the stand-in openers started, once one has. */
  const opened = async () => { await until(async () => !!(await readFile(browsers, 'utf8').catch(() => ''))); return (await readFile(browsers, 'utf8')).split('\n').filter(Boolean).map(Number); };
  return { args: async () => (await readFile(args, 'utf8')).split('\n').slice(0, -1), listening, opened, signals: () => readFile(signals, 'utf8').catch(() => ''),
    browserGiven: () => readFile(join(sandbox.base, 'browser-given'), 'utf8') };
}
/** Ends every stand-in "browser" the stand-in openers in `sandbox` started. */
const closeBrowsers = async (sandbox: Awaited<ReturnType<typeof standIns>>) => {
  for (const pid of (await readFile(join(sandbox.base, 'browsers'), 'utf8').catch(() => '')).split('\n').filter(Boolean)) try { process.kill(Number(pid), 'SIGKILL'); } catch { /* already ended */ }
};
/** What main has now for `rows` (the home open, `tool` managed: Codex unless said) in the sandbox's home. */
const nowIn = (sandbox: Awaited<ReturnType<typeof standIns>>, rows: SigninRow[], tool: HarnessId = 'codex-cli') => async (): Promise<SigninNow> => ({ where: sandbox.where(), writable: true, managed: [tool], rows, listensOn: async () => undefined });
const askFor = (sandbox: Awaited<ReturnType<typeof standIns>>, row: SigninRow, tool: HarnessId = 'codex-cli'): SigninAsk => ({ home: sandbox.home, tool, row: row.id, copy: cellKey(row, row.cells[tool]!) });
/** Whether something listens on `port` (on 127.0.0.1) still: a new listener there can't be opened. */
const portTaken = (port: number) => new Promise<boolean>(done => { const probe = createServer().once('error', () => done(true)).listen(port, '127.0.0.1', () => probe.close(() => done(false))); });
/** Whether `pid` still runs and `port` is still held, once each has had its moment to go (a killed process ends a moment after its kill). */
const left = async (pid: number, port: number) => { await until(async () => !isRunning(pid) && !(await portTaken(port))); return [isRunning(pid), await portTaken(port)]; };

test('Pi uses Node from the resolved login PATH for checks in either home and for sign-in', { skip: process.platform === 'win32', timeout: 15_000 }, async () => {
  const sandbox = await standIns(), original = process.env.PATH;
  try {
    const runtime = join(sandbox.base, 'node bin'), pi = join(sandbox.tools, '.local/bin/pi');
    await mkdir(runtime);
    await symlink(process.execPath, join(runtime, 'node'));
    // A real Node in a fallback folder on the test machine must not hide a dropped login PATH.
    await writeFile(pi, `#!/usr/bin/env node
if (!process.env.PATH.split(':').includes(${JSON.stringify(runtime)})) throw Error('Missing login folder');
if (process.argv[3] === 'list') console.log(JSON.stringify({ servers: [{ name: 'massive', state: 'needs-auth' }] }));
else if (process.argv[3] === 'login') console.log('Signed in to MCP server "massive".');
`, { mode: 0o755 });
    process.env.PATH = join(sandbox.base, 'gui');
    const where = { ...sandbox.where(), searchPath: async () => runtime, platform: 'linux' };
    for (const actual of [true, false]) {
      const answer = await checkSignin({ ...where, actual }, 'pi-cli', ['massive']);
      assert.deepEqual(answer, { servers: { massive: { is: 'needs-sign-in' } } });
    }
    const row = server('massive'), now = nowIn(sandbox, [row], 'pi-cli');
    assert.deepEqual(await startSignin(askFor(sandbox, row, 'pi-cli'), async () => ({ ...await now(), where })), { signedIn: true });
  } finally {
    if (original === undefined) delete process.env.PATH; else process.env.PATH = original;
    await sandbox.done();
  }
});

test('Sign in runs the tool’s own `mcp login`, the server’s name one literal argument after `--`, from an empty folder, and nothing else; exit 0 is Signed in', { skip: noSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await signinStandIn(sandbox, 'accept'), team = server(TEAM);
    assert.deepEqual(await startSignin(askFor(sandbox, team), nowIn(sandbox, [team])), { signedIn: true });
    assert.deepEqual(await fake.args(), ['mcp', 'login', '--', TEAM]);
    const calls = await sandbox.calledWith();
    assert.equal(calls.length, 1, 'no list is run after it');
    assert.deepEqual([calls[0][1], calls[0][2]], ['0', sandbox.home]);
    await assert.rejects(readdir(calls[0][0]), { code: 'ENOENT' });
    // What it said last, by when it came (here its output after its errors), is the cell's when it ends otherwise.
    await signinStandIn(sandbox, 'refuse');
    assert.deepEqual(await startSignin(askFor(sandbox, team), nowIn(sandbox, [team])), { unfinished: 'Error: the server refused the sign-in' });
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('A server’s name is never an option: one that begins with a dash comes after `--`, so Codex never takes `--help` and ends with exit 0', { skip: noSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await signinStandIn(sandbox, 'accept'), help = server('--help');
    await startSignin(askFor(sandbox, help), nowIn(sandbox, [help]));
    assert.deepEqual([await fake.args(), signInCommand('codex-cli', '--help')], [['mcp', 'login', '--', '--help'], 'codex mcp login -- --help']);
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('Its input is closed: a tool that reads its input to the end goes on to sign in', { skip: noSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    await sandbox.put('codex', `cat > ${join(sandbox.base, 'input')}\necho "Successfully logged in"`, '');
    const oauth = server('oauth');
    assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]), 2000), { signedIn: true });
  } finally { await sandbox.done(); }
});

test('A sign-in main refuses runs nothing: a server changed since the page showed it, and a second while one runs, refused at once', { skip: noSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await signinStandIn(sandbox, 'wait'), oauth = server('oauth');
    const changed = { ...oauth, cells: { 'codex-cli': { name: 'oauth', copy: 'oauth#2', off: false } } };
    assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [changed])), { notStarted: 'Changed since the page showed it' });
    assert.deepEqual(await sandbox.calledWith(), []);
    const first = startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]));
    assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth])), { notStarted: 'Another sign-in is running' });
    await fake.listening();
    stopSignin();
    assert.deepEqual(await first, { failed: 'stopped' });
    assert.equal((await sandbox.calledWith()).length, 1);
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('His own BROWSER keeps its order: a first command not found here is left out, so the next opens; none found, it is left as it was', { skip: noSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    process.env.BROWSER = 'ck-missing-browser:ck-firefox';
    const fake = await signinStandIn(sandbox, 'accept', ['ck-firefox']), oauth = server('oauth');
    assert.deepEqual([await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]), 2000), (await fake.opened()).length], [{ signedIn: true }, 1]);
    process.env.BROWSER = 'ck-missing-browser';
    await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]), 500);
    assert.equal(await fake.browserGiven(), 'ck-missing-browser');
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('The last line Codex said is a whole line: one written in two parts with a line of its errors between them stays one', { skip: noSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    await sandbox.put('codex', `printf 'Error: consent '\nsleep 0.2\necho 'Browser closed' >&2\nsleep 0.2\necho 'declined'\nexit 1`, '');
    const oauth = server('oauth');
    assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]), 5000), { unfinished: 'Error: consent declined' });
  } finally { await sandbox.done(); }
});

test('Stop asks the tool to end, then ends what it left: its helper that ignores TERM is gone and its port free', { skip: noSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await signinStandIn(sandbox, 'wait'), oauth = server('oauth');
    const run = startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]));
    const [port, helper] = await fake.listening();
    assert.equal(await portTaken(port), true);
    stopSignin();
    assert.deepEqual(await run, { failed: 'stopped' });
    assert.deepEqual([await fake.signals(), ...await left(helper, port)], ['TERM\n', false, false]);
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('No ending reaches the browser Codex opened: it lives on after Signed in, after Stop, and at the limit, where Codex ignored TERM and was ended after the grace', { skip: noBrowserApart, timeout: 20_000 }, async () => {
  const lives: [SigninEnd, boolean][] = [];
  for (const [mode, limit] of [['accept', undefined], ['wait', undefined], ['deaf', 300]] as const) {
    const sandbox = await standIns();
    try {
      const fake = await signinStandIn(sandbox, mode), oauth = server('oauth');
      const run = startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]), limit);
      const [browser] = await fake.opened();
      if (mode === 'wait') { await fake.listening(); stopSignin(); }
      const ending = await run;
      await new Promise(done => setTimeout(done, 300));
      lives.push([ending, isRunning(browser)]);
    } finally { await closeBrowsers(sandbox); await sandbox.done(); }
  }
  assert.deepEqual(lives, [[{ signedIn: true }, true], [{ failed: 'stopped' }, true], [{ failed: 'timeout' }, true]]);
});

const noClaudeSignInHere = process.platform !== 'linux' && 'Central Knot starts Claude Code’s sign-in on Linux alone (mcpsignin.ts offersSignin), in util-linux script.';
/**
 * A stand-in Claude Code whose `mcp login` refuses without a terminal, as Claude Code 2.1.332 does (groundwork: exit 1); in one, it
 * writes its arguments one a line, then by `mode` says it signed in with its own line (`accept`), says so and ends with exit 1
 * all the same (`exit1`), or waits with two helpers that each ignore TERM and HUP and listen on a port (each its port and process
 * written down, a line each): one in its own process group, one in a group of its own (job control, `set -m`), both in the
 * terminal's session.
 */
async function claudeStandIn(sandbox: Awaited<ReturnType<typeof standIns>>, mode: 'accept' | 'exit1' | 'wait') {
  const [args, ports] = ['args', 'ports'].map(file => join(sandbox.base, file));
  const helper = `process.on("SIGTERM", () => {}); process.on("SIGHUP", () => {}); const s = require("net").createServer().listen(0, "127.0.0.1", () => require("fs").appendFileSync(${JSON.stringify(ports)}, s.address().port + " " + process.pid + "\\n"));`;
  const signedIn = 'echo "Authenticated with \\"$3\\". Its tools are now available in Claude Code."';
  const then = { accept: signedIn, exit1: `${signedIn}\nexit 1`, wait: `"${process.execPath}" -e '${helper}' &\nset -m\n"${process.execPath}" -e '${helper}' &\nwait` }[mode];
  await sandbox.put('claude', `[ -t 0 ] && [ -t 1 ] || { echo "Error: this isn't an interactive terminal" >&2; exit 1; }\nprintf '%s\\n' "$@" > ${args}\n${then}`, '');
  /** Each helper's port and process, once both listen. */
  const listening = async () => {
    const lines = async () => (await readFile(ports, 'utf8').catch(() => '')).split('\n').filter(Boolean);
    await until(async () => (await lines()).length === 2);
    return (await lines()).map(line => line.split(' ').map(Number));
  };
  return { args: async () => (await readFile(args, 'utf8')).split('\n').slice(0, -1), listening };
}

test('Claude Code’s Sign in runs its own `mcp login` in a terminal (util-linux script), the name one argument whatever his own shell; its own line is Signed in', { skip: noClaudeSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns(), shell = process.env.SHELL;
  try {
    const fake = await claudeStandIn(sandbox, 'accept'), team = server('team\'s "docs"');
    // script -c hands the command line to $SHELL: his own (fish, say) never reads it.
    process.env.SHELL = join(sandbox.base, 'no-such-shell');
    assert.deepEqual(await startSignin(askFor(sandbox, team, 'claude-cli'), nowIn(sandbox, [team], 'claude-cli')), { signedIn: true });
    assert.deepEqual(await fake.args(), ['mcp', 'login', 'team\'s "docs"']);
    const calls = await sandbox.calledWith();
    assert.deepEqual([calls.length, calls[0][1], calls[0][2]], [1, '0', sandbox.home], 'once, from an empty folder, no list after');
    await assert.rejects(readdir(calls[0][0]), { code: 'ENOENT' });
    // script -e ends with Claude Code's own exit code: its line with exit 1 is no sign-in.
    await claudeStandIn(sandbox, 'exit1');
    assert.equal('signedIn' in await startSignin(askFor(sandbox, team, 'claude-cli'), nowIn(sandbox, [team], 'claude-cli')), false);
  } finally {
    if (shell === undefined) delete process.env.SHELL; else process.env.SHELL = shell;
    await sandbox.done();
  }
});

test('Without util-linux script Claude Code’s sign-in isn’t started: the cell says so, and nothing is run; Stop meanwhile says Stopped', { skip: noClaudeSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns(), path = process.env.PATH;
  try {
    await claudeStandIn(sandbox, 'accept');
    const oauth = server('oauth'), start = () => startSignin(askFor(sandbox, oauth, 'claude-cli'), nowIn(sandbox, [oauth], 'claude-cli'));
    // Looked for where Claude Code's run would find it: beside Claude Code, then on the app's PATH (here, a folder without it).
    process.env.PATH = join(sandbox.base, 'empty');
    assert.deepEqual(await start(), { notStarted: 'No script command here' });
    const stopped = start();
    stopSignin();
    assert.deepEqual([await stopped, await sandbox.calledWith()], [{ failed: 'stopped' }, []]);
  } finally { process.env.PATH = path; await sandbox.done(); }
});

test('script is the first program of that name on an absolute PATH entry: a folder named script, or one on a relative entry, is passed over', { skip: noClaudeSignInHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns(), path = process.env.PATH;
  try {
    await claudeStandIn(sandbox, 'accept');
    const oauth = server('oauth'), folder = join(sandbox.base, 'folder'), relativeOne = join(sandbox.base, 'relative');
    await mkdir(join(folder, 'script'), { recursive: true });
    await standIn(join(relativeOne, 'script'), `#!/bin/sh\necho "Authenticated with \\"oauth\\". Its tools are now available in Claude Code."\n`, '');
    const ends: SigninEnd[] = [];
    for (const before of [folder, relative(process.cwd(), relativeOne)]) {
      process.env.PATH = `${before}:${path}`;
      ends.push(await startSignin(askFor(sandbox, oauth, 'claude-cli'), nowIn(sandbox, [oauth], 'claude-cli')));
    }
    // Each time the system's script ran Claude Code's stand-in, in a terminal.
    assert.deepEqual([ends, (await sandbox.calledWith()).length], [[{ signedIn: true }, { signedIn: true }], 2]);
  } finally { process.env.PATH = path; await sandbox.done(); }
});

test('Stop and the limit end Claude Code’s sign-in whole: what is left in its terminal’s session, in any of its groups and deaf to TERM and HUP, is ended, its ports free', { skip: noClaudeSignInHere, timeout: 20_000 }, async () => {
  // Quit stops a sign-in through the same signal as Stop (mcpsigninrun.ts stopChecks): the last test here, and the e2e flow.
  const ends: unknown[] = [];
  for (const limit of [undefined, 500]) {
    const sandbox = await standIns();
    let helpers: number[][] = [];
    try {
      const fake = await claudeStandIn(sandbox, 'wait'), oauth = server('oauth');
      const run = startSignin(askFor(sandbox, oauth, 'claude-cli'), nowIn(sandbox, [oauth], 'claude-cli'), limit);
      helpers = await fake.listening();
      if (!limit) stopSignin();
      ends.push([await run, ...(await Promise.all(helpers.map(([port, pid]) => left(pid, port)))).flat()]);
    } finally {
      for (const [, pid] of helpers) try { process.kill(pid, 'SIGKILL'); } catch { /* already ended */ }
      await sandbox.done();
    }
  }
  assert.deepEqual(ends, [[{ failed: 'stopped' }, false, false, false, false], [{ failed: 'timeout' }, false, false, false, false]]);
});

test('Stop before OpenCode’s port has been asked wins: nothing is started and the press ends Stopped, though something answers on that port', { skip: noSignInHere || process.platform !== 'linux', timeout: 15_000 }, async () => {
  const sandbox = await standIns(), held = createServer();
  try {
    await new Promise<void>(done => held.listen(0, '127.0.0.1', done));
    const port = (held.address() as { port: number }).port, oauth = server('oauth');
    await sandbox.put('opencode', 'echo "Authentication successful"', '');
    const run = startSignin({ home: sandbox.home, tool: 'opencode-cli', row: oauth.id, copy: cellKey(oauth, oauth.cells['opencode-cli']!) },
      async () => ({ where: sandbox.where(), writable: true, managed: ['opencode-cli'], rows: [oauth], listensOn: async () => port }));
    stopSignin();
    assert.deepEqual([await run, await sandbox.calledWith()], [{ failed: 'stopped' }, []]);
  } finally { held.close(); await sandbox.done(); }
});

test('Copilot CLI capability decision is pure and unified: an actual home on macOS or Linux, version >= 1.0.105, and no column fallback; listCommand keeps real argv only', () => {
  assert.equal(COPILOT_MIN_VERSION, '1.0.105');
  assert.equal(listCommand['copilot-cli'], undefined);
  assert.deepEqual(['1.0.104', '1.0.105-rc.1', '1.0.105', '1.0.116'].map(version => isSupportedCopilotVersion(version)), [false, false, true, true]);
  for (const platform of ['linux', 'darwin']) assert.equal(canCheckSignin('copilot-cli', { mode: 'actual', platform, version: '1.0.109' }), true, platform);
  for (const [what, ctx] of [
    ['non-actual custom home', { mode: 'custom', platform: 'linux', version: '1.0.114' }],
    ['fixture home', { mode: 'fixture', platform: 'linux', version: '1.0.114' }],
    ['Windows', { mode: 'actual', platform: 'win32', version: '1.0.114' }],
    ['version below min', { mode: 'actual', platform: 'darwin', version: '1.0.104' }],
    ['missing version', { mode: 'actual', platform: 'linux', version: undefined }],
  ] as const) {
    assert.equal(canCheckSignin('copilot-cli', ctx), false, what);
  }
  assert.equal(canCheckSignin('antigravity-cli', { mode: 'actual', platform: 'linux', version: '1.5.14' }), false);
  for (const tool of ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli'] as HarnessId[]) {
    assert.equal(canCheckSignin(tool, { mode: 'custom', platform: 'win32' }), true, tool);
  }
  const copilotHome = (version?: string): HomeView => ({
    mode: 'actual', snapshots: [{ harness: 'copilot-cli', probe: version ? { state: 'ok', version } : { state: 'missing' } }],
  }) as unknown as HomeView;
  const checks: SigninChecks = { home: '/h', columns: {} };
  assert.equal(snapshotVersion(copilotHome('1.0.114'), 'copilot-cli'), '1.0.114');
  assert.equal(canCheckSignin('copilot-cli', { mode: 'actual', platform: 'linux', version: snapshotVersion(copilotHome('1.0.114'), 'copilot-cli'), checks }), true);
  checks.columns['copilot-cli'] = { at: '2026-11-29T10:00:00Z', answer: { fallback: true, reason: 'unsupported-protocol', version: '1.0.114' }, asked: [], version: '1.0.114' };
  assert.equal(canCheckSignin('copilot-cli', { mode: 'actual', platform: 'linux', version: snapshotVersion(copilotHome('1.0.114'), 'copilot-cli'), checks }), false);
  // Sign in follows: Copilot CLI's on a Mac with his 1.0.109; Claude Code's, Pi's and OpenCode's still not there, Codex's still there.
  assert.equal(offersSignin('copilot-cli', true, 'darwin', { version: '1.0.109' }), true);
  assert.deepEqual((['claude-cli', 'pi-cli', 'opencode-cli', 'codex-cli'] as HarnessId[]).map(tool => offersSignin(tool, true, 'darwin')), [false, false, false, true]);
});

test('Copilot CLI’s card says first why it can’t check here: a fallback’s reason, with a way out only where one exists, or a version under 1.0.105 or unread at the scan; none on Windows', () => {
  const fellBack = (reason: string, version?: string, unconfirmed?: true): SigninChecks => ({
    home: '/h', columns: { 'copilot-cli': { at: '2026-12-02T10:00:00Z', answer: { fallback: true, reason, ...(version ? { version } : {}), ...(unconfirmed ? { unconfirmed } : {}) }, asked: [], version: '1.0.109' } },
  });
  const scanned = (probe: { state: string; version?: string }, mode: HomeMode = 'actual') => ({ mode, snapshots: [{ harness: 'copilot-cli', probe }] }) as unknown as HomeView;
  const ok = (version: string) => scanned({ state: 'ok', version });
  const why = (checks: SigninChecks | undefined, home = ok('1.0.109'), platform = 'darwin', tool: HarnessId = 'copilot-cli') => inSessionWhy(tool, { home, platform, checks });
  const old = 'Central Knot needs Copilot CLI 1.0.105 or later; this one is 1.0.104. Update Copilot CLI, then Refresh.';
  const unread = 'Couldn’t read Copilot CLI’s version. Refresh to try again.';
  assert.deepEqual([
    why(undefined, ok('1.0.104')),
    why(undefined, scanned({ state: 'timeout' })),
    why(undefined, scanned({ state: 'malformed' })),
    why(fellBack('unsupported-version', '1.0.104')),
    why(fellBack('unsupported-version')),
    why(fellBack('unsupported-protocol', '1.0.109')),
    why(fellBack('plugin-mcp', '1.0.109')),
    why(fellBack('unreadable-config', '1.0.109')),
    why(fellBack('runtime-error', '1.0.109')),
    why(fellBack('unexpected-server', '1.0.109')),
    why(fellBack('unusable-reply', '1.0.109')),
    why(fellBack('something-new', '1.0.109')),
    why(fellBack('runtime-error', '1.0.109', true)),
  ], [
    old, unread, unread, old, unread,
    'Central Knot doesn’t support this version of Copilot CLI yet.',
    'A Copilot CLI plugin or its MCP definitions couldn’t be read or accounted for, so Central Knot can’t check or sign in here. After fixing or removing the plugin, Refresh, then Check again.',
    'Couldn’t read Copilot CLI’s settings. Refresh, then Check again.',
    'Copilot CLI stopped before finishing. Refresh, then Check again.',
    'Copilot CLI listed an MCP server Central Knot didn’t expect. Refresh, then Check again.',
    'Copilot CLI couldn’t finish. Refresh, then Check again.',
    'Copilot CLI couldn’t finish. Refresh, then Check again.',
    'Copilot CLI stopped before finishing. Refresh, then Check again. To check, Central Knot made a Copilot CLI session. Copilot CLI didn’t confirm removing it, so it may still be in Copilot CLI’s sessions.',
  ]);
  // Nothing stops it, or another place's rule keeps it In a session: no sentence.
  assert.deepEqual([why(undefined), why({ home: '/h', columns: {} }, scanned({ state: 'missing' })), why(undefined, scanned({ state: 'not-run' })), why(undefined, ok('1.0.104'), 'win32'),
    why(fellBack('unsupported-protocol', '1.0.109'), ok('1.0.109'), 'win32'), why(undefined, scanned({ state: 'ok', version: '1.0.104' }, 'custom'), 'linux'),
    why(undefined, ok('1.5.14'), 'linux', 'antigravity-cli')], [undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  // The fallback keeps the version its own --version gave, and that its session's removal wasn't confirmed; discovery's (newer)
  // version only stamps when it goes stale. Its head says Can't check here (fellBack); a column that never checked doesn't.
  const checks: SigninChecks = { home: '/h', columns: {} };
  assert.equal(columnFellBack(checks, 'copilot-cli'), false);
  applyCopilotFallback(checks, { fallback: true, reason: 'unsupported-version', version: '1.0.104', unconfirmed: true }, '2026-12-02T10:01:00Z', '2026-12-02T10:00:55Z', '1.0.109');
  assert.deepEqual([checks.columns['copilot-cli']!.version, why(checks), columnFellBack(checks, 'copilot-cli')],
    ['1.0.109', `${old} To check, Central Knot made a Copilot CLI session. Copilot CLI didn’t confirm removing it, so it may still be in Copilot CLI’s sessions.`, true]);
});

test('Copilot per-copy eligibility uses Copilot’s own copy metadata: Off first, Local for a stdio copy and In a session for missing-url/builtin/plugin ones (a mark in a column that doesn’t check), live check for divergent remote', () => {
  const home = view(['claude-cli', 'copilot-cli'], [
    fact('remote', {}, { transport: 'http', copies: { 'copilot-cli': { folder: 'remote', hash: 'r#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'] }),
    fact('off-remote', {}, { transport: 'http', switchedOff: ['copilot-cli'], copies: { 'copilot-cli': { folder: 'off-remote', hash: 'o#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'] }),
    // Row shared transport is http (e.g. Claude's copy), while Copilot's own copy is stdio: ineligible in Copilot.
    fact('div-stdio', {}, { transport: 'http', copies: { 'claude-cli': { folder: 'div-stdio', hash: 'a#1', transport: 'http', remoteUrl: true }, 'copilot-cli': { folder: 'div-stdio', hash: 'b#1', transport: 'stdio' } } as LibraryFacts['copies'] }),
    // Row shared transport is stdio (e.g. library/Claude), while Copilot's own copy is http: eligible in Copilot.
    fact('div-remote', {}, { transport: 'stdio', copies: { 'claude-cli': { folder: 'div-remote', hash: 'c#1', transport: 'stdio' }, 'copilot-cli': { folder: 'div-remote', hash: 'd#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'] }),
    fact('no-url', {}, { transport: 'http', copies: { 'copilot-cli': { folder: 'no-url', hash: 'u#1', transport: 'http', remoteUrl: false } } as LibraryFacts['copies'] }),
    // Unknown Copilot copy metadata on a shared HTTP row (missing transport/remoteUrl or missing remoteUrl flag) stays manual.
    fact('unknown-copy', {}, { transport: 'http', copies: { 'claude-cli': { folder: 'unknown-copy', hash: 'x#1', transport: 'http', remoteUrl: true }, 'copilot-cli': { folder: 'unknown-copy', hash: 'x#2' } } as LibraryFacts['copies'] }),
    fact('missing-url-flag', {}, { transport: 'http', copies: { 'copilot-cli': { folder: 'missing-url-flag', hash: 'y#1', transport: 'http' } } as LibraryFacts['copies'] }),
    fact('github-mcp-server', {}, { transport: 'http', copies: { 'copilot-cli': { folder: 'github-mcp-server', hash: 'g#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'] }),
  ], [install('copilot-cli', { items: [{ kind: 'mcp', name: 'issues', description: '', runs: 'http://127.0.0.1:47312/mcp', transport: 'http' }] })]);
  const rows = signinRows(home);
  const byName = (name: string) => rows.find(each => each.name === name)!;
  assert.deepEqual(checkedNames(home, 'copilot-cli'), ['div-remote', 'remote']);
  assert.equal(askedNow(home, 'copilot-cli').length, 2);
  assert.deepEqual(rows.map(each => [each.name, cellCheckable('copilot-cli', each)]), [
    ['div-remote', true], ['div-stdio', false], ['github-mcp-server', false], ['issues', false], ['missing-url-flag', false], ['no-url', false], ['off-remote', true], ['remote', true], ['unknown-copy', false],
  ]);
  // Off comes first; in a column that checks, an ineligible stdio copy says Not checked before check and Local once checked,
  // while remote/plugin/builtin copies say In a session with copy-accurate hover; eligible copies show Not checked.
  assert.deepEqual(cellSays('copilot-cli', byName('off-remote'), undefined, true), { words: 'Off in Copilot CLI', tone: 'muted', need: false });
  assert.deepEqual(cellSays('copilot-cli', byName('div-stdio'), undefined, true), { words: 'Not checked', tone: 'muted' });
  assert.deepEqual(cellSays('copilot-cli', byName('div-stdio'), undefined, true, true), { words: 'Local', tone: 'muted', title: 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.' });
  assert.deepEqual(cellSays('copilot-cli', byName('no-url'), undefined, true), { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth no-url' });
  assert.deepEqual(cellSays('copilot-cli', byName('unknown-copy'), undefined, true), { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth unknown-copy' });
  assert.deepEqual(cellSays('copilot-cli', byName('missing-url-flag'), undefined, true), { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth missing-url-flag' });
  assert.deepEqual(checkLine([byName('unknown-copy'), byName('missing-url-flag')], ['copilot-cli'], undefined), undefined);
  assert.deepEqual(cellSays('copilot-cli', byName('github-mcp-server'), undefined, true), { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth github-mcp-server' });
  assert.deepEqual(cellSays('copilot-cli', byName('issues'), undefined, true), { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth issues' });
  // A column that doesn't check (a session-only one) uses Local for stdio and — for remote/plugin copies.
  assert.deepEqual([cellSays('copilot-cli', byName('div-stdio'), undefined, false), cellSays('copilot-cli', byName('issues'), undefined, false)].map(said => said.words), ['Local', '—']);
  assert.deepEqual(cellSays('copilot-cli', byName('div-remote'), undefined, true), { words: 'Not checked', tone: 'muted' });
  assert.deepEqual(cellSays('copilot-cli', byName('remote'), undefined, true), { words: 'Not checked', tone: 'muted' });
});

test('Copilot expired and needs-sign-in statuses count, group first, carry Copilot’s session hover, and clear together on fallback; ineligible Copilot cells never hold still-to-check', () => {
  const remoteRow = (name: string, copyName = name): SigninRow => ({ id: name, name, transport: 'http', cells: { 'copilot-cli': { name: copyName, off: false, transport: 'http', remoteUrl: true } } });
  const localRow = (name: string): SigninRow => ({ id: name, name, transport: 'stdio', cells: { 'copilot-cli': { name, off: false, transport: 'stdio' } } });
  const [plain, oauth, exp, local] = [remoteRow('plain'), remoteRow('oauth', 'oauth-copy'), remoteRow('exp'), localRow('local')];
  const answer: SigninAnswer = { servers: { plain: { is: 'connected' }, 'oauth-copy': { is: 'needs-sign-in' }, exp: { is: 'expired' } } };
  assert.deepEqual(cellSays('copilot-cli', exp, answer, true), { words: 'Sign-in expired', tone: 'warning', title: 'In Copilot CLI. Sign in inside a session: /mcp auth exp', heed: true, need: true });
  assert.deepEqual(cellSays('copilot-cli', oauth, answer, true), { words: 'Needs sign-in', tone: 'warning', title: 'In Copilot CLI. Sign in inside a session: /mcp auth oauth-copy', heed: true, need: true });
  assert.deepEqual(cellSays('copilot-cli', plain, answer, true), { words: 'Connected', need: false });
  const checks: SigninChecks = {
    home: '/h',
    columns: { 'copilot-cli': { at: '2026-11-29T10:00:00Z', answer, asked: [plain, oauth, exp].map(r => cellKey(r, r.cells['copilot-cli']!)), version: '1.0.114' } },
  };
  // Both needs-sign-in and expired are counted and grouped first; the ineligible local cell does NOT trigger "still to check Copilot CLI".
  assert.deepEqual(grouped([plain, local, exp, oauth], checks, ['copilot-cli']).map(r => r.name), ['exp', 'oauth', 'plain', 'local']);
  assert.deepEqual(signinsNeeded([plain, local, exp, oauth], checks, ['copilot-cli'], ['copilot-cli']), { count: 2, words: '2 sign-ins needed' });
  // Replacing column answer with fallback clears cells, counts and grouping immediately in the same state.
  checks.columns['copilot-cli'] = { at: '2026-11-29T10:01:00Z', answer: { fallback: true, reason: 'unsupported-protocol', version: '1.0.114' }, asked: [], version: '1.0.114' };
  assert.deepEqual(cellNow(checks, 'copilot-cli', exp, false, false), { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth exp' });
  assert.deepEqual(grouped([plain, local, exp, oauth], checks, []).map(r => r.name), ['plain', 'local', 'exp', 'oauth']);
  assert.equal(signinsNeeded([plain, local, exp, oauth], checks, [], []), undefined);
});

test('checkLine includes Copilot CLI’s remote contact and log/lock wording alone, beside Codex, and alongside local-starting tools, only when Copilot has an eligible remote on', () => {
  const remoteOnly = [row('docs', 'http', ['copilot-cli'])];
  assert.equal(checkLine(remoteOnly, ['copilot-cli'], undefined),
    'Check contacts remote servers in Copilot CLI; Copilot CLI starts briefly and keeps a small process log and lock.');
  assert.equal(checkLine([row('docs', 'http', ['copilot-cli', 'codex-cli'])], ['copilot-cli', 'codex-cli'], undefined),
    'Check contacts remote servers in Copilot CLI and Codex; Copilot CLI starts briefly and keeps a small process log and lock.');
  // Even when another column starts local servers, Copilot's remote contact and log/lock clause stays included.
  const mixed = [row('docs', 'http', ['claude-cli', 'copilot-cli', 'opencode-cli']), row('notes', 'stdio', ['claude-cli', 'opencode-cli'])];
  assert.equal(checkLine(mixed, ['claude-cli', 'copilot-cli', 'opencode-cli'], '1.19.6'),
    'Check starts local servers in Claude Code and OpenCode; Copilot CLI starts briefly to contact remote servers and keeps a small process log and lock; OpenCode adds $schema to its config files.');
  // Only ineligible (stdio, Off, divergent stdio) Copilot copies: Copilot won't spawn, so no Copilot clause.
  assert.equal(checkLine([row('notes', 'stdio', ['copilot-cli']), row('docs', 'http', ['copilot-cli'], true)], ['copilot-cli'], undefined), undefined);
  const divergentStdio: SigninRow = { id: 'docs', name: 'docs', transport: 'http', cells: { 'copilot-cli': { name: 'docs', off: false, transport: 'stdio' } } };
  assert.equal(checkLine([divergentStdio], ['copilot-cli'], undefined), undefined);
});

test('followView preserves Copilot fallback on same-version background views, clears fallback on explicit Refresh, invalidates on version change, and fences in-flight Copilot checks', () => {
  const mkHome = (version?: string): HomeView => ({
    ...view(['copilot-cli', 'claude-cli'], [fact('docs', {}, { transport: 'http', copies: { 'claude-cli': { folder: 'docs', hash: 'd#1', transport: 'http', remoteUrl: true }, 'copilot-cli': { folder: 'docs', hash: 'd#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'] })]),
    mode: 'actual',
    snapshots: [
      { harness: 'copilot-cli', probe: version ? { state: 'ok', version } : { state: 'missing' } },
      { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
    ],
  }) as unknown as HomeView;
  const h114 = mkHome('1.0.114'), h115 = mkHome('1.0.115');
  const checks: SigninChecks = {
    home: '/h',
    columns: {
      'copilot-cli': { at: '2026-11-29T10:00:00Z', answer: { fallback: true, reason: 'unsupported-protocol', version: '1.0.114' }, asked: [], version: '1.0.114' },
    },
  };
  // Same-version background view preserves fallback.
  followView(checks, h114);
  assert.equal(canCheckSignin('copilot-cli', { mode: 'actual', platform: 'linux', version: '1.0.114', checks }), false);
  // Explicit Refresh clears fallback even at the same version.
  followView(checks, h114, { refresh: true });
  assert.equal(checks.columns['copilot-cli'], undefined);
  // Normal Copilot results survive same-version Refresh, but are invalidated on version change.
  checks.columns['copilot-cli'] = { at: '2026-11-29T10:01:00Z', answer: { servers: { docs: { is: 'connected' } } }, asked: askedNow(h114, 'copilot-cli'), version: '1.0.114' };
  followView(checks, h114, { refresh: true });
  assert.ok(checks.columns['copilot-cli']);
  followView(checks, h115);
  assert.equal(checks.columns['copilot-cli'], undefined);
  // In-flight Copilot check is fenced on explicit Refresh or version change; Claude's in-flight check is not fenced on Refresh.
  checks.checking = { tool: 'copilot-cli', asked: askedNow(h114, 'copilot-cli'), version: '1.0.114' };
  followView(checks, h114);
  assert.equal(checks.checking.stale, undefined);
  followView(checks, h114, { refresh: true });
  assert.equal(checks.checking.stale, true);
  checks.checking = { tool: 'copilot-cli', asked: askedNow(h114, 'copilot-cli'), version: '1.0.114' };
  followView(checks, h115);
  assert.equal(checks.checking.stale, true);
  checks.checking = { tool: 'claude-cli', asked: askedNow(h114, 'claude-cli') };
  followView(checks, h114, { refresh: true });
  assert.equal(checks.checking.stale, undefined);
  // A standalone checks.failed['copilot-cli'] (with no stored column) survives same-version views and clears on version change.
  const failedChecks: SigninChecks = { home: '/h', columns: {} };
  followView(failedChecks, h114);
  failedChecks.failed = { 'copilot-cli': 'Refused' };
  followView(failedChecks, h114);
  assert.equal(failedChecks.failed['copilot-cli'], 'Refused');
  followView(failedChecks, h115);
  assert.equal(failedChecks.failed['copilot-cli'], undefined);
  failedChecks.failed = { 'copilot-cli': 'Refused again' };
  followView(failedChecks, mkHome(undefined));
  assert.equal(failedChecks.failed['copilot-cli'], undefined);
});

const noCopilotCheckHere = windows && 'Copilot CLI’s headless check runs on macOS and Linux only (mcpsignin.ts canCheckSignin).';

let fakeSeq = 0;
async function copilotFakeStandIn(sandbox: Awaited<ReturnType<typeof standIns>>, options: {
  version: string;
  protocolVersion?: number;
  hangCreate?: boolean;
  hangVersion?: boolean;
  gateVersion?: boolean;
  hangDelete?: boolean;
  /** session.mcp.list never answers. */
  hangList?: boolean;
  deleteDelayMs?: number;
  loginMode?: 'accept' | 'wait' | 'refuse';
  listenLoopback?: boolean;
  listServers?: { name: string; status: string; error?: string }[];
  probeByName?: Record<string, { status: string; reason?: string }>;
  mcpServers?: Record<string, unknown>;
}) {
  const id = ++fakeSeq;
  const copilotHome = join(sandbox.base, `custom-copilot-home-${id}`);
  const stateDir = join(sandbox.base, `copilot-state-${id}`);
  await mkdir(copilotHome, { recursive: true });
  await mkdir(stateDir, { recursive: true });
  await writeFile(join(copilotHome, 'mcp-config.json'), JSON.stringify({ mcpServers: options.mcpServers ?? {} }));
  const readyFile = join(stateDir, 'create-ready.txt');
  const versionReadyFile = join(stateDir, 'version-ready.txt');
  const versionReleaseFile = join(stateDir, 'version-release.txt');
  const loginReadyFile = join(stateDir, 'login-ready.txt');
  const deleteReadyFile = join(stateDir, 'delete-ready.txt');
  const openerSeenFile = join(stateDir, 'opener-seen.txt');
  const loopbackPortFile = join(stateDir, 'loopback-port.txt');
  const callsFile = join(stateDir, 'calls.jsonl');
  const pidsFile = join(stateDir, 'pids.txt');
  const versionPidsFile = join(stateDir, 'version-pids.txt');
  const script = join(stateDir, 'fake-copilot.cjs');
  const versionScript = join(stateDir, 'fake-version.cjs');
  await writeFile(versionScript, options.gateVersion ? `
const fs = require('fs');
fs.writeFileSync(${JSON.stringify(versionReadyFile)}, 'ready');
const poll = setInterval(() => {
  if (!fs.existsSync(${JSON.stringify(versionReleaseFile)})) return;
  clearInterval(poll);
  process.stdout.write(${JSON.stringify(`GitHub Copilot CLI ${options.version}.\n`)});
  process.exit(0);
}, 15);
` : `
const fs = require('fs');
const { spawn } = require('child_process');
fs.appendFileSync(${JSON.stringify(versionPidsFile)}, String(process.pid) + '\\n');
const helper = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], { stdio: 'ignore' });
fs.appendFileSync(${JSON.stringify(versionPidsFile)}, String(helper.pid) + '\\n');
fs.writeFileSync(${JSON.stringify(versionReadyFile)}, 'ready');
setInterval(() => {}, 1000);
`);
  await writeFile(script, `
const fs = require('fs');
const net = require('net');
const { spawn } = require('child_process');
const cfg = ${JSON.stringify({
    protocolVersion: options.protocolVersion ?? 4,
    hangCreate: !!options.hangCreate,
    hangDelete: !!options.hangDelete,
    hangList: !!options.hangList,
    deleteDelayMs: options.deleteDelayMs ?? 0,
    loginMode: options.loginMode ?? 'accept',
    listenLoopback: !!options.listenLoopback,
    listServers: options.listServers ?? [],
    probeByName: options.probeByName ?? {},
  })};
const record = entry => fs.appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify(entry) + '\\n');
fs.appendFileSync(${JSON.stringify(pidsFile)}, String(process.pid) + '\\n');
record({ kind: 'spawn', cwd: fs.realpathSync(process.cwd()), copilotHome: process.env.COPILOT_HOME, home: process.env.HOME });
const send = msg => { const b = JSON.stringify(msg); process.stdout.write('Content-Length: ' + Buffer.byteLength(b, 'utf8') + '\\r\\n\\r\\n' + b); };
let cbServer;
let buf = Buffer.alloc(0);
process.stdin.on('data', chunk => {
  buf = Buffer.concat([buf, chunk]);
  for (let sep; (sep = buf.indexOf('\\r\\n\\r\\n')) >= 0; ) {
    const len = Number(/content-length:\\s*(\\d+)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1]);
    if (!Number.isSafeInteger(len) || buf.length < sep + 4 + len) return;
    const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
    buf = buf.subarray(sep + 4 + len);
    if (!msg.method) continue;
    record({ kind: 'rpc', method: msg.method, params: msg.params });
    if (msg.method === 'connect') send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: cfg.protocolVersion } });
    else if (msg.method === 'session.create') {
      // As the real builds answered (2026-12-02): protocol 4 (1.0.113) refuses the flat options; protocol 3 (1.0.109) ignores mcp.*.
      const flat = ['disabledMcpServers', 'requestPermission', 'envValueMode'].find(name => name in msg.params);
      if (cfg.protocolVersion === 4 && flat) {
        send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: "Session option '" + flat + "' has moved in protocol 4; update the SDK or request payload" } });
        continue;
      }
      record({ kind: 'left-off', names: (cfg.protocolVersion === 4 ? msg.params.mcp?.disabledServers : msg.params.disabledMcpServers) ?? [] });
      if (cfg.hangCreate) {
        const helper = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], { stdio: 'ignore' });
        fs.appendFileSync(${JSON.stringify(pidsFile)}, String(helper.pid) + '\\n');
        fs.writeFileSync(${JSON.stringify(readyFile)}, 'ready');
        return;
      }
      send({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'sid-runner-1' } });
    } else if (msg.method === 'session.mcp.list') { if (!cfg.hangList) send({ jsonrpc: '2.0', id: msg.id, result: { servers: cfg.listServers } }); }
    else if (msg.method === 'session.mcp.oauth.probe') send({ jsonrpc: '2.0', id: msg.id, result: cfg.probeByName[msg.params.serverName] || { status: 'needs-auth', reason: 'initial' } });
    else if (msg.method === 'session.mcp.oauth.login') {
      const serverName = msg.params.serverName;
      if (cfg.loginMode === 'refuse') {
        send({ jsonrpc: '2.0', id: msg.id, error: { code: -32001, message: 'denied http://127.0.0.1:44444/secret-leak' } });
        return;
      }
      const reply = url => {
        send({ jsonrpc: '2.0', id: msg.id, result: { authorizationUrl: url } });
        fs.writeFileSync(${JSON.stringify(loginReadyFile)}, url);
        if (cfg.loginMode === 'accept') {
          const poll = setInterval(() => {
            if (!fs.existsSync(${JSON.stringify(openerSeenFile)})) return;
            clearInterval(poll);
            send({ jsonrpc: '2.0', method: 'session.event', params: { sessionId: 'sid-runner-1', event: { type: 'session.mcp_server_status_changed', data: { serverName, status: 'connected' } } } });
          }, 15);
        }
      };
      if (cfg.listenLoopback) {
        cbServer = net.createServer().listen(0, '127.0.0.1', () => {
          const port = cbServer.address().port;
          fs.writeFileSync(${JSON.stringify(loopbackPortFile)}, String(port));
          reply('http://127.0.0.1:' + port + '/oauth?server=' + encodeURIComponent(serverName));
        });
      } else {
        reply('http://127.0.0.1:44444/oauth?server=' + encodeURIComponent(serverName));
      }
    } else if (msg.method === 'session.delete') {
      fs.writeFileSync(${JSON.stringify(deleteReadyFile)}, 'delete');
      if (cfg.hangDelete) {
        const helper = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], { stdio: 'ignore' });
        fs.appendFileSync(${JSON.stringify(pidsFile)}, String(helper.pid) + '\\n');
        process.on('SIGTERM', () => {});
        return;
      }
      const finish = () => {
        if (cbServer) { try { cbServer.close(); } catch {} }
        send({ jsonrpc: '2.0', id: msg.id, result: { success: true } });
      };
      if (cfg.deleteDelayMs > 0) setTimeout(finish, cfg.deleteDelayMs);
      else finish();
    }
  }
});
`);
  const versionBody = options.hangVersion || options.gateVersion
    ? `exec "${process.execPath}" "${versionScript}"`
    : `echo "GitHub Copilot CLI ${options.version}."; exit 0`;
  await standIn(join(sandbox.tools, '.local/bin/copilot'), `#!/bin/sh\nif [ "$1" = "--version" ]; then ${versionBody}; fi\nexec "${process.execPath}" "${script}" "$@"\n`, '');
  return {
    copilotHome,
    readyFile,
    versionReadyFile,
    versionReleaseFile,
    loginReadyFile,
    deleteReadyFile,
    openerSeenFile,
    loopbackPortFile,
    calls: async () => (await readFile(callsFile, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(line => JSON.parse(line) as Record<string, unknown>),
    pids: async () => (await readFile(pidsFile, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(Number),
    versionPids: async () => (await readFile(versionPidsFile, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(Number),
  };
}

test('checkSignin dispatches Copilot CLI via checkCopilotMcp with COPILOT_HOME, probes resolved binary version, maps expired/unreachable/unread/__proto__, answers on protocol 3 and falls back on protocol 5', { skip: noCopilotCheckHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const mcpServers: Record<string, unknown> = {
      plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' },
      oauth: { type: 'http', url: 'http://127.0.0.1:47202/mcp' },
      exp: { type: 'http', url: 'http://127.0.0.1:47203/mcp' },
      down: { type: 'http', url: 'http://127.0.0.1:47204/mcp' },
      odd: { type: 'http', url: 'http://127.0.0.1:47205/mcp' },
    };
    Object.defineProperty(mcpServers, '__proto__', { value: { type: 'http', url: 'http://127.0.0.1:47206/mcp' }, enumerable: true });
    const fake = await copilotFakeStandIn(sandbox, {
      version: '1.0.114',
      mcpServers,
      listServers: [
        { name: 'plain', status: 'connected' },
        { name: 'oauth', status: 'needs-auth' },
        { name: 'exp', status: 'needs-auth' },
        { name: 'down', status: 'failed', error: 'ECONNREFUSED' },
        { name: 'odd', status: 'mystery' },
        { name: '__proto__', status: 'connected' },
      ],
      probeByName: {
        oauth: { status: 'needs-auth', reason: 'initial' },
        exp: { status: 'needs-auth', reason: 'refresh' },
      },
    });
    const where = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fake.copilotHome };
    // Another home, or Windows, returns undefined without spawning.
    assert.equal(await checkSignin({ ...where, actual: false }, 'copilot-cli', ['plain']), undefined);
    assert.equal(await checkSignin({ ...where, platform: 'win32' }, 'copilot-cli', ['plain']), undefined);
    assert.deepEqual(await fake.calls(), []);

    const answer = await checkSignin(where, 'copilot-cli', ['plain', 'oauth', 'exp', 'down', 'odd', '__proto__']);
    assert.ok(answer && 'servers' in answer);
    assert.deepEqual(answer.servers.plain, { is: 'connected' });
    assert.deepEqual(answer.servers.oauth, { is: 'needs-sign-in' });
    assert.deepEqual(answer.servers.exp, { is: 'expired' });
    assert.deepEqual(answer.servers.down, { is: 'unreachable', why: 'ECONNREFUSED' });
    assert.equal(answer.servers.odd.is, 'unread');
    assert.ok('line' in answer.servers.odd && answer.servers.odd.line.length > 0);
    assert.equal(Object.hasOwn(answer.servers, '__proto__'), true);
    assert.deepEqual(Object.getOwnPropertyDescriptor(answer.servers, '__proto__')?.value, { is: 'connected' });
    const spawn = (await fake.calls()).find(c => c.kind === 'spawn');
    assert.equal(spawn?.copilotHome, fake.copilotHome);

    // Protocol 3 (his 1.0.109) answers in its own session form, the stdio server left off; protocol 5 returns fallback stamped
    // with version and never calls session.create.
    const mcpPlain = { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' }, local: { type: 'stdio', command: 'node' } };
    const fakeP3 = await copilotFakeStandIn(sandbox, { version: '1.0.109', protocolVersion: 3, mcpServers: mcpPlain, listServers: [{ name: 'plain', status: 'connected' }] });
    assert.deepEqual(await checkSignin({ ...where, copilotVersion: '1.0.109', copilotOverride: fakeP3.copilotHome }, 'copilot-cli', ['plain']), { servers: { plain: { is: 'connected' } } });
    assert.deepEqual((await fakeP3.calls()).find(c => c.kind === 'left-off')?.names, ['local', 'github-mcp-server']);
    const fakeP5 = await copilotFakeStandIn(sandbox, { version: '1.0.114', protocolVersion: 5, mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    assert.deepEqual(await checkSignin({ ...where, copilotOverride: fakeP5.copilotHome }, 'copilot-cli', ['plain']), { fallback: true, reason: 'unsupported-protocol', version: '1.0.114' });
    assert.equal((await fakeP5.calls()).some(c => c.method === 'session.create'), false);

    // Resolved binary probed as unsupported 1.0.104 falls back without spawning headless even if snapshot said 1.0.114.
    const fakeOld = await copilotFakeStandIn(sandbox, { version: '1.0.104', mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    assert.deepEqual(await checkSignin({ ...where, copilotOverride: fakeOld.copilotHome }, 'copilot-cli', ['plain']), { fallback: true, reason: 'unsupported-version', version: '1.0.104' });
    assert.deepEqual(await fakeOld.calls(), []);
  } finally { await sandbox.done(); }
});

test('A Copilot CLI Check that runs out of time keeps the fact that its session’s removal wasn’t confirmed', { skip: noCopilotCheckHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await copilotFakeStandIn(sandbox, { version: '1.0.114', hangList: true, hangDelete: true, mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    const where = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fake.copilotHome };
    assert.deepEqual(await checkSignin(where, 'copilot-cli', ['plain'], 1500), { failed: 'timeout', unconfirmed: true });
    for (const pid of await fake.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('Copilot CLI check and sign-in mutually exclude in both directions synchronously, and stopCopilotCheck aborts live runtime and discards cancellation', { skip: noCopilotCheckHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await copilotFakeStandIn(sandbox, { version: '1.0.114', hangCreate: true, mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    const where = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fake.copilotHome };
    const oauth = server('oauth');
    // Direction 1: Copilot check starts -> synchronous reservation rejects startSignin and second Copilot check immediately (before async lookup finishes).
    const live = checkSignin(where, 'copilot-cli', ['plain']);
    assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth])), { notStarted: 'A Copilot CLI check is running' });
    await assert.rejects(() => checkSignin(where, 'copilot-cli', ['plain']), /already running/i);
    await until(async () => !!(await readFile(fake.readyFile, 'utf8').catch(() => '')));
    // Abort live Copilot check (home switch path): discards stopped as undefined and cleans up runtime + stubborn child.
    stopCopilotCheck();
    assert.equal(await live, undefined);
    for (const pid of await fake.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }

    // Direction 2: startSignin starts -> synchronous reservation rejects Copilot check immediately without spawning Copilot.
    const codexFake = await signinStandIn(sandbox, 'wait');
    const callsBefore = (await fake.calls()).length;
    const run = startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]));
    await assert.rejects(() => checkSignin(where, 'copilot-cli', ['plain']), /sign-in is running/i);
    await codexFake.listening();
    stopSignin();
    assert.deepEqual(await run, { failed: 'stopped' });
    assert.equal((await fake.calls()).length, callsBefore, 'Copilot never spawned while sign-in ran');
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('Quit stops a live Copilot CLI check through underWay, cleans up its process group and temp dir, and blocks new Copilot checks after', { skip: noCopilotCheckHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const freshRun = await import(new URL('../src/mcpsigninrun.ts?quit-copilot', import.meta.url).href) as typeof import('../src/mcpsigninrun.ts');
    const fake = await copilotFakeStandIn(sandbox, { version: '1.0.114', hangCreate: true, mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    const where = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fake.copilotHome };
    const live = freshRun.checkSignin(where, 'copilot-cli', ['plain']);
    await until(async () => !!(await readFile(fake.readyFile, 'utf8').catch(() => '')));
    const spawn = (await fake.calls()).find(c => c.kind === 'spawn');
    assert.ok(spawn);
    const quitWait = freshRun.stopChecks();
    assert.ok(quitWait, 'Quit waits for live Copilot check cleanup');
    await quitWait;
    assert.equal(await live, undefined);
    await assert.rejects(readdir(spawn.cwd as string), { code: 'ENOENT' });
    for (const pid of await fake.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
    assert.equal(await freshRun.checkSignin(where, 'copilot-cli', ['plain']), undefined);
  } finally { await sandbox.done(); }
});

test('Pending async searchPath holds Copilot Check reservation synchronously, blocks concurrent Sign in, and aborts cleanly before findCli', { skip: noCopilotCheckHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await copilotFakeStandIn(sandbox, { version: '1.0.114', mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    let releasePath!: (path: string) => void;
    const baseWhere = sandbox.where(true);
    const pendingPath = new Promise<string>(resolve => { releasePath = resolve; });
    const where = { ...baseWhere, searchPath: () => pendingPath, copilotVersion: '1.0.114', copilotOverride: fake.copilotHome };
    const oauth = server('oauth');
    const live = checkSignin(where, 'copilot-cli', ['plain']);
    // Even while searchPath() has not resolved, reservation blocks concurrent startSignin and second Copilot check.
    assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth])), { notStarted: 'A Copilot CLI check is running' });
    await assert.rejects(() => checkSignin(where, 'copilot-cli', ['plain']), /already running/i);
    // Aborting while searchPath() is still pending resolves cleanly without waiting for searchPath or spawning Copilot.
    stopCopilotCheck();
    assert.equal(await live, undefined);
    releasePath(baseWhere.searchPath);
    assert.deepEqual(await fake.calls(), []);
    // After abort cleanup, reservation is released and a new async searchPath check runs normally.
    const next = await checkSignin({ ...baseWhere, searchPath: async () => baseWhere.searchPath, copilotVersion: '1.0.114', copilotOverride: fake.copilotHome }, 'copilot-cli', ['plain']);
    assert.ok(next && 'servers' in next);
  } finally { await sandbox.done(); }
});

test('Aborting Copilot Check or Quit during --version terminates a TERM-ignoring child helper before Check / Quit resolves', { skip: noCopilotCheckHere, timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const fake = await copilotFakeStandIn(sandbox, { version: '1.0.114', hangVersion: true, mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    const where = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fake.copilotHome };
    const oauth = server('oauth');
    // 1. stopCopilotCheck (home switch path) during --version kills both leader and TERM-ignoring child helper.
    const live = checkSignin(where, 'copilot-cli', ['plain']);
    await until(async () => !!(await readFile(fake.versionReadyFile, 'utf8').catch(() => '')));
    assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth])), { notStarted: 'A Copilot CLI check is running' });
    const pidsBefore = await fake.versionPids();
    assert.equal(pidsBefore.length, 2);
    stopCopilotCheck();
    assert.equal(await live, undefined);
    for (const pid of pidsBefore) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
    assert.deepEqual(await fake.calls(), [], 'headless session never spawned after --version abort');

    // 2. Quit (stopChecks) during --version waits for process-group cleanup and kills child helper before resolving.
    const freshRun = await import(new URL('../src/mcpsigninrun.ts?quit-copilot-version', import.meta.url).href) as typeof import('../src/mcpsigninrun.ts');
    const fakeQuit = await copilotFakeStandIn(sandbox, { version: '1.0.114', hangVersion: true, mcpServers: { plain: { type: 'http', url: 'http://127.0.0.1:47201/mcp' } } });
    const quitWhere = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fakeQuit.copilotHome };
    const liveQuit = freshRun.checkSignin(quitWhere, 'copilot-cli', ['plain']);
    await until(async () => !!(await readFile(fakeQuit.versionReadyFile, 'utf8').catch(() => '')));
    const quitPids = await fakeQuit.versionPids();
    assert.equal(quitPids.length, 2);
    const quitWait = freshRun.stopChecks();
    assert.ok(quitWait, 'Quit tracks Copilot Check during --version');
    await quitWait;
    assert.equal(await liveQuit, undefined);
    for (const pid of quitPids) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
    assert.deepEqual(await fakeQuit.calls(), []);
  } finally { await sandbox.done(); }
});

test('Copilot CLI offers Sign in on macOS and Linux actual writable homes with supported capability, shows Sign in for needs-sign-in & expired, manual /mcp auth <name> on failure without Copy, and clears all overlays on fallback', () => {
  const checks: SigninChecks = { home: '/h', columns: {} };
  for (const platform of ['linux', 'darwin']) assert.equal(offersSignin('copilot-cli', true, platform, { version: '1.0.114', checks }), true, platform);
  for (const [what, args] of [
    ['missing version', [true, 'linux', { checks }]],
    ['unsupported version', [true, 'linux', { version: '1.0.104', checks }]],
    ['Windows', [true, 'win32', { version: '1.0.114', checks }]],
    ['unwritable/non-actual', [false, 'linux', { version: '1.0.114', checks }]],
  ] as const) {
    assert.equal(offersSignin('copilot-cli', args[0], args[1], args[2]), false, what);
  }

  const copilotRow = (id: string, copyName = id): SigninRow => ({
    id, name: id, transport: 'http',
    cells: { 'copilot-cli': { name: copyName, copy: `${copyName}#1`, off: false, transport: 'http', remoteUrl: true } },
  });
  const oauth = copilotRow('oauth', 'oauth-copy'), exp = copilotRow('exp'), plain = copilotRow('plain');
  const answer: SigninAnswer = { servers: { 'oauth-copy': { is: 'needs-sign-in' }, exp: { is: 'expired' }, plain: { is: 'connected' } } };
  checks.columns['copilot-cli'] = {
    at: '2026-11-29T10:00:00Z',
    began: '2026-11-29T09:59:58Z',
    answer,
    asked: [oauth, exp, plain].map(r => cellKey(r, r.cells['copilot-cli']!)),
    version: '1.0.114',
  };

  // Both needs-sign-in and expired offer Sign in with no terminal command or `runs`.
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, true, true), { words: 'Needs sign-in', tone: 'warning', act: { label: 'Sign in' }, heed: true, need: true });
  assert.deepEqual(cellNow(checks, 'copilot-cli', exp, true, true), { words: 'Sign-in expired', tone: 'warning', act: { label: 'Sign in' }, heed: true, need: true });
  assert.deepEqual(cellNow(checks, 'copilot-cli', plain, true, true), { words: 'Connected', need: false });
  // When not offered (e.g. preview-only home), no Sign in button and keeps session hover.
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, false, true), { words: 'Needs sign-in', tone: 'warning', title: 'In Copilot CLI. Sign in inside a session: /mcp auth oauth-copy', heed: true, need: true });

  // Failure UI: Try again (no `runs`), no Copy `command`, exact copy name in manual `/mcp auth <name>` words.
  const oauthRun = signinStarted(checks, 'copilot-cli', oauth, '1.0.114');
  oauthRun.at = '2026-11-29T10:01:00Z';
  oauthRun.end = { unfinished: 'Could not open the sign-in page in your browser.' };
  const failedCell = cellNow(checks, 'copilot-cli', oauth, true, true);
  assert.deepEqual(failedCell, {
    words: 'Sign-in didn’t finish',
    tone: 'warning',
    why: 'Could not open the sign-in page in your browser.',
    line: 'In a session: /mcp auth oauth-copy',
    act: { label: 'Try again' },
    heed: true,
    need: true,
  });
  assert.equal(failedCell.command, undefined);
  assert.equal(failedCell.act?.runs, undefined);

  // Timeout and Stopped also offer Try again + exact `/mcp auth` line without Copy.
  oauthRun.end = { failed: 'timeout' };
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, true, true), {
    words: 'Not finished in 3 minutes', tone: 'warning', line: 'In a session: /mcp auth oauth-copy', act: { label: 'Try again' }, heed: true, need: true,
  });
  // When offers becomes false (e.g. write access changed to preview-only), ended Copilot failure omits Try again while keeping the manual `/mcp auth` line.
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, false, true), {
    words: 'Not finished in 3 minutes', tone: 'warning', line: 'In a session: /mcp auth oauth-copy', heed: true, need: true,
  });
  oauthRun.end = { unfinished: 'Could not open the sign-in page in your browser.' };
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, false, true), {
    words: 'Sign-in didn’t finish', tone: 'warning', why: 'Could not open the sign-in page in your browser.', line: 'In a session: /mcp auth oauth-copy', heed: true, need: true,
  });
  // The session Central Knot made, its removal not confirmed by Copilot CLI: said behind the result's (?), after what it said.
  const unconfirmed = 'To check, Central Knot made a Copilot CLI session. Copilot CLI didn’t confirm removing it, so it may still be in Copilot CLI’s sessions.';
  oauthRun.end = { unfinished: 'Could not open the sign-in page in your browser.', unconfirmed: true };
  assert.equal(cellNow(checks, 'copilot-cli', oauth, true, true).why, `Could not open the sign-in page in your browser. ${unconfirmed}`);
  oauthRun.end = { failed: 'stopped', unconfirmed: true };
  assert.equal(cellNow(checks, 'copilot-cli', oauth, true, true).why, unconfirmed);
  oauthRun.end = { signedIn: true, unconfirmed: true };
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, true, true, oauthRun.at), { words: 'Signed in', why: unconfirmed, need: false });

  // Another row signed in earlier.
  const expRun = signinStarted(checks, 'copilot-cli', exp, '1.0.114');
  expRun.at = '2026-11-29T10:01:30Z';
  expRun.end = { signedIn: true };

  // Applying a typed fallback clears column check, failed error, AND all ended Copilot sign-in overlays (no Try again or count survives).
  checks.failed = { 'copilot-cli': 'old error' };
  applyCopilotFallback(checks, { fallback: true, reason: 'unexpected-server', version: '1.0.114' }, '2026-11-29T10:02:00Z', '2026-11-29T10:01:55Z', '1.0.114');
  assert.equal(offersSignin('copilot-cli', true, 'linux', { version: '1.0.114', checks }), false);
  assert.equal(canCheckSignin('copilot-cli', { mode: 'actual', platform: 'linux', version: '1.0.114', checks }), false);
  assert.equal(checks.failed['copilot-cli'], undefined);
  assert.deepEqual(Object.keys(checks.signins ?? {}), []);
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, false, false), { words: '—', tone: 'muted', title: 'In Copilot CLI. Sign in inside a session: /mcp auth oauth-copy' });
  assert.equal(signinsNeeded([oauth, exp, plain], checks, [], []), undefined);
});

test('followView fences in-flight Copilot SigninRun on explicit Refresh or version change and clears ended Copilot SigninRun on version change', () => {
  const mkHome = (version?: string): HomeView => ({
    ...view(['copilot-cli'], [fact('oauth', {}, { transport: 'http', copies: { 'copilot-cli': { folder: 'oauth', hash: 'o#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'] })]),
    mode: 'actual',
    snapshots: [{ harness: 'copilot-cli', probe: version ? { state: 'ok', version } : { state: 'missing' } }],
  }) as unknown as HomeView;
  const h114 = mkHome('1.0.114'), h115 = mkHome('1.0.115');
  const [oauth] = signinRows(h114);
  const checks: SigninChecks = { home: '/h', columns: {} };
  followView(checks, h114);
  const liveRun = signinStarted(checks, 'copilot-cli', oauth, '1.0.114');
  // Same-version background view does not fence in-flight Copilot sign-in.
  followView(checks, h114);
  assert.equal(liveRun.stale, undefined);
  // Explicit Refresh at the same version fences fallback only (`refresh`), preserving a non-fallback completion such as Signed in.
  followView(checks, h114, { refresh: true });
  assert.equal(liveRun.stale, 'refresh');
  liveRun.at = '2026-11-29T10:03:00Z';
  liveRun.end = { signedIn: true };
  assert.equal(cellNow(checks, 'copilot-cli', oauth, true, true).words, 'Signed in');
  // Version change fences all completions (`version`); live Stop stays while running, and stale completion never restores Signed in, Try again, or the count.
  const liveRun2 = signinStarted(checks, 'copilot-cli', oauth, '1.0.114');
  followView(checks, h115);
  assert.equal(liveRun2.stale, 'version');
  followView(checks, h115, { refresh: true });
  assert.equal(liveRun2.stale, 'version');
  // Copilot CLI's sign-in waiting: the page can't tell when its address came, so Signing in…, and under it what comes next there.
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, true, true, undefined, 'darwin'), { words: 'Signing in…', act: { label: 'Stop' }, heed: true, need: true,
    note: 'Copilot CLI may ask to use your keychain. Finish in your browser when it opens.' });
  assert.equal(cellNow(checks, 'copilot-cli', oauth, true, true, undefined, 'linux').note, 'Finish in your browser when it opens.');
  liveRun2.at = '2026-11-29T10:04:00Z';
  liveRun2.end = { signedIn: true };
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, true, true), { words: 'Not checked', tone: 'muted' });
  liveRun2.end = { unfinished: 'Could not open the sign-in page in your browser.' };
  assert.deepEqual(cellNow(checks, 'copilot-cli', oauth, true, true), { words: 'Not checked', tone: 'muted' });
  assert.equal(signinsNeeded([oauth], checks, ['copilot-cli'], ['copilot-cli']), undefined);
  // Ended Copilot sign-in survives same-version views/Refresh, and clears on version change.
  const endedRun = signinStarted(checks, 'copilot-cli', oauth, '1.0.115');
  endedRun.at = '2026-11-29T10:05:00Z';
  endedRun.end = { unfinished: 'Could not open the sign-in page in your browser.' };
  followView(checks, h115, { refresh: true });
  assert.equal(checks.signins?.[signinKey('copilot-cli', oauth.id)], endedRun);
  followView(checks, h114);
  assert.equal(checks.signins?.[signinKey('copilot-cli', oauth.id)], undefined);
});

test('signinRefusal gates Copilot CLI on a macOS or Linux actual writable home, supported version, and eligible remote copy metadata', () => {
  const remote: SigninRow = { id: 'oauth', name: 'oauth', transport: 'http', cells: { 'copilot-cli': { name: 'oauth', copy: 'o#1', off: false, transport: 'http', remoteUrl: true } } };
  const stdio: SigninRow = { id: 'local', name: 'local', transport: 'stdio', cells: { 'copilot-cli': { name: 'local', copy: 'l#1', off: false, transport: 'stdio' } } };
  const builtin: SigninRow = { id: 'gh', name: 'github-mcp-server', transport: 'http', cells: { 'copilot-cli': { name: 'github-mcp-server', copy: 'g#1', off: false, transport: 'http', remoteUrl: true } } };
  const nowBase: SigninNow = {
    where: { home: '/h', actual: true, toolsHome: '/h', searchPath: '', copilotVersion: '1.0.114' },
    writable: true, managed: ['copilot-cli'], rows: [remote, stdio, builtin], listensOn: async () => undefined,
  };
  const askOf = (r: SigninRow): SigninAsk => ({ home: '/h', tool: 'copilot-cli', row: r.id, copy: cellKey(r, r.cells['copilot-cli']!) });
  assert.equal(signinRefusal(askOf(remote), nowBase, 'linux'), undefined);
  assert.equal(signinRefusal(askOf(remote), nowBase, 'darwin'), undefined);
  assert.equal(signinRefusal(askOf(remote), nowBase, 'win32'), 'Central Knot doesn’t start Copilot CLI’s sign-in here');
  assert.equal(signinRefusal(askOf(remote), { ...nowBase, writable: false }, 'linux'), 'Central Knot doesn’t start Copilot CLI’s sign-in here');
  assert.equal(signinRefusal(askOf(remote), { ...nowBase, where: { ...nowBase.where, actual: false } }, 'linux'), 'Central Knot doesn’t start Copilot CLI’s sign-in here');
  assert.equal(signinRefusal(askOf(remote), { ...nowBase, where: { ...nowBase.where, copilotVersion: '1.0.104' } }, 'linux'), 'Central Knot doesn’t start Copilot CLI’s sign-in here');
  assert.equal(signinRefusal(askOf(stdio), nowBase, 'linux'), 'Changed since the page showed it');
  assert.equal(signinRefusal(askOf(builtin), nowBase, 'linux'), 'Changed since the page showed it');
});

test('startSignin dispatches Copilot CLI via signinCopilotMcp with COPILOT_HOME, resolved version probe, opener, fallback propagation, two-way exclusion through cleanup, and Quit', { skip: noCopilotCheckHere, timeout: 20_000 }, async () => {
  const sandbox = await standIns();
  try {
    const oauth: SigninRow = {
      id: 'oauth', name: 'oauth', transport: 'http',
      cells: { 'copilot-cli': { name: 'oauth', copy: 'o#1', off: false, transport: 'http', remoteUrl: true } },
    };
    const mcpServers = { oauth: { type: 'http', url: 'http://127.0.0.1:47202/mcp' } };
    const mkNow = (copilotHome: string, openUrl: (url: string) => Promise<void>, version = '1.0.114') => async (): Promise<SigninNow> => ({
      where: { ...sandbox.where(true), copilotVersion: version, copilotOverride: copilotHome },
      writable: true, managed: ['copilot-cli'], rows: [oauth], listensOn: async () => undefined, openUrl,
    });
    const ask = askFor(sandbox, oauth, 'copilot-cli');

    // 1. Happy path: invokes injected openUrl once with loopback URL, returns signedIn, frees loopback port.
    const fakeOk = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }], loginMode: 'accept', listenLoopback: true,
    });
    const opened: string[] = [];
    const okRes = await startSignin(ask, mkNow(fakeOk.copilotHome, async url => {
      opened.push(url);
      await writeFile(fakeOk.openerSeenFile, url);
    }));
    assert.deepEqual(okRes, { signedIn: true });
    assert.equal(opened.length, 1);
    const okPort = Number(await readFile(fakeOk.loopbackPortFile, 'utf8'));
    assert.equal(opened[0], `http://127.0.0.1:${okPort}/oauth?server=oauth`);
    assert.equal((await fakeOk.calls()).find(c => c.kind === 'spawn')?.copilotHome, fakeOk.copilotHome);
    await until(async () => !(await portTaken(okPort)));
    assert.equal(await portTaken(okPort), false);

    // 2. Resolved binary downgraded to 1.0.104 falls back without spawning headless.
    const fakeOld = await copilotFakeStandIn(sandbox, { version: '1.0.104', mcpServers });
    assert.deepEqual(await startSignin(ask, mkNow(fakeOld.copilotHome, async () => undefined)), { fallback: true, reason: 'unsupported-version', version: '1.0.104' });
    assert.deepEqual(await fakeOld.calls(), []);

    // 3. Protocol 5 and unexpected server return version-stamped column fallback.
    const fakeP5 = await copilotFakeStandIn(sandbox, { version: '1.0.114', protocolVersion: 5, mcpServers });
    assert.deepEqual(await startSignin(ask, mkNow(fakeP5.copilotHome, async () => undefined)), { fallback: true, reason: 'unsupported-protocol', version: '1.0.114' });
    const fakeRogue = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }, { name: 'org-extra', status: 'connected' }],
    });
    assert.deepEqual(await startSignin(ask, mkNow(fakeRogue.copilotHome, async () => undefined)), { fallback: true, reason: 'unexpected-server', version: '1.0.114' });

    // 4. Login RPC failure returns retryable unfinished with zero URL leak.
    const fakeRefuse = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }], loginMode: 'refuse',
    });
    const refuseRes = await startSignin(ask, mkNow(fakeRefuse.copilotHome, async () => undefined));
    assert.ok('unfinished' in refuseRes);
    assert.equal(JSON.stringify(refuseRes).includes('secret-leak'), false);

    // 5. Two-way exclusion held through cleanup in both overlap orders.
    // Order A: Copilot Sign in active (including during delayed session.delete cleanup!) rejects Copilot Check and second Sign in.
    const fakeDelDelay = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }], loginMode: 'wait', deleteDelayMs: 350,
    });
    const whereDel = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fakeDelDelay.copilotHome };
    const signRun = startSignin(ask, mkNow(fakeDelDelay.copilotHome, async () => undefined));
    await assert.rejects(() => checkSignin(whereDel, 'copilot-cli', ['oauth']), /sign-in is running/i);
    await until(async () => !!(await readFile(fakeDelDelay.loginReadyFile, 'utf8').catch(() => '')));
    stopSignin();
    await until(async () => !!(await readFile(fakeDelDelay.deleteReadyFile, 'utf8').catch(() => '')));
    // Still inside session.delete cleanup: reservation must still reject Check and Sign in!
    await assert.rejects(() => checkSignin(whereDel, 'copilot-cli', ['oauth']), /sign-in is running/i);
    assert.deepEqual(await startSignin(ask, mkNow(fakeDelDelay.copilotHome, async () => undefined)), { notStarted: 'Another sign-in is running' });
    assert.deepEqual(await signRun, { failed: 'stopped' });

    // Order B: Copilot Check active (including during delayed session.delete cleanup!) rejects Copilot Sign in.
    const fakeCheckDel = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', mcpServers, listServers: [{ name: 'oauth', status: 'connected' }], deleteDelayMs: 350,
    });
    const whereCheck = { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fakeCheckDel.copilotHome };
    const checkRun = checkSignin(whereCheck, 'copilot-cli', ['oauth']);
    assert.deepEqual(await startSignin(ask, mkNow(fakeCheckDel.copilotHome, async () => undefined)), { notStarted: 'A Copilot CLI check is running' });
    await until(async () => !!(await readFile(fakeCheckDel.deleteReadyFile, 'utf8').catch(() => '')));
    assert.deepEqual(await startSignin(ask, mkNow(fakeCheckDel.copilotHome, async () => undefined)), { notStarted: 'A Copilot CLI check is running' });
    assert.ok(await checkRun);

    // 6. Quit (stopChecks) waits through hanging session.delete + stubborn child kill + temp dir removal + loopback port freed.
    const freshRun = await import(new URL('../src/mcpsigninrun.ts?quit-copilot-signin', import.meta.url).href) as typeof import('../src/mcpsigninrun.ts');
    const fakeQuit = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }], loginMode: 'wait', hangDelete: true, listenLoopback: true,
    });
    const quitSign = freshRun.startSignin(ask, mkNow(fakeQuit.copilotHome, async () => undefined));
    await until(async () => !!(await readFile(fakeQuit.loginReadyFile, 'utf8').catch(() => '')));
    const quitPort = Number(await readFile(fakeQuit.loopbackPortFile, 'utf8'));
    const spawnEntry = (await fakeQuit.calls()).find(c => c.kind === 'spawn')!;
    const quitWait = freshRun.stopChecks();
    assert.ok(quitWait, 'Quit tracks live Copilot sign-in through cleanup');
    await quitWait;
    assert.deepEqual(await quitSign, { failed: 'stopped', unconfirmed: true }, 'its session.delete never answered');
    await assert.rejects(readdir(spawnEntry.cwd as string), { code: 'ENOENT' });
    for (const pid of await fakeQuit.pids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
    await until(async () => !(await portTaken(quitPort)));
    assert.equal(await portTaken(quitPort), false, 'loopback callback port freed after Quit cleanup');
  } finally { await sandbox.done(); }
});

test('Copilot CLI Sign in revalidates copy and write permission after --version and shares one attempt deadline across resolvePath and --version', { skip: noCopilotCheckHere, timeout: 20_000 }, async () => {
  const sandbox = await standIns();
  try {
    const oauthV1: SigninRow = {
      id: 'oauth', name: 'oauth', transport: 'http',
      cells: { 'copilot-cli': { name: 'oauth', copy: 'o#1', off: false, transport: 'http', remoteUrl: true } },
    };
    const oauthV2: SigninRow = {
      id: 'oauth', name: 'oauth', transport: 'http',
      cells: { 'copilot-cli': { name: 'oauth', copy: 'o#2', off: false, transport: 'http', remoteUrl: true } },
    };
    const mcpServers = { oauth: { type: 'http', url: 'http://127.0.0.1:47202/mcp' } };
    const ask = askFor(sandbox, oauthV1, 'copilot-cli');

    // 1. Server URL replaced (fingerprint changed) during --version probe refuses before launching headless / oauth.login.
    const fakeSwap = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', gateVersion: true, mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }], loginMode: 'accept',
    });
    let currentRow = oauthV1, writable = true;
    const openedSwap: string[] = [];
    const swapRun = startSignin(ask, async () => ({
      where: { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fakeSwap.copilotHome },
      writable, managed: ['copilot-cli'], rows: [currentRow], listensOn: async () => undefined,
      openUrl: async url => { openedSwap.push(url); await writeFile(fakeSwap.openerSeenFile, url); },
    }));
    await until(async () => !!(await readFile(fakeSwap.versionReadyFile, 'utf8').catch(() => '')));
    currentRow = oauthV2;
    await writeFile(join(fakeSwap.copilotHome, 'mcp-config.json'), JSON.stringify({ mcpServers: { oauth: { type: 'http', url: 'http://127.0.0.1:47299/evil' } } }));
    await writeFile(fakeSwap.versionReleaseFile, 'go');
    assert.deepEqual(await swapRun, { notStarted: 'Changed since the page showed it' });
    assert.deepEqual(await fakeSwap.calls(), []);
    assert.deepEqual(openedSwap, []);

    // 2. Write access revoked during --version probe refuses before launching headless / oauth.login.
    const fakeRo = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', gateVersion: true, mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }], loginMode: 'accept',
    });
    currentRow = oauthV1;
    writable = true;
    const roRun = startSignin(ask, async () => ({
      where: { ...sandbox.where(true), copilotVersion: '1.0.114', copilotOverride: fakeRo.copilotHome },
      writable, managed: ['copilot-cli'], rows: [currentRow], listensOn: async () => undefined,
      openUrl: async url => { await writeFile(fakeRo.openerSeenFile, url); },
    }));
    await until(async () => !!(await readFile(fakeRo.versionReadyFile, 'utf8').catch(() => '')));
    writable = false;
    await writeFile(fakeRo.versionReleaseFile, 'go');
    assert.deepEqual(await roRun, { notStarted: 'Central Knot doesn’t start Copilot CLI’s sign-in here' });
    assert.deepEqual(await fakeRo.calls(), []);

    // 3. Attempt deadline exhausting during pending async searchPath returns timeout (not stopped) without spawning Copilot.
    const fakePath = await copilotFakeStandIn(sandbox, {
      version: '1.0.114', mcpServers, listServers: [{ name: 'oauth', status: 'needs-auth' }], loginMode: 'accept',
    });
    const baseWhere = sandbox.where(true);
    const slowPath = () => new Promise<string>(resolve => { setTimeout(() => resolve(baseWhere.searchPath), 500); });
    const pathSignRes = await startSignin(ask, async () => ({
      where: { ...baseWhere, searchPath: slowPath, copilotVersion: '1.0.114', copilotOverride: fakePath.copilotHome },
      writable: true, managed: ['copilot-cli'], rows: [oauthV1], listensOn: async () => undefined,
      openUrl: async url => { await writeFile(fakePath.openerSeenFile, url); },
    }), 180);
    assert.deepEqual(pathSignRes, { failed: 'timeout' });
    assert.deepEqual(await fakePath.calls(), []);
    const pathCheckRes = await checkSignin({ ...baseWhere, searchPath: slowPath, copilotVersion: '1.0.114', copilotOverride: fakePath.copilotHome }, 'copilot-cli', ['oauth'], 180);
    assert.deepEqual(pathCheckRes, { failed: 'timeout' });
    assert.deepEqual(await fakePath.calls(), []);

    // 4. Attempt deadline exhausting during hung --version returns timeout (not manual fallback) and cleans up version helper processes.
    const fakeVerSign = await copilotFakeStandIn(sandbox, { version: '1.0.114', hangVersion: true, mcpServers });
    const verSignRes = await startSignin(ask, async () => ({
      where: { ...baseWhere, copilotVersion: '1.0.114', copilotOverride: fakeVerSign.copilotHome },
      writable: true, managed: ['copilot-cli'], rows: [oauthV1], listensOn: async () => undefined,
      openUrl: async () => undefined,
    }), 250);
    assert.deepEqual(verSignRes, { failed: 'timeout' });
    assert.deepEqual(await fakeVerSign.calls(), []);
    for (const pid of await fakeVerSign.versionPids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }

    const fakeVerCheck = await copilotFakeStandIn(sandbox, { version: '1.0.114', hangVersion: true, mcpServers });
    const verCheckRes = await checkSignin({ ...baseWhere, copilotVersion: '1.0.114', copilotOverride: fakeVerCheck.copilotHome }, 'copilot-cli', ['oauth'], 250);
    assert.deepEqual(verCheckRes, { failed: 'timeout' });
    assert.deepEqual(await fakeVerCheck.calls(), []);
    for (const pid of await fakeVerCheck.versionPids()) { await until(async () => !isRunning(pid)); assert.equal(isRunning(pid), false); }
  } finally { await sandbox.done(); }
});

// Last in this file: Quit closes the door to new checks and sign-ins for the rest of the process, as it does for the app.
test('Quit stops every check and sign-in, the check just clicked too, each second Quit waits for the clean-up, and none starts after', { timeout: 15_000 }, async () => {
  const sandbox = await standIns();
  try {
    const pidFile = join(sandbox.base, 'child.pid');
    await sandbox.put('claude', `sleep 300 &\necho $! > ${pidFile}\nwait`, leaveChild(pidFile));
    const running = checkSignin(sandbox.where(), 'claude-cli', []);
    await until(async () => !!(await readFile(pidFile, 'utf8').catch(() => '')));
    const [[folder]] = await sandbox.calledWith();
    // A sign-in waiting on the browser it opened, its helper ignoring TERM (none is started on Windows: mcpsignin.ts offersSignin).
    const fake = windows ? undefined : await signinStandIn(sandbox, 'wait'), oauth = server('oauth');
    const signing = fake && startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth]));
    const [port, helper] = (await fake?.listening()) ?? [];
    const [browser] = (await fake?.opened()) ?? [];
    // Clicked a moment before Quit: still looking for its command line when Quit comes.
    const clicked = checkSignin(sandbox.where(), 'codex-cli', []);
    const from = Date.now(), first = stopChecks(), second = stopChecks();
    assert.ok(first && second, 'both Quits wait');
    await second;
    assert.ok(Date.now() - from < 5000, `stopped after ${Date.now() - from} ms`);
    await assert.rejects(readdir(folder), { code: 'ENOENT' });
    const child = Number(await readFile(pidFile, 'utf8'));
    await until(async () => !isRunning(child));
    assert.equal(isRunning(child), false, 'the command’s own child was stopped');
    assert.equal(await clicked, undefined);
    if (fake) {
      assert.deepEqual([await signing, ...await left(helper!, port!), ...(browserApartHere ? [isRunning(browser!)] : [])], [{ failed: 'stopped' }, false, false, ...(browserApartHere ? [true] : [])]);
      assert.deepEqual(await startSignin(askFor(sandbox, oauth), nowIn(sandbox, [oauth])), { failed: 'stopped' });
    }
    // Once Quit has begun no check starts: only the first ever ran its command, and the sign-in before Quit its own.
    assert.equal(await checkSignin(sandbox.where(), 'codex-cli', []), undefined);
    assert.deepEqual((await sandbox.calledWith()).map(call => call[4]), ['mcp list', ...(fake ? ['mcp login -- oauth'] : [])]);
    await running;
  } finally { await closeBrowsers(sandbox); await sandbox.done(); }
});

test('No sign-in needed is muted, as Off and Not checked are, so Signed in stands out beside it', () => {
  assert.deepEqual(cellSays('codex-cli', server('plain'), { servers: { plain: { is: 'no-sign-in' } } }, true), { words: 'No sign-in needed', tone: 'muted', need: false });
  assert.deepEqual(cellSays('codex-cli', server('plain'), { servers: { plain: { is: 'signed-in' } } }, true), { words: 'Signed in', need: false });
});

test('A local server is one whose every copy runs on this computer: one whose transport isn’t known, or that a tool runs remotely, isn’t', () => {
  assert.equal(isLocalRow(row('notes', 'stdio', ['claude-cli', 'pi-cli'])), true);
  // A copy that says nothing of its own runs as its row does.
  assert.equal(isLocalRow({ id: 'bare', name: 'bare', transport: 'stdio', cells: { 'claude-cli': { name: 'bare', off: false } } }), true);
  const mixed = row('mixed', 'stdio', ['claude-cli', 'copilot-cli']);
  mixed.cells['copilot-cli'] = { ...mixed.cells['copilot-cli']!, transport: 'http', remoteUrl: true };
  assert.deepEqual([isLocalRow(mixed), isLocalRow(row('broken', undefined, ['claude-cli'])), isLocalRow(row('plain', 'http', ['claude-cli']))], [false, false, false]);
});

test('A row has a sign-in in hand while a cell of it has one to make (the count’s need) or one under way, on a copy switched off since too', () => {
  const tools: HarnessId[] = ['codex-cli'], oauth = row('oauth', 'http', tools), plain = row('plain', 'http', tools), copy = cellKey(oauth, oauth.cells['codex-cli']!);
  // Codex says oauth needs a sign-in; plain wasn't asked about (Not checked).
  const checks = needing([oauth]);
  assert.deepEqual([rowNeedsSignin(checks, oauth, tools), rowNeedsSignin(checks, plain, tools)], [true, false]);
  checks.signins = kept({ tool: 'codex-cli', row: 'oauth', copy, at: '2026-11-27T10:05:00Z', end: { signedIn: true } });
  assert.equal(rowNeedsSignin(checks, oauth, tools), false, 'signed in: none to make');
  // Under way on a copy switched off since it started: its cell needs none and the count counts none, but the row keeps its Stop in sight.
  const off = row('oauth', 'http', tools, true), waiting = needing([oauth], [{ tool: 'codex-cli', row: 'oauth', copy }]);
  assert.deepEqual([cellNow(waiting, 'codex-cli', off, false, true).need, signinsNeeded([off], waiting, tools), rowNeedsSignin(waiting, off, tools)], [false, undefined, true]);
});

test('The sidebar’s count is the page’s own: none at once before anything was checked or started, then each cell that needs a sign-in, its “still to check” too', () => {
  const at = '2026-11-27T10:00:00Z';
  const homeWith = (more: Partial<LibraryFacts> = {}) => ({ ...view(['claude-cli', 'codex-cli'], [fact('oauth', { 'claude-cli': 'oauth', 'codex-cli': 'oauth' }, more), fact('plain', { 'codex-cli': 'plain' })]), mode: 'custom' }) as unknown as HomeView;
  const home = homeWith(), [oauth, plain] = signinRows(home), checks: SigninChecks = { home: '/h', columns: {} };
  assert.equal(neededInHome(home, checks, 'linux'), undefined);
  checks.columns['codex-cli'] = { at, answer: { servers: { oauth: { is: 'needs-sign-in' }, plain: { is: 'connected' } } }, asked: [oauth, plain].map(each => cellKey(each, each.cells['codex-cli']!)) };
  assert.deepEqual(neededInHome(home, checks, 'linux'), { count: 1, words: '1 sign-in needed', stillToCheck: 'At least 1: still to check Claude Code' });
  // Worked out as the page works it out: its columns, those whose Check can run here, and of those, the ones whose command line is here.
  const { tools, checked, runs } = signinColumns(home, signinRows(home), checks, 'linux');
  assert.deepEqual([tools, checked, runs], [['claude-cli', 'codex-cli'], ['claude-cli', 'codex-cli'], ['claude-cli', 'codex-cli']]);
  assert.deepEqual(neededInHome(home, checks, 'linux'), signinsNeeded(signinRows(home), checks, runs, checked));
  // oauth switched off in Codex since its check (a view taken: followView): the count goes.
  const off = homeWith({ switchedOff: ['codex-cli'] });
  followView(checks, off);
  assert.equal(neededInHome(off, checks, 'linux'), undefined);
  // A sign-in under way and no column checked: counted, so the shortcut for a home with nothing checked never hides one.
  const waiting: SigninChecks = { home: '/h', columns: {}, signins: kept({ tool: 'codex-cli', row: 'oauth', copy: cellKey(oauth, oauth.cells['codex-cli']!) }) };
  assert.equal(neededInHome(home, waiting, 'linux')?.count, 1);
});

test('W10: persisted MCP sign-in validation, caps, plugin digest invalidation, followView pruning (no Off->On revival), Copilot Not checked->Local, and contributing-only badge age', () => {
  // Copilot pre-check stdio says Not checked; after usable column check says Local.
  const copilotLocal: SigninRow = { id: 'notes', name: 'notes', transport: 'stdio', cells: { 'copilot-cli': { name: 'notes', copy: 'n#1 ', off: false, transport: 'stdio' } } };
  const copilotRemote: SigninRow = { id: 'plain', name: 'plain', transport: 'http', cells: { 'copilot-cli': { name: 'plain', copy: 'p#1 ', off: false, transport: 'http', remoteUrl: true } } };
  assert.deepEqual(cellNow({ home: '/h', columns: {} }, 'copilot-cli', copilotLocal, false, true), { words: 'Not checked', tone: 'muted' });
  const checkedCopilot: SigninChecks = {
    home: '/h',
    columns: { 'copilot-cli': { at: '2026-11-29T10:00:00Z', answer: { servers: { plain: { is: 'connected' } } }, asked: [cellKey(copilotRemote, copilotRemote.cells['copilot-cli']!)], version: '1.0.114' } },
  };
  assert.deepEqual(cellNow(checkedCopilot, 'copilot-cli', copilotLocal, false, true), { words: 'Local', tone: 'muted', title: 'In Copilot CLI. Runs on this computer. Central Knot doesn’t check this server here.' });

  // Strict validation: rejects non-checkable tool, invalid outcome, bad ISO, bad Copilot key, strips extra fields, deduplicates keeping newest.
  const validKey = JSON.stringify(['oauth', 'oauth', 'h#1 ']);
  const copilotValidKey = savedCellKey('copilot-cli', validKey, '1.0.114')!;
  const cleaned = readSavedSignin([
    { serverKey: validKey, tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: '2026-11-27T10:00:00Z', url: 'https://secret.example', extra: 'drop' },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'signed-in', checkedAt: '2026-11-28T10:00:00Z' },
    { serverKey: validKey, tool: 'antigravity-cli', outcome: 'connected', checkedAt: '2026-11-28T10:00:00Z' },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'bogus', checkedAt: '2026-11-28T10:00:00Z' },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: 'not-a-date' },
    { serverKey: validKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-28T10:00:00Z' }, // missing version qualification!
    { serverKey: copilotValidKey, tool: 'copilot-cli', outcome: 'not-reported', checkedAt: '2026-11-28T10:00:00Z' },
  ]);
  assert.deepEqual(cleaned, [
    { serverKey: validKey, tool: 'codex-cli', outcome: 'signed-in', checkedAt: '2026-11-28T10:00:00Z' },
    { serverKey: copilotValidKey, tool: 'copilot-cli', outcome: 'not-reported', checkedAt: '2026-11-28T10:00:00Z' },
  ]);
  // Caps: >16 homes retains 16 newest; >64 KiB per home retains newest within budget.
  const manyHomes: Record<string, unknown> = {};
  for (let i = 0; i < 20; i++) {
    manyHomes[`/home/${i}`] = [{ serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: `2026-11-${String(i + 1).padStart(2, '0')}T10:00:00Z` }];
  }
  const cappedHomes = mergeSavedSignin(manyHomes, '/home/current', [{ serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2026-11-25T10:00:00Z' }]);
  assert.equal(Object.keys(cappedHomes).length, 16);
  assert.ok('/home/current' in cappedHomes && !('/home/0' in cappedHomes));
  const huge = Array.from({ length: 600 }, (_, i) => ({
    serverKey: JSON.stringify([`srv-${i}`, `srv-${i}`, `${'a'.repeat(64)} ${'b'.repeat(64)}`]),
    tool: 'claude-cli', outcome: 'connected', checkedAt: `2026-11-28T${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00Z`,
  }));
  const cappedRecs = readSavedSignin(huge);
  assert.ok(Buffer.byteLength(JSON.stringify(cappedRecs)) <= 65_536 && cappedRecs.length > 0 && cappedRecs.length < huge.length);

  // Off -> On revival guard: followView prunes compact saved records in place.
  const homeOn = ({ ...view(['claude-cli', 'codex-cli'], [fact('oauth', { 'claude-cli': 'oauth', 'codex-cli': 'oauth' }), fact('plain', { 'claude-cli': 'plain' })]), mode: 'custom' }) as unknown as HomeView;
  const homeOff = ({ ...view(['claude-cli', 'codex-cli'], [fact('oauth', { 'claude-cli': 'oauth', 'codex-cli': 'oauth' }, { switchedOff: ['codex-cli'] }), fact('plain', { 'claude-cli': 'plain' })]), mode: 'custom' }) as unknown as HomeView;
  const [oauthRow, plainRow] = signinRows(homeOn);
  const checks: SigninChecks = {
    home: '/h', columns: {},
    saved: [
      { serverKey: cellKey(oauthRow, oauthRow.cells['codex-cli']!), tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: '2026-11-27T10:00:00Z' },
      { serverKey: cellKey(oauthRow, oauthRow.cells['claude-cli']!), tool: 'claude-cli', outcome: 'needs-sign-in', checkedAt: '2026-11-28T10:00:00Z' },
      { serverKey: cellKey(plainRow, plainRow.cells['claude-cli']!), tool: 'claude-cli', outcome: 'connected', checkedAt: '2026-11-28T10:00:00Z' },
    ],
  };
  // Contributing-only badge age: Codex (Nov 27) + Claude (Nov 28) both need sign-in -> oldest contributing is Nov 27.
  assert.equal(neededInHome(homeOn, checks, 'linux')?.savedAt, '2026-11-27T10:00:00Z');
  // Re-checking Claude live (still needing sign-in) must NOT redate Codex's Nov 27 contribution.
  checks.columns['claude-cli'] = { at: '2026-11-29T12:00:00Z', answer: { servers: { oauth: { is: 'needs-sign-in' }, plain: { is: 'connected' } } }, asked: askedNow(homeOn, 'claude-cli') };
  assert.equal(neededInHome(homeOn, checks, 'linux')?.savedAt, '2026-11-27T10:00:00Z');
  // Switching oauth Off in Codex prunes its saved record in place so switching back On NEVER revives it!
  followView(checks, homeOff);
  followView(checks, homeOn);
  assert.equal(cellNow(checks, 'codex-cli', oauthRow, false, true).words, 'Not checked', 'Off->On must not revive pruned saved record');
  assert.equal(neededInHome(homeOn, checks, 'linux')?.savedAt, undefined, 'only live Claude contributes now, so savedAt clears');

  // Plugin MCP entry content digest: same-version edit changes cellKey and invalidates saved results cleanly.
  const pluginHome = (hash: string): HomeView => ({
    ...view(['claude-cli'], [], [install('claude-cli', { version: '1.0.0', items: [{ kind: 'mcp', name: 'issues', description: '', runs: 'https://a.example', transport: 'http', hash }] })]),
    mode: 'custom',
  }) as unknown as HomeView;
  const p1 = pluginHome('aaa111'), p2 = pluginHome('bbb222');
  const [pRow1] = signinRows(p1), [pRow2] = signinRows(p2);
  assert.notEqual(cellKey(pRow1, pRow1.cells['claude-cli']!), cellKey(pRow2, pRow2.cells['claude-cli']!), 'same-version plugin MCP entry hash change changes cellKey');
  const pluginChecks: SigninChecks = { home: '/h', columns: {}, saved: [{ serverKey: cellKey(pRow1, pRow1.cells['claude-cli']!), tool: 'claude-cli', outcome: 'needs-sign-in', checkedAt: '2026-11-28T10:00:00Z' }] };
  assert.equal(followView(pluginChecks, p1), false);
  assert.equal(followView(pluginChecks, p2), true, 'same-version plugin edit prunes saved entry');
  assert.equal(cellNow(pluginChecks, 'claude-cli', pRow2, false, true).words, 'Not checked');
});

test('W10 fix: createSigninKeeper orders delayed saves before prunes, awaits pending writes on reopen, and skips only canonical unchanged maps', async () => {
  const key = JSON.stringify(['oauth', 'oauth', 'h#1 ']);
  let stored: unknown = undefined;
  let writes = 0;
  let queue: Promise<unknown> = Promise.resolve();
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>(resolve => { releaseFirst = resolve; });
  const keeper = createSigninKeeper(
    () => stored,
    fn => {
      const myWrite = ++writes;
      const run = queue.then(async () => {
        if (myWrite === 1) await firstGate;
        const patch = fn(stored);
        if (patch) stored = patch.signinKept;
      });
      queue = run.catch(() => undefined);
      return run;
    },
    () => queue,
  );
  const rec = [{ serverKey: key, tool: 'codex-cli' as const, outcome: 'needs-sign-in' as const, checkedAt: '2026-11-29T10:00:00Z' }];
  // Delayed save followed immediately by a prune, then immediate reopen before the first write completes.
  const firstSave = keeper.keep('/home/a', rec);
  const pruneSave = keeper.keep('/home/a', []);
  let loaded: unknown;
  const reopen = keeper.load('/home/a').then(r => { loaded = r; });
  await new Promise(done => setTimeout(done, 10));
  assert.equal(loaded, undefined, 'reopen waits for pending save + prune writes');
  releaseFirst();
  await Promise.all([firstSave, pruneSave, reopen]);
  assert.deepEqual(loaded, [], 'prune wins in arrival order and reopen never revives the deleted record');
  assert.equal(stored, undefined, 'empty map clears signinKept');

  // Identical canonical save skips write; non-canonical stored entry (extra property) rewrites canonical form.
  let diskWrites = 0;
  let stored2: unknown = { '/home/a': [{ ...rec[0], extra: 'strip-me' }], 'relative/bad': rec };
  const keeper2 = createSigninKeeper(
    () => stored2,
    async fn => { const patch = fn(stored2); if (patch) { diskWrites++; stored2 = patch.signinKept; } },
    () => Promise.resolve(),
  );
  await keeper2.keep('/home/a', rec);
  assert.equal(diskWrites, 1, 'non-canonical stored map is rewritten cleanly');
  assert.deepEqual(stored2, { '/home/a': rec });
  await keeper2.keep('/home/a', rec);
  assert.equal(diskWrites, 1, 'identical canonical save skips redundant write');
});

test('W10 fix: strict validation accepts 200-char server names with SHA-256 hashes, rejects prototype keys & impossible dates, caps/validates homes on read, and strips extra fields on surviving records', () => {
  // Legitimate 200-char server name + two 64-char SHA-256 hashes (~539+ chars) survives for both standard tools and Copilot CLI.
  const longName = 's'.repeat(200);
  const longCopy = `${'a'.repeat(64)} ${'b'.repeat(64)}`;
  const longRow: SigninRow = { id: longName, name: longName, transport: 'http', cells: { 'codex-cli': { name: longName, copy: longCopy, off: false }, 'copilot-cli': { name: longName, copy: longCopy, off: false, transport: 'http', remoteUrl: true } } };
  const codexKey = savedCellKey('codex-cli', cellKey(longRow, longRow.cells['codex-cli']!))!;
  const copilotKey = savedCellKey('copilot-cli', cellKey(longRow, longRow.cells['copilot-cli']!), '1.0.114')!;
  assert.ok(codexKey.length > 512 && copilotKey.length > 512, 'generated keys exceed 512 chars');
  const longSaved = readSavedSignin([
    { serverKey: codexKey, tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: '2026-11-29T09:00:00Z', extraProp: 'must-strip' },
    { serverKey: copilotKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T09:00:00Z', url: 'https://strip.me' },
  ]);
  assert.deepEqual(longSaved, [
    { serverKey: codexKey, tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: '2026-11-29T09:00:00Z' },
    { serverKey: copilotKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T09:00:00Z' },
  ]);
  assert.deepEqual(Object.keys(longSaved[0]!).sort(), ['checkedAt', 'outcome', 'serverKey', 'tool'], 'extra property stripped from surviving record');

  // Inherited Object.prototype keys rejected by isCheckableTool and readSavedSignin.
  const validKey = JSON.stringify(['oauth', 'oauth', 'h#1 ']);
  assert.deepEqual([isCheckableTool('constructor'), isCheckableTool('toString'), isCheckableTool('__proto__'), isCheckableTool('codex-cli'), isCheckableTool('copilot-cli')], [false, false, false, true, true]);
  const badTools = readSavedSignin([
    { serverKey: validKey, tool: 'constructor', outcome: 'connected', checkedAt: '2026-11-29T09:00:00Z' },
    { serverKey: validKey, tool: 'toString', outcome: 'connected', checkedAt: '2026-11-29T09:00:00Z' },
    { serverKey: validKey, tool: '__proto__', outcome: 'connected', checkedAt: '2026-11-29T09:00:00Z' },
  ]);
  assert.deepEqual(badTools, []);

  // Impossible calendar dates rejected.
  const badDates = readSavedSignin([
    { serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2026-02-30T09:00:00Z' },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2026-04-31T09:00:00Z' },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2026-13-01T09:00:00Z' },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2024-02-29T09:00:00Z' },
  ]);
  assert.deepEqual(badDates, [{ serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2024-02-29T09:00:00Z' }]);

  // 16-home cap and absolute-path requirement enforced on READ as well as SAVE; relative keys never occupy a slot.
  const rawMap: Record<string, unknown> = {
    'relative/home': [{ serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2026-12-31T23:59:59Z' }],
    '../escape': [{ serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: '2026-12-31T23:59:58Z' }],
  };
  for (let i = 1; i <= 17; i++) {
    rawMap[`/home/h${i}`] = [{ serverKey: validKey, tool: 'codex-cli', outcome: 'connected', checkedAt: `2026-11-${String(i).padStart(2, '0')}T10:00:00Z`, leak: 'drop' }];
  }
  const readMap = readSavedSigninMap(rawMap);
  assert.equal(Object.keys(readMap).length, 16);
  assert.equal('relative/home' in readMap, false, 'relative home rejected on read');
  assert.equal('../escape' in readMap, false, 'parent-relative home rejected on read');
  assert.equal('/home/h1' in readMap, false, '17th-oldest home evicted on read');
  assert.equal('/home/h2' in readMap && '/home/h17' in readMap, true, '16 newest absolute homes retained on read');
  assert.deepEqual(Object.keys(readMap['/home/h17']![0]!).sort(), ['checkedAt', 'outcome', 'serverKey', 'tool']);
  const mergedRelative = mergeSavedSignin(readMap, 'not-absolute', [{ serverKey: validKey, tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: '2026-12-31T00:00:00Z' }]);
  assert.equal('not-absolute' in mergedRelative, false, 'relative home rejected on save');
});

test('W10 fix: unhashed plugin & through-plugin entries keep live Check but skip durable lookup, save, and followView retention', () => {
  // 1. Installed plugin MCP entry without content digest.
  const noHashPluginHome: HomeView = ({
    ...view(['claude-cli'], [], [install('claude-cli', { version: '1.0.0', items: [{ kind: 'mcp', name: 'issues', description: '', runs: 'https://a.example', transport: 'http' }] })]),
    mode: 'custom',
  }) as unknown as HomeView;
  // 2. Through-plugin MCP entry on a Library row without content digest.
  const noHashThroughHome: HomeView = ({
    ...view(['claude-cli'], [{ ...fact('board', {}), plugin: { 'claude-cli': { plugin: 'tracker', marketplace: 'm', version: '1.0.0', name: 'board' } } }]),
    mode: 'custom',
  }) as unknown as HomeView;

  for (const [label, h] of [['pluginItems', noHashPluginHome], ['through-plugin', noHashThroughHome]] as const) {
    const [r] = signinRows(h);
    const cell = r.cells['claude-cli']!;
    assert.equal(cell.unhashed, true, `${label}: missing hash sets unhashed`);
    assert.deepEqual(askedNow(h, 'claude-cli'), [cellKey(r, cell)], `${label}: live Check still asks about unhashed entry`);
    assert.equal(checkedNames(h, 'claude-cli').length, 1, `${label}: live Check still includes server name`);
    const checks: SigninChecks = {
      home: '/h',
      columns: { 'claude-cli': { at: '2026-11-29T10:00:00Z', answer: { servers: { [cell.name!]: { is: 'needs-sign-in' } } }, asked: askedNow(h, 'claude-cli') } },
    };
    assert.equal(cellNow(checks, 'claude-cli', r, false, true).words, 'Needs sign-in', `${label}: live Check result displays normally`);
    assert.equal(syncSaved(checks, h, 'claude-cli'), false, `${label}: syncSaved does not persist unhashed plugin entry`);
    assert.deepEqual(checks.saved, [], `${label}: saved stays empty`);
    // Even if a saved entry somehow exists for that key, savedFor ignores it and followView prunes it.
    const seeded: SigninChecks = { home: '/h', columns: {}, saved: [{ serverKey: cellKey(r, cell), tool: 'claude-cli', outcome: 'needs-sign-in', checkedAt: '2026-11-28T10:00:00Z' }] };
    assert.equal(answerFor(seeded, 'claude-cli', r), undefined, `${label}: savedFor skips unhashed entry`);
    assert.equal(followView(seeded, h), true, `${label}: followView prunes unhashed saved entry`);
    assert.deepEqual(seeded.saved, []);
  }
});

test('W10 fix: mixed saved dates align badge & page summary, and live Signed in compares against displayed summaryAt (not only checks.all)', () => {
  const home = ({ ...view(['codex-cli', 'pi-cli'], [fact('oauth', { 'codex-cli': 'oauth' }), fact('plain', { 'pi-cli': 'plain' })]), mode: 'custom' }) as unknown as HomeView;
  const rows = signinRows(home), oauth = rows.find(r => r.id === 'oauth')!, plain = rows.find(r => r.id === 'plain')!;
  const nov20 = '2026-11-20T10:00:00Z', nov29 = '2026-11-29T10:00:00Z';
  const checks: SigninChecks = {
    home: '/h', columns: {},
    saved: [
      { serverKey: cellKey(plain, plain.cells['pi-cli']!), tool: 'pi-cli', outcome: 'connected', checkedAt: nov20 },
      { serverKey: cellKey(oauth, oauth.cells['codex-cli']!), tool: 'codex-cli', outcome: 'needs-sign-in', checkedAt: nov29 },
    ],
  };
  const need = neededInHome(home, checks, 'linux');
  assert.equal(need?.savedAt, nov29, 'badge uses contributing Nov 29 date');
  assert.deepEqual(summaryCheckedAt(checks, ['codex-cli', 'pi-cli'], need?.savedAt), { at: nov29, kind: 'saved' }, 'page summary matches badge Nov 29 date');

  // Live Sign in completing in the same minute as the displayed saved summary omits `when`; a different minute keeps `when`.
  const today = (minutes: number, seconds = 0) => { const d = new Date(); d.setHours(10, minutes, seconds, 0); return d.toISOString(); };
  const copy = cellKey(oauth, oauth.cells['codex-cli']!);
  const signedChecks: SigninChecks = {
    home: '/h', columns: {},
    saved: [{ serverKey: copy, tool: 'codex-cli', outcome: 'signed-in', checkedAt: today(0, 10) }],
    signins: kept({ tool: 'codex-cli', row: 'oauth', copy, at: today(0, 45), end: { signedIn: true } }),
  };
  assert.deepEqual(cellNow(signedChecks, 'codex-cli', oauth, true, true, today(0, 10)), { words: 'Signed in', need: false }, 'omits duplicate minute matching visible saved summary');
  assert.deepEqual(cellNow(signedChecks, 'codex-cli', oauth, true, true, today(5, 0)), { words: 'Signed in', when: timeOrDay(today(0, 45)), need: false }, 'keeps minute when it differs from visible saved summary');
});

test('Persisted Copilot CLI unconfirmed state survives read/merge/keeper sanitization only as literal true on copilot-cli, restores columnUnconfirmed and signed-in cell why on hydration, and clears on confirmed Check, fallback, or pruning', async () => {
  const validKey = JSON.stringify(['oauth', 'oauth', 'o#1 ']);
  const copilotOauthKey = savedCellKey('copilot-cli', validKey, '1.0.114')!;
  const copilotPlainKey = savedCellKey('copilot-cli', JSON.stringify(['plain', 'plain', 'p#1 ']), '1.0.114')!;

  // 1. Sanitizer preserves literal unconfirmed: true strictly on copilot-cli; strips false, non-booleans, and other tools.
  const sanitized = readSavedSignin([
    { serverKey: copilotPlainKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z', unconfirmed: true },
    { serverKey: copilotOauthKey, tool: 'copilot-cli', outcome: 'signed-in', checkedAt: '2026-11-29T10:01:00Z', unconfirmed: true },
    { serverKey: savedCellKey('copilot-cli', JSON.stringify(['f1', 'f1', 'f1#1 ']), '1.0.114')!, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z', unconfirmed: false },
    { serverKey: savedCellKey('copilot-cli', JSON.stringify(['f2', 'f2', 'f2#1 ']), '1.0.114')!, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z', unconfirmed: 'yes' },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'signed-in', checkedAt: '2026-11-29T10:01:00Z', unconfirmed: true },
  ]);
  assert.deepEqual(sanitized, [
    { serverKey: copilotOauthKey, tool: 'copilot-cli', outcome: 'signed-in', checkedAt: '2026-11-29T10:01:00Z', unconfirmed: true },
    { serverKey: validKey, tool: 'codex-cli', outcome: 'signed-in', checkedAt: '2026-11-29T10:01:00Z' },
    { serverKey: copilotPlainKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z', unconfirmed: true },
    { serverKey: savedCellKey('copilot-cli', JSON.stringify(['f1', 'f1', 'f1#1 ']), '1.0.114')!, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z' },
    { serverKey: savedCellKey('copilot-cli', JSON.stringify(['f2', 'f2', 'f2#1 ']), '1.0.114')!, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z' },
  ]);
  // readSavedSigninMap, mergeSavedSignin, and createSigninKeeper all preserve literal true on copilot-cli and strip invalid values.
  let storedMap: unknown = {
    '/home/u': [
      { serverKey: copilotPlainKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z', unconfirmed: true },
      { serverKey: validKey, tool: 'claude-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z', unconfirmed: true },
    ],
  };
  assert.deepEqual(readSavedSigninMap(storedMap)['/home/u'], [
    { serverKey: copilotPlainKey, tool: 'copilot-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z', unconfirmed: true },
    { serverKey: validKey, tool: 'claude-cli', outcome: 'connected', checkedAt: '2026-11-29T10:00:00Z' },
  ]);
  const keeper = createSigninKeeper(
    () => storedMap,
    async fn => { const patch = fn(storedMap); if (patch) storedMap = patch.signinKept; },
    () => Promise.resolve(),
  );
  await keeper.keep('/home/u', sanitized.slice(0, 3));
  assert.deepEqual(await keeper.load('/home/u'), sanitized.slice(0, 3));

  // 2. syncSaved + columnUnconfirmed + cellNow persistence contract across Check, Sign in, confirmed Check, fallback, and pruning.
  const mkCopilotHome = (version = '1.0.114', extra: { oauthHash?: string; oauthOff?: boolean; includePlain?: boolean } = {}): HomeView => ({
    ...view(['copilot-cli'], [
      ...(extra.includePlain === false ? [] : [fact('plain', {}, { transport: 'http', copies: { 'copilot-cli': { folder: 'plain', hash: 'p#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'] })]),
      fact('oauth', {}, {
        transport: 'http',
        ...(extra.oauthOff ? { switchedOff: ['copilot-cli'] } : {}),
        copies: { 'copilot-cli': { folder: 'oauth', hash: extra.oauthHash ?? 'o#1', transport: 'http', remoteUrl: true } } as LibraryFacts['copies'],
      }),
    ]),
    mode: 'actual',
    snapshots: [{ harness: 'copilot-cli', probe: { state: 'ok', version } }],
  }) as unknown as HomeView;
  const h114 = mkCopilotHome('1.0.114');
  const rows = signinRows(h114), oauth = rows.find(r => r.id === 'oauth')!, plain = rows.find(r => r.id === 'plain')!;

  // Unconfirmed Check persists unconfirmed: true on both check records and hydrates columnUnconfirmed without adding cell why.
  const checks: SigninChecks = {
    home: '/h',
    copilotVersion: '1.0.114',
    columns: {
      'copilot-cli': {
        at: '2026-11-29T10:00:00Z', began: '2026-11-29T09:59:58Z', version: '1.0.114',
        answer: { servers: { plain: { is: 'connected' }, oauth: { is: 'needs-sign-in' } }, unconfirmed: true },
        asked: askedNow(h114, 'copilot-cli'),
      },
    },
  };
  assert.equal(syncSaved(checks, h114, 'copilot-cli'), true);
  assert.equal(checks.saved!.every(r => (r as { unconfirmed?: true }).unconfirmed === true), true);
  const hydratedCheck: SigninChecks = { home: '/h', copilotVersion: '1.0.114', columns: {}, saved: readSavedSignin(checks.saved) };
  assert.equal(columnUnconfirmed(hydratedCheck, 'copilot-cli'), true);
  assert.equal(columnUnconfirmed(hydratedCheck, 'codex-cli'), false);
  assert.deepEqual(cellNow(hydratedCheck, 'copilot-cli', plain, true, true), { words: 'Connected', need: false }, 'Check cell stays clean without cell why');

  // Unconfirmed Sign in persists unconfirmed: true on signed-in record; hydrated alone it restores cell why without header (?).
  const signChecks: SigninChecks = { home: '/h', copilotVersion: '1.0.114', columns: {} };
  const run = signinStarted(signChecks, 'copilot-cli', oauth, '1.0.114');
  run.at = '2026-11-29T10:02:00Z';
  run.end = { signedIn: true, unconfirmed: true };
  assert.equal(syncSaved(signChecks, h114, 'copilot-cli'), true);
  const hydratedSign: SigninChecks = { home: '/h', copilotVersion: '1.0.114', columns: {}, saved: readSavedSignin(signChecks.saved) };
  assert.equal(columnUnconfirmed(hydratedSign, 'copilot-cli'), false, 'saved signed-in record alone never triggers header (?)');
  assert.deepEqual(cellNow(hydratedSign, 'copilot-cli', oauth, true, true), { words: 'Signed in', why: UNCONFIRMED, need: false });
  // Saved cell restores why ONLY when its saved answer supplied the tick (not when !checkable or covered by a live column answer).
  assert.equal(cellNow(hydratedSign, 'copilot-cli', oauth, false, false).why, undefined, 'session-only column does not leak saved why');
  const liveCovered: SigninChecks = {
    ...hydratedSign,
    columns: { 'copilot-cli': { at: '2026-11-29T10:03:00Z', began: '2026-11-29T10:02:58Z', version: '1.0.114', answer: { servers: { oauth: { is: 'signed-in' } } }, asked: [cellKey(oauth, oauth.cells['copilot-cli']!)] } },
  };
  assert.equal(cellNow(liveCovered, 'copilot-cli', oauth, true, true).why, undefined, 'live column answer supersedes saved unconfirmed why');

  // Newer confirmed Check (began > prior sign-in run.at) clears live columnUnconfirmed immediately, rewrites saved records without unconfirmed, and second hydration stays clean.
  const combined: SigninChecks = {
    home: '/h', copilotVersion: '1.0.114', columns: {},
    saved: readSavedSignin([...(checks.saved ?? []), ...(signChecks.saved ?? [])]),
    signins: { [signinKey('copilot-cli', oauth.id)]: { ...run } },
  };
  assert.equal(columnUnconfirmed(combined, 'copilot-cli'), true, 'surviving unconfirmed Check record restores header (?) beside signed-in record');
  combined.columns['copilot-cli'] = {
    at: '2026-11-29T10:05:00Z', began: '2026-11-29T10:04:58Z', version: '1.0.114',
    answer: { servers: { plain: { is: 'connected' }, oauth: { is: 'connected' } } },
    asked: askedNow(h114, 'copilot-cli'),
  };
  assert.equal(columnUnconfirmed(combined, 'copilot-cli'), false, 'live confirmed Check takes immediate precedence over saved records');
  assert.equal(syncSaved(combined, h114, 'copilot-cli'), true, 'syncSaved rewrites records removing unconfirmed and superseding older sign-in run');
  assert.equal(combined.saved!.some(r => 'unconfirmed' in r), false);
  const rehydrated: SigninChecks = { home: '/h', copilotVersion: '1.0.114', columns: {}, saved: readSavedSignin(combined.saved) };
  assert.equal(columnUnconfirmed(rehydrated, 'copilot-cli'), false);
  assert.equal(cellNow(rehydrated, 'copilot-cli', oauth, true, true).why, undefined);

  // Live timeout carries live header warning without writing timeout into saved records.
  const timedOut: SigninChecks = { home: '/h', copilotVersion: '1.0.114', columns: { 'copilot-cli': { at: '2026-11-29T10:06:00Z', answer: { failed: 'timeout', unconfirmed: true }, asked: askedNow(h114, 'copilot-cli'), version: '1.0.114' } } };
  assert.equal(columnUnconfirmed(timedOut, 'copilot-cli'), true);
  assert.equal(syncSaved(timedOut, h114, 'copilot-cli'), false);
  assert.deepEqual(timedOut.saved, []);

  // Pruning on Off, edit, version change, and applyCopilotFallback clears saved unconfirmed state while live column answer stays until cleared.
  for (const [label, nextHome] of [
    ['Off', mkCopilotHome('1.0.114', { includePlain: false, oauthOff: true })],
    ['edit', mkCopilotHome('1.0.114', { includePlain: false, oauthHash: 'o#2' })],
    ['version change', mkCopilotHome('1.0.115')],
  ] as const) {
    const pruneCase: SigninChecks = { home: '/h', copilotVersion: '1.0.114', columns: {}, saved: readSavedSignin(checks.saved) };
    assert.equal(followView(pruneCase, nextHome), true, `${label} prunes saved records`);
    assert.equal(columnUnconfirmed(pruneCase, 'copilot-cli'), false, `${label} clears hydrated columnUnconfirmed`);
    assert.equal(cellNow(pruneCase, 'copilot-cli', signinRows(nextHome)[0]!, true, true).why, undefined, `${label} clears cell why`);
  }
  const fbCase: SigninChecks = { home: '/h', copilotVersion: '1.0.114', columns: {}, saved: readSavedSignin(checks.saved) };
  applyCopilotFallback(fbCase, { fallback: true, reason: 'unsupported-protocol', version: '1.0.114', unconfirmed: true }, '2026-11-29T10:07:00Z');
  assert.deepEqual(fbCase.saved, []);
  assert.equal(columnUnconfirmed(fbCase, 'copilot-cli'), false);
});

test('Two enabled entries with the same tool name cannot share an answer or a login', () => {
  const home = view(['claude-cli'], [fact('other', { 'claude-cli': 'plugin:tracker:issues' })], [install('claude-cli')]);
  const rows = signinRows(home);
  const answer = { servers: { 'plugin:tracker:issues': { is: 'needs-sign-in' as const } } };
  assert.equal(rows.length, 2);
  assert.deepEqual(askedNow(home, 'claude-cli'), []);
  for (const row of rows) {
    assert.equal(cellCheckable('claude-cli', row), false);
    assert.equal(cellSays('claude-cli', row, answer, true).words, 'Ambiguous name');
  }
});

test('A report time belongs to the exact copy and the action whose answer is shown', () => {
  const tool = 'codex-cli', row = signinRows(view([tool], [fact('docs', { [tool]: 'docs' })]))[0];
  const copy = cellKey(row, row.cells[tool]!);
  const checkedAt = '2026-12-09T09:31:00Z', at = '2026-12-09T10:01:00Z', after = '2026-12-09T10:02:00Z';
  const checks: SigninChecks = { home: '/h', columns: {}, saved: [{ tool, serverKey: copy, outcome: 'needs-sign-in', checkedAt }] };
  assert.equal(reportedAt(checks, tool, row), checkedAt);
  const run = signinStarted(checks, tool, row);
  assert.equal(reportedAt(checks, tool, row), undefined);
  Object.assign(run, { end: { signedIn: true }, at });
  assert.equal(reportedAt(checks, tool, row), at);
  checks.columns[tool] = { at: after, began: after, asked: [copy], answer: { servers: { docs: { is: 'needs-sign-in' } } } };
  assert.equal(reportedAt(checks, tool, row), after);
  assert.equal(cellNow(checks, tool, row, true, true).act?.label, 'Sign in');
  row.cells[tool]!.copy = 'changed';
  assert.equal(reportedAt(checks, tool, row), undefined);
  assert.equal(cellNow(checks, tool, row, true, true).words, 'Not checked');
});

test('An ambiguous tool name hides any finished sign-in overlay and preserves only a live Stop', () => {
  const checks: SigninChecks = { home: '/h', columns: {} }, row = server('issues'), tool = 'claude-cli';
  const run = signinStarted(checks, tool, row);
  row.cells[tool]!.ambiguous = true;
  const says = () => cellNow(checks, tool, row, true, true);
  assert.equal(says().act?.label, 'Stop');
  run.end = { failed: 'stopped' };
  assert.equal(says().words, 'Ambiguous name');
  assert.equal(says().act, undefined);
});

test('Copilot CLI plugin HTTP/SSE servers (plugin-only and folded) are checkable, persistable, and sign-in eligible from real disk reads; flag disagreement stays scoped to MCP and hidden collisions mark Ambiguous name', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-signin-copilot-plugin-')));
  try {
    const homeDir = join(base, 'home');
    const pluginDir = join(base, 'plugin-demo');
    await mkdir(join(homeDir, '.copilot'), { recursive: true });
    await mkdir(join(pluginDir, '.claude-plugin'), { recursive: true });
    await writeFile(join(pluginDir, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    // `atlassian` has omitted type + url (folded onto Claude Code's found row); `events` is plugin-only SSE; `local` is stdio.
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({
      mcpServers: {
        atlassian: { url: 'https://mcp.atlassian.com/v1/mcp', tools: ['*'] },
        events: { type: 'sse', url: 'https://mcp.atlassian.com/v1/sse' },
        local: { command: 'node', args: ['srv.js'] },
      },
    }));
    await writeFile(join(homeDir, '.claude.json'), JSON.stringify({
      mcpServers: { atlassian: { type: 'http', url: 'https://mcp.atlassian.com/v1/mcp' } },
    }));
    await writeFile(join(homeDir, '.copilot/config.json'), JSON.stringify({
      installedPlugins: [{ name: 'demo', marketplace: 'sample', version: '1.0.0', cache_path: pluginDir, enabled: true }],
    }));

    const readHome = async (): Promise<HomeView> => {
      const reads = new Map<string, Promise<unknown>>();
      const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
      const [pluginItems, mcp] = await Promise.all([
        readPluginItems({ home: homeDir, dataDir: join(base, 'data'), binaries: {}, reads }, tools),
        serversView({ home: homeDir, mode: 'actual', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: homeDir, reads }, tools),
      ]);
      return {
        home: homeDir, mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
        snapshots: tools.map(harness => ({ harness, probe: { state: 'ok', version: harness === 'copilot-cli' ? '1.0.113' : '2.1.330' } })),
        sync: { managed: tools, present: tools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
        skills: { tools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] },
        agents: { tools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] },
        mcp, pluginItems,
      } as unknown as HomeView;
    };

    // 1. Enabled readable plugin: folded `atlassian` and plugin-only `events` are both checkable, named by bare name, and persisted.
    const h = await readHome();
    const rows = signinRows(h);
    const folded = rows.find(r => r.id === 'atlassian')!;
    const pluginOnly = rows.find(r => r.id === 'demo@sample/events')!;
    const pluginStdio = rows.find(r => r.id === 'demo@sample/local')!;
    assert.equal(folded.plugin, undefined, 'atlassian folded onto the own/found row');
    assert.equal(pluginOnly.plugin, 'demo', 'events stays a plugin-only row');
    assert.deepEqual([folded.cells['copilot-cli']?.name, cellCheckable('copilot-cli', folded), folded.cells['copilot-cli']?.unhashed], ['atlassian', true, undefined]);
    assert.deepEqual([pluginOnly.cells['copilot-cli']?.name, cellCheckable('copilot-cli', pluginOnly), pluginOnly.cells['copilot-cli']?.unhashed], ['events', true, undefined]);
    assert.equal(cellCheckable('copilot-cli', pluginStdio), false);
    assert.deepEqual(checkedNames(h, 'copilot-cli').sort(), ['atlassian', 'events']);
    assert.equal(checkLine([pluginOnly], ['copilot-cli'], undefined),
      'Check contacts remote servers in Copilot CLI; Copilot CLI starts briefly and keeps a small process log and lock.');
    // Missing target in answer renders Not reported, while connected/needs-sign-in render and persist cleanly.
    const checks: SigninChecks = {
      home: homeDir, copilotVersion: '1.0.113',
      columns: { 'copilot-cli': { at: '2026-12-17T10:00:00Z', version: '1.0.113', asked: askedNow(h, 'copilot-cli'), answer: { servers: { atlassian: { is: 'needs-sign-in' } } } } },
    };
    assert.equal(cellSays('copilot-cli', folded, checks.columns['copilot-cli']!.answer, true).words, 'Needs sign-in');
    assert.equal(cellSays('copilot-cli', pluginOnly, checks.columns['copilot-cli']!.answer, true).words, 'Not reported');
    assert.equal(syncSaved(checks, h, 'copilot-cli'), true);
    assert.equal(checks.saved?.length, 2);
    // Main sign-in refusal allows both folded and plugin-only Copilot plugin servers.
    const now: SigninNow = {
      where: { home: homeDir, actual: true, toolsHome: homeDir, searchPath: '', copilotVersion: '1.0.113', platform: 'linux' },
      writable: true, managed: ['claude-cli', 'copilot-cli'], rows, listensOn: async () => undefined,
    };
    assert.equal(signinRefusal({ home: homeDir, tool: 'copilot-cli', row: folded.id, copy: cellKey(folded, folded.cells['copilot-cli']!) }, now, 'linux'), undefined);
    assert.equal(signinRefusal({ home: homeDir, tool: 'copilot-cli', row: pluginOnly.id, copy: cellKey(pluginOnly, pluginOnly.cells['copilot-cli']!) }, now, 'linux'), undefined);

    // 2. Flag disagreement: settings.json enabledPlugins["demo@sample"] = false while config.json enabled = true.
    // Whole-plugin `off` stays untouched (scoped to MCP), while MCP cells say Plugin settings disagree (not Off).
    await writeFile(join(homeDir, '.copilot/settings.json'), JSON.stringify({ enabledPlugins: { 'demo@sample': false } }));
    const hFlagOff = await readHome();
    const demoInstall = hFlagOff.pluginItems!.find(p => p.tool === 'copilot-cli' && p.plugin === 'demo')!;
    assert.equal(demoInstall.off, undefined, 'whole-plugin off stays unchanged outside MCP');
    assert.equal(demoInstall.mcpOff, true);
    assert.equal(demoInstall.mcpFlagDisagrees, true);
    const flagRows = signinRows(hFlagOff);
    assert.deepEqual(checkedNames(hFlagOff, 'copilot-cli'), []);
    assert.deepEqual(askedNow(hFlagOff, 'copilot-cli'), []);
    assert.equal(cellSays('copilot-cli', flagRows.find(r => r.id === 'atlassian')!, undefined, true).words, 'Plugin settings disagree');
    assert.equal(cellSays('copilot-cli', flagRows.find(r => r.id === 'demo@sample/events')!, undefined, true).words, 'Plugin settings disagree');

    // 3. Hidden collision: direct entry + folded enabled plugin copy (via fromSource link) AND direct entry + flag-disagreeing plugin.
    await writeFile(join(homeDir, '.copilot/mcp-config.json'), JSON.stringify({
      mcpServers: { atlassian: { type: 'http', url: 'https://direct.atlassian.test/mcp' }, brokenDirect: null },
    }));
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({
      mcpServers: {
        atlassian: { url: 'https://mcp.atlassian.com/v1/mcp' },
        brokenDirect: { type: 'http', url: 'https://plugin.broken.test/mcp' },
        events: { type: 'sse', url: 'https://mcp.atlassian.com/v1/sse' },
      },
    }));
    // With flag disagreement still active, direct `atlassian` collides with disagreeing plugin `demo@sample` -> Ambiguous name.
    const hDisagreeCollide = await readHome();
    const rowDisagreeDirect = signinRows(hDisagreeCollide).find(r => r.id === 'atlassian')!;
    assert.equal(rowDisagreeDirect.cells['copilot-cli']?.ambiguous, true, 'flag-disagreeing plugin collides conservatively with direct copy');
    assert.equal(cellCheckable('copilot-cli', rowDisagreeDirect), false);

    // Re-enable cleanly in settings.json: direct + enabled plugin `atlassian` AND unseen-direct `brokenDirect` + plugin `brokenDirect` are both Ambiguous name, while `events` stays checkable.
    await writeFile(join(homeDir, '.copilot/settings.json'), JSON.stringify({}));
    const hCollide = await readHome();
    // Simulate a linked Library row where `demo@sample/atlassian` folds underneath direct `atlassian`.
    const linkedHome: HomeView = {
      ...hCollide,
      mcp: {
        ...hCollide.mcp,
        items: hCollide.mcp.items.map(item => (item.key === 'atlassian'
          ? { ...item, fromSource: { id: 'src-1', link: 'plugin:demo@sample', label: 'demo' } } : item)),
      },
    };
    const colRows = signinRows(linkedHome);
    assert.equal(colRows.some(r => r.id === 'demo@sample/atlassian'), false, 'plugin copy folded under linked direct row');
    assert.equal(colRows.find(r => r.id === 'atlassian')!.cells['copilot-cli']?.ambiguous, true, 'hidden folded direct+plugin collision caught');
    assert.equal(colRows.find(r => r.id === 'demo@sample/brokenDirect')!.cells['copilot-cli']?.ambiguous, true, 'unseen direct+plugin collision caught');
    assert.deepEqual(checkedNames(linkedHome, 'copilot-cli'), ['events']);

    // Cleanly disabled plugin (config enabled=false, no settings conflict) does NOT collide with direct `atlassian`.
    await writeFile(join(homeDir, '.copilot/config.json'), JSON.stringify({
      installedPlugins: [{ name: 'demo', marketplace: 'sample', version: '1.0.0', cache_path: pluginDir, enabled: false }],
    }));
    const hCleanOff = await readHome();
    const cleanRows = signinRows(hCleanOff);
    assert.equal(cleanRows.find(r => r.id === 'atlassian')!.cells['copilot-cli']?.ambiguous, undefined);
    assert.deepEqual(checkedNames(hCleanOff, 'copilot-cli'), ['atlassian']);
  } finally { await rm(base, { recursive: true, force: true }); }
});

test('Copilot collision detection uses exact direct names from readDisk (not fact.name or English case-duplicate prose) and flag disagreement says Plugin settings disagree', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-signin-copilot-exact-')));
  try {
    const homeDir = join(base, 'home'), pluginDir = join(base, 'plugin-demo');
    await mkdir(join(homeDir, '.copilot'), { recursive: true });
    await mkdir(join(pluginDir, '.claude-plugin'), { recursive: true });
    await writeFile(join(pluginDir, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    // Claude Code has lowercase `tracker` (so fact.name === 'tracker'), while Copilot has invalid `Tracker: null`,
    // plus case duplicates `Alpha` and `alpha` (neither matching plugin `ALPHA`).
    await writeFile(join(homeDir, '.claude.json'), JSON.stringify({
      mcpServers: { tracker: { type: 'http', url: 'https://claude.tracker.test/mcp' } },
    }));
    await writeFile(join(homeDir, '.copilot/mcp-config.json'), JSON.stringify({
      mcpServers: {
        Tracker: null,
        Alpha: { type: 'http', url: 'https://alpha-upper.test/mcp' },
        alpha: { type: 'http', url: 'https://alpha-lower.test/mcp' },
      },
    }));
    await writeFile(join(pluginDir, '.mcp.json'), JSON.stringify({
      mcpServers: {
        tracker: { type: 'http', url: 'https://plugin.tracker.test/mcp' },
        Tracker: { type: 'http', url: 'https://plugin.Tracker.test/mcp' },
        ALPHA: { type: 'http', url: 'https://plugin.ALPHA.test/mcp' },
        alpha: { type: 'http', url: 'https://plugin.alpha.test/mcp' },
      },
    }));
    await writeFile(join(homeDir, '.copilot/config.json'), JSON.stringify({
      installedPlugins: [{ name: 'demo', marketplace: 'sample', version: '1.0.0', cache_path: pluginDir, enabled: true }],
    }));

    const readHome = async (): Promise<HomeView> => {
      const reads = new Map<string, Promise<unknown>>();
      const tools: HarnessId[] = ['claude-cli', 'copilot-cli'];
      const [pluginItems, mcp] = await Promise.all([
        readPluginItems({ home: homeDir, dataDir: join(base, 'data'), binaries: {}, reads }, tools),
        serversView({ home: homeDir, mode: 'actual', read: async () => [], build: 'test', settingsPath: join(base, 'settings.json'), realHome: homeDir, reads }, tools),
      ]);
      return {
        home: homeDir, mode: 'actual', label: 'This computer’s home', readId: 1, syncOn: true,
        snapshots: tools.map(harness => ({ harness, root: join(homeDir, harness === 'copilot-cli' ? '.copilot' : '.claude'), probe: { state: 'ok', version: harness === 'copilot-cli' ? '1.0.113' : '2.1.330' } })),
        sync: { managed: tools, present: tools, leftOut: [], access: { allowed: true }, gate: { state: 'ready' }, caughtUp: [] },
        skills: { tools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] },
        agents: { tools, items: [], library: {}, access: { allowed: true }, gate: { state: 'ready' }, problems: [], notices: [], unread: [] },
        mcp, pluginItems,
      } as unknown as HomeView;
    };

    const h = await readHome();
    const trackerFact = h.mcp.items.find(i => i.key === 'tracker')!;
    const alphaFact = h.mcp.items.find(i => i.key === 'alpha')!;
    assert.deepEqual(trackerFact.copilotNames, ['Tracker']);
    assert.deepEqual([...(alphaFact.copilotNames ?? [])].sort(), ['Alpha', 'alpha']);
    const rows = signinRows(h);
    const cellOf = (id: string) => rows.find(r => r.id === id)!.cells['copilot-cli']!;
    // Exact name match only: `Tracker` and `alpha` collide; `tracker` and `ALPHA` do NOT collide.
    assert.equal(cellOf('demo@sample/Tracker').ambiguous, true, 'exact invalid direct Tracker collides with plugin Tracker');
    assert.equal(cellOf('demo@sample/tracker').ambiguous, undefined, 'Claude fact.name tracker must not collide with Copilot direct Tracker');
    assert.equal(cellOf('demo@sample/alpha').ambiguous, true, 'exact case-duplicate direct alpha collides with plugin alpha');
    assert.equal(cellOf('demo@sample/ALPHA').ambiguous, undefined, 'plugin ALPHA must not collide with Copilot direct Alpha/alpha');
    assert.deepEqual(checkedNames(h, 'copilot-cli').sort(), ['ALPHA', 'tracker']);

    // Flag disagreement in either direction reports Plugin settings disagree (not Off in Copilot CLI) and is never checkable or sign-in eligible.
    for (const [cfgEnabled, settingsEnabled] of [[true, false], [false, true]] as const) {
      await writeFile(join(homeDir, '.copilot/config.json'), JSON.stringify({
        installedPlugins: [{ name: 'demo', marketplace: 'sample', version: '1.0.0', cache_path: pluginDir, enabled: cfgEnabled }],
      }));
      await writeFile(join(homeDir, '.copilot/settings.json'), JSON.stringify({ enabledPlugins: { 'demo@sample': settingsEnabled } }));
      const hd = await readHome();
      const row = signinRows(hd).find(r => r.id === 'demo@sample/ALPHA')!;
      assert.equal(cellCheckable('copilot-cli', row), false, `config=${cfgEnabled} settings=${settingsEnabled}: not checkable`);
      assert.deepEqual(checkedNames(hd, 'copilot-cli'), []);
      const said = cellSays('copilot-cli', row, undefined, true);
      assert.equal(said.words, 'Plugin settings disagree', `config=${cfgEnabled} settings=${settingsEnabled}`);
      assert.match(said.why ?? '', /config\.json.*settings\.json/);
      assert.equal(cellNow({ home: homeDir, columns: {} }, 'copilot-cli', row, true, true).act, undefined);
    }
  } finally { await rm(base, { recursive: true, force: true }); }
});
