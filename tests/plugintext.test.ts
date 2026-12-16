// The plugin text (plugintext.ts) on made-up repositories served over Git's smart HTTP (scripts/git-http-fixture.mjs), reached as
// https://example.test/ through Git's own url.insteadOf, so the catalog's addresses are ones the app accepts. Each test reads
// as one worked example of the brief: what is fetched is what the reader finds in a whole copy; a repository that is gone, or a
// server that declines filtering, leaves the rest; a pin that moves, a marketplace removed or a home switched while a fetch
// runs keeps nothing of it; turning it off or quitting keeps what was saved, and the next run goes on from there.
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, request as forward, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { searchedParts } from '../src/catalogdetail.ts';
import { readCatalog, run, runGit } from '../src/plugins.ts';
import { sourceIssues, type SourceIssues } from '../src/sourceissues.ts';
import { formatByteLimit, logSuccessBatch, pluginTextJob, repoLabel, stepFailure, type PluginText } from '../src/plugintext.ts';
import type { PluginTextView } from '../src/types.ts';
import { withLock } from './fslock.ts';

const noPosix = process.platform === 'win32';
const put = async (path: string, text: string) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, text); };
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' }).trim();

/** A repository with these files (a value starting `->` is a link to that target), committed; its commit. */
async function commit(folder: string, files: Record<string, string>, message = 'files'): Promise<string> {
  await mkdir(folder, { recursive: true });
  if (!(await readFile(join(folder, '.git/HEAD')).catch(() => undefined))) git(folder, 'init', '-q', '-b', 'main');
  for (const [path, text] of Object.entries(files)) {
    await rm(join(folder, path), { force: true });
    if (text.startsWith('->')) { await mkdir(dirname(join(folder, path)), { recursive: true }); await symlink(text.slice(2), join(folder, path)); } else await put(join(folder, path), text);
  }
  git(folder, 'add', '-A'); git(folder, 'commit', '-qm', message);
  return git(folder, 'rev-parse', 'HEAD');
}

/** The plugin kept in another repository: a skill named unlike its plugin, one through a link inside it, one through a link out of it, agents six levels down, three servers (one in a file named without a suffix). */
const ALPHA = {
  'plugins/alpha/.claude-plugin/plugin.json': JSON.stringify({ name: 'alpha', mcpServers: ['./servers.json', './config/more-servers'] }),
  'plugins/alpha/skills/pdf-wrangler/SKILL.md': '---\nname: pdf-wrangler\ndescription: Turns PDFs into tidy text.\n---\nRead the PDF, then write it out as plain text.\n',
  'plugins/alpha/docs/shared.md': '---\nname: shared-notes\ndescription: Notes kept beside the skills.\n---\nShared body.\n',
  'plugins/alpha/skills/linked/SKILL.md': '->../../docs/shared.md',
  'plugins/alpha/skills/escape/SKILL.md': '->../../../../outside.md',
  'plugins/alpha/agents/reviewer.md': '---\nname: reviewer\ndescription: Reviews a change.\n---\nAgent body.\n',
  'plugins/alpha/agents/deep/er/digger.md': '---\ndescription: Digs deep.\n---\nDeep.\n',
  'plugins/alpha/.mcp.json': JSON.stringify({ mcpServers: { fetcher: { command: 'npx', args: ['fetch-server'] } } }),
  'plugins/alpha/servers.json': JSON.stringify({ lister: { url: 'https://example.invalid/mcp' } }),
  'plugins/alpha/config/more-servers': JSON.stringify({ helper: { command: 'helper-tool' } }),
  'outside.md': '---\nname: outside\ndescription: Not the plugin’s.\n---\n',
  // A plugin whose manifest is a link to a file beside it, naming its servers' file.
  'plugins/linked/.claude-plugin/plugin.json': '->../manifest.json',
  'plugins/linked/manifest.json': JSON.stringify({ name: 'linked', mcpServers: './servers.json' }),
  'plugins/linked/servers.json': JSON.stringify({ 'linked-server': { command: 'linked-tool' } }),
  // What a whole copy would bring: 300 kB that does not compress.
  'other/big.bin': randomBytes(150_000).toString('hex'),
};

/**
 * The world: a fixture server behind a proxy that can hold one repository's requests (`hold`) and counts each repository's
 * fetches; repositories tools.git (alpha, pinned), solo.git (quiet-hours, unpinned) and plain.git (served without filtering);
 * a marketplace folder listing them, an in-marketplace plugin, and one in a repository that is not there.
 */
async function world() {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-plugintext-')));
  const served = join(base, 'served');
  const pin = await commit(join(base, 'src/tools'), ALPHA);
  await commit(join(base, 'src/solo'), { 'skills/quiet-hours/SKILL.md': '---\nname: quiet-hours\ndescription: Holds notifications at night.\n---\nBody.\n' });
  await mkdir(served, { recursive: true });
  for (const name of ['tools', 'solo']) {
    git(base, 'clone', '-q', '--bare', join(base, 'src', name), join(served, `${name}.git`));
    git(join(served, `${name}.git`), 'config', 'uploadpack.allowFilter', 'true');
    git(join(served, `${name}.git`), 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  }
  git(base, 'clone', '-q', '--bare', join(base, 'src/tools'), join(served, 'plain.git'));
  const fixture = spawn(process.execPath, [join(import.meta.dirname, '../scripts/git-http-fixture.mjs'), served, '0']);
  const target = await new Promise<string>(done => { let out = ''; fixture.stdout!.on('data', chunk => { out += String(chunk); if (out.includes('\n')) done(out.split('\n')[0]!.trim()); }); });
  const proxy = holdingProxy(target);
  const port = await new Promise<number>(done => proxy.server.listen(0, '127.0.0.1', () => done((proxy.server.address() as { port: number }).port)));
  const gitconfig = join(base, 'gitconfig');
  await writeFile(gitconfig, `[url "http://127.0.0.1:${port}/"]\n\tinsteadOf = https://example.test/\n`);
  const saved = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = gitconfig;
  const market = join(base, 'market');
  const writeMarket = (alphaSha: string, extra: object[] = []) => put(join(market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', owner: { name: 't' }, plugins: [
    { name: 'inside', source: './plugins/inside' },
    { name: 'alpha', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/alpha', sha: alphaSha } },
    { name: 'solo', source: { source: 'url', url: 'https://example.test/solo.git' } },
    { name: 'gone', source: { source: 'url', url: 'https://example.test/missing.git' } },
    ...extra,
  ] }));
  await put(join(market, 'plugins/inside/skills/tidy-desk/SKILL.md'), '---\nname: tidy-desk\ndescription: Keeps a desk tidy.\n---\nBody.\n');
  await writeMarket(pin);
  /** Serves the repository in `src/<name>` as `<name>.git`, filtering. */
  const serve = (name: string) => { git(base, 'clone', '-q', '--bare', join(base, 'src', name), join(served, `${name}.git`)); git(join(served, `${name}.git`), 'config', 'uploadpack.allowFilter', 'true'); };
  return {
    base, market, pin, served, proxy, writeMarket, serve, gitconfig, dataDir: join(base, 'data'),
    async close() { proxy.server.close(); await stopped(fixture); process.env.GIT_CONFIG_GLOBAL = saved; await rm(base, { recursive: true, force: true }); },
  };
}

/**
 * Forwards to the fixture; requests for a repository named in `hold` (one, or several) wait until `release`; a repository in
 * `failNext` gets a 502 once, after letting that many of its requests through; `asked` counts requests and `sent` bytes, by repository.
 */
function holdingProxy(target: string) {
  const waiting: (() => void)[] = [];
  const state = {
    hold: '' as string | string[],
    failNext: new Map<string, number>(),
    intercept: undefined as ((repo: string, request: IncomingMessage, response: ServerResponse) => boolean) | undefined,
    asked: new Map<string, number>(),
    sent: new Map<string, number>(),
    waiting,
    server: undefined as unknown as Server,
    release() { state.hold = ''; waiting.splice(0).forEach(go => go()); },
  };
  state.server = createServer((request, response) => {
    const repo = /\/([\w-]+\.git)\//.exec(request.url ?? '')?.[1] ?? '';
    state.asked.set(repo, (state.asked.get(repo) ?? 0) + 1);
    if (state.intercept?.(repo, request, response)) return;
    const go = () => {
      const upstream = forward(`${target}${request.url}`, { method: request.method, headers: request.headers }, reply => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.on('data', chunk => state.sent.set(repo, (state.sent.get(repo) ?? 0) + chunk.length));
        reply.pipe(response);
      });
      // A request whose Git was stopped while it was held goes nowhere.
      upstream.on('error', () => response.destroy());
      request.pipe(upstream);
    };
    const through = state.failNext.get(repo);
    if (through !== undefined && state.asked.get(repo)! > through) { state.failNext.delete(repo); response.writeHead(502).end('gateway unavailable'); }
    else if (repo && [state.hold].flat().includes(repo)) waiting.push(go); else go();
  });
  return state;
}
function stopped(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null || server.signalCode !== null) return Promise.resolve();
  return new Promise(done => { server.once('exit', () => done()); server.kill(); });
}
/** The process groups of the git commands this test process has running now (each runs in a group of its own: plugins.ts run). */
function gitGroups(): Set<number> {
  const rows = execFileSync('ps', ['-eo', 'pid=,ppid=,pgid=,args='], { encoding: 'utf8' }).trim().split('\n').map(line => {
    const [pid, ppid, pgid, ...args] = line.trim().split(/\s+/);
    return { pid: Number(pid), ppid: Number(ppid), pgid: Number(pgid), args: args.join(' ') };
  });
  const ours = new Set([process.pid]);
  for (let grew = true; grew;) { grew = false; for (const row of rows) if (ours.has(row.ppid) && !ours.has(row.pid)) { ours.add(row.pid); grew = true; } }
  const own = rows.find(row => row.pid === process.pid)!.pgid;
  return new Set(rows.filter(row => ours.has(row.pid) && row.pgid !== own && /(^|\/)git[\s-]/.test(row.args)).map(row => row.pgid));
}
/** Whatever is still running in these process groups. */
const groupsLeft = (groups: Set<number>) => execFileSync('ps', ['-eo', 'pgid='], { encoding: 'utf8' }).split('\n').map(Number).filter(pgid => groups.has(pgid));
const until = async (ok: () => boolean, what: string) => { for (let tries = 0; tries < 600 && !ok(); tries++) await new Promise(done => setTimeout(done, 25)); assert.ok(ok(), `waited for ${what}`); };

/** A job over these sources (all read, unless `complete` says not), with what it said: each view and what was kept when it said it, each finished run, its log. */
function jobOver(dataDir: string, sources: () => string[] | undefined, now = Date.now, complete = () => true, issues?: () => SourceIssues) {
  const views: PluginTextView[] = [], keptThen: PluginText[][] = [], logs: string[] = [];
  let on = true, ends = 0;
  const listed = () => { const now = sources(); return now && { sources: now, complete: complete() }; };
  const job = pluginTextJob({ dataDir, issues, on: () => on, listings: async () => listed(), log: line => logs.push(line), now,
    changed: view => { views.push(view); keptThen.push(job.texts()); if (!view.reading) ends++; } });
  return {
    job, views, keptThen, logs, switch(value: boolean) { on = value; },
    /** The marketplaces listed again, as the Plugins page does: `fresh` as after a Refresh. */
    tell: (fresh = true) => job.listed(listed()!, fresh),
    /** Starts (or restarts) and waits for that run to end. */
    async run(start = () => job.restart()) { const before = ends; start(); await until(() => ends > before, 'the run to end'); },
    ended: () => ends,
    text: (plugin: string) => job.texts().find(entry => entry.plugin === plugin),
  };
}
const names = (entry: PluginText | undefined) => entry?.items.map(item => `${item.kind} ${item.name}`).sort();
const saved = async (dataDir: string) => (JSON.parse(await readFile(join(dataDir, 'plugin-text.json'), 'utf8')).plugins as PluginText[]).map(entry => entry.plugin).sort();
/** A second marketplace folder, for another home: one plugin kept in it. */
async function lampMarket(base: string) {
  const other = join(base, 'other-market');
  await put(join(other, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'other', plugins: [{ name: 'lamp', source: './lamp' }] }));
  await put(join(other, 'lamp/skills/night-light/SKILL.md'), '---\nname: night-light\ndescription: Dims.\n---\n');
  return other;
}

test('What is fetched for a plugin kept in another repository is what the reader finds in a whole copy of it; only text is kept, and nothing of Git', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    const alpha = kept.text('alpha')!;
    // The reader on a whole copy, rooted at the plugin's folder as the job's copy is.
    const whole = join(w.base, 'whole');
    git(w.base, 'clone', '-q', join(w.served, 'tools.git'), whole);
    const folder = join(whole, 'plugins/alpha'), read = await searchedParts(folder, {}, folder);
    assert.deepEqual(names(alpha), [...read.skills.map(part => `skill ${part.name}`), ...read.agents.map(part => `agent ${part.name}`), ...read.mcpServers.map(server => `mcp ${server.name}`)].sort());
    assert.deepEqual(names(alpha), ['agent digger', 'agent reviewer', 'mcp fetcher', 'mcp helper', 'mcp lister', 'skill pdf-wrangler', 'skill shared-notes'], 'a link out of the plugin’s folder is not followed; a server file the manifest names is read whatever its suffix');
    const skill = alpha.items.find(item => item.name === 'pdf-wrangler')!;
    assert.deepEqual(skill, { kind: 'skill', name: 'pdf-wrangler', description: 'Turns PDFs into tidy text.', start: ALPHA['plugins/alpha/skills/pdf-wrangler/SKILL.md'], path: 'skills/pdf-wrangler' });
    assert.deepEqual(alpha.items.find(item => item.name === 'lister'), { kind: 'mcp', name: 'lister', description: '', start: JSON.stringify({ url: 'https://example.invalid/mcp' }), runs: 'https://example.invalid/mcp' });
    assert.equal(alpha.commit, w.pin);
    assert.deepEqual(names(kept.text('inside')), ['skill tidy-desk'], 'a plugin kept in its marketplace comes from the catalog’s own read');
    assert.deepEqual(names(kept.text('solo')), ['skill quiet-hours'], 'an unpinned one is read at its tip');
    const lastView = kept.views.at(-1)!;
    assert.deepEqual({ read: lastView.read, of: lastView.of, elsewhere: lastView.elsewhere, reading: lastView.reading, on: lastView.on }, { read: 3, of: 4, elsewhere: 3, reading: false, on: true }, 'the repository that is not there is the one not read');
    assert.equal(lastView.failures?.length, 1);
    assert.equal(lastView.failures![0]!.sourceLabel, 'example.test/missing');
    assert.equal(lastView.failures![0]!.operation, 'Checking server capabilities');
    const file = JSON.parse(await readFile(join(w.dataDir, 'plugin-text.json'), 'utf8'));
    assert.equal(file.format, 1);
    assert.deepEqual(file.plugins.map((entry: PluginText) => entry.plugin).sort(), ['alpha', 'inside', 'solo']);
    assert.equal(await readdir(join(w.dataDir, 'text-fetch')).catch(() => 'none'), 'none', 'no copy of Git is left, nor its folder');
  } finally { await w.close(); }
});

