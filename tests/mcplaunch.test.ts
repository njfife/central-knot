// Synthetic fixture tests for MCP preview-to-launch alignment, lossy/unportable launch parsing,
// unresolved host/plugin template guards, bare-interpreter stdio guards, existing broken state,
// and saved connection status invalidation after changes. No live tools, real configs, or secrets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { holdsAt, pluginItems, serverAt } from '../src/atlink.ts';
import { installedContents, pluginContents, pluginDetail, pluginFiles, searchedParts } from '../src/catalogdetail.ts';
import { createMarketplaces, type MarketplaceEngine, type MarketplaceHost } from '../src/marketplaces.ts';
import { cannotHold, fromJson, mcpFile, pluginLaunchProblem, readTool, runsFrom, serverHash } from '../src/mcp.ts';
import {
  answerFor, askedNow, cellCheckable, cellKey, cellNow, cellSays,
  followView, launchBlockedTools, readAnswer, signinColumns, signinRows, summaryCheckedAt, syncSaved,
  type SigninChecks,
} from '../src/mcpsignin.ts';
import { checkSignin } from '../src/mcpsigninrun.ts';
import { readPlugin } from '../src/pluginlibrary.ts';
import { savePluginRecord } from '../src/pluginrecord.ts';
import * as engine from '../src/plugins.ts';
import { applyServers, serverEntry, serversView } from '../src/servers.ts';
import { storeVersion, saveLibrary, openLibrary } from '../src/serverstore.ts';
import { sharedFileAt } from '../src/librarypass.ts';
import { libraryGate, type ShareContext } from '../src/share.ts';
import { connectRepo } from '../src/gitrepo.ts';
import { world, live, git } from './gitrepo-world.ts';
import type { HarnessId, HomeView, MarketplaceView, PluginDetail, PluginsView } from '../src/types.ts';
import { sourceKinds } from '../src/sources.ts';
import { findById, installDom, textOf, type FakeNode } from './domstub.ts';
import { standIn } from './standin.ts';

let renderedRoot: FakeNode | undefined;
const api: Record<string, (...args: unknown[]) => unknown> = {};
installDom(new Proxy(api, { get: (target, name) => target[name as string] }), {
  userAgent: 'Linux',
  byId: id => (renderedRoot ? findById(renderedRoot, id) : undefined),
});
const { mcpPartsOf, differsIn } = await import('../src/pluginfiles.ts');
const { setRenderer, state } = await import('../src/app.ts');
const { checkColumns } = await import('../src/mcpconnections.ts');
const { mcpSigninPage } = await import('../src/mcpsigninpage.ts');
const { market, resetMarket } = await import('../src/pluginstate.ts');
const { pluginPage } = await import('../src/pluginpage.ts');

const put = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
};

async function makeTempDir(prefix: string) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), prefix)));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

async function makeSyntheticHome(tools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']) {
  const { dir: base, cleanup } = await makeTempDir('ck-mcplaunch-');
  const home = join(base, 'home');
  const dataDir = join(base, 'data');
  for (const folder of [
    '.claude/skills', '.claude/agents', '.copilot/skills', '.copilot/agents',
    '.codex/skills', '.codex/agents', '.pi/agent/skills', '.config/opencode',
    '.gemini/antigravity/skills',
  ]) {
    await mkdir(join(home, folder), { recursive: true });
  }
  await mkdir(dataDir, { recursive: true });
  const context: ShareContext = {
    home, mode: 'custom', read: async () => [], build: 'test',
    settingsPath: join(base, 'settings.json'), realHome: join(base, 'real'), settleMs: 0,
  };
  return { base, home, dataDir, context, tools, cleanup };
}

/** Builds a Codex-only marketplace fixture whose .codex-plugin/plugin.json points at ./runtime.json while a contradictory .mcp.json holds bare node. */
async function writeCodexRuntimeMarketplace(marketRoot: string) {
  const pluginDir = join(marketRoot, 'plugins/runtime-example');
  await put(join(marketRoot, '.agents/plugins/marketplace.json'), JSON.stringify({
    name: 'sample-codex-market',
    plugins: [{
      name: 'runtime-example',
      description: 'Synthetic Codex plugin with host-bound runtime and portable siblings.',
      version: '1.0.0',
      source: { source: 'local', path: './plugins/runtime-example' },
    }],
  }, null, 2));
  await put(join(pluginDir, '.codex-plugin/plugin.json'), JSON.stringify({
    name: 'runtime-example',
    version: '1.0.0',
    mcpServers: './runtime.json',
  }, null, 2));
  await put(join(pluginDir, 'runtime.json'), JSON.stringify({
    mcpServers: {
      cua_repl: {
        command: '/Applications/Example Host.app/Contents/Resources/node_repl',
        args: ['--stdio'],
        env: { RUNTIME_DIR: '${PLUGIN_ROOT}/runtime' },
      },
      portable: {
        command: 'sample-stdio',
        args: ['--format', 'json'],
        env: { MODE: 'sample', TRACE_ID: 'exact-value-1' },
      },
      'explicit-node': {
        command: 'node',
        args: ['/opt/synthetic/mcp-server.mjs', '--stdio'],
        env: { NODE_ENV: 'production' },
      },
    },
  }, null, 2));
  // Contradictory fallback .mcp.json that must NOT shadow ./runtime.json.
  await put(join(pluginDir, '.mcp.json'), JSON.stringify({
    mcpServers: {
      cua_repl: { command: 'node', args: [] },
      stale_fallback: { command: 'stale-fallback-mcp', args: ['--old'] },
    },
  }, null, 2));
  return { pluginDir };
}

test('Codex manifest mcpServers aligns catalog preview, offered detail, search, Sources Look, and Pi on-disk install without leaking fallback .mcp.json', async () => {
  const box = await makeSyntheticHome(['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli']);
  const marketRoot = join(box.base, 'market');
  try {
    const { pluginDir } = await writeCodexRuntimeMarketplace(marketRoot);

    // 1. Catalog preview
    const catalog = await engine.parseCatalog(marketRoot, marketRoot, 'folder', { counts: true, keepContents: true });
    assert.ok(catalog.codexOnly);
    const listed = catalog.plugins.find(p => p.name === 'runtime-example');
    assert.ok(listed?.contents);
    assert.deepEqual(
      listed.contents.mcpServers.map(s => s.name),
      ['cua_repl', 'explicit-node', 'portable'],
      'catalog preview reads ./runtime.json and does not leak stale_fallback from .mcp.json',
    );
    assert.ok(listed.contents.mcpServers.find(s => s.name === 'cua_repl')!.runs.includes('node_repl'));

    // 2. Direct catalogdetail readers (pluginContents, pluginDetail, pluginFiles, searchedParts)
    const codexOwn = await (await import('../src/catalogdetail.ts')).codexManifest(pluginDir, undefined, marketRoot);
    const files = await pluginFiles(pluginDir, {}, marketRoot, { codex: codexOwn });
    assert.deepEqual(Object.keys(files.servers).sort(), ['cua_repl', 'explicit-node', 'portable']);
    assert.equal('stale_fallback' in files.servers, false, 'pluginFiles does not leak fallback .mcp.json');

    // Without explicit codex option, a folder with ONLY .codex-plugin/plugin.json still reads ./runtime.json (no divergence!)
    const autoFiles = await pluginFiles(pluginDir, {}, marketRoot);
    assert.deepEqual(Object.keys(autoFiles.servers).sort(), ['cua_repl', 'explicit-node', 'portable']);
    const autoDetail = await pluginDetail(pluginDir, {}, marketRoot);
    assert.deepEqual(autoDetail.mcpServers.map(s => s.name), ['cua_repl', 'explicit-node', 'portable']);
    const autoSearched = await searchedParts(pluginDir, {}, marketRoot);
    assert.deepEqual(autoSearched.mcpServers.map(s => s.name), ['cua_repl', 'explicit-node', 'portable']);
    assert.ok(autoSearched.serverFiles.some(f => f.endsWith('runtime.json')));

    // 3. Sources Look (holdsAt) on standalone plugin folder
    const found = await holdsAt(marketRoot, 'plugins/runtime-example', 'https://example.test/team/runtime-example.git', sourceKinds());
    assert.equal(found.holds, 'listed', 'when at marketplace root, holdsAt recognizes listed plugin');
    const standaloneFound = await holdsAt(pluginDir, '', 'https://example.test/team/runtime-example.git', sourceKinds());
    assert.equal(standaloneFound.holds, 'plugin');
    const mcpItems = standaloneFound.kinds.find(k => k.entry.kind.kind === 'mcp')!.items;
    assert.deepEqual(mcpItems.map(i => i.key).sort(), ['cua_repl', 'explicit-node', 'portable']);
    const cuaLook = mcpItems.find(i => i.key === 'cua_repl')!;
    assert.ok('unreadable' in cuaLook && cuaLook.leftOut === true, 'cua_repl is blocked/leftOut in Sources Look');
    assert.ok(cuaLook.shownEntry && 'text' in cuaLook.shownEntry && cuaLook.shownEntry.text.includes('node_repl'), 'preview shows actual runtime.json entry');
    const portableLook = mcpItems.find(i => i.key === 'portable')!;
    assert.ok(!('unreadable' in portableLook), 'portable sibling is accepted');
    const explicitNodeLook = mcpItems.find(i => i.key === 'explicit-node')!;
    assert.ok(!('unreadable' in explicitNodeLook), 'explicit node script sibling is accepted');

    // 4. End-to-end Marketplaces detail + Pi install: verify exact on-disk ~/.pi/agent/mcp.json
    const stubEngine: MarketplaceEngine = {
      findClis: async () => ({ binaries: {}, apps: {} }),
      checkAccess: engine.checkAccess,
      addMarketplace: engine.addMarketplace,
      readCatalog: engine.readCatalog,
      readRemotePlugin: engine.readRemotePlugin,
      install: engine.install,
      uninstall: engine.uninstall,
      update: engine.update,
      setSkill: engine.setSkill,
      setPart: engine.setPart,
      setWhole: engine.setWhole,
    };
    const host: MarketplaceHost = {
      home: () => ({ home: box.home, actual: false, ready: true }),
      read: async () => ({ tools: box.tools, snapshots: [] }),
      writeAccess: async () => ({ allowed: true }),
      dataDir: box.dataDir,
      pickFolder: async () => undefined,
      openExternal: async () => {},
      share: () => box.context,
    };
    const markets = createMarketplaces(host, stubEngine);
    const added = await markets.add(marketRoot);
    assert.equal(added.problem, undefined);

    const detail = await markets.detail(marketRoot, 'runtime-example');
    assert.ok(detail);
    assert.deepEqual(detail.mcpServers.map(s => s.name), ['cua_repl', 'explicit-node', 'portable']);
    const offeredMcp = (detail.offeredItems ?? []).filter(part => part.kind === 'mcp');
    assert.deepEqual(offeredMcp.map(p => p.name).sort(), ['cua_repl', 'explicit-node', 'portable']);
    const cuaOffered = offeredMcp.find(p => p.name === 'cua_repl')!;
    assert.ok(cuaOffered.unreadable && cuaOffered.leftOut, 'cua_repl is blocked in offeredItems');
    assert.equal(offeredMcp.find(p => p.name === 'portable')!.unreadable, undefined);
    assert.equal(offeredMcp.find(p => p.name === 'explicit-node')!.unreadable, undefined);

    // Single-item put-only for blocked cua_repl in Pi must not write anything to Pi
    const blockedSingle = await markets.turn(marketRoot, 'runtime-example', 'let-in', 'pi-cli', box.home, { kind: 'mcp', key: 'cua_repl' });
    assert.ok(blockedSingle.stopped, 'single-item turn for blocked cua_repl is stopped');

    // Enable plugin On -> installs portable + explicit-node into Pi, blocks cua_repl, never writes bare node!
    const turned = await markets.turn(marketRoot, 'runtime-example', 'on', undefined, box.home);
    assert.equal(turned.stopped, undefined);

    await libraryGate(box.context, { start: true });
    const piPath = join(box.home, '.pi/agent/mcp.json');
    const piDisk = JSON.parse(await readFile(piPath, 'utf8')) as { mcpServers: Record<string, unknown> };
    assert.deepEqual(Object.keys(piDisk.mcpServers).sort(), ['explicit-node', 'portable'], 'Pi disk holds only portable and explicit-node, never cua_repl or stale_fallback');
    assert.deepEqual(piDisk.mcpServers.portable, {
      type: 'stdio',
      command: 'sample-stdio',
      args: ['--format', 'json'],
      env: { MODE: 'sample', TRACE_ID: 'exact-value-1' },
    });
    assert.deepEqual(piDisk.mcpServers['explicit-node'], {
      type: 'stdio',
      command: 'node',
      args: ['/opt/synthetic/mcp-server.mjs', '--stdio'],
      env: { NODE_ENV: 'production' },
    });
  } finally {
    await box.cleanup();
  }
});

