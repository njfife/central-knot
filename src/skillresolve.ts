// Resolve skills, the plan: pure (no DOM, no files), read by the page (skillresolveui.ts) and by main (skilltakeover.ts
// resolveSkills checks each skill's snapshot against a fresh read with the same snapshotOf). From the Skills page's rows
// (types.ts LibraryFacts) it finds the skills to bring into line across the managed tools: found ones whose copies differ (a copy
// to choose; "newest" picked by itself only where library.ts latestCopy tells one and every tool that can load any of the copies
// loads it), and found or On ones that a tool has through a link or a folder in ~/.agents/skills Central Knot can manage
// (types.ts SkillWay without `refused`). A person's choices for each are a draft (SkillResolveChoice); previewResolution says
// what Apply will do and builds the plan it sends (types.ts SkillResolvePlanItem). What each step does is the engine's:
// skilltakeover.ts's header. Not here: the panel (skillresolveui.ts), and whether a copy can be taken over (skills.ts takeRefusal,
// read here as `refused`).
import { currentIndex, latestCopy, type LibraryItem } from './library.ts';
import type { HarnessId, HomeView, LibraryFacts, LibraryView, SkillResolvePlanItem, SkillSnapshot } from './types.ts';
import { toolName } from './words.ts';

/** How an outside copy's time compares with the current version's (by latestCopy's rule); `undated` where either has none. */
export type OutsideDateCompare = 'newer' | 'older' | 'tied' | 'undated';

/** One content among a found skill's copies: the tools holding it, the one Add takes it from (`tool`), and the copies it can't be (`blocked`). */
export interface ResolveCopyGroup {
  hash: string; tools: HarnessId[]; tool: HarnessId; summary: string; at?: number;
  /** The managed tools that can't load this content though they could load another (types.ts LibraryFacts choiceAllBlocks). */
  blocked: { tool: HarnessId; reason: string }[];
  /** "Shared copy" or "Via link" where a tool holds it outside its own folder. */
  outsideNotes: string[];
  /** Why this copy can't be the one every tool takes, if so: a tool's own copy it would go over holds what no version keeps (a .git, an editor's leftover). */
  overwrites?: string;
}
/** A link in a tool's own folder Central Knot can manage, and how it compares with the current version. */
export interface ResolveLink { tool: HarnessId; path: string; linkTo: string; target: string; hash: string; differs: boolean; compared?: OutsideDateCompare; adoptable: boolean }
/** A folder (or a link) in the shared skills folder Central Knot can manage: the tools that read it, the links to it that go with it. */
/** `adoptable` (here and on ResolveLink): every tool the skill is in can load what it holds, so it may be made the current version. */
export interface ResolveShared { tools: HarnessId[]; path: string; folder: string; hash: string; linkTo?: string; links: { tool: HarnessId; path: string; linkTo: string }[]; differs: boolean; compared?: OutsideDateCompare; adoptable: boolean }

/** One skill Resolve skills offers. `attention`: 'align' where something differs or waits for a choice; 'optional' where its outside copies hold the current version already. */
export interface ResolvableSkill {
  key: string; name: string; description: string;
  inLibrary: boolean; libraryHash?: string;
  attention: 'align' | 'optional';
  /** Found, its copies differing: a copy to choose (or Skip). */
  needsChoice: boolean;
  /** Found, its copies the same: the copy Add takes. */
  uniform?: { tool: HarnessId; hash: string };
  groups: ResolveCopyGroup[];
  /** The newest copy, where one can be picked by itself; else why not (`ambiguous`). */
  newest?: { tool: HarnessId; hash: string };
  ambiguous?: string;
  shared?: ResolveShared;
  links: ResolveLink[];
  expected: SkillSnapshot;
  fact: LibraryFacts;
}

/** A person's choice for one skill. `copy`: a found skill's (Skip, Add for the same copies, or the copy chosen; `auto`: picked as newest, not by him); `adopt`: the outside copy whose content becomes current. */
export interface SkillResolveChoice {
  copy: 'skip' | 'add' | 'keep' | { tool: HarnessId; hash: string };
  auto?: true;
  takeShared: boolean;
  takeLinks: HarnessId[];
  adopt?: 'shared' | HarnessId;
}
export type SkillResolveDraft = Record<string, SkillResolveChoice>;
export type ResolvePreset = 'all' | 'newest' | 'links' | 'shared' | 'skip-all';

