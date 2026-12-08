// Profiles: named sets of items, switched in one click (here, from the status bar, or from the menu bar or tray icon). The list
// shows each profile, `· N tools` where it applies to fewer than every managed tool, and which are in use (`✓ In use`: inUseBadge),
// or while none is, the one in use by match before (while Apply or recovery can act on it) else the one last switched to, `Changed`
// (profileplan.ts profileNow: titled, picked and named in the status bar `Everyday · changed`, and opened by default). Under 880 px
// the list folds to its picker and New profile, which lead the header's first row (style.css), and only the list below scrolls.
// The open profile's header has two rows (profileDetail): Row A its name with ` · changed` (changedWord) or the badge, the primary
// act (switchButton) and More (`Rename`, `Delete…`: profileMoreMenu); Row C, where Changes is offered (offersChanges: a switch lists a
// row or turns a plugin whole in Claude Code), `Changes | All M` drawn as the Library's segments, the preview (one count link a group
// with rows: countLinks, else switchPreview's line: in use `Still loads N`) with a `(?)` only for what it doesn't say, and Find
// (findBox). #profile-scroll holds, in All, the profile's Tools first (toolsRow, saving at once), every item it can tick under its
// kind, each head with its tick-all box, count, kindNote's (?) and `Jump to:` the other kinds and Found (tableSection, jumpToHead),
// and Found last: items found in tools not in Central Knot yet (`#pf-found`, foundFold: Add, Choose…, `unseen` refusals, file marks,
// what Add does behind its (?)). A row at rest (itemRow, pluginRow): its box, name (its description on hover), file mark, plugin tag,
// one cell (rowStateCell: blank while empty; what the switch does, a tool the profile's Tools leave out said once by Row C's link
// where one names it; while switchable, muted `Still loads …` from plan.loading; where a ticked item's own tools leave it out: ownToolsWords) and its › (opener, one row
// open at a time: toolsOpen), opening under it its description, its own tools (ownToolsList) or why it has none, where it still
// loads (profileplan.ts leftLoading), and a plugin's notes without a press; a note with a press, a tool where its plugin is off with
// that tool's own press (copyNote, turnOnControl, wayPast), stays under its name. Changes (a pinned list: pinChanges, syncPin) only
// shows: its groups (profileplan.ts CHANGE_GROUPS, changeHead), each head counting the rows that change as it says, its link in
// Row C going there (jumpToGroup), Claude Code's whole plugins after Turns off (wholeGroup), the tools-only group a closed fold;
// its rows keep their notes and show their description while focused. Every file mark opens its file under its row in one
// `placePanel` call (profilesFiles, rowKey → filepanel.ts), below the head stuck over it (profilesBoxRoom, headOver).
// Every rule and preview is profileplan.ts's (listedChanges, listedChangeCount, changeGroups, changeHead, allItemsTipWords, retoolHead, switchPlan, pluginPlan, inUse, switchSaid,
// switchOffer, statusMenuRows, switchPreview, stillWords, sharedOffIn, leftLoading, leftOutItems, leftOutWords, toolsOf, itemTools, outWithTool), as profiles.ts carries it out.
import { acting, applyClick, deleteProfileDef, focusWhenDone, machine, profileState, rerender, saveProfileDef, showPage, state, switchToProfile, tell, whyKindReadOnly, whyReadOnly, type Click, type PageKind } from './app.ts';
import { brandMark, foundAddButton, kindGlyph, libraryCopyQuestion, openPlugin, outcomeBand, pluginTag, problemsBand, rowByKey, turnOnRow } from './matrix.ts';
import { lineControl } from './pluginline.ts';
import { pluginRowKey } from './pluginrows.ts';
import { lineBusy, lineFacts, market, turnFromLine, viewCurrent, type LineAim } from './pluginstate.ts';
import { button, checkbox, emptyState, findInput, fold, h, icon, infoMark, type Child } from './dom.ts';
import { itemFile, pagePlace, placePanel, type FileMark } from './filepanel.ts';
import { asksWhichCopy, canAdd, inLibrary } from './libraryrow.ts';
import { allItemsTipWords, appliesIn, CHANGE_GROUPS, changeGroups, changeHead as groupHead, claudeInstall, comesWith, copilotKeptOnBy, heldWords, homeItems, inUse, itemId, itemRowState, itemTools, outWithTool, nameNow, nowLead, profileNow, leftOutItems, listedChangeCount, listedChanges, listedPlugins, leftOutWords, namedCount, PLUGIN_ITEMS_STAY, pluginItemId, pluginItemKey, pluginItemOn, pluginLive, pluginLiveState, pluginPlan, pluginStayNote, representedBy, retoolHead, retools, sharedOffIn, statusMenuRows, stillWords, switchable, switchLabel, switchOffer, switchPlan, switchPreview, switchSaid, takenWhole, toolsChanged, toolsEdit, toolsOf, wholeTurns, type ChangeGroup, type FoundEntry, type HeldOff, type LiveItem, type MenuRow, type PluginCopy, type PluginLive, type PluginTurn, type ProfileNow, type StillLoads } from './profileplan.ts';
import { DIRECTORY, noSingleSwitch, pageOfPart, partOfPage, samePart } from './pluginstatus.ts';
import { counted } from './pluginswitch.ts';
import { andList, byToolOrder, CHANGED, changedCard, changedName, toolList, toolNames } from './words.ts';
import type { ItemKind } from './library.ts';
import { groupBy, plural } from './model.ts';
import type { ExceptSwitched, HarnessId, HomeView, InstalledPlugin, Profile } from './types.ts';

let find = '';
/** Whether the status bar's profile menu is open, which home it opened in, and which profile row is expanded to show item names. */
let menuOpen = false;
let menuHome: string | undefined;
let menuExpanded: string | undefined;
let menuRender = 0;
function closeMenu() {
  menuOpen = false;
  menuExpanded = undefined;
}
/**
 * A group's heading over the rows Changes holds in it (`ids`; profileplan.ts changeHead): over the tools-only changes the tools every
 * row leaves (`retools`: the plan's, by id; retoolHead), "Changes tools" where they differ or a row held in the list no longer
 * changes only its tools.
 */
function changeHead(key: ChangeGroup, ids: readonly string[], retools: ReadonlyMap<string, ExceptSwitched>) {
  const list = ids.flatMap(id => retools.get(id) ?? []);
  return groupHead(key, retoolHead(list.length === ids.length ? list : []));
}
/** How many names (or Still loads places) a line of the status bar menu's expanded row shows; past it, one fewer and "and N more" (menuChanges). */
const MENU_GROUP_CAP = 4;
/** The first names of a line, all where they are MENU_GROUP_CAP or fewer, else one fewer, so "and N more" counts two or more. */
const capped = <T,>(list: readonly T[]) => (list.length <= MENU_GROUP_CAP ? [...list] : list.slice(0, MENU_GROUP_CAP - 1));
/** Profiles' scroll box at every width: the list under the header. */
const profilesScroller = () => document.getElementById('profile-scroll');
/**
 * The head stuck over a row of #profile-scroll: its section's or group's (the last `.pf-section` before it, out of the tools-only
 * fold's rowgroup too); none over Found, which comes after every head.
 */
function headOver(row: Element | null): HTMLElement | null {
  let at = row;
  while (at && !at.classList.contains('pf-section')) at = at.previousElementSibling ?? (at.parentElement?.classList.contains('pf-change-rows') ? at.parentElement : null);
  return at as HTMLElement | null;
}
/** Profiles' scroll box for settleFileBox: #profile-scroll, under the head stuck over the box's row (0 inside #pf-found). */
function profilesBoxRoom(box: HTMLElement) {
  const scroller = profilesScroller();
  if (!scroller) return undefined;
  const sticky = box.closest('.pf-found-fold') ? 0 : headOver(box.closest('.pf-row'))?.offsetHeight ?? 0;
  const wrap = box.closest<HTMLElement>('.pf-found-compare, .pf-found-row');
  const padding = (parseFloat(getComputedStyle(box.parentElement!).paddingBottom) || 0) + (wrap ? parseFloat(getComputedStyle(wrap).paddingBottom) || 0 : 0);
  return { scroller, sticky, padding };
}
/** Profiles as a file panel's place (filepanel.ts pagePlace), and the Library key each row opens (its own, linked library copy, or plugin row). */
const profilesFiles = pagePlace('profiles', { foundAndPlugins: true, boxRoom: profilesBoxRoom });
export const rowKey = (item: LiveItem | PluginLive) => ('key' in item ? item.key
  : item.copies.map(copy => ('libraryKey' in copy.target ? copy.target.libraryKey : '')).find(Boolean) ?? pluginRowKey(item.plugin, item.marketName, item.kind, item.name));

const profiles = () => state.home!.profiles;
/** Every live library item, and each one's description from its page's row; every plugin's item some tool has (profileplan.ts pluginLive). */
const items = (): LiveItem[] => homeItems(state.home!);
const plugins = (): PluginLive[] => pluginLive(state.home!);
const descriptionOf = (item: LiveItem) => state.home![({ skill: 'skills', mcp: 'mcp', agent: 'agents' } as const)[item.kind]].items.find(row => row.key === item.key)?.description ?? '';
/** A plugin's item's description: the first one its copies have, in tool order (an installed copy's part, a placed copy's Library row). */
function pluginDescription(item: PluginLive) {
  const rows = state.home![pageOfPart[item.kind]].items;
  return [...item.copies].sort((first, second) => byToolOrder(first.tool, second.tool)).map(({ target }) => ('install' in target
    ? target.install.items.find(part => samePart(part, target))?.description : rows.find(row => row.key === target.libraryKey)?.description)).find(Boolean) ?? '';
}
/** A row's description after its name, muted on one line, cut where the row runs out of room (style.css .pf-desc); none when empty. */
const descLine = (text: string) => { const body = text.trim(); return body ? h('span.pf-desc', { title: body }, body) : null; };
/** Whether profiles can be changed now: nothing busy, the home writable, and its profiles file readable. */
const canEditProfiles = () => !acting() && !whyReadOnly(state.home!) && !profiles().problem;
const withClass = (element: HTMLElement, name: string) => { if (!element.classList.contains(name)) element.className = `${element.className} ${name}`.trim(); return element; };
const danger = (control: HTMLElement) => withClass(control, 'text-danger');

/** The profiles now (profileplan.ts profileNow): those in use, else the one in use before or last switched to, changed, and the name every place says. */
const now = () => profileNow(profiles(), items(), plugins());

/** The profile shown: the one opened, else the first in use, else the `changed` profile while none is, else the first. */
function openProfile(): Profile | undefined {
  const all = profiles().profiles, { inUse: inUseNow, changed } = now();
  return all.find(profile => profile.id === profileState.open) ?? inUseNow[0] ?? changed ?? all[0];
}

/** A name nobody uses yet: "New profile", then "New profile 2"… */
function freshName() {
  const taken = new Set(profiles().profiles.map(profile => profile.name.toLowerCase()));
  for (let n = 1; ; n++) { const name = n === 1 ? 'New profile' : `New profile ${n}`; if (!taken.has(name.toLowerCase())) return name; }
}
const newProfile = () => void saveProfileDef({ name: freshName(), items: [] }, 'New profile made. Name it, then tick what it has on.').then(focusName);
const focusName = () => { const input = document.getElementById('profile-name') as HTMLInputElement | null; input?.focus(); input?.select?.(); };

// ---------- List ----------

/** Opens `id` cleanly, clearing any previous profile's result, confirmation and rename state, and defaulting a not-in-use profile with changes to Changes (or pinning `menuPin` from the status bar menu). */
function openProfileById(id: string, menuPin?: Plan['changes']) {
  if (profileState.open !== id && state.outcome?.page === 'profiles') state.outcome = undefined;
  profileState.open = id;
  profileState.fromMenu = menuPin ? id : undefined;
  profileState.confirmDelete = undefined;
  profileState.renaming = undefined;
  profileState.draft = undefined;
  actionsScope = undefined;
  const profile = profiles().profiles.find(each => each.id === id);
  const all = items(), plugged = plugins(), changed = id === now().changed?.id;
  const plan = profile ? planOf(profile, all, plugged) : undefined;
  // Changes is where a switch's rows and the plugins it turns whole in Claude Code are listed (offersChanges).
  const whole = !!plan && offersChanges(profile!, plan, all, plugged) && plan.whole.length > 0;
  profileState.changes = !profile ? undefined
    : menuPin ? (listedChangeCount(menuPin) > 0 || whole ? pinChanges(profile, menuPin, changed) : undefined)
      : plan && offersChanges(profile, plan, all, plugged) ? pinChanges(profile, plan.changes, changed) : undefined;
  if (!menuPin) rerender();
}
type Pin = NonNullable<typeof profileState.changes>;
/** Whether a profile offers Changes: not in use, switchable, and its switch lists a row or turns a plugin whole in Claude Code. */
const offersChanges = (profile: Profile, plan: Plan, all: LiveItem[], plugged: PluginLive[]) =>
  !plan.isInUse && switchable(profile, all, plugged) && (listedChangeCount(plan.changes) > 0 || plan.whole.length > 0);
/** Each group's row ids, as `make` gives each (the four groups: CHANGE_GROUPS). */
const byGroup = (make: (key: ChangeGroup) => string[]) => Object.fromEntries(CHANGE_GROUPS.map(key => [key, make(key)])) as Record<ChangeGroup, string[]>;
const pinChanges = (profile: Profile, changes: Plan['changes'], live = false): Pin =>
  ({ home: state.home!.home, profileId: profile.id, ...byGroup(key => changes[key].map(each => each.id)), ...(live ? { live: true } : {}) });
/**
 * Syncs an open Changes pin to `live` during render: each group keeps, in its order, the rows that still change as it says, takes
 * in after them the rows that now do (a row a Refresh moves leaves its old group for its new one), and an ordinary preview's also
 * keeps the rows that no longer change at all (they read "No change"); a live (`changed`) pin drops those.
 */
function syncPin(pin: Pin, live: Plan['changes'], promote = false): Pin {
  const lives = pin.live || promote, group = new Map(CHANGE_GROUPS.flatMap(key => live[key].map(each => [each.id, key] as const)));
  const next = (key: ChangeGroup) => {
    const kept = pin[key].filter(id => group.get(id) === key || (!lives && !group.has(id)));
    return [...kept, ...live[key].map(each => each.id).filter(id => !kept.includes(id))];
  };
  return { ...pin, ...byGroup(next), ...(lives ? { live: true } : {}) };
}
/** Saves a rename when `raw` trims to a non-empty new name; returns the save promise, or null when unchanged/blank. */
const saveRename = (profile: Profile, raw: string | undefined) => {
  const name = raw?.trim();
  return name && name !== profile.name ? saveProfileDef({ id: profile.id, name }, `Renamed to ${name}.`) : null;
};
/** Opens `profile` on Profiles from the status bar menu: pinned to Changes with `changes` when listed changes exist, else in All (clearing Find and any old Changes pin); finishes any rename left open without blur. */
function seeChanges(profile: Profile, changes: Plan['changes']) {
  const target = profileState.renaming ? profiles().profiles.find(each => each.id === profileState.renaming) : undefined, draft = profileState.draft;
  closeMenu();
  find = '';
  foundOpen = undefined;
  choosingFound = undefined;
  openProfileById(profile.id, changes);
  showPage('profiles');
  if (target) void saveRename(target, draft);
}

/** The managed tools here, as the Tools strip and the list count them. */
const managed = () => state.home!.sync.managed;

/**
 * One row of the list: a profile, how many items it has and, where it applies to fewer than every managed tool, how many tools;
 * whether it is in use, or the one last switched to named `<Profile> · changed` as everywhere (`changed`: its hover, words.ts
 * changedCard), and whether it is open.
 */
