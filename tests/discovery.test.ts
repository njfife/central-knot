import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discover, findApp, forgetVersions, probeVersion } from '../src/discovery.ts';
import { appCandidates, executableCandidates, hasStatusNotifierWatcher, pathBeside, shellPath, TRAY_ASKS, TRAY_PAUSE_MS, trayWithin } from '../src/platform.ts';
import { isPresent } from '../src/presence.ts';
import { lockSkip, withLock } from './fslock.ts';
import { slashPath } from './wincompat.ts';

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), 'ck-first-look-'));
  return { home, cleanup: () => rm(home, { recursive: true, force: true }) };
}

async function skill(home: string, folder: string, content: string) {
  const directory = join(home, '.claude/skills', folder);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'SKILL.md'), content);
}

async function tree(directory: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  async function visit(current: string) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) {
        const info = await stat(path);
        result[path] = `${info.mode}:${info.mtimeMs}:${createHash('sha256').update(await readFile(path)).digest('hex')}`;
      }
    }
  }
  await visit(directory);
  return result;
}

async function executable(home: string, output: string) {
  const binary = join(home, 'fixture-claude');
  await writeFile(binary, `#!/bin/sh\nif [ "$#" -ne 1 ] || [ "$1" != "--version" ]; then exit 7; fi\n${output}\n`, { mode: 0o755 });
  return binary;
}

test('AT-01/02: discovers only user-wide standalone skills, without changing files', async () => {
  const setup = await fixture();
  try {
    const original = '---\nname: My skill\ndescription: Read this unchanged\ncustom: opaque-value\n---\n\nOriginal body.\n';
    await skill(setup.home, 'review', original);
    await skill(setup.home, 'synced', 'Reserved');
    await skill(join(setup.home, 'project'), 'project-only', 'Project');
    const before = await tree(setup.home);
    const snapshot = await discover({ home: setup.home, mode: 'custom' });
    assert.equal(snapshot.detection, 'Config found but app not detected');
    assert.equal(snapshot.probe.state, 'not-run');
    assert.equal(snapshot.discovery, 'ready');
    assert.deepEqual(snapshot.skills.map(item => item.folder), ['review']);
    assert.equal(snapshot.skills[0].name, 'My skill');
    assert.equal(snapshot.skills[0].content, original);
    assert.equal(snapshot.skills[0].status, 'Not shared');
    assert.deepEqual(await tree(setup.home), before);
  } finally { await setup.cleanup(); }
});

test('AT-01/04: missing binary, missing folder and empty folder remain distinct', async () => {
  const setup = await fixture();
  try {
    const absent = await discover({ home: setup.home, mode: 'actual', runProbes: true, binaries: [join(setup.home, 'absent')] });
    assert.equal(absent.detection, 'Not found');
    assert.equal(absent.probe.state, 'missing');
    assert.equal(absent.discovery, 'missing');
    await mkdir(join(setup.home, '.claude/skills'), { recursive: true });
    const empty = await discover({ home: setup.home, mode: 'custom' });
    assert.equal(empty.discovery, 'empty');
    assert.equal(empty.skills.length, 0);
  } finally { await setup.cleanup(); }
});

test('AT-01/02: malformed metadata is reported, good rows remain and no text changes', async () => {
  const setup = await fixture();
  try {
    await skill(setup.home, 'bad', '---\nname: [unterminated\n---\nBody');
    await skill(setup.home, 'plain', 'Plain Markdown stays exactly as supplied.');
    const before = await tree(setup.home);
    const snapshot = await discover({ home: setup.home, mode: 'custom' });
    assert.equal(snapshot.skills.length, 1);
    assert.equal(snapshot.skills[0].name, 'plain');
    assert.match(snapshot.issues[0], /bad: Malformed YAML/);
    assert.deepEqual(await tree(setup.home), before);
  } finally { await setup.cleanup(); }
});