/** What Apply will do, said before it (counts and names), and the plan it sends. */
export interface SkillResolvePreview {
  plan: SkillResolvePlanItem[];
  active: number; skipped: number; ambiguousSkipped: number;
  adds: string[];
  /** Tools written, by how many skills, in the managed tools' order. */
  writes: [HarnessId, number][];
  versionsKept: number;
  links: { name: string; tool: HarnessId; path: string }[];
  /** Each shared entry taken over: a folder moved, or a link there taken out (`isLink`), with the links to it in tools' folders that go with it (`linked`). */
  shared: { name: string; path: string; isLink: boolean; readers: HarnessId[]; linked: HarnessId[] }[];
  adopted: number;
}

// ---------- What the page saw ----------

/** The tools a row's plan has a change no pass has taken in yet: an edit, or a copy deleted by hand (library.ts pendingChanges). */
const pendingOf = (fact: LibraryFacts): HarnessId[] => [...(fact.edited ?? []), ...(fact.plan?.turnedOffBy ? [fact.plan.turnedOffBy] : [])];

/**
 * One skill as Resolve skills saw it: the managed tools; the item (On, version, kept out of); each tool's copy (what it holds,
 * where, when it changed); how each has it another way, whole (a copy outside, its links, why it won't be taken over); which
 * can't be read for sure; the skills folders it is in or reached through (`folders`, the view's, narrowed to its tools and, where
 * a tool reads the shared copy, the shared folder); the newest copy; changes waiting. Apply refuses a skill whose snapshot, from a
 * fresh read just before its steps, differs (skilltakeover.ts resolveSkills).
 */
export function snapshotOf(fact: LibraryFacts, managed: readonly HarnessId[], item: LibraryItem | undefined, folders: LibraryView['folders']): SkillSnapshot {
  const live = item && !item.deleted ? item : undefined, click = fact.takeInAnswers?.click;
  const copies: SkillSnapshot['copies'] = {}, way: SkillSnapshot['way'] = {}, unseen: SkillSnapshot['unseen'] = {}, roots: SkillSnapshot['folders']['roots'] = {}, cannot: SkillSnapshot['cannot'] = {};
  for (const tool of managed) {
    const copy = fact.copies[tool] ?? fact.linkedCopies?.[tool], other = fact.way?.[tool];
    if (copy) copies[tool] = { hash: copy.hash, ...(copy.directory ? { directory: copy.directory } : {}), modified: copy.modified, ...(copy.leftOut ? { leftOut: copy.leftOut } : {}) };
    if (other) way[tool] = other;
    if (fact.unseen?.[tool]) unseen[tool] = fact.unseen[tool];
    if (fact.cannot?.[tool]) cannot[tool] = fact.cannot[tool];
    roots[tool] = folders?.roots[tool] ?? {};
  }
  const shared = Object.values(way).some(each => each?.kind === 'shared') ? folders?.shared : undefined;
  return { managed: [...managed], ...(live ? { item: { on: live.on, hash: live.hash, except: [...live.except] } } : {}), copies, way, unseen,
    folders: { roots, ...(shared ? { shared } : {}) }, cannot, ...(fact.choiceWrites ? { choiceWrites: fact.choiceWrites } : {}),
    ...(click && 'wait' in click && click.latest ? { latest: click.latest } : {}), pending: pendingOf(fact) };
}
export const sameSnapshot = (one: SkillSnapshot, other: SkillSnapshot) => JSON.stringify(one) === JSON.stringify(other);

// ---------- The skills offered ----------

/** How an outside copy's time compares with the item's current version, by latestCopy's one rule. */
function compared(item: LibraryItem, way: { hash: string; at: number }): OutsideDateCompare {
  const current = item.versions[currentIndex(item)], at = current ? Date.parse(current.at) : NaN;
  if (Number.isNaN(at) || Number.isNaN(way.at)) return 'undated';
  const { latest } = latestCopy([{ hash: item.hash, at }, { hash: way.hash, at: way.at }]);
  return latest === way.hash ? 'newer' : latest === item.hash ? 'older' : 'tied';
}