function listRow(profile: Profile, { count, isInUse, changed, selected }: { count: number; isInUse: boolean; changed?: string; selected: boolean }) {
  const tools = toolsOf(profile, managed());
  return h(`button.list-row.profile-row${selected ? '.selected' : ''}`, { type: 'button', id: `profile-row-${profile.id}`, 'aria-current': selected ? 'true' : undefined,
    onclick: () => { if (!selected) openProfileById(profile.id); } },
    icon('sliders-horizontal', 14, 'tone-muted'),
    // The name keeps its line (cut with … where it must, whole on hover, ` · changed` never cut); the counts go under it.
    h('span.profile-row-text', {}, h('span.profile-row-head', {}, h('span.list-name.profile-row-name', { title: profile.name }, profile.name),
      changed ? h('span.profile-changed-word', { title: changed }, CHANGED) : null),
      h('span.list-fraction', {}, plural(count, 'item'), tools.length < managed().length ? ` · ${plural(tools.length, 'tool')}` : '')),
    isInUse ? inUseBadge(profile) : null);
}
/** `✓ In use`, on the list's row and the open profile's head, with what that means on hover. */
const inUseBadge = (profile: Profile) => h('span.profile-in-use', { title: profile.switchesPluginItems
  ? `${profile.name} is in use: what it has is on, and every other item is off wherever it can be switched`
  : `${profile.name} is in use: what it has is on, and every other item of yours is off. ${PLUGIN_ITEMS_STAY}` }, icon('check', 12), 'In use');

/** The list column (and under 880 px, the one-line picker bar): New profile, then each profile, with `open` shown as selected. */
function listColumn(open: Profile | undefined) {
  const all = items(), plugged = plugins(), named = now(), inUseNow = named.inUse;
  const picker = h('span.pf-picker', {}, h('label', { for: 'profile-picker' }, 'Profile'),
    h('span.select.select-bar', {},
      h('select', { id: 'profile-picker', 'aria-label': 'Profile',
        onchange: (event: Event) => openProfileById((event.target as HTMLSelectElement).value) },
        profiles().profiles.map(profile => h('option', { value: profile.id, selected: profile === open },
          `${nameNow(named, profile)}${inUseNow.includes(profile) ? ' · in use' : ''}`))),
      icon('chevrons-up-down', 14)));
  return h('div.list-column.profiles-list', {},
    h('div.toolbar.list-toolbar', {}, h('span.toolbar-title', {}, 'Profiles'), picker,
      h('div.toolbar-end', {}, button({ variant: 'outline', size: 'small', icon: 'plus', label: 'New profile', id: 'profile-new', disabled: !canEditProfiles(), onclick: newProfile }))),
    h('div.scroll.list-scroll', { id: 'profiles-list-scroll' },
      profiles().profiles.map(profile => listRow(profile, { count: namedCount(profile, all, plugged), isInUse: inUseNow.includes(profile), changed: profile === named.changed ? changedCard(profile.name, !!named.canSwitchBack, !!named.inferred) : undefined, selected: profile === open }))));
}

// ---------- The open profile ----------

/** Focus fallback chain when unticking a saved explicit passive plugin row folds it onto its representing Library row. */
const foldFocusTarget = (item: PluginLive) => {
  const owner = representedBy(item, items());
  return owner ? [`pf-${item.id}`, `pf-${owner.id}`, `pf-all-${item.kind}`, 'profile-find-clear', 'profile-find'] : undefined;
};
/**
 * A profile's tick box: clicking saves `itemsAfterClick` as the profile's items at once (the profile only; the library changes on
 * Switch). `mixed` draws a section's box when only some of its items are in.
 */
function tick(profile: Profile, box: { id: string; checked: boolean; mixed?: boolean; label: string; help: string; itemsAfterClick: string[]; focusAfter?: () => string[] | undefined }) {
  return checkbox({ id: box.id, checked: box.checked, mixed: box.mixed, name: box.label, help: box.help, look: 'pf-tick', disabled: !canEditProfiles(),
    onchange: () => {
      closeDroppedTools(profile, box.itemsAfterClick);
      const next = box.focusAfter?.();
      if (next) focusWhenDone(next);
      void saveProfileDef({ id: profile.id, items: box.itemsAfterClick });
    } });
}

const kindWords: Record<ItemKind, { one: string; many: string; title: string }> = { skill: { one: 'skill', many: 'skills', title: 'Skills' }, mcp: { one: 'MCP server', many: 'MCP servers', title: 'MCP servers' }, agent: { one: 'agent', many: 'agents', title: 'Agents' } };
/** A row's state-cell words in the Changes view, without what its group's `heading` already says: blank where it says them all (Turns on, Out of Pi), else after it ("in Copilot CLI, through doc-kit" under Still loads). */
const cellWords = (said: string, heading: string) => (said === heading ? '' : said.startsWith(`${heading} `) ? said.slice(heading.length + 1) : said);
/** Kind icon for a row in the Changes view, carrying its kind on hover. */
const kindMark = (kind: ItemKind) => h('span.kind-mark', { role: 'img', 'aria-label': kindWords[kind].one, title: kindWords[kind].one }, icon(kindGlyph[pageOfPart[kind]], 13));
/** Keeps the file mark with the name's (or Changes kind tag's) last few letters so the mark never wraps alone while a long last word still breaks. */
function nameTitle(label: string, title: string, mark?: HTMLElement, kindWord?: string) {
  const split = (text: string) => {
    const tail = text.match(/[^\s-]{1,4}$/)?.[0] ?? text.match(/\S{1,4}$/)?.[0] ?? text;
    return [text.slice(0, text.length - tail.length), tail] as const;
  };
  if (!mark) return h('span.pf-title', {}, h('span.pf-name-text', { title }, label, kindWord ? h('span.tone-muted', {}, ` · ${kindWord}`) : null));
  if (kindWord) {
    const [head, tail] = split(kindWord);
    return h('span.pf-title', {}, h('span.pf-name-text', { title }, label, h('span.tone-muted', {}, ` · ${head}`, h('span.pf-mark-keep', {}, tail, mark))));
  }
  const [head, tail] = split(label);
  return h('span.pf-title', {}, h('span.pf-name-text', { title }, head, h('span.pf-mark-keep', {}, tail, mark)));
}

/** The All row opened by its ›, one at a time (its home, profile and item: toolsKey): its description, own tools or why not, and notes. */
let toolsOpen: string | undefined;
/** Open `#profile-actions-menu` scope (`home`, `visit`, `profileId`), cleared on scope change, outside click, Escape, Tab, or read-only. */
let actionsScope: VisitScope | undefined;
/** Found-items fold state scoped by home, visit and open profile (never persisted): open override, open copy chooser (`page:key`), and current scope. */
let foundOpen: boolean | undefined;
let choosingFound: string | undefined;
/** Whether Changes' tools-only fold is open, for the visit and the profile (reset with the Found fold's scope); Find's text opens it too. */
let retoolsOpen = false;
interface VisitScope { home: string; visit: number; profileId: string }
let foundScope: VisitScope | undefined;
const scopeMatches = (a: VisitScope | undefined, b: VisitScope) => !!a && a.home === b.home && a.visit === b.visit && a.profileId === b.profileId;
const sameScope = (scope: VisitScope) => state.page === 'profiles' && state.home?.home === scope.home && state.visit === scope.visit && openProfile()?.id === scope.profileId;
const chooserOpen = () => !!choosingFound && !!document.getElementById(`pf-found-compare-${choosingFound.replace(':', '-')}`);
const foundMatches = (list: readonly FoundEntry[]) => (find ? list.filter(({ facts }) => matches(`${facts.name} ${facts.description}`)) : [...list]);
/** Unticked passive plugin rows folded onto each live Library row (`id`), so Find matches their names/plugins on the surviving row. */
function foldedByOwner(profile: Profile, all: readonly LiveItem[], plugged: readonly PluginLive[]) {
  const byOwner = new Map<string, PluginLive[]>();
  if (!profile.switchesPluginItems) return byOwner;
  for (const plugin of plugged) {
    if (profile.items.includes(plugin.id)) continue;
    const owner = representedBy(plugin, all);
    if (owner) (byOwner.get(owner.id) ?? byOwner.set(owner.id, []).get(owner.id)!).push(plugin);
  }
  return byOwner;
}
const matchItem = (item: LiveItem, folded?: readonly PluginLive[]) => matches(`${item.name} ${descriptionOf(item)}`) || !!folded?.some(matchPlugin);
const matchPlugin = (item: PluginLive) => matches(`${item.name} ${item.plugin} ${pluginDescription(item)}`);
const toolsKey = (profile: Profile, id: string) => [state.home!.home, profile.id, id].join('\u0000');
const closeDroppedTools = (profile: Profile, kept: readonly string[]) => {
  if (toolsOpen?.startsWith(`${state.home!.home}\u0000${profile.id}\u0000`) && !kept.some(id => toolsOpen === toolsKey(profile, id))) toolsOpen = undefined;
};

/** Where a ticked item's own tools leave it out of a tool the profile has (profileplan.ts itemTools): "Not in Pi", "4 of 6 tools", with who keeps it out on hover. */
function ownToolsWords(profile: Profile, item: LiveItem) {
  const { shown, ticked } = itemTools(profile, item), missing = shown.filter(tool => !ticked.includes(tool));
  if (!profile.items.includes(item.id) || !missing.length) return undefined;
  return { said: missing.length === 1 ? `Not in ${toolNames[missing[0]!]}` : `${ticked.length} of ${shown.length} tools`, title: `${profile.name} keeps ${item.name} out of ${toolList(missing)}.` };
}

/**
 * A ticked item's own tools in its opened row, where it has a tool to choose (itemTools): a box a tool, saving at once (outWithTool;
 * the profile only, tools change on Switch). Unticking the last leaves the item out, its keep-outs kept for a tick back, the row
 * closed and focus on its box.
 */
function ownToolsList(profile: Profile, item: LiveItem, changed = false): HTMLElement | null {
  const { shown, ticked } = itemTools(profile, item);
  if (!shown.length) return null;
  const set = (tool: HarnessId, on: boolean) => {
    if (on || ticked.some(other => other !== tool)) return void saveProfileDef({ id: profile.id, out: outWithTool(profile, items(), item.id, tool, on) });
    toolsOpen = undefined;
    focusWhenDone(`pf-${item.id}`);
    void saveProfileDef({ id: profile.id, items: profile.items.filter(id => id !== item.id) });
  };
  const act = changed ? `Applying ${profile.name}` : `Switching to ${profile.name}`;
  return h('span.pf-item-tools', { role: 'group', id: `pf-tools-list-${item.id}`, 'aria-label': `Tools for ${item.name}` },
    h('span.pf-item-tools-label', {}, `Tools for ${item.name}`),
    shown.map(tool => {
      const on = ticked.includes(tool), name = toolNames[tool];
      const help = on ? `${act} puts ${item.name} in ${name}. Click to leave it out there.` : `${act} keeps ${item.name} out of ${name}. Click to put it in there.`;
      return checkbox({ id: `pf-tool-${item.id}-${tool}`, checked: on, name: `${item.name} in ${name}`, help, disabled: !canEditProfiles(), onchange: () => set(tool, !on) }, brandMark(tool, 14), name);
    }));
}

/** An All row's › (the Library's opener: matrix.ts openButton), opening its details under it; one row at a time (toolsOpen). */
function opener(profile: Profile, item: LiveItem | PluginLive, open: boolean) {
  return h('button.row-open', { type: 'button', id: `pf-tools-${item.id}`, 'aria-label': `${open ? 'Hide' : 'Show'} details for ${item.name}`, 'aria-expanded': String(open),
    'aria-controls': open ? `pf-row-details-${item.id}` : undefined, onclick: () => { toolsOpen = open ? undefined : toolsKey(profile, item.id); rerender(); } },
  icon(open ? 'chevron-down' : 'chevron-right', 14, 'tone-faint'));
}
/** An opened All row's details, in its row's tint: each line a paragraph (its description first, where it has one), each control or note as given. */
const details = (item: LiveItem | PluginLive, anchored: boolean, ...lines: (string | HTMLElement | null)[]) => h(`div.pf-details-row${anchored ? '.file-anchored' : ''}`, { role: 'row' },
  h('div.pf-details', { role: 'cell', id: `pf-row-details-${item.id}`, 'aria-colspan': '2' }, lines.flatMap(line => (!line ? [] : typeof line === 'string' ? [h('p.pf-details-line', {}, line)] : [line]))));

/**
 * A row's one cell, shared by itemRow and pluginRow: blank while the profile can't switch yet; else what the switch does to it
 * (`said`, with its full-list (?) card: `full`), in Changes (`heading`, its group's: cellWords) "No change" for a row the list holds
 * that no longer changes; in All blank where it is what Row C's tools-only link says (`told`: its head, "Out of Pi"), else while
 * switchable (in use or able to switch) where a left-out item still loads (`plan.loading`, Changes' own words), else where his ticked
 * item's own tools leave it out of a tool the profile has (ownToolsWords). Its hover (`title`): a Still loads row's sentence
 * (`stillTitle`), or who keeps it out.
 */
function rowStateCell(profile: Profile, item: LiveItem | PluginLive, plan: Plan, heading?: string, told?: string) {
  const change = plan.canSwitch ? plan.changes.byId.get(item.id) : undefined;
  const stillChange = !!change && plan.changes.still.includes(change) ? plan.changes.stillMap.get(item.id) : undefined;
  const stillLoaded = !change && heading === undefined && plan.canSwitch && (plan.isInUse || !!plan.said) ? plan.loading.get(item.id) : undefined;
  const own = !change && !stillLoaded && heading === undefined && !('copies' in item) ? ownToolsWords(profile, item) : undefined;
  const said = change ? (heading !== undefined ? cellWords(change.said, heading) : change.said === told ? '' : change.said)
    : heading !== undefined ? 'No change' : stillLoaded?.said ?? own?.said ?? '';
  const full = 'copies' in item ? undefined : change?.full;
  const still = stillChange ?? stillLoaded;
  // A Still loads row's sentence is its cell's hover, and in All its opened row's; its row says nothing of it under the name.
  const stillTitle = still ? `${still.text}.` : undefined;
  return { change, said, full, stillChange, stillTitle, title: stillTitle ?? own?.title, empty: !said && !full };
}
/** Observed-load sentence for an opened All row, shared by itemRow and pluginRow: a switch's Still loads first, else leftLoading while unticked, folding a Claude Code companion sibling into the one line. */
function stillLine(profile: Profile, item: LiveItem | PluginLive, included: boolean, plan: Plan): string | undefined {
  const still = plan.canSwitch && !included ? plan.changes.stillMap.get(item.id) ?? plan.loading.get(item.id) : undefined;
  if (!still) return undefined;
  if ('copies' in item && appliesIn(profile, 'claude-cli') && comesWith(profile, item)) {
    const install = claudeInstall(item);
    const ticked = install ? takenWhole(profile, install).ticked.map(part => part.name) : [];
    if (ticked.length) return `${still.text}, with ${andList(ticked)}${still.kept.tools.length > 1 ? ' in Claude Code' : ''}.`;
  }
  return `${still.text}.`;
}
/** Sentence disclosed inside an opened Changes Still loads row: off tools + keeping tools (`offIn`), falling back to `stillLine` (including Claude Code companion sibling) when nothing turns off. */
const stillDetailsLine = (profile: Profile, item: LiveItem | PluginLive, included: boolean, plan: Plan, still: StillLoads) =>
  (still.offIn ? `${still.offIn.charAt(0).toUpperCase()}${still.offIn.slice(1)}.` : stillLine(profile, item, included, plan) ?? `${still.text}.`);
