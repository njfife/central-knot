// The page's entry: the window's header, status bar and Sync switch (navigation.ts owns the sidebar and menus), which page
// draws (renderPage: while another build holds this one, the held screen of otherbuildview.ts instead of every page, with the
// sidebar's update control kept), and drawing again on a change. On a list page the sync notices live in the header's 48px bar
// and the last result in a full-width second row while it shows, each whole only in its card (resultHere says the rule). A redraw keeps what is selected, the scroll places and the
// focus (render), Back and Forward put back a visit's scroll places (places.ts), and a press on a control it replaces still counts
// (dom.ts keepClicksAcrossRedraws). A redraw replaces a text field, its Undo and an input method's word in progress with it, so a
// Git repo read that brings what is shown (repopage.ts loadRepo) draws nothing, and the window's focus draws again except while an
// editor's text area has it (its listener, below). The page's
// state and actions are app.ts's; each page is drawn by its own module (pages.ts and the *page.ts modules, matrix.ts for the item tables).
import { settingsPage } from './settingspage.ts';
import packageInfo from '../package.json' with { type: 'json' };
import { acting, drawPage, fitStatusMessage, keepingFocus, noToolManagedSentence, paintStatusMessage, readAgain, startHome, rerender, setPlaceDrawn, setRenderer, setSync, state } from './app.ts';
import { afterLayout, button, closeInfoCard, fitBars, h, icon, keepClicksAcrossRedraws, keepSelection, runAfterLayout, syncInfoCard } from './dom.ts';
import { afterPageDrawn } from './selection.ts';
import type { IconName } from './icons.ts';
import { autoAddName } from './words.ts';
import { eventActions, homeChooser, listenForPanels, pageTitle, renderSidebar, scopeButton, signins } from './navigation.ts';
import { libraryPage, notRead } from './pages.ts';
import { overviewPage } from './overview.ts';
import { harnessesPage } from './harnesspage.ts';
import { pluginsPage, pluginsResult } from './pluginspage.ts';
import { pluginsResultPlace } from './pluginstate.ts';
import { afterPluginPageDrawn } from './pluginpage.ts';
import { backFromFiles, closeFilesList, headerNotices, listResult, openFilesList, resultInHeader } from './matrix.ts';
import { settleFileBox, settleFoundFileBox } from './filepanel.ts';
import { historyPage } from './historypage.ts';
import { mcpSigninPage } from './mcpsigninpage.ts';
import { sessionsPage } from './sessionspage.ts';
import { instructionsPage } from './instructionspage.ts';
import { hooksPage } from './hookspage.ts';
import { repoPage } from './repopage.ts';
import { sourcesPage } from './sourcespage.ts';
import { profilesPage, profileStatus } from './profilespage.ts';
import type { HomeView, SyncView } from './types.ts';
import { anyOn } from './itemrow.ts';
import { followUpdates, statusEnd } from './updateview.ts';
import { followPluginUpdates } from './pluginupdateview.ts';
import { forgetHeldResult, heldBy, heldScreen } from './otherbuildview.ts';
import { listenForTravel, offsetsNow, placeDrawn, putBack, recordDraw, restoring, syncHarnessPlace } from './places.ts';

const region = (id: string) => document.getElementById(id)!;
/** Below this window width the sidebar folds to its icon rail, unless the person chose a shape with the toggle. */
const RAIL_BELOW = 968;
/** From this content width (laptop full screen and up), an open row's details dock beside its table instead of under the row. */
const DOCK_FROM = 1200;

/**
 * The window decides the frame: the sidebar or its rail, and whether the content is wide enough to dock details (state.wide).
 * Inside the content area, style.css adapts to the content's own width (narrow tables, stacked two-pane pages) and
 * fitBars shortens a bar only when it overflows, so a resize redraws only when one of these two changes.
 */
function applyLayout(): { rail: boolean; wide: boolean } {
  const rail = state.sidebar ? state.sidebar === 'rail' : window.innerWidth < RAIL_BELOW;
  document.body.classList.toggle('rail', rail);
  const wide = document.getElementById('main')!.clientWidth >= DOCK_FROM;
  state.wide = wide;
  return { rail, wide };
}

const anythingOn = () => !!state.home && anyOn(state.home);

