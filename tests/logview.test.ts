// Pure Settings log analysis, grouping, correlation and filtering (src/logview.ts).
// Worked examples over mixed legacy/new central-knot.log lines: Xcode license coalescing with partial then full recovery,
// recurrence (including partial read after recurrence), multi-plugin coverage, superseded ref/cause handling,
// targetless vs targeted isolation, multi-ref phrasing, 4 MB / 32 MB truncation, false-resolution guards, >200-line
// boundary, 10,000-line cap slicing a multi-line entry, CRLF/spaces/encoded repos, legacy app errors, and repo search.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeLog, filterLog, formatUtc, groupEvidence, groupStatus, MAX_ANALYZED_LINES, shortRepoLabel, targetCountPhrase, targetEvidence, targetStatus, type LogFilter } from '../src/logview.ts';
import { gitSetupFailure } from '../src/plugins.ts';
import { XCODE_LICENSE_PROBLEM, XCODE_TOOLS_PROBLEM } from '../src/words.ts';

const classifyLegacyWithPlugins = (message: string): 'xcode-license' | 'xcode-tools' | undefined => {
  if (message.includes(XCODE_LICENSE_PROBLEM)) return 'xcode-license';
  if (message.includes(XCODE_TOOLS_PROBLEM)) return 'xcode-tools';
  const state = gitSetupFailure(1, message, 'repository')?.state;
  return state === 'xcode-license' || state === 'xcode-tools' ? state : undefined;
};

const defaultFilter: LogFilter = { query: '', severity: 'all', status: 'all' };

