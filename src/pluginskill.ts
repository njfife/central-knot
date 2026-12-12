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
import { compareSkillFiles, market, wantView } from './pluginstate.ts';
import { pluginMarketOf, pluginOf } from './sourcelink.ts';
import { sameSource, sourceKey } from './values.ts';

export function skillSupplier(t: FilePlace, row: PluginRow | ItemRow, id: string, item?: LibraryItem) {
  if (row.kind !== 'skill' && row.kind !== 'skills') return null;
  const native = 'installs' in row;
  const link = !native && row.fromSource?.link || '';
  const recorded = pluginOf(link);
  const through = (native ? Object.values(row.installs) : Object.values(row.plugin ?? {})).filter(copy => copy !== undefined);
  const old = !recorded && item?.versions?.find(version => version.from.link && pluginOf(version.from.link)
    && fromLinkSinceTakeIn(item, version.from.link))?.from.link;
  const file = () => fileButton(t, row) ? button({ variant: 'link', size: 'small', id: id + '-file', label: 'Read SKILL.md',
    onclick: event => setFile(t, row, undefined, false, event) }) : null;
  const local = old ? 'Independent copy · previously from ' + pluginOf(old) + '@' + pluginMarketOf(old) : '';
  if (!native && !recorded && !through.length) return local
    ? h('div.plugin-actions.plugin-skill', {}, h('strong', {}, local + '. Plugin updates leave it alone.'), file()) : null;

  wantView(app.home?.readId);
  const view = market.view;
  const target = !native && recorded ? resolvePluginTarget(view, row, item) : undefined;
  const plugin = native ? row.plugin : recorded ?? through[0]?.plugin;
  const name = native ? row.marketName : pluginMarketOf(link) ?? Object.values(row.plugin ?? {})[0]?.marketplace;
  const sources = new Set(through.map(copy => copy.source).filter((s): s is string => !!s).map(source => sourceKey(source)));
  const ids = new Set(through.map(copy => copy.plugin + '@' + ('marketName' in copy ? copy.marketName : copy.marketplace)));
  const listed = view?.marketplaces.filter(entry => entry.name === name && entry.plugins.some(p => p.name === plugin)) ?? [];
  const from = recorded ? target?.source : through.find(copy => copy.source)?.source;
  const candidates = from ? listed.filter(entry => sameSource(entry.source, from)) : listed;
  const ambiguous = recorded ? !target && listed.length > 0 : sources.size > 1 || ids.size > 1 || candidates.length > 1;
  const entry = !ambiguous && candidates.length === 1 ? candidates[0] : undefined;
  const offering = entry?.plugins.find(p => p.name === plugin);
  if (entry && offering) compareSkillFiles(entry.source, offering.name);
  const line = plugin && entry?.items?.[plugin]?.lines?.find(each => each.kind === 'skill' && each.key === row.key);
  const restored = recorded && item && takenBack(item, link);
  const edited = recorded && item && (line && line.localEdit || (!restored && item.seen && item.seen !== item.hash));
  const source = [plugin, name].filter(Boolean).join('@');
  const relation = edited ? 'Edited locally · plugin updates leave your copy alone'
    : restored ? 'Restored earlier version · follows future changes from ' + plugin
    : recorded ? 'Follows ' + plugin
    : native ? 'Part of the whole plugin · ' + plugin
    : (local || (link ? 'Different source · ' + link : 'Independent copy')) + ' · also supplied by ' + source;
  const issue = ambiguous ? 'Source ambiguous' : market.read.state === 'reading' ? 'Reading source…'
    : !entry || !offering || entry.problem || offering.gone || market.read.state === 'failed' ? 'Source unavailable' : undefined;
  return h('div.plugin-skill', { id },
    h('div.plugin-actions', {}, h('strong', {}, relation), file()),
    !issue && view && entry && offering ? supplier(view, { entry, plugin: offering }, id)
      : h('div.plugin-actions', {}, h('span.plugin-exceptions', {}, [issue, source, from].filter(Boolean).join(' · ')), checkControl(id + '-check')));
}
