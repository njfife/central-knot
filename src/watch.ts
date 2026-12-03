// Recursive folder watcher for skills and agents roots (main.ts startWatching); non-recursive watches (watchFor, settings
// and plugin-record folders) stay in main.ts. Off Linux this calls Node's recursive watch unchanged; on Linux it keeps one
// non-recursive watcher per real directory path within one root, covering subdirectories, linked directories outside the
// root, and (non-recursively) the parent directory of any linked file (which nudges on any change in that directory). Each
// event in a watched tree directory lists that directory again with a stat per entry.
// The watched root itself: if readable at start, then chmod 000 and readable again, its inotify handle stays open, drops its
// children while unreadable and re-attaches them on the mode-change event. If missing or unreadable at start, or removed or
// replaced while open, nothing here watches its parent (a root renamed aside keeps nudging until close, which only prompts
// another read): main.ts calls startWatching again only on selectHome, toolsChangedHere or watchFor (not Refresh), so until
// then the 20 s poll (Automatic sync on) or Refresh (Sync off) reads it.
import { lstatSync, readdirSync, realpathSync, statSync, watch, type FSWatcher } from 'node:fs';
import { dirname, join } from 'node:path';

interface Entry {
  watcher: FSWatcher;
  deep: boolean;
  /** Child entry name -> target real directory (every link that reaches a watched directory, not only first-attached). */
  children: Map<string, string>;
}

/** Real directory to watch for `path`: a directory or directory link (`deep: true`), or a linked file's parent (`deep: false`). */
function targetOf(path: string): { real: string; deep: boolean } | undefined {
  try {
    const link = lstatSync(path);
    const info = link.isSymbolicLink() ? statSync(path) : link;
    if (info.isDirectory()) return { real: realpathSync(path), deep: true };
    if (link.isSymbolicLink() && info.isFile()) return { real: dirname(realpathSync(path)), deep: false };
    return undefined;
  } catch { return undefined; }
}

/** Watches `root`, every readable directory reached from it (including linked targets outside `root`), and each linked file's parent. */
export function watchTree(root: string, onEvent: () => void): { close(): void } {
  if (process.platform !== 'linux') return watch(root, { recursive: true, persistent: false }, () => onEvent());
  const watchers = new Map<string, Entry>();
  let closed = false;

  const closeEntry = (real: string): void => {
    const entry = watchers.get(real);
    if (!entry) return;
    watchers.delete(real);
    try { entry.watcher.close(); } catch { /* already closed */ }
  };

  // Mark-and-sweep from `realRoot`: handles stay while any entry reaches them, and unlinked cycles drop cleanly.
  const prune = (): void => {
    const keep = new Set(realRoot && watchers.has(realRoot) ? [realRoot] : []);
    for (const real of keep) {
      for (const child of watchers.get(real)!.children.values()) if (watchers.has(child)) keep.add(child);
    }
    for (const real of [...watchers.keys()]) if (!keep.has(real)) closeEntry(real);
  };

  /** Lists `dir` again and updates its watchers. `changed`: undefined on initial scan, null on unknown entry, or an entry name. */
  const relist = (dir: string, entry: Entry, changed?: string | null): void => {
    let list: string[];
    try { list = readdirSync(dir); } catch { list = []; }
    const next = new Map<string, string>(), deep = new Set<string>();
    for (const name of list) {
      const target = targetOf(join(dir, name));
      if (!target) continue;
      next.set(name, target.real);
      if (target.deep) deep.add(target.real);
    }
    for (const [name, prior] of entry.children) {
      if ((changed === null || name === changed) && prior === join(dir, name)) closeEntry(prior);
    }
    entry.children = next;
    prune();
    for (const real of new Set(next.values())) ensure(real, deep.has(real));
  };

  const ensure = (real: string, deep: boolean): void => {
    const existing = watchers.get(real);
    if (existing) {
      if (deep && !existing.deep) { existing.deep = true; relist(real, existing); }
      return;
    }
    let entry: Entry;
    try {
      const watcher = watch(real, { persistent: false }, (_event, name) => {
        if (closed || watchers.get(real) !== entry) return;
        onEvent();
        if (closed || watchers.get(real) !== entry || !entry.deep) return;
        relist(real, entry, name === null ? null : String(name));
      });
      entry = { watcher, deep, children: new Map() };
      watcher.on('error', () => { if (watchers.get(real) === entry) { closeEntry(real); prune(); } });
    } catch { return; }
    watchers.set(real, entry);
    if (deep) relist(real, entry);
  };

  const start = targetOf(root);
  const realRoot = start?.deep ? start.real : undefined;
  if (realRoot) ensure(realRoot, true);
  return { close() { closed = true; for (const real of [...watchers.keys()]) closeEntry(real); } };
}
