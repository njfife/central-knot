// Sources: the page where a Git link is given as a source for the library, titled on screen as words.ts pageNames says (in
// the code it stays `sources`; sources.ts, in main, is the engine; the table it follows is library.ts's A SOURCE).
// One field takes the link; Look reads it and shows, item by item, what Add would do and what it won't bring in and why,
// before anything is kept; Add and Sync bring each new item into Central Knot, Off, with Turn them on on their band for several,
// or Turn <name> on for one in a mixed result, and Turn it on on every In Central Knot, Off (`nothing` / `same`) and removed
// line, all through `turnItemsOn`, which checks live state at the press and sends the Library's own click (`matrix.ts turnOnRow`),
// forecasting an ended profile before the press (`matrix.ts endsOnHover`). Each source has a row: its link, what it brought (On or Off),
// when it was last read, why it couldn't be read if so, Sync this source (with its own `(?)` card) and Remove (with Undo on its band); an item there
// the library holds deleted has its own Add, and one whose version waits (library.ts changedHere) its own Merge, Replace mine
// and Keep mine, with Compare before them (toggleCompare: yours beside the source's version, sources.ts compareItem, drawn under
// the line by comparePanel in the place its file mark's panel takes, so either closes the other); Open in the Library, on a
// source with rows there (origins.ts sourcesHere), opens it with From set to that
// source (matrix.ts openKind, origins.ts sourceFrom); an item the source removed
// (library.ts REMOVED AT ITS SOURCE, which its kind's view says: types.ts LibraryFacts fromSource) has a line with Turn it on,
// the same switch as in the Library. Every line and click carries its item's kind (types.ts SourceName `kind`; ids
// too: source-merge-<id>-skill-<key>), which pluginstatus.ts pageOfPart maps to its page, and whose words (words.ts kindNouns)
// the line says; a sentence about every source names the kinds a source brings (SourcesView `kinds`). On a saved row, a line
// whose item Central Knot holds has its file mark beside the name (fileMark), opening Central Knot's own version inside the
// line; on a Look card, every readable item gets a Look mark (filepanel.ts lookFile) opening the source's staged copy before
// Add (sourcesPage, through filepanel.ts placePanel). A lone new item's name on Add's band has the same mark (filepanel.ts bandMark, by its `rows`), opening under the band.
// Every state a row says is the engine's (types.ts SourceNameState, and that fromSource); this page only words it. The field takes any GitHub or
// GitLab link: a plugin's own folder is a source like any other, with what of it doesn't come said (types.ts NotComing); a
// marketplace, or a plugin one lists, is no source: where the engine offers it (SourcePreview `toPlugins`: sources.ts
// handOff), the look's one action is the hand-off button (words.ts toPluginsLabel), the Plugins page's own add (pluginstate.ts
// addMarketplace), run on that page, which tells its outcome. Its own page rather than the Git repo's: that page is Pull and Push of the whole set, two-way
// and in Central Knot's layout, while a source is read only, holds a few items, and its rows grow one per link.
import { acting, announce, applyByKind, applyClick, busy, focusWhenDone, rerender, setHome, showPage, state, tellWritten, whyKindReadOnly, type Click, type Outcome, type PageKind } from './app.ts';
import { button, closeButton, fold, h, icon, infoCardId, infoMark, toggle } from './dom.ts';
import { itemKey, type ItemKind } from './library.ts';
import { lineDiff, type Line } from './diff.ts';
import { diffView, legend } from './editparts.ts';
import { bandMark, itemFile, keptFile, lookFile, pagePlace, placePanel, setFile, type FileMark } from './filepanel.ts';
import { dayAndTime, groupBy, plural } from './model.ts';
import { pagePlatform } from './machine.ts';
import { turnedWords, turnTail } from './selection.ts';
import { linkLabel } from './sourcelink.ts';
import { andList, fewNames, kindNouns, orList, pageNames, rowNames, rowNouns, toolsPhrase, toPluginsLabel, turnIt, withMacGitSetup } from './words.ts';
import { endsOnHover, openKind, outcomeBand, turnOffRow, turnOnRow } from './matrix.ts';
import { sourceFrom, sourcesHere } from './origins.ts';
import { pageOfPart } from './pluginstatus.ts';
import { addMarketplace, market } from './pluginstate.ts';
import type { IconName } from './icons.ts';
import type { CompareFile, HarnessId, LibraryFacts, MergeDone, NotComing, SourceCompare, SourcedItem, SourceFound, SourceName, SourceNameState, SourcePreview, SourceResult, SourceRowClick, SourcesView, SourceView,
  ToPlugins } from './types.ts';

const api = () => window.centralKnot;
/** A kind's words on this page ("skill", "Skills"), from its page's (words.ts kindNouns). */
const nouns = (kind: ItemKind) => kindNouns[pageOfPart[kind]];
/** Counts per kind in first-seen order ("1 skill", "1 agent", "1 MCP server"). */
const kindCounts = (items: readonly { kind: ItemKind }[]) => [...new Set(items.map(item => item.kind))]
  .map(kind => plural(items.filter(item => item.kind === kind).length, nouns(kind).one, nouns(kind).many));
/** The kinds a source brings (the view's: types.ts SourcesView `kinds`), as a sentence names many of them ("skills, agents and MCP servers"). */
const broughtNames = () => andList((sources.view?.kinds ?? []).map(kind => nouns(kind).many));

export const sources = {
  /** The sources as last read; undefined until the page first loads them. */
  view: undefined as SourcesView | undefined,
  /** The link being typed. */
  draft: '',
  /** What the last Look found, until Add, Cancel or a new Look. */
  preview: undefined as SourcePreview | undefined,
  /** What stopped the last Add, Sync this source, Remove or Add on one name, in plain words, until dismissed. */
  problem: undefined as string | undefined,
  /** Retryable Undo offered beside a failed restore's alert, cleared on dismiss or another action. */
  retryUndo: undefined as Outcome['act'] | undefined,
  /** The source whose Remove is being asked, in place. */
  confirmRemove: undefined as string | undefined,
  /** Saved sources whose branch/folder/commit fold is open on this visit. */
  openWhere: new Set<string>(),
  dismissedOpen: false,
  /** Lines with no file mark and more than one file, whose file list fold is open on this visit. */
  openFileLists: new Set<string>(),
  /** The one Compare open on a waiting line, on this visit (compareLine). */
  compare: undefined as Comparing | undefined,
};
/**
 * A Compare open on a line whose version waits (compareLine): the line (its source's id, its kind and key), the read of its
 * source it was opened on (`readAt`), the file asked for, main's answer (sources.ts compareItem: undefined while it is read,
 * null when none came) with its lines, whether they are shown whole (`full`), and whether a skill's files the same in both
 * are shown as tabs too (`sameShown`).
 */
interface Comparing { id: string; readAt?: string; kind: ItemKind; key: string; file?: string; read?: SourceCompare | null; lines?: Line[]; full?: boolean; sameShown?: boolean }

/** Leaving the page or the home: its questions, open folds, and (another home) its view and look, belong to it alone; a reading asked before is not drawn. */
export function forgetSourcePrompts(homeChanged = false): void {
  loads += 1;
  sources.problem = sources.retryUndo = undefined;
  sources.confirmRemove = undefined;
  sources.openWhere.clear();
  sources.dismissedOpen = false;
  sources.openFileLists.clear();
  sources.compare = undefined;
  closeLookFile();
  if (homeChanged) { sources.view = undefined; sources.preview = undefined; sources.draft = ''; }
}
const clearLookFileLists = () => { for (const key of sources.openFileLists) if (key.startsWith('look-')) sources.openFileLists.delete(key); };

/** Each reading of the sources asked for (loadSources), counted, and each leaving of the page or the home (forgetSourcePrompts). */
let loads = 0;
/** Reads the sources (no network: each one's last read), and redraws; a reading that lands once another was asked, or the page or the home was left, is dropped. */
export async function loadSources(): Promise<void> {
  const asked = ++loads;
  const view = await api().sources().catch((error: unknown) => new Error(String(error instanceof Error ? error.message : error)));
  if (asked !== loads) return;
  if (view instanceof Error) sources.problem = `Couldn’t read the sources: ${view.message}`; else sources.view = view ?? undefined;
  keepCompare();
  rerender();
}

