// Updates (PLT-02): the release lines (alpha, beta, preview, final) and the app each line's builds are, which GitHub release this
// build would update to (a Mac's zip, Linux's AppImage), whether this copy can replace itself (on Linux not yet), and what the
// sidebar's update control and Settings say about it. No Node imports: the main process (updater.ts, updateflow.ts) checks
// and installs, the page (updateview.ts) shows these words, and packaging (scripts/package-app.mjs, package-mac.mjs,
// package-linux.mjs, mac-dmg.mjs) names the app and its downloads from the same rules.
import { PRODUCT, STANDARD_BUILD, compareVersions, isHttps, record, text } from './values.ts';
import type { UpdateReason, UpdateRelease, UpdateView } from './types.ts';

/** Where releases come from: the project's GitHub repository. An organisation build will point elsewhere (ORG-06). */
export const RELEASE_REPO = 'njfife/central-knot';
export const releasesPage = `https://github.com/${RELEASE_REPO}/releases`;
/**
 * GitHub's public list of the repository's releases, newest first: asked with no token and nothing about the person. One
 * page of 100 (GitHub's most), read once: alphas, betas and previews share the list, so a newer release in one line stays in
 * sight behind many releases of another.
 */
export const releasesApi = `https://api.github.com/repos/${RELEASE_REPO}/releases?per_page=100`;

/** A release tag's version: "v0.5.0-preview.5" is "0.5.0-preview.5". Undefined for a tag that isn't a version. */
export const tagVersion = (tag: string): string | undefined => /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(tag)?.[1];

/** A tag as people read it: "v0.5.0-preview.5" is "0.5.0 preview 5". */
export function tagWords(tag: string): string {
  const version = tagVersion(tag);
  if (!version) return tag;
  const [core, ...pre] = version.split('-');
  return pre.length ? `${core} ${pre.join('-').split(/[.-]/).join(' ')}` : core!;
}

/** A tag's pre-release part, as each line writes it exactly: `alpha.<n>`, `beta.<n>` or `preview.<n>`. A final has none. */
const LINE_PART = /^(alpha|beta|preview)\.\d+$/;
/** A version's pre-release part: "alpha.1" in "0.6.0-alpha.1"; '' for a final. */
const preRelease = (version: string) => version.split('-').slice(1).join('-');

/**
 * The release line a tag is in, named by its pre-release part exactly (LINE_PART): `v0.6.0-alpha.1` is an alpha,
 * `v0.8.0-beta.1` a beta, `v0.5.0-preview.9` a preview, and `v0.5.0` a final release. Undefined for no tag, or one that isn't
 * a version. Everything that differs between the lines reads it from here: the app a build is (lineApp), the releases it is
 * offered (newerRelease), and what packaging names the app and its downloads.
 * Any other pre-release word (`alpha1`, `beta1`, `Beta.1`, `a.1`, `rc.1`) is not a line: packaging refuses such a tag
 * (whyNoLine, scripts/release-tag.mjs), so no build is made from one. The app, reading one in a release list, takes it as a
 * preview, as it took every pre-release before there were alphas.
 */
export type ReleaseLine = 'alpha' | 'beta' | 'preview' | 'final';
export function releaseLine(tag: string | undefined): ReleaseLine | undefined {
  const version = tag === undefined ? undefined : tagVersion(tag);
  if (!version) return undefined;
  const pre = preRelease(version);
  if (!pre) return 'final';
  return (LINE_PART.exec(pre)?.[1] as ReleaseLine | undefined) ?? 'preview';
}

/**
 * Why packaging refuses a version tag (scripts/release-tag.mjs), or nothing: a pre-release part that names no line, which
 * would otherwise be packaged as the standard app and offered to every installed preview. Said with the three forms it takes.
 */
export function whyNoLine(tag: string): string | undefined {
  const version = tagVersion(tag);
  if (!version || !preRelease(version) || LINE_PART.test(preRelease(version))) return undefined;
  const core = version.split('-')[0];
  return `${tag} names no release line. A pre-release is tagged v<version>-alpha.<n> (an alpha), v<version>-beta.<n> (a beta) or v<version>-preview.<n> (a preview), as v${core}-alpha.1, v${core}-beta.1 or v${core}-preview.1.`;
}

