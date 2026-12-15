// Overview: first setup and recovery at launch (app.ts startHome), and usage and tool inventory in any home.
// Top to bottom: what the last action did (matrix.ts outcomeBand) and the Practice copy's note; the lead, only while nothing is
// on, first setup's question isn't asking and it has a next step to say (nextStep); what needs you (needsYou: one function, one
// order, nothing when nothing does; first setup's walkthrough in the place of its line, firstsetup.ts copiesLine; a
// tool that came under management by itself last, until closed: arrivalLines, the one thing here kept for a home, by main.ts);
// a card per kind (kindCard: its counts and whether it is in sync, then what the usage reading says of it, its most used each
// with its file opening under the card: kindCards, cardFiles, a place of filepanel.ts's); the usage strip (usageStrip, with one
// link to everything unused); a row per installed tool (toolsTable: its version or detection tag, clickable counts to each tool's
// tab with partsOf hovers, per-cell ? info marks where a kind, plugin record or session history couldn't be read, amber read-problem
// card naming each problem with its file mark or path + Show in folder (and <Tool>'s About when About adds more), left-out tools with ordinary-ink clickable names and Manage <Tool> + inline question/file panel, non-actual home (?) mark, and closed Also on <thisMachine> fold). Arrival lines leave a
// tool out in place (arrivalLines). Nothing is written on open, and opening it reads nothing
// more than the home's view; what it keeps between draws is the file open under a card, the copies line, the setup review fold, a warning row or the walkthrough's question (cardFiles, paired with managecard.ts overviewManageFiles), for its home and visit. The figures come from that view, the usage
// reading on show and its sum (matrix.ts usageOnShow, usageSums, unusedCount: usagerow.ts usageSummary), Harnesses' counts
// (harnesspage.ts tally, partsOf, readProblems, detectionLine, pluginstatus.ts pluginsInstalled) and the update state (updateview.ts updateLine). While a home's first
// reading runs (matrix.ts firstReadingRuns) every place a reading fills is drawn at its final size, so nothing moves when it
// lands. The Library opens through matrix.ts openKind. Not here: the empty states every page shares (pages.ts noToolsLead,
// notRead, previewReason) and first setup's question (firstsetup.ts setupLead).
import { absentKinds, clickResumes, collectUsage, homeTools, loadHome, noToolManaged, practiceNoteOpen, realHomeName, rerender, setPracticeNote, shownPath, thisMachine } from './app.ts';
import { acting, showPage, state, syncNow, whyReadOnly, type PageKind } from './app.ts';
import { brandMark } from './brand.ts';
import { button, closeInfoCard, fold, h, icon, infoMark, pathText, type Child } from './dom.ts';
import { issueFile, itemFile, keptFile, pagePlace, placePanel, setFile, type FileMark } from './filepanel.ts';
import { copiesLine, openFoundItems, setupLead } from './firstsetup.ts';
import { detectionLine, goHarness, kindNotUsed, kindUnreadText, partsOf, pluginsUnreadText, readProblems, tally } from './harnesspage.ts';
import { anyOn, kindSource } from './itemrow.ts';
import { asksWhichCopy, inLibrary, waitsForSync } from './libraryrow.ts';
import { OVERVIEW_MANAGE, askManage, closeQuestion, manageLocked, manageOverviewFile, manageQuestion, manageTool, pairOverviewFile, resumeWords } from './managecard.ts';
import { OPENCODE_SHARED_NOTE, firstReadingRuns, kindGlyph, libraryCopyQuestion, openCodeReadsFromClaude, openKind,
  outcomeBand, problemNodes, problemsBesideStop, resumeBand, showInFolder, unusedCount, usageOnShow, usageSums } from './matrix.ts';
import { dayAndTime, dayWords, plural } from './model.ts';
import { noToolsLead, notRead, previewReason } from './pages.ts';
import { rowCount } from './pluginrows.ts';
import { fromAnyPlugin } from './origins.ts';
import { pluginsInstalled, takesItemsOnly } from './pluginstatus.ts';
import { heldKinds } from './presence.ts';
import type { Arrival, HarnessId, HomeView, Snapshot } from './types.ts';
import { updateLine } from './updateview.ts';
import { asksNow, whatYesDoes } from './setupcounts.ts';
import { settingsReset } from './settingspage.ts';
import { USAGE_DAYS, type KindUsage, type ToolHistory } from './usagerow.ts';
import { shortBuild } from './values.ts';
import { andList, autoAddName, byToolOrder, kindNames, kindNouns, orList, toolNames } from './words.ts';

/** Session-only fold state for "Also on this Mac/computer", reset when the home changes. */
let otherAppsOpen = false, otherAppsHome = '';

/** One line of the page: its mark, then words and links that wrap under themselves. */
const line = (id: string, glyph: Parameters<typeof icon>[0], tone: string, ...rest: (Node | string | null)[]) => h('p.overview-line', { id }, icon(glyph, 14, tone), ...rest);
const link = (label: string, id: string, onclick: () => void, disabled?: string) => button({ disabled, variant: 'link', size: 'micro', label, id, onclick });

// ---------- The lead: what Central Knot does, while nothing is on ----------

