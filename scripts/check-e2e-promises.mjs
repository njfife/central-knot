// Static guard for scripts/e2e.mjs: flags Promise or thenable expressions coerced to booleans in truthiness-tested
// positions (conditions, `!`, short-circuit left operands, `Boolean(...)`, `check(..., ok)`, and tested logical/ternary/assignment
// branches), while allowing `await` and direct Promise returns from polling callbacks (`until(() => a.exists(...))`).
// Uses TypeScript 7's async checker API with a narrow method-name fallback when an untyped receiver yields `any`.
// Does not cover arbitrary `any` values outside those known async helpers or JavaScript inside renderer strings.
import { relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { API, SignatureKind, TypeFlags } from 'typescript/unstable/async';
import { SyntaxKind, skipTrivia, visitEachChild } from 'typescript/unstable/ast';

const ASYNC_CDP_METHODS = new Set(['exists', 'run', 'text', 'value']);
const NON_OBJECT_FLAGS = TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never | TypeFlags.Void | TypeFlags.Null
  | TypeFlags.Undefined | TypeFlags.BooleanLike | TypeFlags.NumberLike | TypeFlags.StringLike | TypeFlags.BigIntLike | TypeFlags.ESSymbolLike;

const unwrap = node => { while (node.kind === SyntaxKind.ParenthesizedExpression) node = node.expression; return node; };

/** Collects every AST expression in `sf` tested for truthiness (peeling parentheses and stopping at `await`). */
function collectTested(sf) {
  const tested = new Set();
  const mark = node => {
    const expr = unwrap(node);
    if (expr.kind === SyntaxKind.AwaitExpression) return;
    if (expr.kind === SyntaxKind.BinaryExpression) {
      const op = expr.operatorToken.kind;
      if (op === SyntaxKind.AmpersandAmpersandToken || op === SyntaxKind.BarBarToken || op === SyntaxKind.QuestionQuestionToken
        || op === SyntaxKind.AmpersandAmpersandEqualsToken || op === SyntaxKind.BarBarEqualsToken || op === SyntaxKind.QuestionQuestionEqualsToken) {
        mark(expr.left); mark(expr.right); return;
      }
      if (op === SyntaxKind.CommaToken || op === SyntaxKind.EqualsToken) { mark(expr.right); return; }
    }
    if (expr.kind === SyntaxKind.ConditionalExpression) { mark(expr.whenTrue); mark(expr.whenFalse); return; }
    tested.add(expr);
  };
  const walk = node => {
    const { kind } = node;
    if (kind === SyntaxKind.IfStatement || kind === SyntaxKind.WhileStatement || kind === SyntaxKind.DoStatement) mark(node.expression);
    else if (kind === SyntaxKind.ForStatement && node.condition) mark(node.condition);
    else if (kind === SyntaxKind.ConditionalExpression) mark(node.condition);
    else if (kind === SyntaxKind.PrefixUnaryExpression && node.operator === SyntaxKind.ExclamationToken) mark(node.operand);
    else if (kind === SyntaxKind.BinaryExpression) {
      const op = node.operatorToken.kind;
      if (op === SyntaxKind.AmpersandAmpersandToken || op === SyntaxKind.BarBarToken
        || op === SyntaxKind.AmpersandAmpersandEqualsToken || op === SyntaxKind.BarBarEqualsToken) mark(node.left);
    } else if (kind === SyntaxKind.CallExpression) {
      const callee = unwrap(node.expression);
      if (callee.kind === SyntaxKind.Identifier) {
        if (callee.text === 'Boolean' && node.arguments.length >= 1) mark(node.arguments[0]);
        if (callee.text === 'check' && node.arguments.length >= 2) mark(node.arguments[1]);
      }
    }
    return visitEachChild(node, walk);
  };
  walk(sf);
  return [...tested];
}

const isKnownAsyncCall = node => {
  if (node.kind !== SyntaxKind.CallExpression) return false;
  const callee = unwrap(node.expression);
  return callee.kind === SyntaxKind.PropertyAccessExpression && ASYNC_CDP_METHODS.has(callee.name.text);
};

/** Scans `files` for truthiness-tested Promises/thenables and returns sorted `file:line:column` findings. */
export async function checkPromiseCoercions(files, options = {}) {
  const cwd = options.cwd ?? resolve(import.meta.dirname, '..');
  const resolved = files.map(file => resolve(cwd, file));
  const api = new API({ cwd, ...(options.fs ? { fs: options.fs } : {}) });
  try {
    const snapshot = await api.updateSnapshot({ openFiles: resolved });
    const findings = [];
    for (const file of resolved) {
      const project = await snapshot.getDefaultProjectForFile(file);
      const sf = await project?.program.getSourceFile(file);
      if (!project || !sf) throw new Error(`Could not load source file ${file}`);
      const nodes = collectTested(sf);
      if (!nodes.length) continue;
      const checker = project.checker, types = await checker.getTypeAtLocation(nodes), cache = new Map();
      const isThenable = async type => {
        if (!type || type.isErrorType() || (type.flags & NON_OBJECT_FLAGS)) return false;
        if (cache.has(type.id)) return cache.get(type.id);
        cache.set(type.id, false);
        let hit = false;
        if (type.isUnionType() || type.isIntersectionType()) {
          for (const part of await type.getTypes()) if (await isThenable(part)) { hit = true; break; }
        } else {
          const thenSym = await checker.getPropertyOfType(type, 'then');
          const thenType = thenSym && await checker.getTypeOfSymbol(thenSym);
          if (thenType) {
            const parts = thenType.isUnionType() ? await thenType.getTypes() : [thenType];
            for (const part of parts) if ((await checker.getSignaturesOfType(part, SignatureKind.Call)).length > 0) { hit = true; break; }
          }
        }
        cache.set(type.id, hit);
        return hit;
      };
      for (let at = 0; at < nodes.length; at++) {
        const node = nodes[at], type = types[at];
        const untyped = !type || type.isErrorType() || !!(type.flags & TypeFlags.Any);
        if ((untyped && isKnownAsyncCall(node)) || (!untyped && await isThenable(type))) {
          const start = skipTrivia(sf.text, node.pos), { line, character } = sf.getLineAndCharacterOfPosition(start);
          findings.push({ file, line: line + 1, column: character + 1, text: sf.text.slice(start, node.end).replace(/\s+/g, ' ').slice(0, 120) });
        }
      }
    }
    return findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
  } finally {
    await api.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const root = resolve(import.meta.dirname, '..'), targets = process.argv.slice(2);
  const files = targets.length ? targets : [resolve(import.meta.dirname, 'e2e.mjs')];
  const started = performance.now(), findings = await checkPromiseCoercions(files, { cwd: root });
  for (const hit of findings) console.error(`${relative(root, hit.file)}:${hit.line}:${hit.column}: Promise coerced to boolean: ${hit.text}`);
  if (findings.length) {
    console.error(`Found ${findings.length} Promise coercion ${findings.length === 1 ? 'error' : 'errors'} (${Math.round(performance.now() - started)} ms).`);
    process.exit(1);
  }
}
