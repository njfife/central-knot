// The kinds on Central Knot's library (library.ts) as the item lists show them, and what each supplies to its page besides
// its words (libraryrow.ts libraryWords, pure, so the tests read them too): how Read gets one of its versions, whether it has
// a Files view, and what a tool's line adds
// (a skill: clear that tool's own switch, take over a copy outside Central Knot's). The table is keyed by the page's name
// for a kind (app.ts PageKind: 'agents'), not the library's (library.ts ItemKind: 'agent'). matrix.ts draws every row of a
// kind here as a library row (librarySwitch, libraryMark, libraryVersions, libraryDelete, …). Every place a kind is wired in
// is in librarypass.ts's recipe; this is one.
import { acting, rerender, selectOff, shownPath, skillAction, state, whyKindReadOnly, writeOff, type PageKind } from './app.ts';
import { button, h, whyOff } from './dom.ts';
import { partId, rowId, type ItemRow } from './itemrow.ts';
import type { NeutralServer } from './mcp.ts';
import type { HarnessId, TakeOverExpected } from './types.ts';
import { libraryWords, sentences, type RowWords } from './libraryrow.ts';
import type { VersionText } from './versionlist.ts';
import { andList, toolName } from './words.ts';

/** What a kind on the library supplies to its page. `say`: the sentences made in its words (libraryrow.ts sentences). */
export interface LibraryPage {
  words: RowWords;
  say: ReturnType<typeof sentences>;
  /** One of an item's versions, as Read shows it (versionlist.ts VersionPart). */
  version(key: string, hash: string): Promise<VersionText>;
  /** Its own actions on one tool's line in the opened row, beside that tool's switch. */
  tool?(row: ItemRow, tool: HarnessId): HTMLElement | null;
  /** Under one tool's line in the opened row: what an armed action of its own will do, said before the second click. */
  toolNote?(row: ItemRow, tool: HarnessId): HTMLElement | null;
  /** It has the Files view: each copy's files and contents beside the list (pages.ts skillsPage). */
  files?: true;
}

export const libraryPages: Record<PageKind, LibraryPage> = {
  skills: {
    words: libraryWords.skills, say: sentences(libraryWords.skills), files: true, tool: skillToolActions, toolNote: takeOverNote,
    // Read shows its SKILL.md, and names its other files.
    version: (key, hash) => window.centralKnot.skillVersion(key, hash)
      .then(found => found && [{ name: 'SKILL.md', text: found.skill, block: true as const }, ...(found.files.length ? [{ name: 'other files', text: found.files.join(', ') }] : [])]),
  },
  mcp: {
    words: libraryWords.mcp, say: sentences(libraryWords.mcp), tool: skillToolActions, toolNote: copilotMcpOffNote,
    // Read shows what the server runs, part by part, as its shared part holds it.
    version: (key, hash) => window.centralKnot.serverVersion(key, hash).then(server => server && serverParts(server)),
  },
  agents: {
    words: libraryWords.agents, say: sentences(libraryWords.agents), tool: skillToolActions,
    version: (key, hash) => window.centralKnot.agentVersion(key, hash)
      .then(agent => agent && [{ name: 'description', text: agent.description }, { name: 'prompt', text: agent.prompt, block: true as const }]),
  },
};

/** An MCP server's version as Read shows it: each part it has, by its word ("command", "environment"), a map one entry a line. */
function serverParts(server: NeutralServer): { name: string; text: string; block?: true }[] {
  const lines = (map: Record<string, string>) => Object.entries(map).map(([key, value]) => `${key}=${value}`).join('\n');
  const parts: [string, string | undefined, boolean?][] = [['transport', server.transport === 'stdio' ? 'command (stdio)' : server.transport.toUpperCase()],
    ['command', server.command], ['arguments', server.args?.join(' ')], ['environment', server.env && lines(server.env), true], ['working folder', server.cwd],
    ['URL', server.url], ['headers', server.headers && lines(server.headers), true]];
  return parts.flatMap(([name, text, block]) => (text ? [{ name, text, ...(block ? { block: true as const } : {}) }] : []));
}

/**
 * A take-over that asks to be confirmed (it moves a copy other apps may read): its skill and tool, and the copy, the skill's version,
 * its kept-out tools, the managed tools and their skills folders as the page showed them then; a read that shows any otherwise disarms it, so the second
 * click never takes over what the first didn't see.
 */