/** A row's cell (rowStateCell) as drawn: muted for a tools-only change or context-only Still loads row, the ink's own weight for what moves, hidden while empty. */
function stateCell(cell: ReturnType<typeof rowStateCell>, plan: Plan, item: LiveItem | PluginLive, inTail: boolean) {
  const { change, said, full, title, empty } = cell, retool = !!change && plan.changes.retooled.includes(change);
  const tone = change && said ? (retool ? '.pf-state-retool' : change.context ? '' : '.pf-state-moves') : '';
  return h(`span.pf-state${tone}${empty ? '.pf-state-empty' : ''}`, { role: inTail ? undefined : 'cell', 'data-state': said, title: said ? title : undefined },
    said, full ? infoMark(`pf-full-${item.id}`, item.name, full) : null);
}

/**
 * One item's row: in All its tick box, name (its description on hover), file mark, one cell (rowStateCell) and its › (opener),
 * opened under it its description, then its own tools while ticked (ownToolsList), where it still loads while left out
 * (stillLine), else that ticking it chooses its tools; in Changes its kind mark instead of the
 * box, since Changes only shows (ticks are All's), its description shown while the row has focus, and › on current Still loads rows only.
 */
function itemRow(profile: Profile, item: LiveItem, plan: Plan, file: { mark?: HTMLElement; panel: HTMLElement | null }, heading?: string, showKindWord = false, changed = false, told?: string): HTMLElement[] {
  const inChanges = heading !== undefined, included = profile.items.includes(item.id), description = descriptionOf(item);
  const cell = rowStateCell(profile, item, plan, heading, told), hasOpener = !inChanges || !!cell.stillChange;
  const open = hasOpener && toolsOpen === toolsKey(profile, item.id);
  const act = changed ? 'applying it' : 'switching to it';
  const help = `${included ? `In ${profile.name}: ${act} turns ${item.name} on. Click to leave it out.` : `Not in ${profile.name}: ${act} turns ${item.name} off. Click to put it in.`} ${item.name} is ${itemRowState(item)} now.`;
  const row = h(`div.pf-row${included ? '.pf-included' : ''}${open ? '.pf-open' : ''}${file.panel ? '.file-anchored' : ''}`, { role: 'row', 'data-item': item.id },
    h('span.pf-name', { role: 'cell' },
      inChanges ? kindMark(item.kind) : tick(profile, { id: `pf-${item.id}`, checked: included, label: `${item.name} (${kindWords[item.kind].one}) in ${profile.name}`, help,
        itemsAfterClick: included ? profile.items.filter(entry => entry !== item.id) : [...profile.items, item.id] }),
      h('span.pf-main', {}, nameTitle(item.name, description || item.name, file.mark, showKindWord ? kindWords[item.kind].one : undefined), inChanges ? descLine(description) : null)),
    // Words that count tools name each behind their (?), reached by click and keyboard.
    hasOpener ? h('span.pf-tail', { role: 'cell' }, stateCell(cell, plan, item, true), opener(profile, item, open)) : stateCell(cell, plan, item, false),
    file.panel);
  if (!open) return [row];
  if (inChanges) return [row, details(item, !!file.panel, stillDetailsLine(profile, item, included, plan, cell.stillChange!))];
  return [row, details(item, !!file.panel, description, stillLine(profile, item, included, plan) ?? (included ? ownToolsList(profile, item, changed) : 'Tick it to choose its tools.'))];
}

/** On a kind's section head, behind `(?)`: each tool with no switch for one item of a plugin of that kind that has such an item here, which keeps those items on (Copilot CLI's agents; Claude Code takes a plugin whole instead: wholeNote). */
function kindNote(kind: ItemKind, plugged: PluginLive[]) {
  const tools = [...new Set(plugged.flatMap(item => item.copies.filter(copy => copy.way === 'stays').map(copy => copy.tool)))];
  return tools.length ? infoMark(`pf-kind-${kind}-info`, `Plugin ${kindWords[kind].many}`,
    tools.map(tool => `${noSingleSwitch(tool, kind)}, so a plugin’s ${kindWords[kind].many} stay on there.`).join(' ')) : null;
}

/**
 * Under a plugin item's name, one tool's copy that a switch can't turn, or a Copilot CLI MCP server kept on by another member
 * sharing its exact name (profileplan.ts copilotKeptOnBy): on a row the profile leaves out, a copy that stays on in a tool with no
 * switch for one item (the head of the kind keeps the reason behind (?): kindNote); its whole plugin off there, with its own press
 * where it holds the switch (`way`: turnOnControl), nothing more where the header's is for that plugin and tool, else the link; its
 * own switch held (pluginswitch.ts cantSwitch); its copy unreadable. Nothing for a copy that switches for this item alone, or with
 * its whole plugin in Claude Code (wholeNote says that once for the item).
 */
function copyNote(profile: Profile, item: PluginLive, copy: PluginCopy, way: 'press' | 'header' | 'link', changed = false): HTMLElement | null {
  const tool = toolNames[copy.tool], note = (text: string, ...more: (Node | null)[]) => h('span.pf-note', { 'data-tool': copy.tool }, text, ...more);
  if (copy.way === 'switch') {
    const kept = copilotKeptOnBy(profile, item, copy);
    if (!kept) return null;
    const verb = copy.on ? 'Stays on' : 'Turns on';
    const card = kept.by === 'plugin'
      ? `${kept.plugin} shares the name “${item.name}” in ${tool}.`
      : `${tool} runs the plugin’s “${item.name}” instead of yours (same name). To use yours there, rename one of the two or turn the plugin off in ${tool}.`;
    return h('span.pf-note', { 'data-tool': copy.tool, 'data-info-block': true },
      `${verb} in ${tool} · same name`, infoMark(`pf-same-${item.id}-${copy.tool}`, `${item.name} in ${tool}`, card));
  }
  if (copy.way === 'whole') return null;
  // Why, the head of its kind keeps behind (?) (kindNote).
  if (copy.way === 'stays') return profile.items.includes(item.id) ? null : note(`Stays on in ${tool}.`);
  if (copy.way === 'unread') return h('span.pf-note', { 'data-tool': copy.tool, title: copy.why }, `Not known in ${tool}: its copy couldn’t be read.`);
  if (copy.way === 'held') return note(`Stays ${copy.on ? 'on' : 'off'} in ${tool}: ${copy.why}`);
  const control = way === 'header' ? null : turnOnControl(item, copy, 'row', wayPast(item, copy, way === 'press', changed));
  return note(`Its plugin is off in ${tool}.${control ? ' ' : ''}`, control);
}

/**
 * The way past a plugin off in a tool (a `plugin-off` copy), decided once for Switch's place, the header's line and `(?)`, and each
 * row. Where this copy holds the switch (`holds`: profileplan.ts pluginPlan) and one press turns it on there by the Plugins page's
 * view read for the home on screen (pluginstate.ts viewCurrent; pluginline.ts lineControl's let-in, the Library line's own act),
 * that press (`aim`) and what it does (`title`); else why not, short for the header (`why`, from its box: pluginstate.ts lineFacts), and
 * the line's whole sentence (`sentence`).
 */
function wayPast(item: PluginLive, copy: PluginCopy, holds = true, changed = false): { aim?: LineAim; title?: string; why?: string; sentence?: string } {
  const at = 'install' in copy.target ? copy.target : undefined, tool = toolNames[copy.tool], current = viewCurrent();
  const facts = holds && at ? lineFacts(item.kind, item.plugin, item.marketName, copy.tool, at, undefined, false) : undefined;
  const control = facts ? lineControl(facts) : undefined, box = current ? facts?.box : undefined;
  const codex = copy.tool !== 'codex-cli' ? '' : ' Its items come on with it there, except those their own switch keeps off;'
    + ` ${changed ? 'Apply' : 'Switch'} then turns off the ones this profile leaves out, wherever they can be switched.`;
  if (current && facts?.source && control?.control === 'button' && control.act === 'let-in') {
    return { aim: { home: state.home!.home, source: facts.source, marketName: item.marketName, plugin: item.plugin, tool: copy.tool, act: 'let-in', item: { kind: item.kind, name: item.name }, fromProfile: true },
      title: `Turns ${item.plugin} on in ${tool}, as its own switch there does.${codex}` };
  }
  const off = typeof box === 'object' && box.off ? box.line ?? (market.view?.canWrite === false ? 'this home can only be previewed' : undefined) : undefined;
  return { why: box === 'unlisted' ? (item.marketName === DIRECTORY ? `${item.plugin} is from the Anthropic Directory` : `${item.plugin}’s marketplace isn’t added here`)
    : box === 'ambiguous' ? `two marketplaces here list ${item.plugin}` : off, sentence: control?.control === 'none' ? control.sentence : undefined };
}

/** Picks the first held off-plugin candidate whose current marketplace view allows direct Turn on, else the model's preferred listed candidate (`preferred`), else the first candidate (header and status menu share this order). */
function pickWayPast(offs: readonly HeldOff[], preferred?: HeldOff, changed = false) {
  const resolved = offs.map(entry => ({ ...entry, way: wayPast(entry.item, entry.copy, true, changed) }));
  return resolved.find(entry => !!entry.way.aim)
    ?? (preferred ? resolved.find(entry => entry.item.id === preferred.item.id && entry.copy.tool === preferred.copy.tool) ?? { ...preferred, way: wayPast(preferred.item, preferred.copy, true, changed) } : undefined)
    ?? resolved[0];
}

/** Shared turn-on vs open-plugin decision for Profiles' header/row controls and the status-bar menu's way-past row. */
function wayAction(item: PluginLive, copy: PluginCopy, way: ReturnType<typeof wayPast>) {
  if (way.aim) {
    const aim = way.aim;
    return {
      turn: true as const,
      label: lineBusy(item.plugin, item.marketName, copy.tool) ?? `Turn on ${item.plugin} in ${toolNames[copy.tool]}`,
      disabled: acting() ?? whyReadOnly(state.home!),
      title: way.title,
      run: () => turnFromLine({ ...aim, fromProfile: true }),
    };
  }
  return {
    turn: false as const,
    label: `Open ${item.plugin}`,
    disabled: undefined,
    title: way.sentence || `Open ${item.plugin} on Plugins, where it is turned on or off in each tool`,
    run: () => openPlugin({ source: 'install' in copy.target ? copy.target.install.source : undefined, plugin: item.plugin, marketplace: item.marketName, tool: copy.tool }),
  };
}

/** The way past as a control, in Switch's place (`header`) or on a row (`row`): the press, off while the page acts or can't write, saying why; else the link. */
function turnOnControl(item: PluginLive, copy: PluginCopy, place: 'header' | 'row', way: ReturnType<typeof wayPast>): HTMLElement {
  const row = place === 'row', act = wayAction(item, copy, way);
  const id = act.turn ? (row ? `pf-turn-on-${item.id}-${copy.tool}` : 'profile-turn-on') : (row ? `pf-plugin-${item.id}-${copy.tool}` : 'profile-open-plugin');
  return button({ variant: row ? 'link' : 'outline', size: row ? 'micro' : 'small', label: act.label, id, disabled: act.disabled, attrs: { title: act.title }, onclick: act.run });
}

/**
 * Under a plugin item's name, where Claude Code takes its plugin whole (profileplan.ts takenWhole): on a ticked row, the skills the
 * profile leaves out that come on there with it; on such a skill's row, what it comes on with. Nothing where no skill comes on so.
 */
function wholeNote(profile: Profile, item: PluginLive, comps?: Map<string, HTMLElement>): HTMLElement | null {
  if (!appliesIn(profile, 'claude-cli')) return null;
  const install = claudeInstall(item), { ticked, brought } = install ? takenWhole(profile, install) : { ticked: [], brought: [] };
  if (profile.items.includes(item.id)) {
    if (!brought.length) return null;
    const parts = brought.flatMap((part, at) => [...(at ? [at === brought.length - 1 ? ' and ' : ', '] : []),
      comps?.has(part.name) ? h('span.pf-mark-keep', {}, part.name, comps.get(part.name)!) : part.name]);
    return h('span.pf-note', { 'data-tool': 'claude-cli' }, install!.off ? 'Also turns ' : 'Keeps ', ...parts, ' on in Claude Code.');
  }
  return comesWith(profile, item) ? h('span.pf-note', { 'data-tool': 'claude-cli' }, `Comes on in Claude Code too, with ${andList(ticked.map(part => part.name))}.`) : null;
}

/**
 * A kind's plugin rows in their order, but each skill that comes on in Claude Code only with a ticked row of its plugin (wholeNote)
 * set in beneath the first such row of this list (`beneath`), as the owner pictured it; one whose ticked row isn't in the list
 * (another kind's, or hidden by Find) stays where it is.
 */
function withBrought(profile: Profile, rows: PluginLive[]): { item: PluginLive; beneath: boolean }[][] {
  const ticked = (item: PluginLive) => profile.items.includes(item.id);
  const bringer = (item: PluginLive) => (comesWith(profile, item) ? rows.find(other => ticked(other) && claudeInstall(other) === claudeInstall(item)) : undefined);
  const under = new Map(rows.map(item => [item, bringer(item)]));
  return rows.flatMap(item => (under.get(item) ? [] : [[{ item, beneath: false }, ...rows.filter(other => under.get(other) === item).map(other => ({ item: other, beneath: true }))]]));
}

/**
 * A plugin's item's row: in All its box (with live state on hover), in Changes (`heading`, its group's) its kind mark instead; its
 * name and plugin (matrix.ts pluginTag), its cell (rowStateCell: what a switch does to it, or muted `Still loads in <Tool>` while switchable),
 * and set in beneath the row it comes on with (`beneath`: withBrought). Under its name each note with a press, a tool where its
 * plugin is off with that tool's own press (copyNote, turnOnControl); the notes without one, what comes on with it in Claude Code
 * (wholeNote; folded into `stillLine` on opened `comesWith` rows) and each other tool whose copy it can't turn or keeps on by shared name (copyNote), wait in its opened row (All's ›)
 * after its description and that its tools follow its plugin, or where it still loads; Changes has no ›, so it keeps them all there.
 */
