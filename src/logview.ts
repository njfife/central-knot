// Pure single-pass analysis, root-cause grouping, per-target recovery correlation and filtering for Settings -> Log
// (MAP.md, "The app's shell and Settings"). Reads lines from central-knot.log (main.ts readLog) in file order using
// producer-emitted [ck ...] facts alongside legacy untagged lines; pure (no DOM, no files, no duplicated Git/Xcode
// stderr diagnosis).
// Not here: writing/trimming central-knot.log (main.ts), Git/Xcode classification (plugins.ts gitFailure),
// plugin-text indexing/emission (plugintext.ts), or drawing Settings' log block (settingspage.ts logBlock).
import { plural } from './model.ts';

/** Cap analyzed tail so a long tray session stays fast; earlier lines remain reachable in Raw log. */
export const MAX_ANALYZED_LINES = 10_000;

export type LogSeverity = 'error' | 'warning';
export type LogTone = 'active' | 'partial' | 'resolved' | 'neutral';
export type LogSeverityFilter = 'all' | 'error' | 'warning';
export type LogStatusFilter = 'all' | 'active' | 'resolved' | 'logged' | 'superseded';

/** Optional main-process hook to share plugins.ts gitFailure recognition on legacy lines without Node imports here. */
export interface AnalyzeLogOptions {
  classifyLegacy?: (message: string) => string | undefined;
}

/** One affected repository (or plugin inside it) tracked in a root-cause group. */
export interface LogTarget {
  repo: string;
  repoLabel: string;
  ref?: string;
  plugin?: string;
  plugins?: string[];
  resolved: boolean;
  recurred: boolean;
  attempts: number;
  lastFailureAt?: string;
  lastRecoveryAt?: string;
  recurredAt?: string;
  partialAt?: string;
  partialRead?: number;
  partialOf?: number;
  operation?: string;
  message: string;
  retryMin?: number;
  retryAt?: string;
  recoveryRead?: number;
  recoveryOf?: number;
  supersededBy?: string;
  legacy?: boolean;
}

/** One root-cause group of errors or warnings in central-knot.log. */
export interface LogGroup {
  id: string;
  op: string;
  cause?: string;
  message: string;
  severity: LogSeverity;
  resolved: boolean;
  occurrences: number;
  repoCount: number;
  openCount: number;
  partialCount: number;
  resolvedCount: number;
  supersededCount: number;
  recurredCount: number;
  lastAt?: string;
  lastRecoveryAt?: string;
  targets: LogTarget[];
  detail?: string;
  pausedAt?: string;
  legacy?: boolean;
}

/** Pure summary of central-knot.log returned alongside the raw tail by main.ts readLog. */
export interface LogAnalysis {
  totalLines: number;
  analyzedLines: number;
  earlierUnanalyzed: number;
  leadingOrphan: boolean;
  firstAt?: string;
  groups: LogGroup[];
}

export interface LogFilter {
  query: string;
  severity: LogSeverityFilter;
  status: LogStatusFilter;
}

export interface MatchedLogGroup {
  group: LogGroup;
  matchedTargets: LogTarget[];
  narrowed: boolean;
}

interface LogEvent {
  index: number;
  at?: string;
  kind: 'failure' | 'ok' | 'ignore';
  op: string;
  severity?: LogSeverity;
  cause?: string;
  message?: string;
  detail?: string;
  repo?: string;
  ref?: string;
  plugin?: string;
  plugins?: string[];
  operation?: string;
  retryMin?: number;
  retryAt?: string;
  limitBytes?: number;
  stream?: string;
  legacy?: boolean;
  recoveries?: { repo: string; ref: string; partial: boolean; batched?: boolean; read?: number; of?: number; plugins?: string[] }[];
  pauseToggle?: 'off' | 'on';
}

const TIMESTAMP_LINE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) ([\s\S]*)$/;
const CK_TRAILER = /\s+\[ck ([^\]]+)\]$/;
const RETRY_TAIL = /\s*Tried again in (\d+) minutes?\.?$/;
const OPERATION_BRACKET = /\s+\[([A-Z][A-Za-z ]{3,})\]$/;
const LEGACY_PLUGIN_TEXT = /^plugin text: (.+?) at (\S+): ([\s\S]+)$/;
const REQUEST_FAILED = /^request (.+?) failed: ([\s\S]+)$/;
/** Temporary bridge until sibling Git branch adds xcode-license to plugins.ts gitFailure; removed on integration. */
const LEGACY_XCODE_LICENSE = /\bnot agreed to the xcode license\b|\bagreeing to the xcode\/ios license\b/i;

