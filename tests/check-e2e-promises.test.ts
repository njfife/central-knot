// Worked examples for the E2E Promise coercion guard (scripts/check-e2e-promises.mjs): proves it flags truthiness-tested
// Promises and thenables (including untyped CDP receivers) and accepts awaited checks and direct Promise poll returns.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { createVirtualFileSystem } from 'typescript/unstable/fs';
import { checkPromiseCoercions } from '../scripts/check-e2e-promises.mjs';

const root = resolve(import.meta.dirname, '..');

async function scanSnippet(code: string) {
  const file = resolve(root, '__virtual_e2e_promise_check__.mjs');
  return checkPromiseCoercions([file], { cwd: root, fs: createVirtualFileSystem({ [file]: code }) });
}

test('flags truthiness-tested Promises, untyped CDP calls, typed aliases, and custom thenables', async () => {
  const code = [
    'const until = async fn => Boolean(await fn());',
    'const check = (_name, ok) => ok;',
    'const syncFlag = () => true;',
    'const asyncFlag = async () => true;',
    '/** @param {any} a */',
    'async function bad(a) {',
    '  await until(() => !a.exists("#neg"));',                                 // line 7
    '  await until(() => a.exists("#left") || a.exists("#right"));',            // line 8
    '  await until(() => a.exists("#first") && a.exists("#second"));',          // line 9
    '  if (a.exists("#cond")) return;',                                         // line 10
    '  if (a.text("#txt") && syncFlag()) return;',                              // line 11
    '  if (syncFlag() && a.run("1")) return;',                                  // line 12
    '  if (syncFlag() ? a.value("#val") : false) return;',                      // line 13
    '  const aliased = Promise.resolve(false);',
    '  if (aliased) return;',                                                   // line 15
    '  const thenable = { then(done) { done(false); } };',
    '  check("custom thenable", thenable);',                                    // line 17
    '  const maybe = syncFlag() ? asyncFlag() : false;',
    '  const coerced = Boolean(maybe);',                                        // line 19
    '  return coerced;',
    '}',
  ].join('\n');

  const findings = await scanSnippet(code);
  assert.deepEqual(
    findings.map(hit => [hit.line, hit.text]),
    [
      [7, 'a.exists("#neg")'],
      [8, 'a.exists("#left")'],
      [9, 'a.exists("#first")'],
      [10, 'a.exists("#cond")'],
      [11, 'a.text("#txt")'],
      [12, 'a.run("1")'],
      [13, 'a.value("#val")'],
      [15, 'aliased'],
      [17, 'thenable'],
      [19, 'maybe'],
    ],
  );
});

test('accepts awaited checks, direct Promise-returning poll callbacks, boolean-left short circuits, and non-callable then', async () => {
  const code = [
    'const until = async fn => Boolean(await fn());',
    'const check = (_name, ok) => ok;',
    'const syncFlag = () => true;',
    '/** @param {any} a */',
    'async function good(a) {',
    '  await until(() => a.exists("#direct"));',
    '  await until(async () => !(await a.exists("#awaited-neg")));',
    '  await until(async () => (await a.exists("#one")) || await a.exists("#two"));',
    '  await until(async () => (await a.exists("#one")) && await a.exists("#two"));',
    '  await until(async () => (await a.exists("#one")) || a.exists("#two"));',
    '  await until(() => syncFlag() && a.exists("#right-only"));',
    '  await until(() => !syncFlag() || a.exists("#right-only"));',
    '  await until(() => (syncFlag() ? a.exists("#then") : a.exists("#else")));',
    '  const typed = { exists: async () => true };',
    '  await until(() => typed.exists());',
    '  await until(async () => (await typed.exists()) && await typed.exists());',
    '  if (await a.exists("#if-awaited")) return;',
    '  check("awaited check", await a.exists("#ok"));',
    '  const plain = { then: "not-callable" };',
    '  if (plain) return;',
    '}',
  ].join('\n');

  assert.deepEqual(await scanSnippet(code), []);
});

test('flags tested assignment expressions and parenthesized predicate/CDP callees while allowing storage and poll returns', async () => {
  const badCode = [
    'const check = (_name, ok) => ok;',
    '/** @param {any} a */',
    'async function bad(a) {',
    '  let ready = false;',
    '  let pending = Promise.resolve(false);',
    '  if ((ready = a.exists("#assign"))) return;',               // line 6
    '  if (ready &&= a.exists("#and-assign")) return;',           // line 7
    '  if (ready ||= a.exists("#or-assign")) return;',            // line 8
    '  if (ready ??= a.exists("#nullish-assign")) return;',       // line 9
    '  if (pending ??= false) return;',                           // line 10
    '  check("ready", (a.exists)("#paren-cdp"));',                // line 11
    '  (check)("ready", a.exists("#paren-check"));',              // line 12
    '  const b = (Boolean)(a.exists("#paren-bool"));',            // line 13
    '  return [ready, pending, b];',
    '}',
  ].join('\n');

  const findings = await scanSnippet(badCode);
  assert.deepEqual(
    findings.map(hit => [hit.line, hit.text]),
    [
      [6, 'a.exists("#assign")'],
      [7, 'a.exists("#and-assign")'],
      [8, 'a.exists("#or-assign")'],
      [9, 'a.exists("#nullish-assign")'],
      [10, 'pending'],
      [11, '(a.exists)("#paren-cdp")'],
      [12, 'a.exists("#paren-check")'],
      [13, 'a.exists("#paren-bool")'],
    ],
  );

  const goodCode = [
    'const until = async fn => Boolean(await fn());',
    'const check = (_name, ok) => ok;',
    '/** @param {any} a */',
    'async function good(a) {',
    '  let ready = false;',
    '  const stored = a.exists("#const-store");',
    '  ready = a.exists("#plain-store");',
    '  await until(() => (ready = a.exists("#poll-assign")));',
    '  await until(() => (ready &&= a.exists("#poll-and-assign")));',
    '  await until(() => (a.exists)("#poll-paren"));',
    '  if ((ready = await a.exists("#awaited-assign"))) return [stored, ready];',
    '  check("awaited paren", await (a.exists)("#awaited-paren"));',
    '  return [stored, ready];',
    '}',
  ].join('\n');

  assert.deepEqual(await scanSnippet(goodCode), []);
});

test('CLI prints file:line:col and exits non-zero on a violation, and exits zero on a clean file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ck-e2e-promises-'));
  try {
    const badFile = join(dir, 'bad.mjs'), goodFile = join(dir, 'good.mjs');
    writeFileSync(badFile, 'export function f(a) { return !a.exists("#x"); }\n');
    writeFileSync(goodFile, 'export async function f(a) { return !(await a.exists("#x")); }\n');
    const script = resolve(root, 'scripts/check-e2e-promises.mjs');
    const bad = spawnSync(process.execPath, [script, badFile], { cwd: root, encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /bad\.mjs:1:32: Promise coerced to boolean: a\.exists\("#x"\)/);
    const good = spawnSync(process.execPath, [script, goodFile], { cwd: root, encoding: 'utf8' });
    assert.equal(good.status, 0, good.stderr);
    assert.equal(good.stderr, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
