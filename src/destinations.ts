// Standalone skill and MCP destinations. matrix.ts supplies a live row and applies one ordinary Library click.
// The picker keeps edits local until Save. libraryrow.ts rowClicks.scope encodes them as the existing exceptions,
// librarypass.ts checks the previous choice and reads the selected source independently of the destinations.
import { brandMark } from './brand.ts';
import { button, h } from './dom.ts';
import type { ItemRow } from './itemrow.ts';
import type { LibraryItem } from './library.ts';
import { asksWhichCopy, rowClicks } from './libraryrow.ts';
import type { Change, HarnessId } from './types.ts';
import { harnessIds, sameTools, toolList, toolNames } from './words.ts';

interface Placement {
  row: ItemRow;
  item?: LibraryItem;
  tools: HarnessId[];
  readsFrom?: Partial<Record<HarnessId, HarnessId>>;
  id: string;
  disabled: boolean | string;
  preview(change: Change): string;
  apply(change: Change): void;
}

const nameOf = (row: ItemRow) => row.name ?? row.key;
const allowed = (except: HarnessId[]) => harnessIds.filter(tool => !except.includes(tool));

/** The setting is a destination, not a claim that a tool has loaded a skill or signed in to a server. */
export function scopeButton(place: Placement): HTMLElement {
  const { id, row, item, disabled } = place;
  const excluded = item?.except ?? [], selected = allowed(excluded);
  const scope = !excluded.length ? 'All tools' : !selected.length ? 'No tools'
    : selected.length === 1 ? `Sync to ${toolList(selected)}` : excluded.length === 1 ? `Except ${toolList(excluded)}` : `Sync to ${selected.length} tools`;
  const label = excluded.length ? `${scope}…` : 'Only in…';
  const destination = excluded.length ? (selected.length ? toolList(selected) : 'no tools') : 'all compatible managed tools, including future tools';
  const tip = `${nameOf(row)} · ${item && !item.on ? 'When turned on, sync' : 'Sync'} to ${destination}. Choose destinations.`;
  return h('span.item-scope', { 'data-scope': excluded.length ? 'limited' : 'all', title: tip },
    item && !excluded.length ? h('span.scope-default', {}, 'All tools') : null,
    button({ id, variant: 'link', size: 'small', label, disabled, name: `${label} Change where ${nameOf(row)} syncs`,
      attrs: { 'aria-haspopup': 'dialog', 'aria-description': tip },
      onclick: event => { event.stopPropagation(); openPicker(place); } }));
}

/** Only in… names the copies Central Knot controls. A reader can still use another tool's folder or a local copy. */
function effects({ row, item, tools, readsFrom }: Placement, selected: HarnessId[]): string {
  const out = tools.filter(tool => !selected.includes(tool));
  const removed = out.filter(tool => item?.on && item.applied[tool] && row.copies[tool]);
  const own = out.filter(tool => row.copies[tool] && !item?.applied[tool]);
  const readers = selected.flatMap(source => {
    const also = out.filter(tool => readsFrom?.[tool] === source || row.readBy?.[source]?.includes(tool));
    return also.length ? [`${toolList(also)} also ${also.length === 1 ? 'reads' : 'read'} ${toolNames[source]}’s folder.`] : [];
  });
  return [
    item && !item.on ? 'Stays off until you turn it on.' : '',
    removed.length ? `Removes synced copies from ${toolList(removed)}.` : '',
    own.length ? `Leaves local copies in ${toolList(own)}.` : '',
    ...readers,
  ].filter(Boolean).join(' ');
}

function toolState(row: ItemRow, tool: HarnessId): string {
  if (row.unseen?.[tool]) return 'Can’t read';
  if (row.plugin?.[tool]) return 'From plugin';
  if (row.cannot?.[tool]) return 'Unavailable';
  if (row.switchedOff?.includes(tool)) return 'Off in tool settings';
  if (row.readsFrom?.[tool]) return `Reads ${toolNames[row.readsFrom[tool]!]}’s copy`;
  if (row.anotherWay?.[tool]) return 'Shared or linked';
  return row.copies[tool] ? 'Has a copy' : '';
}

