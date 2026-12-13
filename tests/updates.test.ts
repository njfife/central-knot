import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALPHA_BUILD, BETA_BUILD, buildWords, checkFailure, lineApp, linuxDownload, macDownload, newerRelease, offeredTitle, otherAppOffer, otherDownloads, releasesApi, releaseLine, tagVersion, tagWords, updateButton, updateFailure, updateIndicator, updatesShown, updateStatus, whyNoUpdate, type MacFacts, type UpdateFacts } from '../src/updates.ts';
import { STANDARD_BUILD } from '../src/values.ts';
import type { UpdateReason, UpdateView } from '../src/types.ts';

/** A Mac zip as a release lists it: `app` names whose download it is (the standard app's unless given). */
const zip = (tag: string, app = 'Central-Knot') => ({ name: `${app}-${tag.replace(/^v|-.*$/g, '')}-mac-arm64.zip`, browser_download_url: `https://github.com/njfife/central-knot/releases/download/${tag}/zip`, size: 1000 });
/** A release as GitHub's API lists it, with its line's Mac zip (an alpha's is Central Knot Alpha's, a beta's Central Knot Beta's) unless `assets` says otherwise. */
const release = (tag: string, extra: Record<string, unknown> = {}) => ({
  tag_name: tag, draft: false, prerelease: tag.includes('-'), html_url: `https://github.com/njfife/central-knot/releases/tag/${tag}`,
  assets: [zip(tag, tag.includes('-alpha') ? 'Central-Knot-Alpha' : tag.includes('-beta') ? 'Central-Knot-Beta' : 'Central-Knot')],
  ...extra,
});

test('a tag reads as a version, and as people say it', () => {
  assert.equal(tagVersion('v0.5.0-preview.5'), '0.5.0-preview.5');
  assert.equal(tagVersion('0.6.0'), '0.6.0');
  assert.equal(tagVersion('checkpoint-ui-2026-11-09'), undefined);
  assert.equal(tagWords('v0.5.0-preview.5'), '0.5.0 preview 5');
  assert.equal(tagWords('v1.0.0'), '1.0.0');
  assert.equal(tagWords('v1.0.0-rc.2'), '1.0.0 rc 2');
  assert.equal(buildWords({ tag: 'v0.5.0-preview.4', version: '0.5.0' }), '0.5.0 preview 4');
  assert.equal(buildWords({ version: '0.5.0' }), '0.5.0');
});

test('the newest newer release with the Mac zip is chosen; a preview build takes previews and finals, a final build finals only', () => {
  const list = [release('v0.6.0-preview.1'), release('v0.5.0'), release('v0.5.0-preview.5'), release('v0.5.0-preview.4'), release('v0.4.0')];
  assert.equal(newerRelease(list, 'v0.5.0-preview.4', 'darwin')?.tag, 'v0.6.0-preview.1');
  assert.equal(newerRelease(list, 'v0.5.0', 'darwin')?.tag, undefined, 'a final build is not offered a newer preview');
  assert.equal(newerRelease([...list, release('v0.5.1')], 'v0.5.0', 'darwin')?.tag, 'v0.5.1');
  assert.equal(newerRelease(list, 'v0.6.0-preview.1', 'darwin'), undefined, 'nothing newer');
  // Order in the list doesn't matter: tags compare as versions (preview.10 is after preview.9).
  assert.equal(newerRelease([release('v0.5.0-preview.9'), release('v0.5.0-preview.10')], 'v0.5.0-preview.4', 'darwin')?.tag, 'v0.5.0-preview.10');
  // A final-looking tag GitHub marks as a pre-release is still a pre-release for a final build.
  assert.equal(newerRelease([release('v0.5.1', { prerelease: true })], 'v0.5.0', 'darwin'), undefined);
  const chosen = newerRelease([release('v0.5.0-preview.5')], 'v0.5.0-preview.4', 'darwin');
  assert.deepEqual(chosen, { tag: 'v0.5.0-preview.5', download: 'https://github.com/njfife/central-knot/releases/download/v0.5.0-preview.5/zip', size: 1000, page: 'https://github.com/njfife/central-knot/releases/tag/v0.5.0-preview.5' });
});

test('drafts, releases without the Mac zip and malformed entries are passed over', () => {
  const current = 'v0.5.0-preview.4';
  assert.equal(newerRelease([release('v0.5.0-preview.6', { draft: true }), release('v0.5.0-preview.5')], current, 'darwin')?.tag, 'v0.5.0-preview.5');
  assert.equal(newerRelease([release('v0.5.0-preview.6', { assets: [{ name: 'Central-Knot-0.5.0-win-x64.zip', browser_download_url: 'https://x/y', size: 9 }] }), release('v0.5.0-preview.5')], current, 'darwin')?.tag, 'v0.5.0-preview.5');
  assert.equal(newerRelease([release('v0.5.0-preview.6', { assets: [{ name: 'Central-Knot-0.5.0-mac-arm64.zip', browser_download_url: 'https://x/y' }] })], current, 'darwin'), undefined, 'no size');
  assert.equal(newerRelease([release('nightly'), null, 'text', { tag_name: 5 }], current, 'darwin'), undefined);
  assert.equal(newerRelease({ message: 'API rate limit exceeded' }, current, 'darwin'), undefined);
  assert.equal(newerRelease([release('v0.5.0-preview.5')], 'not-a-tag', 'darwin'), undefined, 'a build with no version tag is never offered one');
});