/**
 * What Central Knot keeps the same, between the managed tools only, naming only the kinds a tool here can hold. A kind not every
 * tool here holds says which do, or which don't ("… in all but Codex"). Left-out tools stay in the tools table.
 */
function leadSentence(home: HomeView): string {
  const tools = homeTools(), named = andList(tools.map(tool => toolNames[tool]));
  const holdersOf = { skills: tools, mcp: home.mcp.tools, agents: home.agents.tools };
  const held = heldKinds(home).map(kind => [kindNouns[kind].many, holdersOf[kind]] as const);
  const only = home.sync.present.length > 1 ? `It manages only ${named} here` : `Only ${named} is in this home`;
  if (tools.length === 1) return `Central Knot keeps the ${andList(held.map(([kind]) => kind))} you choose the same between your tools. ${only}, so there is nothing to keep in step yet.`;
  const everywhere = held.filter(([, holders]) => holders.length === tools.length).map(([kind]) => kind);
  const some = held.filter(([, holders]) => holders.length < tools.length).map(([kind, holders]) => {
    const without = tools.filter(tool => !holders.includes(tool));
    return holders.length >= without.length ? `${kind} in all but ${andList(without.map(tool => toolNames[tool]))}` : `${kind} in ${andList(holders.map(tool => toolNames[tool]))}`;
  });
  return `Central Knot keeps the ${andList(everywhere)} you choose the same in ${named}${some.map(part => `; ${part}`).join('')}.`;
}

/**
 * The lead's next step, only where the page can't show it: with one tool there is nothing to keep in step, so it says how a
 * second one joins; with two tools or more the cards below are the step. Nothing is found only where no card counts anything (a
 * plugin's items are rows too: pluginrows.ts rowCount).
 */
function nextStep(home: HomeView): string {
  if (!heldKinds(home).some(kind => rowCount(home, kind))) return ' Nothing found in this home yet.';
  // A tool left out has its own row with Manage in the tools table.
  return homeTools().length === 1 && home.sync.present.length < 2
    ? ' When a second tool is installed, or its folder appears here, Central Knot finds it on its own; then manage what you want the same in both.' : '';
}

/** The practice copy explains itself the first times it opens: what it is, that it is safe, and how to move to the real thing. */
function practiceBanner() {
  if (state.home?.mode !== 'fixture' || !practiceNoteOpen()) return null;
  const real = button({ variant: 'link', size: 'small', label: `or use ${realHomeName}`, id: 'intro-use-real', onclick: () => void loadHome('actual') });
  real.title = 'Only reads your tools; nothing is written there until you say so.';
  return h('div.intro', { role: 'note' },
    h('div.intro-text', {}, h('strong', {}, 'This is a practice copy.'),
      h('span', {}, ' Sample skills, MCP servers and agents in a throwaway folder. Nothing here touches your real tools, so try anything.')),
    // The first step stays inside the sandbox; the real home is the quieter second choice.
    button({ variant: 'primary', size: 'small', label: 'Try it: open Skills', id: 'intro-try', onclick: () => openKind('skills') }), real,
    button({ variant: 'ghost', size: 'small', icon: 'x', name: 'Hide this note', id: 'intro-dismiss', onclick: () => { setPracticeNote(false); rerender(); } }));
}

// ---------- What needs you ----------

/**
 * File marks drawn in Overview's one `cardFiles` place (walkthrough, sole copies line, setup review fold, kind cards' most used, and warning cards'
 * readable broken skills), each paired with where its panel attaches in the single `placePanel` call at the end of `overviewPage`.
 */
type OverviewMarks = { mark: FileMark; place: (panel: HTMLElement) => void }[];
const askedHere = (home: HomeView, marks: OverviewMarks) => (kind: PageKind, key: string, then: () => void) => {
  const built = libraryCopyQuestion(kind, key, then, cardFiles, 'walk');
  if (built) {
    if (openCodeReadsFromClaude(home, kind, key)) built.block.querySelector('.compare-note')?.append(' ', OPENCODE_SHARED_NOTE);
    for (const mark of built.marks) if (mark) marks.push({ mark, place: panel => built.block.append(panel) });
  }
  return built?.block ?? null;
};

/** Why the home can't be written (app.ts whyReadOnly): preview only, or a record that stops every write; with no tool managed too. */
function readOnlyLine(home: HomeView): HTMLElement | null {
  const why = whyReadOnly(home);
  if (!why) return null;
  if (home.sync.access.allowed) return line('overview-stopped', 'circle-alert', 'tone-danger', why);
  return line('overview-preview', 'lock', 'tone-warning', `Automatic sync is paused. Preview only: ${previewReason(why)}.`);
}

/** What a tool's arrival line says (types.ts Arrival): "Central Knot now manages OpenCode. Copied 2 items.", and before a sync has brought it into line, what that sync does. */
const arrivedWords = ({ tool, copied }: Arrival) => `Central Knot now manages ${toolNames[tool]}. ${copied === undefined
  ? 'Its items are copied there at the next sync.' : copied ? `Copied ${plural(copied, 'item')}.` : 'No items needed copying.'}`;

/**
 * A line for each tool that came under management by itself here (types.ts SyncView arrived, from arrivals.ts): what it says,
 * an in-place Leave <Tool> out button (disclosing Resume beside it when pending), and its ×, which closes it for good in this
 * home, at once on the page.
 */
