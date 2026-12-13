// Window navigation and the three disclosures (More, sync scope and the home picker). Uses the ordinary routes in
// app.ts and harnesspage.ts, and the same home and sign-in facts as their pages. No second read or connection check.
// renderer.ts supplies the header, status bar and page content, including the history view below eventActions.
import { absentKinds, acting, leftOutTools, loadHome, noToolManaged, realHomeName, showPage, state, type Page } from './app.ts';
import { brandMark } from './brand.ts';
import { h, icon, whyOff } from './dom.ts';
import { openWalkthrough } from './firstsetup.ts';
import { goHarness } from './harnesspage.ts';
import type { IconName } from './icons.ts';
import { libraryPages } from './librarypages.ts';
import { pagePlatform } from './machine.ts';
import { backgroundProblems, noticeKindsShown, openKind, rowByKey, segment, unseenNotices } from './matrix.ts';
import { pendingServer } from './mcpconnections.ts';
import { openPendingServers } from './mcpsigninpage.ts';
import { browse } from './pluginstate.ts';
import { neededInHome } from './mcpsignin.ts';
import { noticeNames, plural, timeOrDay } from './model.ts';
import { heldBy } from './otherbuildview.ts';
import { pluginOnIn, rowCount } from './pluginrows.ts';
import { heldKinds } from './presence.ts';
import { repo, waitingCounts, waitingWords } from './repopage.ts';
import { asksNow, waitingForChoice } from './setupcounts.ts';
import { sources } from './sourcespage.ts';
import type { HarnessId, HomeMode, HomeView, SyncNotice } from './types.ts';
import { sidebarEnd } from './updateview.ts';
import { byToolOrder, kindNouns, noToolsSentence, pageNames, sentence, toolList, toolNames } from './words.ts';

const region = (id: string) => document.getElementById(id)!;
const titles: Record<Page, string> = {
  history: pageNames.history, instructions: kindNouns.instructions.title, library: 'Library', plugins: 'Plugins', mcpsignin: pageNames.mcpsignin,
  overview: 'Overview', harnesses: 'Harnesses', hooks: pageNames.hooks, sources: pageNames.sources,
  profiles: 'Profiles', sessions: 'Sessions', repo: 'Git repo', settings: 'Settings',
};

export function pageTitle() {
  if (!state.home && state.busy) return 'Opening home…';
  if (state.page === 'library' && state.libraryView === 'files') return kindNouns.skills.title;
  const kind = segment();
  return state.page === 'library' && kind !== 'all' ? kindNouns[kind].title : titles[state.page];
}

/** A page's row: its name, how many it holds, and a dot while a change sync made on its own is unseen. `countTitle` says the
 * count in words (the tooltip, the rail's included, and screen readers, joined with the dot's words when shown); `look` greys it
 * (`quiet`: the Git repo's counts while unreachable) or puts it in amber (`alert`: MCP sign-ins needed), shown as a compact count on the rail too. */
function navRow(page: Page, label: string, glyph: IconName, count?: number | string, countTitle?: string, look?: 'quiet' | 'alert' | 'alert-saved') {
  const current = state.page === page && (!!state.home || !state.busy), news = page === 'library' ? unseen('skills') : [];
  const detail = [countTitle, news.length ? unseenText(news) : ''].filter(Boolean).join(' · ');
  const named = detail ? `${label}: ${detail}` : label;
  const countLook = count === 0 || look === 'quiet' ? '.nav-count-zero' : look === 'alert-saved' ? '.nav-count-warn.nav-count-saved' : look === 'alert' ? '.nav-count-warn' : '';
  return h('button.nav-row', {
    type: 'button', id: `nav-${page}`, 'aria-current': current ? 'page' : undefined, 'aria-label': named, title: named,
    onclick: () => {
      if (page === 'library') {
        state.libraryKind = 'skills';
        state.libraryView = 'list';
      }
      showPage(page);
    },
  }, icon(glyph), h('span.nav-label', {}, label), count !== undefined && h(`span.nav-count${countLook}`, { 'aria-hidden': 'true', title: countTitle }, String(count)),
    // A change sync made on its own shows as a dot on its page until that notice is seen (matrix.ts noticeUnseen).
    news.length ? h('span.nav-unseen', { title: unseenText(news) }) : null);
}

/** The Skills row opens Skills. More → All Library items also reaches MCP and agent notices.
 * On the open list the Notices control already marks those it can show. */