test('a tag’s pre-release part names its release line', () => {
  assert.equal(releaseLine('v0.6.0-alpha.1'), 'alpha');
  assert.equal(releaseLine('0.6.0-alpha.1'), 'alpha', 'with or without the v');
  assert.equal(releaseLine('v0.5.0-preview.9'), 'preview');
  // Any other pre-release part names no line, and packaging refuses it (tests/releasetag.test.ts). Met in a release list,
  // the app reads it as a preview, as every pre-release was before there were alphas.
  for (const tag of ['v0.6.0-alpha', 'v0.6.0-alpha-2', 'v0.6.0-alpha1', 'v0.6.0-Alpha.1', 'v0.6.0-alphabet.1', 'v1.0.0-rc.1']) assert.equal(releaseLine(tag), 'preview', tag);
  assert.equal(releaseLine('v0.5.0'), 'final');
  assert.equal(releaseLine('checkpoint-ui-2026-11-09'), undefined);
  assert.equal(releaseLine(undefined), undefined, 'a build with no tag');
});

test('an alpha is its own app, with its own name, bundle id and downloads; it reads its version like a preview', () => {
  const alpha = lineApp(releaseLine('v0.6.0-alpha.1'));
  assert.deepEqual(alpha, { name: 'Central Knot Alpha', bundleId: 'com.centralknot.alpha' });
  assert.equal(alpha.bundleId, ALPHA_BUILD);
  assert.equal(macDownload(alpha.name, '0.6.0', 'dmg'), 'Central-Knot-Alpha-0.6.0-mac-arm64.dmg');
  assert.equal(macDownload(alpha.name, '0.6.0', 'zip'), 'Central-Knot-Alpha-0.6.0-mac-arm64.zip');
  assert.equal(tagWords('v0.6.0-alpha.1'), '0.6.0 alpha 1');
  assert.equal(buildWords({ tag: 'v0.6.0-alpha.1', version: '0.6.0' }), '0.6.0 alpha 1');
});

test('a preview, a final and an untagged build are the standard app, under the names they always had', () => {
  for (const tag of ['v0.5.0-preview.9', 'v0.5.0', undefined]) assert.deepEqual(lineApp(releaseLine(tag)), { name: 'Central Knot', bundleId: STANDARD_BUILD }, String(tag));
  assert.equal(macDownload(lineApp('preview').name, '0.5.0', 'dmg'), 'Central-Knot-0.5.0-mac-arm64.dmg');
  assert.equal(macDownload(lineApp('preview').name, '0.5.0', 'zip'), 'Central-Knot-0.5.0-mac-arm64.zip', 'preview 9’s own zip name');
  assert.equal(tagWords('v0.5.0-preview.9'), '0.5.0 preview 9');
});

test('installed previews are kept off an alpha by its download’s name alone', () => {
  // The pattern preview 9 and every build before it look for their update with (src/updates.ts at v0.5.0-preview.9). Builds
  // already installed run it and can't be changed, so the alpha's download must never match it.
  const installedPreviews = /^Central-Knot-\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?-mac-arm64\.zip$/;
  assert.equal(installedPreviews.test(macDownload(lineApp('alpha').name, '0.6.0', 'zip')), false);
  assert.equal(installedPreviews.test(macDownload(lineApp('preview').name, '0.6.0', 'zip')), true, 'while the standard app’s own zip still matches');
});

test('packaging leaves the release folder holding only its own two downloads', () => {
  const folder = ['Central Knot-darwin-arm64', 'Central-Knot-0.5.0-mac-arm64.dmg', 'Central-Knot-0.5.0-mac-arm64.zip', 'Central-Knot-Alpha-0.6.0-mac-arm64.dmg', 'Central-Knot-Alpha-0.6.0-mac-arm64.zip', 'Acme-Knot-0.5.0-mac-arm64.zip', 'Acme-Knot-build-report.txt'];
  const own = (name: string, version: string) => [macDownload(name, version, 'zip'), macDownload(name, version, 'dmg')];
  assert.deepEqual(otherDownloads(folder, own('Central Knot Alpha', '0.6.0')), ['Central-Knot-0.5.0-mac-arm64.dmg', 'Central-Knot-0.5.0-mac-arm64.zip', 'Acme-Knot-0.5.0-mac-arm64.zip'], 'an alpha: every other download goes');
  assert.deepEqual(otherDownloads(folder, own('Central Knot', '0.5.0')), ['Central-Knot-Alpha-0.6.0-mac-arm64.dmg', 'Central-Knot-Alpha-0.6.0-mac-arm64.zip', 'Acme-Knot-0.5.0-mac-arm64.zip'], 'the standard app: no alpha file stays');
  assert.deepEqual(otherDownloads(folder, own('Central Knot', '0.6.0')), folder.filter(file => file.endsWith('.zip') || file.endsWith('.dmg')), 'an earlier version of its own goes too');
});