/** The lines a build of each line is offered: an alpha newer alphas and betas, a beta newer betas and finals, a preview newer previews and finals, a final only finals. */
const OFFERED: Record<ReleaseLine, readonly ReleaseLine[]> = { alpha: ['alpha', 'beta'], beta: ['beta', 'final'], preview: ['preview', 'final'], final: ['final'] };

/** The alpha's and beta's bundle ids: the system's name for each, its settings folder's name, and its name where a home's record names it. */
export const ALPHA_BUILD = 'com.centralknot.alpha';
export const BETA_BUILD = 'com.centralknot.beta';

/**
 * The app a line's builds are: its name, wherever the app shows it, and its bundle id. An alpha ("Central Knot Alpha") and
 * a beta ("Central Knot Beta") are each their own app, with their own settings folder, log and downloads (installed, each
 * replaces another build: otherbuilds.ts); previews and finals (and a build with no tag) are the standard app. A custom build
 * has a name and id of its own instead (bundle.ts custom-build.json).
 * Each name is put together from PRODUCT, so the build's renaming of the plain name (scripts/build.mjs) leaves it whole.
 */
export interface BuildApp { name: string; bundleId: string }
const STANDARD_APP: BuildApp = { name: PRODUCT, bundleId: STANDARD_BUILD };
const LINE_APPS: Record<ReleaseLine, BuildApp> = {
  alpha: { name: `${PRODUCT} Alpha`, bundleId: ALPHA_BUILD },
  beta: { name: `${PRODUCT} Beta`, bundleId: BETA_BUILD },
  preview: STANDARD_APP,
  final: STANDARD_APP,
};
/** Every release line's distinct app (the alpha, the beta, the standard app): read by otherbuilds.ts and bundlepack.ts. */
export const releaseApps = (): BuildApp[] => [...new Map(Object.values(LINE_APPS).map(app => [app.bundleId, app])).values()];
export const lineApp = (line: ReleaseLine | undefined): BuildApp => (line ? LINE_APPS[line] : STANDARD_APP);

/** An app's name in a download's file name: "Central Knot Alpha" is "Central-Knot-Alpha". */
export const downloadName = (name: string) => name.trim().replace(/\s+/g, '-');
/**
 * An app's Mac download for one version: "Central-Knot-0.5.0-mac-arm64.zip", "Central-Knot-Alpha-0.6.0-mac-arm64.dmg". The zip
 * is the one the app's own updater downloads; the disk image is for people.
 */
export const macDownload = (appName: string, version: string, kind: 'zip' | 'dmg') => `${downloadName(appName)}-${version}-mac-arm64.${kind}`;
/**
 * An app's Linux download for one version: "Central-Knot-Alpha-0.6.0-linux-x86_64.AppImage" (scripts/package-linux.mjs). No
 * Mac rule takes it (otherDownloads, isOwnDownload), so Mac packaging leaves it be and no Mac build is ever offered it. A Linux
 * copy is offered a release for it (newerRelease) and doesn't download it yet: the release's page does.
 */
export const linuxDownload = (appName: string, version: string) => `${downloadName(appName)}-${version}-linux-x86_64.AppImage`;
/**
 * The Mac downloads among `files` (the names in packaging's release folder) other than `keep`, the two being written:
 * packaging removes them first (scripts/package-mac.mjs), so the folder holds exactly the files a release carries. An alpha's
 * release that also carried the standard app's zip would be offered to every installed preview.
 */
export const otherDownloads = (files: string[], keep: string[]) => files.filter(file => /-mac-arm64\.(?:zip|dmg)$/.test(file) && !keep.includes(file));
/**
 * Whether a release's file is the named app's download for `platform`, of any version: on Linux its AppImage, elsewhere its Mac
 * zip, the one the Mac's updater installs. Another app's download (the alpha's, for the standard app) is not. Each name is the
 * app's name, a dash, the version and the platform's own ending, as linuxDownload and macDownload make it.
 */
function isOwnDownload(file: string, appName: string, platform: string): boolean {
  const named = (version: string) => (platform === 'linux' ? linuxDownload(appName, version) : macDownload(appName, version, 'zip'));
  const before = `${downloadName(appName)}-`, after = named('').slice(before.length);
  const version = file.slice(before.length, -after.length);
  return file.startsWith(before) && file.endsWith(after) && tagVersion(version) === version;
}

