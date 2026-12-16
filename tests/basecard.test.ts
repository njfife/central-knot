// Base instructions card (basecard.ts): shared symlinked files counted by distinct readers, older and missing copies left
// unfolded beside matching tools, and an opened matching fold staying open across a redraw.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HarnessId, InstructionFile } from '../src/types.ts';
import { findById, findNode, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
const shownFiles: string[] = [];
const apiHooks: Record<string, (...args: unknown[]) => unknown> = {
  showFile: (path: unknown) => { shownFiles.push(String(path)); },
};
const dom = installDom(new Proxy(apiHooks, { get: (target, prop) => target[prop as string] }), { userAgent: 'Macintosh', byId: id => findById(rendered, id) ?? null });

const { closeResult, forgetHarnessInsUi, keepingFocus, loadBaseVersion, loadHome, loadInstructionVersion, ownEdited, readAgain, setRenderer, setSync, showPage, startBaseFromFile, state: app } = await import('../src/app.ts');
const { baseCard } = await import('../src/basecard.ts');
const { withBase } = await import('../src/basetext.ts');
const { scrollIntoBox } = await import('../src/dom.ts');
const { harnessesPage, goHarness } = await import('../src/harnesspage.ts');
const { instructionsPage } = await import('../src/instructionspage.ts');
const { syncHarnessPlace } = await import('../src/places.ts');

const FILE_NAMES: Record<HarnessId, string> = {
  'claude-cli': '/home/.claude/CLAUDE.md',
  'copilot-cli': '/home/.copilot/copilot-instructions.md',
  'codex-cli': '/home/.codex/AGENTS.md',
  'pi-cli': '/home/.pi/agent/AGENTS.md',
  'opencode-cli': '/home/.config/opencode/AGENTS.md',
  'antigravity-cli': '/home/.gemini/config/AGENTS.md',
};

const findAll = (node: unknown, match: (el: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => {
  if (!node || typeof node !== 'object') return out;
  const el = node as FakeNode;
  if (el.tag && match(el)) out.push(el);
  for (const child of el.children ?? []) findAll(child, match, out);
  return out;
};

const makeFile = (tool: HarnessId, state: 'same' | 'edited' | 'older' | 'missing', extra: Partial<InstructionFile> = {}): InstructionFile => ({
  tool,
  path: FILE_NAMES[tool],
  exists: state !== 'missing' || extra.exists === true,
  text: state === 'missing' ? '' : 'Own line.\n',
  hash: `h-${tool}`,
  readers: tool,
  notes: [],
  nextStep: 'Start a new session.',
  versions: [],
  sameFile: [],
  base: { chosen: true, state, own: state === 'missing' ? '' : 'Own line.\n', copy: state === 'missing' ? undefined : '- Shared.\n', leftPlain: false },
  ...extra,
});

function setupBase(files: InstructionFile[]) {
  app.home = { home: '/home', mode: 'actual', sync: { access: { allowed: true }, gate: { state: 'ready' } } } as never;
  app.page = 'instructions';
  app.baseEdit = undefined;
  app.instructionEdit = undefined;
  app.draftPick = undefined;
  app.drafting = undefined;
  app.instructions = { state: 'ready', data: files, gen: 1 };
  app.base = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h', tools: files.map(f => f.tool), versions: [], drafters: [] };
}

test('all-matching chosen files flatten to a plain line counting distinct readers and keep exclusions, while mixed states keep the fold with symlink deduplication', () => {
  const sharedFiles = [
    makeFile('claude-cli', 'same', { sameFile: ['codex-cli'] }),
    makeFile('copilot-cli', 'same'),
    makeFile('codex-cli', 'same', { sameFile: ['claude-cli'], path: FILE_NAMES['claude-cli'] }),
    makeFile('pi-cli', 'same'),
    makeFile('opencode-cli', 'same'),
    makeFile('antigravity-cli', 'same'),
  ];
  setupBase(sharedFiles);
  rendered = baseCard(sharedFiles) as unknown as FakeNode;
  const line = findById(rendered, 'base-matching')!;
  assert.equal(line.tag, 'p');
  assert.equal(textOf(line), '6 tools match the base');
  assert.equal(findById(rendered, 'base-matching-toggle'), undefined);
  assert.equal(findAll(rendered, el => el.className.split(/\s+/).includes('base-tool')).length, 0);
  assert.equal(textOf(findNode(rendered, el => el.className.split(/\s+/).includes('ins-missing'))), 'In 6 tools');

  // Exclusions stay shown when every chosen file matches.
  const withExcluded = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'same'),
    makeFile('pi-cli', 'same', { base: { chosen: false, state: 'same', own: 'Own.\n', copy: undefined, leftPlain: false } }),
  ];
  setupBase(withExcluded);
  rendered = baseCard(withExcluded) as unknown as FakeNode;
  assert.equal(findById(rendered, 'base-matching')?.tag, 'p');
  assert.equal(textOf(findById(rendered, 'base-matching')), '2 tools match the base');
  assert.match(textOf(rendered), /Not added to Pi\./);

  // Mixed state with shared symlinked matching files keeps the fold and deduplicates symlinked readers to one row.
  const mixedShared = [
    makeFile('claude-cli', 'same', { sameFile: ['codex-cli'] }),
    makeFile('codex-cli', 'same', { sameFile: ['claude-cli'], path: FILE_NAMES['claude-cli'] }),
    makeFile('copilot-cli', 'older'),
  ];
  setupBase(mixedShared);
  rendered = baseCard(mixedShared) as unknown as FakeNode;
  const fold = findById(rendered, 'base-matching')!;
  assert.equal(fold.tag, 'details');
  assert.equal('open' in fold.attrs, false);
  assert.equal(textOf(findNode(fold, el => el.tag === 'summary')), '2 tools match the base');
  assert.equal(findAll(fold, el => el.className.split(/\s+/).includes('base-tool')).length, 1);
});

test('older and missing copies stay unfolded while matching tools fold', () => {
  const files = [
    makeFile('claude-cli', 'same'),
    makeFile('copilot-cli', 'older'),
    makeFile('codex-cli', 'missing', { exists: false }),
    makeFile('pi-cli', 'missing', { exists: true }),
  ];
  setupBase(files);
  rendered = baseCard(files) as unknown as FakeNode;

  const fold = findById(rendered, 'base-matching')!;
  assert.equal(textOf(findNode(fold, el => el.tag === 'summary')), '1 tool matches the base');
  assert.equal(findAll(fold, el => el.className.split(/\s+/).includes('base-tool')).length, 1);
  const outsideText = textOf(rendered).replace(textOf(fold), '');
  assert.match(outsideText, /Has an older version/);
  assert.match(outsideText, /No file yet/);
  assert.match(outsideText, /Shared text missing/);
});

test('a matching fold opened by the user in a mixed state stays open through a redraw', () => {
  const files = [makeFile('claude-cli', 'same'), makeFile('copilot-cli', 'older')];
  setupBase(files);
  rendered = baseCard(files) as unknown as FakeNode;
  const first = findById(rendered, 'base-matching') as FakeNode & { ontoggle: (event: { currentTarget: { open: boolean } }) => void };
  assert.equal('open' in first.attrs, false);

  first.ontoggle({ currentTarget: { open: true } });
  rendered = baseCard(files) as unknown as FakeNode;
  const reopened = findById(rendered, 'base-matching') as FakeNode & { ontoggle: (event: { currentTarget: { open: boolean } }) => void };
  assert.equal('open' in reopened.attrs, true);

  reopened.ontoggle({ currentTarget: { open: false } });
  rendered = baseCard(files) as unknown as FakeNode;
  assert.equal('open' in findById(rendered, 'base-matching')!.attrs, false);
});

test('Instructions leads with a shared editor, keeps tool files reachable, and keeps a dirty base editor in place', () => {
  const files = [
    makeFile('claude-cli', 'same', {
      parts: [{ path: '/home/.claude/notes/style.md', from: 'imported by CLAUDE.md, line 1', text: 'Be brief.\n' }],
      ownHooks: [{ declaredIn: '/home/.claude/settings.json', event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } }],
      versions: [{ id: 'v1', at: '2026-11-26T10:00:00.000Z', firstLine: '# Old', lines: 3, differs: 1 }],
    }),
    makeFile('codex-cli', 'same'),
  ];
  setupBase(files);
  rendered = instructionsPage() as unknown as FakeNode;
  const navBar = findNode(rendered, el => el.classList.contains('ins-nav-bar'))!;
  const scroll = findById(rendered, 'instructions-scroll')!;
  const pageKids = (rendered.children as FakeNode[]).filter(el => el && typeof el === 'object');
  assert.ok(navBar && pageKids.indexOf(navBar) >= 0 && pageKids.indexOf(navBar) < pageKids.indexOf(scroll), '.ins-nav-bar sits just above #instructions-scroll');
  const children = scroll.children as FakeNode[];
  const aboutIdx = children.findIndex(el => el.className.includes('ins-about-line'));
  const toolsIdx = children.findIndex(el => el.className.includes('ins-tool-cards'));
  const baseIdx = children.findIndex(el => el.attrs?.id === 'base-card');
  assert.ok(baseIdx === 0 && aboutIdx > baseIdx && toolsIdx > aboutIdx, `expected shared editor, about, tools`);
  assert.ok(findById(children[aboutIdx], 'ins-about'), 'How these files are read stays inside #instructions-scroll');
  const goBase = findById(navBar, 'ins-go-base')!;
  assert.ok(goBase && !scroll.contains(goBase), 'Base instructions jump control lives in persistent .ins-nav-bar above scroller');
  assert.equal(textOf(goBase), 'Selected tools');
  // Inside a tool card while the head fold is shut: no .session-strip in body, and order stays own text (.ins-body) -> added files (.ins-parts) -> versions (.ins-versions).
  const claudeCard = findAll(rendered, el => el.attrs?.['aria-label'] === 'Claude Code instructions')[0]!;
  const inside = claudeCard.children as FakeNode[];
  const bodyIdx = inside.findIndex(el => el.className.includes('ins-body'));
  const partsIdx = inside.findIndex(el => el.className.includes('ins-parts'));
  const stripIdx = inside.findIndex(el => el.className.includes('session-strip'));
  const versionsIdx = inside.findIndex(el => el.className.includes('ins-versions'));
  assert.ok(findById(claudeCard, 'hooks-fold-claude-cli'), 'Claude Code head carries closed hooks fold');
  assert.ok(stripIdx === -1 && bodyIdx >= 0 && partsIdx > bodyIdx && versionsIdx > partsIdx, 'order inside tool card preserved with closed fold');

  // Dirty base editor stays mounted in place in #base-card: jump focuses #base-text and a redraw keeps the unsaved draft there.
  app.baseEdit = { text: '- Shared edited draft.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit' };
  rendered = instructionsPage() as unknown as FakeNode;
  const dirtyGo = findById(rendered, 'ins-go-base')!;
  dirtyGo.focus();
  dirtyGo.click();
  const dirtyArea = findById(rendered, 'base-text') as FakeNode & { value?: string };
  assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-text', 'jump focuses dirty base editor');
  assert.equal(dirtyArea.value, '- Shared edited draft.\n');
  rendered = instructionsPage() as unknown as FakeNode;
  const dirtyChildren = findById(rendered, 'instructions-scroll')!.children as FakeNode[];
  const dirtyBaseIdx = dirtyChildren.findIndex(el => el.attrs?.id === 'base-card');
  assert.ok(dirtyBaseIdx < dirtyChildren.findIndex(el => el.className.includes('ins-tool-cards')), 'dirty shared editor stays above tools');
  assert.equal((findById(dirtyChildren[dirtyBaseIdx], 'base-text') as FakeNode & { value?: string }).value, '- Shared edited draft.\n');
  app.baseEdit = undefined;
});

