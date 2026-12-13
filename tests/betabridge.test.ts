import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { newerRelease, updateIndicator } from '../src/updates.ts';
import { bridgeTag, bridgeZip, stableZip, verifyLauncher, verifyPayload } from '../scripts/beta-bridge.ts';

test('a Mac beta selects the bridge in Update even when the stable release is already public', () => {
  const asset = (name: string) => ({ name, size: 123, browser_download_url: 'https://example.org/' + name });
  const old = { tag_name: 'v0.8.0-beta.1', html_url: 'https://example.org/beta', prerelease: true,
    assets: [asset('Central-Knot-Beta-0.8.0-mac-arm64.zip')] };
  const bridge = { ...old, tag_name: bridgeTag, assets: [asset(bridgeZip)] };
  const stable = { tag_name: 'v1.0.0', html_url: 'https://example.org/stable', prerelease: false,
    assets: [asset(stableZip), asset('Central-Knot-1.0.0-linux-x86_64.AppImage')] };
  for (const list of [[bridge, stable, old], [stable, old, bridge]]) {
    for (const tag of ['v0.7.0-beta.1', 'v0.8.0-beta.1']) {
      const available = newerRelease(list, tag, 'darwin');
      assert.equal(available?.tag, bridgeTag);
      assert.equal(available.otherApp, undefined);
      assert.equal(available.download, 'https://example.org/' + bridgeZip);
      const control = updateIndicator({ shown: true, version: tag.slice(1).split('-')[0], checking: false, tag, available });
      assert.equal(control?.does, 'update');
      assert.equal(newerRelease(list, tag, 'linux')?.tag, stable.tag_name);
    }
    assert.equal(newerRelease(list, 'v1.0.0', 'darwin'), undefined);
    assert.equal(newerRelease(list, 'v1.0.0', 'linux'), undefined);
  }
});

test('an ordinary app package cannot impersonate the Mac transition', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', "import { tagHere } from './scripts/package-app.mjs'; tagHere(false)"],
    { env: { ...process.env, CK_RELEASE_TAG: bridgeTag }, encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /beta-bridge/);
});

test('only the verified stable ZIP can go into the bridge', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ck-payload-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const zip = join(dir, stableZip);
  writeFileSync(zip, 'an unrelated zip');
  assert.throws(() => verifyPayload(zip), /SHA-256/);
});

test('before signing, the bridge requires the updater restart helper even after a successful app swap', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ck-launcher-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ['Squirrel', 'Mantle', 'ReactiveObjC']) {
    const folder = join(dir, 'Frameworks', name + '.framework');
    mkdirSync(folder, { recursive: true });
    const executable = join(folder, name);
    writeFileSync(executable, 'placeholder');
    chmodSync(executable, 0o755);
  }
  assert.throws(() => verifyLauncher(dir), /ShipIt/);
});

test('Mac bridge installation, failure and retry in a temporary folder', { skip: process.platform !== 'darwin' }, () => {
  execFileSync(process.execPath, ['scripts/beta-bridge.ts', '--test'], { stdio: 'inherit' });
});