test('a line’s Linux download is its AppImage, named by the same rule; Mac packaging leaves it be, and no Mac build is offered it', () => {
  assert.equal(linuxDownload(lineApp(releaseLine('v0.6.0-alpha.1')).name, '0.6.0'), 'Central-Knot-Alpha-0.6.0-linux-x86_64.AppImage');
  assert.equal(linuxDownload(lineApp(releaseLine('v0.6.0')).name, '0.6.0'), 'Central-Knot-0.6.0-linux-x86_64.AppImage');
  const folder = ['Central-Knot-0.6.0-linux-x86_64.AppImage', 'Central-Knot-Alpha-0.6.0-linux-x86_64.AppImage', 'Central-Knot-0.5.0-mac-arm64.zip'];
  assert.deepEqual(otherDownloads(folder, []), ['Central-Knot-0.5.0-mac-arm64.zip'], 'the Mac packaging’s clean-up takes Mac downloads alone');
  const linuxOnly = { assets: [{ name: 'Central-Knot-0.6.0-linux-x86_64.AppImage', browser_download_url: 'https://github.com/njfife/central-knot/releases/download/v0.6.0/appimage', size: 1000 }] };
  assert.equal(newerRelease([release('v0.6.0', linuxOnly)], 'v0.5.0', 'darwin'), undefined, 'a release with only the AppImage offers a Mac build nothing');
});

test('the releases are read as one page of 100, so alphas don’t push a newer preview out of sight', () => {
  assert.equal(releasesApi, 'https://api.github.com/repos/njfife/central-knot/releases?per_page=100');
});

test('updates stay inside a line: from previews, alphas and finals, each line is offered only what it takes', () => {
  // Every line's newest is newer than every other line's current build: only the line rule keeps them apart.
  const list = [release('v0.7.0-alpha.2'), release('v0.7.0-alpha.1'), release('v0.6.0-preview.3'), release('v0.5.1'), release('v0.5.0-preview.9'), release('v0.5.0')];
  assert.equal(newerRelease(list, 'v0.6.0-alpha.1', 'darwin')?.tag, 'v0.7.0-alpha.2', 'an alpha: the newest alpha');
  assert.equal(newerRelease(list, 'v0.7.0-alpha.1', 'darwin')?.tag, 'v0.7.0-alpha.2', 'an alpha just behind');
  assert.equal(newerRelease(list, 'v0.7.0-alpha.2', 'darwin'), undefined, 'the newest alpha: nothing, never the previews or finals');
  assert.equal(newerRelease(list, 'v0.5.0-preview.9', 'darwin')?.tag, 'v0.6.0-preview.3', 'a preview: newer previews and finals, never the newer alphas');
  assert.equal(newerRelease([release('v0.7.0-alpha.2'), release('v0.6.0')], 'v0.5.0-preview.9', 'darwin')?.tag, 'v0.6.0', 'and a final, as before');
  assert.equal(newerRelease(list, 'v0.6.0-preview.3', 'darwin'), undefined, 'the newest preview: no alpha, however new');
  assert.equal(newerRelease(list, 'v0.5.0', 'darwin')?.tag, 'v0.5.1', 'a final: finals only');
  // Each line takes only its own app's zip: an alpha release that carried the standard app's zip (or a release whose only
  // zip is the alpha's under a preview tag) is passed over, so neither app ever installs the other.
  assert.equal(newerRelease([release('v0.7.0-alpha.3', { assets: [zip('v0.7.0-alpha.3')] })], 'v0.6.0-alpha.1', 'darwin'), undefined, 'an alpha passes over the standard app’s zip');
  assert.equal(newerRelease([release('v0.6.0-preview.4', { assets: [zip('v0.6.0-preview.4', 'Central-Knot-Alpha')] })], 'v0.5.0-preview.9', 'darwin'), undefined, 'a preview passes over the alpha’s zip');
  assert.equal(newerRelease([release('v0.8.0-preview.1', { assets: [zip('v0.8.0-preview.1', 'Central-Knot-Alpha')] })], 'v0.6.0-alpha.1', 'darwin'), undefined, 'an alpha passes over a preview tag, whatever its zip');
  // A release carrying both zips gives each line its own.
  const both = release('v0.7.0-alpha.4', { assets: [zip('v0.7.0-alpha.4'), { ...zip('v0.7.0-alpha.4', 'Central-Knot-Alpha'), browser_download_url: 'https://github.com/njfife/central-knot/releases/download/v0.7.0-alpha.4/alpha-zip' }] });
  assert.equal(newerRelease([both], 'v0.6.0-alpha.1', 'darwin')?.download, 'https://github.com/njfife/central-knot/releases/download/v0.7.0-alpha.4/alpha-zip');
  assert.equal(newerRelease([both], 'v0.5.0-preview.9', 'darwin'), undefined, 'and a preview still passes over the alpha tag');
});

test('why a copy can’t update itself, in the order that decides it', () => {
  const mac: MacFacts = { platform: 'darwin', packaged: true, tag: 'v0.5.0-preview.4', bundle: '/Applications/Central Knot.app', home: '/Users/a', team: '4K96M39DLN', writable: true };
  const cases: [string, Partial<MacFacts>, UpdateReason | undefined][] = [
    ['installed in /Applications', {}, undefined],
    ['installed in ~/Applications', { bundle: '/Users/a/Applications/Central Knot.app' }, undefined],
    ['dev build', { packaged: false, tag: undefined, team: undefined }, 'dev'],
    ['no release tag (ad hoc build)', { tag: undefined }, 'untagged'],
    ['signed ad hoc', { team: undefined }, 'unsigned'],
    ['run from Downloads', { bundle: '/Users/a/Downloads/Central Knot.app' }, 'applications'],
    ['translocated', { bundle: '/private/var/folders/x/T/AppTranslocation/1234/d/Central Knot.app' }, 'applications'],
    ['from a disk image', { bundle: '/Volumes/Central Knot/Central Knot.app' }, 'applications'],
    ['Applications not writable', { writable: false }, 'readonly'],
  ];
  for (const [name, change, expected] of cases) assert.equal(whyNoUpdate({ ...mac, ...change })?.key, expected, name);
  assert.equal(whyNoUpdate({ ...mac, bundle: '/Users/a/Downloads/Central Knot.app' })?.text, 'Move Central Knot to the Applications folder first.', 'the words Start at sign-in uses');
  assert.equal(updatesShown('darwin'), true);
  assert.equal(updatesShown('win32'), false, 'no Windows releases yet: nothing is shown');
});