function renderHeader(rail: boolean) {
  const { bar, result } = resultHere();
  region('header').dataset.page = state.page;
  region('header').replaceChildren(
    h('div.header-bar', {},
      button({
        variant: 'ghost', icon: 'panel-left', name: rail ? 'Expand the sidebar' : 'Collapse the sidebar', id: 'sidebar-toggle',
        onclick: () => { state.sidebar = rail ? 'open' : 'rail'; rerender(); },
      }),
      h('h1.page-title', { id: 'page-title', tabindex: '-1' }, heldBy(state.home) ? 'One build at a time' : pageTitle()),
      ...bar,
      // The same Refresh on every page: it reads the home again, then the page's own data (on Plugins, every marketplace).
      h('div.header-end', {},
        state.home && syncSwitch(state.home),
        state.home && !heldBy(state.home) && scopeButton(state.home),
        button({ icon: 'refresh-cw', label: 'Refresh', name: 'Refresh', id: 'header-refresh', disabled: acting() ?? !state.home,
          attrs: { title: state.page === 'plugins' ? 'Refresh this home and all marketplaces and restore row order' : 'Refresh this home and restore row order' },
          onclick: () => void readAgain() })),
    ),
    ...(result ? [result] : []),
  );
}

function renderPage(needed: ReturnType<typeof signins>) {
  document.body.classList.toggle('page-harnesses', state.page === 'harnesses');
  const held = heldBy(state.home);
  if (held) { region('page').replaceChildren(heldScreen(state.home!, held)); return; }
  forgetHeldResult();
  if (state.page === 'history') {
    const feed = historyPage();
    const actions = state.home && eventActions(state.home, needed);
    if (actions) feed.prepend(actions);
    region('page').replaceChildren(feed);
    return;
  }
  const pages = {
    overview: overviewPage, library: libraryPage, mcpsignin: mcpSigninPage, plugins: pluginsPage, profiles: profilesPage,
    sessions: () => state.home ? sessionsPage(state.home) : notRead(), repo: repoPage, sources: sourcesPage,
    instructions: instructionsPage, hooks: hooksPage, settings: settingsPage, harnesses: harnessesPage,
  };
  region('page').replaceChildren(pages[state.page]());
}

/** What the home lets Central Knot write, said in the status bar; `short` stands in when the bar is narrow (style.css). */
function writeFact(sync: SyncView): { glyph: IconName; text: string; short?: string; tone: string } {
  if (heldBy(state.home)) return { glyph: 'lock', text: 'Paused: another build is here', short: 'Paused', tone: 'tone-warning' };
  if (sync.gate.state === 'stopped') return { glyph: 'circle-alert', text: 'Writing is stopped', tone: 'tone-danger' };
  if (!sync.access.allowed) return { glyph: 'lock', text: 'Preview only', tone: '' };
  if (state.home?.mode === 'actual') return { glyph: 'pencil-line', text: 'Writes to your real tools', short: 'Real tools', tone: '' };
  if (state.home?.mode === 'fixture') return { glyph: 'pencil-line', text: 'Changes stay here', short: 'Stays here', tone: '' };
  return { glyph: 'pencil-line', text: 'Changes write only inside this folder', short: 'Writes here only', tone: '' };
}

/**
 * The Automatic sync switch, the same one the menus carry. A preview-only home keeps it, disabled and grey, so it is
 * recognisably the same setting. With sync on and nothing synced yet it reads "On"; its tooltip says sync starts once
 * something is.
 */
