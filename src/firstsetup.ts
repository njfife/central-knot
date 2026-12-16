// First setup, on the page: the one question a home is asked once (add found items automatically, or not), and the walkthrough of the
// found items whose copies differ, one at a time. Nothing about either is stored: the answer is the home's Add found items automatically
// (everything.ts setSyncEverything; absent in the view until it is answered: types.ts SyncView syncEverything), and the
// walkthrough's place and review fold state live in this window until left. Whether the question is asked, what Yes would do, the
// partitioned summary of ready/excluded/conflicting items, and which items wait for a choice are setupcounts.ts's, pure. The question
// has one place: the top of the Overview (setupLead, first of what needs you: overview.ts needsYou), distinguishing current effects
// (Now, exclusions and conflicts, plus a closed-by-default item review fold with one-click file marks) from future automation and
// future tools (Later). The found items whose copies differ are one line there too (copiesLine), whose Choose copies opens the
// walkthrough in its place: one band, bound to the item it is at by kind and key, holding that item's copy question
// (walkthroughBand; the Overview hands it matrix.ts libraryCopyQuestion), the latest copy preselected (library.ts latestCopy, in
// the take-in answer). The walk is the window's: on the Library the same band stands above the list (matrix.ts listBands, with
// the row's own copyQuestion), and each step there shows that item's row (matrix.ts showRow). Both answers' results stay on the
// Overview: Yes is Settings' switch (app.ts switchSyncEverything, answering), whose band says what it added with the switch-on's
// Undo, and which opens the walkthrough under it where found items wait for a choice and Automatic sync is on (beginWalk); No's
// band names the setting and turns it on there with that same switch. Settings' Add found items automatically row counts
// with setupcounts.ts whatYesDoes too, and calls useLatest from its waiting list (settingspage.ts), whose band carries one live
// Undo for the choices that press made (app.ts choiceUndoAct). What Yes does in the engine, and its one Undo, are everything.ts's.
import { acting, applyClick, busy, clickResumes, focusWhenDone, noToolManaged, putHistory, rerender, runSwitches, setHome, showPage, state, switchReasons,
  switchSyncEverything, tell, tellWritten, whyReadOnly, type BulkChoices, type PageKind } from './app.ts';
import { pluginReloads, reloadsFor } from './reload.ts';
import { button, closeButton, fold, h, icon, infoMark, scrollIntoBox, type Child } from './dom.ts';
import { anyOn, kindSource } from './itemrow.ts';
import type { LeftFound } from './library.ts';
import { inLibrary, rowClicks } from './libraryrow.ts';
import { plural } from './model.ts';
import { oneUndoCovers } from './historyactions.ts';
import { succeeded } from './pluginplan.ts';
import { heldKinds } from './presence.ts';
import { asksNow, bulkUndoNote, KINDS, latestDone, setupSummary, waitingForChoice, walkId, walkPlace, type SetupItem, type SetupSummary, type Waiting } from './setupcounts.ts';
import { turnEvery } from './pluginswitch.ts';
import type { Change, HomeView, PassResult } from './types.ts';
import { openKind, showRow, throughItemsFor } from './matrix.ts';
import { andList, autoAddName, kindNouns, rowNames, toolList, toolsPhrase } from './words.ts';


// ---------- The question ----------

/** Overview's file-panel binding for item rows inside first setup's pre-enablement review fold (overview.ts cardFiles). */
export interface SetupFileHooks {
  markFor(kind: PageKind, key: string, group: string, row: () => HTMLElement): HTMLElement | undefined;
  closeOpen(): void;
}

/** Session-only open state for the pre-enablement item review fold, reset when the open home changes or setup finishes. */
const detailFold = { home: undefined as string | undefined, open: false };

/** Short reason label for each `library.ts LeftFound` value in the breakdown and item review fold. */
const leftReasonWords: Record<LeftFound, string> = {
  deleted: 'removed earlier',
  'switched-off': 'switched off',
  'held-back': 'held back',
  'no-copy': 'no copy to add',
  settling: 'still saving',
  'choice-changed': 'copy changed',
};