// ---------- The clicks ----------

/**
 * After a click that may have changed the library: the home read again, so the Library and every count follow, then the
 * band (what the click did, from `said`, with its one action, and where something changed: Open on the Library at that kind).
 * After Add (`added`, the link just added) the band has no Open: the new source's card has its own Open in the Library.
 * `origin` gates stale responses to the `home` and `visit` they started on (a home switch drops everything; leaving the page
 * still updates home/sources without drawing a band); `origin.look` is Undo's read-only home read on success, reading nothing on refusal.
 */
async function settle(result: SourceResult, said: Said | undefined, sourceId?: string, added?: string, origin?: { home: string; visit: number; look?: boolean }) {
  const fresh = origin?.look ? (!result.stopped ? await api().look() : null) : await api().refresh();
  if (origin && state.home?.home !== origin.home) return;
  if (fresh && (!origin || fresh.home === origin.home)) setHome(fresh, { reload: false });
  if (result.view) sources.view = result.view;
  keepCompare();
  if (origin && (state.page !== 'sources' || state.visit !== origin.visit)) return;
  sources.problem = result.stopped;
  sources.retryUndo = undefined;
  sources.confirmRemove = undefined;
  if (said && !result.stopped) {
    if (said.focus) focusWhenDone(said.focus);
    const fromId = sourceId ?? (added ? sources.view?.sources.find(source => source.link === added)?.id : undefined);
    const owner: TurnOwner | undefined = fromId ? { id: fromId } : undefined;
    const open = !said.open || added ? undefined : { label: 'Open in the Library', id: `source-open-${said.open}`, run: () => openKind(said.open!) };
    const made = said.made?.length ? said.made : undefined;
    // One new item alone is turned on from its line's Turn it on; the band keeps a Turn for several, or for one in a mixed result.
    const act = said.act ?? (made && (made.length > 1 || said.mixed) ? {
      label: made.length === 1 ? `Turn ${made[0]!.name} on` : 'Turn them on',
      id: 'source-turn-made-on',
      title: made.length === 1
        ? turnOnTitle(made[0]!.name)
        : `Turn ${andList(kindCounts(made))} (${fewNames(made.map(item => item.name))}) on in every tool each isn’t kept out of, as their switches in the Library do. Undo turns them off again.`,
      ends: { clicks: () => previewClicks(made, true, owner) },
      run: () => void turnItems(made, true, owner),
    } : undefined);
    // A lone new item is named with its row, so its name on the band has its file mark (filepanel.ts bandMark).
    const lone = made?.length === 1 ? { item: made[0]!.name, rows: [{ kind: pageOfPart[made[0]!.kind], key: made[0]!.key }] } : {};
    tellWritten({ page: 'sources', text: said.text, band: true, warn: said.warns, ...lone, ...(said.note ? { note: said.note } : {}), ...(said.undo ? { undo: said.undo } : {}), ...(act ? { act } : {}), ...(open ? { next: open } : {}) }, result.reloads);
  } else {
    if (said?.failFocus) focusWhenDone(said.failFocus);
    announce(result.stopped ?? '', true);
  }
}

const withLookBusy = (message: string, work: () => Promise<void>, readsOnly = false) => {
  closeLookFile();
  lookBusy = true;
  return busy(message, async () => { try { await work(); } finally { lookBusy = false; } }, { readsOnly });
};

const look = (link = sources.draft) => withLookBusy('Reading the link…', async () => {
  sources.preview = await api().previewSource(link, state.home!.home);
  sources.problem = sources.retryUndo = undefined;
  clearLookFileLists();
  if (!('token' in sources.preview)) announce(sources.preview.refused, true);
}, true);

const add = (token: string, link: string, label: string) => withLookBusy('Adding the source…', async () => {
  const result = await api().addSource(token, state.home!.home);
  if (!result.stopped) { sources.preview = undefined; sources.draft = ''; clearLookFileLists(); }
  const said = whatItDid(result, label);
  await settle(result, { ...said, text: `Added ${label}. ${said.text}` }, undefined, link);
});

/**
 * The hand-off button (words.ts toPluginsLabel): the Plugins page opens, then runs its own add with the hand-off's address
 * (pluginstate.ts addMarketplace), whose outcome or problem it tells there. The look and the field clear only when it worked; when it didn't, the link stays here.
 */
async function toPlugins(address: string) {
  showPage('plugins');
  await addMarketplace(address);
  if (!market.problem) { sources.preview = undefined; sources.draft = ''; }
}

const checkNow = (source: SourceView) => busy(`Syncing ${linkLabel(source.link)}…`, async () => {
  const result = await api().checkSource(source.id, state.home!.home);
  await settle(result, whatItDid(result, linkLabel(source.link)), source.id);
});

/** What the page says while each click on a name's line runs. */
const running: Record<SourceRowClick, (called: string) => string> = {
  bringBack: called => `Bringing ${called} back…`, replace: called => `Replacing ${called}…`, merge: called => `Merging ${called}…`, keep: called => `Keeping ${called} as it is…`,
};
/** A click on one name's line (sources.ts rowClick), in its kind, closing Compare as it starts. A Replace mine's band says that name has the source's version. */
function onLine(source: SourceView, name: SourceName, click: SourceRowClick) {
  sources.compare = undefined;
  return busy(running[click](name.name ?? name.key), async () => {
    const result = await api().rowClick(source.id, name.kind, name.key, click, state.home!.home);
    await settle(result, whatItDid(result, linkLabel(source.link), click === 'replace' ? { kind: name.kind, name: name.name ?? name.key } : undefined), source.id);
  });
}

// ---------- Compare ----------

/** The id of one part of a source's line (`source-merge-<id>-skill-<key>`): its clicks, its Compare toggle and what that opens. */
const lineId = (part: string, id: string, name: Pick<SourceName, 'kind' | 'key'>) => `source-${part}-${id}-${name.kind}-${name.key}`;
const comparing = (id: string, name: Pick<SourceName, 'kind' | 'key'>) => sources.compare?.id === id && sources.compare.kind === name.kind && sources.compare.key === name.key;

/**
 * Asks main for a Compare (sources.ts compareItem). Its answer is kept on that ask alone, so one that lands once another ask is
 * open, or none is, is never drawn.
 */
function askCompare(asking: Comparing) {
  sources.compare = asking;
  void api().compareSourceItem(state.home!.home, asking.id, asking.kind, asking.key, asking.file).catch(() => null).then(read => {
    if (sources.compare !== asking) return; // nothing to draw
    // A skill's file shown is the one its next ask names; an agent's or a server's answer names none, so none is asked for.
    Object.assign(asking, { read, lines: read && 'mine' in read ? lineDiff(read.mine, read.theirs) : undefined, ...(read && 'files' in read && read.files.length ? { file: read.file } : {}) });
    rerender();
  });
}
/**
 * Compare's toggle on a waiting line. Opened, it takes the line's one inline place: a file open on the page closes (and a file
 * opening closes Compare: sourceFiles `opening`).
 */
function toggleCompare(source: SourceView, name: SourceName) {
  if (comparing(source.id, name)) sources.compare = undefined;
  else { closeFile(); askCompare({ id: source.id, readAt: source.readAt, kind: name.kind, key: name.key }); }
  rerender();
}
/** Refresh closes Compare at once, and drops any answer still to come (app.ts readAgain): it is read again when opened again. */
export function closeCompare() { sources.compare = undefined; }
/** Compare stays open while its line still waits at the read of its source it was opened on, and is asked again (yours may have changed); a Sync, the daily check or Remove closes it. */
function keepCompare() {
  const open = sources.compare, source = sources.view?.sources.find(each => each.id === open?.id);
  if (!open) return;
  if (source && source.readAt === open.readAt && source.names.some(name => name.state === 'wait' && name.kind === open.kind && name.key === open.key)) askCompare({ ...open });
  else sources.compare = undefined;
}
// Escape closes Compare, once no info card took it first (renderer.ts hears Escape before this), the focus back on its toggle.
window.addEventListener('keydown', event => {
  const open = sources.compare;
  if (event.key !== 'Escape' || event.defaultPrevented || state.page !== 'sources' || !open) return;
  sources.compare = undefined;
  rerender();
  document.getElementById(lineId('compare', open.id, open))?.focus();
});

