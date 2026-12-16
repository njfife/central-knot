// The secondary action in skill details. A review never infers permission to install a plugin from a skill switch.
// The line supplies both actions. The dialog owns no write path and leaves focus with the initiating control on close.
import { selectOff, state, whyKindReadOnly, whyReadOnly } from './app.ts';
import { button, h } from './dom.ts';
import { partId, rowId as idOf } from './itemrow.ts';
import { plural } from './model.ts';
import { pluginKey } from './pluginplan.ts';
import { yoursStay, type SkillScope } from './pluginline.ts';
import { lineBoxIn, type PluginLineFact } from './pluginresolve.ts';
import { pageRows } from './pluginrows.ts';
import { finishPluginComparison, hasCurrentDetail, market, shownDetail } from './pluginstate.ts';
import { compatibleItems, loadsKind, partWords } from './pluginstatus.ts';
import { counted, installedImpact, itemOffNow } from './pluginswitch.ts';
import { limitsIn } from './pluginoutcomes.ts';
import { holds } from './presence.ts';
import type { HomeView, PartKind, PluginDetail } from './types.ts';
import { andList, toolNames } from './words.ts';

/** Use the same local detail read as the skill's supplier panel. A previous listing can't establish support. */
export function skillInventory(facts: PluginLineFact) {
  if (!facts.source) return;
  const key = pluginKey(facts.source, facts.plugin);
  return hasCurrentDetail(key) ? shownDetail(key) : undefined;
}

const quantity = (n: number | undefined, kind: string) => n ? plural(n, kind) : '';
const kinds: PartKind[] = ['skill', 'agent', 'mcp'];