test('Base jump link carries actionable status and lands focus in locked, draft-panel, discard-confirm, and stale-save states', () => {
  const editedFiles = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { sameFile: ['pi-cli'], base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
    makeFile('pi-cli', 'edited', { sameFile: ['codex-cli'], path: FILE_NAMES['codex-cli'], base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
    makeFile('copilot-cli', 'older'),
  ];
  setupBase(editedFiles);
  rendered = instructionsPage() as unknown as FakeNode;
  const waitingLink = findById(rendered, 'ins-go-base')!;
  const waitingBadge = findNode(waitingLink, el => el.className.split(/\s+/).includes('ins-go-wait'));
  assert.ok(waitingBadge?.className.split(/\s+/).includes('base-pill-warn'), 'waiting count carries amber pill mark');
  assert.equal(textOf(waitingBadge), '1 edited copy · 1 file to update');
  assert.equal(textOf(waitingLink), 'Selected tools 1 edited copy · 1 file to update');

  const jumpFrom = () => {
    rendered = instructionsPage() as unknown as FakeNode;
    const link = findById(rendered, 'ins-go-base')!;
    link.focus();
    link.click();
    return (document.activeElement as unknown as FakeNode | null)?.attrs?.id ?? null;
  };

  // 1a. Home locked, empty base (all buttons disabled): falls back to #base-card itself (tabindex="-1").
  setupBase([makeFile('claude-cli', 'missing', { exists: false })]);
  app.home = { home: '/home', mode: 'actual', sync: { access: { allowed: false, reason: 'Preview only' }, gate: { state: 'ready' } } } as never;
  app.base!.text = '';
  assert.equal(jumpFrom(), 'base-card');
  assert.equal(findById(rendered, 'base-card')!.attrs.tabindex, '-1');

  // 1b. Home locked, existing base (#base-edit disabled): all-matching flattens so focus lands on #shown-base (tabindex="0"); mixed state lands on #base-matching-toggle.
  setupBase([makeFile('claude-cli', 'same')]);
  app.home = { home: '/home', mode: 'actual', sync: { access: { allowed: false, reason: 'Preview only' }, gate: { state: 'ready' } } } as never;
  assert.equal(jumpFrom(), 'shown-base');
  setupBase([makeFile('claude-cli', 'same'), makeFile('copilot-cli', 'older')]);
  app.home = { home: '/home', mode: 'actual', sync: { access: { allowed: false, reason: 'Preview only' }, gate: { state: 'ready' } } } as never;
  assert.equal(jumpFrom(), 'base-matching-toggle');

  // 2. Draft panel open (head actions hidden, empty base): lands on first enabled control in the draft panel.
  setupBase([makeFile('claude-cli', 'missing', { exists: false })]);
  app.base!.text = '';
  app.base!.drafters = ['claude-cli'];
  app.draftPick = { tool: 'claude-cli', model: '', prompt: 'Sort these instructions.' };
  assert.equal(jumpFrom(), 'base-draft-model');

  // 3. Review discard question (#base-save replaced by discard confirmation): lands on Keep, not Discard.
  setupBase([makeFile('claude-cli', 'same')]);
  app.baseEdit = { text: '- Changed.\n', hash: 'base-h', tools: ['claude-cli'], stage: 'review', confirmDiscard: true };
  assert.equal(jumpFrom(), 'base-review-keep');

  // 4. Stale draft review (#base-save disabled): lands on enabled #base-back.
  setupBase([makeFile('claude-cli', 'same')]);
  app.baseEdit = { text: '- Draft.\n', hash: 'base-h', readBase: 'older-hash', tools: ['claude-cli'], stage: 'review', source: { kind: 'draft', tool: 'claude-cli' } };
  assert.equal(jumpFrom(), 'base-back');
  assert.equal('disabled' in findById(rendered, 'base-save')!.attrs, true);
  app.baseEdit = undefined;
});

test('Base matching fold puts its chevron after the label without tone-faint, and edited-copy states one sentence with review details on button hover', () => {
  const files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
    makeFile('pi-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '   \n', leftPlain: false } }),
  ];
  setupBase(files);
  rendered = baseCard(files) as unknown as FakeNode;

  const summary = findById(rendered, 'base-matching-toggle')!;
  const last = summary.children[summary.children.length - 1] as FakeNode;
  assert.ok(last?.className?.includes('base-matching-chevron'), `chevron should come last in summary, got ${last?.className}`);
  assert.equal(last.className.includes('tone-faint'), false, 'matching fold chevron must not use tone-faint');

  const choices = findAll(rendered, el => el.className.split(/\s+/).includes('base-choice'));
  assert.equal(choices.length, 2);
  const codexExplains = findAll(choices[0], el => el.className.split(/\s+/).includes('base-explain'));
  assert.equal(codexExplains.length, 1, 'edited-copy explanation should be one concise paragraph');
  assert.equal(textOf(codexExplains[0]), 'Changed outside Central Knot, so AGENTS.md was left as it is.');
  assert.ok(findById(choices[0], 'base-diff-codex-cli'));
  const codexUse = findById(choices[0], 'base-usecopy-codex-cli')!;
  const codexRestore = findById(choices[0], 'base-restore-codex-cli')!;
  assert.equal(textOf(codexUse), 'Make Codex’s copy the base…');
  assert.equal(textOf(codexRestore), 'Replace Codex’s copy with the base…');
  assert.match(codexUse.attrs.title, /Shows the change first, keeps the replaced text under Earlier versions, and can be undone\./);
  assert.match(codexRestore.attrs.title, /Shows the change first, keeps the replaced text under Earlier versions, and can be undone\./);

  const piExplains = findAll(choices[1], el => el.className.split(/\s+/).includes('base-explain'));
  assert.equal(piExplains.length, 1);
  assert.equal(textOf(piExplains[0]), 'Changed outside Central Knot, so AGENTS.md was left as it is.');
  assert.equal(findById(choices[1], 'base-usecopy-pi-cli'), undefined);
  const piRestore = findById(choices[1], 'base-restore-pi-cli')!;
  assert.equal(textOf(piRestore), 'Replace Pi’s copy with the base…');
  assert.match(piRestore.attrs.title, /Shows the change first, keeps the replaced text under Earlier versions, and can be undone\./);
});

test('An empty base reads Shared instructions with its sentence behind a (?), and shows Start from file buttons with effect above the editor', () => {
  const own = (tool: HarnessId) => makeFile(tool, 'same', { base: { chosen: false, state: 'same', own: 'Own line.\n', copy: undefined, leftPlain: false } });
  const files = [own('claude-cli'), own('codex-cli')];
  setupBase(files);
  app.base!.text = '';
  rendered = baseCard(files) as unknown as FakeNode;
  assert.equal(textOf(findAll(rendered, el => el.className.includes('tool-title'))[0]), 'Shared instructions');
  assert.equal(textOf(findById(rendered, 'base-info-card')), 'One marked section per file. Local text stays in place.');
  assert.equal(findAll(rendered, el => el.className.includes('ins-readers')).length, 0, 'no standing sentence under the head');
  const starts = findAll(rendered, el => el.className.split(/\s+/).includes('base-starts'));
  assert.equal(starts.length, 1);
  assert.deepEqual(findAll(starts[0]!, el => el.tag === 'button').map(el => [el.attrs?.id, textOf(el)]), [
    ['base-from-claude-cli', 'Start from CLAUDE.md'],
    ['base-from-codex-cli', 'Start from AGENTS.md'],
  ]);
  assert.equal('hidden' in findById(starts[0]!, 'base-starts-dirty')!.attrs, true);
  const bar = findNode(rendered, el => el.classList.contains('base-starts-bar'))!;
  assert.match(textOf(bar), /Moves a file’s instructions into Shared instructions and shares them with chosen tools\. Review before saving\./);
});

test('scrollIntoBox scrolls only its enclosing .scroll box for start, center, and nearest', () => {
  const box = makeElement('div');
  box.className = 'scroll';
  box.rect = { top: 100, bottom: 500, height: 400 };
  const target = makeElement('div');
  box.append(target);

  box.scrollTop = 200;
  target.rect = { top: 450, bottom: 490, height: 40 };
  scrollIntoBox(target as unknown as Element, 'start');
  assert.equal(box.scrollTop, 538, 'start places element 12 px inside scroll box top');

  box.scrollTop = 200;
  target.rect = { top: 450, bottom: 490, height: 40 };
  scrollIntoBox(target as unknown as Element, 'center');
  assert.equal(box.scrollTop, 370, 'center aligns element midpoint with scroll box midpoint');

  box.scrollTop = 200;
  target.rect = { top: 150, bottom: 250, height: 100 };
  scrollIntoBox(target as unknown as Element, 'nearest');
  assert.equal(box.scrollTop, 200, 'nearest does not move an element already in sight');

  target.rect = { top: 40, bottom: 80, height: 40 };
  scrollIntoBox(target as unknown as Element, 'nearest');
  assert.equal(box.scrollTop, 128, 'nearest scrolls up just enough when above view');

  box.scrollTop = 200;
  target.rect = { top: 520, bottom: 560, height: 40 };
  scrollIntoBox(target as unknown as Element, 'nearest');
  assert.equal(box.scrollTop, 272, 'nearest scrolls down just enough when below view');

  // Ordinary nearest (topClear = 0) does not move an element sitting at view.top + 4.
  box.scrollTop = 200;
  target.rect = { top: 104, bottom: 140, height: 36 };
  scrollIntoBox(target as unknown as Element, 'nearest', 12);
  assert.equal(box.scrollTop, 200, 'ordinary nearest with topClear = 0 keeps elements near top edge still');

  // Sticky-head clearance: target tucked behind a sticky bar (topClear = 56, pad = 8) scrolls visibly below view.top + 64.
  box.scrollTop = 200;
  target.rect = { top: 120, bottom: 148, height: 28 };
  scrollIntoBox(target as unknown as Element, 'nearest', 8, 56);
  assert.equal(box.scrollTop, 156, 'nearest with topClear scrolls an element hidden under a sticky bar down below view.top + topClear + pad');
});

test('Instructions top jump strip scrolls to tool heads and focuses their heading, and Show in folder gates on readable parts', () => {
  shownFiles.length = 0;
  const files = [
    makeFile('claude-cli', 'same', {
      parts: [
        { path: '/home/.claude/notes/style.md', from: 'imported by CLAUDE.md, line 1', text: 'Be brief.\n' },
        { path: '/home/.claude/notes/gone.md', from: 'imported by CLAUDE.md, line 2', problem: 'missing' },
        { path: '/home/.claude/notes/huge.md', from: 'imported by CLAUDE.md, line 3', notShown: '300 KB, so not shown here' },
      ],
    }),
    makeFile('codex-cli', 'same'),
    makeFile('opencode-cli', 'same', {
      parts: [
        { path: 'docs/*.md', from: 'named in opencode.json', notShown: 'a relative path' },
        { path: 'https://example.com/rules.md', from: 'named in opencode.json', notShown: 'a web address' },
      ],
    }),
  ];
  setupBase(files);
  // Read-only home: Edit buttons are disabled, so jump must still focus the tool heading.
  app.home = { home: '/home', mode: 'actual', sync: { access: { allowed: false, reason: 'Preview only' }, gate: { state: 'ready' } } } as never;
  rendered = instructionsPage() as unknown as FakeNode;
  const navBar = findNode(rendered, el => el.classList.contains('ins-nav-bar'))!;
  const scroll = findById(rendered, 'instructions-scroll')!;
  const aboutLine = (scroll.children as FakeNode[])[1]!;
  assert.equal((aboutLine.children[0] as FakeNode).attrs.id, 'ins-about', '#ins-about remains first child of .ins-about-line inside #instructions-scroll');
  const jumpStrip = findNode(navBar, el => el.classList.contains('ins-jump-strip'));
  assert.ok(jumpStrip && !scroll.contains(jumpStrip), 'compact .ins-jump-strip sits in persistent .ins-nav-bar above #instructions-scroll');
  assert.deepEqual(findAll(jumpStrip, el => el.tag === 'button').map(el => [el.attrs.id, textOf(el)]), [
    ['ins-jump-claude-cli', 'Claude Code'],
    ['ins-jump-codex-cli', 'Codex'],
    ['ins-jump-opencode-cli', 'OpenCode'],
  ]);
  assert.equal(textOf(findById(navBar, 'ins-go-base')), 'Selected tools');

  // Clicking #ins-jump-codex-cli scrolls #ins-head-codex-cli via scrollIntoBox and focuses its heading (id + tabindex="-1").
  scroll.rect = { top: 50, bottom: 550, height: 500 };
  scroll.scrollTop = 0;
  const codexHead = findById(rendered, 'ins-head-codex-cli')!;
  assert.equal('tabindex' in codexHead.attrs, false, 'outer header carries no unused tabindex');
  codexHead.rect = { top: 420, bottom: 460, height: 40 };
  findById(rendered, 'ins-jump-codex-cli')!.click();
  assert.equal(scroll.scrollTop, 358, 'scrollIntoBox aligns #ins-head-codex-cli 12px inside scroll box top');
  const codexHeading = findById(rendered, 'ins-title-codex-cli')!;
  assert.equal(codexHeading.tag, 'h2');
  assert.equal(codexHeading.attrs.tabindex, '-1');
  assert.equal(document.activeElement as unknown as FakeNode, codexHeading, 'jump focuses tool heading even when Edit is disabled');

  // A window-focus redraw through keepingFocus preserves focus on the newly rendered heading by its stable id.
  keepingFocus(() => {
    (document as unknown as { activeElement: unknown }).activeElement = document.body;
    rendered = instructionsPage() as unknown as FakeNode;
  });
  const redrawnHeading = findById(rendered, 'ins-title-codex-cli')!;
  assert.notEqual(redrawnHeading, codexHeading, 'redraw builds a new heading element');
  assert.equal(document.activeElement as unknown as FakeNode, redrawnHeading, 'keepingFocus restores focus to the redrawn tool heading');

  // Show in folder appears grouped with Show/Hide strictly when 'text' in part (never on missing, huge, relative/glob, or URL),
  // and keeps a stable id so returning from the file manager preserves focus across a redraw.
  const partAt = (path: string) => findNode(rendered, el => el.classList.contains('ins-part') && el.attrs['data-path'] === path)!;
  const readablePart = partAt('/home/.claude/notes/style.md');
  const actions = findNode(readablePart, el => el.classList.contains('ins-part-actions'));
  assert.ok(actions, 'Show/Hide and Show in folder stay grouped in .ins-part-actions');
  const showFolderBtn = findNode(actions, el => el.classList.contains('details-path-show'))!;
  assert.equal(textOf(showFolderBtn), 'Show in folder');
  assert.match(showFolderBtn.id, /^ins-part-claude-cli-\d+-folder$/, 'Show in folder gets a stable part-based id');
  showFolderBtn.focus();
  showFolderBtn.click();
  assert.deepEqual(shownFiles, ['/home/.claude/notes/style.md']);
  const folderId = showFolderBtn.id;
  keepingFocus(() => {
    (document as unknown as { activeElement: unknown }).activeElement = document.body;
    rendered = instructionsPage() as unknown as FakeNode;
  });
  const redrawnFolderBtn = findById(rendered, folderId)!;
  assert.notEqual(redrawnFolderBtn, showFolderBtn);
  assert.equal(document.activeElement as unknown as FakeNode, redrawnFolderBtn, 'keepingFocus restores focus to Show in folder after a redraw');

  for (const blocked of ['/home/.claude/notes/gone.md', '/home/.claude/notes/huge.md', 'docs/*.md', 'https://example.com/rules.md']) {
    assert.equal(findNode(partAt(blocked), el => el.classList.contains('details-path-show')), undefined, `no Show in folder for ${blocked}`);
  }
});

test('OpenCode extensions render declaring config provenance without a trailing comma on .session-name, while Claude hooks and Pi keep theirs', async () => {
  const { hooksPage } = await import('../src/hookspage.ts');
  const openCodeConfig = '/home/.config/opencode/opencode.jsonc';
  const piSettings = '/home/.pi/agent/settings.json';
  const claudeSettings = '/home/.claude/settings.json';
  setupBase([
    makeFile('claude-cli', 'same', {
      ownHooks: [{ declaredIn: claudeSettings, event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } }],
    }),
    makeFile('pi-cli', 'same', { extensions: ['npm:@example/pi-tools@1.0.0'], extensionsSettings: piSettings }),
    makeFile('opencode-cli', 'same', { extensions: ['opencode-context'], extensionsSettings: openCodeConfig }),
  ]);
  rendered = hooksPage() as unknown as FakeNode;

  const openCodeStrip = findById(rendered, 'session-opencode-cli')!;
  const openCodeName = findNode(openCodeStrip, el => el.classList.contains('session-name'))!;
  const openCodeIn = findNode(openCodeStrip, el => el.classList.contains('session-in'))!;
  const openCodePath = findNode(openCodeIn, el => el.classList.contains('path-text'))!;
  const openCodeSource = findNode(openCodeStrip, el => 'data-hook-source' in el.attrs)!;
  assert.equal(textOf(openCodeName), 'opencode-context', 'OpenCode extension name has no trailing comma');
  assert.equal(textOf(openCodeIn), 'Plugins listed in ~/.config/opencode/opencode.jsonc');
  assert.equal(openCodePath.attrs.title, openCodeConfig);
  assert.equal(textOf(openCodeSource), 'View entry');
  assert.equal(findNode(openCodeStrip, el => el.classList.contains('details-path-show')), undefined, 'Show in folder sits inside View entry panel, not bare on the row');

  // Also works for .json config path.
  const openCodeJson = '/home/.config/opencode/opencode.json';
  setupBase([makeFile('opencode-cli', 'same', { extensions: ['opencode-wakatime'], extensionsSettings: openCodeJson })]);
  const jsonPage = hooksPage() as unknown as FakeNode;
  const jsonStrip = findById(jsonPage, 'session-opencode-cli')!;
  assert.equal(findNode(jsonStrip, el => el.classList.contains('path-text'))!.attrs.title, openCodeJson);
  assert.equal(textOf(findNode(jsonStrip, el => 'data-hook-source' in el.attrs)!), 'View entry');

  const claudeStrip = findById(rendered, 'session-claude-cli')!;
  assert.equal(textOf(findNode(claudeStrip, el => el.classList.contains('session-name'))), 'yours,');
  assert.equal(textOf(findNode(claudeStrip, el => el.classList.contains('session-in'))), 'in ~/.claude/settings.json');
  assert.equal(findNode(findNode(claudeStrip, el => el.classList.contains('session-head')), el => el.classList.contains('details-path-show')), undefined, 'Claude hooks keep no config Show in folder link');

  const piStrip = findById(rendered, 'session-pi-cli')!;
  assert.equal(textOf(findNode(piStrip, el => el.classList.contains('session-name'))), 'npm:@example/pi-tools@1.0.0');
  assert.equal(textOf(findNode(piStrip, el => el.classList.contains('session-in'))), 'Packages listed in ~/.pi/agent/settings.json');
  assert.equal(textOf(findNode(piStrip, el => 'data-hook-source' in el.attrs)!), 'View entry');
});

test('Instruction cards replace Hooks ↓ with a closed head fold that opens #session-<tool> directly after the head', async () => {
  const claudeFile = makeFile('claude-cli', 'same', {
    ownHooks: [{ declaredIn: '/home/.claude/settings.json', event: 'SessionStart', at: 0, launch: { shell: 'echo hi' } }],
  });
  const copilotPromptOnly = makeFile('copilot-cli', 'same', {
    ownHooks: [{ declaredIn: '/home/.copilot/hooks.json', event: 'UserPromptSubmit', at: 0, launch: { prompt: 'ignored' } } as never],
  });
  const codexWarnOnly = makeFile('codex-cli', 'same', { ownHooksUnread: ['/home/.codex/hooks.json'] });
  const piFile = makeFile('pi-cli', 'same', { extensions: ['npm:@example/pi-tools@1.0.0'], extensionsSettings: '/home/.pi/agent/settings.json' });
  const openCodeFile = makeFile('opencode-cli', 'same', { extensions: ['opencode-context'], extensionsSettings: '/home/.config/opencode/opencode.jsonc' });
  setupBase([claudeFile, copilotPromptOnly, codexWarnOnly, piFile, openCodeFile]);
  rendered = instructionsPage() as unknown as FakeNode;

  assert.equal(findById(rendered, 'ins-hooks-claude-cli'), undefined, 'Hooks ↓ jump is removed');
  assert.equal(textOf(findById(rendered, 'hooks-fold-claude-cli')), 'Show', 'Claude card carries a closed hooks fold');
  assert.equal(findById(rendered, 'hooks-fold-copilot-cli'), undefined, 'Copilot prompt-only card omits fold');
  assert.equal(textOf(findById(rendered, 'hooks-fold-codex-cli')), 'Show', 'unread hooks card carries fold');
  assert.equal(textOf(findById(rendered, 'hooks-fold-pi-cli')), 'Show', 'Pi packages card carries fold');
  assert.equal(textOf(findById(rendered, 'hooks-fold-opencode-cli')), 'Show', 'OpenCode plugins card carries fold');
  assert.equal(findById(rendered, 'session-claude-cli'), undefined, 'rows stay hidden while fold is closed');

  const { setRenderer } = await import('../src/app.ts');
  setRenderer(() => { rendered = instructionsPage() as unknown as FakeNode; });
  try {
    findById(rendered, 'hooks-fold-claude-cli')!.click();
    const card = findNode(rendered, el => el.attrs['aria-label'] === 'Claude Code instructions')!;
    const headIdx = card.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).attrs?.id === 'ins-head-claude-cli');
    const stripIdx = card.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).attrs?.id === 'session-claude-cli');
    assert.ok(headIdx >= 0 && stripIdx === headIdx + 1, 'opening fold places #session-claude-cli directly after header.ins-head');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'hooks-fold-claude-cli', 'focus stays on fold toggle');
  } finally {
    setRenderer(() => {});
  }
});

