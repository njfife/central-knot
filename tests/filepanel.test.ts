// A page that names items, as a file panel's place (filepanel.ts pagePlace, itemFile, placePanel): a mark at each of a name's
// occurrences, with an id of its own, the panel at the one pressed, said to be the current version; two marks with one id refused;
// a mark only for an item Central Knot holds, unless the page opens found copies too; a deleted item's mark of its own (keptFile)
// for the last version kept; the Git repo's own copy at a commit, or this computer's base instructions (repoFile); one file open
// on the page, forgotten on another home and on another visit; and Escape on the page, after whatever else on it heard that key.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HarnessId, HomeView } from '../src/types.ts';
import { findNode, installDom, textOf, type FakeNode } from './domstub.ts';

// Central Knot's store keeps notes's (h1), guide's (a2) and docs's (s2) current versions, gone's last version (h2), and no longer keeps old's (h3: let go at History's days); a tool's copy reads otherwise.
// It keeps scout's (an agent's: a1) and tracker's (a server's: s1) last versions too: each read by its key and hash.
/** This computer's base instructions as instructionBase reads them: undefined while base.md is missing. */
let baseText: string | undefined = 'Be brief.\n';
const { dispatch } = installDom({
  skillVersionFile: async (key: string, hash: string, file = 'SKILL.md') => (key === 'notes' && hash === 'h1' ? { files: ['SKILL.md'], text: 'notes, as Central Knot stores it' }
    : key === 'notes' && hash === 'h4' ? { files: ['SKILL.md', 'extra.md'], text: file === 'extra.md' ? 'extra kept file' : 'notes, pi kept version' }
    : key === 'gone' && hash === 'h2' ? { files: ['SKILL.md'], text: 'gone, as Central Knot kept it' } : null),
  skillFoundFile: async (key: string, tool?: string, _root?: string, file = 'SKILL.md') => ({
    files: ['SKILL.md', ...(key === 'review' ? ['extra.md'] : [])],
    text: key === 'gone' ? 'a tool’s copy of gone' : `${key} in ${tool} (${file})`,
  }),
  agentVersion: async (key: string, hash: string) => (key === 'guide' && hash === 'a2' ? { name: 'guide', description: 'Guides.', prompt: 'Stored agent prompt.' }
    : key === 'guide' && hash === 'a3' ? { name: 'guide', description: 'Pi guide.', prompt: 'Pi kept agent prompt.' }
    : key === 'scout' && hash === 'a1' ? { name: 'scout', description: 'Scouts.', prompt: 'Look around first.' } : null),
  agentFile: async (_home: string, key: string, tool?: string) => ({
    files: [tool === 'codex-cli' ? `${key}.toml` : `${key}.md`],
    directory: `/home/.${(tool ?? 'claude').split('-')[0]}/agents`,
    text: key === 'guide' ? 'Edited agent in Claude Code.' : `${key} agent in ${tool}`,
  }),
  serverStored: async (key: string, hash: string) => (key === 'docs' && hash === 's2' ? { files: [], text: '{ "command": "stored-docs" }' }
    : key === 'docs' && hash === 's3' ? { files: [], text: '{ "command": "pi-docs" }' }
    : key === 'tracker' && hash === 's1' ? { files: [], text: '{ "command": "tracker" }' } : null),
  serverEntry: async (_home: string, key: string, tool?: string) => ({
    files: [tool === 'codex-cli' ? 'config.toml' : '.claude.json'],
    directory: '/home',
    holder: tool === 'codex-cli' ? 'mcp_servers' : 'mcpServers',
    text: key === 'docs' ? '{ "command": "claude-edit" }' : `{ "tool": "${tool}" }`,
  }),
  skillPluginFile: async (spec: { plugin: string; from: string }) => ({ files: ['SKILL.md'], directory: `/plugins/${spec.from}/${spec.plugin}`, text: `${spec.plugin} skill in ${spec.from}.` }),
  // The Git repo's copy at a commit (only review and docs are in it), and this computer's base instructions (baseText).
  repoItemFile: async (commit: string, key: string, file?: string) => (key === 'review' ? { files: ['SKILL.md', 'notes.md'], text: file === 'notes.md' ? 'the repo’s notes' : `review at ${commit.slice(0, 7)}` }
    : key === 'mcp:docs' ? { files: ['docs.json'], text: '{ "command": "repo-docs" }' } : null),
  lookItemFile: async (_home: string, token: string, kind: string, key: string, file?: string) => (token !== 'tok-look-1' ? null
    : kind === 'skill' && key === 'deslop' ? { files: ['SKILL.md', 'extra.md'], directory: '/should-never-show', text: file === 'extra.md' ? 'extra text' : 'Remove slop.' }
    : kind === 'agent' && key === 'single' ? { files: ['single.md'], directory: '/should-never-show', text: 'Single agent.' }
    : kind === 'agent' && key === 'grouped' ? { files: ['agents/grouped.md', '.codex/agents/grouped.toml'], text: file === '.codex/agents/grouped.toml' ? 'Codex copy.' : 'Claude copy.' }
    : kind === 'mcp' && key === 'relay' ? { files: ['MCP entry'], directory: '/should-never-show', text: '{\n  "command": "relay-mcp"\n}' } : null),
  instructionBase: async () => ({ path: '/home/.central-knot/instructions/base.md', text: baseText ?? '', hash: baseText === undefined ? '' : 'b1', tools: [], versions: [], drafters: [] }),
  pluginItemTexts: async (plugin: string, _market: string, kind: string, name: string) => (name === 'missing' ? []
    : kind === 'mcp' ? [{ tool: 'claude-cli', text: `{\n  "command": "${plugin}-claude"\n}` }, { tool: 'codex-cli', text: `{\n  "command": "${plugin}-codex"\n}` }]
    : [{ tool: 'claude-cli', text: `${name} in Claude Code.` }, { tool: 'copilot-cli', text: `${name} in Copilot CLI.` }]),
});
// In the order the page's entry (renderer.ts) loads them: settingspage.ts first.
await import('../src/settingspage.ts');
const { setRenderer, state } = await import('../src/app.ts');
const { bandMark, fileButton, filePanel, itemFile, keepOpenFile, keptFile, lookFile, pagePlace, placePanel, repoFile, versionFile } = await import('../src/filepanel.ts');

const tools: HarnessId[] = ['claude-cli', 'codex-cli'];
const kind = { tools, items: [], library: {}, notices: [], gate: { state: 'open' }, unread: [], problems: [], access: { allowed: true } };
const stored = { versions: [], except: [], applied: {}, own: {} };
/** A home whose library holds notes, On, its version stored in Central Knot; gone, deleted, of which Claude Code holds a found copy; old, deleted long ago; scout, a deleted agent, and tracker, a deleted server. */
const homeAt = (home: string): HomeView => ({
  home, label: 'Test', syncOn: true, mode: 'fixture', readId: 1,
  snapshots: [{ harness: 'claude-cli', skills: [{ folder: 'gone', directory: '/found/gone', realDirectory: '/found/gone', rootLabel: '~/.claude/skills' }] }],
  sync: { managed: tools, present: tools, caughtUp: [], gate: { state: 'open' }, access: { allowed: true } },
  skills: { ...kind, items: [{ key: 'notes', name: 'notes', on: true, copies: { 'claude-cli': 'current' }, paths: { 'claude-cli': '/home/.claude/skills/notes' }, hashes: { 'claude-cli': 'h1' }, except: [] },
    { key: 'gone', name: 'gone', copies: {}, except: [] }],
    library: { notes: { key: 'notes', name: 'notes', on: true, hash: 'h1', ...stored }, gone: { key: 'gone', name: 'gone', on: false, deleted: true, hash: 'h2', ...stored },
      old: { key: 'old', name: 'old', on: false, deleted: true, hash: 'h3', ...stored } } },
  agents: { ...kind, items: [{ key: 'guide', name: 'guide', on: true, copies: { 'claude-cli': 'current' }, paths: { 'claude-cli': '/home/.claude/agents/guide.md' }, except: [] }],
    library: { guide: { key: 'guide', name: 'guide', on: true, hash: 'a2', ...stored }, scout: { key: 'scout', name: 'scout', on: false, deleted: true, hash: 'a1', ...stored } } },
  mcp: { ...kind, items: [{ key: 'docs', name: 'docs', on: true, copies: { 'claude-cli': 'current' }, paths: { 'claude-cli': '/home/.claude.json' }, except: [] }],
    library: { docs: { key: 'docs', name: 'docs', on: true, hash: 's2', ...stored }, tracker: { key: 'tracker', name: 'tracker', on: false, deleted: true, hash: 's1', ...stored } } }, pluginItems: [],
} as unknown as HomeView);

setRenderer(() => {});
state.page = 'history';
const place = pagePlace('history');
/** The page drawn as History draws it: notes (or what `named` marks) named in two entries, older and newer; their marks, which of them is open, its panel. */
const draw = (named = (occurrenceId: string) => itemFile(place, 'skills', 'notes', occurrenceId)) => {
  const marks = ['older', 'newer'].map(named), open = placePanel(place, marks);
  return { marks: marks.map(mark => mark?.mark as unknown as FakeNode | undefined), open: open && marks.indexOf(open.mark), panel: open?.panel as unknown as FakeNode | undefined };
};

test('one item named twice on a page has a mark at each name, with its own id; its file opens at the one pressed, as the current version', () => {
  state.home = homeAt('/tmp/filepanel-two-names');
  let page = draw();
  assert.deepEqual(page.marks.map(mark => [mark?.attrs.id, mark?.attrs.title]), [['file-skills-notes-older', 'Open the current version'], ['file-skills-notes-newer', 'Open the current version']]);
  assert.equal(page.open, undefined);
  page.marks[1]!.click();
  page = draw();
  assert.deepEqual([page.open, page.marks.map(mark => mark?.attrs['aria-pressed'])], [1, ['false', 'true']]);
  assert.equal(textOf(findNode(page.panel, el => el.classList.contains('file-open-now'))), 'current version');
  page.marks[1]!.click();
  assert.equal(draw().open, undefined);
});

test('two names that would share a mark (one occurrence twice, or none where an item is named twice, as the Overview’s most used can): the first keeps it, the second has none, and its file opens', () => {
  state.home = homeAt('/tmp/filepanel-one-id');
  for (const occurrenceId of ['same', undefined]) {
    let marks = [itemFile(place, 'skills', 'notes', occurrenceId), itemFile(place, 'skills', 'notes', occurrenceId)];
    assert.deepEqual([!!marks[0], marks[1], placePanel(place, marks)], [true, undefined, undefined]);
    (marks[0]!.mark as unknown as FakeNode).click();
    marks = [itemFile(place, 'skills', 'notes', occurrenceId), itemFile(place, 'skills', 'notes', occurrenceId)];
    assert.equal(placePanel(place, marks)?.mark, marks[0]);
    (marks[0]!.mark as unknown as FakeNode).click();
    placePanel(place, []);
  }
});