const arrivalLines = (home: HomeView) => home.sync.arrived.map(arrival => {
  const { tool } = arrival;
  const id = `overview-arrived-${tool}`, locked = manageLocked(home);
  const resumes = !locked && clickResumes(home);
  const help = `Stop writing in ${toolNames[tool]}. Its copies stay, and every item stays as it is.${resumeWords(home)}`;
  const close = () => { home.sync.arrived = home.sync.arrived.filter(other => other.tool !== tool); rerender(); void window.centralKnot.dismissArrival(tool, home.home); };
  return h('p.overview-line.overview-choosing', { id },
    h('span.overview-choosing-text', {}, icon('boxes', 14, 'tone-muted'), arrivedWords(arrival)), ' ',
    button({ variant: 'outline', size: 'small', label: `Leave ${toolNames[tool]} out`, id: `${id}-leave`,
      disabled: locked ?? acting(), attrs: { title: help }, onclick: () => void manageTool(tool, false, home.home) }),
    resumes ? ' (sync is waiting for Resume; this also resumes it)' : null,
    button({ variant: 'ghost', size: 'micro', icon: 'x', name: `Close: Central Knot now manages ${toolNames[tool]}`, id: `${id}-dismiss`, onclick: close }));
});

/**
 * What needs the person, before any figure, in this order: that Central Knot's settings file couldn't be read at launch, with the
 * way to Settings, which says where the old file is (settingspage.ts settingsReset); first setup (after the problems when a kind is
 * stopped; its question, or Resume: firstsetup.ts setupLead); an update to install (updateview.ts updateLine); why the home can't
 * be written (readOnlyLine); each kind's problems, each said once (but the stop said above: matrix.ts problemsBesideStop); found
 * items whose copies differ, or the walkthrough choosing them (firstsetup.ts copiesLine, asking with `marks`); Automatic sync off,
 * but while this page's band offers Sync once (Yes with it off: app.ts switchSyncEverything), which says it alone; then each tool
 * that came under management by itself, until it is closed (arrivalLines).
 */
function needsYou(home: HomeView, marks: OverviewMarks): HTMLElement | null {
  const empty = noToolManaged(), kinds = heldKinds(home), said = new Set<string>();
  const problems = empty ? [] : kinds.flatMap(kind => {
    const unread = Object.values(home[kind].unreadReasons ?? {}), suffix = ' could not be read.';
    const whole = (text: string) => unread.some(why => why === text || (text.endsWith(suffix) && why.includes(text.slice(0, -suffix.length))));
    return problemsBesideStop(home[kind].problems, home.sync.gate).filter(problem => !said.has(problem) && said.add(problem)).map((problem, at) => {
      const body = problemNodes(problem, problem, home[kind].problemPaths?.[problem]);
      return line(`overview-${kind}-problem-${at}`, 'triangle-alert', 'tone-warning', ...body,
        ...(whole(problem) ? [] : [' ', link(`Open ${kindNouns[kind].title}`, `overview-${kind}-problem-${at}-open`, () => openKind(kind))]));
    });
  });
  // Drawn even with no tool managed (it draws nothing then), so an open walk ends.
  let copiesMark: FileMark | undefined;
  const copies = copiesLine(home, askedHere(home, marks), (kind, key) => (copiesMark = itemFile(cardFiles, kind, key, 'copies'))?.mark);
  if (copies && copiesMark) marks.push({ mark: copiesMark, place: panel => { copies.classList.add('file-anchored'); copies.after(panel); } });
  const offered = state.outcome?.page === 'overview' && state.outcome.act?.id === 'outcome-sync-once';
  const asking = asksNow(home) === 'question';
  const syncOff = empty || whyReadOnly(home) || home.syncOn || offered ? null
    : line('overview-sync-off', 'circle-minus', 'tone-warning',
      asking && whatYesDoes(home).takes > 0 ? `Automatic sync is off. If you choose ‘${autoAddName}’, nothing is added until you turn on Automatic sync or press `
        : asking ? 'Automatic sync is off: syncing items and edits waits until you turn it on or '
        : 'Automatic sync is off: edits wait until you turn it on or ',
      link('Sync once', 'overview-sync-now', () => void syncNow(), acting()), '.');
  const setupFile = {
    markFor: (kind: PageKind, key: string, group: string, row: () => HTMLElement) => {
      const occ = `setup-${group}`;
      const built = itemFile(cardFiles, kind, key, occ) ?? keptFile(cardFiles, kind, key, occ);
      if (built) marks.push({ mark: built, place: panel => { const el = row(); el.classList.add('file-anchored'); el.after(panel); } });
      return built?.mark;
    },
    closeOpen: () => { if (cardFiles.occurrenceId?.startsWith('setup-') && cardFiles.view.openFile) setFile(cardFiles, undefined, undefined, false, undefined, false); },
  };
  // Answered homes can also need Resume (for example after settings were repaired).
  const setup = empty ? null : setupLead(home, setupFile) ?? (!whyReadOnly(home) ? resumeBand({ kinds }) : null);
  const setupAfterStop = asking && kinds.some(kind => home[kind].gate.state === 'stopped');
  const reset = home.settingsUnread ? line('overview-settings-kept', 'circle-alert', 'tone-warning', `${settingsReset} `, link('Open Settings', 'overview-settings-kept-open', () => showPage('settings'))) : null;
  const lines = [reset, setupAfterStop ? null : setup, updateLine(), readOnlyLine(home), ...problems, setupAfterStop ? setup : null, copies, syncOff, ...arrivalLines(home)]
    .filter((each): each is HTMLElement => !!each);
  return lines.length ? h('div.overview-needs', { id: 'overview-needs' }, lines) : null;
}

