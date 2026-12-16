// Words and differences for the activity feed. Historical tool reports describe the action at that time.
// Current actions, retained library versions and recovery eligibility belong to historypage.ts.
import { folded, lineDiff, type Line } from './diff.ts';
import { h } from './dom.ts';
import { fallbackReason, UNCONFIRMED, SAID } from './mcpsignin.ts';
import { linkLabel } from './sourcelink.ts';
import { andList, fewNames, toolName } from './words.ts';
import type { IconName } from './icons.ts';
import type { Activity, HistoryEvent, PluginActivityReport, SigninEnd, SigninSaid } from './types.ts';

interface Description {
  name: string; text: string; glyph: IconName; details: string[];
  change?: { before: string | null; after: string | null };
}

const list = (names: string[]) => andList([...new Set(names)]);
const reported = (said?: SigninSaid) => {
  if (!said) return 'Not reported';
  switch (said.is) {
    case 'not-known': return 'Couldn’t tell';
    case 'needs-sign-in': return 'Needs sign-in';
    case 'expired': return 'Sign-in expired';
    case 'unread': return 'Unreadable answer · ' + said.line;
    case 'unreachable': return 'Couldn’t reach · ' + said.why;
    default: return SAID[said.is];
  }
};

function signInResult(end: SigninEnd) {
  if ('signedIn' in end) return 'Reported signed in';
  if ('failed' in end) return { missing: 'Command unavailable', stopped: 'Stopped', timeout: 'Timed out' }[end.failed];
  if ('notStarted' in end) return 'Didn’t start · ' + end.notStarted;
  if ('portInUse' in end) return `Port ${end.portInUse} was in use`;
  return 'unfinished' in end ? 'Sign-in didn’t finish' : fallbackReason(end);
}

const versions = (report: PluginActivityReport) => report.previousVersion && report.version && report.previousVersion !== report.version
  ? `${report.previousVersion} → ${report.version}` : report.version ?? (report.previousVersion ? 'Was ' + report.previousVersion : '');
const linked = (reports: PluginActivityReport[]) => reports.flatMap(report => report.linked ?? []);
export const linkedItems = (event: HistoryEvent) => event.activity?.kind === 'plugin' ? linked(event.activity.reports) : [];

function pluginResult(a: Extract<Activity, { kind: 'plugin' }>): Description {
  const installing = a.reports.length > 0 && a.reports.every(r => r.action.startsWith('install'));
  const operation = installing ? 'install' : 'update';
  const change = a.change;
  const trigger = change ? 'Manual plugin change' : a.trigger === 'check' ? 'Check requested' : (a.trigger === 'manual' ? 'Manual ' : 'Automatic ') + operation;
  const items = linked(a.reports);
  const targets = items.flatMap(item => item.destinations);
  const failed = !!a.stopped || a.reports.some(r => ['held', 'failed', 'not-known'].includes(r.outcome)) ||
    targets.some(t => t.outcome === 'failed' || t.outcome === 'held');
  const changed = a.reports.some(r => r.changed) || targets.some(t => t.outcome === 'written' || t.outcome === 'removed');
  // A linked-items read has a reporting tool even when it wrote only to other destinations.
  const tools = list([...a.reports.filter(r => !r.action.endsWith('items') && r.changed && r.tool !== change?.tool).map(r => toolName(r.tool)),
    ...targets.flatMap(t => t.harness && (t.outcome === 'written' || t.outcome === 'removed') ? [toolName(t.harness)] : [])]);
  const results = a.reports.flatMap(r => [
    [toolName(r.tool), r.action.endsWith('items') ? 'Linked items' : 'Whole plugin', versions(r), r.message].filter(Boolean).join(' · '),
    ...r.notes ?? [],
  ]);
  const labels = { make: 'Added', link: 'Linked', update: 'Updated', wait: 'Waiting for a choice', merge: 'Merged',
    keep: 'Kept the edited copy', drop: 'Removed from the plugin', 'let-go': 'Now independent', take: 'Replaced with the plugin copy',
    another: 'From a different source', alike: 'Independent copy', differs: 'Different copy', deleted: 'Deleted', nothing: 'Unchanged', same: 'Unchanged' };
  const changes = items.flatMap(item => [[item.name, item.kind === 'mcp' ? 'MCP' : item.kind, item.answer && labels[item.answer]].filter(Boolean).join(' · '),
    ...item.destinations.map(d => [d.harness && toolName(d.harness), d.message || d.outcome].filter(Boolean).join(' · '))]);
  const where = change?.tool && toolName(change.tool);
  const whereScope = Array.isArray(change?.scope) ? list(change.scope.map(toolName)) : where;
  const choice = change && {
    on: Array.isArray(change.scope) ? 'Only in ' + list(change.scope.map(toolName)) : change.scope === 'all' ? 'Sync to all' : 'Turned on',
    off: 'Turned off', add: 'Added', 'keep-out': 'Kept out of ' + where,
    'let-in': Array.isArray(change.scope) ? 'Added one skill in ' + whereScope : 'Allowed in ' + where,
    uninstall: where ? 'Uninstalled from ' + where : 'Uninstalled', 'tool-off': 'Turned off in ' + where,
    'take-apart': 'Split into items', 'place-items': whereScope ? 'Put compatible items in ' + whereScope : 'Put compatible items',
    'remove-items': whereScope ? 'Removed individual items from ' + whereScope : 'Removed individual items',
    undo: 'Change undone',
  }[change.turn];
  const outcome = change ? failed ? 'Change incomplete' : changed || change.recorded ? choice : 'No changes reported'
    : failed ? installing ? 'Install incomplete' : 'Update incomplete' : changed ? installing ? 'Installed' : 'Updated' : 'No changes reported';
  const updated = items.filter(i => i.answer === 'make' || i.answer === 'update' || i.answer === 'take').map(i => i.name);
  return {
    glyph: 'puzzle', name: a.plugin,
    text: [outcome, list(a.reports.map(versions).filter(Boolean)), tools, fewNames(updated)].filter(Boolean).join(' · '),
    details: [trigger, linkLabel(a.source), ...results, ...changes, ...(a.stopped ? [a.stopped] : [])],
  };
}

