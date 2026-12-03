// Pure cell decision for every item row on a plugin's page (unified Skills, Agents and MCP servers rows, plus
// fallback Its items rows), without the DOM: decides whether each tool's cell is a live switch, quiet active text
// (`With plugin`, `Own copy`, `Via <ShortTool>`, `Shared copy`, `Via link`, `Another way`), or an inactive dash (`–`),
// alongside positive installed-copy evidence (`findInstalledPlugin`), row-end reason lines (`rowReasons`), and the dynamic
// `Items (?)` help card (`gridHelpCard`). For a native tool where this plugin is installed, the cell reports this
// plugin's installed copy's state. Not here: DOM drawing (`pluginpage.ts`), whole-plugin box state (`pluginstatus.ts`),
// Library row lines (`pluginline.ts`), or clicking (`pluginstate.ts`, `matrix.ts`).
import type { ItemRow } from './itemrow.ts';
import { currentIndex, type ItemKind, type LibraryItem } from './library.ts';
import { inHarnessDoes, TOOL_STATE_WORDS, type SwitchDrawn, type ToolSwitch } from './libraryrow.ts';
import type { FilePart } from './pluginfiles.ts';
import { cantSwitchSkill, NO_SKILL_SWITCH, notInCopy, pageOfPart, partWords, PREVIEW_ONLY, recordUnread, samePart, skillOff, stateOf, toolSaid, unavailable } from './pluginstatus.ts';
import { hasOwnSwitch, onNow } from './pluginswitch.ts';
import { holds, takesPlugins } from './presence.ts';
import { pluginLink } from './sourcelink.ts';
import type { HarnessId, HomeView, InstalledPlugin, InstallState, LibraryFacts, MarketplaceView, OfferedPart, PluginDetail, PluginItemLine, PluginView, PluginsView } from './types.ts';
import { nameOfFile } from './values.ts';
import { toolNames as names, toolShortNames as shortNames } from './words.ts';

/** Drawn state of a tool's checkbox under Whole plugin (including working, waiting, disabled, or suppressed). */
export interface DrawnBox { canAct: boolean; reason?: string; boxBlocked?: boolean; boxOff?: string }

export type SwitchAct = 'skill' | 'linked' | 'alone-off' | 'put-only';
export type DashCell = 'plugin-off' | 'not-installed' | 'ignored' | 'not-supported' | 'own-copy' | 'switched-off' | 'not-in-copy' | 'held' | 'not-known' | 'cannot' | 'none';

export type CellLook =
  | { look: 'switch'; act: SwitchAct; state: 'on' | 'off'; id: string; label: string; disabled?: boolean | string; alert?: string; reasonForRow?: string }
  | { look: 'quiet'; text: string; hover: string; dataCell: 'with-plugin' | 'another-way' | 'own-copy'; clash?: { disabled: boolean | string } }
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
}

const reasonText = (disabled: boolean | string, view: PluginsView, fallback = 'Reading…') =>
  (typeof disabled === 'string' ? disabled : !view.canWrite ? view.reason ?? PREVIEW_ONLY : fallback);

/** Builds one switch cell with its accessible label, alert prefix, and disabled row reason. */
function makeSwitch(act: SwitchAct, state: 'on' | 'off', id: string, name: string, tool: HarnessId, disabled: boolean | string, view: PluginsView, actBody: string, alert?: string): CellLook {
  const why = disabled ? reasonText(disabled, view) : undefined;
  const reasonForRow = disabled ? [alert, why].filter(Boolean).join(' ') : undefined;
  return {
    look: 'switch',
    act,
    state,
    id,
    label: `${name} in ${names[tool]}: ${state}. ${alert ? `${alert} ` : ''}${why ?? actBody}`,
    ...(disabled ? { disabled, reasonForRow } : {}),
    ...(alert ? { alert } : {}),
  };
}

const quiet = (dataCell: 'with-plugin' | 'another-way' | 'own-copy', text: string, hover: string, clash?: { disabled: boolean | string }): CellLook =>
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

/** Appends Whole plugin box advice only when the drawn box can act right now, without repeating the tool name. */
function boxHover({ view, entry, plugin, kind, tool, drawnBox }: CellInput, lead: string, actPhrase: string, noSingle = false, fallbackUnavailable = false): string {
  const single = noSingle ? `No switch for a single ${partWords[kind][0]} here` : '';
  if (drawnBox.canAct) return `${lead} ${single ? `${single}; its` : 'Its'} box under Whole plugin ${actPhrase}`;
  const why = (fallbackUnavailable ? unavailable(view, entry, plugin.name, tool) : undefined) ?? drawnBox.reason ?? '';
  return `${lead}${single ? ` ${single}.` : ''}${why ? ` ${why}` : ''}`;
}