const leftReasonSummary = (reasons: SetupSummary['leftByReason']): string => (reasons.length === 1
  ? leftReasonWords[reasons[0]!.reason]
  : reasons.map(({ reason, count }) => `${count} ${leftReasonWords[reason]}`).join(', '));

/**
 * The Overview's one place for first setup: the question, in a home never asked (Resume first, in one that waits for it). While
 * the question is shown, its breakdown carries the differing count and Choose copies; copiesLine owns the walkthrough band and
 * the standalone line once answered.
 */
export function setupLead(home: HomeView, setupFile?: SetupFileHooks): HTMLElement | null {
  const asks = asksNow(home), { gate } = home.sync;
  if (asks === 'question') return question(home, setupFile);
  if (detailFold.home === home.home && detailFold.open) detailFold.open = false;
  return asks === 'resume' && gate.state === 'needs-resume' ? resumeFirst(gate.reason) : null;
}

/**
 * What the question's (?) says: where ready/future items go, what its one Undo covers, and any shared-name overlap with
 * installed plugins.
 */
const yesInfo = (takes: number, choosing: boolean, sharedNames: number) =>
  `${takes === 1 ? 'The ready item goes' : takes > 1 ? 'Each ready item goes' : 'Each item that becomes ready later goes'} to compatible managed tools that lack it. ${oneUndoCovers('Undo', choosing)}${!sharedNames ? '' : sharedNames === 1 ? ' 1 found item shares a name with a plugin item.' : ` ${sharedNames} found items share names with plugin items.`}`;

/** Builds grouped item rows for the expanded pre-enablement review fold, each carrying a one-click file mark when bound. */
function reviewGroups(home: HomeView, summary: SetupSummary, setupFile?: SetupFileHooks): HTMLElement[] {
  const section = (groupId: string, title: string, items: readonly SetupItem[], metaOf: (item: SetupItem) => string) =>
    h('div.setup-items-group', { 'data-group': groupId },
      h('p.setup-items-head', {}, `${title} (${items.length})`),
      items.map(item => {
        let row!: HTMLElement;
        const mark = setupFile?.markFor(item.kind, item.key, groupId, () => row);
        row = h('div.setup-item-row', {},
          h('span.setup-item-name', {}, h('strong.item-name', {}, item.name), mark ?? null),
          h('span.setup-item-meta', {}, metaOf(item)));
        return row;
      }));
  const groups: HTMLElement[] = [];
  if (summary.ready.length) {
    groups.push(section('ready', home.syncOn ? 'Ready to add' : 'Ready when sync runs', summary.ready, item =>
      (item.to?.length ? `${kindNouns[item.kind].one} · to ${toolsPhrase(item.to, home.sync.managed)}` : kindNouns[item.kind].one)));
  }
  if (summary.choosing.length) {
    groups.push(section('choosing', 'Need a copy choice', summary.choosing, item => `${kindNouns[item.kind].one} · copies differ`));
  }
  if (summary.onHold.length) {
    groups.push(section('hold', 'On hold', summary.onHold, item => `${kindNouns[item.kind].one} · record unavailable`));
  }
  if (summary.left.length) {
    groups.push(section('left', 'Left as is', summary.left, item => `${kindNouns[item.kind].one} · ${leftReasonWords[item.leave!]}`));
  }
  if (summary.fromPlugins.length) {
    groups.push(section('plugins', 'Only from plugins', summary.fromPlugins, item => `${kindNouns[item.kind].one} · plugin ${item.plugin}`));
  }
  return groups;
}

/**
 * The managed destinations, current effects vs. future automation (including future tools), exclusions/conflicts, optional item
 * review fold, and unambiguous actions. Counts come solely from setupcounts.ts setupSummary (found items and standalone plugin
 * rows, never live library items). The question never changes the separate Automatic sync switch (overview.ts needsYou offers
 * Sync once if off).
 */
