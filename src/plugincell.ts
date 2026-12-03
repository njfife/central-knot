// Pure cell decision for every item row on a plugin's page (unified Skills, Agents and MCP servers rows, plus
// fallback Its items rows), without the DOM: decides whether each tool's cell is a live switch, quiet active text
// (`With plugin`, `Via <ShortTool>`, `Shared copy`, `Via link`, `Another way`), or an inactive dash (`–`), alongside
// positive installed-copy evidence (`findInstalledPlugin`), row-end reason lines (`rowReasons`), and the dynamic
// `Items (?)` help card (`gridHelpCard`). For a native tool where this plugin is installed, the cell reports this
// plugin's installed copy's state. Not here: DOM drawing (`pluginpage.ts`), whole-plugin box state (`pluginstatus.ts`),
// Library row lines (`pluginline.ts`), or clicking (`pluginstate.ts`, `matrix.ts`).
import type { ItemRow } from './itemrow.ts';
import { currentIndex, type ItemKind, type LibraryItem } from './library.ts';
import { inHarnessDoes, TOOL_STATE_WORDS, type SwitchDrawn, type ToolSwitch } from './libraryrow.ts';
import type { FilePart } from './pluginfiles.ts';
import { cantSwitchSkill, NO_SKILL_SWITCH, noSingleSwitch, notInCopy, pageOfPart, partWords, PREVIEW_ONLY, recordUnread, samePart, skillOff, stateOf, toolSaid, unavailable } from './pluginstatus.ts';
import { hasOwnSwitch, onNow } from './pluginswitch.ts';
import { holds, takesPlugins } from './presence.ts';
import { pluginLink } from './sourcelink.ts';
import type { HarnessId, HomeView, InstalledPlugin, InstallState, LibraryFacts, MarketplaceView, OfferedPart, PluginDetail, PluginItemLine, PluginView, PluginsView } from './types.ts';
import { nameOfFile } from './values.ts';
import { toolNames as names, toolShortNames as shortNames } from './words.ts';

/** Drawn state of a tool's checkbox under Whole plugin (including working, waiting, disabled, or suppressed). */
export interface DrawnBox { canAct: boolean; ticked: boolean; reason?: string; boxBlocked?: boolean; boxOff?: string }

export type SwitchAct = 'skill' | 'linked' | 'alone-off' | 'put-only';
export type DashCell = 'plugin-off' | 'not-installed' | 'ignored' | 'not-supported' | 'own-copy' | 'switched-off' | 'not-in-copy' | 'held' | 'not-known' | 'cannot' | 'none';

export type CellLook =
  | { look: 'switch'; act: SwitchAct; state: 'on' | 'off'; id: string; label: string; disabled?: boolean | string; alert?: string; reasonForRow?: string }
  | { look: 'quiet'; text: string; hover: string; dataCell: 'with-plugin' | 'another-way'; renamed?: string }
  | { look: 'dash'; hover: string; dataCell: DashCell; clash?: { disabled: boolean | string }; renamed?: string };

/** Pre-resolved linked-On or owned-standalone Library route data. */
export interface LinkedCellData {
  row: ItemRow; item: LibraryItem; cell: ToolSwitch | 'kind'; drawn?: SwitchDrawn;
  alert?: string; copyWord: string; clashEligible: boolean;
  aloneOff?: { cell: 'cannot' | 'another-way' | 'own-copy'; why: string };
}

type KindSlice = Pick<HomeView['skills'], 'items' | 'library' | 'unread'>;