let armed: { key: string; shown: string } | undefined;
const shownOf = (row: ItemRow, tool: HarnessId) => {
  const item = state.home?.skills.library[row.key];
  return JSON.stringify([row.takeOver?.[tool] ?? null, row.way?.[tool] ?? null, item?.hash ?? null, item?.except ?? null, state.home?.sync.managed ?? null, state.home?.skills.folders ?? null]);
};
const isArmed = (row: ItemRow, tool: HarnessId) => armed?.key === `${row.key}:${tool}` && armed.shown === shownOf(row, tool);
/** What Take over is to find (types.ts TakeOverExpected), from the row's `way`: the engine refuses if the copy differs now. */
function expectedOf(row: ItemRow, tool: HarnessId): TakeOverExpected | undefined {
  const way = row.way?.[tool];
  if (way?.kind !== 'link' && way?.kind !== 'shared') return undefined;
  return { kind: way.kind, path: way.path, hash: way.hash, ...(way.linkTo !== undefined ? { linkTo: way.linkTo } : {}), ...(way.kind === 'shared' ? { links: way.links } : {}) };
}
/** "folder" or "link": what stands at a shared copy's place (a link there goes as a link, what it leads to untouched). */
const entryWord = (row: ItemRow, tool: HarnessId) => { const way = row.way?.[tool]; return way?.kind === 'shared' && way.linkTo !== undefined ? 'link' : 'copy'; };
/**
 * A skill's own actions on one tool's line (and an agent's in Pi, or Copilot CLI's switched-off MCP server): "Let it load", a quiet
 * outline micro button in the switch's place that clears that tool's own switch (its hover names the tool; History can undo it);
 * and, for a skill in Central Knot and On, Take over, where the tool has it through a link or a copy in ~/.agents/skills (two clicks
 * for the shared copy, which other apps may read; its Undo puts it back), shown off with why where it won't be (`refused`).
 */
function skillToolActions(row: ItemRow, tool: HarnessId): HTMLElement | null {
  const home = state.home, item = home?.skills.library[row.key], name = row.name ?? row.key, where = toolName(tool);
  if (!home) return null;
  const stops = !!whyKindReadOnly(home, row.kind);
  const action = (label: string, id: string, title: string, run: () => void, { danger = false, keepInSelect = false, refused = undefined as string | undefined } = {}) => {
    // A skill's write, as its row's other controls (app.ts writeOff); Cancel stays live in Select's mode.
    const disabled = !!refused || (keepInSelect ? !!acting() || stops : !!writeOff(stops));
    return h(`button.text-action${danger ? '.text-danger' : ''}`, { type: 'button', id, title: refused ?? title, disabled, ...whyOff(keepInSelect || refused ? undefined : selectOff()), onclick: (event: Event) => { event.stopPropagation(); run(); } }, label);
  };
  const loadButton = (id: string, title: string, run: () => void) => {
    const btn = button({ variant: 'outline', size: 'micro', label: 'Let it load', id, disabled: !!writeOff(stops),
      attrs: { title, 'aria-description': title, ...whyOff(selectOff()) }, onclick: (event: Event) => { event.stopPropagation(); run(); } });
    btn.classList.add('let-load');
    return btn;
  };
  if (row.kind === 'mcp') {
    const copyName = tool === 'copilot-cli' ? copilotClearName(row) : undefined;
    if (!copyName) return null;
    const plugins = copilotSharedPlugins(copyName);
    const shared = plugins.length ? ` Also lets enabled Copilot CLI ${plugins.length === 1 ? 'plugin' : 'plugins'} ${andList(plugins)} load “${copyName}” (shared bare name).`
      : ` Applies to exact bare name “${copyName}” across Copilot CLI.`;
    return h('span.details-tool-extra', {}, loadButton(partId('clear-switch', rowId(row.kind, row.key), tool),
      `Remove “${copyName}” from Copilot CLI’s disabledMcpServers list so Copilot CLI loads it again.${shared} History can undo it.`,
      () => void skillAction('clear-switch', row.key, tool, name, 'mcp', copyName)));
  }
  const clear = row.switchedOff?.includes(tool) ? loadButton(partId('clear-switch', rowId(row.kind, row.key), tool),
    `Clear ${where}’s own switch for ${name}, so ${where} loads it again. History can undo it.`,
    () => void skillAction('clear-switch', row.key, tool, name, row.kind === 'agents' ? 'agents' : 'skills')) : null;
  // Only a skill in Central Knot takes a copy over: a found one is taken in first, by its switch.
  const outside = item && !item.deleted ? row.takeOver?.[tool] : undefined, key = `${row.key}:${tool}`, id = rowId(row.kind, row.key);
  if (armed?.key === key && !isArmed(row, tool)) armed = undefined;
  const expected = expectedOf(row, tool), take = () => void skillAction('take-over', row.key, tool, name, 'skills', undefined, expected);
  const what = entryWord(row, tool), at = outside && shownPath(outside.path);
  const taking = !outside ? null : outside.kind === 'link'
    ? action('Take over', partId('take-over', id, tool), `Replace the link in ${where}’s skills folder with Central Knot’s copy of ${name}. What the link leads to stays as it is; Undo makes the link again.`, take, { refused: outside.refused })
    : !isArmed(row, tool) ? action('Take over…', partId('take-over', id, tool), `Remove the ${what} at ${at} and give each tool that read it Central Knot’s copy. Other apps that read that folder won’t find it there until you undo it; Central Knot keeps it as it is.`,
      () => { armed = { key, shown: shownOf(row, tool) }; rerender(); }, { refused: outside.refused })
      : h('span.delete-armed', {}, action('Cancel', partId('take-over-cancel', id, tool), 'Leave the copy where it is', () => { armed = undefined; rerender(); }, { keepInSelect: true }),
        action('Take over now', partId('take-over-confirm', id, tool), `Remove the ${what} at ${at}; Central Knot keeps it as it is, and Undo puts it back. Other apps that read that folder won’t find it there until then.`,
          () => { armed = undefined; take(); }, { danger: true }));
  // Take over stays before Let it load so Let it load sits in the switch's place at the line's right end.
  return clear || taking ? h('span.details-tool-extra', {}, taking, clear) : null;
}