test('A repository that is gone, or a server that declines a filtered fetch, leaves the others read and is said in the log; the declined one costs no download', { skip: noPosix }, async () => {
  const w = await world();
  try {
    await w.writeMarket(w.pin, [{ name: 'unfiltered', source: { source: 'url', url: 'https://example.test/plain.git', path: 'plugins/alpha' } },
      { name: 'absent', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/absent', sha: w.pin } }]);
    const kept = jobOver(w.dataDir, () => [w.market]);
    const began = Date.now();
    await kept.run();
    assert.deepEqual(kept.job.texts().map(entry => entry.plugin).sort(), ['alpha', 'inside', 'solo']);
    assert.match(kept.logs.join('\n'), /absent: its folder is not in the repository at that commit\./, 'a folder that is not there is a read that failed, not one with nothing in it');
    const lastView = kept.views.at(-1)!;
    assert.deepEqual({ read: lastView.read, of: lastView.of, elsewhere: lastView.elsewhere, reading: lastView.reading, on: lastView.on }, { read: 3, of: 6, elsewhere: 5, reading: false, on: true });
    assert.deepEqual(lastView.failures?.map(f => [f.sourceLabel, f.operation, f.plugins]), [
      ['example.test/missing', 'Checking server capabilities', ['gone']],
      ['example.test/plain', 'Checking server capabilities', ['unfiltered']],
      ['example.test/tools', 'Listing plugin files', ['absent']],
    ]);
    assert.match(kept.logs.join('\n'), /missing\.git at HEAD: No access, or no repository there.*Tried again in 10 minutes\./);
    assert.match(kept.logs.join('\n'), /plain\.git at HEAD: its server declines a filtered fetch, and a whole copy is never taken\./);
    assert.ok((w.proxy.sent.get('plain.git') ?? 0) < 20_000, `the declining server sent ${w.proxy.sent.get('plain.git')} bytes, not its 300 kB`);
    assert.ok(Date.now() - began < 20_000);
    // Run again at once: both wait their turn rather than being asked again.
    const asked = new Map(w.proxy.asked);
    await kept.run();
    assert.equal(w.proxy.asked.get('missing.git'), asked.get('missing.git'));
    assert.equal(w.proxy.asked.get('plain.git'), asked.get('plain.git'));
  } finally { await w.close(); }
});

test('A repository is fetched only once its server has said it filters: one that could not be asked is not fetched, and waits its turn', { skip: noPosix }, async () => {
  const w = await world();
  try {
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [{ name: 'unfiltered', source: { source: 'url', url: 'https://example.test/plain.git', path: 'plugins/alpha' } }] }));
    w.proxy.failNext.set('plain.git', 0);
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    assert.equal(w.proxy.asked.get('plain.git'), 1, 'one request in all: the question, answered 502');
    assert.match(kept.logs.join('\n'), /plain\.git at HEAD: .*Tried again in 10 minutes\./);
    const lastView = kept.views.at(-1)!;
    assert.deepEqual({ read: lastView.read, of: lastView.of, elsewhere: lastView.elsewhere, reading: lastView.reading, on: lastView.on }, { read: 0, of: 1, elsewhere: 1, reading: false, on: true });
    assert.equal(lastView.failures?.length, 1);
    assert.equal(lastView.failures![0]!.sourceLabel, 'example.test/plain');
  } finally { await w.close(); }
});

test('Dismissals track only an unchanged plugin read issue across retries, ref and home changes, restart and recovery', { skip: noPosix }, async () => {
  const w = await world();
  let job: ReturnType<typeof jobOver> | undefined;
  try {
    const clock = Date.now(), saved = new Map<string, string[]>();
    const open = (home: string) => sourceIssues(home, saved.get(home), async ids => { saved.set(home, ids); }, error => assert.fail(String(error)));
    let issues = open('a');
    const start = () => jobOver(w.dataDir, () => [w.market], () => clock, () => true, () => issues);
    const remote = (name: string, url: string, ref?: string) => ({ name, source: { source: 'url', url: `https://example.test/${url}.git`, ref } });
    const catalog = (ref?: string) => put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({
      name: 'market', plugins: [remote('gone', 'missing', ref), remote('other', 'offline')],
    }));
    await catalog('main');
    job = start();
    await job.run();
    const first = () => job!.job.view().failures!.find(f => f.plugins.includes('gone'))!;
    const original = first().issueId!, lines = [...job.logs];
    await issues.set(original, true);
    assert.deepEqual(job.logs, lines, 'dismissal does not emit or rewrite a log record');
    assert.deepEqual(job.job.view().failures?.map(f => [f.sourceLabel, !!f.dismissed]), [['example.test/missing', true], ['example.test/offline', false]]);
    await job.run(() => job!.job.retry());
    assert.equal(first().dismissed, true);
    assert.equal(first().retryAt, clock + 20 * 60_000);
    assert.ok(job.logs.some(line => line.includes('missing.git') && line.includes('retry_min=20')));
    assert.ok(job.logs.some(line => line.includes('[ck op=plugin-text status=summary read=0 of=2 failed=2]')));
    await job.job.stop();

    issues = open('a');
    job = start();
    await job.run();
    assert.equal(first().dismissed, true, 'the initial empty view is not recovery');
    issues = open('b');
    await job.run(() => job!.job.restart(true));
    assert.equal(first().dismissed, undefined);
    await assert.rejects(issues.set(original, true), /changed/);
    issues = open('a');
    await job.run(() => job!.job.restart(true));
    assert.equal(first().dismissed, true);
    await catalog();
    await job.run(() => job!.tell());
    assert.equal(first().dismissed, undefined);
    assert.notEqual(first().issueId, original);
    await issues.set(first().issueId!, true);
    w.proxy.failNext.set('missing.git', 0);
    await job.run(() => job!.tell());
    assert.equal(first().dismissed, undefined, 'a different diagnosis surfaces immediately');
    await job.run(() => job!.tell());
    assert.equal(first().dismissed, undefined, 'the prior diagnosis is now new');
    await issues.set(first().issueId!, true);
    await rename(join(w.base, 'src/solo'), join(w.base, 'src/missing'));
    w.serve('missing');
    await job.run(() => job!.job.retry());
    assert.equal(job.job.view().read, 1, job.logs.slice(-4).join('\n'));
    assert.equal(first(), undefined);
    assert.ok(job.logs.some(line => line.includes('status=recovered') && line.includes('missing.git')));
    assert.deepEqual(saved.get('a'), []);
  } finally { await job?.job.stop(); await w.close(); }
});

test('Refresh tries again at once a repository that could not be read, without forgetting how often it failed', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    assert.equal(kept.text('gone'), undefined);
    // Still gone at Refresh: asked again at once, and its wait doubles, as for any failure after the first.
    await kept.run(() => kept.tell());
    assert.match(kept.logs.filter(line => line.includes('missing.git')).at(-1)!, /Tried again in 20 minutes\./);
    // It comes back; within its wait, Refresh asks for it again.
    await rename(join(w.base, 'src/solo'), join(w.base, 'src/missing'));
    w.serve('missing');
    const asked = w.proxy.asked.get('missing.git')!;
    await kept.run(() => kept.tell());
    assert.ok(w.proxy.asked.get('missing.git')! > asked);
    assert.deepEqual(names(kept.text('gone')), ['skill quiet-hours']);
  } finally { await w.close(); }
});

test('A repository that keeps failing does not wake the job again before its wait is over', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let offset = 0;
    const kept = jobOver(w.dataDir, () => [w.market], () => Date.now() + offset);
    await kept.run();
    // A day later solo's check fails too (its server is gone): its read is a day old, but it waits ten minutes like any failure.
    await rename(join(w.served, 'solo.git'), join(w.served, 'solo-away.git'));
    offset = 25 * 60 * 60_000;
    await kept.run(() => kept.tell());
    assert.match(kept.logs.join('\n'), /solo\.git at HEAD: .*Tried again in 10 minutes\./);
    const ends = kept.ended();
    await new Promise(done => setTimeout(done, 3000));
    assert.equal(kept.ended(), ends, 'no run came by itself in the next three seconds');
    await kept.job.stop();
  } finally { await w.close(); }
});

test('What is outstanding follows the listing: a fetch not yet begun for a marketplace removed meanwhile is never made', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const many = join(w.base, 'many'), plugins: object[] = [];
    for (let n = 0; n < 9; n++) {
      const pin = await commit(join(w.base, 'src', `r${n}`), { [`skills/s${n}/SKILL.md`]: `---\nname: s${n}\ndescription: Skill ${n}.\n---\n` });
      w.serve(`r${n}`);
      plugins.push({ name: `p${n}`, source: { source: 'url', url: `https://example.test/r${n}.git`, sha: pin } });
    }
    await put(join(many, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'many', plugins }));
    let sources = [many];
    const kept = jobOver(w.dataDir, () => sources);
    w.proxy.hold = plugins.slice(0, 8).map((_, n) => `r${n}.git`);
    kept.job.restart();
    await until(() => w.proxy.waiting.length === 8, 'eight fetches held, the ninth waiting its turn');
    sources = [];
    kept.tell(false);
    const before = kept.ended();
    w.proxy.release();
    await until(() => kept.ended() > before, 'the run to end');
    assert.equal(w.proxy.asked.get('r8.git'), undefined, 'the ninth, not begun when its marketplace went, is never asked for');
    assert.deepEqual(kept.job.texts(), []);
  } finally { await w.close(); }
});

test('A home switched while the first home’s marketplaces are still being asked for never brings the first home’s back', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const other = await lampMarket(w.base);
    const answers: ((listed: { sources: string[]; complete: boolean }) => void)[] = [];
    let ends = 0;
    const job = pluginTextJob({ dataDir: w.dataDir, on: () => true, log: () => {}, listings: () => new Promise(done => answers.push(done)), changed: view => { if (!view.reading) ends++; } });
    job.restart();
    await until(() => answers.length === 1, 'the first home asked for');
    job.restart();
    answers[0]!({ sources: [w.market], complete: true });
    await until(() => answers.length === 2, 'the second home asked for');
    answers[1]!({ sources: [other], complete: true });
    await until(() => ends > 0 && job.texts().length > 0, 'the second home’s run');
    // Its run may still be saving: stopped (which waits for that) before anything is looked at or cleaned up.
    await job.stop();
    assert.deepEqual(job.texts().map(entry => entry.plugin), ['lamp']);
  } finally { await w.close(); }
});

test('A repository that could not be read is tried again by itself once its wait is over', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let offset = 0;
    const kept = jobOver(w.dataDir, () => [w.market], () => Date.now() + offset);
    w.proxy.hold = 'solo.git';
    kept.job.restart();
    await until(() => kept.logs.some(line => line.includes('missing.git')) && w.proxy.waiting.length > 0, 'the first failure, solo held');
    // Its ten minutes pass before the run ends: the next run comes by itself and asks again.
    offset = 11 * 60_000;
    w.proxy.release();
    await until(() => kept.logs.filter(line => line.includes('missing.git')).length === 2, 'the second try');
    assert.match(kept.logs.filter(line => line.includes('missing.git'))[1]!, /Tried again in 20 minutes\./, 'the wait doubles');
    await kept.job.stop();
  } finally { await w.close(); }
});

test('A pin that moves while its fetch runs keeps nothing of that fetch: the new pin is read next', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const moved = await commit(join(w.base, 'src/tools'), { 'plugins/alpha/skills/pdf-wrangler/SKILL.md': '---\nname: pdf-wrangler\ndescription: Turns PDFs into tidy Markdown.\n---\nNew.\n' }, 'moved');
    git(join(w.base, 'src/tools'), 'push', '-q', join(w.served, 'tools.git'), 'main');
    const kept = jobOver(w.dataDir, () => [w.market]);
    w.proxy.hold = 'tools.git';
    kept.job.restart();
    await until(() => w.proxy.waiting.length > 0, 'the fetch to be held');
    await w.writeMarket(moved);
    kept.tell();
    const before = kept.ended(), told = kept.keptThen.length;
    w.proxy.release();
    await until(() => kept.ended() > before, 'the run to end');
    const alpha = kept.text('alpha')!;
    assert.equal(alpha.commit, moved);
    assert.ok(kept.keptThen.slice(told).every(texts => texts.every(entry => entry.plugin !== 'alpha' || entry.commit === moved)), 'the old pin’s text was never kept, not even for a moment');
    assert.equal(alpha.items.find(item => item.name === 'pdf-wrangler')?.description, 'Turns PDFs into tidy Markdown.');
  } finally { await w.close(); }
});