test('Lossy argument/env/command parsing and unportable host launch fields are rejected instead of stripping to bare node', async () => {
  const { dir, cleanup } = await makeTempDir('ck-lossy-');
  try {
    const where = (name: string) => ({ folder: '', folderName: 'repo', files: ['.mcp.json'], key: name, name });

    // Malformed shapes that previously got dropped into bare `node` or `[object Object]`
    const malformedCases: [string, Record<string, unknown>][] = [
      ['string-args', { command: 'node', args: '/opt/server.mjs' }],
      ['object-args', { command: 'node', args: { darwin: ['/opt/server.mjs'] } }],
      ['nested-arg-item', { command: 'node', args: [{ script: '/opt/server.mjs' }] }],
      ['null-arg-item', { command: 'node', args: ['/opt/server.mjs', null] }],
      ['array-env', { command: 'node', args: ['/opt/server.mjs'], env: ['A=1'] }],
      ['nested-env-val', { command: 'node', args: ['/opt/server.mjs'], env: { CFG: { nested: true } } }],
      ['null-env-val', { command: 'node', args: ['/opt/server.mjs'], env: { CFG: null } }],
      ['array-command', { command: ['node', '/opt/server.mjs'] }],
      ['object-cwd', { command: 'sample-stdio', cwd: { path: '/tmp' } }],
      ['array-headers', { type: 'http', url: 'https://example.test/mcp', headers: ['Authorization: Bearer x'] }],
      ['unsupported-transport', { type: 'websocket', command: 'sample-stdio' }],
    ];
    for (const [name, raw] of malformedCases) {
      const parsed = fromJson(name, 'pi-cli', '', raw);
      assert.ok(parsed.rawProblem, `${name}: fromJson flags rawProblem`);
      const res = await serverAt(where(name), raw, false, dir);
      assert.ok('unreadable' in res, `${name}: serverAt rejects malformed launch field`);
    }

    // Explicit null on optional fields (args/env/cwd/headers) counts as absent rather than malformed
    const nullOptional = fromJson('null-opt', 'pi-cli', '', { command: 'sample-stdio', args: null, env: null, cwd: null, headers: null });
    assert.equal(nullOptional.rawProblem, undefined, 'null optional fields count as absent');

    // Real tool-specific launch/env keys in .mcp.json that the shared neutral format does not carry
    const unportableCases: [string, Record<string, unknown>][] = [
      ['with-env-vars', { command: 'sample-stdio', env_vars: ['HOST_RUNTIME_KEY'] }],
      ['with-env-http-headers', { type: 'http', url: 'https://example.test/mcp', env_http_headers: { Authorization: 'TOKEN_VAR' } }],
      ['with-http-headers', { type: 'http', url: 'https://example.test/mcp', http_headers: { 'X-Api-Version': '2' } }],
      ['with-environment', { command: 'sample-stdio', environment: { MODE: '1' } }],
      ['with-bearer-env', { type: 'http', url: 'https://example.test/mcp', bearer_token_env_var: 'TOKEN_VAR' }],
    ];
    for (const [name, raw] of unportableCases) {
      const res = await serverAt(where(name), raw, false, dir);
      assert.ok('unreadable' in res && res.leftOut === true, `${name}: serverAt leaves out unportable host launch fields`);
    }

    // Empty / null default values on unportable keys must NOT trigger false positives
    const emptyDefaults = await serverAt(where('empty-defaults'), {
      command: 'sample-stdio',
      args: ['--ok'],
      env_vars: [],
      env_http_headers: {},
      http_headers: {},
      bearer_token_env_var: null,
      environment: {},
    }, false, dir);
    assert.ok(!('unreadable' in emptyDefaults), 'empty/null defaults on tool-specific keys are accepted');
  } finally {
    await cleanup();
  }
});

test('Host/plugin placeholders, app-bound executables, and definite bare Node are guarded while valid user configs stay allowed', async () => {
  const { dir, cleanup } = await makeTempDir('ck-guards-');
  try {
    const where = (name: string) => ({ folder: '', folderName: 'repo', files: ['.mcp.json'], key: name, name });

    // Unresolved plugin/host runtime placeholders (Claude wording preserved, generic/Codex/Copilot + shell default placeholders guarded)
    assert.equal(await runsFrom({ command: '${CLAUDE_PLUGIN_ROOT}/bin/srv' }, dir), 'settings');
    assert.equal(await runsFrom({ command: 'sample-stdio', env: { DIR: '${PLUGIN_ROOT}/runtime' } }, dir), 'host-template');
    assert.equal(await runsFrom({ command: 'sample-stdio', env: { DIR: '${PLUGIN_ROOT:-/fallback}/runtime' } }, dir), 'host-template');
    assert.equal(await runsFrom({ command: 'sample-stdio', env: { DATA: '${PLUGIN_DATA}/cache' } }, dir), 'host-template');
    assert.equal(await runsFrom({ command: 'sample-stdio', args: ['${CODEX_PLUGIN_ROOT}/srv.js'] }, dir), 'host-template');
    assert.equal(await runsFrom({ command: 'sample-stdio', env: { DATA: '${COPILOT_PLUGIN_DATA}/state' } }, dir), 'host-template');
    assert.equal(await runsFrom({ command: 'sample-stdio', env: { REPL: '$PLUGIN_ROOT/repl' } }, dir), 'host-template');

    // Host-bound app bundle command/cwd/target and internal node_repl executable or script target
    const hostBoundCases: [string, Record<string, unknown>][] = [
      ['cmd-app-bundle', { command: '/Applications/Example Host.app/Contents/Resources/node_repl', args: ['--stdio'] }],
      ['cwd-app-bundle', { command: 'sample-stdio', cwd: '/Applications/Example Host.app/Contents/Resources' }],
      ['cmd-node-repl', { command: '/usr/local/lib/codex/node_repl', args: ['--stdio'] }],
      ['node-arg-node-repl', { command: 'node', args: ['/usr/local/lib/codex/node_repl.js'] }],
      ['node-arg-app-bundle', { command: 'node', args: ['/Applications/Example Host.app/Contents/Resources/node_repl.js'] }],
      ['node-require-then-node-repl', { command: 'node', args: ['--require', '/opt/preload.cjs', '/Applications/Host.app/Contents/Resources/node_repl.js'] }],
      ['env-launch-app-bundle', { command: '/usr/bin/env', args: ['MODE=1', '/Applications/Example Host.app/Contents/Resources/node_repl', '--stdio'] }],
      ['env-node-app-bundle', { command: '/usr/bin/env', args: ['node', '/Applications/Example Host.app/Contents/Resources/node_repl.js'] }],
    ];
    for (const [name, raw] of hostBoundCases) {
      const parsed = fromJson(name, 'pi-cli', '', raw);
      assert.ok(parsed.hostBound, `${name}: fromJson detects hostBound`);
      const res = await serverAt(where(name), raw, false, dir);
      assert.ok('unreadable' in res && res.leftOut === true, `${name}: serverAt leaves out hostBound entry`);
    }

    // Definite bare Node with no script, arguments, or NODE_OPTIONS preload is blocked (including through /usr/bin/env)
    const bareCases: [string, Record<string, unknown>][] = [
      ['bare-node', { command: 'node' }],
      ['bare-node-empty', { command: 'node', args: [] }],
      ['bare-node-abs', { command: '/usr/local/bin/node', args: ['  '] }],
      ['bare-nodejs', { command: 'nodejs', args: [] }],
      ['env-bare-node', { command: '/usr/bin/env', args: ['node'] }],
      ['env-var-bare-node', { command: '/usr/bin/env', args: ['FOO=1', 'node'] }],
    ];
    for (const [name, raw] of bareCases) {
      const parsed = fromJson(name, 'pi-cli', '', raw);
      assert.ok(cannotHold('pi-cli', parsed.server), `${name}: cannotHold blocks definite bare Node`);
      const res = await serverAt(where(name), raw, false, dir);
      assert.ok('unreadable' in res && res.leftOut === true, `${name}: serverAt leaves out definite bare Node`);
    }

    // Explicit positive controls: valid Node scripts, preload-based Node (--require / --import / NODE_OPTIONS),
    // node -e referencing an app path in inline JS, app paths in unrelated env values, user-defined NODE_REPL_* env keys,
    // relative env paths with absolute cwd, self-defined PLUGIN_ROOT env, escaped $$PLUGIN_ROOT, and other interpreters MUST stay allowed
    const validCases: [string, Record<string, unknown>][] = [
      ['node-script', { command: 'node', args: ['/opt/synthetic/server.mjs', '--stdio'], env: { TOKEN: 'val-1' } }],
      ['node-flag-script', { command: 'node', args: ['--experimental-strip-types', '/opt/synthetic/server.ts'] }],
      ['node-require-preload', { command: 'node', args: ['--require', '/opt/synthetic/preload-mcp.cjs'] }],
      ['node-import-preload', { command: 'node', args: ['--import', '/opt/synthetic/bootstrap-mcp.mjs'] }],
      ['node-options-preload', { command: 'node', env: { NODE_OPTIONS: '--require /opt/synthetic/preload-mcp.cjs' } }],
      ['node-options-loader', { command: 'node', env: { NODE_OPTIONS: '--loader /opt/synthetic/loader.mjs' } }],
      ['node-eval', { command: 'node', args: ['-e', 'console.log("ok")'] }],
      ['node-eval-app-string', { command: 'node', args: ['-e', 'spawn("/Applications/Browser.app/Contents/MacOS/Browser")'] }],
      ['env-app-path', { command: 'sample-stdio', args: ['--mode', 'browser'], env: { BROWSER_BIN: '/Applications/Browser.app/Contents/MacOS/browser' } }],
      ['env-node-repl-user', { command: 'sample-stdio', env: { NODE_REPL_MODE: 'custom', NODE_REPL_HISTORY: '/tmp/history' } }],
      ['env-relative-with-cwd', { command: 'sample-stdio', cwd: '/opt/server', env: { CACHE: './cache' } }],
      ['npx-relative-env', { command: 'npx', args: ['-y', 'x-mcp'], env: { OUTPUT_DIR: './out' } }],
      ['self-defined-plugin-root', { command: 'sh', args: ['-c', 'exec "$PLUGIN_ROOT/srv"'], env: { PLUGIN_ROOT: '/opt/my-dir' } }],
      ['escaped-dollar-literal', { command: 'sample-stdio', args: ['--fmt', '$$PLUGIN_ROOT'] }],
      ['python-bare', { command: 'python3' }],
      ['python-module', { command: 'python3', args: ['-m', 'synthetic_mcp'] }],
      ['bash-cmd', { command: 'bash', args: ['-c', 'exec synthetic-mcp'] }],
      ['bun-bare', { command: 'bun' }],
      ['standalone-bin', { command: 'my-mcp-server' }],
      ['standalone-args', { command: 'sample-stdio', args: ['--format', 'json'], env: { MODE: 'sample' } }],
      ['npx-bare', { command: 'npx' }],
      ['http-valid', { type: 'http', url: 'https://example.test/mcp', headers: { Authorization: 'Bearer demo' } }],
    ];
    for (const [name, raw] of validCases) {
      const parsed = fromJson(name, 'pi-cli', '', raw);
      assert.equal(parsed.rawProblem, undefined, `${name}: no rawProblem`);
      assert.equal(parsed.hostBound, undefined, `${name}: not hostBound`);
      assert.equal(cannotHold('pi-cli', parsed.server), undefined, `${name}: allowed by cannotHold`);
      const res = await serverAt(where(name), raw, false, dir);
      assert.ok(!('unreadable' in res), `${name}: accepted by serverAt`);
    }
  } finally {
    await cleanup();
  }
});