// ---------- A card per kind ----------

/** How many of a kind were used in USAGE_DAYS: "…" while the first reading runs, nothing where no row has a figure (KindUsage figured). */
function usedWords(total: number, sum: KindUsage | undefined): string {
  if (!total || (!sum && !firstReadingRuns()) || (sum && !sum.figured)) return '';
  return `Used in ${USAGE_DAYS} days: ${sum ? sum.used.length : '…'}`;
}

/**
 * The three most used a kind's card names, none where no row of it has a figure (KindUsage figured), each with its file mark
 * (filepanel.ts itemFile: of its row as the Library finds it): worked out once a draw (kindCards), for the card's names and
 * marks and for its file.
 */
const topRows = (home: HomeView, kind: PageKind) => {
  const sum = usageSums()?.kinds[kind], shown = rowCount(home, kind) && sum?.figured ? sum.mostUsed : [];
  return shown.map(each => ({ ...each, file: itemFile(cardFiles, kind, each.key) }));
};
type TopRow = ReturnType<typeof topRows>[number];

/**
 * What the usage reading says of a kind: how many were used (usedWords), with Most used at that line's end where there are any,
 * and then the three most used (`top`), each a link to its row; both Most used and the three names open that kind in Most used
 * order for that visit without changing the saved Sort. Each name is cut at its end only where the count leaves no room, its
 * hover saying where it goes, then its file mark (topRows: its file opens under the card, cardFiles). Its four lines' room is
 * held by style.css (.kind-card-usage), so the card is as high before a reading lands as after.
 */
function cardUsage(kind: PageKind, total: number, sum: KindUsage | undefined, top: TopRow[]) {
  const used = usedWords(total, sum);
  const sorted = top.length ? h('button.kind-card-link.kind-card-sorted', { type: 'button', id: `overview-${kind}-most-used`, title: 'Opens the Library sorted by most used',
    onclick: () => openKind(kind, { order: 'most-used' }) }, 'Most used', icon('arrow-right', 12)) : null;
  return h('div.kind-card-usage', { id: `overview-${kind}-usage` },
    used ? h('p.kind-card-line', {}, used, sorted) : null,
    top.map((each, at) => h('p.kind-card-top-row', {},
      h('span.kind-card-top-item', {},
        h('button.kind-card-link.kind-card-top-name', { type: 'button', id: `overview-${kind}-top-${at}`,
          title: `Opens ${each.name}’s row in the Library, sorted by most used`, onclick: () => openKind(kind, { key: each.key, order: 'most-used' }) }, each.name),
        each.file?.mark),
      h('span.kind-card-top-sessions', {}, plural(each.sessions, 'session')))));
}

/**
 * Whether a kind is in step, by what its page shows: nothing where something of it can't be read (a tool's whole file, or one
 * copy: LibraryFacts unseen) or can't be written (what needs you says it at the top); else its changes waiting to sync
 * (libraryrow.ts waitsForSync); once something is on, any found rows not in Central Knot including differing copies ("N found, not added",
 * linking to that kind's Found section in the Library), else the state of the copies alone. A configured server may still need sign-in.
 */
function syncState(kind: PageKind, home: HomeView): HTMLElement | null {
  const view = home[kind], { facts, library } = kindSource(home, kind);
  const unsure = facts.some(fact => Object.keys(fact.unseen ?? {}).length > 0) || view.problems.length || view.unread.length;
  if (unsure || !view.access.allowed || view.gate.state === 'stopped' || view.gate.state === 'needs-resume') return null;
  const waiting = facts.filter(waitsForSync).length;
  if (waiting) return h('span.kind-card-state.tone-warning', {}, icon('clock', 13), `${plural(waiting, 'change')} waiting to sync`);
  if (!facts.some(fact => fact.on)) return null;
  const found = facts.filter(fact => !inLibrary(library[fact.key])).length;
  if (found) return h('span.kind-card-state.tone-muted', {},
    h('button.kind-card-link.kind-card-sorted', { type: 'button', id: `overview-${kind}-found`, 'aria-label': `${found} found, not added, ${kindNouns[kind].title}`, title: `Open ${kindNouns[kind].title} in the Library at Found`, onclick: () => openFoundItems(kind) },
      `${found} found, not added`, icon('arrow-right', 12)));
  if (facts.some(fact => asksWhichCopy(fact) || Object.keys(fact.cannot ?? {}).length)) return null;
  return h('span.kind-card-state.tone-muted', {}, kind === 'mcp' ? 'Configuration in sync' : 'Copies in sync');
}

/**
 * One kind: its page (the card's one button, over the whole card); how many there are, how many are On (the page's word: some may
 * still wait to sync), and how many came from some plugin (origins.ts fromAnyPlugin, as the Library's From says); whether it is in step
 * (syncState); its usage (cardUsage), its three most used given (`top`: kindCards); `.file-anchored` while its file panel is open.
 */
