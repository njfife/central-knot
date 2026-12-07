// Pure cell decision for every item row on a plugin's page (unified Skills, Agents and MCP servers rows, plus
// fallback Its items rows), without the DOM: decides whether each tool's cell is a live switch (installed skill,
// MCP server or Claude Code agent, linked Library item, or standalone Put only), quiet text (`On`, or muted `Off`, where a
// plugin has it in that tool, which pluginpage.ts renderCell draws after the plugin mark; `Yours`, `Via <ShortTool>`,
// `Shared copy`, `Via link`, `Another way`), or an inactive dash (`–`), each word or dash with its reason (`hover`, the card of
// its mark), alongside per-tool part matching (`matchToolParts`, shared with `pluginfiles.ts filePartsOf`), installed-copy lookup
// (`findInstalledPlugin`), the row's (i) lines for its switches that can't be pressed (`rowReasons`), and the key's item lines (`gridHelpCard`).
// For a native tool where this plugin is installed, the cell reports this plugin's installed copy's state. Not here:
// DOM drawing (`pluginpage.ts`), whole-plugin box state (`pluginstatus.ts`), Library row lines (`pluginline.ts`), or
// clicking (`pluginstate.ts`, `matrix.ts`).
import type { ItemRow } from './itemrow.ts';
import { currentIndex, type ItemKind, type LibraryItem } from './library.ts';
import { inHarnessDoes, TOOL_STATE_WORDS, type SwitchDrawn, type ToolSwitch } from './libraryrow.ts';
import type { FilePart } from './pluginfiles.ts';
import { takeApartActionPhrase, type TakeApartPlan } from './pluginline.ts';
import { cantSwitchSkill, NO_SKILL_SWITCH, pageOfPart, partWords, PREVIEW_ONLY, recordUnread, samePart, skillOff, stateOf, toolSaid, unavailable, validPartTarget } from './pluginstatus.ts';
import { cantSwitch, copilotByName, hasOwnSwitch, onNow, type PluginItemAt } from './pluginswitch.ts';
import { holds, takesPlugins } from './presence.ts';
import { pluginLink } from './sourcelink.ts';
import type { HarnessId, HomeView, InstalledPlugin, InstallState, LibraryFacts, MarketplaceView, OfferedPart, PluginDetail, PluginItem, PluginItemLine, PluginView, PluginsView } from './types.ts';
import { nameOfFile, sameSource } from './values.ts';
import { andList, toolNames as names, toolShortNames as shortNames } from './words.ts';

/** Drawn state of a tool's checkbox under Whole plugin (including working, waiting, disabled, or suppressed). */
export interface DrawnBox { canAct: boolean; reason?: string; boxBlocked?: boolean; boxOff?: string }

/** Installed target payload required by a live `part` switch (bound Anthropic Directory ids resolved at decision time). */
export interface PartTarget { source: string; marketName: string; plugin: string; part: { kind: 'mcp' | 'agent'; name: string } }

export type SwitchAct = 'skill' | 'part' | 'take-apart' | 'linked' | 'alone-off' | 'put-only';
export type QuietCell = 'with-plugin' | 'another-way' | 'own-copy' | 'plugin-off';
export type DashCell = 'not-installed' | 'ignored' | 'not-supported' | 'own-copy' | 'switched-off' | 'not-in-copy' | 'held' | 'not-known' | 'cannot' | 'none';

type SwitchBase = { look: 'switch'; state: 'on' | 'off'; id: string; label: string; disabled?: boolean | string; alert?: string; rowReason?: string };

/**
 * Drawn cell for one tool on an item row. A switch that can't be pressed (`disabled`) carries `rowReason`, its line in the row's
 * (i) without the tool's name; a quiet word or a dash carries its reason in `hover`, the card of its own mark (pluginpage.ts renderCell).
 */