/** A Linux AppImage as a release lists it: `app` names whose download it is (the standard app's unless given). */
const appImage = (tag: string, app = 'Central-Knot') => ({ name: `${app}-${tag.replace(/^v|-.*$/g, '')}-linux-x86_64.AppImage`, browser_download_url: `https://github.com/njfife/central-knot/releases/download/${tag}/appimage`, size: 2000 });

test('on Linux a newer release is offered for its AppImage; one with Mac files alone, or the same version, is not', () => {
  // An alpha's release as it is cut for the first Linux alpha: the Mac zip and the AppImage on one pre-release.
  const both = release('v0.7.0-alpha.3', { assets: [zip('v0.7.0-alpha.3', 'Central-Knot-Alpha'), appImage('v0.7.0-alpha.3', 'Central-Knot-Alpha')] });
  assert.deepEqual(newerRelease([both], 'v0.7.0-alpha.2', 'linux'), { tag: 'v0.7.0-alpha.3', download: 'https://github.com/njfife/central-knot/releases/download/v0.7.0-alpha.3/appimage', size: 2000, page: 'https://github.com/njfife/central-knot/releases/tag/v0.7.0-alpha.3' });
  assert.equal(newerRelease([both], 'v0.7.0-alpha.2', 'darwin')?.download, 'https://github.com/njfife/central-knot/releases/download/v0.7.0-alpha.3/zip', 'the same release still gives a Mac its zip');
  assert.equal(newerRelease([release('v0.7.0-alpha.3')], 'v0.7.0-alpha.2', 'linux'), undefined, 'Mac files alone are no update on Linux');
  assert.equal(newerRelease([both], 'v0.7.0-alpha.3', 'linux'), undefined, 'the same version is no update');
  // Each line takes only its own app's AppImage: an alpha passes over the standard app's, and a preview over the alpha's.
  assert.equal(newerRelease([release('v0.7.0-alpha.3', { assets: [appImage('v0.7.0-alpha.3')] })], 'v0.7.0-alpha.2', 'linux'), undefined, 'an alpha passes over the standard app’s AppImage');
  assert.equal(newerRelease([release('v0.6.0-preview.4', { assets: [appImage('v0.6.0-preview.4', 'Central-Knot-Alpha')] })], 'v0.5.0-preview.9', 'linux'), undefined, 'a preview passes over the alpha’s AppImage');
});

test('on Linux a release build checks for updates and says it doesn’t install them itself yet', () => {
  assert.equal(updatesShown('linux'), true);
  const linux: UpdateFacts = { platform: 'linux', packaged: true, tag: 'v0.7.0-alpha.2' };
  assert.deepEqual(whyNoUpdate(linux), { key: 'linux', text: 'This copy of Central Knot doesn’t install updates itself yet. Download a newer release’s AppImage from its page.' });
  // A copy that never checks says so first, as on a Mac.
  assert.equal(whyNoUpdate({ ...linux, packaged: false, tag: undefined })?.key, 'dev');
  assert.equal(whyNoUpdate({ ...linux, tag: undefined })?.key, 'untagged');
  const base: UpdateView = { shown: true, version: '0.7.0', tag: 'v0.7.0-alpha.2', checking: false, reason: whyNoUpdate(linux), checked: { at: 1 } };
  const alpha3 = { tag: 'v0.7.0-alpha.3', download: 'https://x/appimage', size: 2000, page: 'https://github.com/njfife/central-knot/releases/tag/v0.7.0-alpha.3' };
  // Nothing newer: the download-family icon (distinct from Refresh), and a click checks.
  assert.deepEqual([updateIndicator(base)?.look, updateIndicator(base)?.glyph], ['check', 'arrow-down-to-line']);
  // A newer release: the outlined Update available, whose click opens the release's page. No Update button anywhere.
  const notice = updateIndicator({ ...base, available: alpha3 })!;
  assert.deepEqual([notice.look, notice.label, notice.does, notice.busy], ['elsewhere', 'Update available', 'page', false]);
  assert.equal(notice.name, '0.7.0 alpha 3 is available. Open its release page');
  assert.equal(notice.title, '0.7.0 alpha 3 is available. This copy of Central Knot doesn’t install updates itself yet. Download a newer release’s AppImage from its page. Click to open the release’s page.');
  assert.equal(updateButton({ ...base, available: alpha3 }), undefined);
  assert.equal(updateStatus({ ...base, available: alpha3 })?.text, '0.7.0 alpha 3 is available.');
  // A Mac copy that can't install it still opens Settings, which says what to do first.
  assert.equal(updateIndicator({ ...base, available: alpha3, reason: { key: 'applications', text: 'Move Central Knot to the Applications folder first.' } })?.does, 'settings');
});