test('groups multiple Xcode-affected repos through active, partial recovery, full recovery and recurrence', () => {
  const baseFailures = [
    '2026-12-15T10:00:01.000Z plugin text: https://github.com/acme/alpha.git at main: Git is blocked until you accept the Xcode license agreement. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/alpha.git ref=main step=probe retry_min=10 retry_at=2026-12-15T10:10:01.000Z plugins=alpha-skill]',
    '2026-12-15T10:00:02.000Z plugin text: https://github.com/acme/beta.git at main: Git is blocked until you accept the Xcode license agreement. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/beta.git ref=main step=probe retry_min=10 retry_at=2026-12-15T10:10:02.000Z plugins=beta-skill]',
    '2026-12-15T10:00:03.000Z plugin text: https://github.com/acme/gamma.git at v2: Git is blocked until you accept the Xcode license agreement. [Fetching commit tree] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/gamma.git ref=v2 step=tree retry_min=10 retry_at=2026-12-15T10:10:03.000Z plugins=gamma-skill]',
  ];

  // 1. All active before any recovery.
  const active = analyzeLog(baseFailures);
  assert.equal(active.groups.length, 1);
  assert.equal(active.groups[0].cause, 'xcode-license');
  assert.equal(active.groups[0].severity, 'error');
  assert.equal(active.groups[0].resolved, false);
  assert.deepEqual(groupStatus(active.groups[0]), { label: 'Active', tone: 'active' });
  assert.equal(active.groups[0].occurrences, 3);
  assert.equal(active.groups[0].openCount, 3);
  assert.equal(active.groups[0].resolvedCount, 0);

  // 2. Partial recovery via compact batched recovery line (alpha and beta recover; gamma stays open).
  const partialLines = [
    ...baseFailures,
    '2026-12-15T10:12:00.000Z plugin text: recovered 2 repositories (2 plugins). [ck op=plugin-text status=recovered repos=https://github.com/acme/alpha.git|main,https://github.com/acme/beta.git|main]',
  ];
  const partial = analyzeLog(partialLines);
  assert.equal(partial.groups[0].resolved, false);
  assert.equal(partial.groups[0].openCount, 1);
  assert.equal(partial.groups[0].resolvedCount, 2);
  assert.deepEqual(groupStatus(partial.groups[0]), { label: 'Partially resolved', tone: 'partial' });
  assert.match(groupEvidence(partial.groups[0]), /2 recovered, 1 active of 3 repositories/);
  assert.equal(partial.groups[0].targets[0].repoLabel, 'acme/gamma');
  assert.equal(partial.groups[0].targets[0].resolved, false);
  assert.equal(partial.groups[0].targets[1].resolved, true);
  assert.equal(partial.groups[0].targets[1].lastRecoveryAt, '2026-12-15T10:12:00.000Z');
  assert.equal(filterLog(partial, { ...defaultFilter, status: 'active' }).length, 1);
  assert.equal(filterLog(partial, { ...defaultFilter, status: 'resolved' }).length, 0);

  // 3. Full recovery when gamma succeeds too (cross-restart status=ok single-repo line).
  const fullLines = [
    ...partialLines,
    '2026-12-15T10:15:00.000Z window created',
    '2026-12-15T10:15:05.000Z plugin text: https://github.com/acme/gamma.git at v2: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/gamma.git ref=v2 read=1 of=1 plugins=gamma-skill]',
  ];
  const full = analyzeLog(fullLines);
  assert.equal(full.groups[0].resolved, true);
  assert.equal(full.groups[0].openCount, 0);
  assert.equal(full.groups[0].resolvedCount, 3);
  assert.deepEqual(groupStatus(full.groups[0]), { label: 'Resolved', tone: 'resolved' });
  assert.equal(full.groups[0].lastRecoveryAt, '2026-12-15T10:15:05.000Z');
  assert.equal(filterLog(full, { ...defaultFilter, status: 'resolved' }).length, 1);
  assert.equal(filterLog(full, { ...defaultFilter, status: 'active' }).length, 0);

  // 4. Recurrence: beta fails again after full recovery -> active again with recovery + recurrence evidence.
  const recurredLines = [
    ...fullLines,
    '2026-12-15T10:25:00.000Z plugin text: https://github.com/acme/beta.git at main: Git is blocked until you accept the Xcode license agreement. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/beta.git ref=main step=probe retry_min=10 plugins=beta-skill]',
  ];
  const recurred = analyzeLog(recurredLines);
  assert.equal(recurred.groups[0].resolved, false);
  assert.equal(recurred.groups[0].occurrences, 4);
  assert.equal(recurred.groups[0].openCount, 1);
  assert.equal(recurred.groups[0].resolvedCount, 2);
  assert.equal(recurred.groups[0].recurredCount, 1);
  assert.deepEqual(groupStatus(recurred.groups[0]), { label: 'Active · recurred', tone: 'active' });
  const beta = recurred.groups[0].targets.find(t => t.repoLabel === 'acme/beta')!;
  assert.equal(beta.resolved, false);
  assert.equal(beta.recurred, true);
  assert.equal(beta.attempts, 2);
  assert.equal(beta.lastRecoveryAt, '2026-12-15T10:12:00.000Z');
  assert.equal(beta.recurredAt, '2026-12-15T10:25:00.000Z');
  assert.deepEqual(targetStatus(beta), { label: 'Active · recurred', tone: 'active' });
  assert.match(targetEvidence(beta), /recovered 2026-12-15 10:12:00 UTC · failed again 2026-12-15 10:25:00 UTC/);

  // 5. Partial recovery AFTER recurrence preserves full recovery timestamp (10:12) and reports partial read (10:30) chronologically!
  const partialAfterRecurrence = analyzeLog([
    ...recurredLines,
    '2026-12-15T10:30:00.000Z plugin text: https://github.com/acme/beta.git at main: read 1 of 2 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/beta.git ref=main read=1 of=2 partial=1 plugins=beta-skill]',
  ]);
  const betaPartial = partialAfterRecurrence.groups[0].targets.find(t => t.repoLabel === 'acme/beta')!;
  assert.equal(betaPartial.lastRecoveryAt, '2026-12-15T10:12:00.000Z');
  assert.equal(betaPartial.partialAt, '2026-12-15T10:30:00.000Z');
  assert.equal(betaPartial.partialRead, 1);
  assert.equal(betaPartial.partialOf, 2);
  assert.match(targetEvidence(betaPartial), /recovered 2026-12-15 10:12:00 UTC · failed again 2026-12-15 10:25:00 UTC · read 1 of 2 plugins at 2026-12-15 10:30:00 UTC/);

  // Single-target recurrence group evidence includes recovery and recurrence timestamps cleanly.
  const singleRecur = analyzeLog([
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/acme/flaky.git at main: Network down. [ck op=plugin-text status=failed severity=error cause=network repo=https://github.com/acme/flaky.git ref=main step=probe]',
    '2026-12-15T10:05:00.000Z plugin text: https://github.com/acme/flaky.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/flaky.git ref=main read=1 of=1 plugins=p]',
    '2026-12-15T10:10:00.000Z plugin text: https://github.com/acme/flaky.git at main: Network down. [ck op=plugin-text status=failed severity=error cause=network repo=https://github.com/acme/flaky.git ref=main step=probe]',
  ]);
  assert.equal(groupEvidence(singleRecur.groups[0]), 'Recovered 2026-12-15 10:05:00 UTC · failed again 2026-12-15 10:10:00 UTC');
  // Raw step= slug is never exposed as target.operation when no human bracket exists.
  assert.equal(singleRecur.groups[0].targets[0].operation, undefined);
});

test('handles multi-attempt failures, ambiguous access, targetless isolation, and never collapses distinct causes with identical prose', () => {
  const lines = [
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/sumup/sumup-skills.git at main: No access, or no repository there: the server doesn’t say which. Check the address and that your account can read it. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=no-access repo=https://github.com/sumup/sumup-skills.git ref=main step=probe retry_min=10 retry_at=2026-12-15T10:10:00.000Z]',
    '2026-12-15T10:10:01.000Z plugin text: https://github.com/sumup/sumup-skills.git at main: No access, or no repository there: the server doesn’t say which. Check the address and that your account can read it. [Checking server capabilities] Tried again in 20 minutes. [ck op=plugin-text status=failed severity=error cause=no-access repo=https://github.com/sumup/sumup-skills.git ref=main step=probe retry_min=20 retry_at=2026-12-15T10:30:01.000Z]',
    // Two distinct output-limit caps (4 MB stderr vs 32 MB stdout) even if prose happened to be identical:
    '2026-12-15T10:00:05.000Z plugin text: https://github.com/SAP/open-ux-tools.git at main: Output exceeded limit. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=output-limit repo=https://github.com/SAP/open-ux-tools.git ref=main step=probe truncated=1 limit_bytes=4194304 stream=stderr retry_min=10]',
    '2026-12-15T10:00:06.000Z plugin text: https://github.com/big/monorepo.git at main: Output exceeded limit. [Reading plugin files] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=output-limit repo=https://github.com/big/monorepo.git ref=main step=read-files truncated=1 limit_bytes=33554432 stream=stdout retry_min=10]',
    // Two distinct causes with identical prose must stay two separate groups:
    '2026-12-15T10:00:07.000Z plugin text: https://github.com/acme/a.git at main: Access problem. [ck op=plugin-text status=failed severity=error cause=sign-in repo=https://github.com/acme/a.git ref=main step=probe]',
    '2026-12-15T10:00:08.000Z plugin text: https://github.com/acme/b.git at main: Access problem. [ck op=plugin-text status=failed severity=error cause=passphrase repo=https://github.com/acme/b.git ref=main step=probe]',
    // Targetless failure sharing a cause with a targeted group that later recovers must NOT disappear into Resolved:
    '2026-12-15T10:00:09.000Z plugin text: Network unreachable. [ck op=plugin-text status=failed severity=error cause=network]',
    '2026-12-15T10:00:10.000Z plugin text: https://github.com/acme/net.git at main: Network unreachable. [ck op=plugin-text status=failed severity=error cause=network repo=https://github.com/acme/net.git ref=main step=probe]',
    '2026-12-15T10:05:00.000Z plugin text: https://github.com/acme/net.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/net.git ref=main read=1 of=1 plugins=p]',
  ];
  const analysis = analyzeLog(lines);
  assert.equal(analysis.groups.length, 7);
  const noAccess = analysis.groups.find(g => g.cause === 'no-access')!;
  assert.equal(noAccess.occurrences, 2);
  assert.equal(noAccess.targets[0].attempts, 2);
  assert.equal(noAccess.targets[0].retryMin, 20);
  assert.equal(analysis.groups.filter(g => g.cause === 'output-limit').length, 2);
  assert.ok(analysis.groups.some(g => g.cause === 'sign-in'));
  assert.ok(analysis.groups.some(g => g.cause === 'passphrase'));
  const netResolved = analysis.groups.find(g => g.cause === 'network' && g.targets.length === 1)!;
  const netUntargeted = analysis.groups.find(g => g.cause === 'network' && g.targets.length === 0)!;
  assert.equal(netResolved.resolved, true);
  assert.match(groupEvidence(netResolved), /^1 repository recovered/);
  assert.equal(netUntargeted.resolved, false);
  assert.deepEqual(groupStatus(netUntargeted), { label: 'Logged', tone: 'neutral' });
});

test('never claims resolution from silence, restart, summary, unrelated repo/op, missing op, read=0, or disjoint/subset plugin lists', () => {
  const lines = [
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/sumup/sumup-skills.git at main: No access. [ck op=plugin-text status=failed severity=error cause=no-access repo=https://github.com/sumup/sumup-skills.git ref=main step=probe retry_min=10]',
    '2026-12-15T10:00:01.000Z plugin text: https://github.com/acme/pinned.git at sha1111: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/pinned.git ref=sha1111 step=probe retry_min=10]',
    '2026-12-15T10:00:02.000Z plugin text: https://github.com/acme/suite.git at main: beta: missing folder. [ck op=plugin-text status=failed severity=error cause=missing-folder repo=https://github.com/acme/suite.git ref=main step=list-folder plugin=beta]',
    // Repo-level failure listing plugins=alpha,beta:
    '2026-12-15T10:00:03.000Z plugin text: https://github.com/acme/multi.git at main: Network down. [ck op=plugin-text status=failed severity=error cause=network repo=https://github.com/acme/multi.git ref=main step=probe plugins=alpha,beta]',
    '2026-12-15T10:00:04.000Z plugin text: https://github.com/acme/zero.git at main: Sign-in needed. [ck op=plugin-text status=failed severity=error cause=sign-in repo=https://github.com/acme/zero.git ref=main step=probe]',
    '2026-12-15T10:05:00.000Z window closed',
    '2026-12-15T10:05:02.000Z window created',
    '2026-12-15T10:05:03.000Z page loaded',
    // Unrelated repo, different ref, different op, missing op, empty ref, read=0 of=0, disjoint plugins=gamma, aggregate summary:
    '2026-12-15T10:05:10.000Z plugin text: https://github.com/other/healthy.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/other/healthy.git ref=main read=1 of=1 plugins=healthy]',
    '2026-12-15T10:05:11.000Z plugin text: https://github.com/acme/pinned.git at sha2222: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/pinned.git ref=sha2222 read=1 of=1 plugins=p1]',
    '2026-12-15T10:05:12.000Z source: ok [ck op=sources status=ok repo=https://github.com/sumup/sumup-skills.git ref=main]',
    '2026-12-15T10:05:13.000Z malformed ok without op [ck status=ok repo=https://github.com/sumup/sumup-skills.git ref=main]',
    '2026-12-15T10:05:13.500Z malformed ok without ref [ck op=plugin-text status=ok repo=https://github.com/sumup/sumup-skills.git read=1 of=1]',
    '2026-12-15T10:05:14.000Z plugin text: https://github.com/acme/suite.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/suite.git ref=main read=1 of=1 plugins=alpha]',
    '2026-12-15T10:05:14.100Z plugin text: https://github.com/acme/suite.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/suite.git ref=main read=1 of=1]',
    '2026-12-15T10:05:14.150Z plugin text: recovered 1 repository. [ck op=plugin-text status=ok repos=https://github.com/acme/suite.git|main read=0 of=0]',
    '2026-12-15T10:05:14.200Z plugin text: https://github.com/acme/multi.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/multi.git ref=main read=1 of=1 plugins=gamma]',
    '2026-12-15T10:05:14.300Z plugin text: https://github.com/acme/multi.git at main: read 1 of 2 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/multi.git ref=main read=1 of=2 partial=1 plugins=gamma]',
    '2026-12-15T10:05:14.400Z plugin text: https://github.com/acme/zero.git at main: read 0 of 0 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/zero.git ref=main read=0 of=0]',
    '2026-12-15T10:05:15.000Z plugin text: read 332 of 334 plugins (2 couldn’t be read). [ck op=plugin-text status=summary read=332 of=334 failed=2]',
    '2026-12-15T10:06:00.000Z plugin text: turned off',
  ];
  const analysis = analyzeLog(lines);
  const noAccess = analysis.groups.find(g => g.cause === 'no-access')!;
  assert.equal(noAccess.resolved, false);
  assert.equal(noAccess.targets[0].supersededBy, undefined);
  assert.equal(noAccess.pausedAt, '2026-12-15T10:06:00.000Z');
  // Single-repo ok without plugins= and batched repos= with read=0 of=0 must NOT resolve plugin=beta!
  const missing = analysis.groups.find(g => g.cause === 'missing-folder')!;
  assert.equal(missing.resolved, false);
  // Stripped plugin prefix capitalizes the leading letter of the group message.
  assert.equal(missing.message, 'Missing folder.');
  const multi = analysis.groups.find(g => g.cause === 'network')!;
  assert.equal(multi.resolved, false);
  assert.deepEqual(targetStatus(multi.targets[0]), { label: 'Active', tone: 'active' });
  assert.equal(analysis.groups.find(g => g.cause === 'sign-in')!.resolved, false);

  // Different-ref success must NEVER supersede or hide a still-failing ref!
  const pinnedGroup = analysis.groups.find(g => g.cause === 'xcode-license')!;
  assert.equal(pinnedGroup.resolved, false);
  assert.equal(pinnedGroup.openCount, 1);
  assert.equal(pinnedGroup.supersededCount, 0);
  assert.deepEqual(groupStatus(pinnedGroup), { label: 'Active', tone: 'active' });

  // Incremental multi-plugin recovery: alpha recovers first (Partial 1 of 2), then beta recovers -> Resolved!
  // Also repeating failure with plugins=alpha alone must NOT erase outstanding beta!
  const incremental = analyzeLog([
    ...lines,
    '2026-12-15T10:06:10.000Z plugin text: https://github.com/acme/multi.git at main: read 1 of 2 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/multi.git ref=main read=1 of=2 partial=1 plugins=alpha]',
    '2026-12-15T10:06:12.000Z plugin text: https://github.com/acme/multi.git at main: Network down. [ck op=plugin-text status=failed severity=error cause=network repo=https://github.com/acme/multi.git ref=main step=probe retry_min=20 plugins=alpha]',
    '2026-12-15T10:06:15.000Z plugin text: https://github.com/acme/multi.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/multi.git ref=main read=1 of=1 plugins=alpha]',
  ]);
  const multiStillPartial = incremental.groups.find(g => g.cause === 'network')!;
  assert.equal(multiStillPartial.resolved, false);
  assert.deepEqual(targetStatus(multiStillPartial.targets[0]), { label: 'Partial', tone: 'partial' });
  assert.match(targetEvidence(multiStillPartial.targets[0]), /read 1 of 2 plugins/);
  // Stale retry_at must be cleared when a newer failure provides only retry_min (no retry_at).
  assert.equal(multiStillPartial.targets[0].retryAt, undefined);
  const incrementalDone = analyzeLog([
    ...lines,
    '2026-12-15T10:06:10.000Z plugin text: https://github.com/acme/multi.git at main: read 1 of 2 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/multi.git ref=main read=1 of=2 partial=1 plugins=alpha]',
    '2026-12-15T10:06:20.000Z plugin text: https://github.com/acme/multi.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/multi.git ref=main read=1 of=1 plugins=beta]',
  ]);
  assert.equal(incrementalDone.groups.find(g => g.cause === 'network')!.resolved, true);

  // Turning reading back on clears pausedAt.
  const resumed = analyzeLog([
    ...lines,
    '2026-12-15T10:07:00.000Z plugin text: turned on',
  ]);
  assert.equal(resumed.groups.find(g => g.cause === 'no-access')!.pausedAt, undefined);
});

test('partial recovery never reopens resolved targets, never causes false recurrence, clears on later failure, and matches badge tone with evidence', () => {
  const lines = [
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/acme/suite.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/suite.git ref=main step=probe plugins=alpha,beta]',
    '2026-12-15T10:00:01.000Z plugin text: https://github.com/acme/other.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/other.git ref=main step=probe]',
    '2026-12-15T10:10:00.000Z plugin text: recovered https://github.com/acme/suite.git at main: read 1 of 2 plugins. [ck op=plugin-text status=recovered repo=https://github.com/acme/suite.git ref=main read=1 of=2 partial=1 plugins=alpha]',
    '2026-12-15T10:10:01.000Z plugin text: https://github.com/acme/other.git at main: read 0 of 2 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/other.git ref=main read=0 of=2 partial=1]',
  ];
  const mid = analyzeLog(lines);
  const g = mid.groups[0];
  assert.deepEqual(groupStatus(g), { label: 'Partially resolved', tone: 'partial' });
  assert.equal(g.partialCount, 1);
  assert.match(groupEvidence(g), /1 partially recovered, 1 active of 2 repositories/);
  assert.deepEqual(targetStatus(g.targets.find(t => t.repoLabel === 'acme/suite')!), { label: 'Partial', tone: 'partial' });
  assert.deepEqual(targetStatus(g.targets.find(t => t.repoLabel === 'acme/other')!), { label: 'Active', tone: 'active' });

  // Failure after partial read must NOT claim recurrence and must clear stale partial read counts.
  const failedAgain = analyzeLog([
    ...lines,
    '2026-12-15T10:20:00.000Z plugin text: https://github.com/acme/suite.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/suite.git ref=main step=probe]',
  ]);
  const suiteAfterFail = failedAgain.groups[0].targets.find(t => t.repoLabel === 'acme/suite')!;
  assert.equal(suiteAfterFail.recurred, false);
  assert.equal(suiteAfterFail.partialRead, undefined);
  assert.deepEqual(targetStatus(suiteAfterFail), { label: 'Active', tone: 'active' });
  assert.match(targetEvidence(suiteAfterFail), /last failed 2026-12-15 10:20:00 UTC/);

  // Partial read after an already-resolved full recovery must NOT reopen the resolved target.
  const stayedResolved = analyzeLog([
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/acme/suite.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/suite.git ref=main step=probe]',
    '2026-12-15T10:10:00.000Z plugin text: https://github.com/acme/suite.git at main: read 2 of 2 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/suite.git ref=main read=2 of=2 plugins=alpha,beta]',
    '2026-12-15T10:15:00.000Z plugin text: https://github.com/acme/suite.git at main: read 1 of 2 plugins. [ck op=plugin-text status=ok repo=https://github.com/acme/suite.git ref=main read=1 of=2 partial=1 plugins=alpha]',
  ]);
  assert.equal(stayedResolved.groups[0].resolved, true);
});