export type CellLook =
  | (SwitchBase & { act: Exclude<SwitchAct, 'part' | 'take-apart'> })
  | (SwitchBase & { act: 'part'; target: PartTarget })
  | (SwitchBase & { act: 'take-apart'; skillKey: string })
  | { look: 'quiet'; text: string; hover: string; dataCell: QuietCell; clash?: { disabled: boolean | string } }
  | { look: 'dash'; hover: string; dataCell: DashCell };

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
  takeApart?: (through: PluginItemAt) => { key: string; name: string; plan: Pick<TakeApartPlan, 'placed' | 'newlyOffered'> } | undefined;
}

const reasonText = (disabled: boolean | string, view: PluginsView, fallback = 'Reading…') =>
  (typeof disabled === 'string' ? disabled : !view.canWrite ? view.reason ?? PREVIEW_ONLY : fallback);

/** Builds one switch cell with its accessible label, alert prefix, and disabled row reason. */
function makeSwitch<A extends SwitchAct>(act: A, state: 'on' | 'off', id: string, name: string, tool: HarnessId, disabled: boolean | string, view: PluginsView, actBody: string, alert?: string, tail = ''): SwitchBase & { act: A } {
  const why = disabled ? reasonText(disabled, view) : undefined;
  const rowReason = disabled ? [alert, why].filter(Boolean).join(' ') : undefined;
  return {
    look: 'switch',
    act,
    state,
    id,
    label: `${name} in ${names[tool]}: ${state}. ${alert ? `${alert} ` : ''}${why ?? actBody}${tail}`,
    ...(disabled ? { disabled, rowReason } : {}),
    ...(alert ? { alert } : {}),
  };
}

const quiet = (dataCell: QuietCell, text: string, hover: string, clash?: { disabled: boolean | string }): CellLook =>
  ({ look: 'quiet', dataCell, text, hover, ...(clash ? { clash } : {}) });
const dash = (dataCell: DashCell, hover: string): CellLook => ({ look: 'dash', dataCell, hover });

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

/** Finds the matching `InstalledPlugin` read for `(tool, plugin, marketName)`, resolving Anthropic Directory bound ids and rejecting conflicting non-directory sources. */
export function findInstalledPlugin(pluginItems: readonly InstalledPlugin[] | undefined, tool: HarnessId, plugin: string, marketName: string, directory?: string, source?: string): InstalledPlugin | undefined {
  if (!pluginItems?.length) return undefined;
  const at = directory ? directory.lastIndexOf('@') : -1;
  if (directory && at <= 0) return undefined;
  const wantPlugin = directory ? directory.slice(0, at) : plugin;
  const wantMarket = directory ? directory.slice(at + 1) : marketName;
  return pluginItems.find(each => each.tool === tool && each.plugin === wantPlugin && each.marketName === wantMarket
    && (!!directory || !source || !each.source || sameSource(each.source, source)));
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
  return offPlugin
    ? quiet('plugin-off', 'Off', way ?? `${where} doesn’t load ${name} right now.`)
    : dash('cannot', way ?? `${where} doesn’t load ${name} right now.`);
}

/** Trailing suffix (leading space or `''`) advising the tool's box above (on the plugin's row) when it can act, or giving the box’s own reason when it can’t, without repeating the tool name. */
function boxTail({ view, entry, plugin, kind, tool, drawnBox }: CellInput, actPhrase: string, noSingle = false, fallbackUnavailable = false): string {
  const single = noSingle ? `No switch for a single ${partWords[kind][0]} here` : '';
  if (drawnBox.canAct) return ` ${single ? `${single}; its` : 'Its'} box above ${actPhrase}`;
  const why = (fallbackUnavailable ? unavailable(view, entry, plugin.name, tool) : undefined) ?? drawnBox.reason ?? '';
  return `${single ? ` ${single}.` : ''}${why ? ` ${why}` : ''}`;
}

/** Per-tool result of matching installed skills or agents against a marketplace listing (path first, else unique same name). */
interface ToolPartMatch<T> {
  rowOf: (item: T) => { key: string; moved: boolean };
  forRow: (rowKey: string, rowName: string) => T | 'ambiguous' | undefined;
  hasName: (name: string) => boolean;
  duplicateName: (name: string) => boolean;
}

