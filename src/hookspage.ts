// The hooks page (hooksPage), the single drawing of one tool's hooks, packages or plugins that can add text (toolHooks:
// groups, each led by a grey icon of its kind, Turn off plugin (its plugin and tool in its name) via pluginOffButton quietly at its line's end
// (.session-plugin-off), rows via hooksourceview.ts hookRow with kept results, and the plugin
// run band beneath them via runUnder), and the closed fold an instruction card carries in its head (hooksFold, drawn by
// instructionspage.ts instructionCard on Instructions and a tool's Instructions tab). Opening the page reads only (no base
// recovery, no plugins.json write, no catalog fetch, no hook run); entering loads kept results and Refresh rereads both own
// hooks and installed plugins' hooks. The page shows its scope visibly at the top (sessionhooks.ts HOOKS_PAGE_SCOPE)
// alongside secondary details in its (?) card. While the page stays open, a hand edit to a tool's own hooks file can
// leave its rows stale until Refresh or coming back, and a failed reread keeps the last read with rereadBand.
// Not here: what is listed and its words (sessionhooks.ts), what a control runs (hooksourceview.ts, hookrun.ts), the plugin
// switch (pluginstate.ts turnPlugin), and a plugin's own page (pluginpage.ts sessionHookStrip).
import { harnessTabShown, rerender, savingOff, shownPath, state } from './app.ts';
import { button, h, icon, infoMark, pathText, rereadBand } from './dom.ts';
import { brandMark, outcomeBand, showInFolder } from './matrix.ts';
import { canRun, hookCantRunReason, hookRow, hookSourceControls, stripCantRunReason } from './hooksourceview.ts';
import { HOOK_RUN_WARN_NAMED, HOOKS_PAGE_SCOPE, hookFoldLabel, hooksPageHelp, hookStripCard, hooksTurnedOff, sessionStrip, type SessionGroup, type SessionStrip } from './sessionhooks.ts';
import type { LineBox } from './pluginline.ts';
import { DIRECTORY, FROM_DIRECTORY } from './pluginstatus.ts';
import { installedImpact } from './pluginswitch.ts';
import type { RunPlace } from './pluginplan.ts';
import { clickOn, lineBox, market, onReopenFold, pluginBusy, runTouches, sessionOffId, turnPlugin, viewCurrent, wantView, type PluginClick } from './pluginstate.ts';
import { runBand } from './pluginspage.ts';
import type { PageDataState } from './pagedata.ts';
import type { HarnessId, InstalledPlugin, InstructionFile } from './types.ts';
import { kindNouns, toolNames } from './words.ts';

const hooksOff = (file: Pick<InstructionFile, 'tool' | 'ownHooksDisabled'>) => !!file.ownHooksDisabled || !!state.home?.hooksDisabled?.includes(file.tool);
const unreadRecordLine = (tool: HarnessId) => {
  const paths = state.home?.pluginRecordUnreadPaths?.[tool] ?? [];
  const base = `${toolNames[tool]}’s installed plugins couldn’t be read, so its plugins’ hooks aren’t listed`;
  return h('p.session-warning.tone-warning', { id: `hooks-unread-record-${tool}` }, icon('triangle-alert', 12),
    h('span', {}, paths.length ? [`${base}: `, ...paths.flatMap(path => [pathText(shownPath(path), path), showInFolder(path)])] : `${base}.`));
};

const stripHasRunnable = (strip?: SessionStrip): boolean =>
  !!strip?.groups.some(group => group.hooks.some(hook => canRun(hook.source)));

/** Open fold keys (`${place}:${tool}`) for the current home, cleared when another home opens. */
const openFolds = new Set<string>();
let openFoldsHome: string | undefined;
const syncFoldHome = () => {
  const home = state.home?.home;
  if (home !== openFoldsHome) { openFolds.clear(); openFoldsHome = home; }
};
const foldPlace = (tool: HarnessId): RunPlace => (state.page === 'harnesses' ? `instructions:${tool}` : 'instructions');
const foldKey = (place: RunPlace, tool: HarnessId) => `${place}:${tool}`;
const isFoldOpen = (place: RunPlace, tool: HarnessId) => { syncFoldHome(); return openFolds.has(foldKey(place, tool)); };
onReopenFold((place, tool) => { syncFoldHome(); openFolds.add(foldKey(place, tool)); });