/** The inventory for an install, an installed copy for a whole-plugin turn, or the actual placeable items. */
export function skillScopeWords(facts: PluginLineFact, act: SkillScope, home?: HomeView, detail?: PluginDetail | null) {
  const { tool, plugin, parts, entry, through, yours = [] } = facts;
  const where = toolNames[tool], offered = detail?.offered && !detail.problem ? detail : undefined;
  const copy = detail?.installed?.[tool], hooksOff = home?.hooksDisabled?.includes(tool);
  const extra = through ? copy : offered;
  const extras = [quantity(extra?.commands?.length ?? (!through ? parts?.commands : 0), 'command'),
    quantity(extra?.lspServers?.length, 'language server'), quantity(extra?.outputStyles?.length, 'output style'),
    !through && (offered?.bin ?? parts?.bin) ? 'bin/ programs' : ''].filter(Boolean);
  if (through) {
    const off = act === 'keep-out', install = through.install;
    const impact = installedImpact(install, undefined, hooksOff);
    const scope = andList([impact.words, ...extras].filter(Boolean));
    const incomplete = install.unread?.length || install.hooksUnread?.length || copy?.hooksUnread?.length;
    const note = [!off && itemOffNow(install, through) ? `${through.name} has its own switch off and will stay off.` : '',
      incomplete ? 'Some plugin files could not be read. Other items may be affected.' : '',
      !copy && !incomplete ? 'Any commands and other plugin features change with it.' : ''].filter(Boolean).join(' ');
    return { label: off ? 'Turn off plugin' : 'Turn on plugin',
      summary: `This turns ${off ? 'off' : 'on'} the whole ${plugin} plugin in ${where}${scope ? `, including ${scope}` : ''}.`, note };
  }
  const install = act === 'install';
  const hooks = install ? offered?.hooksByTool?.[tool]?.length : offered?.hooks?.length;
  if (hooks || (hooks === undefined && (install ? parts?.hooksIn.includes(tool) : parts?.hooks))) extras.push(quantity(hooks, 'hook') || 'hooks');
  const counts = { skill: offered?.skills?.length ?? parts?.skills, agent: offered?.agents?.length ?? parts?.agents, mcp: offered?.mcpServers?.length ?? parts?.mcp };
  const inventory = kinds.filter(kind => install ? loadsKind(tool, kind) : holds(tool, kind))
    .map(kind => quantity(counts[kind], partWords[kind][0])).filter(Boolean);
  const notes: string[] = [];
  if (install) {
    const scope = andList([...inventory, ...extras]);
    if (tool === 'codex-cli' || tool === 'copilot-cli') notes.push(`${where} reads its own plugin files. The items it loads may differ.`);
    if (parts) for (const limit of limitsIn(tool, parts)) {
      if (limit.component !== 'Session text') notes.push(`${limit.component} ${limit.text.replaceAll('`', '')}.`);
    }
    if (hooksOff && hooks) notes.push(`Hooks are off in ${where}.`);
    if (yours.length) notes.push(yoursStay(yours));
    if (offered?.hooksUnread?.length || offered?.unread?.length) notes.push('Some plugin files could not be read.');
    if (!scope) notes.push('The full list of skills and other plugin features is unknown.');
    return { label: 'Install plugin', summary: `Installing ${plugin} adds the whole plugin to ${where}.${scope ? ` The marketplace lists ${scope}.` : ''}`, note: notes.join(' ') };
  }
  const plan = entry && Array.isArray(offered?.offeredItems) ? compatibleItems(entry, plugin, tool, offered.offeredItems, home) : undefined;
  const remaining = plan?.ready.length;
  const amount = plan && remaining ? counted(plan.ready) : '';
  if (act === 'place-items') notes.push(`${where} can’t install this plugin. Only compatible items will be added.`);
  if (plan?.present.length) notes.push(`Already there · ${counted(plan.present)}.`);
  if (plan?.conflicts.length) notes.push(`Existing copies stay unchanged · ${counted(plan.conflicts)}.`);
  else if (yours.length) notes.push(yoursStay(yours));
  if (plan?.skipped.length) notes.push(`Unavailable or incompatible · ${counted(plan.skipped)}.`);
  if (extras.length) notes.push(`Left out · ${andList(extras)}.`);
  if (!plan) notes.push(`${inventory.length ? `The marketplace lists ${andList(inventory)} for this tool. ` : ''}The exact number that can be added is unknown. Existing personal copies stay unchanged.`);
  const skillsOnly = plan?.ready.every(p => p.kind === 'skill');
  const label = remaining ? `Add ${skillsOnly ? amount : plural(remaining, 'item')}` : 'Add compatible items';
  const summary = remaining === 0 ? `No additional compatible items from ${plugin} can be added to ${where}.`
    : `Adding ${skillsOnly && remaining && remaining > 1 ? 'all ' : ''}${amount || 'all compatible items'} from ${plugin} to ${where} leaves the plugin uninstalled.`;
  return { label, summary, note: notes.join(' '), empty: remaining === 0 };
}

interface Review {
  rowId: string;
  key: string;
  id: string;
  name: string;
  facts: PluginLineFact;
  act: SkillScope;
  reach?: string;
  single?: HTMLElement;
  already?: boolean;
  confirm: () => void;
}

/** Compare what this choice would change, not read IDs or the identity of freshly returned IPC objects. */
function reviewState({ rowId, key, facts }: Review, detail: PluginDetail | null | undefined) {
  const { tool, plugin, marketName, source } = facts, home = state.home, view = market.view;
  if (!home || !home.sync.managed.includes(tool) || !home.skills.tools.includes(tool)
    || (facts.through ? whyReadOnly(home) : whyKindReadOnly(home, 'skills'))
    || (view && (view.home !== home.home || !view.canWrite || view.switchProblem))) return;
  const skill = home.skills.items.find(row => row.key === key);
  const row = idOf('skills', key) === rowId ? skill : pageRows(home, 'skills').rows.find(row => idOf('skills', row.key) === rowId);
  if (!row) return;
  const live = lineBoxIn(view, plugin, marketName, source, tool), entry = live.entry;
  if (source && (live.source !== source || entry?.name !== marketName)) return;
  const listing = entry?.plugins.find(p => p.name === plugin);
  const item = Object.hasOwn(home.skills.library, key) ? home.skills.library[key] : undefined;
  const parts = detail?.offered && !detail.problem && Array.isArray(detail.offeredItems) ? detail.offeredItems : undefined;
  const plan = entry && parts ? compatibleItems(entry, plugin, tool, parts, home) : undefined;
  const installed = home.pluginItems?.filter(i => i.plugin === plugin && i.marketName === marketName);
  return JSON.stringify([
    home.home, state.page, state.harness, state.harnessTab, state.libraryKind, state.libraryView, row.name,
    listing?.version, listing?.gone, listing?.components, entry?.stale, entry?.problem, live.box,
    entry?.states[plugin]?.[tool], entry?.switches?.[plugin]?.entry, entry?.switches?.[plugin]?.tools[tool],
    installed?.map(i => [i.tool, i.source, i.version, i.off, i.tool === tool ? i : undefined]),
    item?.source, item?.hash, item?.on, item?.except.includes(tool), item?.applied[tool], skill?.fromSource?.link,
    skill?.copies[tool]?.hash, skill?.linkedCopies?.[tool]?.hash, skill?.readsFrom?.[tool], skill?.unseen?.[tool],
    skill?.cannot[tool], skill?.switchedOff?.includes(tool), home.skills.unread.includes(tool), home.hooksDisabled?.includes(tool),
    detail?.version, detail?.reviewRevision, plan,
  ]);
}

/** A native dialog traps Tab, including across a matrix redraw. Escape and Cancel never commit a choice. */
export function reviewSkillScope(review: Review) {
  const { rowId, id, name, facts, act, reach, single, already, confirm } = review;
  const home = state.home, visit = state.visit, detail = skillInventory(facts);
  const before = reviewState(review, detail), mounted = !!document.getElementById(id);
  const { tool, plugin } = facts, where = toolNames[tool], off = act === 'keep-out', turn = off || act === 'let-in';
  const words = skillScopeWords(facts, act, home, detail);
  const control = (part: string) => partId(part, rowId, tool);
  const problem = h('p.skill-review-problem', { role: 'alert' });
  let closed = false, checking = false;
  const close = () => {
    closed = true;
    dialog.removeAttribute('aria-busy');
    dialog.close();
    dialog.remove();
    document.getElementById(id)?.focus({ preventScroll: true });
  };
  const choose = async (apply: () => void) => {
    if (closed || checking) return;
    // Claude's whole-plugin action temporarily changes slots while the comparison for Take apart is refreshed.
    const comparison = turn && detail && facts.source && pluginKey(facts.source, plugin);
    let ready = true;
    if (comparison && (market.read.state === 'reading' || market.details.get(comparison)?.reading)) {
      checking = true;
      dialog.setAttribute('aria-busy', 'true');
      problem.textContent = 'Checking plugin details…';
      ready = await finishPluginComparison(comparison).catch(() => false);
      dialog.removeAttribute('aria-busy');
      checking = false;
      if (closed) return;
    }
    const opener = document.getElementById(id);
    if (!ready || state.busy || selectOff() || state.visit !== visit || !before || (mounted && (!opener || opener.hasAttribute('disabled')))
      || reviewState(review, skillInventory(facts)) !== before) {
      problem.textContent = 'The tool or plugin changed. Close this review and try again.';
      return;
    }
    close();
    apply();
  };
  const canAdd = single && !single.hasAttribute('disabled');
  const only = canAdd ? button({ id: control('scope-only'), variant: 'primary', label: `Add only ${name}`,
    onclick: () => choose(() => {
      // Resizing can move the switch from inline details into a new dock while the dialog stays open.
      const target = document.getElementById(single.id) ?? single;
      target.focus({ preventScroll: true });
      target.click();
    }) }) : null;
  const cancel = button({ id: control('scope-cancel'), label: 'Cancel', variant: 'ghost', onclick: close });
  const title = turn ? `${words.label} in ${where}?` : `What should ${where} get?`;
  const dialog = h('dialog.destination-picker.skill-review', { id: control('scope'), role: 'dialog', 'aria-modal': 'true',
    'aria-labelledby': 'skill-review-title', 'aria-describedby': 'skill-review-effect',
    oncancel: (event: Event) => { event.preventDefault(); close(); },
    onkeydown: (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); close(); }
    } },
    h('h2', { id: 'skill-review-title' }, title),
    h('div', { id: 'skill-review-effect' },
      !turn ? h('p', {}, already ? `${name} is already in ${where}.` : only ? `Choose just ${name} or add more from ${plugin}.` : `${name} can’t be added on its own here.`)
        : h('p', {}, `${name} is part of ${plugin}. This action affects the entire plugin.`),
      h('strong', {}, words.summary),
      words.note || reach ? h('p', {}, words.note, reach ? ` ${reach.charAt(0).toUpperCase()}${reach.slice(1)}.` : '') : null),
    problem, h('div.skill-review-actions', {}, only, button({ id: control('scope-all'), label: words.label,
      disabled: words.empty, variant: off ? 'danger' : 'outline', onclick: () => choose(confirm) }), cancel)) as HTMLDialogElement;
  document.body.append(dialog);
  dialog.showModal();
  (only ?? cancel).focus({ preventScroll: true });
}