test('distinguishes sibling plugins vs multiple refs (including same plugin on 2 refs), and supersedes same-ref cause changes neutrally', () => {
  const lines = [
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/acme/suite.git at main: alpha: missing folder. [ck op=plugin-text status=failed severity=error cause=missing-folder repo=https://github.com/acme/suite.git ref=main step=list-folder plugin=alpha]',
    '2026-12-15T10:00:01.000Z plugin text: https://github.com/acme/suite.git at main: beta: missing folder. [ck op=plugin-text status=failed severity=error cause=missing-folder repo=https://github.com/acme/suite.git ref=main step=list-folder plugin=beta]',
    // Same plugin failing on two refs must say "2 refs in 1 repository", NOT "2 plugins"!
    '2026-12-15T10:00:02.000Z plugin text: https://github.com/acme/dup.git at v1: solo: too many files. [ck op=plugin-text status=failed severity=error cause=too-many-files repo=https://github.com/acme/dup.git ref=v1 plugin=solo]',
    '2026-12-15T10:00:03.000Z plugin text: https://github.com/acme/dup.git at v2: solo: too many files. [ck op=plugin-text status=failed severity=error cause=too-many-files repo=https://github.com/acme/dup.git ref=v2 plugin=solo]',
    // Two refs on one repo recovering one at a time: sha2222 recovering leaves sha1111 Active!
    '2026-12-15T10:00:05.000Z plugin text: https://github.com/acme/tools.git at sha1111: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/tools.git ref=sha1111 step=probe plugins=p1]',
    '2026-12-15T10:00:06.000Z plugin text: https://github.com/acme/tools.git at sha2222: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/tools.git ref=sha2222 step=probe plugins=p2]',
    '2026-12-15T10:00:10.000Z plugin text: https://github.com/acme/tools.git at sha2222: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/tools.git ref=sha2222 read=1 of=1 plugins=p2]',
    // Cause change on the same repo/ref supersedes neutrally (never leaking "no access"), while disjoint plugins stay Active:
    '2026-12-15T10:01:00.000Z plugin text: https://github.com/acme/x.git at main: Network down. [ck op=plugin-text status=failed severity=error cause=network repo=https://github.com/acme/x.git ref=main step=probe plugins=alpha]',
    '2026-12-15T10:01:30.000Z plugin text: https://github.com/acme/x.git at main: Sign-in needed. [ck op=plugin-text status=failed severity=error cause=sign-in repo=https://github.com/acme/x.git ref=main step=probe plugins=beta]',
    '2026-12-15T10:02:00.000Z plugin text: https://github.com/acme/x.git at main: No access. [ck op=plugin-text status=failed severity=error cause=no-access repo=https://github.com/acme/x.git ref=main step=probe plugins=alpha]',
  ];
  const analysis = analyzeLog(lines);
  const missing = analysis.groups.find(g => g.cause === 'missing-folder')!;
  assert.equal(missing.repoCount, 1);
  assert.equal(missing.targets.length, 2);
  assert.equal(targetCountPhrase(missing), '2 plugins in 1 repository');

  const samePluginTwoRefs = analysis.groups.find(g => g.cause === 'too-many-files')!;
  assert.equal(targetCountPhrase(samePluginTwoRefs), '2 refs in 1 repository');

  const multiRef = analysis.groups.find(g => g.cause === 'xcode-license')!;
  assert.equal(targetCountPhrase(multiRef), '2 refs in 1 repository');
  assert.equal(multiRef.resolvedCount, 1);
  assert.equal(multiRef.openCount, 1);
  assert.equal(multiRef.supersededCount, 0);

  const net = analysis.groups.find(g => g.cause === 'network')!;
  assert.equal(net.resolved, false);
  assert.equal(net.openCount, 0);
  assert.equal(net.supersededCount, 1);
  assert.deepEqual(groupStatus(net), { label: 'Superseded', tone: 'neutral' });
  assert.equal(net.targets[0].supersededBy, 'later failed with another error');
  assert.equal(filterLog(analysis, { ...defaultFilter, query: 'another error' }).length, 1);
  assert.equal(filterLog(analysis, { ...defaultFilter, status: 'superseded' }).length, 1);
  // Disjoint plugin=beta failure on the same ref was NOT falsely superseded by alpha's failure!
  assert.equal(analysis.groups.find(g => g.cause === 'sign-in')!.openCount, 1);
  assert.equal(analysis.groups.find(g => g.cause === 'no-access')!.openCount, 1);
});

test('coalesces legacy Xcode license and developer-tools lines with structured causes via shared plugins.ts gitSetupFailure, keeping unlike failures separate', () => {
  const lines = [
    '2026-12-15T09:00:00.000Z plugin text: /Users/me/My Repos/local-tools at main: No access, or no repository there. Tried again in 10 minutes.',
    '2026-12-15T09:00:30.000Z plugin text: https://github.com/org/damaged-tools.git at main: No access, or no repository there. Tried again in 10 minutes.',
    '2026-12-15T09:01:00.000Z plugin text: https://github.com/legacy/old-xcode-a.git at main: You have not agreed to the Xcode license agreements. Tried again in 10 minutes.',
    `2026-12-15T09:01:05.000Z plugin text: https://github.com/legacy/old-xcode-b.git at main: ${XCODE_LICENSE_PROBLEM} Tried again in 20 minutes.`,
    '2026-12-15T09:01:10.000Z plugin text: https://github.com/legacy/old-tools-a.git at main: xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools). Tried again in 10 minutes.',
    `2026-12-15T09:01:15.000Z plugin text: https://github.com/legacy/old-tools-b.git at main: ${XCODE_TOOLS_PROBLEM} Tried again in 10 minutes.`,
    // Remote-prefixed output must NOT falsely classify as local Xcode license block:
    '2026-12-15T09:01:20.000Z plugin text: https://github.com/legacy/remote-echo.git at main: remote: You have not agreed to the Xcode license agreements. Tried again in 10 minutes.',
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/acme/new-xcode.git at main: Git is blocked until you accept the Xcode license agreement. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/new-xcode.git ref=main step=probe retry_min=10]',
    '2026-12-15T10:00:02.000Z plugin text: https://github.com/acme/new-tools.git at main: Install Command Line Tools. [Checking server capabilities] Tried again in 10 minutes. [ck op=plugin-text status=failed severity=error cause=xcode-tools repo=https://github.com/acme/new-tools.git ref=main step=probe retry_min=10]',
    '2026-12-15T10:00:05.000Z plugin text: https://github.com/sumup/sumup-skills.git at main: No access, or no repository there. [ck op=plugin-text status=failed severity=error cause=no-access repo=https://github.com/sumup/sumup-skills.git ref=main step=probe]',
    '2026-12-15T10:15:00.000Z plugin text: https://github.com/legacy/old-xcode-a.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/legacy/old-xcode-a.git ref=main read=1 of=1 plugins=p1]',
    // Real app errors & warnings across src/:
    '2026-12-15T10:16:00.000Z request history prune failed: Error: EACCES permission denied',
    '2026-12-15T10:16:01.000Z request plugin updates failed: Error: timeout',
    '2026-12-15T10:16:02.000Z plugin updates: the plugins record couldn’t be saved: EROFS',
    '2026-12-15T10:16:03.000Z The plugin outcome couldn’t be recorded. Error: EIO',
    '2026-12-15T10:16:04.000Z plugin updates: checked (couldn’t read market-a): 2 due',
    '2026-12-15T10:16:05.000Z plugin updates: checked (couldn’t read market-a): 5 due, 1 waiting',
    '2026-12-15T10:16:06.000Z skills:apply foo in claude-cli: held: waiting for confirmation',
    '2026-12-15T10:16:07.000Z Kept /tmp/a beside /tmp/b: conflict',
    '2026-12-15T10:16:08.000Z Could not observe configuration: ENOSPC',
    '2026-12-15T10:16:09.000Z Activity could not be saved: EROFS',
    '2026-12-15T10:16:10.000Z Copilot CLI MCP session deletion could not be confirmed: EBUSY',
    '2026-12-15T10:16:11.000Z feed: failed: unreachable',
  ];
  const analysis = analyzeLog(lines, { classifyLegacy: classifyLegacyWithPlugins });

  // Legacy raw Apple + #4 formatted Xcode license lines coalesce with structured xcode-license into ONE group (3 repos, 1 recovered, 2 active).
  const xcodeLicense = analysis.groups.filter(g => g.cause === 'xcode-license');
  assert.equal(xcodeLicense.length, 1);
  assert.equal(xcodeLicense[0].targets.length, 3);
  assert.equal(xcodeLicense[0].resolvedCount, 1);
  assert.equal(xcodeLicense[0].openCount, 2);
  assert.equal(xcodeLicense[0].message, 'Git is blocked until you accept the Xcode license agreement.');
  assert.ok(xcodeLicense[0].targets.some(t => t.repoLabel === 'legacy/old-xcode-b' && t.legacy));

  // Legacy raw xcrun + #4 formatted Xcode developer-tools lines coalesce with structured xcode-tools into ONE separate group (3 repos).
  const xcodeTools = analysis.groups.filter(g => g.cause === 'xcode-tools');
  assert.equal(xcodeTools.length, 1);
  assert.equal(xcodeTools[0].targets.length, 3);
  assert.ok(xcodeTools[0].targets.some(t => t.repoLabel === 'legacy/old-tools-a' && t.legacy));
  assert.ok(xcodeTools[0].targets.some(t => t.repoLabel === 'legacy/old-tools-b' && t.legacy));

  // Remote-prefixed Xcode wording stays in its own legacy group, NOT coalesced into local xcode-license!
  assert.ok(analysis.groups.some(g => g.legacy && g.targets.some(t => t.repoLabel === 'legacy/remote-echo')));

  // Without classifyLegacy, pure logview.ts performs ZERO duplicated Xcode diagnosis.
  const withoutHook = analyzeLog([
    '2026-12-15T09:01:00.000Z plugin text: https://github.com/legacy/old-xcode-a.git at main: You have not agreed to the Xcode license agreements. Tried again in 10 minutes.',
    '2026-12-15T10:00:00.000Z plugin text: https://github.com/acme/new-xcode.git at main: Git is blocked. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/new-xcode.git ref=main]',
  ]);
  assert.equal(withoutHook.groups.length, 2);

  // Unlike legacy prose stays separate from structured no-access; legacy local path with spaces & "damaged" URL both parse!
  const legacyNoAccess = analysis.groups.find(g => g.legacy && g.message.includes('No access'))!;
  assert.equal(legacyNoAccess.targets.length, 2);
  assert.ok(legacyNoAccess.targets.some(t => t.repo === '/Users/me/My Repos/local-tools'));
  assert.ok(legacyNoAccess.targets.some(t => t.repoLabel === 'org/damaged-tools'));

  // Single-line request failure omits redundant detail; real app errors & ops parse cleanly.
  const historyPrune = analysis.groups.find(g => g.op === 'history prune')!;
  assert.equal(historyPrune.detail, undefined);
  assert.deepEqual(groupStatus(historyPrune), { label: 'Logged', tone: 'neutral' });
  assert.equal(groupEvidence(historyPrune), 'Last logged 2026-12-15 10:16:00 UTC');
  assert.ok(analysis.groups.some(g => g.op === 'plugin updates'));
  assert.ok(analysis.groups.some(g => g.message.includes('the plugins record couldn’t be saved')));
  assert.ok(analysis.groups.some(g => g.message.includes('The plugin outcome couldn’t be recorded')));
  assert.ok(analysis.groups.some(g => g.op === 'skills:apply' && g.severity === 'warning'));
  assert.ok(analysis.groups.some(g => g.op === 'sync' && g.message.startsWith('Kept /tmp/a beside')));
  assert.ok(analysis.groups.some(g => g.message.startsWith('Could not observe configuration:')));
  assert.ok(analysis.groups.some(g => g.message.startsWith('Activity could not be saved:')));
  assert.ok(analysis.groups.some(g => g.message.startsWith('Copilot CLI MCP session deletion could not be confirmed:')));
  const checkedWarns = analysis.groups.filter(g => g.message.includes('checked (couldn’t read market-a)'));
  assert.equal(checkedWarns.length, 1);
  assert.equal(checkedWarns[0].occurrences, 2);
  assert.ok(analysis.groups.some(g => g.op === 'feed'));

  // Logged status filter finds targetless entries; Active excludes them.
  assert.equal(filterLog(analysis, { query: 'history prune', severity: 'all', status: 'active' }).length, 0);
  assert.equal(filterLog(analysis, { query: 'history prune', severity: 'all', status: 'logged' }).length, 1);
});