/** `label` is what the button shows (`Turn off plugin`, short where a card already names the tool); `name`, its accessible name, says which plugin in which tool. */
export type PluginOffControl =
  | { kind: 'button'; label: string; name: string; title: string; also?: string }
  | { kind: 'wait'; label: string; name: string; disabled: string; why: string }
  | { kind: 'none'; why: string; detail?: string; warn?: true };

const turnOffInTool = ({ tool, plugin, marketName, live }: InstalledPlugin) =>
  tool === 'claude-cli' ? `run claude plugin disable ${plugin}@${marketName} --scope user`
  : tool === 'copilot-cli' ? `run copilot plugin ${live ? 'uninstall' : 'disable'} ${plugin}@${marketName}`
  : 'set enabled = false in Codex’s config.toml';

/** Control kind, label, hover breakdown, and reason for a plugin group’s Turn off control on the hooks page and folds. */
export function pluginOffButton(plugin: InstalledPlugin, info: { current: boolean; readState: PageDataState; box?: LineBox | 'unlisted' | 'ambiguous'; canWrite?: boolean; hasCli?: boolean; click?: Pick<PluginClick, 'state' | 'tool' | 'what' | 'said'>; hooksOff?: boolean }): PluginOffControl {
  const tool = toolNames[plugin.tool], label = 'Turn off plugin', name = `Turn off plugin ${plugin.plugin} in ${tool}`;
  const wait = (why: string, disabled = why): PluginOffControl => ({ kind: 'wait', label, name, disabled, why });
  const cant = (detail: string): PluginOffControl => ({ kind: 'none', why: 'Can’t be turned off here', detail });
  const dirWhy = 'It comes from the Anthropic Directory; turn it off in Claude Code (/plugin).';
  if (plugin.problem) return { kind: 'none', warn: true, why: plugin.problemKind === 'missing'
    ? `Can’t read its hooks or turn it off here: its files are missing; check its folder or reinstall it in ${tool}.`
    : 'Can’t read its hooks or turn it off here: its files couldn’t be read; check permissions on its folder.' };
  if (plugin.marketName === DIRECTORY) return cant(dirWhy);
  if (!plugin.listed) return cant(`${tool} doesn’t list its marketplace; ${turnOffInTool(plugin)}.`);
  if (info.canWrite === false) return cant(`Saving is off in this home; open a writable home or turn it off in ${tool}.`);
  if (!info.current) return info.readState === 'failed' ? wait('Marketplaces could not be read.') : wait('Reading…', 'Reading marketplaces…');
  if (info.box === 'unlisted') return cant(`It isn’t in a listed marketplace here; ${turnOffInTool(plugin)}.`);
  if (info.box === 'ambiguous') return cant(`More than one marketplace named “${plugin.marketName}” lists it; ${turnOffInTool(plugin)}.`);
  if (typeof info.box === 'object' && info.box.off) return cant(info.hasCli === false ? `${tool}’s command-line tool wasn’t found; install it and click Refresh.`
    : info.box.off === FROM_DIRECTORY ? dirWhy : info.box.off);
  const active = info.click && info.click.state !== 'ended' ? (info.click.state === 'waiting' ? info.click.said.waiting : info.click.said.running) : undefined;
  if (active) return wait(active);
  if (typeof info.box !== 'object') return wait('Reading…', 'Reading marketplaces…');
  // A listed plugin is on in its tool as the list was read (sessionhooks.ts): only its own Off, ended, waits for the list's next read.
  if (!info.box.ticked && info.click?.tool === plugin.tool && info.click.what === 'tool-off') return wait(info.click.said.running);
  const also = installedImpact(plugin, undefined, info.hooksOff).words;
  return { kind: 'button', label, name, also: also || undefined, title: `Turns ${plugin.plugin} off in ${tool}${also ? `, with its ${also}` : ''}. Undo turns it on again.` };
}

