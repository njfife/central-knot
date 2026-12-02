import { savingOff, shownPath, state } from './app.ts';
import { button, h, icon, infoMark, pathText } from './dom.ts';
import { showInFolder } from './matrix.ts';
import { canRun, hookCantRunReason, hookRow, stripCantRunReason } from './hooksourceview.ts';
import { hookRunWarn, hookStripCard, sessionStrip, type SessionGroup, type SessionStrip } from './sessionhooks.ts';
import type { LineBox } from './pluginline.ts';
import { DIRECTORY, FROM_DIRECTORY } from './pluginstatus.ts';
import { installedImpact } from './pluginswitch.ts';
import { clickOn, lineBox, listingOf, market, pluginBusy, runTouches, sessionOffId, turnPlugin, viewCurrent, wantView, type PluginClick } from './pluginstate.ts';
import { runBand } from './pluginspage.ts';
import type { PageDataState } from './pagedata.ts';
import type { HarnessId, InstalledPlugin, InstructionFile } from './types.ts';
import { toolNames } from './words.ts';

export interface HookStripPage {
  marked: boolean;
  anyRunnable: boolean;
}

export const stripHasRunnable = (strip?: SessionStrip): boolean =>
  !!strip?.groups.some(group => group.hooks.some(hook => canRun(hook.source)));

export type PluginOffControl =
  | { kind: 'button'; label: string; title: string; also?: string }
  | { kind: 'wait'; label: string; disabled: string; why: string }
  | { kind: 'none'; why: string; detail?: string; warn?: true };

const turnOffInTool = ({ tool, plugin, marketName, live }: InstalledPlugin) =>
  tool === 'claude-cli' ? `run claude plugin disable ${plugin}@${marketName} --scope user`
  : tool === 'copilot-cli' ? `run copilot plugin ${live ? 'uninstall' : 'disable'} ${plugin}@${marketName}`
  : 'set enabled = false in Codex’s config.toml';

/** Control kind, label, hover breakdown, and reason for a plugin group’s Turn off control on Instructions. */
export function pluginOffButton(plugin: InstalledPlugin, info: { current: boolean; readState: PageDataState; box?: LineBox | 'unlisted' | 'ambiguous'; canWrite?: boolean; hasCli?: boolean; click?: Pick<PluginClick, 'state' | 'tool' | 'what' | 'said'>; hooksOff?: boolean }): PluginOffControl {
  const tool = toolNames[plugin.tool], label = `Turn off plugin in ${tool}`;
  const wait = (why: string, disabled = why): PluginOffControl => ({ kind: 'wait', label, disabled, why });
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
  if (typeof info.box !== 'object' || !info.box.ticked) {
    const turning = info.click?.tool === plugin.tool && info.click.what === 'keep-out' ? info.click.said.running : undefined;
    return turning ? wait(turning) : wait('Reading…', 'Reading marketplaces…');
  }
  const also = installedImpact(plugin, undefined, info.hooksOff).words;
  return { kind: 'button', label, also: also || undefined, title: `Turns ${plugin.plugin} off in ${tool}${also ? `, with its ${also}` : ''}. Undo turns it on again.` };
}

/**
 * The strip on a tool's card after the files read with it (sessionhooks.ts sessionStrip): its heading with at most one (?)
 * mark (hookStripCard: why hooks can't run, in another folder or without the tool's CLI, any tool note, and first-strip help),
 * the standing run warning when any row can run (hookRunWarn), then each origin by its mark and name
 * with where it is turned off, what couldn't be read, and each hook beneath it (hooksourceview.ts).
 */