test('User-authored positive controls sync verbatim across tools without losing args or env', async () => {
  const box = await makeSyntheticHome(['claude-cli', 'codex-cli', 'pi-cli']);
  try {
    const claudePath = join(box.home, '.claude.json');
    await put(claudePath, JSON.stringify({
      mcpServers: {
        preload: { type: 'stdio', command: 'node', args: ['--require', '/opt/synthetic/preload-mcp.cjs'], env: { NODE_REPL_MODE: 'custom', BROWSER_BIN: '/Applications/Browser.app/Contents/MacOS/browser' } },
        pyserver: { type: 'stdio', command: 'python3', args: ['-m', 'synthetic_mcp'], env: { MODE: 'exact' } },
      },
    }, null, 2));
    const view = await serversView(box.context, box.tools);
    for (const key of ['preload', 'pyserver']) {
      const item = view.items.find(each => each.key === key)!;
      assert.ok(item.copies['claude-cli'], `${key}: taken in as a normal shareable copy`);
      assert.equal(item.copies['claude-cli']!.launchProblem, undefined);
      assert.equal(item.unseen?.['claude-cli'], undefined);
    }
    const res = await applyServers(box.context, box.tools, [
      { key: 'preload', on: true, except: [], seenOn: false },
      { key: 'pyserver', on: true, except: [], seenOn: false },
    ]);
    assert.equal(res.stopped, undefined);
    const piDisk = JSON.parse(await readFile(join(box.home, '.pi/agent/mcp.json'), 'utf8')) as { mcpServers: Record<string, unknown> };
    assert.deepEqual(piDisk.mcpServers.preload, {
      type: 'stdio',
      command: 'node',
      args: ['--require', '/opt/synthetic/preload-mcp.cjs'],
      env: { NODE_REPL_MODE: 'custom', BROWSER_BIN: '/Applications/Browser.app/Contents/MacOS/browser' },
    });
    assert.deepEqual(piDisk.mcpServers.pyserver, {
      type: 'stdio',
      command: 'python3',
      args: ['-m', 'synthetic_mcp'],
      env: { MODE: 'exact' },
    });
  } finally {
    await box.cleanup();
  }
});

test('Existing bare node in Pi is never presented as working or spread to other tools, and turning Off cleanly removes a recorded broken entry', async () => {
  const box = await makeSyntheticHome(['claude-cli', 'codex-cli', 'pi-cli']);
  try {
    await libraryGate(box.context, { start: true });
    const piPath = join(box.home, '.pi/agent/mcp.json');

    // Case A: Unmanaged (Found) bare node in Pi alongside valid portable server
    await put(piPath, JSON.stringify({
      mcpServers: {
        cua_repl: { type: 'stdio', command: 'node' },
        portable: { type: 'stdio', command: 'sample-stdio', args: ['--format', 'json'], env: { MODE: 'sample' } },
      },
    }, null, 2));

    const foundView = await serversView(box.context, box.tools);
    const cuaFound = foundView.items.find(i => i.key === 'cua_repl')!;
    assert.ok(cuaFound, 'found broken entry still appears as a row');
    assert.equal(cuaFound.copies['pi-cli'], undefined, 'unmanaged bare node is not taken in as a shareable copy');
    assert.ok(cuaFound.unseen?.['pi-cli'], 'unmanaged bare node records unseen launch problem reason');
    assert.deepEqual(cuaFound.namedIn, ['pi-cli'], 'raw entry stays inspectable via namedIn');

    // Case B: Pre-existing broken entry ALREADY recorded in Central Knot Library (e.g. from an earlier run)
    const bareServer = { transport: 'stdio' as const, command: 'node' };
    const bareHash = serverHash(bareServer);
    await storeVersion(box.context, 'cua_repl', bareServer);
    const { library } = await openLibrary(box.context);
    library.items.cua_repl = {
      key: 'cua_repl', name: 'cua_repl', hash: bareHash, on: true, except: [],
      applied: { 'pi-cli': bareHash }, own: {}, versions: [{ hash: bareHash, at: '2026-12-01T10:00:00Z', from: { how: 'found' } }],
    };
    await saveLibrary(box.home, library);

    const recordedView = await serversView(box.context, box.tools);
    const cuaRecorded = recordedView.items.find(i => i.key === 'cua_repl')!;
    assert.ok(cuaRecorded.copies['pi-cli']?.launchProblem, 'recorded broken entry exposes launchProblem on ToolCopy');
    assert.ok(cuaRecorded.cannot['pi-cli'], 'Pi cannot hold bare node while On');
    assert.ok(cuaRecorded.cannot['claude-cli'] && cuaRecorded.cannot['codex-cli'], 'other tools refuse bare node');
    assert.deepEqual(cuaRecorded.plan?.write ?? [], [], 'sync plan never spreads bare node to other tools');

    // Connections row marks it Incomplete entry (warning, not checkable, never Connected/Local)
    const fakeHome = {
      home: box.home, mode: 'custom', snapshots: [], pluginItems: [],
      skills: { tools: [], items: [], library: {} },
      agents: { tools: [], items: [], library: {} },
      mcp: recordedView,
    } as unknown as HomeView;
    const rows = signinRows(fakeHome);
    const cuaRow = rows.find(r => r.id === 'cua_repl')!;
    assert.ok(cuaRow?.cells['pi-cli']?.launchProblem);
    assert.equal(cellCheckable('pi-cli', cuaRow), false);
    const checks: SigninChecks = { home: box.home, columns: {} };
    const says = cellSays('pi-cli', cuaRow, { servers: { cua_repl: { is: 'connected' } } }, true);
    assert.equal(says.words, 'Incomplete entry');
    assert.equal(says.tone, 'warning');
    assert.equal(says.heed, true);
    assert.ok(says.why);
    assert.equal(cellNow(checks, 'pi-cli', cuaRow, false, true).words, 'Incomplete entry');
    const cols = signinColumns(fakeHome, rows, checks, 'linux');
    assert.ok(cols.launchBlocked['pi-cli'], 'Pi check is blocked while incomplete bare Node is active on disk');
    assert.equal(cols.runs.includes('pi-cli'), false, 'blocked Pi column excluded from runs');

    // Turning cua_repl Off cleanly removes bare node from Pi while leaving portable untouched
    const offRes = await applyServers(box.context, box.tools, [{ key: 'cua_repl', on: false, except: [], seenOn: true }]);
    assert.equal(offRes.stopped, undefined);
    const piAfter = JSON.parse(await readFile(piPath, 'utf8')) as { mcpServers: Record<string, unknown> };
    assert.equal('cua_repl' in piAfter.mcpServers, false, 'turning Off removed broken bare node from Pi');
    assert.ok('portable' in piAfter.mcpServers, 'portable sibling remains untouched');

    // Case C: Hand-editing a healthy synced Library server in Pi into bare node must NOT be taken in as an edit to overwrite other tools
    await applyServers(box.context, box.tools, [{ key: 'portable', on: true, except: [], seenOn: false }]);
    const claudeBefore = await readFile(join(box.home, '.claude.json'), 'utf8');
    assert.ok(claudeBefore.includes('sample-stdio'));
    await put(piPath, JSON.stringify({ mcpServers: { portable: { type: 'stdio', command: 'node' } } }, null, 2));
    const afterHandBreak = await serversView(box.context, box.tools);
    const portableRow = afterHandBreak.items.find(i => i.key === 'portable')!;
    assert.ok(portableRow.unseen?.['pi-cli'], 'hand-broken bare node in Pi is held unseen rather than taken in');
    assert.equal(portableRow.plan?.takeIn, undefined, 'broken Pi edit is never taken in over healthy Library version');
    await applyServers(box.context, box.tools, []);
    const claudeAfter = await readFile(join(box.home, '.claude.json'), 'utf8');
    assert.equal(claudeAfter, claudeBefore, 'healthy Claude copy is untouched');
  } finally {
    await box.cleanup();
  }
});

