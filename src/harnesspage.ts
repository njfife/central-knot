// Harnesses: one place per tool. The list sums up what each one has, with its Manage switch (managecard.ts); a managed
// harness's own page manages its items with the same tables as the Library, each row's switch that tool's alone (matrix.ts
// tabSwitch), plus its instruction file and its plugins, under the header's breadcrumb, whose picker opens another managed harness
// (harnessTitle). A tool left out has its card and switch here, and no other page shows
// it as a tool (History's entries, and the Overview's tools table, which keeps its row dimmed with Manage, still name it). Nothing here has its own
// engine: every change goes through the pages it mirrors, or the switch's toolchoice.ts.
import { noteMove, KINDS, harnessManaged as managed, leaveResults, realHomeName, thisMachine, isKind, rerender, shownPath, showPage, state, type HarnessTab, type PageKind } from './app.ts';
import { forgetManageQuestion, manageCardFile, manageLocked, manageRow } from './managecard.ts';
import { pagePlace, placePanel } from './filepanel.ts';
import { MARK_WORDS, installId, installsIn, marketTitle, pluginsInstalled, takenItems, takesItemsOnly, versionDiffers, versionToCompare, viewStopped, type InstalledMarketPlugin } from './pluginstatus.ts';
import { pluginKey } from './pluginplan.ts';
import { inTool, pluginItemCount, rowCount, throughPluginHere } from './pluginrows.ts';
import { boxDoes, pluginTitle, uninstallControl, updateButton, updateOps } from './pluginparts.ts';
import { button, emptyState, h, icon, infoMark, pathText, section, toggle, withToolCount, type Child } from './dom.ts';
import { fullToolName, plural } from './model.ts';
import { andList, coworkWords, fileName, kindNouns, pageNames, toolNames as names } from './words.ts';
import { agentsKeptIn, hasCowork, takesPlugins, type AgentTool } from './presence.ts';
import { brandMark } from './brand.ts';
import { shortBuild } from './values.ts';
import type { DesktopApp, HarnessId, HomeView, InstructionFile, Snapshot } from './types.ts';
import { caughtUpBand, resetTablesForHarness, itemsTable, emptyList, libraryCopyQuestion, showFiltered } from './matrix.ts';
import { kindSource } from './itemrow.ts';
import { asksWhichCopy, inLibrary } from './libraryrow.ts';
import { aboutInstructions, instructionBands, instructionCard, instructionsNotRead } from './instructionspage.ts';
import { browse, clickOn, lineBox, loadPlugins, market, pluginBusy, shownDetail, titleShared, turnPlugin } from './pluginstate.ts';
import { copyButton, fact, kindEmpty, noToolsState, notRead } from './pages.ts';

const TABS: HarnessTab[] = ['skills', 'mcp', 'agents', 'instructions', 'plugins', 'about'];
/** A tab's name: the page of the same name's title, but Plugins for the plugins installed in that tool (their page's is pageNames.plugins). */
const tabLabel = (tab: HarnessTab) => (tab === 'about' ? 'About' : tab === 'plugins' ? 'Plugins' : kindNouns[tab].title);

/** A backslash separates folders only on Windows; elsewhere it can be part of a skill's name. */
const dirname = (path: string) => path.replace(/^[A-Za-z]:\\/.test(path) ? /[/\\][^/\\]*$/ : /\/[^/]*$/, '');

/** What could not be read in this tool's folders (a missing skills folder is not a problem). */
export const readProblems = (snapshot: Snapshot) => (snapshot.discovery === 'missing' ? [] : snapshot.issues ?? []);

/** The harnesses this home shows: this computer's home lists every tool, found or not; a folder only the ones it has. */
const listed = (home: HomeView) => home.snapshots.filter(snapshot => home.mode === 'actual' || home.sync.present.includes(snapshot.harness));

const supports = (home: HomeView, kind: PageKind, tool: HarnessId) => kindSource(home, kind).tools.includes(tool);
/** Said on the card, the tab's tooltip, the empty tab and the Overview's dash when Central Knot doesn't handle a kind for a tool (Antigravity's agents). */
export const kindNotUsed = (tool: HarnessId, kind: PageKind) => `Central Knot doesn’t handle ${kindNouns[kind].many} for ${names[tool]}.`;

/**
 * What one tool has of one kind: `total` (copies + plugin items + loads), Harnesses card's synced count (`on`, skills only when
 * applied; ignores `except` for servers/agents) and standalone plugin count (`plugins`), plus copies that differ (`differing`,
 * `differingSingle`) and `supported`. For Overview's `partsOf` hover (exhaustive partition of `total`, never by subtraction):
 * - `onHere`: own copies/loads On in the Library, not kept out of `tool` and not switched off in `tool`'s own settings;
 * - `found`: own copies not in the Library and not switched off in `tool`'s own settings;
 * - `offHere`: copies/loads switched off in `tool`'s own settings, Off in the Library, or kept out of `tool` via `except`;
 * - `viaHere` / `viaHereFrom`: enabled skills read from another tool's skills folder (no own copy or plugin);
 * - `via` / `viaFrom`: all skills read from another tool's skills folder (including switched-off ones, for Harnesses cards);
 * - `fromPlugins`: standalone plugin rows (`plugins`) plus Library rows folded onto a plugin in `tool`.
 */