const unseen = (group: 'skills' | 'other') => {
  if (!state.home) return [];
  const told = state.page === 'library' ? noticeKindsShown() : [];
  return heldKinds(state.home).filter(kind => (kind === 'skills') === (group === 'skills') && !told.includes(kind)).flatMap(unseenNotices);
};
/** The dot's tooltip: how many changes it counts, and the first three names. */
const unseenText = (list: SyncNotice[]) => `${list.length} automatic ${list.length === 1 ? 'change' : 'changes'}: ${list.flatMap(noticeNames).slice(0, 3).join(', ')}`;

const homeHelp: Record<HomeMode, string> = {
  fixture: 'Practice copy: sample skills, MCP servers and agents in a throwaway folder. Nothing here touches your real tools.',
  custom: 'Another folder: a home folder that contains .claude, .copilot or .codex, such as a backup or another account. Central Knot writes only inside it.',
  actual: `${realHomeName}: your real tools. Changes you apply here write to their folders.`,
};

function homeRow(mode: HomeMode, label: string, glyph: IconName) {
  const current = state.home?.mode === mode;
  // A chosen folder shows its own name; choosing again picks another.
  const shown = mode === 'custom' && current && state.home ? state.home.label : label;
  const hint = {
    fixture: 'sample data, safe to try', actual: 'your real tools',
    custom: current ? 'click to choose another' : 'a backup or another account',
  }[mode];
  return h('button.home-row', {
    type: 'button', id: `home-${mode}`, 'data-home': mode, 'aria-current': current ? 'true' : undefined, 'aria-label': `Home: ${shown}`,
    title: mode === 'custom' && current ? `Home: ${state.home!.home}\nClick to choose another folder.` : `Home: ${homeHelp[mode]}`,
    disabled: !!acting(), ...whyOff(acting()), onclick: () => void loadHome(mode),
  }, icon(glyph, 14), h('span.nav-label.home-label', {}, h('span', {}, shown), h('span.home-sub', {}, hint)));
}

/** Changes waiting to be pulled or pushed, once a repo is connected: a git client's count, shown only when there is one. */
function repoRow() {
  const view = repo.view;
  if (!view?.connected) return navRow('repo', 'Git repo', 'git-branch');
  const counts = waitingCounts(view);
  const { pull, push, retry } = counts;
  // A newer commit that changes nothing here still waits to be pulled: a bare arrow.
  const newer = !pull && !retry && !!view.pushBlocked;
  // Directions, not an item count: ↓ to pull (or pull again), ↑ to push.
  const shown = [pull + retry ? `↓${pull + retry}` : newer ? '↓' : '', push ? `↑${push}` : ''].filter(Boolean).join(' ');
  const blocked = view.held ? 'Pull and Push are held' : view.problem ? 'Couldn’t reach the repo' : '';
  const words = waitingWords(counts);
  const said = [blocked, words.pull, words.retry, newer ? 'A newer commit to pull' : '', words.push].filter(Boolean).join(' · ');
  // While the repo can't be reached or is held, the counts are last seen: quiet, as on the page.
  return navRow('repo', 'Git repo', 'git-branch', shown || undefined, said || undefined, blocked ? 'quiet' : undefined);
}

/** The feed and the badge use one answer, including the date when a saved check contributes to it. */
export function signins() {
  const home = state.home;
  if (home && !heldBy(home) && home.mcp.tools.length) return neededInHome(home, state.mcpSignin, pagePlatform(navigator.userAgent));
}
type Needed = ReturnType<typeof signins>;
const signinWords = (needed: NonNullable<Needed>) => needed.savedAt ? `${needed.words} · checked ${timeOrDay(needed.savedAt)}` : needed.words;

