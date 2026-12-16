// Retest item 4: Mac Git / Xcode license diagnosis, simulated failure & acceptance retry without restart,
// plugintext backoff recovery (including in-flight race & ls-tree), readBlobs EPIPE, native CLI failures, and unaffected Git platforms.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { discover } from '../src/discovery.ts';
import { connectRepo, pullRepo, pushRepo, repoItemFile, repoView } from '../src/gitrepo.ts';
import { createMarketplaces } from '../src/marketplaces.ts';
import { lineMerge } from '../src/merge.ts';
import { addMarketplace as nativeAddMarketplace, gitFailure, gitSetupFailure, refusedBy, update as nativeUpdate, whyGitFailed, whyPushFailed } from '../src/plugins.ts';
import { pluginTextJob } from '../src/plugintext.ts';
import { addSource, checkSource, createSourceUndo, previewSource, removeSource, restoreSource } from '../src/sources.ts';
import type { ShareContext } from '../src/share.ts';
import type { HarnessId, PluginTextView, SourcePreview } from '../src/types.ts';

const noPosix = process.platform === 'win32';
const realGit = noPosix ? 'git' : execFileSync('which', ['git'], { encoding: 'utf8' }).trim();

const REAL_XCODE_LICENSE =
  "You have not agreed to the Xcode license agreements. Please run 'sudo xcodebuild -license' from within a Terminal window to review and agree to the Xcode and Apple SDKs license.";

const REAL_XCODE_LICENSE_ADMIN =
  'Agreeing to the Xcode/iOS license requires admin privileges, please run “sudo xcodebuild -license” and then retry this command.';

const REAL_XCODE_LICENSE_ROOT =
  'Agreeing to the Xcode/iOS license requires admin privileges, please re-run as root via sudo.';

const REAL_XCRUN_INVALID =
  'xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools), missing xcrun at: /Library/Developer/CommandLineTools/usr/bin/xcrun';

const REAL_XCRUN_MISSING_PATH =
  'xcrun: error: active developer path ("/Applications/Xcode.app/Contents/Developer") does not exist\nUse `sudo xcode-select --switch path/to/Xcode.app` to specify the Xcode that you wish to use for command line developer tools, or use `xcode-select --install` to install the standalone command line developer tools.';

const REAL_XCODE_SELECT_NONE =
  "xcode-select: note: no developer tools were found at '/Applications/Xcode.app', requesting install. Choose an option in the dialog to download the command line developer tools.";

const REAL_XCODE_SELECT_REQUIRES =
  "xcode-select: error: tool 'git' requires Xcode, but active developer directory '/Library/Developer/CommandLineTools' is a command line tools instance";

const put = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
};

const gitSync = (cwd: string, ...args: string[]) =>
  execFileSync(realGit, args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: noPosix ? 'NUL' : '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 't@example.test',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 't@example.test',
    },
  });

/** Runs `work` with HOME, GIT_CONFIG_GLOBAL and GIT_CONFIG_NOSYSTEM pinned to an isolated fixture gitconfig. */
async function withGitConfig<T>(home: string, configText: string, work: () => Promise<T>): Promise<T> {
  const cfg = join(home, '.gitconfig');
  await put(cfg, configText);
  const old = { HOME: process.env.HOME, GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
  process.env.HOME = home;
  process.env.GIT_CONFIG_GLOBAL = cfg;
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  try { return await work(); } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}

/**
 * Installs a fake `git` shim ahead of PATH that exits 69 with Apple's real Xcode license message while `marker` does not exist
 * (optionally matching only when `$*` matches `onlyWhenPattern`), and delegates to the real `git` once `marker` exists.
 */
async function withBlockedGit<T>(
  work: (ctl: { accept(): Promise<void>; block(): Promise<void>; shimDir: string; countFile: string; calls(): Promise<number> }) => Promise<T>,
  { stderrMessage = REAL_XCODE_LICENSE, onlyWhenPattern = '*' }: { stderrMessage?: string; onlyWhenPattern?: string } = {},
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'ck-git-shim-'));
  const marker = join(dir, 'accepted');
  const countFile = join(dir, 'calls');
  const shim = join(dir, 'git');
  const escapedMsg = stderrMessage.replace(/'/g, "'\\''");
  const script = `#!/bin/sh
printf '1\\n' >> '${countFile}'
case "$*" in
  ${onlyWhenPattern})
    if [ ! -f '${marker}' ]; then
      printf '%s\\n' '${escapedMsg}' >&2
      exit 69
    fi
    ;;
esac
exec '${realGit}' "$@"
`;
  await writeFile(shim, script);
  await chmod(shim, 0o755);
  const oldPath = process.env.PATH ?? '';
  process.env.PATH = `${dir}:${oldPath}`;
  try {
    return await work({
      accept: async () => { await writeFile(marker, 'ok\n'); },
      block: async () => { await rm(marker, { force: true }); },
      shimDir: dir,
      countFile,
      calls: async () => {
        const text = await readFile(countFile, 'utf8').catch(() => '');
        return text ? text.trim().split('\n').length : 0;
      },
    });
  } finally {
    process.env.PATH = oldPath;
    await rm(dir, { recursive: true, force: true });
  }
}

