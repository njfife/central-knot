// Installed plugins across marketplaces, fixed destinations, and the update review shared by Plugins and
// opened skills. pluginstatus.ts owns eligibility, pluginparts.ts owns updateOps and pluginstate.ts runs the work.
import { acting, announce, rerender, state as app } from './app.ts';
import { button, h, toggle } from './dom.ts';
import { dayAndTime } from './model.ts';
import { clickNote, markOf, pluginSwitch, pluginTitle, updateOps, updateReach } from './pluginparts.ts';
import { pluginKey } from './pluginplan.ts';
import { applyPluginOps, browse, market, onlyInstructionsNow, pluginBusy, showInstalled, shownDetail, turnPlugin, updateSupplier } from './pluginstate.ts';
import { activeAlone, activeAloneLines, copyStale, itemRecipients, pluginCoverage, remainingCompatItems, reviewOf, stateOf, syncAllCoverageSummary, versionToCompare, viewStopped, type MarketPlugin } from './pluginstatus.ts';
import { groupBy } from './model.ts';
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

// Failed requests and inactive item-only records stay in the list for recovery but never count as
// confirmed. Count disabled whole installs, and individual items only while placed.
export function hasPlacement(view: PluginsView, { entry, plugin }: MarketPlugin) {
  return view.tools.some(tool => {
    const state = stateOf(entry, plugin.name, tool);
    if (state.state === 'installed' || (state.state === 'not-known' && state.ambiguous)) return true;
    if (takesPlugins(tool)) return activeAlone(entry, plugin.name, tool);
    return entry.items?.[plugin.name]?.onNames?.[tool]?.some(item => !item.yours);
  });
}