/** How a file's tab on Compare says how it differs: a mark before its name, and its hover. */
const FILE_STATES: Record<CompareFile['state'], { mark: string; title: string }> = {
  added: { mark: '+ ', title: 'Only in the source’s version' }, removed: { mark: '− ', title: 'Only in yours' },
  changed: { mark: '', title: 'Changed' }, same: { mark: '', title: 'The same in both' },
};
/** One file's tab on Compare (`id`: the panel's), active for the file asked for: pressed, its file is asked for. */
const compareTab = (open: Comparing, file: CompareFile, id: string) => h(`button.file-tab${file.name === open.file ? '.is-active' : ''}`, {
  type: 'button', role: 'tab', id: `${id}-file-${file.name}`, 'aria-selected': String(file.name === open.file), title: FILE_STATES[file.state].title,
  onclick: () => { if (file.name !== open.file) { askCompare({ ...open, file: file.name, full: false }); rerender(); } },
}, `${FILE_STATES[file.state].mark}${file.name}`);
/**
 * A skill's files on Compare (`called`: its name): a tab for each that differs, none for one alone; those the same in both behind
 * a quiet toggle, which shows them as tabs too. Hidden again while one of them is shown or asked for, the first that differs is
 * asked for in its place. Nothing for an agent or a server, which have no files.
 */
function compareFiles(open: Comparing, files: CompareFile[], id: string, called: string) {
  if (!files.length) return null;
  const differ = files.filter(file => file.state !== 'same'), same = files.length - differ.length, tabs = open.sameShown ? files : differ.length > 1 ? differ : [];
  const single = !tabs.length && differ.length === 1 ? differ[0]! : undefined;
  const fileLabel = single ? h('span.source-compare-file', { title: FILE_STATES[single.state].title }, `${FILE_STATES[single.state].mark}${single.name}`) : null;
  const changed = differ.length ? h('span.source-compare-count', {}, plural(differ.length, 'changed file')) : null;
  const hidesShown = () => open.sameShown && differ[0] && files.some(file => file.name === open.file && file.state === 'same');
  const toggle = same ? h('button.source-compare-same', { type: 'button', id: `${id}-same`, 'aria-expanded': String(!!open.sameShown),
    onclick: () => {
      if (hidesShown()) askCompare({ ...open, sameShown: false, file: differ[0]!.name, full: false });
      else open.sameShown = !open.sameShown;
      rerender();
    } }, `${plural(same, 'file')} the same`) : null;
  return tabs.length || fileLabel || changed || toggle ? h('div.source-compare-files', {},
    tabs.length ? h('span.file-open-tabs', { role: 'tablist', 'aria-label': `Files in ${called}` }, tabs.map(file => compareTab(open, file, id))) : fileLabel,
    changed, toggle) : null;
}
/**
 * Compare's panel under a waiting line (`called`: its name): yours against the source's as the Instructions page's Base
 * instructions diff draws them (editparts.ts legend, diffView), under a skill's files (compareFiles); or why no lines are
 * shown, or why nothing can be compared.
 */
function comparePanel(open: Comparing, called: string) {
  const read = open.read, id = lineId('diff', open.id, open), reading = h('p.source-note', {}, 'Reading…');
  const body = read === undefined ? [reading] : !read || 'unavailable' in read ? [sayLine('circle-alert', 'tone-warning', read?.unavailable ?? 'Couldn’t compare it just now.')] : [
    compareFiles(open, read.files, id, called),
    h('p.source-note.source-compare-note', {}, 'Merge combines your changes with the source’s. If they clash, it leaves your version as it is.'),
    legend('Yours', 'Source’s'),
    open.file !== undefined && open.file !== read.file ? reading : 'note' in read ? sayLine('info', 'tone-muted', read.note)
      : diffView(`${id}-lines`, open.lines ?? [], !!open.full, () => { open.full = true; rerender(); }, `${called}: yours compared with the source’s`)];
  return h('div.source-compare', { id, role: 'region', 'aria-label': `Compare ${called}` }, ...body);
}
/** A source's line, with its Compare's panel under its words where one is open on it. */
function compareLine(source: SourceView, name: SourceName, line: HTMLElement) {
  if (name.state === 'wait' && sources.compare && comparing(source.id, name)) line.append(comparePanel(sources.compare, name.name ?? name.key));
  return line;
}

type TurnTarget = { kind: ItemKind; key: string; name: string };
type TurnOwner = { id: string } | { removedFrom: string };
/** Tooltips for turning a single item on or off from a source row or band. */
const turnOnTitle = (name: string) => `Turn ${name} on in every tool it isn’t kept out of, as its switch in the Library does. Undo turns it off again.`;
const turnOffTitle = (name: string) => `Turn ${name} off in every tool, keeping it in Central Knot, as its switch in the Library does. Undo turns it on again.`;
/** Why a Sources inline switch for `kind` cannot act right now: page acting, or home/kind write stop reason. */
const switchStop = (kind: ItemKind): string | boolean => acting() ?? (!state.home ? true : whyKindReadOnly(state.home, pageOfPart[kind]) ?? false);
/** Builds Library Turn-on or Turn-off clicks for live items still owned by `owner` on a writable home/kind, passing observed `seenOn` and separating already-in-state and gone/reassigned/read-only items. */
function liveTurnClicks(items: readonly TurnTarget[], on: boolean, owner?: TurnOwner, focus?: () => string) {
  const built: Click[] = [], already: TurnTarget[] = [], skipped: { item: TurnTarget; why: string }[] = [];
  for (const item of items) {
    const page = pageOfPart[item.kind], stop = state.home ? whyKindReadOnly(state.home, page) : 'Could not read this home.';
    if (stop) { skipped.push({ item, why: stop }); continue; }
    const view = state.home?.[page], record = view?.library[item.key];
    if (!record || record.deleted) { skipped.push({ item, why: 'no longer in Central Knot.' }); continue; }
    if (owner && 'id' in owner && record.source !== owner.id) { skipped.push({ item, why: record.source ? 'now from another source.' : 'no longer from this source.' }); continue; }
    if (owner && 'removedFrom' in owner && record.source) { skipped.push({ item, why: 'now from another source.' }); continue; }
    if (record.on === on) { already.push(item); continue; }
    if (owner && 'removedFrom' in owner) {
      const fact = view?.items.find(each => each.key === item.key);
      if (!fact?.fromSource?.removed || fact.fromSource.link !== owner.removedFrom) { skipped.push({ item, why: 'no longer from this source.' }); continue; }
    }
    const click = on ? turnOnRow(page, item.key, record.on, focus) : turnOffRow(page, item.key, record.on, focus);
    if (!click) { skipped.push({ item, why: 'no longer in Central Knot.' }); continue; }
    built.push(click);
  }
  return { built, already, skipped };
}
const previewClicks = (items: readonly TurnTarget[], on: boolean, owner?: TurnOwner) => liveTurnClicks(items, on, owner).built;
/** Turn on or off for one or more items from a row switch, removed row, or band: requires a fresh writable home under busy, rechecks owner, then sends the Library's own click(s). */
function turnItems(items: readonly TurnTarget[], on: boolean, owner?: TurnOwner, focus?: () => string) {
  const refreshLive = async () => {
    const fresh = await api().refresh().catch(() => null);
    if (!fresh) return undefined;
    setHome(fresh, { reload: false });
    return liveTurnClicks(items, on, owner, focus);
  };
  const noneOutcome = async (live?: ReturnType<typeof liveTurnClicks>) => {
    await loadSources();
    if (!live) {
      return { page: 'sources' as const, band: true, warn: true, text: 'Could not read this home. Nothing was changed. Try again.' };
    }
    const { already, skipped } = live;
    if (!skipped.length) {
      const called = already.map(item => item.name);
      return { page: 'sources' as const, band: true, warn: false, text: `${fewNames(called)} ${called.length === 1 ? 'is' : 'are'} already ${on ? 'on' : 'off'}.` };
    }
    return {
      page: 'sources' as const, band: true, warn: true,
      reasons: skipped.map(({ item, why }) => `${item.name}: ${why}`),
      text: [`Nothing was turned ${on ? 'on' : 'off'}.`, turnTail(on, already.length, skipped.length)].filter(Boolean).join(' '),
    };
  };
  if (items.length === 1) {
    return applyClick(async () => {
      const live = await refreshLive();
      return live && live.built.length === 1 ? live.built[0]! : noneOutcome(live);
    });
  }
  const homeTools = state.home?.sync.managed ?? [];
  return applyByKind(async () => {
    const live = await refreshLive();
    if (!live || !live.built.length) return noneOutcome(live);
    const { built, already, skipped } = live;
    const clicks: Click[] = [...groupBy(built, click => click.kind)].map(([page, list]) => {
      const ops = list.flatMap(click => click.plugins?.ops ?? []);
      const pluginSaid = list.map(click => click.plugins?.said).filter(Boolean).join(' ') || undefined;
      const also = list.flatMap(click => click.also ?? []);
      return {
        kind: page,
        items: list.flatMap(click => click.items),
        rows: list.flatMap(click => click.rows),
        changes: list.flatMap(click => click.changes),
        ...(ops.length ? { plugins: { ops, said: pluginSaid } } : {}),
        ...(also.length ? { also } : {}),
        said: '',
      };
    });
    return {
      clicks,
      reasons: skipped.map(({ item, why }) => `${item.name}: ${why}`),
      tail: turnTail(on, already.length, skipped.length) || undefined,
    };
  }, through => turnedWords(on, rowNames(through), rowNouns(through.map(row => row.kind))), {
    now: on ? 'on' : 'off',
    exactUndo: true,
    failedRow: (name, failed) => `${name}: ${on ? 'not in' : 'still in'} ${toolsPhrase(failed, homeTools)}`,
  });
}