/** A found skill's contents, one group each, with the tool Add takes it from (its own copy before a link's or the shared one). */
function groupsOf(fact: LibraryFacts, managed: readonly HarnessId[]): ResolveCopyGroup[] {
  const byHash = new Map<string, HarnessId[]>();
  for (const tool of managed) {
    const copy = fact.copies[tool] ?? fact.linkedCopies?.[tool];
    if (copy) byHash.set(copy.hash, [...(byHash.get(copy.hash) ?? []), tool]);
  }
  return [...byHash].map(([hash, tools]) => {
    const tool = tools.find(each => !!fact.copies[each]) ?? tools[0]!, copy = (fact.copies[tool] ?? fact.linkedCopies?.[tool])!;
    const times = tools.map(each => Date.parse((fact.copies[each] ?? fact.linkedCopies?.[each])!.modified)).filter(at => !Number.isNaN(at));
    const notes = [...new Set(tools.filter(each => !fact.copies[each]).map(each => (fact.way?.[each]?.kind === 'shared' ? 'Shared copy' : 'Via link')))];
    const blocked = fact.choiceAllBlocks?.[tool] ?? [];
    const over = managed.find(each => { const own = fact.copies[each]; return !!own && own.hash !== hash && !!own.leftOut && !fact.anotherWay?.[each] && !blocked.some(block => block.tool === each); });
    const overwrites = over && `${toolName(over)}’s copy holds ${fact.copies[over]!.leftOut}, which this copy would go over`;
    return { hash, tools, tool, summary: copy.summary, ...(times.length ? { at: Math.min(...times) } : {}), blocked, outsideNotes: notes, ...(overwrites ? { overwrites } : {}) };
  });
}

/**
 * The skills Resolve skills offers, from the Skills page's rows: found ones whose copies differ; found ones a tool has through a
 * link or a shared folder Central Knot can manage; On ones a tool has so. Never an Off or deleted one, one a tool can't be read for
 * sure in, one with a change no pass has taken in yet, or one whose found copies wait for anything but a choice.
 */
export function resolvableSkills(home: HomeView): ResolvableSkill[] {
  const { items, library } = home.skills, managed = home.sync.managed, out: ResolvableSkill[] = [];
  for (const fact of items) {
    const stored = library[fact.key], item = stored && !stored.deleted ? stored : undefined, click = fact.takeInAnswers?.click;
    // A deleted one's tombstone is no item: its copies are found again.
    if ((item && !item.on) || Object.keys(fact.unseen ?? {}).length || pendingOf(fact).length) continue;
    if (!item && (!click || 'leave' in click)) continue;
    let shared: ResolveShared | undefined;
    const links: ResolveLink[] = [], loads = (cannot?: HarnessId[]) => !(cannot ?? []).some(tool => !(item?.except ?? []).includes(tool));
    for (const tool of managed) {
      const way = fact.way?.[tool];
      if (way?.kind === 'shared' && !way.refused) {
        if (!shared) shared = { tools: [], path: way.path, folder: way.path.split(/[\\/]/).at(-1)!, hash: way.hash, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}), links: way.links, adoptable: loads(way.cannot),
          differs: !!item && way.hash !== item.hash, ...(item && way.hash !== item.hash ? { compared: compared(item, way) } : {}) };
        if (way.path === shared.path) shared.tools.push(tool);
      } else if (way?.kind === 'link' && !way.refused) {
        const differs = !!item && way.hash !== item.hash;
        links.push({ tool, path: way.path, linkTo: way.linkTo, target: way.target, hash: way.hash, differs, adoptable: loads(way.cannot), ...(item && differs ? { compared: compared(item, way) } : {}) });
      }
    }
    const needsChoice = !item && !!click && 'wait' in click;
    if (!needsChoice && !shared && !links.length) continue;
    const groups = needsChoice ? groupsOf(fact, managed) : [];
    const latest = click && 'wait' in click ? groups.find(group => group.hash === click.latest) : undefined;
    const ambiguous = !needsChoice || (latest && !latest.blocked.length && !latest.overwrites) ? undefined
      : latest?.overwrites ? `${latest.overwrites}: choose a copy.`
      : latest ? `The newest copy can’t be loaded by ${latest.blocked.map(each => toolName(each.tool)).join(', ')}: choose a copy.`
        : groups.some(group => group.at === undefined) ? 'The copies have no times to tell which is newest: choose a copy.'
          : 'The copies were changed within a second of each other: choose a copy.';
    out.push({
      key: fact.key, name: fact.name, description: fact.description, inLibrary: !!item, ...(item ? { libraryHash: item.hash } : {}),
      attention: !item || shared?.differs || links.some(link => link.differs) ? 'align' : 'optional', needsChoice,
      ...(!item && click && 'take' in click ? { uniform: { tool: click.take.harness, hash: click.take.hash } } : {}),
      groups, ...(latest && !latest.blocked.length && !latest.overwrites ? { newest: { tool: latest.tool, hash: latest.hash } } : {}), ...(ambiguous ? { ambiguous } : {}),
      // The snapshot names the tools as the skills' view does, as main's fresh read of it will (skilltakeover.ts resolveSkills).
      ...(shared ? { shared } : {}), links, expected: snapshotOf(fact, home.skills.tools ?? managed, item, home.skills.folders), fact,
    });
  }
  return out;
}

