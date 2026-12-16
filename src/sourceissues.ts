// Dismissals belong to this app, one home and one reader. Only the fingerprints are saved in app-settings.json.
// A retry time or another failed attempt doesn't change an issue. A different diagnosis or a successful read ends it.
import { sha256 } from './share.ts';
import type { ReadIssue, SourceView } from './types.ts';
import { strings } from './values.ts';

export function sourceIssues(scope: string, saved: unknown, save: (ids: string[]) => Promise<void>, failed: (error: unknown) => void) {
  const dismissed = new Set(strings(saved));
  let current = new Set<string>();
  // The first half lets one completed fetch retire just its own issues, even while others have yet to run.
  const status = (issueId: string): ReadIssue => ({ issueId, ...(dismissed.has(issueId) ? { dismissed: true } : {}) });
  const issue = (source: string, cause: string) => status(`${sha256(source)}-${sha256(JSON.stringify([scope, cause]))}`);
  // Only a completed read proves recovery. A partial listing, startup or switching the reader off proves nothing.
  function observe(ids: string[], resolved: (source: string) => boolean) {
    current = new Set(ids);
    let changed = false;
    for (const id of dismissed) {
      if (!current.has(id) && resolved(id.split('-')[0])) { dismissed.delete(id); changed = true; }
    }
    if (changed) void save([...dismissed]).catch(failed);
  }
  return {
    issue, status,
    plugins(ids: string[], finished?: string, listed?: () => string[]) {
      const checked = dismissed.size && finished && sha256(finished);
      const present = listed && dismissed.size ? new Set(listed().map(sha256)) : undefined;
      observe(ids, key => key === checked || !!present && !present.has(key));
    },
    library(sources: SourceView[]) {
      const ids: string[] = [];
      for (const source of sources) {
        for (const kind of ['problem', 'unread'] as const) {
          if (!source[kind]) continue;
          const entry = issue(JSON.stringify([source.id, source.repository, source.ref, source.folder, kind]), source[kind]);
          (source.issues ??= {})[kind] = entry;
          ids.push(entry.issueId);
        }
      }
      observe(ids, () => true);
    },
    async set(id: string, dismiss: boolean) {
      if (!current.has(id)) throw new Error('This issue has changed.');
      if (dismissed.has(id) === dismiss) return;
      if (dismiss) dismissed.add(id); else dismissed.delete(id);
      try { await save([...dismissed]); }
      catch (error) {
        if (current.has(id)) { if (dismiss) dismissed.delete(id); else dismissed.add(id); }
        throw error;
      }
    },
  };
}
export type SourceIssues = ReturnType<typeof sourceIssues>;