function question(home: HomeView, setupFile?: SetupFileHooks) {
  if (detailFold.home !== home.home) { detailFold.home = home.home; detailFold.open = false; }
  const summary = setupSummary(home);
  const { held, found, ready, to, choosing: waiting, fromPlugins, onHold, stoppedKinds, left, leftByReason, sharedNames } = summary;
  const takes = ready.length, choosing = waiting.length, excluded = found - takes;
  if (!found && detailFold.open) detailFold.open = false;
  const ask = `Sync ${andList(held.map(kind => kindNouns[kind].many))}`;
  const managed = toolList(home.sync.managed);
  const leftOutCount = home.sync.present.filter(tool => !home.sync.managed.includes(tool)).length;
  const destinations = leftOutCount ? `Managed tools · ${managed} (${leftOutCount} left out) ` : `All compatible tools · ${managed} `;
  const copyWhere = to.length
    ? (takes === 1 ? `copies to ${toolsPhrase(to, home.sync.managed)}` : `adds missing copies to ${toolsPhrase(to, home.sync.managed)}`)
    : home.sync.managed.length === 1 ? 'no other tools to copy to yet' : 'no tool copies will be written now';
  const copyAfter = choosing === 1 ? 'copy choice opens after' : 'copy choices open after';
  const remainder = !excluded ? ''
    : home.syncOn && choosing === excluded
      ? `; ${choosing} ${choosing === 1 ? 'waits' : 'wait'} for a copy choice (opens after)`
      : home.syncOn && choosing
        ? `; ${excluded} ${excluded === 1 ? 'stays' : 'stay'} as is (${copyAfter})`
        : `; ${excluded} ${excluded === 1 ? 'stays' : 'stay'} untouched`;
  const nowText = !found
    ? 'Nothing new in your tools; turning auto-add on changes nothing now.'
    : !takes
      ? `0 of ${found} ready to add; nothing is added now${home.syncOn && choosing ? ` (${copyAfter})` : ''}.`
      : !home.syncOn
        ? `${takes} of ${found} ready to add (${takes === 1 ? 'waits' : 'wait'} until sync runs)${remainder}.`
        : `${takes} of ${found} ready to add now (${copyWhere})${remainder}.`;
  const futureText = home.syncOn
    ? `Turns on ‘${autoAddName}’: items are added as they become ready, including in tools you add later (differing copies wait for your choice).`
    : `Turns on ‘${autoAddName}’: each Sync once adds any ready items then, and turning on Automatic sync adds items as they become ready, including in tools you add later (differing copies wait for your choice).`;
  const waits = stoppedKinds.length ? `Found ${andList(stoppedKinds.map(kind => kindNouns[kind].many))} wait until their record can be used.` : '';
  // While the question is shown, its breakdown owns the differing count and Choose copies (suppressed while #walkthrough is open).
  const walkOpen = !!(walking() && walk.home === home.home && walkingAt());
  const differing: Child[] = [`${choosing} ${choosing === 1 ? 'needs' : 'need'} a copy choice`,
    ...(walkOpen ? [] : [' ', button({ variant: 'link', size: 'micro', label: choosing === 1 ? 'Choose copy' : 'Choose copies', id: 'setup-choose', onclick: openWalkthrough })])];
  // Match the expanded review fold's priority order: copy choices, on hold, left as is, then plugin-only items.
  const parts: Child[][] = excluded ? [
    ...(choosing ? [differing] : []),
    ...(onHold.length ? [[`${onHold.length} on hold`]] : []),
    ...(left.length ? [[`${left.length} left as is (${leftReasonSummary(leftByReason)})`]] : []),
    ...(fromPlugins.length ? [[`${fromPlugins.length} only from plugins`]] : []),
  ] : [];
  const breakdown = parts.flatMap((part, at) => (at ? [' · ', ...part] : part));
  const itemsFold = found ? fold({
    id: 'setup-items-fold', toggleId: 'setup-items-toggle', label: `Review ${plural(found, 'item')}`, open: detailFold.open,
    bodyClass: 'setup-items-list',
    onToggle: open => {
      detailFold.open = open;
      if (!open) setupFile?.closeOpen();
      rerender();
    },
  }, ...(detailFold.open ? reviewGroups(home, summary, setupFile) : [])) : null;
  if (itemsFold) itemsFold.classList.add('setup-items-fold');
  const immediate = home.syncOn && takes > 0;
  const yesLabel = !takes
    ? 'Automatically add items later'
    : !home.syncOn
      ? autoAddName
      : `Add ${takes} now and items later`;
  const choiceTail = home.syncOn && choosing ? (choosing === 1 ? ' Then opens a copy choice for 1 differing item.' : ` Then opens copy choices for ${choosing} differing items.`) : '';
  const yesTitle = !takes
    ? !home.syncOn
      ? `Adds nothing now. Turns on ‘${autoAddName}’: each Sync once adds any ready items then, and turning on Automatic sync adds items as they become ready, including in tools you add later. You can undo it.`
      : `Adds nothing now. Turns on ‘${autoAddName}’ for items that become ready later, including in tools you add later.${choiceTail} You can undo it.`
    : !home.syncOn
      ? `Turns on ‘${autoAddName}’. Nothing is added until you turn on Automatic sync or press Sync once. You can undo it.`
      : `Adds ${plural(takes, 'ready item')} now and turns on ‘${autoAddName}’ for items that become ready later, including in tools you add later.${choiceTail} You can undo it.`;
  const no = `Leaves it off: ${anyOn(home) ? 'what is on stays on, and ' : ''}each found item waits in the Library for Add.`;
  return h('section.setup-question', { id: 'setup-question', 'aria-labelledby': 'setup-question-title' },
    h('h2.setup-title', { 'data-info-block': true }, h('span', { id: 'setup-question-title' }, ask), ' ', infoMark('setup-question-info', autoAddName, yesInfo(takes, choosing > 0, sharedNames))),
    h('p.setup-destinations', { id: 'setup-destinations' }, destinations,
      button({ variant: 'link', size: 'small', label: 'Manage tools', id: 'setup-manage', onclick: () => showPage('harnesses') })),
    h('p.setup-shared', { id: 'setup-shared' }, 'Shared instructions and plugins you turn on also default to all compatible managed tools, keeping existing exceptions. Tools you add later join automatically unless left out.'),
    h('dl.setup-effects', {},
      h('div.setup-effect', {},
        h('dt.setup-effect-label', {}, 'Now'),
        h('dd.setup-effect-body', {},
          h('p.setup-now-text', { id: 'setup-now' }, nowText),
          breakdown.length ? h('p.setup-breakdown', { id: 'setup-breakdown' }, ...breakdown) : null,
          waits ? h('p.setup-text', {}, waits) : null)),
      h('div.setup-effect', {},
        h('dt.setup-effect-label', {}, 'Later'),
        h('dd.setup-effect-body', {},
          h('p.setup-future-text', { id: 'setup-future' }, futureText)))),
    h('div.setup-actions', {},
      button({ variant: immediate ? 'primary' : 'outline', label: yesLabel, id: 'setup-yes', disabled: acting(), attrs: { title: yesTitle, 'aria-description': yesTitle },
        onclick: () => void switchSyncEverything(true, true) }),
      button({ variant: 'outline', label: 'I’ll add items myself', id: 'setup-no', disabled: acting(), attrs: { title: no, 'aria-description': no },
        onclick: () => void leaveOff() }),
      h('span.setup-undo', { id: 'setup-undo-note' }, 'You can undo this.')),
    itemsFold);
}

