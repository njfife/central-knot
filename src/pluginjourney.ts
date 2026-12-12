// Installed plugins across marketplaces, fixed destinations, and the update review shared by Plugins and
// opened skills. Pluginstatus owns eligibility, pluginparts owns updateOps and pluginstate runs the work.
import { acting, announce, rerender, state as app } from './app.ts';
import { button, h, toggle } from './dom.ts';
import { dayAndTime } from './model.ts';
import { clickNote, markOf, pluginSwitch, pluginTitle, updateOps, updateReach } from './pluginparts.ts';
import { pluginKey, resultLines, resultSentence } from './pluginplan.ts';
import { applyPluginOps, browse, market, onlyInstructionsNow, pluginBusy, runReloads, showInstalled, shownDetail, turnPlugin } from './pluginstate.ts';
import { copyStale, installed, stateOf, versionToCompare, viewStopped, type MarketPlugin } from './pluginstatus.ts';
import { checkPluginsNow, checkedWords, pluginUpdates } from './pluginupdateview.ts';
import { takesPlugins } from './presence.ts';
import type { HarnessId, MarketplaceView, PluginView, PluginsView } from './types.ts';
import { andList, toolNames as names } from './words.ts';

const toolList = (tools: HarnessId[]) => andList(tools.map(tool => names[tool]));
const identity = ({ entry, plugin }: MarketPlugin) => plugin.name + '@' + entry.name + ' · ' + entry.source;
const focus = (id: string) => { rerender(); document.getElementById(id)?.focus(); };

function automation() {
  const status = pluginUpdates.view;
  return !status ? 'Reading settings…' : !status.on ? 'Automatic updates off'
    : status.paused ? 'Updates paused · Automatic sync off' : 'Automatic updates on';
}

export function checkControl(id: string) {
  const busy = pluginUpdates.asked || pluginUpdates.view?.checking;
  return button({ id, label: busy ? 'Checking…' : 'Check for updates', size: 'small', icon: 'refresh-cw',
    attrs: { title: 'Compare all installed plugins. Nothing is installed or updated.' },
    disabled: !!busy || acting(), onclick: () => void checkPluginsNow(id) });
}

/** Installed copies, uncertain installs and managed placements, including item-only and disabled plugins. */
export function installedList(view: PluginsView): MarketPlugin[] {
  return view.marketplaces.flatMap(entry => entry.plugins.filter(({ name }) => {
    const sw = entry.switches?.[name]?.entry;
    return sw?.on || sw?.alone || entry.items?.[name]?.lines.some(line => ['linked', 'update', 'going'].includes(line.state))
      || view.tools.some(tool => installed(entry, name, tool) || stateOf(entry, name, tool).state === 'not-known');
  }).map(plugin => ({ entry, plugin }))).sort((a, b) => pluginTitle(a.plugin).localeCompare(pluginTitle(b.plugin)));
}

async function choosePluginUpdates(on: boolean) {
  // Main publishes the saved value to all views through plugin-updates:changed.
  try { await window.centralKnot.setPluginUpdates(on); }
  catch { announce('Couldn’t save automatic plugin updates. Try again.'); }
}

export function pluginBar(count: number) {
  const mode = (installed: boolean, text: string, id: string) => h('button.market-tab' + (market.installed === installed ? '.selected' : ''), {
    type: 'button', id, 'aria-pressed': String(market.installed === installed), onclick: () => showInstalled(installed),
  }, text);
  const status = pluginUpdates.view;
  return h('div.plugin-bar', {},
    h('div.plugin-actions', {}, mode(true, 'Installed (' + count + ')', 'plugins-installed'), mode(false, 'Marketplaces', 'plugins-browse')),
    h('div.plugin-actions', {}, status ? h('label.plugin-auto-control', {}, automation(),
      toggle({ on: status.on, label: 'Update plugins automatically', id: 'plugins-auto', disabled: status.checking,
        onchange: next => void choosePluginUpdates(next) })) : null, checkControl('plugins-check')));
}

