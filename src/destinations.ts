// Standalone skill and MCP destinations. matrix.ts supplies a live row and applies one ordinary Library click.
// The picker keeps edits local until Save. libraryrow.ts rowClicks.scope encodes them as the existing exceptions,
// librarypass.ts checks the previous choice and reads the selected source independently of the destinations.
import { brandMark } from './brand.ts';
import { button, h } from './dom.ts';
import type { ItemRow } from './itemrow.ts';
import type { LibraryItem } from './library.ts';
import { asksWhichCopy, rowClicks } from './libraryrow.ts';
import { overClause } from './historyactions.ts';
import type { Change, HarnessId, HistoryEvent } from './types.ts';
import { harnessIds, sameTools, toolList, toolNames } from './words.ts';

interface Placement {
  row: ItemRow;
  item?: LibraryItem;
  tools: HarnessId[];
  readsFrom?: Partial<Record<HarnessId, HarnessId>>;
  id: string;
  disabled: boolean | string;
  preview(change: Change): string;
  apply(change: Change): string | undefined;
}

const nameOf = (row: ItemRow) => row.name ?? row.key;

/** The setting is a destination, not a claim that a tool has loaded a skill or signed in to a server. */
export function scopeButton(place: Placement, hasScopeLabel = false): HTMLElement {
  const { id, row, item, disabled } = place;
  const excluded = item?.except ?? [], selected = place.tools.filter(tool => !excluded.includes(tool));
  const scope = !excluded.length ? 'All tools' : !selected.length ? 'No tools'
    : selected.length === 1 ? `Sync to ${toolList(selected)}` : excluded.length === 1 && place.tools.includes(excluded[0]!) ? `Except ${toolList(excluded)}` : `Sync to ${selected.length} tools`;
  const label = hasScopeLabel && excluded.length ? 'Change…' : excluded.length ? `${scope}…` : 'Only in…';
  const destination = excluded.length ? (selected.length ? toolList(selected) : 'no tools') : 'all compatible managed tools, including future tools';
  const tip = `${nameOf(row)} · ${item && !item.on ? 'When turned on, sync' : 'Sync'} to ${destination}. Choose destinations.`;
  return h('span.item-scope', { 'data-scope': excluded.length ? 'limited' : 'all', title: tip },
    item && !hasScopeLabel && !excluded.length ? h('span.scope-default', {}, 'All tools') : null,
    button({ id, variant: 'link', size: 'small', label, disabled, name: `${label} Change where ${nameOf(row)} syncs`,
      attrs: { 'aria-haspopup': 'dialog', 'aria-description': tip },
      onclick: event => { event.stopPropagation(); openPicker(place); } }));
}

/** Only in… names the copies Central Knot controls. A reader can still use another tool's folder or a local copy. */
function effects({ row, item, tools, readsFrom }: Placement, selected: HarnessId[]): string {
  const out = tools.filter(tool => !selected.includes(tool));
  const removed = out.filter(tool => item?.on && item.applied[tool] && row.copies[tool]);
  const own = out.filter(tool => row.copies[tool] && !item?.applied[tool]);
  const other = out.filter(tool => !row.copies[tool] && !readsFrom?.[tool] && (row.loads?.[tool] || row.pluginOn?.includes(tool)));
  const readers = [...selected, ...own].flatMap(source => {
    const using = selected.includes(source) ? out : selected;
    const also = using.filter(tool => readsFrom?.[tool] === source || row.readBy?.[source]?.includes(tool));
    return also.length ? [`${toolList(also)} also ${also.length === 1 ? 'reads' : 'read'} ${toolNames[source]}’s folder.`] : [];
  });
  return [
    item && !item.on ? 'Stays off until you turn it on.' : '',
    removed.length ? `Removes synced copies from ${toolList(removed)}.` : '',
    own.length ? `Leaves local copies in ${toolList(own)}.` : '',
    other.length ? `Shared or plugin copies stay in ${toolList(other)}.` : '',
    ...readers,
  ].filter(Boolean).join(' ');
}

// Both Save and Sync to all may take over different local versions. Name the effect beside both actions before a write.
function replacements({ row, item, tools }: Placement, source: HarnessId | undefined, selected: Set<HarnessId>): string {
  if (item && !item.on) return '';
  const hash = source ? row.hashes?.[source] ?? row.linkedCopies?.[source]?.hash : item?.hash;
  const local = tools.filter(tool => hash && !item?.applied[tool] && row.copies[tool] && row.copies[tool] !== hash
    && !row.unseen?.[tool] && !row.cannot?.[tool] && !row.anotherWay?.[tool]);
  const replaced = local.filter(tool => selected.has(tool));
  const all = local.filter(tool => !selected.has(tool));
  const verb = item ? 'Sync to all' : 'Add to all';
  return [replaced.length ? `Replaces the local copy in ${toolList(replaced)} and keeps it as a version.` : '',
    all.length ? `${verb} would replace the local copy in ${toolList(all)} and keep it as a version.` : ''].filter(Boolean).join(' ');
}