/** A home that waits for Resume: Resume comes first (any click resumes, as on the item lists), and the question after it. */
const resumeFirst = (reason: string) => h('p.overview-line', { id: 'setup-resume' }, icon('circle-alert', 14, 'tone-warning'), `${reason} `,
  button({ variant: 'link', size: 'micro', label: 'Resume', id: 'setup-resume-button', disabled: acting(), onclick: () => void applyClick({ kind: 'skills', changes: [], items: [], rows: [], said: 'Resumed: sync carries on from the record as it is.' }) }),
  ` Then Central Knot asks whether to ${autoAddName.toLowerCase()}.`);

/**
 * No: the rule stored off, refused where the home was answered meanwhile (another window). Its band, on the Overview, names the
 * setting, and its Turn on is the switch Yes is (app.ts switchSyncEverything), the question being answered now.
 */
const hasPersonalFound = (home: HomeView) => heldKinds(home).some(kind => {
  const { facts, library } = kindSource(home, kind);
  return facts.some(fact => !inLibrary(Object.hasOwn(library, fact.key) ? library[fact.key] : undefined));
});

/** Opens the Library at a kind's (or All's) Found section and moves focus there; used by first setup's band and the Overview's kind cards. */
export function openFoundItems(which: PageKind | 'all' = 'all') {
  if (which === 'all') openKind('all'); else openKind(which);
  const heading = document.querySelector<HTMLElement>(`#table-library-${which} [data-section="found"]`);
  if (!heading) return;
  heading.tabIndex = -1;
  scrollIntoBox(heading, 'start', 12);
  heading.focus({ preventScroll: true });
}

