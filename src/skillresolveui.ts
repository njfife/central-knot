// Resolve skills on the Skills page: a one-line band above the list while skills need bringing into line, and the panel it
// opens, one row a skill, each with its choices (the copy to use, Skip, each link or shared folder to take over, which content
// becomes current), presets over all of them, a skill's SKILL.md one click away (filepanel.ts), and a preview of what Apply
// does, said before the click. The plan, the preview and the snapshot each skill is checked against are skillresolve.ts's; what
// Apply and its Undo do is skilltakeover.ts's (through app.ts resolveSkillsAction). The draft is the page's alone: a skill whose
// snapshot changed since its choice was made (a copy edited, a link pointed elsewhere, the newest no longer the newest) starts
// again from its first choice, and the panel says so; nothing chosen is ever carried onto what wasn't seen.
import { acting, rerender, resolveSkillsAction, shownPath, state, whyKindReadOnly, writeOff } from './app.ts';
import { button, closeButton, h, icon, type Child } from './dom.ts';
import { itemFile, pagePlace, placePanel, type FileMark } from './filepanel.ts';
import {
  blockedByChoice, canTakeSharedFor, defaultChoiceFor, eligibleLinksFor, goesWithShared, initialDraft, isPresetActive, previewResolution, resolvableSkills, withPreset,
  type OutsideDateCompare, type ResolvableSkill, type ResolvePreset, type SkillResolveChoice, type SkillResolveDraft,
} from './skillresolve.ts';
import type { HarnessId, HomeView } from './types.ts';
import { andList, toolName, toolShortNames } from './words.ts';

/** The panel's own state: open or not, for which home, the draft and the snapshot each choice was made on, rows opened, the band dismissed, and the skills whose choice started again. */
interface ResolveUi { open: boolean; home?: string; draft: SkillResolveDraft; seen: Record<string, string>; details: Set<string>; dismissed?: string; reset: string[] }
const ui: ResolveUi = { open: false, draft: {}, seen: {}, details: new Set(), reset: [] };
const filePlace = pagePlace('library', { panelId: 'skills-resolve-file', foundAndPlugins: true });
const short = (tool: HarnessId) => toolShortNames[tool] ?? toolName(tool);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Closes the panel and lets its draft go: opened again, it starts from the first choices. */
function close(): void {
  ui.open = false; ui.draft = {}; ui.seen = {}; ui.details.clear(); ui.reset = [];
  filePlace.view.openFile = undefined;
}
/** Another home: nothing of this one's carried over. */
export function forgetResolveUi(): void { close(); ui.home = undefined; ui.dismissed = undefined; }

/**
 * The draft for what is shown now: a skill's choice stays while its snapshot is the one it was made on. Closed, every skill starts
 * from its first choice (the newest copy where one is told, nothing taken over). Open, a skill new to the list, or whose snapshot
 * changed, is left as it is (Skip, nothing taken over: nothing is picked for a person who may have skipped it), and one that had a
 * choice is named in `reset`.
 */
function draftNow(home: string, skills: readonly ResolvableSkill[]): SkillResolveDraft {
  if (ui.home !== home) { close(); ui.home = home; ui.dismissed = undefined; }
  const first = initialDraft(skills), draft: SkillResolveDraft = {}, seen: Record<string, string> = {};
  for (const skill of skills) {
    const snapshot = JSON.stringify(skill.expected), was = ui.draft[skill.key];
    if (was && ui.seen[skill.key] === snapshot) draft[skill.key] = was;
    else {
      draft[skill.key] = ui.open ? defaultChoiceFor(skill) : first[skill.key]!;
      if (ui.open && was && JSON.stringify(was) !== JSON.stringify(draft[skill.key]) && !ui.reset.includes(skill.name)) ui.reset.push(skill.name);
    }
    seen[skill.key] = snapshot;
  }
  ui.draft = draft; ui.seen = seen;
  return draft;
}
/** One skill's choice changed by a click: the rest of its draft kept. */
function choose(skill: ResolvableSkill, patch: Partial<SkillResolveChoice>): void {
  const was = ui.draft[skill.key] ?? defaultChoiceFor(skill), next: SkillResolveChoice = { ...was, ...patch };
  if ('copy' in patch) {
    delete next.auto;
    if (!canTakeSharedFor(skill, next)) next.takeShared = false;
    const eligible = eligibleLinksFor(skill, next);
    next.takeLinks = next.takeLinks.filter(tool => eligible.includes(tool));
  }
  if (next.adopt === 'shared' && !next.takeShared) delete next.adopt;
  if (next.adopt && next.adopt !== 'shared' && !next.takeLinks.includes(next.adopt)) delete next.adopt;
  ui.draft = { ...ui.draft, [skill.key]: next };
  ui.reset = [];
  rerender();
}