test('a beta is its own app', () => {
  assert.equal(releaseLine('v0.8.0-beta.1'), 'beta');
  assert.equal(releaseLine('0.8.0-beta.1'), 'beta', 'with or without the v');
  const beta = lineApp(releaseLine('v0.8.0-beta.1'));
  assert.deepEqual(beta, { name: 'Central Knot Beta', bundleId: 'com.centralknot.beta' });
  assert.equal(beta.bundleId, BETA_BUILD);
  assert.equal(macDownload(beta.name, '0.8.0', 'zip'), 'Central-Knot-Beta-0.8.0-mac-arm64.zip');
  assert.equal(macDownload(beta.name, '0.8.0', 'dmg'), 'Central-Knot-Beta-0.8.0-mac-arm64.dmg');
  assert.equal(linuxDownload(beta.name, '0.8.0'), 'Central-Knot-Beta-0.8.0-linux-x86_64.AppImage');
  assert.equal(tagWords('v0.8.0-beta.1'), '0.8.0 beta 1');
  assert.equal(buildWords({ tag: 'v0.8.0-beta.1', version: '0.8.0' }), '0.8.0 beta 1');
  // Any spelling that names no line still falls back to preview, and existing lines and checkpoints stay as they are.
  for (const tag of ['v0.8.0-beta1', 'v0.8.0-Beta.1', 'v0.8.0-beta', 'v0.8.0-beta-2']) assert.equal(releaseLine(tag), 'preview', tag);
  assert.equal(releaseLine('checkpoint-ui-2026-11-09'), undefined);
  assert.equal(releaseLine('v0.6.0-alpha.1'), 'alpha');
  assert.equal(releaseLine('v0.5.0-preview.9'), 'preview');
  assert.equal(releaseLine('v0.5.0'), 'final');
  // Installed previews (up to v0.5.0-preview.9) never match the beta's zip.
  const installedPreviews = /^Central-Knot-\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?-mac-arm64\.zip$/;
  assert.equal(installedPreviews.test(macDownload(beta.name, '0.8.0', 'zip')), false);
});

test('an alpha is offered a newer beta, as another app', () => {
  const beta1 = release('v0.8.0-beta.1', { assets: [zip('v0.8.0-beta.1', 'Central-Knot-Beta'), appImage('v0.8.0-beta.1', 'Central-Knot-Beta')] });
  const alpha9 = release('v0.7.0-alpha.9', { assets: [zip('v0.7.0-alpha.9', 'Central-Knot-Alpha'), appImage('v0.7.0-alpha.9', 'Central-Knot-Alpha')] });
  const macOffer = newerRelease([beta1, alpha9], 'v0.7.0-alpha.8', 'darwin');
  assert.deepEqual(macOffer, {
    tag: 'v0.8.0-beta.1',
    download: 'https://github.com/njfife/central-knot/releases/download/v0.8.0-beta.1/zip',
    size: 1000,
    page: 'https://github.com/njfife/central-knot/releases/tag/v0.8.0-beta.1',
    otherApp: 'Central Knot Beta',
  });
  const linuxOffer = newerRelease([beta1, alpha9], 'v0.7.0-alpha.8', 'linux');
  assert.deepEqual(linuxOffer, {
    tag: 'v0.8.0-beta.1',
    download: 'https://github.com/njfife/central-knot/releases/download/v0.8.0-beta.1/appimage',
    size: 2000,
    page: 'https://github.com/njfife/central-knot/releases/tag/v0.8.0-beta.1',
    otherApp: 'Central Knot Beta',
  });
  // A beta release carrying only the alpha's zip is passed over.
  const wrongZip = release('v0.8.0-beta.1', { assets: [zip('v0.8.0-beta.1', 'Central-Knot-Alpha')] });
  assert.equal(newerRelease([wrongZip], 'v0.7.0-alpha.8', 'darwin'), undefined);
  assert.equal(newerRelease([wrongZip, alpha9], 'v0.7.0-alpha.8', 'darwin')?.tag, 'v0.7.0-alpha.9');
  // Semver ordering stays: a newer alpha is not offered an older beta.
  const beta3 = release('v0.8.0-beta.3');
  assert.equal(newerRelease([beta3], 'v0.9.0-alpha.1', 'darwin'), undefined);
  // Another app's release gets no Update button; on Mac the outlined control opens its release page, on Linux it opens Settings where the handoff steps sit beside the link.
  const macView: UpdateView = { shown: true, version: '0.7.0', tag: 'v0.7.0-alpha.8', checking: false, available: macOffer };
  assert.equal(updateButton(macView), undefined);
  const macControl = updateIndicator(macView)!;
  assert.deepEqual([macControl.look, macControl.glyph, macControl.label, macControl.does, macControl.busy], ['elsewhere', 'circle-arrow-down', 'Beta available', 'page', false]);
  assert.equal(macControl.name, 'Central Knot Beta 0.8.0 beta 1 is available. Open its release page');
  assert.equal(macControl.title, 'Central Knot Beta 0.8.0 beta 1 is available. It’s a separate app: download the disk image from its release page, quit Central Knot, open the disk image, drag Central Knot Beta into Applications, open it there, and choose Replace Central Knot if it offers that. Click to open its release page.');
  // Even on a Mac copy that can't update itself, another app's offer still opens its release page directly.
  assert.equal(updateIndicator({ ...macView, reason: { key: 'applications', text: 'Move Central Knot to the Applications folder first.' } })?.does, 'page');
  const linuxView: UpdateView = { shown: true, version: '0.7.0', tag: 'v0.7.0-alpha.8', checking: false, reason: whyNoUpdate({ platform: 'linux', packaged: true, tag: 'v0.7.0-alpha.8' }), available: linuxOffer };
  const linuxControl = updateIndicator(linuxView)!;
  assert.deepEqual([linuxControl.look, linuxControl.glyph, linuxControl.label, linuxControl.does, linuxControl.busy], ['elsewhere', 'circle-arrow-down', 'Beta available', 'settings', false]);
  assert.equal(linuxControl.name, 'Central Knot Beta 0.8.0 beta 1 is available. Open Settings');
  assert.equal(linuxControl.title, 'Central Knot Beta 0.8.0 beta 1 is available as a separate AppImage. Before opening it: 1. in Settings, turn off Start at sign-in if it’s on, 2. quit Central Knot. Click to open Settings.');
  assert.deepEqual(updateStatus(macView), { text: 'Central Knot Beta 0.8.0 beta 1 is available. It’s a separate app: download its disk image from the release page and drag Central Knot Beta into Applications.', tone: 'info', page: macOffer!.page });
  assert.deepEqual(updateStatus(linuxView), { text: 'Central Knot Beta 0.8.0 beta 1 is available as a separate AppImage. Before opening it: 1. turn off Start at sign-in if it’s on, 2. quit Central Knot.', tone: 'info', page: linuxOffer!.page });
  assert.equal(otherAppOffer({ ...linuxView, checking: true }), updateStatus(linuxView)!.text, 'otherAppOffer stays available while a re-check runs');
  assert.equal(otherAppOffer({ ...linuxView, checked: { at: 2, failed: 'Couldn’t check.' } }), updateStatus(linuxView)!.text, 'and after a failed check');
  assert.equal(otherAppOffer({ ...macView, reason: { key: 'applications', text: 'Move Central Knot to the Applications folder first.' }, checked: { at: 2, failed: 'Couldn’t check.' } }), updateStatus(macView)!.text);
  assert.equal(offeredTitle(macOffer!), 'Central Knot Beta 0.8.0 beta 1');
  assert.equal(offeredTitle(macOffer!, true), 'Central Knot Beta 0.8.0 beta 1', 'live announcement names the offered app, not the running app');
});