/** The scope trigger is available before the first install. The picker is rendered outside the grid cells. */
export function placement(view: PluginsView, entry: MarketplaceView, plugin: PluginView, id: string) {
  if (onlyInstructionsNow(entry, plugin) || !view.canWrite || view.switchProblem || entry.stale || entry.problem || plugin.gone) return {};
  const sw = entry.switches?.[plugin.name], record = sw?.entry;
  if (!sw) return {};
  const key = pluginKey(entry.source, plugin.name);
  const has = (tool: HarnessId) => !record?.except.includes(tool);
  const can = (tool: HarnessId) => !!sw.tools[tool]?.takes || sw.tools[tool]?.has === 'whole' || sw.tools[tool]?.has === 'items';
  const possible = view.tools.filter(can);
  if (!possible.length) return {};
  const draft = market.scope;
  const open = draft?.visit === app.visit && draft.id === id && draft.key === key;
  const stopped = viewStopped(view) || pluginBusy(entry.source, plugin.name);
  const all = !record?.fixed && !record?.except.length;
  const close = () => { market.scope = undefined; focus(id); };
  const save = (scope: HarnessId[] | 'all') => {
    market.scope = undefined;
    turnPlugin(entry, plugin.name, 'on', undefined, undefined, undefined, scope);
  };
  const control = h('span.plugin-actions.plugin-placement', {},
    all ? h('span', {}, 'All compatible tools') : null,
    button({ label: all ? 'Only in…' : 'Only in ' + (toolList(view.tools.filter(has)) || 'other tools') + '…', name: 'Only in… for ' + plugin.name, id, variant: 'link', size: 'micro', disabled: stopped,
      attrs: { 'aria-expanded': String(open) }, onclick: event => {
        event.stopPropagation();
        if (open) return close();
        market.scope = { visit: app.visit, key, id, tools: new Set(possible.filter(has)) };
        focus(id + '-choices');
      } }),
    !all && !open ? button({ label: 'Sync to all', id: id + '-all', variant: 'link', size: 'micro', disabled: stopped,
      attrs: { title: 'Turn on in all compatible managed tools, including future tools.' },
      onclick: event => { event.stopPropagation(); save('all'); } }) : null);
  if (!open) return { control };
  const selected = possible.filter(tool => draft.tools.has(tool));
  const panel = h('div.plugin-review', { id: id + '-choices', tabindex: '-1', role: 'group', 'aria-label': 'Only in for ' + plugin.name,
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } } },
    h('strong', {}, 'Enable ' + plugin.name + ' only in selected tools'),
    h('div.plugin-choices', {}, view.tools.map(tool => h('label', { title: sw.tools[tool]?.held },
      h('input', { type: 'checkbox', id: id + '-' + tool, checked: selected.includes(tool), disabled: !can(tool), onchange: () => {
        if (draft.tools.has(tool)) draft.tools.delete(tool); else draft.tools.add(tool);
        focus(id + '-' + tool);
      } }), names[tool], h('span', {}, !can(tool) ? 'Unavailable' : takesPlugins(tool) ? 'Whole plugin' : 'Supported items')))),
    h('span', {}, 'Other managed copies turn off. New tools stay out until you choose Sync to all.'),
    h('div.plugin-actions', {},
      button({ label: 'Enable only here', variant: 'primary', size: 'small', id: id + '-save', disabled: stopped || !selected.length, onclick: () => save(selected) }),
      button({ label: 'Sync to all', size: 'small', id: id + '-all', disabled: stopped, onclick: () => save('all') }),
      button({ label: 'Cancel', size: 'small', id: id + '-cancel', onclick: close })));
  return { control, panel };
}