/** Installed copies, uncertain installs and managed placements, including item-only and disabled plugins. */
export function installedList(view: PluginsView): MarketPlugin[] {
  const seen = new Set<string>();
  return view.marketplaces.flatMap(entry => entry.plugins.filter(({ name }) => {
    const sw = entry.switches?.[name]?.entry;
    const copies = view.tools.filter(tool => {
      const state = stateOf(entry, name, tool);
      const nativeId = state.state === 'not-known' ? state.ambiguous?.id : state.state === 'installed' ? state.directory : undefined;
      if (!nativeId) return state.state === 'installed' || state.state === 'not-known';
      const key = tool + '/' + nativeId;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return copies.length || sw?.on || entry.items?.[name]?.lines?.some(line => ['linked', 'update', 'going'].includes(line.state));
  }).map(plugin => ({ entry, plugin }))).sort((a, b) => pluginTitle(a.plugin).localeCompare(pluginTitle(b.plugin)));
}

let saving = false;
async function choosePluginUpdates(on: boolean) {
  if (saving) return;
  saving = true;
  rerender();
  try {
    await window.centralKnot.setPluginUpdates(on);
    announce(automation() + '.');
  } catch { announce('Couldn’t save automatic plugin updates. Try again.'); }
  finally { saving = false; rerender(); }
}

export function pluginBar(count: number) {
  const mode = (installed: boolean, text: string, id: string) => h('button.market-tab' + (market.installed === installed ? '.selected' : ''), {
    type: 'button', id, 'aria-pressed': String(market.installed === installed), onclick: () => showInstalled(installed),
  }, text);
  const status = pluginUpdates.view;
  return h('div.plugin-bar', {},
    h('div.plugin-actions', {}, mode(true, 'Installed (' + count + ')', 'plugins-installed'), mode(false, 'Marketplaces', 'plugins-browse')),
    h('div.plugin-actions', {}, status ? h('label.plugin-auto-control', {}, automation(),
      toggle({ on: status.on, label: 'Update plugins automatically', id: 'plugins-auto', disabled: saving || status.checking, attrs: { title: 'Whole-plugin updates can’t be undone.' },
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
    document.getElementById(id)?.focus({ preventScroll: true });
    turnPlugin(entry, plugin.name, 'on', undefined, undefined, undefined, scope);
  };
  const destinations = possible.filter(has);
  const label = destinations.length > 1 ? destinations.length + ' tools' : toolList(destinations) || 'other tools';
  const detail = shownDetail(key);
  const cov = pluginCoverage(view, entry, plugin, false, detail);
  const covOf = (tool: HarnessId) => cov.find(c => c.tool === tool);
  const indiv = cov.filter(c => c.mode === 'individual-only');
  // Omit the batch Put shortcut once loaded detail confirms zero remaining eligible items (accounting for conflicts and active standalone copies).
  const placeable = indiv.filter(c => {
    if (!c.canPlaceAlone) return false;
    const rem = remainingCompatItems(entry, plugin, c.tool, detail, app.home);
    if (rem !== undefined) return rem > 0;
    return true;
  }).map(c => c.tool);
  const syncTip = syncAllCoverageSummary(view, entry, plugin, false, detail);
  const alreadySyncedAll = all && !!record?.on;
  const stillOwesInstall = possible.some(tool => sw.tools[tool]?.act === 'install' || sw.tools[tool]?.act === 'install-items' || sw.tools[tool]?.act === 'plugin-on');
  const control = h('span.plugin-actions.plugin-placement', {},
    alreadySyncedAll ? h('span.plugin-all', { title: syncTip }, indiv.length ? 'All plugin-compatible tools' : 'All compatible tools') : null,
    button({ label: record?.fixed ? 'Only in ' + label + '…' : 'Only in…', name: 'Only in… for ' + plugin.name, id, variant: 'link', size: 'micro', disabled: stopped,
      attrs: { 'aria-expanded': String(open), title: syncTip }, onclick: event => {
        event.stopPropagation();
        if (open) return close();
        market.scope = { visit: app.visit, key, id, tools: new Set(possible.filter(has)) };
        focus(id + '-choices');
      } }),
    !all && !open ? button({ label: 'Sync to all', id: id + '-all', variant: 'link', size: 'micro', disabled: stopped,
      attrs: { title: syncTip, 'aria-description': syncTip },
      onclick: event => { event.stopPropagation(); save('all'); } }) : null);
  if (!open) return { control };
  const selected = possible.filter(tool => draft.tools.has(tool));
  const indivNote = indiv.length
    ? [...groupBy(indiv, c => c.shortWhy ?? c.why ?? 'unavailable').values()].map(group => {
      const why = group[0]!.shortWhy ?? group[0]!.why;
      return `${toolList(group.map(c => c.tool))} take compatible individual items only${why ? ` (${why})` : ''}.`;
    }).join(' ')
    : '';
  const panel = h('div.plugin-review', { id: id + '-choices', tabindex: '-1', role: 'group', 'aria-label': 'Only in for ' + plugin.name,
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } } },
    h('strong', {}, 'Enable ' + plugin.name + ' only in selected tools'),
    h('div.plugin-choices', {}, view.tools.map(tool => {
      const tc = covOf(tool);
      const why = tc?.why ?? sw.tools[tool]?.held;
      const roleTag = !can(tool)
        ? (tc?.mode === 'individual-only' ? (tc.aloneCount ? `Individual items (${tc.aloneCount} on)` : 'Individual items only') : 'Unavailable')
        : takesPlugins(tool) ? 'Whole plugin' : 'Supported items';
      return h('label', why ? { title: why } : {},
        h('input', { type: 'checkbox', id: id + '-' + tool, checked: selected.includes(tool), disabled: !can(tool), onchange: () => {
          if (draft.tools.has(tool)) draft.tools.delete(tool); else draft.tools.add(tool);
          focus(id + '-' + tool);
        } }), names[tool], h('span', {}, roleTag));
    })),
    indivNote ? h('span.plugin-compat-note', {}, indivNote) : null,
    h('span', {}, record?.on ? `Other managed copies turn off${indiv.some(c => c.aloneCount > 0) ? ' (standalone individual items stay)' : ''}. ` : '', 'New tools stay out until you choose Sync to all.'),
    h('div.plugin-actions', {},
      button({ label: 'Enable only here', variant: 'primary', size: 'small', id: id + '-save', disabled: stopped || !selected.length, onclick: () => save(selected) }),
      button({ label: 'Sync to all', size: 'small', id: id + '-all', disabled: stopped || (alreadySyncedAll && !stillOwesInstall),
        attrs: { title: alreadySyncedAll && !stillOwesInstall ? 'Already synced to all compatible managed tools.' : syncTip },
        onclick: () => save('all') }),
      placeable.length ? button({
        label: `Put compatible items in ${toolList(placeable)}`, size: 'small', id: id + '-compat-place', disabled: stopped,
        attrs: { title: `Places compatible individual items of ${plugin.name} in ${toolList(placeable)}. Personal copies stay untouched; Undo reverses it.` },
        onclick: () => {
          market.scope = undefined;
          document.getElementById(id)?.focus({ preventScroll: true });
          turnPlugin(entry, plugin.name, 'place-items', placeable.length === 1 ? placeable[0] : undefined, undefined, undefined, placeable.length > 1 ? placeable : undefined);
        },
      }) : null,
      button({ label: 'Cancel', size: 'small', id: id + '-cancel', onclick: close })));
  return { control, panel };
}

/** One version statement per actual native copy. Linked files have no independently recorded plugin version. */
export function pluginFacts(view: PluginsView, { entry, plugin }: MarketPlugin, onSkill = false) {
  const name = plugin.name, sw = entry.switches?.[name], items = entry.items?.[name];
  const detail = shownDetail(pluginKey(entry.source, name));
  const available = versionToCompare(plugin, detail);
  const copies: string[] = [], linked: string[] = [], exceptions: string[] = [];
  const heldGroups = new Map<string, HarnessId[]>();
  for (const tool of view.tools) {
    const state = stateOf(entry, name, tool), label = names[tool], owed = sw?.tools[tool];
    const aloneOn = activeAloneLines(entry, name, tool);
    if (state.state === 'not-known' && state.ambiguous) copies.push(label + ' ' + (state.ambiguous.version || 'version unknown'));
    if (state.state === 'installed') copies.push(label + ' ' + (state.version || 'version unknown')
      + (state.directory ? ' · ' + state.directory : '') + (state.off ? ' (off)' : ''));
    const links = items?.onNames?.[tool]?.filter(item => !item.yours);
    if (links?.length) linked.push(label + ' (' + links.length + (sw?.entry?.selective?.includes(tool) ? ' selected' : '') + ')');
    else if (aloneOn.length) linked.push(`${label} (${aloneOn.length} individual)`);
    if (items?.onNames?.[tool]?.some(item => item.yours)) exceptions.push(label + ' · independent copy');
    if (items?.keptOut?.[tool]) exceptions.push(label + ' · items off in tool');
    if (sw?.entry?.except.includes(tool) && !activeAlone(entry, name, tool) && (owed?.takes || owed?.has === 'whole' || owed?.has === 'items')) exceptions.push(label + ' excluded');
    if (owed?.act === 'plugin-off' || owed?.act === 'remove-items') exceptions.push(label + ' still on');
    if (state.state === 'installed' && !state.live && !state.directory && !view.clis[tool]) exceptions.push(label + ' · installer unavailable');
    if (state.state === 'held' || state.state === 'not-known') exceptions.push(label + ' · ' + state.reason);
    else if (owed?.has === 'unknown') exceptions.push(label + ' unknown');
    else if (owed?.held) {
      const bare = owed.held;
      const list = heldGroups.get(bare);
      if (list) list.push(tool); else heldGroups.set(bare, [tool]);
    } else if (owed?.background || owed?.offElsewhere || owed?.act === 'install' || owed?.act === 'install-items') {
      exceptions.push(markOf(view, entry, plugin, tool, available).words);
    }
    if (copyStale(entry, name, tool, available, detail)) exceptions.push(label + ' · files differ');
  }
  for (const [why, tools] of heldGroups) {
    exceptions.push(tools.length === 1 ? markOf(view, entry, plugin, tools[0]!, available).words : `${toolList(tools)}: ${why}`);
  }
  const status = entry.problem || entry.stale ? 'Source unavailable' : plugin.gone ? 'No longer offered'
    : items?.problem || detail?.problem ? 'Plugin files unavailable'
    : available ? 'Available ' + available : 'Available version unknown';
  const restored = items?.lines?.filter(line => line.restored).map(line => line.name) ?? [];
  return h('div.plugin-facts', {},
    h('div', {}, [copies.length && 'Whole plugin · ' + andList(copies), linked.length && 'Linked items · ' + andList(linked), status].filter(Boolean).join('   ·   ')),
    exceptions.length ? h('div.plugin-exceptions', {}, exceptions.join(' · ')) : null,
    !onSkill && restored.length ? h('div.plugin-exceptions', {}, 'Earlier version restored · ' + andList(restored) + '. Still linked for future changes.') : null);
}

/** A review names the whole-plugin and linked effects before Apply, including siblings and hidden rows. */
export function reviewUpdates(view: PluginsView, list: MarketPlugin[], id: string, title?: string, skill = false) {
  const plans = list.map(pair => ({ ...pair, ops: updateOps(view, pair.entry, pair.plugin) })).filter(plan => plan.ops.length);
  if (!plans.length || !view.canWrite) return null;
  const ops = plans.flatMap(plan => plan.ops);
  const signature = JSON.stringify(plans.map(({ entry, plugin, ops }) => [ops, reviewOf(view, entry, plugin.name, shownDetail(pluginKey(entry.source, plugin.name)))]));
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
        const detail = shownDetail(pluginKey(plan.entry.source, plan.plugin.name));
        const reinstall = plan.ops.some(op => op.action === 'update'
          && copyStale(plan.entry, plan.plugin.name, op.tool, versionToCompare(plan.plugin, detail), detail));
        const lines = plan.entry.items?.[plan.plugin.name]?.lines ?? [];
        const changes = lines.filter(line => ['going', 'update', 'deleted'].includes(line.state) || line.canCreate)
          .map(line => {
            const effect = line.state === 'going' ? 'Turn off' : line.restored ? 'Replace restored copy of' :
              line.state === 'deleted' ? 'Bring back' : line.canCreate ? 'Add' : 'Update';
            const where = toolList(itemRecipients(view, plan.entry, plan.plugin.name, line));
            return h('div', {}, effect + ' ' + line.name + ' · ' + (where || 'Library only'));
          });
        return h('div', {}, bulk ? [h('strong', {}, identity(plan)), pluginFacts(view, plan)] : null,
          whole.length ? h('div', {}, 'Update the whole plugin in ' + andList(whole) + '. This can’t be undone.') : null,
          reinstall ? h('div.plugin-exceptions', {}, 'If the files still differ, the tool may uninstall and reinstall this plugin.') : null,
          items ? h('div', {}, changes, 'Saved versions of linked items can be restored.') : null);
      }),
      changed ? h('strong.plugin-exceptions', {}, 'The update changed. Review it again.') : null,
      h('div.plugin-actions', {},
        button({ id: id + '-apply', size: 'small', label: bulk ? 'Apply all ' + plans.length + ' updates' : 'Apply update', variant: 'primary',
          disabled: acting() || changed || pluginUpdates.asked, onclick: () => {
            market.review = undefined;
            if (skill) void updateSupplier(ops);
            else void applyPluginOps(ops, false, undefined, true);
          } }),
        button({ id: id + '-cancel', size: 'small', label: 'Cancel', onclick: cancel }))) : null);
}