/** Pure plain-data input for `cellLook`. */
export interface CellInput {
  mode: 'unified' | 'fallback'; kind: ItemKind; tool: HarnessId;
  view: PluginsView; entry: MarketplaceView; plugin: PluginView; marketIndex: number;
  part?: FilePart; line?: PluginItemLine; detail?: PluginDetail;
  home?: { pluginItems?: readonly InstalledPlugin[]; pluginRecordsUnread?: readonly HarnessId[]; skills?: KindSlice; agents?: KindSlice; mcp?: KindSlice };
  drawnBox: DrawnBox; cantChange: boolean | string; acting?: string; busyReason?: string;
  wholeBlock?: { reason: string; unread: boolean }; linked?: LinkedCellData;
  offer?: { offered?: OfferedPart; isOffered: boolean; uniqueOffer: boolean; canOffer: boolean; currentDetail: boolean; lineState?: string };
}

const reasonText = (disabled: boolean | string, view: PluginsView, fallback = 'Reading…') =>
  (typeof disabled === 'string' ? disabled : !view.canWrite ? view.reason ?? PREVIEW_ONLY : fallback);

/** Builds one switch cell with its accessible label, alert prefix, and disabled row reason. */
function makeSwitch(act: SwitchAct, state: 'on' | 'off', id: string, name: string, tool: HarnessId, disabled: boolean | string, view: PluginsView, actBody: string, alert?: string): CellLook {
  const why = disabled ? reasonText(disabled, view) : undefined;
  const reasonForRow = disabled ? [alert, why].filter(Boolean).join(' ') : undefined;
  return {
    look: 'switch', act, state, id,
    label: `${name} in ${names[tool]}: ${state}. ${alert ? `${alert} ` : ''}${why ?? actBody}`,
    ...(disabled ? { disabled, reasonForRow } : {}),
    ...(alert ? { alert } : {}),
  };
}

const quiet = (dataCell: 'with-plugin' | 'another-way', text: string, hover: string, renamed?: string): CellLook =>
  ({ look: 'quiet', dataCell, text, hover, ...(renamed ? { renamed } : {}) });
const dash = (dataCell: DashCell, hover: string, extra?: { clash?: { disabled: boolean | string }; renamed?: string }): CellLook =>
  ({ look: 'dash', dataCell, hover, ...extra });

/** Short label for an observed active load from another tool's folder, shared folder, or symlink. */
export function anotherWayWord(row: Pick<LibraryFacts, 'takeOver' | 'anotherWay' | 'readsFrom'> | undefined, tool: HarnessId, short = true): string {
  const take = row?.takeOver?.[tool]?.kind;
  const way = row?.anotherWay?.[tool];
  const from = row?.readsFrom?.[tool] ?? (Object.keys(names) as HarnessId[]).find(each => each !== tool && way?.includes(`${names[each]}’s`));
  if (from) return `Via ${(short ? shortNames : names)[from]}`;
  if (take === 'shared' || way?.includes('.agents/skills')) return 'Shared copy';
  if (take === 'link' || way?.includes('through a link')) return 'Via link';
  return TOOL_STATE_WORDS['another-way'];
}

/** Finds the matching `InstalledPlugin` read for `(tool, plugin, marketName)`, resolving Anthropic Directory bound ids. */
export function findInstalledPlugin(pluginItems: readonly InstalledPlugin[] | undefined, tool: HarnessId, plugin: string, marketName: string, directory?: string): InstalledPlugin | undefined {
  if (!pluginItems?.length) return undefined;
  const at = directory ? directory.lastIndexOf('@') : -1;
  if (directory && at <= 0) return undefined;
  const wantPlugin = directory ? directory.slice(0, at) : plugin;
  const wantMarket = directory ? directory.slice(at + 1) : marketName;
  return pluginItems.find(each => each.tool === tool && each.plugin === wantPlugin && each.marketName === wantMarket);
}

type AnotherWayFacts = Pick<LibraryFacts, 'takeOver' | 'anotherWay' | 'readsFrom' | 'loads' | 'alsoLoads' | 'plugin'> & { switchedOff?: readonly string[]; pluginOn?: readonly string[] };