const leaveOff = () => busy('Leaving it off…', async () => {
  const set = await window.centralKnot.setSyncEverything(false, state.home!.home, true);
  if (set.view) setHome(set.view);
  if (set.stopped) { tell({ page: 'overview', band: true, warn: true, text: `Nothing changed. ${set.stopped}` }); return; }
  const turnOn = { label: 'Turn on', id: 'setup-turn-on',
    title: 'Add what is found in your tools to the tools that lack it, and new items as they turn up. You can undo it.', run: () => void switchSyncEverything(true) };
  const choose = state.home && hasPersonalFound(state.home)
    ? { label: 'Choose items to add', id: 'setup-choose-items', title: 'Open the Library at the items found in your tools so you can add the ones you want.', run: () => openFoundItems() }
    : undefined;
  tell({ page: 'overview', band: true, text: `The ‘${autoAddName}’ setting is off.`, ...(choose ? { act: choose, next: turnOn } : { act: turnOn }) });
});

// ---------- The walkthrough ----------

/** The walkthrough's place, in this window only: the home it is open in, and the items passed (a copy chosen, or skipped). */
const walk = { home: undefined as string | undefined, passed: [] as string[] };
const walking = () => !!state.home && walk.home === state.home.home;

/** Where it is in the open home (setupcounts.ts walkPlace). */
const place = (home: HomeView) => walkPlace(waitingForChoice(home), walk.passed);
/** The item the walkthrough asks about now, if it is open: its row doesn't ask again (matrix.ts details). */
export const walkingAt = () => (state.home && walking() ? place(state.home).at : undefined);

/**
 * Starts the walkthrough at its first item in `home` without drawing it, for the page's next draw to show (app.ts
 * switchSyncEverything, inside its busy, so the draw that ends it shows the walk in place of copiesLine's line): only where
 * copiesLine would offer it, a tool managed, the home writable and an item waiting. Whether it started.
 */
export function beginWalk(home: HomeView): boolean {
  if (noToolManaged() || whyReadOnly(home) || !waitingForChoice(home).length) return false;
  Object.assign(walk, { home: home.home, passed: [] });
  return true;
}

/** Opens the walkthrough at its first item (copiesLine's Choose copies), there on the Overview (goOn). */
export function openWalkthrough() {
  const home = state.home;
  if (!home) return;
  Object.assign(walk, { home: home.home, passed: [] });
  if (!place(home).at) { Object.assign(walk, { home: undefined }); tell({ page: state.page, text: 'No found item waits for a choice of copy now.' }); rerender(); return; }
  goOn();
}
/**
 * To the item it is at. On the Overview its question stands in copiesLine's place, the focus on it (focusWalk, unless `focus` is
 * false: a copy refused keeps the focus busy gave back), and once none is left the walk ends; elsewhere its row in the Library,
 * open and in view, and once none is left the band says what still waits.
 */