test('Refresh during a pin change, then the marketplace’s last alias removed: the late fetch does not bring it back', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let sources = [w.market];
    const kept = jobOver(w.dataDir, () => sources);
    await kept.run();
    const moved = await commit(join(w.base, 'src/tools'), { 'plugins/alpha/agents/reviewer.md': '---\nname: reviewer\ndescription: Reviews twice.\n---\n' }, 'moved');
    git(join(w.base, 'src/tools'), 'push', '-q', join(w.served, 'tools.git'), 'main');
    w.proxy.hold = 'tools.git';
    await w.writeMarket(moved);
    kept.tell();
    await until(() => w.proxy.waiting.length > 0, 'the late fetch to be held');
    // Until the new pin is read, the text read at the old one is still given (for finding a skill, better than none); the count leaves it out.
    assert.equal(kept.text('alpha')?.commit, w.pin);
    const midView = kept.job.view();
    assert.deepEqual({ read: midView.read, of: midView.of, elsewhere: midView.elsewhere, reading: midView.reading, on: midView.on }, { read: 2, of: 4, elsewhere: 3, reading: true, on: true });
    assert.deepEqual(midView.failures?.map(f => f.sourceLabel), ['example.test/missing']);
    sources = [];
    kept.tell(false);
    const before = kept.ended(), told = kept.keptThen.length;
    w.proxy.release();
    await until(() => kept.ended() > before, 'the run to end');
    assert.deepEqual(kept.job.texts(), []);
    assert.ok(kept.keptThen.slice(told).every(texts => texts.every(entry => entry.commit !== moved)), 'the late fetch was never kept, not even for a moment');
    assert.deepEqual(JSON.parse(await readFile(join(w.dataDir, 'plugin-text.json'), 'utf8')).plugins, []);
  } finally { await w.close(); }
});

test('A home switched during a fetch keeps nothing of it for a marketplace the new home does not list', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const other = await lampMarket(w.base);
    let sources = [w.market];
    const kept = jobOver(w.dataDir, () => sources);
    w.proxy.hold = 'tools.git';
    kept.job.restart();
    await until(() => w.proxy.waiting.length > 0, 'the fetch to be held');
    sources = [other];
    kept.job.restart();
    w.proxy.release();
    await until(() => kept.text('lamp') !== undefined && !kept.job.view().reading, 'the new home’s run');
    assert.deepEqual(kept.job.texts().map(entry => entry.plugin), ['lamp']);
  } finally { await w.close(); }
});

test('Quit stops git and every helper it started, leaves no temporary repository, and saves what had finished; the next launch has it at once and fetches only what is left', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const first = jobOver(w.dataDir, () => [w.market]);
    w.proxy.hold = 'solo.git';
    first.job.restart();
    await until(() => first.text('alpha') !== undefined && w.proxy.waiting.length > 0, 'alpha read while solo is held');
    const held = gitGroups();
    assert.ok(held.size > 0, 'the held fetch’s git is running, in a group of its own');
    await first.job.stop();
    await until(() => groupsLeft(held).length === 0, 'nothing left of the held fetch’s group');
    assert.equal(await readdir(join(w.dataDir, 'text-fetch')).catch(() => 'none'), 'none', 'no temporary repository, nor its folder');
    assert.deepEqual(await saved(w.dataDir), ['alpha', 'inside'], 'what had finished was saved before it stopped');
    w.proxy.release();
    const asked = w.proxy.asked.get('tools.git');
    const next = jobOver(w.dataDir, () => [w.market]);
    await next.run();
    assert.deepEqual(next.job.texts().map(entry => entry.plugin).sort(), ['alpha', 'inside', 'solo']);
    assert.equal(w.proxy.asked.get('tools.git'), asked, 'alpha, saved before, is not fetched again');
  } finally { await w.close(); }
});

test('A git run that times out, or is cancelled, ends with every process it started; git ending with its input unread is no error here', { skip: noPosix }, async () => {
  const w = await world();
  try {
    w.proxy.hold = 'solo.git';
    const ask = (options = {}) => runGit(['ls-remote', '--', 'https://example.test/solo.git', 'HEAD'], 1500, options);
    const timing = ask();
    await until(() => w.proxy.waiting.length === 1, 'the first run held');
    const first = gitGroups();
    assert.equal((await timing).code, 'timeout');
    await until(() => groupsLeft(first).length === 0, 'nothing left of its group after a timeout');
    const cancel = new AbortController(), asking = ask({ signal: cancel.signal });
    await until(() => w.proxy.waiting.length === 2, 'the second run held');
    const second = gitGroups();
    cancel.abort();
    assert.equal((await asking).code, 'timeout', 'a cancelled run reads as one that timed out');
    await until(() => groupsLeft(second).length === 0, 'nothing left of its group after a cancel');
    w.proxy.release();
    assert.equal((await runGit(['--version'], 5000, { input: Buffer.alloc(16 * 1024 * 1024) })).code, 0);
  } finally { await w.close(); }
});

test('What was read is there whether the switch is on or off: matched to what is listed, with nothing fetched while it is off', { skip: noPosix }, async () => {
  const w = await world();
  try {
    await jobOver(w.dataDir, () => [w.market]).run();
    const asked = JSON.stringify([...w.proxy.asked]);
    let sources = [w.market];
    const off = jobOver(w.dataDir, () => sources);
    off.switch(false);
    await off.run();
    assert.deepEqual(off.job.texts().map(entry => entry.plugin).sort(), ['alpha', 'inside', 'solo'], 'a launch with it off has what was read');
    assert.deepEqual(off.job.view(), { read: 3, of: 4, elsewhere: 3, reading: false, on: false });
    sources = [await lampMarket(w.base)];
    await off.run();
    assert.deepEqual(off.job.texts().map(entry => entry.plugin), ['lamp'], 'another home, while off: the first home’s text goes');
    assert.equal(JSON.stringify([...w.proxy.asked]), asked, 'nothing was fetched while off');
  } finally { await w.close(); }
});

test('A listing that could not be read whole takes nothing away', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let sources = [w.market], complete = true;
    const kept = jobOver(w.dataDir, () => sources, Date.now, () => complete);
    await kept.run();
    // Central Knot's own list of added marketplaces (or a tool's) could not be read: this one seems not listed.
    sources = []; complete = false;
    await kept.run(() => kept.tell(false));
    assert.deepEqual(kept.job.texts().map(entry => entry.plugin).sort(), ['alpha', 'inside', 'solo']);
    complete = true;
    await kept.run(() => kept.tell(false));
    assert.deepEqual(kept.job.texts(), [], 'read whole, it is not listed: its plugins go');
  } finally { await w.close(); }
});

test('A marketplace whose catalog the Plugins page fetched first is read when the page lists it again', { skip: noPosix }, async () => {
  const w = await world();
  try {
    git(w.market, 'init', '-q', '-b', 'main'); git(w.market, 'add', '-A'); git(w.market, 'commit', '-qm', 'catalog');
    git(w.base, 'clone', '-q', '--bare', w.market, join(w.served, 'market.git'));
    const source = 'https://example.test/market.git';
    const kept = jobOver(w.dataDir, () => [source]);
    await kept.run();
    assert.deepEqual(kept.views.at(-1), { read: 0, of: 0, elsewhere: 0, reading: false, on: true }, 'no copy of its catalog yet');
    assert.equal((await readCatalog({ home: w.base, dataDir: w.dataDir, binaries: {} }, source)).problem, undefined, 'the page’s own read');
    await kept.run(() => kept.tell(false));
    const afterView = kept.views.at(-1)!;
    assert.deepEqual({ read: afterView.read, of: afterView.of, elsewhere: afterView.elsewhere, reading: afterView.reading, on: afterView.on }, { read: 3, of: 4, elsewhere: 3, reading: false, on: true });
    assert.deepEqual(afterView.failures?.map(f => f.sourceLabel), ['example.test/missing']);
  } finally { await w.close(); }
});

test('A save that failed is made at the next chance, quitting included', { skip: noPosix || (process.getuid?.() === 0 && 'as root a folder made read-only can still be written, so no save fails') }, async () => {
  const w = await world();
  try {
    const kept = jobOver(w.dataDir, () => [w.market]);
    w.proxy.hold = 'solo.git';
    kept.job.restart();
    await until(() => kept.text('alpha') !== undefined && w.proxy.waiting.length > 0, 'alpha read (its fetch made the data folder), solo held');
    await withLock(w.dataDir, 'dir-readonly', async () => {
      w.proxy.release();
      await until(() => kept.logs.some(line => line.includes('not saved')) && !kept.job.view().reading, 'the save refused');
    });
    // The next chance is quitting.
    await kept.job.stop();
    assert.deepEqual(await saved(w.dataDir), ['alpha', 'inside', 'solo']);
  } finally { await w.close(); }
});

test('Unchanged, nothing is fetched again; an unpinned repository is read again after a day', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let clock = Date.now();
    const kept = jobOver(w.dataDir, () => [w.market], () => clock);
    await kept.run();
    const asked = () => ({ tools: w.proxy.asked.get('tools.git') ?? 0, solo: w.proxy.asked.get('solo.git') ?? 0 });
    const first = asked(), soloAt = kept.text('solo')!.readAt;
    await kept.run(() => kept.tell());
    assert.deepEqual(asked(), first, 'within the day, a Refresh fetches nothing');
    clock += 25 * 60 * 60_000;
    await kept.run(() => kept.tell());
    const later = asked();
    assert.equal(later.tools, first.tools, 'a pinned repository is never looked at again while its pin holds');
    assert.ok(later.solo > first.solo, 'the unpinned one is read again');
    assert.notEqual(kept.text('solo')!.readAt, soloAt);
  } finally { await w.close(); }
});

test('A plugin its marketplace no longer lists goes, one kept in it follows its edits, and a catalog that cannot be read takes nothing away', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    const catalog = join(w.market, '.claude-plugin/marketplace.json'), listed = JSON.parse(await readFile(catalog, 'utf8'));
    await writeFile(catalog, JSON.stringify({ ...listed, plugins: listed.plugins.filter((plugin: { name: string }) => plugin.name !== 'solo') }));
    await put(join(w.market, 'plugins/inside/skills/tidy-desk/SKILL.md'), '---\nname: tidy-desk\ndescription: Keeps a desk very tidy.\n---\n');
    await kept.run(() => kept.tell());
    assert.deepEqual(kept.job.texts().map(entry => entry.plugin).sort(), ['alpha', 'inside']);
    assert.equal(kept.text('inside')!.items[0]!.description, 'Keeps a desk very tidy.');
    await writeFile(catalog, '{ broken');
    await kept.run(() => kept.tell());
    assert.deepEqual(kept.job.texts().map(entry => entry.plugin).sort(), ['alpha', 'inside'], 'a failed read proves no removal');
  } finally { await w.close(); }
});

test('Two spellings of one marketplace are one: each plugin is kept once', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const alias = join(w.base, 'alias');
    await symlink(w.market, alias);
    const kept = jobOver(w.dataDir, () => [w.market, alias]);
    await kept.run();
    assert.deepEqual(kept.job.texts().map(entry => entry.plugin).sort(), ['alpha', 'inside', 'solo']);
    const aliasView = kept.views.at(-1)!;
    assert.deepEqual({ read: aliasView.read, of: aliasView.of, elsewhere: aliasView.elsewhere, reading: aliasView.reading, on: aliasView.on }, { read: 3, of: 4, elsewhere: 3, reading: false, on: true });
    assert.deepEqual(aliasView.failures?.map(f => f.sourceLabel), ['example.test/missing']);
  } finally { await w.close(); }
});

test('A kept file of another format is thrown away with a line in the log and read again; an entry not of the kept shape (an item without its kind or text, a kind that only coerces to one, a date that is no date) is dropped and read again, the rest kept', { skip: noPosix }, async () => {
  const w = await world();
  try {
    await put(join(w.dataDir, 'plugin-text.json'), JSON.stringify({ format: 0, plugins: [] }));
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    assert.match(kept.logs.join('\n'), /plugin-text\.json was damaged or of another format; it is read again/);
    assert.deepEqual(await saved(w.dataDir), ['alpha', 'inside', 'solo']);
    // One entry's item loses its kind and its text (a hand edit, say).
    const file = JSON.parse(await readFile(join(w.dataDir, 'plugin-text.json'), 'utf8'));
    file.plugins.find((entry: PluginText) => entry.plugin === 'solo').items = [{ name: 'quiet-hours' }];
    await put(join(w.dataDir, 'plugin-text.json'), JSON.stringify(file));
    const asked = { tools: w.proxy.asked.get('tools.git'), solo: w.proxy.asked.get('solo.git')! };
    const next = jobOver(w.dataDir, () => [w.market]);
    await next.run();
    assert.equal(next.text('solo')!.items[0]!.kind, 'skill');
    assert.ok(w.proxy.asked.get('solo.git')! > asked.solo, 'the damaged entry is read again');
    assert.equal(w.proxy.asked.get('tools.git'), asked.tools, 'the others are kept as they were');
    // A kind that only coerces to one of the three, and a date that is no date, are not of the kept shape either.
    // (On the pinned plugin, which nothing else would read again.)
    for (const damage of [(entry: PluginText) => { (entry.items[0] as { kind: unknown }).kind = ['skill']; }, (entry: PluginText) => { entry.readAt = 'yesterday'; }]) {
      const now = JSON.parse(await readFile(join(w.dataDir, 'plugin-text.json'), 'utf8'));
      damage(now.plugins.find((entry: PluginText) => entry.plugin === 'alpha'));
      await put(join(w.dataDir, 'plugin-text.json'), JSON.stringify(now));
      const before = w.proxy.asked.get('tools.git')!, again = jobOver(w.dataDir, () => [w.market]);
      await again.run();
      assert.ok(w.proxy.asked.get('tools.git')! > before, 'read again');
      assert.ok(again.text('alpha')!.items.every(item => typeof item.kind === 'string') && !Number.isNaN(Date.parse(again.text('alpha')!.readAt)));
    }
  } finally { await w.close(); }
});