// ---------- A person's choices ----------

/** A skill left as it is: Skip, nothing taken over. */
export const defaultChoiceFor = (skill: ResolvableSkill): SkillResolveChoice => ({ copy: skill.inLibrary ? 'keep' : 'skip', takeShared: false, takeLinks: [] });
/** Tools that can't load the copy chosen for a found skill whose copies differ (empty for a library skill or before a copy is chosen). */
export function blockedByChoice(skill: ResolvableSkill, choice: SkillResolveChoice): HarnessId[] {
  if (!skill.needsChoice || typeof choice.copy !== 'object') return [];
  const chosenHash = choice.copy.hash;
  return skill.groups.find(group => group.hash === chosenHash)?.blocked.map(each => each.tool) ?? [];
}
/** Whether the shared folder can be picked: there is one, no copy waits to be chosen, and every tool losing it can load the copy chosen. */
export function canTakeSharedFor(skill: ResolvableSkill, choice: SkillResolveChoice): boolean {
  if (!skill.shared || (skill.needsChoice && choice.copy === 'skip')) return false;
  const blocked = blockedByChoice(skill, choice);
  return ![...skill.shared.tools, ...skill.shared.links.map(link => link.tool)].some(tool => blocked.includes(tool));
}
/** Whether a link goes with the shared folder, where that is picked: it leads there. */
export const goesWithShared = (skill: ResolvableSkill, link: ResolveLink) => !!skill.shared?.links.some(each => each.tool === link.tool && each.path === link.path);
/** The links that can be picked: none before a copy is chosen or where its tool can't load the copy chosen; else each not going with a picked shared folder. */
export function eligibleLinksFor(skill: ResolvableSkill, choice: SkillResolveChoice): HarnessId[] {
  if (skill.needsChoice && choice.copy === 'skip') return [];
  const blocked = blockedByChoice(skill, choice);
  return skill.links.filter(link => !blocked.includes(link.tool) && !(choice.takeShared && goesWithShared(skill, link))).map(link => link.tool);
}

/** The draft a panel starts with: the newest copy where one can be picked by itself, nothing else; no copy outside taken over. */
export function initialDraft(skills: readonly ResolvableSkill[]): SkillResolveDraft {
  return Object.fromEntries(skills.map(skill => [skill.key, { ...defaultChoiceFor(skill), ...(skill.newest ? { copy: { ...skill.newest }, auto: true as const } : {}) }]));
}

/** Add all can use an existing version or a person's choice. Only pick a found copy automatically if every tool can load it. */
export function readyForAll(skill: ResolvableSkill, choice: SkillResolveChoice): boolean {
  if (skill.uniform) return !skill.fact.choiceAllBlocks?.[skill.uniform.tool]?.length;
  return skill.inLibrary || !!skill.newest || typeof choice.copy === 'object';
}

/** After one row changes or a preset runs, keep the eligible selections, or fill them all. A link to a selected
 * shared folder goes with it once. If the person picked that link's version, keep that same content current. */
export function withEligibleCopies(skill: ResolvableSkill, choice: SkillResolveChoice, all = false): SkillResolveChoice {
  const takeShared = (all || choice.takeShared) && canTakeSharedFor(skill, choice);
  const eligible = eligibleLinksFor(skill, { ...choice, takeShared });
  const next = { ...choice, takeShared, takeLinks: all ? eligible : choice.takeLinks.filter(tool => eligible.includes(tool)) };
  if (choice.adopt === 'shared' && !takeShared) delete next.adopt;
  if (choice.adopt && choice.adopt !== 'shared' && !next.takeLinks.includes(choice.adopt)) {
    if (takeShared && skill.links.some(link => link.tool === choice.adopt && goesWithShared(skill, link))) next.adopt = 'shared';
    else delete next.adopt;
  }
  return next;
}