/**
 * The newest release newer than the tag this build was made from, in a line this build's line is offered (OFFERED), that has
 * that line's app's own download for its platform (lineApp's name; isOwnDownload), from GitHub's list of releases: a release
 * with Mac files alone is no update on Linux. When that line's app isn't this build's, `otherApp` names it so this copy never
 * installs it and only opens its page. Tags compare as versions, pre-releases by semver's rules. A final build also passes
 * over anything GitHub marks as a pre-release. Drafts and anything malformed are passed over.
 */
export function newerRelease(list: unknown, current: string, platform: string): UpdateRelease | undefined {
  const mine = tagVersion(current), line = releaseLine(current);
  if (!mine || !line || !Array.isArray(list)) return undefined;
  const app = lineApp(line);
  let best: UpdateRelease | undefined;
  for (const entry of list.map(record)) {
    const tag = text(entry?.tag_name), version = tagVersion(tag), page = text(entry?.html_url);
    if (!entry || !version || entry.draft === true || !isHttps(page)) continue;
    const targetLine = releaseLine(tag)!;
    if (!OFFERED[line].includes(targetLine) || (line === 'final' && entry.prerelease === true)) continue;
    if (compareVersions(version, mine) <= 0 || (best && compareVersions(version, tagVersion(best.tag)!) <= 0)) continue;
    const targetApp = lineApp(targetLine);
    const file = (Array.isArray(entry.assets) ? entry.assets : []).map(record).find(asset => isOwnDownload(text(asset?.name), targetApp.name, platform));
    const url = text(file?.browser_download_url), size = file?.size;
    if (!/^https?:\/\/\S+$/.test(url) || typeof size !== 'number' || size <= 0) continue;
    best = { tag, download: url, size, page, ...(targetApp.bundleId !== app.bundleId ? { otherApp: targetApp.name } : {}) };
  }
  return best;
}

/**
 * What decides whether this copy can replace itself, as the main process finds it. On Linux, where no copy replaces itself
 * yet, that is only what the build is; on a Mac, also where the app is and who signed it.
 */
export type UpdateFacts = MacFacts | { platform: 'linux'; packaged: boolean; tag?: string };
export interface MacFacts {
  platform: 'darwin';
  /** An installed app, not a development run. */
  packaged: boolean;
  /** The release tag the build was made from, when it was made from one. */
  tag?: string;
  /** Where the app bundle is (…/Central Knot.app) and the person's home. */
  bundle: string;
  home: string;
  /** The Developer ID team the running app is signed by; undefined for an ad hoc or unsigned build. */
  team?: string;
  /** The folder holding the app can be written by this account. */
  writable: boolean;
}

const reasons: Record<UpdateReason, string> = {
  dev: 'This is a development build. It doesn’t update itself.',
  untagged: 'This build wasn’t made from a release, so it doesn’t update itself.',
  unsigned: 'This build isn’t signed by its developer, so it can’t update itself.',
  // The same words as Start at sign-in (signin.ts): a copy run from Downloads, a disk image or a translocated folder.
  applications: 'Move Central Knot to the Applications folder first.',
  readonly: 'Your account can’t change apps in this Applications folder. Download the new release and replace Central Knot by hand.',
  linux: 'This copy of Central Knot doesn’t install updates itself yet. Download a newer release’s AppImage from its page.',
};

/** Whether updates show at all: releases are made for Macs and for Linux (its AppImage), so elsewhere nothing about them is shown. */
export const updatesShown = (platform: string) => platform === 'darwin' || platform === 'linux';

/**
 * Why this copy can't update itself, or nothing when it can. A development build and one not made from a release never
 * check; a Linux release build checks, and says it doesn't install updates itself yet. A Mac app replaces itself only where it
 * was installed: the Applications folder, or the one in the person's home, never a translocated copy or a disk image.
 */
export function whyNoUpdate(facts: UpdateFacts): UpdateView['reason'] {
  const because = (key: UpdateReason) => ({ key, text: reasons[key] });
  if (!facts.packaged) return because('dev');
  if (!facts.tag || !tagVersion(facts.tag)) return because('untagged');
  if (facts.platform === 'linux') return because('linux');
  const { bundle, home, team, writable } = facts;
  if (!team) return because('unsigned');
  const inApplications = bundle.startsWith('/Applications/') || bundle.startsWith(`${home.replace(/\/$/, '')}/Applications/`);
  if (!inApplications || bundle.includes('/AppTranslocation/')) return because('applications');
  if (!writable) return because('readonly');
  return undefined;
}

/**
 * Said while an update downloads with its restart held: the hold's own reason (`held`), and what happens once it is ready.
 * The hold is asked again then (updateview.ts takeUpdates): one that has ended by then restarts as usual.
 */