/** Decides an `another-way` cell from observed load and switch state, keeping whole-plugin holds inactive. */
function anotherWayLook(facts: AnotherWayFacts | undefined, tool: HarnessId, name: string): CellLook {
  const where = names[tool], way = facts?.anotherWay?.[tool], loaded = facts?.loads?.[tool], from = facts?.readsFrom?.[tool];
  if (facts?.switchedOff?.includes(tool) || loaded?.switchedOff) return dash('switched-off', way ?? `${where}’s own settings keep ${name} off.`);
  const activePlugin = !!facts?.plugin?.[tool] && !facts.plugin[tool]!.off && (facts.pluginOn === undefined || facts.pluginOn.includes(tool));
  if ((!!loaded && !loaded.switchedOff) || !!facts?.alsoLoads?.[tool] || !!from || !!facts?.takeOver?.[tool] || activePlugin) {
    return quiet('another-way', anotherWayWord(facts, tool), way ?? (from ? `Reads ${names[from]}’s copy.` : `${where} has ${name} another way.`));
  }
  const offPlugin = !!facts?.plugin?.[tool]?.off || !!way?.includes(', turned off there');
  return dash(offPlugin ? 'plugin-off' : 'cannot', way ?? `${where} doesn’t load ${name} right now.`);
}

/** Appends Whole plugin box advice only when the drawn box can act right now. */
function boxHover({ view, entry, plugin, tool, drawnBox }: CellInput, lead: string, actPhrase: string, noSingle?: string, fallbackUnavailable = false): string {
  if (drawnBox.canAct) return `${lead} ${noSingle ? `${noSingle}: ` : ''}${names[tool]}’s box under Whole plugin ${actPhrase}`;
  const why = (fallbackUnavailable ? unavailable(view, entry, plugin.name, tool) : undefined) ?? drawnBox.reason ?? '';
  return `${lead}${noSingle ? ` ${noSingle}.` : ''}${why ? ` ${why}` : ''}`;
}

/** True when a native tool's plugin record or own settings could not be confirmed for `needWhole`. */
const pluginRecordMissing = ({ entry, plugin, tool, home }: CellInput, st: Extract<InstallState, { state: 'installed' }>, needWhole: boolean) => {
  const owed = entry.switches?.[plugin.name]?.tools[tool];
  return (needWhole && (!owed || st.ownSettings === 'unknown')) || owed?.has === 'unknown' || !!home?.pluginRecordsUnread?.includes(tool);
};

type InstalledEvidence =
  | { status: 'unknown'; reason: string }
  | { status: 'absent'; reason: string }
  | { status: 'off' }
  | { status: 'present'; installedName: string; active: boolean; exactName: boolean };

