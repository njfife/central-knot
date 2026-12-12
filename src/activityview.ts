// Words and differences for Recent events. Historical tool reports describe the action at that time.
// Current actions, retained library versions and recovery eligibility belong to historypage.ts.
import { folded, lineDiff } from './diff.ts';
import { h } from './dom.ts';
import { UNCONFIRMED, SAID } from './mcpsignin.ts';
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
  return 'unfinished' in end ? 'Sign-in didn’t finish' : end.reason;
}

const versions = (report: PluginActivityReport) => report.previousVersion && report.version && report.previousVersion !== report.version
  ? `${report.previousVersion} → ${report.version}` : report.version ?? (report.previousVersion ? 'Was ' + report.previousVersion : '');
const linked = (reports: PluginActivityReport[]) => reports.flatMap(report => report.linked ?? []);
export const linkedItems = (event: HistoryEvent) => event.activity?.kind === 'plugin' ? linked(event.activity.reports) : [];

function pluginResult(a: Extract<Activity, { kind: 'plugin' }>): Description {
  const trigger = { manual: 'Manual update', automatic: 'Automatic update', check: 'Check requested' }[a.trigger];
  const items = linked(a.reports);
  const targets = items.flatMap(item => item.destinations);
  const failed = a.reports.some(r => ['held', 'failed', 'not-known'].includes(r.outcome)) ||
    targets.some(t => t.outcome === 'failed' || t.outcome === 'held');
  const changed = a.reports.some(r => r.changed) || targets.some(t => t.outcome === 'written' || t.outcome === 'removed');
  const tools = list([...a.reports.map(r => toolName(r.tool)), ...targets.flatMap(t => t.harness ? [toolName(t.harness)] : [])]);
  const results = a.reports.flatMap(r => [
    [toolName(r.tool), r.action.endsWith('items') ? 'Linked items' : 'Whole plugin', versions(r), r.message].filter(Boolean).join(' · '),
    ...r.notes ?? [],
  ]);
  const changes = items.flatMap(item => [`${item.name} · ${item.kind === 'mcp' ? 'MCP' : item.kind}`,
    ...item.destinations.map(d => [d.harness && toolName(d.harness), d.message || d.outcome].filter(Boolean).join(' · '))]);
  const outcome = failed ? 'Update incomplete' : changed ? 'Updated' : 'Update result';
  return {
    glyph: 'puzzle', name: a.plugin,
    text: [outcome, list(a.reports.map(versions).filter(Boolean)), tools, fewNames(items.map(i => i.name))].filter(Boolean).join(' · '),
    details: [trigger, a.source, ...results, ...changes],
  };
}

export function activityWords(a: Activity): Description {
  switch (a.kind) {
    case 'hook': {
      const verb = !a.before ? 'added' : !a.after ? 'removed' : 'modified';
      const name = a.event === 'Hook setting' ? a.event : a.event + ' hook';
      return { glyph: 'fishing-hook', name: `${name} ${verb}`, text: [toolName(a.tool), a.plugin].filter(Boolean).join(' · '),
        details: ['Central Knot observed the settings change without running the hook.'], change: a };
    }
    case 'instructions': {
      const file = a.path?.split(/[\\/]/).pop();
      const title = { shared: 'Shared instructions saved', automatic: 'Shared instructions changed', undo: 'Shared instructions restored',
        observed: `${file} ${a.after === null ? 'removed' : a.before === null ? 'created' : 'changed'}`,
        saved: `${file} saved`, restored: `${file} restored` }[a.action];
      const scope = a.tool ? toolName(a.tool) : '';
      const where = list((a.written ?? []).map(w => toolName(w.tool)));
      const held = list((a.left ?? []).map(w => toolName(w.tool)));
      const text = [scope, where && where !== scope && 'Written to ' + where, held && 'Skipped ' + held, a.problem && 'Needs attention'].filter(Boolean).join(' · ');
      return { glyph: 'file-text', name: title, text: text || 'Central Knot', change: a, details: [
        ...(a.action === 'automatic' ? ['Automatic sync'] : []),
        ...(a.left ?? []).map(t => toolName(t.tool) + ' · ' + ({ failed: 'Write failed', edited: 'Edited separately', 'left-out': 'Left out' })[t.why]),
        ...(a.local?.length ? ['Local text kept in ' + list(a.local.map(toolName))] : []), ...(a.problem ? [a.problem] : []),
      ] };
    }
    case 'plugin': return pluginResult(a);
    case 'plugin-check': return { glyph: 'puzzle', name: 'Plugin check',
      text: a.stopped ? 'Stopped' : a.unread.length ? 'Some sources unavailable' : 'No updates applied',
      details: a.stopped ? [a.stopped] : a.unread.map(source => 'Couldn’t read ' + source) };
    case 'signin': return { glyph: 'plug', name: `${a.name} sign-in`, text: toolName(a.tool) + ' · ' + signInResult(a.end),
      details: [...('unfinished' in a.end ? [a.end.unfinished] : []), ...(a.end.unconfirmed ? [UNCONFIRMED] : [])] };
    case 'check': {
      const answer = a.answer;
      const reports = 'servers' in answer ? a.names.map(name => name + ' · ' + reported(Object.hasOwn(answer.servers, name) ? answer.servers[name] : undefined))
        : ['fallback' in answer ? answer.reason : 'unreadable' in answer ? 'Unreadable answer · ' + answer.unreadable
          : answer.failed === 'timeout' ? 'Timed out' : 'Command unavailable'];
      return { glyph: 'plug', name: `${toolName(a.tool)} MCP check`, text: reports[0] ? reports[0] + (reports.length > 1 ? ` · +${reports.length - 1} more` : '') : 'No servers reported',
        details: [...reports, ...(answer.unconfirmed ? [UNCONFIRMED] : [])] };
    }
  }
}

/** Keep long unchanged runs short. Bound the quadratic diff for large files without dropping any changed content. */
export function eventDiff(id: string, { before, after }: NonNullable<Description['change']>) {
  if (before === after) return null;
  const a = before ?? '', b = after ?? '';
  const view = (part: string, text: string) => h('pre.event-code', { id: `history-${part}-${id}`, tabindex: 0 }, text);
  if (a.split('\n').length * b.split('\n').length > 500_000) return h('div', {}, 'Before', view('before', a), 'After', view('after', b));
  const lines = lineDiff(a, b);
  if (!lines.some(line => line.kind !== 'same')) return h('div', {}, a === b ? 'Empty file' : a.endsWith('\n') ? 'Final newline removed' : 'Final newline added');
  // Drop framing lines of a declaration or document, retaining internal context between edits.
  const edits = lines.slice(lines.findIndex(line => line.kind !== 'same'), lines.findLastIndex(line => line.kind !== 'same') + 1);
  return h('pre.event-code.ins-diff', { id: `history-diff-${id}`, tabindex: 0, 'aria-label': 'What changed' },
    folded(edits, false).map(line => line.kind === 'fold' ? h('span.ins-fold-static', {}, `… ${line.count} unchanged lines\n`)
      : h(`span.ins-line.ins-${line.kind}`, {}, h('span.ins-mark', {}, line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ''),
        h('span.ins-code', {}, line.text + '\n'))));
}