export function tally(home: HomeView, kind: PageKind, tool: HarnessId) {
  const source = kindSource(home, kind);
  const here = source.facts.filter(item => inTool(item, tool));
  const plugins = pluginItemCount(home, kind, tool);
  const on = here.filter(item => item.on && (kind !== 'skills' ||
    (item.copies[tool] && !item.except.includes(tool) && source.library[item.key]?.applied[tool] !== undefined))).length;
  const viaOwner = (item: typeof here[number]) => {
    const from = item.loads?.[tool]?.in;
    return !item.copies[tool] && !item.plugin?.[tool] && from && from !== tool ? from : undefined;
  };
  const switchedOffHere = (item: typeof here[number]) => !!item.switchedOff?.includes(tool);
  const folded = (item: typeof here[number]) => !!throughPluginHere(item, tool);
  const viaIn = kind === 'skills' ? here.map(viaOwner).filter((from): from is HarnessId => !!from) : [];
  const via = viaIn.length;
  const viaFrom = via > 0 && viaIn.every(from => from === viaIn[0]) ? viaIn[0] : undefined;
  const activeVia = (item: typeof here[number]) => (kind === 'skills' && !switchedOffHere(item) ? viaOwner(item) : undefined);
  const viaHereIn = here.map(activeVia).filter((from): from is HarnessId => !!from);
  const viaHere = viaHereIn.length;
  const viaHereFrom = viaHere > 0 && viaHereIn.every(from => from === viaHereIn[0]) ? viaHereIn[0] : undefined;
  const foldedPlugins = here.filter(folded).length;
  const ownHere = here.filter(item => !folded(item) && !activeVia(item));
  const onHere = ownHere.filter(item => item.on && !item.except.includes(tool) && !switchedOffHere(item)).length;
  const found = ownHere.filter(item => !item.on && !inLibrary(source.library[item.key]) && !switchedOffHere(item)).length;
  const offHere = ownHere.filter(item => switchedOffHere(item) || (item.on ? item.except.includes(tool) : inLibrary(source.library[item.key]))).length;
  const differingItems = here.filter(asksWhichCopy);
  const only = differingItems.length === 1 ? differingItems[0]! : undefined;
  const differingSingle = only ? { key: only.key, name: only.name, via: viaOwner(only) } : undefined;
  return {
    kind, supported: source.tools.includes(tool), total: here.length + plugins, plugins, on,
    onHere, found, offHere, viaHere, viaHereFrom, fromPlugins: plugins + foldedPlugins, via, viaFrom,
    differing: differingItems.length, differingSingle,
  };
}

/** Hover breakdown for Overview's Your tools counts, derived directly from each row's facts. */
export function partsOf({ total, onHere, found, offHere, viaHere, viaHereFrom, fromPlugins }: ReturnType<typeof tally>): string {
  if (!total || onHere === total) return '';
  return [
    ...(onHere > 0 ? [`${onHere} on`] : []),
    ...(found > 0 ? [`${found} found, not added`] : []),
    ...(offHere > 0 ? [`${offHere} off or kept out`] : []),
    ...(viaHere > 0 ? [viaHereFrom ? `${viaHere} read from ${names[viaHereFrom]}’s skills folder` : `${viaHere} read from other tools’ skills folders`] : []),
    ...(fromPlugins > 0 ? [`${fromPlugins} from plugins`] : []),
  ].join(' · ');
}

const instructionOf = (tool: HarnessId): InstructionFile | undefined => state.instructions.data?.find(file => file.tool === tool);

/**
 * Plugins in this tool: `reading` or `failed` while the marketplaces are not read (the last good read is kept and shown), `unsupported`
 * when this tool takes no marketplace plugins (Pi), else what installsIn found.
 */
type PluginsHere = { state: 'reading' } | { state: 'failed' } | { state: 'unsupported' } | ({ state: 'read' } & NonNullable<ReturnType<typeof installsIn>>);
function pluginsIn(tool: HarnessId): PluginsHere {
  const view = market.view;
  if (!view) return market.read.state === 'failed' ? { state: 'failed' } : { state: 'reading' };
  const installs = installsIn(view, tool);
  return installs ? { state: 'read', ...installs } : { state: 'unsupported' };
}

/**
 * How the tool was found, short: a sample or chosen folder is only a folder; on this computer, its CLI (with its version),
 * its desktop app with no CLI, or neither. Both found: both named, since the app is never the CLI.
 */
export const detectionLine = (snapshot: Snapshot, home: HomeView) => {
  if (home.mode === 'fixture') return 'Sample folder';
  if (home.mode === 'custom') return 'Folder only';
  const app = snapshot.app ? appLine(snapshot.app) : '';
  if (snapshot.detection === 'Installed') return [snapshot.probe.version || 'Installed', app].filter(Boolean).join('; ');
  if (snapshot.detection === 'App only') return `${app} · no CLI found`;
  if (snapshot.detection === 'Version unknown') return ['Version unknown', app].filter(Boolean).join('; ');
  // A folder with no tool beside it: the tool is not installed, and its folder (shown under this line) is all that is here.
  if (snapshot.detection === 'Config found but app not detected') return 'Not found · only its folder is here';
  return snapshot.detection;
};
/**
 * A desktop app with its version and the version of what it carries: "Claude desktop 4.16336.0 (Code tab 2.1.317)". A
 * pre-release keeps only its first word: "1.0.102-0.unstable.r41779900948.gf482387" reads "1.0.102-unstable".
 */
const appLine = (app: DesktopApp) => `${app.name}${app.version ? ` ${app.version}` : ''}${app.carriedVersion && app.carriedVersion !== app.version ? ` (${app.carries} ${shortBuild(app.carriedVersion)})` : ''}`;

// ---------- Every harness ----------

type Count = {
  value: string;
  note?: string;
  parts?: string[];
  faint?: boolean;
  warn?: boolean;
  reason?: { id: string; text: string };
  noteInfo?: { id: string; text: string };
  link?: { id: string; label: string; title: string; open: () => void };
  describe?: string;
};
/**
 * One line of a card's counts: what, how many, and a short note. An empty `value` (an instruction file) lets its `link` and
 * `note` span both value and note tracks; a capability `reason` spans both tracks with a keyboard-accessible mark
 * (`infoMark`, ignoring `faint`); `warn` highlights unread counts on plain spans; `faint` dims plain non-numeric values
 * (`…`, `—`); `parts` keeps short phrases intact with CSS separators so wrapped lines never orphan a word; a bare count
 * carries `describe`.
 */