/** One drawing of a tool's hooks, packages or plugins, shared by hooksPage (`card: true`) and hooksFold (`card: false`). */
export function toolHooks(file: InstructionFile, strip: SessionStrip, head: Node | (Node | null)[] | null, card = false): HTMLElement {
  if (strip.groups.some(group => group.plugin?.listed)) wantView(state.home?.readId, true);
  const isHooks = strip.kind === 'hooks';
  const extListed = !isHooks && file.extensionsSettings && strip.groups.some(g => !g.unread.length)
    ? h('p.session-in', {}, `${strip.kind === 'packages' ? 'Packages' : 'Plugins'} listed in `, pathText(shownPath(file.extensionsSettings), file.extensionsSettings))
    : null;
  const controlOf = ({ plugin, settings, unread }: SessionGroup): { head: Node | null; why?: string; detail?: string; whyId?: string; warn?: true } => {
    if (!plugin) return { head: settings && (isHooks || unread.length) ? h('span.session-in', {}, 'in ', pathText(shownPath(settings), settings)) : null };
    const { box, source, entry } = plugin.listed ? lineBox(plugin.plugin, plugin.marketName, plugin.source, file.tool) : { box: undefined, source: undefined, entry: undefined };
    const off = pluginOffButton(plugin, { current: viewCurrent(), readState: market.read.state, box, canWrite: savingOff() ? false : market.view?.canWrite, hasCli: market.view?.clis[file.tool], click: entry ? clickOn(entry.source, plugin.plugin) : undefined, hooksOff: hooksOff(file) });
    const id = sessionOffId(file.tool, source ?? plugin.source ?? plugin.marketName, plugin.plugin);
    if (off.kind === 'none') return { head: null, why: off.why, detail: off.detail, whyId: `${id}-why`, warn: off.warn };
    const btn = button({ variant: 'link', size: 'micro', label: off.label, name: off.name, id,
      disabled: off.kind === 'wait' ? off.disabled : state.busy || false, attrs: off.kind === 'button' ? { title: off.title } : undefined,
      onclick: () => { if (off.kind === 'button' && entry && !pluginBusy(entry.source, plugin.plugin)) turnPlugin(entry, plugin.plugin, 'tool-off', file.tool, off.also); } });
    btn.className = `${btn.className} session-plugin-off`;
    return { head: btn, why: off.kind === 'wait' ? off.why : undefined };
  };
  const warning = (words: string, path?: string) => h('p.session-warning.tone-warning', {}, icon('triangle-alert', 12), h('span', {}, words, path ? pathText(shownPath(path), path) : null));
  const whyLine = (why: string, detail?: string, whyId?: string, label?: string) => (detail && whyId
    ? h('p.session-why', { 'data-info-block': true }, h('span.session-why-text', {}, why), infoMark(whyId, `${label}: ${why}`, detail))
    : h('p.session-why', {}, why));
  return h(card ? 'section.card.session-strip' : 'section.session-strip.hooks-fold-body', { id: `session-${file.tool}`, tabindex: '-1', 'aria-label': `${toolNames[file.tool]}: ${kindNouns.hooks.many}` },
    head, extListed,
    strip.groups.length ? h('ul.session-groups', {}, strip.groups.map((group, at) => {
      const { head: groupHead, why, detail, whyId, warn } = controlOf(group);
      const isOwn = (isHooks || group.unread.length > 0) && !!group.settings;
      // The group's kind, never which plugin: his own hooks (sessionhooks.ts's fixed mark), a Pi package, or a plugin.
      const yours = group.mark === 'origin-yours';
      const kindMark = h(`span.origin-mark.${yours ? 'origin-yours' : 'origin-plugin'}`, { 'aria-hidden': 'true' }, icon(yours ? 'settings' : strip.kind === 'packages' ? 'boxes' : 'puzzle', 12));
      const headLine = h('p.session-head', {}, kindMark, h('strong.session-name', {}, isOwn ? `${group.name},` : group.name), groupHead);
      const extRow = !group.plugin && !isHooks && !group.unread.length && group.settings && (file.tool === 'pi-cli' || file.tool === 'opencode-cli')
        ? h('div.session-source-row', {}, headLine, hookSourceControls({ from: 'extension', tool: file.tool, name: group.name, at }, `hook-source-${state.page}-${file.tool}-ext-${at}`, false, !file.extensionFiles?.includes(group.name)))
        : headLine;
      return h('li.session-group', {},
        extRow,
        why ? (warn ? warning(why) : whyLine(why, detail, whyId, group.name)) : null,
        !warn && group.problem ? warning(group.problem) : null,
        ...group.unread.map((path, u) => h('div.session-source-row', {},
          path === group.settings ? warning(`Its ${strip.kind} couldn’t be read.`) : warning(`Its ${strip.kind} couldn’t be read: `, path),
          hookSourceControls({ from: 'unread', tool: file.tool, path, ...(group.plugin ? { plugin: group.plugin.plugin, marketName: group.plugin.marketName } : {}) }, `hook-source-${state.page}-${file.tool}-unread-${at}-${u}`))),
        group.hooks.length ? h('ul.session-hooks', {}, group.hooks.map((hook, row) => hookRow(hook, `hook-source-${state.page}-${file.tool}-${at}-${row}`, true))) : null);
    })) : null,
    runUnder() === file.tool ? runBand() : null);
}

