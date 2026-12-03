// Base instructions card (basecard.ts): shared symlinked files counted by distinct readers, older and missing copies left
// unfolded beside matching tools, and an opened matching fold staying open across a redraw.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HarnessId, InstructionFile } from '../src/types.ts';
import { findById, findNode, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';

let rendered: FakeNode | undefined;
const shownFiles: string[] = [];
installDom({ showFile: (path: string) => { shownFiles.push(path); } }, { userAgent: 'Macintosh', byId: id => findById(rendered, id) ?? null });

const { keepingFocus, state: app } = await import('../src/app.ts');
const { baseCard } = await import('../src/basecard.ts');
const { scrollIntoBox } = await import('../src/dom.ts');
const { instructionsPage } = await import('../src/instructionspage.ts');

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
  assert.match(outsideText, /Not in the file yet/);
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

test('Instructions leads with tool cards, keeps Base instructions reachable at top, and keeps a dirty base editor in place', () => {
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
  assert.ok(aboutIdx >= 0 && toolsIdx > aboutIdx && baseIdx > toolsIdx, `expected about (${aboutIdx}) < tools (${toolsIdx}) < base (${baseIdx})`);
  assert.ok(findById(children[aboutIdx], 'ins-about'), 'How these files are read stays inside #instructions-scroll');
  const goBase = findById(navBar, 'ins-go-base')!;
  assert.ok(goBase && !scroll.contains(goBase), 'Base instructions jump control lives in persistent .ins-nav-bar above scroller');
  assert.equal(textOf(goBase), 'Base instructions ↓');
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
  assert.ok(dirtyBaseIdx > dirtyChildren.findIndex(el => el.className.includes('ins-tool-cards')), 'dirty base card stays in place after tools');
  assert.equal((findById(dirtyChildren[dirtyBaseIdx], 'base-text') as FakeNode & { value?: string }).value, '- Shared edited draft.\n');
  app.baseEdit = undefined;
});

test('Base jump link carries actionable status with arrow and lands focus in locked, draft-panel, discard-confirm, and stale-save states', () => {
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
  assert.equal(textOf(waitingLink), 'Base instructions 1 edited copy · 1 file to update ↓');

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

test('An empty base reads Base instructions with its sentence behind a (?), and keeps "or start from:" with its file buttons in one group', () => {
  const own = (tool: HarnessId) => makeFile(tool, 'same', { base: { chosen: false, state: 'same', own: 'Own line.\n', copy: undefined, leftPlain: false } });
  const files = [own('claude-cli'), own('codex-cli')];
  setupBase(files);
  app.base!.text = '';
  rendered = baseCard(files) as unknown as FakeNode;
  assert.equal(textOf(findAll(rendered, el => el.className.includes('tool-title'))[0]), 'Base instructions');
  assert.equal(textOf(findById(rendered, 'base-info-card')), 'Written once, added to each tool you choose, below its own text.');
  assert.equal(findAll(rendered, el => el.className.includes('ins-readers')).length, 0, 'no standing sentence under the head');
  const starts = findAll(rendered, el => el.className.includes('base-starts'));
  assert.equal(starts.length, 1);
  assert.deepEqual((starts[0]!.children as FakeNode[]).map(el => el.attrs?.id ?? textOf(el)), ['or start from:', 'base-from-claude-cli', 'base-from-codex-cli']);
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
  const aboutLine = (scroll.children as FakeNode[])[0]!;
  assert.equal((aboutLine.children[0] as FakeNode).attrs.id, 'ins-about', '#ins-about remains first child of .ins-about-line inside #instructions-scroll');
  const jumpStrip = findNode(navBar, el => el.classList.contains('ins-jump-strip'));
  assert.ok(jumpStrip && !scroll.contains(jumpStrip), 'compact .ins-jump-strip sits in persistent .ins-nav-bar above #instructions-scroll');
  assert.deepEqual(findAll(jumpStrip, el => el.tag === 'button').map(el => [el.attrs.id, textOf(el)]), [
    ['ins-jump-claude-cli', 'Claude Code'],
    ['ins-jump-codex-cli', 'Codex'],
    ['ins-jump-opencode-cli', 'OpenCode'],
  ]);
  assert.equal(textOf(findById(navBar, 'ins-go-base')), 'Base instructions ↓');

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