function countRow(label: string, count: Count | null, tool: HarnessId) {
  if (!count) return null;
  const { value, note, parts, faint = false, warn = false, reason, noteInfo, link, describe } = count;
  if (!value) {
    return h('div.harness-count', {},
      h('span.harness-count-label', {}, label),
      h('span.harness-count-note.harness-count-span', {},
        link ? h('button.harness-count-link', { type: 'button', id: link.id, title: link.title, disabled: !!state.busy, onclick: link.open }, link.label) : null,
        note ?? ''));
  }
  if (reason) {
    const wrap = infoMark(reason.id, `${names[tool]} ${label}`, reason.text, { face: [value, icon('circle-question-mark', 14)], look: 'harness-count-dash' });
    if (value !== '—') wrap.querySelector('button')?.setAttribute('aria-label', `${value}, about ${names[tool]} ${label}`);
    return h('div.harness-count', {}, h('span.harness-count-label', {}, label), h('span.harness-count-value.harness-count-span', {}, wrap));
  }
  const noteSpan = parts && parts.length > 1
    ? h('span.harness-count-note.harness-count-parts', {}, parts.map(part => h('span.harness-count-part', {}, part)))
    : h(`span.harness-count-note${warn ? '.harness-count-warn' : ''}`, {}, parts?.[0] ?? note ?? '');
  const tail = noteInfo ? h('span.harness-count-note-line', {}, noteSpan, infoMark(noteInfo.id, `${names[tool]} ${label}`, noteInfo.text)) : noteSpan;
  return h('div.harness-count', {},
    h('span.harness-count-label', {}, label),
    h(`span.harness-count-value${warn ? '.harness-count-warn' : faint ? '.tone-faint' : ''}`, { 'aria-description': describe }, value),
    tail);
}

function kindCount(home: HomeView, { kind, supported, total, plugins, on, via, viaFrom }: ReturnType<typeof tally>, tool: HarnessId): Count | null {
  if (!supported) return { value: '—', reason: { id: `harness-${tool}-${kind}-reason`, text: kindNotUsed(tool, kind) } };
  // Unread comes before any total, as on the Overview; known zero is omitted.
  if (home[kind]?.unread?.includes(tool)) {
    const why = home[kind].unreadReasons?.[tool];
    return { value: '?', note: 'couldn’t be read', warn: true, ...(why ? { noteInfo: { id: `harness-${tool}-${kind}-unread-reason`, text: why } } : {}) };
  }
  if (!total) return null;
  // A plugin's items are counted and said apart: they are never synced; skills read via another tool's folder are shown apart from unsynced own copies.
  const own = total - plugins;
  const unsynced = Math.max(0, own - on - via);
  const parts = [
    ...(own && on && (on < own || plugins) ? [`${on} synced`] : []),
    ...(unsynced ? [`${unsynced} not synced`] : []),
    ...(via ? [viaFrom ? `${via} via ${names[viaFrom]}` : `${via} read from other tools`] : []),
    ...(plugins ? [`${plugins} from plugins`] : []),
  ];
  return { value: String(total), parts, describe: parts.length ? undefined : plural(total, kindNouns[kind].one, kindNouns[kind].many) };
}

function instructionCount(tool: HarnessId): Count {
  // Files already read stay shown if a later read fails, here as on the Instructions tab.
  if (!state.instructions.data) return state.instructions.state === 'failed' ? { value: '?', note: 'couldn’t be read', warn: true } : { value: '…', faint: true };
  // A file, not a number: its name links straight to the tool's Instructions tab; no file yet stays plain.
  const file = instructionOf(tool);
  if (!file) return { value: '—', faint: true };
  if (!file.exists) return { value: '', note: 'no file yet' };
  return {
    value: '',
    note: file.text.trim() ? '' : ' (empty)',
    link: { id: `harness-${tool}-instructions`, label: fileName(file.path), title: `Open ${names[tool]}’s Instructions tab`, open: () => goHarness(tool, 'instructions') },
  };
}

/** A tool's plugins on its card (pluginstatus.ts pluginsInstalled, the Overview's count too). */
function pluginCount(tool: HarnessId): Count {
  const plugins = pluginsInstalled(state.home, tool);
  if (plugins.state === 'unsupported') return { value: 'Items only', reason: { id: `harness-${tool}-plugins-reason`, text: takesItemsOnly(names[tool]) } };
  if (plugins.state === 'unknown') return { value: '?', note: 'its record couldn’t be read', warn: true };
  return { value: String(plugins.count), describe: plural(plugins.count, 'installed plugin') };
}

/** Single owner for Harnesses' inline singleton copy chooser, mutually exclusive with Manage and scoped by home/visit. */
interface CopyChooser { tool: HarnessId; kind: PageKind; key: string; home: string; visit: number; closed?: true }
let chooser: CopyChooser | undefined;
const chooserFiles = pagePlace('harnesses', { foundAndPlugins: true });
const focusChooserBack = (open: CopyChooser) => (document.getElementById(`harness-${open.tool}-differ-${open.kind}`) ?? document.getElementById(`harness-${open.tool}`))?.focus();
function dropChooser(dismiss = true, redraw = false, refocus = false) {
  const open = chooser;
  if (dismiss && open) open.closed = true;
  chooser = undefined;
  Object.assign(chooserFiles, { view: {}, occurrenceId: undefined });
  if (redraw && open) rerender();
  if (refocus && open) focusChooserBack(open);
}
function toggleChooser(tool: HarnessId, kind: PageKind, key: string, home: string) {
  const same = chooser?.tool === tool && chooser.kind === kind && chooser.key === key && chooser.home === home && chooser.visit === state.visit;
  dropChooser();
  if (same) return rerender();
  forgetManageQuestion();
  chooser = { tool, kind, key, home, visit: state.visit };
  rerender();
  requestAnimationFrame(() => document.getElementById('harness-chooser')?.scrollIntoView({ block: 'nearest' }));
}
function finishChooser(open: CopyChooser) {
  if (open.closed || state.page !== 'harnesses' || state.harness || state.home?.home !== open.home || state.visit !== open.visit || (chooser && chooser !== open)) return;
  if (tally(state.home, open.kind, open.tool).differingSingle?.key === open.key) return;
  const active = document.activeElement;
  const focus = !active || active === document.body || active.id === `harness-${open.tool}-differ-${open.kind}` || !!active.closest?.('#harness-chooser');
  if (chooser === open) dropChooser(true, true);
  if (focus) focusChooserBack(open);
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || state.page !== 'harnesses' || state.harness || !chooser || chooserFiles.view.openFile) return;
  event.preventDefault();
  dropChooser(true, true, true);
});