/** Per-tool result of matching installed skills or agents against a marketplace listing (path first, else unique same name). */
export interface ToolPartMatch<T> {
  rowOf: (item: T) => { key: string; moved: boolean };
  forRow: (rowKey: string, rowName: string) => T | 'ambiguous' | undefined;
  hasName: (name: string) => boolean;
  duplicateName: (name: string) => boolean;
}

/**
 * Matches one tool's installed items against the marketplace listing (`offered`, empty when the listing wasn't read)
 * for that tool alone: path first, then a unique same-name match (when both listing and installed copy have one item
 * of that name and neither path is already matched). Shared by `pluginfiles.ts filePartsOf` and `installedEvidence`
 * so files and switches always land on the same row.
 */
export function matchToolParts<T extends { name: string; path?: string }>(
  kind: 'skill' | 'agent',
  offered: readonly { path: string; name: string }[],
  installed: readonly T[],
): ToolPartMatch<T> {
  const same = (a: string, b: string) => samePart({ kind, name: a }, { kind, name: b });
  const countIn = (list: readonly { name: string }[], name: string) => list.filter(each => same(each.name, name)).length;
  const offeredPaths = new Set(offered.map(each => each.path));
  const installedPaths = new Set(installed.map(each => each.path).filter((p): p is string => !!p));
  const rowMap = new Map<T, { key: string; moved: boolean }>();
  const byRow = new Map<string, T>();
  const noPath: T[] = [];

  for (const item of installed) {
    if (!item.path) {
      noPath.push(item);
      continue;
    }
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
    rowOf: item => rowMap.get(item) ?? { key: item.path ?? '', moved: false },
    forRow: (rowKey, rowName) => {
      const hit = byRow.get(rowKey);
      if (hit) return hit;
      if (offeredPaths.has(rowKey) && countIn(installed, rowName) > 1) return 'ambiguous';
      if (noPath.length) {
        const hits = noPath.filter(each => same(each.name, rowName));
        if (hits.length > 1) return 'ambiguous';
        if (hits.length === 1) return countIn(installed, rowName) > 1 ? 'ambiguous' : hits[0];
      }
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
  | { status: 'present'; installedName: string; active: boolean; exactName: boolean };

/** Positive evidence check for an installed native copy: separates unknown/partial/conflicting reads, confirmed absence, and presence + `onNow`. */
function installedEvidence(input: CellInput, part: FilePart, st: Extract<InstallState, { state: 'installed' }>): InstalledEvidence {
  const { entry, plugin, kind, tool, detail, home } = input, where = names[tool];
  if (pluginRecordMissing(input, st, kind !== 'skill' || !!NO_SKILL_SWITCH[tool])) return { status: 'unknown', reason: recordUnread(tool) };
  const install = findInstalledPlugin(home?.pluginItems, tool, plugin.name, entry.name, st.directory), detailCopy = detail?.installed?.[tool];
  const unknown = (reason: string): InstalledEvidence => ({ status: 'unknown', reason });
  const copyUnread = `${where} has ${plugin.name} installed, but the copy can’t be read.`;
  const someKindRead = kind !== 'mcp' && ((detailCopy?.[kind === 'skill' ? 'skills' : 'agents'].length ?? 0) > 0 || !!install?.items.some(each => each.kind === kind));
  const kindNotRead = someKindRead
    ? `${where}’s installed copy of ${plugin.name}: not all its ${partWords[kind][1]} could be read.`
    : `${where}’s installed copy of ${plugin.name}: its ${partWords[kind][1]} can’t be read.`;
  const copyConflict = `${where}’s installed copy couldn’t be confirmed right now.`;
  const kindUnread = !!install?.unread?.includes(kind) || !!detailCopy?.unread?.includes(kind);
  const notFound = (): InstalledEvidence => (kindUnread ? unknown(kindNotRead)
    : { status: 'absent', reason: kind === 'skill' ? notInCopy(tool, part.name) : `The copy ${where} has installed has no ${partWords[kind][0]} named “${part.name}”.` });
  if (st.off) return install && !install.problem && !install.off ? unknown(copyConflict) : { status: 'off' };
  if (install?.off) return unknown(copyConflict);
  if (install?.problem) return unknown(install.problemKind === 'missing' ? `${where} has ${plugin.name} installed, but its installed files are missing.` : copyUnread);

  if (kind === 'mcp') {
    if (!install) return unknown(kindUnread ? kindNotRead : copyConflict);
    const hit = install.items.find(each => each.kind === 'mcp' && each.name === part.name);
    return hit ? { status: 'present', installedName: hit.name, active: onNow({ kind: 'mcp', name: hit.name, tool, install }), exactName: true } : notFound();
  }
  if (kind === 'skill') {
    const offeredSkills = detail ? (detail.offered ? detail.skills : []) : [{ path: part.key, name: part.name }];
    const detailMatch = detailCopy ? matchToolParts('skill', offeredSkills, detailCopy.skills) : undefined;
    const detailHit = detailMatch?.forRow(part.key, part.name);
    const installSkills = install?.items.filter(each => each.kind === 'skill');
    const installMatch = installSkills ? matchToolParts('skill', offeredSkills, installSkills) : undefined;
    const installHit = installMatch?.forRow(part.key, detailHit && detailHit !== 'ambiguous' ? detailHit.name : part.name);
    if (detailHit === 'ambiguous' || installHit === 'ambiguous') return unknown(copyConflict);
    if (detailCopy && install && (!!detailHit !== !!installHit || (detailHit && installHit && !samePart({ kind: 'skill', name: detailHit.name }, installHit)))) return unknown(kindUnread ? kindNotRead : copyConflict);
    if (detailCopy || install) {
      const found = installHit ?? detailHit;
      const matchedElsewhere = !!(detailMatch?.hasName(part.name) || installMatch?.hasName(part.name));
      if (!found) return !kindUnread && !matchedElsewhere && st.skills?.includes(part.name) ? unknown(copyConflict) : notFound();
      if (!NO_SKILL_SWITCH[tool] && (detailMatch?.duplicateName(found.name) || installMatch?.duplicateName(found.name))) return unknown(copyConflict);
      if (st.skills && !st.skills.includes(found.name)) return unknown(copyConflict);
      const active = NO_SKILL_SWITCH[tool] ? (install ? onNow({ kind: 'skill', name: found.name, tool, install }) : true) : !skillOff(entry, plugin.name, tool, found.name);
      if (!NO_SKILL_SWITCH[tool] && install && onNow({ kind: 'skill', name: found.name, tool, install }) !== active) return unknown(copyConflict);
      return { status: 'present', installedName: found.name, active, exactName: found.name === part.name };
    }
    if (NO_SKILL_SWITCH[tool] || !st.skills) return unknown(copyConflict);
    if (offeredSkills.filter(each => samePart({ kind: 'skill', name: each.name }, { kind: 'skill', name: part.name })).length > 1) return unknown(copyConflict);
    return st.skills.includes(part.name) ? { status: 'present', installedName: part.name, active: !skillOff(entry, plugin.name, tool, part.name), exactName: true } : notFound();
  }

  const offeredAgents = detail ? (detail.offered ? detail.agents : []) : [{ path: part.key, name: part.name }];
  const detailHit = detailCopy ? matchToolParts('agent', offeredAgents, detailCopy.agents).forRow(part.key, part.name) : undefined;
  if (detailHit === 'ambiguous') return unknown(copyConflict);
  const installAgents = install?.items.filter(each => each.kind === 'agent');
  const leafKey = part.key === '.' ? plugin.name : nameOfFile(part.key.split('/').at(-1)!);
  const installHits = installAgents && !detailCopy ? installAgents.filter(each => each.keyName === leafKey || samePart(each, { kind: 'agent', name: part.name })) : undefined;
  if (installHits && installHits.length > 1) return unknown(copyConflict);
  const installHit = installAgents && detailHit ? installAgents.find(each => samePart(each, { kind: 'agent', name: detailHit.name })) : installHits?.[0];
  if (detailCopy && install && (detailHit ? !installHit : installAgents!.some(each => samePart(each, { kind: 'agent', name: part.name })))) return unknown(kindUnread ? kindNotRead : copyConflict);
  if (!detailCopy && !install) return unknown(copyConflict);
  const found = detailCopy ? detailHit : installHit;
  if (!found) return notFound();
  if (hasOwnSwitch(tool, 'agent') && !install) return unknown(copyConflict);
  return { status: 'present', installedName: found.name, active: install ? onNow({ kind: 'agent', name: found.name, tool, install }) : true, exactName: found.name === part.name };
}

/** Decides a linked-On or owned-standalone Library cell from its resolved `toolSwitch` state. */
function linkedLook({ view, plugin, marketIndex, tool, line, cantChange, busyReason }: CellInput, linked: LinkedCellData): CellLook {
  const { row, item, cell, drawn, alert, copyWord, clashEligible, aloneOff } = linked;
  const where = names[tool], ref = line!, id = `pitem-${marketIndex}-${plugin.name}-${tool}-${ref.kind}-${ref.key}`;
  if (cell === 'kind') return dash('not-supported', `${where} takes no ${partWords[ref.kind][1]}.`);
  if (!item.on && cell === 'switch') {
    if (aloneOff) return aloneOff.cell === 'another-way' ? anotherWayLook(row, tool, ref.name) : aloneOff.cell === 'own-copy' ? quiet('own-copy', 'Own copy', aloneOff.why) : dash(aloneOff.cell, aloneOff.why);
    return makeSwitch('alone-off', 'off', id, ref.name, tool, cantChange || busyReason || false, view, `Click to turn it on in ${where} only.`);
  }
  if (cell === 'switch') {
    const on = drawn ? !drawn.out : !ref.except?.includes(tool);
    return makeSwitch('linked', on ? 'on' : 'off', id, ref.name, tool, cantChange || (!drawn ? 'Reading…' : false), view, inHarnessDoes(where, !on, copyWord, true), alert);
  }
  if (cell === 'own-copy') {
    const dis = clashEligible ? cantChange || (!drawn ? 'Reading…' : false) : undefined;
    const tail = !clashEligible ? ', which stays as it is.' : dis ? `. ${reasonText(dis, view)}` : '. Use the plugin’s copy, on this row, replaces it.';
    return quiet('own-copy', 'Own copy', `${where} has its own copy of ${ref.name}${tail}`, clashEligible ? { disabled: dis! } : undefined);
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
    return dash('not-installed', boxHover(input, `Not installed in ${names[tool]}.`, `installs ${plugin.name}.`, false, true));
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
    return facts?.copies[tool] && !facts?.switchedOff?.includes(tool) ? quiet('own-copy', 'Own copy', hover) : dash('own-copy', hover);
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
          ? quiet('with-plugin', 'With plugin', boxHover(input, `On in ${where} with ${plugin.name} (as “${ev.installedName}”).`, `turns ${plugin.name} off.`))
          : dash('switched-off', `Off in ${where}’s own settings while ${plugin.name} is on (installed as “${ev.installedName}”).`);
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
    const noSingle = kind === 'skill' ? !!NO_SKILL_SWITCH[tool] : !hasOwnSwitch(tool, kind);
    return quiet('with-plugin', 'With plugin', boxHover(input, `On in ${where} with ${plugin.name}.`, `turns ${plugin.name} off.`, noSingle));
  }
  if (kind === 'mcp' || (kind === 'agent' && tool !== 'codex-cli')) return uninstalledNativeStatic(input);
  if (wholeBlock) return dash(wholeBlock.unread ? 'not-known' : 'cannot', wholeBlock.reason);
  return linked ? linkedLook(input, linked) : placementLook(input);
}

/** Formats one cell reason for the row's reasons card without repeating the tool name after the `Tool:` lead. */
function reasonLine(tool: HarnessId, text: string): string {
  const where = names[tool];
  const copyLead = `${where}’s installed copy of `;
  const short = text.startsWith(copyLead) && text.includes(': ')
    ? text.slice(text.indexOf(': ') + 2).replace(/\bits /, 'its installed ')
    : text
      .replace(`On in ${where} with `, 'on with ')
      .replace(`Off in ${where}’s own settings`, 'off in its own settings')
      .replace(`Off in ${where}.`, 'off.')
      .replace(`Not installed in ${where}.`, 'not installed.')
      .replace(`The copy ${where} has installed has no `, 'installed copy has no ')
      .replace(` is off in ${where}.`, ' is off.');
  return toolSaid(tool, short);
}

/** One reason line per non-live-switch cell on a row (`quiet`, `dash`, or disabled `switch`); empty when all cells are enabled switches. */
export function rowReasons(tools: readonly HarnessId[], looks: readonly CellLook[]): string[] {
  return tools.slice(0, looks.length).flatMap((tool, i) => {
    const cell = looks[i]!;
    const raw = cell.look === 'switch' ? cell.reasonForRow : cell.hover;
    return raw ? [reasonLine(tool, raw)] : [];
  });
}

/** Dynamic `Items (?)` help card lines derived from what actually rendered in the grid (installed skills, Library items, placement, active words, dashes). */
export const gridHelpCard = (pluginName: string, p: { skill: boolean; linked: boolean; placement: boolean; withPlugin: boolean; ownCopy?: boolean; dash: boolean }): string[] => [
  p.skill && 'On an installed skill, a switch uses that tool’s own setting to turn that skill on or off.',
  p.linked && `Where this item is already in the Library, its switch turns it on or off in that tool, following ${pluginName}’s updates.`,
  p.placement && `Where ${pluginName} isn’t installed in a tool, an off switch puts only that item there, following ${pluginName}’s updates.`,
  p.withPlugin && 'With plugin: active here with the whole plugin.',
  p.ownCopy && 'Own copy: this tool has its own item of that name.',
  p.dash && '–: hover a dash, or open the row’s info mark, to see why.',
].filter((line): line is string => !!line);