function pluginRow(profile: Profile, item: PluginLive, plan: Plan, file: { mark?: HTMLElement; panel: HTMLElement | null; comps?: Map<string, HTMLElement> }, beneath = false, heading?: string, showKindWord = false, changed = false, told?: string): HTMLElement[] {
  const inChanges = heading !== undefined, included = profile.items.includes(item.id), description = pluginDescription(item);
  const cell = rowStateCell(profile, item, plan, heading, told), { stillChange, stillTitle } = cell;
  const hasOpener = !inChanges || !!stillChange, open = hasOpener && toolsOpen === toolsKey(profile, item.id);
  const holds = new Set(plan.plugs.find(turn => turn.id === item.id)?.held.map(each => each.tool)), off = plan.off;
  const inHeader = (copy: PluginCopy) => !!off && off.copy.tool === copy.tool && off.item.plugin === item.plugin && off.item.marketName === item.marketName;
  const way = (copy: PluginCopy) => (!holds.has(copy.tool) ? 'link' : inHeader(copy) ? 'header' : 'press');
  const pressed = (copy: PluginCopy) => copy.way === 'plugin-off' && way(copy) !== 'header';
  // A Still loads row's tag and cell, or its opened row's observed-load sentence, already say where a copy that stays keeps it on.
  const observed = stillLine(profile, item, included, plan);
  const copies = stillTitle || (!inChanges && observed) ? item.copies.filter(copy => copy.way !== 'stays') : item.copies;
  const notesOf = (list: PluginCopy[]) => list.flatMap(copy => copyNote(profile, item, copy, way(copy), changed) ?? []);
  const whole = stillChange ? null : wholeNote(profile, item, file.comps);
  // Contextual Still loads rows in Changes withhold off-plugin recovery links for copies that block no requested action.
  const changesCopies = cell.change?.context ? copies.filter(copy => copy.way !== 'plugin-off' || holds.has(copy.tool)) : copies;
  const atRest = inChanges ? [...whole ? [whole] : [], ...notesOf(changesCopies)] : notesOf(copies.filter(pressed));
  const behind = !inChanges && open ? [...whole && !(observed && comesWith(profile, item)) ? [whole] : [], ...notesOf(copies.filter(copy => !pressed(copy)))] : [];
  const kept = !included ? item.copies.map(copy => (copy.way === 'switch' ? copilotKeptOnBy(profile, item, copy) : undefined)).find(Boolean) : undefined;
  const except = kept ? `, except Copilot CLI (same name as ${kept.by === 'plugin' ? `${kept.plugin}’s` : 'yours'})`
    : comesWith(profile, item) ? ', except Claude Code, where it comes on with its plugin' : '';
  const act = changed ? 'applying it' : 'switching to it';
  const help = `${included ? `In ${profile.name}: ${act} turns ${item.name} on` : `Not in ${profile.name}: ${act} turns ${item.name} off`} in each tool that can switch it${except}. Click to ${included ? 'leave it out' : 'put it in'}. ${item.name} is ${pluginLiveState(item)} now.`;
  const row = h(`div.pf-row${included ? '.pf-included' : ''}${beneath ? '.pf-beneath' : ''}${open ? '.pf-open' : ''}${file.panel ? '.file-anchored' : ''}`, { role: 'row', 'data-item': item.id },
    h('span.pf-name', { role: 'cell' },
      inChanges ? kindMark(item.kind) : tick(profile, { id: `pf-${item.id}`, checked: included, label: `${item.name} (${kindWords[item.kind].one} from ${item.plugin}) in ${profile.name}`, help,
        itemsAfterClick: included ? profile.items.filter(entry => entry !== item.id) : [...profile.items, item.id],
        focusAfter: included ? () => foldFocusTarget(item) : undefined }),
      h('span.pf-main', {},
        nameTitle(item.name, description || item.name, file.mark, showKindWord ? kindWords[item.kind].one : undefined),
        pluginTag(item.plugin, `From the plugin ${item.plugin}, in the marketplace ${item.marketName}`), inChanges ? descLine(description) : null),
      atRest.length ? h('span.pf-notes', {}, atRest) : null),
    hasOpener ? h('span.pf-tail', { role: 'cell' }, stateCell(cell, plan, item, true), opener(profile, item, open)) : stateCell(cell, plan, item, false),
    file.panel);
  if (!open) return [row];
  if (inChanges) return [row, details(item, !!file.panel, stillDetailsLine(profile, item, included, plan, stillChange!))];
  return [row, details(item, !!file.panel, description, observed ?? `Its tools follow ${item.plugin}.`, behind.length ? h('span.pf-notes', {}, behind) : null)];
}

/**
 * What a switch or apply to the open profile would do, as the page shows it: whether it has an item so it can switch
 * (`canSwitch`: switchable), the plugins' items (`plugs`: pluginPlan), each listed
 * changing row once, in its group (`changes`: listedChanges), the items whose tools alone change, by id (`retools`: retools, for
 * changeHead), the plugins it turns whole in Claude Code (`whole`: wholeTurns), all of it in words (`said`: switchSaid, '' when it
 * changes nothing), the first and every off-plugin hold when it can change nothing (`off`, `offs`: heldWords), whether it is in
 * use (`isInUse`: inUse), and what it leaves out that still loads (`loading`: leftLoading, switchable All cells and opened rows).
 */
interface Plan { canSwitch: boolean; plugs: PluginTurn[]; changes: ReturnType<typeof listedChanges>; retools: Map<string, ExceptSwitched>; whole: InstalledPlugin[]; said: string; off?: ReturnType<typeof heldWords>['off']; offs: ReturnType<typeof heldWords>['offs']; isInUse: boolean; loading: Map<string, StillLoads> }
const planOf = (profile: Profile, all: LiveItem[], plugged: PluginLive[]): Plan => {
  const turns = switchPlan(profile, all), plugs = pluginPlan(profile, plugged), whole = wholeTurns(profile, plugged), retooled = retools(toolsChanged(turns));
  const changes = listedChanges(profile, all, plugged, turns, plugs, whole);
  const said = switchSaid(profile, all, plugged, turns, plugs, whole, changes);
  const held = said ? undefined : heldWords(plugs, plugged);
  return { canSwitch: switchable(profile, all, plugged), plugs, changes, retools: new Map(retooled.map(each => [each.id, each])), whole, said, off: held?.off, offs: held?.offs ?? [], isInUse: inUse([profile], all, plugged).length > 0,
    loading: changes.stillMap };
};

/** A head's jumps (`Jump to:`, the Library's words): to each kind shown and to Found where it shows (`found`), with how many. */
type Jump = { key: ItemKind | 'found'; label: string };
/** A press on a head's jump: to a kind's head (jumpTo), or Found opened (`found`), scrolled to and its toggle focused. */
function jumpToHead(key: Jump['key']) {
  if (key !== 'found') return jumpTo(`pf-section-${key}`, `pf-section-title-${key}`);
  foundOpen = true;
  rerender();
  jumpTo('pf-found', 'pf-found-toggle');
}

/**
 * A kind's rows under its head: a tick box for all of them, its title, how many are ticked and kindNote's (?), then the jumps to
 * the others shown (`jumps` less its own); rows sorted alphabetically by root display name while keeping brought children
 * contiguous and section ticks in input ID order (with Find in use, `list` and `plugged` are the rows shown).
 */
function tableSection(profile: Profile, kind: ItemKind, list: LiveItem[], plugged: PluginLive[], plan: Plan, forItem: (id: string) => ItemFileSlot, jumps: readonly Jump[], changed = false, told?: string) {
  if (!list.length && !plugged.length) return null;
  const ids = new Set([...list, ...plugged].map(item => item.id)), inside = [...ids].filter(id => profile.items.includes(id)).length, all = inside === ids.size;
  const title = kindWords[kind].title, others = jumps.filter(jump => jump.key !== kind);
  const tickAll = tick(profile, { id: `pf-all-${kind}`, checked: all, mixed: inside > 0, label: `${title}: all in ${profile.name}`, help: `${all ? 'Leave every one' : 'Put every one'}${find ? ' shown' : ''} ${all ? 'out of' : 'in'} ${profile.name}`,
    itemsAfterClick: all ? profile.items.filter(entry => !ids.has(entry)) : [...new Set([...profile.items, ...ids])] });
  const groups = [
    ...list.map(item => ({ name: item.name, rows: itemRow(profile, item, plan, forItem(item.id), undefined, false, changed, told) })),
    ...withBrought(profile, plugged).map(group => ({ name: group[0]!.item.name, rows: group.flatMap(({ item, beneath }) => pluginRow(profile, item, plan, forItem(item.id), beneath, undefined, false, changed, told)) })),
  ].sort((first, second) => first.name.toLowerCase().localeCompare(second.name.toLowerCase()));
  return [h('div.pf-section', { role: 'row', id: `pf-section-${kind}`, 'data-info-block': true },
    h('span.pf-section-label', { role: 'cell' }, tickAll, h('strong', { id: `pf-section-title-${kind}`, tabindex: '-1' }, title),
      h('span.pf-section-count', {}, `${inside} of ${ids.size} ticked`), kindNote(kind, plugged)),
    others.length ? h('span.pf-section-jump', { role: 'cell' }, h('span.section-jump-lead', {}, 'Jump to:'),
      others.map(jump => h('button.section-jump-link', { type: 'button', 'data-jump': jump.key, onclick: () => jumpToHead(jump.key) }, jump.label))) : null),
    ...groups.flatMap(group => group.rows)];
}

type ItemFileSlot = { mark?: HTMLElement; panel: HTMLElement | null; comps?: Map<string, HTMLElement> };

type TableView = { visible: (LiveItem | PluginLive)[]; byId: Map<string, LiveItem | PluginLive>; forItem: (id: string) => ItemFileSlot; jumps: readonly Jump[]; whole: readonly InstalledPlugin[]; told?: string };

const CLAUDE_WHOLE_RULE = 'Claude Code takes a plugin whole: it is on there while any of its items is ticked, and off while none is.';
/**
 * Changes' group of the plugins a switch turns whole in Claude Code (the Plan's `whole`), after Turns off: its head with the rule
 * behind (?), a row a plugin saying what turns with it. Not one of the item groups: the header's line has no link to it.
 */
function wholeGroup(profile: Profile, turns: readonly InstalledPlugin[]) {
  if (!turns.length) return [];
  const words = (install: InstalledPlugin, brought = takenWhole(profile, install).brought) => (install.off
    ? `Turns on${brought.length ? `, with ${andList(brought.map(part => part.name))} too` : ''}`
    : `Turns off, with its ${counted(install.items)} and everything else it brings there`);
  return [h('div.pf-section', { role: 'row', id: 'pf-change-whole', 'data-info-block': true },
    h('span.pf-section-label', { role: 'cell' }, h('strong', { id: 'pf-change-title-whole', tabindex: '-1' }, 'Whole plugins in Claude Code'),
      h('span.pf-section-count', {}, String(turns.length)), infoMark('profile-claude-info', 'Claude Code plugins', CLAUDE_WHOLE_RULE))),
  ...turns.map(install => h('div.pf-row', { role: 'row', 'data-whole': install.plugin },
    h('span.pf-name', { role: 'cell' }, h('span.kind-mark', { role: 'img', 'aria-label': 'plugin', title: 'plugin' }, icon('puzzle', 13)), h('span.pf-main', {}, h('span.pf-title', {}, h('span.pf-name-text', {}, install.plugin)))),
    h('span.pf-state.pf-state-moves', { role: 'cell' }, words(install))))];
}

/**
 * The items under their kinds (tableSection, each head with its jumps), or while Changes is open under its groups (CHANGE_GROUPS,
 * each headed by changeHead over the rows it shows, `#pf-change-<group>` with its title `#pf-change-title-<group>` that the
 * header's links focus, counting those that change as it says, those held as "No change" after them; Claude Code's whole plugins
 * after Turns off (wholeGroup); the tools-only group a fold, closed but for its own toggle, its link and a matching Find:
 * retoolsOpen), each with what a switch or apply does to it.
 */
function table(profile: Profile, list: LiveItem[], plugged: PluginLive[], plan: Plan, { visible, byId, forItem, jumps, whole, told }: TableView, pinned?: Pin, changed = false) {
  if (!pinned) {
    return h('div.pf-table', { role: 'table', 'aria-label': `What ${profile.name} has on` },
      ALL_KINDS.flatMap(kind => tableSection(profile, kind, list.filter(item => item.kind === kind), plugged.filter(item => item.kind === kind), plan, forItem, jumps, changed, told) ?? []));
  }
  const dupNames = new Set(visible.map(item => item.name).filter((name, at, names) => names.indexOf(name) !== at));
  const render = (item: LiveItem | PluginLive, heading: string, dup = dupNames.has(item.name)) =>
    ('copies' in item ? pluginRow(profile, item, plan, forItem(item.id), false, heading, dup, changed) : itemRow(profile, item, plan, forItem(item.id), heading, dup, changed));
  const byRetoolOrder = (first: LiveItem | PluginLive, second: LiveItem | PluginLive) =>
    ALL_KINDS.indexOf(first.kind) - ALL_KINDS.indexOf(second.kind)
    || first.name.toLowerCase().localeCompare(second.name.toLowerCase())
    || first.id.localeCompare(second.id);
  const group = (key: ChangeGroup) => {
    const listed = pinned[key].flatMap(id => (byId.has(id) ? [byId.get(id)!] : [])), changing = listed.filter(item => plan.changes.byId.has(item.id));
    const stale = listed.filter(item => !changing.includes(item));
    const shown = key === 'retooled' ? [...changing.sort(byRetoolOrder), ...stale.sort(byRetoolOrder)] : [...changing, ...stale];
    if (!shown.length) return [];
    const heading = changeHead(key, shown.map(item => item.id), plan.retools), count = changing.length;
    // Where every Still loads row shown still loads (none held as No change) in one place with the same off tools, the rows are blank
    // and its head says it once, with where they go off where they share that too (sharedOffIn).
    const stills = key === 'still' && changing.length === shown.length ? shown.map(item => plan.changes.stillMap.get(item.id)!) : undefined;
    const sameOff = !!stills && stills.every(each => each.offIn === stills[0]?.offIn);
    const cells = sameOff ? new Set(shown.map(item => rowStateCell(profile, item, plan, heading).said)) : undefined;
    const cell = cells?.size === 1 ? [...cells][0]! : '';
    const place = cell && (sharedOffIn(stills!) || cell);
    const fold = key === 'retooled', open = !fold || retoolsOpen || !!find;
    const title = fold
      ? h('button.pf-change-fold', { type: 'button', id: 'pf-change-title-retooled', 'aria-expanded': String(open), 'aria-controls': open ? 'pf-change-rows-retooled' : undefined,
        onclick: () => { retoolsOpen = !open; rerender(); } }, icon(open ? 'chevron-down' : 'chevron-right', 12), heading)
      : h('strong', { id: `pf-change-title-${key}`, tabindex: '-1' }, heading);
    const head = h('div.pf-section', { role: 'row', id: `pf-change-${key}` },
      h('span.pf-section-label', { role: 'cell' }, title, h('span.pf-section-count', {}, String(count)), place ? h('span.pf-section-place', {}, `· ${place}`) : null));
    const rows = !open ? [] : shown.flatMap(item => render(item, cell ? `${heading} ${cell}` : heading));
    return [head, ...(fold && open ? [h('div.pf-change-rows', { role: 'rowgroup', id: 'pf-change-rows-retooled' }, rows)] : rows)];
  };
  return h('div.pf-table.pf-changes', { role: 'table', 'aria-label': `What ${profile.name} changes` },
    ...CHANGE_GROUPS.flatMap(key => [...(key === 'retooled' ? wholeGroup(profile, whole) : []), ...group(key)]));
}

type ToolsMode = 'apply' | 'in-use' | 'other';
/** The Tools (?) card's words: ticks save to the profile at once, and when the tools change. */
const toolsCard = (profile: Profile, mode: ToolsMode) => {
  const when = mode === 'apply' ? '; your tools change when you press Apply to my tools' : mode === 'other' ? '; your tools change when you switch to it' : ' and leave your tools as they are';
  const verb = mode === 'other' ? 'Switching' : 'Applying';
  return `Ticks save to ${profile.name} at once${when}. ${verb} keeps Central Knot’s own copies out of unticked managed tools; plugins keep their own switch settings there.`;
};
/**
 * All's first row: the tools the profile applies to, one box a managed tool (profileplan.ts toolsOf), saving at once (toolsEdit:
 * an item left with no tool leaves the profile, its keep-outs kept), with how and when behind its (?) (toolsCard). Only All shows
 * it, so no Changes list is open while it is edited.
 */