const goOn = (focus = true) => {
  const at = state.home && place(state.home).at;
  if (state.page !== 'overview') { if (at) showRow(at.kind, at.key); else rerender(); }
  else if (at) { rerender(); if (focus) focusWalk(); } else leave();
};
const end = () => Object.assign(walk, { home: undefined, passed: [] });
/** Left at any moment: what is left stays found, each with its row's question (on the Overview, copiesLine's again). */
const leave = () => { end(); rerender(); if (state.page === 'overview') focusWalk(); };
/**
 * Whether the walk whose list was `passed` in home `here` is still the one: not left or opened again since (each gives a new
 * list), in the same home. One its last item ended (copiesLine) keeps its list, so what finished it still goes on (goOn).
 */
const sameWalk = (passed: string[], here: string) => walk.passed === passed && state.home?.home === here;
/**
 * The Overview's focus as the walk moves: the item's latest copy, else its first that can be chosen, else the band itself; once
 * it ends, Choose copies, else the Overview's own button.
 */
export function focusWalk() {
  const choices = [...(document.getElementById('walkthrough')?.querySelectorAll<HTMLElement>('.version:not(:disabled)') ?? [])];
  (choices.find(each => each.querySelector('.version-cta-main')) ?? choices[0] ?? ['walkthrough', 'setup-choose', 'nav-overview'].map(id => document.getElementById(id)).find(Boolean))?.focus();
}
/** Passes each of these that no longer waits (its copy chosen); one refused meanwhile (a copy changed since) is asked again. */
const passChosen = (items: Waiting[], move = true) => {
  const still = new Set(waitingForChoice(state.home!).map(walkId)), passed = items.map(walkId).filter(id => !still.has(id));
  walk.passed.push(...passed);
  if (move) goOn(passed.length > 0);
};
const skip = (item: Waiting) => { walk.passed.push(walkId(item)); goOn(); };

/**
 * "Use the latest for the rest" (and Settings' "Use the latest copy for all N", `inWalk` false): for each item left with a latest
 * copy, the click its question's main button sends (`use`, as seen: `useHash`), with one live Undo in its band for the press's
 * made entries (app.ts choiceUndoAct); those with no dates to go by are skipped, and said.
 */
export const useLatest = (left: Waiting[], inWalk = true) => busy('Choosing the latest copies…', async page => {
  const visit = state.visit, home = state.home!, passed = walk.passed, dated = left.filter(item => item.latest), undated = left.filter(item => !item.latest);
  const send = { skills: window.centralKnot.applySkills, mcp: window.centralKnot.applyServers, agents: window.centralKnot.applyAgents };
  const sent: { kind: PageKind; keys: Set<string>; result: PassResult }[] = [];
  for (const kind of KINDS) {
    const changes: Change[] = dated.filter(item => item.kind === kind).map(item => rowClicks.on({ key: item.key, hashes: { [item.latest!.tool]: item.latest!.hash } }, undefined, item.latest!.tool));
    if (changes.length) sent.push({ kind, keys: new Set(changes.map(change => change.key)), result: await send[kind](changes, clickResumes(home), home.home) });
  }
  setHome(await window.centralKnot.refresh());
  const still = waitingForChoice(state.home!), chosen = dated.filter(item => !still.some(other => walkId(other) === walkId(item)) && state.home?.[item.kind].library[item.key]?.on);
  // Carry the same plugin switches a row's own choice runs (matrix.ts turnOn) for every item taken in.
  const plugins = turnEvery(chosen.flatMap(item => throughItemsFor(item.kind, item.key)), true);
  const plugged = plugins.ops.length ? await runSwitches(plugins.ops) : undefined;
  if (plugged) setHome(await window.centralKnot.refresh());
  if (sent.some(({ result }) => result.made?.length)) await putHistory().catch(() => undefined);
  // Only the walk it was pressed in moves on: one left, or left and opened again meanwhile, is not touched (its result still is said).
  if (inWalk && sameWalk(passed, home.home)) {
    walk.passed.push(...undated.map(walkId));
    passChosen(dated, state.visit === visit);
  }
  if (state.visit !== visit) return;
  const groups = sent.filter(({ result }) => result.made?.length)
    .map(({ kind, result }) => ({ kind, names: new Map(result.made!.map(id => [id, state.history.data?.find(event => event.id === id)?.item ?? id])) }));
  const choices: BulkChoices | undefined = groups.length ? { groups, pluginSwitched: !!plugged?.done.some(entry => succeeded(entry.report)) } : undefined;
  const done = latestDone(dated, undated, sent, still), reasons = switchReasons(plugged, plugins.left);
  if (choices || page === 'settings') focusWhenDone(choices ? 'outcome-undo' : 'setting-waiting-toggle');
  tellWritten({
    page, band: true, ...(page === 'settings' ? { settingsBand: true } : {}), ...(choices ? { choices } : {}),
    ...done, warn: done.warn || reasons.length > 0, ...(reasons.length ? { reasons } : {}),
  }, [...sent.flatMap(({ keys, result }) => reloadsFor(result.reloads, keys)), ...(plugged ? pluginReloads(plugged.done) : [])]);
});