test('A server is taken to filter only when a probe that ended well received the capability itself: a non-filtering server whose default branch is named filter is not fetched from, nor a filtering one whose probe ended badly', { skip: noPosix }, async () => {
  const w = await world();
  try {
    // Served without filtering, its default branch named "filter"; asked with protocol v0, whose advertisement names the branch beside the capabilities.
    git(w.base, 'clone', '-q', '--bare', join(w.base, 'src/tools'), join(w.served, 'branchy.git'));
    git(join(w.served, 'branchy.git'), 'branch', '-m', 'main', 'filter');
    git(join(w.served, 'branchy.git'), 'symbolic-ref', 'HEAD', 'refs/heads/filter');
    await writeFile(w.gitconfig, `${await readFile(w.gitconfig, 'utf8')}[protocol]\n\tversion = 0\n`);
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [{ name: 'branchy', source: { source: 'url', url: 'https://example.test/branchy.git', path: 'plugins/alpha' } }] }));
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    assert.equal(w.proxy.asked.get('branchy.git'), 1, 'one request in all: the question');
    assert.match(kept.logs.join('\n'), /branchy\.git at HEAD: its server declines a filtered fetch/);
    // A server that filters, whose probe ends badly after it was told so (its list of refs answered 502): not fetched from either.
    await writeFile(w.gitconfig, (await readFile(w.gitconfig, 'utf8')).replace('[protocol]\n\tversion = 0\n', ''));
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [{ name: 'alpha', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/alpha', sha: w.pin } }] }));
    w.proxy.failNext.set('tools.git', 1);
    await kept.run(() => kept.tell());
    assert.equal(w.proxy.asked.get('tools.git'), 2, 'the probe’s two requests, the second answered 502, and nothing more');
    assert.equal(kept.text('alpha'), undefined);
  } finally { await w.close(); }
});

test('A plugin’s folder that is a file is a failed read; a manifest that is a link is read through it, and the servers it names are found', { skip: noPosix }, async () => {
  const w = await world();
  try {
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'linked', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/linked', sha: w.pin } },
      { name: 'a-file', source: { source: 'url', url: 'https://example.test/tools.git', path: 'outside.md', sha: w.pin } },
    ] }));
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    assert.deepEqual(names(kept.text('linked')), ['mcp linked-server']);
    assert.equal(kept.text('a-file'), undefined);
    assert.match(kept.logs.join('\n'), /a-file: its folder is not in the repository at that commit\./);
  } finally { await w.close(); }
});

test('A catalog that arrives while the listing is being read is not missed; a copy that will not read is not read again at every telling', { skip: noPosix }, async () => {
  const w = await world();
  try {
    // A marketplace with many plugins in it, slow to read, after one whose catalog has no copy here yet.
    const big = join(w.base, 'big'), plugins: object[] = [];
    for (let n = 0; n < 400; n++) { plugins.push({ name: `b${n}`, source: `./p${n}` }); await put(join(big, `p${n}/skills/s${n}/SKILL.md`), `---\nname: s${n}\ndescription: Skill ${n}.\n---\n`); }
    await put(join(big, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'big', plugins }));
    git(w.market, 'init', '-q', '-b', 'main'); git(w.market, 'add', '-A'); git(w.market, 'commit', '-qm', 'catalog');
    git(w.base, 'clone', '-q', '--bare', w.market, join(w.served, 'market.git'));
    const source = 'https://example.test/market.git', listed = { sources: [source, big], complete: true };
    // Its copy, made aside by the page's own read, is put in place while the job reads the big one.
    const aside = join(w.base, 'aside');
    assert.equal((await readCatalog({ home: w.base, dataDir: aside, binaries: {} }, source)).problem, undefined);
    let asked = 0, ends = 0, last: PluginTextView | undefined;
    const job = pluginTextJob({ dataDir: w.dataDir, on: () => true, log: () => {}, listings: async () => { asked++; return listed; }, changed: view => { last = view; if (!view.reading) ends++; } });
    job.restart();
    await until(() => asked === 1, 'the listing asked for');
    await new Promise(done => setTimeout(done, 30));
    await mkdir(join(w.dataDir, 'catalogs'), { recursive: true });
    const copy = (await readdir(join(aside, 'catalogs')))[0]!;
    await rename(join(aside, 'catalogs', copy), join(w.dataDir, 'catalogs', copy));
    const arrived = ends;
    job.listed(listed, false);
    await until(() => ends > arrived && last?.of === 404 && !job.view().reading, 'the arrived catalog’s 404 plugins');
    assert.equal(last!.of, 404, 'the four of the marketplace whose copy arrived are counted with the 400');
    // A copy that will not read: each telling of the same listing is not a new read.
    await writeFile(join(w.dataDir, 'catalogs', copy, '.claude-plugin/marketplace.json'), '{ broken');
    const broken = ends;
    job.listed(listed, true);
    await until(() => ends > broken && !job.view().reading, 'the broken copy’s run to end');
    assert.equal(last!.of, 400, 'the broken copy is unread');
    const runs = ends;
    job.listed(listed, false);
    // stop() pushes one final view itself; a run started by listed() would push its own end first, making runs + 2.
    await job.stop();
    assert.equal(ends, runs + 1, 'no new read for a copy that was there, unread, last time');
  } finally { await w.close(); }
});

test('A date far ahead (a clock set back) does not run the timer again and again', { skip: noPosix }, async () => {
  const w = await world();
  try {
    // Without the repository that is not there, solo's day (far ahead) is the first thing due.
    const catalog = join(w.market, '.claude-plugin/marketplace.json'), listed = JSON.parse(await readFile(catalog, 'utf8'));
    await writeFile(catalog, JSON.stringify({ ...listed, plugins: listed.plugins.filter((plugin: { name: string }) => plugin.name !== 'gone') }));
    await jobOver(w.dataDir, () => [w.market]).run();
    const file = JSON.parse(await readFile(join(w.dataDir, 'plugin-text.json'), 'utf8'));
    file.plugins.find((entry: PluginText) => entry.plugin === 'solo').readAt = '2100-01-01T00:00:00.000Z';
    await put(join(w.dataDir, 'plugin-text.json'), JSON.stringify(file));
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    const ends = kept.ended();
    await new Promise(done => setTimeout(done, 2000));
    assert.equal(kept.ended(), ends, 'no run came by itself in the next two seconds');
    await kept.job.stop();
  } finally { await w.close(); }
});

test('runGit keeps what came before its output limit, and a timeout of zero is no limit, as they were before it ran git in a group of its own', async () => {
  const cut = await runGit(['--version'], 5000, { maxBytes: 10 });
  assert.deepEqual([cut.code, cut.stdout.toString('utf8')], [1, 'git versio']);
  assert.match(cut.output, /^git versio\n\(output cut: more than .* MB\)$/);
  // A command that takes 300 ms (a git alias for sleep): with no limit it ends well.
  assert.equal((await runGit(['-c', 'alias.wait=!sleep 0.3', 'wait'], 0)).code, 0);
});

test('stepFailure inspects structured RunResult.reason before Git text matching and keeps exact-cap stream ambiguity honest', () => {
  const fourMb = 4 * 1024 * 1024, thirtyTwoMb = 32 * 1024 * 1024;
  // Proven stderr overflow with misleading fix-404 / access-denied text in output.
  const errOnly = stepFailure({
    code: 1, reason: 'overflow',
    output: 'refs/heads/fix-404\naccess denied\n(output cut: more than 4 MB)',
    stdout: Buffer.alloc(46), stderr: Buffer.alloc(fourMb),
  }, 'probe', fourMb, true);
  assert.equal(errOnly.cause, 'output-limit');
  assert.deepEqual(errOnly.truncated, { what: 'Git capability-check diagnostic output (stderr)', limitBytes: fourMb, stream: 'stderr' });
  assert.match(errOnly.reason, /Git capability-check diagnostic output \(stderr\) exceeded the 4 MB output limit and was cut\. Automatic retries will keep hitting this limit unless the command outputs less\./);
  assert.doesNotMatch(errOnly.reason, /no access|not found|repository.*(size|large|big)/i);

  // Proven stdout overflow on 32 MB command output, and stderr overflow on cat-file uses diagnostic label (not content).
  const outOnly = stepFailure({
    code: 1, reason: 'overflow',
    output: '404 not found\n(output cut: more than 32 MB)',
    stdout: Buffer.alloc(thirtyTwoMb), stderr: Buffer.alloc(0),
  }, 'read-files', thirtyTwoMb);
  assert.equal(outOnly.cause, 'output-limit');
  assert.deepEqual(outOnly.truncated, { what: 'Git plugin-file content output (stdout)', limitBytes: thirtyTwoMb, stream: 'stdout' });
  assert.match(outOnly.reason, /32 MB output limit/);

  const catErrOnly = stepFailure({
    code: 1, reason: 'overflow',
    output: '(output cut: more than 32 MB)',
    stdout: Buffer.alloc(128), stderr: Buffer.alloc(thirtyTwoMb),
  }, 'read-files', thirtyTwoMb);
  assert.equal(catErrOnly.cause, 'output-limit');
  assert.deepEqual(catErrOnly.truncated, { what: 'Git plugin-file read diagnostic output (stderr)', limitBytes: thirtyTwoMb, stream: 'stderr' });

  // Both streams at exact limitBytes: a stream of exactly limitBytes need not have been cut when the other overflowed,
  // so report "stdout or stderr" (stream: 'output') rather than falsely claiming both were cut.
  const ambiguous = stepFailure({
    code: 1, reason: 'overflow',
    output: 'refs/heads/fix-404\n(output cut: more than 4 MB)',
    stdout: Buffer.alloc(fourMb), stderr: Buffer.alloc(fourMb),
  }, 'probe', fourMb, true);
  assert.equal(ambiguous.cause, 'output-limit');
  assert.deepEqual(ambiguous.truncated, { what: 'Git capability-check output (stdout or stderr)', limitBytes: fourMb, stream: 'output' });
  assert.doesNotMatch(ambiguous.reason, /stdout and stderr/i);

  // Structured timeout: probe reports network reachability; post-probe steps report the 60-second step timeout honestly.
  const probeTimeout = stepFailure({ code: 'timeout', reason: 'timeout', output: 'fatal: 404 repository not found', stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) }, 'probe', fourMb, true);
  assert.equal(probeTimeout.cause, 'network');
  const treeTimeout = stepFailure({ code: 'timeout', reason: 'timeout', output: 'fatal: 404 repository not found', stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) }, 'tree', thirtyTwoMb);
  assert.equal(treeTimeout.cause, 'timeout');
  assert.equal(treeTimeout.reason, 'Git timed out after 60 seconds during this step.');
  assert.doesNotMatch(treeTimeout.reason, /Can’t reach the repository/i);

  // Structured missing git and spawn errors beat leaked output text too.
  assert.equal(stepFailure({ code: 'missing', reason: 'missing', output: 'fatal: 404 repository not found', stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) }, 'probe', fourMb, true).cause, 'git-missing');
  const spawnFail = stepFailure({ code: 1, reason: 'error', spawnError: 'spawn git EACCES', output: 'fatal: 404 repository not found', stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) }, 'setup', fourMb);
  assert.equal(spawnFail.cause, 'spawn-error');
  assert.equal(spawnFail.reason, 'spawn git EACCES');

  // Non-overflow probe error with stripPackets=true strips leaked packet lines containing 404 before gitFailure matching.
  const stripped = stepFailure({
    code: 128,
    output: '12:00:00 packet: git< 0123456789 refs/heads/fix-404\nfatal: unable to access \'https://example.test/r.git/\': The requested URL returned error: 502',
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
  }, 'probe', fourMb, true);
  assert.equal(stripped.cause, 'unclassified');
  assert.match(stripped.reason, /502/);
  assert.doesNotMatch(stripped.reason, /No access, or no repository there/i);

  // Bare and full-timestamp Git packet traces are stripped, while genuine non-trace diagnostics containing "packet:" are kept.
  const strippedActualTrace = stepFailure({
    code: 128,
    output: [
      'packet:    ls-remote< 0123456789 refs/heads/fix-404',
      '14:11:23.697800 pkt-line.c:85           packet:          git< 0123456789 refs/heads/access-denied',
      'fatal: unable to access \'https://example.test/r.git/\': The requested URL returned error: 502',
    ].join('\n'),
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
  }, 'probe', fourMb, true);
  assert.equal(strippedActualTrace.cause, 'unclassified');
  assert.match(strippedActualTrace.reason, /502/);
  assert.doesNotMatch(strippedActualTrace.reason, /No access, or no repository there/i);

  const keptDiagnostic = stepFailure({
    code: 128,
    output: 'packet:          git< version 2\nfatal: remote error: packet: access denied',
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
  }, 'probe', fourMb, true);
  assert.equal(keptDiagnostic.cause, 'no-access');
  assert.match(keptDiagnostic.reason, /No access, or no repository there/i);

  // Post-probe missing branch named fix-404 must report missing-ref, never "No access, or no repository there".
  const missingRef = stepFailure({
    code: 128,
    output: 'fatal: couldn\'t find remote ref fix-404',
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
  }, 'tree', thirtyTwoMb, { stripRef: 'fix-404' });
  assert.equal(missingRef.cause, 'missing-ref');
  assert.equal(missingRef.reason, 'The requested branch or tag was not found in the repository.');
  assert.doesNotMatch(missingRef.reason, /No access, or no repository there/i);

  // Post-probe unadvertised commit reports missing-commit, and arbitrary ref named fix-404 is stripped before gitFailure.
  const missingCommit = stepFailure({
    code: 128,
    output: 'error: Server does not allow request for unadvertised object deadbeef',
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
  }, 'tree', thirtyTwoMb, { stripRef: 'deadbeef' });
  assert.equal(missingCommit.cause, 'missing-commit');
  const strippedRef = stepFailure({
    code: 128,
    output: 'fatal: error fetching fix-404: The requested URL returned error: 502',
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
  }, 'tree', thirtyTwoMb, { stripRef: 'fix-404' });
  assert.equal(strippedRef.cause, 'unclassified');
  assert.doesNotMatch(strippedRef.reason, /No access, or no repository there/i);

  // macOS Xcode setup blockers flow through on exit and dialog-induced timeout, while structured overflow still wins first.
  const xcodeTimeout = stepFailure({
    code: 'timeout', reason: 'timeout',
    output: 'xcode-select: note: no developer tools were found, requesting install.',
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(0),
  }, 'probe', fourMb, true);
  assert.equal(xcodeTimeout.cause, 'xcode-tools');
  const xcodeOverflow = stepFailure({
    code: 1, reason: 'overflow',
    output: 'You have not agreed to the Xcode license agreements\n(output cut: more than 4 MB)',
    stdout: Buffer.alloc(0), stderr: Buffer.alloc(fourMb),
  }, 'probe', fourMb, true);
  assert.equal(xcodeOverflow.cause, 'output-limit');
});