function toolsRow(profile: Profile, mode: ToolsMode, changed = false) {
  const tools = managed(), ticked = toolsOf(profile, tools);
  const act = changed ? `Applying ${profile.name}` : `Switching to ${profile.name}`;
  return h('div.pf-tools', { id: 'pf-tools-row', role: 'group', 'aria-label': `Tools for ${profile.name}`, 'data-info-block': true },
    h('span.pf-tools-label', {}, 'Tools', infoMark('profile-tools-info', 'Tools for this profile', toolsCard(profile, mode))),
    tools.length ? tools.map(tool => {
      const on = ticked.includes(tool), name = toolNames[tool];
      const help = on ? `${act} puts your items in ${name}, unless an item’s own Tools leave it out. Click to leave ${name} out.`
        : `${act} keeps your items out of ${name}. Click to put ${name} in.`;
      return checkbox({ id: `pf-tool-${tool}`, checked: on, name: `${name} in ${profile.name}`, help, disabled: !canEditProfiles(),
        onchange: () => {
          const edit = toolsEdit(profile, items(), tool, !on);
          if (edit.items) closeDroppedTools(profile, edit.items);
          void saveProfileDef({ id: profile.id, ...edit });
        } }, brandMark(tool, 14), name);
    }) : h('span.tone-muted', {}, 'No managed tools yet.'));
}

/** Why Add is refused for a `!canAdd` found item: `entry.facts.unseen` in tool order, excluding whole-folder `unread` lines of tools holding no copy. */
function foundCantReasons(entry: FoundEntry, view: HomeView[PageKind]): string | string[] {
  const unseen = entry.facts.unseen ?? {};
  const loadHolders = new Set(Object.values(entry.facts.loads ?? {}).flatMap(load => (load?.in ? [load.in] : [])));
  const ownsCopy = (tool: HarnessId) => !!entry.facts.copies[tool] || !!entry.facts.namedIn?.includes(tool) || loadHolders.has(tool);
  const fromFolderOnly = (tool: HarnessId, line: string) =>
    !ownsCopy(tool) && (view.unread ?? []).includes(tool) && (!view.unreadReasons?.[tool] || line === view.unreadReasons[tool]);
  const order: HarnessId[] = [...view.tools, ...(Object.keys(unseen) as HarnessId[]).filter(tool => !view.tools.includes(tool))];
  const list = [...new Set(order.flatMap(tool => {
    const line = unseen[tool]?.trim();
    return line && !fromFolderOnly(tool, line) ? [line] : [];
  }))];
  return list.length > 1 ? list : list[0] ?? 'Its copy in your tools couldn’t be read, so it can’t be added yet.';
}

/** Whether an added item is currently in Central Knot (`undefined` if not) and matches Profiles' Find (`boolean`). */
function addedRowShown(page: PageKind, key: string): boolean | undefined {
  const lib = inLibrary(state.home![page].library[key]);
  return !lib ? undefined : !find || matches(`${lib.name} ${state.home![page].items.find(row => row.key === key)?.description ?? ''}`);
}

/** Syncs a pinned Changes view and drops it when the profile can't switch or no pinned row, change or plugin turned whole remains (shared by profileDetail and foundHooks). */
function pinActive(pin: Pin, all: LiveItem[], visiblePlugins: PluginLive[], plan: Plan, changed: boolean) {
  if (!plan.canSwitch) return undefined;
  const synced = syncPin(pin, plan.changes, changed), ids = new Set(CHANGE_GROUPS.flatMap(key => synced[key]));
  return all.some(item => ids.has(item.id)) || visiblePlugins.some(item => ids.has(item.id)) || listedChangeCount(plan.changes) > 0 || plan.whole.length > 0 ? { synced, ids } : undefined;
}

/** Scoped `focus` hook shared by Profiles' direct `Add`, inline `Use this copy`, and their `Undo`; leaves Changes for All when the added item's row shows (its box is All's), and reopens `#pf-found` when Undo returns the item to Found. */
function foundHooks(page: PageKind, kind: ItemKind, key: string, scope: VisitScope): Pick<Click, 'focus'> {
  return {
    focus: () => {
      if (!sameScope(scope)) return '';
      const profile = openProfile()!, pin = profileState.changes, all = items(), plugged = plugins(), visiblePlugins = listedPlugins(profile, plugged, all);
      const changed = profile.id === now().changed?.id;
      const plan = planOf(profile, all, plugged);
      const pinnedIdsNow = pin && pin.home === scope.home && pin.profileId === scope.profileId
        ? pinActive(pin, all, visiblePlugins, plan, changed)?.ids : undefined;
      const left = foundMatches(leftOutItems(state.home!));
      const showFoundNow = !pinnedIdsNow || !!find;
      const fallback = () => (showFoundNow && left.length ? 'pf-found-toggle' : find ? 'profile-find-clear' : pinnedIdsNow ? 'profile-all-items' : 'profile-find');
      const shown = addedRowShown(page, key), id = itemId(kind, key);
      if (shown !== undefined) {
        // Its box is All's (Changes only shows): an Add made while Changes is open lands in All, on its box.
        if (shown && pinnedIdsNow) profileState.changes = undefined;
        return shown ? `pf-${id}` : fallback();
      }
      if (!left.some(entry => entry.page === page && entry.facts.key === key)) return fallback();
      const leaveChanges = !!pinnedIdsNow && !find;
      if (leaveChanges) profileState.changes = undefined;
      const activePinnedIds = leaveChanges ? undefined : pinnedIdsNow;
      const inViewNow = (list: { id: string }[]) => (activePinnedIds ? list.filter(item => activePinnedIds.has(item.id)).length : list.length);
      const folded = foldedByOwner(profile, all, plugged);
      const shownNow = inViewNow(all.filter(item => matchItem(item, folded.get(item.id)))) + inViewNow(visiblePlugins.filter(matchPlugin))
        + (activePinnedIds ? plan.whole.filter(install => matches(install.plugin)).length : 0);
      if (!(foundOpen ?? (!!find && shownNow === 0))) foundOpen = true;
      const nowRow = rowByKey(page, key);
      return !nowRow || !canAdd(nowRow) ? 'pf-found-toggle' : asksWhichCopy(nowRow) ? `pf-found-choose-${page}-${key}` : `pf-found-add-${page}-${key}`;
    },
  };
}

/** Adds a found item in place via Library's `turnOnRow` + `applyClick` (skipping Library's clickList so Profiles stays busy-gated on one item at a time), pinning the open profile so Add never switches away from a default-opened profile. */
async function addFound(page: PageKind, kind: ItemKind, key: string, scope: VisitScope) {
  profileState.open = scope.profileId;
  const base = turnOnRow(page, key, false);
  if (!base) {
    tell({ page: 'profiles', band: true, warn: true, text: 'It is no longer found in your tools. Nothing changed.' }, '', { checkProfile: false });
    rerender();
    return;
  }
  await applyClick({ ...base, ...foundHooks(page, kind, key, scope) });
}

/** Updates Find on Profiles, clearing closed/empty fold overrides. */
function setFind(text: string) {
  find = text;
  if (!find || foundOpen === false) foundOpen = undefined;
  rerender();
}

const ALL_KINDS: readonly ItemKind[] = ['skill', 'mcp', 'agent'];
/**
 * Scrolls #profile-scroll to a section's normal-flow top even while its head is stuck, then focuses its title: a kind's in All
 * (`pf-section-<kind>`), a group's in Changes (`pf-change-<group>`), or Found (`pf-found`, last in All).
 */
function jumpTo(sectionId: string, titleId: string) {
  const section = document.getElementById(sectionId), scroller = profilesScroller();
  if (!section || !scroller) return;
  const prev = section.style.position;
  section.style.position = 'static';
  const delta = section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  section.style.position = prev ?? '';
  scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
  document.getElementById(titleId)?.focus({ preventScroll: true });
}
/**
 * A count link's press (the header's `#profile-count-<group>`): Changes at that group, opened from All as its segment opens it, the
 * tools-only fold opened, and Find cleared where it shows no row the link counts (a row held as "No change" is not one); then jumpTo it.
 */
function jumpToGroup(profile: Profile, plan: Plan, changed: boolean, key: ChangeGroup) {
  if (!profileState.changes) { profileState.open = profile.id; profileState.changes = pinChanges(profile, plan.changes, changed); }
  if (key === 'retooled') retoolsOpen = true;
  rerender();
  const counted = new Set(plan.changes[key].map(change => change.id));
  if (find && ![...document.querySelectorAll<HTMLElement>('.pf-changes .pf-row[data-item]')].some(row => counted.has(row.dataset.item!))) setFind('');
  jumpTo(`pf-change-${key}`, `pf-change-title-${key}`);
}
/** In use, Row C's `Still loads N` press: leaves a pinned Changes view for All, clears Find where it hides every still-loading row, scrolls the first one in DOM order below its stuck head, and focuses its box (or its › disclosure when disabled). */
function jumpToStill(plan: Plan) {
  if (profileState.changes) { profileState.changes = undefined; rerender(); }
  const first = () => [...profilesScroller()?.querySelectorAll<HTMLElement>('.pf-row[data-item]') ?? []].find(row => plan.loading.has(row.dataset.item!));
  let row = first();
  if (!row && find) { setFind(''); row = first(); }
  if (!row) return;
  const id = row.dataset.item!, scroller = profilesScroller(), box = document.getElementById(`pf-${id}`) as HTMLInputElement | null;
  if (scroller) {
    const over = headOver(row)?.offsetHeight ?? 0;
    const delta = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - over;
    scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
  }
  ((box && !box.disabled ? box : null) ?? document.getElementById(`pf-tools-${id}`) ?? row).focus({ preventScroll: true });
}

/** Find on the list's line (Row C): its box, its clear button and Escape, and while it has text how many rows it shows. */
function findBox(shown: number, total: number, changes = false) {
  const input = findInput({ id: 'profile-find', label: 'Find a skill, MCP server or agent', value: find, onInput: setFind,
    onKeydown: event => { if (event.key === 'Escape' && find && !chooserOpen()) { event.preventDefault(); setFind(''); } } });
  return [h('label.find', {}, icon('search', 16, 'find-glyph'), input,
    find ? button({ variant: 'ghost', size: 'micro', icon: 'x', name: 'Clear', id: 'profile-find-clear', onclick: () => { setFind(''); document.getElementById('profile-find')?.focus(); } }) : null),
  find ? h('span.result-count', {}, `${shown} of ${total}${changes ? ' in Changes' : ''}`) : null];
}

const matches = (text: string) => !find || text.toLowerCase().includes(find.toLowerCase());

/** Whether a mouse button or finger is down right now (afterClick waits for its click). */
let pointerDown = false;
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
document.addEventListener('pointerup', () => { setTimeout(() => { pointerDown = false; }); }, true);
/**
 * Runs `work` once the click that took focus away has landed (a redraw on mouse-down would swallow that click), or at once when
 * focus left some other way (Tab).
 */
function afterClick(work: () => void) {
  if (!pointerDown) { setTimeout(work); return; }
  let done = false;
  const run = () => { if (!done) { done = true; setTimeout(work); } };
  document.addEventListener('click', run, { once: true });
  // A press that ends without a click (a drag): run when the pointer comes up.
  document.addEventListener('pointerup', () => setTimeout(run, 50), { once: true });
}

/**
 * The profile's name field while it is renamed. Enter saves, Escape cancels, and leaving the field saves once whatever was
 * clicked has had its click; each happens once (a field the redraw removes may still report leaving). The text typed is kept in
 * `profileState.draft`, so a redraw meanwhile (a background refresh) keeps it.
 */
function renameField(profile: Profile) {
  // Keyboard focus goes on with the task: to the setup step of an empty profile, else to More. After a click it stays put.
  const next = () => (document.getElementById('profile-from-now') ?? document.getElementById('profile-more'))?.focus();
  let done = false;
  const finish = (save: boolean, input: HTMLInputElement, then: () => void) => {
    if (done) return;
    done = true;
    profileState.renaming = undefined;
    profileState.draft = undefined;
    const saving = save ? saveRename(profile, input.value) : null;
    if (saving) void saving.then(then); else { rerender(); then(); }
  };
  return h('input.profile-name-input', { id: 'profile-name', type: 'text', value: profileState.draft ?? profile.name, maxlength: '40', 'aria-label': 'Profile name', spellcheck: 'false',
    oninput: (event: Event) => { profileState.draft = (event.target as HTMLInputElement).value; },
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); finish(event.key === 'Enter', event.target as HTMLInputElement, next); } },
    onblur: (event: Event) => { const input = event.target as HTMLInputElement; if (input.isConnected) afterClick(() => finish(true, input, () => undefined)); } });
}

/** Shown on an older profile until chosen: plugin rows stay hidden and untouched until the person opts in. */
function choosePluginsBand(profile: Profile, changed = false) {
  return h('div.band.band-help', { role: 'note', id: 'profile-plugins-note' }, icon('info', 14, 'tone-muted'),
    h('span.band-text', {}, `This profile leaves plugin items as they are, so they aren’t listed. Choosing them is for good: they are listed unticked, and from the next ${changed ? 'apply' : 'switch'} the ones left unticked turn off wherever they can be switched.`),
    button({ variant: 'outline', size: 'small', label: 'Choose plugin items for this profile', id: 'profile-choose-plugins', disabled: !canEditProfiles(),
      attrs: { title: `Lists plugin items for ${profile.name}, none ticked. This can’t be taken back. Only the profile changes now; tools change on ${changed ? 'Apply' : 'Switch'}.` },
      onclick: () => void saveProfileDef({ id: profile.id, switchesPluginItems: true }, `${profile.name} now switches plugin items for good. Tick the ones you want on before ${changed ? 'applying' : 'switching'}.`, true) }));
}

const cancelDelete = () => { profileState.confirmDelete = undefined; rerender(); document.getElementById('profile-more')?.focus(); };
/** Closes `#profile-actions-menu` and optionally restores focus to `#profile-more`. */
function closeActions(focusTrigger = false) {
  actionsScope = undefined;
  rerender();
  if (focusTrigger) document.getElementById('profile-more')?.focus();
}
/** Delete's confirmation: deleting a profile changes nothing in Central Knot or the tools, and Undo makes it again. */
function deleteActions(profile: Profile) {
  const cancel = button({ variant: 'ghost', size: 'small', label: 'Cancel', id: 'profile-delete-cancel', onclick: cancelDelete });
  return [h('span.profile-confirm', {}, `Delete ${profile.name}? No item changes.`), danger(button({ variant: 'outline', size: 'small', label: 'Delete', id: 'profile-delete-confirm', onclick: () => void deleteProfileDef(profile.id) })), cancel];
}

/**
 * The header's main button — Apply to my tools for a `changed` profile, else Switch to the profile: none while it is in use
 * (nothing differs), while it is not offered (profileplan.ts switchable: nothing in it), or while the name is edited; where a
 * switch or apply could turn nothing because a plugin is off in a tool, the way past the first such plugin and tool its line names (Plan `off`, decided as `way`) instead.
 */
function switchButton(profile: Profile, plan: Plan, all: LiveItem[], plugged: PluginLive[], changed: boolean, way?: ReturnType<typeof wayPast>): HTMLElement | null {
  if (profileState.renaming === profile.id) return null;
  if (plan.off && way) return turnOnControl(plan.off.item, plan.off.copy, 'header', way);
  const offer = switchOffer(profile, all, plugged, canEditProfiles(), plan.said);
  if (!offer.offered) return null;
  const label = changed ? 'Apply to my tools' : switchLabel(profile.name);
  const title = whyReadOnly(state.home!) ?? (changed ? 'Applies what Changes lists. One step in History.'
    : `Use ${profile.name}: ${plan.said}.${profile.switchesPluginItems ? '' : ` ${pluginStayNote(plan.plugs, plugged)}`} One step in History, with Undo.`);
  return button({ variant: 'primary', size: 'small', label, id: 'profile-switch', disabled: !offer.enabled, attrs: { title }, onclick: () => void switchToProfile(profile.id, changed) });
}