/** What Remove keeps, said in the confirmation before removing a source. */
const removeWords = () => `Its ${broughtNames()} stay in Central Knot as they are, On or Off, with their versions; they are no longer from it.`;

const undoAct = (source: SourceView, token: string, home: string, retry = false): Outcome['act'] => {
  const label = linkLabel(source.link), hasRef = label.endsWith(` (${source.ref})`) || label.includes(` (${source.ref}/`);
  return { label: retry ? 'Try again' : 'Undo', id: retry ? 'source-retry-undo' : 'outcome-undo',
    title: `Add ${label} back as a source${hasRef ? '' : ` (at ${source.ref})`}`, run: () => { if (!acting()) void undoRemove(source, token, home); } };
};

const remove = (source: SourceView) => {
  const home = state.home!.home, visit = state.visit, label = linkLabel(source.link);
  return busy('Removing the source…', async () => {
    const result = await api().removeSource(source.id, home);
    const act = !result.stopped && result.undoToken ? undoAct(source, result.undoToken, home) : undefined;
    await settle(result, { text: `Removed ${label}. Its items stay in Central Knot.`, warns: false,
      focus: act ? 'outcome-undo' : 'outcome-dismiss', failFocus: 'source-problem-dismiss', ...(act ? { act } : {}) }, undefined, undefined, { home, visit });
  });
};

const undoRemove = (source: SourceView, token: string, home: string) => {
  const visit = state.visit, label = linkLabel(source.link);
  sources.retryUndo = undefined;
  return busy(`Adding ${label} back…`, async () => {
    const result = await api().restoreSource(token, home);
    const stopped = result.stopped?.startsWith('That source can no longer be added back') ? `Couldn’t add ${label} back. ${result.stopped}` : result.stopped;
    await settle(stopped === result.stopped ? result : { ...result, stopped }, { text: `Added ${label} back.`, warns: false,
      focus: `source-remove-${source.id}`, failFocus: ['source-retry-undo', 'source-problem-dismiss'] }, undefined, undefined, { home, visit, look: true });
    if (result.stopped && result.undoToken && state.home?.home === home && state.page === 'sources' && state.visit === visit) sources.retryUndo = undoAct(source, token, home, true);
  });
};

/**
 * A click's band: its sentences, whether it took an item out of tools (a warning, not a tick), History's note, its one action,
 * focus targets on success/failure, and the page it offers to open (`open`).
 */
interface Said {
  text: string; warns: boolean; note?: string; undo?: { id: string; label: string }; act?: Outcome['act'];
  focus?: string; failFocus?: string | readonly string[]; made?: { kind: ItemKind; key: string; name: string }[]; mixed?: boolean; open?: PageKind;
}

/**
 * What a source's click did, from what its passes did (types.ts SourcedItem: each item's kind and answer, the History entry that
 * says it, whether it is On, what a Merge did, and the tools it was written to or taken out of), and the kinds it wasn't read
 * whole for. An item its source dropped leads, with Turn on, and it, a read not whole or a Merge that changed nothing is a
 * warning; else the one update or merge has Undo. Open goes to the page of the first that changed. `replaced`: the item a click on Replace mine asked for, by kind and name, whose
 * update says so.
 */
export function whatItDid(result: Pick<SourceResult, 'sourced' | 'notWhole'>, label: string, replaced?: { kind: ItemKind; name: string }): Said {
  const homeTools = state.home?.sync.managed ?? [];
  const isReplaced = (entry: { kind: ItemKind; name: string }) => entry.kind === replaced?.kind && entry.name === replaced.name;
  const of = (...answers: string[]) => (result.sourced ?? []).filter(entry => answers.includes(entry.answer));
  const names = (entries: { name: string }[]) => fewNames(entries.map(entry => entry.name));
  const are = (entries: unknown[]) => (entries.length === 1 ? 'is' : 'are');
  const dropped = of('drop'), updated = of('update'), made = of('make'), linked = of('link'), left = of('differs', 'another', 'deleted'), kept = of('keep');
  const waiting = of('wait').filter(entry => !entry.merge), merges = (result.sourced ?? []).filter(entry => entry.merge), mergedIn = merges.filter(entry => entry.merge === 'merged');
  const unmerged = merges.filter(entry => entry.merge !== 'merged' && entry.merge !== 'had');
  const said = [
    ...dropped.map(entry => `${entry.name} is no longer at ${label}: it was turned off${entry.removed.length ? ` and taken out of ${toolsPhrase(entry.removed, homeTools)}` : ''}; Central Knot keeps it.`),
    ...updated.map(entry => {
      const now = !entry.on ? ', kept Off' : entry.written.length ? `, now in ${toolsPhrase(entry.written, homeTools)}` : '';
      return (isReplaced(entry) ? `${entry.name} has the source’s version${now}; the one it had is kept as a version.` : `${entry.name} was updated from its source${now}.`);
    }),
    waiting.length ? `${names(waiting)} changed at the source and here: choose on ${waiting.length === 1 ? 'its row' : 'each one’s row'}.` : '',
    ...merges.map(entry => mergeWords(entry.kind, entry.name, entry.merge!, entry.written, homeTools)),
    ...kept.map(({ name }) => `${name} stays as you have it, and the source’s version no longer waits: it is kept as a version, and the source’s next change is compared with it.`),
    made.length ? (made.length === 1
      ? `The ${nouns(made[0]!.kind).one} ${made[0]!.name} is in Central Knot. It is off.`
      : `${andList(kindCounts(made))} (${names(made)}) are in Central Knot. ${made.length === 2 ? 'Both' : `All ${made.length}`} are off.`) : '',
    linked.length ? `${names(linked)} ${are(linked)} in Central Knot already, the same, and ${linked.length === 1 ? 'is' : 'are'} now from it.` : '',
    left.length ? `Not brought in: ${names(left)} (${left.length === 1 ? 'its row says' : 'their rows say'} why).` : '',
    result.notWhole ? `Not all of ${label} could be read (its row says why), so the source turned no ${orList(result.notWhole.map(kind => nouns(kind).one))} off.` : '',
  ].filter(Boolean);
  const turnOn = dropped.length === 1 && dropped[0].history ? { id: dropped[0].history, label: `Turn ${dropped[0].name} on` } : undefined;
  // Merge's result exactly yours is Keep mine's outcome, with its entry (librarypass.ts keepMine).
  const keptAll = [...kept, ...merges.filter(entry => entry.merge === 'had')];
  const changed = [...updated, ...mergedIn], one = changed.length + keptAll.length === 1 ? [...changed, ...keptAll][0] : undefined;
  const undoLabel = (entry: NonNullable<typeof one>) =>
    (entry.answer === 'keep' ? 'Undo keep mine' : entry.merge ? 'Undo the merge' : isReplaced(entry) ? 'Undo the replace' : 'Undo the update');
  const undo = !turnOn && one?.history ? { id: one.history, label: undoLabel(one) } : undefined;
  const opens = [...dropped, ...changed, ...made, ...linked][0];
  const mixed = dropped.length + updated.length + waiting.length + merges.length + kept.length + linked.length + left.length > 0;
  return {
    text: said.length ? said.join(' ') : `Synced ${label}: nothing came in from it.`, warns: dropped.length > 0 || waiting.length > 0 || !!result.notWhole || unmerged.length > 0,
    ...(changed.length + keptAll.length && !made.length ? { note: 'History' } : {}), ...(turnOn ?? undo ? { undo: turnOn ?? undo } : {}),
    // fromSourceStep carries key; itemKey is a fallback only for callers without it.
    ...(made.length ? { made: made.map(entry => ({ kind: entry.kind, key: entry.key ?? itemKey(entry.name), name: entry.name })), ...(mixed ? { mixed: true } : {}) } : {}),
    // Open the page where something changed: not for a read that only says what can't be read, or what waits.
    ...(opens ? { open: pageOfPart[opens.kind] } : {}),
  };
}