export function installedPage(view: PluginsView, all: MarketPlugin[]) {
  const find = market.installedFind, match = find.trim().toLowerCase();
  const shown = all.filter(pair => (identity(pair) + ' ' + pluginTitle(pair.plugin)).toLowerCase().includes(match));
  const checked = checkedWords(pluginUpdates.view);
  const updates = shown.filter(pair => updateOps(view, pair.entry, pair.plugin).length);
  const confirmed = shown.filter(pair => hasPlacement(view, pair));
  const other = shown.filter(pair => !hasPlacement(view, pair));
  return h('section.installed-plugins', {},
    h('div.plugin-actions', {},
      h('input.market-find', { type: 'search', id: 'installed-find', value: find, placeholder: 'Find installed plugins', 'aria-label': 'Find installed plugins',
        oninput: (event: Event) => { market.installedFind = (event.target as HTMLInputElement).value; rerender(); } }),
      checked ? h('span', { role: 'status' }, checked.text) : null),
    updates.length > 1 ? reviewUpdates(view, updates, 'installed-bulk') : null,
    view.listUnread || view.switchProblem ? h('div.plugin-exceptions', {}, view.switchProblem || 'Some marketplace lists couldn’t be read.') : null,
    [...confirmed, ...other].map(pair => {
      const { entry, plugin } = pair, id = view.marketplaces.indexOf(entry) + '-' + plugin.name;
      const ambiguous = view.tools.some(tool => {
        const state = stateOf(entry, plugin.name, tool);
        return state.state === 'not-known' && state.ambiguous;
      });
      const scope = ambiguous ? {} : placement(view, entry, plugin, 'installed-scope-' + id);
      const failures = pluginUpdates.view?.failed.filter(line => line.source === entry.source && line.plugin === plugin.name) ?? [];
      return h('article.installed-plugin', { 'data-installed-plugin': plugin.name },
        pair === other[0] ? h('strong', {}, 'Off or unconfirmed placements') : null,
        h('div.plugin-actions', {},
          ambiguous ? null : pluginSwitch(view, entry, plugin, 'pswitch-' + id),
          h('button.installed-name', { type: 'button', id: 'installed-open-' + id, onclick: () => browse({ source: entry.source, plugin: plugin.name }) }, pluginTitle(plugin), ' ›'),
          scope.control, clickNote(entry, plugin.name, true)),
        h('div.plugin-origin', {}, ambiguous ? 'Possible source · ' + identity(pair) : identity(pair)), pluginFacts(view, pair),
        failures.map(line => h('div.plugin-exceptions', {}, 'Automatic update failed · ' + line.text)),
        scope.panel, reviewUpdates(view, [pair], 'installed-update-' + id));
    }),
    !shown.length ? h('p.empty', {}, find ? 'No installed plugin matches.' : 'No installed plugins here. Browse marketplaces to choose one.') : null);
}

/** In-place update status for an opened Library skill. */
export function supplier(view: PluginsView, pair: MarketPlugin, id: string) {
  const last = market.skillResult;
  const result = last?.key === pluginKey(pair.entry.source, pair.plugin.name) && last.visit === app.visit && last.readId === app.home?.readId ? last.text : undefined;
  const checked = pluginUpdates.view?.checked;
  return h('div.plugin-supplier', {},
    h('div.plugin-origin', {}, identity(pair)),
    pluginFacts(view, pair, true),
    h('div', {}, automation(), checked ? ' · Checked ' + dayAndTime(new Date(checked.at).toISOString()) : ''),
    h('div.plugin-actions', {}, checkControl(id + '-check'), reviewUpdates(view, [pair], id + '-update', undefined, true)),
    result ? h('div', { role: 'status' }, result) : null);
}