test('logSuccessBatch formats single repos, compact batched repos=, mixed statuses, and the 20-to-21 chunk boundary', () => {
  const single: string[] = [];
  logSuccessBatch([{ status: 'ok', url: 'https://example.test/a.git', at: 'HEAD', read: 2, of: 2, plugins: ['p1', 'p2'] }], line => single.push(line));
  assert.equal(single.length, 1);
  assert.match(single[0]!, /\[ck op=plugin-text status=ok repo=https:\/\/example\.test\/a\.git ref=HEAD read=2 of=2 plugins=p1,p2\]$/);

  const mixed: string[] = [];
  logSuccessBatch([
    { status: 'ok', url: 'https://example.test/a.git', at: 'HEAD', read: 1, of: 1, plugins: ['p1'] },
    { status: 'ok', url: 'https://example.test/b.git', at: 'abc123', read: 2, of: 2, plugins: ['p2', 'p3'] },
    { status: 'recovered', url: 'https://example.test/c.git', at: 'HEAD', read: 1, of: 1, plugins: ['p4'] },
  ], line => mixed.push(line));
  assert.equal(mixed.length, 2);
  assert.match(mixed[0]!, /read 2 repositories \(3 plugins\)\. \[ck op=plugin-text status=ok repos=https:\/\/example\.test\/a\.git\|HEAD,https:\/\/example\.test\/b\.git\|abc123\]$/);
  assert.match(mixed[1]!, /recovered https:\/\/example\.test\/c\.git at HEAD: read 1 of 1 plugin\. \[ck op=plugin-text status=recovered repo=https:\/\/example\.test\/c\.git ref=HEAD read=1 of=1 plugins=p4\]$/);

  const twentyOne: string[] = [];
  const entries = Array.from({ length: 21 }, (_, i) => ({ status: 'recovered' as const, url: `https://example.test/r${i}.git`, at: 'HEAD', read: 1, of: 1, plugins: [`p${i}`] }));
  logSuccessBatch(entries, line => twentyOne.push(line));
  assert.equal(twentyOne.length, 2, '21 repos split into 20 + 1 chunk');
  assert.match(twentyOne[0]!, /recovered 20 repositories \(20 plugins\)\./);
  assert.match(twentyOne[1]!, /recovered 1 repository \(1 plugin\)\./);
});

test('Probe and command-output boundaries report exact truncated output without misclassifying leaked refs or inferring repository size', { skip: noPosix }, async () => {
  const w = await world();
  const pkt = (line: string) => `${(line.length + 4).toString(16).padStart(4, '0')}${line}`;
  try {
    const probeCap = 4096;
    const now0 = Date.UTC(2026, 11, 15, 16, 0, 0);

    // 1a. Genuine pre-capability packet-trace overflow (exceeds probeBytes before any fetch= capability line) with leaked fix-404 / access-denied text.
    w.proxy.intercept = (repo, request, response) => {
      if (repo === 'precap.git' && request.url?.includes('/info/refs')) {
        const body = [
          pkt('# service=git-upload-pack\n'), '0000',
          pkt('version 2\n'),
          ...Array.from({ length: 80 }, (_, i) => pkt(`x-cap-${i}=topic-fix-404-access-denied-${'x'.repeat(40)}\n`)),
          pkt('fetch=shallow filter\n'),
          '0000',
        ].join('');
        response.writeHead(200, { 'content-type': 'application/x-git-upload-pack-advertisement' }).end(body);
        return true;
      }
      if (repo === 'errflood.git' && request.url?.includes('/info/refs')) {
        const body = [pkt('# service=git-upload-pack\n'), '0000', pkt('version 2\n'), pkt('ls-refs=unborn\n'), pkt('fetch=shallow filter\n'), '0000'].join('');
        response.writeHead(200, { 'content-type': 'application/x-git-upload-pack-advertisement' }).end(body);
        return true;
      }
      if (repo === 'errflood.git' && request.url?.includes('/git-upload-pack')) {
        // Contains `packet: git< ` inside a remote error line so unanchored packet matching would wrongly drop it after capabilities.
        response.writeHead(200, { 'content-type': 'application/x-git-upload-pack-result' }).end(pkt(`ERR packet: git< ${'fix-404 access denied '.repeat(260)}\n`));
        return true;
      }
      if (repo === 'no-options.git') {
        const advert = request.url?.includes('/info/refs');
        const body = advert
          ? [pkt('# service=git-upload-pack\n'), '0000', pkt('version 2\n'), pkt('ls-refs\n'), pkt('fetch\n'), '0000'].join('')
          : '0000';
        response.writeHead(200, { 'content-type': advert ? 'application/x-git-upload-pack-advertisement' : 'application/x-git-upload-pack-result' }).end(body);
        return true;
      }
      if (repo === 'spoof.git' && request.url?.includes('/info/refs')) {
        const body = [pkt('# service=git-upload-pack\n'), '0000', pkt('version 2\n'), pkt('ls-refs=unborn\n'), '0000'].join('');
        response.writeHead(200, { 'content-type': 'application/x-git-upload-pack-advertisement' }).end(body);
        return true;
      }
      if (repo === 'spoof.git' && request.url?.includes('/git-upload-pack')) {
        response.writeHead(200, { 'content-type': 'application/x-git-upload-pack-result' }).end(pkt('ERR packet: git< fetch=filter\n'));
        return true;
      }
      return false;
    };

    // 1b. Genuine probe stdout overflow: real branches matching HEAD (`refs/heads/bNNN-fix-404/HEAD`) fill stdout past probeCap while stderr stays small.
    const headMatchPin = await commit(join(w.base, 'src/headmatch'), {
      'skills/fix-404/SKILL.md': '---\nname: fix-404\ndescription: Skill.\n---\nBody.\n',
    });
    w.serve('headmatch');
    await writeFile(join(w.served, 'headmatch.git/packed-refs'), `${headMatchPin} refs/heads/main\n` + Array.from({ length: 100 }, (_, i) => `${headMatchPin} refs/heads/b${String(i).padStart(3, '0')}-fix-404-access-denied/HEAD`).join('\n') + '\n');

    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'pre-cap', source: { source: 'url', url: 'https://example.test/precap.git' } },
      { name: 'err-flood', source: { source: 'url', url: 'https://example.test/errflood.git' } },
      { name: 'head-match', source: { source: 'url', url: 'https://example.test/headmatch.git', sha: headMatchPin } },
      { name: 'spoof-cap', source: { source: 'url', url: 'https://example.test/spoof.git' } },
      { name: 'no-options', source: { source: 'url', url: 'https://example.test/no-options.git' } },
    ] }));
    const overflowLogs: string[] = [];
    const overflowViews: PluginTextView[] = [];
    let overflowEnds = 0;
    const probeFailJob = pluginTextJob({
      dataDir: join(w.base, 'data-probe-over'), on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
      log: line => overflowLogs.push(line), now: () => now0, limits: { probeBytes: probeCap },
      changed: view => { overflowViews.push(view); if (!view.reading) overflowEnds++; },
    });
    probeFailJob.restart();
    await until(() => overflowEnds > 0, 'genuine probe overflow run');
    const probeFailView = overflowViews.at(-1)!;
    assert.equal(probeFailView.read, 0);
    assert.equal(probeFailView.failures?.length, 5);
    assert.match(probeFailView.failures!.find(f => f.sourceLabel === 'example.test/no-options')!.reason, /declines a filtered fetch/);
    assert.equal(w.proxy.asked.get('no-options.git'), 2, 'fetch without features does not authorize a download');
    const preCapFail = probeFailView.failures!.find(f => f.sourceLabel === 'example.test/precap')!;
    assert.equal(preCapFail.operation, 'Checking server capabilities');
    assert.deepEqual(preCapFail.plugins, ['pre-cap']);
    assert.deepEqual(preCapFail.truncated, { what: 'Git capability-check diagnostic output (stderr)', limitBytes: probeCap });
    assert.doesNotMatch(preCapFail.reason, /no access|not found|sign-in|repository.*(size|large|big)/i, 'pre-capability overflow with fix-404/access-denied never implies no access or repo size');
    assert.equal(preCapFail.retryAt, now0 + 10 * 60_000, 'retryAt matches exact 10-minute backoff');
    assert.ok(overflowLogs.some(line => line.includes('precap.git') && line.includes('cause=output-limit') && line.includes('step=probe') && line.includes('truncated=1') && line.includes('stream=stderr')), `expected structured precap overflow log: ${overflowLogs.join('\n')}`);

    const errFloodFail = probeFailView.failures!.find(f => f.sourceLabel === 'example.test/errflood')!;
    assert.equal(errFloodFail.operation, 'Checking server capabilities');
    assert.deepEqual(errFloodFail.truncated, { what: 'Git capability-check diagnostic output (stderr)', limitBytes: probeCap });
    assert.doesNotMatch(errFloodFail.reason, /no access|not found|sign-in|repository.*(size|large|big)/i, 'post-capability non-packet stderr overflow never implies no access or repo size');
    assert.ok(overflowLogs.some(line => line.includes('errflood.git') && line.includes('cause=output-limit') && line.includes('stream=stderr')));

    const headMatchFail = probeFailView.failures!.find(f => f.sourceLabel === 'example.test/headmatch')!;
    assert.equal(headMatchFail.operation, 'Checking server capabilities');
    assert.deepEqual(headMatchFail.truncated, { what: 'Git capability-check ref list (stdout)', limitBytes: probeCap });
    assert.doesNotMatch(headMatchFail.reason, /no access|not found|sign-in|repository.*(size|large|big)/i, 'probe stdout overflow never implies no access or repo size');
    assert.ok(overflowLogs.some(line => line.includes('headmatch.git') && line.includes('cause=output-limit') && line.includes('stream=stdout')));

    const spoofFail = probeFailView.failures!.find(f => f.sourceLabel === 'example.test/spoof')!;
    assert.equal(spoofFail.operation, 'Checking server capabilities');
    assert.equal(spoofFail.truncated, undefined);
    assert.equal(w.proxy.asked.get('spoof.git'), 2, 'spoofed remote error line never triggers a fetch');
    await probeFailJob.stop();
    w.proxy.intercept = undefined;

    // 2. Command-output boundary (cat-file / ls-tree) distinct from probeBytes: exact stdout bytes succeeds, 1 byte less fails with exact operation & never says folder missing or no access.
    const catPin = await commit(join(w.base, 'src/catbound'), {
      'skills/fix-404/SKILL.md': '---\nname: fix-404\ndescription: Boundary skill with 404 in text.\n---\n' + 'A'.repeat(3000) + '\n',
    });
    w.serve('catbound');
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'cat-bound', source: { source: 'url', url: 'https://example.test/catbound.git', sha: catPin } },
    ] }));
    const blobId = execFileSync('git', ['-C', join(w.base, 'src/catbound'), 'rev-parse', `${catPin}:skills/fix-404/SKILL.md`], { encoding: 'utf8' }).trim();
    const catExact = execFileSync('git', ['-C', join(w.base, 'src/catbound'), 'cat-file', '--batch'], { input: `${blobId}\n` }).length;
    // Exact boundary (readBytes === catExact) succeeds.
    let exactEnds = 0;
    const exactViews: PluginTextView[] = [];
    const exactJob = pluginTextJob({
      dataDir: join(w.base, 'data-cat-exact'), on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
      log: () => {}, limits: { readBytes: catExact },
      changed: view => { exactViews.push(view); if (!view.reading) exactEnds++; },
    });
    exactJob.restart();
    await until(() => exactEnds > 0, 'exact cat-file boundary');
    assert.equal(exactViews.at(-1)?.read, 1, 'exact readBytes boundary succeeds');
    await exactJob.stop();

    // One byte under exact boundary (readBytes === catExact - 1) fails with Reading plugin files and output-limit.
    let overEnds = 0;
    const overViews: PluginTextView[] = [];
    const overLogs: string[] = [];
    const overJob = pluginTextJob({
      dataDir: join(w.base, 'data-cat-over'), on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
      log: line => overLogs.push(line), now: () => now0, limits: { readBytes: catExact - 1 },
      changed: view => { overViews.push(view); if (!view.reading) overEnds++; },
    });
    overJob.restart();
    await until(() => overEnds > 0, '1-byte-over cat-file boundary');
    const ov = overViews.at(-1)!;
    assert.equal(ov.read, 0);
    assert.equal(ov.failures?.length, 1);
    assert.equal(ov.failures![0]!.operation, 'Reading plugin files');
    assert.deepEqual(ov.failures![0]!.truncated, { what: 'Git plugin-file content output (stdout)', limitBytes: catExact - 1 });
    assert.doesNotMatch(ov.failures![0]!.reason, /no access|not found|folder is not in the repository|repository.*(size|large|big)/i);
    assert.ok(overLogs.some(line => line.includes('cause=output-limit') && line.includes('step=read-files') && line.includes('stream=stdout')));
    await overJob.stop();

    // ls-tree overflow never falsely reports "its folder is not in the repository at that commit".
    const treeExact = execFileSync('git', ['-C', join(w.base, 'src/catbound'), 'ls-tree', '-r', '-z', catPin]).length;
    let treeEnds = 0;
    const treeViews: PluginTextView[] = [];
    const treeJob = pluginTextJob({
      dataDir: join(w.base, 'data-tree-over'), on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
      log: () => {}, now: () => now0, limits: { readBytes: treeExact - 1 },
      changed: view => { treeViews.push(view); if (!view.reading) treeEnds++; },
    });
    treeJob.restart();
    await until(() => treeEnds > 0, 'ls-tree overflow');
    const tv = treeViews.at(-1)!;
    assert.equal(tv.read, 0);
    assert.equal(tv.failures?.[0]?.operation, 'Listing plugin files');
    assert.deepEqual(tv.failures?.[0]?.truncated, { what: 'Git file-listing output (stdout)', limitBytes: treeExact - 1 });
    assert.doesNotMatch(tv.failures?.[0]?.reason ?? '', /folder is not in the repository|no access/i);
    await treeJob.stop();
  } finally { await w.close(); }
});

