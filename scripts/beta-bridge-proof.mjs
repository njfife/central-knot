// Mac-only. Exercise the bridge in a disposable home. With the published beta ZIP, begin with
// its real bottom-left Update button. Without it, exercise just the installed bridge and Replace.
// Only a --proof build can target these Applications, home, app data and Trash stand-ins.
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { standInMac } from '../tests/macstandins.ts';
import { bridgeTag, bridgeZip, stableZip, verifyLauncher } from './beta-bridge.ts';
import { connect } from './cdp.mjs';
import { serveReleases } from './update-fixture.mjs';

const [root, oldZip] = process.argv.slice(2);
assert.equal(process.platform, 'darwin');
assert.ok(/^\/private\/tmp\/ck-[a-zA-Z0-9.-]+$/.test(root) && root === realpathSync(root));
const home = join(root, 'home'), apps = join(home, 'Applications'), data = join(root, 'data');
const beta = 'Central Knot Beta.app', final = 'Central Knot.app', installed = join(apps, beta);
const staged = join(root, 'package', beta), zip = join(root, 'package', bridgeZip);
const plist = path => JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', join(path, 'Contents/Info.plist')]));
assert.equal(plist(staged).CKProofRoot, root);
verifyLauncher(join(staged, 'Contents'));
assert.ok(![home, data, join(root, 'mac'), join(root, 'managed')].some(existsSync), 'Use fresh proof folders');
for (const port of [9481, 9482]) {
  const probe = spawnSync('/usr/sbin/lsof', ['-nP', '-iTCP:' + port, '-sTCP:LISTEN']);
  assert.equal(probe.status, 1, 'Test port ' + port + ' must be free');
}
const mac = standInMac(join(root, 'mac'));
const oldData = join(data, 'com.centralknot.beta'), newData = join(data, 'central-knot');
const managed = join(root, 'managed');
const prior = { mode: 'custom', path: managed };
const sample = join(managed, '.claude/skills/check-one');
for (const folder of [apps, oldData, newData, sample, join(managed, '.codex')]) mkdirSync(folder, { recursive: true });
for (const folder of [oldData, newData]) writeFileSync(join(folder, 'app-settings.json'), JSON.stringify({
  home: prior, closeExplained: true, startAtSignIn: false, pluginUpdates: false, historyDays: folder === oldData ? 90 : 30,
}));
writeFileSync(join(sample, 'SKILL.md'), '---\nname: check-one\ndescription: Example\n---\nSample text.\n');
const record = join(managed, '.central-knot/sync.json');
const owner = () => JSON.parse(readFileSync(record)).owner;
const readout = async (page, expr) => page.run('(async()=>{const api=window.centralKnot;' + expr + '})()');
async function until(read, what, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  do { const result = await read(); if (result) return result; await wait(150); } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + what);
}
async function attach(port) {
  const page = await until(async () => {
    try {
      const all = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
      const target = all.find(t => t.type === 'page' && t.url.startsWith('file:'));
      if (target) return await connect(target.webSocketDebuggerUrl);
    } catch { /* still opening */ }
  }, 'the test window on ' + port, 150);
  await until(() => page.run("document.body?.dataset.ready === 'true'"), 'the app to be ready');
  assert.equal(await readout(page, 'return (await api.look()).home'), managed);
  return page;
}
async function screenshot(page, name) {
  const shot = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(root, name + '.png'), Buffer.from(shot.result.data, 'base64'));
}
const processes = () => execFileSync('ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' }).split('\n').flatMap(line => {
  const match = /^\s*(\d+)\s+(.+)$/.exec(line);
  return match && match[2].startsWith(apps + '/') ? [Number(match[1])] : [];
});
let feed, page;
try {
  if (oldZip) {
    const published = new Map([
      ['a35e6049a646559d0357dab2a89e9ab914b7c528fdc94634ba05b0c400700540', 'v0.8.0-beta.1'],
      ['7645a708ee25e0fed7cd2e036b331ed3e40ef36c8a2d26ad3eadd07eb5996a62', 'v0.7.0-beta.1'],
    ]);
    const installedTag = published.get(createHash('sha256').update(readFileSync(oldZip)).digest('hex'));
    assert.ok(installedTag, 'Use one of the two published Mac beta ZIPs');
    execFileSync('/usr/bin/ditto', ['-x', '-k', oldZip, apps]);
    assert.equal(plist(installed).CFBundleIdentifier, 'com.centralknot.beta');
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', '--deep', installed]);
    feed = await serveReleases([{ tag: 'v1.0.0', zip: join(staged, 'Contents/Resources/Stable.zip'), asset: stableZip },
      { tag: bridgeTag, zip, asset: bridgeZip }]);
    spawn(join(installed, 'Contents/MacOS/Central Knot Beta'), ['--remote-debugging-port=9481', '--user-data-dir=' + oldData],
      { env: { HOME: home, PATH: '/usr/bin:/bin', CK_TEST_HOME: home, CK_TEST_APPS: mac.root, CK_TEST_USER_DATA: oldData,
        CK_TEST_HOME_ONLY: 'claude,codex', CK_UPDATE_RELEASES: feed.releasesUrl, CK_PLUGIN_UPDATES_EVERY_MS: 'never', CK_PLUGIN_TEXT: 'never' },
        stdio: 'ignore', detached: true }).unref();
    page = await attach(9481);
    await readout(page, 'await api.setSyncEverything(true,' + JSON.stringify(managed) + ',true);await api.setSync(false);await api.checkForUpdates();return true');
    assert.equal(owner(), 'com.centralknot.beta');
    const offer = await readout(page, 'return api.updates()');
    assert.equal(offer.tag, installedTag);
    assert.equal(offer.available?.tag, bridgeTag);
    assert.equal(offer.available.otherApp, undefined);
    assert.equal(offer.reason, undefined);
    await until(() => page.run(`!!document.querySelector('#update-control[data-look="available"]:enabled')`), 'Update button');
    await screenshot(page, 'beta-update');
    await page.run("document.getElementById('update-control').click();true");
    await until(() => feed.served.includes(bridgeTag), 'download of Beta update');
    console.log('PASS', offer.tag, 'chose and downloaded the bridge through the bottom-left Update control');
    page.close(); page = undefined;
  } else {
    execFileSync('/usr/bin/ditto', [staged, installed]);
    spawn(join(installed, 'Contents/MacOS/Central Knot Beta'), [], { env: { HOME: home, PATH: '/usr/bin:/bin' }, stdio: 'inherit', detached: true }).unref();
  }
  page = await attach(9482);
  assert.equal((await readout(page, 'return api.updates()')).tag, 'v1.0.0');
  assert.equal(plist(installed).CKProofRoot, root);
  assert.equal(plist(join(apps, final)).CFBundleIdentifier, 'com.centralknot.firstlook');
  const builds = await readout(page, 'return (await api.look()).otherBuilds');
  assert.deepEqual(builds.map(b => b.installed), [installed]);
  assert.ok(builds.every(b => !b.running?.length));
  console.log('PASS 1.0.0 opened automatically with only the test Beta waiting for Replace');
  await until(() => page.run("!!document.querySelector('#held-replace:enabled')"), 'Replace');
  await screenshot(page, 'stable-replace');
  await page.run("document.querySelector('#held-replace').click();true");
  await until(() => page.run("!document.querySelector('#held') && document.body.dataset.busy!=='true'"), 'completed Replace');
  assert.ok(!existsSync(installed) && existsSync(join(mac.trash, beta)));
  assert.ok(readFileSync(join(sample, 'SKILL.md'), 'utf8').includes('Sample text.'));
  if (oldZip) {
    assert.equal(owner(), 'com.centralknot.firstlook');
    assert.equal(await readout(page, 'return (await api.look()).syncOn'), false);
    assert.equal(await readout(page, 'return (await api.getSettings()).historyDays'), 90);
    assert.deepEqual(feed.served, [bridgeTag]);
  }
  await screenshot(page, 'stable-ready');
  console.log('PASS one Replace click, only Beta moved to test Trash, user content preserved');
} finally {
  page?.close();
  if (feed) await feed.close();
  for (const pid of processes()) { try { process.kill(pid, 'SIGTERM'); } catch {} }
  await until(() => processes().length === 0, 'test processes to quit', 20);
}