test('Saved status is cleared when a server changes, becomes incomplete, or when Pi check times out / returns a Node syntax error', async () => {
  const { dir, cleanup } = await makeTempDir('ck-saved-status-');
  try {
    const mkHome = (hash: string, launchProblem?: string): HomeView => ({
      home: dir, mode: 'actual', snapshots: [{ harness: 'pi-cli', probe: { state: 'ok', version: '1.6.0' } }],
      pluginItems: [],
      skills: { tools: [], items: [], library: {} },
      agents: { tools: [], items: [], library: {} },
      mcp: {
        tools: ['pi-cli'], library: {},
        items: [{
          key: 'cua_repl', name: 'cua_repl', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'stdio',
          copies: { 'pi-cli': { hash, directory: '/pi', rootLabel: 'Pi', lines: 0, modified: '', summary: '', writable: true, folder: 'cua_repl', transport: 'stdio', ...(launchProblem ? { launchProblem } : {}) } },
        }],
      },
    } as unknown as HomeView);

    const h1 = mkHome('v1');
    const r1 = signinRows(h1)[0]!;
    const k1 = cellKey(r1, r1.cells['pi-cli']!);

    // 1. Seed a live Connected check and persist into saved
    const checks: SigninChecks = {
      home: dir,
      all: '2026-12-10T10:00:00Z',
      columns: { 'pi-cli': { at: '2026-12-10T10:00:00Z', answer: { servers: { cua_repl: { is: 'connected' } } }, asked: [k1] } },
    };
    assert.equal(syncSaved(checks, h1, 'pi-cli'), true);
    assert.equal(checks.saved?.length, 1);

    // 2. Subsequent Pi check returns timeout -> syncSaved MUST drop stale saved Connected record so it never revives on reload
    checks.columns['pi-cli'] = { at: '2026-12-10T10:05:00Z', answer: { failed: 'timeout' }, asked: [k1] };
    assert.equal(syncSaved(checks, h1, 'pi-cli'), true, 'timeout supersedes prior saved connected status');
    assert.deepEqual(checks.saved, []);

    // 3. Re-seed saved Connected, then synthetic Pi binary exits with Node SyntaxError (non-JSON output)
    checks.columns['pi-cli'] = { at: '2026-12-10T10:06:00Z', answer: { servers: { cua_repl: { is: 'connected' } } }, asked: [k1] };
    syncSaved(checks, h1, 'pi-cli');
    const binDir = join(dir, 'bin');
    await mkdir(binDir, { recursive: true });
    const fakePi = join(binDir, 'pi');
    await writeFile(fakePi, '#!/bin/sh\necho "SyntaxError: Unexpected identifier" >&2\nexit 1\n');
    await chmod(fakePi, 0o755);
    const liveAns = await checkSignin({ home: dir, actual: false, toolsHome: dir, searchPath: binDir }, 'pi-cli', ['cua_repl']);
    assert.ok(liveAns && 'unreadable' in liveAns && liveAns.unreadable.includes('SyntaxError'), 'Pi Node syntax error reads as unreadable');
    checks.columns['pi-cli'] = { at: '2026-12-10T10:07:00Z', answer: liveAns, asked: [k1] };
    assert.equal(syncSaved(checks, h1, 'pi-cli'), true, 'unreadable Pi check clears prior saved connected status');
    assert.deepEqual(checks.saved, []);
    // Also check readAnswer directly
    assert.ok('unreadable' in readAnswer('pi-cli', '', 'SyntaxError: Unexpected identifier\n', ['cua_repl']));

    // 4. Config changes (v1 -> v2) or becomes launchProblem -> followView prunes saved status AND clears stale checks.all
    const checksAfterEdit: SigninChecks = {
      home: dir,
      all: '2026-12-10T10:00:00Z',
      columns: { 'pi-cli': { at: '2026-12-10T10:00:00Z', answer: { servers: { cua_repl: { is: 'connected' } } }, asked: [k1] } },
      saved: [{ serverKey: k1, tool: 'pi-cli', outcome: 'connected', checkedAt: '2026-12-10T10:00:00Z' }],
    };
    const h2 = mkHome('v2');
    assert.equal(followView(checksAfterEdit, h2), true, 'config change prunes saved status');
    assert.deepEqual(checksAfterEdit.saved, []);
    assert.equal(checksAfterEdit.all, undefined, 'config change invalidates stale Check all timestamp');
    assert.equal(summaryCheckedAt(checksAfterEdit, ['pi-cli']), undefined);
    assert.equal(answerFor(checksAfterEdit, 'pi-cli', signinRows(h2)[0]!), undefined);

    // Becoming incomplete (launchProblem) also prunes saved status and shows Incomplete entry
    const checksBroken: SigninChecks = {
      home: dir,
      columns: {},
      saved: [{ serverKey: k1, tool: 'pi-cli', outcome: 'connected', checkedAt: '2026-12-10T10:00:00Z' }],
    };
    const hBroken = mkHome('v1', 'Starts bare node with no script or arguments.');
    assert.equal(followView(checksBroken, hBroken), true, 'becoming incomplete prunes saved status');
    assert.deepEqual(checksBroken.saved, []);
    assert.equal(cellNow(checksBroken, 'pi-cli', signinRows(hBroken)[0]!, false, true).words, 'Incomplete entry');
  } finally {
    await cleanup();
  }
});

test('Manifest edge cases: Claude installed copy ignores Codex manifest, missing declared MCP file holds drops, null/empty mcpServers falls back, and case override avoids false twin', async () => {
  const { dir, cleanup } = await makeTempDir('ck-manifest-edges-');
  try {
    // 1. Installed Claude copy must NOT read .codex-plugin/plugin.json (only Codex reads it)
    const codexOnlyPlug = join(dir, 'codex-only');
    await put(join(codexOnlyPlug, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'demo', mcpServers: './runtime.json' }));
    await put(join(codexOnlyPlug, 'runtime.json'), JSON.stringify({ mcpServers: { from_codex: { command: 'sample-stdio' } } }));
    await put(join(codexOnlyPlug, '.mcp.json'), JSON.stringify({ mcpServers: { from_default: { command: 'sample-stdio' } } }));
    const claudeInst = await installedContents('claude-cli', codexOnlyPlug);
    const codexInst = await installedContents('codex-cli', codexOnlyPlug);
    assert.deepEqual(claudeInst.mcpServers.map(s => s.name), ['from_default'], 'Claude installed copy reads .mcp.json, never .codex-plugin/plugin.json');
    assert.deepEqual(codexInst.mcpServers.map(s => s.name), ['from_codex'], 'Codex installed copy reads .codex-plugin/plugin.json');

    // 2. Missing explicitly declared MCP file marks unread so readPlugin sets whole: false and never drops linked servers
    const missingPlug = join(dir, 'missing-decl');
    await put(join(missingPlug, '.codex-plugin/plugin.json'), JSON.stringify({
      name: 'missing-decl',
      mcpServers: ['./missing.json', { other: { command: 'sample-stdio' } }],
    }));
    const missingFiles = await pluginFiles(missingPlug, {}, missingPlug);
    assert.equal(missingFiles.unread.servers, true, 'missing explicitly declared MCP file marks servers unread');
    const reads = await readPlugin(missingFiles, { id: 'p1', source: dir, marketName: 'm', plugin: 'missing-decl', on: true, except: [] }, '', new Set(), []);
    const mcpRead = reads.find(r => r.kind === 'mcp')!;
    assert.equal(mcpRead.whole, false, 'readPlugin holds back drops when declared MCP file is missing');

    // 3. null or empty string mcpServers falls back cleanly to .mcp.json with unread: false
    for (const val of [null, '']) {
      const nullPlug = join(dir, `null-${val === null ? 'null' : 'empty'}`);
      await put(join(nullPlug, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'null-demo', mcpServers: val }));
      await put(join(nullPlug, '.mcp.json'), JSON.stringify({ mcpServers: { fallback_ok: { command: 'sample-stdio' } } }));
      const files = await pluginFiles(nullPlug, {}, nullPlug);
      assert.equal(files.unread.servers, false, `mcpServers: ${JSON.stringify(val)} is treated as absent, not unread`);
      assert.deepEqual(Object.keys(files.servers), ['fallback_ok']);
    }

    // 4. Non-Codex manifest override differing only in case replaces .mcp.json key cleanly without creating a twin collision
    const casePlug = join(dir, 'case-override');
    await put(join(casePlug, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'case-demo', mcpServers: { cua_repl: { command: 'sample-stdio' } } }));
    await put(join(casePlug, '.mcp.json'), JSON.stringify({ mcpServers: { CUA_REPL: { command: 'node', args: [] } } }));
    const caseFiles = await pluginFiles(casePlug, {}, casePlug);
    assert.deepEqual(Object.keys(caseFiles.servers), ['cua_repl']);
    const caseItems = await pluginItems(caseFiles, casePlug, 'case-demo', 'marketplace');
    assert.equal('unreadable' in caseItems.mcp.items[0]!, false, 'case-differing manifest override is accepted without twin error');

    // 5. Malformed .codex-plugin/plugin.json must NOT leak stale .mcp.json fallback servers, and mcpCodexOnly leaves skills/LSP untouched
    const badCodexPlug = join(dir, 'bad-codex-manifest');
    await put(join(badCodexPlug, '.codex-plugin/plugin.json'), '{ malformed');
    await put(join(badCodexPlug, '.mcp.json'), JSON.stringify({ mcpServers: { stale_ok: { command: 'sample-stdio' } } }));
    const badFiles = await pluginFiles(badCodexPlug, {}, badCodexPlug, { mcpCodexOnly: true });
    assert.equal(badFiles.unread.servers, true, 'malformed Codex manifest marks MCP unread');
    assert.deepEqual(Object.keys(badFiles.servers), [], 'malformed Codex manifest suppresses stale .mcp.json fallback servers');
    const badContents = await pluginContents(badCodexPlug, {}, badCodexPlug, { mcpCodexOnly: true });
    assert.deepEqual(badContents.mcpServers, [], 'pluginContents also suppresses fallback servers when Codex manifest is malformed');

    const skillScopePlug = join(dir, 'codex-mcp-scope');
    await put(join(skillScopePlug, '.codex-plugin/plugin.json'), JSON.stringify({ name: 'scope-demo', skills: './alt', mcpServers: './runtime.json' }));
    await put(join(skillScopePlug, 'skills/default-skill/SKILL.md'), '---\nname: default-skill\ndescription: Default.\n---\nBody\n');
    await put(join(skillScopePlug, 'alt/codex-skill/SKILL.md'), '---\nname: codex-skill\ndescription: Alt.\n---\nBody\n');
    await put(join(skillScopePlug, 'runtime.json'), JSON.stringify({ mcpServers: { from_runtime: { command: 'sample-stdio' } } }));
    await put(join(skillScopePlug, '.mcp.json'), JSON.stringify({ mcpServers: { from_default: { command: 'node', args: [] } } }));
    const scopedFiles = await pluginFiles(skillScopePlug, {}, skillScopePlug, { mcpCodexOnly: true });
    assert.deepEqual(Object.keys(scopedFiles.servers), ['from_runtime'], 'mcpCodexOnly applies Codex MCP precedence');
    assert.deepEqual(scopedFiles.skills.map(p => p.split('/').at(-1)), ['default-skill'], 'mcpCodexOnly leaves non-MCP skill discovery untouched');
  } finally {
    await cleanup();
  }
});