/** How an outside copy compares with the current version, as a badge or an option says it. */
const cue = (compared?: OutsideDateCompare) => (compared === 'newer' ? 'newer' : compared === 'older' ? 'older' : compared === 'tied' ? 'same time' : compared === 'undated' ? 'differs' : '');
const badge = (text: string, tone: '' | 'ok' | 'warn' = '', title?: string) => h(`span.resolve-badge${tone ? `.resolve-badge-${tone}` : ''}`, title ? { title } : {}, text);
/** A row's checkbox, named for its skill too (`of`): the same words stand on every row. */
const check = (id: string, label: string, of: string, title: string, checked: boolean, disabled: boolean, onchange: (on: boolean) => void) =>
  h('label.resolve-check', { title },
    h('input', { type: 'checkbox', id, checked, disabled, 'aria-label': `${label}: ${of}`, onchange: (event: Event) => onchange((event.target as HTMLInputElement).checked) }),
    h('span', {}, label));

/** One skill's row in the panel: its name and file, what is so of it (badges), and its choices. */
function resolveRow(skill: ResolvableSkill, choice: SkillResolveChoice, disabled: boolean, marks: FileMark[]): HTMLElement {
  const mark = itemFile(filePlace, 'skills', skill.key, `resolve:${skill.key}`);
  if (mark) marks.push(mark);
  const badges: HTMLElement[] = [];
  if (skill.needsChoice) {
    const newest = skill.newest && skill.groups.find(group => group.hash === skill.newest!.hash);
    if (newest && choice.auto) badges.push(badge(`${andList(newest.tools.map(short))} newer`, 'ok', 'The newest copy: the others are kept as versions'));
    else if (typeof choice.copy === 'object') badges.push(badge('Choice set', 'ok'));
    // Skipped by the person where a newest copy is told; waiting for a choice only where none is.
    else badges.push(skill.newest ? badge('Skipped') : badge('Needs a choice', 'warn', skill.ambiguous));
  } else if (!skill.inLibrary) badges.push(badge('Found'));
  else if (skill.attention === 'optional') badges.push(badge('Matches Central Knot', '', 'Its copies outside hold Central Knot’s current version'));
  if (skill.shared) {
    const said = cue(skill.shared.compared);
    badges.push(badge(`Shared ${skill.shared.linkTo !== undefined ? 'link' : 'copy'}${said ? ` · ${said}` : ''}`, skill.shared.differs ? 'warn' : '', shownPath(skill.shared.path)));
  }
  for (const link of skill.links) {
    const said = cue(link.compared);
    badges.push(badge(`${short(link.tool)} link${said ? ` · ${said}` : ''}`, link.differs ? 'warn' : '', `${shownPath(link.path)} → ${shownPath(link.target)}`));
  }
  const controls: Child[] = [], waits = skill.needsChoice && choice.copy === 'skip';
  if (skill.needsChoice) {
    const value = typeof choice.copy === 'object' ? `${choice.copy.tool}:${choice.copy.hash}` : 'skip';
    controls.push(h('select.resolve-select', { id: `resolve-copy-${skill.key}`, 'aria-label': `Which copy of ${skill.name} every tool gets`, disabled,
      onchange: (event: Event) => {
        const picked = (event.target as HTMLSelectElement).value;
        if (picked === 'skip') { choose(skill, { copy: 'skip', takeShared: false, takeLinks: [] }); return; }
        const [tool, hash] = picked.split(':') as [HarnessId, string];
        choose(skill, { copy: { tool, hash } });
      } },
    h('option', { value: 'skip', selected: value === 'skip' }, 'Skip'),
    ...skill.groups.map(group => {
      const at = `${group.tool}:${group.hash}`, newest = skill.newest?.hash === group.hash ? ' (newer)' : '';
      const blocked = group.blocked.length ? ` (not ${group.blocked.map(each => short(each.tool)).join('/')})` : '', from = group.outsideNotes.length ? ` · ${group.outsideNotes[0]}` : '';
      // A copy that would go over a folder holding what no version keeps can't be picked: its option says why.
      return h('option', { value: at, selected: value === at, disabled: !!group.overwrites, ...(group.overwrites ? { title: group.overwrites } : {}) },
        `Use ${andList(group.tools.map(short))}${from}${newest}${blocked}${group.overwrites ? ' (would go over files of yours)' : ''}`);
    })));
  } else if (skill.uniform) {
    const forced = choice.takeShared || choice.takeLinks.length > 0;
    controls.push(check(`resolve-add-${skill.key}`, 'Add to Central Knot', skill.name, forced ? 'Taking a copy over adds it first' : `Add ${skill.name} to Central Knot, on in every tool`,
      forced || choice.copy === 'add', disabled || forced, on => choose(skill, { copy: on ? 'add' : 'skip' })));
  }
  if (skill.shared) {
    const what = skill.shared.linkTo !== undefined ? 'link' : 'folder', can = canTakeSharedFor(skill, choice);
    const blocked = blockedByChoice(skill, choice).filter(tool => skill.shared!.tools.includes(tool) || skill.shared!.links.some(link => link.tool === tool));
    const does = what === 'link' ? `Take out the link at ${shownPath(skill.shared.path)} (what it leads to stays as it is)` : `Move the folder at ${shownPath(skill.shared.path)} into Central Knot’s keeping`;
    controls.push(check(`resolve-shared-${skill.key}`, `Take over shared ${what === 'link' ? 'link' : 'copy'}`, skill.name,
      !can ? (waits ? 'Choose a copy first' : `${andList(blocked.map(toolName))} can’t load the chosen copy`) : `${does} and give each tool that read it Central Knot’s copy; Undo puts it back`,
      choice.takeShared, disabled || !can, on => choose(skill, { takeShared: on, takeLinks: on ? choice.takeLinks.filter(tool => !skill.links.some(link => link.tool === tool && goesWithShared(skill, link))) : choice.takeLinks })));
  }
  const eligible = eligibleLinksFor(skill, choice);
  for (const link of skill.links) {
    const withShared = choice.takeShared && goesWithShared(skill, link), ok = eligible.includes(link.tool);
    controls.push(check(`resolve-link-${skill.key}-${link.tool}`, withShared ? `${short(link.tool)} link (with the shared copy)` : `Take over ${short(link.tool)} link`, skill.name,
      withShared ? 'It leads to the shared copy, and goes with it' : waits ? 'Choose a copy first' : !ok ? `${toolName(link.tool)} can’t load the chosen copy` : `Replace ${toolName(link.tool)}’s link with Central Knot’s copy; ${shownPath(link.target)} stays as it is, and Undo makes the link again`,
      withShared || choice.takeLinks.includes(link.tool), disabled || withShared || !ok,
      on => choose(skill, { takeLinks: on ? [...new Set([...choice.takeLinks, link.tool])] : choice.takeLinks.filter(tool => tool !== link.tool) })));
  }
  if (skill.inLibrary) {
    const options: { value: 'shared' | HarnessId; label: string }[] = [
      ...(choice.takeShared && skill.shared?.differs && skill.shared.adoptable ? [{ value: 'shared' as const, label: `Use the shared copy${cue(skill.shared.compared) ? ` (${cue(skill.shared.compared)})` : ''}` }] : []),
      ...skill.links.filter(link => link.differs && link.adoptable && choice.takeLinks.includes(link.tool) && !(choice.takeShared && goesWithShared(skill, link)))
        .map(link => ({ value: link.tool, label: `Use ${short(link.tool)}’s link${cue(link.compared) ? ` (${cue(link.compared)})` : ''}` })),
    ];
    if (options.length) {
      const value = choice.adopt && options.some(option => option.value === choice.adopt) ? choice.adopt : 'library';
      controls.push(h('select.resolve-select.resolve-select-compact', { id: `resolve-source-${skill.key}`, 'aria-label': `Which content of ${skill.name} stays current`, disabled,
        onchange: (event: Event) => { const picked = (event.target as HTMLSelectElement).value; choose(skill, { adopt: picked === 'library' ? undefined : picked as 'shared' | HarnessId }); } },
      h('option', { value: 'library', selected: value === 'library' }, 'Keep Central Knot’s'),
      ...options.map(option => h('option', { value: option.value, selected: value === option.value }, option.label))));
    }
  }
  const opened = ui.details.has(skill.key);
  controls.push(h('button.inline-link.resolve-detail-btn', { type: 'button', id: `resolve-details-${skill.key}`, 'aria-expanded': String(opened), 'aria-label': `${opened ? 'Hide' : 'Show'} details of ${skill.name}`,
    onclick: () => { if (opened) ui.details.delete(skill.key); else ui.details.add(skill.key); rerender(); } }, opened ? 'Hide details' : 'Details'));
  return h('div.resolve-row', { 'data-resolve-key': skill.key },
    h('div.resolve-row-main', {},
      h('div.resolve-row-info', {}, h('span.resolve-row-name', {}, h('strong', {}, skill.name), mark?.mark ?? null), badges.length ? h('span.resolve-badges', {}, ...badges) : null),
      h('div.resolve-row-controls', {}, ...controls)),
    skill.ambiguous && typeof choice.copy !== 'object' ? h('p.resolve-why', {}, icon('triangle-alert', 12, 'tone-warning'), h('span', {}, skill.ambiguous)) : null,
    opened ? h('div.resolve-details', { id: `resolve-detail-box-${skill.key}` }, ...detailLines(skill)) : null);
}