/** What needs a look on a card: a singleton differing copy opens inline, plural differing copies navigate to that kind's tab, and read problems open About. */
function attentionLinks(snapshot: Snapshot, kinds: ReturnType<typeof tally>[], home: string, openKind?: PageKind) {
  const tool = snapshot.harness, issues = readProblems(snapshot);
  const trail = (text: string, end: 'arrow-right' | 'chevron-right' | 'chevron-down') => {
    const cut = text.lastIndexOf(' ');
    return h('span.harness-card-attention-label', {}, cut < 0 ? '' : text.slice(0, cut + 1),
      h('span.harness-card-attention-tail', {}, text.slice(cut + 1), icon(end, 12)));
  };
  const link = (id: string, glyph: 'diff' | 'triangle-alert', text: string, open: () => void, expand?: boolean) =>
    h('button.harness-card-attention', { type: 'button', id, disabled: !!state.busy, ...(expand !== undefined ? { 'aria-expanded': String(expand), ...(expand ? { 'aria-controls': 'harness-chooser' } : {}) } : {}), onclick: open },
      icon(glyph, 13), trail(text, expand === undefined ? 'arrow-right' : expand ? 'chevron-down' : 'chevron-right'));
  const links = [
    ...kinds.filter(({ differing }) => differing).map(({ kind, differing, differingSingle }) => link(`harness-${tool}-differ-${kind}`, 'diff',
      differingSingle ? `${differingSingle.name} has different copies${differingSingle.via ? ` (via ${names[differingSingle.via]})` : ''}` : `${differing} ${kindNouns[kind].many} with different copies`,
      differingSingle ? () => toggleChooser(tool, kind, differingSingle.key, home) : () => goHarness(tool, kind, { showOnly: kind }),
      differingSingle ? openKind === kind : undefined)),
    ...(issues.length ? [link(`harness-${tool}-problems`, 'triangle-alert', plural(issues.length, 'read problem'), () => goHarness(tool, 'about'))] : []),
  ];
  return links.length ? h('div.harness-card-links', {}, links) : null;
}

/**
 * One harness on the list. A managed tool's heading opens its page, and its card shows its counts and Manage switch;
 * a tool left out has its name, how it was found, its switch and its folder, and does not open; a tool not found has nothing
 * to count, so its card is its name, how to fix that, and its folder, and does not open.
 */
function summaryCard(snapshot: Snapshot, home: HomeView, file?: ReturnType<typeof manageCardFile>, openKind?: PageKind) {
  const tool = snapshot.harness;
  const here = managed(home, tool), installed = home.sync.present.includes(tool);
  const title = [brandMark(tool, 18), h('strong.harness-card-name', {}, names[tool])];
  // While an action runs, its result belongs to the harness it started on: the heading waits.
  const head = here
    ? h('button.harness-card-head', { type: 'button', id: `harness-${tool}`, disabled: !!state.busy, 'aria-label': `${names[tool]}. Open its page.`, onclick: () => goHarness(tool) },
      ...title, icon('arrow-right', 14))
    : h('span.harness-card-head', {}, ...title);
  // On this computer each card says how its tool was found; a sample or chosen folder is said once, in the note above.
  const status = home.mode === 'actual' ? h(`span.harness-card-status${installed ? '' : '.tone-faint'}`, {}, detectionLine(snapshot, home)) : null;
  const path = h('span.harness-card-path', {}, pathText(shownPath(snapshot.root), snapshot.root));
  const foot = (manage: HTMLElement) => {
    const sw = manage.querySelector?.<HTMLElement>(`#manage-${tool}`);
    if (sw?.onclick) { const prev = sw.onclick; sw.onclick = event => { dropChooser(); return prev.call(sw, event); }; }
    return h('div.harness-card-foot', {}, manage, path);
  };
  if (installed && !here) return h(`div.card.harness-card.harness-card-out${file?.panel ? '.file-anchored' : ''}`, { id: `harness-card-${tool}`, 'aria-label': `${names[tool]}: not managed` },
    h('div.harness-card-main', {}, head, status), foot(manageRow(home, tool, file?.marks)));
  if (!here) return h('div.card.harness-card.harness-card-missing', { id: `harness-card-${tool}`, 'aria-label': `${names[tool]}: not found` },
    // When no tool at all was found, the note above already says to install one; each card need not repeat it.
    h('div.harness-card-main', {}, head, status, home.sync.present.length ? h('span.harness-card-next', {}, `Install ${names[tool]}, then Refresh.`) : null), path);
  const kinds = KINDS.map(kind => tally(home, kind, tool));
  const kindRows = kinds.map(entry => countRow(tabLabel(entry.kind), kindCount(home, entry, tool), tool)).filter((row): row is HTMLElement => !!row);
  const extraRows = [countRow(tabLabel('instructions'), instructionCount(tool), tool), countRow(tabLabel('plugins'), pluginCount(tool), tool),
    // Cowork comes with Claude desktop and is no tool here: it uses the Claude account's plugins, said once on Claude Code's card.
    tool === 'claude-cli' && hasCowork(home.snapshots) ? countRow('Cowork', { value: '—', note: coworkWords.card, faint: true }, tool) : null]
    .filter((row): row is HTMLElement => !!row);
  const groups = [kindRows, extraRows].filter(rows => rows.length);
  // Two groups (the three kinds, then its file and plugins), which sit side by side on a wide card.
  const body = [head, status, groups.length ? h('span.harness-counts', {}, groups.map(rows => h('span.harness-count-group', {}, rows))) : null];
  return h(`div.card.harness-card${openKind ? '.chooser-anchored' : ''}`, { id: `harness-card-${tool}` },
    h('div.harness-card-main', {}, body),
    attentionLinks(snapshot, kinds, home.home, openKind), foot(manageRow(home, tool)));
}

/**
 * The one way to move within Harnesses: to a harness's page (on `tab` if given, else the tab last used) or, with no harness,
 * back to the list. The last action's result and what the last page showed stay behind; another harness starts with its
 * tables closed and Copies differ filters off. `showOnly`: open that kind's tab showing only items whose copies differ.
 * `fromKeyboard`: going back to the list from the keyboard puts focus (and its ring) on the harness's heading; a mouse return leaves it alone.
 */