/**
 * The armed Take over…, on its line, as Delete's armed line says it: which folder goes, which tools get Central Knot's copy
 * instead (each that read it or linked to it, and isn't kept out), that other apps reading it won't find it, and its Undo.
 */
function takeOverNote(row: ItemRow, tool: HarnessId): HTMLElement | null {
  const outside = row.takeOver?.[tool], item = state.home?.skills.library[row.key];
  if (!outside || !isArmed(row, tool)) return null;
  const way = row.way?.[tool], links = way?.kind === 'shared' ? way.links.map(link => link.tool) : [];
  const readers = [...new Set([...(Object.keys(row.takeOver ?? {}) as HarnessId[]).filter(each => row.takeOver?.[each]?.path === outside.path), ...links])]
    .filter(each => !item?.except.includes(each)).map(toolName);
  const gets = readers.length ? `; ${andList(readers)} ${readers.length === 1 ? 'gets' : 'get'} Central Knot’s copy instead` : '';
  return h('p.delete-armed-note.details-tool-note', { id: partId('take-over-note', rowId(row.kind, row.key), tool) },
    `${entryWord(row, tool) === 'link' ? `Take over now takes out the link at ${shownPath(outside.path)} (what it leads to stays as it is)` : `Take over now moves the folder at ${shownPath(outside.path)} into Central Knot’s keeping, as it is`}${gets}. `
    + 'Other apps that read that folder won’t find it there until you undo it.');
}

/** Enabled Copilot CLI plugins declaring an MCP server with this exact bare name (even when its definition differs). */
const copilotSharedPlugins = (copyName: string) => [...new Set((state.home?.pluginItems ?? [])
  .filter(install => install.tool === 'copilot-cli' && !install.off && install.items.some(part => part.kind === 'mcp' && part.name === copyName))
  .map(install => install.plugin))].sort((a, b) => a.localeCompare(b));

/** The bare server name `Let it load` clears for a Copilot CLI switched-off standalone MCP server, if offered. */
export const copilotClearName = (row: ItemRow): string | undefined => (row.kind === 'mcp' && row.switchedOff?.includes('copilot-cli')
  ? state.home?.mcp.items.find(each => each.key === row.key)?.copies['copilot-cli']?.folder : undefined);

/** Shared-bare-name warning under Copilot CLI's MCP line when Let it load would also enable matching enabled plugins. */
function copilotMcpOffNote(row: ItemRow, tool: HarnessId): HTMLElement | null {
  const ownName = tool === 'copilot-cli' ? copilotClearName(row) : undefined;
  const plugins = ownName ? copilotSharedPlugins(ownName) : [];
  return plugins.length
    ? h('p.details-limits.details-tool-note', { id: partId('copilot-off-shared', rowId(row.kind, row.key), tool) },
      `Also enables “${ownName}” in Copilot CLI ${plugins.length === 1 ? 'plugin' : 'plugins'} ${andList(plugins)} (shared bare name).`)
    : null;
}