/** A native modal keeps keyboard focus and the draft across refreshes. The pass checks for an intervening change. */
function openPicker(place: Placement) {
  const { row, item, tools, id } = place, choose = !item && asksWhichCopy(row);
  const selected = new Set(item?.except.length ? tools.filter(tool => !item.except.includes(tool)) : []);
  let source: HarnessId | undefined;
  const change = (all = false) => rowClicks.scope(row, item, all ? 'all' : [...selected], source);
  const finish = (all: boolean) => {
    dialog.close();
    place.apply(change(all));
  };
  const save = button({ id: 'scope-save', variant: 'primary', label: item ? 'Save selection' : 'Add to selected', onclick: () => finish(false) }) as HTMLButtonElement;
  const all = button({ id: 'scope-all', variant: 'link', label: !item ? 'Add to all' : item.on ? 'Sync to all' : 'Use all tools',
    attrs: { title: 'Include future compatible tools automatically.' }, onclick: () => finish(true) }) as HTMLButtonElement;
  const note = h('p.scope-effect', { 'aria-live': 'polite' });
  const update = () => {
    const next = change();
    const unavailable = !choose && selected.size && [...selected].every(tool => row.unseen?.[tool] || row.cannot?.[tool]);
    const block = source && row.blocks?.[source]?.find(entry => selected.has(entry.tool as HarnessId));
    save.disabled = !selected.size || !!unavailable || (choose && !source) || !!block || !!(item && sameTools(item.except, next.except));
    all.disabled = (choose && !source) || !!(source && row.blocks?.[source]?.length) || !!item && !item.except.length;
    const problem = unavailable ? 'Select an available tool.' : block?.reason;
    note.textContent = [problem, !problem && selected.size ? effects(place, [...selected]) : '', save.disabled ? '' : place.preview(next)].filter(Boolean).join(' ');
    all.title = ['Include future compatible tools automatically.', all.disabled ? '' : place.preview(change(true))].filter(Boolean).join(' ');
  };
  const choices = tools.map(tool => {
    const state = toolState(row, tool);
    const check = h('input', { type: 'checkbox', value: tool, checked: selected.has(tool), 'aria-label': toolNames[tool],
      onchange: () => { if (check.checked) selected.add(tool); else selected.delete(tool); update(); } }) as HTMLInputElement;
    return h('label.scope-tool', { title: row.unseen?.[tool] ?? row.cannot?.[tool] ?? row.anotherWay?.[tool] },
      check, brandMark(tool, 16), toolNames[tool], state ? h('span', {}, state) : null);
  });
  const copies = choose ? h('fieldset', {}, h('legend', {}, 'Copies differ. Choose a source'),
    tools.filter(tool => row.hashes?.[tool] && !row.unseen?.[tool] && !row.cannot?.[tool]).map(tool =>
      h('label.scope-tool', {}, h('input', { type: 'radio', name: 'scope-source', value: tool,
        onchange: () => { source = tool; update(); } }), toolNames[tool], h('span', {}, row.versions?.[tool]?.text ?? '')))) : null;
  const dialog = h('dialog.destination-picker', { 'aria-labelledby': 'scope-title',
    onkeydown: (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
    },
    onclose: () => { dialog.remove(); document.getElementById(id)?.focus({ preventScroll: true }); } },
    h('h2', { id: 'scope-title' }, 'Where to sync ', h('span', {}, nameOf(row))),
    h('p', {}, 'Only selected tools get updates. New tools stay out.'),
    copies, h('fieldset', {}, h('legend', {}, 'Destinations'), choices),
    note,
    h('div.scope-actions', {}, all, button({ label: 'Cancel', onclick: () => dialog.close() }), save)) as HTMLDialogElement;
  update();
  document.body.append(dialog);
  dialog.showModal();
}

/** Report the saved scope separately from what reached disk. The existing result band also lists each failed write. */
export function destinationResult(name: string, change: Change, now: ItemRow | undefined, tools: HarnessId[], failed: HarnessId[]): string {
  if (!now || !sameTools(now.except as HarnessId[], change.except)) return `Couldn’t confirm the new destinations for ${name}.`;
  const selected = tools.filter(tool => !change.except.includes(tool));
  const scope = change.except.length ? toolList(selected) : 'all compatible tools';
  const saved = `${name} · Destinations set to ${scope}.`;
  if (!now.on) return `${saved} Off.`;
  const via = selected.filter(tool => now.anotherWay?.[tool] || now.plugin?.[tool]);
  const missing = selected.filter(tool => !via.includes(tool) && (!now.copies[tool] || now.cannot?.[tool] || now.unseen?.[tool]));
  const held = tools.filter(tool => failed.includes(tool) || missing.includes(tool));
  const other = tools.filter(tool => !selected.includes(tool) && (now.copies[tool] || now.loads?.[tool] || now.pluginOn?.includes(tool)));
  const off = selected.filter(tool => now.switchedOff?.includes(tool));
  return [saved, held.length ? `Not confirmed in ${toolList(held)}.` : '',
    off.length ? `Off in ${toolList(off)} settings.` : '',
    via.length ? `Provided separately in ${toolList(via)}.` : '',
    other.length ? `Other copies or shared access remain in ${toolList(other)}.` : ''].filter(Boolean).join(' ');
}