function syncSwitch(home: HomeView) {
  // The accessible name always matches Settings, including the narrow header with a notice.
  const label = h('span.sync-label', {}, 'Automatic sync');
  // With no tool managed there is nothing to sync: the switch is shown, not offered.
  if (!home.sync.managed.length) {
    return h('span.status-item.sync-switch.sync-paused', { id: 'sync-switch', role: 'switch', 'aria-checked': 'false', 'aria-disabled': 'true', title: `${noToolManagedSentence(home)} So there is nothing to sync.` },
      label, h('span.sync-track.idle', { 'aria-hidden': 'true' }, h('span.sync-knob')), h('span.sync-state', {}, 'Nothing to sync'));
  }
  if (!home.sync.access.allowed) {
    return h('span.status-item.sync-switch.sync-paused', { id: 'sync-switch', role: 'switch', 'aria-checked': 'false', 'aria-disabled': 'true', title: home.sync.access.reason ?? 'Preview only: nothing is written here' },
      label, h('span.sync-track.idle', { 'aria-hidden': 'true' }, h('span.sync-knob')), h('span.sync-state', {}, 'Paused'));
  }
  const gate = home.sync.gate;
  const paused = home.syncOn && (gate.state === 'stopped' || gate.state === 'needs-resume') ? gate.reason : undefined;
  const idle = home.syncOn && !anythingOn();
  const diff = `The ‘${autoAddName}’ setting controls whether new items found in tools are added.`;
  const title = paused ? `Automatic sync is on but paused. ${paused} Click to turn Automatic sync off.`
    : idle ? `Automatic sync is on: starts once ${home.sync.syncEverything ? 'something turns up in a tool' : 'you turn something on'}, keeping items in Central Knot in step across tools. ${diff} Click to turn Automatic sync off.`
    : home.syncOn ? `Automatic sync is on: keeps items already in Central Knot in step across tools on its own. ${diff} Click to turn Automatic sync off.`
    : `Automatic sync is off: edits to items in Central Knot wait until you turn it on or use Sync once. ${diff} Click to turn Automatic sync on.`;
  return h(`button.status-item.sync-switch${paused ? '.sync-blocked' : ''}`, {
    type: 'button', id: 'sync-switch', role: 'switch', 'aria-checked': String(home.syncOn), 'aria-label': 'Automatic sync',
    'aria-description': title, disabled: !!acting(), title, onclick: () => void setSync(!home.syncOn),
  }, label, h(`span.sync-track${home.syncOn ? '.on' : ''}${idle ? '.idle' : ''}`, { 'aria-hidden': 'true' }, h('span.sync-knob')),
  h('span.sync-state', {}, paused ? 'On · paused' : home.syncOn ? 'On' : 'Off'));
}

function renderStatus() {
  const home = state.home;
  const write = home && writeFact(home.sync);
  region('status-facts').replaceChildren(
    home
      ? homeChooser(home)
      : h('span.status-item.status-home', {}, icon('eye', 14), state.busy ? 'Reading…' : 'No home read'),
    write ? h(`span.status-item${write.tone ? `.${write.tone}` : ''}`, { title: write.text }, icon(write.glyph, 14),
      h('span.status-clip.fact-long', {}, write.text), write.short ? h('span.status-clip.fact-short', {}, write.short) : null) : '',
    // The profile in use is always in sight, after the home and where it writes, and one click away from switching.
    (!heldBy(home) && profileStatus()) || '',
  );
  region('status-end').replaceChildren(...statusEnd(packageInfo.version));
  paintStatusMessage();
}

/**
 * The header's two rows on a list page: Row 1 (.header-bar, 48px) holds the page title, Refresh, the Notices control and
 * (with no result on show) the newest sync notice's line or the open notices card, keeping notice-only arrivals at 48px with
 * zero list movement. Row 2 (.header-result, full-width, 0px at rest, present only while a result shows and the notices card is
 * closed) holds the last click's result (matrix.ts resultInHeader) at a steady folded height across 1-line, 2-line, problem
 * and reload-step variants so rapid clicks never shift rows below, cut where it runs past them with Show all
 * (matrix.ts wholeToggle). Opening Show all (.result-whole) expands in flow below Row 1 (capped so toolbar controls and Find
 * stay clear); one card at a time (state.shownWhole), closing like a menu on Show less, Notices again, ×, Escape or a press
 * outside it (foldResult), and keeping its scroll through a redraw by its id (scrolledNow).
 */
function resultHere(): { bar: HTMLElement[]; result: HTMLElement | null } {
  let parts: HTMLElement[] = [];
  if (state.home && !heldBy(state.home) && resultInHeader()) {
    const place = pluginsResultPlace();
    parts = place ? pluginsResult() : listResult();
    // On a tool's Plugins tab, fall back to listResult() when no plugin result belongs here (e.g. a carried home-switch outcome).
    if (!parts.length && place && place !== 'plugins') parts = listResult();
  }
  const whole = parts.some(part => part.querySelector('#problems-show-all[aria-expanded="true"]'));
  const notices = state.home && !heldBy(state.home) ? headerNotices(parts.length > 0) : undefined;
  if (!whole && !notices?.card) state.shownWhole = undefined;
  const result = parts.length && !notices?.card ? h(`div.header-result${whole ? '.result-whole' : ''}`, { id: whole ? 'result-whole' : undefined, ...(whole ? { tabindex: '0', onscroll: (event: Event) => markMore(event.currentTarget as Element) } : {}) }, parts) : null;
  const bar = [notices?.lines, notices?.control].filter((part): part is HTMLElement => !!part);
  return { bar, result };
}
/**
 * Folds the open result or notices card on screen back to its compact header state, answering whether there was one. The redraw waits, so a click that folds it
 * still does its own work. The notices' card folded from within (a notice's way off the page, Escape) gives the focus back to Notices.
 */