test('a mark only for an item Central Knot holds now; a page that opens found copies too marks the found copy of a deleted item’s name', () => {
  state.home = homeAt('/tmp/filepanel-held');
  const anyRow = pagePlace('overview', { foundAndPlugins: true });
  assert.deepEqual([itemFile(place, 'skills', 'gone'), !!itemFile(anyRow, 'skills', 'gone')], [undefined, true]);
});

/** Every node under `node` that `match` takes, in order. */
const allOf = (node: FakeNode | undefined, match: (el: FakeNode) => boolean): FakeNode[] => (!node ? []
  : [...(match(node) ? [node] : []), ...(node.children ?? []).flatMap(child => (child && typeof child === 'object' ? allOf(child as FakeNode, match) : []))]);

test('a deleted item named twice has a mark of its own (keptFile) at each name: it opens the last version Central Knot kept at the one pressed, said with the bin, never a tool’s copy of that name; a version let go says so, its header only that the item is out of Central Knot', async () => {
  state.home = homeAt('/tmp/filepanel-kept');
  const kept = (key: string) => draw(occurrenceId => keptFile(place, 'skills', key, occurrenceId));
  let page = kept('gone');
  assert.deepEqual([keptFile(place, 'skills', 'notes'), page.marks.map(mark => [mark?.attrs.id, mark?.attrs.title])],
    [undefined, [['file-kept-skills-gone-h2-older', 'Open the last version kept'], ['file-kept-skills-gone-h2-newer', 'Open the last version kept']]]);
  page.marks[0]!.click();
  await new Promise(resolve => setTimeout(resolve));
  page = kept('gone');
  const header = allOf(page.panel, el => el.classList.contains('file-open-now'));
  assert.deepEqual([page.open, page.marks.map(mark => mark?.attrs['aria-pressed']), header.map(textOf), !!findNode(header[0], el => el.tag === 'svg'),
    textOf(findNode(page.panel, el => el.tag === 'pre')), !!findNode(page.panel, el => el.tag === 'select')],
  [0, ['true', 'false'], ['out of Central Knot', 'last version kept'], true, 'gone, as Central Knot kept it', false]);
  page.marks[1]!.click();
  page = kept('gone');
  assert.deepEqual([page.open, page.marks.map(mark => mark?.attrs['aria-pressed'])], [1, ['false', 'true']]);
  page.marks[1]!.click();
  kept('old').marks[0]!.click();
  await new Promise(resolve => setTimeout(resolve));
  page = kept('old');
  const letGo = allOf(page.panel, el => el.classList.contains('file-open-now'));
  assert.deepEqual([letGo.map(textOf), !!findNode(letGo[0], el => el.tag === 'svg'), !!findNode(page.panel, el => el.classList.contains('file-tab')),
    textOf(findNode(page.panel, el => el.classList.contains('file-open-state')))], [['out of Central Knot'], true, false, 'Central Knot no longer keeps this version.']);
  page.marks[0]!.click();
});

test('a deleted agent’s and a deleted server’s last version kept is its definition, under a label as a held one’s is, read by the tombstone’s hash', async () => {
  state.home = homeAt('/tmp/filepanel-kept-definition');
  for (const [kind, key, text] of [['agents', 'scout', 'Look around first.'], ['mcp', 'tracker', '{ "command": "tracker" }']] as const) {
    const draw = () => { const mark = keptFile(place, kind, key); return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(place, [mark])?.panel as unknown as FakeNode | undefined }; };
    draw().mark.click();
    await new Promise(resolve => setTimeout(resolve));
    const panel = draw().panel;
    assert.deepEqual([textOf(findNode(panel, el => el.classList.contains('file-open-name'))), !!findNode(panel, el => el.attrs.role === 'tablist'), allOf(panel, el => el.tag === 'pre').map(textOf).at(-1)],
      ['Central Knot’s definition', false, text], key);
    draw().mark.click();
  }
});

test('a storedOnly place opens Central Knot’s stored version for skills, agents and servers with no tool’s copy, chooser or path; another place keeps current version and copies', async () => {
  state.home = homeAt('/tmp/filepanel-stored-only');
  const storedPlace = pagePlace('harnesses', { storedOnly: true });
  for (const [kind, key, label, text] of [
    ['skills', 'notes', 'SKILL.md', 'notes, as Central Knot stores it'],
    ['agents', 'guide', 'Central Knot’s definition', 'Stored agent prompt.'],
    ['mcp', 'docs', 'Central Knot’s definition', '{ "command": "stored-docs" }'],
  ] as const) {
    const drawHere = () => {
      const mark = itemFile(storedPlace, kind, key);
      return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(storedPlace, [mark])?.panel as unknown as FakeNode | undefined };
    };
    const before = drawHere();
    assert.equal(before.mark.attrs.title, 'Open Central Knot’s version', kind);
    before.mark.click();
    await new Promise(resolve => setTimeout(resolve));
    const panel = drawHere().panel;
    const shown = kind === 'skills' ? findNode(panel, el => el.classList.contains('file-tab') && el.classList.contains('is-active')) : findNode(panel, el => el.classList.contains('file-open-name'));
    assert.deepEqual([
      allOf(panel, el => el.classList.contains('file-open-now')).map(textOf), textOf(shown), allOf(panel, el => el.tag === 'pre').map(textOf).at(-1),
      !!findNode(panel, el => el.tag === 'select'), !!findNode(panel, el => el.classList.contains('file-open-foot')),
    ], [['Central Knot’s version'], label, text, false, false], kind);
    drawHere().mark.click();
  }
  const drawRegular = () => {
    const mark = itemFile(place, 'mcp', 'docs', 'regular');
    return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(place, [mark])?.panel as unknown as FakeNode | undefined };
  };
  const regular = drawRegular();
  assert.equal(regular.mark.attrs.title, 'Open the current version');
  regular.mark.click();
  await new Promise(resolve => setTimeout(resolve));
  const regularPanel = drawRegular().panel;
  assert.deepEqual([
    allOf(regularPanel, el => el.classList.contains('file-open-now')).map(textOf), textOf(findNode(regularPanel, el => el.tag === 'pre')),
    !!findNode(regularPanel, el => el.tag === 'select'), !!findNode(regularPanel, el => el.classList.contains('file-open-foot')),
  ], [['current version'], '{ "command": "claude-edit" }', true, true]);
  drawRegular().mark.click();
});

test('the file open on a page is forgotten on another visit and on another home', () => {
  state.home = homeAt('/tmp/filepanel-visit');
  draw().marks[0]!.click();
  assert.equal(draw().open, 0);
  state.visit += 1;
  assert.equal(draw().open, undefined);
  draw().marks[0]!.click();
  state.home = homeAt('/tmp/filepanel-other-home');
  assert.deepEqual([draw().open, place.view.openFile], [undefined, undefined]);
});

test('Escape on the page closes its file after whatever else on the page heard it: a question that takes it keeps the file open', () => {
  state.home = homeAt('/tmp/filepanel-escape');
  draw().marks[1]!.click();
  // A question on the page whose listener was added after the place's, as one from a module loaded later would be: it takes one Escape.
  let asking = true;
  document.addEventListener('keydown', (event: KeyboardEvent) => { if (event.key === 'Escape' && asking) { asking = false; event.preventDefault(); } });
  const escape = () => { const event = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; dispatch('keydown', event); };
  escape();
  assert.deepEqual([asking, draw().open], [false, 1]);
  escape();
  assert.equal(draw().open, undefined);
});

test('versionFile opens a live item’s kept version by hash with tool heading, multi-file skill tabs, agent/server definitions, shared-tool wording, and missing-bytes state', async () => {
  state.home = homeAt('/tmp/filepanel-version');
  assert.equal(versionFile(place, 'skills', 'gone', 'h2', 'pi-cli', 'ev1'), undefined);
  for (const [kind, key, hash, tool, openTitle, heading, shownText, hasTabs] of [
    ['skills', 'notes', 'h4', 'pi-cli', 'Read Pi’s version', ['Pi’s version', 'kept'], 'notes, pi kept version', true],
    ['skills', 'notes', 'h4', ['copilot-cli', 'pi-cli'] as const, 'Read Copilot CLI and Pi’s version', ['Copilot CLI and Pi’s version', 'kept'], 'notes, pi kept version', true],
    ['agents', 'guide', 'a3', 'pi-cli', 'Read Pi’s version', ['Pi’s version', 'kept'], 'Pi kept agent prompt.', false],
    ['mcp', 'docs', 's3', 'pi-cli', 'Read Pi’s version', ['Pi’s version', 'kept'], '{ "command": "pi-docs" }', false],
  ] as const) {
    const drawHere = () => {
      const mark = versionFile(place, kind, key, hash, tool, 'ev1');
      return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(place, [mark])?.panel as unknown as FakeNode | undefined };
    };
    const before = drawHere();
    assert.deepEqual([before.mark.attrs.title, before.mark.attrs['aria-label']], [openTitle, `${openTitle} of ${key}`], `${kind}-${hash}`);
    before.mark.click();
    await new Promise(resolve => setTimeout(resolve));
    const panel = drawHere().panel;
    assert.deepEqual([
      allOf(panel, el => el.classList.contains('file-open-now')).map(textOf),
      !!findNode(panel, el => el.attrs.role === 'tablist'),
      allOf(panel, el => el.tag === 'pre').map(textOf).at(-1),
    ], [heading, hasTabs, shownText], `${kind}-${hash}`);
    if (hasTabs) {
      const extraTab = allOf(panel, el => el.classList.contains('file-tab')).find(el => textOf(el) === 'extra.md');
      assert.ok(extraTab);
      extraTab.click();
      await new Promise(resolve => setTimeout(resolve));
      assert.equal(textOf(findNode(drawHere().panel, el => el.tag === 'pre')), 'extra kept file');
    }
    drawHere().mark.click();
  }
  const drawMissing = () => {
    const mark = versionFile(place, 'skills', 'notes', 'missing', 'pi-cli', 'ev2');
    return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(place, [mark])?.panel as unknown as FakeNode | undefined };
  };
  drawMissing().mark.click();
  await new Promise(resolve => setTimeout(resolve));
  const missingPanel = drawMissing().panel;
  assert.deepEqual([
    allOf(missingPanel, el => el.classList.contains('file-open-now')).map(textOf),
    !!findNode(missingPanel, el => el.classList.contains('file-tab')),
    textOf(findNode(missingPanel, el => el.classList.contains('file-open-state'))),
  ], [['Pi’s version'], false, 'Central Knot no longer keeps this version.']);
  drawMissing().mark.click();
});