/** What a click on Merge did to one item (types.ts MergeDone), said after it: `into`, the tools the merged version was written to. */
function mergeWords(kind: ItemKind, name: string, merge: MergeDone, into: HarnessId[], homeTools: string[]): string {
  if (merge === 'merged') return `${name} now has your changes and the source’s, merged${into.length ? `, in ${toolsPhrase(into, homeTools)}` : ''}; the version it had is kept.`;
  if (merge === 'had') return `${name} already had the source’s changes, so Merge changed nothing in it; the source’s version no longer waits.`;
  if (merge === 'unsettled') return `Merge left ${name} as it was, since a tool’s copy of it can’t be read just now (a save still landing, or a copy that can’t be read as it is). Merge can run once that copy can be read; on ${nouns(kind).title}, its row says which tool and why.`;
  if ('conflicts' in merge) {
    return `Merge left ${name} as it was: ${andList(merge.conflicts)} changed both here and at the source, in ways that can’t be merged.`
      + ' Replace mine takes the source’s version and keeps yours as a version; or make the source’s change in yours by hand, then Keep mine.'
      + ' Until then, yours stays current and the update keeps waiting.';
  }
  return `Merge couldn’t run, so ${name} is as it was: ${merge.couldNot}`;
}

// ---------- Words ----------

const LINK_INFO = 'Any link to a repository, branch, folder or file; owner/repo or a git clone address works too. Uses this computer’s git sign-in.';
const ADD_INFO = 'New items come into Central Knot Off, in no tool, until you turn them on. Nothing is ever written to the source.';
const SYNC_INFO = `Syncs from the link now, and once a day while Automatic sync is on: changed items update unless changed here; removed ones turn off, with ${turnIt(true)} to put them back.`;
const WAIT_INFO = [
  'Merge: puts the source’s changes into yours and keeps yours as a version (with Undo), or changes nothing and names what clashes.',
  'Replace mine: takes the source’s version and keeps yours as a version (with Undo).',
  'Keep mine: leaves yours current and keeps the source’s as a version (with Undo); waits again only if the source changes further.',
] as const;
const NOT_COMING_INFO = 'A whole plugin installs only from a marketplace that lists it.';

/**
 * What one item at a source, or one item linked to it, is to the library, as its line says it: the source's table's own answer
 * (types.ts SourceNameState), in a look (`preview`: what Add does) or on a source's row (what the next Sync this source does).
 */
function stateWords(name: SourceName, preview: boolean, hasSwitch = false): { text: string; warns?: boolean; info?: string | readonly string[] } {
  const called = name.name ?? name.key, next = preview ? 'Add' : 'the next Sync this source';
  switch (name.state) {
    case 'nothing': case 'same': return { text: hasSwitch ? (name.on ? 'On' : 'Off') : name.on ? 'In Central Knot, On' : 'In Central Knot, Off' };
    case 'make': return { text: preview ? 'Comes in, Off' : 'Comes in, Off, at the next Sync this source' };
    case 'link': return { text: `Already in Central Knot, the same: ${next} links it to this source` };
    case 'update': return { text: preview ? 'Came from this link before and is unchanged: Add links it again, and the source’s version becomes current' : `Changed at the source: ${next} makes that the current version` };
    // The type check needs `merge`, `keep`, `let-go`, `take` and `alike` here: SourceNameState holds every SourceAnswer, and the
    // first two are a click's own and the last three a plugin's (library.ts A PLUGIN), never a Git source's row.
    case 'wait': case 'merge': case 'keep': case 'let-go': case 'take': case 'alike': return { warns: true, text: 'Update waiting', info: WAIT_INFO };
    case 'drop': return { text: `No longer at the source: ${next} turns it off`, warns: true };
    case 'differs': return { text: `Not brought in: Central Knot already has a different ${called}. To take this one instead, delete yours in the Library (that also takes it out of every tool it is on in), then ${preview ? 'once the source is added, press Add on its row' : 'press Add on this row'}.`, warns: true };
    case 'another': return { text: `Not brought in: Central Knot has ${called} from ${name.why ? linkLabel(name.why) : 'another source'}`, warns: true };
    case 'deleted': return { text: `Not brought in: deleted from Central Knot.${preview ? ' Once the source is added, Add on its row brings it back, or Restore in History.' : ''}`, warns: true };
    case 'unreadable': return { text: `Can’t be read: ${name.why}. ${preview ? 'Add can’t bring it in.' : `Until it can, this source turns no ${nouns(name.kind).one} off.`}`, warns: true };
    // Left out at the source, it changes nothing here: an item Central Knot has of that name stays as it is.
    case 'leftOut': return { warns: true, text: name.on === undefined ? `Not brought in: ${name.why}.`
      : `In Central Knot, ${name.on ? 'On' : 'Off'}, as it was: what the source has now is not brought in, since ${name.why}.` };
  }
}

/** Where a read is: its branch, its folder (when not the root) and its commit, said short. */
const whereWords = (found: SourceFound) => [`Branch ${found.ref}`, found.folder ? `folder ${found.folder}` : '',
  found.commit ? `commit ${found.commit.slice(0, 7)}${found.commitAt ? ` of ${dayAndTime(found.commitAt)}` : ''}` : ''].filter(Boolean).join(' · ');

/** What of a plugin's own folder doesn't come (types.ts NotComing), as a short line; none when it has none of those. */
function notComingWords(left: NotComing | undefined): string | undefined {
  const parts = !left ? [] : [left.commands ? `its ${plural(left.commands, 'command')}` : '', left.hooks ? 'its hooks' : '',
    left.lspServers ? `its ${plural(left.lspServers, 'LSP server')}` : '', left.bin ? 'its bin folder' : ''].filter(Boolean);
  return parts.length ? `Not brought in: ${andList(parts)}.` : undefined;
}
function notComingLine(left: NotComing | undefined, id: string) {
  const words = notComingWords(left);
  return words ? h('p.source-refused', { 'data-info-block': true }, icon('circle-minus', 14, 'tone-muted'),
    h('span.source-not-coming', {}, words, ' ', infoMark(id, 'Not brought in', NOT_COMING_INFO))) : null;
}