export function activityWords(a: Activity): Description {
  switch (a.kind) {
    case 'hook': {
      const verb = !a.before ? 'added' : !a.after ? 'removed' : 'modified';
      const name = a.event === 'Hook setting' ? a.after ? 'Hooks disabled in settings' : 'Hooks re-enabled in settings' : `${a.event} hook ${verb}`;
      return { glyph: 'fishing-hook', name, text: ['In ' + toolName(a.tool), a.plugin, a.path.split(/[\/]/).pop()].filter(Boolean).join(' · '),
        details: ['Central Knot observed the settings change without running the hook.'], change: a };
    }
    case 'instructions': {
      const file = a.path?.split(/[\\/]/).pop();
      const title = { shared: 'Shared instructions saved', automatic: a.before === a.after ? 'Shared instructions synced' : 'Shared instructions changed', undo: 'Shared instructions restored',
        observed: `${file} ${a.after === null ? 'removed' : a.before === null ? 'created' : 'changed'}`,
        saved: `${file} saved`, restored: `${file} restored` }[a.action];
      const scope = a.readers?.length ? list(a.readers.map(toolName)) : a.tool ? toolName(a.tool) : '';
      const where = list((a.written ?? []).flatMap(w => (w.readers ?? [w.tool]).map(toolName)));
      const held = list((a.left ?? []).map(w => toolName(w.tool)));
      const text = [scope && (a.action === 'automatic' || a.action === 'shared' ? 'From ' : 'In ') + scope, where && where !== scope && 'Written to ' + where, held && 'Skipped ' + held, a.problem && 'Needs attention'].filter(Boolean).join(' · ');
      return { glyph: 'file-text', name: title, text: text || 'Central Knot', change: a, details: [
        ...(a.action === 'automatic' ? ['Automatic sync'] : []),
        ...(a.left ?? []).map(t => toolName(t.tool) + ' · ' + ({ failed: 'Write failed', edited: 'Edited separately', 'left-out': 'Left out' })[t.why]),
        ...(a.local?.length ? ['Local text kept in ' + list(a.local.map(toolName))] : []), ...(a.problem ? [a.problem] : []),
      ] };
    }
    case 'plugin': return pluginResult(a);
    case 'plugin-check': return { glyph: 'puzzle', name: 'Plugin check',
      text: a.stopped ? 'Stopped' : a.unread.length ? 'Some sources unavailable'
        : a.available === undefined ? 'No updates applied' : a.available ? a.available + (a.available === 1 ? ' plugin update available' : ' plugin updates available') : 'No updates available',
      details: a.stopped ? [a.stopped] : ['No updates applied', ...a.unread.map(source => 'Couldn’t read ' + source),
        ...(a.waiting ? ['Pending placements for new tools · ' + a.waiting] : [])] };
    case 'signin': return { glyph: 'plug', name: `${a.name} sign-in`, text: toolName(a.tool) + ' · ' + signInResult(a.end),
      details: [...('unfinished' in a.end ? [a.end.unfinished] : []), ...(a.end.unconfirmed ? [UNCONFIRMED] : [])] };
    case 'check': {
      const answer = a.answer;
      // The tool answers by name. A shared name cannot establish a result for either enabled copy.
      const counts = new Map<string, number>();
      for (const name of a.names) counts.set(name, (counts.get(name) ?? 0) + 1);
      // Lead with the server that needs attention even if the first one is connected.
      let attention: string | undefined;
      const reports = 'servers' in answer ? Array.from(counts, ([name, count]) => {
        const said = Object.hasOwn(answer.servers, name) ? answer.servers[name] : undefined;
        const off = a.off?.includes(name);
        const line = name + ' · ' + (count > 1 ? 'Ambiguous name' : off ? 'Off in ' + toolName(a.tool) : reported(said));
        if (count > 1 || (!off && ['needs-sign-in', 'expired', 'unread', 'unreachable'].includes(said?.is ?? ''))) attention ??= line;
        return line;
      })
        : ['fallback' in answer ? fallbackReason(answer) : 'unreadable' in answer ? 'Unreadable answer · ' + answer.unreadable
          : answer.failed === 'timeout' ? 'Timed out' : 'Command unavailable'];
      return { glyph: 'plug', name: `${toolName(a.tool)} MCP check`, text: reports[0] ? (attention ?? reports[0]) + (reports.length > 1 ? ` · +${reports.length - 1} more` : '') : 'No servers reported',
        details: [...reports, ...(answer.unconfirmed ? [UNCONFIRMED] : [])] };
    }
    default: return { glyph: 'history', name: 'Other activity', text: 'Recorded by a newer version of Central Knot.', details: [] };
  }
}