/** Compact More actions popup holding Rename and Delete…, reusing status-menu styling and arrow-key navigation with one Tab stop. */
function profileMoreMenu(profile: Profile, scope: VisitScope) {
  const open = scopeMatches(actionsScope, scope) && canEditProfiles();
  const menu = !open ? null : h('div.pf-menu.pf-more-menu', {
    id: 'profile-actions-menu', role: 'menu', 'aria-label': 'Profile actions',
    onkeydown: (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeActions(true); return; }
      if (event.key === 'Tab') { setTimeout(() => { if (actionsScope && !document.activeElement?.closest('#profile-actions-menu')) { actionsScope = undefined; rerender(); } }); return; }
      stepMenuChoices(event, event.currentTarget as HTMLElement);
    },
  },
    h('button.pf-menu-item', { type: 'button', role: 'menuitem', id: 'profile-rename', tabindex: '-1',
      onclick: () => { actionsScope = undefined; profileState.renaming = profile.id; rerender(); focusName(); } }, 'Rename'),
    h('button.pf-menu-item', { type: 'button', role: 'menuitem', id: 'profile-delete', tabindex: '-1',
      onclick: () => { actionsScope = undefined; profileState.confirmDelete = profile.id; rerender(); document.getElementById('profile-delete-confirm')?.focus(); } }, 'Delete…'));
  return h('span.pf-more-wrap', {},
    h('button.btn.outline.small.pf-more-btn', {
      type: 'button', id: 'profile-more', 'aria-haspopup': 'menu', 'aria-expanded': String(open),
      'aria-controls': open ? 'profile-actions-menu' : undefined, 'aria-label': `More actions for ${profile.name}`,
      title: `Rename or delete ${profile.name}`, disabled: !canEditProfiles(),
      onclick: () => { if (open) closeActions(true); else { actionsScope = scope; rerender(); document.getElementById('profile-rename')?.focus(); } },
    }, 'More', icon('chevron-down', 12)),
    menu);
}

/** The header's actions: Delete's confirmation while it is asked, a hint while renaming, else Switch/Apply and More (Rename, Delete…). */
function headerActions(profile: Profile, primary: HTMLElement | null, scope: VisitScope): (Node | null)[] {
  if (profileState.confirmDelete === profile.id) return deleteActions(profile);
  if (profileState.renaming === profile.id) return [h('span.profile-confirm.tone-muted', {}, 'Enter to save · Esc to cancel')];
  return [primary, profileMoreMenu(profile, scope)];
}

/** After the title of the `changed` profile while none is in use: ` · changed` and its (?) saying what that means (words.ts changedCard). */
function changedWord(profile: Profile, canSwitchBack: boolean, inferred: boolean) {
  const mark = infoMark('profile-changed-title-info', `${profile.name} · changed`, changedCard(profile.name, canSwitchBack, inferred));
  // The title's own hover names the profile; over the (?) its card says the rest.
  mark.setAttribute('title', '');
  return [h('span.profile-changed-word', {}, CHANGED), mark];
}

type FoundRowEntry = FoundEntry & { row: ReturnType<typeof rowByKey> };
/**
 * The Found-items fold (`#pf-found`), the list's last section: "Found, not added N" (leftOutWords), with what Add does and what a
 * switch to the profile (`act`: "Switching to <name>", or "Applying <name>") does with them behind its (?) while one can be added
 * here; open, its rows, file panels and inline copy question.
 */
function foundFold(entries: readonly FoundRowEntry[], allCount: number, isOpen: boolean, scope: VisitScope, act: string,
  files: { marks: readonly (FileMark | undefined)[]; chosen?: FoundRowEntry; question: ReturnType<typeof libraryCopyQuestion>; panel: ReturnType<typeof placePanel> }): HTMLElement | null {
  if (!entries.length) return null;
  const addableEntries = entries.filter(entry => !!entry.row && canAdd(entry.row));
  const enabledCount = addableEntries.filter(entry => !(acting() ?? whyKindReadOnly(state.home!, entry.page))).length;
  const readOnly = addableEntries.length > 0 && enabledCount === 0;
  const canWriteAny = addableEntries.some(entry => !whyKindReadOnly(state.home!, entry.page));
  const words = leftOutWords(entries, { find: find || undefined, total: allCount, addable: enabledCount, open: isOpen, readOnly })!;
  const mark = canWriteAny ? infoMark('pf-found-info', 'found items', `Add turns an item on at once in every managed tool that can take it. ${act} turns off items it leaves unticked.`) : null;
  const rows = !isOpen ? [] : entries.flatMap((entry, at) => {
    const { row } = entry, tools = state.home![entry.page].tools, item = state.home![entry.page].library[entry.facts.key];
    const rid = `${entry.page}-${entry.facts.key}`, idKey = `${entry.page}:${entry.facts.key}`, mark = files.marks[at];
    const panel = files.panel && mark && files.panel.mark === mark ? files.panel.panel : null, addable = !!row && canAdd(row);
    const off = acting() ?? whyKindReadOnly(state.home!, entry.page), drawn = entry === files.chosen && !!files.question;
    const act = !addable
      ? infoMark(`pf-found-why-${rid}`, entry.facts.name, foundCantReasons(entry, state.home![entry.page]), { face: ['Can’t be added', icon('circle-question-mark', 14)], look: 'pf-found-cant' })
      : asksWhichCopy(row!)
        ? foundAddButton(row!, item, tools, { id: `pf-found-choose-${rid}`, question: drawn ? 'open' : 'closed', disabled: !!off, whyDisabled: off,
          expanded: drawn, controls: drawn ? `pf-found-compare-${rid}` : undefined,
          onClick: () => { profileState.open = scope.profileId; choosingFound = drawn ? undefined : idKey; rerender(); } })
        : foundAddButton(row!, item, tools, { id: `pf-found-add-${rid}`, disabled: !!off, whyDisabled: off, onClick: () => void addFound(entry.page, entry.kind, entry.facts.key, scope) });
    const rowEl = h(`div.pf-found-row${panel ? '.file-anchored' : ''}`, { 'data-found': idKey, ...(!addable ? { 'data-info-block': true } : {}) },
      h('span.pf-found-main', {}, nameTitle(entry.facts.name, entry.facts.description || entry.facts.name, mark?.mark),
        h('span.pf-found-kind', {}, kindWords[entry.kind].one), descLine(entry.facts.description)),
      h('span.pf-found-act', {}, act), panel);
    return drawn ? [rowEl, h('div.pf-found-compare', { id: `pf-found-compare-${rid}`, role: 'region', 'aria-label': `Choose copy for ${entry.facts.name}` }, files.question!.block)] : [rowEl];
  });
  const el = fold({ id: 'pf-found', toggleId: 'pf-found-toggle', label: words.line, title: words.title, open: isOpen, bodyClass: 'pf-found-list',
    onToggle: open => { foundOpen = open; if (!open) choosingFound = undefined; rerender(); } }, ...rows);
  el.className = `${el.className} pf-found-fold`;
  el.querySelector('.pf-found-list')?.setAttribute('id', 'pf-found-list');
  // The (?) sits on the fold's line beside its toggle (a mark can't sit inside it: dom.ts infoMark).
  return h('div.pf-found-section', { 'data-info-block': true }, el, mark);
}

/**
 * The header's line for a switch that lists rows: each group's head and count (profileplan.ts changeGroups), a link that goes to
 * it in Changes (jumpToGroup), Still loads and the tools-only group saying on hover what they mean (Still loads, where they go off
 * and still load where all share that: sharedOffIn; the tools they leave, and that they stay on in others where each does); the
 * `(?)` (`mark`) kept with the last.
 */
function countLinks(profile: Profile, plan: Plan, changed: boolean, groups: ReturnType<typeof changeGroups>, mark: HTMLElement | null, action?: string) {
  const verb = changed ? 'Applying' : 'Switching', offIn = sharedOffIn(plan.changes.still.map(change => plan.changes.stillMap.get(change.id)!));
  const hasContext = plan.changes.still.some(change => change.context), hasActed = plan.changes.still.some(change => !change.context);
  const live = new Map(items().map(item => [item.id, item]));
  const staysOn = plan.changes.retooled.every(({ id }) => !!live.get(id)?.managed?.some(tool => !plan.retools.get(id)!.nowExcept.includes(tool)));
  const hover = (key: ChangeGroup, head: string, count: number) => {
    const one = count === 1, these = one ? 'this one' : `these ${count}`;
    if (key === 'still') {
      if (offIn) return `${verb} turns ${one ? 'this one' : 'these'} ${offIn}.`;
      if (hasContext) return hasActed
        ? `Left out of ${profile.name}, but still load after ${verb.toLowerCase()}; open a row to see which tools turn it off.`
        : `Left out of ${profile.name}, but still ${one ? 'loads' : 'load'} after ${verb.toLowerCase()}.`;
      return one ? `${verb} turns this one off where Central Knot writes it; it still loads in the tools named beside it.`
        : `${verb} turns these off where Central Knot writes them; each still loads in the tools named beside it.`;
    }
    if (key !== 'retooled') return undefined;
    return head === 'Changes tools' ? `${verb} changes the tools ${these} ${one ? 'is' : 'are'} in; ${one ? 'its row says' : 'each row says'} where.`
      : `${verb} takes ${these} ${head.charAt(0).toLowerCase()}${head.slice(1)}${staysOn ? `; ${one ? 'it stays' : 'they stay'} on in your other tools` : ''}.`;
  };
  const links = groups.map(({ key, head, count }) => h('button.section-jump-link', { type: 'button', id: `profile-count-${key}`, title: hover(key, head, count),
    onclick: () => jumpToGroup(profile, plan, changed, key) }, `${head} ${count}`));
  const last = links.pop()!;
  return h('p.pf-count-links', { id: 'profile-preview', role: 'group', 'aria-label': `What ${changed ? 'applying' : 'switching'} changes` },
    action ? h('span.pf-preview-action', {}, action) : null, ...links, mark ? h('span.pf-mark-keep', {}, last, mark) : last);
}

/**
 * The open profile: its header in two rows (Row A: its name with ` · changed` or `✓ In use`, the primary act and More; Row C: the
 * Changes / All segments where Changes is offered, the preview line or count links with `(?)` only for what they don't say, and
 * Find), the setup step when empty, an older profile's opt-in, and #profile-scroll: in All the profile's Tools (toolsRow), the
 * kinds and Found last; in Changes its groups.
 */