/** An item's paths when its line has no file mark (nameRow), folded behind its count until opened; none for one file. */
function filesFold(files: string[], slot: string) {
  return files.length < 2 ? null : fold({
    id: `source-files-${slot}`, toggleId: `source-files-toggle-${slot}`, label: plural(files.length, 'file'),
    open: sources.openFileLists.has(slot), bodyClass: 'source-files',
    onToggle: open => { if (open) sources.openFileLists.add(slot); else sources.openFileLists.delete(slot); },
  }, files.join(', '));
}
/** Where an item sits at the source: at the root of its repository, or in its folder. */
const whereAt = ({ folder, folderName }: NonNullable<SourceName['there']>) => (folder ? `in the folder ${folder}` : `at the root of ${folderName}`);

// ---------- Pieces ----------

/**
 * This page as a file panel's place (filepanel.ts pagePlace): an item's text, opened at its name, inside that name's line or
 * under the band. It shows Central Knot's own version (`storedOnly`), never a tool's copy, which may differ from it.
 */
const sourceFiles = pagePlace('sources', { storedOnly: true });
/** The marks drawn in this draw of the page, for its one placePanel (sourcesPage). */
let marksDrawn: FileMark[] = [];
// A file opening on the page takes the place a Compare open on a line has (toggleCompare closes a file in turn).
sourceFiles.opening = () => { sources.compare = undefined; };
/** True while Add or a replacement Look is running, suppressing outgoing Look marks until the run ends. */
let lookBusy = false;
/** Closes the file open on the page, if any, without a redraw. */
const closeFile = () => { setFile(sourceFiles, undefined, undefined, false, undefined, false); sourceFiles.occurrenceId = undefined; };
/** Closes only an open Look file panel, leaving saved source rows' and band panels untouched. */
const closeLookFile = () => { if (sourceFiles.occurrenceId === 'look') closeFile(); };
/** Lines with no text in Central Knot that is the source's: one coming in, a different one, another source's, one that can't be read. */
const NO_TEXT: readonly SourceNameState[] = ['make', 'differs', 'another', 'unreadable'];
/**
 * The file mark beside an item's name on a saved row (`at`: its source's id): Central Knot's current version (filepanel.ts
 * itemFile), or for one it deleted the last version kept (keptFile).
 */
function fileMark(kind: ItemKind, key: string, at: string, deleted = false) {
  const page = pageOfPart[kind], mark = deleted ? keptFile(sourceFiles, page, key, at) : itemFile(sourceFiles, page, key, at);
  if (mark) marksDrawn.push(mark);
  return mark?.mark ?? null;
}
/** The file mark beside a readable item's name in a Look card, opening the source's staged copy before Add. */
function lookFileMark(token: string, kind: ItemKind, key: string, name: string) {
  const mark = lookFile(sourceFiles, token, kind, key, name, 'look');
  if (mark) marksDrawn.push(mark);
  return mark?.mark ?? null;
}

/**
 * One item at a source: its name and file mark, its kind and where it sits there, what it is to the library, its own Add, and
 * (when it has no file mark and more than one file) a fold of its file paths. `at`: where the line is drawn, its source's id or 'look'.
 */
function nameRow(name: SourceName, preview: boolean, at: string, action?: HTMLElement | null, waitInfoId?: string, lookToken?: string) {
  const hasSwitch = !!action?.classList.contains('switch');
  const said = stateWords(name, preview, hasSwitch), called = name.name ?? name.there?.folderName ?? name.key;
  const held = !preview && !NO_TEXT.includes(name.state) && (name.state !== 'leftOut' || name.on !== undefined);
  const file = preview ? (name.preview && lookToken && !lookBusy ? lookFileMark(lookToken, name.kind, name.key, called) : null)
    : held ? fileMark(name.kind, name.key, at, name.state === 'deleted') : null;
  const mark = said.info && waitInfoId ? infoMark(waitInfoId, said.text, said.info) : null;
  return h('li.source-name', { 'data-key': name.key, 'data-kind': name.kind, 'data-state': name.state },
    h('span.source-name-icon', {}, icon(said.warns ? 'triangle-alert' : name.state === 'nothing' && name.on ? 'circle-check' : 'wand-sparkles', 14, said.warns ? 'tone-warning' : 'tone-muted')),
    h('span.source-name-main', {},
      h('span.source-name-line', {}, h('strong.source-name-text', {}, called), file,
        h('span.source-name-where.tone-muted', {}, `${nouns(name.kind).one}, ${name.there ? whereAt(name.there) : 'not in its last read'}`)),
      h('span.source-name-state', { ...(mark ? { 'data-info-block': true } : {}) }, said.text, mark ? [' ', mark] : null, action ? (hasSwitch ? action : [' ', action]) : null),
      file || (preview && name.preview) ? null : filesFold(name.there?.files ?? [], `${at}-${name.kind}-${name.key}`)));
}

/** Inline On/Off switch on a synced (`nothing` / `same`) source row, returning focus to itself after toggling or Undo. */
function rowSwitch(item: { key: string; name: string }, kind: ItemKind, id: string, on: boolean, owner: TurnOwner) {
  const disabled = switchStop(kind);
  const title = on ? turnOffTitle(item.name) : turnOnTitle(item.name);
  return toggle({
    on, label: title, disabled, id,
    attrs: disabled ? {} : endsOnHover(title, () => previewClicks([{ kind, key: item.key, name: item.name }], !on, owner)),
    onchange: next => { if (!switchStop(kind)) void turnItems([{ kind, key: item.key, name: item.name }], next, owner, () => id); },
  });
}

/** Turn it on, on a removed item's line. */
const turnOnButton = (item: { key: string; name: string }, kind: ItemKind, id: string, locked: boolean, owner?: TurnOwner) =>
  button({ variant: 'link', size: 'micro', label: turnIt(true), id, disabled: locked,
    attrs: { title: turnOnTitle(item.name), ...endsOnHover(turnOnTitle(item.name), () => previewClicks([{ kind, key: item.key, name: item.name }], true, owner)) },
    onclick: () => void turnItems([{ kind, key: item.key, name: item.name }], true, owner) });

/**
 * An item this source removed (types.ts LibraryFacts fromSource `removed`), from the Library: what it is now, and Turn on,
 * its revert.
 */
function removedRow(fact: LibraryFacts, kind: ItemKind, locked: boolean, sourceLink: string, at: string) {
  const turn = turnOnButton(fact, kind, `source-turn-on-${kind}-${fact.key}`, locked, { removedFrom: sourceLink });
  return h('li.source-name', { 'data-key': fact.key, 'data-kind': kind, 'data-state': 'removed' },
    h('span.source-name-icon', {}, icon('triangle-alert', 14, 'tone-warning')),
    h('span.source-name-main', {},
      h('span.source-name-line', {}, h('strong.source-name-text', {}, fact.name), fileMark(kind, fact.key, at),
        h('span.source-name-where.tone-muted', {}, `${nouns(kind).one}, not in its last read`)),
      h('span.source-name-state', { title: 'Should this source have it again: unchanged here since, it follows the source again; changed here, it stays as you have it.' },
        'No longer at this source: it is Off, and no longer from it.', ' ', turn)));
}

/** A line of the look's panel or a source's row: its words beside an icon of its tone. */
const sayLine = (name: IconName, tone: string, words: string) => h('p.source-refused', {}, icon(name, 14, tone), h('span', {}, words));

/**
 * The look of a marketplace the Plugins page can add (SourcePreview `toPlugins`): what it is, in the engine's words, what Add to
 * Plugins does, and that action; a source is never made of it.
 */