test('preserves >200-line discoverability, enforces 10,000-line cap across multiline entries, uses file order over skewed clocks, and strips encoded repos + CRLF', () => {
  const lines = [
    'orphan continuation from trimmed earlier line\r',
    '2026-12-15T10:00:00.000Z request sync:apply failed: Error: ENOENT no such file\r',
    '    at applySkills (/app/dist/main.cjs:123:4)\r',
    '2026-12-15T12:00:00.000Z plugin text: https://github.com/acme/skew-a.git at main: Xcode license required.\nPlease run sudo xcodebuild -license. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/skew-a.git ref=main step=probe plugins=my%20plugin%2C1]',
    '2026-12-15T12:00:01.000Z plugin text: https://github.com/acme/skew-b.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/skew-b.git ref=main step=probe]',
    '2026-12-15T12:30:00.000Z plugin text: https://github.com/acme/skew-a.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/acme/skew-a.git ref=main read=1 of=1 plugins=my%20plugin%2C1]',
    '2026-12-15T09:00:00.000Z plugin text: recovered 1 repository. [ck op=plugin-text status=recovered repos=https://github.com/acme/skew-b.git|main]',
    // Encoded pipe/comma/space in prose & [ck]:
    '2026-12-15T10:01:00.000Z plugin text: /tmp/my%20repos/a%2Cb%7Cc at main: Failed. [ck op=plugin-text status=failed severity=error cause=network repo=%2Ftmp%2Fmy%20repos%2Fa%2Cb%7Cc ref=main step=probe]',
    '2026-12-15T10:01:05.000Z plugin text: recovered 1 repository. [ck op=plugin-text status=recovered repos=%2Ftmp%2Fmy%20repos%2Fa%2Cb%7Cc|main]',
    ...Array.from({ length: 240 }, (_, i) => `2026-12-15T10:02:${String(i % 60).padStart(2, '0')}.000Z plugin text: https://github.com/healthy/repo-${i}.git at main: read 1 of 1 plugin. [ck op=plugin-text status=ok repo=https://github.com/healthy/repo-${i}.git ref=main read=1 of=1 plugins=p]`),
  ];
  const analysis = analyzeLog(lines);
  assert.equal(analysis.leadingOrphan, true);
  assert.equal(analysis.earlierUnanalyzed, 0);
  const reqGroup = analysis.groups.find(g => g.op === 'sync:apply')!;
  assert.ok(reqGroup.detail?.includes('applySkills'));
  assert.ok(!reqGroup.message.includes('\r'));
  const skew = analysis.groups.find(g => g.cause === 'xcode-license')!;
  assert.equal(skew.resolved, true);
  assert.equal(skew.lastRecoveryAt, '2026-12-15T09:00:00.000Z');
  assert.deepEqual(skew.targets.find(t => t.repoLabel === 'acme/skew-a')!.plugins, ['my plugin,1']);
  const encoded = analysis.groups.find(g => g.cause === 'network')!;
  assert.equal(encoded.resolved, true);
  assert.equal(encoded.targets[0].repo, '/tmp/my repos/a,b|c');
  assert.equal(encoded.message, 'Failed.');

  // 10,000-line analysis cap slicing across a multiline entry excludes pre-cap failure and flags leadingOrphan.
  const huge = [
    '2026-12-15T08:00:00.000Z request old:op failed: Error: pre-cap',
    '    at frame1 (/app/main.cjs:1:1)',
    '    at frame2 (/app/main.cjs:2:2)',
    ...Array.from({ length: MAX_ANALYZED_LINES - 1 }, (_, i) => `2026-12-15T10:00:00.000Z filler ${i}`),
  ];
  const capped = analyzeLog(huge);
  assert.equal(capped.totalLines, MAX_ANALYZED_LINES + 2);
  assert.equal(capped.analyzedLines, MAX_ANALYZED_LINES);
  assert.equal(capped.earlierUnanalyzed, 2);
  assert.equal(capped.leadingOrphan, true);
  assert.equal(capped.groups.length, 0);
});