function kindCard(kind: PageKind, home: HomeView, top: TopRow[]) {
  const { title, short: noun } = kindNouns[kind], { facts, library } = kindSource(home, kind);
  const total = rowCount(home, kind), on = facts.filter(fact => fact.on).length, fromPlugins = fromAnyPlugin(home, kind);
  const noneLabel = Object.values(library).some(inLibrary) ? 'none on' : asksNow(home) === 'question' ? 'none synced yet' : 'none synced';
  const counts = total ? `${plural(total, noun[0], noun[1])} · ${on ? `${on} on` : noneLabel}${fromPlugins ? ` · ${fromPlugins} from plugins` : ''}` : `No ${noun[1]}`;
  return h('div.kind-card', {},
    h('div.kind-card-about', {},
      h('button.kind-card-main', { type: 'button', id: `overview-${kind}`, onclick: () => openKind(kind) },
        h('span.kind-card-head', {}, icon(kindGlyph[kind], 16), h('strong', {}, title), icon('arrow-right', 14, 'tone-faint'))),
      h('div.kind-card-summary', {}, h('span', {}, counts), syncState(kind, home))),
    cardUsage(kind, total, usageSums()?.kinds[kind], top));
}

// ---------- A most used item's file, under its card ----------

/**
 * The Overview as a file panel's place (filepanel.ts pagePlace): one file open at a time (a card's most used, the sole copies
 * line, a setup review item, a walkthrough card, or a warning card's readable broken skill). Opening closes any open info card; closing a warning
 * card's file returns focus to its visible ⚠ mark.
 */
const cardFiles = pagePlace('overview', { foundAndPlugins: true });
pairOverviewFile(cardFiles);
const pairOpen = cardFiles.opening, baseMarkOf = cardFiles.markOf!;
cardFiles.opening = (id, occ) => { pairOpen?.(id, occ); closeInfoCard(); };
cardFiles.markOf = id => (cardFiles.occurrenceId?.startsWith('problem-') ? `overview-${cardFiles.occurrenceId.slice(8)}-problems` : baseMarkOf(id));

/**
 * The cards, each registering its most used items' file marks so overviewPage's one placePanel call places an open panel right
 * after its card (spanning the cards' row via style.css .kind-cards).
 */
function kindCards(home: HomeView, kinds: PageKind[], marks: OverviewMarks) {
  return h('div.kind-cards', { 'data-count': String(kinds.length) }, kinds.map(kind => {
    const top = topRows(home, kind), card = kindCard(kind, home, top);
    for (const each of top) if (each.file) marks.push({ mark: each.file, place: panel => { card.classList.add('file-anchored'); card.after(panel); } });
    return card;
  }));
}

// ---------- Usage: the strip that says it and collects it again ----------

/**
 * The usage reading's strip, as high in each state: its three sentences share one place, the others kept but not shown
 * (style.css .band-stack). Collecting (by itself when a home opens, or on Update); collected, when, with Update usage statistics
 * and, where any kind has unused items, one link to them all on the Library; or the history couldn't be read, with Try again,
 * in a box. Both buttons collect without opening the item lists' band.
 */
function usageStrip(kinds: readonly PageKind[]) {
  const read = usageOnShow();
  const now = state.usage.state === 'reading' ? 0 : state.usage.state === 'failed' || !read ? 2 : 1;
  const unused = unusedCount(kinds);
  const again = (label: string, id: string, shown: boolean) => button({ variant: 'link', size: 'micro', label, id: shown ? id : undefined, onclick: () => void collectUsage() });
  const unusedLink = unused ? h('button.btn.outline.micro.overview-unused-btn', {
    type: 'button',
    id: now === 1 ? 'overview-unused' : undefined,
    onclick: () => openKind('all', { filter: 'unused' }),
  }, h('span.btn-label', {}, `No use seen in ${USAGE_DAYS} days: ${unused}`), icon('arrow-right', 13)) : null;
  const meta = h('span.overview-usage-meta', {}, icon('history', 14, 'tone-muted'), `Usage collected ${dayAndTime(read?.at ?? new Date().toISOString())}. `,
    again('Update usage statistics', 'overview-collect-usage', now === 1));
  const sentences = [
    [icon('refresh-cw', 14, 'spin tone-muted'), 'Collecting usage statistics: reading your tools’ session history on this computer. Nothing leaves it.'],
    [...(unusedLink ? [unusedLink, ' '] : []), meta],
    [icon('triangle-alert', 14, 'tone-warning'), 'Your tools’ session history couldn’t be read. ', again('Try again', 'overview-collect-again', now === 2)],
  ];
  return h(`div.overview-usage${now === 2 ? '.overview-usage-failed' : ''}`, { id: 'overview-usage', role: 'status' },
    h('span.band-stack', {}, sentences.map((parts, at) => h(`span.overview-usage-text${at === 1 ? '.overview-usage-collected' : ''}${at === now ? '' : '.band-unshown'}`, {}, ...parts))));
}

// ---------- A row per installed tool ----------

