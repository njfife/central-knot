// Observe managed files in main.ts's existing serialized pass. First sight establishes a baseline, never
// evidence of an edit. No independent timer, hook execution or extra on-disk record. History owns retention.
// sessionSettings calls back with the declarations it parsed, including non-command hooks and their matchers.
import { randomUUID } from 'node:crypto';
import type { PluginDone } from './pluginplan.ts';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { recordActivity } from './history.ts';
import { instructionFiles } from './instructions.ts';
import { installedCopies } from './plugins.ts';
import { takesPlugins } from './presence.ts';
import { sessionSettings } from './pluginitems.ts';
import { errorCode, landingOf, sha256, type ShareContext } from './share.ts';
import type { Activity, HarnessId, InstructionActivity, InstructionWrite, PluginChange, Snapshot } from './types.ts';

type Declarations = Map<string, { path: string; event: string; text: string }>;
type Files = Map<string, string | null>;
// JSON object order and whitespace are immaterial. Array order, including order of commands, matters.
const asText = (value: unknown) => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v, 2);

async function hooks(tool: HarnessId, root: string, previous: Declarations | undefined, changes: Activity[]) {
  const current: Declarations = new Map();
  const remember = (path: string, event: string, value: unknown) => current.set(JSON.stringify([path, event]), { path, event, text: asText(value) });
  const read = await sessionSettings(tool, root, undefined, (path, declarations) => {
    for (const [event, entries] of Object.entries(declarations)) remember(path, event, entries);
  });
  if (read.ownHooksUnread?.length) return previous;
  if (read.ownHooksDisabled) remember(join(root, tool === 'codex-cli' ? 'config.toml' : 'settings.json'), 'Hook setting', read.ownHooksDisabled);
  hookChanges(tool, previous, current, changes);
  return current;
}

function hookChanges(tool: HarnessId, previous: Declarations | undefined, current: Declarations, changes: Activity[], plugin?: string) {
  if (previous) for (const key of new Set([...previous.keys(), ...current.keys()])) {
    const was = previous.get(key), now = current.get(key);
    if (was?.text === now?.text) continue;
    const { path, event } = (was ?? now)!;
    changes.push({ kind: 'hook', tool, path, event, plugin, before: was?.text ?? '', after: now?.text ?? '' });
  }
}

// Ask the pass's cached read, not another marketplace scan. An install at a different path is a
// new copy, not evidence that somebody changed the declarations at the old path.
async function pluginHooks(ctx: ShareContext, tools: HarnessId[], previous: Map<string, Declarations>, changes: Activity[]) {
  const seen = new Map<string, Declarations>();
  for (const tool of tools.filter(takesPlugins)) {
    const reading = { home: ctx.home, overrides: ctx.overrides, dataDir: '', binaries: {}, reads: ctx.reads };
    for (const { plugin, marketplace, state, contents } of await installedCopies(reading, tool)) {
      if (state.state !== 'installed') continue;
      const id = JSON.stringify([tool, marketplace, plugin, state.path]);
      const was = previous.get(id);
      if (!contents || contents.hooksUnread?.length) { if (was) seen.set(id, was); continue; }
      const current: Declarations = new Map();
      for (const { file: path, entries } of contents.hookDeclarations ?? []) {
        for (const [event, value] of Object.entries(entries)) {
          const key = JSON.stringify([path, event]);
          const text = [current.get(key)?.text, asText(value)].filter(Boolean).join('\n');
          current.set(key, { path, event, text });
        }
      }
      hookChanges(tool, was, current, changes, plugin + '@' + marketplace);
      seen.set(id, current);
    }
  }
  return seen;
}

/**
 * Pass a completed instruction result as `save` in the same turn to record its exact scope once. An
 * intervening edit that no longer matches the confirmed write is left for observation as a separate change.
 */
export function configurationObserver() {
  let open: string | undefined, installed = new Map<string, Declarations>();
  let files: Files = new Map(), declarations = new Map<string, Declarations>();
  return async (ctx: ShareContext, snapshots: Snapshot[], managed: HarnessId[], save?: InstructionActivity, covered: InstructionWrite[] = []) => {
    if (open !== ctx.home) { files.clear(); declarations.clear(); installed.clear(); open = ctx.home; }
    const changes: Activity[] = save ? [save] : [];
    const next: Files = new Map(), seen = new Map<string, Declarations>();
    try {
      const written = new Map(await Promise.all([...covered, ...save?.written ?? []].map(async file => [await landingOf(file.path) ?? file.path, file.afterHash] as const)));
      if (save?.path && save.sourceHash !== undefined) {
        const origin = await landingOf(save.path) ?? save.path;
        if (!written.has(origin)) written.set(origin, save.sourceHash);
      }
      const observed = new Map<string, InstructionActivity>();
      for (const { harness: tool, root } of snapshots.filter(s => managed.includes(s.harness))) {
        for (const name of instructionFiles[tool]) {
          const path = join(root, name);
          const after = await readFile(path, 'utf8').catch(error => errorCode(error) === 'ENOENT' ? null : undefined);
          const before = files.get(path);
          if (after === undefined) {
            if (before !== undefined) next.set(path, before);
            continue;
          }
          next.set(path, after);
          if (before === undefined || after === before) continue;
          const physical = await landingOf(path) ?? path;
          if (written.get(physical) === (after === null ? '' : sha256(after))) continue;
          const existing = observed.get(physical);
          if (existing && existing.after === after && existing.before === before) existing.readers?.push(tool);
          else {
            const fact: InstructionActivity = { kind: 'instructions', action: 'observed', path, tool, readers: [tool], before, after };
            observed.set(physical, fact);
            changes.push(fact);
          }
        }
        if (tool !== 'claude-cli' && tool !== 'copilot-cli' && tool !== 'codex-cli') continue;
        const key = JSON.stringify([tool, root]);
        const own = await hooks(tool, root, declarations.get(key), changes);
        if (own) seen.set(key, own);
      }
      files = next;
      declarations = seen;
      if (ctx.reads) installed = await pluginHooks(ctx, managed, installed, changes);
    } catch (error) {
      ctx.log?.(`Could not observe configuration: ${String(error)}`);
    }
    return recordActivity(ctx, changes);
  };
}

/** The asked/automatic distinction comes from the caller, never from a translated message. */
export function pluginActivities(done: PluginDone[], trigger: 'manual' | 'automatic' | 'check', run: string = randomUUID(),
  stopped?: string, target?: { source: string; plugin: string; change?: PluginChange }): Activity[] {
  const change = target?.change;
  const facts = done.flatMap(({ action, source, plugin, report }): Activity[] => {
    if (report.skipped) return [];
    if (!change && action !== 'update' && action !== 'update-items' && action !== 'install' && action !== 'install-items') return [];
    const { tool, outcome, changed, message, notes, previousVersion, version, linked } = report;
    const changedItem = linked?.some(item => item.history || item.destinations.some(d => ['written', 'removed', 'failed', 'held'].includes(d.outcome)));
    if (trigger === 'automatic' && !changed && !notes?.length && !changedItem && (outcome === 'updated' || outcome === 'installed')) return [];
    return [{ kind: 'plugin', trigger, run, source, plugin, ...(change && { change }),
      reports: [{ action, tool, outcome, changed, message, notes, previousVersion, version, linked }] }];
  });
  if (target && (stopped || (change?.recorded && !facts.length)))
    facts.push({ kind: 'plugin', trigger, run, ...target, reports: [], ...(stopped && { stopped }) });
  return facts;
}