test('DET-02: a relative config root fails visibly and no default is substituted', async () => {
  const setup = await fixture();
  try {
    await skill(setup.home, 'default-must-not-appear', 'Default');
    const unknown = await discover({ home: setup.home, mode: 'actual', configOverride: 'relative-root' });
    assert.equal(unknown.discovery, 'failed');
    assert.equal(unknown.skills.length, 0);
    assert.match(unknown.issues[0], /No default substituted/);
  } finally { await setup.cleanup(); }
});

test('AT-01/DET-02: version probe is bounded and uses only --version', { skip: process.platform === 'win32' }, async () => {
  const setup = await fixture();
  try {
    const binary = await executable(setup.home, "printf '2.1.318 (Claude Code)\\n'");
    const before = await tree(setup.home);
    const snapshot = await discover({ home: setup.home, mode: 'actual', runProbes: true, binaries: [binary] });
    assert.equal(snapshot.detection, 'Installed');
    assert.equal(snapshot.probe.version, '2.1.318');
    assert.deepEqual(await tree(setup.home), before);
    await executable(setup.home, 'while :; do :; done');
    const started = Date.now();
    const hung = await probeVersion(binary, 80);
    assert.equal(hung.state, 'timeout');
    assert.ok(Date.now() - started < 1500);
  } finally { await setup.cleanup(); }
});

test('AT-01: permission restriction is not an empty skill list', { skip: lockSkip }, async () => {
  const setup = await fixture();
  const skillsRoot = join(setup.home, '.claude/skills');
  try {
    await mkdir(skillsRoot, { recursive: true });
    await withLock(skillsRoot, 'dir-unreadable', async () => {
      const snapshot = await discover({ home: setup.home, mode: 'custom' });
      assert.equal(snapshot.discovery, 'restricted');
      assert.equal(snapshot.skills.length, 0);
    });
  } finally { await setup.cleanup(); }
});

test('OWN-02: reading a linked skill leaves the link and target unchanged', async () => {
  const setup = await fixture();
  try {
    await skill(setup.home, 'original', 'User bytes');
    await symlink(join(setup.home, '.claude/skills/original'), join(setup.home, '.claude/skills/linked'));
    const snapshot = await discover({ home: setup.home, mode: 'custom' });
    assert.equal(snapshot.skills.length, 2);
    assert.ok(snapshot.skills.find(item => item.folder === 'linked')!.notes.some(note => note.includes('user link')));
    assert.ok((await lstat(join(setup.home, '.claude/skills/linked'))).isSymbolicLink());
    assert.equal(await readFile(join(setup.home, '.claude/skills/original/SKILL.md'), 'utf8'), 'User bytes');
  } finally { await setup.cleanup(); }
});

test('Finder-like PATH still yields bounded explicit candidates, never project paths', () => {
  const candidates = process.platform === 'win32'
    ? executableCandidates('/Users/fixture', '/usr/bin:/bin:relative-project-bin', 'claude', 'darwin').map(slashPath)
    : executableCandidates('/Users/fixture', '/usr/bin:/bin:relative-project-bin');
  assert.ok(candidates.includes('/Users/fixture/.local/bin/claude'));
  assert.ok(candidates.includes('/opt/homebrew/bin/claude'));
  assert.ok(candidates.length <= 40);
  assert.ok(candidates.every(candidate => candidate.startsWith('/')));
});

test('On this computer a tool is here only when its CLI or app is found: a folder left behind is not the tool', async () => {
  const setup = await fixture();
  try {
    await mkdir(join(setup.home, '.claude/skills'), { recursive: true });
    // Searched, and nothing found beside the folder: not installed, so no page offers it.
    const leftBehind = await discover({ home: setup.home, mode: 'actual', runProbes: true, binaries: [join(setup.home, 'absent')] });
    assert.equal(leftBehind.detection, 'Config found but app not detected');
    assert.equal(isPresent(leftBehind), false);
    // With its CLI found, it is here (on Windows, Node itself answers --version until step 3 adds .cmd probing).
    const binary = process.platform === 'win32' ? process.execPath : await executable(setup.home, "printf '2.1.318 (Claude Code)\\n'");
    const installed = await discover({ home: setup.home, mode: 'actual', runProbes: true, binaries: [binary] });
    assert.ok(isPresent(installed));
    // A chosen folder is never searched for tools: there the folder is all there is to go by.
    assert.ok(isPresent(await discover({ home: setup.home, mode: 'custom' })));
  } finally { await setup.cleanup(); }
});