/** A per-cell `?` (or `<N> ?`) info mark explaining an unread count, plugin record, or session history. */
const unreadMark = (id: string, label: string, ariaLabel: string, text: string | Child[], face: Child | Child[] = '?', look = 'tools-dash.tools-unread') => {
  const wrap = infoMark(id, label, text, { face, look });
  wrap.querySelector('button')?.setAttribute('aria-label', ariaLabel);
  return wrap;
};

/**
 * Sessions in the last USAGE_DAYS days: per-cell "?" or "<N> ?" infoMark for unread/partial history, or the count with
 * its start day for a short history. A tool a reading (`read`) holds no history of has none read (usage.ts readers: Antigravity),
 * a dash whose (?) says so; with no reading the cell is empty, as the usage line says why.
 */
function sessionsCell(tool: HarnessId, history: ToolHistory | undefined, read: boolean) {
  if (firstReadingRuns()) return h('td.tools-sessions.tone-faint', {}, '…');
  if (!history) return h(`td.tools-sessions${read ? '.tone-faint' : ''}`, {}, read
    ? dash({ id: `overview-${tool}-sessions-reason`, label: `${toolNames[tool]} sessions`, text: `Central Knot doesn’t read ${toolNames[tool]}’s session history yet.`, face: 'Not read' }) : null);
  if (history.goes === 'unread') {
    return h('td.tools-sessions', {}, unreadMark(`overview-${tool}-sessions-unread`, `${toolNames[tool]} sessions`,
      `?, ${toolNames[tool]} session history couldn’t be read`, `${toolNames[tool]}’s session history couldn’t be read.`, '?', 'tools-dash.tools-sessions-unread'));
  }
  if (history.goes === 'partial') {
    return h('td.tools-sessions', {}, unreadMark(`overview-${tool}-sessions-unread`, `${toolNames[tool]} sessions`,
      `${history.recent} ?, only part of ${toolNames[tool]}’s session history could be read`,
      `Only part of ${toolNames[tool]}’s session history could be read. ${history.recent} ${history.recent === 1 ? 'was' : 'were'} counted; there may be more.`,
      [h('strong.tools-count', {}, String(history.recent)), ' ?'], 'tools-dash.tools-sessions-unread'));
  }
  if (history.goes === 'none') return h('td.tools-sessions.tone-muted', {}, 'no sessions');
  const since = history.goes === 'from' ? h('span.tone-muted', {}, ` · history from ${dayWords(history.from)}`) : null;
  return h('td.tools-sessions', {}, h('strong.tools-count', {}, String(history.recent)), since);
}

/** Why a count cell is not a figure, as the tool's page on Harnesses says it: its (?)'s id, what it is about, its words, and optional face (default "—"). */
interface DashWhy { id: string; label: string; text: string; face?: string }
/** A cell's "—" (or short label) with its (?), which says why; a worded face leads the button's accessible name. */
const dash = (why: DashWhy) => {
  const wrap = infoMark(why.id, why.label, why.text, { face: [why.face ?? '—', icon('circle-question-mark', 14)], look: 'tools-dash' });
  if (why.face) wrap.querySelector('button')?.setAttribute('aria-label', `${why.face}, about ${why.label}`);
  return wrap;
};

/**
 * Every installed tool in natural order: managed tools show their version/detection tag, optional amber read-problem card listing
 * each problem with its file mark or path + Show in folder (and <Tool>'s About only when About adds more), clickable counts to
 * each tab with partsOf hovers, per-cell ? info marks for unread files/records/sessions, and dashes whose (?) explains
 * unsupported kinds/plugins/sessions. Left-out tools stay in place with an ordinary-ink name opening Harnesses and Manage <Tool>
 * with its inline question and file panel; non-actual homes carry a (?) mark beside the heading, and a closed Also on fold sits below.
 */