test('bandMark marks a result band naming one to four items in text order (current or deleted kept) and returns empty for five+, mismatches, other pages, status-bar-only or unnamed stops', () => {
  state.home = homeAt('/tmp/filepanel-band');
  state.page = 'history';
  const row = [{ kind: 'skills' as const, key: 'notes' }];
  // Single live item -> current version mark with occurrenceId 'band'.
  state.outcome = { page: 'history', item: 'notes', rows: row, band: true, text: 'notes: updated.' };
  const live = bandMark(place).get('notes');
  assert.deepEqual([live?.occurrenceId, (live?.mark as unknown as FakeNode)?.attrs.id], ['band', 'file-skills-notes-band']);
  placePanel(place, []);
  // Deleted item -> kept version mark.
  state.outcome = { page: 'history', item: 'gone', rows: [{ kind: 'skills', key: 'gone' }], band: true, text: 'gone is out.' };
  assert.equal((bandMark(place).get('gone')?.mark as unknown as FakeNode)?.attrs.id, 'file-kept-skills-gone-h2-band');
  placePanel(place, []);
  // Three items (live + deleted) in text order different from rows order -> each name gets its own mark in text order.
  state.outcome = {
    page: 'history',
    items: ['notes', 'guide', 'gone'],
    rows: [{ kind: 'skills', key: 'notes' }, { kind: 'agents', key: 'guide' }, { kind: 'skills', key: 'gone' }],
    band: true,
    text: 'gone and notes are out; guide stayed.',
  };
  const three = bandMark(place);
  assert.deepEqual([...three.entries()].map(([name, entry]) => [name, (entry.mark as unknown as FakeNode).attrs.id]), [
    ['gone', 'file-kept-skills-gone-h2-band'],
    ['notes', 'file-skills-notes-band'],
    ['guide', 'file-agents-guide-band'],
  ]);
  placePanel(place, []);
  // Four items -> all four marked; five items -> none.
  state.outcome = {
    page: 'history',
    items: ['notes', 'gone', 'guide', 'docs'],
    rows: [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'gone' }, { kind: 'agents', key: 'guide' }, { kind: 'mcp', key: 'docs' }],
    band: true,
    text: 'notes, gone, guide and docs are out.',
  };
  assert.deepEqual([...bandMark(place).keys()], ['notes', 'gone', 'guide', 'docs']);
  placePanel(place, []);
  state.outcome = {
    page: 'history',
    items: ['notes', 'gone', 'guide', 'docs', 'scout'],
    rows: [{ kind: 'skills', key: 'notes' }, { kind: 'skills', key: 'gone' }, { kind: 'agents', key: 'guide' }, { kind: 'mcp', key: 'docs' }, { kind: 'agents', key: 'scout' }],
    band: true,
    text: 'notes, gone, guide, docs and scout are out.',
  };
  assert.equal(bandMark(place).size, 0);
  // Rejected cases: shown=false, wrong page, status-bar-only, mismatched lengths, stopped text not naming item, quoted-only or partial-word match.
  const rejected = [
    () => bandMark(place, false),
    () => { state.outcome = { page: 'settings', item: 'notes', rows: row, band: true, text: 'notes: ok.' }; return bandMark(place); },
    () => { state.outcome = { page: 'history', item: 'notes', rows: row, text: 'notes: quiet.' }; return bandMark(place); },
    () => { state.outcome = { page: 'history', items: ['notes', 'other'], rows: row, band: true, text: 'notes and other.' }; return bandMark(place); },
    () => { state.outcome = { page: 'history', items: ['notes'], rows: [...row, { kind: 'skills', key: 'gone' }], band: true, text: 'notes.' }; return bandMark(place); },
    () => { state.outcome = { page: 'history', item: 'notes', rows: row, band: true, warn: true, text: 'Writing is stopped.' }; return bandMark(place); },
    () => { state.outcome = { page: 'history', item: 'notes', rows: row, band: true, text: 'Kept “notes” as written.' }; return bandMark(place); },
    () => { state.outcome = { page: 'history', item: 'notes', rows: row, band: true, text: 'my-notes: updated.' }; return bandMark(place); },
  ];
  for (const run of rejected) assert.equal(run().size, 0);
  state.outcome = undefined;
});

test('a found item names the copy shown in the panel head with no version words (differing or single-copy), without repeating the copy name on named servers', async () => {
  const base = homeAt('/tmp/filepanel-found-differs');
  const differs = { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } };
  state.home = {
    ...base,
    snapshots: [
      { harness: 'claude-cli', skills: [...base.snapshots![0]!.skills, { folder: 'review', directory: '/found/claude/review', realDirectory: '/found/claude/review', rootLabel: '~/.claude/skills' }] },
      { harness: 'codex-cli', skills: [{ folder: 'review', directory: '/found/codex/review', realDirectory: '/found/codex/review', rootLabel: '~/.codex/skills' }] },
    ],
    skills: {
      ...base.skills,
      items: [
        ...base.skills.items,
        { key: 'review', name: 'review', copies: { 'claude-cli': 'found', 'codex-cli': 'found' }, folderHashes: { '/found/claude/review': 'h1', '/found/codex/review': 'h2' }, except: [], takeInAnswers: differs },
      ],
    },
    agents: {
      ...base.agents,
      items: [
        ...base.agents.items,
        { key: 'helper', name: 'helper', copies: { 'claude-cli': { hash: 'a1', directory: '/home/.claude/agents/helper.md' }, 'codex-cli': { hash: 'a2', directory: '/home/.codex/agents/helper.md' } }, except: [], takeInAnswers: differs },
      ],
    },
    mcp: {
      ...base.mcp,
      items: [
        ...base.mcp.items,
        { key: 'api', name: 'api', copies: { 'claude-cli': { hash: 'm1', directory: '/home/.claude.json' }, 'codex-cli': { hash: 'm2', directory: '/home/.codex/config.toml' } }, namedIn: ['claude-cli', 'codex-cli'], except: [], takeInAnswers: differs },
        { key: 'solo-api', name: 'solo-api', copies: { 'claude-cli': { hash: 'm3', directory: '/home/.claude.json' } }, namedIn: ['claude-cli'], except: [] },
      ],
    },
  } as unknown as HomeView;
  const settingsLike = pagePlace('settings');
  for (const [kind, key] of [['skills', 'review'], ['agents', 'helper'], ['mcp', 'api']] as const) {
    const drawHere = () => {
      const mark = itemFile(settingsLike, kind, key, 'waiting', true);
      return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(settingsLike, [mark])?.panel as unknown as FakeNode | undefined };
    };
    const before = drawHere();
    assert.equal(before.mark.attrs.title, 'Open copies', kind);
    before.mark.click();
    await new Promise(resolve => setTimeout(resolve));
    const panel = drawHere().panel;
    assert.equal(settingsLike.view.openFile?.occurrenceId, undefined, `${kind} non-pinned page open leaves OpenFile.occurrenceId unset`);
    const select = findNode(panel, el => el.tag === 'select') as unknown as { onchange?: (event: unknown) => void } | undefined;
    assert.deepEqual([allOf(panel, el => el.classList.contains('file-open-now')).map(textOf), !!select], [['Claude Code’s copy'], true], kind);
    select!.onchange?.({ target: { value: '1' } });
    await new Promise(resolve => setTimeout(resolve));
    assert.deepEqual(allOf(drawHere().panel, el => el.classList.contains('file-open-now')).map(textOf), ['Codex’s copy'], `${kind} switched`);
    drawHere().mark.click();
  }
  // A single-copy found item (not in Central Knot) names its tool's copy instead of Central Knot's current version, and a found server doesn't repeat the copy name in its lead.
  const drawSingle = (kind: 'skills' | 'mcp', key: string) => {
    const mark = itemFile(settingsLike, kind, key, 'single', true);
    return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(settingsLike, [mark])?.panel as unknown as FakeNode | undefined };
  };
  const singleBefore = drawSingle('skills', 'gone');
  assert.equal(singleBefore.mark.attrs.title, 'Open Claude Code’s copy');
  singleBefore.mark.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(allOf(drawSingle('skills', 'gone').panel, el => el.classList.contains('file-open-now')).map(textOf), ['Claude Code’s copy']);
  drawSingle('skills', 'gone').mark.click();
  const singleMcpBefore = drawSingle('mcp', 'solo-api');
  assert.equal(singleMcpBefore.mark.attrs.title, 'Open Claude Code’s copy');
  singleMcpBefore.mark.click();
  await new Promise(resolve => setTimeout(resolve));
  const singleMcpPanel = drawSingle('mcp', 'solo-api').panel;
  assert.deepEqual(allOf(singleMcpPanel, el => el.classList.contains('file-open-now')).map(textOf), ['Claude Code’s copy']);
  assert.equal(allOf(singleMcpPanel, el => el.classList.contains('file-open-name')).length, 0, 'named found server omits redundant copy-name lead');
  drawSingle('mcp', 'solo-api').mark.click();
});