/** Positive evidence check for an installed native copy: separates unknown/conflicting reads, known absence, and presence + `onNow`. */
function installedEvidence(input: CellInput, part: FilePart, st: Extract<InstallState, { state: 'installed' }>): InstalledEvidence {
  const { entry, plugin, kind, tool, detail, home } = input, where = names[tool];
  if (pluginRecordMissing(input, st, kind !== 'skill' || !!NO_SKILL_SWITCH[tool])) return { status: 'unknown', reason: recordUnread(tool) };
  const install = findInstalledPlugin(home?.pluginItems, tool, plugin.name, entry.name, st.directory), detailCopy = detail?.installed?.[tool];
  const unknown = (reason: string): InstalledEvidence => ({ status: 'unknown', reason });
  const absent = (): InstalledEvidence => ({ status: 'absent', reason: kind === 'skill' ? notInCopy(tool, part.name) : `The copy ${where} has installed has no ${partWords[kind][0]} named “${part.name}”.` });
  const copyUnread = `${where} has ${plugin.name} installed, but the copy can’t be read.`;
  const copyConflict = `${where}’s installed copy couldn’t be confirmed right now.`;
  if (st.off) return install && !install.problem && !install.off ? unknown(copyConflict) : { status: 'off' };
  if (install?.off) return unknown(copyConflict);
  if (install?.problem) return unknown(install.problemKind === 'missing' ? `${where} has ${plugin.name} installed, but its installed files are missing.` : copyUnread);

  if (kind === 'mcp') {
    if (!install) return unknown(copyUnread);
    const hit = install.items.find(each => each.kind === 'mcp' && each.name === part.name);
    return hit ? { status: 'present', installedName: hit.name, active: onNow({ kind: 'mcp', name: hit.name, tool, install }), exactName: true } : absent();
  }
  if (kind === 'skill') {
    const detailHit = detailCopy?.skills.find(each => each.path === part.key), installSkills = install?.items.filter(each => each.kind === 'skill');
    const hasPaths = !!installSkills?.some(each => each.path !== undefined);
    const installHit = installSkills?.find(each => (hasPaths ? each.path === part.key : samePart(each, { kind: 'skill', name: detailHit?.name ?? part.name })));
    if (detailCopy && install && (!!detailHit !== !!installHit || (detailHit && installHit && !samePart({ kind: 'skill', name: detailHit.name }, installHit)))) return unknown(copyConflict);
    if (detailCopy || install) {
      const found = installHit ?? detailHit;
      if (!found) return st.skills?.includes(part.name) ? unknown(copyConflict) : absent();
      if (st.skills && !st.skills.includes(found.name)) return unknown(copyConflict);
      const active = NO_SKILL_SWITCH[tool] ? (install ? onNow({ kind: 'skill', name: found.name, tool, install }) : true) : !skillOff(entry, plugin.name, tool, found.name);
      if (!NO_SKILL_SWITCH[tool] && install && onNow({ kind: 'skill', name: found.name, tool, install }) !== active) return unknown(copyConflict);
      return { status: 'present', installedName: found.name, active, exactName: found.name === part.name };
    }
    if (NO_SKILL_SWITCH[tool] || !st.skills) return unknown(copyUnread);
    return st.skills.includes(part.name) ? { status: 'present', installedName: part.name, active: !skillOff(entry, plugin.name, tool, part.name), exactName: true } : absent();
  }

  const detailHit = detailCopy?.agents.find(each => each.path === part.key), installAgents = install?.items.filter(each => each.kind === 'agent');
  const leafKey = part.key === '.' ? plugin.name : nameOfFile(part.key.split('/').at(-1)!);
  const installHits = installAgents && !detailCopy ? installAgents.filter(each => each.keyName === leafKey || samePart(each, { kind: 'agent', name: part.name })) : undefined;
  if (installHits && installHits.length > 1) return unknown(copyConflict);
  const installHit = installAgents && detailHit ? installAgents.find(each => samePart(each, { kind: 'agent', name: detailHit.name })) : installHits?.[0];
  const nameRef = { kind: 'agent' as const, name: part.name };
  const agentConflict = !!detailCopy && !!install && ((!!detailHit && !installHit)
    || (!detailHit && installAgents!.some(each => samePart(each, nameRef)) && !detailCopy.agents.some(each => samePart({ kind: 'agent', name: each.name }, nameRef))));
  if (agentConflict) return unknown(copyConflict);
  if (!detailCopy && !install) return unknown(copyUnread);
  const found = detailCopy ? detailHit : installHit;
  if (!found) return absent();
  if (hasOwnSwitch(tool, 'agent') && !install) return unknown(copyUnread);
  return { status: 'present', installedName: found.name, active: install ? onNow({ kind: 'agent', name: found.name, tool, install }) : true, exactName: found.name === part.name };
}

