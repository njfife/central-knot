// First setup, on the page: the one question a home is asked once (add found items automatically, or not), and the walkthrough of the
// found items whose copies differ, one at a time. Nothing about either is stored: the answer is the home's Add found items automatically
// (everything.ts setSyncEverything; absent in the view until it is answered: types.ts SyncView syncEverything), and the
// walkthrough's place lives in this window until it is left. Whether the question is asked, what Yes would do, and which items
// wait for a choice are setupcounts.ts's, pure. The question has one place: the top of the Overview (setupLead, first of what
// needs you: overview.ts needsYou). The found items whose copies differ are one line there too (copiesLine), whose Choose copies
// opens the walkthrough in its place: one band, bound to the item it is at by kind and key, holding that item's copy question
// (walkthroughBand; the Overview hands it matrix.ts libraryCopyQuestion), the latest copy preselected (library.ts latestCopy, in
// the take-in answer). The walk is the window's: on the Library the same band stands above the list (matrix.ts listBands, with
// the row's own copyQuestion), and each step there shows that item's row (matrix.ts showRow). Both answers' results stay on the
// Overview: Yes is Settings' switch (app.ts switchSyncEverything, answering), whose band says what it added with the switch-on's
// Undo, and which opens the walkthrough under it where found items wait for a choice and Automatic sync is on (beginWalk); No's
// band names the setting and turns it on there with that same switch. Settings' Add found items automatically row counts
// with setupcounts.ts whatYesDoes too, and calls useLatest from its waiting list (settingspage.ts), whose band carries one live
// Undo for the choices that press made (app.ts choiceUndoAct). What Yes does in the engine, and its one Undo, are everything.ts's.
import { acting, applyClick, busy, clickResumes, focusWhenDone, noToolManaged, putHistory, rerender, runSwitches, setHome, state, switchReasons, switchSyncEverything, tell, tellWritten, whyReadOnly, type BulkChoices, type PageKind } from './app.ts';
import { pluginReloads, reloadsFor } from './reload.ts';
import { button, closeButton, h, icon, infoMark, scrollIntoBox, type Child } from './dom.ts';
import { anyOn, kindSource } from './itemrow.ts';
import { inLibrary, rowClicks } from './libraryrow.ts';
import { plural } from './model.ts';
import { oneUndoCovers } from './historyactions.ts';
import { succeeded } from './pluginplan.ts';
import { pageRows, pluginItemCount } from './pluginrows.ts';
import { partOfPage, samePart } from './pluginstatus.ts';
import { heldKinds } from './presence.ts';
import { asksNow, bulkUndoNote, KINDS, setupKinds, latestDone, waitingForChoice, walkId, walkPlace, whatYesDoes, type Waiting } from './setupcounts.ts';
import { turnEvery } from './pluginswitch.ts';
import type { Change, HomeView, PassResult } from './types.ts';
import { openKind, showRow, throughItemsFor } from './matrix.ts';
import { andList, autoAddName, kindNouns, rowNames } from './words.ts';


// ---------- The question ----------

/**
 * The Overview's one place for first setup: the question, in a home never asked (Resume first, in one that waits for it). While
 * the question is shown, its breakdown carries the differing count and Choose copies; copiesLine owns the walkthrough band and
 * the standalone line once answered.
 */
export function setupLead(home: HomeView): HTMLElement | null {
  const asks = asksNow(home), { gate } = home.sync;
  if (asks === 'question') return question(home);
  return asks === 'resume' && gate.state === 'needs-resume' ? resumeFirst(gate.reason) : null;
}

/**
 * What the question's (?) says: where Yes puts what it adds ("It" where Yes adds one item), that future additions are added too
 * when Yes adds existing items now and differing copies always wait for a choice, and what its one Undo covers (a chosen copy only where one may be chosen).
 */
const yesInfo = (takes: number, choosing: boolean, sharedNames: number) => `${takes === 1 ? 'It goes' : 'Each item goes'} to the tools that lack it and can take it.${takes ? ' Items found later are added too; copies that differ wait for your choice.' : ' Copies that differ wait for your choice.'} ${oneUndoCovers('Undo', choosing)}${!sharedNames ? '' : sharedNames === 1 ? ' 1 found item shares a name with a plugin item.' : ` ${sharedNames} found items share names with plugin items.`}`;

/**
 * The first-launch question: a plain heading with its (?), a short explanation (`#setup-explanation`) only when nothing is ready
 * to add now, a compact breakdown when anything was found — counting what Yes adds now (setupcounts.ts whatYesDoes) of the items found in his tools, each row
 * new to Central Knot (it has the take-in table's answers) and each plugin's part (pluginrows.ts pluginItemCount), never one
 * Central Knot holds already — leading with `T of F ready to add` or `F item(s) found`, followed by nonzero exceptions including
 * the differing count and its inline Choose copy / Choose copies while the walkthrough is closed; then any stopped-kind reason (`.setup-text`),
 * and the two actions with `New items are added too. You can undo this.` (or `You can undo this.` when `takes === 0`). No's words are its hover; what is on is said to stay on only where something is.
 * Its (?) card opens below it all (`data-info-block`: dom.ts syncInfoCard), clear of the buttons. Not here: an open walkthrough
 * (copiesLine, under it in overview.ts needsYou) and Automatic sync off (needsYou's, with Sync once).
 */