test('Ambiguous access/missing failure, partial progress across restart, manual retry, automatic retry and post-recovery counts', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    await w.writeMarket(w.pin, [
      { name: 'sumup-skills', source: { source: 'url', url: 'https://example.test/sumup-skills.git' } },
    ]);
    // Session 1: tools and solo temporarily return 502 while missing and sumup-skills return 404 -> only in-marketplace "inside" succeeds (1 of 5).
    w.proxy.failNext.set('tools.git', 0);
    w.proxy.failNext.set('solo.git', 0);
    const s1 = jobOver(w.dataDir, () => [w.market], () => clock);
    await s1.run();
    const v1 = s1.views.at(-1)!;
    assert.equal(v1.read, 1);
    assert.equal(v1.of, 5);
    assert.equal(v1.failures?.length, 4);
    const sumupFail = v1.failures!.find(f => f.sourceLabel === 'example.test/sumup-skills')!;
    assert.ok(sumupFail, 'sumup-skills failure reported');
    assert.equal(sumupFail.operation, 'Checking server capabilities');
    assert.match(sumupFail.reason, /No access, or no repository there: the server doesn’t say which/);
    assert.equal(sumupFail.retryAt, clock + 10 * 60_000);
    assert.ok(s1.logs.some(line => line.includes('[ck op=plugin-text status=summary read=1 of=5 failed=4]')));
    // Turning off clears retryAt so UI never claims an active schedule while off.
    s1.switch(false);
    await s1.job.stop();
    const offView = s1.job.view();
    assert.ok(offView.failures?.every(f => f.retryAt === undefined), 'no retryAt while off');

    // Session 2 (restart on same dataDir): tools & solo recover (observing partial progress while solo is held), missing & sumup-skills still fail -> 3 of 5.
    w.proxy.hold = 'solo.git';
    const s2 = jobOver(w.dataDir, () => [w.market], () => clock);
    s2.job.restart();
    await until(() => s2.text('alpha') !== undefined && w.proxy.waiting.length > 0, 'partial progress: alpha recovered while solo held');
    assert.equal(s2.job.view().reading, true);
    assert.equal(s2.job.view().read, 2, 'partial progress counts inside + recovered alpha');
    const beforeS2End = s2.ended();
    w.proxy.release();
    await until(() => s2.ended() > beforeS2End, 'restart run end');
    const v2 = s2.views.at(-1)!;
    assert.equal(v2.read, 3);
    assert.equal(v2.of, 5);
    assert.deepEqual(v2.failures?.map(f => f.sourceLabel).sort(), ['example.test/missing', 'example.test/sumup-skills']);
    assert.ok(s2.logs.some(line => line.includes('tools.git') && line.includes('status=ok')), 'cross-restart success logged per repo');
    assert.ok(s2.logs.some(line => line.includes('[ck op=plugin-text status=summary read=3 of=5 failed=2]')));

    // Manual retry() within the 10-minute wait: missing.git recovers while sumup-skills still fails (backoff doubles to 20 min).
    await commit(join(w.base, 'src/missing'), { 'skills/found-again/SKILL.md': '---\nname: found-again\ndescription: Recovered.\n---\n' });
    w.serve('missing');
    // Hold missing.git during retry so we also verify trying omits stale retryAt while a retry fetch is in flight.
    w.proxy.hold = 'missing.git';
    const beforeRetry = s2.ended();
    s2.job.retry();
    await until(() => w.proxy.waiting.length > 0, 'retry fetch held');
    const retryingView = s2.job.view();
    assert.equal(retryingView.reading, true);
    assert.equal(retryingView.failures?.find(f => f.sourceLabel === 'example.test/missing')?.retryAt, undefined, 'retryAt omitted while retrying');
    w.proxy.release();
    await until(() => s2.ended() > beforeRetry, 'manual retry run end');
    const v3 = s2.views.at(-1)!;
    assert.equal(v3.read, 4);
    assert.equal(v3.of, 5);
    assert.deepEqual(v3.failures?.map(f => f.sourceLabel), ['example.test/sumup-skills']);
    assert.equal(v3.failures![0]!.retryAt, clock + 20 * 60_000, 'second failure doubles backoff to 20 minutes');
    assert.ok(s2.logs.some(line => line.includes('missing.git') && line.includes('status=recovered')), 'same-session recovery logged');

    // Automatic timer retry once clock passes retryAt: sumup-skills recovers by itself -> 5 of 5, zero failures.
    await commit(join(w.base, 'src/sumup-skills'), { 'skills/payments/SKILL.md': '---\nname: payments\ndescription: Payments.\n---\n' });
    w.serve('sumup-skills');
    const beforeAuto = s2.ended();
    clock += 20 * 60_000 - 1000;
    // Start a clean non-fresh check (restart(false) preserves waits): sumup-skills waits 1s, then plan() fires automatically.
    s2.job.restart(false);
    await until(() => s2.ended() > beforeAuto, 'pre-timer check ends');
    assert.equal(s2.job.view().read, 4, 'still waiting 1s before automatic timer fires');
    clock += 2000;
    await until(() => s2.job.view().read === 5 && !s2.job.view().reading, 'automatic timer retry recovers sumup-skills');
    const v4 = s2.views.at(-1)!;
    assert.deepEqual(v4, { read: 5, of: 5, elsewhere: 4, reading: false, on: true });
    assert.equal(v4.failures, undefined);
    assert.equal(s2.job.texts().length, 5);
    assert.equal((await saved(w.dataDir)).length, 5);
    assert.ok(s2.logs.some(line => line.includes('sumup-skills.git') && line.includes('status=recovered')));
    assert.ok(s2.logs.some(line => line.includes('[ck op=plugin-text status=summary read=5 of=5 failed=0]')));
    // retry(true) is a no-op when nothing is waiting or running.
    const endsWhenClean = s2.ended();
    s2.job.retry(true);
    await new Promise(done => setTimeout(done, 80));
    assert.equal(s2.ended(), endsWhenClean, 'retry(true) does nothing once all reads recovered');
    await s2.job.stop();
  } finally { await w.close(); }
});

test('repoLabel and formatByteLimit format GitHub/custom repos and 4 MB vs 32 MB limits cleanly', () => {
  assert.equal(repoLabel('https://github.com/SAP/open-ux-tools.git'), 'SAP/open-ux-tools');
  assert.equal(repoLabel('https://github.com/sumup/sumup-skills.git'), 'sumup/sumup-skills');
  assert.equal(repoLabel('https://example.test/team/plugins.git'), 'example.test/team/plugins');
  assert.equal(formatByteLimit(4 * 1024 * 1024), '4 MB');
  assert.equal(formatByteLimit(32 * 1024 * 1024), '32 MB');
  assert.equal(formatByteLimit(16 * 1024), '16 KB');
  assert.equal(formatByteLimit(4095), '4095 bytes');
});

test('Partial recovery within one multi-plugin repository clears only succeeded plugins and logs partial=1', { skip: noPosix }, async () => {
  const w = await world();
  try {
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'alpha', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/alpha', sha: w.pin } },
      { name: 'absent', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/absent', sha: w.pin } },
    ] }));
    // Run 1: whole repo fails with 502 -> 1 grouped failure for both plugins.
    w.proxy.failNext.set('tools.git', 0);
    const kept = jobOver(w.dataDir, () => [w.market]);
    await kept.run();
    const v1 = kept.views.at(-1)!;
    assert.equal(v1.read, 0);
    assert.equal(v1.failures?.length, 1);
    assert.deepEqual(v1.failures![0]!.plugins, ['absent', 'alpha']);
    // Run 2 (retry): alpha succeeds, absent fails list-folder.
    const before = kept.ended();
    kept.job.retry();
    await until(() => kept.ended() > before, 'partial repo recovery');
    const v2 = kept.views.at(-1)!;
    assert.equal(v2.read, 1);
    assert.equal(v2.of, 2);
    assert.equal(v2.failures?.length, 1);
    assert.deepEqual(v2.failures![0]!.plugins, ['absent']);
    assert.equal(v2.failures![0]!.operation, 'Listing plugin files');
    assert.ok(kept.logs.some(line => line.includes('status=recovered') && line.includes('partial=1') && line.includes('read=1 of=2')));
    assert.ok(kept.logs.some(line => line.includes('status=failed') && line.includes('cause=missing-folder') && line.includes('plugin=absent')));
    // Removing the broken plugin clears both its failure and its repo wait, so retry(true) becomes a no-op.
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'alpha', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/alpha', sha: w.pin } },
    ] }));
    await kept.run(() => kept.tell(true));
    assert.deepEqual(kept.views.at(-1), { read: 1, of: 1, elsewhere: 1, reading: false, on: true });
    const endsAfterCleanup = kept.ended();
    kept.job.retry(true);
    await new Promise(done => setTimeout(done, 80));
    assert.equal(kept.ended(), endsAfterCleanup, 'removing the broken plugin pruned its wait so retry(true) is a no-op');
    await kept.job.stop();
  } finally { await w.close(); }
});

test('Home switch A->B->A, incomplete listing blips, and removed-plugin waits keep failures and backoff in sync', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const other = await lampMarket(w.base);
    let sources = [w.market], complete = true;
    const clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    const kept = jobOver(w.dataDir, () => sources, () => clock, () => complete);
    await kept.run();
    assert.equal(kept.job.view().read, 3);
    assert.deepEqual(kept.job.view().failures?.map(f => f.sourceLabel), ['example.test/missing']);
    const initialRetryAt = kept.job.view().failures![0]!.retryAt;
    assert.equal(initialRetryAt, clock + 10 * 60_000);

    // Incomplete listing blip: neither kept text, failures, nor waits are dropped.
    complete = false;
    sources = [];
    await kept.run(() => kept.tell(false));
    complete = true;
    sources = [w.market];
    const askedBeforeBlipReturn = w.proxy.asked.get('missing.git');
    await kept.run(() => kept.tell(false));
    assert.equal(w.proxy.asked.get('missing.git'), askedBeforeBlipReturn, 'wait preserved across incomplete listing');
    assert.equal(kept.job.view().read, 3);
    assert.deepEqual(kept.job.view().failures?.map(f => f.sourceLabel), ['example.test/missing']);
    assert.equal(kept.job.view().failures![0]!.retryAt, initialRetryAt, 'failure and retry time preserved after incomplete blip');

    // Home switch A -> B -> A within backoff window: switch to B clears A's kept text, failures and waits; return to A never silently hides unread failure.
    sources = [other];
    await kept.run();
    assert.equal(kept.job.view().read, 1);
    assert.equal(kept.job.view().failures, undefined);
    const endsOnB = kept.ended();
    kept.job.retry(true);
    await new Promise(done => setTimeout(done, 80));
    assert.equal(kept.ended(), endsOnB, 'waits from home A were pruned on switch to home B');
    sources = [w.market];
    await kept.run();
    assert.equal(kept.job.view().read, 3);
    assert.equal(kept.job.view().of, 4);
    assert.deepEqual(kept.job.view().failures?.map(f => f.sourceLabel), ['example.test/missing']);
    assert.equal(kept.job.view().failures![0]!.retryAt, clock + 10 * 60_000, 'returning to home A starts fresh 10-minute backoff with full failure UI');
    // Home switch A -> B (with an unrelated unreadable catalog in B) -> A: complete listing in B still prunes A's waits so return to A probes fresh.
    const brokenMarket = join(w.base, 'broken-market');
    await put(join(brokenMarket, '.claude-plugin/marketplace.json'), '{ broken');
    sources = [brokenMarket];
    await kept.run();
    assert.equal(kept.job.view().failures, undefined);
    const endsOnBrokenB = kept.ended();
    kept.job.retry(true);
    await new Promise(done => setTimeout(done, 80));
    assert.equal(kept.ended(), endsOnBrokenB, 'home A waits pruned even when home B has an unrelated unreadable catalog');
    const askedBeforeBrokenReturn = w.proxy.asked.get('missing.git')!;
    sources = [w.market];
    await kept.run();
    assert.ok(w.proxy.asked.get('missing.git')! > askedBeforeBrokenReturn, 'returning from home B probes missing.git fresh');
    assert.equal(kept.job.view().failures?.[0]?.retryAt, clock + 10 * 60_000, 'fresh 10-minute backoff after returning from home B');
    await kept.job.stop();
  } finally { await w.close(); }
});

test('A working sibling in the same repository preserves another plugin’s backoff wait and logs status=ok, not recovered', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'absent', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/absent', sha: w.pin } },
    ] }));
    let sources = [w.market];
    const kept = jobOver(w.dataDir, () => sources, () => clock);
    await kept.run();
    assert.equal(kept.job.view().failures?.[0]?.retryAt, clock + 10 * 60_000);
    // Manual retry doubles absent's backoff to 20 minutes.
    const beforeDouble = kept.ended();
    kept.job.retry();
    await until(() => kept.ended() > beforeDouble, 'absent doubles backoff');
    assert.equal(kept.job.view().failures?.[0]?.retryAt, clock + 20 * 60_000);

    // Non-fresh listing adds a marketplace with working sibling alpha in the same repo/pin.
    const siblingMarket = join(w.base, 'sibling-market');
    await put(join(siblingMarket, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'sibling', plugins: [
      { name: 'alpha', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/alpha', sha: w.pin } },
    ] }));
    sources = [w.market, siblingMarket];
    const logsBeforeSibling = kept.logs.length;
    await kept.run(() => kept.tell(false));
    assert.equal(kept.job.view().read, 1);
    assert.equal(kept.job.view().of, 2);
    assert.equal(kept.job.view().failures?.length, 1);
    assert.deepEqual(kept.job.view().failures![0]!.plugins, ['absent']);
    assert.equal(kept.job.view().failures![0]!.retryAt, clock + 20 * 60_000, 'alpha’s success preserves absent’s 20-minute backoff wait');
    const siblingLogs = kept.logs.slice(logsBeforeSibling);
    assert.ok(siblingLogs.some(line => line.includes('status=ok') && line.includes('plugins=alpha')), `expected status=ok for new sibling alpha: ${siblingLogs.join('\n')}`);
    assert.ok(!siblingLogs.some(line => line.includes('status=recovered')), `new sibling alpha must not log status=recovered: ${siblingLogs.join('\n')}`);
    await kept.job.stop();
  } finally { await w.close(); }
});