function foldResult(fromWithin = false): boolean {
  const card = document.querySelector('#header .result-whole');
  if (!card) return false;
  state.shownWhole = undefined;
  if (fromWithin && card.id === 'notices-card') document.getElementById('notices')?.focus({ preventScroll: true });
  setTimeout(rerender);
  return true;
}
// A press that began in the card and is let go outside it (a selection dragged out) is no press outside: the card stays. A
// click from the keyboard (detail 0) has no press. In the notices' card, a notice's way off the page (History, its name's link to
// its row) closes it; every other action stays on this page and keeps it. The second click of a double click begun there, or on the
// notice in the lines, which opens the card, does nothing, wherever it lands: the first may have put something else under it (the
// card's top line, or a notice done leaving the list, which grows shorter).
const inCard = (event: Event) => !!(event.target as Element).closest('#header :is(.header-result, .notices-card)');
const leavesCard = (event: Event) => !!(event.target as Element).closest('#notices-card :is([id^="notice-history-"], [id^="notice-open-"])');
let pressedInCard = false, clickedInNotices = false;
document.addEventListener('pointerdown', event => { pressedInCard = inCard(event); }, true);
document.addEventListener('click', event => {
  if (event.detail > 1 && clickedInNotices) { event.stopImmediatePropagation(); event.preventDefault(); return; }
  clickedInNotices = !!(event.target as Element).closest('#notices-card, #header .header-notice');
  if (leavesCard(event)) foldResult(true); else if (!(event.detail && pressedInCard) && !inCard(event)) foldResult();
}, true);
// Escape closes any open info card first, else folds a header card, and does nothing else before any other Escape is heard:
// a find box, or a search field's own clearing, keeps its words.
window.addEventListener('keydown', event => { if (event.key === 'Escape' && (closeInfoCard() || foldResult(true))) { event.stopPropagation(); event.preventDefault(); } }, true);
// Coming back to the window draws it again (a notice drawn while it had no focus is seen now: matrix.ts markSeen; the words of time
// come up to date), except while an editor's text area has the focus: drawn again, it would lose its Undo, and its page draws no notices.
window.addEventListener('focus', () => { if (!document.activeElement?.matches('textarea.ins-text')) rerender(); });

// Laid out, and at each resize: show Show all only when lead text is cut, and refit the status-bar message.
const cut = (text: Element) => text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight;
const markMore = (box: Element | null) => box?.toggleAttribute('data-more', box.scrollHeight - box.scrollTop - box.clientHeight > 2);
/** Anchors #notices-card directly below #notices, clamped within #header's content width and above #status, then re-sizes any open notice file box. */
function placeNoticesCard(): void {
  const card = document.getElementById('notices-card'), btn = document.getElementById('notices'), header = document.getElementById('header');
  if (!card || !btn || !header) return;
  const box = btn.getBoundingClientRect(), pane = header.getBoundingClientRect();
  if (!box.width || !pane.width) return;
  const status = document.getElementById('status')?.getBoundingClientRect();
  const floor = status && status.height > 0 && status.top > 0 ? Math.min(window.innerHeight, status.top) : window.innerHeight;
  const cardTop = Math.round(box.bottom) + 4;
  const width = card.getBoundingClientRect().width;
  const left = Math.max(pane.left + 8, Math.min(box.right - width, pane.right - 8 - width));
  Object.assign(card.style, {
    top: `${cardTop - Math.round(pane.top)}px`,
    left: `${Math.round(left - pane.left)}px`,
    right: 'auto',
    maxHeight: `${Math.max(160, Math.floor(floor - cardTop - 8))}px`,
  });
  settleFileBox();
}
afterLayout(() => {
  const header = region('header'), more = header.querySelector<HTMLElement>('[data-when-cut]');
  const textCut = more ? (more.hidden = true, [...header.querySelectorAll('.band-done > .band-text, .toolbar-result-text')].some(cut)) : false;
  if (more) more.hidden = !textCut;
  fitStatusMessage();
  placeNoticesCard();
  markMore(document.getElementById('result-whole'));
});

/** The whole window drawn again, the focus kept on the control that had it (app.ts keepingFocus). */
function render() {
  if (!restoring) keepingFocus(renderWindow);
}