function profileDetail(profile: Profile) {
  const all = items(), plugged = plugins(), visiblePlugins = listedPlugins(profile, plugged, all);
  if (profileState.changes && (profileState.changes.profileId !== profile.id || profileState.changes.home !== state.home!.home)) profileState.changes = undefined;
  if (profileState.fromMenu && profileState.fromMenu !== profile.id) profileState.fromMenu = undefined;
  // The profile in use whose tools or ticks now differ is titled as every place names it: `Everyday · changed`.
  const named = now(), changed = profile.id === named.changed?.id;
  const basePlan = planOf(profile, all, plugged);
  const picked = pickWayPast(basePlan.offs, basePlan.off, changed), plan = picked ? { ...basePlan, off: { item: picked.item, copy: picked.copy, count: picked.count } } : basePlan;
  const folded = foldedByOwner(profile, all, plugged);
  const way = picked?.way, primary = switchButton(profile, plan, all, plugged, changed, way), shown = all.filter(item => matchItem(item, folded.get(item.id)));
  const pluggedShown = visiblePlugins.filter(matchPlugin);
  const activePin = profileState.changes ? pinActive(profileState.changes, all, visiblePlugins, plan, changed) : undefined;
  const pinned = profileState.changes = activePin?.synced, pinnedIds = activePin?.ids;
  const inView = (list: { id: string }[]) => (pinnedIds ? list.filter(item => pinnedIds.has(item.id)).length : list.length);
  const wholeAll = pinned ? plan.whole : [], wholeShown = pinned ? plan.whole.filter(install => matches(install.plugin)) : [];
  const totalCount = inView(all) + inView(visiblePlugins) + wholeAll.length;
  const shownCount = inView(shown) + inView(pluggedShown) + wholeShown.length;
  const allCount = all.length + visiblePlugins.length;
  const title = profileState.renaming === profile.id ? renameField(profile)
    : h('h2', { title: profile.name }, h('span.profile-title-name', {}, profile.name), changed ? changedWord(profile, !!named.canSwitchBack, !!named.inferred) : null);
  // The plugins a switch turns whole in Claude Code are Changes' group; from All, the preview's (?) says so with their rule.
  const preview = switchPreview(profile, all, plugged, changed ? 'Applying' : 'Switching');
  const tip = way?.title ?? ([preview.tip, plan.canSwitch && !!plan.said && plan.whole.length ? CLAUDE_WHOLE_RULE : ''].filter(Boolean).join(' ') || undefined);
  const previewText = way?.why ? `${changed ? 'Can’t apply' : 'Can’t switch'} · ${way.why}` : preview.line;
  const previewMark = tip ? infoMark('profile-preview-info', changed ? 'Apply preview' : 'Switch preview', tip) : null;
  const previewCard = previewMark?.querySelector<HTMLElement>('.info-card') ?? null;
  if (previewMark && previewCard) previewMark.replaceChildren(previewMark.querySelector('.info-mark')!);
  const counts = !way?.why && !plan.isInUse && !!plan.said && plan.canSwitch ? changeGroups(plan.changes) : [];
  const previewSplit = previewMark ? previewText.match(/^(.*?)(\S+)$/s) : null;
  const previewNode = counts.length ? countLinks(profile, plan, changed, counts, previewMark, preview.action)
    : plan.isInUse && previewText && plan.loading.size ? h('p', { id: 'profile-preview' },
      h('span.pf-mark-keep', {}, h('button.section-jump-link', { type: 'button', id: 'profile-count-still', title: 'Jump to the first item that still loads', onclick: () => jumpToStill(plan) }, previewText), previewMark))
    : previewText || previewMark ? h('p', { id: 'profile-preview' }, ...(previewSplit ? [previewSplit[1]!, h('span.pf-mark-keep', {}, previewSplit[2]!, previewMark)] : [previewText, previewMark])) : null;
  const showChanges = !!pinned || offersChanges(profile, plan, all, plugged);
  const applyVerb = changed || plan.isInUse;
  const toolsMode: ToolsMode = changed && !(plan.off && way) && switchOffer(profile, all, plugged, canEditProfiles(), plan.said).enabled ? 'apply'
    : applyVerb ? 'in-use' : 'other';
  const allFound = leftOutItems(state.home!);
  // Changes has no count of its own: the header's links count each group. The Library's segments (matrix.ts kindSwitch).
  const segment = (id: string, on: boolean, show: () => void, label: string, count?: number, title?: string) => h(`button.kind-seg${on ? '.kind-seg-on' : ''}`,
    { type: 'button', id, 'aria-pressed': String(on), title, onclick: () => { if (!on) { profileState.open = profile.id; show(); rerender(); } } },
    h('span.kind-seg-label', {}, label), count === undefined ? null : h('span.kind-seg-count', {}, String(count)));
  const viewToggle = showChanges ? h('div.kind-switch', { role: 'group', 'aria-label': 'Rows shown' },
    segment('profile-changes', !!pinned, () => { profileState.changes = pinChanges(profile, plan.changes, changed); }, 'Changes'),
    segment('profile-all-items', !pinned, () => { profileState.changes = undefined; }, 'All', allCount,
      allItemsTipWords(all.length, visiblePlugins.length, !profile.switchesPluginItems && plugged.length > 0, allFound.length))) : null;
  const scope: VisitScope = { home: state.home!.home, visit: state.visit, profileId: profile.id };
  if (!scopeMatches(foundScope, scope)) { foundScope = scope; foundOpen = undefined; choosingFound = undefined; retoolsOpen = false; }
  if (actionsScope && (!scopeMatches(actionsScope, scope) || !canEditProfiles() || profileState.renaming === profile.id || profileState.confirmDelete === profile.id)) actionsScope = undefined;
  const showFound = !pinned || !!find;
  const foundShown = showFound ? foundMatches(allFound) : [];
  const isOpen = showFound && foundShown.length > 0 && (foundOpen ?? (!!find && shownCount === 0));
  const byId = new Map<string, LiveItem | PluginLive>([...shown, ...pluggedShown].map(item => [item.id, item]));
  // In Changes, the rows drawn: the tools-only fold's only while it is open (table).
  const drawn = (key: ChangeGroup) => key !== 'retooled' || retoolsOpen || !!find;
  const visible = !shownCount ? [] : pinned ? CHANGE_GROUPS.flatMap(key => (drawn(key) ? pinned[key] : [])).flatMap(id => (byId.has(id) ? [byId.get(id)!] : [])) : [...shown, ...pluggedShown];
  // profile.id as occurrenceId ties table open files to this profile; found rows use `found:${profile.id}`, copy choosers `profiles-${tool}`.
  const marks = new Map(visible.map(item => [item.id, itemFile(profilesFiles, pageOfPart[item.kind], rowKey(item), profile.id)]));
  const compByRow = new Map<string, Map<string, FileMark>>();
  if (appliesIn(profile, 'claude-cli')) for (const item of visible) {
    const install = 'copies' in item && profile.items.includes(item.id) ? claudeInstall(item) : undefined;
    const brought = install ? takenWhole(profile, install).brought : [];
    const rowMarks = new Map<string, FileMark>();
    for (const part of brought) {
      const comp = visiblePlugins.find(each => each.id === pluginItemId(part.kind, pluginItemKey(install!, part)));
      const found = itemFile(profilesFiles, pageOfPart[part.kind], comp ? rowKey(comp) : pluginRowKey(install!.plugin, install!.marketName, part.kind, part.name), `${profile.id}:${item.id}`);
      if (found) rowMarks.set(part.name, found);
    }
    if (rowMarks.size) compByRow.set(item.id, rowMarks);
  }
  const foundEntries = showFound ? foundShown.map(entry => ({ ...entry, row: rowByKey(entry.page, entry.facts.key) })) : [];
  const foundMarks = isOpen ? foundEntries.map(entry => itemFile(profilesFiles, entry.page, entry.facts.key, `found:${profile.id}`)) : [];
  const chosenEntry = isOpen && choosingFound
    ? foundEntries.find(entry => `${entry.page}:${entry.facts.key}` === choosingFound && !!entry.row && canAdd(entry.row) && asksWhichCopy(entry.row) && !whyKindReadOnly(state.home!, entry.page))
    : undefined;
  const openQuestion = chosenEntry
    ? libraryCopyQuestion(chosenEntry.page, chosenEntry.facts.key, () => undefined, profilesFiles, 'profiles',
      foundHooks(chosenEntry.page, chosenEntry.kind, chosenEntry.facts.key, scope))
    : null;
  if (choosingFound && !openQuestion) choosingFound = undefined;
  const file = placePanel(profilesFiles, [...marks.values(), ...[...compByRow.values()].flatMap(map => [...map.values()]), ...foundMarks, ...(openQuestion?.marks ?? [])]);
  if (file && openQuestion?.marks.includes(file.mark)) openQuestion.block.append(file.panel);
  const forItem = (id: string): ItemFileSlot => {
    const comps = compByRow.get(id);
    const panel = file && (file.mark === marks.get(id) || (!!comps && [...comps.values()].includes(file.mark))) ? file.panel : null;
    return { mark: marks.get(id)?.mark, panel, comps: comps && new Map([...comps].map(([name, entry]) => [name, entry.mark])) };
  };
  const foundEl = showFound ? foundFold(foundEntries, allFound.length, isOpen, scope, `${applyVerb ? 'Applying' : 'Switching to'} ${profile.name}`,
    { marks: foundMarks, chosen: chosenEntry, question: openQuestion, panel: file }) : null;
  // Each kind head's jumps: the kinds shown, then Found where it shows, counting what it shows.
  const jumps: Jump[] = [...ALL_KINDS.filter(kind => shown.some(item => item.kind === kind) || pluggedShown.some(item => item.kind === kind)).map(kind => ({ key: kind, label: kindWords[kind].title })),
    ...(foundEl ? [{ key: 'found' as const, label: `Found ${foundEntries.length}` }] : [])];
  // In All a tools-only row says nothing Row C's link already says (its head: "Out of Pi").
  const view: TableView = { visible, byId, forItem, jumps, whole: wholeShown, told: counts.some(group => group.key === 'retooled') ? plan.changes.retoolHead : undefined };
  const none = h('p.pf-none', {}, find ? `Nothing matches “${find}” in this profile.` : !profile.switchesPluginItems && plugged.length ? 'Central Knot has no skills, MCP servers or agents of your own yet.' : 'Central Knot has no skills, MCP servers or agents yet, and no tool has one through a plugin.');
  return h(`div.detail-column${pinned ? '.pf-changes-view' : ''}`, {},
    // The (?) cards of both rows open below the whole header, clear of Switch/Apply, which they speak of.
    h('div.pane-header.profile-header', { 'data-info-block': true },
      h('div.profile-row-a', {}, icon('sliders-horizontal', 16, 'tone-muted'), h('div.pane-title', {}, title, plan.isInUse ? inUseBadge(profile) : null),
        h('div.detail-actions.profile-actions', {}, ...headerActions(profile, primary, scope))),
      h('div.profile-row-c', {}, viewToggle, previewNode, previewCard, ...findBox(shownCount, totalCount, !!pinned))),
    !plan.canSwitch ? h('div.band.band-help', { role: 'note' }, icon('info', 14, 'tone-muted'), h('span.band-text', {}, `Nothing is in ${profile.name} yet. Tick at least one item to ${changed ? 'apply' : 'switch to'} it, or start from what is on now.`),
      button({ variant: 'primary', size: 'small', label: 'Start from what’s on now', id: 'profile-from-now', disabled: !canEditProfiles(),
        attrs: { title: profile.switchesPluginItems ? 'Tick every skill, MCP server and agent that is on now' : 'Tick every skill, MCP server and agent of yours that is on now' },
        onclick: () => void saveProfileDef({ id: profile.id, items: [...all.filter(item => item.on), ...visiblePlugins.filter(pluginItemOn)].map(item => item.id) }, `${profile.name} now has what is on.`) })) : null,
    !profile.switchesPluginItems ? choosePluginsBand(profile, applyVerb) : null,
    h('div.scroll.pf-scroll', { id: 'profile-scroll' }, pinned ? null : toolsRow(profile, toolsMode, applyVerb),
      // Changes keeps its table while filtered whole plugins remain; empty filtered lists fall through to Found or Nothing matches.
      shownCount ? table(profile, shown, pluggedShown, plan, view, pinned, applyVerb) : find && foundEl ? null : none,
      foundEl));
}

// ---------- Page ----------

export function profilesPage(): HTMLElement {
  const home = state.home;
  const open = home?.profiles.profiles.length ? openProfile() : undefined;
  if (!open) { foundScope = undefined; foundOpen = undefined; choosingFound = undefined; actionsScope = undefined; placePanel(profilesFiles, []); }
  if (!home) return h('div.page', {}, h('div.toolbar'), h('div.scroll', {}, h('p.empty', {}, 'Reading…')));
  const view = home.profiles, readOnly = whyReadOnly(home);
  // What couldn't be done since the last read, told here too: sync's failures, or a switch from the menu bar or tray icon that couldn't start.
  const problems = home.sync.caughtUp.filter(result => result.outcome === 'failed' || result.outcome === 'held');
  const band = outcomeBand(), outcome = state.outcome;
  const added = outcome?.page === 'profiles' && outcome.act?.id === 'outcome-undo' ? outcome.rows?.[0] : undefined;
  if (band && added && find && open && addedRowShown(added.kind, added.key) === false && !open.items.includes(itemId(partOfPage[added.kind], added.key))) {
    band.querySelector('.band-text')?.append(' Clear Find to tick it in this profile.');
  }
  const bands = [band,
    view.problem ? h('div.band.band-danger', { role: 'alert' }, icon('circle-alert', 14), h('span.band-text', { title: view.problem }, view.problem)) : null,
    problems.length ? problemsBand(problems) : null,
    readOnly ? h('div.band', { role: 'status' }, icon('eye', 14), h('span.band-text', {}, `${readOnly} Profiles can be looked at, not changed.`)) : null].filter(Boolean);
  if (!view.profiles.length) {
    return h('div.page.profiles-page', {}, bands.length ? h('div.bands', {}, bands) : null, emptyState('sliders-horizontal', 'Switch between sets of skills, MCP servers and agents',
      `Make a profile for each kind of work, such as Incident or Development, and tick what it needs. Switching to it, here, from the status bar or from the ${machine.trayIcon}, turns those on and everything else off: Central Knot keeps each item, and Undo switches back.`,
      button({ variant: 'primary', icon: 'plus', label: 'New profile', id: 'profile-new', disabled: !canEditProfiles(), onclick: newProfile })));
  }
  return h('div.page.profiles-page', {}, bands.length ? h('div.bands', {}, bands) : null,
    h('div.page.split.profiles-split', { id: 'profiles-split' }, listColumn(open), open ? profileDetail(open) : h('div.detail-column')));
}

/** Focusable anchor for an expandable menu row: its primary item when enabled, else its chevron. */
const rowAnchor = (row: ParentNode | null | undefined) =>
  row?.querySelector<HTMLElement>('.pf-menu-item:not(:disabled)') ?? row?.querySelector<HTMLElement>('.pf-menu-more:not(:disabled)') ?? null;
/** Enabled keyboard stops of a menu root (`#status-profile-menu` or `#profile-actions-menu`) in DOM order. */
const menuChoices = (menu: ParentNode | null): HTMLElement[] =>
  menu ? [...menu.querySelectorAll<HTMLElement>('.pf-menu-item:not(:disabled), .pf-menu-more:not([tabindex="-1"]):not(:disabled)')] : [];
const expandedRowEl = (menu: ParentNode | null, id: string) =>
  menu ? [...menu.querySelectorAll<HTMLElement>('.pf-menu-row')].find(el => el.dataset.profileId === id) ?? null : null;