export const restartWaits = (held: string) => `${held} If that still holds when it’s ready, Central Knot waits for you to restart.`;

/** A build's name where its version shows: "0.5.0 preview 4" for a release, the package version otherwise. */
export const buildWords = (view: Pick<UpdateView, 'tag' | 'version'>) => (view.tag && tagVersion(view.tag) ? tagWords(view.tag) : view.version);

/**
 * A release as offered in words: the other app's name and version when it belongs to another app, else this app's version
 * (prefixed with this app's name when `withApp`, as the live announcement needs). Shared by Settings, the sidebar control and
 * the screen reader announcement.
 * Plain "Central Knot " below is on purpose: scripts/build.mjs:44-53 renames it to the running build's own name (checked by
 * scripts/alpha-check.mjs:67), whereas `otherApp` comes from PRODUCT so the offered app's name stays whole.
 */
export const offeredTitle = (release: Pick<UpdateRelease, 'tag' | 'otherApp'>, withApp = false): string =>
  `${release.otherApp ? `${release.otherApp} ` : withApp ? 'Central Knot ' : ''}${tagWords(release.tag)}`;

/** Status bar text and link when an in-flight update stops because the fresh read found another app's release instead. */
export function updateTurnedOtherApp(before: UpdateView | undefined, view: UpdateView): { text: string; label: string; page: string } | undefined {
  if (!before?.step || view.step || view.failed || !view.available?.otherApp) return undefined;
  return { text: `${offeredTitle(view.available)} is available instead. Central Knot wasn’t changed.`, label: 'Open release page', page: view.available.page };
}

/**
 * The Update button's words while there is an update this copy can install (Settings' button, and the sidebar control in
 * those steps), or nothing otherwise. `held`: why the page won't restart by itself once the update is ready (something typed
 * and not saved, or a plugin run under way); `restarting`: the page has asked main to restart.
 */
export function updateButton(view: UpdateView, { held, restarting = false }: { held?: string; restarting?: boolean } = {}): { label: string; title: string; busy: boolean; held?: boolean } | undefined {
  const next = view.available;
  if (!view.shown || !next || next.otherApp || view.reason) return undefined;
  const words = tagWords(next.tag);
  if (view.step === 'downloading') {
    const percent = Math.floor((view.progress ?? 0) * 100);
    return { label: `Downloading… ${percent}%`, title: `Downloading ${words}. ${held ? restartWaits(held) : 'Central Knot restarts into it when it’s ready.'}`, busy: true };
  }
  if (view.step === 'installing') return { label: 'Preparing update…', title: `Checking and unpacking ${words}.`, busy: true };
  if (view.step === 'ready') {
    if (restarting) return { label: 'Restarting…', title: `Restarting into ${words}.`, busy: true };
    return { label: 'Restart to update', title: held ? `${words} is ready. ${held} Click to restart anyway.` : `${words} is ready. Click to restart into it.`, busy: false, held: !!held };
  }
  return { label: `Update to ${words}`, title: `Downloads ${words}, then restarts Central Knot. Your settings and data stay as they are.`, busy: false };
}

/**
 * What the sidebar's update control shows (updateview.ts sidebarEnd draws it), one look per state:
 * - `off`: this copy never checks (a development build, or one not made from a release). It opens Settings, which says why.
 * - `check`: the quiet circular arrows. A click is Check now; the tooltip says what the last check found.
 * - `checking`: the arrows spin while a check runs, whoever asked for it.
 * - `available`: a newer release this copy can install. It stands out; a click downloads it, prepares it and restarts.
 * - `working`: downloading (with its progress) or preparing it.
 * - `ready`: prepared; a click restarts into it.
 * - `held`: prepared, but something unsaved or a plugin run under way keeps it from restarting by itself. It never restarts on a click: it opens Settings'
 *   Updates row, which says what restarting would lose, beside its own Restart button.
 * - `elsewhere`: a newer release this copy can't install itself (or another app's release), outlined. It opens Settings, which
 *   says why and links the release; on Linux for a same-line release, or on a Mac for another app, it opens its release page (`page`).
 * `does` is what a click does; `name` is the control's full name for a screen reader and the folded sidebar, whose control
 * shows only its icon; `title` is the tooltip.
 */