test('a beta is offered betas and finals, never an alpha', () => {
  const beta2 = newerRelease([release('v0.8.0-beta.2')], 'v0.8.0-beta.1', 'darwin');
  assert.deepEqual(beta2, {
    tag: 'v0.8.0-beta.2',
    download: 'https://github.com/njfife/central-knot/releases/download/v0.8.0-beta.2/zip',
    size: 1000,
    page: 'https://github.com/njfife/central-knot/releases/tag/v0.8.0-beta.2',
  });
  assert.equal('otherApp' in beta2!, false, 'same-app beta carries no otherApp');
  assert.equal(offeredTitle(beta2!, true), 'Central Knot 0.8.0 beta 2', 'same-app announcement keeps this build’s name');
  assert.equal(updateButton({ shown: true, version: '0.8.0', tag: 'v0.8.0-beta.1', checking: false, available: beta2 })?.label, 'Update to 0.8.0 beta 2');
  assert.equal(newerRelease([release('v0.9.0-alpha.1'), release('v0.9.0-preview.1')], 'v0.8.0-beta.1', 'darwin'), undefined);
  const final1 = newerRelease([release('v1.0.0')], 'v0.8.0-beta.1', 'darwin');
  assert.deepEqual(final1, {
    tag: 'v1.0.0',
    download: 'https://github.com/njfife/central-knot/releases/download/v1.0.0/zip',
    size: 1000,
    page: 'https://github.com/njfife/central-knot/releases/tag/v1.0.0',
    otherApp: 'Central Knot',
  });
  const macFinalControl = updateIndicator({ shown: true, version: '0.8.0', tag: 'v0.8.0-beta.1', checking: false, available: final1 })!;
  assert.deepEqual([macFinalControl.look, macFinalControl.label, macFinalControl.does], ['elsewhere', 'Release available', 'page']);
  const linuxFinalControl = updateIndicator({ shown: true, version: '0.8.0', tag: 'v0.8.0-beta.1', checking: false,
    reason: whyNoUpdate({ platform: 'linux', packaged: true, tag: 'v0.8.0-beta.1' }), available: final1 })!;
  assert.deepEqual([linuxFinalControl.look, linuxFinalControl.label, linuxFinalControl.does], ['elsewhere', 'Release available', 'settings']);
});

test('Both published betas offer 1.0 directly. The next update comes only from a published stable version.', () => {
  const build = (tag: string, extra = {}) => release(tag, {
    assets: [zip(tag), { ...zip(tag), name: linuxDownload('Central Knot', tag.slice(1)) }], ...extra,
  });
  for (const platform of ['darwin', 'linux']) {
    for (const installed of ['v0.7.0-beta.1', 'v0.8.0-beta.1']) {
      const available = newerRelease([release('v0.8.0-beta.2'), build('v1.0.0')], installed, platform);
      assert.equal(available?.tag, 'v1.0.0');
      assert.equal(available.otherApp, 'Central Knot');
    }
    const unpublished = [build('v1.0.2', { draft: true }), build('v1.0.3', { prerelease: true }), build('v2.0.0-beta.1')];
    assert.equal(newerRelease(unpublished, 'v1.0.0', platform), undefined);
    const next = newerRelease([...unpublished, build('v1.0.1')], 'v1.0.0', platform);
    assert.equal(next?.tag, 'v1.0.1');
    assert.equal(next.otherApp, undefined);
  }
});