/**
 * The walkthrough's band above a table of `kinds` (the Overview's: every kind): where it is, the item's copy question as its row
 * asks it (`question`: matrix.ts copyQuestion on the Library, libraryCopyQuestion on the Overview, which runs `then` once a
 * choice's click is done; the latest copy's button the main one, "No dates to go by" where there is none), Skip (which changes
 * no copy), Use the latest for the rest (while more than one is left), and leave. Above a table that doesn't list the
 * item's kind (a segment of another kind, a tool's tab), the way to its row; once none is left, what still waits.
 */
export function walkthroughBand(kinds: PageKind[], question: (kind: PageKind, key: string, then: () => void) => HTMLElement | null): HTMLElement | null {
  const home = state.home;
  if (!home || !walking()) return null;
  const { at, left, number, of } = place(home);
  const close = closeButton(leave, { id: 'walk-leave', label: 'Leave choosing copies', title: 'Leave: what is left stays found, each with its row’s question' });
  const head = (where: string) => h('span.walk-head', {}, icon('diff', 14, 'tone-warning'), h('strong', {}, 'Choosing copies'), h('span.walk-place', {}, ` · ${where}`));
  // Focusable from code alone (focusWalk), for an item none of whose copies can be chosen.
  const band = (asking: boolean, ...children: (HTMLElement | string | null)[]) => h(`div.band.band-walk${asking ? '.walk-asking' : ''}`, { role: 'region', 'aria-label': 'Choosing copies', id: 'walkthrough', tabindex: '-1' }, ...children);
  if (!at) return band(false, head('done'), h('span.band-text', {}, stillWaiting(home)), close);
  if (!kinds.includes(at.kind)) return band(false, head(`${number} of ${of}`), h('span.band-text', {}, `Next: ${at.name} (${kindNouns[at.kind].one}).`),
    button({ variant: 'outline', size: 'small', label: 'Go on', name: `Go on to ${at.name} in the Library`, id: 'walk-go-on', onclick: () => goOn() }), close);
  const dated = left.filter(item => item.latest).length, passed = walk.passed, visit = state.visit;
  const canSkip = !(state.page === 'overview' && of === 1);
  const latestTitle = `For each of the ${plural(left.length, 'item')} left, use the copy changed last${dated < left.length ? `; ${left.length - dated} with no dates to go by ${left.length - dated === 1 ? 'is' : 'are'} skipped` : ''}.${bulkUndoNote(dated)}`;
  const note = canSkip
    ? `${at.latest ? '' : 'No dates to go by: choose one, or skip it. '}Skip changes no copy.`
    : at.latest ? '' : 'No dates to go by.';
  return band(true, h('div.walk-top', {}, head(`${number} of ${of}`), note ? h('span.walk-note', { id: 'walk-note' }, note) : null,
    h('span.band-actions', {},
      // With one item left, its own latest copy is the question's main button: there is no rest.
      left.length > 1 ? button({ variant: 'outline', size: 'small', label: 'Use the latest for the rest', id: 'walk-use-latest', disabled: !dated || acting(), attrs: { title: latestTitle }, onclick: () => void useLatest(left) }) : null,
      canSkip ? button({ variant: 'outline', size: 'small', label: 'Skip', id: 'walk-skip', disabled: acting(), attrs: { title: `Leave ${at.name} found, its copies as they are`, 'aria-describedby': 'walk-note' }, onclick: () => skip(at) }) : null,
      close)),
    // A choice's click ends after its busy draw (which may have ended a walk it finished: copiesLine): it moves this walk on, and the
    // page and its focus only on this visit.
    question(at.kind, at.key, () => { if (sameWalk(passed, home.home)) passChosen([at], state.visit === visit); }));
}