/** Decides a linked-On or owned-standalone Library cell from its resolved `toolSwitch` state. */
function linkedLook({ view, plugin, marketIndex, tool, line, cantChange, busyReason }: CellInput, linked: LinkedCellData): CellLook {
  const { row, item, cell, drawn, alert, copyWord, clashEligible, aloneOff } = linked;
  const where = names[tool], ref = line!, id = `pitem-${marketIndex}-${plugin.name}-${tool}-${ref.kind}-${ref.key}`;
  if (cell === 'kind') return dash('not-supported', `${where} takes no ${partWords[ref.kind][1]}.`);
  if (!item.on && cell === 'switch') {
    if (aloneOff) return aloneOff.cell === 'another-way' ? anotherWayLook(row, tool, ref.name) : dash(aloneOff.cell, aloneOff.why);
    return makeSwitch('alone-off', 'off', id, ref.name, tool, cantChange || busyReason || false, view, `Click to turn it on in ${where} only.`);
  }
  if (cell === 'switch') {
    const on = drawn ? !drawn.out : !ref.except?.includes(tool);
    return makeSwitch('linked', on ? 'on' : 'off', id, ref.name, tool, cantChange || (!drawn ? 'Reading…' : false), view, inHarnessDoes(where, !on, copyWord, true), alert);
  }
  if (cell === 'own-copy') {
    if (!clashEligible) return dash('own-copy', `${where} has its own copy of ${ref.name}, which stays as it is.`);
    const disabled = cantChange || (!drawn ? 'Reading…' : false);
    return dash('own-copy', disabled ? `${where} has its own copy of ${ref.name}. ${reasonText(disabled, view)}` : `${where} has its own copy of ${ref.name}. Use the plugin’s copy, on this row, replaces it.`, { clash: { disabled } });
  }
  if (cell === 'another-way') return anotherWayLook(row, tool, ref.name);
  if (cell === 'switched-off') return dash('switched-off', `${where}’s own settings keep ${ref.name} off.`);
  if (cell === 'cannot') return dash('cannot', row.cannot?.[tool] ?? `${where} can’t take ${ref.name}.`);
  return dash('none', `${ref.name} isn’t in Central Knot.`);
}

/** Decides a static cell for a native tool without an installed plugin (confirmed not-installed vs unread). */
function uninstalledNativeStatic(input: CellInput): CellLook {
  const { entry, plugin, tool, home } = input;
  const raw = entry.states[plugin.name]?.[tool], owed = entry.switches?.[plugin.name]?.tools[tool];
  if (raw?.state === 'not-installed' && !!owed && owed.has !== 'unknown' && !home?.pluginRecordsUnread?.includes(tool)) {
    return dash('not-installed', boxHover(input, `Not installed in ${names[tool]}.`, `installs ${plugin.name}.`, undefined, true));
  }
  return dash('not-known', recordUnread(tool));
}