/** One version statement per actual native copy. Linked files have no independently recorded plugin version. */
export function pluginFacts(view: PluginsView, { entry, plugin }: MarketPlugin) {
  const name = plugin.name, sw = entry.switches?.[name], items = entry.items?.[name];
  const detail = shownDetail(pluginKey(entry.source, name));
  const available = versionToCompare(plugin, detail);
  const copies: string[] = [], linked: string[] = [], exceptions: string[] = [];
  for (const tool of view.tools) {
    const state = stateOf(entry, name, tool), label = names[tool], owed = sw?.tools[tool];
    const alone = sw?.entry?.alone?.[tool];
    if (state.state === 'installed') copies.push(label + ' ' + (state.version || 'version unknown') + (state.off ? ' (off)' : ''));
    const links = items?.onNames?.[tool]?.filter(item => !item.yours);
    if (links?.length) linked.push(label + ' (' + links.length + (sw?.entry?.selective?.includes(tool) ? ' selected' : '') + ')');
    else if (alone?.length) linked.push(label + ' · individual items');
    if (items?.onNames?.[tool]?.some(item => item.yours)) exceptions.push(label + ' · independent copy');
    if (items?.keptOut?.[tool]) exceptions.push(label + ' · items off in tool');
    if (sw?.entry?.except.includes(tool) && !alone) exceptions.push(label + ' excluded');
    if (owed?.act === 'plugin-off') exceptions.push(label + ' still on');
    if (state.state === 'installed' && !state.live && !state.directory && !view.clis[tool]) exceptions.push(label + ' · installer unavailable');
    if (state.state === 'held' || state.state === 'not-known') exceptions.push(label + ' · ' + state.reason);
    else if (owed?.has === 'unknown') exceptions.push(label + ' unknown');
    else if (owed?.held || owed?.background || owed?.offElsewhere || owed?.act === 'install' || owed?.act === 'install-items') {
      exceptions.push(markOf(view, entry, plugin, tool, available).words);
    }
    if (copyStale(entry, name, tool, available, detail)) exceptions.push(label + ' · files differ');
  }
  const status = entry.problem || entry.stale || items?.problem || detail?.problem ? 'Source unavailable' : plugin.gone ? 'No longer offered'
    : available ? 'Available ' + available : 'Available version unknown';
  const restored = items?.lines?.filter(line => line.restored).map(line => line.name) ?? [];
  return h('div.plugin-facts', {},
    h('div', {}, [copies.length && 'Whole plugin · ' + andList(copies), linked.length && 'Linked items · ' + andList(linked), status].filter(Boolean).join('   ·   ')),
    exceptions.length ? h('div.plugin-exceptions', {}, exceptions.join(' · ')) : null,
    restored.length ? h('div.plugin-exceptions', {}, 'Earlier version restored · ' + andList(restored) + '. Still linked for future changes.') : null);
}

/** A review names the whole-plugin and linked effects before Apply, including siblings and hidden rows. */
export function reviewUpdates(view: PluginsView, list: MarketPlugin[], id: string, title?: string) {
  const plans = list.map(pair => ({ ...pair, ops: updateOps(view, pair.entry, pair.plugin) })).filter(plan => plan.ops.length);
  if (!plans.length || !view.canWrite) return null;
  const ops = plans.flatMap(plan => plan.ops);
  const signature = JSON.stringify(plans.map(({ entry, plugin, ops }) => [ops, plugin.version, entry.states[plugin.name], entry.items?.[plugin.name]?.lines]));
  const review = market.review, open = review?.id === id && review.visit === app.visit;
  const changed = open && signature !== review.signature;
  const cancel = () => { market.review = undefined; focus(id); };
  const bulk = plans.length > 1;
  return h('div.plugin-update-actions', {},
    button({ id, label: bulk ? 'Review all ' + plans.length + ' updates' : 'Review update', size: 'small', disabled: acting() || pluginUpdates.asked,
      attrs: { 'aria-expanded': String(open), title }, onclick: event => {
        event.stopPropagation();
        if (open && !changed) return cancel();
        market.review = { id, visit: app.visit, signature }; focus(id + '-review');
      } }),
    open ? h('div.plugin-review', { tabindex: '-1', id: id + '-review', role: 'group', 'aria-label': 'Review plugin updates',
      onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); } } },
      plans.map(plan => {
        const { whole, items } = updateReach(plan.ops);
        const lines = plan.entry.items?.[plan.plugin.name]?.lines ?? [];
        const changes = lines.filter(line => ['going', 'update', 'deleted'].includes(line.state) || line.canCreate)
          .map(line => line.name + (line.state === 'going' ? ' (turn off)' : line.restored ? ' (replace restored copy)' : line.state === 'deleted' ? ' (bring back)' : ''));
        const places = plan.ops.filter(op => op.action === 'update-items' && (plan.entry.items?.[plan.plugin.name]?.on[op.tool]
          || plan.entry.switches?.[plan.plugin.name]?.entry?.alone?.[op.tool])).map(op => op.tool);
        return h('div', {}, bulk ? [h('strong', {}, identity(plan)), pluginFacts(view, plan)] : null,
          whole.length ? h('div', {}, 'Update the whole plugin in ' + andList(whole) + '. This can’t be undone.') : null,
          items ? h('div', {}, 'Refresh linked items' + (places.length ? ' in ' + toolList(places) : '') + (changes.length ? ' · ' + andList(changes) : '') + '. Saved item versions can be restored.') : null);
      }),
      changed ? h('strong.plugin-exceptions', {}, 'The update changed. Review it again.') : null,
      h('div.plugin-actions', {},
        button({ id: id + '-apply', size: 'small', label: bulk ? 'Apply all ' + plans.length + ' updates' : 'Apply update', variant: 'primary',
          disabled: acting() || changed || pluginUpdates.asked, onclick: () => { market.review = undefined; void applyPluginOps(ops); } }),
        button({ id: id + '-cancel', size: 'small', label: 'Cancel', onclick: cancel }))) : null);
}