type Comparison = NonNullable<Description['change']>;
const comparisons = new WeakMap<Comparison, Line[]>();
/** Trim shared edges before the quadratic comparison. Bound the work even on wholesale replacements. */
function changedLines(change: Comparison): Line[] {
  const known = comparisons.get(change);
  if (known) return known;
  const split = (text: string | null) => text ? text.replace(/\n$/, '').split('\n') : [];
  const a = split(change.before), b = split(change.after);
  let start = 0, end = 0;
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a.at(-end - 1) === b.at(-end - 1)) end++;
  const cut = (lines: string[]) => lines.slice(start, lines.length - end);
  const from = cut(a), to = cut(b);
  const join = (lines: string[]) => lines.length ? lines.join('\n') + '\n' : '';
  const edits = from.length * to.length > 500_000 || !from.length || !to.length
    ? [...from.map(text => ({ kind: 'removed' as const, text })), ...to.map(text => ({ kind: 'added' as const, text }))]
    : lineDiff(join(from), join(to));
  comparisons.set(change, edits);
  return edits;
}

export const changedText = (change: Comparison) => changedLines(change).filter(line => line.kind !== 'same').map(line => line.text).join('\n');

export function eventDiff(id: string, change: Comparison) {
  const { before, after } = change;
  if (before === after) return null;
  const edits = changedLines(change);
  if (!edits.length) return h('div', {}, before === null ? 'Empty file created' : after === null ? 'Empty file removed'
    : before.endsWith('\n') ? 'Final newline removed' : 'Final newline added');
  return h('pre.event-code.ins-diff', { id: `history-diff-${id}`, tabindex: 0, 'aria-label': 'What changed' },
    folded(edits, false).map(line => line.kind === 'fold' ? h('span.ins-fold-static', {}, `… ${line.count} unchanged lines\n`)
      : h(`span.ins-line.ins-${line.kind}`, {}, h('span.ins-mark', {}, line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ''),
        h('span.ins-code', {}, line.text + '\n'))));
}