function makeHarnessHome(managed: HarnessId[], leftOut: HarnessId[] = [], allowed = true) {
  const present = [...managed, ...leftOut];
  const lib = (tools: HarnessId[]) => ({ tools, items: [], notices: [], problems: [], unread: [], access: { allowed }, gate: { state: 'ready' }, library: {} });
  return {
    home: '/home', mode: 'actual', label: 'This computer', syncOn: true,
    snapshots: present.map(harness => ({ harness, root: `/home/.${harness}`, discovery: 'found', detection: 'Installed', probe: { version: '1.0.0', detail: '' }, skills: [], issues: [] })),
    sync: { present, managed, leftOut, writes: {}, caughtUp: [], arrived: [], access: allowed ? { allowed: true } : { allowed: false, reason: 'Preview only' }, gate: { state: 'ready' } },
    skills: lib(present), mcp: lib(present), agents: lib(present),
    pluginItems: [], pluginRecordsUnread: [], profiles: { profiles: [] }, otherApps: [],
  } as never;
}

const flush = async () => { for (let i = 0; i < 12; i++) await new Promise(done => setImmediate(done)); };
const dispatchEsc = () => {
  const event = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
  dom.dispatch('keydown', event);
  return event;
};

test('Harnesses Instructions tab opens edited-copy choice, symlink canonical reader, missing chosen base, and multi-file Update scope inline', async () => {
  const files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } }),
  ];
  setupBase(files);
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => { rendered = harnessesPage() as unknown as FakeNode; };
  setRenderer(draw);
  try {
    draw();
    const go = findById(rendered, 'ins-base-go-codex-cli')!;
    assert.equal(textOf(go), 'Choose what to do…');
    go.click();
    assert.equal(app.page, 'harnesses', 'Choose what to do… stays on Harnesses instead of jumping to Instructions');
    assert.equal(textOf(findById(rendered, 'ins-base-go-codex-cli')), 'Close', 'opener changes to Close while choice is open');
    assert.equal(findById(rendered, 'ins-base-go-codex-cli')!.attrs['aria-expanded'], 'true');
    assert.ok(findNode(rendered, el => el.classList.contains('base-strip') && !!findNode(el, inner => inner.classList.contains('base-choice'))), 'editedChoice renders inside .base-strip');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-diff-codex-cli', 'opening choice focuses See the difference');
    assert.ok(findById(rendered, 'base-usecopy-codex-cli'));
    assert.ok(findById(rendered, 'base-restore-codex-cli'));

    // Escape closes the choice panel and returns focus to Choose what to do…
    const esc = dispatchEsc();
    assert.equal(esc.defaultPrevented, true);
    assert.equal(findById(rendered, 'base-diff-codex-cli'), undefined);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-base-go-codex-cli');

    // Symlinked second reader (Codex sharing Claude Code's physical file) uses canonical first reader and writes one physical file.
    const symlinkFiles = [
      makeFile('claude-cli', 'edited', { sameFile: ['codex-cli'], base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Shared edited.\n', leftPlain: false } }),
      makeFile('codex-cli', 'edited', { sameFile: ['claude-cli'], path: FILE_NAMES['claude-cli'], base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Shared edited.\n', leftPlain: false } }),
    ];
    let lastApply: Record<string, unknown> | undefined;
    apiHooks.instructions = async () => symlinkFiles;
    apiHooks.instructionBase = async () => app.base;
    apiHooks.applyBase = async (req: unknown) => { lastApply = req as Record<string, unknown>; return { written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'x', afterHash: 'h2' }], left: [] }; };
    setupBase(symlinkFiles);
    app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
    Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions' });
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-diff-claude-cli', 'canonical first reader receives focus');
    findById(rendered, 'base-restore-claude-cli')!.click();
    await flush();
    assert.ok(findById(rendered, 'base-save'), 'inline review opens for symlinked second reader');
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.deepEqual(Object.keys((lastApply?.seen ?? {}) as Record<string, unknown>), ['claude-cli'], 'write set names only one physical file');
    assert.deepEqual(lastApply?.overwrite, ['claude-cli']);

    // Chosen missing base (both !exists and exists) renders strip with Update… / Update 2 files… and Show/Hide for what would be added.
    const behindFiles = [
      makeFile('claude-cli', 'older'),
      makeFile('codex-cli', 'missing', { exists: false }),
    ];
    setupBase(behindFiles);
    app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
    Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions' });
    draw();
    const strip = findNode(rendered, el => el.classList.contains('base-strip'))!;
    assert.ok(strip, 'missing chosen file still renders .base-strip on Harnesses');
    assert.equal(textOf(findById(strip, 'ins-base-go-codex-cli')), 'Update 2 files…', 'multi-file Update exposes scope before Save');
    const showMissing = findById(strip, 'ins-base-codex-cli')!;
    assert.equal(textOf(showMissing), 'Show', 'Show/Hide offered on missing chosen base when base text is loaded');
    showMissing.click();
    assert.equal(textOf(findNode(rendered, el => el.classList.contains('base-copy'))), '- Shared.', 'Show reveals the base text that would be added');
    findById(rendered, 'ins-base-codex-cli')!.click();
    assert.doesNotMatch(textOf(strip), /no file yet/i, 'missing file strip does not repeat head pill No file yet');

    // Shared review wording never says "on this card" or "on its card".
    const editedAndBehind = [
      makeFile('claude-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Hand edited.\n', leftPlain: false } }),
      makeFile('codex-cli', 'same'),
    ];
    setupBase(editedAndBehind);
    app.baseEdit = { text: '- Newer base.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'review' };
    const card = baseCard(editedAndBehind) as unknown as FakeNode;
    assert.doesNotMatch(textOf(card), /on this card|on its card/);
    assert.match(textOf(card), /Edited copy left as it is\./);
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.applyBase;
    app.baseEdit = undefined;
    setRenderer(() => {});
  }
});

test('Harnesses inline base review enforces locks, scopes save/undo, keeps conflict review, suppresses late outcomes over Plugins runs, and clears on move or left-out', async () => {
  const { putPageData } = await import('../src/pagedata.ts');
  const { market, resetMarket, turnPlugin } = await import('../src/pluginstate.ts');
  let files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } }),
  ];
  let baseView = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h1', tools: ['claude-cli', 'codex-cli'] as HarnessId[], versions: [], drafters: [] as HarnessId[] };
  let applyReply: () => Promise<unknown> = async () => ({
    written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'old', afterHash: 'h-new' }],
    left: [],
    undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h2', files: [] },
  });
  let undoReply: () => Promise<unknown> = async () => ({
    written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'new', afterHash: 'h-old' }],
    left: [],
  });
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => baseView;
  apiHooks.applyBase = () => applyReply();
  apiHooks.undoBase = () => undoReply();

  setupBase(files);
  app.base = baseView;
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => { rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode; };
  setRenderer(draw);
  try {
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    assert.equal(app.page, 'harnesses', 'Choose what to do… must stay on Harnesses before opening review');
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    assert.equal(app.page, 'harnesses');
    assert.equal(findById(rendered, 'base-card'), undefined);
    assert.ok(findById(rendered, 'base-head'));
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-save');

    // Double-Escape closes review to #base-usecopy-codex-cli, then closes choice to #ins-base-go-codex-cli.
    dispatchEsc();
    assert.equal(findById(rendered, 'base-save'), undefined);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-usecopy-codex-cli');
    dispatchEsc();
    assert.equal(findById(rendered, 'base-usecopy-codex-cli'), undefined);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-base-go-codex-cli');
    assert.equal(findById(rendered, 'ins-base-go-codex-cli')!.attrs['aria-expanded'], 'false');

    // Open review again and check read-only lock inside review.
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    app.home = makeHarnessHome(['claude-cli', 'codex-cli'], [], false);
    draw();
    assert.equal('disabled' in findById(rendered, 'base-save')!.attrs, true, 'read-only home locks inline #base-save');
    assert.match(findById(rendered, 'base-save')!.attrs.title ?? '', /Saving is off/);
    app.home = makeHarnessHome(['claude-cli', 'codex-cli'], [], true);
    draw();

    // Conflict refusal keeps review open with conflict warning and focus on #base-save; non-conflict stop keeps review usable.
    applyReply = async () => ({ stopped: 'CLAUDE.md changed since the review, so nothing was saved.', changed: true, written: [], left: [] });
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.ok(findById(rendered, 'base-save'), 'conflict keeps inline review open');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-save');
    assert.match(textOf(rendered), /CLAUDE\.md changed since the review/);
    applyReply = async () => ({ stopped: 'Could not write CLAUDE.md.', written: [], left: [] });
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.ok(findById(rendered, 'base-save'), 'non-conflict stop keeps inline review usable');

    // Successful save publishes outcome on Harnesses Codex tab with #outcome-undo-base, then Undo restores focus.
    applyReply = async () => {
      files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'same')];
      baseView = { ...baseView, text: '- Edited in Codex.\n', hash: 'base-h2' };
      return {
        written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'old', afterHash: 'h-new' }],
        left: [],
        undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h2', files: [] },
      };
    };
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.equal(app.outcome?.page, 'harnesses');
    assert.equal(app.outcome?.tool, 'codex-cli');
    assert.match(app.outcome?.text ?? '', /^Codex’s copy is now the base\. CLAUDE\.md updated\./, 'use-copy result names what was chosen first');
    assert.ok(findById(rendered, 'outcome-undo-base'), 'Undo band renders on Harnesses Instructions tab');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'outcome-undo-base');

    undoReply = async () => {
      files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } })];
      baseView = { ...baseView, text: '- Shared.\n', hash: 'base-h1' };
      return { written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'new', afterHash: 'h-old' }], left: [] };
    };
    findById(rendered, 'outcome-undo-base')!.click();
    await flush();
    assert.equal(app.said.text, 'The base instructions are back as they were, and so is CLAUDE.md.', 'Harnesses Undo omits Earlier versions when this tab’s file was not written');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-base-go-codex-cli', 'Undo returns focus to originating control');

    // Multi-file Update opens inline review directly without Each file heading and Cancel returns focus to #ins-base-go-codex-cli.
    files = [makeFile('claude-cli', 'older'), makeFile('codex-cli', 'missing', { exists: false })];
    app.instructions.data = files;
    draw();
    assert.equal(textOf(findById(rendered, 'ins-base-go-codex-cli')), 'Update 2 files…');
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    assert.equal(app.page, 'harnesses');
    assert.equal(textOf(findById(rendered, 'base-save')), 'Update 2 files');
    assert.doesNotMatch(textOf(findById(rendered, 'base-review-card')), /Each file/, 'Each file heading removed');
    assert.match(textOf(findById(rendered, 'base-review-card')), /Created, holding only the base instructions\./, 'created row omits repeated file name');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-save');
    findById(rendered, 'base-back')!.click();
    assert.equal(findById(rendered, 'base-save'), undefined);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-base-go-codex-cli');

    // Late completion after moving to Codex's Plugins tab must not publish outcome or clear the Plugins tab's run.
    resetMarket();
    app.harnessTab = 'plugins';
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': true, 'codex-cli': true },
      marketplaces: [{
        source: '/m1', name: 'team', kind: 'folder', sourceLabel: '/m1', origins: ['central-knot'], readAt: '2026-11-26T00:00:00.000Z',
        plugins: [{ name: 'alpha', description: 'Alpha.' }],
        states: { alpha: { 'codex-cli': { state: 'installed', version: '1.0.0', path: '/p' } } },
        switches: { alpha: { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'alpha', on: true, except: [] }, tools: { 'codex-cli': { wanted: true, has: 'whole', takes: true } } } },
      }],
    } as never);
    // A run with a problem line, which stays with its tab when the tab is left (a clean one goes: pluginstate.ts leaveRun).
    apiHooks.turnPlugin = async () => ({
      done: [{ source: '/m1', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off', report: { tool: 'codex-cli', outcome: 'failed', message: 'Still on in Codex. It stopped with exit code 9.', runs: [] } }],
      before: null, back: [],
    });
    turnPlugin(market.view!.marketplaces[0]!, 'alpha', 'keep-out', 'codex-cli');
    await flush();
    assert.ok(market.lastRun, 'Plugins tab has an active run');

    app.harnessTab = 'instructions';
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    let releaseSave!: (value: unknown) => void;
    applyReply = () => new Promise(resolve => { releaseSave = resolve; });
    findById(rendered, 'base-save')!.click();
    showPage('overview');
    app.page = 'harnesses';
    app.harness = 'codex-cli';
    app.harnessTab = 'plugins';
    releaseSave({ written: [], left: [], undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h2', files: [] } });
    await flush();
    assert.equal(app.outcome, undefined, 'late completion after navigation never publishes outcome');
    assert.ok(market.lastRun, 'late base save must not clear Plugins tab run');

    // Live repair when tool becomes left out without changing state.harness drops open stored review and choice, while preserving typed base draft.
    files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } })];
    app.instructions.data = files;
    goHarness('codex-cli', 'instructions');
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    assert.ok(app.baseEdit && findById(rendered, 'base-save'));
    app.home = makeHarnessHome(['claude-cli'], ['codex-cli']);
    syncHarnessPlace();
    assert.equal(app.baseEdit, undefined, 'leaving out tool drops untyped stored base proposal');
    app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
    goHarness('codex-cli', 'instructions');
    app.baseEdit = { text: '- Typed base draft.\n', hash: 'base-h1', tools: ['claude-cli', 'codex-cli'], stage: 'edit' };
    goHarness('claude-cli', 'instructions');
    assert.equal(app.baseEdit?.text, '- Typed base draft.\n', 'switching tools preserves typed base draft');

    // Escape on Instructions base review with discard confirmation open answers Keep first, then closes review on second Escape.
    app.page = 'instructions';
    app.baseEdit = { text: '- Typed base draft.\n', hash: 'base-h1', tools: ['claude-cli', 'codex-cli'], stage: 'review', confirmDiscard: true };
    draw();
    dispatchEsc();
    assert.equal(app.baseEdit?.confirmDiscard, false, 'first Escape dismisses confirm as Keep');
    assert.equal(app.baseEdit?.stage, 'review', 'review stays open after confirm Escape');
    dispatchEsc();
    assert.equal(app.baseEdit?.stage, 'edit', 'second Escape leaves review back to editing');

    // Blocking draft in another tool's file shows the compact blocking-draft bar with Continue editing link on Harnesses.
    app.baseEdit = undefined;
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Unsaved.\n', hash: 'h-claude-cli', stage: 'edit' };
    goHarness('codex-cli', 'instructions');
    draw();
    assert.ok(findById(rendered, 'ins-blocking-draft'), 'blocking draft bar renders above the locked card');
    assert.equal(textOf(findById(rendered, 'ins-go-claude-cli')), 'Go to Claude Code’s tab');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.applyBase;
    delete apiHooks.undoBase;
    delete apiHooks.turnPlugin;
    app.baseEdit = undefined;
    app.instructionEdit = undefined;
    app.outcome = undefined;
    resetMarket();
    setRenderer(() => {});
  }
});