/** Decides an unlinked or linked-Off pre-install placement cell from offered-part and Library facts. */
function placementLook(input: CellInput): CellLook {
  const { view, entry, plugin, marketIndex, kind, tool, line, drawnBox, cantChange, busyReason, home } = input;
  const { offered, isOffered, uniqueOffer, canOffer, currentDetail, lineState } = input.offer!;
  const part = input.part!, where = names[tool];
  if (line && ['deleted', 'going', 'not-brought', 'alike'].includes(line.state)) return dash('none', lineState || `${where} can’t take ${part.name}.`);
  if (takesPlugins(tool) && (!isOffered || !canOffer || !offered)) return uninstalledNativeStatic(input);
  const offerKey = uniqueOffer ? offered!.key : undefined, kindView = home?.[pageOfPart[kind]];
  const facts = offerKey ? kindView?.items.find(each => each.key === offerKey) : undefined;
  const libItem = offerKey && kindView?.library && Object.hasOwn(kindView.library, offerKey) ? kindView.library[offerKey] : undefined;
  const liveLib = !!libItem && !libItem.deleted, link = pluginLink(plugin.name, entry.name);
  const curVer = libItem ? libItem.versions[currentIndex(libItem)] : undefined;
  const mine = liveLib && ((!!facts?.fromSource && !facts.fromSource.removed && facts.fromSource.link === link)
    || (!facts?.fromSource && curVer?.from?.how === 'source' && curVer.from.link === link));
  const otherLib = liveLib && !mine;
  const cantOffer = !isOffered || !canOffer ? `${where} can’t take ${part.name} right now.`
    : !offered || !uniqueOffer ? `${where} can’t take ${part.name}.`
    : offered.unreadable ? `${where} can’t take ${part.name}: ${offered.unreadable}.`
    : offered.cannot?.[tool];
  const pluginOnlyHold = takesPlugins(tool) && mine && !!facts?.cannot?.[tool]?.startsWith(`${where} gets it only with the plugin ${plugin.name}, `);
  const cantHere = cantOffer ?? (!holds(tool, kind) || !offerKey?.trim() || offerKey.length > 300 ? `${where} can’t take ${part.name}.`
    : drawnBox.boxBlocked ? drawnBox.boxOff ?? `${where} can’t take ${part.name}.`
    : !kindView ? 'Reading…'
    : kindView.unread?.includes(tool) ? `${where}’s ${partWords[kind][1]} couldn’t be read just now.`
    : otherLib && !!facts?.fromSource && !facts.fromSource.removed ? `Another source has ${part.name} here.`
    : facts?.unseen?.[tool] ?? (pluginOnlyHold ? undefined : facts?.cannot?.[tool]));
  if (cantHere) return dash('cannot', cantHere);
  if (otherLib || (facts?.copies[tool] && libItem?.applied[tool] === undefined)) {
    return dash('own-copy', otherLib ? `You keep your own ${partWords[kind][0]} named ${part.name}, not ${plugin.name}’s.` : `${where} has its own copy of ${part.name}, which stays as it is.`);
  }
  if (facts?.anotherWay?.[tool]) return anotherWayLook(facts, tool, part.name);
  if (facts?.switchedOff?.includes(tool)) return dash('switched-off', `${where}’s own settings keep ${part.name} off.`);
  const displayName = offered?.name ?? line?.name ?? part.name;
  const act = line?.state === 'linked' || line?.state === 'update'
    ? `Click to turn ${displayName} on in ${where}; Undo puts it back.`
    : `Click to put only ${displayName} in ${where}, following ${plugin.name}; Undo takes it out again.`;
  return makeSwitch('put-only', 'off', `pitem-${marketIndex}-${plugin.name}-${tool}-${kind}-${offerKey}`, displayName, tool, cantChange || (!currentDetail ? 'Reading…' : false) || busyReason || false, view, act);
}