/** The compact strip at the head of the feed. Setup, outstanding decisions or failures, and tools newly under management. */
export function eventActions(home: HomeView, needed: Needed) {
  const action = (id: string, label: string, open: () => void) =>
    h('button.event-action', { id, type: 'button', onclick: () => {
      open();
      if (document.activeElement === document.body) region('page-title').focus();
    } }, label, icon('arrow-right', 14));
  const links: HTMLElement[] = [];
  const kinds = heldKinds(home);
  if (asksNow(home) === 'question') links.push(action('events-setup', 'Finish setup', () => showPage('overview')));
  else if (kinds.length && home.sync.access.allowed && home.sync.gate.state === 'needs-resume') links.push(action('events-resume', 'Review paused sync', () => showPage('overview')));
  if (home.settingsUnread || home.sync.gate.state === 'stopped' || kinds.some(k => home[k].problems.length || home[k].gate.state === 'stopped')) {
    links.push(action('events-problems', 'Review problems', () => showPage('overview')));
  }
  if (kinds.length && backgroundProblems().length) links.push(action('events-writes', 'Review sync failures', () => openKind('all')));
  const waiting = home.sync.syncEverything && home.sync.access.allowed && home.sync.gate.state === 'ready' ? waitingForChoice(home) : [];
  if (waiting.length) {
    const label = waiting.length === 1 ? `Choose a copy of ${waiting[0].name}` : `Choose copies for ${plural(waiting.length, 'item')}`;
    links.push(action('events-copies', label, () => { showPage('overview'); openWalkthrough(); }));
  }
  if (home.sync.arrived.length) {
    const names = home.sync.arrived.map(({ tool }) => tool);
    const joined = names.length === 1 ? toolList(names) : plural(names.length, 'tool');
    links.push(action('events-arrivals', `Now managing ${joined}`, () => {
      showPage('overview');
      document.getElementById(`overview-arrived-${names[0]}-leave`)?.focus();
    }));
  }
  if (home.instructionStatus === 'compare' || home.instructionStatus === 'blocked') {
    links.push(action('events-instructions', home.instructionStatus === 'compare' ? 'Compare shared instructions' : 'Review instruction files', () => showPage('instructions')));
  }
  if (needed) {
    const single = needed.count === 1 && pendingServer(home, () => openPendingServers(true));
    const label = single ? `${single.name} · ${toolNames[single.tool]} · ${signinWords(needed)}` : `MCP · ${signinWords(needed)}`;
    links.push(action('events-signin', label, openPendingServers));
    if (single && single.act) links.push(single.act);
  }
  return links.length ? h('section.event-actions', { 'aria-label': 'Needs attention' }, icon('triangle-alert', 16), links) : null;
}

function toolLink(tool: HarnessId, fromScope = false) {
  const managed = state.home!.sync.managed.includes(tool), name = toolNames[tool];
  const current = state.page === 'harnesses' && state.harness === tool;
  return h('button.tool-link', {
    type: 'button', id: `${fromScope ? 'scope' : 'shortcut'}-${tool}`, 'aria-current': current ? 'true' : undefined,
    title: `Open ${name}`, 'aria-label': managed ? name : `${name}, left out`,
    disabled: !!state.busy && state.page === 'harnesses' && !current, onclick: () => goHarness(tool),
  }, brandMark(tool, 17), h('span.tool-label', {}, name), !managed && h('span.tool-excluded', {}, 'Left out'));
}

/** A saved placement is not a statement about loading. Use the Library's own evidence for observed readers,
 * including tools that still see a shared or plugin copy. Only list exceptions relevant to this home's managed tools. */
function exceptions(home: HomeView) {
  return heldKinds(home).flatMap(kind => home[kind].items.flatMap(row => {
    if (!row.except.length) return [];
    const supplied = pluginOnIn(home, kind, row);
    const out = row.except.filter(tool => home[kind].tools.includes(tool) && !supplied.includes(tool)).sort(byToolOrder);
    return out.length ? [{ kind, row, out }] : [];
  }));
}

function exceptionLink(home: HomeView, { kind, row, out }: ReturnType<typeof exceptions>[number]) {
  const seen = rowByKey(kind, row.key);
  const place = seen && libraryPages[kind].say.placeTag(seen, home[kind].library[row.key], home[kind].tools, leftOutTools());
  const saved = row.on ? '' : ` · No direct sync to ${toolList(out)}`;
  return h('button.scope-item', {
    type: 'button', id: `exception-${kind}-${row.key}`, title: place?.title, onclick: () => openKind(kind, { key: row.key }),
  }, h('strong', {}, row.name), h('span', {}, [sentence(kindNouns[kind].one), place?.text].filter(Boolean).join(' · ') + saved));
}