test('late base save announces while away, preserves Plugins run, and waits with Undo until returning to its tab', async () => {
  const { putPageData } = await import('../src/pagedata.ts');
  const { market, resetMarket, turnPlugin } = await import('../src/pluginstate.ts');
  let files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } }),
  ];
  let baseView = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h1', tools: ['claude-cli', 'codex-cli'] as HarnessId[], versions: [], drafters: [] as HarnessId[] };
  let releaseSave!: (value: unknown) => void;
  let undoCalled = 0;
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => baseView;
  apiHooks.applyBase = () => new Promise(resolve => { releaseSave = resolve; });
  apiHooks.undoBase = async () => {
    undoCalled++;
    return { written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'new', afterHash: 'h-old' }], left: [] };
  };
  setupBase(files);
  app.base = baseView;
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    // 1. Leave for Instructions during Save: status bar announces on Instructions, no band/Undo there, returning shows band + Undo.
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    findById(rendered, 'base-save')!.click();
    showPage('instructions');
    files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'same')];
    baseView = { ...baseView, text: '- Edited in Codex.\n', hash: 'base-h2' };
    releaseSave({
      written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'old', afterHash: 'h-new' }],
      left: [],
      undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h2', files: [] },
    });
    await flush();
    assert.equal(app.outcome, undefined, 'Instructions shows no result band for Harnesses save');
    assert.equal(findById(rendered, 'outcome-undo-base'), undefined);
    assert.equal(app.said.quiet, false, 'late save announces visibly in the status bar while away');
    assert.match(app.said.text, /CLAUDE\.md/, 'late save status announcement names the written file');

    showPage('harnesses');
    const claimed = app.outcome as { page?: string; tool?: string; tab?: string } | undefined;
    assert.equal(claimed?.page, 'harnesses', 'returning to Codex Instructions claims waiting outcome');
    assert.equal(claimed?.tool, 'codex-cli');
    assert.equal(claimed?.tab, 'instructions');
    assert.ok(findById(rendered, 'outcome-undo-base'), 'waiting Undo renders back on Codex Instructions tab');
    findById(rendered, 'outcome-undo-base')!.click();
    await flush();
    assert.equal(undoCalled, 1, 'claimed waiting Undo executes undoBase');

    // 2. Leave for Codex Plugins tab during Save: Plugins run stays intact, status bar announces, returning to Instructions tab claims Undo.
    resetMarket();
    app.harnessTab = 'plugins';
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': true, 'codex-cli': true },
      marketplaces: [{
        source: '/m1', name: 'team', kind: 'folder', sourceLabel: '/m1', origins: ['central-knot'], readAt: '2026-11-26T00:00:00.000Z',
        plugins: [{ name: 'alpha', description: 'Alpha.' }],
        states: { alpha: { 'codex-cli': { state: 'installed', version: '1.0.0', path: '/p' } } },
        switches: { alpha: { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'alpha', on: true, except: [] }, tools: { 'codex-cli': { wanted: true, has: 'whole', takes: true } } } },
      }],
    } as never);
    // A run with a problem line, which stays with its tab when the tab is left (a clean one goes: pluginstate.ts leaveRun).
    apiHooks.turnPlugin = async () => ({
      done: [{ source: '/m1', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off', report: { tool: 'codex-cli', outcome: 'failed', message: 'Still on in Codex. It stopped with exit code 9.', runs: [] } }],
      before: null, back: [],
    });
    turnPlugin(market.view!.marketplaces[0]!, 'alpha', 'keep-out', 'codex-cli');
    await flush();
    files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited again.\n', leftPlain: false } })];
    app.instructions.data = files;
    goHarness('codex-cli', 'instructions');
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    findById(rendered, 'base-save')!.click();
    goHarness('codex-cli', 'plugins');
    releaseSave({
      written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'old', afterHash: 'h-new2' }],
      left: [],
      undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h3', files: [] },
    });
    await flush();
    assert.equal(app.outcome, undefined, 'Plugins tab shows no base outcome');
    assert.ok(market.lastRun, 'late base save leaves Plugins tab run intact');
    assert.equal(app.said.quiet, false);
    goHarness('codex-cli', 'instructions');
    assert.ok(findById(rendered, 'outcome-undo-base'), 'returning from Plugins tab to Instructions tab shows waiting Undo');
    goHarness('codex-cli', 'skills');
    goHarness('codex-cli', 'instructions');
    assert.equal(findById(rendered, 'outcome-undo-base'), undefined, 'claimed outcome does not reappear after leaving again');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.applyBase;
    delete apiHooks.undoBase;
    delete apiHooks.turnPlugin;
    app.baseEdit = undefined;
    app.outcome = undefined;
    resetMarket();
    setRenderer(() => {});
  }
});

test('Harnesses tab base openers stay disabled with reading/failed reason until state.base arrives', () => {
  const editedFiles = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
  ];
  setupBase(editedFiles);
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  app.base = undefined;
  app.instructions = { state: 'reading', data: editedFiles, gen: 1 };
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  rendered = harnessesPage() as unknown as FakeNode;
  const readingGo = findById(rendered, 'ins-base-go-codex-cli')!;
  assert.equal('disabled' in readingGo.attrs, true, 'Choose what to do… disabled while state.base is unread');
  assert.equal(readingGo.attrs.title, 'Reading instruction files…');

  app.instructions = { state: 'failed', data: editedFiles, gen: 1 };
  rendered = harnessesPage() as unknown as FakeNode;
  const failedGo = findById(rendered, 'ins-base-go-codex-cli')!;
  assert.equal('disabled' in failedGo.attrs, true);
  assert.equal(failedGo.attrs.title, 'Instruction files could not be read.');

  const olderFiles = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'older')];
  app.instructions = { state: 'reading', data: olderFiles, gen: 2 };
  rendered = harnessesPage() as unknown as FakeNode;
  const updateGo = findById(rendered, 'ins-base-go-codex-cli')!;
  assert.equal('disabled' in updateGo.attrs, true, 'Update… disabled while state.base is unread');
  assert.equal(updateGo.attrs.title, 'Reading instruction files…');

  app.instructions = { state: 'ready', data: editedFiles, gen: 3 };
  app.base = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], versions: [], drafters: [] };
  rendered = harnessesPage() as unknown as FakeNode;
  assert.equal('disabled' in findById(rendered, 'ins-base-go-codex-cli')!.attrs, false, 'opener enables once state.base arrives');
});

test('Update opener count matches review write plan when an unchosen file holds a restored base block', () => {
  const files = [
    makeFile('claude-cli', 'older', { text: withBase('Own line.\n', '- Older.\n'), base: { chosen: true, state: 'older', own: 'Own line.\n', copy: '- Older.\n', leftPlain: false } }),
    makeFile('copilot-cli', 'missing', { exists: false, text: '', base: { chosen: true, state: 'missing', own: '', copy: undefined, leftPlain: false } }),
    makeFile('codex-cli', 'same', { text: withBase('Own line.\n', '- Shared.\n'), base: { chosen: false, state: 'same', own: 'Own line.\n', copy: '- Shared.\n', leftPlain: false } }),
  ];
  setupBase(files);
  app.base!.tools = ['claude-cli', 'copilot-cli'];
  app.home = makeHarnessHome(['claude-cli', 'copilot-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => { rendered = harnessesPage() as unknown as FakeNode; };
  setRenderer(draw);
  try {
    draw();
    assert.equal(textOf(findById(rendered, 'ins-base-go-copilot-cli')), 'Update 3 files…', 'tab opener counts all 3 files the review writes');
    const card = baseCard(files) as unknown as FakeNode;
    assert.equal(textOf(findById(card, 'base-update')), 'Update 3 files…', 'Instructions Update button uses the same plan count');
    findById(rendered, 'ins-base-go-copilot-cli')!.click();
    assert.equal(textOf(findById(rendered, 'base-save')), 'Update 3 files', 'review Save matches opener count');
  } finally {
    app.baseEdit = undefined;
    setRenderer(() => {});
  }
});

test('Harnesses in-place base choice uses baseLock rather than card lockedWhy on a restoring draft', () => {
  const files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
  ];
  setupBase(files);
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  // Restoring an earlier version on Claude Code is not a typed tool draft: baseLock stays unlocked, matching Base instructions.
  app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Earlier.\n', hash: 'h-claude-cli', stage: 'review', restoring: true };
  const draw = () => { rendered = harnessesPage() as unknown as FakeNode; };
  setRenderer(draw);
  try {
    draw();
    assert.equal('disabled' in findById(rendered, 'ins-base-go-codex-cli')!.attrs, false, 'restoring draft does not lock Harnesses base choice');
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    assert.equal('disabled' in findById(rendered, 'base-usecopy-codex-cli')!.attrs, false);
    assert.equal('disabled' in findById(rendered, 'base-restore-codex-cli')!.attrs, false);

    // A typed tool draft DOES lock Harnesses base choice via baseLock.
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Typed.\n', hash: 'h-claude-cli', stage: 'edit' };
    draw();
    assert.equal('disabled' in findById(rendered, 'ins-base-go-codex-cli')!.attrs, true);
    assert.equal(findById(rendered, 'ins-base-go-codex-cli')!.attrs.title, 'Save or discard the unsaved changes above first.');
    assert.equal('disabled' in findById(rendered, 'base-usecopy-codex-cli')!.attrs, true);
    assert.equal(findById(rendered, 'base-usecopy-codex-cli')!.attrs.title, 'Save or discard the unsaved changes above first.');
  } finally {
    forgetHarnessInsUi();
    app.instructionEdit = undefined;
    app.baseEdit = undefined;
    setRenderer(() => {});
  }
});

test('active inline review folds the edited-copy choice to its strip line and Cancel reopens it with its diff intact', () => {
  const files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
  ];
  setupBase(files);
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => { rendered = harnessesPage() as unknown as FakeNode; };
  setRenderer(draw);
  try {
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    assert.equal(textOf(findById(rendered, 'ins-base-go-codex-cli')), 'Close');
    findById(rendered, 'base-diff-codex-cli')!.click();
    assert.ok(findById(rendered, 'base-copy-changes-codex-cli'), 'diff is open before review');
    assert.ok(findNode(rendered, el => el.classList.contains('base-diff-bar') && !!findById(el, 'base-diff-codex-cli') && !!findNode(el, inner => inner.classList.contains('base-legend'))), 'diff toggle sits beside legend');
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    assert.ok(findById(rendered, 'base-review-card'), 'inline review is open');
    assert.equal(findNode(rendered, el => el.classList.contains('base-choice')), undefined, 'choice folds away while review is open');
    assert.equal(findById(rendered, 'base-diff-codex-cli'), undefined, 'no duplicate diff toggle above active review');
    assert.equal(findById(rendered, 'base-usecopy-codex-cli'), undefined, 'no dead choice buttons above active review');
    const foldedGo = findById(rendered, 'ins-base-go-codex-cli')!;
    assert.equal('disabled' in foldedGo.attrs, true);
    assert.equal(foldedGo.attrs['aria-expanded'], 'false');
    assert.equal(foldedGo.attrs.title, 'Finish or cancel the review below first.');

    findById(rendered, 'base-back')!.click();
    assert.equal(findById(rendered, 'base-review-card'), undefined);
    assert.ok(findNode(rendered, el => el.classList.contains('base-choice')), 'Cancel reopens the choice as it was');
    assert.ok(findById(rendered, 'base-copy-changes-codex-cli'), 'diff stays open after Cancel');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-usecopy-codex-cli');
  } finally {
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    setRenderer(() => {});
  }
});

test('Harnesses Undo names Earlier versions only when this tab’s file was written back', async () => {
  let files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } }),
  ];
  let baseView = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h1', tools: ['claude-cli', 'codex-cli'] as HarnessId[], versions: [], drafters: [] as HarnessId[] };
  let applyReply: () => Promise<unknown> = async () => ({ written: [], left: [] });
  let undoReply: () => Promise<unknown> = async () => ({ written: [], left: [] });
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => baseView;
  apiHooks.applyBase = () => applyReply();
  apiHooks.undoBase = () => undoReply();
  setupBase(files);
  app.base = baseView;
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    // Undoing "Make Codex's copy the base" on Codex's tab writes back CLAUDE.md, not AGENTS.md: omit "Earlier versions".
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    applyReply = async () => {
      files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'same')];
      baseView = { ...baseView, text: '- Edited in Codex.\n', hash: 'base-h2' };
      return {
        written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'old', afterHash: 'h-new' }],
        left: [],
        undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h2', files: [] },
      };
    };
    findById(rendered, 'base-save')!.click();
    await flush();
    undoReply = async () => {
      files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } })];
      baseView = { ...baseView, text: '- Shared.\n', hash: 'base-h1' };
      return { written: [{ tool: 'claude-cli', path: FILE_NAMES['claude-cli'], before: 'new', afterHash: 'h-old' }], left: [] };
    };
    findById(rendered, 'outcome-undo-base')!.click();
    await flush();
    assert.equal(app.said.text, 'The base instructions are back as they were, and so is CLAUDE.md.');

    // Undoing "Replace Codex's copy with the base" writes back AGENTS.md itself: keep "The replaced text is under Earlier versions."
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    findById(rendered, 'base-restore-codex-cli')!.click();
    applyReply = async () => {
      files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'same')];
      return {
        written: [{ tool: 'codex-cli', path: FILE_NAMES['codex-cli'], before: 'edited', afterHash: 'h-same' }],
        left: [],
        undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h1', files: [] },
      };
    };
    findById(rendered, 'base-save')!.click();
    await flush();
    undoReply = async () => {
      files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited in Codex.\n', leftPlain: false } })];
      return { written: [{ tool: 'codex-cli', path: FILE_NAMES['codex-cli'], before: 'same', afterHash: 'h-ed' }], left: [] };
    };
    findById(rendered, 'outcome-undo-base')!.click();
    await flush();
    assert.equal(app.said.text, 'AGENTS.md is back as it was. The replaced text is under Earlier versions.');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.applyBase;
    delete apiHooks.undoBase;
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    app.outcome = undefined;
    setRenderer(() => {});
  }
});