export function goHarness(tool: HarnessId | undefined, tab?: HarnessTab, { fromKeyboard = true, showOnly }: { fromKeyboard?: boolean; showOnly?: PageKind } = {}) {
  dropChooser();
  noteMove();
  const from = state.harness;
  if (tool !== from) resetTablesForHarness();
  state.harness = tool;
  if (tab) state.harnessTab = tab;
  if (showOnly && tool) showFiltered(showOnly, 'attention', tool);
  // A home switch's result (and its Go back) survives one move, as it does across pages.
  leaveResults();
  rerender();
  if (tool) document.getElementById('harness-body')?.scrollTo(0, 0);
  else if (from && fromKeyboard) document.getElementById(`harness-${from}`)?.focus();
}

/**
 * Apps found on this computer that run the tools or read their files without being a tool Central Knot manages (T3 Code,
 * VS Code): each named once, with its version and what it means for what is set up here. Nothing when none is installed.
 */
function otherApps(home: HomeView) {
  const apps = home.otherApps ?? [];
  if (!apps.length) return null;
  return h('section.other-apps', { id: 'other-apps', 'aria-label': `Also on ${thisMachine}` },
    h('h2.other-apps-title', {}, `Also on ${thisMachine}`),
    h('ul', {}, apps.map(app => h('li.other-app', {}, h('strong.other-app-name', {}, app.name, app.version ? h('span.other-app-version', {}, ` ${shortBuild(app.version)}`) : null), h('span.other-app-says', {}, app.says)))));
}

const OPENCODE_SHARED_NOTE = 'OpenCode reads this skill from Claude Code’s skills folder.';

/** Whether OpenCode has a verified, enabled shared-folder read route from Claude Code for `key` (mirroring Overview's route checks). */
function openCodeReadsFromClaude(home: HomeView, kind: PageKind, key: string): boolean {
  if (kind !== 'skills' || !managed(home, 'opencode-cli') || !managed(home, 'claude-cli')) return false;
  if (!home.skills.tools.includes('opencode-cli') || !home.skills.tools.includes('claude-cli')) return false;
  if (home.skills.unread.includes('opencode-cli') || home.skills.unread.includes('claude-cli')) return false;
  const fact = home.skills.items.find(item => item.key === key);
  const load = fact?.loads?.['opencode-cli'];
  if (!fact || !load || load.in !== 'claude-cli' || fact.readsFrom?.['opencode-cli'] !== 'claude-cli') return false;
  if (fact.copies['opencode-cli'] || fact.cannot['opencode-cli'] || fact.unseen?.['opencode-cli'] || fact.unseen?.['claude-cli']) return false;
  return !load.switchedOff && !fact.switchedOff?.includes('opencode-cli') && !fact.switchProblem?.['opencode-cli'];
}

function everyHarness(home: HomeView, file: ReturnType<typeof manageCardFile>) {
  const cards = listed(home);
  if (chooser && (chooser.home !== home.home || chooser.visit !== state.visit || !managed(home, chooser.tool))) dropChooser();
  const open = chooser;
  const single = open && home.sync.present.length ? tally(home, open.kind, open.tool).differingSingle : undefined;
  const built = open && single?.key === open.key ? libraryCopyQuestion(open.kind, open.key, () => finishChooser(open), chooserFiles, 'harness') : null;
  if (built && open && openCodeReadsFromClaude(home, open.kind, open.key)) built.block.querySelector('.compare-note')?.append(' ', OPENCODE_SHARED_NOTE);
  const openFile = placePanel(chooserFiles, built?.marks ?? []);
  if (built && openFile && built.marks.includes(openFile.mark)) built.block.append(openFile.panel);
  if (open && !built) dropChooser(false);
  // What the passes since the last read copied where it was missing, every kind's: news on this list.
  const caught = caughtUpBand(home);
  // A home with no tools says so as every page does, with another home to choose; on this computer, which tools were looked for.
  // (A home whose tools are all left out lists them, each with its switch.)
  if (!home.sync.present.length) {
    const looked = home.mode === 'actual' ? `Not found on ${thisMachine}: ${andList(home.snapshots.map(snapshot => names[snapshot.harness]))}. Central Knot looks for them again each time it reads this home.` : undefined;
    return h('div.page', {}, noToolsState('harnesses', looked));
  }
  const chooserPanel = chooser && built ? h('div.card.details.details-differs.harness-chooser', { id: 'harness-chooser', role: 'region', 'aria-label': `Choose copy for ${single!.name}` },
    h('button.details-close', { type: 'button', id: 'harness-chooser-close', 'aria-label': 'Close', title: 'Close', onclick: () => dropChooser(true, true, true) }, icon('x', 14)),
    built.block) : null;
  const locked = manageLocked(home), modeNote = home.mode !== 'actual';
  const modeInfo = `Installed apps aren’t checked here. Switch to ${realHomeName} in the sidebar to see their versions.`;
  const notes: Child[][] = [
    // Where no Manage switch can be turned, said once here (each disabled switch's tooltip says it too).
    ...(locked ? [[locked]] : []),
    ...(modeNote ? [[h('span.tools-note-mode', { 'data-info-block': true }, home.mode === 'fixture' ? 'Practice copy' : 'A folder',
      infoMark('tools-mode-info', home.mode === 'fixture' ? 'Practice copy' : 'Folder home', modeInfo))]] : []),
  ];
  return h('div.page', {}, caught ? h('div.bands', {}, caught) : null,
    h('div.scroll.harness-scroll', { id: 'harnesses-scroll' },
      notes.length ? h('p.tools-note', {}, !modeNote || locked ? icon('info', 14, 'tone-muted') : null, h('span', {}, notes.flatMap((part, index) => (index ? [' ', ...part] : part)))) : null,
      withToolCount(h('div.harness-cards', { 'data-count': String(cards.length) }, cards.flatMap(snapshot => [
        summaryCard(snapshot, home, file.tool === snapshot.harness ? file : undefined, chooser?.tool === snapshot.harness ? chooser.kind : undefined),
        file.tool === snapshot.harness ? file.panel ?? null : null,
        chooser?.tool === snapshot.harness ? chooserPanel : null])), cards.length),
      otherApps(home)));
}

// ---------- One harness ----------