/** Shared ArrowUp/ArrowDown/Home/End navigation scoped to `menu`, with optional `anchor` mapping focus inside an expanded row. */
function stepMenuChoices(event: KeyboardEvent, menu: ParentNode | null, anchor?: (active: HTMLElement | null) => HTMLElement | null): boolean {
  const choices = menuChoices(menu);
  if (!choices.length) return false;
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    choices[event.key === 'Home' ? 0 : choices.length - 1]!.focus();
    return true;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return false;
  event.preventDefault();
  const active = document.activeElement as HTMLElement | null;
  const at = choices.indexOf((anchor ? anchor(active) : active) as HTMLElement);
  const to = at < 0 ? (event.key === 'ArrowDown' ? 0 : choices.length - 1) : (at + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
  choices[to]!.focus();
  return true;
}

/** Keeps an expanded menu row and its focused control completely inside the menu viewport. */
function keepMenuRowVisible(menu: HTMLElement | null, row: HTMLElement | null, focusEl: HTMLElement | null) {
  if (!menu || !row) return;
  const m = menu.getBoundingClientRect(), r = row.getBoundingClientRect(), f = (focusEl ?? row).getBoundingClientRect();
  if (m.bottom <= m.top) return;
  const pad = 5, top = m.top + pad, bottom = m.bottom - pad;
  if (f.top < top) menu.scrollTop -= top - f.top;
  else if (r.bottom > bottom) menu.scrollTop += Math.min(r.bottom - bottom, Math.max(0, f.top - top));
}
function toggleMenuExpanded(id: string) {
  const expanding = menuExpanded !== id;
  menuExpanded = expanding ? id : undefined;
  rerender();
  const menuEl = document.getElementById('status-profile-menu');
  const rowEl = expandedRowEl(menuEl, id);
  const anchor = rowAnchor(rowEl);
  if (expanding) {
    anchor?.focus({ preventScroll: true });
    keepMenuRowVisible(menuEl, rowEl, anchor);
  } else if (menuEl && !menuEl.contains(document.activeElement)) {
    anchor?.focus({ preventScroll: true });
  }
}

/** Arrow keys, Home and End move between enabled menu choices; ArrowRight/ArrowLeft expand/collapse a row with changes; Escape closes it; Tab closes it once focus has moved on. */
function menuKeys(event: KeyboardEvent, close: () => void) {
  if (event.key === 'Escape') { event.preventDefault(); close(); return; }
  // A click elsewhere already closes it (the document listener below); Tab leaving it does too, after focus has moved.
  if (event.key === 'Tab') { setTimeout(() => { if (menuOpen && !document.activeElement?.closest('#status-profile-menu')) { closeMenu(); rerender(); } }); return; }
  const active = document.activeElement as HTMLElement | null;
  const row = active?.closest<HTMLElement>('.pf-menu-row');
  const id = row?.dataset.profileId;
  if (event.key === 'ArrowRight' && id) {
    event.preventDefault();
    if (menuExpanded !== id) toggleMenuExpanded(id);
    return;
  }
  if (event.key === 'ArrowLeft' && id && menuExpanded === id) {
    event.preventDefault();
    toggleMenuExpanded(id);
    return;
  }
  stepMenuChoices(event, (event.currentTarget as HTMLElement | null) ?? document.getElementById('status-profile-menu'), el => {
    const r = el?.closest<HTMLElement>('.pf-menu-row');
    return r ? rowAnchor(r) : el;
  });
}

/** Closes the status bar menu and switches to or applies `id` (shared by a profile row, Apply and the expanded panel's action). */
function switchFromBar(event: MouseEvent, id: string, isInUse = false, apply = false) {
  closeMenu();
  // Focus goes back to the status item only for a keyboard choice; after a click it would sit there ringed.
  if (event.detail === 0) document.getElementById('status-profile')?.focus(); else (document.activeElement as HTMLElement | null)?.blur();
  if (!isInUse) void switchToProfile(id, apply); else rerender();
}

/**
 * An expanded status-bar menu row's names and actions: one line a group with rows (profileplan.ts changeGroups), its head a muted
 * label (the row above counts them), then its names as a list (MENU_GROUP_CAP of them, or one fewer and "and N more": capped), each
 * kept whole on its line, a name the switch also turns on in a tool followed by where (StillLoads `place`); Still loads one line a
 * place, the names there and where they go off and still load (StillLoads `offIn`, else `place`), up to MENU_GROUP_CAP places or one
 * fewer and "and N more" counting the items in the rest, its (?) how many still load and where (stillWords). A name's title is its
 * sentence where it still loads, else itself (with its kind where two share it). Then Switch (switchLabel) and Open in Profiles….
 * Nothing in it scrolls by itself: the menu does, and style.css holds the actions at the foot of the menu's view while the row runs
 * past it.
 */
function menuChanges(profile: Profile, plan: Plan, all: LiveItem[], plugged: PluginLive[]) {
  const byId = new Map<string, LiveItem | PluginLive>([...all, ...listedPlugins(profile, plugged, all)].map(item => [item.id, item]));
  const { stillMap } = plan.changes, place = (text: string) => h('span.tone-muted.pf-menu-change-place', {}, ` ${text}`);
  const groups = changeGroups(plan.changes).map(group => ({ ...group, items: plan.changes[group.key].flatMap(({ id }) => (byId.has(id) ? [byId.get(id)!] : [])) }));
  const names = groups.flatMap(group => group.items.map(item => item.name));
  const dupNames = new Set(names.filter((name, at) => names.indexOf(name) !== at));
  /** One name with what follows it on its line (`sep`, kept with it so the list wraps only between names). */
  const nameEl = (item: LiveItem | PluginLive, sep: string) => {
    const dup = dupNames.has(item.name), kind = kindWords[item.kind].one, name = 'copies' in item ? `${item.name} (${item.plugin})` : item.name, stays = stillMap.get(item.id);
    return h('span.pf-menu-change-item', {},
      h('span.pf-menu-change-name', { title: stays && !stays.kept.turnsOn ? `${stays.text}.` : dup ? `${name} · ${kind}` : name }, item.name),
      dup ? h('span.tone-muted.pf-menu-change-kind', {}, ` · ${kind}`) : null, stays?.kept.turnsOn ? place(stays.place) : null, sep);
  };
  const list = (items: (LiveItem | PluginLive)[]) => {
    const shown = capped(items), more = items.length - shown.length;
    const sep = (at: number) => (at === shown.length - 1 ? '' : at === shown.length - 2 && !more ? ' and' : ',');
    return [...shown.flatMap((item, at) => [...(at ? [' '] : []), nameEl(item, sep(at))]), ...(more ? [' ', h('span.pf-menu-change-rest', {}, `and ${more} more`)] : [])];
  };
  const line = (...body: Child[]) => h('div.pf-menu-changes-line', {}, ...body);
  const lines = (key: ChangeGroup, items: (LiveItem | PluginLive)[]) => {
    if (key !== 'still') return [line(...list(items))];
    const where = (item: LiveItem | PluginLive) => stillMap.get(item.id)!.offIn || stillMap.get(item.id)!.place;
    const places = [...groupBy(items, where)], shown = capped(places), rest = places.slice(shown.length).flatMap(([, each]) => each);
    return [...shown.map(([at, each]) => line(...list(each), place(at))), rest.length ? h('div.pf-menu-changes-more', {}, `and ${rest.length} more`,
      infoMark(`status-profile-kept-${profile.id}-more`, `the ${rest.length} more`, `${stillWords(rest.map(item => stillMap.get(item.id)!.kept))}.`)) : null];
  };
  return h('div.pf-menu-changes', { id: `status-profile-changes-${profile.id}` },
    groups.map(({ key, head, items }) => h('div.pf-menu-changes-group', {}, h('div.pf-menu-changes-head', {}, head), h('div.pf-menu-changes-lines', {}, lines(key, items)))),
    h('div.pf-menu-changes-actions', {},
      button({ variant: 'primary', size: 'micro', label: switchLabel(profile.name), id: `status-profile-changes-switch-${profile.id}`,
        disabled: !canEditProfiles(), onclick: (event: MouseEvent) => switchFromBar(event, profile.id, false) }),
      button({ variant: 'ghost', size: 'micro', label: 'Open in Profiles…', id: `status-profile-changes-open-${profile.id}`,
        onclick: () => seeChanges(profile, plan.changes) })));
}

/** Wraps a non-in-use profile row that has listed changes with a sibling chevron and, while expanded, its changes panel. */
function wrapExpandable(profile: Profile, itemBtn: HTMLElement, plan: Plan, all: LiveItem[], plugged: PluginLive[]): HTMLElement {
  const expanded = menuExpanded === profile.id, primaryDisabled = itemBtn.hasAttribute('disabled');
  return h('div.pf-menu-row', { 'data-profile-id': profile.id },
    itemBtn,
    h('button.pf-menu-more', { type: 'button', id: `status-profile-more-${profile.id}`, tabindex: primaryDisabled ? undefined : '-1',
      'aria-expanded': String(expanded), 'aria-controls': expanded ? `status-profile-changes-${profile.id}` : undefined,
      'aria-label': `${expanded ? 'Hide' : 'Show'} what changes for ${profile.name}`,
      title: expanded ? 'Hide what changes' : 'Show what changes',
      onclick: (event: MouseEvent) => { event.stopPropagation(); toggleMenuExpanded(profile.id); } },
      icon(expanded ? 'chevron-down' : 'chevron-right', 14)),
    expanded ? menuChanges(profile, plan, all, plugged) : null);
}

/**
 * One profile in the status bar's menu: choosing it switches, unless it is in use already. One not offered (profileplan.ts
 * switchable: nothing in it) is shown disabled, as on the page.
 */
function menuChoice(profile: Profile, isInUse: boolean, name: string, all: LiveItem[], plugged: PluginLive[]) {
  const empty = !switchable(profile, all, plugged), preview = empty ? undefined : switchPreview(profile, all, plugged);
  return h('button.pf-menu-item', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': String(isInUse), id: `status-profile-${profile.id}`, 'data-profile-id': profile.id, disabled: !canEditProfiles() || empty,
    title: empty ? `${profile.name} has nothing in it yet. Tick what it should have on, on the Profiles page.` : `${profile.name} · ${preview!.card}`,
    onclick: (event: MouseEvent) => switchFromBar(event, profile.id, isInUse) },
    h('span.pf-menu-tick', {}, isInUse ? icon('check', 14) : null),
    h('span.pf-menu-body', {}, h('span.pf-menu-name', {}, empty ? `${name} (empty)` : name),
      preview ? h('span.pf-menu-preview', {}, preview.menu) : null));
}
/** One row of the status bar's profile menu: a profile switch, a changed profile's non-interactive heading, direct Apply, way-past recovery, or See changes…. */
function menuRow(row: MenuRow, named: ProfileNow, all: LiveItem[], plugged: PluginLive[], rowPlans: Map<string, Plan>): HTMLElement {
  switch (row.kind) {
    case 'profile': {
      const btn = menuChoice(row.profile, named.inUse.includes(row.profile), nameNow(named, row.profile), all, plugged);
      const plan = rowPlans.get(row.profile.id);
      return plan ? wrapExpandable(row.profile, btn, plan, all, plugged) : btn;
    }
    case 'changed-heading': return h('div.pf-menu-head', { role: 'presentation' }, nameNow(named, row.profile));
    case 'switch-back': {
      const words = switchPreview(row.profile, all, plugged, 'Applying'), preview = words.forecast ?? words.menu;
      return h('button.pf-menu-item', { type: 'button', role: 'menuitem', id: 'status-profile-switch-back', 'data-profile-id': row.profile.id,
        'aria-label': `Apply to my tools (${row.profile.name})`,
        'aria-describedby': preview ? 'status-profile-switch-back-preview' : undefined,
        title: 'Applies what Changes lists. One step in History.', onclick: (event: MouseEvent) => switchFromBar(event, row.profile.id, false, true) },
        h('span.pf-menu-tick'),
        h('span.pf-menu-body', {}, h('span.pf-menu-name', {}, 'Apply to my tools'),
          preview ? h('span.pf-menu-preview', { id: 'status-profile-switch-back-preview' }, preview) : null));
    }
    case 'way-past': {
      const picked = pickWayPast(row.offs, row.off, true)!;
      const { item, copy, count, way } = picked, act = wayAction(item, copy, way);
      const preview = act.turn
        ? `${plural(count, 'item')} in ${row.profile.name} ${count === 1 ? 'depends' : 'depend'} on this plugin`
        : way.why ? `Can’t apply · ${way.why}` : row.text;
      return h('button.pf-menu-item', { type: 'button', role: 'menuitem',
        id: `${act.turn ? 'status-profile-turn-on' : 'status-profile-open-plugin'}-${item.id}-${copy.tool}`, 'data-profile-id': row.profile.id,
        disabled: !!act.disabled, title: act.title,
        onclick: (event: MouseEvent) => {
          closeMenu();
          if (act.turn) {
            if (event.detail === 0) document.getElementById('status-profile')?.focus(); else (document.activeElement as HTMLElement | null)?.blur();
          }
          act.run();
        } },
        h('span.pf-menu-tick', {}, icon('puzzle', 14, act.turn ? '' : 'tone-muted')),
        h('span.pf-menu-body', {}, h('span.pf-menu-name', {}, act.label), preview ? h('span.pf-menu-preview', {}, preview) : null));
    }
    case 'see-changes': {
      const changes = listedChanges(row.profile, all, plugged), hasListed = listedChangeCount(changes) > 0;
      return h('button.pf-menu-item', { type: 'button', role: 'menuitem', id: 'status-profile-see-changes', 'data-profile-id': row.profile.id,
        title: hasListed ? `Open ${row.profile.name} on Profiles showing what applying changes.` : `Open ${row.profile.name} on Profiles to review what holds it.`,
        onclick: () => seeChanges(row.profile, changes) },
        h('span.pf-menu-tick', {}, icon('diff', 14, 'tone-muted')), h('span.pf-menu-name', {}, 'See changes…'));
    }
  }
}

/**
 * The status bar's profile item: the profile in use (worked out), else the one in use before or last switched to while none is, `Everyday · changed`
 * with only the name cut (profileplan.ts profileNow), and a menu to switch or apply in one click (a heading, Apply / way-past and See changes… under `changed`).
 */
export function profileStatus(): HTMLElement | null {
  const home = state.home;
  const active = document.activeElement as HTMLElement | null;
  const wasInMenu = !!active?.closest?.('#status-profile-menu');
  if (!home?.profiles.profiles.length) {
    if (menuOpen) { closeMenu(); menuHome = undefined; }
    return null;
  }
  const renderId = ++menuRender;
  if (menuOpen && menuHome !== home.home) {
    closeMenu();
    if (wasInMenu) queueMicrotask(() => { if (renderId === menuRender && !menuOpen) document.getElementById('status-profile')?.focus(); });
  }
  const all = items(), plugged = plugins(), list = home.profiles.profiles, named = now(), inUseNow = named.inUse;
  const close = () => { closeMenu(); rerender(); document.getElementById('status-profile')?.focus(); };
  const rows = statusMenuRows(list, named, all, plugged, canEditProfiles()), sep = () => h('div.pf-menu-sep', { role: 'separator' });
  const rowPlans = new Map<string, Plan>();
  if (menuOpen) {
    for (const row of rows) {
      if (row.kind === 'profile' && switchable(row.profile, all, plugged) && !inUseNow.includes(row.profile)) {
        const plan = planOf(row.profile, all, plugged);
        if (listedChangeCount(plan.changes) > 0) rowPlans.set(row.profile.id, plan);
      }
    }
    if (menuExpanded && !rowPlans.has(menuExpanded)) menuExpanded = undefined;
    if (wasInMenu) {
      const activeId = active?.id;
      const activeRow = active?.closest<HTMLElement>('.pf-menu-row');
      const activeProfileId = activeRow?.dataset.profileId ?? active?.dataset.profileId;
      queueMicrotask(() => {
        const menuEl = document.getElementById('status-profile-menu');
        if (renderId !== menuRender || !menuOpen || !menuEl || menuEl.contains(document.activeElement)) return;
        const same = activeId ? document.getElementById(activeId) : null;
        const byProfile = activeProfileId
          ? document.getElementById(`status-profile-${activeProfileId}`)
            ?? [...menuEl.querySelectorAll<HTMLElement>('.pf-menu-item:not(:disabled)')].find(el => el.dataset.profileId === activeProfileId) ?? null
          : null;
        const survivor = (same && menuEl.contains(same) && !same.hasAttribute('disabled') ? same : null)
          ?? rowAnchor(activeProfileId ? expandedRowEl(menuEl, activeProfileId) : null)
          ?? (byProfile && menuEl.contains(byProfile) && !byProfile.hasAttribute('disabled') ? byProfile : null)
          ?? menuChoices(menuEl)[0];
        if (survivor) survivor.focus();
        else { closeMenu(); rerender(); document.getElementById('status-profile')?.focus(); }
      });
    }
  }
  // Separators frame the changed profile's heading and acts apart from other profiles, and Edit profiles… below.
  const menu = menuOpen ? h('div.pf-menu', { id: 'status-profile-menu', role: 'menu', 'aria-label': 'Switch profile', onkeydown: (event: KeyboardEvent) => menuKeys(event, close) },
    rows.flatMap((row, at) => [...(row.kind === 'changed-heading' && at > 0 ? [sep()] : []), menuRow(row, named, all, plugged, rowPlans),
      ...((row.kind === 'switch-back' || row.kind === 'way-past' || row.kind === 'see-changes') && rows[at + 1]?.kind === 'profile' ? [sep()] : [])]),
    ...(!menuExpanded ? [sep(),
      h('button.pf-menu-item', { type: 'button', role: 'menuitem', id: 'status-profile-edit', onclick: () => { closeMenu(); profileState.open = (inUseNow[0] ?? named.changed)?.id; showPage('profiles'); } }, h('span.pf-menu-tick'), h('span.pf-menu-name', {}, 'Edit profiles…'))] : [])) : null;
  return h('span.status-profile-wrap', {},
    h('button.status-item.status-profile', { type: 'button', id: 'status-profile', 'aria-haspopup': 'menu', 'aria-expanded': String(menuOpen), disabled: !!acting(),
      title: `${nowLead(named)}: ${named.name}.${named.changed ? ` ${changedCard(named.changed.name, !!named.canSwitchBack, !!named.inferred)}` : ''} Click to ${named.changed && named.canSwitchBack ? 'apply or ' : ''}switch profiles.`,
      onclick: (event: Event) => {
        event.stopPropagation();
        if (menuOpen) closeMenu(); else { menuOpen = true; menuHome = home.home; }
        rerender();
        if (menuOpen) {
          const menuEl = document.getElementById('status-profile-menu');
          (menuEl?.querySelector<HTMLElement>('.pf-menu-item[aria-checked="true"]:not(:disabled)') ?? menuChoices(menuEl)[0])?.focus();
        }
      } },
      icon('sliders-horizontal', 14), h('span.status-clip', {}, named.changed?.name ?? named.name), named.changed ? h('span.status-changed', {}, CHANGED) : null,
      icon('chevron-up', 12, 'status-profile-chevron')),
    menu);
}
// A click outside `#profile-actions-menu` (capture phase so info/file marks that stop bubbling still close it) defers redraw to a macrotask so native checkbox toggles and change handlers fire on live DOM before closing.
document.addEventListener('click', event => {
  if (!actionsScope || (event.target as Element | null)?.closest?.('.pf-more-wrap')) return;
  const scope = actionsScope;
  actionsScope = undefined;
  setTimeout(() => { if (!actionsScope && sameScope(scope) && document.getElementById('profile-actions-menu')) rerender(); }, 0);
}, true);
// A click anywhere else closes the status bar's profile menu.
document.addEventListener('click', event => { if (menuOpen && !(event.target as Element).closest?.('.status-profile-wrap')) { closeMenu(); rerender(); } });
// Escape closes `#profile-actions-menu`, else an open Found copy chooser (once its copy file panel is closed via pagePlace's window listener), before cancelling an armed Delete confirmation.
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || state.page !== 'profiles') return;
  if (actionsScope && document.getElementById('profile-actions-menu')) {
    event.preventDefault();
    closeActions(true);
  } else if (chooserOpen()) {
    if (profilesFiles.view.openFile) return;
    event.preventDefault();
    const back = `pf-found-choose-${choosingFound!.replace(':', '-')}`;
    choosingFound = undefined;
    rerender();
    document.getElementById(back)?.focus();
  } else if (profileState.confirmDelete && document.getElementById('profile-delete-confirm')) {
    event.preventDefault();
    cancelDelete();
  }
});
