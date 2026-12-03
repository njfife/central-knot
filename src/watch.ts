// Recursive folder watcher for skills and agents roots (main.ts startWatching); non-recursive watches (watchFor, settings
// and plugin-record folders) stay in main.ts. Off Linux this calls Node's recursive watch unchanged; on Linux it keeps one
// non-recursive watcher per real directory path within one root: subdirectories, linked directories outside the root, and
// (non-recursively) a linked file's parent directory (nudging on any change there; if also reached as a folder, its inner
// watches stay after that folder link goes, costing at most an extra read). Meant for a few hundred folders: each relist
// does one readdir, an lstat per entry, a stat per link, a realpath per folder or linked file kept (plus lstat on a linked
// file's parent), and a walk of the map (also on new deep folders, upgrades, replacements and errors).
// Each entry remembers the device and inode it opened and checks its path on its own event, reopening on what is there now
// or dropping with its children if nothing is (covering replaced folders, linked targets, and a root replaced in place).
// The watched root: chmod 000 then readable keeps its handle and re-attaches children; removed or renamed aside, its event
// drops it (a root symlink renamed aside while its target stays keeps nudging until close, only an extra read). Missing or
// unreadable at start, or recreated after dropping, nothing here watches its parent (unless a linked file selects it):
// main.ts calls startWatching only on selectHome, toolsChangedHere or watchFor (not Refresh), so the 20 s poll (Sync on)
// or Refresh (Sync off) reads it.
import { lstatSync, readdirSync, realpathSync, statSync, watch, type FSWatcher } from 'node:fs';
import { dirname, join } from 'node:path';

interface Entry {
  watcher: FSWatcher;
  deep: boolean;
  /** `${dev}:${ino}` of the real directory this handle opened. */
  id: string;
  /** Target real directories reached directly from this directory (every link, not only first-attached). */
  children: Set<string>;
}

/** Real directory to watch for `path`: a directory or directory link (`deep: true`), or a linked file's parent (`deep: false`). */
function targetOf(path: string): { real: string; deep: boolean; id: string } | undefined {
  try {
    const link = lstatSync(path);
    const info = link.isSymbolicLink() ? statSync(path) : link;
    if (info.isDirectory()) return { real: realpathSync(path), deep: true, id: `${info.dev}:${info.ino}` };
    if (!link.isSymbolicLink() || !info.isFile()) return undefined;
    const real = dirname(realpathSync(path));
    const parent = lstatSync(real);
    return parent.isDirectory() ? { real, deep: false, id: `${parent.dev}:${parent.ino}` } : undefined;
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
      for (const child of watchers.get(real)!.children) if (watchers.has(child)) keep.add(child);
    }
    for (const real of [...watchers.keys()]) if (!keep.has(real)) closeEntry(real);
  };

  /** Lists `dir` again and updates its watchers. */
  const relist = (dir: string, entry: Entry): void => {
    let list: string[];
    try { list = readdirSync(dir); } catch { list = []; }
    const targets = new Map<string, { real: string; deep: boolean; id: string }>();
    for (const name of list) {
      const target = targetOf(join(dir, name));
      if (!target) continue;
      const seen = targets.get(target.real);
      if (!seen || (target.deep && !seen.deep)) targets.set(target.real, target);
    }
    entry.children = new Set(targets.keys());
    prune();
    for (const target of targets.values()) ensure(target.real, target.deep, target.id);
  };

  const ensure = (real: string, deep: boolean, id: string): void => {
    const existing = watchers.get(real);
    if (existing && existing.id === id) {
      if (deep && !existing.deep) { existing.deep = true; relist(real, existing); }
      return;
    }
    if (existing) { closeEntry(real); prune(); }
    let entry: Entry;
    try {
      const watcher = watch(real, { persistent: false }, () => {
        if (closed || watchers.get(real) !== entry) return;
        onEvent();
        if (closed || watchers.get(real) !== entry) return;
        const now = targetOf(real);
        if (!now?.deep || now.real !== real) { closeEntry(real); prune(); return; }
        if (now.id !== entry.id) { ensure(real, entry.deep, now.id); return; }
        if (entry.deep) relist(real, entry);
      });
      entry = { watcher, deep, id, children: new Set() };
      watcher.on('error', () => { if (watchers.get(real) === entry) { closeEntry(real); prune(); } });
    } catch { return; }
    watchers.set(real, entry);
    if (deep) relist(real, entry);
  };

  const start = targetOf(root);
  const realRoot = start?.deep ? start.real : undefined;
  if (start?.deep) ensure(start.real, true, start.id);
  return { close() { closed = true; for (const real of [...watchers.keys()]) closeEntry(real); } };
}