test('a plugin’s skill, agent or server names its plugin instead of current version, lists copies from its own page’s tools, collapses same versions, opens while off, and reports an empty read', async () => {
  const three: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli'];
  const withPlugins = (home: string, versions: [string | undefined, string | undefined], off = false, skillTools: HarnessId[] = ['claude-cli']): HomeView => ({
    ...homeAt(home),
    sync: { managed: three, present: three, caughtUp: [], gate: { state: 'open' }, access: { allowed: true } },
    skills: { ...homeAt(home).skills, tools: skillTools },
    agents: { ...homeAt(home).agents, tools: ['claude-cli', 'copilot-cli'] },
    mcp: { ...homeAt(home).mcp, tools: ['claude-cli', 'codex-cli'] },
    pluginItems: [
      { tool: 'claude-cli', plugin: 'kit', marketName: 'team', ...(versions[0] ? { version: versions[0] } : {}), ...(off ? { off: true } : {}), listed: true,
        items: [{ kind: 'skill', name: 'triage', description: '', path: 'skills/triage' }, { kind: 'agent', name: 'helper', description: '' }, { kind: 'agent', name: 'missing', description: '' }, { kind: 'mcp', name: 'issues', description: '' }] },
      { tool: 'copilot-cli', plugin: 'kit', marketName: 'team', ...(versions[1] ? { version: versions[1] } : {}), ...(off ? { off: true } : {}), listed: true,
        items: [{ kind: 'skill', name: 'triage', description: '', path: 'skills/triage' }, { kind: 'agent', name: 'helper', description: '' }] },
      { tool: 'codex-cli', plugin: 'kit', marketName: 'team', ...(versions[1] ? { version: versions[1] } : {}), ...(off ? { off: true } : {}), listed: true,
        items: [{ kind: 'mcp', name: 'issues', description: '' }] },
    ],
  } as unknown as HomeView);
  const anyRow = pagePlace('profiles', { foundAndPlugins: true });
  state.page = 'profiles';
  const drawRow = (of: 'skills' | 'agents' | 'mcp', key: string) => {
    const mark = itemFile(anyRow, of, key);
    return { mark: mark?.mark as unknown as FakeNode | undefined, panel: placePanel(anyRow, [mark])?.panel as unknown as FakeNode | undefined };
  };
  // Differing versions of an agent (2.0.0 vs 1.0.0) while plugin is off and skills.tools lacks Copilot CLI: both copies come from agents.tools, head names kit alone beside chooser.
  state.home = withPlugins('/tmp/filepanel-plugin-diff', ['2.0.0', '1.0.0'], true);
  let shown = drawRow('agents', 'kit@team/helper');
  assert.equal(shown.mark?.attrs.title, 'Open kit’s copy');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  shown = drawRow('agents', 'kit@team/helper');
  const select = findNode(shown.panel, el => el.tag === 'select') as (FakeNode & { onchange?: (e: unknown) => void }) | undefined;
  assert.deepEqual([
    select?.attrs['aria-label'], allOf(select, el => el.tag === 'option').map(textOf),
    allOf(shown.panel, el => el.classList.contains('file-open-now')).map(textOf),
    textOf(findNode(shown.panel, el => el.tag === 'pre')), !!findNode(shown.panel, el => el.attrs.role === 'tablist'),
  ], ['Copy to show', ['Claude Code’s copy · 2.0.0', 'Copilot CLI’s copy · 1.0.0'], ['kit'], 'helper in Claude Code.', false]);
  select!.onchange?.({ target: { value: '1' } });
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(textOf(findNode(drawRow('agents', 'kit@team/helper').panel, el => el.tag === 'pre')), 'helper in Copilot CLI.');
  shown.mark!.click();
  // Same version in both tools (2.0.0): collapsed to one copy, head reads kit 2.0.0 · Claude Code’s copy; skill gets kit 2.0.0 · SKILL.md (and kit alone with two versions or no version).
  state.home = withPlugins('/tmp/filepanel-plugin-same', ['2.0.0', '2.0.0'], false, ['claude-cli', 'copilot-cli']);
  shown = drawRow('agents', 'kit@team/helper');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  shown = drawRow('agents', 'kit@team/helper');
  assert.deepEqual([!!findNode(shown.panel, el => el.tag === 'select'), allOf(shown.panel, el => el.classList.contains('file-open-now')).map(textOf),
    textOf(findNode(shown.panel, el => el.classList.contains('file-open-name'))), textOf(findNode(shown.panel, el => el.tag === 'pre'))],
  [false, ['kit 2.0.0'], 'Claude Code’s copy', 'helper in Claude Code.']);
  shown.mark!.click();
  shown = drawRow('skills', 'kit@team/triage');
  assert.equal(shown.mark?.attrs.title, 'Open kit’s copy');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  shown = drawRow('skills', 'kit@team/triage');
  assert.deepEqual([!!findNode(shown.panel, el => el.tag === 'select'), allOf(shown.panel, el => el.classList.contains('file-open-now')).map(textOf),
    textOf(findNode(shown.panel, el => el.classList.contains('file-tab') && el.classList.contains('is-active')))], [false, ['kit 2.0.0'], 'SKILL.md']);
  shown.mark!.click();
  state.home = withPlugins('/tmp/filepanel-plugin-skill-diff', ['2.0.0', '1.0.0'], false, ['claude-cli', 'copilot-cli']);
  shown = drawRow('skills', 'kit@team/triage');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  shown = drawRow('skills', 'kit@team/triage');
  assert.deepEqual([allOf(shown.panel, el => el.classList.contains('file-open-now')).map(textOf), allOf(findNode(shown.panel, el => el.tag === 'select'), el => el.tag === 'option').map(textOf)],
    [['kit'], ['Claude Code’s copy · 2.0.0', 'Copilot CLI’s copy · 1.0.0']]);
  shown.mark!.click();
  state.home = withPlugins('/tmp/filepanel-plugin-no-ver', [undefined, undefined], false, ['claude-cli']);
  shown = drawRow('skills', 'kit@team/triage');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(allOf(drawRow('skills', 'kit@team/triage').panel, el => el.classList.contains('file-open-now')).map(textOf), ['kit']);
  shown.mark!.click();
  // A plugin version doesn't establish which entry a particular tool got.
  state.home = withPlugins('/tmp/filepanel-plugin-mcp-same', ['2.0.0', '2.0.0']);
  shown = drawRow('mcp', 'kit@team/issues');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  const entries = findNode(drawRow('mcp', 'kit@team/issues').panel, el => el.tag === 'select') as (FakeNode & { onchange?: (e: unknown) => void }) | undefined;
  assert.deepEqual(allOf(entries, el => el.tag === 'option').map(textOf), ['Claude Code’s copy · 2.0.0', 'Codex’s copy · 2.0.0']);
  entries!.onchange?.({ target: { value: '1' } });
  await new Promise(resolve => setTimeout(resolve));
  assert.match(textOf(findNode(drawRow('mcp', 'kit@team/issues').panel, el => el.tag === 'pre')), /kit-codex/);
  drawRow('mcp', 'kit@team/issues').mark!.click();
  // Plugin server with differing versions (skills.tools lacks Codex): copies come from mcp.tools, Entry to show chooser, kit in head; empty read shows unread note.
  state.home = withPlugins('/tmp/filepanel-plugin-mcp', ['2.0.0', '1.0.0']);
  shown = drawRow('mcp', 'kit@team/issues');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  shown = drawRow('mcp', 'kit@team/issues');
  const mcpSelect = findNode(shown.panel, el => el.tag === 'select') as (FakeNode & { onchange?: (e: unknown) => void }) | undefined;
  assert.deepEqual([mcpSelect?.attrs['aria-label'], allOf(mcpSelect, el => el.tag === 'option').map(textOf), allOf(shown.panel, el => el.classList.contains('file-open-now')).map(textOf), textOf(findNode(shown.panel, el => el.tag === 'pre'))],
    ['Entry to show', ['Claude Code’s copy · 2.0.0', 'Codex’s copy · 1.0.0'], ['kit'], '{\n  "command": "kit-claude"\n}']);
  mcpSelect!.onchange?.({ target: { value: '1' } });
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(textOf(findNode(drawRow('mcp', 'kit@team/issues').panel, el => el.tag === 'pre')), '{\n  "command": "kit-codex"\n}');
  shown.mark!.click();
  shown = drawRow('agents', 'kit@team/missing');
  shown.mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(textOf(findNode(drawRow('agents', 'kit@team/missing').panel, el => el.classList.contains('file-open-state'))), 'Its file couldn’t be read.');
  shown.mark!.click();
});

test('a table panel keeps its foot’s room while its read is out, then leaves it out once read with nothing to say', async () => {
  const { rowOf } = await import('../src/matrix.ts');
  const base = homeAt('/tmp/filepanel-table-foot');
  state.home = { ...base,
    agents: { ...base.agents, items: [{ key: 'guide', name: 'guide', on: true, copies: { 'claude-cli': { directory: '/home/.claude/agents/guide.md' } }, except: [] }] },
    pluginItems: [{ tool: 'claude-cli', plugin: 'kit', marketName: 'team', version: '2.0.0', listed: true,
      items: [{ kind: 'agent', name: 'helper', description: '' }] }] } as unknown as HomeView;
  const tablePlace: { view: { openFile?: import('../src/filepanel.ts').OpenFile } } = { view: {} };
  const openInTable = (target: ReturnType<typeof rowOf>) => {
    (fileButton(tablePlace, target!) as unknown as FakeNode).click();
    return () => filePanel(tablePlace, target!, tablePlace.view.openFile!) as unknown as FakeNode;
  };
  // Ordinary agent whose path arrives with the read: empty foot holds room on Reading…, then holds the path once read.
  const guide = rowOf('agents', 'guide')!;
  const drawGuide = openInTable(guide);
  const readingGuide = drawGuide();
  assert.deepEqual([textOf(findNode(readingGuide, el => el.classList.contains('file-open-state'))), !!findNode(readingGuide, el => el.classList.contains('file-open-foot'))], ['Reading…', true]);
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(textOf(findNode(drawGuide(), el => el.classList.contains('path-text'))), '/home/.claude/agents/guide.md');
  // Plugin agent with no path: empty foot holds room while Reading…, then drops once the read is in.
  const helper = rowOf('agents', 'kit@team/helper')!;
  const drawHelper = openInTable(helper);
  assert.equal(!!findNode(drawHelper(), el => el.classList.contains('file-open-foot')), true);
  await new Promise(resolve => setTimeout(resolve));
  const readHelper = drawHelper();
  assert.deepEqual([textOf(findNode(readHelper, el => el.tag === 'pre')), !!findNode(readHelper, el => el.classList.contains('file-open-foot'))], ['helper in Claude Code.', false]);
});

