// Small checks on values whose shape isn't trusted: JSON from a marketplace.json, a plugin.json or a tool's settings, and
// sources or links a person or a catalog gave. Each returns a safe default instead of throwing. No Node imports, so the
// renderer can use them too.

/**
 * The product's own name, for what is written outside the app and must read the same from every build: the markers in a
 * tool's instruction file, a commit's author and message. It is also the standard app's name as an alpha shows it (the
 * owner of a home the standard app syncs, updates.ts lineApp), and the start of the alpha's own name. A custom build or an
 * alpha is renamed by replacing the name's plain spelling in the built code (scripts/build.mjs), so it is put together here
 * and that renaming leaves it as it is.
 */
export const PRODUCT = ['Central', 'Knot'].join(' ');

/** The standard app's identity: the system's name for it, and the name a sync record gives it as its owner. */
export const STANDARD_BUILD = 'com.centralknot.firstlook';

/** How long main waits after a folder-watcher event before running a background pass (main.ts nudge). */
export const DEBOUNCE_MS = 1_500;

/** A string, or '' for anything else. */
export const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A list of strings from one string or an array of them; undefined when it is neither. */
export const strings = (value: unknown): string[] | undefined => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined);

/** A plain object (not null, not an array), or undefined. */
export const record = (value: unknown): Record<string, unknown> | undefined => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined);
/** A plain record (as JSON gives one: no Date, Map or class instance), or undefined. */
export const plainRecord = (value: unknown): Record<string, unknown> | undefined => {
  const found = record(value), proto = found && Object.getPrototypeOf(found);
  return found && (proto === Object.prototype || proto === null) ? found : undefined;
};
/** Whether `value` is an array whose every slot, read index by index, passes `test`: a hole (which `every` passes over) doesn't. */
export function everySlot<T>(value: unknown, test: (slot: unknown) => slot is T): value is T[];
export function everySlot(value: unknown, test: (slot: unknown) => boolean): boolean;
export function everySlot(value: unknown, test: (slot: unknown) => boolean): boolean {
  if (!Array.isArray(value)) return false;
  for (let at = 0; at < value.length; at++) if (!(at in value) || !test(value[at])) return false;
  return true;
}

/**
 * A file's text read as a JSON object (main.ts loadAppSettings); undefined where it is not one: empty, cut short, not JSON, a
 * list. Its fields are kept as they are, a field of the wrong type too: each reader checks its own.
 */
export const jsonObject = (text: string): Record<string, unknown> | undefined => { try { return record(JSON.parse(text)); } catch { return undefined; } };

/** "owner/repo" for a GitHub repository written as owner/repo or its https URL (with or without .git); else undefined. */
export function githubRepo(source: string): string | undefined {
  const trimmed = source.trim();
  // "./market" and "../market" are relative folders, never a GitHub owner.
  if (/^[\w.-]+\/[\w.-]+$/.test(trimmed) && !/^\.\.?\//.test(trimmed)) return trimmed;
  return /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(trimmed)?.[1];
}

/** Text without a leading byte-order mark (Windows editors add one; JSON.parse refuses it). */
export const withoutBom = (text: string) => text.replace(/^\uFEFF/, '');

/** The items of `value` (a list from a request or a file) that are among `allowed`, in their order; [] for anything else. */
export const onlyAllowed = <T extends string>(value: unknown, allowed: readonly T[]): T[] => (Array.isArray(value) ? value.filter((item): item is T => allowed.includes(item as T)) : []);

/** True for an https link with no spaces: the only kind Central Knot opens or reads a repository from. */
export const isHttps = (value: unknown): value is string => typeof value === 'string' && /^https:\/\/\S+$/.test(value);

/** True when a marketplace source names a folder on this computer (an absolute path), not a URL or owner/repo. */
export const isFolder = (source: string) => /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(source.trim());

/** Git hosts whose repository paths ignore case (github.com/Owner/Repo is github.com/owner/repo). */
const CASELESS_HOSTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org']);
/** One spelling for one repository or folder, so the same repository is recognised however it was typed (MKT-07); a folder is compared as spelled unless `resolveFolder` is given. */
export function sourceKey(value: string, resolveFolder?: (folder: string) => string): string {
  let text = value.trim();
  if (isFolder(text)) return resolveFolder ? resolveFolder(text) : text.replace(/[\\/]+$/, '') || text;
  const repo = githubRepo(text);
  if (repo) return `github.com/${repo.toLowerCase()}`;
  const scp = text.match(/^([\w.-]+)@([\w.-]+):(.+)$/);
  if (scp) text = `ssh://${scp[1]}@${scp[2]}/${scp[3]}`;
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase();
    const path = url.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
    // Only hosts known to ignore case in repository paths fold it; on any other server /Team/tools and /team/tools may be two repositories.
    return `${host}${url.port ? `:${url.port}` : ''}/${CASELESS_HOSTS.has(host) ? path.toLowerCase() : path}`;
  } catch { return text; }
}
/** Whether two spellings name one repository or folder (sourceKey; folders are compared as spelled here, without resolving links). */
export const sameSource = (first: string, second: string): boolean => sourceKey(first) === sourceKey(second);

/** An agent's or command's name from its file's name: without `.md`, and without Copilot's `.agent.md` (`reviewer.agent.md` is `reviewer`). */
export const nameOfFile = (file: string) => file.replace(/\.md$/, '').replace(/\.agent$/, '');

/** A marketplace, plugin or skill name the tools accept, that can't be read as an option: letters, digits, dot, dash, underscore. */
export const SAFE_NAME = /^[\w][\w.-]{0,199}$/;

/** Orders two versions: as semantic versions when both are (pre-releases by semver's rules), otherwise as text (as Codex orders its cached plugin versions). */
export function compareVersions(first: string, second: string): number {
  const parse = (text: string) => /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text);
  const [a, b] = [parse(first), parse(second)];
  if (!a || !b) return first < second ? -1 : first > second ? 1 : 0;
  for (const part of [1, 2, 3]) { const diff = Number(a[part]) - Number(b[part]); if (diff) return diff; }
  // A pre-release comes before its release; pre-releases compare part by part, numbers as numbers and below words.
  if (a[4] === b[4]) return 0;
  if (!a[4] || !b[4]) return a[4] ? -1 : 1;
  const [left, right] = [a[4].split('.'), b[4].split('.')];
  for (let at = 0; at < Math.min(left.length, right.length); at++) {
    const [x, y] = [left[at]!, right[at]!];
    if (x === y) continue;
    const [xn, yn] = [/^\d+$/.test(x), /^\d+$/.test(y)];
    if (xn && yn) return Number(x) - Number(y);
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return left.length - right.length;
}

/** Whether a name is a Git commit hash or a prefix of one (7 to 40 hex digits, at least one a letter, so 20250101 is not). */
export const isCommitHash = (name: string) => /^(?=\d*[a-f])[0-9a-f]{7,40}$/i.test(name);

/** A build for display: a pre-release cut to its first word ("1.0.102-0.unstable.r4177…" is "1.0.102-unstable"). */
export const shortBuild = (version: string) => version.replace(/^(\d+\.\d+\.\d+)-(?:\d+\.)?([A-Za-z]+)[.\w-]*$/, '$1-$2');