function renderScope(home: HomeView) {
  const panel = region('scope-panel');
  const items = exceptions(home);
  const scope = home.instructionScope;
  const plugins = home.pluginScopes ?? [];
  const additions = scope?.local.length ? 'Local text · ' + toolList(scope.local) : undefined;
  const selected = scope?.selected;
  const limits = selected ? 'Shared text · ' + (toolList(selected) || 'No tools') : undefined;
  const automatic = home.sync.syncEverything;
  const setup = asksNow(home) === 'question';
  const rule = setup ? 'Review setup' : automatic === undefined ? 'Open Overview' : `Add found items · ${automatic ? 'On' : 'Off'}`;
  const openRule = () => {
    if (automatic === undefined) { showPage('overview'); return; }
    showPage('settings');
    document.getElementById('setting-sync-everything')?.scrollIntoView({ block: 'nearest' });
    document.getElementById('sync-everything-on')?.focus();
  };
  panel.replaceChildren(
    h('h2.shell-label', {}, 'Tools in this home'),
    ...(!home.sync.present.length ? [h('p.scope-note', {}, noToolsSentence)] : []),
    ...home.sync.present.slice().sort(byToolOrder).map(tool => toolLink(tool, true)),
    h('button.scope-rule', { id: 'scope-rule', type: 'button', onclick: openRule }, rule, icon('arrow-right', 14)),
    h('p.scope-note', {}, 'Sync targets compatible managed tools. Each tool signs in to MCP separately.'),
    ...(limits || additions ? [h('button.scope-item', { id: 'scope-instructions', type: 'button', onclick: () => showPage('instructions') },
      h('strong', {}, titles.instructions), h('span', {}, [limits, additions].filter(Boolean).join(' · ')))] : []),
    ...(plugins.length ? [h('h2.shell-label', {}, 'Plugin exceptions')] : []),
    ...plugins.map(({ source, plugin, marketName, selected: tools }) =>
      h('button.scope-item', { type: 'button', title: source, onclick: () => browse({ source, plugin, tab: 'plugins' }) },
        h('strong', {}, plugin), h('span', {}, marketName + ' · ' + (toolList(tools) || 'No managed tools')))),
    ...(items.length ? [h('h2.shell-label', {}, 'Library exceptions')] : []),
    ...items.map(item => exceptionLink(home, item)),
  );
}

export function scopeButton(home: HomeView) {
  const count = home.sync.managed.length;
  const limited = leftOutTools().length || exceptions(home).length || home.pluginScopes?.length || home.instructionScope?.selected;
  const label = count ? `${plural(count, 'tool')}${limited ? ' · exceptions' : ' managed'}` : 'No tools managed';
  const title = `${label}. View managed tools and exceptions`;
  if (region('scope-panel').matches(':popover-open')) renderScope(home);
  return h('button.scope-toggle', { type: 'button', id: 'scope-toggle', popovertarget: 'scope-panel', 'aria-label': title, title },
    h('span.scope-stack', {}, home.sync.managed.slice().sort(byToolOrder).slice(0, 4).map(tool => brandMark(tool, 18))),
    h('span.scope-label', {}, label), h('span.scope-short', {}, 'Tools'), icon('chevron-down', 14));
}

export function homeChooser(home: HomeView | undefined) {
  if (!home) return h('button.status-item.status-home', {
    type: 'button', id: 'home-toggle', popovertarget: 'homes', disabled: !!acting(), 'aria-label': 'Choose home',
  }, icon('folder-open', 14), state.busy ? 'Reading…' : 'Choose home', icon('chevron-down', 12));
  const glyph = icon(home.mode === 'fixture' ? 'flask-conical' : home.mode === 'actual' ? 'laptop' : 'folder-open', 14);
  const label = h('span', { id: 'home-label' }, home.label);
  if (heldBy(home)) return h('span.status-item.status-home', { title: home.home }, glyph, label);
  return h('button.status-item.status-home', {
    type: 'button', id: 'home-toggle', popovertarget: 'homes', title: home.home, 'aria-label': `Choose home, currently ${home.label}`,
  }, glyph, label, icon('chevron-down', 12));
}

/** Native popovers stay mounted during background redraws. Keep explicit keyboard focus and close on a choice or tabbing away. */
export function listenForPanels() {
  for (const panel of document.querySelectorAll<HTMLElement>('.shell-popup')) {
    const trigger = () => document.querySelector<HTMLElement>(`[popovertarget="${panel.id}"]`);
    panel.addEventListener('beforetoggle', event => {
      if ((event as ToggleEvent).newState !== 'open') return;
      if (panel.id === 'scope-panel' && state.home) renderScope(state.home);
    });
    panel.addEventListener('toggle', () => {
      if (panel.matches(':popover-open')) panel.querySelector<HTMLElement>('button:enabled')?.focus();
      else if (panel.id === 'scope-panel') panel.replaceChildren();
    });
    panel.addEventListener('click', event => {
      if (!(event.target as Element).closest('button')) return;
      panel.hidePopover();
      trigger()?.focus({ preventScroll: true });
    }, true);
    window.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.key !== 'Escape' || !panel.matches(':popover-open')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      panel.hidePopover();
      trigger()?.focus({ preventScroll: true });
    }, true);
    document.addEventListener('focusin', event => {
      if (panel.matches(':popover-open') && event.target !== trigger() && !panel.contains(event.target as Node)) panel.hidePopover();
    });
  }
}