test('a pinned tool mark opens that tool’s copy with no chooser, resolves before skill deduplication, keeps pinning across tab clicks, and closes when that copy disappears', async () => {
  const { rowOf } = await import('../src/matrix.ts');
  const base = homeAt('/tmp/filepanel-pinned');
  const differs = { click: { wait: 'copies-differ' }, rule: { wait: 'copies-differ' } };
  const makePinnedHome = (includeCodex: boolean, sameSkillHash = false): HomeView => ({
    ...base,
    snapshots: [
      { harness: 'claude-cli', skills: [{ folder: 'review', directory: '/found/claude/review', realDirectory: '/found/claude/review', rootLabel: '~/.claude/skills' }] },
      ...(includeCodex ? [{ harness: 'codex-cli', skills: [{ folder: 'review', directory: '/found/codex/review', realDirectory: '/found/codex/review', rootLabel: '~/.codex/skills' }] }] : []),
    ],
    skills: {
      ...base.skills,
      items: [{
        key: 'review', name: 'review', copies: includeCodex ? { 'claude-cli': 'found', 'codex-cli': 'found' } : { 'claude-cli': 'found' },
        folderHashes: { '/found/claude/review': 'h1', ...(includeCodex ? { '/found/codex/review': sameSkillHash ? 'h1' : 'h2' } : {}) },
        except: [], takeInAnswers: differs,
      }],
    },
    agents: {
      ...base.agents,
      items: [{ key: 'helper', name: 'helper', copies: { 'claude-cli': { hash: 'a1', directory: '/home/.claude/agents/helper.md' }, 'codex-cli': { hash: 'a2', directory: '/home/.codex/agents/helper.toml' } }, except: [], takeInAnswers: differs }],
    },
    mcp: {
      ...base.mcp,
      items: [{ key: 'api', name: 'api', copies: { 'claude-cli': { hash: 'm1', directory: '/home/.claude.json' }, 'codex-cli': { hash: 'm2', directory: '/home/.codex/config.toml' } }, namedIn: ['claude-cli', 'codex-cli'], except: [], takeInAnswers: differs }],
    },
  } as unknown as HomeView);

  // PagePlace (Settings): pinned skill, agent and MCP marks open Codex's copy with head Codex’s copy, no chooser, and no duplicated MCP copy label.
  state.home = makePinnedHome(true);
  const settingsLike = pagePlace('settings');
  for (const [kind, key, expectedText] of [
    ['skills', 'review', 'review in codex-cli (SKILL.md)'],
    ['agents', 'helper', 'helper agent in codex-cli'],
    ['mcp', 'api', '{ "tool": "codex-cli" }'],
  ] as const) {
    const drawHere = () => {
      const mark = itemFile(settingsLike, kind, key, 'waiting-codex-cli', true, 'codex-cli');
      return { mark: mark?.mark as unknown as FakeNode | undefined, panel: placePanel(settingsLike, [mark])?.panel as unknown as FakeNode | undefined };
    };
    const before = drawHere();
    assert.deepEqual([before.mark?.attrs.id, before.mark?.attrs.title, before.mark?.attrs['aria-label']],
      [`file-${kind}-${key}-waiting-codex-cli`, 'Open Codex’s copy', `Open Codex’s copy of ${key}`], kind);
    before.mark!.click();
    await new Promise(resolve => setTimeout(resolve));
    const panel = drawHere().panel;
    assert.deepEqual([
      allOf(panel, el => el.classList.contains('file-open-now')).map(textOf),
      !!findNode(panel, el => el.tag === 'select'),
      textOf(findNode(panel, el => el.tag === 'pre')),
      kind === 'mcp' ? textOf(findNode(panel, el => el.classList.contains('file-open-lead'))) : undefined,
    ], [['Codex’s copy'], false, expectedText, kind === 'mcp' ? 'In mcp_servers' : undefined], kind);
    drawHere().mark!.click();
  }

  // Representative tool resolved before skill deduplication: codex-cli shares h1 with claude-cli, yet still opens codex-cli's copy.
  state.home = makePinnedHome(true, true);
  const dedupDraw = () => {
    const mark = itemFile(settingsLike, 'skills', 'review', 'waiting-codex-cli', true, 'codex-cli');
    return { mark: mark?.mark as unknown as FakeNode | undefined, panel: placePanel(settingsLike, [mark])?.panel as unknown as FakeNode | undefined };
  };
  assert.ok(dedupDraw().mark, 'mark exists even when skill hash matches earlier tool');
  dedupDraw().mark!.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(textOf(findNode(dedupDraw().panel, el => el.tag === 'pre')), 'review in codex-cli (SKILL.md)');

  // Table place: pinned mark shows item name and Codex’s copy in head without named:true, keeps pinned across secondary tab clicks, and closes when copy disappears.
  state.home = makePinnedHome(true);
  const tablePlace: { view: { openFile?: import('../src/filepanel.ts').OpenFile } } = { view: {} };
  const target = rowOf('skills', 'review')!;
  const cardBtn = fileButton(tablePlace, target, 'card-codex-cli', 'codex-cli') as unknown as FakeNode;
  cardBtn.click();
  await new Promise(resolve => setTimeout(resolve));
  const skillPanel = filePanel(tablePlace, target, tablePlace.view.openFile!, true) as unknown as FakeNode;
  assert.deepEqual([
    textOf(findNode(skillPanel, el => el.classList.contains('file-open-item'))),
    allOf(skillPanel, el => el.classList.contains('file-open-now')).map(textOf),
    !!findNode(skillPanel, el => el.tag === 'select'),
    textOf(findNode(skillPanel, el => el.tag === 'pre')),
  ], ['review', ['Codex’s copy'], false, 'review in codex-cli (SKILL.md)']);
  const extraTab = allOf(skillPanel, el => el.classList.contains('file-tab')).find(el => textOf(el) === 'extra.md')!;
  extraTab.click();
  await new Promise(resolve => setTimeout(resolve));
  const afterTab = filePanel(tablePlace, target, tablePlace.view.openFile!, true) as unknown as FakeNode;
  assert.deepEqual([tablePlace.view.openFile?.pinned, tablePlace.view.openFile?.occurrenceId, !!findNode(afterTab, el => el.tag === 'select'), textOf(findNode(afterTab, el => el.tag === 'pre'))],
    [true, 'card-codex-cli', false, 'review in codex-cli (extra.md)']);

  // Copy disappears on next read: pinned panel closes instead of falling back to Claude Code's copy.
  state.home = makePinnedHome(false);
  assert.deepEqual([placePanel(settingsLike, [itemFile(settingsLike, 'skills', 'review', 'waiting-codex-cli', true, 'codex-cli')]), settingsLike.view.openFile], [undefined, undefined]);
  const { keepOpenFile } = await import('../src/filepanel.ts');
  assert.deepEqual([keepOpenFile(tablePlace, [rowOf('skills', 'review')!]), tablePlace.view.openFile], [undefined, undefined]);
});

test('a Git repo row’s mark opens the repo’s copy at the commit shown (tabs for a skill, a label for one file, no path), or this computer’s base instructions with their path, read again at the home’s next read; another commit lets it go', async () => {
  state.home = homeAt('/tmp/filepanel-repo');
  const SHA = 'abcdef0123456789abcdef0123456789abcdef01';
  const drawRepo = (key: string, name: string, at = SHA) => { const mark = repoFile(place, key, name, at, 'in'); return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(place, [mark])?.panel as unknown as FakeNode | undefined }; };
  const read = async (key: string, name: string, at = SHA) => { drawRepo(key, name, at).mark.click(); await new Promise(resolve => setTimeout(resolve)); return drawRepo(key, name, at).panel; };
  const shown = (panel?: FakeNode) => [allOf(panel, el => el.classList.contains('file-open-now')).map(textOf), allOf(panel, el => el.classList.contains('file-tab')).map(tab => `${textOf(tab)}${tab.classList.contains('is-active') ? '*' : ''}`),
    textOf(findNode(panel, el => el.classList.contains('file-open-name'))), textOf(findNode(panel, el => el.tag === 'pre' || el.classList.contains('file-open-state'))), findNode(panel, el => el.classList.contains('path-text'))?.attrs.title ?? '', textOf(findNode(panel, el => el.classList.contains('details-path-show')))];
  assert.deepEqual([drawRepo('review', 'review').mark.attrs.title, drawRepo('review', 'review').mark.attrs.id], ['Open the repo’s copy', `file-repo-review-${SHA}-in`]);
  assert.deepEqual(shown(await read('review', 'review')), [['the repo’s copy', 'abcdef0'], ['SKILL.md*', 'notes.md'], '', 'review at abcdef0', '', '']);
  allOf(drawRepo('review', 'review').panel, el => el.classList.contains('file-tab'))[1]!.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(shown(drawRepo('review', 'review').panel).slice(1, 4), [['SKILL.md', 'notes.md*'], '', 'the repo’s notes']);
  // The page now shows a later commit: the copy read at the earlier one is let go.
  assert.equal(drawRepo('review', 'review', 'fedcba9876543210fedcba9876543210fedcba98').panel, undefined);
  assert.deepEqual(shown(await read('mcp:docs', 'docs')), [['the repo’s copy', 'abcdef0'], [], 'docs.json', '{ "command": "repo-docs" }', '', '']);
  drawRepo('mcp:docs', 'docs').mark.click();
  assert.deepEqual(shown(await read('gone', 'gone')).slice(3), ['Its file couldn’t be read from the repo.', '', '']);
  drawRepo('gone', 'gone').mark.click();
  const here = await read('instructions:base', 'Base instructions', 'here');
  assert.deepEqual([drawRepo('instructions:base', 'Base instructions', 'here').mark.attrs.title, ...shown(here)],
    ['Open this computer’s copy', ['this computer’s copy'], [], 'base.md', 'Be brief.\n', '/home/.central-knot/instructions/base.md', 'Show in folder']);
  // Edited here, it is read again at the home's next read.
  baseText = 'Be briefer.\n';
  state.home = { ...state.home, readId: 2 };
  drawRepo('instructions:base', 'Base instructions', 'here');
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(shown(drawRepo('instructions:base', 'Base instructions', 'here').panel)[3], 'Be briefer.\n');
  drawRepo('instructions:base', 'Base instructions', 'here').mark.click();
  baseText = undefined;
  assert.deepEqual(shown(await read('instructions:base', 'Base instructions', 'here')).slice(3), ['Its file couldn’t be read.', '', '']);
  drawRepo('instructions:base', 'Base instructions', 'here').mark.click();
  baseText = 'Be brief.\n';
});