/**
 * The Overview's line for the found items whose copies differ, counted as the walkthrough walks them (waitingForChoice: "1 of N"
 * is that N): once the setup question is answered, they wait for a choice with Choose copies (while the question asks, question()
 * folds Choose copies into its breakdown). While the walk is open the band stands in its place, its copy question `question`'s
 * (overview.ts: the Library's, its file marks in the Overview's one file place). A walk with no item left, or in a home with no
 * tool managed or that can't be written, ends here, so none comes back by itself; nothing is drawn in those last two.
 */
export function copiesLine(home: HomeView, question: Parameters<typeof walkthroughBand>[1], markFor?: (kind: PageKind, key: string) => HTMLElement | null | undefined): HTMLElement | null {
  const can = !noToolManaged() && !whyReadOnly(home);
  // A walk that can't go on here ends, its list kept for what finished it (sameWalk).
  if (walking() && (!can || !walkingAt())) walk.home = undefined;
  if (!can) return null;
  if (walkingAt()) return walkthroughBand(KINDS, question);
  // While the setup question is shown, its breakdown carries the differing count and Choose copies instead of a second line.
  if (asksNow(home) === 'question') return null;
  const waiting = waitingForChoice(home), count = waiting.length, one = count === 1;
  const mark = one ? markFor?.(waiting[0]!.kind, waiting[0]!.key) : undefined;
  const line = one
    ? [icon('diff', 14, 'tone-warning'), h('strong.item-name', {}, waiting[0]!.name), mark ?? null, ' has copies that differ and waits for your choice.']
    : [icon('diff', 14, 'tone-warning'), `${plural(count, 'found item')} have copies that differ and wait for your choice.`];
  return count ? h('p.overview-line.overview-choosing', { id: 'setup-choosing' },
    h('span.overview-choosing-text', {}, ...line), ' ',
    button({ variant: 'outline', size: 'small', label: one ? 'Choose copy' : 'Choose copies',
      name: one ? `Choose copy for ${waiting[0]!.name}` : undefined, id: 'setup-choose', onclick: openWalkthrough })) : null;
}

/** Once none is left: which skipped items still wait for a choice (by name, with its kind where two kinds share it), or that none does. */
function stillWaiting(home: HomeView): string {
  const waiting = waitingForChoice(home);
  if (!waiting.length) {
    const allChosen = walk.passed.length > 0 && walk.passed.every(id => {
      const at = id.indexOf(':');
      const lib = home[id.slice(0, at) as PageKind].library, key = id.slice(at + 1);
      return !!inLibrary(Object.hasOwn(lib, key) ? lib[key] : undefined);
    });
    return allChosen ? 'Every item has a copy chosen.' : 'No found item waits for a choice of copy now.';
  }
  return `${plural(waiting.length, 'skipped item')} still ${waiting.length === 1 ? 'waits' : 'wait'} for a choice, ${waiting.length === 1 ? 'its' : 'their'} copies as they are: ${andList(rowNames(waiting))}. Each row in the Library still asks.`;
}