/** A row's details, behind its Details: each copy's tools, time and first line; where the shared copy and each link are, and what Undo puts back. */
function detailLines(skill: ResolvableSkill): HTMLElement[] {
  const when = (at?: number) => (at === undefined ? 'no time' : new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
  const line = (head: string, text: string) => h('div.resolve-detail-line', {}, h('strong', {}, head), text);
  return [
    ...skill.groups.map(group => line(andList(group.tools.map(toolName)), ` (${when(group.at)})${group.summary ? ` — “${group.summary.length > 90 ? `${group.summary.slice(0, 89)}…` : group.summary}”` : ''}`
      + `${group.blocked.length ? ` ${andList(group.blocked.map(each => toolName(each.tool)))} can’t load it.` : ''}`)),
    ...(skill.shared ? [line(`Shared ${skill.shared.linkTo !== undefined ? 'link' : 'copy'}: `, `${shownPath(skill.shared.path)}, read by ${andList(skill.shared.tools.map(toolName))}`
      + `${skill.shared.links.length ? `; linked from ${andList(skill.shared.links.map(link => toolName(link.tool)))}` : ''}. ${skill.shared.linkTo !== undefined ? 'Taking it over takes the link out; what it leads to stays as it is' : 'Taking it over moves it into Central Knot’s keeping as it is'}; Undo puts it back.`)] : []),
    ...skill.links.map(link => line(`${toolName(link.tool)} link: `, `${shownPath(link.path)} → ${shownPath(link.target)}. Only the link is replaced; what it leads to stays as it is, and Undo makes the link again.`)),
  ];
}

/** What Apply does, said before it: how many skills, the tools written and how often, versions kept, links replaced, shared folders moved, and the skills left. */
function previewLines(preview: ReturnType<typeof previewResolution>): HTMLElement[] {
  const lines: HTMLElement[] = [];
  if (ui.reset.length) lines.push(h('p.resolve-preview-line.resolve-preview-warn', {}, icon('triangle-alert', 12, 'tone-warning'),
    h('span', {}, `${andList(ui.reset)} changed since you chose, so ${ui.reset.length === 1 ? 'its choice starts' : 'their choices start'} again: look before you apply.`)));
  if (!preview.active) {
    lines.push(h('p.resolve-preview-line', {}, `Nothing chosen yet.${preview.ambiguousSkipped ? ` ${count(preview.ambiguousSkipped, 'skill waits', 'skills wait')} for a choice of copy.` : ''}`));
    return lines;
  }
  const writes = preview.writes.map(([tool, times]) => `${short(tool)} ${times}`);
  lines.push(h('p.resolve-preview-line', {}, `${[`Applies to ${count(preview.active, 'skill', 'skills')}`, writes.length ? `writes: ${writes.join(', ')}` : 'writes no tool',
    preview.adopted ? `makes ${count(preview.adopted, 'copy outside', 'copies outside')} current` : '', preview.versionsKept ? `keeps ${count(preview.versionsKept, 'copy', 'copies')} it replaces as versions` : '',
    preview.skipped ? `leaves ${preview.skipped}${preview.ambiguousSkipped ? ` (${preview.ambiguousSkipped} waiting for a choice)` : ''}` : ''].filter(Boolean).join(' · ')}.`));
  if (preview.links.length) lines.push(h('p.resolve-preview-line', {}, icon('link-2', 12),
    h('span', {}, `Replaces ${count(preview.links.length, 'link', 'links')} with Central Knot’s copy; what ${preview.links.length === 1 ? 'it leads' : 'they lead'} to stays as it is. Undo makes ${preview.links.length === 1 ? 'it' : 'them'} again.`)));
  const folders = preview.shared.filter(each => !each.isLink), links = preview.shared.filter(each => each.isLink), linked = preview.shared.reduce((sum, each) => sum + each.linked.length, 0);
  if (preview.shared.length) lines.push(h('p.resolve-preview-line.resolve-preview-warn', {}, icon('triangle-alert', 12, 'tone-warning'),
    h('span', {}, `${[folders.length ? `Moves ${count(folders.length, 'folder', 'folders')} of ${shownPath(preview.shared[0]!.path.replace(/[\\/][^\\/]+$/, ''))} into Central Knot’s keeping, as ${folders.length === 1 ? 'it is' : 'they are'}` : '',
      links.length ? `takes out ${count(links.length, 'link', 'links')} in ${shownPath(preview.shared.find(each => each.isLink)!.path.replace(/[\\/][^\\/]+$/, ''))} (what ${links.length === 1 ? 'it leads' : 'they lead'} to stays as it is)` : '',
      linked ? `takes out ${count(linked, 'link', 'links')} to ${preview.shared.length === 1 ? 'it' : 'them'} in tools’ folders` : ''].filter(Boolean).join(', and ').replace(/^t/, 'T')}: other apps that read that folder won’t find ${preview.shared.length === 1 ? 'it' : 'them'} there until you undo it.`)));
  return lines;
}

/** The band's line while the panel is closed: how many skills, and what they wait for. */
function summary(skills: readonly ResolvableSkill[]): string {
  const choices = skills.filter(skill => skill.needsChoice), newer = choices.filter(skill => skill.newest).length;
  const links = skills.reduce((sum, skill) => sum + skill.links.length, 0), shared = skills.filter(skill => skill.shared).length;
  const parts = [newer ? count(newer, 'newer copy', 'newer copies') : '', choices.length - newer ? `${choices.length - newer} waiting for a choice` : '',
    links ? count(links, 'link', 'links') : '', shared ? count(shared, 'shared copy', 'shared copies') : ''].filter(Boolean);
  return `${count(skills.length, 'skill needs', 'skills need')} bringing into line: ${parts.join(', ')}.`;
}

/**
 * Resolve skills above the Skills list: its band, or its panel once opened. None on a tool's tab, where Skills isn't listed,
 * where this home can't be written, or with nothing to offer; on All, none where every skill offered already matches, nor for
 * one skill whose only question is which copy to take (its own row asks it), until the panel is open.
 */
export function skillsResolveBand(t: { tool?: string; kinds: readonly string[] }, home: HomeView | undefined = state.home): HTMLElement | null {
  if (!home || t.tool || !t.kinds.includes('skills') || !home.sync.access.allowed || home.sync.gate.state === 'stopped' || home.skills.gate.state === 'stopped') return null;
  const skills = resolvableSkills(home);
  if (!skills.length) { if (ui.open) close(); return null; }
  const draft = draftNow(home.home, skills), disabled = !!writeOff(!!whyKindReadOnly(home, 'skills'));
  const align = skills.filter(skill => skill.attention === 'align'), key = skills.map(skill => `${skill.key}:${skill.attention}`).join('|');
  const open = () => { ui.open = true; ui.reset = []; rerender(); };
  if (!ui.open) {
    // Nothing that differs or waits for a choice (only found skills each tool has the same, or copies matching Central Knot's): the band may be dismissed.
    const quiet = align.every(skill => !skill.inLibrary && !skill.needsChoice);
    if (quiet && (ui.dismissed === key || (!align.length && t.kinds.length > 1))) return null;
    const rowAsks = skills.length === 1 && !skills[0]!.shared && !skills[0]!.links.length;
    if (rowAsks && t.kinds.length > 1) return null;
    const text = align.length ? summary(align) : `${count(skills.length, 'skill has', 'skills have')} a shared copy or a link that matches Central Knot: taking ${skills.length === 1 ? 'it' : 'them'} over is up to you.`;
    return h('div.band.resolve-band', { id: 'skills-resolve-band', role: 'region', 'aria-label': 'Resolve skills' }, icon('layers', 14), h('span.band-text', {}, text),
      button({ variant: 'outline', size: 'small', label: align.length ? 'Resolve skills' : 'Look…', id: 'skills-resolve-open', disabled, onclick: open }),
      quiet ? closeButton(() => { ui.dismissed = key; rerender(); }, { id: 'skills-resolve-dismiss', label: 'Dismiss' }) : null);
  }
  const preview = previewResolution(skills, draft, home), marks: FileMark[] = [];
  const rows = skills.map(skill => resolveRow(skill, draft[skill.key] ?? defaultChoiceFor(skill), disabled, marks));
  const opened = placePanel(filePlace, marks);
  if (opened) rows.find(row => row.getAttribute('data-resolve-key') === opened.mark.occurrenceId?.replace(/^resolve:/, ''))?.append(h('div.resolve-file-wrap', {}, opened.panel));
  const preset = (which: ResolvePreset) => { ui.draft = withPreset(skills, draft, which); ui.reset = []; rerender(); };
  const newest = skills.filter(skill => skill.newest).length;
  const links = skills.reduce((sum, skill) => sum + eligibleLinksFor(skill, draft[skill.key] ?? defaultChoiceFor(skill)).length, 0);
  const shared = skills.filter(skill => canTakeSharedFor(skill, draft[skill.key] ?? defaultChoiceFor(skill))).length;
  // Off, a preset says why: each link goes with a shared copy picked, the chosen copy won't load in those tools, or a copy waits to be chosen first.
  const choiceOf = (skill: ResolvableSkill) => draft[skill.key] ?? defaultChoiceFor(skill);
  const linksWithShared = skills.some(skill => choiceOf(skill).takeShared && skill.links.some(link => goesWithShared(skill, link)));
  const offTitle = (which: 'links' | 'shared') => {
    const waits = skills.some(skill => (which === 'links' ? skill.links.length > 0 : !!skill.shared) && skill.needsChoice && choiceOf(skill).copy === 'skip');
    const incompatible = skills.some(skill => {
      const blocked = blockedByChoice(skill, choiceOf(skill));
      return which === 'links' ? skill.links.some(link => blocked.includes(link.tool))
        : !!skill.shared && [...skill.shared.tools, ...skill.shared.links.map(link => link.tool)].some(tool => blocked.includes(tool));
    });
    if (which === 'links' && linksWithShared && !waits && !incompatible) return 'Each link goes with a shared copy you picked';
    if (incompatible && !waits) return 'The chosen copy can’t be loaded by those tools';
    if (incompatible && waits) return 'Choose a loadable copy first';
    return 'Choose a copy first';
  };
  const toggle = (id: string, label: string, n: number, on: boolean, title: string, which: 'links' | 'shared') => button({ variant: 'outline', size: 'micro', id, label: `${label} (${n})`,
    disabled: disabled || !n, attrs: { 'aria-pressed': String(on), title: n ? title : offTitle(which) }, onclick: () => preset(which) });
  return h('section.resolve-panel', { id: 'skills-resolve-panel', 'aria-label': 'Resolve skills' },
    h('div.resolve-head', {},
      h('div.resolve-head-title', { title: 'Nothing changes until Apply. A skill whose copies’ times don’t tell the newest waits for your choice.' },
        icon('layers', 15), h('strong', {}, `Resolve skills (${skills.length})`)),
      h('div.resolve-presets', {},
        newest ? button({ variant: 'outline', size: 'micro', id: 'resolve-preset-newest', disabled, label: `Use newest (${newest})`,
          attrs: { title: 'Pick the newest copy where times tell one apart; the others stay as you set them' }, onclick: () => preset('newest') }) : null,
        skills.some(skill => skill.links.length) ? toggle('resolve-preset-links', 'Include links', links, isPresetActive(skills, draft, 'links'), 'Take over every link: what each leads to stays as it is; Undo makes them again', 'links') : null,
        skills.some(skill => skill.shared) ? toggle('resolve-preset-shared', 'Include shared', shared, isPresetActive(skills, draft, 'shared'), 'Take over every shared copy: other apps stop finding them there until you undo it', 'shared') : null,
        button({ variant: 'ghost', size: 'micro', id: 'resolve-preset-skip', disabled, label: 'Skip all', onclick: () => preset('skip-all') }),
        closeButton(() => { close(); rerender(); }, { id: 'skills-resolve-close' }))),
    h('div.resolve-list', { id: 'skills-resolve-list' }, ...rows),
    h('div.resolve-foot', {},
      h('div.resolve-preview', { id: 'skills-resolve-preview', 'aria-live': 'polite' }, ...previewLines(preview)),
      h('div.resolve-actions', {},
        button({ variant: 'ghost', size: 'small', id: 'resolve-cancel', label: 'Cancel', disabled: !!acting(), onclick: () => { close(); rerender(); } }),
        button({ variant: 'primary', size: 'small', id: 'resolve-apply', label: preview.active ? `Apply (${preview.active})` : 'Apply', disabled: disabled || !preview.active,
          // Before the page reads the home again: what Apply or its Undo changed is no change to warn of.
          onclick: () => void resolveSkillsAction(preview.plan, result => { if (!result.stopped && result.items.every(item => item.status === 'done')) close(); else { ui.draft = {}; ui.seen = {}; ui.reset = []; } },
            () => { ui.draft = {}; ui.seen = {}; ui.reset = []; }) }))));
}