/** The tabs, each kind with its count. While an action runs they stay put, so its result lands on the tab it was started from. */
function tabs(home: HomeView, tool: HarnessId) {
  // A count, a dash where the tool doesn't use that kind (as on its card), or nothing (Instructions, About, still reading).
  // Kinds count copies here and elsewhere directly: tabs redraw on every Find keystroke, so no differing-copies work here.
  const count = (tab: HarnessTab): { shown: number | '—'; elsewhere: number } | undefined => {
    if (tab === 'plugins') { const plugins = pluginsInstalled(state.home, tool); return plugins.state === 'unknown' ? undefined : { shown: plugins.state === 'read' ? plugins.count : '—', elsewhere: 0 }; }
    if (!isKind(tab)) return undefined;
    if (!supports(home, tab, tool)) return { shown: '—', elsewhere: 0 };
    const facts = kindSource(home, tab).facts;
    const here = facts.filter(item => inTool(item, tool)).length;
    return { shown: here + pluginItemCount(home, tab, tool), elsewhere: facts.length - here };
  };
  return h('div.harness-tabs', { role: 'tablist', 'aria-label': `${names[tool]}` },
    TABS.map(tab => {
      const counted = count(tab);
      // A kind this tool cannot hold shows no count and a quieter tab; its tooltip and its page say why.
      return h(`button.harness-tab${state.harnessTab === tab ? '.selected' : ''}${counted?.shown === '—' ? '.harness-tab-none' : ''}`, {
        type: 'button', role: 'tab', id: `harness-tab-${tab}`, 'aria-selected': String(state.harnessTab === tab), disabled: !!state.busy && state.harnessTab !== tab,
        title: !counted ? undefined : counted.shown === '—' ? (isKind(tab) ? kindNotUsed(tool, tab) : takesItemsOnly(names[tool])) : `${counted.shown} in ${names[tool]}${counted.elsewhere ? ` · ${counted.elsewhere} only in other tools` : ''}`,
        onclick: () => goHarness(tool, tab),
      }, tabLabel(tab), counted && counted.shown !== '—' && counted.shown > 0 ? h('span.harness-tab-count', {}, String(counted.shown)) : null);
    }));
}

/** A kind the tool has no place for: said in place of its table. */
function unsupported(kind: PageKind, tool: HarnessId) {
  return h('div.page', {}, emptyState('plug', kindNotUsed(tool, kind), `Central Knot can’t read or write ${kindNouns[kind].many} for ${names[tool]}.`));
}

function kindTab(home: HomeView, kind: PageKind, tool: HarnessId) {
  if (!supports(home, kind, tool)) return unsupported(kind, tool);
  if (rowCount(home, kind)) return itemsTable(kind, tool);
  // Nothing of this kind anywhere: the kind's own empty state, under the table's bands, so a file that could not be read still says why.
  const empty = kindEmpty(kind);
  return emptyList(emptyState(empty.glyph, empty.title, empty.body), { kind, tool });
}

/** This tool's instruction file, with the same card, bands and editor as the Instructions page. */
function instructionsTab(tool: HarnessId) {
  const file = instructionOf(tool);
  const body = !state.instructions.data ? instructionsNotRead()
    : !file ? h('p.empty', {}, `${names[tool]} has no instruction file Central Knot reads.`)
      : [h('div.ins-about-line', {}, aboutInstructions([file], false),
        button({ variant: 'link', size: 'micro', label: 'Every tool’s file', id: 'harness-all-instructions', onclick: () => showPage('instructions') })), instructionCard(file, { titled: false, goToOther: other => goHarness(other, 'instructions') })];
  return h('div.page', {}, instructionBands(), h('div.scroll.harness-scroll', { id: 'harness-body' }, body));
}

/**
 * One installed plugin: its name (with marketplace whenever another listed catalog shares its title), recorded version, live click or
 * state line (with an accessible info mark when held/stuck), its Update where this tool's copy is behind (pluginparts.ts
 * updateOps, this tool's alone), Uninstall…, quiet Its page, and that tool's switch (pluginstate.ts lineBox).
 */
function pluginRow({ entry, plugin, version, installId }: InstalledMarketPlugin, tool: HarnessId) {
  const showMarket = titleShared(entry.source, plugin.name);
  const named = showMarket ? `${pluginTitle(plugin)} (${marketTitle(entry)})` : pluginTitle(plugin);
  const { box, mark, words } = lineBox(plugin.name, entry.name, entry.source, tool);
  const own = typeof box === 'object' ? box : undefined;
  const note = [marketTitle(entry), plugin.description, own?.line ? own.off : undefined].filter(Boolean).join(' · ');
  const live = clickOn(entry.source, plugin.name);
  const pending = live && live.state !== 'ended' ? live : undefined;
  const liveText = pending ? (pending.state === 'waiting' ? pending.said.waiting : pending.said.running) : undefined;
  const liveRow = pending && (!pending.tool || pending.tool === tool) ? h('span.plugin-click', { 'data-click': pending.state }, pending.state === 'waiting' ? icon('clock', 12) : icon('refresh-cw', 12, 'spin'), h('span', {}, liveText)) : null;
  const stateText = own ? own.line ?? (mark && (mark === 'kept-off' || mark === 'stays' || own.held) ? MARK_WORDS[mark] : undefined) : undefined;
  const stateTip = own?.line && own.off ? (mark === 'kept-off' ? `${words} ${own.off}` : own.off) : words;
  const stateWhy = stateText && own?.line && own.off ? infoMark(`harness-plugin-why-${entry.name}-${plugin.name}`, `${named}: ${stateText}`, own.off) : null;
  const stateRow = stateText ? (stateWhy ? h('span.harness-plugin-state-line', {}, h('span.harness-plugin-state', { title: stateTip }, stateText), stateWhy) : h('span.harness-plugin-state', { title: stateTip }, stateText)) : null;
  const does = own && mark && market.view ? boxDoes(market.view, entry, plugin.name, tool, mark, own.ticked, true, named) : undefined;
  const disabled = own?.off || liveText || state.busy || pluginBusy(entry.source, plugin.name);
  const pageLink = button({ variant: 'link', size: 'small', label: 'Its page', name: `Open ${named} in ${pageNames.plugins}`, id: `harness-plugin-${entry.name}-${plugin.name}`,
    onclick: () => { showPage('plugins'); browse({ source: entry.source, plugin: plugin.name, tab: 'plugins', find: '', category: undefined, hookTool: tool }); } });
  const control = own ? toggle({ on: own.ticked, label: `${named} in ${names[tool]}`, disabled, attrs: does ? { title: does, 'aria-description': does } : {},
    id: `harness-plugin-switch-${entry.name}-${plugin.name}`, onchange: () => turnPlugin(entry, plugin.name, own.ticked ? 'keep-out' : 'let-in', tool) }) : null;
  const [uninstall, question] = own ? uninstallControl(entry, plugin, tool, `harness-plugin-uninstall-${entry.name}-${plugin.name}`, own, showMarket) : [null, null];
  // Its id is the row's installed id: two plugins' names joined by a hyphen with their marketplaces' can be one string.
  const updates = market.view?.canWrite ? updateOps(market.view, entry, plugin).filter(op => op.tool === tool) : [];
  const update = updates.length ? updateButton(updates, `harness-plugin-update-${installId}`, { row: true }) : null;
  const target = updates.some(op => op.action === 'update') ? versionToCompare(plugin, shownDetail(pluginKey(entry.source, plugin.name))) : undefined;
  const updateLabel = update && versionDiffers(version, target) ? update.querySelector('.btn-label') : null;
  if (updateLabel) updateLabel.textContent = `Update to ${target} in ${names[tool]}`;
  const switchSlot = h('span.harness-plugin-switch', control ? {} : { 'aria-hidden': 'true' }, control);
  const actions = [update, uninstall, pageLink].filter(Boolean);
  return h('div.harness-plugin', { role: 'listitem', title: note || undefined },
    switchSlot,
    h('div.harness-plugin-text', {},
      h('strong', {}, pluginTitle(plugin), version ? h('span.harness-plugin-version', {}, ` ${version}`) : null, showMarket ? h('span.harness-plugin-market', {}, ` · ${marketTitle(entry)}`) : null),
      liveRow ?? stateRow),
    actions.length ? h('div.harness-plugin-actions', {}, actions) : null,
    question);
}