test('search narrows to one matching repository inside a multi-repo group while preserving full group context', () => {
  const lines = [
    '2026-12-15T10:00:01.000Z plugin text: https://github.com/acme/alpha.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/alpha.git ref=main step=probe]',
    '2026-12-15T10:00:02.000Z plugin text: https://github.com/acme/needle-repo.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/needle-repo.git ref=main step=probe]',
    '2026-12-15T10:00:03.000Z plugin text: https://github.com/acme/omega.git at main: Xcode license required. [ck op=plugin-text status=failed severity=error cause=xcode-license repo=https://github.com/acme/omega.git ref=main step=probe]',
    '2026-12-15T10:00:04.000Z plugin text: https://github.com/sumup/sumup-skills.git at main: No access. [ck op=plugin-text status=failed severity=error cause=no-access repo=https://github.com/sumup/sumup-skills.git ref=main step=probe]',
  ];
  const analysis = analyzeLog(lines);
  const found = filterLog(analysis, { query: 'needle-repo', severity: 'all', status: 'all' });
  assert.equal(found.length, 1);
  assert.equal(found[0].group.cause, 'xcode-license');
  assert.equal(found[0].group.targets.length, 3);
  assert.equal(found[0].narrowed, true);
  assert.deepEqual(found[0].matchedTargets.map(t => t.repoLabel), ['acme/needle-repo']);

  const byCause = filterLog(analysis, { query: 'xcode', severity: 'all', status: 'all' });
  assert.equal(byCause.length, 1);
  assert.equal(byCause[0].narrowed, false);
  assert.equal(byCause[0].matchedTargets.length, 3);
});

test('shortRepoLabel handles HTTPS, SSH (SCP and ssh:// with port), userinfo+port, encoded URLs and file:// paths; formatUtc renders stable UTC text', () => {
  assert.equal(shortRepoLabel('https://github.com/SAP/open-ux-tools.git'), 'SAP/open-ux-tools');
  assert.equal(shortRepoLabel('git@github.com:sumup/sumup-skills.git'), 'sumup/sumup-skills');
  assert.equal(shortRepoLabel('ssh://git@github.com:22/acme/tools.git'), 'acme/tools');
  assert.equal(shortRepoLabel('https://user@git.corp:8443/team/repo.git'), 'team/repo');
  assert.equal(shortRepoLabel('https://gitlab.com/team/My%20Repos/repo.git'), 'team/My Repos/repo');
  assert.equal(shortRepoLabel('file:///Users/me/My%20Repos/tools.git'), '/Users/me/My Repos/tools');
  assert.equal(formatUtc('2026-12-15T10:05:09.123Z'), '2026-12-15 10:05:09 UTC');
});