/** Whether every eligible link or shared copy is selected. */
export function isPresetActive(skills: readonly ResolvableSkill[], draft: SkillResolveDraft, preset: 'links' | 'shared'): boolean {
  let any = false;
  for (const skill of skills) {
    const choice = draft[skill.key] ?? defaultChoiceFor(skill);
    if (preset === 'links') {
      const eligible = eligibleLinksFor(skill, choice);
      if (!eligible.length) continue;
      any = true;
      if (!eligible.every(tool => choice.takeLinks.includes(tool))) return false;
    } else if (canTakeSharedFor(skill, choice)) {
      any = true;
      if (!choice.takeShared) return false;
    }
  }
  return any;
}

/**
 * Add all fills missing choices and selects shared copies before links, so a link to a shared copy goes with it once.
 * Only Use newest replaces an explicit choice. Links and shared each toggle their group, and Skip all clears everything.
 * Selecting a link or shared copy adds a uniform skill automatically (previewResolution).
 */
export function withPreset(skills: readonly ResolvableSkill[], current: SkillResolveDraft, preset: ResolvePreset): SkillResolveDraft {
  const next: SkillResolveDraft = {}, allOn = preset === 'links' || preset === 'shared' ? isPresetActive(skills, current, preset) : false;
  for (const skill of skills) {
    const was = current[skill.key] ?? defaultChoiceFor(skill);
    let choice: SkillResolveChoice = { ...was };
    if (preset === 'skip-all') choice = defaultChoiceFor(skill);
    else if (preset === 'all' || preset === 'newest') {
      if (skill.newest && (preset === 'newest' || choice.copy === 'skip')) choice = { ...was, copy: { ...skill.newest }, auto: true };
    } else if (preset === 'links') {
      choice.takeLinks = allOn ? [] : eligibleLinksFor(skill, was);
    } else choice.takeShared = !allOn;
    next[skill.key] = withEligibleCopies(skill, choice, preset === 'all' && readyForAll(skill, choice));
  }
  return next;
}

// ---------- What Apply will do ----------

/** The managed tools in their order, with how many skills each is written for. */
const inOrder = (managed: readonly HarnessId[], counts: Map<HarnessId, number>): [HarnessId, number][] => managed.flatMap(tool => (counts.get(tool) ? [[tool, counts.get(tool)!] as [HarnessId, number]] : []));

/**
 * What Apply will do with the draft, and the plan it sends (skilltakeover.ts resolveSkills): each skill's steps in order (Add,
 * each Take over, the copy made current). The counts are said before the click; the writes by tool are the pass's rule as the
 * rows tell it (a tool kept out, held, or reading another tool's folder that will hold a copy is written nothing).
 */