/**
 * Matches one tool's installed items against the marketplace listing (`offered`, empty when the listing wasn't read)
 * for that tool alone: path first, then a unique same-name match (when both listing and installed copy have one item
 * of that name and neither path is already matched). Shared by `pluginfiles.ts filePartsOf` and `installedEvidence`
 * so files and cells always land on the same row.
 */
export function matchToolParts<T extends { name: string; path: string }>(
  kind: 'skill' | 'agent',
  offered: readonly { path: string; name: string }[],
  installed: readonly T[],
): ToolPartMatch<T> {
  const same = (a: string, b: string) => samePart({ kind, name: a }, { kind, name: b });
  const countIn = (list: readonly { name: string }[], name: string) => list.filter(each => same(each.name, name)).length;
  const offeredPaths = new Set(offered.map(each => each.path));
  const installedPaths = new Set(installed.map(each => each.path));
  const rowMap = new Map<T, { key: string; moved: boolean }>();
  const byRow = new Map<string, T>();

  for (const item of installed) {
    let key = item.path;
    let moved = false;
    if (!offeredPaths.has(item.path) && countIn(installed, item.name) === 1) {
      const hits = offered.filter(each => same(each.name, item.name));
      if (hits.length === 1 && !installedPaths.has(hits[0]!.path)) {
        key = hits[0]!.path;
        moved = true;
      }
    }
    rowMap.set(item, { key, moved });
    byRow.set(key, item);
  }

  return {
    rowOf: item => rowMap.get(item) ?? { key: item.path, moved: false },
    forRow: (rowKey, rowName) => {
      const hit = byRow.get(rowKey);
      if (hit) return hit;
      if (offeredPaths.has(rowKey) && countIn(installed, rowName) > 1) return 'ambiguous';
      return undefined;
    },
    hasName: name => countIn(installed, name) > 0,
    duplicateName: name => countIn(installed, name) > 1,
  };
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
  | { status: 'present'; installedName: string; active: boolean; exactName: boolean; install?: InstalledPlugin; partial?: true };

/** Positive evidence check for an installed native copy: separates unknown/partial/conflicting reads, confirmed absence, and presence + `onNow`. */
function installedEvidence(input: CellInput, part: FilePart, st: Extract<InstallState, { state: 'installed' }>): InstalledEvidence {
  const { entry, plugin, kind, tool, detail, home } = input, where = names[tool];
  if (pluginRecordMissing(input, st, kind !== 'skill' || !!NO_SKILL_SWITCH[tool])) return { status: 'unknown', reason: recordUnread(tool) };
  const install = findInstalledPlugin(home?.pluginItems, tool, plugin.name, entry.name, st.directory, entry.source), detailCopy = detail?.installed?.[tool];
  const unknown = (reason: string): InstalledEvidence => ({ status: 'unknown', reason });
  const copyUnread = `${where} has ${plugin.name} installed, but the copy can’t be read.`;
  const someKindRead = kind !== 'mcp' && ((detailCopy?.[kind === 'skill' ? 'skills' : 'agents'].length ?? 0) > 0 || !!install?.items.some(each => each.kind === kind));
  const kindGap = (noun: string) => (someKindRead ? `not all ${noun} could be read.` : `${noun} can’t be read.`);
  const kindNotRead = (): InstalledEvidence => unknown(`${where}’s installed copy of ${plugin.name}: ${kindGap(`its ${partWords[kind][1]}`)}`);
  const copyConflict = `${where}’s installed copy couldn’t be confirmed right now.`;
  const duplicateInCopy = (name: string) => `${where}’s installed copy has more than one ${partWords[kind][0]} named “${name}”.`;
  const kindUnread = !!install?.unread?.includes(kind) || !!detailCopy?.unread?.includes(kind);
  const conflict = () => (kindUnread ? kindNotRead() : unknown(copyConflict));
  const missing = `has no ${partWords[kind][0]} named “${part.name}”.`;
  const notFound = (): InstalledEvidence => (kindUnread ? kindNotRead()
    : { status: 'absent', reason: `The copy ${where} has installed ${missing}` });
  const place = kind === 'agent' ? 'at another path' : 'in another folder';
  const otherPlace: InstalledEvidence = { status: 'absent', reason: `In ${where} it sits ${place}.` };
  if (st.off) return install && !install.problem && !install.off ? unknown(copyConflict) : { status: 'off' };
  if (install?.off) return unknown(copyConflict);
  if (install?.problem) return unknown(install.problemKind === 'missing' ? `${where} has ${plugin.name} installed, but its installed files are missing.` : copyUnread);

  if (kind === 'mcp') {
    if (!install) return conflict();
    const hits = install.items.filter(each => each.kind === 'mcp' && each.name === part.name);
    if (hits.length > 1) return unknown(duplicateInCopy(part.name));
    const hit = hits[0];
    if (!hit) return notFound();
    if (install.partSwitchesHeld) return unknown(install.partSwitchesHeld);
    return { status: 'present', installedName: hit.name, active: onNow({ kind: 'mcp', name: hit.name, tool, install }), exactName: true, install };
  }
  if (kind === 'skill') {
    const offeredSkills = detail ? (detail.offered ? detail.skills : []) : [{ path: part.key, name: part.name }];
    const detailMatch = detailCopy ? matchToolParts('skill', offeredSkills, detailCopy.skills) : undefined;
    const detailHit = detailMatch?.forRow(part.key, part.name);
    const installSkills = install?.items.filter((each): each is PluginItem & { path: string } => each.kind === 'skill' && !!each.path);
    const installMatch = installSkills ? matchToolParts('skill', offeredSkills, installSkills) : undefined;
    const installHit = installMatch?.forRow(part.key, detailHit && detailHit !== 'ambiguous' ? detailHit.name : part.name);
    if (detailHit === 'ambiguous' || installHit === 'ambiguous') return unknown(duplicateInCopy(part.name));
    if (detailCopy && install && (!!detailHit !== !!installHit || (detailHit && installHit && !samePart({ kind: 'skill', name: detailHit.name }, installHit)))) return conflict();
    if (detailCopy || install) {
      const found = installHit ?? detailHit;
      if (!found) {
        if (detailCopy && install && detailMatch!.hasName(part.name) !== installMatch!.hasName(part.name)) return conflict();
        if (detailMatch?.hasName(part.name) || installMatch?.hasName(part.name)) return kindUnread ? kindNotRead() : otherPlace;
        return !kindUnread && st.skills?.includes(part.name) ? unknown(copyConflict) : notFound();
      }
      if (!NO_SKILL_SWITCH[tool] && (detailMatch?.duplicateName(found.name) || installMatch?.duplicateName(found.name))) return unknown(duplicateInCopy(found.name));
      if (st.skills && !st.skills.includes(found.name)) return unknown(copyConflict);
      const active = NO_SKILL_SWITCH[tool] ? (install ? onNow({ kind: 'skill', name: found.name, tool, install }) : true) : !skillOff(entry, plugin.name, tool, found.name);
      if (!NO_SKILL_SWITCH[tool] && install && onNow({ kind: 'skill', name: found.name, tool, install }) !== active) return unknown(copyConflict);
      return { status: 'present', installedName: found.name, active, exactName: found.name === part.name, install };
    }
    if (NO_SKILL_SWITCH[tool] || !st.skills) return unknown(copyConflict);
    if (offeredSkills.filter(each => samePart({ kind: 'skill', name: each.name }, { kind: 'skill', name: part.name })).length > 1) return unknown(copyConflict);
    return st.skills.includes(part.name) ? { status: 'present', installedName: part.name, active: !skillOff(entry, plugin.name, tool, part.name), exactName: true } : notFound();
  }

  const offeredAgents = detail ? (detail.offered ? detail.agents : []) : [{ path: part.key, name: part.name }];
  const detailMatch = detailCopy ? matchToolParts('agent', offeredAgents, detailCopy.agents) : undefined;
  const detailHit = detailMatch?.forRow(part.key, part.name);
  if (detailHit === 'ambiguous') return unknown(duplicateInCopy(part.name));
  const installAgents = install?.items.filter(each => each.kind === 'agent');
  const leafKey = part.key === '.' ? plugin.name : nameOfFile(part.key.split('/').at(-1)!);
  const installHits = installAgents && !detailCopy ? installAgents.filter(each => each.keyName === leafKey || samePart(each, { kind: 'agent', name: part.name })) : undefined;
  if (installHits && installHits.length > 1) {
    return installAgents!.filter(each => samePart(each, { kind: 'agent', name: part.name })).length > 1 ? unknown(duplicateInCopy(part.name)) : unknown(copyConflict);
  }
  const installHit = installAgents && detailHit ? installAgents.find(each => samePart(each, { kind: 'agent', name: detailHit.name })) : installHits?.[0];
  const agentConflict = !!detailCopy && !!install
    && (detailHit ? !installHit : detailMatch!.hasName(part.name) !== installAgents!.some(each => samePart(each, { kind: 'agent', name: part.name })));
  if (agentConflict) return conflict();
  if (!detailCopy && !install) return unknown(copyConflict);
  const found = detailCopy ? detailHit : installHit;
  if (!found) return !kindUnread && detailMatch?.hasName(part.name) ? otherPlace : notFound();
  if (hasOwnSwitch(tool, 'agent')) {
    if (!install) return unknown(copyConflict);
    if (detailMatch?.duplicateName(found.name) || installAgents!.filter(each => samePart(each, { kind: 'agent', name: found.name })).length > 1) {
      return unknown(duplicateInCopy(found.name));
    }
    if (install.partSwitchesHeld) return unknown(install.partSwitchesHeld);
  }
  return { status: 'present', installedName: found.name, active: install ? onNow({ kind: 'agent', name: found.name, tool, install }) : true, exactName: found.name === part.name, install, ...(kindUnread ? { partial: true as const } : {}) };
}

/** Decides a linked-On or owned-standalone Library cell from its resolved `toolSwitch` state. */
function linkedLook({ view, plugin, marketIndex, tool, line, cantChange, busyReason }: CellInput, linked: LinkedCellData): CellLook {
  const { row, item, cell, drawn, alert, copyWord, clashEligible, aloneOff } = linked;
  const where = names[tool], ref = line!, id = `pitem-${marketIndex}-${plugin.name}-${tool}-${ref.kind}-${ref.key}`;
  if (cell === 'kind') return dash('not-supported', `${where} takes no ${partWords[ref.kind][1]}.`);
  if (!item.on && cell === 'switch') {
    if (aloneOff) return aloneOff.cell === 'another-way' ? anotherWayLook(row, tool, ref.name) : aloneOff.cell === 'own-copy' ? quiet('own-copy', 'Yours', aloneOff.why) : dash(aloneOff.cell, aloneOff.why);
    return makeSwitch('alone-off', 'off', id, ref.name, tool, cantChange || busyReason || false, view, `Click to turn it on in ${where} only.`);
  }
  if (cell === 'switch') {
    const on = drawn ? !drawn.out : !ref.except?.includes(tool);
    return makeSwitch('linked', on ? 'on' : 'off', id, ref.name, tool, cantChange || (!drawn ? 'Reading…' : false), view, inHarnessDoes(where, !on, copyWord, true), alert);
  }
  if (cell === 'own-copy') {
    const dis = clashEligible ? cantChange || (!drawn ? 'Reading…' : false) : undefined;
    const tail = !clashEligible ? ', which stays as it is.' : dis ? `. ${reasonText(dis, view)}` : '. The button on this row replaces it with the plugin’s.';
    return quiet('own-copy', 'Yours', `${where} has its own copy of ${ref.name}${tail}`, clashEligible ? { disabled: dis! } : undefined);
  }
  if (cell === 'another-way') return anotherWayLook(row, tool, ref.name);
  if (cell === 'switched-off') return dash('switched-off', `${where}’s own settings keep ${ref.name} off.`);
  if (cell === 'cannot') return dash('cannot', row.cannot?.[tool] ?? `${where} can’t take ${ref.name}.`);
  if (cell === 'unseen') return dash('not-known', row.unseen?.[tool] ?? `${where}’s ${partWords[ref.kind][1]} couldn’t be read just now.`);
  return dash('none', `${ref.name} isn’t in Central Knot.`);
}

/** Decides a static cell for a native tool without an installed plugin (confirmed not-installed vs unread). */
function uninstalledNativeStatic(input: CellInput): CellLook {
  const { entry, plugin, tool, home } = input;
  const raw = entry.states[plugin.name]?.[tool], owed = entry.switches?.[plugin.name]?.tools[tool];
  if (raw?.state === 'not-installed' && !!owed && owed.has !== 'unknown' && !home?.pluginRecordsUnread?.includes(tool)) {
    const tail = boxTail(input, `installs ${plugin.name}.`, false, true);
    return dash('not-installed', `Not installed in ${names[tool]}.${tail}`);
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
    : offered?.unreadable ? `${where} can’t take ${part.name}: ${offered.unreadable}.`
    : !offered || !uniqueOffer ? `${where} can’t take ${part.name}.`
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
    const hover = otherLib ? `You keep your own ${partWords[kind][0]} named ${part.name}, not ${plugin.name}’s.` : `${where} has its own copy of ${part.name}, which stays as it is.`;
    return facts?.copies[tool] && !facts?.switchedOff?.includes(tool) ? quiet('own-copy', 'Yours', hover) : dash('own-copy', hover);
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
      const install = findInstalledPlugin(home?.pluginItems, tool, plugin.name, entry.name, st.directory, entry.source);
      const offNote = st.off && !(install && !install.problem && !install.off) ? ' (turned off there now)' : '';
      return dash('ignored', `Codex ignores a plugin’s agents while ${plugin.name} is installed there${offNote}.`);
    }
    const ev = installedEvidence(input, part!, st);
    if (ev.status === 'unknown') return dash('not-known', ev.reason);
    if (ev.status === 'off') return quiet('plugin-off', 'Off', `${plugin.name} is off in ${where}.${boxTail(input, 'turns the plugin on.')}`);
    if (ev.status === 'absent') return dash('not-in-copy', ev.reason);
    const withPlugin = (rest: string) => quiet('with-plugin', 'On', `On in ${where} with ${rest}`);
    const ownOff = (extra = '') => dash('switched-off', `Off in ${where}’s own settings while ${plugin.name} is on${extra}.`);
    if (kind === 'skill' && !NO_SKILL_SWITCH[tool]) {
      if (!ev.exactName) {
        return ev.active
          ? withPlugin(`${plugin.name} (as “${ev.installedName}”).${boxTail(input, `turns ${plugin.name} off.`)}`)
          : ownOff(` (installed as “${ev.installedName}”)`);
      }
      const why = cantSwitchSkill(view, entry, plugin.name, tool, part!.name);
      if (!why || why === PREVIEW_ONLY) {
        return makeSwitch('skill', ev.active ? 'on' : 'off', `pskill-${marketIndex}-${plugin.name}-${part!.name}-${tool}`, part!.name, tool,
          acting || (!view.canWrite ? view.reason ?? PREVIEW_ONLY : false), view, `Click to turn it ${ev.active ? 'off' : 'on'} now; Undo turns it back.`);
      }
      if (ev.active) return withPlugin(`${plugin.name}. ${why}`);
      return skillOff(entry, plugin.name, tool, part!.name)?.held ? dash('cannot', why) : dash('cannot', `Off in ${where}. ${why}`);
    }
    if (kind !== 'skill' && hasOwnSwitch(tool, kind)) {
      const install = ev.install!;
      if (!ev.exactName) {
        return ev.active
          ? withPlugin(`${plugin.name} (as “${ev.installedName}”).${boxTail(input, `turns ${plugin.name} off.`)}`)
          : ownOff(` (installed as “${ev.installedName}”)`);
      }
      const held = cantSwitch({ kind, name: ev.installedName, tool, install });
      if (held) return ev.active ? withPlugin(`${plugin.name}. ${held}`) : dash('cannot', `Off in ${where}. ${held}`);
      const target: PartTarget = { source: st.directory ? (install.source ?? '') : entry.source, marketName: install.marketName, plugin: install.plugin, part: { kind, name: ev.installedName } };
      if (!ev.partial && validPartTarget(target.source, target.marketName, target.plugin, target.part)) {
        const tail = kind === 'mcp' && tool === 'copilot-cli' ? ` ${copilotByName(ev.installedName, !ev.active)}` : '';
        return {
          ...makeSwitch('part', ev.active ? 'on' : 'off', `ppart-${marketIndex}-${plugin.name}-${kind}-${part!.name}-${tool}`, ev.installedName, tool,
            acting || (!view.canWrite ? view.reason ?? PREVIEW_ONLY : false), view, `Click to turn it ${ev.active ? 'off' : 'on'} now; Undo turns it back.`, undefined, tail),
          target,
        };
      }
    }
    if (!ev.active) return ownOff();
    if (kind === 'skill' && tool === 'claude-cli' && ev.install && input.takeApart) {
      const ta = input.takeApart({ kind: 'skill', name: ev.installedName, tool: 'claude-cli', install: ev.install });
      if (ta) {
        return {
          ...makeSwitch('take-apart', 'on', `ptakeapart-${marketIndex}-${plugin.name}-${ta.key}-claude-cli`, ta.name, tool,
            acting || input.busyReason || (!view.canWrite ? view.reason ?? PREVIEW_ONLY : false), view,
            `With ${plugin.name}. ${takeApartActionPhrase(plugin.name, ta.name, ta.plan)}; turning it off opens the Take apart question.`),
          skillKey: ta.key,
        };
      }
    }
    const noSingle = kind === 'skill' ? !!NO_SKILL_SWITCH[tool] : !hasOwnSwitch(tool, kind);
    return withPlugin(`${plugin.name}.${boxTail(input, `turns ${plugin.name} off.`, noSingle)}`);
  }
  if (wholeBlock) return dash(wholeBlock.unread ? 'not-known' : 'cannot', wholeBlock.reason);
  return linked ? linkedLook(input, linked) : input.offer ? placementLook(input) : uninstalledNativeStatic(input);
}

