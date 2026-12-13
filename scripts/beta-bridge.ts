// One-time Mac transition, built separately from the three regular application downloads.
// The old updaters choose the greatest eligible version, so this tag has to outrank 1.0.0.
// Keep the signed, stapled 1.0.0 ZIP intact. Nothing is fetched by the installed bridge.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lineApp, macDownload, tagVersion } from '../src/updates.ts';
import { releaseTagHere } from './release-tag.mjs';

export const bridgeTag = 'v1.0.1-beta.1';
const beta = lineApp('beta'), version = tagVersion(bridgeTag)!.split('-')[0];
export const bridgeZip = macDownload(beta.name, version, 'zip');
export const stableZip = macDownload(lineApp('final').name, '1.0.0', 'zip');
const sha256 = 'bc2782d0af9c466c1f2f2ddb3e94de39721b231e679520db5256ca93e67b8335';

export function verifyPayload(path: string) {
  if (createHash('sha256').update(readFileSync(path)).digest('hex') !== sha256) {
    throw new Error('Expected the SHA-256 of the published ' + stableZip);
  }
}

const run = (program: string, ...args: string[]) => execFileSync(program, args, { stdio: 'inherit' });
function compile(target: string, ...extra: string[]) {
  run('/usr/bin/xcrun', 'swiftc', '-target', 'arm64-apple-macos13.0', '-swift-version', '5',
    '-parse-as-library', '-warnings-as-errors', 'scripts/BetaBridge.swift', ...extra, '-o', target);
}

function test() {
  const root = mkdtempSync(join(tmpdir(), 'ck-bridge-'));
  try {
    const exe = join(root, 'checks');
    compile(exe, '-D', 'BRIDGE_TESTS', 'tests/BetaBridgeTests.swift');
    run(exe);
    compile(join(root, 'production'), '-O');
  } finally { rmSync(root, { force: true, recursive: true }); }
}