export function installedPage(view: PluginsView, all: MarketPlugin[]) {
  const find = market.installedFind, match = find.trim().toLowerCase();
  const shown = all.filter(pair => (identity(pair) + ' ' + pluginTitle(pair.plugin)).toLowerCase().includes(match));
  const checked = checkedWords(pluginUpdates.view);
  return h('section.installed-plugins', {},
    h('div.plugin-actions', {},
      h('input.market-find', { type: 'search', id: 'installed-find', value: find, placeholder: 'Find installed plugins', 'aria-label': 'Find installed plugins',
        oninput: (event: Event) => { market.installedFind = (event.target as HTMLInputElement).value; rerender(); } }),
      checked ? h('span', { role: 'status' }, checked.text) : null),
    view.listUnread || view.switchProblem ? h('div.plugin-exceptions', {}, view.switchProblem || 'Some marketplace lists couldn’t be read.') : null,
    shown.map(pair => {
      const { entry, plugin } = pair, id = view.marketplaces.indexOf(entry) + '-' + plugin.name;
      const scope = placement(view, entry, plugin, 'installed-scope-' + id);
      const failures = pluginUpdates.view?.failed.filter(line => line.source === entry.source && line.plugin === plugin.name) ?? [];
      return h('article.installed-plugin', { 'data-installed-plugin': plugin.name },
        h('div.plugin-actions', {},
          pluginSwitch(view, entry, plugin, 'pswitch-' + id),
          h('button.installed-name', { type: 'button', id: 'installed-open-' + id, onclick: () => browse({ source: entry.source, plugin: plugin.name }) }, pluginTitle(plugin), ' ›'),
          scope.control, clickNote(entry, plugin.name, true)),
        h('div.plugin-origin', {}, identity(pair)), pluginFacts(view, pair),
        failures.map(line => h('div.plugin-exceptions', {}, 'Automatic update failed · ' + line.text)),
        scope.panel, reviewUpdates(view, [pair], 'installed-update-' + id));
    }),
    !shown.length ? h('p.empty', {}, find ? 'No installed plugin matches.' : 'No installed plugins here. Browse marketplaces to choose one.') : null);
}

/** In-place update status for an opened Library skill. */
export function supplier(view: PluginsView, pair: MarketPlugin, id: string) {
  const last = market.lastRun;
  const results = last?.done.filter(op => op.source === pair.entry.source && op.plugin === pair.plugin.name
    && (op.action === 'update' || op.action === 'update-items')) ?? [];
  const checked = pluginUpdates.view?.checked;
  return h('div.plugin-supplier', {},
    h('div.plugin-origin', {}, identity(pair)),
    pluginFacts(view, pair),
    h('div', {}, automation(), checked ? ' · Checked ' + dayAndTime(new Date(checked.at).toISOString()) : ''),
    h('div.plugin-actions', {}, checkControl(id + '-check'), reviewUpdates(view, [pair], id + '-update')),
    results.length ? h('div', { role: 'status' }, resultSentence(resultLines(results), false), ' ', runReloads().text) : null);
}
