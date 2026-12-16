// The source summary on an opened skill. A recorded link or a tool's exact install can supply it.
// Version history explains a detached copy but never authorizes an update. Files use the row's reader.
import { state as app } from './app.ts';
import { button, h } from './dom.ts';
import { fileButton, setFile, type FilePlace } from './filepanel.ts';
import type { ItemRow } from './itemrow.ts';
import { fromLinkSinceTakeIn, takenBack, type LibraryItem } from './library.ts';
import { checkControl, supplier } from './pluginjourney.ts';
import { resolvePluginTarget } from './pluginresolve.ts';
import type { PluginRow } from './pluginrows.ts';
import { compareSkillFiles, market, toggleOpened, wantView } from './pluginstate.ts';
import { pluginMarketOf, pluginOf } from './sourcelink.ts';
import { sameSource, sourceKey } from './values.ts';

export function skillSupplier(t: FilePlace, row: PluginRow | ItemRow, id: string, item?: LibraryItem, canPlace = false) {
  if (row.kind !== 'skill' && row.kind !== 'skills') return null;
  const native = 'installs' in row;
  const link = !native && row.fromSource?.link || '';
  const recorded = pluginOf(link);
  const through = (native ? Object.values(row.installs) : Object.values(row.plugin ?? {})).filter(copy => copy !== undefined);
  const old = !recorded && item?.versions?.find(version => version.from.link && pluginOf(version.from.link)
    && fromLinkSinceTakeIn(item, version.from.link))?.from.link;
  const file = () => !t.embedded && fileButton(t, row) ? button({ variant: 'link', size: 'small', id: id + '-file', label: 'Read SKILL.md',
    onclick: event => setFile(t, row, undefined, false, event) }) : null;
  const local = old ? 'Edited locally · independent copy from ' + pluginOf(old) + '@' + pluginMarketOf(old) : '';
  if (!native && recorded && row.fromSource?.removed) return h('div.plugin-actions.plugin-skill', { id },
    h('strong', {}, 'Removed by ' + recorded + '. This copy no longer follows plugin updates.'), file());
  if (!native && !recorded && !through.length) return local
    ? h('div.plugin-actions.plugin-skill', { id }, h('strong', {}, local + '. Plugin updates leave it alone.'), file()) : null;

  wantView(app.home?.readId);
  const view = market.view;
  const target = !native && recorded ? resolvePluginTarget(view, row, item) : undefined;
  const plugin = native ? row.plugin : recorded ?? through[0]?.plugin;
  const name = native ? row.marketName : pluginMarketOf(link) ?? (through[0] && 'marketplace' in through[0] ? through[0].marketplace : undefined);
  const sources = new Set(through.map(copy => copy.source).filter((s): s is string => !!s).map(source => sourceKey(source)));
  const ids = new Set(through.map(copy => copy.plugin + '@' + ('marketName' in copy ? copy.marketName : copy.marketplace)));
  const listed = view?.marketplaces.filter(entry => entry.name === name && entry.plugins.some(p => p.name === plugin)) ?? [];
  const from = recorded ? target?.source : through.find(copy => copy.source)?.source;
  const candidates = from ? listed.filter(entry => sameSource(entry.source, from)) : listed;
  const unknownSource = !from && (view?.marketplaces.filter(entry => entry.name === name).length ?? 0) > 1;
  const ambiguous = unknownSource || (recorded ? !target && listed.length > 0 : sources.size > 1 || ids.size > 1 || candidates.length > 1);
  const entry = !ambiguous && candidates.length === 1 ? candidates[0] : undefined;
  const offering = entry?.plugins.find(p => p.name === plugin);
  if (entry && offering) compareSkillFiles(entry.source, offering.name);
  const line = plugin && entry?.items?.[plugin]?.lines?.find(each => each.kind === 'skill' && each.key === row.key);
  const restored = recorded && item && takenBack(item, link);
  const edited = recorded && item && ((!native && !!row.edited?.length) || (line && line.localEdit) || (!restored && item.seen && item.seen !== item.hash));
  const source = [plugin, name].filter(Boolean).join('@');
  const relation = edited ? 'Edited locally · plugin updates leave your copy alone'
    : restored ? 'Restored earlier version · follows future changes from ' + plugin
    : recorded ? 'Follows ' + plugin
    : native ? 'From ' + plugin + (canPlace ? ' · Available separately' : '')
    : (local || (link ? 'Different source · ' + link : 'Independent copy')) + ' · also supplied by ' + source;
  const issue = ambiguous ? 'Source ambiguous' : market.read.state === 'reading' ? 'Reading source…'
    : !entry || !offering || entry.problem || entry.stale || market.read.state === 'failed' ? 'Source unavailable' : undefined;
  const dense = (app.home?.sync?.managed?.length ?? 0) >= 4;
  const key = 'supplier-' + id, expanded = !dense || market.opened.has(key);
  return h('div.plugin-skill' + (dense ? '.plugin-skill-compact' : ''), { id },
    h('div.plugin-actions', {}, h('strong', {}, relation), file(),
      dense ? button({ label: issue || 'Versions & updates', variant: 'link', size: 'small', id: id + '-more',
        attrs: { 'aria-expanded': String(expanded) }, onclick: () => toggleOpened(key) }) : null),
    !expanded ? null : !issue && view && entry && offering ? supplier(view, { entry, plugin: offering }, id)
      : h('div.plugin-actions', {}, h('span.plugin-exceptions', {}, [issue, source, from].filter(Boolean).join(' · ')), checkControl(id + '-check')));
}