function pluginsTab(tool: HarnessId) {
  const plugins = pluginsIn(tool);
  const page = (...body: (Node | null)[]) => h('div.page', {}, h('div.scroll.harness-scroll', { id: 'harness-body' }, body));
  if (plugins.state === 'reading') return page(h('p.empty', {}, 'Reading marketplaces…'));
  if (plugins.state === 'failed') return page(emptyState('circle-alert', 'Marketplaces could not be read', 'Nothing changed.', button({ label: 'Try again', id: 'harness-plugins-retry', onclick: () => void loadPlugins(false, state.home?.readId) })));
  if (plugins.state === 'unsupported') {
    // Only the tools that take a plugin whole are named as where plugins install; this one takes a plugin's items.
    const takers = (market.view?.tools ?? []).filter(takesPlugins);
    return page(emptyState('puzzle', takesItemsOnly(names[tool]), `${takers.length ? `Central Knot installs marketplace plugins into ${andList(takers.map(each => names[each]))}. A plugin’s page on ${pageNames.plugins} puts ${takenItems([tool])} in ${names[tool]} as items of Central Knot’s that follow the plugin. ` : ''}${names[tool]}’s own ${tool === 'antigravity-cli' ? 'plugins' : 'packages'} stay as they are.`));
  }
  // What could not be checked is said, so the list is never taken for everything installed.
  const unsure = [...plugins.unknown.map(({ plugin, reason }) => `${pluginTitle(plugin)}: ${reason}`), ...plugins.unreadable.map(name => `${name} could not be read.`)];
  const unsureNote = unsure.length ? h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'), h('span', {}, `Not known for ${plural(unsure.length, 'plugin')}: ${unsure.join(' ')} `,
    button({ variant: 'link', size: 'micro', label: `Open ${pageNames.plugins}`, id: 'harness-plugins-unsure', onclick: () => showPage('plugins') }))) : null;
  // Counted too (pluginstatus.ts pluginsInstalled), with no page on the Plugins page: those the tool records from a marketplace no tool lists, excluding real installs already shown above (e.g. Anthropic Directory matches).
  const shownIds = new Set(plugins.installed.map(item => item.installId));
  const unlisted = (state.home?.pluginItems ?? []).filter(install => install.tool === tool && !install.listed && !shownIds.has(installId(install.plugin, install.marketName)));
  const unlistedNote = unlisted.length ? h('p.tools-note', { id: 'harness-plugins-unlisted' }, icon('info', 14, 'tone-muted'),
    `Installed from a marketplace not on ${pageNames.plugins}: ${andList(unlisted.map(install => `${install.plugin} (${install.marketName})`))}.`) : null;
  // Where the tool's own record can't be read, what it has isn't known: never "No plugins".
  const unread = pluginsInstalled(state.home, tool).state === 'unknown' ? h('p.tools-note', { role: 'status' }, icon('circle-alert', 14, 'tone-warning'), `What ${names[tool]} has installed isn’t known: its own record of its plugins couldn’t be read.`) : null;
  if (unread && !plugins.installed.length && !unlisted.length) return page(unread, unsureNote);
  if (!plugins.installed.length && !unlisted.length) return page(unsureNote, emptyState('puzzle', `No plugins in ${names[tool]}`, `None of the plugins in your marketplaces is installed in ${names[tool]}.`,
    button({ variant: 'outline', label: 'Browse plugins', id: 'harness-browse-plugins', onclick: () => showPage('plugins') })));
  const stopped = plugins.installed.length && market.view ? viewStopped(market.view) : undefined;
  const stoppedNote = stopped ? h('p.tools-note', { id: 'harness-plugins-stopped' }, icon(market.view?.canWrite ? 'circle-alert' : 'eye', 14, market.view?.canWrite ? 'tone-warning' : 'tone-muted'), stopped) : null;
  return page(unread, unsureNote, unlistedNote, stoppedNote,
    plugins.installed.length ? h('div.harness-plugins', { role: 'list' }, plugins.installed.map(item => pluginRow(item, tool))) : null);
}