function toolsTable(home: HomeView, file: ReturnType<typeof manageOverviewFile>, marks: OverviewMarks) {
  const present = [...home.sync.present].sort(byToolOrder), managedSet = new Set(homeTools()), anyManaged = managedSet.size > 0;
  const kinds = heldKinds(home), plugins = !absentKinds().includes('plugins'), sums = usageSums(), histories = sums?.tools ?? [];
  const colCount = anyManaged ? 1 + kinds.length + (plugins ? 1 : 0) + 1 : 2, locked = manageLocked(home);
  const snapOf = (tool: HarnessId) => home.snapshots.find(snapshot => snapshot.harness === tool);
  const versionTag = (snap?: Snapshot): [string, string] | undefined => {
    if (home.mode !== 'actual' || !snap) return undefined;
    const label = snap.probe.version || (snap.detection === 'App only' || snap.detection === 'Version unknown' || snap.detection === 'Installed' ? snap.detection : '');
    return label ? [label, detectionLine(snap, home)] : undefined;
  };
  const countLink = (tool: HarnessId, tab: PageKind | 'plugins', count: number, title: string, ariaLabel: string) => h('button.tools-count-link', {
    type: 'button', id: `overview-${tool}-${tab}`, disabled: !!state.busy, title, 'aria-label': ariaLabel,
    onclick: () => goHarness(tool, tab),
  }, String(count));
  const problemsMark = (tool: HarnessId, snap: Snapshot, issues: readonly string[], onRow: () => HTMLElement) => {
    const files = snap.issueFiles;
    const lines = issues.map((issue, at) => {
      const f = files?.[at], mark = f?.directory && f.folder && f.rootLabel ? issueFile(cardFiles, tool, f.folder, f.rootLabel, f.directory, `problem-${tool}`) : undefined;
      if (mark) marks.push({ mark, place: panel => { const row = onRow(); row.classList.add('file-anchored'); row.after(h('tr.tools-manage-row', { 'data-issue-for': tool }, h('td', { colspan: String(colCount) }, panel))); } });
      if (mark) return h('span.info-line', {}, f?.folder && issue.startsWith(`${f.folder}: `) ? [h('strong.item-name', {}, f.folder), mark.mark, issue.slice(f.folder.length)] : [issue, mark.mark]);
      return h('span.info-line', {}, issue, f?.path ? h('span.info-path', {}, pathText(shownPath(f.path), f.path), showInFolder(f.path)) : null);
    });
    const about = issues.some((_, at) => !files?.[at]) ? h('span.info-line', {}, h('button.inline-link', { type: 'button', id: `overview-${tool}-problems-about`, disabled: !!state.busy,
      onclick: () => { closeInfoCard(); goHarness(tool, 'about'); } }, `${toolNames[tool]}’s About`)) : null;
    const wrap = infoMark(`overview-${tool}-problems`, `${toolNames[tool]} read problems`, about ? [...lines, about] : lines, { face: icon('triangle-alert', 14, 'tone-warning'), look: 'tools-problem' });
    wrap.querySelector('button')?.setAttribute('aria-label', `${toolNames[tool]}: ${plural(issues.length, 'read problem')}`);
    return wrap;
  };
  const why = (tool: HarnessId, part: string, label: string, text: string): DashWhy => ({ id: `overview-${tool}-${part}-reason`, label: `${toolNames[tool]} ${label}`, text });
  const kindCell = (tool: HarnessId, kind: PageKind) => {
    const counted = tally(home, kind, tool), noun = kindNouns[kind];
    if (!counted.supported) return h('td.num.tone-faint', {}, dash(why(tool, kind, noun.title, kindNotUsed(tool, kind))));
    if (home[kind].unread.includes(tool)) {
      const text = kindUnreadText(home, kind, tool), fullPath = home[kind].unreadPaths?.[tool];
      return h('td.num', {}, unreadMark(`overview-${tool}-${kind}-unread`, `${toolNames[tool]} ${noun.title}`, `?, ${toolNames[tool]} ${noun.many} couldn’t be read`,
        fullPath ? problemNodes(text, text, fullPath) : text));
    }
    const parts = partsOf(counted);
    const title = `${parts ? `${parts}. ` : ''}Opens ${toolNames[tool]}’s ${noun.title} tab.`;
    const ariaLabel = `${toolNames[tool]}: ${plural(counted.total, noun.one, noun.many)}${parts ? ` (${parts})` : ''}. Opens ${toolNames[tool]}’s ${noun.title} tab.`;
    return h('td.num', {}, countLink(tool, kind, counted.total, title, ariaLabel));
  };
  const pluginsCell = (tool: HarnessId) => {
    const p = pluginsInstalled(home, tool);
    if (p.state === 'unsupported') return h('td.num.tools-plugins.tone-faint', {}, dash({ ...why(tool, 'plugins', 'Plugins', takesItemsOnly(toolNames[tool])), face: 'Items only' }));
    if (p.state === 'unknown') {
      return h('td.num.tools-plugins', {}, unreadMark(`overview-${tool}-plugins-unread`, `${toolNames[tool]} Plugins`,
        `?, ${toolNames[tool]} Plugins couldn’t be read`, pluginsUnreadText(tool)));
    }
    return h('td.num.tools-plugins', {}, countLink(tool, 'plugins', p.count,
      `Opens ${toolNames[tool]}’s Plugins tab.`, `${toolNames[tool]}: ${plural(p.count, 'installed plugin')}. Opens ${toolNames[tool]}’s Plugins tab.`));
  };
  const head = anyManaged
    ? h('tr', {}, h('th', { scope: 'col' }, 'Tool'), ...kinds.map(kind => h(`th.num.tools-${kind}`, { scope: 'col' }, kindNouns[kind].title)),
      plugins ? h('th.num.tools-plugins', { scope: 'col' }, 'Plugins') : null, h('th.tools-sessions', { scope: 'col' }, `Sessions, ${USAGE_DAYS} days`))
    : h('tr', {}, h('th.tools-col-tool', { scope: 'col' }, 'Tool'), h('th', { scope: 'col' }));
  const bodyRows = present.flatMap(tool => {
    const snap = snapOf(tool), ver = versionTag(snap);
    if (managedSet.has(tool)) {
      let row!: HTMLElement;
      const issues = snap ? readProblems(snap) : [];
      const meta = ver || issues.length ? h('span.tools-meta', {},
        ver ? h('span.tools-version', { title: ver[1] }, ver[0]) : null,
        issues.length ? problemsMark(tool, snap!, issues, () => row) : null) : null;
      row = h('tr', { 'data-tool': tool },
        h('th', { scope: 'row' },
          h('button.tools-tool', { type: 'button', id: `overview-tool-${tool}`, disabled: !!state.busy, title: `Open ${toolNames[tool]}`,
            onclick: () => goHarness(tool) },
            brandMark(tool, 14), h('span.tools-tool-name', {}, toolNames[tool])),
          meta),
        ...kinds.map(kind => kindCell(tool, kind)),
        plugins ? pluginsCell(tool) : null,
        sessionsCell(tool, histories.find(each => each.tool === tool), !!sums));
      return [row];
    }
    const q = manageQuestion(home, tool, OVERVIEW_MANAGE, file.tool === tool ? file.marks : undefined);
    const outRow = h(`tr.tools-row-out${file.tool === tool && file.panel ? '.file-anchored' : ''}`, { 'data-tool': tool, 'data-left-out': 'true' },
      h('th', { scope: 'row' },
        h('button.tools-tool.tools-tool-out', { type: 'button', id: `overview-tool-${tool}`, disabled: !!state.busy, title: `Open ${toolNames[tool]} (left out)`,
          onclick: () => goHarness(tool) }, brandMark(tool, 14), h('span.tools-tool-name', {}, toolNames[tool])),
        ver ? h('span.tools-version', { title: ver[1] }, ver[0]) : null),
      h('td.tools-out-cell', colCount > 2 ? { colspan: String(colCount - 1) } : {},
        h('div.tools-out-body', {},
          h('span.tools-out-note', { title: 'Central Knot writes nothing here.', 'aria-description': 'Central Knot writes nothing here.' }, 'Left out'),
          button({ variant: 'link', size: 'micro', label: `Manage ${toolNames[tool]}`, id: `overview-manage-${tool}`,
            disabled: locked ?? acting(),
            attrs: { title: `Review what managing ${toolNames[tool]} would change before turning it on.`, 'aria-expanded': String(!!q) },
            onclick: () => (q ? closeQuestion(`overview-manage-${tool}`) : void askManage(tool, OVERVIEW_MANAGE)) }))));
    const manageSubRow = q ? h('tr.tools-manage-row', { 'data-manage-for': tool },
      h('td', { colspan: String(colCount) }, q, file.tool === tool ? file.panel ?? null : null)) : null;
    return manageSubRow ? [outRow, manageSubRow] : [outRow];
  });
  if (home.home !== otherAppsHome) { otherAppsHome = home.home; otherAppsOpen = false; }
  const modeMark = home.mode !== 'actual' ? h('span.tools-note-mode', { 'data-info-block': true }, home.mode === 'fixture' ? 'Practice copy' : 'A folder',
    infoMark('tools-mode-info', home.mode === 'fixture' ? 'Practice copy' : 'Folder home',
      `Installed apps aren’t checked here. Switch to ${realHomeName} in the home menu to see their versions.`)) : null;
  const apps = home.otherApps ?? [];
  const otherApps = apps.length ? fold({ id: 'other-apps', toggleId: 'other-apps-toggle', open: otherAppsOpen,
    label: `Also on ${thisMachine}: ${apps.map(app => app.name).join(', ')}`, onToggle: open => { otherAppsOpen = open; rerender(); } },
    h('ul.other-apps-list', {}, apps.map(app => h('li.other-app', {},
      h('strong.other-app-name', {}, app.name, app.version ? h('span.other-app-version', {}, ` ${shortBuild(app.version)}`) : null),
      h('span.other-app-says', {}, app.says))))) : null;
  return h('section.overview-tools', { 'aria-labelledby': 'overview-tools-title' },
    h('div.tools-head', {}, h('h2.eyebrow', { id: 'overview-tools-title' }, 'Your tools'), modeMark),
    h('table.tools-table', {}, h('thead', {}, head), h('tbody', {}, ...bodyRows)),
    otherApps);
}