function toolState(row: ItemRow, tool: HarnessId): string {
  if (row.unseen?.[tool]) return 'Can’t read';
  if (row.plugin?.[tool]) return row.plugin[tool]?.off ? 'Off in plugin' : 'From plugin';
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
  // A temporarily unmanaged destination or a manual exception must survive an unrelated edit.
  const outside = item?.except.length ? harnessIds.filter(tool => !tools.includes(tool) && !item.except.includes(tool)) : [];
  const retain = outside.length ? h('input', { type: 'checkbox', checked: true, onchange: () => update() }) as HTMLInputElement : null;
  let source: HarnessId | undefined;
  const change = (all = false) => rowClicks.scope(row, item, all ? 'all' : [...selected, ...(retain?.checked ? outside : [])], source);
  const finish = (all: boolean) => {
    const stopped = place.apply(change(all));
    if (stopped) note.textContent = stopped;
    else dialog.close();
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
    note.textContent = [problem, !problem && selected.size ? effects(place, [...selected]) : '',
      replacements(place, source, selected), save.disabled ? '' : place.preview(next)].filter(Boolean).join(' ');
    all.title = ['Include future compatible tools automatically.', all.disabled ? '' : place.preview(change(true))].filter(Boolean).join(' ');
  };
  const choices = tools.map(tool => {
    const state = toolState(row, tool);
    const check = h('input', { type: 'checkbox', value: tool, checked: selected.has(tool),
      onchange: () => { if (check.checked) selected.add(tool); else selected.delete(tool); update(); } }) as HTMLInputElement;
    return h('label.scope-tool', { title: row.unseen?.[tool] ?? row.cannot?.[tool] ?? row.anotherWay?.[tool] },
      check, brandMark(tool, 16), toolNames[tool], state ? h('span', {}, state) : null);
  });
  const copies = choose ? h('fieldset', {}, h('legend', {}, 'Copies differ. Choose a source'),
    tools.filter(tool => (row.hashes?.[tool] || row.linkedCopies?.[tool]) && !row.unseen?.[tool] && !row.cannot?.[tool]).map(tool =>
      h('label.scope-tool', {}, h('input', { type: 'radio', name: 'scope-source', value: tool,
        onchange: () => { source = tool; update(); } }), toolNames[tool],
        h('span', {}, row.linkedCopies?.[tool]?.directory ?? row.versions?.[tool]?.text ?? '')))) : null;
  const dialog = h('dialog.destination-picker', { 'aria-labelledby': 'scope-title',
    onkeydown: (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
    },
    onclose: () => { dialog.remove(); document.getElementById(id)?.focus({ preventScroll: true }); } },
    h('h2', { id: 'scope-title' }, 'Where to sync ', h('span', {}, nameOf(row))),
    h('p', {}, retain ? 'Choose where to sync this item.' : 'Sync copies to selected tools. New tools stay out.'),
    copies, h('fieldset', {}, h('legend', {}, 'Destinations'), choices,
      retain ? h('label.scope-tool', {}, retain, 'Keep prior choices for tools not managed now') : null),
    note,
    h('div.scope-actions', {}, all, button({ label: 'Cancel', onclick: () => dialog.close() }), save)) as HTMLDialogElement;
  update();
  document.body.append(dialog);
  dialog.showModal();
}

/** Report the saved scope separately from what reached disk. The existing result band also lists each failed write. */
export function destinationResult(name: string, change: Change, now: ItemRow | undefined, tools: HarnessId[], failed: HarnessId[], wrote: HarnessId[], event?: HistoryEvent): string {
  if (!now || !sameTools(now.except as HarnessId[], change.except)) return `Couldn’t confirm the new destinations for ${name}.`;
  const selected = tools.filter(tool => !change.except.includes(tool));
  const scope = change.except.length ? toolList(selected) : 'all compatible tools';
  const added = change.scopeFrom === null && event?.winner ? `Added from ${toolNames[event.winner.tool]}. ` : '';
  const saved = `${name} · ${added}Destinations set to ${scope}.`;
  const replaced = (event?.tookFrom ?? []).filter(copy => wrote.includes(copy.tool)).map(copy => copy.tool);
  if (!now.on) return `${saved} Off.`;
  const off = selected.filter(tool => now.switchedOff?.includes(tool));
  const pluginOff = selected.filter(tool => now.plugin?.[tool]?.off);
  const via = selected.filter(tool => !pluginOff.includes(tool) && (now.anotherWay?.[tool] || now.plugin?.[tool]));
  const skipped = selected.filter(tool => now.cannot?.[tool] && !now.plugin?.[tool]);
  const pending = selected.filter(tool => !skipped.includes(tool) && !via.includes(tool) && !pluginOff.includes(tool)
    && (now.unseen?.[tool] || !now.copies[tool] || now.plan?.write.includes(tool) || (failed.includes(tool) && !off.includes(tool))));
  const removal = tools.filter(tool => !selected.includes(tool) && (failed.includes(tool) || now.plan?.remove.includes(tool)));
  const other = tools.filter(tool => !selected.includes(tool) && !removal.includes(tool) && (now.copies[tool] || now.loads?.[tool] || now.pluginOn?.includes(tool)));
  return [saved, replaced.length ? overClause(replaced) : '', pending.length ? `Not confirmed in ${toolList(pending)}.` : '',
    removal.length ? `Removal pending in ${toolList(removal)}.` : '',
    ...new Set(skipped.map(tool => now.cannot?.[tool])),
    off.length ? `Off in ${toolList(off)} settings.` : '', pluginOff.length ? `Off in the plugin in ${toolList(pluginOff)}.` : '',
    via.length ? `Provided separately in ${toolList(via)}.` : '',
    other.length ? `Other copies or shared access remain in ${toolList(other)}.` : ''].filter(Boolean).join(' ');
}