/**
 * The lines of a row's (i): one per distinct reason among switches that can't be pressed now (`disabled`), tools sharing
 * a reason grouped with `andList` in first-seen order; none where every switch can be.
 * A quiet word's or a dash's reason is not here: it is the card of that cell's own mark (pluginpage.ts renderCell).
 */
export function rowReasons(tools: readonly HarnessId[], looks: readonly CellLook[]): string[] {
  const byReason = new Map<string, HarnessId[]>();
  for (let i = 0; i < Math.min(tools.length, looks.length); i++) {
    const cell = looks[i]!;
    if (cell.look === 'switch' && cell.disabled && cell.rowReason) {
      const group = byReason.get(cell.rowReason);
      if (group) group.push(tools[i]!);
      else byReason.set(cell.rowReason, [tools[i]!]);
    }
  }
  return [...byReason.entries()].map(([reason, group]) =>
    (group.length === 1 ? toolSaid(group[0]!, reason) : `${andList(group.map(tool => names[tool]))}: ${reason}`));
}

/** The key's item lines, each only where the grid drew it (installed switches, Take apart, Library items, placement, On or Off beside the plugin mark, Yours, dashes). */
export const gridHelpCard = (pluginName: string, p: { skill: boolean; part?: boolean; takeApart?: boolean; linked: boolean; placement: boolean; withPlugin: boolean; ownCopy?: boolean; pluginOff?: boolean; dash: boolean }): string[] => [
  p.part ? 'On an installed item with its own setting in that tool, a switch turns it on or off.'
    : p.skill && 'On an installed skill with its own setting in that tool, a switch turns that skill on or off.',
  p.takeApart && 'On some Claude Code skills, switching off opens Take apart so you can review what will change.',
  p.linked && `Where this item is already in the Library, its switch turns it on or off in that tool, following ${pluginName}’s updates.`,
  p.placement && 'An off switch that offers to put only this item there follows the plugin’s updates.',
  (p.withPlugin || p.pluginOff) && 'On or Off beside the plugin mark: on or off with the plugin in that tool.',
  p.ownCopy && 'Yours: you keep your own item of that name in that tool.',
  p.dash && '–: hover or focus a dash for details.',
].filter((line): line is string => !!line);