async function makeSkillRepo(dir: string): Promise<string> {
  await mkdir(dir, { recursive: true });
  gitSync(dir, 'init', '-q', '-b', 'main');
  await put(join(dir, 'skills/hello/SKILL.md'), '---\nname: hello\ndescription: Say hello.\n---\n# Hello\n');
  gitSync(dir, 'add', '.');
  gitSync(dir, 'commit', '-q', '-m', 'add skill');
  return gitSync(dir, 'rev-parse', 'HEAD').trim();
}

async function makeMarketplaceRepo(dir: string, plugins?: unknown[]): Promise<string> {
  await mkdir(dir, { recursive: true });
  gitSync(dir, 'init', '-q', '-b', 'main');
  const list = plugins ?? [{ name: 'kit', description: 'Team kit.', source: './plugins/kit' }];
  await put(join(dir, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team-tools', plugins: list }));
  await put(join(dir, 'plugins/kit/skills/hello/SKILL.md'), '---\nname: hello\ndescription: Hello skill.\n---\n# Hello\n');
  gitSync(dir, 'add', '.');
  gitSync(dir, 'commit', '-q', '-m', 'add marketplace');
  return gitSync(dir, 'rev-parse', 'HEAD').trim();
}

const until = async (ok: () => boolean, what: string) => {
  for (let i = 0; i < 400 && !ok(); i++) await new Promise(done => setTimeout(done, 25));
  assert.ok(ok(), `timed out waiting for ${what}`);
};

test('gitFailure and gitSetupFailure classify actual Apple Xcode license messages with concise, accurate Mac guidance', () => {
  for (const output of [REAL_XCODE_LICENSE, REAL_XCODE_LICENSE_ADMIN, REAL_XCODE_LICENSE_ROOT, "Please run 'sudo xcodebuild -license' to agree."]) {
    const res = gitFailure(69, output, 'source');
    assert.equal(res.state, 'xcode-license', `expected xcode-license for: ${output}`);
    assert.match(res.message, /Xcode license/i);
    assert.match(res.message, /Install Xcode if needed/i);
    assert.match(res.message, /sudo xcodebuild -license/);
    assert.match(res.message, /Full Xcode isn’t universally required/i);
    assert.match(res.message, /Command Line Tools/i);
    assert.match(res.message, /without restarting/i);
    assert.doesNotMatch(res.message, /xcode-select --switch/, 'inline license error must not advise system-wide tool-selection switch');
    assert.deepEqual(gitSetupFailure(69, output, 'source'), res);
  }
});

test('gitFailure and gitSetupFailure classify Apple developer-tools shim errors as xcode-tools', () => {
  for (const output of [REAL_XCRUN_INVALID, REAL_XCRUN_MISSING_PATH, REAL_XCODE_SELECT_NONE, REAL_XCODE_SELECT_REQUIRES]) {
    const res = gitFailure(1, output, 'marketplace');
    assert.equal(res.state, 'xcode-tools', `expected xcode-tools for: ${output}`);
    assert.match(res.message, /Command Line Tools/i);
    assert.match(res.message, /xcode-select --install/);
    assert.match(res.message, /install Xcode from the App Store if/i);
    assert.match(res.message, /full Xcode isn’t required/i);
    assert.match(res.message, /without restarting/i);
    assert.deepEqual(gitSetupFailure(1, output, 'marketplace'), res);
  }
  assert.equal(gitFailure('timeout', REAL_XCODE_SELECT_NONE).state, 'xcode-tools');
});

test('unaffected Git platforms, remote-prefixed lines, quoted repo names and exit 69 alone never trigger Xcode diagnosis', () => {
  // Repo URL or quoted repository name mentioning xcode-license or sudo xcodebuild -license must remain no-access.
  assert.equal(gitFailure(128, "fatal: repository 'https://github.com/acme/xcode-license.git/' not found").state, 'no-access');
  assert.equal(gitFailure(128, "fatal: repository 'sudo xcodebuild -license' not found").state, 'no-access');
  // Remote-prefixed lines must not trigger local Xcode diagnosis.
  assert.equal(gitFailure(128, `remote: ${REAL_XCODE_LICENSE}\nfatal: repository not found`).state, 'no-access');
  // Exit code 69 without Apple stderr must NOT be misclassified.
  assert.equal(gitFailure(69, 'fatal: custom server error').state, 'unclassified');
  // Standard Linux/Windows Git errors stay unchanged.
  assert.equal(gitFailure('missing', '').state, 'git-missing');
  assert.equal(gitFailure('timeout', '').state, 'network');
  assert.equal(gitFailure(128, 'Host key verification failed.').state, 'unknown-host');
  assert.equal(gitFailure(128, 'Enter passphrase for key').state, 'passphrase');
  assert.equal(gitFailure(128, 'Authentication failed for https://example.test/repo.git').state, 'sign-in');
  assert.equal(gitFailure(128, 'fatal: could not resolve host: github.com').state, 'network');
  // whyPushFailed checks Xcode setup before push refusal regexes even when output contains "denied".
  assert.match(whyPushFailed(69, `${REAL_XCODE_LICENSE}\npermission denied`), /sudo xcodebuild -license/);
  // Normal push refusal still explains read-only/protected branch.
  assert.match(whyPushFailed(1, 'remote: Permission to acme/repo.git denied to user.'), /read it, or the branch is protected/);
  // whyGitFailed delegates directly to gitFailure.
  assert.equal(whyGitFailed(69, REAL_XCODE_LICENSE), gitFailure(69, REAL_XCODE_LICENSE).message);
});

test('simulated Xcode-blocked git shim: Library source preview fails with retryable guidance and succeeds on retry after acceptance without restart', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-src-xcode-'));
  try {
    const repo = join(dir, 'repo');
    await makeSkillRepo(repo);
    const home = join(dir, 'home');
    await mkdir(join(home, '.claude/skills'), { recursive: true });
    const context: ShareContext = { home, mode: 'fixture', realHome: join(dir, 'real-home'), build: 'test', settingsPath: join(dir, 'settings.json'), read: async () => [] };
    const tools: HarnessId[] = ['claude-cli'];

    await withGitConfig(home, `[url "file://${repo}"]\n\tinsteadOf = https://github.com/team/hello.git\n`, () => withBlockedGit(async ctl => {
      const badLink = await previewSource(context, tools, 'not-a-link');
      assert.ok(!('token' in badLink));
      assert.equal(badLink.retryable, undefined);

      const blocked = await previewSource(context, tools, 'https://github.com/team/hello');
      assert.ok(!('token' in blocked), 'blocked preview should be refused');
      assert.equal(blocked.retryable, true);
      assert.match(blocked.refused, /sudo xcodebuild -license/);
      assert.match(blocked.refused, /Full Xcode isn’t universally required/i);

      await ctl.accept();
      const recovered = await previewSource(context, tools, 'https://github.com/team/hello') as Extract<SourcePreview, { token: string }>;
      assert.ok('token' in recovered, `expected preview recovery, got: ${JSON.stringify(recovered)}`);
      assert.equal(recovered.names.some(n => n.name === 'hello'), true);
    }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('simulated Xcode-blocked git shim: lineMerge returns couldNot (never conflict) and recovers on retry', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-merge-xcode-'));
  try {
    const base = join(dir, 'base.txt'), yours = join(dir, 'yours.txt'), theirs = join(dir, 'theirs.txt');
    await writeFile(base, 'a\nb\nc\n');
    await writeFile(yours, 'a-yours\nb\nc\n');
    await writeFile(theirs, 'a\nb\nc-theirs\n');
    await withBlockedGit(async ctl => {
      const failed = await lineMerge(yours, base, theirs);
      assert.equal(typeof failed, 'object', 'blocked git must not report a false merge conflict');
      assert.match((failed as { couldNot: string }).couldNot, /sudo xcodebuild -license/);

      await ctl.accept();
      const merged = await lineMerge(yours, base, theirs);
      assert.equal(merged, 'clean');
      assert.equal(await readFile(yours, 'utf8'), 'a-yours\nb\nc-theirs\n');
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('simulated Xcode-blocked git shim: connectRepo and readBlobs (cat-file --batch) diagnose Xcode license without invalid-branch or EPIPE crash', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-repo-xcode-'));
  try {
    const remote = join(dir, 'remote.git');
    const headCommit = await makeSkillRepo(remote);
    const home = join(dir, 'home');
    await mkdir(join(home, '.claude/skills'), { recursive: true });
    const context: ShareContext = { home, mode: 'fixture', realHome: join(dir, 'real-home'), build: 'test', settingsPath: join(dir, 'settings.json'), read: async () => [] };

    await withBlockedGit(async ctl => {
      const blocked = await connectRepo(context, remote, 'main');
      assert.match(blocked.stopped ?? '', /sudo xcodebuild -license/);
      assert.equal(blocked.field, undefined, 'must not blame branch field when git itself is blocked');
      assert.doesNotMatch(blocked.stopped ?? '', /isn’t a branch name git accepts/);

      await ctl.accept();
      const connected = await connectRepo(context, remote, 'main');
      assert.equal(connected.stopped, undefined, `expected connect recovery, got: ${connected.stopped}`);
      assert.equal(connected.view.connected, true);
    });

    // Block specifically `cat-file --batch` (leaving rev-parse, ls-tree, and cat-file -s working) to exercise readBlobs stderr + stdin EPIPE guard.
    await withBlockedGit(async ctl => {
      await assert.rejects(
        () => repoItemFile(context, headCommit, 'hello'),
        error => error instanceof Error && /sudo xcodebuild -license/.test(error.message),
        'readBlobs must propagate Xcode license guidance from cat-file --batch stderr',
      );
      await ctl.accept();
      const item = await repoItemFile(context, headCommit, 'hello');
      assert.ok(item && (item.text ?? '').includes('Say hello.'), 'repoItemFile recovers once cat-file is unblocked');
    }, { onlyWhenPattern: '*--batch*' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('native tool CLI failing with Apple Xcode license stderr reports guidance without poisoning refusals, including update', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-native-xcode-'));
  try {
    const home = join(dir, 'home'), dataDir = join(dir, 'data'), fakeCli = join(dir, 'claude');
    await mkdir(join(home, '.claude/plugins'), { recursive: true });
    // Emit BOTH "marketplace.json" and Apple's Xcode license message to prove transient setup blocks never poison refusals!
    await writeFile(fakeCli, `#!/bin/sh
if [ "$1" = "--version" ]; then echo "2.1.320 (Claude Code)"; exit 0; fi
printf 'marketplace.json read failed\\n%s\\n' '${REAL_XCODE_LICENSE.replace(/'/g, "'\\''")}' >&2
exit 69
`);
    await chmod(fakeCli, 0o755);
    const marketSource = join(dir, 'local-market');
    await put(join(marketSource, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'team', plugins: [{ name: 'kit', version: '2.0.0', source: './kit' }] }));
    await put(join(marketSource, 'kit/skills/s/SKILL.md'), '---\nname: s\ndescription: s\n---\n');
    const ctx = { home, dataDir, binaries: { 'claude-cli': fakeCli } };
    const catalog = { name: 'team', source: marketSource, kind: 'folder' as const, fetchedAt: new Date().toISOString(), plugins: [{ name: 'kit', version: '2.0.0', description: '' }] };

    const addRes = await nativeAddMarketplace(ctx, catalog, 'claude-cli');
    assert.equal(addRes.outcome, 'failed');
    assert.match(addRes.message, /sudo xcodebuild -license/);
    assert.equal(await refusedBy(ctx, 'claude-cli', marketSource), undefined, 'transient Xcode license block must not poison refusals');

    // Seed an installed 1.0.0 copy so ownUpdate runs `claude plugin update kit@team --scope user` and fails with Xcode license stderr.
    const installedPath = join(home, '.claude/plugins/cache/team/kit/1.0.0');
    await put(join(installedPath, 'skills/s/SKILL.md'), '---\nname: s\ndescription: s\n---\n');
    await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({
      version: 2,
      plugins: { 'kit@team': [{ scope: 'user', installPath: installedPath, version: '1.0.0' }] },
    }));
    const updRes = await nativeUpdate(ctx, catalog, 'kit', 'claude-cli');
    assert.equal(updRes.outcome, 'failed');
    assert.match(updRes.message, /sudo xcodebuild -license/, 'ownUpdate native failure must surface Xcode license guidance');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('simulated Xcode-blocked git shim: marketplaces add/view/forgetFailed/detail recover without restart', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-mkt-xcode-'));
  try {
    const remoteKit = join(dir, 'remote-kit.git');
    await makeSkillRepo(remoteKit);
    const mktRepo = join(dir, 'team-market.git');
    await makeMarketplaceRepo(mktRepo, [
      { name: 'kit', description: 'Team kit.', source: './plugins/kit' },
      { name: 'remote-kit', description: 'Remote kit.', source: { source: 'url', url: 'https://example.test/remote-kit.git' } },
    ]);
    const home = join(dir, 'home'), dataDir = join(dir, 'data');
    await mkdir(join(home, '.claude'), { recursive: true });

    const markets = createMarketplaces({
      home: () => ({ home, overrides: {}, actual: false }),
      read: async () => ({ tools: ['claude-cli'], snapshots: [] }),
      writeAccess: async () => ({ allowed: true, reason: '' }),
      dataDir,
      pickFolder: async () => undefined,
      openExternal: async () => undefined,
      log: () => undefined,
    });
    const repoUrl = `file://${mktRepo}`;

    await withGitConfig(home, `[url "file://${remoteKit}"]\n\tinsteadOf = https://example.test/remote-kit.git\n`, () => withBlockedGit(async ctl => {
      const bad = await markets.add('-bad');
      assert.ok(bad.problem);
      assert.equal(bad.retryable, undefined);

      const blockedAdd = await markets.add(repoUrl);
      assert.match(blockedAdd.problem ?? '', /sudo xcodebuild -license/);
      assert.equal(blockedAdd.retryable, true);

      await put(join(dataDir, 'marketplaces.json'), JSON.stringify([repoUrl]));
      const blockedView = await markets.view(false);
      assert.equal(blockedView.marketplaces.length, 1);
      assert.match(blockedView.marketplaces[0]!.problem ?? '', /sudo xcodebuild -license/);

      await ctl.accept();
      const cached = await markets.view(false);
      assert.match(cached.marketplaces[0]!.problem ?? '', /sudo xcodebuild -license/);

      markets.forgetFailed();
      const recovered = await markets.view(false);
      assert.equal(recovered.marketplaces[0]!.problem, undefined);
      assert.equal(recovered.marketplaces[0]!.plugins.some(p => p.name === 'remote-kit'), true);

      // Remote plugin detail blocked -> accept -> recovers immediately!
      await ctl.block();
      const blockedDetail = await markets.detail(repoUrl, 'remote-kit');
      assert.match(blockedDetail?.problem ?? '', /sudo xcodebuild -license/);
      await ctl.accept();
      const recoveredDetail = await markets.detail(repoUrl, 'remote-kit');
      assert.equal(recoveredDetail?.problem, undefined);
      assert.equal(recoveredDetail?.skills.some(s => s.name === 'hello'), true);
    }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('plugintext: Xcode license failure (including ls-tree and in-flight race) logs guidance and retries immediately during 10-minute wait', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-ptext-xcode-'));
  try {
    const srcRepo = join(dir, 'src-kit');
    const pin = await makeSkillRepo(srcRepo);
    const bareRepo = join(dir, 'kit.git');
    gitSync(dir, 'clone', '--bare', '-q', srcRepo, bareRepo);
    gitSync(bareRepo, 'config', 'uploadpack.allowFilter', 'true');
    gitSync(bareRepo, 'config', 'uploadpack.allowAnySHA1InWant', 'true');

    const marketDir = join(dir, 'market');
    await put(join(marketDir, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'remote-mkt',
      plugins: [{ name: 'kit', description: 'Remote kit.', source: { source: 'url', url: 'https://example.test/kit.git', sha: pin } }],
    }));

    const home = join(dir, 'home'), dataDir = join(dir, 'data');
    await mkdir(home, { recursive: true });

    await withGitConfig(home, `[url "file://${bareRepo}"]\n\tinsteadOf = https://example.test/kit.git\n`, async () => {
      await withBlockedGit(async ctl => {
        const logs: string[] = [], views: PluginTextView[] = [];
        let ends = 0;
        const listed = { sources: [marketDir], complete: true };
        const job = pluginTextJob({
          dataDir,
          on: () => true,
          listings: async () => listed,
          log: line => logs.push(line),
          changed: view => { views.push(view); if (!view.reading) ends++; },
        });

        try {
          job.restart();
          await until(() => ends >= 1, 'initial blocked run');
          assert.equal(job.texts().length, 0);
          assert.match(logs.join('\n'), /sudo xcodebuild -license/, 'log must include Xcode license guidance');
          assert.match(logs.join('\n'), /Tried again in 10 minutes\./);
          assert.doesNotMatch(logs.join('\n'), /Then try again\. Tried again/, 'no awkward duplicate try-again wording');
          assert.doesNotMatch(logs.join('\n'), /its folder is not in the repository/, 'no misleading generic error');

          await ctl.accept();
          const beforeRetry = ends;
          job.retry(true);
          await until(() => ends > beforeRetry && job.texts().length === 1, 'immediate retry during wait');
          assert.deepEqual(job.texts()[0]!.items.map(i => i.name), ['hello']);

          const endsAfterSuccess = ends;
          job.retry(true);
          await new Promise(done => setTimeout(done, 150));
          assert.equal(ends, endsAfterSuccess, 'retry(true) must not start a run when no repo is waiting');
        } finally {
          await job.stop();
        }
      });

      // Block specifically `ls-tree` (after ls-remote, init, fetch, and rev-parse succeed) to exercise listFolder's gitSetupFailure check directly!
      await withBlockedGit(async ctl => {
        const dataDirLs = join(dir, 'data-lstree');
        const logs: string[] = [];
        let ends = 0;
        const listed = { sources: [marketDir], complete: true };
        const job = pluginTextJob({
          dataDir: dataDirLs,
          on: () => true,
          listings: async () => listed,
          log: line => logs.push(line),
          changed: view => { if (!view.reading) ends++; },
        });
        try {
          job.restart();
          await until(() => ends >= 1, 'ls-tree blocked run');
          assert.match(logs.join('\n'), /sudo xcodebuild -license/, 'listFolder must report Xcode license instead of missing folder');
          assert.doesNotMatch(logs.join('\n'), /its folder is not in the repository/);
          await ctl.accept();
          const before = ends;
          job.retry();
          await until(() => ends > before && job.texts().length === 1, 'ls-tree retry recovery');
        } finally {
          await job.stop();
        }
      }, { onlyWhenPattern: '*ls-tree*' });

      // In-flight race after a prior fresh restart (waitGen > 0): trigger listed(listed, true) WHILE a blocked fetch is in flight;
      // the queued pass must NOT be dropped and superseded failure logs "Retrying now." instead of a 10-minute wait.
      const raceDir = await mkdtemp(join(tmpdir(), 'ck-ptext-race-'));
      const dataDir2 = join(raceDir, 'data');
      const gate = join(raceDir, 'gate');
      const started = join(raceDir, 'started');
      const accepted = join(raceDir, 'accepted');
      const shimDir = join(raceDir, 'bin');
      await mkdir(shimDir, { recursive: true });
      const shim = join(shimDir, 'git');
      await writeFile(shim, `#!/bin/sh
if [ ! -f '${accepted}' ]; then
  printf 'started\\n' > '${started}'
  while [ ! -f '${gate}' ]; do sleep 0.02; done
  printf '%s\\n' '${REAL_XCODE_LICENSE.replace(/'/g, "'\\''")}' >&2
  exit 69
fi
exec '${realGit}' "$@"
`);
      await chmod(shim, 0o755);
      const oldPath = process.env.PATH ?? '';
      process.env.PATH = `${shimDir}:${oldPath}`;
      try {
        const listed = { sources: [marketDir], complete: true };
        const raceLogs: string[] = [];
        let ends = 0;
        const job = pluginTextJob({
          dataDir: dataDir2,
          on: () => true,
          listings: async () => listed,
          log: line => raceLogs.push(line),
          changed: view => { if (!view.reading) ends++; },
        });
        try {
          job.restart(true);
          await until(() => { try { execFileSync('test', ['-f', started]); return true; } catch { return false; } }, 'blocked fetch to start');
          await writeFile(accepted, 'ok\n');
          job.listed(listed, true);
          await writeFile(gate, 'go\n');
          await until(() => ends >= 1 && job.texts().length === 1, 'queued pass to clear stale wait and succeed even when waitGen > 0');
          assert.deepEqual(job.texts()[0]!.items.map(i => i.name), ['hello']);
          assert.match(raceLogs.join('\n'), /Retrying now\./, 'superseded in-flight failure logs immediate retry rather than 10 minutes');
        } finally {
          await job.stop();
        }
      } finally {
        process.env.PATH = oldPath;
        await rm(raceDir, { recursive: true, force: true });
      }
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('simulated Xcode-blocked git shim: connected repoView/pullRepo/pushRepo keep comparison unavailable before and after base and recover without restart', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-repo-retry-xcode-'));
  const home = join(dir, 'home');
  await withGitConfig(home, '', async () => {
    const bare = join(dir, 'config.git'), author = join(dir, 'author');
    gitSync(dir, 'init', '--quiet', '--bare', '--initial-branch=main', bare);
    await mkdir(author, { recursive: true });
    gitSync(author, 'init', '-q', '-b', 'main');
    gitSync(author, 'remote', 'add', 'origin', bare);
    await put(join(author, 'skills/hello/SKILL.md'), '---\nname: hello\ndescription: Say hello.\n---\nBody v1.\n');
    gitSync(author, 'add', '-A');
    gitSync(author, 'commit', '-q', '-m', 'initial hello');
    gitSync(author, 'push', '-q', 'origin', 'HEAD:main');

    await mkdir(join(home, '.claude/skills'), { recursive: true });
    const tools: HarnessId[] = ['claude-cli'];
    const context: ShareContext = {
      home, mode: 'custom', realHome: join(dir, 'real-home'), build: 'test', settingsPath: join(dir, 'settings.json'),
      read: () => Promise.all(tools.map(harness => discover({ home, mode: 'custom', harness }))),
    };
    assert.equal((await connectRepo(context, bare, 'main')).stopped, undefined);

    // Before first Pull (no base): rev-parse blocked alone must report comparisonUnavailable, never an empty repo.
    await withBlockedGit(async () => {
      const view = await repoView(context, { check: true });
      assert.equal(view.connected, true);
      if (view.connected) {
        assert.equal(view.comparisonUnavailable, true);
        assert.match(view.problem ?? '', /sudo xcodebuild -license/);
        assert.equal(view.latest, undefined);
      }
    }, { onlyWhenPattern: '*rev-parse*' });

    await withBlockedGit(async ctl => {
      // Blocked before first Pull (no base yet): non-throwing, comparisonUnavailable, latest stays undefined (never empty/same).
      const blockedPull = await pullRepo(context);
      assert.match(blockedPull.stopped ?? '', /sudo xcodebuild -license/);
      assert.equal(blockedPull.view.connected, true);
      if (blockedPull.view.connected) {
        assert.equal(blockedPull.view.problem, blockedPull.stopped);
        assert.equal(blockedPull.view.comparisonUnavailable, true);
        assert.equal(blockedPull.view.base, undefined);
        assert.equal(blockedPull.view.latest, undefined);
      }

      // Accept license without restart: Try again (repoView check) and Pull succeed cleanly.
      await ctl.accept();
      const recovered = await repoView(context, { check: true });
      assert.equal(recovered.connected, true);
      if (recovered.connected) {
        assert.equal(recovered.problem, undefined);
        assert.equal(recovered.comparisonUnavailable, undefined);
        assert.equal(recovered.incoming.some(row => row.name === 'hello'), true);
      }
      const pulled = await pullRepo(context);
      assert.equal(pulled.stopped, undefined);
      assert.equal(pulled.pulled, 1);

      // Blocked again after a base exists: comparisonUnavailable keeps latest undefined instead of falsely reporting the same commit.
      await ctl.block();
      const blockedPush = await pushRepo(context);
      assert.match(blockedPush.stopped ?? '', /sudo xcodebuild -license/);
      assert.equal(blockedPush.view.connected, true);
      if (blockedPush.view.connected) {
        assert.equal(blockedPush.view.problem, blockedPush.stopped);
        assert.equal(blockedPush.view.comparisonUnavailable, true);
        assert.ok(blockedPush.view.base?.id);
        assert.equal(blockedPush.view.latest, undefined);
      }
      const blockedView = await repoView(context, { check: false });
      assert.equal(blockedView.connected, true);
      if (blockedView.connected) {
        assert.equal(blockedView.comparisonUnavailable, true);
        assert.equal(blockedView.latest, undefined);
      }

      await ctl.accept();
      const cleanAfter = await repoView(context, { check: true });
      assert.equal(cleanAfter.connected, true);
      if (cleanAfter.connected) {
        assert.equal(cleanAfter.problem, undefined);
        assert.equal(cleanAfter.comparisonUnavailable, undefined);
        assert.ok(cleanAfter.latest?.id);
      }
    });

    // Command-specific shims on the connected repo: rev-parse and ls-tree must surface exact GitSetupError (never branchGone/empty/wrapped).
    await withBlockedGit(async ctl => {
      const view = await repoView(context, { check: true });
      assert.equal(view.connected, true);
      if (view.connected) {
        assert.equal(view.comparisonUnavailable, true);
        assert.equal(view.branchGone, undefined, 'blocked rev-parse must not fabricate branchGone');
        assert.match(view.problem ?? '', /sudo xcodebuild -license/);
        assert.equal(view.latest, undefined);
      }
      const blockedPush = await pushRepo(context);
      assert.equal(blockedPush.view.connected, true);
      assert.match(blockedPush.stopped ?? '', /^Git on this Mac is blocked by the Xcode license/);
      assert.equal(blockedPush.view.connected ? blockedPush.view.problem : undefined, blockedPush.stopped);
      assert.equal(blockedPush.view.connected ? blockedPush.view.branchGone : undefined, undefined);
      await ctl.accept();
      const ok = await repoView(context, { check: true });
      assert.equal(ok.connected && !ok.problem && !ok.comparisonUnavailable, true);
    }, { onlyWhenPattern: '*rev-parse*' });

    // Push a new uncached commit so ls-tree must actually run on Pull/Push comparison (never wrapped as generic failure).
    await put(join(author, 'skills/hello/SKILL.md'), '---\nname: hello\ndescription: Say hello.\n---\nBody v2.\n');
    gitSync(author, 'add', '-A');
    gitSync(author, 'commit', '-q', '-m', 'update hello');
    gitSync(author, 'push', '-q', 'origin', 'HEAD:main');
    await withBlockedGit(async ctl => {
      const blockedPull = await pullRepo(context);
      assert.match(blockedPull.stopped ?? '', /^Git on this Mac is blocked by the Xcode license/);
      assert.doesNotMatch(blockedPull.stopped ?? '', /^Pull couldn’t finish:/);
      assert.equal(blockedPull.view.connected, true);
      if (blockedPull.view.connected) {
        assert.equal(blockedPull.view.problem, blockedPull.stopped);
        assert.equal(blockedPull.view.comparisonUnavailable, true);
      }
      const blockedPush = await pushRepo(context);
      assert.match(blockedPush.stopped ?? '', /^Git on this Mac is blocked by the Xcode license/);
      assert.doesNotMatch(blockedPush.stopped ?? '', /^Push couldn’t finish:/);
      assert.equal(blockedPush.view.connected ? blockedPush.view.problem : undefined, blockedPush.stopped);
      await ctl.accept();
      const ok = await repoView(context, { check: true });
      assert.equal(ok.connected && !ok.problem && !ok.comparisonUnavailable, true);
    }, { onlyWhenPattern: '*ls-tree*' });

    // Partway Pull failure (checkout blocked after comparison succeeds) preserves both Xcode diagnosis and partial-change guidance.
    await withBlockedGit(async ctl => {
      const midPull = await pullRepo(context);
      assert.match(midPull.stopped ?? '', /^Pull couldn’t finish: Git on this Mac is blocked by the Xcode license/);
      assert.match(midPull.stopped ?? '', /Anything it changed in your tools is in History\./);
      await ctl.accept();
      const recoveredPull = await pullRepo(context);
      assert.equal(recoveredPull.stopped, undefined);
      assert.equal(recoveredPull.pulled, 1);
    }, { onlyWhenPattern: '*checkout*' });

    // Ordinary missing ref still sets branchGone without comparisonUnavailable.
    gitSync(bare, 'update-ref', '-d', 'refs/heads/main');
    const gone = await repoView(context, { check: true });
    assert.equal(gone.connected, true);
    if (gone.connected) {
      assert.equal(gone.branchGone, true);
      assert.equal(gone.comparisonUnavailable, undefined);
      assert.equal(gone.problem, undefined);
    }
  }).finally(() => rm(dir, { recursive: true, force: true }));
});

test('simulated Xcode-blocked git shim: Library sources Sync (checkSource) and Remove Undo (restoreSource) recover on retry without restart', { skip: noPosix }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-src-sync-xcode-'));
  try {
    const repo = join(dir, 'repo');
    await makeSkillRepo(repo);
    const home = join(dir, 'home');
    await mkdir(join(home, '.claude/skills'), { recursive: true });
    const tools: HarnessId[] = ['claude-cli'];
    const context: ShareContext = {
      home, mode: 'custom', realHome: join(dir, 'real-home'), build: 'test', settingsPath: join(dir, 'settings.json'),
      read: () => Promise.all(tools.map(harness => discover({ home, mode: 'custom', harness }))),
    };
    const turn = async <T>(work: () => Promise<T>) => work();

    await withGitConfig(home, `[url "file://${repo}"]\n\tinsteadOf = https://github.com/team/hello.git\n`, async () => {
      const preview = await previewSource(context, tools, 'https://github.com/team/hello') as Extract<SourcePreview, { token: string }>;
      assert.ok('token' in preview);
      const added = await addSource(context, tools, preview.token);
      assert.equal(added.stopped, undefined);
      const sourceId = added.view!.sources[0]!.id;

      await put(join(repo, 'skills/hello/SKILL.md'), '---\nname: hello\ndescription: Say hello v2.\n---\n# Hello v2\n');
      gitSync(repo, 'add', '.');
      gitSync(repo, 'commit', '-q', '-m', 'update hello');
      const latestCommit = gitSync(repo, 'rev-parse', 'HEAD').trim();

      await withBlockedGit(async ctl => {
        const blockedCheck = await checkSource(context, async () => tools, sourceId, turn);
        assert.match(blockedCheck.stopped ?? '', /sudo xcodebuild -license/);
        assert.match(blockedCheck.view?.sources[0]?.problem ?? '', /sudo xcodebuild -license/);

        await ctl.accept();
        const recoveredCheck = await checkSource(context, async () => tools, sourceId, turn);
        assert.equal(recoveredCheck.stopped, undefined);
        assert.equal(recoveredCheck.view?.sources[0]?.problem, undefined);
        assert.equal(recoveredCheck.view?.sources[0]?.commit, latestCommit);

        const removed = await removeSource(context, tools, sourceId);
        assert.ok(removed.removed);
        const undo = createSourceUndo();
        const token = undo.remember(home, removed.removed);

        await ctl.block();
        const blockedRestore = await undo.restore(token, home, () => home,
          (entry, ok) => restoreSource(context, async () => tools, entry, turn, ok));
        assert.match(blockedRestore.stopped ?? '', /sudo xcodebuild -license/);
        assert.equal(blockedRestore.undoToken, token);

        await ctl.accept();
        const recoveredRestore = await undo.restore(token, home, () => home,
          (entry, ok) => restoreSource(context, async () => tools, entry, turn, ok));
        assert.equal(recoveredRestore.stopped, undefined);
        assert.equal(recoveredRestore.view?.sources.some(source => source.id === sourceId), true);
      });
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