test('Update review omits the write-into summary sentence and openers say Review the changes to these files', () => {
  const files = [
    makeFile('claude-cli', 'older', { text: withBase('Own line.\n', '- Older.\n'), base: { chosen: true, state: 'older', own: 'Own line.\n', copy: '- Older.\n', leftPlain: false } }),
    makeFile('copilot-cli', 'missing', { exists: false, text: '', base: { chosen: true, state: 'missing', own: '', copy: undefined, leftPlain: false } }),
    makeFile('codex-cli', 'same', { text: withBase('Own line.\n', '- Shared.\n'), base: { chosen: false, state: 'same', own: 'Own line.\n', copy: '- Shared.\n', leftPlain: false } }),
  ];
  setupBase(files);
  app.base!.tools = ['claude-cli', 'copilot-cli'];
  app.home = makeHarnessHome(['claude-cli', 'copilot-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'copilot-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = harnessesPage() as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    draw();
    assert.equal(findById(rendered, 'ins-base-go-copilot-cli')!.attrs.title, 'Review the changes to these files');
    const card = baseCard(files) as unknown as FakeNode;
    assert.equal(findById(card, 'base-update')!.attrs.title, 'Review the changes to these files');
    findById(rendered, 'ins-base-go-copilot-cli')!.click();
    const reviewCard = findById(rendered, 'base-review-card')!;
    assert.equal(findNode(reviewCard, el => el.classList.contains('ins-review-title')), undefined, 'Update review omits write-into sentence');
    assert.doesNotMatch(textOf(reviewCard), /Write the base instructions into/);
    assert.equal(textOf(findById(rendered, 'base-save')), 'Update 3 files');
  } finally {
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    setRenderer(() => {});
  }
});

test('untyped base or restoring review left open on Instructions gives way rather than locking; typed draft locks with review or edit', () => {
  const files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
  ];
  setupBase(files);
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    // Untyped review left open on Instructions does not lock Harnesses and is replaced cleanly on click.
    app.baseEdit = { text: '- Shared.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'review', source: { kind: 'update' } };
    draw();
    assert.equal('disabled' in findById(rendered, 'ins-base-go-codex-cli')!.attrs, false, 'untyped base review on Instructions does not lock tab');
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    findById(rendered, 'base-usecopy-codex-cli')!.click();
    assert.equal(app.baseEdit?.source?.kind, 'copy', 'opening a tab review replaces untyped Instructions review');
    assert.ok(findById(rendered, 'base-review-card'));
    findById(rendered, 'base-back')!.click();

    // Untouched edit left open on Instructions does not lock Harnesses either.
    app.baseEdit = { text: '- Shared.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit' };
    draw();
    assert.equal('disabled' in findById(rendered, 'ins-base-go-codex-cli')!.attrs, false, 'untouched base edit on Instructions does not lock tab');

    // Typed draft in review or edit locks Harnesses with "Save or discard the unsaved changes above first." and Instructions with "review"/"edit".
    app.baseEdit = { text: '- Typed.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'review' };
    draw();
    const lockedReview = findById(rendered, 'ins-base-go-codex-cli')!;
    assert.equal('disabled' in lockedReview.attrs, true);
    assert.equal(lockedReview.attrs.title, 'Save or discard the unsaved changes above first.');

    app.baseEdit = { text: '- Typed.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit' };
    draw();
    const lockedEdit = findById(rendered, 'ins-base-go-codex-cli')!;
    assert.equal('disabled' in lockedEdit.attrs, true);
    assert.equal(lockedEdit.attrs.title, 'Save or discard the unsaved changes above first.');

    app.page = 'instructions';
    app.baseEdit = { text: '- Typed.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'review' };
    draw();
    assert.equal(findById(rendered, 'ins-base-go-codex-cli')!.attrs.title, 'Finish or cancel the base instructions review first.');
    app.baseEdit = { text: '- Typed.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit' };
    draw();
    assert.equal(findById(rendered, 'ins-base-go-codex-cli')!.attrs.title, 'Finish or cancel the base instructions edit first.');

    // On Instructions, starting a base edit drops an untyped earlier-version restoring review cleanly under the unified toolDraftTyped rule.
    app.page = 'instructions';
    app.baseEdit = undefined;
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Earlier.\n', hash: 'h-claude-cli', stage: 'review', restoring: true };
    draw();
    findById(rendered, 'base-edit')!.click();
    assert.equal(app.instructionEdit, undefined, 'startBaseEdit drops untyped restoring review cleanly');
    assert.equal((app.baseEdit as { stage?: string } | undefined)?.stage, 'edit');
  } finally {
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    app.instructionEdit = undefined;
    setRenderer(() => {});
  }
});

test('shared symlinked file copy-as-base result names every tool that reads the file', async () => {
  const sharedCopy = { chosen: true, state: 'edited' as const, own: 'Own.\n', copy: '- Edited shared.\n', leftPlain: false };
  let files = [
    makeFile('claude-cli', 'edited', { sameFile: ['codex-cli'], base: sharedCopy }),
    makeFile('codex-cli', 'edited', { sameFile: ['claude-cli'], base: sharedCopy }),
    makeFile('copilot-cli', 'same'),
  ];
  let baseView = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h1', tools: ['claude-cli', 'codex-cli', 'copilot-cli'] as HarnessId[], versions: [], drafters: [] as HarnessId[] };
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => baseView;
  apiHooks.applyBase = async () => {
    files = [
      makeFile('claude-cli', 'same', { sameFile: ['codex-cli'] }),
      makeFile('codex-cli', 'same', { sameFile: ['claude-cli'] }),
      makeFile('copilot-cli', 'same'),
    ];
    baseView = { ...baseView, text: '- Edited shared.\n', hash: 'base-h2' };
    return {
      written: [{ tool: 'copilot-cli', path: FILE_NAMES['copilot-cli'], before: 'old', afterHash: 'h-new' }],
      left: [],
      undo: { text: '- Shared.\n', list: { tools: ['claude-cli', 'codex-cli', 'copilot-cli'], written: {}, leftPlain: {} }, baseHash: 'base-h2', files: [] },
    };
  };
  setupBase(files);
  app.base = baseView;
  app.home = makeHarnessHome(['claude-cli', 'codex-cli', 'copilot-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = harnessesPage() as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    draw();
    findById(rendered, 'ins-base-go-codex-cli')!.click();
    assert.equal(textOf(findById(rendered, 'base-usecopy-claude-cli')), 'Make Claude Code and Codex’s copy the base…');
    findById(rendered, 'base-usecopy-claude-cli')!.click();
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.match(app.outcome?.text ?? '', /^Claude Code and Codex’s copy is now the base\. copilot-instructions\.md updated\./);
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.applyBase;
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    app.outcome = undefined;
    setRenderer(() => {});
  }
});

test('Harnesses Instructions tab settles another tool’s blocking draft in place with review, locks, Escape, place-scoped Save/Undo, conflict, and Discard', async () => {
  const { putPageData } = await import('../src/pagedata.ts');
  const { market, resetMarket, turnPlugin } = await import('../src/pluginstate.ts');
  let files = [
    makeFile('claude-cli', 'same', { text: 'Own.\n', base: { chosen: true, state: 'same', own: 'Own.\n', copy: '- Shared.\n', leftPlain: false } }),
    makeFile('codex-cli', 'same'),
    makeFile('copilot-cli', 'missing', { exists: false, text: '', base: undefined }),
  ];
  const baseView = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h1', tools: ['claude-cli', 'codex-cli'] as HarnessId[], versions: [], drafters: [] as HarnessId[] };
  let saveCalls: unknown[][] = [];
  let saveReply: (...args: unknown[]) => Promise<unknown> = async () => ({ saved: true });
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => baseView;
  apiHooks.saveInstruction = (...args: unknown[]) => { saveCalls.push(args); return saveReply(...args); };

  setupBase(files);
  app.base = baseView;
  app.home = makeHarnessHome(['claude-cli', 'codex-cli', 'copilot-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    // 1. Compact bar renders above Codex's card with no duplicate lock text in Codex's head.
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Own.\n- Typed line.\n', hash: 'h-claude-cli', stage: 'edit' };
    draw();
    const body = findById(rendered, 'harness-body')!;
    const barIdx = body.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).attrs?.id === 'ins-blocking-draft');
    const cardIdx = body.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).tag === 'article');
    assert.ok(barIdx >= 0 && cardIdx > barIdx, '#ins-blocking-draft renders directly above Codex’s card');
    assert.match(textOf(findById(rendered, 'ins-blocking-draft')), /Unsaved changes in CLAUDE\.md \(Claude Code\): save or discard them before editing here\./);
    assert.equal(textOf(findById(rendered, 'ins-other-review')), 'Review & save…');
    assert.equal(textOf(findById(rendered, 'ins-other-discard')), 'Discard…');
    assert.equal(textOf(findById(rendered, 'ins-go-claude-cli')), 'Go to Claude Code’s tab');
    app.instructionEdit.stage = 'review';
    draw();
    assert.equal(textOf(findById(rendered, 'ins-go-claude-cli')), 'Go to Claude Code’s tab');
    app.instructionEdit.stage = 'edit';
    draw();
    const codexHead = findById(rendered, 'ins-head-codex-cli')!;
    assert.equal(findNode(codexHead, el => el.classList.contains('ins-locked')), undefined, 'no duplicate lock sentence in Harnesses card head');
    assert.equal('disabled' in findById(codexHead, 'ins-edit-codex-cli')!.attrs, true);
    assert.equal(findById(codexHead, 'ins-edit-codex-cli')!.attrs.title, 'Save or discard the unsaved changes above first.');

    // 2. Bar Discard… → Escape answers Keep changes back to #ins-other-discard; acting() disables Discard…
    app.busy = 'Working…';
    draw();
    assert.equal('disabled' in findById(rendered, 'ins-other-discard')!.attrs, true, 'acting() disables bar Discard…');
    app.busy = undefined;
    draw();
    findById(rendered, 'ins-other-discard')!.click();
    assert.ok(findById(rendered, 'ins-other-discard-yes') && findById(rendered, 'ins-other-keep'));
    assert.equal(textOf(findById(rendered, 'ins-other-keep')), 'Keep changes');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-other-keep');
    const escBar = dispatchEsc();
    assert.equal(escBar.defaultPrevented, true);
    assert.equal(app.instructionEdit?.confirmDiscard, false);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-other-discard');

    // 3. Review & save… replaces bar with #ins-blocking-review (no baseStrip, edit.stage stays 'edit', short review count), Close review & Escape keep draft.
    findById(rendered, 'ins-other-review')!.click();
    assert.equal(findById(rendered, 'ins-blocking-draft'), undefined, 'review card replaces blocking bar');
    const review = findById(rendered, 'ins-blocking-review')!;
    assert.ok(review, '#ins-blocking-review renders inline');
    assert.equal(review.attrs['aria-label'], 'Review CLAUDE.md');
    assert.equal(textOf(findNode(review, el => el.classList.contains('ins-review-title'))), '1 line added.');
    assert.equal(findNode(review, el => el.classList.contains('base-strip')), undefined, 'inline other-tool review omits baseStrip');
    assert.equal(app.instructionEdit?.stage, 'edit', 'opening inline review never mutates edit.stage');
    assert.equal(textOf(findById(review, 'ins-back-claude-cli')), 'Close review');
    assert.equal(findById(rendered, 'ins-edit-codex-cli')!.attrs.title, 'Save or discard the unsaved changes above first.');
    findById(review, 'ins-back-claude-cli')!.click();
    assert.equal(findById(rendered, 'ins-blocking-review'), undefined);
    assert.ok(findById(rendered, 'ins-blocking-draft'));
    assert.equal(app.instructionEdit?.stage, 'edit');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-other-review');

    // 4. Inside review: Escape dismisses discard confirm as Keep before second Escape closes review; savingOff() & acting() locks work.
    findById(rendered, 'ins-other-review')!.click();
    app.home = makeHarnessHome(['claude-cli', 'codex-cli', 'copilot-cli'], [], false);
    draw();
    const roSave = findById(rendered, 'ins-save-claude-cli')!;
    assert.equal('disabled' in roSave.attrs, true, 'savingOff() disables inline #ins-save-claude-cli');
    assert.equal(roSave.attrs.title, 'Saving is off in this home.');
    assert.equal('disabled' in findById(rendered, 'ins-back-claude-cli')!.attrs, false, 'Close review works in read-only home');
    assert.equal('disabled' in findById(rendered, 'ins-review-discard-claude-cli')!.attrs, false, 'Discard changes works in read-only home');
    app.busy = 'Working…';
    draw();
    assert.equal('disabled' in findById(rendered, 'ins-review-discard-claude-cli')!.attrs, true, 'acting() disables inline Discard changes');
    app.busy = undefined;
    app.home = makeHarnessHome(['claude-cli', 'codex-cli', 'copilot-cli'], [], true);
    draw();

    findById(rendered, 'ins-review-discard-claude-cli')!.click();
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-review-keep-claude-cli');
    dispatchEsc();
    assert.equal(app.instructionEdit?.confirmDiscard, false, 'first Escape answers Keep in inline review');
    assert.ok(findById(rendered, 'ins-blocking-review'), 'inline review stays open after first Escape');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-save-claude-cli');
    dispatchEsc();
    assert.equal(findById(rendered, 'ins-blocking-review'), undefined, 'second Escape closes inline review');
    assert.ok(app.instructionEdit, 'second Escape preserves typed draft');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-other-review');

    // 5. Disk-change conflict keeps inline review open with conflict flag & new hash; non-conflict stop keeps review open without resetting stage.
    findById(rendered, 'ins-other-review')!.click();
    saveReply = async () => {
      files = [makeFile('claude-cli', 'same', { text: 'Own outside.\n', hash: 'h-claude-disk', base: { chosen: true, state: 'same', own: 'Own outside.\n', copy: '- Shared.\n', leftPlain: false } }), files[1]!, files[2]!];
      return { saved: false, stopped: 'CLAUDE.md changed since you opened it.' };
    };
    findById(rendered, 'ins-save-claude-cli')!.click();
    await flush();
    assert.ok(findById(rendered, 'ins-blocking-review'), 'conflict keeps inline review open');
    assert.equal(app.instructionEdit?.conflict, true);
    assert.equal(app.instructionEdit?.hash, 'h-claude-disk');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-save-claude-cli');

    saveReply = async () => ({ saved: false, stopped: 'Could not write CLAUDE.md.' });
    findById(rendered, 'ins-save-claude-cli')!.click();
    await flush();
    assert.ok(findById(rendered, 'ins-blocking-review'), 'non-conflict stop keeps inline review open');
    assert.equal(app.instructionEdit?.stage, 'review', 'non-conflict stop on other tab does not reset stage to edit');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-save-claude-cli');

    // 6. Save on existing file unlocks Codex's card, shows result band + Undo focused on Codex's tab, and Undo names Claude Code's Earlier versions & focuses Codex Edit.
    saveReply = async () => {
      files = [makeFile('claude-cli', 'same', { text: 'Own.\n- Typed line.\n', hash: 'h-claude-saved', base: { chosen: true, state: 'same', own: 'Own.\n- Typed line.\n', copy: '- Shared.\n', leftPlain: false } }), files[1]!, files[2]!];
      return { saved: true };
    };
    findById(rendered, 'ins-save-claude-cli')!.click();
    await flush();
    assert.equal(app.instructionEdit, undefined);
    assert.equal('disabled' in findById(rendered, 'ins-edit-codex-cli')!.attrs, false, 'Codex Edit unlocks after saving other draft');
    assert.equal(app.outcome?.page, 'harnesses');
    assert.equal(app.outcome?.tool, 'codex-cli');
    assert.equal(app.outcome?.kind, undefined, 'other-tab save uses band outcome instead of card-head saved');
    assert.ok(findById(rendered, 'outcome-undo-instruction'), 'Undo band renders on Codex tab');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'outcome-undo-instruction');

    saveReply = async () => {
      files = [makeFile('claude-cli', 'same', { text: 'Own outside.\n', hash: 'h-claude-disk', base: { chosen: true, state: 'same', own: 'Own outside.\n', copy: '- Shared.\n', leftPlain: false } }), files[1]!, files[2]!];
      return { saved: true };
    };
    findById(rendered, 'outcome-undo-instruction')!.click();
    await flush();
    assert.equal(app.said.text, 'CLAUDE.md is back as it was before your save. The text you saved is under Claude Code’s Earlier versions.');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-edit-codex-cli');

    // 7. New file (!exists) and no-op (saved: false) offer no Undo and focus Codex Edit.
    app.instructionEdit = { tool: 'copilot-cli', from: { home: '/home', path: FILE_NAMES['copilot-cli'], text: '' }, text: '# Copilot\n', hash: 'h-copilot-cli', stage: 'edit' };
    draw();
    findById(rendered, 'ins-other-review')!.click();
    saveReply = async () => ({ saved: true });
    findById(rendered, 'ins-save-copilot-cli')!.click();
    await flush();
    assert.equal(findById(rendered, 'outcome-undo-instruction'), undefined, 'creating a new file offers no Undo');
    assert.match(app.said.text, /Created copilot-instructions\.md\. Central Knot doesn’t delete instruction files you keep; edit it on Copilot CLI’s tab to change it\./);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-edit-codex-cli');

    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Own.\n- No-op.\n', hash: 'h-claude-disk', stage: 'edit' };
    draw();
    findById(rendered, 'ins-other-review')!.click();
    saveReply = async () => ({ saved: false });
    findById(rendered, 'ins-save-claude-cli')!.click();
    await flush();
    assert.equal(findById(rendered, 'outcome-undo-instruction'), undefined, 'no-op save offers no Undo');
    assert.equal(app.said.text, 'CLAUDE.md already said that; nothing was written.');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-edit-codex-cli');

    // 8. Leaving Codex's tab while saveInstructionText is in flight announces without touching Plugins run, and returning claims band + Undo.
    resetMarket();
    app.harnessTab = 'plugins';
    putPageData(market.read, {
      home: '/home', canWrite: true, tools: ['claude-cli', 'codex-cli'], clis: { 'claude-cli': true, 'codex-cli': true },
      marketplaces: [{
        source: '/m1', name: 'team', kind: 'folder', sourceLabel: '/m1', origins: ['central-knot'], readAt: '2026-11-26T00:00:00.000Z',
        plugins: [{ name: 'alpha', description: 'Alpha.' }],
        states: { alpha: { 'codex-cli': { state: 'installed', version: '1.0.0', path: '/p' } } },
        switches: { alpha: { entry: { id: 'e1', source: '/m1', marketName: 'team', plugin: 'alpha', on: true, except: [] }, tools: { 'codex-cli': { wanted: true, has: 'whole', takes: true } } } },
      }],
    } as never);
    // A run with a problem line, which stays with its tab when the tab is left (a clean one goes: pluginstate.ts leaveRun).
    apiHooks.turnPlugin = async () => ({
      done: [{ source: '/m1', marketName: 'team', plugin: 'alpha', tool: 'codex-cli', action: 'plugin-off', report: { tool: 'codex-cli', outcome: 'failed', message: 'Still on in Codex. It stopped with exit code 9.', runs: [] } }],
      before: null, back: [],
    });
    turnPlugin(market.view!.marketplaces[0]!, 'alpha', 'keep-out', 'codex-cli');
    await flush();
    assert.ok(market.lastRun);

    goHarness('codex-cli', 'instructions');
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own outside.\n' }, text: 'Own outside.\n- Late.\n', hash: 'h-claude-disk', stage: 'edit' };
    draw();
    findById(rendered, 'ins-other-review')!.click();
    let releaseSave!: (v: unknown) => void;
    saveReply = () => new Promise(resolve => { releaseSave = resolve; });
    findById(rendered, 'ins-save-claude-cli')!.click();
    goHarness('codex-cli', 'plugins');
    releaseSave({ saved: true });
    await flush();
    assert.equal(app.outcome, undefined, 'late instruction save never publishes outcome on Plugins tab');
    assert.ok(market.lastRun, 'late instruction save preserves Plugins run');
    assert.match(app.said.text, /Saved CLAUDE\.md\./);
    goHarness('codex-cli', 'instructions');
    assert.ok(findById(rendered, 'outcome-undo-instruction'), 'returning to Codex Instructions claims waiting instruction band + Undo');

    // 9. Bar Discard… → Discard clears draft with zero writes and focuses Codex Edit.
    const callsBefore = saveCalls.length;
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Drop me.\n', hash: 'h-claude-disk', stage: 'edit' };
    draw();
    findById(rendered, 'ins-other-discard')!.click();
    findById(rendered, 'ins-other-discard-yes')!.click();
    assert.equal(app.instructionEdit, undefined);
    assert.equal(saveCalls.length, callsBefore, 'Discard performs zero disk writes');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-edit-codex-cli');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.saveInstruction;
    delete apiHooks.turnPlugin;
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    app.instructionEdit = undefined;
    app.outcome = undefined;
    app.busy = undefined;
    resetMarket();
    setRenderer(() => {});
  }
});