function shortId(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function decodeToken(raw: string): string {
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function intOf(raw: string | undefined, min: number): number | undefined {
  if (!raw || !/^\d+$/.test(raw)) return undefined;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= min ? n : undefined;
}

/** Stable UTC display matching central-knot.log's file timestamps. */
export function formatUtc(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(iso);
  return match ? `${match[1]} ${match[2]} UTC` : iso;
}

/** Short repository label (`org/repo`) from HTTPS, SSH or local path; full URL stays searchable and in tooltips. */
export function shortRepoLabel(repo: string): string {
  const trimmed = repo.trim().replace(/\/+$/, '');
  if (trimmed.includes('://')) {
    try {
      const url = new URL(trimmed);
      const rawPath = decodeToken(url.pathname).replace(/\/+$/, '').replace(/\.git$/i, '');
      if (url.protocol === 'file:' && rawPath) return rawPath;
      const clean = rawPath.replace(/^\/+/, '');
      if (clean) return clean;
    } catch { /* fall through */ }
  }
  const ssh = /^[^@/\s]+@[^:/\s]+:(.+)$/.exec(trimmed);
  if (ssh) return decodeToken(ssh[1]!).replace(/\.git$/i, '').replace(/^\/+/, '');
  return trimmed.replace(/\.git$/i, '');
}

/** Strips trailing retry cadence, operation brackets, UUIDs and variable check counts for grouping untagged prose. */
function normalizeMessage(text: string): string {
  return text
    .replace(RETRY_TAIL, '')
    .replace(OPERATION_BRACKET, '')
    .replace(/: \d+ due(?:, \d+ waiting)?$/, '')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Joins continuation lines onto the timestamped entry that started them. */
function assembleEntries(lines: readonly string[]): { entries: { index: number; at?: string; body: string }[]; leadingOrphan: boolean } {
  const entries: { index: number; at?: string; body: string }[] = [];
  let leadingOrphan = false;
  for (const raw of lines) {
    for (const part of raw.includes('\n') ? raw.split('\n') : [raw]) {
      const line = part.endsWith('\r') ? part.slice(0, -1) : part;
      const match = TIMESTAMP_LINE.exec(line);
      if (match) entries.push({ index: entries.length, at: match[1], body: match[2]! });
      else if (entries.length) entries[entries.length - 1]!.body += `\n${line}`;
      else if (line.trim()) { leadingOrphan = true; entries.push({ index: 0, body: line }); }
    }
  }
  return { entries, leadingOrphan };
}

function stripPluginTextProse(text: string, repo?: string, rawRepo?: string, ref?: string, plugin?: string): { message: string; operation?: string; retryMin?: number } {
  let out = text.trim();
  if (out.startsWith('plugin text: ')) out = out.slice('plugin text: '.length);
  if (repo || rawRepo) {
    const marker = ref ? ` at ${ref}: ` : ': ';
    const at = out.indexOf(marker);
    if (at > 0) {
      const head = out.slice(0, at);
      if (head === repo || head === rawRepo || (repo && decodeToken(head) === repo)) out = out.slice(at + marker.length);
    }
  }
  if (plugin && out.startsWith(`${plugin}: `)) {
    out = out.slice(plugin.length + 2);
    if (/^[a-z]/.test(out)) out = out[0]!.toUpperCase() + out.slice(1);
  }
  let retryMin: number | undefined;
  const retry = RETRY_TAIL.exec(out);
  if (retry) { retryMin = intOf(retry[1], 1); out = out.slice(0, retry.index).trimEnd(); }
  let operation: string | undefined;
  const opTag = OPERATION_BRACKET.exec(out);
  if (opTag) { operation = opTag[1]; out = out.slice(0, opTag.index).trimEnd(); }
  return { message: out.trim() || text.trim(), operation, retryMin };
}

function firstTokenOp(firstLine: string): string {
  const space = firstLine.indexOf(' ');
  return (space > 0 ? firstLine.slice(0, space) : 'app').replace(/:$/, '');
}

function legacyPrefixOp(firstLine: string, fallback = 'app'): string {
  if (firstLine.startsWith('Kept ')) return 'sync';
  const colon = firstLine.indexOf(':');
  return colon > 0 && colon < 24 && !firstLine.slice(0, colon).includes('/') ? firstLine.slice(0, colon) : fallback;
}

/** Parses one assembled entry into the single compact LogEvent shape. */
function parseEvent(index: number, at: string | undefined, body: string, classifyLegacy?: (message: string) => string | undefined): LogEvent {
  const trimmed = body.trimEnd();
  const tag = CK_TRAILER.exec(trimmed);
  if (tag) {
    const text = trimmed.slice(0, tag.index).trimEnd();
    const fields = new Map<string, string>();
    for (const token of tag[1]!.trim().split(/\s+/)) {
      const eq = token.indexOf('=');
      if (eq > 0) fields.set(token.slice(0, eq), token.slice(eq + 1));
    }
    const get = (key: string) => { const v = fields.get(key); return v !== undefined ? decodeToken(v) : undefined; };
    const status = get('status'), op = get('op');
    const plugins = fields.get('plugins')?.split(',').map(decodeToken).filter(Boolean);
    if (status === 'failed') {
      const resolvedOp = op || 'unknown';
      const rawRepo = fields.get('repo'), repo = get('repo'), ref = get('ref'), plugin = get('plugin');
      const prose = resolvedOp === 'plugin-text' ? stripPluginTextProse(text, repo, rawRepo, ref, plugin) : { message: text };
      return {
        index, at, kind: 'failure', op: resolvedOp,
        severity: get('severity') === 'warning' ? 'warning' : 'error',
        cause: get('cause') || 'unclassified',
        message: prose.message,
        repo, ref, plugin, plugins: plugins?.length ? plugins : undefined,
        operation: prose.operation,
        retryMin: intOf(get('retry_min'), 1) ?? prose.retryMin,
        retryAt: get('retry_at'),
        limitBytes: intOf(get('limit_bytes'), 1),
        stream: get('stream'),
      };
    }
    if (op && (status === 'ok' || status === 'recovered')) {
      const reposRaw = fields.get('repos');
      const read = intOf(get('read'), 0), of = intOf(get('of'), 0);
      const partial = fields.get('partial') === '1' || fields.get('partial') === 'true' || (read !== undefined && of !== undefined && read < of);
      const recoveries = reposRaw
        ? reposRaw.split(',').flatMap(item => {
          const bar = item.indexOf('|');
          if (bar <= 0) return [];
          const repo = decodeToken(item.slice(0, bar)), ref = decodeToken(item.slice(bar + 1));
          return repo ? [{ repo, ref, partial, batched: true, read, of }] : [];
        })
        : get('repo') ? [{ repo: get('repo')!, ref: get('ref') ?? '', partial, read, of, plugins: plugins?.length ? plugins : undefined }] : [];
      return { index, at, kind: 'ok', op, recoveries };
    }
    return { index, at, kind: 'ignore', op: op || 'unknown' };
  }

  // Legacy untagged central-knot.log lines.
  const firstLine = trimmed.split('\n')[0] ?? trimmed;
  const detail = trimmed !== firstLine ? trimmed : undefined;
  if (trimmed === 'plugin text: turned off') return { index, at, kind: 'ignore', op: 'plugin-text', pauseToggle: 'off' };
  if (trimmed === 'plugin text: turned on') return { index, at, kind: 'ignore', op: 'plugin-text', pauseToggle: 'on' };
  if (trimmed.startsWith('plugin text: ')) {
    const rest = trimmed.slice('plugin text: '.length);
    if (/^read \d+ of \d+ plugins?\b/.test(rest)) return { index, at, kind: 'ignore', op: 'plugin-text' };
    if (rest.startsWith('not saved:') || rest.startsWith('stopped:')) return { index, at, kind: 'failure', op: 'plugin-text', severity: 'error', message: trimmed };
    const legacy = LEGACY_PLUGIN_TEXT.exec(trimmed);
    if (legacy && !legacy[1]!.includes(': ')) {
      const prose = stripPluginTextProse(legacy[3]!);
      // Coalesce clear legacy Xcode license/tools lines with the structured cause via shared recognition.
      const cause = classifyLegacy?.(prose.message) ?? (LEGACY_XCODE_LICENSE.test(prose.message) ? 'xcode-license' : undefined);
      return {
        index, at, kind: 'failure', op: 'plugin-text', severity: 'error', cause,
        message: prose.message, operation: prose.operation, repo: legacy[1], ref: legacy[2], retryMin: prose.retryMin, legacy: true,
      };
    }
    if (rest.includes('plugin-text.json') && rest.includes('damaged')) return { index, at, kind: 'failure', op: 'plugin-text', severity: 'warning', message: rest };
  }
  const req = REQUEST_FAILED.exec(trimmed);
  if (req) return { index, at, kind: 'failure', op: req[1]!, severity: 'error', message: `request ${req[1]} failed: ${req[2]!.split('\n')[0]!.trim()}`, detail };
  const stopped = /^([a-z0-9:_-]+) stopped: (.+)$/i.exec(firstLine);
  if (stopped) return { index, at, kind: 'failure', op: stopped[1]!, severity: 'warning', message: firstLine, detail };
  if (/: `[^`]+` failed: |: failed(?::|, nothing changed:)/.test(firstLine)) {
    return { index, at, kind: 'failure', op: firstTokenOp(firstLine), severity: 'error', message: firstLine, detail };
  }
  if (/: held(?::|, nothing changed:)/.test(firstLine)) {
    return { index, at, kind: 'failure', op: firstTokenOp(firstLine), severity: 'warning', message: firstLine, detail };
  }
  if (/^(?:session costs: failed:|plugin updates: the (?:marketplaces|record|plugins record) couldn’t|The plugin outcome couldn’t be recorded\.|settings: .*couldn’t be read|page process gone:|Could not observe configuration:|Activity could not be saved:|Copilot CLI MCP session deletion could not be confirmed:|update(?: check| start| [a-z-]+)?: )/.test(firstLine)
    && !firstLine.includes('was prepared after')) {
    return { index, at, kind: 'failure', op: legacyPrefixOp(firstLine, 'app'), severity: firstLine.includes('did not quit') ? 'warning' : 'error', message: firstLine, detail };
  }
  if (/^(?:session costs: store is locked|plugin updates: (?:stopped:|not checked:|checked \(couldn’t read)|plugin parts: waiting to be moved|start at sign-in: .*wasn’t written by Central Knot|other builds: an Applications folder can’t be read|sync: .*wasn’t taken over:|Kept .+ beside .+:)/.test(firstLine)) {
    return { index, at, kind: 'failure', op: legacyPrefixOp(firstLine), severity: 'warning', message: firstLine, detail };
  }
  return { index, at, kind: 'ignore', op: 'app' };
}

interface MutableTarget extends LogTarget {
  groupKey: string;
  lastOrder: number;
  lastRecoveryOrder: number;
  everRecovered: boolean;
  recoveredPlugins: Set<string>;
}

interface MutableGroup {
  key: string; op: string; cause?: string; message: string; severity: LogSeverity;
  occurrences: number; lastAt?: string; lastOrder: number; legacy: boolean;
  targets: Map<string, MutableTarget>; detail?: string;
}

function hasPartialProgress(target: Pick<LogTarget, 'partialRead' | 'partialOf'>): boolean {
  return target.partialRead !== undefined && target.partialOf !== undefined && target.partialRead > 0 && target.partialRead < target.partialOf;
}

function isPartialTarget(target: Pick<LogTarget, 'resolved' | 'recurred' | 'supersededBy' | 'partialRead' | 'partialOf'>): boolean {
  return !target.resolved && !target.recurred && !target.supersededBy && hasPartialProgress(target);
}

function markResolved(target: MutableTarget, event: LogEvent, read?: number, of?: number) {
  target.resolved = true;
  target.recurred = false;
  target.everRecovered = true;
  target.recoveredPlugins.clear();
  target.lastRecoveryAt = event.at;
  target.lastRecoveryOrder = event.index;
  target.recoveryRead = read;
  target.recoveryOf = of;
  target.partialAt = undefined;
  target.partialRead = undefined;
  target.partialOf = undefined;
  target.supersededBy = undefined;
}

function markPartial(target: MutableTarget, event: LogEvent, read: number, of: number) {
  if (target.resolved || read <= 0 || of <= read) return;
  target.partialAt = event.at;
  target.partialRead = read;
  target.partialOf = of;
}

/** Correlates an `ok`/`recovered` event against previously failed targets of the exact same `op`, `repo` and `ref`. */
function applyRecovery(event: LogEvent, targetsByOpRepoRef: Map<string, MutableTarget[]>) {
  for (const rec of event.recoveries ?? []) {
    if (rec.read === 0) continue;
    const list = targetsByOpRepoRef.get(`${event.op}\0${rec.repo}\0${rec.ref}`);
    if (!list) continue;
    for (const target of list) {
      if (target.plugin) {
        // Single-repo lines must name the plugin; batched repos= lines carry no plugins list and are emitted only on full success.
        const covered = rec.plugins?.length ? rec.plugins.includes(target.plugin) : !!rec.batched && !rec.partial;
        if (covered) markResolved(target, event, rec.read, rec.of);
        continue;
      }
      if (target.plugins?.length && rec.plugins?.length) {
        let matched = 0;
        for (const p of target.plugins) {
          if (rec.plugins.includes(p)) { target.recoveredPlugins.add(p); matched++; }
        }
        if (matched === 0) continue;
        const done = target.plugins.filter(p => target.recoveredPlugins.has(p)).length;
        if (done === target.plugins.length && (!rec.partial || (rec.of !== undefined && done >= rec.of))) {
          markResolved(target, event, rec.read, rec.of);
        } else {
          const [read, of] = rec.partial && rec.read !== undefined && rec.of !== undefined && rec.read < rec.of && done <= rec.read
            ? [rec.read, rec.of] : [done, target.plugins.length];
          markPartial(target, event, read, of);
        }
      } else if (!rec.partial) {
        markResolved(target, event, rec.read, rec.of);
      } else if (rec.read !== undefined && rec.of !== undefined) {
        markPartial(target, event, rec.read, rec.of);
      }
    }
  }
}

/** Groups a failure by `(op, cause)` (or normalized legacy prose) and updates affected target state in file order. */
function recordFailure(event: LogEvent, groups: Map<string, MutableGroup>, targetsByOpRepoRef: Map<string, MutableTarget[]>) {
  const msg = event.message!;
  const norm = normalizeMessage(msg);
  let groupKey = event.cause === 'output-limit'
    ? `${event.op}|output-limit|${event.limitBytes ?? ''}|${event.stream ?? ''}`
    : event.cause === 'unclassified'
      ? `${event.op}|unclassified|${norm}`
      : event.cause
        ? `${event.op}|${event.cause}`
        : `${event.op}|legacy|${norm}`;
  // Keep targetless failures separate so they can never disappear into a targeted group's Resolved state.
  if (!event.repo) groupKey += '|untargeted';

  let group = groups.get(groupKey);
  if (!group) {
    group = {
      key: groupKey, op: event.op, cause: event.cause, message: msg, severity: event.severity!,
      occurrences: 0, lastAt: event.at, lastOrder: event.index,
      legacy: !!event.legacy, targets: new Map(), detail: event.detail,
    };
    groups.set(groupKey, group);
  } else {
    if (event.severity === 'error') group.severity = 'error';
    if (!event.legacy) { group.legacy = false; if (event.cause) group.cause = event.cause; group.message = msg; }
    if (event.detail) group.detail = event.detail;
    if (event.at) group.lastAt = event.at;
    group.lastOrder = event.index;
  }
  group.occurrences++;

  if (!event.repo) return;
  const opRepoRefKey = `${event.op}\0${event.repo}\0${event.ref ?? ''}`;
  // Mark unresolved same-ref/same-plugin targets in other groups as superseded by the newer failure without leaking internal cause slugs.
  const siblings = targetsByOpRepoRef.get(opRepoRefKey);
  if (siblings) {
    for (const other of siblings) {
      if (other.groupKey === groupKey || other.resolved || (other.plugin ?? '') !== (event.plugin ?? '')) continue;
      if (other.plugins?.length && event.plugins?.length && !other.plugins.some(p => event.plugins!.includes(p))) continue;
      other.supersededBy = 'later failed with another error';
    }
  }

  const targetKey = event.plugin
    ? `${opRepoRefKey}\0plugin:${event.plugin}`
    : opRepoRefKey;
  let target = group.targets.get(targetKey);
  if (!target) {
    target = {
      groupKey, repo: event.repo, repoLabel: shortRepoLabel(event.repo),
      ref: event.ref, plugin: event.plugin, plugins: event.plugins ? [...event.plugins] : undefined,
      resolved: false, recurred: false, attempts: 1, lastFailureAt: event.at,
      operation: event.operation, message: msg, retryMin: event.retryMin, retryAt: event.retryAt,
      legacy: event.legacy, lastOrder: event.index, lastRecoveryOrder: -1, everRecovered: false,
      recoveredPlugins: new Set(),
    };
    group.targets.set(targetKey, target);
    if (siblings) siblings.push(target); else targetsByOpRepoRef.set(opRepoRefKey, [target]);
  } else {
    target.attempts++;
    if (target.everRecovered) { target.recurred = true; target.recurredAt = event.at; }
    target.resolved = false;
    target.partialAt = undefined;
    target.partialRead = undefined;
    target.partialOf = undefined;
    target.supersededBy = undefined;
    if (event.at) target.lastFailureAt = event.at;
    target.lastOrder = event.index;
    target.message = msg;
    if (event.operation) target.operation = event.operation;
    if (event.plugins?.length) {
      const merged = new Set(target.plugins ?? []);
      for (const p of event.plugins) { merged.add(p); target.recoveredPlugins.delete(p); }
      target.plugins = [...merged];
    } else {
      target.recoveredPlugins.clear();
    }
    target.retryMin = event.retryMin;
    target.retryAt = event.retryAt;
    if (!event.legacy) target.legacy = false;
  }
}

function finalizeGroup(group: MutableGroup, pluginTextPausedAt: string | undefined, pluginTextPausedOrder: number): LogGroup & { _order: number } {
  const rankTarget = (t: MutableTarget) => (t.resolved ? 2 : t.supersededBy ? 1 : 0);
  const targets = [...group.targets.values()].sort((a, b) =>
    rankTarget(a) - rankTarget(b) || Number(b.recurred) - Number(a.recurred) || b.lastOrder - a.lastOrder);
  let openCount = 0, partialCount = 0, resolvedCount = 0, supersededCount = 0, recurredCount = 0;
  let lastRecoveryAt: string | undefined;
  let lastRecoveryOrder = -1;
  const repos = new Set<string>();
  for (const target of targets) {
    repos.add(target.repo);
    if (target.resolved) resolvedCount++;
    else if (target.supersededBy) supersededCount++;
    else {
      openCount++;
      if (target.recurred) recurredCount++;
      else if (isPartialTarget(target)) partialCount++;
    }
    if (target.lastRecoveryAt && target.lastRecoveryOrder > lastRecoveryOrder) {
      lastRecoveryOrder = target.lastRecoveryOrder;
      lastRecoveryAt = target.lastRecoveryAt;
    }
  }
  const resolved = targets.length > 0 && openCount === 0 && supersededCount === 0;
  const pausedAt = group.op === 'plugin-text' && openCount > 0 && pluginTextPausedAt && pluginTextPausedOrder > group.lastOrder
    ? pluginTextPausedAt : undefined;
  return {
    id: shortId(group.key), op: group.op, cause: group.cause,
    message: group.message, severity: group.severity, resolved,
    occurrences: group.occurrences, repoCount: repos.size, openCount, partialCount, resolvedCount, supersededCount, recurredCount,
    lastAt: group.lastAt, lastRecoveryAt,
    targets: targets.map(({ groupKey: _g, lastOrder: _o, lastRecoveryOrder: _ro, everRecovered: _r, recoveredPlugins: _rp, ...clean }) => clean),
    detail: group.detail, pausedAt, legacy: group.legacy || undefined, _order: group.lastOrder,
  };
}

/** Single-pass analyzer over central-knot.log lines in file order (never clock order). */
export function analyzeLog(rawLines: readonly string[], options?: AnalyzeLogOptions): LogAnalysis {
  const totalLines = rawLines.length;
  const sliceStart = Math.max(0, totalLines - MAX_ANALYZED_LINES);
  const slice = rawLines.slice(sliceStart);
  const { entries, leadingOrphan } = assembleEntries(slice);

  const groups = new Map<string, MutableGroup>();
  const targetsByOpRepoRef = new Map<string, MutableTarget[]>();
  let pluginTextPausedAt: string | undefined;
  let pluginTextPausedOrder = -1;

  for (const entry of entries) {
    const event = parseEvent(entry.index, entry.at, entry.body, options?.classifyLegacy);
    if (event.kind === 'ignore') {
      if (event.pauseToggle === 'off') { pluginTextPausedAt = event.at; pluginTextPausedOrder = event.index; }
      else if (event.pauseToggle === 'on') { pluginTextPausedAt = undefined; pluginTextPausedOrder = -1; }
    } else if (event.kind === 'ok') {
      applyRecovery(event, targetsByOpRepoRef);
    } else {
      recordFailure(event, groups, targetsByOpRepoRef);
    }
  }

  const bucketRank: Record<Exclude<LogStatusFilter, 'all'>, number> = { active: 0, logged: 1, superseded: 1, resolved: 2 };
  const finalized = [...groups.values()]
    .map(group => finalizeGroup(group, pluginTextPausedAt, pluginTextPausedOrder))
    .sort((a, b) =>
      bucketRank[groupBucket(a)] - bucketRank[groupBucket(b)]
        || (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1)
        || b._order - a._order);

  return {
    totalLines, analyzedLines: slice.length, earlierUnanalyzed: sliceStart, leadingOrphan,
    firstAt: entries.find(e => e.at)?.at,
    groups: finalized.map(({ _order: _drop, ...clean }) => clean),
  };
}

/** Single source of truth for a group's status filter bucket. */
export function groupBucket(group: LogGroup): Exclude<LogStatusFilter, 'all'> {
  if (!group.targets.length) return 'logged';
  if (group.resolved) return 'resolved';
  if (group.openCount > 0) return 'active';
  return 'superseded';
}

/** Filters groups by severity, status bucket, and whitespace-tokenized text search (including repo names). */
export function filterLog(analysis: LogAnalysis, filter: LogFilter): MatchedLogGroup[] {
  const tokens = filter.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const out: MatchedLogGroup[] = [];
  for (const group of analysis.groups) {
    if (filter.severity !== 'all' && group.severity !== filter.severity) continue;
    if (filter.status !== 'all' && groupBucket(group) !== filter.status) continue;
    if (!tokens.length) { out.push({ group, matchedTargets: group.targets, narrowed: false }); continue; }
    const header = [group.message, group.cause, group.cause?.replace(/-/g, ' '), group.op, group.op.replace(/-/g, ' '), group.detail].filter(Boolean).join(' ').toLowerCase();
    if (tokens.every(token => header.includes(token))) { out.push({ group, matchedTargets: group.targets, narrowed: false }); continue; }
    if (!group.targets.length) continue;
    const matchedTargets = group.targets.filter(target => {
      const hay = `${header} ${[target.repo, target.repoLabel, target.ref, target.plugin, ...(target.plugins ?? []), target.operation, target.message, target.supersededBy].filter(Boolean).join(' ').toLowerCase()}`;
      return tokens.every(token => hay.includes(token));
    });
    if (matchedTargets.length) out.push({ group, matchedTargets, narrowed: true });
  }
  return out;
}

/** Single source of truth for a group's status badge label and color tone. */
export function groupStatus(group: LogGroup): { label: string; tone: LogTone } {
  const bucket = groupBucket(group);
  if (bucket === 'logged') return { label: 'Logged', tone: 'neutral' };
  if (bucket === 'resolved') return { label: 'Resolved', tone: 'resolved' };
  if (bucket === 'superseded') return group.resolvedCount > 0 ? { label: 'Partially resolved', tone: 'neutral' } : { label: 'Superseded', tone: 'neutral' };
  if (group.recurredCount > 0) return { label: 'Active · recurred', tone: 'active' };
  if (group.resolvedCount > 0 || group.partialCount > 0) return { label: 'Partially resolved', tone: 'partial' };
  return { label: 'Active', tone: 'active' };
}

/** Single source of truth for an affected target's status badge label and color tone. */
export function targetStatus(target: LogTarget): { label: string; tone: LogTone } {
  if (target.resolved) return { label: 'Resolved', tone: 'resolved' };
  if (target.supersededBy) return { label: 'Superseded', tone: 'neutral' };
  if (target.recurred) return { label: 'Active · recurred', tone: 'active' };
  if (isPartialTarget(target)) return { label: 'Partial', tone: 'partial' };
  return { label: 'Active', tone: 'active' };
}

function targetUnit(group: Pick<LogGroup, 'targets' | 'repoCount'>): readonly [string, string] {
  if (group.targets.length <= group.repoCount) return ['repository', 'repositories'];
  const distinctPlugins = new Set(group.targets.map(t => t.plugin).filter(Boolean));
  return distinctPlugins.size > 1 ? ['plugin', 'plugins'] : ['ref', 'refs'];
}

/** Accurate target unit label (`plugins` for per-plugin targets, `refs` for multi-ref repo targets, else `repositories`). */
export function targetCountPhrase(group: Pick<LogGroup, 'targets' | 'repoCount'>): string {
  const total = group.targets.length;
  const [one, many] = targetUnit(group);
  if (total > group.repoCount) return `${plural(total, one, many)} in ${plural(group.repoCount, 'repository', 'repositories')}`;
  return plural(total, one, many);
}

const partialPhrase = (t: Pick<LogTarget, 'partialRead' | 'partialOf' | 'partialAt'>) =>
  `read ${t.partialRead} of ${plural(t.partialOf!, 'plugin')}${t.partialAt ? ` at ${formatUtc(t.partialAt)}` : ''}`;

/** Truthful evidence sentence summarizing a group's current vs resolved state. */
export function groupEvidence(group: LogGroup): string {
  const total = group.targets.length;
  const [one, many] = targetUnit(group);
  const ofTotal = plural(total, one, many);
  const parts: string[] = [];
  if (!total) {
    parts.push(group.lastAt ? `Last logged ${formatUtc(group.lastAt)}` : 'Logged');
  } else if (group.resolved) {
    const lead = total === 1 ? `${ofTotal} recovered` : `All ${ofTotal} recovered`;
    parts.push(`${lead}${group.lastRecoveryAt ? ` · latest ${formatUtc(group.lastRecoveryAt)}` : ''}`);
  } else if (total === 1 && group.recurredCount === 1) {
    const t = group.targets[0]!;
    const recBits = [
      t.lastRecoveryAt ? `Recovered ${formatUtc(t.lastRecoveryAt)}` : '',
      `failed again${t.recurredAt ? ` ${formatUtc(t.recurredAt)}` : ''}`,
      hasPartialProgress(t) ? partialPhrase(t) : '',
    ].filter(Boolean);
    parts.push(recBits.join(' · '));
  } else if (total === 1 && group.supersededCount === 1 && group.targets[0]!.supersededBy) {
    parts.push(`Superseded · ${group.targets[0]!.supersededBy}`);
  } else if (total === 1 && isPartialTarget(group.targets[0]!)) {
    const text = partialPhrase(group.targets[0]!);
    parts.push(text[0]!.toUpperCase() + text.slice(1));
  } else if (group.resolvedCount || group.partialCount || group.supersededCount || group.recurredCount) {
    const activeOnly = group.openCount - group.partialCount;
    const bits = [
      group.resolvedCount ? `${group.resolvedCount} recovered` : '',
      group.partialCount ? `${group.partialCount} partially recovered` : '',
      activeOnly > 0 ? `${activeOnly} active${group.recurredCount ? ` (${group.recurredCount} recurred)` : ''}` : '',
      group.supersededCount ? `${group.supersededCount} superseded` : '',
    ].filter(Boolean);
    parts.push(`${bits.join(', ')} of ${ofTotal}`);
  } else {
    const when = group.lastAt ? ` ${formatUtc(group.lastAt)}` : '';
    parts.push(`Last attempt failed${when}${group.legacy ? ' · earlier log format' : '; no recovery logged'}`);
  }
  if (group.pausedAt) parts.push(`Reading turned off ${formatUtc(group.pausedAt)}`);
  return parts.join(' · ');
}

/** Truthful per-target evidence line inside an expanded affected-repositories list. */
export function targetEvidence(target: LogTarget): string {
  const bits = [plural(target.attempts, 'attempt')];
  if (target.operation) bits.push(target.operation);
  if (target.resolved) {
    const counts = target.recoveryRead !== undefined && target.recoveryOf !== undefined
      ? ` (${target.recoveryRead} of ${plural(target.recoveryOf, 'plugin')})` : '';
    bits.push(`Recovered${target.lastRecoveryAt ? ` ${formatUtc(target.lastRecoveryAt)}` : ''}${counts}`);
  } else if (target.recurred) {
    if (target.lastRecoveryAt) bits.push(`recovered ${formatUtc(target.lastRecoveryAt)}`);
    bits.push(`failed again${target.recurredAt ? ` ${formatUtc(target.recurredAt)}` : ''}`);
    if (hasPartialProgress(target)) bits.push(partialPhrase(target));
  } else if (isPartialTarget(target)) {
    bits.push(partialPhrase(target));
  } else if (target.lastFailureAt) {
    bits.push(`last failed ${formatUtc(target.lastFailureAt)}`);
  }
  if (!target.resolved && !target.supersededBy && target.retryMin !== undefined) {
    bits.push(`logged retry in ${target.retryMin} min${target.retryAt ? ` (${formatUtc(target.retryAt)})` : ''}`);
  }
  if (!target.resolved && target.supersededBy) bits.push(target.supersededBy);
  if (target.legacy) bits.push('earlier log format');
  return bits.join(' · ');
}