export type IndicatorLook = 'off' | 'check' | 'checking' | 'available' | 'working' | 'ready' | 'held' | 'elsewhere';
export interface Indicator {
  look: IndicatorLook; glyph: 'refresh-cw' | 'arrow-down-to-line' | 'circle-arrow-down' | 'arrow-down' | 'circle-alert' | 'circle-check' | 'triangle-alert' | 'clock';
  label: string; name: string; title: string; busy: boolean;
  does: 'check' | 'update' | 'restart' | 'settings' | 'page';
  /** While downloading: how much has arrived, 0 to 1. */
  progress?: number;
}
export function updateIndicator(view: UpdateView, { held, restarting = false, checking = false }: { held?: string; restarting?: boolean; checking?: boolean } = {}): Indicator | undefined {
  if (!view.shown) return undefined;
  const button = updateButton(view, { held, restarting });
  if (button) {
    const words = tagWords(view.available!.tag);
    if (view.step === 'downloading' || view.step === 'installing') return { look: 'working', glyph: view.step === 'installing' ? 'clock' : 'arrow-down', label: button.label, name: button.label, title: button.title, busy: true, does: 'update', progress: view.step === 'downloading' ? view.progress ?? 0 : undefined };
    if (view.step === 'ready' && held && !restarting) return { look: 'held', glyph: 'triangle-alert', label: 'Restart to update…', name: `Restart to update: ${held} Opens Settings`, title: `${words} is ready. ${held} Click to open Settings, where you can restart anyway.`, busy: false, does: 'settings' };
    if (view.step === 'ready') return { look: 'ready', glyph: 'circle-check', label: button.label, name: button.busy ? button.label : `Restart to update to ${words}`, title: button.title, busy: button.busy, does: 'restart' };
    // After a failed download or prepare the release is still offered: the control says so (the failure's own words already
    // say what to do) and the click tries again.
    if (view.failed) return { look: 'available', glyph: 'circle-alert', label: 'Try the update again', name: `Try the update to ${words} again`, title: view.failed, busy: false, does: 'update' };
    return { look: 'available', glyph: 'circle-arrow-down', label: 'Update available', name: button.label, title: `${words} is available. Click to download it and restart Central Knot. Your settings and data stay as they are.`, busy: false, does: 'update' };
  }
  if (view.available?.otherApp) {
    const offer = offeredTitle(view.available);
    // Plain "Central Knot" below is on purpose: scripts/build.mjs:44-53 renames it to the running build's own name (e.g.
    // "Replace Central Knot Alpha" in a packaged alpha, checked by scripts/alpha-check.mjs:67).
    if (view.reason?.key === 'linux') {
      return { look: 'elsewhere', glyph: 'circle-arrow-down', label: 'Update available', name: `${offer} is available. Open Settings`,
        title: `${offer} is available. It’s a separate AppImage, downloaded from its release page: in Settings, turn off Start at sign-in if it’s on, and quit Central Knot before opening the new AppImage. Click to open Settings.`, busy: false, does: 'settings' };
    }
    return { look: 'elsewhere', glyph: 'circle-arrow-down', label: 'Update available', name: `${offer} is available. Open its release page`,
      title: `${offer} is available. It’s a separate app: download the disk image from its release page, quit Central Knot, open the disk image, drag ${view.available.otherApp} into Applications, open it there, and choose Replace Central Knot if it offers that. Click to open its release page.`, busy: false, does: 'page' };
  }
  if (view.available && view.reason) {
    const words = tagWords(view.available.tag);
    // On Linux updating is downloading the new AppImage from the release's page, so the click opens that page.
    if (view.reason.key === 'linux') {
      return { look: 'elsewhere', glyph: 'circle-arrow-down', label: 'Update available', name: `${words} is available. Open its release page`,
        title: `${words} is available. ${view.reason.text} Click to open the release’s page.`, busy: false, does: 'page' };
    }
    return { look: 'elsewhere', glyph: 'circle-arrow-down', label: 'Update available', name: `${words} is available. Open Settings`, title: `${words} is available. ${view.reason.text} Open Settings for the release page.`, busy: false, does: 'settings' };
  }
  if (!view.tag || view.reason?.key === 'dev' || view.reason?.key === 'untagged') {
    return { look: 'off', glyph: 'arrow-down-to-line', label: 'Updates', name: 'Updates: open Settings', title: `${view.reason?.text ?? 'This build doesn’t update itself.'} Open Settings for the releases page.`, busy: false, does: 'settings' };
  }
  if (checking || view.checking) return { look: 'checking', glyph: 'refresh-cw', label: 'Checking…', name: 'Checking for updates', title: 'Checking GitHub for a newer release…', busy: true, does: 'check' };
  // What the last check found, said in the tooltip: nothing here is worth a mark of its own (Central Knot tries again by itself).
  const found = view.failed ?? view.checked?.failed ?? (view.checked ? 'Up to date.' : 'Central Knot checks for a newer release by itself.');
  return { look: 'check', glyph: 'arrow-down-to-line', label: 'Check for updates', name: 'Check for updates', title: `${found} Click to check now.`, busy: false, does: 'check' };
}