test('what the Update button says at each step', () => {
  const available = { tag: 'v0.5.0-preview.5', download: 'https://x/z', size: 10, page: 'https://x/p' };
  const base: UpdateView = { shown: true, version: '0.5.0', tag: 'v0.5.0-preview.4', checking: false, available };
  const label = (view: Partial<UpdateView>, options?: Parameters<typeof updateButton>[1]) => updateButton({ ...base, ...view }, options)?.label;
  assert.equal(label({ available: undefined }), undefined, 'nothing newer: the version shows as text');
  assert.equal(label({ reason: { key: 'applications', text: '' } }), undefined, 'can’t install: no button (Settings says why)');
  assert.equal(label({ shown: false }), undefined);
  assert.equal(label({}), 'Update to 0.5.0 preview 5');
  assert.equal(label({ step: 'downloading', progress: 0.427 }), 'Downloading… 42%');
  assert.equal(label({ step: 'installing' }), 'Preparing update…');
  assert.equal(label({ step: 'ready' }), 'Restart to update');
  assert.equal(label({ step: 'ready' }, { restarting: true }), 'Restarting…');
  const held = updateButton({ ...base, step: 'ready' }, { held: 'Restarting now loses your unsaved instructions draft.' })!;
  assert.deepEqual([held.label, held.busy], ['Restart to update', false]);
  assert.match(held.title, /loses your unsaved instructions draft\. Click to restart anyway\.$/, 'the button says what restarting loses');
  assert.equal(updateButton({ ...base, step: 'downloading' })!.busy, true);
  // While it downloads the button says whether it will restart by itself, or why it may wait: the hold's own reason.
  assert.equal(updateButton({ ...base, step: 'downloading' })!.title, 'Downloading 0.5.0 preview 5. Central Knot restarts into it when it’s ready.');
  assert.equal(updateButton({ ...base, step: 'downloading' }, { held: 'Restarting now stops the plugin changes under way.' })!.title,
    'Downloading 0.5.0 preview 5. Restarting now stops the plugin changes under way. If that still holds when it’s ready, Central Knot waits for you to restart.');
  assert.equal(label({ failed: 'The download didn’t finish.' }), 'Update to 0.5.0 preview 5', 'after a failure it can be tried again');
});

test('what the sidebar’s update control shows, from the quiet arrows to the button that stands out', () => {
  const preview5 = { tag: 'v0.5.0-preview.5', download: 'https://x/z', size: 10, page: 'https://x/p' };
  const base: UpdateView = { shown: true, version: '0.5.0', tag: 'v0.5.0-preview.4', checking: false };
  const shown = (view: Partial<UpdateView>, options?: Parameters<typeof updateIndicator>[1]) => {
    const it = updateIndicator({ ...base, ...view }, options);
    return it && { look: it.look, label: it.label, does: it.does, busy: it.busy };
  };
  assert.equal(updateIndicator({ ...base, shown: false }), undefined, 'where there are no releases (off a Mac) there is no control');
  // Nothing newer: the download-family icon, and a click checks. The tooltip says what the last check found.
  assert.deepEqual([shown({}), updateIndicator(base)!.glyph], [{ look: 'check', label: 'Check for updates', does: 'check', busy: false }, 'arrow-down-to-line']);
  assert.equal(updateIndicator(base)!.title, 'Central Knot checks for a newer release by itself. Click to check now.', 'before the first check');
  assert.equal(updateIndicator({ ...base, checked: { at: 1 } })!.title, 'Up to date. Click to check now.');
  assert.equal(updateIndicator({ ...base, checked: { at: 1, failed: 'Couldn’t check for updates: GitHub couldn’t be reached. Central Knot tries again later.' } })!.title,
    'Couldn’t check for updates: GitHub couldn’t be reached. Central Knot tries again later. Click to check now.', 'a failed check gets no mark of its own: it is tried again by itself');
  // A check under way spins the circular arrows, whether main's clock started it or the page did.
  assert.deepEqual([shown({ checking: true }), updateIndicator({ ...base, checking: true })!.glyph], [{ look: 'checking', label: 'Checking…', does: 'check', busy: true }, 'refresh-cw']);
  assert.equal(shown({}, { checking: true })!.look, 'checking');
  // A newer release: the control stands out, and a click updates.
  assert.deepEqual(shown({ available: preview5 }), { look: 'available', label: 'Update available', does: 'update', busy: false });
  assert.equal(updateIndicator({ ...base, available: preview5 })!.name, 'Update to 0.5.0 preview 5', 'its full name, for a screen reader and the folded sidebar');
  assert.equal(shown({ available: preview5, checking: true })!.look, 'available', 'a later check doesn’t take the offer away while it runs');
  // Downloading and preparing: the Update button's words, busy, with the download's progress for the ring.
  const downloading = updateIndicator({ ...base, available: preview5, step: 'downloading', progress: 0.427 })!;
  assert.deepEqual([downloading.look, downloading.label, downloading.busy, downloading.progress], ['working', 'Downloading… 42%', true, 0.427]);
  assert.deepEqual(shown({ available: preview5, step: 'installing' }), { look: 'working', label: 'Preparing update…', does: 'update', busy: true });
  // Ready: a click restarts into it.
  assert.deepEqual(shown({ available: preview5, step: 'ready' }), { look: 'ready', label: 'Restart to update', does: 'restart', busy: false });
  // Something unsaved holds it: the control never restarts on a click, it opens Settings, whose row says what would be lost
  // beside its own Restart button. Its name says the loss too.
  const loses = 'Restarting now stops the plugin changes under way.';
  assert.deepEqual(shown({ available: preview5, step: 'ready' }, { held: loses }), { look: 'held', label: 'Restart to update…', does: 'settings', busy: false });
  const held = updateIndicator({ ...base, available: preview5, step: 'ready' }, { held: loses })!;
  assert.deepEqual([held.glyph, held.name, held.title], ['triangle-alert', 'Restart to update: Restarting now stops the plugin changes under way. Opens Settings',
    '0.5.0 preview 5 is ready. Restarting now stops the plugin changes under way. Click to open Settings, where you can restart anyway.']);
  // Restarting anyway from Settings: the control shows it, busy.
  assert.deepEqual(shown({ available: preview5, step: 'ready' }, { held: loses, restarting: true }), { look: 'ready', label: 'Restarting…', does: 'restart', busy: true });
  // A download that failed: the release is still offered, and the click tries again.
  const failed = updateIndicator({ ...base, available: preview5, failed: 'The download didn’t finish. Central Knot wasn’t changed. Try again.' })!;
  assert.deepEqual([failed.look, failed.label, failed.does, failed.title], ['available', 'Try the update again', 'update', 'The download didn’t finish. Central Knot wasn’t changed. Try again.']);
  // A newer release this copy can't install itself: Settings says why and links the release.
  const elsewhere = updateIndicator({ ...base, available: preview5, reason: { key: 'applications', text: 'Move Central Knot to the Applications folder first.' } })!;
  assert.deepEqual([elsewhere.look, elsewhere.label, elsewhere.does], ['elsewhere', 'Update available', 'settings']);
  assert.equal(elsewhere.title, '0.5.0 preview 5 is available. Move Central Knot to the Applications folder first. Open Settings for the release page.');
  // A copy that never checks (a development build, or one not made from a release) has a faint control with the download-family icon that opens Settings.
  assert.deepEqual(shown({ tag: undefined, reason: { key: 'untagged', text: 'This build wasn’t made from a release, so it doesn’t update itself.' } }), { look: 'off', label: 'Updates', does: 'settings', busy: false });
  assert.equal(updateIndicator({ ...base, tag: undefined, reason: { key: 'untagged', text: 'This build wasn’t made from a release, so it doesn’t update itself.' } })!.glyph, 'arrow-down-to-line');
  assert.deepEqual([shown({ reason: { key: 'dev', text: 'This is a development build. It doesn’t update itself.' } })!.look,
    updateIndicator({ ...base, reason: { key: 'dev', text: 'This is a development build. It doesn’t update itself.' } })!.glyph], ['off', 'arrow-down-to-line']);
  assert.equal(shown({ reason: { key: 'unsigned', text: 'This build isn’t signed by its developer, so it can’t update itself.' } })!.look, 'check', 'an unsigned release still checks, and offers what it finds through Settings');
});