/**
 * The redraw's one rule for scroll places: every element with an id that is scrolled, either way, as the redraw begins (a page's
 * scroll area, a box inside it, the result's card, a text field) is put back where it was when the redraw draws that id again,
 * a text field only when it holds the same text. A box's id names what it shows (an item's copies, a version, a plugin's file, a
 * README as drawn), so other content starts at its top. Back and Forward keep a rule of their own (places.ts), as a visit's place
 * is stored and outlives moves, while a box's lasts only while its content is drawn.
 */
const scrolledNow = () => [...document.querySelectorAll<HTMLElement>('[id]')].filter(node => node.scrollTop || node.scrollLeft)
  .map(node => ({ id: node.id, top: node.scrollTop, left: node.scrollLeft, text: fieldText(node) }));
const fieldText = (node: Element) => (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement ? node.value : undefined);

function renderWindow() {
  const visitOffsets = offsetsNow(), kept = scrolledNow();
  const selected = keepSelection();
  const { rail } = applyLayout();
  syncHarnessPlace();
  const needed = signins();
  renderHeader(rail);
  drawPage(() => renderPage(needed));
  // Select's mode and a plugin page's folds live only while their own page is drawn: a draw without them ends them.
  afterPageDrawn();
  afterPluginPageDrawn();
  // After the header, which marks the notices it draws seen: the sidebar's dot is for those it didn't.
  renderSidebar(needed);
  recordDraw(visitOffsets);
  // Fit the status bar and header/toolbars first so afterLayout steps measure the settled list height (dom.ts fitBars, afterLayout).
  renderStatus();
  fitBars();
  runAfterLayout();
  // What was selected, then the scroll places, each where it was (scrolledNow), and over them the place of a visit Back or Forward
  // opened (places.ts putBack); keepingFocus puts the focus back after, without scrolling to it (dom.ts keepSelection neither
  // focuses nor scrolls).
  selected();
  for (const { id, top, left, text } of kept) {
    const node = document.getElementById(id);
    if (node && fieldText(node) === text) { Object.assign(node, { scrollTop: top, scrollLeft: left }); if (id === 'result-whole') markMore(node); }
  }
  putBack();
  settleFoundFileBox();
  syncInfoCard(true);
  if (state.home) document.body.dataset.ready = 'true';
}

setRenderer(render);
listenForTravel();
listenForPanels();
keepClicksAcrossRedraws(placeDrawn);
setPlaceDrawn(placeDrawn);

// The width a scroll area's scrollbar takes (0 for overlay scrollbars): padded scroll areas give it back from their
// right padding (style.css --scrollbar), so their content ends where the header's and the tables' do.
const probe = h('div.scroll', {});
document.body.append(probe);
document.documentElement.style.setProperty('--scrollbar', `${probe.offsetWidth - probe.clientWidth}px`);
probe.remove();

let narrowWindow = window.innerWidth < RAIL_BELOW;
window.addEventListener('resize', () => {
  // A toggled shape holds at the size it was chosen; crossing the breakpoint hands the choice back to the window.
  if ((window.innerWidth < RAIL_BELOW) !== narrowWindow) { narrowWindow = !narrowWindow; state.sidebar = undefined; }
  const before = { rail: document.body.classList.contains('rail'), wide: state.wide };
  const { rail, wide } = applyLayout();
  if (rail !== before.rail || wide !== before.wide) render();
});

// Bars refit whenever the content area changes width (a resize, the sidebar's shape) and once the fonts have loaded.
new ResizeObserver(() => { fitBars(); runAfterLayout(); settleFoundFileBox(); }).observe(document.getElementById('main')!);
void document.fonts.ready.then(() => { fitBars(); runAfterLayout(); });

document.addEventListener('keydown', event => {
  const target = event.target;
  const typing = target instanceof HTMLInputElement && target.type === 'text';
  if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) {
    const find = document.getElementById('find') ?? document.getElementById('skills-find');
    if (find) {
      event.preventDefault();
      if (find.id === 'skills-find' && find.offsetParent === null) openFilesList();
      else find.focus();
    }
  }
  // Escape leaves the Files and contents view for the table (closing a narrow list first); inside Find, it clears a non-empty
  // box (matrix.ts) or closes a narrow list when empty, without leaving wide Files; with a card open it only folds it (foldResult, above).
  if (event.key === 'Escape' && state.page === 'library' && state.libraryView === 'files' && !event.defaultPrevented) {
    if (!typing) { if (!closeFilesList()) backFromFiles(); }
    else if (target.id === 'skills-find') closeFilesList();
  }
});

// Updates are followed once the home is open, so what the opening said doesn't cover "now on the new version".
void startHome().then(() => { followUpdates(); followPluginUpdates(); });