function handOffPanel(preview: Extract<SourcePreview, { token: string }>, handed: ToPlugins, cancel: HTMLElement) {
  const label = linkLabel(preview.link), folders = preview.holds === 'marketplace'
    ? ` A link to one of its other folders, not a plugin’s (its skills/, say), brings that folder’s ${broughtNames()} here.` : '';
  return h('div.source-preview', { id: 'source-preview', role: 'region', 'aria-label': `What ${label} holds` },
    h('div.source-preview-head', {}, h('strong.source-link', { title: preview.link }, label), h('span.source-where.tone-muted', {}, whereWords(preview))),
    sayLine('puzzle', 'tone-muted', `${preview.refused ?? ''} ${toPluginsLabel} adds ${handed.name} there, with its ${plural(handed.plugins, 'plugin')}, none turned on.${folders}`),
    h('div.source-preview-actions', {},
      button({ variant: 'primary', size: 'small', icon: 'plus', label: toPluginsLabel, id: 'source-to-plugins', disabled: !state.home?.sync.access.allowed || acting(), onclick: () => void toPlugins(handed.address) }),
      cancel,
      h('span.source-note', {}, `Nothing is installed, and nothing is kept on ${pageNames.sources}.`)));
}

/** The look's panel: where it read, what Add does with each item, and Add, or why it can't be added. */
function previewPanel(preview: SourcePreview) {
  const cancel = button({ variant: 'ghost', size: 'small', label: 'Cancel', id: 'source-cancel', disabled: !!state.busy, onclick: () => {
    sources.preview = undefined; sources.draft = ''; clearLookFileLists(); closeLookFile(); rerender();
    document.getElementById('source-link')?.focus();
  } });
  if (!('token' in preview)) {
    const retry = preview.retryable ? button({
      variant: 'outline', size: 'small', icon: 'refresh-cw', label: 'Try again', id: 'source-preview-retry',
      disabled: !!acting() || !state.home?.sync.access.allowed,
      onclick: () => { void look(preview.link); },
    }) : null;
    return h('div.source-preview', { id: 'source-preview', role: 'region', 'aria-label': 'What the link holds' },
      sayLine('circle-alert', 'tone-danger', preview.refused), h('div.source-preview-actions', {}, retry, cancel));
  }
  if (preview.toPlugins) return handOffPanel(preview, preview.toPlugins, cancel);
  const label = linkLabel(preview.link), coming = preview.names.filter(name => name.state === 'make' || name.state === 'link');
  const allowed = !preview.refused && !!state.home?.sync.access.allowed;
  const addLabel = coming.length ? `Add ${andList(kindCounts(coming))}` : 'Add the source';
  return h('div.source-preview', { id: 'source-preview', role: 'region', 'aria-label': `What ${label} holds` },
    h('div.source-preview-head', {}, h('strong.source-link', { title: preview.link }, label), h('span.source-where.tone-muted', {}, whereWords(preview))),
    preview.refused ? sayLine('circle-alert', 'tone-danger', preview.refused) : null,
    preview.holds === 'plugin' ? sayLine('puzzle', 'tone-muted', 'This link holds a plugin. Each item below comes in separately, or says why not.') : null,
    notComingLine(preview.notComing, 'source-preview-not-coming-info'),
    preview.names.length ? h('ul.source-names', {}, preview.names.map(name => nameRow(name, true, 'look', undefined, undefined, preview.token))) : null,
    h('div.source-preview-actions', { 'data-info-block': true },
      preview.refused ? null : h('span.source-sync-wrap', {},
        button({ variant: 'primary', size: 'small', icon: 'plus', label: addLabel, id: 'source-add', disabled: !allowed || acting(),
          attrs: { 'aria-describedby': infoCardId('source-add-info') }, onclick: () => void add(preview.token, preview.link, label) }),
        infoMark('source-add-info', addLabel, ADD_INFO)),
      cancel));
}