test('lookFile opens a staged Look item on a storedOnly place with source version words, tabs for skills and multi-file agents, labels for single agents and MCP entries, and no path footer', async () => {
  state.home = homeAt('/tmp/filepanel-look');
  state.page = 'sources';
  const storedPlace = pagePlace('sources', { storedOnly: true });
  const drawLook = (of: 'skill' | 'agent' | 'mcp', key: string, name: string, token = 'tok-look-1') => {
    const mark = lookFile(storedPlace, token, of, key, name, 'look');
    return { mark: mark?.mark as unknown as FakeNode, panel: placePanel(storedPlace, [mark])?.panel as unknown as FakeNode | undefined };
  };
  const read = async (of: 'skill' | 'agent' | 'mcp', key: string, name: string, token = 'tok-look-1') => {
    drawLook(of, key, name, token).mark.click();
    await new Promise(resolve => setTimeout(resolve));
    return drawLook(of, key, name, token).panel;
  };
  const shown = (panel?: FakeNode) => [
    allOf(panel, el => el.classList.contains('file-open-now')).map(textOf),
    allOf(panel, el => el.classList.contains('file-tab')).map(tab => `${textOf(tab)}${tab.classList.contains('is-active') ? '*' : ''}`),
    textOf(findNode(panel, el => el.classList.contains('file-open-name'))),
    textOf(findNode(panel, el => el.tag === 'pre' || el.classList.contains('file-open-state'))),
    !!findNode(panel, el => el.classList.contains('file-open-foot')),
    !!findNode(panel, el => el.classList.contains('path-text')),
    !!findNode(panel, el => el.classList.contains('details-path-show')),
  ];

  // Skill: versionWords beats storedOnly, SKILL.md active + sibling tabs, no path footer even when mock includes directory.
  assert.deepEqual([drawLook('skill', 'deslop', 'deslop').mark.attrs.title, drawLook('skill', 'deslop', 'deslop').mark.attrs['aria-label']],
    ['Open the source’s version', 'Open the source’s version of deslop']);
  assert.deepEqual(shown(await read('skill', 'deslop', 'deslop')),
    [['the source’s version, not in Central Knot yet'], ['SKILL.md*', 'extra.md'], '', 'Remove slop.', false, false, false]);
  allOf(drawLook('skill', 'deslop', 'deslop').panel, el => el.classList.contains('file-tab'))[1]!.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(shown(drawLook('skill', 'deslop', 'deslop').panel).slice(1, 4), [['SKILL.md', 'extra.md*'], '', 'extra text']);
  // Another token lets the open file go.
  assert.equal(drawLook('skill', 'deslop', 'deslop', 'tok-look-2').panel, undefined);

  // Single-file agent: plain label (no tabs), no path footer.
  assert.deepEqual(shown(await read('agent', 'single', 'single')),
    [['the source’s version, not in Central Knot yet'], [], 'single.md', 'Single agent.', false, false, false]);
  // Grouped multi-file agent: tabs with exact relative paths, switches cleanly.
  assert.deepEqual(shown(await read('agent', 'grouped', 'grouped')),
    [['the source’s version, not in Central Knot yet'], ['agents/grouped.md*', '.codex/agents/grouped.toml'], '', 'Claude copy.', false, false, false]);
  allOf(drawLook('agent', 'grouped', 'grouped').panel, el => el.classList.contains('file-tab'))[1]!.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual(shown(drawLook('agent', 'grouped', 'grouped').panel).slice(1, 4), [['agents/grouped.md', '.codex/agents/grouped.toml*'], '', 'Codex copy.']);
  // MCP server: 'MCP entry' definition label, no tabs, no path footer.
  const mcpPanel = await read('mcp', 'relay', 'relay');
  assert.deepEqual(shown(mcpPanel),
    [['the source’s version, not in Central Knot yet'], [], 'MCP entry', '{\n  "command": "relay-mcp"\n}', false, false, false]);
  assert.equal(findNode(mcpPanel, el => el.classList.contains('file-open-name'))?.classList.contains('file-open-definition'), true);
  // Missing read: says it couldn't be read from the source.
  assert.deepEqual(shown(await read('skill', 'gone', 'gone')).slice(3), ['Its file couldn’t be read from the source.', false, false, false]);
  state.page = 'history';
});