test('Harnesses Instructions tab settles typed and tool-written base drafts in place, enforces unified restoring/untyped locks, and guards uninstalled tools in orphanDraft', async () => {
  const files = [
    makeFile('claude-cli', 'same'),
    makeFile('codex-cli', 'edited', { base: { chosen: true, state: 'edited', own: 'Own.\n', copy: '- Edited.\n', leftPlain: false } }),
  ];
  const baseView = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'] as HarnessId[], versions: [], drafters: [] as HarnessId[] };
  let applyCalls = 0;
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => baseView;
  apiHooks.applyBase = async () => { applyCalls++; return { stopped: 'Stopped.', written: [], left: [] }; };

  setupBase(files);
  app.base = baseView;
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    // 1. Hand-typed base edit (stage: 'edit') renders blocking bar above card; Review & save… opens #base-review-card ABOVE card without mutating stage.
    app.baseEdit = { text: '- Typed base.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit' };
    draw();
    assert.match(textOf(findById(rendered, 'ins-blocking-draft')), /Unsaved changes to the base instructions: save or discard them before editing here\./);
    assert.equal(textOf(findById(rendered, 'harness-base-draft-edit')), 'Go to Instructions');
    assert.ok(findById(rendered, 'harness-base-draft-review') && findById(rendered, 'harness-base-draft-discard') && findById(rendered, 'harness-base-draft-edit'));
    assert.equal(findNode(findById(rendered, 'ins-head-codex-cli'), el => el.classList.contains('ins-locked')), undefined, 'no duplicate base lock text in Harnesses card head');
    assert.equal(findById(rendered, 'ins-edit-codex-cli')!.attrs.title, 'Save or discard the unsaved changes above first.');

    // Bar Discard… → Escape returns focus to #harness-base-draft-discard.
    findById(rendered, 'harness-base-draft-discard')!.click();
    assert.equal(textOf(findById(rendered, 'harness-base-keep')), 'Keep changes');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'harness-base-keep');
    dispatchEsc();
    assert.equal(app.baseEdit?.confirmDiscard, false);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'harness-base-draft-discard');

    // Review & save… opens #base-review-card above Codex's card, keeping edit.stage === 'edit', with short review count, Close review & accurate hover.
    findById(rendered, 'harness-base-draft-review')!.click();
    assert.equal(findById(rendered, 'ins-blocking-draft'), undefined, 'inline base review replaces blocking bar');
    const body = findById(rendered, 'harness-body')!;
    const revIdx = body.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).attrs?.id === 'base-review-card');
    const cardIdx = body.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).tag === 'article');
    assert.ok(revIdx >= 0 && cardIdx > revIdx, 'blocking typed base review mounts above Codex’s card');
    assert.equal(textOf(findNode(findById(rendered, 'base-review-card'), el => el.classList.contains('ins-review-title'))), '1 line changed.');
    assert.equal(app.baseEdit?.stage, 'edit', 'opening inline base review does not mutate edit.stage');
    assert.equal(textOf(findById(rendered, 'base-back')), 'Close review');
    assert.equal(findById(rendered, 'ins-base-go-codex-cli')!.attrs.title, 'Save or discard the unsaved changes above first.');
    assert.equal(findById(rendered, 'ins-edit-codex-cli')!.attrs.title, 'Save or discard the unsaved changes above first.');

    // Review Discard → Escape answers Keep first, second Escape collapses review keeping draft intact & focusing #harness-base-draft-review.
    findById(rendered, 'base-review-discard')!.click();
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-review-keep');
    dispatchEsc();
    assert.equal(app.baseEdit?.confirmDiscard, false);
    assert.ok(findById(rendered, 'base-review-card'), 'first Escape keeps inline base review open');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-save');
    dispatchEsc();
    assert.equal(findById(rendered, 'base-review-card'), undefined);
    assert.equal(app.baseEdit?.text, '- Typed base.\n', 'Close review / Escape preserves typed base draft');
    assert.equal(app.baseEdit?.stage, 'edit');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'harness-base-draft-review');

    // Switching tools / tabs / live left-out repair collapses review & clears confirmDiscard while preserving typed base draft.
    findById(rendered, 'harness-base-draft-review')!.click();
    findById(rendered, 'base-review-discard')!.click();
    goHarness('claude-cli', 'instructions');
    assert.equal(app.baseEdit?.text, '- Typed base.\n');
    assert.equal(app.baseEdit?.confirmDiscard, false);
    assert.equal(findById(rendered, 'base-review-card'), undefined);
    assert.ok(findById(rendered, 'ins-blocking-draft'));
    findById(rendered, 'harness-base-draft-review')!.click();
    app.home = makeHarnessHome(['codex-cli'], ['claude-cli']);
    draw();
    assert.equal(app.baseEdit?.text, '- Typed base.\n', 'live left-out repair preserves typed base draft');
    assert.equal(findById(rendered, 'base-review-card'), undefined, 'live left-out repair collapses inline review');
    app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
    goHarness('codex-cli', 'instructions');

    // Continue editing jumps to Instructions and focuses #base-text.
    findById(rendered, 'harness-base-draft-edit')!.click();
    assert.equal(app.page, 'instructions');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-text');
    goHarness('codex-cli', 'instructions');

    // Discard from inline base review clears baseEdit and focuses #ins-edit-codex-cli.
    findById(rendered, 'harness-base-draft-review')!.click();
    findById(rendered, 'base-review-discard')!.click();
    findById(rendered, 'base-review-discard-yes')!.click();
    assert.equal(app.baseEdit, undefined);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-edit-codex-cli');

    // 2. Tool-written base draft (fresh and stale): wording, Go to Instructions link, stale offers discard alone & disables #base-save.
    app.baseEdit = { text: '- Drafted.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'review', source: { kind: 'draft', tool: 'claude-cli' }, readBase: 'base-h' };
    draw();
    assert.match(textOf(findById(rendered, 'ins-blocking-draft')), /Claude Code’s draft of the base instructions isn’t saved yet: save or discard it before editing here\./);
    assert.equal(textOf(findById(rendered, 'harness-base-draft-edit')), 'Go to Instructions');
    app.baseEdit = { text: '- Drafted.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'review', source: { kind: 'draft', tool: 'claude-cli' }, readBase: 'base-old' };
    draw();
    assert.match(textOf(findById(rendered, 'ins-blocking-draft')), /Claude Code’s draft of the base instructions isn’t saved yet: discard it before editing here\./);
    assert.equal(findById(rendered, 'ins-edit-codex-cli')!.attrs.title, 'Discard the unsaved draft above first.');
    findById(rendered, 'harness-base-draft-review')!.click();
    assert.ok(findById(rendered, 'base-draft-stale'), 'stale tool-written base draft shows staleNote inline');
    assert.equal('disabled' in findById(rendered, 'base-save')!.attrs, true, 'stale tool-written base draft disables #base-save');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-back', 'focus falls back to Close review when #base-save is disabled');
    findById(rendered, 'base-review-discard')!.click();
    assert.match(textOf(findById(rendered, 'base-head')), /Discard Claude Code’s draft\?/);
    findById(rendered, 'base-review-discard-yes')!.click();
    assert.equal(app.baseEdit, undefined);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-edit-codex-cli');

    // 3. applyBaseChange guards missing fileOf(source.tool) when source.kind === 'own'.
    app.baseEdit = { text: '- Own moved.\n', hash: 'base-h', tools: ['codex-cli'], stage: 'review', source: { kind: 'own', tool: 'pi-cli' } };
    draw();
    findById(rendered, 'harness-base-draft-review')!.click();
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.equal(applyCalls, 1, 'applyBaseChange succeeds without throwing when source.tool is absent');
    app.baseEdit = undefined;

    // 4. Restoring draft on Claude Code locks neither Edit nor baseStrip on Codex's tab, and leaving a Harnesses tab clears it.
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own.\n' }, text: 'Earlier.\n', hash: 'h-claude-cli', stage: 'review', restoring: true };
    draw();
    assert.equal(findById(rendered, 'ins-blocking-draft'), undefined, 'restoring review renders no blocking bar');
    assert.equal('disabled' in findById(rendered, 'ins-edit-codex-cli')!.attrs, false, 'restoring review does not lock Codex Edit');
    assert.equal('disabled' in findById(rendered, 'ins-base-go-codex-cli')!.attrs, false, 'restoring review does not lock Codex baseStrip');
    goHarness('codex-cli', 'skills');
    assert.equal(app.instructionEdit, undefined, 'leaving a Harnesses tab clears untyped restoring review');
    goHarness('codex-cli', 'instructions');

    // 5. On Instructions page, a typed base review locks tool cards with "review" wording.
    app.page = 'instructions';
    app.baseEdit = { text: '- Typed.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'review' };
    draw();
    assert.equal(findById(rendered, 'ins-edit-codex-cli')!.attrs.title, 'Finish or cancel the base instructions review first.');
    app.baseEdit = undefined;

    // 6. orphanDraft: on Harnesses uses bar frame above card, names tool, omits "to edit here" when savingOff, distinguishes (empty)/(one blank line), asks "Discard your draft of …?" with Keep draft.
    goHarness('claude-cli', 'instructions');
    app.instructions.data = [files[0]!];
    app.instructionEdit = { tool: 'codex-cli', from: { home: '/home', path: FILE_NAMES['codex-cli'], text: 'Own.\n' }, text: 'Orphaned line.\n', hash: 'h-codex-cli', stage: 'edit' };
    // Uninstalled (not in home.sync.present): mounted inside #harness-body with .ins-blocking-draft frame directly above the card.
    app.home = makeHarnessHome(['claude-cli'], []);
    draw();
    const orphanNode = findById(rendered, 'ins-orphan')!;
    assert.equal(orphanNode.classList.contains('ins-blocking-draft'), true, 'Harnesses orphan draft uses the blocking-bar frame');
    const orphanBody = findById(rendered, 'harness-body')!;
    const orphIdx = orphanBody.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).attrs?.id === 'ins-orphan');
    const claudeCardIdx = orphanBody.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).tag === 'article');
    assert.ok(orphIdx >= 0 && claudeCardIdx > orphIdx, 'Harnesses orphan bar mounts directly above the tool card');
    const uninstalledText = textOf(orphanNode);
    assert.match(uninstalledText, /Codex is no longer in this home\. Copy it to keep it; discard it to edit here\./);
    assert.equal(findNode(findById(rendered, 'ins-head-claude-cli'), el => el.classList.contains('ins-locked')), undefined, 'card head omits repeated orphan lock sentence');
    assert.equal(findById(rendered, 'ins-edit-claude-cli')!.attrs.title, 'Discard the unsaved draft above first.');
    // Preview-only home drops "to edit here" from the orphan sentence.
    app.home = makeHarnessHome(['claude-cli'], [], false);
    draw();
    assert.match(textOf(findById(rendered, 'ins-orphan')), /Codex is no longer in this home\. Copy it to keep it, or discard it\./);
    assert.doesNotMatch(textOf(findById(rendered, 'ins-orphan')), /to edit here/);
    app.home = makeHarnessHome(['claude-cli'], [], true);
    draw();
    // Show opens the draft text in place; distinguishes empty vs lone blank line.
    assert.equal(findById(rendered, 'ins-orphan-text'), undefined);
    findById(rendered, 'ins-orphan-show')!.click();
    assert.equal(textOf(findById(rendered, 'ins-orphan-text')), 'Orphaned line.');
    assert.equal(textOf(findById(rendered, 'ins-orphan-show')), 'Hide');
    app.instructionEdit.text = '\n';
    draw();
    assert.equal(textOf(findById(rendered, 'ins-orphan-text')), '(one blank line)');
    app.instructionEdit.text = '';
    draw();
    assert.equal(textOf(findById(rendered, 'ins-orphan-text')), '(empty)');
    app.instructionEdit.text = 'Orphaned line.\n';
    draw();
    findById(rendered, 'ins-orphan-show')!.click();
    assert.equal(findById(rendered, 'ins-orphan-text'), undefined);
    // Installed and left out (in home.sync.present, not managed):
    app.home = makeHarnessHome(['claude-cli'], ['codex-cli']);
    draw();
    assert.match(textOf(findById(rendered, 'ins-orphan')), /Codex is left out of Central Knot here\. Copy it to keep it; discard it to edit here\./);
    // Opened in another home:
    app.instructionEdit.from.home = '/other-home';
    draw();
    assert.match(textOf(findById(rendered, 'ins-orphan')), /it was opened in another home\. Copy it to keep it; discard it to edit here\./);
    // Restoring draft never shows #ins-orphan:
    app.instructionEdit.restoring = true;
    draw();
    assert.equal(findById(rendered, 'ins-orphan'), undefined, 'restoring draft never becomes an orphan');
    // Discard… asks "Discard your draft of AGENTS.md?" with Keep draft (Escape answers Keep draft), then Discard clears draft and restores focus:
    app.instructionEdit.restoring = false;
    draw();
    assert.equal(textOf(findById(rendered, 'ins-orphan-discard')), 'Discard…');
    findById(rendered, 'ins-orphan-discard')!.click();
    assert.ok(app.instructionEdit, 'clicking Discard… asks before dropping orphan draft');
    assert.match(textOf(findById(rendered, 'ins-orphan')), /Discard your draft of AGENTS\.md\?/);
    assert.equal(textOf(findById(rendered, 'ins-orphan-keep')), 'Keep draft');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-orphan-keep');
    dispatchEsc();
    assert.equal(app.instructionEdit?.confirmDiscard, false, 'Escape dismisses orphan discard confirmation');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-orphan-discard');
    findById(rendered, 'ins-orphan-discard')!.click();
    findById(rendered, 'ins-orphan-discard-yes')!.click();
    assert.equal(app.instructionEdit, undefined);
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-edit-claude-cli');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.applyBase;
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    app.instructionEdit = undefined;
    app.outcome = undefined;
    setRenderer(() => {});
  }
});

test('saving from a blocking bar locks the draft’s editor and base tool boxes until the reply ends', async () => {
  const files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'same')];
  const baseView = { path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'] as HarnessId[], versions: [], drafters: [] as HarnessId[] };
  let releaseTool!: (v: unknown) => void;
  let releaseBase!: (v: unknown) => void;
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => baseView;
  apiHooks.saveInstruction = () => new Promise(resolve => { releaseTool = resolve; });
  apiHooks.applyBase = () => new Promise(resolve => { releaseBase = resolve; });
  setupBase(files);
  app.base = baseView;
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    // 1. Tool file save begun from Codex's bar locks Claude Code's editor if opened on Instructions before reply.
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own line.\n' }, text: 'Own line.\n- First.\n', hash: 'h-claude-cli', stage: 'edit' };
    draw();
    findById(rendered, 'ins-other-review')!.click();
    findById(rendered, 'ins-save-claude-cli')!.click();
    showPage('instructions');
    const area = findById(rendered, 'ins-text-claude-cli')!;
    assert.equal('disabled' in area.attrs, true, 'tool editor textarea is disabled while save is in flight');
    assert.equal('disabled' in findById(rendered, 'ins-review-claude-cli')!.attrs, true, 'tool Review changes is disabled while save is in flight');
    assert.equal('disabled' in findById(rendered, 'ins-cancel-claude-cli')!.attrs, true, 'tool Cancel is disabled while save is in flight');
    releaseTool({ saved: false, stopped: 'Permission denied.' });
    await flush();
    const afterArea = findById(rendered, 'ins-text-claude-cli')!;
    assert.equal('disabled' in afterArea.attrs, false, 'tool editor textarea comes back enabled after save ends');
    assert.equal('disabled' in findById(rendered, 'ins-review-claude-cli')!.attrs, false, 'tool Review changes comes back enabled after save ends');
    assert.equal('disabled' in findById(rendered, 'ins-cancel-claude-cli')!.attrs, false, 'tool Cancel comes back enabled after save ends');
    findById(rendered, 'ins-review-claude-cli')!.click();
    assert.equal(app.instructionEdit?.stage, 'review', 'editor controls act again once save ends');
    app.instructionEdit = undefined;

    // 2. Base save begun from Codex's bar locks base textarea, tool-written own textarea, tool checkboxes, and buttons until reply ends.
    goHarness('codex-cli', 'instructions');
    app.baseEdit = {
      text: '- New base.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit',
      source: { kind: 'draft', tool: 'claude-cli' }, own: { 'claude-cli': 'Own 1.\n' },
      readBase: 'base-h', read: { 'claude-cli': 'h-claude-cli', 'codex-cli': 'h-codex-cli' },
    };
    draw();
    findById(rendered, 'harness-base-draft-review')!.click();
    findById(rendered, 'base-save')!.click();
    showPage('instructions');
    const baseArea = findById(rendered, 'base-text')!;
    const ownArea = findById(rendered, 'base-own-claude-cli')!;
    const toolTick = findById(rendered, 'base-tool-claude-cli')!;
    assert.equal('disabled' in baseArea.attrs, true, 'base textarea is disabled while save is in flight');
    assert.equal('disabled' in ownArea.attrs, true, 'tool-written own textarea is disabled while save is in flight');
    assert.equal('disabled' in toolTick.attrs, true, 'base tool checkbox is disabled while save is in flight');
    assert.equal('disabled' in findById(rendered, 'base-review')!.attrs, true, 'base Review changes is disabled while save is in flight');
    assert.equal('disabled' in findById(rendered, 'base-cancel')!.attrs, true, 'base Cancel is disabled while save is in flight');
    releaseBase({ stopped: 'Disk busy.', written: [], left: [] });
    await flush();
    assert.equal('disabled' in findById(rendered, 'base-text')!.attrs, false, 'base textarea comes back enabled after save ends');
    assert.equal('disabled' in findById(rendered, 'base-own-claude-cli')!.attrs, false, 'tool-written own textarea comes back enabled after save ends');
    assert.equal('disabled' in findById(rendered, 'base-tool-claude-cli')!.attrs, false, 'base tool checkbox comes back enabled after save ends');
    assert.equal('disabled' in findById(rendered, 'base-review')!.attrs, false, 'base Review changes comes back enabled after save ends');
    assert.equal('disabled' in findById(rendered, 'base-cancel')!.attrs, false, 'base Cancel comes back enabled after save ends');
    // Hand-typed base draft also disables Stop sharing with every tool… while save is in flight.
    goHarness('codex-cli', 'instructions');
    app.baseEdit = { text: '- Hand base.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit' };
    draw();
    findById(rendered, 'harness-base-draft-review')!.click();
    findById(rendered, 'base-save')!.click();
    showPage('instructions');
    assert.equal('disabled' in findById(rendered, 'base-stop')!.attrs, true, 'Stop sharing is disabled while base save is in flight');
    releaseBase({ stopped: 'Disk busy.', written: [], left: [] });
    await flush();
    assert.equal('disabled' in findById(rendered, 'base-stop')!.attrs, false, 'Stop sharing comes back enabled after base save ends');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.saveInstruction;
    delete apiHooks.applyBase;
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    app.instructionEdit = undefined;
    app.busy = undefined;
    setRenderer(() => {});
  }
});