// ---------- The page ----------

export function overviewPage() {
  const home = state.home;
  if (!home) return notRead();
  const empty = noToolManaged(), hasInstalled = home.sync.present.length > 0;
  const absent = absentKinds(), band = outcomeBand(), kinds = heldKinds(home), next = nextStep(home), marks: OverviewMarks = [];
  const manageFile = manageOverviewFile(hasInstalled ? home : undefined);
  const needs = needsYou(home, marks), cards = empty ? null : kindCards(home, kinds, marks), tools = hasInstalled ? toolsTable(home, manageFile, marks) : null;
  const open = empty ? (placePanel(cardFiles, []), undefined) : placePanel(cardFiles, marks.map(each => each.mark));
  if (open) marks.find(each => each.mark === open.mark)?.place(open.panel);
  const lead = empty ? (hasInstalled ? h('p.overview-lead', {}, 'Central Knot manages none of the tools here.') : noToolsLead('overview'))
    : !anyOn(home) && asksNow(home) !== 'question' && next ? h('p.overview-lead', {}, leadSentence(home), next) : null;
  return h('div.page', {},
    band ? h('div.bands', {}, band) : null,
    h('div.scroll.overview-scroll', { id: 'overview-scroll' },
      practiceBanner(),
      // Until something is on, and only where the page can't show the next step (nextStep), the lead says what Central Knot does
      // (first setup's question, while it asks); otherwise the cards and the tools say it in figures.
      lead, needs, cards, empty ? null : usageStrip(kinds), tools,
      absent.length && !empty ? h('div.overview-more', {}, line('overview-absent', 'info', 'tone-muted', `No tool here holds ${orList(absent.map(kind => kindNames[kind]))}.`)) : null));
}