/** Where the tool's files are, how it was found, and which other products read them. */
function aboutTab(snapshot: Snapshot, home: HomeView) {
  const tool = snapshot.harness;
  const disclosed = home.sync.writes[tool];
  const roots = new Map(snapshot.skills.map(skill => [dirname(skill.directory), skill.rootLabel]));
  const issues = readProblems(snapshot);
  // Every path can be copied.
  let copies = 0;
  const path = (value: string) => h('span.harness-path', {}, pathText(shownPath(value), value), copyButton(value, 'path', `copy-path-${tool}-${copies++}`));
  const fileFor = (kind: 'mcp' | 'agents') => kindSource(home, kind).facts.map(item => item.copies[tool]?.directory).find(Boolean);
  const mcpFile = fileFor('mcp'), agentFile = fileFor('agents');
  const ins = instructionOf(tool);
  return h('div.page', {}, h('div.scroll.harness-scroll', { id: 'harness-body' }, h('div.card.harness-about', {},
    h('div.harness-about-column', {},
      section('This harness', h('dl.facts', {},
        ...fact('Found as', detectionLine(snapshot, home)),
        ...(home.mode === 'actual' && snapshot.detection !== 'Installed' && snapshot.detection !== 'App only' ? fact('Version', snapshot.probe.version ?? snapshot.probe.detail) : []),
        ...fact('Read by', h('span', {}, [fullToolName(snapshot), ...(disclosed?.alsoReadBy ?? [])].join(', '))),
        ...fact('Config folder', path(snapshot.root)))),
      issues.length > 0 && section('Read problems', h('ul.plain-list', { role: 'status' }, issues.map(issue => h('li', {}, issue))))),
    h('div.harness-about-column', {},
      section('Files and folders', h('dl.facts', {},
        ...[...roots].flatMap(([root, label], index) => fact(index === 0 ? 'Skills folder' : label, path(root))),
        ...(!roots.size && disclosed?.to && !disclosed.blocked ? fact('Skills folder', h('span.harness-path', {}, path(disclosed.to), h('span.tone-faint', {}, '(empty; new skills go here)'))) : []),
        ...(disclosed && roots.size && !(disclosed.to && roots.has(disclosed.to)) ? fact('New skills go to', disclosed.blocked ? h('span', {}, h('span.tone-warning', {}, 'Nowhere. '), disclosed.blocked) : path(disclosed.to)) : []),
        ...(supports(home, 'mcp', tool) ? fact('MCP servers file', mcpFile ? path(mcpFile) : h('span.tone-faint', {}, '— (no MCP servers found)')) : []),
        // Where it keeps agents (presence.ts agentsKeptIn): its agents folder, or (Pi) its skills folder, shown above.
        ...(!supports(home, 'agents', tool) ? [] : agentsKeptIn[tool as AgentTool] === 'skills folder' ? fact('Agents', h('span.tone-faint', {}, 'In its skills folder, each as a skill'))
          : fact('Agents folder', agentFile ? path(dirname(agentFile)) : h('span.tone-faint', {}, '— (no agents found)'))),
        ...(ins ? fact('Instructions', h('span.harness-path', {}, path(ins.path), ins.exists ? null : h('span.tone-faint', {}, '(no file yet)'))) : [])))))));
}

function oneHarness(snapshot: Snapshot, home: HomeView) {
  const tool = snapshot.harness;
  const tab = state.harnessTab;
  const body = isKind(tab) ? kindTab(home, tab, tool) : tab === 'instructions' ? instructionsTab(tool) : tab === 'plugins' ? pluginsTab(tool) : aboutTab(snapshot, home);
  body.classList.add('harness-tab-body');
  // The window's header names the harness, and picks another (harnessTitle); its tabs are the row below it.
  return h('div.page.harness-page', {}, h('div.harness-bar', {}, tabs(home, tool)), body);
}

/**
 * The open harness's name as a native picker of the managed ones (as matrix.ts fromChoice draws one), which opens the one chosen on
 * its tab; its one id keeps its focus across a redraw (app.ts keepingFocus). Its plain name where only it is managed.
 */
function harnessPicker(home: HomeView, tool: HarnessId) {
  const managedHere = home.sync.managed;
  if (managedHere.length < 2) return h('span.title-harness', {}, names[tool]);
  return h('span.select.harness-picker', {}, h('select', { id: 'harness-picker', 'aria-label': 'Switch harness', title: 'Switch harness', disabled: !!state.busy,
    onchange: (event: Event) => goHarness((event.target as HTMLSelectElement).value as HarnessId) },
  managedHere.map(other => h('option', { value: other, selected: other === tool }, names[other]))), icon('chevrons-up-down', 14));
}

/** The harness whose page is open, if it is still in this home and managed. */
const openSnapshot = (home: HomeView): Snapshot | undefined =>
  state.harness && managed(home, state.harness) ? home.snapshots.find(entry => entry.harness === state.harness) : undefined;

/**
 * The header title on a harness's page: "Harnesses" as the way back, then the harness's mark and its name, which picks another
 * managed harness (harnessPicker), and how it was found. Beside a result or a notice in a narrow window it folds to ← and the
 * tool (style.css, under 900px of content). Undefined on the list.
 */
export function harnessTitle(): (Node | null)[] | undefined {
  const snapshot = state.home && openSnapshot(state.home);
  if (!snapshot || !state.home) return undefined;
  const tool = snapshot.harness;
  return [
    h('button.crumb-link.title-crumb', { type: 'button', id: 'harness-back', title: 'Back to every harness', 'aria-label': 'Back to every harness', disabled: !!state.busy,
      onclick: (event: MouseEvent) => goHarness(undefined, undefined, { fromKeyboard: event.detail === 0 }) }, icon('arrow-left', 14), h('span.crumb-word', {}, 'Harnesses')),
    h('span.crumb-sep', { 'aria-hidden': 'true' }, '/'),
    brandMark(tool, 16), harnessPicker(state.home, tool),
    // A sample or chosen folder is said once, on the list's note; the header names installed state on this computer only.
    state.home.mode === 'actual' ? h('span.title-note', { title: snapshot.root }, detectionLine(snapshot, state.home)) : null,
  ];
}

export function harnessesPage() {
  const home = state.home;
  // A harness no longer managed (uninstalled, or its switch turned off) falls back to the list (harnessTabShown agrees); a home switch already closed any open harness (accept()).
  const snapshot = home && openSnapshot(home);
  const file = manageCardFile(snapshot ? undefined : home);
  if (!home || snapshot) { dropChooser(); placePanel(chooserFiles, []); }
  if (!home) return notRead();
  return snapshot ? oneHarness(snapshot, home) : everyHarness(home, file);
}
