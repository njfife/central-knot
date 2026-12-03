// Recursive folder watcher for skills and agents roots (main.ts startWatching); non-recursive watches (watchFor, settings
// and plugin-record folders) stay in main.ts. Off Linux this calls Node's recursive watch unchanged; on Linux it keeps one
// non-recursive watcher per real directory path so unreadable folders neither throw EACCES nor drop readable siblings.
// The watched root itself: if readable at start, then chmod 000 and readable again, its inotify handle stays open, drops its
// children while unreadable and re-attaches them on the mode-change event. If missing or unreadable at start, or removed or
// replaced while open, nothing here watches its parent: main.ts calls startWatching again only on selectHome,
// toolsChangedHere or watchFor (not Refresh), so until then the 20 s poll (Automatic sync on) or Refresh (Sync off) reads it.
import { readdirSync, realpathSync, statSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';

interface Entry { watcher: FSWatcher; children: Map<string, string> }

/** Real path of `path` when it resolves to a directory, else undefined (follows links via statSync + realpathSync). */
function realDir(path: string): string | undefined {
  try { return statSync(path).isDirectory() ? realpathSync(path) : undefined; } catch { return undefined; }
}

/** Watches `root` and every readable directory under it, calling `onEvent` on changes. */
export function watchTree(root: string, onEvent: () => void): { close(): void } {
  if (process.platform !== 'linux') return watch(root, { recursive: true, persistent: false }, () => onEvent());
  const watchers = new Map<string, Entry>();
  let closed = false;

  const drop = (real: string): void => {
    const entry = watchers.get(real);
    if (!entry) return;
    watchers.delete(real);
    try { entry.watcher.close(); } catch { /* already closed */ }
    for (const child of entry.children.values()) drop(child);
  };

  const sync = (dir: string, entry: Entry, changed?: string | null): void => {
    let list: string[];
    try { list = readdirSync(dir); } catch { list = []; }
    const next = new Map<string, string>();
    for (const name of list) {
      const childReal = realDir(join(dir, name));
      if (childReal) next.set(name, childReal);
    }
    for (const [name, childReal] of [...entry.children]) {
      if (changed === null || name === changed || next.get(name) !== childReal || !watchers.has(childReal)) {
        entry.children.delete(name);
        drop(childReal);
      }
    }
    for (const [name, childReal] of next) {
      if (!watchers.has(childReal) && attach(childReal)) entry.children.set(name, childReal);
    }
  };

  const attach = (real: string): boolean => {
    let entry: Entry;
    try {
      const watcher = watch(real, { persistent: false }, (_event, name) => {
        if (closed || watchers.get(real) !== entry) return;
        onEvent();
        if (closed || watchers.get(real) !== entry) return;
        sync(real, entry, name === null ? null : String(name));
      });
      entry = { watcher, children: new Map() };
      watcher.on('error', () => { if (watchers.get(real) === entry) drop(real); });
    } catch { return false; }
    watchers.set(real, entry);
    sync(real, entry);
    return true;
  };

  const realRoot = realDir(root);
  if (realRoot) attach(realRoot);
  return { close() { closed = true; for (const real of [...watchers.keys()]) drop(real); } };
}