export function renderSidebar(needed: Needed) {
  const home = state.home;
  region('sidebar-end').replaceChildren(...sidebarEnd());
  if (heldBy(home)) {
    for (const id of ['primary-pages', 'tool-links', 'utilities', 'more-pages', 'homes', 'scope-panel']) {
      const part = region(id);
      if (part.matches(':popover-open')) part.hidePopover();
      part.replaceChildren();
    }
    return;
  }
  const absent = absentKinds();
  const instructionsWaiting = home?.instructionStatus === 'compare' || home?.instructionStatus === 'blocked';
  const count = home && !absent.includes('skills') ? rowCount(home, 'skills') : undefined;
  region('primary-pages').replaceChildren(
    navRow('history', titles.history, 'history'),
    ...(!absent.includes('instructions') ? [navRow('instructions', titles.instructions, 'file-text',
      instructionsWaiting ? 1 : undefined, instructionsWaiting ? 'Review shared instructions' : undefined, 'alert')] : []),
    ...(!absent.includes('skills') ? [navRow('library', kindNouns.skills.title, 'wand-sparkles', count, count === undefined ? undefined : plural(count, 'skill'))] : []),
    ...(!absent.includes('plugins') ? [navRow('plugins', titles.plugins, 'puzzle')] : []),
    ...(!absent.includes('mcp') ? [navRow('mcpsignin', titles.mcpsignin, 'plug', needed?.count, needed && signinWords(needed),
      needed ? (needed.savedAt ? 'alert-saved' : 'alert') : undefined)] : []),
  );
  region('tool-links').replaceChildren(
    navRow('harnesses', 'Manage tools', 'boxes'),
    h('div.tool-shortcuts', { role: 'group', 'aria-label': 'Managed tools' }, home?.sync.managed.slice().sort(byToolOrder).map(tool => toolLink(tool)) ?? []),
  );
  const sourceCount = sources.view?.sources.length;
  const git = repoRow();
  const more = region('more-pages');
  const other = unseen('other');
  const news = other.length ? unseenText(other) : '';
  const all = news ? `All Library items · ${news}` : 'All Library items';
  more.replaceChildren(
    ...(!absent.includes('hooks') ? [navRow('hooks', titles.hooks, 'fishing-hook')] : []),
    navRow('sources', titles.sources, 'link-2', sourceCount || undefined, sourceCount ? plural(sourceCount, 'source') : undefined),
    ...(!noToolManaged() ? [navRow('profiles', titles.profiles, 'sliders-horizontal')] : []),
    navRow('sessions', titles.sessions, 'clock'), git,
    ...(!absent.includes('skills') ? [h('button.nav-row', {
      type: 'button', id: 'all-items', 'aria-label': all, title: all, onclick: () => {
        state.libraryView = 'list';
        openKind('all');
      },
    }, icon('layers'), h('span.nav-label', {}, 'All Library items'), news && h('span.nav-unseen', { title: news }))] : []),
  );
  const selected = more.querySelector('[aria-current]')?.querySelector('.nav-label')?.textContent;
  const name = 'More';
  const waiting = git.querySelector('.nav-count');
  const detail = [name, ...[...more.children].map(row => row.getAttribute('title'))].join(' · ');
  const accessible = [selected ? `More, showing ${selected}` : name, waiting && git.title, news && all].filter(Boolean).join(' · ');
  region('utilities').replaceChildren(
    navRow('overview', 'Overview & usage', 'layout-grid'),
    h('button.nav-row.more-trigger', {
      type: 'button', id: 'more-toggle', popovertarget: 'more-pages', title: detail, 'aria-label': accessible, 'data-active': !!selected,
    }, icon('blocks'), h('span.nav-label', {}, name), waiting?.cloneNode(true), news && h('span.nav-unseen', { title: news }),
    icon('chevron-right', 14, 'more-chevron')),
    navRow('settings', titles.settings, 'settings'),
  );
  region('homes').replaceChildren(
    h('h2.shell-label', {}, 'Choose home'),
    ...(home?.practice ? [homeRow('fixture', 'Practice copy', 'flask-conical')] : []),
    homeRow('actual', realHomeName, 'laptop'),
    homeRow('custom', 'Another folder…', 'folder-open'),
  );
}