test('Recorded bare Node heals cleanly on manual disk repair or manual disk deletion, and Codex env_http_headers subtable + strict TOML/OpenCode/Antigravity parsing work cleanly', async () => {
  const box = await makeSyntheticHome(['claude-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli']);
  try {
    await libraryGate(box.context, { start: true });
    const piPath = join(box.home, '.pi/agent/mcp.json');
    const bareServer = { transport: 'stdio' as const, command: 'node' };
    const bareHash = serverHash(bareServer);
    await storeVersion(box.context, 'cua_repl', bareServer);
    const { library } = await openLibrary(box.context);
    library.items.cua_repl = {
      key: 'cua_repl', name: 'cua_repl', hash: bareHash, on: true, except: [],
      applied: { 'pi-cli': bareHash }, own: {}, versions: [{ hash: bareHash, at: '2026-12-01T10:00:00Z', from: { how: 'found' } }],
    };
    await saveLibrary(box.home, library);

    // Seed Pi with the pre-existing broken bare Node and record Pi's folder identity (as Central Knot's prior write pass did).
    await put(piPath, JSON.stringify({ mcpServers: { cua_repl: { type: 'stdio', command: 'node' } } }, null, 2));
    const { library: libInit } = await openLibrary(box.context);
    libInit.folders['pi-cli'] = await sharedFileAt(piPath);
    await saveLibrary(box.home, libInit);

    // 1. Manual repair on disk in Pi heals the recorded broken item instead of wedging
    await put(piPath, JSON.stringify({ mcpServers: { cua_repl: { type: 'stdio', command: 'node', args: ['/opt/repaired.mjs'] } } }, null, 2));
    const repairedView = await serversView(box.context, box.tools);
    const repairedRow = repairedView.items.find(i => i.key === 'cua_repl')!;
    assert.equal(repairedRow.plan?.takeIn, 'pi-cli', 'manual repair in Pi is scheduled for take-in');
    const takeInRes = await applyServers(box.context, box.tools, []);
    assert.equal(takeInRes.stopped, undefined, 'repair take-in pass runs');
    const { library: libAfterTakeIn } = await openLibrary(box.context);
    assert.notEqual(libAfterTakeIn.items.cua_repl.hash, bareHash, 'first pass takes in repaired Pi entry as new current version');
    await applyServers(box.context, box.tools, []);
    const afterRepair = await serversView(box.context, box.tools);
    assert.equal(afterRepair.items.find(i => i.key === 'cua_repl')!.copies['claude-cli']?.summary, 'Command · node /opt/repaired.mjs');

    // 2. Manual deletion on disk of a recorded broken entry turns it Off instead of wedging
    await storeVersion(box.context, 'broken_gone', bareServer);
    await put(piPath, JSON.stringify({ mcpServers: { cua_repl: { type: 'stdio', command: 'node', args: ['/opt/repaired.mjs'] }, broken_gone: { type: 'stdio', command: 'node' } } }, null, 2));
    const { library: lib2 } = await openLibrary(box.context);
    lib2.items.broken_gone = {
      key: 'broken_gone', name: 'broken_gone', hash: bareHash, on: true, except: [],
      applied: { 'pi-cli': bareHash }, own: {}, versions: [{ hash: bareHash, at: '2026-12-01T10:00:00Z', from: { how: 'found' } }],
    };
    lib2.folders['pi-cli'] = await sharedFileAt(piPath);
    await saveLibrary(box.home, lib2);
    await put(piPath, JSON.stringify({ mcpServers: { cua_repl: { type: 'stdio', command: 'node', args: ['/opt/repaired.mjs'] } } }, null, 2));
    const delRes = await applyServers(box.context, box.tools, []);
    assert.equal(delRes.stopped, undefined, 'manual deletion pass runs');
    const { library: libAfterDel } = await openLibrary(box.context);
    assert.equal(libAfterDel.items.broken_gone.on, false, 'manually deleted recorded bare Node turns Off cleanly');
    assert.equal(libAfterDel.items.broken_gone.applied['pi-cli'], undefined);

    // 2b. Real recorded plugin-linked bare Node upgrade path: write an actual plugin record to plugins.json,
    // refresh from the Codex runtime plugin where cua_repl is left out, verify it stays visibly blocked (not silently dropped),
    // and turning Off cleanly removes bare Node from Pi.
    const marketRoot = join(box.base, 'linked-market');
    await writeCodexRuntimeMarketplace(marketRoot);
    await savePluginRecord(box.home, {
      tools: box.tools,
      knows: box.tools,
      plugins: [{ id: 'plugin-runtime-example', source: marketRoot, marketName: 'sample-codex-market', plugin: 'runtime-example', on: true, except: ['claude-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'] }],
    });
    await storeVersion(box.context, 'cua_repl', bareServer);
    await put(piPath, JSON.stringify({ mcpServers: { cua_repl: { type: 'stdio', command: 'node' } } }, null, 2));
    const { library: lib3 } = await openLibrary(box.context);
    lib3.items.cua_repl = {
      key: 'cua_repl', name: 'cua_repl', hash: bareHash, on: true, except: ['claude-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'],
      applied: { 'pi-cli': bareHash }, own: {}, source: 'plugin-runtime-example',
      versions: [{ hash: bareHash, at: '2026-12-01T10:00:00Z', from: { how: 'source', link: 'plugin:runtime-example@sample-codex-market' } }],
    };
    await saveLibrary(box.home, lib3);
    const pluginDir = join(marketRoot, 'plugins/runtime-example');
    const pFiles = await pluginFiles(pluginDir, {}, marketRoot, { mcpCodexOnly: true });
    const pReads = await readPlugin(pFiles, { id: 'plugin-runtime-example', source: marketRoot, marketName: 'sample-codex-market', plugin: 'runtime-example', on: true, except: ['claude-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'] }, '2026-12-15T00:00:00Z', new Set(['plugin-runtime-example']), []);
    const pMcpSource = pReads.find(r => r.kind === 'mcp')!;
    const refreshRes = await applyServers(box.context, box.tools, [], { source: pMcpSource as NonNullable<Parameters<typeof applyServers>[3]>['source'] });
    assert.equal(refreshRes.stopped, undefined, 'recorded plugin refresh runs cleanly');
    const linkedView = await serversView(box.context, box.tools);
    const linkedRow = linkedView.items.find(i => i.key === 'cua_repl')!;
    assert.equal(linkedRow.on, true, 'left-out plugin entry does not silently drop pre-existing recorded item');
    assert.ok(linkedRow.copies['pi-cli']?.launchProblem, 'plugin-linked bare Node exposes launchProblem');
    assert.ok(linkedRow.cannot['pi-cli'], 'plugin-linked bare Node is blocked while On');
    await applyServers(box.context, box.tools, [{ key: 'cua_repl', on: false, except: ['claude-cli', 'codex-cli', 'opencode-cli', 'antigravity-cli'], seenOn: true }]);
    const piAfterLinkedOff = JSON.parse(await readFile(piPath, 'utf8')) as { mcpServers: Record<string, unknown> };
    assert.equal('cua_repl' in piAfterLinkedOff.mcpServers, false, 'turning Off removes pre-existing plugin-linked bare Node from Pi');

    // 2c. Valid host-owned .app servers (Xcode mcpbridge in Claude Code, ChatGPT node_repl in Codex) are NOT marked incomplete and NEVER block Check;
    // active malformed rawProblem entries in Pi ARE marked incomplete and DO block Check Pi.
    await put(join(box.home, '.claude.json'), JSON.stringify({
      mcpServers: {
        xcode: { type: 'stdio', command: '/Applications/Xcode.app/Contents/Developer/usr/bin/mcpbridge' },
        healthy_claude: { type: 'http', url: 'https://claude.example.test/mcp' },
      },
    }, null, 2));
    await put(join(box.home, '.codex/config.toml'), '[mcp_servers.node_repl]\ncommand = "/Applications/ChatGPT.app/Contents/Resources/node"\n');
    await put(piPath, JSON.stringify({
      mcpServers: {
        malformed_pi: { command: 'node', args: '/opt/server.mjs' },
        healthy_pi: { type: 'http', url: 'https://pi.example.test/mcp' },
      },
    }, null, 2));
    const mixedDiskView = await serversView(box.context, box.tools);
    const xcodeFact = mixedDiskView.items.find(i => i.key === 'xcode')!;
    const codexReplFact = mixedDiskView.items.find(i => i.key === 'node_repl')!;
    const malformedPiFact = mixedDiskView.items.find(i => i.key === 'malformed_pi')!;
    assert.ok(xcodeFact.unseen?.['claude-cli'], 'Xcode .app server stays out of cross-tool sync');
    assert.equal(xcodeFact.incomplete?.includes('claude-cli') ?? false, false, 'Xcode .app server is NOT marked incomplete');
    assert.ok(codexReplFact.unseen?.['codex-cli'], 'ChatGPT node_repl stays out of cross-tool sync');
    assert.equal(codexReplFact.incomplete?.includes('codex-cli') ?? false, false, 'ChatGPT node_repl is NOT marked incomplete');
    assert.equal(malformedPiFact.incomplete?.includes('pi-cli'), true, 'active malformed rawProblem entry in Pi IS marked incomplete');
    const mixedHome = { home: box.home, mode: 'custom', syncOn: true, sync: { managed: box.tools, access: { allowed: true }, gate: { state: 'ok' } }, snapshots: box.tools.map(h => ({ harness: h, probe: { state: 'ok', version: '1.0.0' } })), pluginItems: [], mcp: mixedDiskView } as unknown as HomeView;
    const mixedBlocked = launchBlockedTools(mixedHome, signinRows(mixedHome, true));
    assert.equal(mixedBlocked['claude-cli'], undefined, 'Xcode .app server does NOT block Check Claude Code');
    assert.equal(mixedBlocked['codex-cli'], undefined, 'ChatGPT node_repl does NOT block Check Codex');
    assert.ok(mixedBlocked['pi-cli']?.includes('malformed_pi'), 'malformed rawProblem entry in Pi DOES block Check Pi');

    // 3. Codex config.toml positive control ([mcp_servers.docs.env_http_headers]) + strict parsing in Codex/OpenCode/Antigravity
    await put(join(box.home, '.codex/config.toml'), [
      '[mcp_servers.docs]',
      'url = "https://docs.example.test/mcp"',
      '',
      '[mcp_servers.docs.env_http_headers]',
      'Authorization = "DOCS_TOKEN"',
      '',
      '[mcp_servers.bad_toml]',
      'command = "sample-stdio"',
      'args = "not-a-list"',
      '',
    ].join('\n'));
    const codexRead = await readTool(box.context, 'codex-cli');
    const docsEntry = codexRead.entries.find(e => e.name === 'docs')!;
    assert.equal(docsEntry.rawProblem, undefined, 'Codex env_http_headers subtable parses cleanly');
    assert.ok(docsEntry.extras['[env_http_headers]'], 'Codex env_http_headers preserved in ownPart extras');
    assert.ok(codexRead.entries.find(e => e.name === 'bad_toml')!.rawProblem, 'Codex non-list args flagged as rawProblem');

    await put(join(box.home, '.config/opencode/opencode.json'), JSON.stringify({ mcp: { bad_oc: { type: 'local', command: ['sample-stdio', { bad: true }] } } }));
    assert.ok((await readTool(box.context, 'opencode-cli')).entries.find(e => e.name === 'bad_oc')!.rawProblem, 'OpenCode non-text command item flagged as rawProblem');

    await put(mcpFile(box.context, 'antigravity-cli'), JSON.stringify({ mcpServers: { bad_ag: { command: 'sample-stdio', env: ['A=1'] } } }));
    assert.ok((await readTool(box.context, 'antigravity-cli')).entries.find(e => e.name === 'bad_ag')!.rawProblem, 'Antigravity array env flagged as rawProblem');
  } finally {
    await box.cleanup();
  }
});