// On macOS 11+ the old Squirrel process launches ShipIt from the *new* bundle after
// the swap. Preserve its signed frameworks, relative load paths and symlinks from the
// pinned archive. Without them the update installs successfully but never reopens.
const launcherFrameworks = ['Squirrel.framework', 'Mantle.framework', 'ReactiveObjC.framework'];
function copyLauncher(contents: string) {
  const scratch = mkdtempSync(join(tmpdir(), 'ck-shipit-'));
  try {
    run('/usr/bin/ditto', '-x', '-k', join(contents, 'Resources/Stable.zip'), scratch);
    const source = join(scratch, 'Central Knot.app/Contents/Frameworks');
    mkdirSync(join(contents, 'Frameworks'));
    for (const name of launcherFrameworks) {
      run('/usr/bin/ditto', join(source, name), join(contents, 'Frameworks', name));
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

export function verifyLauncher(contents: string) {
  const frameworks = join(contents, 'Frameworks');
  for (const name of launcherFrameworks) accessSync(join(frameworks, name, name.split('.')[0]), constants.X_OK);
  const helper = join(frameworks, 'Squirrel.framework/Resources/ShipIt');
  accessSync(helper, constants.X_OK);
  run('/usr/bin/codesign', '--verify', '--strict', '-R=anchor apple generic and identifier "ShipIt" and certificate leaf[subject.OU] = "4K96M39DLN"', helper);
}

function packageBridge(archive: string, signing: boolean, proof?: string) {
  if (proof) {
    if (!/^\/private\/tmp\/ck-[a-zA-Z0-9.-]+$/.test(proof) || proof !== realpathSync(proof)) throw new Error('Use a private proof directory.');
  } else if (process.env.CK_RELEASE_TAG || releaseTagHere(true) !== bridgeTag ||
      JSON.parse(readFileSync('package.json', 'utf8')).version !== version) {
    throw new Error('Package the clean checkout of ' + bridgeTag + ' without overrides.');
  }
  verifyPayload(archive);
  const output = proof ? join(proof, 'package') : join('release', 'beta-bridge');
  const app = join(output, beta.name + '.app'), contents = join(app, 'Contents'), resources = join(contents, 'Resources');
  const exe = join(contents, 'MacOS', beta.name), zip = join(output, bridgeZip);
  if (!signing) {
    if (existsSync(output)) throw new Error('Use a new build folder. Already present: ' + output);
    mkdirSync(resources, { recursive: true });
    mkdirSync(join(contents, 'MacOS'));
    copyFileSync('assets/icon.icns', join(resources, 'AppIcon.icns'));
    copyFileSync(archive, join(resources, 'Stable.zip'));
    verifyPayload(join(resources, 'Stable.zip'));
    copyLauncher(contents);
    verifyLauncher(contents);
    const info = {
      CFBundleName: beta.name, CFBundleDisplayName: beta.name, CFBundleIdentifier: beta.bundleId,
      CFBundleExecutable: beta.name, CFBundlePackageType: 'APPL', CFBundleIconFile: 'AppIcon.icns',
      CFBundleShortVersionString: version, CFBundleVersion: version, LSMinimumSystemVersion: '13.0',
      CKStableSHA256: sha256, ...(proof ? { CKProofRoot: proof } : {}),
    };
    const plist = join(contents, 'Info.plist');
    writeFileSync(plist, JSON.stringify(info));
    run('/usr/bin/plutil', '-convert', 'xml1', plist);
    compile(exe, '-O', ...(proof ? ['-D', 'BRIDGE_PROOF'] : []));
    return;
  }
  // Signing is a separate operation in the logged-in session on the build Mac.
  const metadata = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', join(contents, 'Info.plist')], { encoding: 'utf8' }));
  if (metadata.CKProofRoot !== proof || metadata.CKStableSHA256 !== sha256 ||
      metadata.CFBundleIdentifier !== beta.bundleId || metadata.CFBundleVersion !== version) {
    throw new Error('The staged bridge does not match this build.');
  }
  verifyPayload(join(resources, 'Stable.zip'));
  verifyLauncher(contents);
  const identity = process.env.CK_SIGN_IDENTITY;
  if (!identity) throw new Error('CK_SIGN_IDENTITY must name the Developer ID Application certificate.');
  run('/usr/bin/codesign', '--force', '--timestamp', '--options', 'runtime', '--sign', identity, app);
  run('/usr/bin/codesign', '--verify', '--strict', '--deep', '-R=anchor apple generic and identifier "com.centralknot.beta" and certificate leaf[subject.OU] = "4K96M39DLN"', app);
  const pack = (path: string) => run('/usr/bin/ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', app, path);
  if (!proof) {
    const upload = join(output, 'notarization.zip');
    pack(upload);
    try {
      run('/usr/bin/xcrun', 'notarytool', 'submit', upload, '--keychain-profile', 'central-knot-notary', '--wait');
    } finally { rmSync(upload, { force: true }); }
    run('/usr/bin/xcrun', 'stapler', 'staple', app);
    run('/usr/bin/xcrun', 'stapler', 'validate', app);
    run('/usr/sbin/spctl', '--assess', '--type', 'execute', '--verbose', app);
  }
  pack(zip);
  console.log(proof ? 'Test only:' : 'Beta update only:', zip);
}

if (import.meta.main) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('Build the bridge on Apple silicon.');
  const [mode, archive, proof] = process.argv.slice(2);
  if (mode === '--test' && process.argv.length === 3) test();
  else if ((mode === '--release' || mode === '--sign-release') && archive && process.argv.length === 4) packageBridge(archive, mode === '--sign-release');
  else if ((mode === '--proof' || mode === '--sign-proof') && archive && proof && process.argv.length === 5) packageBridge(archive, mode === '--sign-proof', proof);
  else throw new Error('Use --test, --[sign-]proof <stable.zip> <proof directory>, or --[sign-]release <stable.zip>.');
}