test('a refused restore stays in review instead of opening an editable restoring draft', async () => {
  const files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'same')];
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => ({ path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], versions: [], drafters: [] });
  apiHooks.saveInstruction = async () => ({ saved: false, stopped: 'CLAUDE.md could not be saved: Permission denied. Nothing was changed.' });
  setupBase(files);
  app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
  Object.assign(app, { page: 'harnesses', harness: 'claude-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  try {
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own line.\n' }, text: 'Earlier version.\n', hash: 'h-claude-cli', stage: 'review', restoring: true };
    draw();
    findById(rendered, 'ins-save-claude-cli')!.click();
    await flush();
    assert.equal(app.instructionEdit?.stage, 'review', 'refused restore stays in review rather than opening an editable textarea');
    assert.equal(findById(rendered, 'ins-text-claude-cli'), undefined, 'no textarea opens for a refused restore');
    assert.ok(findById(rendered, 'ins-save-claude-cli') && findById(rendered, 'ins-back-claude-cli'));
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'ins-save-claude-cli');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.saveInstruction;
    forgetHarnessInsUi();
    app.instructionEdit = undefined;
    app.busy = undefined;
    setRenderer(() => {});
  }
});

test('read-only acts preserve a waiting instruction result and its Undo, while mutating acts, closeResult, and accepted homes drop it', async () => {
  const files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'same')];
  const home = makeHarnessHome(['claude-cli', 'codex-cli']);
  const otherHome = { ...(makeHarnessHome(['claude-cli', 'codex-cli']) as Record<string, unknown>), home: '/other-home', mode: 'fixture', label: 'Practice copy' } as never;
  let releaseSave!: (v: unknown) => void;
  let selectReply: () => Promise<unknown> = async () => null;
  apiHooks.instructions = async () => files;
  apiHooks.instructionBase = async () => ({ path: '/home/.central-knot/instructions/base.md', text: '- Shared.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], versions: [], drafters: [] });
  apiHooks.saveInstruction = () => new Promise(resolve => { releaseSave = resolve; });
  apiHooks.refresh = async () => home;
  apiHooks.selectHome = () => selectReply();
  apiHooks.instructionVersion = async () => 'Earlier text.\n';
  apiHooks.setSync = async () => home;
  setupBase(files);
  app.home = home;
  Object.assign(app, { page: 'harnesses', harness: 'codex-cli', harnessTab: 'instructions', busy: undefined, outcome: undefined });
  const draw = () => {
    if (app.page === 'harnesses') syncHarnessPlace();
    rendered = (app.page === 'harnesses' ? harnessesPage() : instructionsPage()) as unknown as FakeNode;
  };
  setRenderer(draw);
  const queueWaiting = async () => {
    goHarness('codex-cli', 'instructions');
    app.instructionEdit = { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Own line.\n' }, text: 'Own line.\n- Waiting.\n', hash: 'h-claude-cli', stage: 'edit' };
    draw();
    findById(rendered, 'ins-other-review')!.click();
    findById(rendered, 'ins-save-claude-cli')!.click();
    showPage('overview');
    releaseSave({ saved: true });
    await flush();
    assert.equal(app.outcome, undefined);
  };
  try {
    // 1. Read-only acts: Refresh, cancelled home chooser, earlier tool version read, and earlier base version read all keep waiting Undo.
    await queueWaiting();
    await readAgain();
    selectReply = async () => null;
    await loadHome('custom');
    showPage('instructions');
    await loadInstructionVersion(files[0]!, 'v1');
    await loadBaseVersion('v1');
    goHarness('codex-cli', 'instructions');
    assert.ok(findById(rendered, 'outcome-undo-instruction'), 'read-only acts preserve waiting instruction result and Undo');

    // 2. Dismissing via closeResult() clears a waiting result.
    await queueWaiting();
    closeResult();
    goHarness('codex-cli', 'instructions');
    assert.equal(findById(rendered, 'outcome-undo-instruction'), undefined, 'closeResult drops waiting result');

    // 3. A mutating act (setSync) clears a waiting result.
    await queueWaiting();
    await setSync(false);
    goHarness('codex-cli', 'instructions');
    assert.equal(findById(rendered, 'outcome-undo-instruction'), undefined, 'mutating act drops waiting result');

    // 4. An accepted home switch clears a waiting result.
    await queueWaiting();
    selectReply = async () => otherHome;
    await loadHome('fixture');
    app.home = home;
    goHarness('codex-cli', 'instructions');
    assert.equal(findById(rendered, 'outcome-undo-instruction'), undefined, 'accepted home switch drops waiting result');
  } finally {
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    delete apiHooks.saveInstruction;
    delete apiHooks.refresh;
    delete apiHooks.selectHome;
    delete apiHooks.instructionVersion;
    delete apiHooks.setSync;
    forgetHarnessInsUi();
    app.baseEdit = undefined;
    app.instructionEdit = undefined;
    app.outcome = undefined;
    app.busy = undefined;
    setRenderer(() => {});
  }
});

test('All tools reviews include later readers, and a comparison is read-only until resolved', () => {
  const files = [makeFile('claude-cli', 'same'), makeFile('codex-cli', 'missing')];
  setupBase(files);
  app.base!.all = true;
  app.base!.tools = ['claude-cli'];
  rendered = baseCard(files) as unknown as FakeNode;
  assert.ok(findById(rendered, 'base-update'));
  app.baseEdit = { stage: 'review', tools: ['claude-cli'], all: true, hash: 'base-h', text: 'Earlier.', source: { kind: 'version' } };
  rendered = baseCard(files) as unknown as FakeNode;
  assert.ok(findById(rendered, 'base-plan-codex-cli'));
  app.baseEdit = undefined;
  files[1] = makeFile('codex-cli', 'edited');
  rendered = baseCard(files) as unknown as FakeNode;
  assert.ok(findById(rendered, 'shared-compare'));
  assert.ok('readonly' in findById(rendered, 'shared-text')!.attrs);
});

test('Only in parks one draft for a linked file, whichever reader reopens it', async () => {
  const { switchAddition, startInstructionEdit } = await import('../src/app.ts');
  const files = [makeFile('claude-cli', 'same', { sameFile: ['codex-cli'] }), makeFile('codex-cli', 'same', { sameFile: ['claude-cli'] })];
  setupBase(files);
  try {
    switchAddition(files[0]);
    app.instructionEdit!.text = 'Kept for both.';
    switchAddition();
    assert.equal(app.additions.size, 1);
    startInstructionEdit(files[1]);
    assert.equal(app.instructionEdit?.text, 'Kept for both.');
    assert.equal(app.additions.size, 0);
  } finally { app.additions.clear(); app.instructionEdit = undefined; }
});

test('Start from and Replace with file options stay prominent above the editor initially and after a base exists, block over unsaved drafts, preserve restricted scope, and handle missing or changed files', async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const plain = (tool: HarnessId, text: string) => makeFile(tool, 'missing', { exists: true, text, base: undefined });
  const withLocalAndBase = (tool: HarnessId, own: string, copy = '- Shared.\n') =>
    makeFile(tool, 'same', { text: withBase(own, copy), base: { chosen: true, state: 'same', own, copy, leftPlain: false } });
  const baseOnly = (tool: HarnessId, copy = '- Shared.\n') =>
    makeFile(tool, 'same', { text: withBase('', copy), base: { chosen: true, state: 'same', own: '', copy, leftPlain: false } });
  const draw = () => {
    const scroll = makeElement('div');
    scroll.className = 'scroll';
    scroll.append(baseCard(app.instructions.data ?? []) as unknown as FakeNode);
    rendered = scroll;
  };
  const baseEditNow = () => app.baseEdit;
  const typeIn = (id: string, value: string) => {
    const area = findById(rendered, id) as unknown as { value: string; oninput?: (event: { target: { value: string } }) => void };
    assert.ok(area, `missing textarea #${id}`);
    area.value = value;
    area.oninput?.({ target: area });
  };
  const dispatchEsc = () => {
    const event = { key: 'Escape', defaultPrevented: false, preventDefault() { event.defaultPrevented = true; } };
    dom.dispatch('keydown', event);
  };
  setRenderer(draw);
  try {
    // 1. Initial (!hasBase): prominent .base-starts-bar above #shared-text with explicit Start from labels and effect; missing/blocked omitted.
    const initialFiles = [
      plain('claude-cli', 'Be brief.\n'),
      makeFile('copilot-cli', 'missing', { exists: false, text: '', base: undefined }),
      plain('codex-cli', 'Run tests.\n'),
      makeFile('pi-cli', 'missing', { exists: true, text: 'Blocked.\n', blocked: 'Could not read.', base: undefined }),
    ];
    setupBase(initialFiles);
    app.base!.text = '';
    app.base!.all = true;
    app.base!.tools = [];
    draw();
    const head = findById(rendered, 'base-head')!;
    assert.equal(findById(head, 'base-from-claude-cli'), undefined, 'Start from CLAUDE.md is no longer buried inside #base-head');
    const bar = findNode(rendered, el => el.classList.contains('base-starts-bar'))!;
    assert.ok(bar, 'dedicated .base-starts-bar renders in card body');
    assert.equal(textOf(findById(bar, 'base-from-claude-cli')), 'Start from CLAUDE.md');
    assert.equal(textOf(findById(bar, 'base-from-codex-cli')), 'Start from AGENTS.md');
    assert.equal(findById(bar, 'base-from-copilot-cli'), undefined, 'missing file has no Start from button');
    assert.equal(findById(bar, 'base-from-pi-cli'), undefined, 'blocked file has no Start from button');
    assert.match(textOf(bar), /Review before saving\./, 'on-page effect states review before saving');
    const card = findById(rendered, 'base-card')!;
    const barIndex = card.children.indexOf(bar);
    const editorIndex = card.children.findIndex(child => typeof child !== 'string' && (child as FakeNode).classList.contains('shared-write'));
    assert.ok(barIndex >= 0 && editorIndex > barIndex, '.base-starts-bar sits directly above the shared editor');

    // Clicking Start from CLAUDE.md with no unsaved draft opens editor prefilled without reporting an active background draft.
    const draftReports: boolean[] = [];
    apiHooks.instructionDraft = (_home: unknown, active: unknown) => { draftReports.push(Boolean(active)); };
    findById(rendered, 'base-from-claude-cli')!.click();
    assert.equal(baseEditNow()?.stage, 'edit');
    assert.equal(baseEditNow()?.text, 'Be brief.\n');
    assert.equal(draftReports.includes(true), false, 'unedited Start from does not pause automatic sync or block History recovery');
    // Unchecking the source tool in initial flow names "Back to editing", and Escape steps back to editView instead of closing.
    const claudeBox = findById(rendered, 'base-tool-claude-cli') as unknown as { checked: boolean; onchange?: (event: unknown) => void };
    claudeBox.checked = false;
    claudeBox.onchange?.({ target: claudeBox });
    assert.equal(ownEdited(baseEditNow()!), false, 'toggling recipients does not mark source text as edited');
    findById(rendered, 'base-review')!.click();
    assert.match(textOf(rendered), /use Back to editing to include it\./, 'initial flow names Back to editing when source is excluded');
    dispatchEsc();
    assert.equal(baseEditNow()?.stage, 'edit', 'Escape in untouched initial Start from review steps back to editing');
    findById(rendered, 'base-cancel')!.click();
    assert.equal(baseEditNow(), undefined, 'untouched Start from closes cleanly on Cancel');

    // Empty base.md with a saved restricted tool list keeps that restricted scope instead of broadening to all tools.
    app.base!.all = false;
    app.base!.tools = ['codex-cli'];
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    assert.equal(baseEditNow()?.all, false, 'empty base keeps saved restricted all=false');
    assert.deepEqual(baseEditNow()?.tools, ['codex-cli'], 'empty base keeps saved restricted tools');
    findById(rendered, 'base-cancel')!.click();
    app.base!.all = true;
    app.base!.tools = [];
    draw();

    // Typing in Start from CLAUDE.md marks edited, undoing back to loaded text restores unedited state, and real edits trigger discard confirmation.
    findById(rendered, 'base-from-claude-cli')!.click();
    typeIn('base-text', 'Be brief.\nAdded line.\n');
    assert.equal(draftReports.at(-1), true, 'editing text reports active draft');
    typeIn('base-text', 'Be brief.\n');
    assert.equal(ownEdited(baseEditNow()!), false, 'undoing back to loaded text restores unedited state');
    assert.equal(draftReports.at(-1), false, 'undoing back to loaded text clears active draft report');
    typeIn('base-text', 'Be brief.\nAdded line.\n');
    findById(rendered, 'base-cancel')!.click();
    assert.ok(findById(rendered, 'base-discard'), 'modified Start from asks before discarding');
    findById(rendered, 'base-discard')!.click();
    assert.equal(baseEditNow(), undefined);
    assert.equal(draftReports.at(-1), false);

    // 2. Unsaved quick draft in #shared-text: whitespace-only on blank base stays in sync with startsBar; real text disables immediately
    // on first keystroke (without rerendering away focus/undo), shows clear reason and existing save/discard route.
    const editorBeforeType = findById(rendered, 'shared-text')!;
    assert.equal('hidden' in findById(rendered, 'base-starts-dirty')!.attrs, true, 'dirty hint starts hidden');
    typeIn('shared-text', '   \n');
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, false, 'whitespace-only on blank base keeps Start from in sync with startsBar');
    assert.equal('hidden' in findById(rendered, 'base-starts-dirty')!.attrs, true);
    typeIn('shared-text', 'My unsaved draft.\n');
    assert.equal(findById(rendered, 'shared-text'), editorBeforeType, 'typing keeps the same #shared-text node without rerender');
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, true, 'Start from disables immediately on first keystroke');
    assert.equal(findById(rendered, 'base-from-claude-cli')!.attrs.title, 'Save or discard your shared draft first.');
    assert.equal('hidden' in findById(rendered, 'base-starts-dirty')!.attrs, false, 'dirty hint shows immediately while shared draft is dirty');
    // Calling startBaseFromFile directly while dirty still routes safely through askAboutOpenDraft() -> discardConfirm.
    startBaseFromFile(initialFiles[0]!, ['claude-cli', 'codex-cli']);
    assert.equal(baseEditNow()?.quick, true, 'unsaved quick draft stays open');
    assert.equal(baseEditNow()?.text, 'My unsaved draft.\n', 'unsaved draft text is preserved intact');
    assert.ok(findById(rendered, 'base-discard') && findById(rendered, 'base-keep'), 'existing discard confirm opens on #shared-text');
    // Keep editing preserves the draft; Discard clears it and re-enables Start from.
    findById(rendered, 'base-keep')!.click();
    assert.equal(baseEditNow()?.text, 'My unsaved draft.\n');
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, true);
    findById(rendered, 'shared-discard')!.click();
    findById(rendered, 'base-discard')!.click();
    assert.equal(baseEditNow(), undefined);
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, false, 'Start from re-enables after discarding shared draft');
    assert.equal('hidden' in findById(rendered, 'base-starts-dirty')!.attrs, true, 'dirty hint hides after discarding shared draft');

    // Backspacing an unsaved quick draft back to clean re-enables Start from immediately without rerendering away #shared-text.
    const editorBeforeBackspace = findById(rendered, 'shared-text')!;
    typeIn('shared-text', 'Temporary.\n');
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, true);
    typeIn('shared-text', '');
    assert.equal(findById(rendered, 'shared-text'), editorBeforeBackspace, 'backspacing back to clean keeps the same #shared-text node');
    assert.equal(baseEditNow(), undefined);
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, false);
    assert.equal('hidden' in findById(rendered, 'base-starts-dirty')!.attrs, true);
    assert.match(findById(rendered, 'base-from-claude-cli')!.attrs.title, /Opens a draft to review before saving\./);

    // 3. Revisit AFTER a base already exists: Replace with CLAUDE.md stays visible when local text exists; base-only, leftPlain & missing omitted.
    const revisitFiles = [
      withLocalAndBase('claude-cli', 'Claude local.\n', '- Shared.\n'),
      baseOnly('codex-cli', '- Shared.\n'),
      makeFile('copilot-cli', 'missing', { exists: false, text: '', base: { chosen: false, state: 'missing', own: '', copy: undefined, leftPlain: false } }),
      makeFile('pi-cli', 'missing', { exists: true, text: '- Shared.\n', base: { chosen: false, state: 'missing', own: '- Shared.\n', copy: undefined, leftPlain: true } }),
    ];
    setupBase(revisitFiles);
    app.base!.all = false;
    app.base!.tools = ['codex-cli'];
    draw();
    const revisitBar = findNode(rendered, el => el.classList.contains('base-starts-bar'))!;
    assert.ok(revisitBar, 'option stays visible after a base exists');
    assert.equal(textOf(findById(revisitBar, 'base-from-claude-cli')), 'Replace with CLAUDE.md');
    assert.equal(findById(revisitBar, 'base-from-codex-cli'), undefined, 'base-only file has no local text to replace from');
    assert.equal(findById(revisitBar, 'base-from-copilot-cli'), undefined, 'missing file has no Replace button');
    assert.equal(findById(revisitBar, 'base-from-pi-cli'), undefined, 'leftPlain file has no local text to replace from');
    assert.match(textOf(revisitBar), /Replaces Shared instructions.*Earlier versions/i);

    // Clicking Replace with CLAUDE.md opens explicit review immediately WITHOUT auto-expanding restricted tool scope or pausing sync,
    // focuses Edit before replacing (not Save), and ignores double-clicks (detail > 1) on Save.
    draftReports.length = 0;
    findById(rendered, 'base-from-claude-cli')!.click();
    assert.equal(baseEditNow()?.stage, 'review');
    assert.equal((document.activeElement as unknown as FakeNode)?.attrs?.id, 'base-back', 'Replace review focuses Edit before replacing rather than pre-arming Save');
    assert.equal(baseEditNow()?.all, false, 'preserves restricted scope');
    assert.deepEqual(baseEditNow()?.tools, ['codex-cli'], 'does not auto-expand explicitly restricted tool scope');
    assert.equal(draftReports.includes(true), false, 'unedited Replace review does not pause automatic sync');
    assert.match(textOf(findById(rendered, 'base-save')), /^Replace and update/);
    assert.equal(textOf(findById(rendered, 'base-back')), 'Edit before replacing');
    assert.equal(textOf(findById(rendered, 'base-review-discard')), 'Cancel');
    assert.match(textOf(rendered), /stays as Claude Code’s local file because Claude Code isn’t in the selected tools; use Edit before replacing to include it\./);
    let doubleClickCalls = 0;
    apiHooks.applyBase = async () => { doubleClickCalls++; return { written: [], left: [] }; };
    findById(rendered, 'base-save')!.onclick?.({ detail: 2 });
    assert.equal(doubleClickCalls, 0, 'double-click (detail > 1) on Replace Save is ignored');
    delete apiHooks.applyBase;
    // Excluded plain CLAUDE.md is still included in `seen` on Save so last-millisecond edits/deletions stop the save.
    const plainExcluded = [
      plain('claude-cli', 'Claude plain local.\n'),
      baseOnly('codex-cli', '- Shared.\n'),
    ];
    setupBase(plainExcluded);
    app.base!.all = false;
    app.base!.tools = ['codex-cli'];
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    let lastRequest: { seen?: Record<string, unknown> } | undefined;
    apiHooks.applyBase = async req => { lastRequest = req as { seen?: Record<string, unknown> }; return { written: [], left: [] }; };
    apiHooks.instructions = async () => plainExcluded;
    apiHooks.instructionBase = async () => app.base;
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.ok(lastRequest?.seen && 'claude-cli' in lastRequest.seen && 'codex-cli' in lastRequest.seen, 'excluded plain source file is included in seen');

    // Excluded plain file whose text already matches Shared instructions (ignoring trailing newline) disables Save as a no-op.
    const sameExcluded = [
      plain('claude-cli', '- Shared.'),
      baseOnly('codex-cli', '- Shared.\n'),
    ];
    setupBase(sameExcluded);
    app.base!.all = false;
    app.base!.tools = ['codex-cli'];
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    assert.equal('disabled' in findById(rendered, 'base-save')!.attrs, true, 'excluded no-op source disables Save');
    assert.match(textOf(rendered), /already match Shared instructions/);
    assert.equal(findById(rendered, 'base-changes'), undefined, 'sameBase suppresses empty diff');
    // Escape on unedited replacement review closes cleanly without confirmDiscard.
    dispatchEsc();
    assert.equal(baseEditNow(), undefined);

    // Deselecting every recipient during Replace explicitly describes both replacing and stopping sharing.
    setupBase(revisitFiles);
    app.base!.all = true;
    app.base!.tools = ['claude-cli', 'codex-cli'];
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    findById(rendered, 'base-back')!.click();
    const allBox = findById(rendered, 'base-all') as unknown as { checked: boolean; onchange?: (event: unknown) => void };
    allBox.checked = false;
    allBox.onchange?.({ target: allBox });
    for (const id of ['base-tool-claude-cli', 'base-tool-codex-cli', 'base-tool-copilot-cli', 'base-tool-pi-cli']) {
      const box = findById(rendered, id) as unknown as { checked: boolean; onchange?: (event: unknown) => void };
      box.checked = false;
      box.onchange?.({ target: box });
    }
    findById(rendered, 'base-review')!.click();
    assert.match(textOf(rendered), /Replace Shared instructions with CLAUDE\.md’s local instructions and stop sharing with every tool:/);
    assert.equal(textOf(findById(rendered, 'base-save')), 'Replace and stop sharing');
    dispatchEsc();
    assert.equal(baseEditNow(), undefined);

    // When Claude Code IS in chosen tools, review shows truthful replacement wording for CLAUDE.md (never falsely "reads the same as now").
    findById(rendered, 'base-from-claude-cli')!.click();
    assert.doesNotMatch(textOf(rendered), /reads the same as now/, 'replacing an existing base never falsely claims Claude Code reads the same as now');
    assert.match(textOf(rendered), /replace the shared section/i);

    // 4. Stale/missing source file reuses existing draftStale / staleNote checks and disables Save AND Edit before replacing / checkboxes without blanking text.
    revisitFiles[0] = makeFile('claude-cli', 'missing', { exists: false, text: '', hash: '', base: undefined });
    draw();
    assert.ok(findById(rendered, 'base-draft-stale'), 'reuses #base-draft-stale when source file disappears mid-review');
    assert.match(textOf(findById(rendered, 'base-draft-stale')), /CLAUDE\.md is missing now/);
    assert.equal('disabled' in findById(rendered, 'base-save')!.attrs, true, 'Save is disabled when unedited source file is missing');
    assert.equal('disabled' in findById(rendered, 'base-back')!.attrs, true, 'Edit before replacing is disabled when unedited source is stale/missing');
    // Even if already in editView (with recipient toggled earlier), a source change still disables textarea, checkboxes, and Review!
    revisitFiles[0] = withLocalAndBase('claude-cli', 'Claude local.\n', '- Shared.\n');
    setupBase(revisitFiles);
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    findById(rendered, 'base-back')!.click();
    const codexBox = findById(rendered, 'base-tool-codex-cli') as unknown as { checked: boolean; onchange?: (event: unknown) => void };
    codexBox.checked = false;
    codexBox.onchange?.({ target: codexBox });
    revisitFiles[0] = withLocalAndBase('claude-cli', 'Claude local.\nOutside addition.\n', '- Shared.\n');
    revisitFiles[0].hash = 'h-claude-cli-v2';
    draw();
    assert.equal('disabled' in findById(rendered, 'base-text')!.attrs, true, 'stale unedited source disables #base-text even after recipient toggle');
    assert.equal('disabled' in findById(rendered, 'base-all')!.attrs, true, 'stale unedited source disables #base-all');
    assert.equal('disabled' in findById(rendered, 'base-tool-claude-cli')!.attrs, true, 'stale unedited source disables tool checkboxes');
    assert.equal('disabled' in findById(rendered, 'base-review')!.attrs, true, 'stale unedited source disables Review');

    // Editing the draft before source disappears preserves the user's edited draft and keeps Save enabled.
    revisitFiles[0] = withLocalAndBase('claude-cli', 'Claude local.\n', '- Shared.\n');
    setupBase(revisitFiles);
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    findById(rendered, 'base-back')!.click();
    typeIn('base-text', 'Claude local.\nMy own edit.\n');
    findById(rendered, 'base-review')!.click();
    revisitFiles[0] = makeFile('claude-cli', 'missing', { exists: false, text: '', hash: '', base: undefined });
    draw();
    assert.ok(findById(rendered, 'base-draft-stale'));
    assert.match(textOf(findById(rendered, 'base-draft-stale')), /Your edited draft is kept/);
    assert.equal('disabled' in findById(rendered, 'base-save')!.attrs, false, 'edited draft stays saveable when source disappears');

    // Stale Save rejected by applyBase (changed: true) when source was deleted right before Save: closes cleanly instead of blanking edit.text.
    revisitFiles[0] = withLocalAndBase('claude-cli', 'Claude local.\n', '- Shared.\n');
    setupBase(revisitFiles);
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    apiHooks.applyBase = async () => ({ stopped: 'CLAUDE.md changed since the review, so nothing was saved.', changed: true, written: [], left: [] });
    apiHooks.instructions = async () => [makeFile('claude-cli', 'missing', { exists: false, text: '', hash: '', base: undefined }), revisitFiles[1]!, revisitFiles[2]!];
    apiHooks.instructionBase = async () => app.base;
    findById(rendered, 'base-save')!.click();
    await flush();
    assert.equal(baseEditNow(), undefined, 'missing source on Save closes unedited review instead of opening a blank review');

    // Emptied edited Replace draft reviewed inline on Harnesses disables Save and never wipes base.md.
    revisitFiles[0] = withLocalAndBase('claude-cli', 'Claude local.\n', '- Shared.\n');
    setupBase(revisitFiles);
    app.home = makeHarnessHome(['claude-cli', 'codex-cli']);
    draw();
    findById(rendered, 'base-from-claude-cli')!.click();
    findById(rendered, 'base-back')!.click();
    typeIn('base-text', '');
    assert.equal('disabled' in findById(rendered, 'base-review')!.attrs, true, 'empty own draft disables Review on Instructions');
    const drawHarness = () => { rendered = harnessesPage() as unknown as FakeNode; };
    setRenderer(drawHarness);
    goHarness('claude-cli', 'instructions');
    findById(rendered, 'harness-base-draft-review')!.click();
    assert.equal('disabled' in findById(rendered, 'base-save')!.attrs, true, 'empty own draft disables Save in Harnesses inline review');
    assert.equal(findById(rendered, 'base-save')!.attrs.title, 'Write shared instructions before saving.');
    assert.match(textOf(findById(rendered, 'base-review-card')), /Write Shared instructions before saving\./);
    assert.equal(findById(rendered, 'base-changes'), undefined, 'empty own draft renders no base removal diff');
    setRenderer(draw);
    app.page = 'instructions';
    app.baseEdit = undefined;

    // Stale tool-written draft in editView keeps Review changes enabled and never shows file-adoption "Cancel and open it again." hint.
    setupBase(revisitFiles);
    app.baseEdit = { text: '- Drafted.\n', hash: 'base-h', tools: ['claude-cli', 'codex-cli'], stage: 'edit', source: { kind: 'draft', tool: 'claude-cli' }, readBase: 'base-old' };
    draw();
    assert.equal('disabled' in findById(rendered, 'base-review')!.attrs, false, 'stale tool-written draft still allows opening Review');
    assert.doesNotMatch(textOf(findById(rendered, 'base-hint')), /Cancel and open it again/);
    app.baseEdit = undefined;

    // 5. Parked Only in… local addition locks adopting that file with visible inline reason that survives dirty rerender + backspace;
    // symlinked multi-tool file deduplicates; Compare edits disables Replace.
    revisitFiles[0] = withLocalAndBase('claude-cli', 'Claude local.\n', '- Shared.\n');
    setupBase(revisitFiles);
    app.additions.set('/home/claude-cli', { tool: 'claude-cli', from: { home: '/home', path: FILE_NAMES['claude-cli'], text: 'Claude local.\n' }, text: 'Claude local.\nParked.\n', hash: 'h-claude-cli', stage: 'edit', addition: true });
    draw();
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, true, 'parked local draft locks Replace with CLAUDE.md');
    assert.match(findById(rendered, 'base-from-claude-cli')!.attrs.title, /parked Claude Code draft/i);
    assert.match(textOf(findById(rendered, 'base-starts-parked')), /Save or discard your parked Claude Code draft first\./);
    // Rerender while dirty hides #base-starts-parked; backspacing back to clean unhides it without rerender.
    typeIn('shared-text', '- Shared.\nDirty.\n');
    draw();
    assert.equal('hidden' in findById(rendered, 'base-starts-parked')!.attrs, true);
    typeIn('shared-text', '- Shared.\n');
    assert.equal('hidden' in findById(rendered, 'base-starts-parked')!.attrs, false, 'backspacing back to clean unhides #base-starts-parked after rerender');
    app.additions.clear();

    const linkedFiles = [
      makeFile('claude-cli', 'same', { sameFile: ['codex-cli'], text: withBase('Shared local.\n', '- Shared.\n'), base: { chosen: true, state: 'same', own: 'Shared local.\n', copy: '- Shared.\n', leftPlain: false } }),
      makeFile('codex-cli', 'same', { sameFile: ['claude-cli'], path: FILE_NAMES['claude-cli'], text: withBase('Shared local.\n', '- Shared.\n'), base: { chosen: true, state: 'same', own: 'Shared local.\n', copy: '- Shared.\n', leftPlain: false } }),
    ];
    setupBase(linkedFiles);
    draw();
    assert.equal(findAll(rendered, el => el.classList.contains('base-from-btn')).length, 1, 'symlinked file produces one adopt button');
    assert.match(findById(rendered, 'base-from-claude-cli')!.attrs.title, /Claude Code and Codex/);
    findById(rendered, 'base-from-claude-cli')!.click();
    assert.equal(findAll(rendered, el => el.classList.contains('base-plan-row')).length, 1, 'symlinked file appears once in replacement review');

    const compareFiles = [
      withLocalAndBase('claude-cli', 'Claude local.\n', '- Shared.\n'),
      makeFile('codex-cli', 'edited', { text: withBase('Codex local.\n', '- Edited.\n'), base: { chosen: true, state: 'edited', own: 'Codex local.\n', copy: '- Edited.\n', leftPlain: false } }),
    ];
    setupBase(compareFiles);
    draw();
    assert.ok(findById(rendered, 'shared-compare'));
    assert.equal('disabled' in findById(rendered, 'base-from-claude-cli')!.attrs, true, 'active comparison disables Replace with CLAUDE.md');
    assert.equal(findById(rendered, 'base-from-claude-cli')!.attrs.title, 'Resolve the comparison above first.');
    assert.equal(findById(rendered, 'base-from-codex-cli'), undefined, 'file with edited shared block is not offered as Replace source');
  } finally {
    delete apiHooks.instructionDraft;
    delete apiHooks.applyBase;
    delete apiHooks.instructions;
    delete apiHooks.instructionBase;
    app.additions.clear();
    app.baseEdit = undefined;
    app.instructionEdit = undefined;
    app.outcome = undefined;
    setRenderer(() => {});
  }
});