test('retry(true) during an active run and retry() arriving while keep() awaits a replacement listing do not lose the queued retry', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    // Make a big second marketplace so listed() takes a few milliseconds to parse while keep() awaits listing().
    const slow = join(w.base, 'slow'), slowPlugins: object[] = [];
    for (let i = 0; i < 200; i++) {
      slowPlugins.push({ name: `s${i}`, source: `./p${i}` });
      await put(join(slow, `p${i}/skills/sk${i}/SKILL.md`), `---\nname: sk${i}\ndescription: Skill ${i}.\n---\n`);
    }
    await put(join(slow, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'slow', plugins: slowPlugins }));
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'absent', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/absent', sha: w.pin } },
    ] }));
    let sources = [w.market];
    const kept = jobOver(w.dataDir, () => sources, () => clock);
    // Hold tools.git on the fetch, swap in the slow replacement listing, release so keep() awaits listing(), and fire retry(true) during the active run.
    w.proxy.hold = 'tools.git';
    kept.job.restart();
    await until(() => w.proxy.waiting.length > 0, 'tools.git held for absent');
    sources = [w.market, slow];
    kept.tell(false);
    // Fix absent's path on disk? Keep it absent so we observe whether the queued retry runs a second fetch immediately after the superseded failure.
    const beforeEnd = kept.ended();
    w.proxy.release();
    kept.job.retry(true);
    await until(() => kept.ended() > beforeEnd && !kept.job.view().reading, 'run with retry(true) during active fetch ends');
    // First attempt was superseded by retry(true), so tools.git ran a second probe/fetch immediately and armed only 10 min (tries=1, not 20 min).
    assert.ok(w.proxy.asked.get('tools.git')! >= 4, `expected retry(true) to trigger a second fetch, got ${w.proxy.asked.get('tools.git')} requests`);
    assert.equal(kept.job.view().failures?.[0]?.retryAt, clock + 10 * 60_000, 'superseded failure did not double-increment tries');
    await kept.job.stop();
  } finally { await w.close(); }
});

test('Mixed multi-plugin unread and kept-text refresh failures report exact separated counts and kept flags', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'solo', source: { source: 'url', url: 'https://example.test/solo.git' } },
    ] }));
    const kept = jobOver(w.dataDir, () => [w.market], () => clock);
    await kept.run();
    assert.equal(kept.job.view().read, 1);

    // 25 hours later: solo fails its daily refresh (kept text preserved), while missing.git adds 2 unread plugins -> 1 of 3 read, 2 unread, 1 refresh-failed.
    clock += 25 * 60 * 60_000;
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'solo', source: { source: 'url', url: 'https://example.test/solo.git' } },
      { name: 'gone-a', source: { source: 'url', url: 'https://example.test/missing.git', path: 'a' } },
      { name: 'gone-b', source: { source: 'url', url: 'https://example.test/missing.git', path: 'b' } },
    ] }));
    w.proxy.failNext.set('solo.git', 0);
    await kept.run(() => kept.tell(true));
    const v = kept.job.view();
    assert.equal(v.read, 1);
    assert.equal(v.of, 3);
    assert.equal(v.failures?.length, 2);
    const missingFail = v.failures!.find(f => f.sourceLabel === 'example.test/missing')!;
    const soloFail = v.failures!.find(f => f.sourceLabel === 'example.test/solo')!;
    assert.deepEqual(missingFail.plugins, ['gone-a', 'gone-b']);
    assert.equal(missingFail.kept, undefined);
    assert.deepEqual(soloFail.plugins, ['solo']);
    assert.equal(soloFail.kept, true);
    assert.ok(kept.logs.some(line => line.includes('read 1 of 3 plugins (2 couldn’t be read, 1 couldn’t be refreshed). [ck op=plugin-text status=summary read=1 of=3 failed=3]')), `unexpected summary log: ${kept.logs.join('\n')}`);
    await kept.job.stop();
  } finally { await w.close(); }
});

test('Refresh during an active fetch supersedes pre-Refresh failures without double-counting backoff, post-Refresh fetches run once, and restart(true)/retry() clear waits', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'gone', source: { source: 'url', url: 'https://example.test/missing.git' } },
    ] }));
    const extraMarket = join(w.base, 'post-refresh-market');
    await put(join(extraMarket, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'extra', plugins: [
      { name: 'also-gone', source: { source: 'url', url: 'https://example.test/also-missing.git' } },
    ] }));
    let sources = [w.market];
    const kept = jobOver(w.dataDir, () => sources, () => clock);

    // 1. Refresh (`listed(next, true)`) while missing.git is held: pre-Refresh failure logs "Retrying now." without incrementing tries,
    //    the queued Refresh pass retries missing.git once (ending at 10 minutes, NOT 20), and newly added also-missing.git runs once with a 10-minute wait.
    w.proxy.hold = 'missing.git';
    kept.job.restart();
    await until(() => w.proxy.waiting.length > 0, 'missing.git held before Refresh');
    sources = [w.market, extraMarket];
    kept.tell(true);
    const beforeRefreshEnd = kept.ended();
    w.proxy.release();
    await until(() => kept.ended() > beforeRefreshEnd, 'post-Refresh run ends');
    assert.equal(w.proxy.asked.get('missing.git'), 2, 'superseded pre-Refresh attempt plus one Refresh pass');
    assert.equal(w.proxy.asked.get('also-missing.git'), 1, 'post-Refresh failure is not re-fetched');
    assert.ok(kept.logs.some(line => line.includes('missing.git') && line.includes('Retrying now.')), 'superseded failure logs Retrying now.');
    assert.equal(kept.job.view().failures?.find(f => f.sourceLabel === 'example.test/missing')?.retryAt, clock + 10 * 60_000, 'superseded failure did not double-count tries to 20 minutes');
    assert.equal(kept.job.view().failures?.find(f => f.sourceLabel === 'example.test/also-missing')?.retryAt, clock + 10 * 60_000, 'post-Refresh failure keeps 10-minute wait');

    // 2. restart(true) clears the 10-minute wait immediately while keeping tries (next failure doubles to 20 minutes).
    sources = [w.market];
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'alpha', source: { source: 'url', url: 'https://example.test/tools.git', path: 'plugins/alpha', sha: w.pin } },
    ] }));
    w.proxy.failNext.set('tools.git', 0);
    await kept.run();
    assert.equal(kept.job.view().failures?.[0]?.retryAt, clock + 10 * 60_000);
    const askedAfterFirst = w.proxy.asked.get('tools.git')!;
    w.proxy.failNext.set('tools.git', askedAfterFirst);
    const beforeFreshRestart = kept.ended();
    kept.job.restart(true);
    await until(() => kept.ended() > beforeFreshRestart, 'fresh restart run ends');
    const askedAfterFreshRestart = w.proxy.asked.get('tools.git')!;
    assert.equal(askedAfterFreshRestart, askedAfterFirst + 1, 'restart(true) cleared wait and tried immediately');
    assert.equal(kept.job.view().failures?.[0]?.retryAt, clock + 20 * 60_000, 'second failure doubles wait to 20 minutes');

    // 3. retry() while a pre-retry fetch is held on request 1 and its 2nd probe request fails 502: the superseded failure does not arm a wait, so the queued retry pass immediately reads tools.git cleanly.
    w.proxy.hold = 'tools.git';
    w.proxy.failNext.set('tools.git', askedAfterFreshRestart + 1);
    kept.job.restart(true);
    await until(() => w.proxy.waiting.length > 0, 'tools.git held before retry()');
    kept.job.retry();
    const beforeRetryEnd = kept.ended();
    w.proxy.release();
    await until(() => kept.ended() > beforeRetryEnd && !kept.job.view().reading, 'superseded failure followed by retry pass');
    assert.equal(kept.job.view().read, 1, 'queued retry pass succeeded without being blocked by superseded failure');
    assert.equal(kept.job.view().failures, undefined);
    await kept.job.stop();
  } finally { await w.close(); }
});

test('Shared later blob overflow in a multi-plugin repository preserves earlier per-plugin folder diagnoses', { skip: noPosix }, async () => {
  const w = await world();
  try {
    const bigPin = await commit(join(w.base, 'src/mixed'), {
      'plugins/big/skills/large/SKILL.md': '---\nname: large\ndescription: Large text.\n---\n' + 'Z'.repeat(4000) + '\n',
    });
    w.serve('mixed');
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'absent', source: { source: 'url', url: 'https://example.test/mixed.git', path: 'plugins/absent', sha: bigPin } },
      { name: 'big', source: { source: 'url', url: 'https://example.test/mixed.git', path: 'plugins/big', sha: bigPin } },
    ] }));
    const blobId = execFileSync('git', ['-C', join(w.base, 'src/mixed'), 'rev-parse', `${bigPin}:plugins/big/skills/large/SKILL.md`], { encoding: 'utf8' }).trim();
    const catExact = execFileSync('git', ['-C', join(w.base, 'src/mixed'), 'cat-file', '--batch'], { input: `${blobId}\n` }).length;
    const views: PluginTextView[] = [];
    let ends = 0;
    const job = pluginTextJob({
      dataDir: join(w.base, 'data-mixed'), on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
      log: () => {}, limits: { readBytes: catExact - 1 },
      changed: view => { views.push(view); if (!view.reading) ends++; },
    });
    job.restart();
    await until(() => ends > 0, 'mixed multi-plugin run ends');
    const failures = views.at(-1)!.failures ?? [];
    assert.equal(failures.length, 2, 'each plugin keeps its own diagnosis');
    const absentFail = failures.find(f => f.plugins.includes('absent'))!;
    const bigFail = failures.find(f => f.plugins.includes('big'))!;
    assert.equal(absentFail.operation, 'Listing plugin files');
    assert.match(absentFail.reason, /folder is not in the repository/);
    assert.equal(absentFail.truncated, undefined);
    assert.equal(bigFail.operation, 'Reading plugin files');
    assert.deepEqual(bigFail.truncated, { what: 'Git plugin-file content output (stdout)', limitBytes: catExact - 1 });
    await job.stop();
  } finally { await w.close(); }
});

test('Unpinned daily refresh failure keeps earlier text, reports failed=1 in summary log, and avoids 0/0 flash on re-list', { skip: noPosix }, async () => {
  const w = await world();
  try {
    let clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'solo', source: { source: 'url', url: 'https://example.test/solo.git' } },
    ] }));
    const kept = jobOver(w.dataDir, () => [w.market], () => clock);
    await kept.run();
    assert.equal(kept.job.view().read, 1);
    assert.equal(kept.job.view().of, 1);

    // One day later, solo.git fails refresh (502): earlier text stays kept, failure surfaces, and summary logs failed=1 with refresh prose.
    clock += 25 * 60 * 60_000;
    w.proxy.failNext.set('solo.git', 0);
    const viewsBefore = kept.views.length;
    await kept.run(() => kept.tell(true));
    assert.ok(kept.views.slice(viewsBefore).every(v => v.of === 1), 'lastDone prevents a 0/0 flash while re-parsing the listing');
    const finalView = kept.job.view();
    assert.equal(finalView.read, 1);
    assert.equal(finalView.of, 1);
    assert.equal(finalView.failures?.length, 1);
    assert.equal(finalView.failures![0]!.sourceLabel, 'example.test/solo');
    assert.ok(kept.logs.some(line => line.includes('couldn’t be refreshed') && line.includes('[ck op=plugin-text status=summary read=1 of=1 failed=1]')), `expected failed=1 refresh summary: ${kept.logs.join('\n')}`);
    await kept.job.stop();
  } finally { await w.close(); }
});