export function previewResolution(skills: readonly ResolvableSkill[], draft: SkillResolveDraft, home: HomeView): SkillResolvePreview {
  const managed = home.sync.managed, readsFrom = home.skills.readsFrom ?? {}, counts = new Map<HarnessId, number>();
  const preview: SkillResolvePreview = { plan: [], active: 0, skipped: 0, ambiguousSkipped: 0, adds: [], writes: [], versionsKept: 0, links: [], shared: [], adopted: 0 };
  for (const skill of skills) {
    const choice = draft[skill.key] ?? defaultChoiceFor(skill), fact = skill.fact;
    const takeIn = skill.inLibrary ? undefined : typeof choice.copy === 'object' ? choice.copy
      : skill.uniform && (choice.copy === 'add' || choice.takeShared || choice.takeLinks.length) ? skill.uniform : undefined;
    const sharedOn = canTakeSharedFor(skill, choice) && choice.takeShared && (skill.inLibrary || !!takeIn);
    const eligible = eligibleLinksFor(skill, { ...choice, takeShared: sharedOn });
    const links = skill.inLibrary || takeIn ? skill.links.filter(link => choice.takeLinks.includes(link.tool) && eligible.includes(link.tool)) : [];
    if (!takeIn && !sharedOn && !links.length) { preview.skipped++; if (skill.needsChoice && !skill.newest) preview.ambiguousSkipped++; continue; }
    preview.active++;
    const steps: NonNullable<SkillResolvePlanItem['takeOver']> = [];
    if (sharedOn) steps.push({ tool: skill.shared!.tools[0]!, kind: 'shared', path: skill.shared!.path, hash: skill.shared!.hash, ...(skill.shared!.linkTo !== undefined ? { linkTo: skill.shared!.linkTo } : {}), links: skill.shared!.links });
    for (const link of links) steps.push({ tool: link.tool, kind: 'link', path: link.path, hash: link.hash, linkTo: link.linkTo });
    const adopt = !skill.inLibrary ? undefined : choice.adopt === 'shared' && sharedOn && skill.shared!.differs && skill.shared!.adoptable ? skill.shared!.tools[0]
      : choice.adopt && choice.adopt !== 'shared' && links.some(link => link.tool === choice.adopt && link.differs && link.adoptable) ? choice.adopt : undefined;
    preview.plan.push({ key: skill.key, name: skill.name, expected: skill.expected, ...(takeIn ? { takeIn: { tool: takeIn.tool, hash: takeIn.hash } } : {}),
      ...(steps.length ? { takeOver: steps } : {}), ...(adopt ? { adopt } : {}) });
    if (takeIn) preview.adds.push(skill.name);
    if (adopt) preview.adopted++;
    if (sharedOn) preview.shared.push({ name: skill.name, path: skill.shared!.path, isLink: skill.shared!.linkTo !== undefined, readers: skill.shared!.tools, linked: skill.shared!.links.map(link => link.tool) });
    preview.links.push(...links.map(link => ({ name: skill.name, tool: link.tool, path: link.path })));
    // Writes: the content the tools end with, in each that gets it (no copy of its own yet, or a different one): never a tool kept
    // out, held, whose folder can't be written, or that can't load the copy chosen; a found skill's tools with no copy are the
    // engine's answer for the copy chosen (choiceWrites).
    const ends = adopt ? steps.find(step => step.tool === adopt)!.hash : takeIn?.hash ?? skill.libraryHash;
    const blocked = new Set((takeIn ? fact.choiceAllBlocks?.[takeIn.tool] ?? [] : []).map(block => block.tool));
    const writable = (tool: HarnessId) => !fact.except.includes(tool) && !(skill.needsChoice ? blocked.has(tool) : fact.cannot?.[tool]) && !fact.unseen?.[tool]
      && !home.sync.writes[tool]?.blocked && !home.skills.folders?.roots[tool]?.locked;
    const freed = new Set<HarnessId>([...(sharedOn ? [...skill.shared!.tools, ...skill.shared!.links.map(link => link.tool)] : []), ...links.map(link => link.tool)]);
    const gets = (tool: HarnessId) => writable(tool) && (skill.needsChoice && takeIn && fact.choiceWrites?.[takeIn.hash] ? fact.choiceWrites[takeIn.hash]!.includes(tool) || freed.has(tool)
      : (!fact.anotherWay?.[tool] || freed.has(tool)) && (!!takeIn || freed.has(tool)));
    // A tool that reads another's folder loads the copy there, where that one holds one: its own (kept out or not) or one it gets.
    const holds = (tool: HarnessId) => !!fact.copies[tool] || gets(tool);
    const written = new Set<HarnessId>(), kept = new Set<string>();
    for (const tool of managed) {
      const own = fact.copies[tool];
      // A tool's own copy is written over where it gets the content (a copy of its own beside another way is left alone).
      if (own) { if (own.hash !== ends && writable(tool) && (!fact.anotherWay?.[tool] || freed.has(tool))) { written.add(tool); kept.add(own.hash); } continue; }
      const source = readsFrom[tool];
      if (source && source !== tool && holds(source)) continue;
      if (gets(tool)) written.add(tool);
    }
    for (const step of steps) kept.add(step.hash);
    for (const tool of written) counts.set(tool, (counts.get(tool) ?? 0) + 1);
    // A content Central Knot holds already (the current version, or one of its versions) is no version kept anew.
    const known = new Set([ends, ...(home.skills.library[skill.key]?.versions ?? []).map(version => version.hash)]);
    preview.versionsKept += [...kept].filter(hash => !known.has(hash)).length;
  }
  preview.writes = inOrder(managed, counts);
  return preview;
}