/** Whether `tool`'s hook rows are drawn on the page or tab on screen right now (the one rule for runUnder). */
function rowsDrawn(tool: HarnessId): boolean {
  const file = state.instructions.data?.find(each => each.tool === tool);
  if (!file || !sessionStrip(file.tool, state.home?.pluginItems ?? [], file)?.groups.length) return false;
  if (state.page === 'hooks') return true;
  if (state.page === 'instructions') return isFoldOpen('instructions', tool);
  return harnessTabShown() === 'instructions' && state.harness === tool && isFoldOpen(`instructions:${tool}`, tool);
}

/** Which tool's rows hold the last plugin run made on this page or tab (pluginspage.ts runBand); undefined puts the band at the top. */
export function runUnder(): HarnessId | undefined {
  const touched = runTouches(), [first] = touched, tools = new Set(touched.map(each => each.tool));
  return first && tools.size === 1 && first.tool && rowsDrawn(first.tool) ? first.tool : undefined;
}

/** Closed fold in an instruction card's head (`head`) and its rows directly under the head while open (`body`). */
export function hooksFold(file: InstructionFile, strip: SessionStrip | undefined): { head: HTMLElement | null; body: HTMLElement | null } {
  const recordUnread = !!state.home?.pluginRecordsUnread?.includes(file.tool);
  const fold = hookFoldLabel(file.tool, strip, file, recordUnread);
  if (!fold) return { head: null, body: null };
  const place = foldPlace(file.tool), open = isFoldOpen(place, file.tool), btnId = `hooks-fold-${file.tool}`;
  const label = h('span.hooks-fold-label', { id: `hooks-fold-label-${file.tool}` },
    fold.text ? (fold.warn ? [fold.text, ' · ', h('span.tone-warning', {}, fold.warn)] : fold.text)
      : h('span.tone-warning', {}, fold.warn!));
  const toggle = button({
    variant: 'link', size: 'micro', label: open ? 'Hide' : 'Show', id: btnId,
    attrs: { 'aria-expanded': String(open), 'aria-controls': `session-${file.tool}`, 'aria-describedby': `hooks-fold-label-${file.tool}` },
    onclick: () => {
      syncFoldHome();
      const key = foldKey(place, file.tool);
      if (openFolds.has(key)) openFolds.delete(key); else openFolds.add(key);
      rerender();
      document.getElementById(btnId)?.focus({ preventScroll: true });
    },
  });
  const head = h('span.hooks-fold', {}, label, toggle);
  if (!open) return { head, body: null };
  const shown = strip ?? { kind: 'hooks' as const, groups: [] };
  const isHooks = shown.kind === 'hooks', off = hooksOff(file), runnable = stripHasRunnable(shown);
  const cantRun = !isHooks || off ? undefined : stripCantRunReason(shown.groups.flatMap(g => g.hooks.map(r => r.source)))
    ?? (!runnable && shown.groups.some(g => g.hooks.length) ? hookCantRunReason(file.tool) : undefined);
  const cardText = isHooks ? hookStripCard(file.tool, shown, { first: true, anyRunnable: runnable, runnable, cantRun, hooksOff: off }) : undefined;
  const mark = cardText ? infoMark(`session-hooks-info-${file.tool}`, `${toolNames[file.tool]}: ${kindNouns.hooks.many}`, cardText,
    cantRun ? { face: ['Can’t be run here', icon('circle-question-mark', 14)], look: 'session-cant-cue' } : {}) : null;
  const warnLine = runnable ? h('p.session-run-warn', {}, HOOK_RUN_WARN_NAMED) : null;
  const foldHead = warnLine || (cantRun && mark) ? h('div.hooks-fold-head', mark ? { 'data-info-block': true } : {}, warnLine, mark) : null;
  return { head, body: toolHooks(file, shown, [foldHead, recordUnread ? unreadRecordLine(file.tool) : null]) };
}

function hooksBands(): HTMLElement | null {
  const reread = rereadBand(state.instructions);
  const done = outcomeBand();
  const run = runUnder() ? null : runBand();
  return reread || done || run ? h('div.bands', {}, reread, done, run) : null;
}

const scopeNote = (): HTMLElement => h('p.hooks-scope', { id: 'hooks-scope' }, HOOKS_PAGE_SCOPE);