test('An installed plugin needs a launch target, while host-resolved paths and preloads still work in the host', () => {
  const issue = (entry: object) => pluginLaunchProblem('claude-cli', 'cua_repl', JSON.stringify(entry));
  assert.match(issue({ command: 'node', args: [] })!, /bare node/);
  for (const raw of ['null', '[]', 'false', '"broken"']) assert.ok(pluginLaunchProblem('claude-cli', 'bad', raw), raw);
  assert.match(issue({ command: 'node', args: 'wrong' })!, /list of arguments/);
  assert.match(issue({ type: 'http', url: '' })!, /no URL/);
  assert.equal(issue({ command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/server.mjs'] }), undefined);
  assert.equal(issue({ command: 'node', env: { NODE_OPTIONS: '--import ./init.mjs' } }), undefined);
  assert.equal(issue({ command: '/Applications/Example Host.app/Contents/Resources/node_repl' }), undefined);
});

test('Connections can remove only a matching applied copy and opens each affected tool’s own definition', async () => {
  const box = await makeSyntheticHome(['claude-cli', 'copilot-cli', 'antigravity-cli', 'pi-cli']);
  try {
    await libraryGate(box.context, { start: true });
    const bare = { transport: 'stdio' as const, command: 'node' }, hash = serverHash(bare);
    const { library } = await openLibrary(box.context);
    await storeVersion(box.context, 'cua_repl', bare);
    library.items.cua_repl = {
      key: 'cua_repl', name: 'cua_repl', hash, on: true, except: [],
      applied: { 'claude-cli': hash, 'copilot-cli': hash, 'antigravity-cli': hash }, own: {},
      versions: [{ hash, at: '2026-12-01T10:00:00Z', from: { how: 'found' } }],
    };
    for (const tool of box.tools) {
      await put(mcpFile(box.context, tool), JSON.stringify({ mcpServers: { cua_repl: { command: 'node', note: tool } } }));
    }
    await saveLibrary(box.home, library);
    const home = {
      home: box.home, mode: 'custom', syncOn: true, readId: 1,
      sync: { managed: box.tools, present: box.tools, access: { allowed: true }, gate: { state: 'ready' } },
      snapshots: box.tools.map(harness => ({ harness, probe: { state: 'ok' } })),
      pluginItems: [], mcp: await serversView(box.context, box.tools),
    } as unknown as HomeView;
    state.home = home;
    state.mcpSignin = { home: home.home, columns: {} };
    setRenderer(() => {});
    const draw = () => (renderedRoot = mcpSigninPage() as unknown as FakeNode);
    let reading: ReturnType<typeof serverEntry> | undefined;
    api.serverEntry = (seen, key, tool) => reading = serverEntry(box.context, box.tools, seen, key as string, tool as HarnessId);
    for (const tool of box.tools) {
      const page = draw();
      assert.equal(!!findById(page, `connection-remove-${tool}-cua_repl`), tool !== 'pi-cli', 'only a previously applied copy can be removed');
      const line = page.querySelector(`[data-tool="${tool}"]`)!;
      const view = line.querySelector('.row-file-btn');
      assert.ok(view && textOf(view).includes('View entry'), tool);
      view.click();
      await reading;
      await new Promise(done => setImmediate(done));
      const panel = findById(draw(), 'file-panel-mcpsignin')!;
      assert.equal(panel.querySelector('select'), null, 'the entry is pinned to the chosen tool');
      assert.ok(textOf(panel).includes('Show in folder') && textOf(panel).includes('Copy path'));
      assert.ok(textOf(panel.querySelector('pre') ?? undefined).includes(tool));
    }
  } finally {
    delete api.serverEntry;
    await box.cleanup();
  }
});

test('Rejected IPC check clears stale saved status and Connections separates file-unread from per-entry unseen without folding hand-broken local rows', async () => {
  const mkHome = (extra: Partial<HomeView['mcp']> = {}): HomeView => ({
    home: '/tmp/h-ui', mode: 'actual', syncOn: true,
    sync: { managed: ['claude-cli', 'pi-cli'], access: { allowed: true }, gate: { state: 'ok' } },
    snapshots: [
      { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
      { harness: 'pi-cli', probe: { state: 'ok', version: '1.7.0' } },
    ],
    pluginItems: [],
    skills: { tools: [], items: [], library: {} },
    agents: { tools: [], items: [], library: {} },
    mcp: {
      tools: ['claude-cli', 'pi-cli'], library: {},
      access: { allowed: true }, gate: { state: 'ok' }, problems: [],
      items: [
        {
          key: 'ok_http', name: 'ok_http', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
          copies: { 'pi-cli': { hash: 'h1', directory: '/pi', rootLabel: 'Pi', lines: 0, modified: '', summary: '', writable: true, folder: 'ok_http', transport: 'http', remoteUrl: true } },
        },
        {
          key: 'hand_broken', name: 'hand_broken', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'stdio',
          copies: { 'claude-cli': { hash: 's1', directory: '/c', rootLabel: 'Claude Code', lines: 0, modified: '', summary: '', writable: true, folder: 'hand_broken', transport: 'stdio' } },
          unseen: { 'pi-cli': 'It starts bare node with no script or arguments.' },
          namedIn: ['pi-cli'],
          incomplete: ['pi-cli'],
        },
      ],
      ...extra,
    },
  } as unknown as HomeView);

  // 1. Rejected IPC check clears prior live column and persisted saved Connected record
  const hClean = mkHome({ items: [mkHome().mcp.items[0]!] });
  const row0 = signinRows(hClean)[0]!;
  const key0 = cellKey(row0, row0.cells['pi-cli']!);
  let keptSaved: unknown[] | undefined;
  api.checkSignin = async () => { throw new Error('IPC check rejected'); };
  api.keepSignin = async (_home: unknown, recs: unknown) => { keptSaved = recs as unknown[]; };
  setRenderer(() => {});
  state.home = hClean;
  state.mcpSignin = {
    home: hClean.home,
    all: '2026-12-10T10:00:00Z',
    columns: { 'pi-cli': { at: '2026-12-10T10:00:00Z', answer: { servers: { ok_http: { is: 'connected' } } }, asked: [key0] } },
    saved: [{ serverKey: key0, tool: 'pi-cli', outcome: 'connected', checkedAt: '2026-12-10T10:00:00Z' }],
  };
  await checkColumns(['pi-cli'], true);
  assert.equal(state.mcpSignin.columns['pi-cli'], undefined, 'rejected check clears stale live column');
  assert.equal(state.mcpSignin.all, undefined, 'rejected check clears stale Check all timestamp');
  assert.deepEqual(state.mcpSignin.saved, [], 'rejected check clears stale saved Connected record');
  assert.deepEqual(keptSaved, [], 'rejected check persists cleared saved records');

  // 2. Hand-broken stdio server in Pi stays visible outside Local fold, shows "Not taken in from Pi" (not "Can't read Pi"),
  // shows visible paused-checks band and renders "Not taken in" in Compare tools
  const hMixed = mkHome();
  state.home = hMixed;
  state.mcpSignin = { home: hMixed.home, columns: {} };
  const page = mcpSigninPage() as unknown as FakeNode;
  renderedRoot = page;
  assert.ok(findById(page, 'signin-launch-blocked'), 'visible band explains why Pi check is paused');
  const handCard = findById(page, 'server-hand_broken');
  assert.ok(handCard, 'hand-broken stdio row stays in main list outside collapsed Local servers fold');
  const handText = textOf(handCard);
  assert.ok(handText.includes('Not taken in from Pi'), 'summary says Not taken in from Pi');
  assert.equal(handText.includes('Can’t read Pi'), false, 'summary does not say Can’t read Pi for a readable file');
  assert.ok(handText.includes('View entry') && handText.includes('Refresh'), 'offers the exact entry and recovery');
  assert.equal(findById(page, 'server-tools-hand_broken'), undefined);
  assert.equal(findById(page, 'connection-remove-pi-cli-hand_broken'), undefined, 'no write against an unclaimed entry');
  // Compare offers a direct way to the same tool's repair.
  findById(page, 'signin-compare')?.onclick?.({});
  const comparePage = mcpSigninPage() as unknown as FakeNode;
  const piCompareCell = findById(comparePage, 'signin-cell-pi-cli-hand_broken');
  assert.ok(piCompareCell && textOf(piCompareCell).includes('Not taken in'), 'Compare tools shows Not taken in for hand-broken Pi entry');
  assert.ok(findById(piCompareCell, 'signin-fix-pi-cli-hand_broken'));
  // Switch back to By server for subsequent assertions
  findById(comparePage, 'signin-compare')?.onclick?.({});

  // 2b. Non-incomplete host-bound entry (e.g. ChatGPT node_repl in Codex) shows NO "Fix or remove" advice
  const hHostBound = mkHome({
    tools: ['codex-cli'],
    items: [{
      key: 'node_repl', name: 'node_repl', description: '', on: false, except: [], cannot: {}, edited: [], transport: 'stdio',
      copies: {},
      unseen: { 'codex-cli': 'ChatGPT desktop keeps this server for itself.' },
      namedIn: ['codex-cli'],
    }],
  });
  state.home = hHostBound;
  state.mcpSignin = { home: hHostBound.home, columns: {} };
  const hostBoundPage = mcpSigninPage() as unknown as FakeNode;
  const hostBoundText = textOf(findById(hostBoundPage, 'server-node_repl'));
  assert.ok(hostBoundText.includes('ChatGPT desktop keeps this server for itself.'));
  assert.equal(hostBoundText.includes('Fix or remove'), false, 'host-bound entry never tells user to remove host app server');

  // 2c. Non-namedIn unseen reason (e.g., missing settings file / plugins.json hold) keeps Can't read wording (not Not taken in)
  const hNonNamed = mkHome({
    items: [{
      key: 'ok_http', name: 'ok_http', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
      copies: { 'claude-cli': { hash: 'h1', directory: '/c', rootLabel: 'Claude Code', lines: 0, modified: '', summary: '', writable: true, folder: 'ok_http', transport: 'http', remoteUrl: true } },
      unseen: { 'pi-cli': 'Pi’s settings file is missing.' },
    }],
  });
  state.home = hNonNamed;
  state.mcpSignin = { home: hNonNamed.home, columns: {} };
  const nonNamedText = textOf(findById(mcpSigninPage() as unknown as FakeNode, 'server-ok_http'));
  assert.ok(nonNamedText.includes('Can’t read Pi'), 'non-namedIn unseen keeps Can’t read Pi summary');
  assert.equal(nonNamedText.includes('Not taken in'), false, 'non-namedIn unseen does not say Not taken in');

  // 3. Whole-file unread Pi shows "Can't read Pi" and does NOT render per-row "Not taken in" lines
  const hUnread = mkHome({
    unread: ['pi-cli'],
    items: [{
      key: 'ok_http', name: 'ok_http', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
      copies: { 'claude-cli': { hash: 'h1', directory: '/c', rootLabel: 'Claude Code', lines: 0, modified: '', summary: '', writable: true, folder: 'ok_http', transport: 'http', remoteUrl: true } },
      unseen: { 'pi-cli': '/pi/mcp.json could not be read as JSON.' },
    }],
  });
  state.home = hUnread;
  state.mcpSignin = { home: hUnread.home, columns: {} };
  const unreadPage = mcpSigninPage() as unknown as FakeNode;
  const unreadCardText = textOf(findById(unreadPage, 'server-ok_http'));
  assert.ok(unreadCardText.includes('Can’t read Pi'), 'whole-file unread keeps Can’t read Pi summary');
  assert.equal(unreadCardText.includes('Not taken in'), false, 'whole-file unread does not show per-entry Not taken in');

  // 4. followView clears checks.all when a new checkable tool gains askable entries
  const hPiOnly = mkHome({ tools: ['claude-cli', 'pi-cli'], items: [mkHome().mcp.items[0]!] });
  const rPi = signinRows(hPiOnly)[0]!;
  const kPi = cellKey(rPi, rPi.cells['pi-cli']!);
  const checksAll: SigninChecks = {
    home: hPiOnly.home,
    all: '2026-12-10T10:00:00Z',
    columns: { 'pi-cli': { at: '2026-12-10T10:00:00Z', answer: { servers: { ok_http: { is: 'connected' } } }, asked: [kPi] } },
  };
  const hAddedClaude = mkHome({
    tools: ['claude-cli', 'pi-cli'],
    items: [
      mkHome().mcp.items[0]!,
      {
        key: 'new_claude', name: 'new_claude', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
        copies: { 'claude-cli': { hash: 'c1', directory: '/c', rootLabel: 'Claude Code', lines: 0, modified: '', summary: '', writable: true, folder: 'new_claude', transport: 'http', remoteUrl: true } },
      },
    ],
  });
  followView(checksAll, hAddedClaude);
  assert.equal(checksAll.all, undefined, 'followView clears checks.all when another checkable tool gains askable entries');

  // 5. followView keeps checks.all when Copilot CLI has a remote server yet cannot be checked (custom home / old version)
  const hUncheckableCopilot = {
    ...mkHome({
      tools: ['claude-cli', 'copilot-cli'],
      items: [
        {
          key: 'ok_http', name: 'ok_http', description: '', on: true, except: [], cannot: {}, edited: [], transport: 'http',
          copies: {
            'claude-cli': { hash: 'c1', directory: '/c', rootLabel: 'Claude Code', lines: 0, modified: '', summary: '', writable: true, folder: 'ok_http', transport: 'http', remoteUrl: true },
            'copilot-cli': { hash: 'c1', directory: '/cop', rootLabel: 'Copilot CLI', lines: 0, modified: '', summary: '', writable: true, folder: 'ok_http', transport: 'http', remoteUrl: true },
          },
        },
      ],
    }),
    mode: 'custom',
    snapshots: [
      { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
      { harness: 'copilot-cli', probe: { state: 'ok', version: '1.0.99' } },
    ],
  } as unknown as HomeView;
  const rCop = signinRows(hUncheckableCopilot)[0]!;
  const kClaude = cellKey(rCop, rCop.cells['claude-cli']!);
  const checksCopilot: SigninChecks = {
    home: hUncheckableCopilot.home,
    all: '2026-12-10T10:00:00Z',
    columns: { 'claude-cli': { at: '2026-12-10T10:00:00Z', answer: { servers: { ok_http: { is: 'connected' } } }, asked: [kClaude] } },
  };
  followView(checksCopilot, hUncheckableCopilot);
  assert.equal(checksCopilot.all, '2026-12-10T10:00:00Z', 'followView preserves checks.all when Copilot CLI cannot be checked');
});

test('mcpPartsOf includes installed tool MCP copies so differing installed entries are shown alongside marketplace preview', () => {
  const detail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {},
    mcpServers: [{ name: 'cua_repl', runs: '/Applications/Example Host.app/Contents/Resources/node_repl --stdio', transport: 'stdio', entry: JSON.stringify({ command: '/Applications/Example Host.app/Contents/Resources/node_repl', args: ['--stdio'] }) }],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0', offered: true,
    installed: {
      'codex-cli': {
        skills: [], commands: [], agents: [], instructions: [], hooks: [], lspServers: [], version: '0.9.0',
        mcpServers: [{ name: 'cua_repl', runs: 'node', transport: 'stdio', entry: JSON.stringify({ command: 'node', args: [] }) }],
      },
    },
  };
  const parts = mcpPartsOf(detail, '1.0.0');
  assert.equal(parts.length, 1);
  assert.equal(parts[0]!.copies.length, 2, 'includes both Marketplace and Codex installed copies');
  assert.equal(differsIn(parts[0]!).length, 1, 'surfaces divergence between Marketplace and installed Codex copy');
});

test('Plugin page does not show empty-recognition message for installed-only MCP plugins, and Git Sync rejects malformed MCP env values instead of dropping env', async () => {
  // 1. Installed-only MCP plugin (detail.offered: false, detail.mcpServers: [], installed MCP copy present)
  resetMarket();
  const tools: HarnessId[] = ['claude-cli', 'pi-cli'];
  const entry: MarketplaceView = {
    source: 'https://example.test/sample-market',
    origins: ['central-knot'],
    name: 'sample-market',
    kind: 'git',
    sourceLabel: 'sample-market',
    plugins: [{
      name: 'installed-mcp-only',
      description: 'Installed-only MCP plugin',
    }],
    states: {
      'installed-mcp-only': { 'claude-cli': { state: 'installed', version: '1.0.0', path: '/tmp/c' } },
    },
  };
  state.home = {
    home: '/tmp/h-plugin',
    mode: 'custom',
    sync: { managed: tools, present: tools, access: { allowed: true }, gate: { state: 'open' } },
    snapshots: tools.map(harness => ({ harness, detection: 'Installed', probe: { version: '1.0.0' }, root: `/tmp/h-plugin/.${harness}`, skills: [], issues: [] })),
    skills: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
    mcp: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
    agents: { tools, items: [], notices: [], library: {}, gate: { state: 'open' } },
    pluginItems: [],
    profiles: { profiles: [], plugins: [] },
  } as unknown as HomeView;
  const view: PluginsView = {
    home: '/tmp/h-plugin',
    tools,
    clis: { 'claude-cli': true, 'pi-cli': true },
    suggested: [],
    marketplaces: [entry],
  } as unknown as PluginsView;
  const installedDetail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false,
    offered: false,
    installed: {
      'claude-cli': {
        skills: [], commands: [], agents: [], instructions: [], hooks: [], lspServers: [], version: '1.0.0',
        mcpServers: [{ name: 'only_installed', runs: 'sample-stdio', transport: 'stdio', entry: JSON.stringify({ command: 'sample-stdio' }) }],
      },
    },
  };
  market.details.set(`${entry.source}\u0000installed-mcp-only`, { reading: false, value: installedDetail });
  const rendered = pluginPage(view, entry, 0, entry.plugins[0]!) as unknown as FakeNode;
  const pageText = textOf(rendered);
  assert.ok(pageText.includes('only_installed'), 'installed-only MCP server is rendered on plugin page');
  assert.equal(pageText.includes('Nothing Central Knot recognizes'), false, 'installed-only MCP plugin does not display empty-recognition message');

  // 2. Git Sync rejects a malformed nested env object in mcp/*.json instead of stripping env and importing a partial server
  const box = await world();
  try {
    const author = join(box.base, 'author');
    await put(join(author, 'mcp/bad_env.json'), JSON.stringify({ type: 'stdio', command: 'sample-stdio', env: { NESTED: { bad: true } } }));
    git(author, 'init', '--quiet', '--initial-branch=main');
    git(author, 'add', '-A');
    git(author, '-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '--quiet', '-m', 'add malformed env server');
    git(author, 'push', '--quiet', box.remote, 'HEAD:main');
    const h = await box.home('malformed-env');
    const repo = live((await connectRepo(h, box.remote, '')).view);
    const row = repo.incoming.find(r => r.name === 'bad_env');
    assert.ok(row, 'malformed server appears in incoming list');
    assert.ok(row.held, 'malformed env server is held instead of silently dropping env');
  } finally {
    await box.cleanup();
  }
});

test('Local synthetic stdio MCP launches via fake Pi/Claude harnesses with exact args and env, blocks while bare node is present, clears stale Connected on failure, and recovers to Connected', async () => {
  const box = await makeSyntheticHome(['claude-cli', 'pi-cli']);
  const prevCheck = api.checkSignin, prevKeep = api.keepSignin;
  try {
    await libraryGate(box.context, { start: true });
    const toolsHome = join(box.base, 'tools-home');
    const binDir = join(toolsHome, '.local/bin');
    const receiptFile = join(box.base, 'receipts.ndjson');
    const callsFile = join(box.base, 'calls.log');
    const crashFile = join(box.base, 'pi-crash.flag');
    const synthScript = join(box.base, 'fixture service.mjs');
    const runnerScript = join(box.base, 'fake-harness.cjs');

    // Local synthetic stdio MCP script: reads JSON-RPC initialize, fails if SYNTH_FAIL is set, else logs receipt and answers.
    await put(synthScript, [
      "import { appendFileSync } from 'node:fs';",
      "const timer = setTimeout(() => process.exit(2), 4000); timer.unref();",
      "let buf = '';",
      "process.stdin.setEncoding('utf8');",
      "process.stdin.on('data', chunk => {",
      "  buf += chunk; const nl = buf.indexOf('\\n'); if (nl < 0) return;",
      "  const req = JSON.parse(buf.slice(0, nl));",
      "  if (process.env.SYNTH_FAIL) { process.stderr.write(process.env.SYNTH_FAIL + '\\n'); process.exit(1); }",
      "  const idx = process.argv.indexOf('--receipt');",
      "  if (idx >= 0 && process.argv[idx + 1]) appendFileSync(process.argv[idx + 1], JSON.stringify({ tool: process.env.FAKE_TOOL || '', argv: process.argv.slice(2), mode: process.env.SYNTH_MODE || '', token: process.env.SYNTH_TOKEN || '' }) + '\\n');",
      "  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id ?? 1, result: { serverInfo: { name: 'synth-stdio' } } }) + '\\n');",
      "  process.exit(0);",
      '});',
    ].join('\n'));

    // Fake Pi / Claude harness: reads placed config from $HOME, actually spawns each server's command + args + env, and reports authentic CLI output.
    await put(runnerScript, [
      "const { appendFileSync, existsSync, readFileSync } = require('node:fs');",
      "const { spawnSync } = require('node:child_process');",
      "const { join } = require('node:path');",
      "module.exports = function runHarness(tool) {",
      `  appendFileSync(${JSON.stringify(callsFile)}, tool + '\\n');`,
      `  if (tool === 'pi' && existsSync(${JSON.stringify(crashFile)})) { process.stderr.write('SyntaxError: fixture unavailable\\n'); process.exit(1); }`,
      "  const cfgPath = tool === 'pi' ? join(process.env.HOME, '.pi/agent/mcp.json') : join(process.env.HOME, '.claude.json');",
      "  const servers = existsSync(cfgPath) ? (JSON.parse(readFileSync(cfgPath, 'utf8')).mcpServers || {}) : {};",
      "  const init = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\\n';",
      "  const results = [];",
      "  for (const [name, cfg] of Object.entries(servers)) {",
      "    const r = spawnSync(cfg.command, Array.isArray(cfg.args) ? cfg.args : [], { input: init, env: { ...process.env, ...(cfg.env || {}), FAKE_TOOL: tool }, encoding: 'utf8', timeout: 4000 });",
      "    let ok = false; try { ok = r.status === 0 && JSON.parse((r.stdout || '').trim()).result?.serverInfo?.name === 'synth-stdio'; } catch {}",
      "    const err = (r.stderr || r.error?.message || 'failed').trim().split(/\\r?\\n/)[0] || 'failed';",
      "    results.push({ name, cmd: cfg.command, ok, err });",
      "  }",
      "  if (tool === 'pi') {",
      "    process.stdout.write(JSON.stringify({ servers: results.map(r => ({ name: r.name, enabled: true, state: r.ok ? 'connected' : 'failed', ...(r.ok ? {} : { error: r.err }) })) }) + '\\n');",
      "    process.exit(results.some(r => !r.ok) ? 1 : 0);",
      "  }",
      "  const lines = ['Checking MCP server health...', '', ...results.map(r => r.ok ? `${r.name}: ${r.cmd} - ✔ Connected` : `${r.name}: ${r.cmd} - ✘ Failed to connect — ${r.err}`)];",
      "  process.stdout.write(lines.join('\\n') + '\\n');",
      "  process.exit(0);",
      '};',
      "if (require.main === module) module.exports(process.argv[2]);",
    ].join('\n'));

    for (const tool of ['pi', 'claude'] as const) {
      await standIn(
        join(binDir, tool),
        `#!/bin/sh\nexec "${process.execPath}" "${runnerScript}" ${tool} "$@"\n`,
        `require(${JSON.stringify(runnerScript)})(${JSON.stringify(tool)});`,
      );
    }

    const piPath = join(box.home, '.pi/agent/mcp.json');
    const placedArgs = [synthScript, '--tag', 'two words', '--receipt', receiptFile];
    const readReceipts = async () => (await readFile(receiptFile, 'utf8').catch(() => ''))
      .trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as { tool: string; argv: string[]; mode: string; token: string });
    const readCalls = async () => (await readFile(callsFile, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean);

    const refreshHome = async () => {
      const mcp = await serversView(box.context, box.tools);
      const home = {
        home: box.home, mode: 'custom', syncOn: true,
        sync: { managed: box.tools, access: { allowed: true }, gate: { state: 'ok' } },
        snapshots: [
          { harness: 'claude-cli', probe: { state: 'ok', version: '2.1.330' } },
          { harness: 'pi-cli', probe: { state: 'ok', version: '1.7.0' } },
        ],
        pluginItems: [],
        skills: { tools: [], items: [], library: {} },
        agents: { tools: [], items: [], library: {} },
        mcp,
      } as unknown as HomeView;
      state.home = home;
      followView(state.mcpSignin, home);
      return { home, rows: signinRows(home) };
    };

    setRenderer(() => {});
    state.mcpSignin = { home: box.home, columns: {} };
    api.checkSignin = (tool: unknown, _home: unknown, names: unknown) =>
      checkSignin({ home: box.home, actual: false, toolsHome, searchPath: binDir }, tool as HarnessId, names as string[]);
    api.keepSignin = async () => {};

    // 1. Unmanaged bare node alongside a healthy stdio server blocks Check Pi with zero CLI spawns.
    await put(piPath, JSON.stringify({
      mcpServers: {
        stray_bare: { type: 'stdio', command: 'node' },
        portable: { type: 'stdio', command: process.execPath, args: placedArgs, env: { SYNTH_MODE: 'sample', SYNTH_TOKEN: 'exact-token-42' } },
      },
    }, null, 2));
    assert.equal((await applyServers(box.context, box.tools, [{ key: 'portable', on: true, except: [], seenOn: false }])).stopped, undefined);
    const blockedState = await refreshHome();
    const blocked = launchBlockedTools(blockedState.home, blockedState.rows);
    assert.ok(blocked['pi-cli']?.includes('stray_bare'), 'bare node blocks Pi check');
    assert.equal(blocked['claude-cli'], undefined, 'Claude Code stays unblocked');
    await checkColumns(['pi-cli'], true);
    assert.deepEqual(await readCalls(), [], 'blocked Check Pi never spawns fake Pi');
    assert.equal(state.mcpSignin.all, undefined, 'blocked Check all does not stamp checks.all');

    // 2. Removing bare node unblocks Pi; Check all launches the placed stdio server in BOTH Pi and Claude Code with exact args & env.
    await put(piPath, JSON.stringify({
      mcpServers: {
        portable: { type: 'stdio', command: process.execPath, args: placedArgs, env: { SYNTH_MODE: 'sample', SYNTH_TOKEN: 'exact-token-42' } },
      },
    }, null, 2));
    const cleanState = await refreshHome();
    assert.deepEqual(launchBlockedTools(cleanState.home, cleanState.rows), {});
    await checkColumns(['pi-cli', 'claude-cli'], true);
    assert.deepEqual(await readCalls(), ['pi', 'claude']);
    const initialReceipts = await readReceipts();
    assert.deepEqual(initialReceipts, [
      { tool: 'pi', argv: placedArgs.slice(1), mode: 'sample', token: 'exact-token-42' },
      { tool: 'claude', argv: placedArgs.slice(1), mode: 'sample', token: 'exact-token-42' },
    ], 'both harnesses actually launched the placed script with exact args (including spaces) and env');
    const row1 = cleanState.rows.find(r => r.id === 'portable')!;
    assert.equal(cellNow(state.mcpSignin, 'pi-cli', row1, false, true).words, 'Connected');
    assert.equal(cellNow(state.mcpSignin, 'claude-cli', row1, false, true).words, 'Connected');
    assert.equal(state.mcpSignin.saved?.filter(r => r.outcome === 'connected').length, 2);
    assert.ok(state.mcpSignin.all, 'Check all stamps checks.all when all tools succeed');

    // 3a. Failing stdio launch after config edit clears prior Connected and reports real stderr error.
    await put(piPath, JSON.stringify({
      mcpServers: {
        portable: { type: 'stdio', command: process.execPath, args: placedArgs, env: { SYNTH_FAIL: 'startup boom', SYNTH_TOKEN: 'bad' } },
      },
    }, null, 2));
    await applyServers(box.context, box.tools, []);
    const failingState = await refreshHome();
    assert.equal(state.mcpSignin.all, undefined, 'config edit clears stale Check all stamp');
    assert.equal(state.mcpSignin.saved?.some(r => r.tool === 'pi-cli'), false, 'config edit prunes Pi saved Connected');
    await checkColumns(['pi-cli', 'claude-cli']);
    const failedRow = failingState.rows.find(r => r.id === 'portable')!;
    for (const tool of ['pi-cli', 'claude-cli'] as const) {
      const failCell = cellNow(state.mcpSignin, tool, failedRow, false, true);
      assert.equal(failCell.words, 'Couldn’t reach', tool);
      assert.match(failCell.why ?? '', /startup boom/, tool);
    }

    // 3b. Repair env on disk -> applyServers syncs repair to Claude too -> Check all returns healthy Connected.
    await put(piPath, JSON.stringify({
      mcpServers: {
        portable: { type: 'stdio', command: process.execPath, args: placedArgs, env: { SYNTH_MODE: 'recovered', SYNTH_TOKEN: 'fixed-ok' } },
      },
    }, null, 2));
    await applyServers(box.context, box.tools, []);
    const repairedState = await refreshHome();
    await checkColumns(['pi-cli', 'claude-cli'], true);
    assert.ok(state.mcpSignin.all, 'healthy Check all after repair stamps checks.all');
    assert.equal(state.mcpSignin.saved?.filter(r => r.outcome === 'connected').length, 2);

    // 3c. Unreadable Pi CLI crash clears stale Pi saved Connected and surfaces unreadable state (no stale Connected remains).
    await put(crashFile, '1');
    await checkColumns(['pi-cli', 'claude-cli'], true);
    const rowEnd = repairedState.rows.find(r => r.id === 'portable')!;
    assert.equal(state.mcpSignin.saved?.some(r => r.tool === 'pi-cli'), false, 'unreadable Pi check clears stale saved Connected');
    const unreadableCell = cellNow(state.mcpSignin, 'pi-cli', rowEnd, false, true);
    assert.equal(unreadableCell.words, 'Couldn’t read Pi’s answer');
    assert.match(unreadableCell.line ?? '', /SyntaxError: fixture unavailable/);

    // 3d. Clear crash -> Check all recovers to Connected with latest env receipt verified.
    await rm(crashFile, { force: true });
    await checkColumns(['pi-cli', 'claude-cli'], true);
    assert.equal(cellNow(state.mcpSignin, 'pi-cli', rowEnd, false, true).words, 'Connected');
    assert.equal(cellNow(state.mcpSignin, 'claude-cli', rowEnd, false, true).words, 'Connected');
    assert.equal(state.mcpSignin.saved?.filter(r => r.outcome === 'connected').length, 2);
    assert.ok(state.mcpSignin.all, 'Check all stamps checks.all again once all tools recover');
    const lastTwo = (await readReceipts()).slice(-2);
    assert.deepEqual(lastTwo, [
      { tool: 'pi', argv: placedArgs.slice(1), mode: 'recovered', token: 'fixed-ok' },
      { tool: 'claude', argv: placedArgs.slice(1), mode: 'recovered', token: 'fixed-ok' },
    ], 'recovered launch uses updated env verbatim');
  } finally {
    api.checkSignin = prevCheck;
    api.keepSignin = prevKeep;
    await box.cleanup();
  }
});