/** One rule deciding the cell look for every item row on a plugin's page (unified Skills/Agents/MCP and fallback Its items). */
export function cellLook(input: CellInput): CellLook {
  const { mode, kind, tool, view, entry, plugin, marketIndex, part, line, linked, wholeBlock, acting, home } = input;
  const where = names[tool];
  if (mode === 'fallback') {
    if (linked) return linkedLook(input, linked);
    if (!takesPlugins(tool) && !holds(tool, kind)) return dash('not-supported', `${where} takes no ${partWords[kind][1]}.`);
    return dash('none', takesPlugins(tool) ? `${where} doesn’t hold ${line?.name ?? ''} alone.` : `${where} can’t take ${line?.name ?? ''}.`);
  }
  if (!takesPlugins(tool)) {
    if (!holds(tool, kind)) return dash('not-supported', `${where} takes no ${partWords[kind][1]}.`);
    return linked ? linkedLook(input, linked) : placementLook(input);
  }
  const st = stateOf(entry, plugin.name, tool);
  if (st.state === 'held' || st.state === 'not-known') return dash(st.state, st.reason);
  if (st.state === 'installed') {
    if (kind === 'agent' && tool === 'codex-cli') {
      if (pluginRecordMissing(input, st, true)) return dash('not-known', recordUnread(tool));
      const install = findInstalledPlugin(home?.pluginItems, tool, plugin.name, entry.name, st.directory);
      const offNote = st.off && !(install && !install.problem && !install.off) ? ' (currently off under Whole plugin)' : '';
      return dash('ignored', `Codex ignores a plugin’s agents while ${plugin.name} is installed there${offNote}.`);
    }
    const ev = installedEvidence(input, part!, st);
    if (ev.status === 'unknown') return dash('not-known', ev.reason);
    if (ev.status === 'off') return dash('plugin-off', boxHover(input, `${plugin.name} is off in ${where}.`, 'turns the plugin on.'));
    if (ev.status === 'absent') return dash('not-in-copy', ev.reason);
    if (kind === 'skill' && !NO_SKILL_SWITCH[tool]) {
      if (!ev.exactName) {
        return ev.active
          ? quiet('with-plugin', 'With plugin', boxHover(input, `On in ${where} with ${plugin.name} (as “${ev.installedName}”).`, `turns ${plugin.name} off.`), ev.installedName)
          : dash('switched-off', `Off in ${where}’s own settings while ${plugin.name} is on (installed as “${ev.installedName}”).`, { renamed: ev.installedName });
      }
      const why = cantSwitchSkill(view, entry, plugin.name, tool, part!.name);
      if (!why || why === PREVIEW_ONLY) {
        return makeSwitch('skill', ev.active ? 'on' : 'off', `pskill-${marketIndex}-${plugin.name}-${part!.name}-${tool}`, part!.name, tool,
          acting || (!view.canWrite ? view.reason ?? PREVIEW_ONLY : false), view, `Click to turn it ${ev.active ? 'off' : 'on'} now; Undo turns it back.`);
      }
      if (ev.active) return quiet('with-plugin', 'With plugin', `On in ${where} with ${plugin.name}. ${why}`);
      return dash('cannot', skillOff(entry, plugin.name, tool, part!.name)?.held ? why : `Off in ${where}. ${why}`);
    }
    if (!ev.active) return dash('switched-off', `Off in ${where}’s own settings while ${plugin.name} is on.`);
    const noSingle = (kind === 'skill' ? !!NO_SKILL_SWITCH[tool] : !hasOwnSwitch(tool, kind)) ? noSingleSwitch(tool, kind) : undefined;
    return quiet('with-plugin', 'With plugin', boxHover(input, `On in ${where} with ${plugin.name}.`, `turns ${plugin.name} off.`, noSingle));
  }
  if (kind === 'mcp' || (kind === 'agent' && tool !== 'codex-cli')) return uninstalledNativeStatic(input);
  if (wholeBlock) return dash(wholeBlock.unread ? 'not-known' : 'cannot', wholeBlock.reason);
  return linked ? linkedLook(input, linked) : placementLook(input);
}

/** One reason line per non-live-switch cell on a row (`quiet`, `dash`, or disabled `switch`); empty when all cells are enabled switches. */
export function rowReasons(tools: readonly HarnessId[], looks: readonly CellLook[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tools.length && i < looks.length; i++) {
    const cell = looks[i]!;
    if (cell.look === 'quiet' || cell.look === 'dash') out.push(toolSaid(tools[i]!, cell.hover));
    else if (cell.reasonForRow) out.push(toolSaid(tools[i]!, cell.reasonForRow));
  }
  return out;
}

/** Dynamic `Items (?)` help card lines derived from what actually rendered in the grid (installed skills, linked copies, placement). */
export function gridHelpCard(pluginName: string, present: { skill: boolean; linked: boolean; placement: boolean; withPlugin: boolean; dash: boolean }): string[] {
  const lines: string[] = [];
  if (present.skill) lines.push('On an installed skill, a switch uses that tool’s own setting to turn that skill on or off.');
  if (present.linked) lines.push(`On a linked copy, a switch turns that item on or off in that tool; it follows ${pluginName}’s updates.`);
  if (present.placement) lines.push(`On an unplaced item, an off switch puts only that item in that tool, following ${pluginName}’s updates.`);
  if (present.withPlugin) lines.push('With plugin: active here with the whole plugin.');
  if (present.dash) lines.push('–: not active here. Hover a cell, or open the row’s info mark, to see why.');
  return lines;
}