/** The dedicated page listing every tool's hooks, packages and plugins that can add text to sessions. */
export function hooksPage(): HTMLElement {
  const files = state.instructions.data;
  if (!files) {
    return h('div.page.hooks-page', {}, hooksBands(),
      h('div.scroll.cards-scroll', { id: 'hooks-scroll' },
        h('div.hooks-head', { id: 'hooks-head' }, scopeNote(),
          h('p.empty', {}, state.instructions.state === 'failed' ? 'Hooks couldn’t be read.' : 'Reading…'))));
  }
  const items = state.home?.pluginItems ?? [];
  const entries = files.map(file => ({ file, strip: sessionStrip(file.tool, items, file) }));
  const cards = entries.filter((entry): entry is { file: InstructionFile; strip: SessionStrip } => !!entry.strip?.groups.length);
  const allHookRefs = cards.filter(({ file, strip }) => strip.kind === 'hooks' && !hooksOff(file)).flatMap(({ strip }) => strip.groups.flatMap(g => g.hooks.map(r => r.source)));
  const anyRunnable = cards.some(({ strip }) => stripHasRunnable(strip));
  const pageCantRun = stripCantRunReason(allHookRefs);
  const copilotPromptOnly = entries.some(({ file, strip }) => file.tool === 'copilot-cli' && !!strip && !strip.groups.length);
  const hasExtensions = files.some(({ tool }) => tool === 'pi-cli' || tool === 'opencode-cli');
  const unreadPlugins = state.home?.pluginRecordsUnread ?? [];
  const emptyText = hasExtensions ? 'No hooks, packages or plugins that can add text were found in this home.' : 'No hooks that can add text were found in this home.';
  const helpText = hooksPageHelp(anyRunnable, copilotPromptOnly, hasExtensions);
  const topRow = !cards.length && !unreadPlugins.length
    ? h('div.hooks-top', { 'data-info-block': true }, h('p.empty', {}, emptyText),
      infoMark('hooks-info', `About ${kindNouns.hooks.many}`, helpText))
    : anyRunnable
      ? h('div.hooks-top', { 'data-info-block': true }, h('p.session-run-warn', { id: 'hooks-run-warn' }, HOOK_RUN_WARN_NAMED),
        infoMark('hooks-info', `About ${kindNouns.hooks.many}`, helpText))
      : pageCantRun
        ? h('div.hooks-top', { 'data-info-block': true },
          infoMark('hooks-info', `About ${kindNouns.hooks.many}`, [pageCantRun, helpText].join(' '),
            { face: ['Can’t be run here', icon('circle-question-mark', 14)], look: 'session-cant-cue' }))
        : h('div.hooks-top', { 'data-info-block': true },
          infoMark('hooks-info', `About ${kindNouns.hooks.many}`, helpText,
            { face: ['What is listed here', icon('circle-question-mark', 14)], look: 'session-cant-cue' }));
  const topSlot = h('div.hooks-head', { id: 'hooks-head' }, scopeNote(), topRow);
  return h('div.page.hooks-page', {}, hooksBands(),
    h('div.scroll.cards-scroll', { id: 'hooks-scroll' }, topSlot, ...unreadPlugins.map(unreadRecordLine), ...cards.map(({ file, strip }) => {
      const isHooks = strip.kind === 'hooks', off = hooksOff(file), runnable = stripHasRunnable(strip);
      const toolCantRun = !isHooks || off || pageCantRun ? undefined : (!runnable && strip.groups.some(g => g.hooks.length) ? hookCantRunReason(file.tool) : undefined);
      const cardText = isHooks ? hookStripCard(file.tool, strip, { first: false, anyRunnable, runnable, cantRun: toolCantRun, hooksOff: off }) : undefined;
      const cardMark = cardText ? infoMark(`session-hooks-info-${file.tool}`, `${toolNames[file.tool]}: ${kindNouns.hooks.many}`, cardText,
        toolCantRun ? { face: ['Can’t be run here', icon('circle-question-mark', 14)], look: 'session-cant-cue' } : {}) : null;
      const offNote = isHooks && off && strip.groups.some(g => g.hooks.length) ? h('p.session-why', {}, `${hooksTurnedOff(file.tool)}.`) : null;
      const head = h('div.hooks-card-head', cardMark ? { 'data-info-block': true } : {},
        h('div.hooks-card-title', {}, brandMark(file.tool, 18), h('h2.tool-title', {}, toolNames[file.tool]), cardMark), offNote);
      return toolHooks(file, strip, head, true);
    })));
}