test('The terminal’s PATH is read from the login shell, whatever its startup files print around it', { skip: process.platform === 'win32' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-shell-'));
  try {
    // A stand-in shell: a banner as a startup file might print, then the command it was given (-ilc), with nvm's folder on its PATH.
    const shell = join(dir, 'shell');
    await writeFile(shell, `#!/bin/sh\necho 'Welcome back'\nPATH="/Users/fixture/.nvm/versions/node/v24.9.0/bin:/usr/bin"\neval "$2"\necho\necho 'bye'\n`, { mode: 0o755 });
    assert.equal(await shellPath(shell), '/Users/fixture/.nvm/versions/node/v24.9.0/bin:/usr/bin');
    assert.ok(executableCandidates('/Users/fixture', (await shellPath(shell))!, 'codex').includes('/Users/fixture/.nvm/versions/node/v24.9.0/bin/codex'));
    // A shell that fails, hangs or isn't there gives nothing, and the app's own PATH is used alone.
    await writeFile(join(dir, 'broken'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    await writeFile(join(dir, 'hangs'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
    assert.deepEqual([await shellPath(join(dir, 'broken')), await shellPath(join(dir, 'hangs'), 200), await shellPath('')], [undefined, undefined, undefined]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('A Linux desktop has a system tray when its session bus has a StatusNotifierWatcher; no answer counts as none', { skip: process.platform === 'win32' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-bus-'));
  try {
    // Stand-ins for dbus-send that answer only the question asked, with the reply a KDE session's bus gave (KDE's panel holds the
    // name) and the one a GNOME session's gives without its AppIndicator extension.
    const asked = '--session --print-reply --dest=org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus.NameHasOwner string:org.kde.StatusNotifierWatcher';
    const bus = (owned: boolean) => `#!/bin/sh\n[ "$*" = '${asked}' ] || exit 1\necho 'method return time=1795096544.277007 sender=org.freedesktop.DBus -> destination=:1.5626 serial=4294967295 reply_serial=2'\necho '   boolean ${owned}'\n`;
    await writeFile(join(dir, 'kde'), bus(true), { mode: 0o755 });
    await writeFile(join(dir, 'gnome'), bus(false), { mode: 0o755 });
    // No session bus to ask, a bus that never answers, and no dbus-send at all: no tray, so closing the window quits.
    await writeFile(join(dir, 'no-bus'), `#!/bin/sh\necho 'Failed to open connection to "session" message bus' >&2\nexit 1\n`, { mode: 0o755 });
    await writeFile(join(dir, 'hangs'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
    const answers = await Promise.all([
      hasStatusNotifierWatcher(join(dir, 'kde')), hasStatusNotifierWatcher(join(dir, 'gnome')), hasStatusNotifierWatcher(join(dir, 'no-bus')),
      hasStatusNotifierWatcher(join(dir, 'hangs'), 200), hasStatusNotifierWatcher(join(dir, 'missing'))]);
    assert.deepEqual(answers, [true, false, false, false, false]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('A start at sign-in asks for the tray again, about once a second for about ten seconds, until the panel’s watcher is there', { skip: process.platform === 'win32' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-bus-'));
  try {
    // Stand-ins for dbus-send that note each ask: a panel whose watcher is on the bus from the second ask, and a desktop with none.
    const bus = async (name: string, from: number) => {
      const asks = join(dir, `${name}.asks`);
      await writeFile(join(dir, name), `#!/bin/sh\necho ask >> '${asks}'\n[ "$(wc -l < '${asks}')" -ge ${from} ] && echo '   boolean true' || echo '   boolean false'\n`, { mode: 0o755 });
      return { path: join(dir, name), asked: async () => (await readFile(asks, 'utf8').catch(() => '')).split('\n').filter(Boolean).length };
    };
    const late = await bus('late', 2), none = await bus('none', 99), once = await bus('once', 99);
    assert.deepEqual([TRAY_ASKS, TRAY_PAUSE_MS], [10, 1000]);
    // The watcher there from the second ask: a tray, found at that ask.
    assert.deepEqual([await trayWithin(TRAY_ASKS, 10, late.path), await late.asked()], [true, 2]);
    // Never there: no tray, after the limit's asks.
    assert.deepEqual([await trayWithin(TRAY_ASKS, 10, none.path), await none.asked()], [false, TRAY_ASKS]);
    // Any other start asks once.
    assert.deepEqual([await trayWithin(1, 10, once.path), await once.asked()], [false, 1]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('A tool is asked its version once while its binary is the same file, and again when it is replaced or the person refreshes', { skip: process.platform === 'win32' }, async () => {
  const setup = await fixture();
  try {
    const asked = join(setup.home, 'asked.log'), started = join(setup.home, 'started'), binary = join(setup.home, 'fixture-claude'), npmTime = new Date('1985-10-26T08:15:00Z');
    // Written as npm writes a CLI: a new file put in place, with npm's fixed time. Its first start answers no version.
    const install = async (version: string) => {
      await writeFile(`${binary}.new`, `#!/bin/sh\necho asked >> '${asked}'\n[ -f '${started}' ] && echo '${version} (Claude Code)' || { touch '${started}'; echo 'starting up'; }\n`, { mode: 0o755 });
      await utimes(`${binary}.new`, npmTime, npmTime);
      await rename(`${binary}.new`, binary);
    };
    const read = async () => (await discover({ home: setup.home, mode: 'actual', runProbes: true, binaries: [binary] })).probe;
    const timesAsked = async () => (await readFile(asked, 'utf8')).split('\n').filter(Boolean).length;
    await install('2.1.318');
    // The first start's answer is not kept: the next read asks again.
    assert.equal((await read()).state, 'malformed');
    assert.equal((await read()).version, '2.1.318');
    assert.equal((await read()).version, '2.1.318');
    assert.equal(await timesAsked(), 2, 'the third read of the home asks no more');
    // Updated: another file of the same size and time.
    await install('2.1.319');
    assert.equal((await read()).version, '2.1.319');
    assert.equal(await timesAsked(), 3);
    // Behind a version manager's shim the file stays the same: the person's Refresh asks again.
    forgetVersions();
    await read();
    assert.equal(await timesAsked(), 4);
  } finally { await setup.cleanup(); }
});

test('The runtime search keeps the CLI first, then app and absolute login folders, with Homebrew last', { skip: process.platform === 'win32' }, () => {
  const original = process.env.PATH;
  try {
    process.env.PATH = '/usr/bin:/bin';
    assert.equal(pathBeside('/tools/pi', '/usr/bin:relative::/nvm/bin:/tools'), '/tools:/usr/bin:/bin:/nvm/bin:/opt/homebrew/bin:/usr/local/bin');
    assert.equal(pathBeside('/tools/pi', ''), '/tools:/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin');
  } finally { if (original === undefined) delete process.env.PATH; else process.env.PATH = original; }
});

test('The Pi version probe can use an interpreter in a different login folder', { skip: process.platform === 'win32' }, async () => {
  const setup = await fixture();
  try {
    const binary = join(setup.home, 'pi'), runtime = join(setup.home, 'runtime');
    await mkdir(runtime);
    await writeFile(join(runtime, 'ck-test-node'), '#!/bin/sh\necho "pi 1.5.0"\n', { mode: 0o755 });
    await writeFile(binary, '#!/usr/bin/env ck-test-node\n', { mode: 0o755 });
    const snapshot = await discover({ home: setup.home, mode: 'actual', harness: 'pi-cli', runProbes: true, binaries: [binary], searchPath: runtime });
    assert.equal(snapshot.probe.version, '1.5.0');
  } finally { await setup.cleanup(); }
});

test('A version probe finds a script CLI’s interpreter beside it, even when the app was opened with a short PATH', { skip: process.platform === 'win32' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-probe-'));
  const path = process.env.PATH;
  try {
    // As npm installs Copilot CLI or Codex beside node: `#!/usr/bin/env node`, node in the same folder, not on PATH.
    await writeFile(join(dir, 'fakenode'), '#!/bin/sh\necho "tool 1.2.3"\n', { mode: 0o755 });
    await writeFile(join(dir, 'tool'), '#!/usr/bin/env fakenode\n', { mode: 0o755 });
    process.env.PATH = '/usr/bin:/bin';
    assert.equal((await probeVersion(join(dir, 'tool'))).version, '1.2.3');
  } finally { process.env.PATH = path; await rm(dir, { recursive: true, force: true }); }
});


/** A desktop app bundle with this version in its Info.plist, as macOS apps carry it. */
async function app(path: string, version: string) {
  await mkdir(join(path, 'Contents'), { recursive: true });
  await writeFile(join(path, 'Contents/Info.plist'), `<?xml version="1.0"?>\n<plist><dict>\n\t<key>CFBundleShortVersionString</key>\n\t<string>${version}</string>\n</dict></plist>\n`);
}

test('A desktop app with no CLI makes its tool present, with the app’s version and the version it carries, never as the CLI', { skip: process.platform === 'win32' }, async () => {
  const setup = await fixture();
  try {
    const apps = appCandidates(setup.home, 'claude');
    await app(join(setup.home, 'Applications/Claude.app'), '4.16336.0');
    // Claude desktop keeps each Code tab build in a folder named by its version; the newest is the one it runs.
    for (const build of ['2.1.317', '2.1.99', '2.1.321', 'not-a-version']) await mkdir(join(setup.home, 'Library/Application Support/Claude/claude-code', build), { recursive: true });
    const alone = await discover({ home: setup.home, mode: 'actual', runProbes: true, binaries: [join(setup.home, 'no-cli/claude')], apps });
    assert.equal(alone.detection, 'App only');
    assert.ok(isPresent(alone));
    assert.deepEqual(alone.app, { name: 'Claude desktop', version: '4.16336.0', carries: 'Code tab', carriedVersion: '2.1.321' });
    assert.equal(alone.probe.state, 'missing');
    // With the CLI too, each keeps its own version.
    const both = await discover({ home: setup.home, mode: 'actual', runProbes: true, binaries: [await executable(setup.home, "printf '2.1.318 (Claude Code)\\n'")], apps });
    assert.equal(both.detection, 'Installed');
    assert.equal(both.probe.version, '2.1.318');
    assert.equal(both.app?.carriedVersion, '2.1.321');
    // The GitHub Copilot app names its runtime's version in a file of its own.
    const copilot = join(setup.home, 'Applications/GitHub Copilot.app');
    await app(copilot, '1.1.35');
    await mkdir(join(copilot, 'Contents/Resources/copilot-sdk'), { recursive: true });
    await writeFile(join(copilot, 'Contents/Resources/copilot-sdk/cliVersion.d.ts'), 'export declare const COPILOT_CLI_VERSION = "1.0.102-0.unstable.r41779900948.gf482387";\n');
    const app2 = await discover({ home: setup.home, mode: 'actual', harness: 'copilot-cli', runProbes: true, binaries: [], apps: appCandidates(setup.home, 'copilot') });
    assert.deepEqual([app2.detection, app2.app?.version, app2.app?.carriedVersion], ['App only', '1.1.35', '1.0.102-0.unstable.r41779900948.gf482387']);
    // No app and no CLI: not found. (Only this home's folders: the computer running the test may have the real app.)
    assert.equal((await discover({ home: setup.home, mode: 'actual', harness: 'codex-cli', runProbes: true, binaries: [], apps: appCandidates(setup.home, 'codex').filter(candidate => candidate.app.startsWith(setup.home)) })).detection, 'Not found');
  } finally { await setup.cleanup(); }
});

test('The copy of the tool a desktop app carries is found where the app keeps it: the plugin route when there is no CLI', async () => {
  const setup = await fixture();
  try {
    const mine = (binary: string) => appCandidates(setup.home, binary).filter(candidate => candidate.app.startsWith(setup.home));
    const runnable = async (path: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, '#!/bin/sh\n', { mode: 0o755 }); };
    await app(join(setup.home, 'Applications/Claude.app'), '4.23118.1');
    const code = join(setup.home, 'Library/Application Support/Claude/claude-code');
    // The newest version folder holds no build yet (still downloading): the newest one that does is the copy.
    await mkdir(join(code, '2.1.322'), { recursive: true });
    await runnable(join(code, '2.1.321/e6736b2d954d/claude.app/Contents/MacOS/claude'));
    assert.deepEqual(await findApp(mine('claude')), { name: 'Claude desktop', version: '4.23118.1', carries: 'Code tab', carriedVersion: '2.1.321', binary: join(code, '2.1.321/e6736b2d954d/claude.app/Contents/MacOS/claude') });
    // The Copilot app's runtime is unpacked into the caches by the version the app names; until then it has no copy.
    const copilot = join(setup.home, 'Applications/GitHub Copilot.app');
    await app(copilot, '1.1.35');
    await mkdir(join(copilot, 'Contents/Resources/copilot-sdk'), { recursive: true });
    await writeFile(join(copilot, 'Contents/Resources/copilot-sdk/cliVersion.d.ts'), 'export declare const COPILOT_CLI_VERSION = "1.0.102-0.unstable.r41779900948.gf482387";\n');
    assert.equal((await findApp(mine('copilot')))?.binary, undefined);
    const runtime = join(setup.home, 'Library/Caches/github-copilot-sdk/cli/copilot-sdk-runtime-1.0.102-0.unstable.r41779900948.gf482387/copilot');
    await runnable(runtime);
    assert.equal((await findApp(mine('copilot')))?.binary, runtime);
  } finally { await setup.cleanup(); }
});

/** An Electron app's app.asar holding only a package.json with this version, in the archive's own layout. */
async function asar(path: string, version: string) {
  const body = Buffer.from(JSON.stringify({ name: 'app', version }));
  const header = Buffer.from(JSON.stringify({ files: { 'package.json': { size: body.length, offset: '0' } } }));
  const padded = Math.ceil(header.length / 4) * 4;
  const head = Buffer.alloc(16 + padded);
  [4, 8 + padded, 4 + padded, header.length].forEach((value, index) => head.writeUInt32LE(value, index * 4));
  header.copy(head, 16);
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, Buffer.concat([head, body]));
}

test('Desktop apps are found where Windows and Linux install them, with the copy of the tool only where its route was proved', { skip: process.platform === 'win32' }, async () => {
  const setup = await fixture();
  try {
    const system = join(setup.home, '.system');
    // A system folder (/usr/lib, Program Files) is stood in under the fixture; the layout inside it is the vendor's.
    const rebased = (candidates: ReturnType<typeof appCandidates>) => candidates.filter(candidate => !candidate.app.startsWith('/Applications')).map(candidate => (candidate.app.startsWith(setup.home) ? candidate : { ...candidate, app: join(system, candidate.app.replace(/^C:\\/, '')) }));
    const tool = async (path: string, output: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, `#!/bin/sh\n${output}\n`, { mode: 0o755 }); };
    const cliVersion = async (path: string, version: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, `export declare const COPILOT_CLI_VERSION = "${version}";\n`); };

    // Windows: MSIX packages are found through the app execution aliases they install, which link into the package folder.
    const packages = join(system, 'Program Files/WindowsApps');
    const alias = async (family: string, name: string, target: string) => { const folder = join(setup.home, 'AppData/Local/Microsoft/WindowsApps', family); await mkdir(folder, { recursive: true }); await symlink(target, join(folder, name)); };
    const claudePackage = join(packages, 'Claude_4.23118.1.0_x64__pzs8sxrjxfjjc');
    await asar(join(claudePackage, 'app/resources/app.asar'), '4.23118.1');
    await alias('Claude_pzs8sxrjxfjjc', 'claude-desktop.exe', join(claudePackage, 'app/Claude.exe'));
    const codeTab = join(setup.home, 'AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/claude-code');
    await tool(join(codeTab, '2.1.321/d020ce1b5d30/claude.exe'), 'echo 2.1.321');
    assert.deepEqual(await findApp(rebased(appCandidates(setup.home, 'claude', 'win32'))), { name: 'Claude desktop', version: '4.23118.1', carries: 'Code tab', carriedVersion: '2.1.321', binary: join(codeTab, '2.1.321/d020ce1b5d30/claude.exe') });
    const chatgptPackage = join(packages, 'OpenAI.Codex_26.1023.6621.0_x64__2p2nqsd0c76g0');
    await asar(join(chatgptPackage, 'app/resources/app.asar'), '26.1023.51421');
    await tool(join(chatgptPackage, 'app/resources/codex.exe'), 'echo codex-cli 0.165.0-alpha.1.2');
    await alias('OpenAI.Codex_2p2nqsd0c76g0', 'codex-core-command-runner.exe', join(chatgptPackage, 'app/resources/codex-command-runner.exe'));
    assert.deepEqual(await findApp(rebased(appCandidates(setup.home, 'codex', 'win32'))), { name: 'ChatGPT desktop', version: '26.1023.51421', carries: 'Codex', carriedVersion: '0.165.0-alpha.1.2', binary: join(chatgptPackage, 'app/resources/codex.exe') });
    // The Copilot app's setup program installs under Programs. Before the app has run there is no runtime: its version only.
    await cliVersion(join(setup.home, 'AppData/Local/Programs/GitHub Copilot/copilot-sdk/cliVersion.d.ts'), '1.0.106-8');
    assert.deepEqual(await findApp(rebased(appCandidates(setup.home, 'copilot', 'win32'))), { name: 'GitHub Copilot app', carries: 'Copilot runtime', carriedVersion: '1.0.106-8' });
    // Once it has run, its runtime is in a folder named by that version.
    const windowsRuntime = join(setup.home, 'AppData/Local/github-copilot-sdk/cli/1.0.106-8/copilot.exe');
    await tool(windowsRuntime, 'echo 1.0.106-8');
    assert.deepEqual(await findApp(rebased(appCandidates(setup.home, 'copilot', 'win32'))), { name: 'GitHub Copilot app', carries: 'Copilot runtime', carriedVersion: '1.0.106-8', binary: windowsRuntime });

    // Linux: the vendors' packages install under /usr/lib; ChatGPT's preview was also unpacked under ~/.local/opt.
    await asar(join(system, 'usr/lib/claude-desktop/resources/app.asar'), '4.23118.1');
    await tool(join(setup.home, '.config/Claude/claude-code/2.1.321/d020ce1b5d30/claude'), 'echo 2.1.321');
    assert.deepEqual(await findApp(rebased(appCandidates(setup.home, 'claude', 'linux'))), { name: 'Claude desktop', version: '4.23118.1', carries: 'Code tab', carriedVersion: '2.1.321' }, 'the Linux Code tab was never run: its version only');
    const opt = join(setup.home, '.local/opt/chatgpt');
    await asar(join(opt, 'resources/app.asar'), '26.901.51231');
    await tool(join(opt, 'resources/codex'), 'echo codex-cli 0.153.4');
    assert.deepEqual(await findApp(rebased(appCandidates(setup.home, 'codex', 'linux'))), { name: 'ChatGPT desktop', version: '26.901.51231', carries: 'Codex', carriedVersion: '0.153.4', binary: join(opt, 'resources/codex') });
    await cliVersion(join(system, 'usr/lib/GitHub Copilot/copilot-sdk/cliVersion.d.ts'), '1.0.106-8');
    const linuxRuntime = join(setup.home, '.cache/github-copilot-sdk/cli/1.0.106-8/copilot');
    await tool(linuxRuntime, 'echo 1.0.106-8');
    assert.deepEqual(await findApp(rebased(appCandidates(setup.home, 'copilot', 'linux'))), { name: 'GitHub Copilot app', carries: 'Copilot runtime', carriedVersion: '1.0.106-8', binary: linuxRuntime });
  } finally { await setup.cleanup(); }
});