/** Settings' handoff sentence for another app's offered release, retained while a re-check runs or after one fails. */
export function otherAppOffer(view: UpdateView): string | undefined {
  const next = view.available;
  if (!next?.otherApp) return undefined;
  const about = view.reason?.key === 'linux'
    ? 'It’s a separate AppImage, downloaded from its release page: turn off Start at sign-in if it’s on, and quit Central Knot before opening the new AppImage.'
    : `It’s a separate app: download its disk image from the release page and drag ${next.otherApp} into Applications.`;
  return `${offeredTitle(next)} is available. ${about}`;
}

/**
 * The Settings row's line about the last check or update, or nothing before the first check. `page`: the release the line is
 * about, for its link. For the whole launch that follows an update the line says so, with that release's notes: the status
 * bar says it only until the first page switch.
 */
export function updateStatus(view: UpdateView): { text: string; tone: 'done' | 'info' | 'failure' | 'progress'; page?: string } | undefined {
  const page = view.available?.page;
  if (view.failed) return { text: view.failed, tone: 'failure', page };
  if (view.checking) return { text: 'Checking for updates…', tone: 'progress', page };
  // The newest check failing is said even when an earlier one found a release: it is still offered.
  if (view.checked?.failed && !view.step) return { text: view.checked.failed, tone: 'failure', page };
  if (view.available) {
    const other = otherAppOffer(view);
    if (other) return { text: other, tone: 'info', page };
    const words = tagWords(view.available.tag);
    if (view.step === 'downloading') return { text: `Downloading ${words}… ${Math.floor((view.progress ?? 0) * 100)}%`, tone: 'progress', page };
    if (view.step === 'installing') return { text: `Preparing ${words}…`, tone: 'progress', page };
    if (view.step === 'ready') return { text: `${words} is ready. It’s installed when Central Knot restarts.`, tone: 'info', page };
    return { text: view.reason ? `${words} is available.` : `${words} is available. Updating downloads it and restarts Central Knot.`, tone: 'info', page };
  }
  if (view.updated) return { text: `Updated to ${tagWords(view.updated.tag)}${view.checked ? ', the newest release' : ''}.`, tone: 'done', page: view.updated.page };
  if (view.checked) return { text: 'Up to date.', tone: 'done' };
  return undefined;
}

/** A check that failed, in plain words: the person can do nothing about GitHub's limit but wait; Central Knot tries again. */
export function checkFailure(failure: { status?: number; limited?: boolean; offline?: boolean }): string {
  if (failure.limited) return 'Couldn’t check for updates: GitHub is limiting requests for now. Central Knot tries again later.';
  if (failure.offline || !failure.status) return 'Couldn’t check for updates: GitHub couldn’t be reached. Central Knot tries again later.';
  return `Couldn’t check for updates: GitHub answered ${failure.status}. Central Knot tries again later.`;
}

/** Why an update stopped, in plain words. The installed app is untouched in every case: the old copy is replaced only at the restart. */
export function updateFailure(stage: 'download' | 'install', error: string): string {
  const kept = 'Central Knot wasn’t changed.';
  if (stage === 'download') return `The download didn’t finish. ${kept} Try again.`;
  if (/code ?sign|signature|requirement/i.test(error)) return `The download isn’t signed by Central Knot’s developer, so it wasn’t installed. ${kept}`;
  return `The update couldn’t be prepared. ${kept} Try again, or download it from the release page.`;
}

/**
 * The wait for the update to be prepared ran out. Nothing has changed, but the preparing can't be called off: if it still
 * finishes, the update is offered as ready then, and whichever way it went, the next launch says.
 */
export const prepareUnfinished = 'Preparing the update is taking too long. Central Knot hasn’t changed. If it still finishes, Central Knot offers the restart then; otherwise try again later.';