function question(home: HomeView) {
  const { takes, choosing } = whatYesDoes(home), ready = setupKinds(home);
  const foundIn = (kinds: PageKind[]) => kinds.reduce((count, kind) => count + kindSource(home, kind).facts.filter(fact => fact.takeInAnswers).length, 0);
  const held = heldKinds(home), fromPlugins = held.reduce((count, kind) => count + pluginItemCount(home, kind), 0);
  const found = foundIn(held) + fromPlugins;
  const stopped = KINDS.filter(kind => !ready.includes(kind) && home[kind].items.some(item => item.takeInAnswers)).map(kind => kindNouns[kind].many);
  const ask = takes ? 'Add the items you already have to your other tools?' : 'Add new items to your tools as they turn up?';
  const explanation = takes ? ''
    : found ? 'None of the items found is ready to add now. You can add items yourself.'
    : 'Nothing new in your tools now. You can add items yourself.';
  const waits = stopped.length ? `Found ${andList(stopped)} wait until their record can be used.` : '';
  // Each found item is ready to add or in one of these buckets: a plugin's parts, those whose copies differ, those of a stopped
  // kind, and what is left (library.ts takeInAnswer's `leave`, such as deleted earlier or switched off).
  const onHold = foundIn(held.filter(kind => !ready.includes(kind))), left = found - takes - choosing - fromPlugins - onHold;
  // While the question is shown, its breakdown owns the differing count and Choose copies (suppressed while #walkthrough is open).
  const walkOpen = !!(walking() && walk.home === home.home && walkingAt());
  const differing: Child[] = [`${choosing} ${choosing === 1 ? 'needs' : 'need'} a copy choice`,
    ...(walkOpen ? [] : [' ', button({ variant: 'link', size: 'micro', label: choosing === 1 ? 'Choose copy' : 'Choose copies', id: 'setup-choose', onclick: openWalkthrough })])];
  const sharedNames = held.reduce((count, kind) => {
    const pluginRows = pageRows(home, kind).rows, partKind = partOfPage[kind];
    if (!pluginRows.length) return count;
    const foundFacts = kindSource(home, kind).facts.filter(fact => fact.takeInAnswers);
    return count + foundFacts.filter(fact => pluginRows.some(row => samePart(row, { kind: partKind, name: fact.name || fact.key }))).length;
  }, 0);
  const parts: Child[][] = found ? [
    [takes ? `${takes} of ${found} ready to add` : `${plural(found, 'item')} found`],
    ...(fromPlugins ? [[`${fromPlugins} only from plugins`]] : []),
    ...(choosing ? [differing] : []),
    ...(onHold ? [[`${onHold} on hold`]] : []),
    ...(left ? [[`${left} left as is`]] : []),
  ] : [];
  const breakdown = parts.flatMap((part, at) => (at ? [' · ', ...part] : part));
  const no = `Leaves it off: ${anyOn(home) ? 'what is on stays on, and ' : ''}each found item waits in the Library for Add.`;
  return h('section.setup-question', { id: 'setup-question', 'aria-labelledby': 'setup-question-title', 'data-info-block': true },
    h('h2.setup-title', {}, h('span', { id: 'setup-question-title' }, ask), ' ', infoMark('setup-question-info', autoAddName, yesInfo(takes, choosing > 0, sharedNames))),
    explanation ? h('p.setup-explanation', { id: 'setup-explanation' }, explanation) : null,
    breakdown.length ? h('p.setup-breakdown', { id: 'setup-breakdown' }, ...breakdown) : null,
    waits ? h('p.setup-text', {}, waits) : null,
    h('div.setup-actions', {},
      button({ variant: 'primary', label: autoAddName, id: 'setup-yes', disabled: acting(), onclick: () => void switchSyncEverything(true, true) }),
      button({ variant: 'outline', label: 'No, I’ll add items myself', id: 'setup-no', disabled: acting(), attrs: { title: no, 'aria-description': no },
        onclick: () => void leaveOff() }),
      h('span.setup-undo', { id: 'setup-undo-note' }, takes ? 'New items are added too. You can undo this.' : 'You can undo this.')));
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
  return facts.some(fact => !inLibrary(library[fact.key]));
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
    page, band: true, ...(page === 'settings' ? { settingsBand: true } : {}), ...(choices ? { choices, stays: true } : {}),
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
      return !!inLibrary(home[id.slice(0, at) as PageKind].library[id.slice(at + 1)]);
    });
    return allChosen ? 'Every item has a copy chosen.' : 'No found item waits for a choice of copy now.';
  }
  return `${plural(waiting.length, 'skipped item')} still ${waiting.length === 1 ? 'waits' : 'wait'} for a choice, ${waiting.length === 1 ? 'its' : 'their'} copies as they are: ${andList(rowNames(waiting))}. Each row in the Library still asks.`;
}