test('Files view draws file tabs, path and Show in folder, keeps multi-copy SKILL.md comparison and folder actions, and ignores stale reads after switching skills', async () => {
  const { libraryPage } = await import('../src/pages.ts');
  const origVersion = window.centralKnot.skillVersionFile;
  const origFound = window.centralKnot.skillFoundFile;
  let resolveSlow!: (value: { files: string[]; text: string } | null) => void;
  window.centralKnot.skillVersionFile = (async (key: string, hash: string, file = 'SKILL.md') => {
    if (key === 'multi' && hash === 'h-multi') {
      return { files: ['SKILL.md', 'references/checklist.md'], text: file === 'references/checklist.md' ? 'Checklist text.' : 'Multi SKILL text.' };
    }
    if (key === 'slow' && hash === 'h-slow') {
      return new Promise(resolve => { resolveSlow = resolve; });
    }
    if (key === 'stored-diff' && hash === 'h-stored') {
      return { files: ['SKILL.md', 'notes.md'], text: file === 'notes.md' ? 'Stored notes.' : 'Stored SKILL text.' };
    }
    if (key === 'edited-sole' && hash === 'h-sole-stored') {
      return { files: ['SKILL.md', 'stored-only.md'], text: file === 'stored-only.md' ? 'Stored companion text.' : 'Stale stored sole text.' };
    }
    if (key === 'behind-sole' && hash === 'h-behind-stored') {
      return { files: ['SKILL.md'], text: 'Newer stored version.' };
    }
    return origVersion(key, hash, file);
  }) as typeof window.centralKnot.skillVersionFile;
  window.centralKnot.skillFoundFile = (async (key: string, tool?: string, root?: string, file = 'SKILL.md') => {
    if (key === 'stored-diff') {
      return { files: ['SKILL.md', 'notes.md'], directory: `/home/.${tool === 'codex-cli' ? 'codex' : 'claude'}/skills/stored-diff`, text: file === 'notes.md' ? `${tool} notes.` : `${tool} stored-diff SKILL.` };
    }
    if (key === 'found-diff') {
      return { files: ['SKILL.md', 'guide.md'], directory: `/home/.${tool === 'codex-cli' ? 'codex' : 'claude'}/skills/found-diff`, text: `${tool} ${file}` };
    }
    if (key === 'edited-sole') {
      return { files: ['SKILL.md', 'extra.md'], directory: '/home/.claude/skills/edited-sole', text: file === 'extra.md' ? 'Edited extra in Claude.' : 'Edited sole SKILL in Claude.' };
    }
    if (key === 'behind-sole') {
      return { files: ['SKILL.md'], directory: '/home/.claude/skills/behind-sole', text: 'Older tool copy in Claude.' };
    }
    if (key === 'split-companion') {
      return tool === 'codex-cli'
        ? { files: ['SKILL.md', 'reference.md'], directory: '/home/.codex/skills/split-companion', text: file === 'reference.md' ? 'CODEX ONLY FILE' : 'CODEX SPLIT' }
        : { files: ['SKILL.md'], directory: '/home/.claude/skills/split-companion', text: 'CLAUDE SPLIT' };
    }
    return origFound(key, tool as HarnessId, root, file);
  }) as typeof window.centralKnot.skillFoundFile;

  const prevPage = state.page, prevView = state.libraryView, prevItem = state.item;
  try {
    state.home = {
      ...homeAt('/tmp/filepanel-files-view'),
      snapshots: [
        {
          harness: 'claude-cli',
          skills: [
            { folder: 'multi', directory: '/home/.claude/skills/multi', realDirectory: '/home/.claude/skills/multi', rootLabel: '~/.claude/skills', content: 'Multi SKILL text.', metadataKeys: [], notes: [] },
            { folder: 'slow', directory: '/home/.claude/skills/slow', realDirectory: '/home/.claude/skills/slow', rootLabel: '~/.claude/skills', content: 'Slow SKILL text.', metadataKeys: [], notes: [] },
            { folder: 'stored-diff', directory: '/home/.claude/skills/stored-diff', realDirectory: '/home/.claude/skills/stored-diff', rootLabel: '~/.claude/skills', content: 'Claude edited stored SKILL.', metadataKeys: [], notes: [] },
            { folder: 'found-diff', directory: '/home/.claude/skills/found-diff', realDirectory: '/home/.claude/skills/found-diff', rootLabel: '~/.claude/skills', content: 'Claude found SKILL.', metadataKeys: [], notes: [] },
            { folder: 'edited-sole', directory: '/home/.claude/skills/edited-sole', realDirectory: '/home/.claude/skills/edited-sole', rootLabel: '~/.claude/skills', content: 'Edited sole SKILL in Claude.', metadataKeys: [], notes: [] },
            { folder: 'behind-sole', directory: '/home/.claude/skills/behind-sole', realDirectory: '/home/.claude/skills/behind-sole', rootLabel: '~/.claude/skills', content: 'Older tool copy in Claude.', metadataKeys: [], notes: [] },
            { folder: 'split-companion', directory: '/home/.claude/skills/split-companion', realDirectory: '/home/.claude/skills/split-companion', rootLabel: '~/.claude/skills', content: 'CLAUDE SPLIT', metadataKeys: [], notes: [] },
          ],
        },
        {
          harness: 'codex-cli',
          skills: [
            { folder: 'multi', directory: '/home/.codex/skills/multi', realDirectory: '/home/.codex/skills/multi', rootLabel: '~/.codex/skills', content: 'Multi SKILL text.', metadataKeys: [], notes: [] },
            { folder: 'stored-diff', directory: '/home/.codex/skills/stored-diff', realDirectory: '/home/.codex/skills/stored-diff', rootLabel: '~/.codex/skills', content: 'Codex original stored SKILL.', metadataKeys: [], notes: [] },
            { folder: 'found-diff', directory: '/home/.codex/skills/found-diff', realDirectory: '/home/.codex/skills/found-diff', rootLabel: '~/.codex/skills', content: 'Codex found SKILL.', metadataKeys: [], notes: [] },
            { folder: 'split-companion', directory: '/home/.codex/skills/split-companion', realDirectory: '/home/.codex/skills/split-companion', rootLabel: '~/.codex/skills', content: 'CODEX SPLIT', metadataKeys: [], notes: [] },
          ],
        },
      ],
      skills: {
        ...kind,
        items: [
          { key: 'multi', name: 'multi', description: 'Multi file skill.', on: true, copies: { 'claude-cli': { hash: 'h-multi', directory: '/home/.claude/skills/multi' }, 'codex-cli': { hash: 'h-multi', directory: '/home/.codex/skills/multi' } }, except: [] },
          { key: 'slow', name: 'slow', description: 'Slow read skill.', on: true, copies: { 'claude-cli': { hash: 'h-slow', directory: '/home/.claude/skills/slow' } }, except: [] },
          { key: 'stored-diff', name: 'stored-diff', description: 'Stored differing skill.', on: true, copies: { 'claude-cli': { hash: 'h-edit', directory: '/home/.claude/skills/stored-diff' }, 'codex-cli': { hash: 'h-stored', directory: '/home/.codex/skills/stored-diff' } }, except: [] },
          { key: 'found-diff', name: 'found-diff', description: 'Found differing skill.', on: false, copies: { 'claude-cli': { hash: 'h-fc', directory: '/home/.claude/skills/found-diff' }, 'codex-cli': { hash: 'h-fx', directory: '/home/.codex/skills/found-diff' } }, folderHashes: { '/home/.claude/skills/found-diff': 'h-fc', '/home/.codex/skills/found-diff': 'h-fx' }, except: [] },
          { key: 'edited-sole', name: 'edited-sole', description: 'Edited sole copy.', on: true, edited: ['claude-cli'], copies: { 'claude-cli': { hash: 'h-edited-sole', directory: '/home/.claude/skills/edited-sole' } }, except: [] },
          { key: 'behind-sole', name: 'behind-sole', description: 'Tool copy behind newer stored version.', on: true, copies: { 'claude-cli': { hash: 'h-behind', directory: '/home/.claude/skills/behind-sole' } }, except: [] },
          { key: 'split-companion', name: 'split-companion', description: 'Second copy has companion file.', on: false, copies: { 'claude-cli': { hash: 'h-sc', directory: '/home/.claude/skills/split-companion' }, 'codex-cli': { hash: 'h-sx', directory: '/home/.codex/skills/split-companion' } }, folderHashes: { '/home/.claude/skills/split-companion': 'h-sc', '/home/.codex/skills/split-companion': 'h-sx' }, except: [] },
        ],
        library: {
          multi: { key: 'multi', name: 'multi', on: true, hash: 'h-multi', ...stored },
          slow: { key: 'slow', name: 'slow', on: true, hash: 'h-slow', ...stored },
          'stored-diff': { key: 'stored-diff', name: 'stored-diff', on: true, hash: 'h-stored', ...stored },
          'edited-sole': { key: 'edited-sole', name: 'edited-sole', on: true, hash: 'h-sole-stored', ...stored },
          'behind-sole': { key: 'behind-sole', name: 'behind-sole', on: true, hash: 'h-behind-stored', ...stored },
        },
      },
    } as unknown as HomeView;
    Object.assign(state, { page: 'library', libraryView: 'files', item: 'multi' });

    // 1. Matching multi-file stored skill: shows tabs, path, Show in folder, no close button, and switches tabs cleanly.
    libraryPage();
    await new Promise(resolve => setTimeout(resolve));
    const multiPage = libraryPage() as unknown as FakeNode;
    const multiBox = findNode(multiPage, el => el.classList.contains('file-open-box'));
    assert.ok(multiBox, 'Files view renders .file-open-box');
    assert.equal(findNode(multiBox, el => el.classList.contains('file-open-close')), undefined, 'Files view omits close button');
    assert.deepEqual(allOf(multiBox, el => el.classList.contains('file-tab')).map(textOf), ['SKILL.md', 'references/checklist.md']);
    assert.match(textOf(findNode(multiBox, el => el.classList.contains('file-open-foot'))), /\/home\/\.claude\/skills\/multi\/SKILL\.md/);
    assert.ok(findNode(multiBox, el => el.classList.contains('details-path-show')), 'footer includes Show in folder');
    allOf(multiBox, el => el.classList.contains('file-tab'))[1]!.click();
    await new Promise(resolve => setTimeout(resolve));
    const multiTab2 = libraryPage() as unknown as FakeNode;
    assert.equal(textOf(findNode(multiTab2, el => el.tag === 'pre')), 'Checklist text.');
    assert.match(textOf(findNode(multiTab2, el => el.classList.contains('file-open-foot'))), /references\/checklist\.md/);

    // 2. Stored skill whose tool copies differ: keeps both differing SKILL.md blocks AND folder actions AND companion tabs.
    state.item = 'stored-diff';
    libraryPage();
    await new Promise(resolve => setTimeout(resolve));
    const storedDiff = libraryPage() as unknown as FakeNode;
    const storedPres = allOf(findNode(storedDiff, el => el.classList.contains('detail-files')), el => el.tag === 'pre').map(textOf);
    assert.deepEqual(storedPres, ['Claude edited stored SKILL.', 'Codex original stored SKILL.']);
    assert.deepEqual(allOf(storedDiff, el => el.classList.contains('file-tab')).map(textOf), ['SKILL.md', 'notes.md']);
    assert.equal(allOf(storedDiff, el => el.classList.contains('copy-entry-show')).length, 2, 'keeps per-copy Show in folder actions');

    // 3. Found skill whose copies differ: keeps both differing SKILL.md blocks and switches to another tab cleanly.
    state.item = 'found-diff';
    libraryPage();
    await new Promise(resolve => setTimeout(resolve));
    const foundDiff = libraryPage() as unknown as FakeNode;
    const foundPres = allOf(findNode(foundDiff, el => el.classList.contains('detail-files')), el => el.tag === 'pre').map(textOf);
    assert.deepEqual(foundPres, ['Claude found SKILL.', 'Codex found SKILL.']);
    assert.deepEqual(allOf(foundDiff, el => el.classList.contains('file-tab')).map(textOf), ['SKILL.md', 'guide.md']);
    allOf(foundDiff, el => el.classList.contains('file-tab'))[1]!.click();
    await new Promise(resolve => setTimeout(resolve));
    const foundTab2 = libraryPage() as unknown as FakeNode;
    assert.equal(textOf(findNode(foundTab2, el => el.tag === 'pre')), 'claude-cli guide.md');

    // 4. Switching skills while a read is pending drops the stale read when it resolves.
    state.item = 'slow';
    libraryPage();
    state.item = 'multi';
    libraryPage();
    await new Promise(resolve => setTimeout(resolve));
    resolveSlow({ files: ['SKILL.md'], text: 'STALE SLOW TEXT' });
    await new Promise(resolve => setTimeout(resolve));
    const afterStale = libraryPage() as unknown as FakeNode;
    assert.equal(textOf(findNode(afterStale, el => el.tag === 'pre')), 'Multi SKILL text.');

    // 5. Stored skill whose sole tool copy differs (edited or behind a newer stored version): both Files view and the row’s inline reader show the found copy first with whose copy it is, and keep Central Knot’s version as the last choice.
    state.item = 'edited-sole';
    libraryPage();
    await new Promise(resolve => setTimeout(resolve));
    const editedSole = libraryPage() as unknown as FakeNode;
    const editedBox = findNode(editedSole, el => el.classList.contains('file-open-box'));
    assert.equal(textOf(findNode(editedBox, el => el.tag === 'pre')), 'Edited sole SKILL in Claude.', 'edited sole copy shows live found text instead of stored');
    assert.equal(textOf(findNode(editedBox, el => el.classList.contains('content-owner'))), 'Claude Code’s copy', 'edited sole copy names whose copy it is');
    const editedSelect = findNode(editedBox, el => el.tag === 'select') as (FakeNode & { value?: string; onchange?: (e: unknown) => void }) | undefined;
    assert.ok(editedSelect, 'Files view keeps copy chooser when sole tool copy differs from Central Knot’s version');
    assert.deepEqual(allOf(editedSelect, el => el.tag === 'option').map(textOf), ['Claude Code’s copy', 'Central Knot’s version']);
    assert.deepEqual(allOf(editedBox, el => el.classList.contains('file-tab')).map(textOf), ['SKILL.md', 'extra.md']);
    allOf(editedBox, el => el.classList.contains('file-tab'))[1]!.click();
    await new Promise(resolve => setTimeout(resolve));
    const editedExtra = libraryPage() as unknown as FakeNode;
    assert.equal(textOf(findNode(editedExtra, el => el.tag === 'pre')), 'Edited extra in Claude.');
    // Switching chooser to Central Knot’s version shows stored text and keeps companion tabs on the stored version.
    editedSelect!.value = '1';
    editedSelect!.onchange?.({ target: editedSelect });
    await new Promise(resolve => setTimeout(resolve));
    const editedStored = libraryPage() as unknown as FakeNode;
    const editedStoredBox = findNode(editedStored, el => el.classList.contains('file-open-box'));
    assert.equal(textOf(findNode(editedStoredBox, el => el.tag === 'pre')), 'Stale stored sole text.');
    assert.deepEqual(allOf(editedStoredBox, el => el.classList.contains('file-tab')).map(textOf), ['SKILL.md', 'stored-only.md']);
    allOf(editedStoredBox, el => el.classList.contains('file-tab'))[1]!.click();
    await new Promise(resolve => setTimeout(resolve));
    assert.equal(textOf(findNode(libraryPage() as unknown as FakeNode, el => el.tag === 'pre')), 'Stored companion text.');

    // Inline row reader (non-embedded table) agrees with Files view for both edited-sole and non-edited behind-sole.
    const { rowOf } = await import('../src/matrix.ts');
    for (const [key, foundText, storedText] of [
      ['edited-sole', 'Edited sole SKILL in Claude.', 'Stale stored sole text.'],
      ['behind-sole', 'Older tool copy in Claude.', 'Newer stored version.'],
    ] as const) {
      const target = rowOf('skills', key)!;
      const inlinePlace = { view: {} as { openFile?: import('../src/filepanel.ts').OpenFile } };
      (fileButton(inlinePlace, target) as unknown as FakeNode).click();
      await new Promise(resolve => setTimeout(resolve));
      const inlineFound = filePanel(inlinePlace, target, inlinePlace.view.openFile!) as unknown as FakeNode;
      assert.equal(textOf(findNode(inlineFound, el => el.tag === 'pre')), foundText, `${key} inline reader shows found copy first`);
      assert.equal(textOf(findNode(inlineFound, el => el.classList.contains('content-owner'))), 'Claude Code’s copy', `${key} inline reader names holder`);
      const inlineSelect = findNode(inlineFound, el => el.tag === 'select') as (FakeNode & { value?: string; onchange?: (e: unknown) => void }) | undefined;
      assert.ok(inlineSelect, `${key} inline reader keeps chooser with Central Knot’s version last`);
      assert.deepEqual(allOf(inlineSelect, el => el.tag === 'option').map(textOf), ['Claude Code’s copy', 'Central Knot’s version']);
      inlineSelect!.value = '1';
      inlineSelect!.onchange?.({ target: inlineSelect });
      await new Promise(resolve => setTimeout(resolve));
      const inlineStored = filePanel(inlinePlace, target, inlinePlace.view.openFile!) as unknown as FakeNode;
      assert.equal(textOf(findNode(inlineStored, el => el.tag === 'pre')), storedText, `${key} inline reader switches to Central Knot’s version`);
    }

    // 6. Found skill with two differing copies where only the second has a companion file: copy chooser stays reachable and exposes the chosen copy’s tabs.
    state.item = 'split-companion';
    libraryPage();
    await new Promise(resolve => setTimeout(resolve));
    const split1 = libraryPage() as unknown as FakeNode;
    const splitBox1 = findNode(split1, el => el.classList.contains('file-open-box'));
    assert.deepEqual(allOf(splitBox1, el => el.tag === 'pre').map(textOf), ['CLAUDE SPLIT', 'CODEX SPLIT']);
    const splitSelect = findNode(splitBox1, el => el.tag === 'select') as (FakeNode & { value?: string; onchange?: (e: unknown) => void }) | undefined;
    assert.ok(splitSelect, 'copy chooser stays reachable while comparing differing SKILL.md copies');
    assert.deepEqual(allOf(splitSelect, el => el.tag === 'option').map(textOf), ['Claude Code’s copy', 'Codex’s copy']);
    splitSelect!.value = '1';
    splitSelect!.onchange?.({ target: splitSelect });
    await new Promise(resolve => setTimeout(resolve));
    const split2 = libraryPage() as unknown as FakeNode;
    const splitBox2 = findNode(split2, el => el.classList.contains('file-open-box'));
    assert.deepEqual(allOf(splitBox2, el => el.classList.contains('file-tab')).map(textOf), ['SKILL.md', 'reference.md']);
    allOf(splitBox2, el => el.classList.contains('file-tab'))[1]!.click();
    await new Promise(resolve => setTimeout(resolve));
    const splitRef = libraryPage() as unknown as FakeNode;
    const splitRefBox = findNode(splitRef, el => el.classList.contains('file-open-box'));
    assert.equal(textOf(findNode(splitRefBox, el => el.tag === 'pre')), 'CODEX ONLY FILE');
    assert.match(textOf(findNode(splitRefBox, el => el.classList.contains('file-open-foot'))), /\/home\/\.codex\/skills\/split-companion\/reference\.md/);
    assert.ok(findNode(splitRefBox, el => el.classList.contains('details-path-show')), 'companion file footer keeps Show in folder');
  } finally {
    window.centralKnot.skillVersionFile = origVersion;
    window.centralKnot.skillFoundFile = origFound;
    Object.assign(state, { page: prevPage, libraryView: prevView, item: prevItem });
  }
});