test('what the Settings row says about the last check or update', () => {
  const base: UpdateView = { shown: true, version: '0.5.0', tag: 'v0.5.0-preview.4', checking: false };
  assert.equal(updateStatus(base), undefined, 'before the first check');
  assert.equal(updateStatus({ ...base, checking: true })?.text, 'Checking for updates…');
  assert.equal(updateStatus({ ...base, checked: { at: 1 } })?.text, 'Up to date.');
  assert.equal(updateStatus({ ...base, checked: { at: 1 }, available: { tag: 'v0.5.0-preview.5', download: '', size: 1, page: '' } })?.text, '0.5.0 preview 5 is available. Updating downloads it and restarts Central Knot.');
  assert.equal(updateStatus({ ...base, checked: { at: 1, failed: 'Couldn’t check.' } })?.tone, 'failure');
  assert.equal(updateStatus({ ...base, checked: { at: 2, failed: 'Couldn’t check.' }, available: { tag: 'v0.5.0-preview.5', download: '', size: 1, page: '' } })?.text, 'Couldn’t check.', 'the newest check failing is said');
  assert.equal(updateStatus({ ...base, failed: 'The download didn’t finish.', checked: { at: 1 } })?.text, 'The download didn’t finish.');
  // The launch after an update says so all launch, with that release's notes, until a newer release takes the line.
  const updated = { tag: 'v0.5.0-preview.4', page: 'https://example.test/4' };
  assert.deepEqual(updateStatus({ ...base, updated }), { text: 'Updated to 0.5.0 preview 4.', tone: 'done', page: 'https://example.test/4' });
  assert.deepEqual(updateStatus({ ...base, updated, checked: { at: 1 } }), { text: 'Updated to 0.5.0 preview 4, the newest release.', tone: 'done', page: 'https://example.test/4' });
  assert.deepEqual(updateStatus({ ...base, updated, checked: { at: 1 }, available: { tag: 'v0.5.0-preview.5', download: '', size: 1, page: 'https://example.test/5' } })?.page, 'https://example.test/5');
  assert.equal(updateStatus({ ...base, checked: { at: 1 } })?.page, undefined);
  assert.match(checkFailure({ limited: true, status: 403 }), /limiting/);
  assert.match(checkFailure({ offline: true }), /couldn’t be reached/);
  assert.match(checkFailure({ status: 500 }), /answered 500/);
  for (const stage of ['download', 'install'] as const) assert.match(updateFailure(stage, 'x'), /Central Knot wasn’t changed/);
  assert.match(updateFailure('install', 'Code signature at URL file:///… did not pass validation: code failed to satisfy specified code requirement(s)'), /isn’t signed by Central Knot’s developer/);
});