/** The field and Look. */
function addForm(allowed: boolean) {
  const ready = () => !acting() && allowed && !!sources.draft.trim();
  const go = () => { if (ready()) void look(); };
  const kinds = broughtNames() || 'items';
  return h('section.source-add', { 'aria-labelledby': 'source-add-title' },
    h('div.source-add-head', {},
      h('h2.eyebrow', { id: 'source-add-title' }, 'Add a source'),
      h('p.source-lead', { id: 'source-lead' },
        `Reads ${kinds} from a Git link without writing to it. New items arrive Off.`)),
    h('div.source-field', { 'data-info-block': true },
      h('div.source-label-row', {},
        h('label.market-add-label', { for: 'source-link' }, 'GitHub or GitLab link'),
        infoMark('source-link-info', 'GitHub or GitLab link', withMacGitSetup(LINK_INFO, pagePlatform(navigator.userAgent) === 'darwin'))),
      h('div.source-field-row', {},
        h('input.market-add-input', { id: 'source-link', type: 'text', placeholder: 'github.com/owner/repo, or a link to a folder or a file in it', value: sources.draft, spellcheck: 'false', autocomplete: 'off',
          disabled: !!acting() || !allowed, 'aria-describedby': infoCardId('source-link-info'),
          oninput: (event: Event) => { sources.draft = (event.target as HTMLInputElement).value; const control = document.getElementById('source-look') as HTMLButtonElement | null; if (control) control.disabled = !ready(); },
          onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter') go(); } }),
        button({ variant: 'outline', size: 'small', icon: 'search', label: 'Preview source', id: 'source-look', disabled: !ready(), onclick: go }))),
    sources.preview ? previewPanel(sources.preview) : null);
}

const readProblems = ['problem', 'unread'] as const;
type ReadProblem = typeof readProblems[number];

async function toggleSourceIssue(source: SourceView, kind: ReadProblem) {
  const home = state.home?.home, visit = state.visit, issue = source.issues?.[kind];
  if (!home || !issue) return;
  const dismiss = !issue.dismissed;
  try {
    await api().setReadDismissed('library', home, issue.issueId, dismiss);
  } catch {
    if (state.home?.home === home && state.visit === visit) announce('Couldn’t save this change. Try again.');
    return;
  }
  if (state.home?.home !== home) return;
  const current = sources.view?.sources.find(row => row.id === source.id)?.issues?.[kind];
  if (current?.issueId !== issue.issueId) return;
  if (dismiss) current.dismissed = true; else delete current.dismissed;
  if (state.visit !== visit) return;
  rerender();
  document.getElementById(dismiss ? 'source-dismissed-toggle' : `source-dismiss-${kind}-${source.id}`)?.focus();
  announce(`${dismiss ? 'Dismissed' : 'Restored'} the issue for ${linkLabel(source.link)}.`, true);
}

/** A saved row's last fetch and the contents of its cached copy can independently have a problem. */
function sourceIssueLine(source: SourceView, kind: ReadProblem, dismissed: boolean) {
  const issue = source.issues?.[kind];
  if (!source[kind] || !!issue?.dismissed !== dismissed) return null;
  const fetch = kind === 'problem', label = linkLabel(source.link), action = dismissed ? 'Restore' : 'Dismiss';
  const words = dismissed ? source[kind] : fetch ? `Couldn’t fetch it at the last check: ${source.problem} What came from it stays as it is; below is its last read.`
    : source.holds === 'marketplace' || source.holds === 'listed'
      ? `${source.unread} This source turns nothing off. Remove this source, then preview its link again, above, to see how it can go on ${pageNames.plugins}.`
      : `${source.unread} Until it can be read, this source turns nothing off.`;
  return h('p.source-refused.source-issue', {},
    dismissed ? null : icon(fetch ? 'circle-alert' : 'triangle-alert', 14, fetch ? 'tone-danger' : 'tone-warning'),
    h('span', {}, dismissed ? [h('strong', {}, label), ' · '] : null, words),
    issue ? button({ variant: 'link', size: 'micro', label: action, id: `source-${action.toLowerCase()}-${kind}-${source.id}`,
      name: `${action} ${fetch ? 'fetch' : 'read'} issue for ${label}`, disabled: acting(), onclick: () => void toggleSourceIssue(source, kind) }) : null);
}

/** One source's row: its link and where it reads, why its last check failed, each item there, Sync this source and Remove. */
function sourceRow(source: SourceView) {
  const label = linkLabel(source.link), locked = !!acting() || !state.home?.sync.access.allowed;
  const asking = sources.confirmRemove === source.id;
  const detailsLabel = source.readAt ? `Details · read ${dayAndTime(source.readAt)}` : 'Details';
  const syncInfoId = `source-sync-info-${source.id}`;
  const syncButton = button({ variant: 'outline', size: 'small', icon: 'refresh-cw', label: 'Sync this source', id: `source-check-${source.id}`, disabled: locked,
    attrs: { 'aria-describedby': infoCardId(syncInfoId) }, onclick: () => void checkNow(source) });
  const actions = asking ? null : h('span.source-actions', {},
    h('span.source-sync-wrap', {}, syncButton, infoMark(syncInfoId, 'Sync this source', SYNC_INFO)),
    state.home && sourcesHere(state.home).has(source.link) ? button({ variant: 'link', size: 'small', label: 'Open in the Library', id: `source-library-${source.id}`, onclick: () => openKind('all', { from: sourceFrom(source.link) }) }) : null,
    button({ variant: 'outline', size: 'small', label: 'Remove…', id: `source-remove-${source.id}`, disabled: locked, onclick: () => { sources.confirmRemove = source.id; rerender(); document.getElementById(`source-remove-cancel-${source.id}`)?.focus(); } }));
  const called = (name: SourceName) => name.name ?? name.key;
  const idOf = (click: string, name: SourceName) => lineId(click, source.id, name);
  const nameButton = (name: SourceName) => (name.state === 'deleted' ? button({ variant: 'link', size: 'micro', label: 'Add', id: idOf('bring', name), disabled: locked,
    attrs: { title: `Bring ${called(name)} back into Central Knot, Off, at this source’s version; its earlier versions come back with it` }, onclick: () => void onLine(source, name, 'bringBack') })
    : name.state === 'wait' ? h('span.source-name-actions', {},
      button({ variant: 'link', size: 'micro', label: 'Compare', id: idOf('compare', name),
        attrs: { 'aria-expanded': String(comparing(source.id, name)), 'aria-controls': idOf('diff', name), title: `Show yours beside this source’s version of ${called(name)}, line by line` },
        onclick: () => toggleCompare(source, name) }),
      button({ variant: 'link', size: 'micro', label: 'Merge', id: idOf('merge', name), disabled: locked,
        attrs: { title: `Put this source’s changes to ${called(name)} into yours, in every tool it is on in; if they clash with yours, nothing changes and what clashes is named. Yours is kept as a version, and Undo puts it back` }, onclick: () => void onLine(source, name, 'merge') }),
      button({ variant: 'link', size: 'micro', label: 'Replace mine', id: idOf('replace', name), disabled: locked,
        attrs: { title: `Make this source’s version of ${called(name)} current, in every tool it is on in; yours is kept as a version, and Undo puts it back` }, onclick: () => void onLine(source, name, 'replace') }),
      button({ variant: 'link', size: 'micro', label: 'Keep mine', id: idOf('keep', name), disabled: locked,
        attrs: { title: `Keep your ${called(name)} current: this source’s version no longer waits and is kept as a version, and the source’s next change`
          + ' is compared with it. Nothing is written to a tool, and Undo takes it back' }, onclick: () => void onLine(source, name, 'keep') }))
    : (name.state === 'nothing' || name.state === 'same') && name.on !== undefined ? rowSwitch({ key: name.key, name: called(name) }, name.kind, idOf('switch', name), name.on, { id: source.id }) : null);
  const whereFold = fold({
    id: `source-where-${source.id}`, toggleId: `source-where-toggle-${source.id}`, label: detailsLabel,
    open: sources.openWhere.has(source.id),
    onToggle: open => { if (open) sources.openWhere.add(source.id); else sources.openWhere.delete(source.id); },
  }, h('span.source-where.tone-muted', {}, whereWords(source)));
  // Each item this source removed, as its kind's view says it.
  const removed = (Object.entries(pageOfPart) as [ItemKind, PageKind][]).flatMap(([kind, page]) => (state.home?.[page].items ?? [])
    .filter(fact => fact.fromSource?.removed && fact.fromSource.link === source.link).map(fact => ({ fact, kind })));
  return h('li.source-row', { id: `source-${source.id}`, 'data-source': source.id },
    h('div.source-row-head', { 'data-info-block': true },
      h('span.source-row-title', {}, icon('link-2', 16, 'tone-muted'), h('strong.source-link', { title: source.link }, label)),
      actions),
    whereFold,
    asking ? h('div.band.source-confirm', { role: 'alert' }, h('span.band-text', {}, `Remove this source? ${removeWords()}`),
      button({ variant: 'outline', size: 'small', label: 'Remove', id: `source-remove-confirm-${source.id}`, disabled: acting(), onclick: () => void remove(source) }),
      button({ variant: 'ghost', size: 'small', label: 'Cancel', id: `source-remove-cancel-${source.id}`, onclick: () => { sources.confirmRemove = undefined; rerender(); } })) : null,
    readProblems.map(kind => sourceIssueLine(source, kind, false)),
    notComingLine(source.notComing, `source-not-coming-info-${source.id}`),
    source.names.length || removed.length ? h('ul.source-names', {}, source.names.map(name => compareLine(source, name, nameRow(name, false, source.id, nameButton(name), idOf('wait-info', name)))),
      removed.map(({ fact, kind }) => removedRow(fact, kind, locked, source.link, source.id))) : null);
}

/** What stopped the last click, until dismissed; offers Try again beside a failed restore that can be retried. */
const problemBand = () => (sources.problem ? h('div.band.band-danger', { role: 'alert' }, icon('circle-alert', 14), h('span.band-text', {}, sources.problem),
  sources.retryUndo ? button({ variant: 'outline', size: 'small', label: sources.retryUndo.label, id: sources.retryUndo.id, disabled: !!acting(),
    attrs: sources.retryUndo.title ? { title: sources.retryUndo.title } : {}, onclick: sources.retryUndo.run }) : null,
  closeButton(() => { sources.problem = sources.retryUndo = undefined; rerender(); }, { id: 'source-problem-dismiss' })) : null);

export function sourcesPage(): HTMLElement {
  const view = sources.view;
  if (!view) {
    const shown = outcomeBand();
    return h('div.page', {}, shown ? h('div.bands', {}, shown) : null, h('div.scroll', {}, h('p.empty', {}, 'Reading…')));
  }
  const allowed = view.access.allowed;
  marksDrawn = [];
  const form = addForm(allowed), rows = view.sources.map(sourceRow);
  const dismissed = view.sources.flatMap(source => readProblems.map(kind => sourceIssueLine(source, kind, true))).filter(Boolean);
  if (!dismissed.length) sources.dismissedOpen = false;
  const bandMarks = bandMark(sourceFiles), band = outcomeBand(undefined, bandMarks);
  // The one file open, at the mark it was opened at: inside that mark's line, marked as History's row is; or under the band.
  const file = placePanel(sourceFiles, [...(band ? bandMarks.values() : []), ...marksDrawn]), line = file?.mark.mark.closest('li');
  if (file && line) { line.classList.add('file-anchored'); line.append(file.panel); }
  return h('div.page.sources-page', {},
    h('div.bands', {}, allowed ? null : h('div.band', { role: 'status' }, icon('eye', 14), h('span.band-text', {}, view.access.reason)),
      view.problem ? h('div.band.band-danger', { role: 'alert' }, icon('circle-alert', 14), h('span.band-text', {}, view.problem)) : null,
      problemBand(), band, file && !line ? file.panel : null),
    h('div.scroll.sources-scroll', { id: 'sources-scroll' },
      form,
      view.sources.length ? h('section.source-list', { 'aria-labelledby': 'source-list-title' },
        h('h2.eyebrow', { id: 'source-list-title' }, `Sources · ${view.sources.length}`),
        dismissed.length ? fold({ id: 'source-dismissed', toggleId: 'source-dismissed-toggle', label: `Dismissed issues · ${dismissed.length}`,
          open: sources.dismissedOpen, onToggle: open => { sources.dismissedOpen = open; } }, dismissed) : null,
        h('ul.source-rows', {}, rows))
        : h('p.source-empty', { id: 'source-empty' }, h('strong', {}, 'No sources yet'))));
}