test('Capability probe avoids needless tag and pull ref advertisement and keeps packet trace bounded for head-heavy and protocol v0 repos while declining non-filtering repos', { skip: noPosix }, async () => {
  const w = await world();
  const probeCap = 4096;
  try {
    // 1. Tag- and pull-ref-heavy repo (protocol v2): raw ls-remote trace exceeds probeCap, while --heads keeps wire bytes and trace tiny.
    const tagPin = await commit(join(w.base, 'src/tagheavy'), {
      'skills/monorepo-skill/SKILL.md': '---\nname: monorepo-skill\ndescription: Skill in a tag-heavy repository.\n---\nBody.\n',
    });
    w.serve('tagheavy');
    git(join(w.served, 'tagheavy.git'), 'config', 'uploadpack.allowAnySHA1InWant', 'true');
    const tagRefs = [
      ...Array.from({ length: 200 }, (_, i) => `${tagPin} refs/tags/@pkg/tool@1.0.${i}`),
      ...Array.from({ length: 200 }, (_, i) => `${tagPin} refs/pull/${i}/head`),
    ].join('\n') + '\n';
    await writeFile(join(w.served, 'tagheavy.git/packed-refs'), `${tagPin} refs/heads/main\n${tagRefs}`);
    const rawTagProbe = await runGit(['ls-remote', '--', 'https://example.test/tagheavy.git', 'HEAD'], 15_000, { env: { GIT_TRACE_PACKET: '1', GIT_TRACE_BARE: '1' } });
    assert.equal(rawTagProbe.code, 0);
    assert.ok(rawTagProbe.stderr.length > probeCap * 4, `expected raw tag/pull probe trace well above ${probeCap}, got ${rawTagProbe.stderr.length}`);

    // 2. Branch-heavy repo (protocol v2): even --heads advertises well above probeCap of refs/heads/* with misleading fix-404 names.
    const headPin = await commit(join(w.base, 'src/headheavy'), {
      'skills/branch-skill/SKILL.md': '---\nname: branch-skill\ndescription: Skill in a branch-heavy repository.\n---\nBody.\n',
    });
    w.serve('headheavy');
    const headRefs = Array.from({ length: 180 }, (_, i) => `${headPin} refs/heads/topic-${String(i).padStart(4, '0')}-fix-404-access-denied`).join('\n') + '\n';
    await writeFile(join(w.served, 'headheavy.git/packed-refs'), `${headPin} refs/heads/main\n${headRefs}`);
    const rawHeadProbe = await runGit(['ls-remote', '--heads', '--', 'https://example.test/headheavy.git', 'HEAD'], 15_000, { env: { GIT_TRACE_PACKET: '1', GIT_TRACE_BARE: '1' } });
    assert.equal(rawHeadProbe.code, 0);
    assert.ok(rawHeadProbe.stderr.length > probeCap * 3, `expected raw --heads probe trace well above ${probeCap}, got ${rawHeadProbe.stderr.length}`);

    // 3. Non-filtering branch-heavy repo: must still fail closed as no-filter without downloading a whole copy.
    git(w.base, 'clone', '-q', '--bare', join(w.base, 'src/tools'), join(w.served, 'plainheavy.git'));
    await writeFile(join(w.served, 'plainheavy.git/packed-refs'), `${w.pin} refs/heads/main\n` + Array.from({ length: 180 }, (_, i) => `${w.pin} refs/heads/topic-${i}`).join('\n') + '\n');

    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'tag-heavy', source: { source: 'url', url: 'https://example.test/tagheavy.git', sha: tagPin } },
      { name: 'head-heavy', source: { source: 'url', url: 'https://example.test/headheavy.git', sha: headPin } },
      { name: 'plain-heavy', source: { source: 'url', url: 'https://example.test/plainheavy.git', path: 'plugins/alpha', sha: w.pin } },
    ] }));
    const sentBeforeTag = w.proxy.sent.get('tagheavy.git') ?? 0;
    const sentBeforePlain = w.proxy.sent.get('plainheavy.git') ?? 0;
    const views: PluginTextView[] = [], logs: string[] = [];
    let ends = 0;
    const job = pluginTextJob({
      dataDir: join(w.base, 'data-bounded-v2'), on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
      log: line => logs.push(line), limits: { probeBytes: probeCap },
      changed: view => { views.push(view); if (!view.reading) ends++; },
    });
    job.restart();
    await until(() => ends > 0, 'bounded probe v2 run');
    const v2View = views.at(-1)!;
    assert.equal(v2View.read, 2, `both filtering ref-heavy repos should read cleanly; failures=${JSON.stringify(v2View.failures)}`);
    assert.equal(v2View.of, 3);
    assert.deepEqual(names(job.texts().find(e => e.plugin === 'tag-heavy')), ['skill monorepo-skill']);
    assert.deepEqual(names(job.texts().find(e => e.plugin === 'head-heavy')), ['skill branch-skill']);
    assert.equal(v2View.failures?.length, 1);
    assert.equal(v2View.failures![0]!.sourceLabel, 'example.test/plainheavy');
    assert.match(v2View.failures![0]!.reason, /declines a filtered fetch/);
    assert.equal(v2View.failures![0]!.truncated, undefined);
    // --heads prevents tagheavy.git from advertising the 400 tags/pull refs over HTTP (raw advertisement alone is >25 KB).
    const tagWireBytes = (w.proxy.sent.get('tagheavy.git') ?? 0) - sentBeforeTag;
    assert.ok(tagWireBytes < 12_000, `expected --heads to avoid sending tag/pull refs over HTTP, got ${tagWireBytes} bytes`);
    const plainWireBytes = (w.proxy.sent.get('plainheavy.git') ?? 0) - sentBeforePlain;
    assert.ok(plainWireBytes < 40_000, `declined branch-heavy repo must not download big.bin, got ${plainWireBytes} bytes`);
    assert.ok(logs.some(line => line.includes('plainheavy.git') && line.includes('cause=no-filter')));
    await job.stop();

    // 4. Protocol v0 ref-heavy repo: v0 advertises every ref regardless of --heads, so bounded probe trace must still succeed.
    const savedConfig = await readFile(w.gitconfig, 'utf8');
    await writeFile(w.gitconfig, `${savedConfig}[protocol]\n\tversion = 0\n`);
    try {
      const rawV0Probe = await runGit(['ls-remote', '--heads', '--', 'https://example.test/tagheavy.git', 'HEAD'], 15_000, { env: { GIT_TRACE_PACKET: '1', GIT_TRACE_BARE: '1' } });
      assert.equal(rawV0Probe.code, 0);
      assert.ok(rawV0Probe.stderr.length > probeCap * 4, `expected raw v0 probe trace well above ${probeCap}, got ${rawV0Probe.stderr.length}`);
      await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
        { name: 'tag-heavy', source: { source: 'url', url: 'https://example.test/tagheavy.git', sha: tagPin } },
      ] }));
      let v0Ends = 0;
      const v0Views: PluginTextView[] = [];
      const v0Job = pluginTextJob({
        dataDir: join(w.base, 'data-bounded-v0'), on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
        log: () => {}, limits: { probeBytes: probeCap },
        changed: view => { v0Views.push(view); if (!view.reading) v0Ends++; },
      });
      v0Job.restart();
      await until(() => v0Ends > 0, 'bounded probe v0 run');
      assert.equal(v0Views.at(-1)?.read, 1, `protocol v0 ref-heavy repo should succeed; failures=${JSON.stringify(v0Views.at(-1)?.failures)}`);
      assert.equal(v0Views.at(-1)?.failures, undefined);
      assert.deepEqual(names(v0Job.texts().find(e => e.plugin === 'tag-heavy')), ['skill monorepo-skill']);
      await v0Job.stop();
    } finally {
      await writeFile(w.gitconfig, savedConfig);
    }
  } finally { await w.close(); }
});

test('run keepStderrLine filters split chunks cleanly while failing closed on oversize lines, unended overflow and timeout', async () => {
  const cap = 256;
  // 1. Dropped lines split across chunks keep only accepted lines without overflowing.
  const kept = await run(process.execPath, ['-e', [
    'const write = s => process.stderr.write(s);',
    'write("keep-1\\n");',
    'for (let i = 0; i < 40; i++) { write("drop-" + i + "-part1-"); write("part2-" + "x".repeat(20) + "\\r\\n"); }',
    'write("keep-2");',
  ].join('')], { timeoutMs: 5000, maxBytes: cap, keepStderrLine: line => !line.startsWith('drop-') });
  assert.equal(kept.code, 0);
  assert.equal(kept.reason, undefined);
  assert.equal(kept.stderr.toString('utf8'), 'keep-1\nkeep-2');

  // 2. A single ended line over maxBytes fails closed even if keepStderrLine would drop it.
  const overEnded = await run(process.execPath, ['-e', `process.stderr.write("drop-" + "a".repeat(${cap + 40}) + "\\n");`],
    { timeoutMs: 5000, maxBytes: cap, keepStderrLine: () => false });
  assert.equal(overEnded.code, 1);
  assert.equal(overEnded.reason, 'overflow');
  assert.equal(overEnded.stderr.length, cap);

  // 3. A multi-chunk unended line over maxBytes stops the child immediately (without waiting for exit or timeout).
  const unendedStart = Date.now();
  const overUnended = await run(process.execPath, ['-e', 'for (let i = 0; i < 20; i++) process.stderr.write("b".repeat(32)); setTimeout(() => {}, 10000);'],
    { timeoutMs: 2500, maxBytes: cap, keepStderrLine: () => false });
  assert.equal(overUnended.code, 1);
  assert.equal(overUnended.reason, 'overflow');
  assert.equal(overUnended.stderr.length, cap);
  assert.ok(Date.now() - unendedStart < 1500, 'unended overflow must stop the child immediately instead of waiting for timeout');

  // 4. Kept short lines whose cumulative size crosses maxBytes fail closed, as does a final unended line on flush.
  const overKept = await run(process.execPath, ['-e', 'for (let i = 0; i < 30; i++) process.stderr.write("keep-line-" + i + "\\n");'],
    { timeoutMs: 5000, maxBytes: cap, keepStderrLine: line => !line.startsWith('drop-') });
  assert.equal(overKept.code, 1);
  assert.equal(overKept.reason, 'overflow');
  assert.equal(overKept.stderr.length, cap);

  const overFlush = await run(process.execPath, ['-e', `process.stderr.write("k".repeat(${cap - 10}) + "\\n"); process.stderr.write("z".repeat(40));`],
    { timeoutMs: 5000, maxBytes: cap, keepStderrLine: () => true });
  assert.equal(overFlush.code, 1);
  assert.equal(overFlush.reason, 'overflow');
  assert.equal(overFlush.stderr.length, cap);

  // 5. Normal timeout guard still stops the process when keepStderrLine is active.
  const timedOut = await run(process.execPath, ['-e', 'process.stderr.write("drop-wait\\n"); setTimeout(() => {}, 10000);'],
    { timeoutMs: 250, maxBytes: cap, keepStderrLine: line => !line.startsWith('drop-') });
  assert.equal(timedOut.code, 'timeout');
  assert.equal(timedOut.reason, 'timeout');
});

test('Ref-heavy repos read cleanly beside an ambiguous no-access repo, preserve retry/backoff counters, and recover cleanly once accessible', { skip: noPosix }, async () => {
  const w = await world();
  const probeCap = 4096;
  try {
    let clock = Date.UTC(2026, 11, 15, 16, 0, 0);
    const refPin = await commit(join(w.base, 'src/open-ux-tools'), {
      'skills/ui5-helper/SKILL.md': '---\nname: ui5-helper\ndescription: UI5 helper.\n---\nBody.\n',
    });
    w.serve('open-ux-tools');
    await writeFile(join(w.served, 'open-ux-tools.git/packed-refs'), `${refPin} refs/heads/main\n`
      + Array.from({ length: 160 }, (_, i) => `${refPin} refs/heads/testbranch-${String(i).padStart(4, '0')}-fix-404`).join('\n') + '\n'
      + Array.from({ length: 160 }, (_, i) => `${refPin} refs/tags/pkg@1.0.${i}`).join('\n') + '\n');

    await put(join(w.market, '.claude-plugin/marketplace.json'), JSON.stringify({ name: 'made-up', plugins: [
      { name: 'inside', source: './plugins/inside' },
      { name: 'open-ux-tools', source: { source: 'url', url: 'https://example.test/open-ux-tools.git' } },
      { name: 'sumup-skills', source: { source: 'url', url: 'https://example.test/sumup-skills.git' } },
    ] }));
    const views: PluginTextView[] = [], logs: string[] = [];
    let ends = 0;
    const job = pluginTextJob({
      dataDir: w.dataDir, on: () => true, listings: async () => ({ sources: [w.market], complete: true }),
      log: line => logs.push(line), now: () => clock, limits: { probeBytes: probeCap },
      changed: view => { views.push(view); if (!view.reading) ends++; },
    });

    // Run 1: open-ux-tools succeeds; only sumup-skills remains unread with honest ambiguous no-access diagnosis.
    job.restart();
    await until(() => ends === 1, 'initial run ends');
    const v1 = views.at(-1)!;
    assert.deepEqual({ read: v1.read, of: v1.of, elsewhere: v1.elsewhere }, { read: 2, of: 3, elsewhere: 2 });
    assert.deepEqual(names(job.texts().find(e => e.plugin === 'open-ux-tools')), ['skill ui5-helper']);
    assert.equal(v1.failures?.length, 1);
    assert.equal(v1.failures![0]!.sourceLabel, 'example.test/sumup-skills');
    assert.match(v1.failures![0]!.reason, /No access, or no repository there: the server doesn’t say which/);
    assert.equal(v1.failures![0]!.retryAt, clock + 10 * 60_000);
    assert.ok(logs.some(line => line.includes('[ck op=plugin-text status=summary read=2 of=3 failed=1]')));

    // Run 2 (manual retry while sumup-skills is still inaccessible): counters stay 2/3, open-ux-tools is not re-probed, backoff doubles to 20 min.
    const uxAskedAfterRun1 = w.proxy.asked.get('open-ux-tools.git');
    job.retry();
    await until(() => ends === 2, 'manual retry while still missing ends');
    const v2 = views.at(-1)!;
    assert.deepEqual({ read: v2.read, of: v2.of }, { read: 2, of: 3 });
    assert.equal(w.proxy.asked.get('open-ux-tools.git'), uxAskedAfterRun1, 'already-read ref-heavy repo is not re-fetched on retry');
    assert.equal(v2.failures?.length, 1);
    assert.equal(v2.failures![0]!.retryAt, clock + 20 * 60_000, 'backoff doubles to 20 minutes on repeated ambiguous failure');
    assert.equal(logs.filter(line => line.includes('[ck op=plugin-text status=summary read=2 of=3 failed=1]')).length, 2);

    // Run 3 (access restored + retry): recovers cleanly to 3/3, zero failures, persisted on disk, status=recovered logged.
    await commit(join(w.base, 'src/sumup-skills'), { 'skills/payments/SKILL.md': '---\nname: payments\ndescription: Payments.\n---\nBody.\n' });
    w.serve('sumup-skills');
    job.retry();
    await until(() => ends === 3, 'recovery retry ends');
    const v3 = views.at(-1)!;
    assert.deepEqual(v3, { read: 3, of: 3, elsewhere: 2, reading: false, on: true });
    assert.deepEqual(await saved(w.dataDir), ['inside', 'open-ux-tools', 'sumup-skills']);
    assert.ok(logs.some(line => line.includes('sumup-skills.git') && line.includes('status=recovered')));
    assert.ok(logs.some(line => line.includes('[ck op=plugin-text status=summary read=3 of=3 failed=0]')));

    // retry(true) is a no-op once every read succeeded.
    job.retry(true);
    await new Promise(done => setTimeout(done, 80));
    assert.equal(ends, 3);
    await job.stop();
  } finally { await w.close(); }
});