test('a pinned own-copy mark on a matching Library skill reads that tool’s folder with its root, names its copy in the head, and survives redraws and secondary tabs; differing copy, agent and server work too', async () => {
  const { rowOf } = await import('../src/matrix.ts');
  const origFound = window.centralKnot.skillFoundFile;
  const origAgent = window.centralKnot.agentFile;
  const origServer = window.centralKnot.serverEntry;
  const calls: { skill: [string, string | undefined, string | undefined, string | undefined][]; agent: string[]; server: string[] } = { skill: [], agent: [], server: [] };
  window.centralKnot.skillFoundFile = async (key: string, tool?: string, root?: string, file = 'SKILL.md') => {
    calls.skill.push([key, tool, root, file]);
    return {
      files: ['SKILL.md', 'references/guide.md'],
      directory: `/home/.pi/agent/skills/${key}`,
      text: file === 'references/guide.md' ? `Pi guide for ${key}` : `Pi SKILL.md for ${key} (${root})`,
    };
  };
  window.centralKnot.agentFile = async (_home: string, key: string, tool?: string) => {
    calls.agent.push(`${key}:${tool}`);
    return { files: ['SKILL.md'], directory: `/home/.pi/agent/skills/${key}`, text: `Pi agent ${key}` };
  };
  window.centralKnot.serverEntry = async (_home: string, key: string, tool?: string) => {
    calls.server.push(`${key}:${tool}`);
    return { files: ['settings.json'], directory: '/home/.pi/agent', holder: 'mcpServers', text: `{"pi":"${key}"}` };
  };

  try {
    const base = homeAt('/tmp/filepanel-own-copy');
    const allTools: HarnessId[] = ['claude-cli', 'codex-cli', 'pi-cli'];
    const makeOwnHome = (piHash: string): HomeView => ({
      ...base,
      sync: { ...base.sync, managed: allTools, present: allTools },
      snapshots: [
        {
          harness: 'pi-cli',
          skills: [
            { folder: 'a11y-check', directory: '/home/.pi/agent/skills/a11y-check', realDirectory: '/home/.pi/agent/skills/a11y-check', rootLabel: '~/.pi/agent/skills' },
            { folder: 'a11y-check', directory: '/home/.pi/other/skills/a11y-check', realDirectory: '/home/.pi/other/skills/a11y-check', rootLabel: '~/.pi/other/skills' },
          ],
        },
      ],
      skills: {
        ...base.skills,
        tools: allTools,
        items: [{
          key: 'a11y-check', name: 'a11y-check', on: false,
          copies: { 'pi-cli': 'own-copy' },
          paths: { 'pi-cli': '/home/.pi/agent/skills/a11y-check' },
          hashes: { 'pi-cli': piHash },
          folderHashes: { '/home/.pi/agent/skills/a11y-check': piHash, '/home/.pi/other/skills/a11y-check': 'h-other' },
          except: [],
        }],
        library: { 'a11y-check': { key: 'a11y-check', name: 'a11y-check', on: false, hash: 'h-same', ...stored } },
      },
      agents: {
        ...base.agents,
        tools: allTools,
        items: [{ key: 'own-agent', name: 'own-agent', on: false, copies: { 'pi-cli': { hash: 'a-same', directory: '/home/.pi/agent/skills/own-agent/SKILL.md' } }, except: [] }],
        library: { 'own-agent': { key: 'own-agent', name: 'own-agent', on: false, hash: 'a-same', ...stored } },
      },
      mcp: {
        ...base.mcp,
        tools: allTools,
        items: [{ key: 'own-mcp', name: 'own-mcp', on: false, copies: { 'pi-cli': { hash: 'm-same', directory: '/home/.pi/agent/settings.json' } }, except: [] }],
        library: { 'own-mcp': { key: 'own-mcp', name: 'own-mcp', on: false, hash: 'm-same', ...stored } },
      },
    } as unknown as HomeView);

    // 1. Equal bytes (piHash === stored hash 'h-same'): mark resolves Pi's exact root, reads Pi's folder, names Pi's copy in head (not "current version"), survives keepOpenFile redraw and secondary tab switch.
    state.home = makeOwnHome('h-same');
    const tablePlace: { view: { openFile?: import('../src/filepanel.ts').OpenFile } } = { view: {} };
    const skillTarget = rowOf('skills', 'a11y-check')!;
    const mark = fileButton(tablePlace, skillTarget, 'own-pi-cli', 'pi-cli') as unknown as FakeNode | null;
    assert.ok(mark, 'own-copy mark renders even when Pi’s copy matches stored hash');
    assert.equal(mark!.attrs.title, 'Open Pi’s own copy of a11y-check');
    assert.equal(mark!.attrs['aria-label'], 'Open Pi’s own copy of a11y-check');
    mark!.click();
    await new Promise(resolve => setTimeout(resolve));
    assert.deepEqual(calls.skill, [['a11y-check', 'pi-cli', '~/.pi/agent/skills', 'SKILL.md']]);

    // Redraw reconciliation keeps the equal-bytes pinned copy open (no discard).
    assert.ok(keepOpenFile(tablePlace, [skillTarget]), 'keepOpenFile preserves equal-bytes pinned copy across redraw');
    assert.ok(tablePlace.view.openFile, 'openFile stays populated after keepOpenFile');
    const panel1 = filePanel(tablePlace, skillTarget, tablePlace.view.openFile!, false) as unknown as FakeNode;
    assert.deepEqual(allOf(panel1, el => el.classList.contains('file-open-now')).map(textOf), ['Pi’s copy (~/.pi/agent/skills)']);
    assert.equal(textOf(findNode(panel1, el => el.tag === 'pre')), 'Pi SKILL.md for a11y-check (~/.pi/agent/skills)');
    assert.match(textOf(findNode(panel1, el => el.classList.contains('file-open-foot'))), /\/home\/\.pi\/agent\/skills\/a11y-check\/SKILL\.md/);
    assert.equal(findNode(panel1, el => el.tag === 'select'), undefined, 'pinned copy suppresses chooser');

    // Secondary file tab switch preserves Pi's exact rootLabel and reads Pi's folder.
    const tabs = allOf(panel1, el => el.classList.contains('file-tab'));
    assert.deepEqual(tabs.map(textOf), ['SKILL.md', 'references/guide.md']);
    tabs[1]!.click();
    await new Promise(resolve => setTimeout(resolve));
    assert.deepEqual(calls.skill.at(-1), ['a11y-check', 'pi-cli', '~/.pi/agent/skills', 'references/guide.md']);
    const panel2 = filePanel(tablePlace, skillTarget, tablePlace.view.openFile!, false) as unknown as FakeNode;
    assert.equal(textOf(findNode(panel2, el => el.tag === 'pre')), 'Pi guide for a11y-check');
    assert.match(textOf(findNode(panel2, el => el.classList.contains('file-open-foot'))), /\/home\/\.pi\/agent\/skills\/a11y-check\/references\/guide\.md/);

    // 2. Differing bytes: still reads Pi's folder with Pi's copy in head, suppresses duplicate inner .content-owner while keeping <pre> aria-label.
    const diffHome = makeOwnHome('h-diff');
    (diffHome.skills.items[0] as unknown as { copies: Record<string, unknown> }).copies = { 'pi-cli': { hash: 'h-diff', directory: '/home/.pi/agent/skills/a11y-check' } };
    state.home = diffHome;
    tablePlace.view.openFile = undefined;
    const diffTarget = rowOf('skills', 'a11y-check')!;
    const diffMark = fileButton(tablePlace, diffTarget, 'own-pi-cli', 'pi-cli') as unknown as FakeNode;
    diffMark.click();
    await new Promise(resolve => setTimeout(resolve));
    const diffPanel = filePanel(tablePlace, diffTarget, tablePlace.view.openFile!, false) as unknown as FakeNode;
    assert.deepEqual(allOf(diffPanel, el => el.classList.contains('file-open-now')).map(textOf), ['Pi’s copy (~/.pi/agent/skills)']);
    assert.equal(findNode(diffPanel, el => el.classList.contains('content-owner')), undefined, 'pinned differing single-block reader drops duplicate inner owner caption');
    const diffPre = findNode(diffPanel, el => el.tag === 'pre')!;
    assert.equal(textOf(diffPre), 'Pi SKILL.md for a11y-check (~/.pi/agent/skills)');
    assert.equal(diffPre.attrs['aria-label'], 'a11y-check SKILL.md, Pi’s copy (~/.pi/agent/skills)', 'code block keeps accessible owner label');

    // 3. Agent and MCP server own copies read through agentFile / serverEntry and show Pi's copy in head.
    tablePlace.view.openFile = undefined;
    const agentTarget = rowOf('agents', 'own-agent')!;
    (fileButton(tablePlace, agentTarget, 'own-pi-cli', 'pi-cli') as unknown as FakeNode).click();
    await new Promise(resolve => setTimeout(resolve));
    const agentPanel = filePanel(tablePlace, agentTarget, tablePlace.view.openFile!, false) as unknown as FakeNode;
    assert.deepEqual([calls.agent, allOf(agentPanel, el => el.classList.contains('file-open-now')).map(textOf), textOf(findNode(agentPanel, el => el.tag === 'pre'))],
      [['own-agent:pi-cli'], ['Pi’s copy'], 'Pi agent own-agent']);

    tablePlace.view.openFile = undefined;
    const mcpTarget = rowOf('mcp', 'own-mcp')!;
    (fileButton(tablePlace, mcpTarget, 'own-pi-cli', 'pi-cli') as unknown as FakeNode).click();
    await new Promise(resolve => setTimeout(resolve));
    const mcpPanel = filePanel(tablePlace, mcpTarget, tablePlace.view.openFile!, false) as unknown as FakeNode;
    assert.deepEqual([calls.server, allOf(mcpPanel, el => el.classList.contains('file-open-now')).map(textOf), textOf(findNode(mcpPanel, el => el.tag === 'pre'))],
      [['own-mcp:pi-cli'], ['Pi’s copy'], '{"pi":"own-mcp"}']);
  } finally {
    window.centralKnot.skillFoundFile = origFound;
    window.centralKnot.agentFile = origAgent;
    window.centralKnot.serverEntry = origServer;
  }
});