export function sessionStripView(file: InstructionFile, strip: SessionStrip | undefined, hookInfo?: HookStripPage) {
  if (!strip) return null;
  if (strip.groups.some(group => group.plugin?.listed)) wantView(state.home?.readId);
  const isHooks = strip.heading === 'Hooks that can add text';
  const hasRunnable = stripHasRunnable(strip);
  const first = isHooks && (!hookInfo || !hookInfo.marked);
  if (first && hookInfo) hookInfo.marked = true;
  const cantRun = !isHooks ? undefined : stripCantRunReason(strip.groups.flatMap(group => group.hooks.map(hook => hook.source)))
    ?? (!hasRunnable && strip.groups.some(group => group.hooks.length) ? hookCantRunReason(file.tool) : undefined);
  const card = isHooks ? hookStripCard(file.tool, strip, { first, anyRunnable: hookInfo ? hookInfo.anyRunnable : hasRunnable, runnable: hasRunnable, cantRun }) : undefined;
  const mark = card ? infoMark(first ? 'session-hooks-info' : `session-hooks-info-${file.tool}`, `${toolNames[file.tool]}: ${strip.heading}`, card,
    cantRun ? { face: ['Can’t be run here', icon('circle-question-mark', 14)], look: 'session-cant-cue' } : {}) : null;
  const controlOf = ({ plugin, settings }: SessionGroup, at: number): { head: Node | Node[] | null; why?: string; detail?: string; whyId?: string; warn?: true } => {
    if (!plugin) {
      if (!settings) return { head: null };
      const where = h('span.session-in', {}, isHooks ? 'in ' : 'listed in ', pathText(shownPath(settings), settings));
      if (file.tool !== 'opencode-cli') return { head: where };
      const reveal = showInFolder(settings);
      reveal.setAttribute('id', `session-folder-${file.tool}-${at}`);
      return { head: [where, reveal] };
    }
    const { box, source, entry } = plugin.listed ? lineBox(plugin.plugin, plugin.marketName, plugin.source, file.tool) : { box: undefined, source: undefined, entry: undefined };
    const off = pluginOffButton(plugin, { current: viewCurrent(), readState: market.read.state, box, canWrite: savingOff() ? false : market.view?.canWrite, hasCli: market.view?.clis[file.tool], click: entry ? clickOn(entry.source, plugin.plugin) : undefined, hooksOff: !!file.ownHooksDisabled });
    const id = sessionOffId(file.tool, source ?? plugin.source ?? plugin.marketName, plugin.plugin);
    if (off.kind === 'none') return { head: null, why: off.why, detail: off.detail, whyId: `${id}-why`, warn: off.warn };
    const btn = button({ variant: 'link', size: 'micro', label: off.label, id,
      disabled: off.kind === 'wait' ? off.disabled : state.busy || false, attrs: off.kind === 'button' ? { title: off.title } : undefined,
      onclick: () => { if (off.kind === 'button' && entry && !pluginBusy(entry.source, plugin.plugin)) turnPlugin(entry, plugin.plugin, 'keep-out', file.tool, off.also); } });
    return { head: btn, why: off.kind === 'wait' ? off.why : undefined };
  };
  const warning = (words: string, path?: string) => h('p.session-warning.tone-warning', {}, icon('triangle-alert', 12), h('span', {}, words, path ? pathText(shownPath(path), path) : null));
  const whyLine = (why: string, detail?: string, whyId?: string, label?: string) => (detail && whyId
    ? h('p.session-why', { 'data-info-block': true }, h('span.session-why-text', {}, why), infoMark(whyId, `${label}: ${why}`, detail))
    : h('p.session-why', {}, why));
  const warnLine = hasRunnable ? h('p.session-run-warn', {}, hookRunWarn(file.tool)) : null;
  return h('section.session-strip', { id: `session-${file.tool}`, tabindex: '-1', 'aria-label': `${strip.heading}: ${toolNames[file.tool]}` },
    h('div.session-strip-head', mark ? { 'data-info-block': true } : {},
      h('div.session-title-row', {}, h('h4.session-title', {}, strip.heading), mark),
      warnLine),
    strip.groups.length ? h('ul.session-groups', {}, strip.groups.map((group, at) => {
      const { head, why, detail, whyId, warn } = controlOf(group, at);
      return h('li.session-group', {},
        h('p.session-head', {}, h(`span.origin-mark.${group.mark}`, { 'aria-hidden': 'true' }), h('strong.session-name', {}, isHooks && group.settings ? `${group.name},` : group.name), head),
        why ? (warn ? warning(why) : whyLine(why, detail, whyId, group.name)) : null,
        !warn && group.problem ? warning(group.problem) : null,
        ...group.unread.map(path => (path === group.settings ? warning('Its hooks couldn’t be read.') : warning('Its hooks couldn’t be read: ', path))),
        group.hooks.length ? h('ul.session-hooks', {}, group.hooks.map((hook, row) => hookRow(hook, `hook-source-${state.page}-${file.tool}-${at}-${row}`, true))) : null);
    })) : null,
    runStrip() === file.tool ? runBand() : null);
}

/**
 * Which tool's strip says the last plugin run made on this page or tab (pluginspage.ts runBand): the one tool its clicks and steps
 * were in, while that tool's card is shown here and its strip still shows the group of the plugin its first click or step acted on.
 * Else the band is above the cards (instructionBands): once that group is gone (an Off takes it away); for a run in more than one
 * tool, which neither strip speaks for; and until the Plugins page's view is read, since the group is matched as listed there
 * (pluginstate.ts listingOf).
 */
export function runStrip(): HarnessId | undefined {
  const touched = runTouches(), [first] = touched, tools = new Set(touched.map(each => each.tool));
  const file = first && tools.size === 1 ? state.instructions.data?.find(each => each.tool === first.tool && (state.page === 'instructions' || each.tool === state.harness)) : undefined;
  if (!first || !file) return undefined;
  const ours = (install?: InstalledPlugin) => install?.plugin === first.plugin && listingOf(install.plugin, install.marketName, install.source)?.source === first.source;
  return sessionStrip(file.tool, state.home?.pluginItems ?? [], file)?.groups.some(group => ours(group.plugin)) ? file.tool : undefined;
}
