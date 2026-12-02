// The kinds on Central Knot's library (library.ts) as the item lists show them, and what each supplies to its page besides
// its words (libraryrow.ts libraryWords, pure, so the tests read them too): how Read gets one of its versions, whether it has
// a Files view, and what a tool's line adds
// (a skill: clear that tool's own switch, take over a copy outside Central Knot's). The table is keyed by the page's name
// for a kind (app.ts PageKind: 'agents'), not the library's (library.ts ItemKind: 'agent'). matrix.ts draws every row of a
// kind here as a library row (librarySwitch, libraryMark, libraryVersions, libraryDelete, …). Every place a kind is wired in
// is in librarypass.ts's recipe; this is one.
import { acting, rerender, selectOff, shownPath, skillAction, state, whyKindReadOnly, writeOff, type PageKind } from './app.ts';
import { h, whyOff } from './dom.ts';
import { partId, rowId, type ItemRow } from './itemrow.ts';
import type { NeutralServer } from './mcp.ts';
import type { HarnessId } from './types.ts';
import { libraryWords, sentences, type RowWords } from './libraryrow.ts';
import { copilotServerName } from './profileplan.ts';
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

/** A take-over that asks to be confirmed (it removes a copy other apps may read): its skill and tool, until another click. */
let armed: string | undefined;
/**
 * A skill's own actions on one tool's line, and an agent's in Pi (a skill there): "Let <tool> load it", which clears that tool's
 * own switch where it turns the item off (its line says so; History can undo it); and, for a skill, Take over, for a skill in Central Knot, where the tool has it through a link or
 * a copy in ~/.agents/skills (two clicks for the shared copy, which other apps may read; it has no Undo, and says so).
 */
function skillToolActions(row: ItemRow, tool: HarnessId): HTMLElement | null {
  const home = state.home, item = home?.skills.library[row.key], name = row.name ?? row.key, where = toolName(tool);
  if (!home) return null;
  const action = (label: string, id: string, title: string, run: () => void, { danger = false, keepInSelect = false } = {}) => {
    // A skill's write, as its row's other controls (app.ts writeOff); Cancel stays live in Select's mode.
    const stops = !!whyKindReadOnly(home, row.kind);
    const disabled = keepInSelect ? !!acting() || stops : !!writeOff(stops);
    return h(`button.text-action${danger ? '.text-danger' : ''}`, { type: 'button', id, title, disabled, ...whyOff(keepInSelect ? undefined : selectOff()), onclick: (event: Event) => { event.stopPropagation(); run(); } }, label);
  };
  if (row.kind === 'mcp') {
    const copyName = tool === 'copilot-cli' && row.switchedOff?.includes('copilot-cli') ? home.mcp.items.find(each => each.key === row.key)?.copies['copilot-cli']?.folder : undefined;
    if (!copyName) return null;
    const plugins = copilotSharedPlugins(copyName);
    const shared = plugins.length ? ` Also lets enabled Copilot CLI ${plugins.length === 1 ? 'plugin' : 'plugins'} ${andList(plugins)} load “${copyName}” (shared bare name).`
      : ` Applies to exact bare name “${copyName}” across Copilot CLI.`;
    return h('span.details-tool-extra', {}, action('Let Copilot CLI load it', partId('clear-switch', rowId(row.kind, row.key), tool),
      `Remove “${copyName}” from Copilot CLI’s disabledMcpServers list so Copilot CLI loads it again.${shared} History can undo it.`,
      () => void skillAction('clear-switch', row.key, tool, name, 'mcp', copyName)));
  }
  const clear = row.switchedOff?.includes(tool) ? action(`Let ${where} load it`, partId('clear-switch', rowId(row.kind, row.key), tool),
    `Clear ${where}’s own switch for ${name}, so ${where} loads it again. History can undo it.`,
    () => void skillAction('clear-switch', row.key, tool, name, row.kind === 'agents' ? 'agents' : 'skills')) : null;
  // Only a skill in Central Knot takes a copy over: a found one is taken in first, by its switch.
  const outside = item && !item.deleted ? row.takeOver?.[tool] : undefined, key = `${row.key}:${tool}`;
  const take = !outside ? null : outside.kind === 'link'
    ? action('Take over', partId('take-over', rowId(row.kind, row.key), tool), `Replace the link in ${where}’s skills folder with Central Knot’s copy of ${name}. What the link led to is left as it is; if Central Knot doesn’t have that content yet, it is kept as a version first.`,
      () => void skillAction('take-over', row.key, tool, name))
    : armed !== key ? action('Take over…', partId('take-over', rowId(row.kind, row.key), tool), `Remove the copy at ${shownPath(outside.path)} and give each tool that read it Central Knot’s copy. Other apps that read that folder won’t find it there.`,
      () => { armed = key; rerender(); })
      : h('span.delete-armed', {}, action('Cancel', partId('take-over-cancel', rowId(row.kind, row.key), tool), 'Leave the copy where it is', () => { armed = undefined; rerender(); }, { keepInSelect: true }),
        action('Take over now', partId('take-over-confirm', rowId(row.kind, row.key), tool), `Remove the copy at ${shownPath(outside.path)}; it is kept as a version first if Central Knot doesn’t have that content. This has no Undo.`,
          () => { armed = undefined; void skillAction('take-over', row.key, tool, name); }, { danger: true }));
  return clear || take ? h('span.details-tool-extra', {}, clear, take) : null;
}

/**
 * The armed Take over…, on its line, as Delete's armed line says it: which folder goes, which tools get Central Knot's copy
 * instead, that other apps reading it won't find it, and that it has no Undo.
 */
function takeOverNote(row: ItemRow, tool: HarnessId): HTMLElement | null {
  const outside = row.takeOver?.[tool];
  if (!outside || armed !== `${row.key}:${tool}`) return null;
  const readers = (Object.keys(row.takeOver ?? {}) as HarnessId[]).filter(each => row.takeOver?.[each]?.path === outside.path).map(toolName);
  return h('p.delete-armed-note.details-tool-note', { id: partId('take-over-note', rowId(row.kind, row.key), tool) },
    `Take over now removes the copy at ${shownPath(outside.path)}, keeping what it holds as a version; ${andList(readers)} ${readers.length === 1 ? 'gets' : 'get'} Central Knot’s copy instead. `
    + 'Other apps that read that folder won’t find it there. This has no Undo.');
}

/** Enabled Copilot CLI plugins declaring an MCP server with this exact bare name (even when its definition differs). */
const copilotSharedPlugins = (copyName: string) => [...new Set((state.home?.pluginItems ?? [])
  .filter(install => install.tool === 'copilot-cli' && !install.off && install.items.some(part => part.kind === 'mcp' && part.name === copyName))
  .map(install => install.plugin))].sort((a, b) => a.localeCompare(b));

/** External-ownership note under Copilot CLI's MCP line when its own settings.json keeps the server off. */
function copilotMcpOffNote(row: ItemRow, tool: HarnessId): HTMLElement | null {
  const root = tool === 'copilot-cli' && row.switchedOff?.includes('copilot-cli') ? state.home?.snapshots.find(snapshot => snapshot.harness === 'copilot-cli')?.root : undefined;
  if (!root) return null;
  const sep = /^[A-Za-z]:\\|^\\\\/.test(root) || (!root.includes('/') && root.includes('\\')) ? '\\' : '/';
  const fact = state.home!.mcp.items.find(item => item.key === row.key);
  const copyName = copilotServerName(fact, row.name ?? row.key);
  const note = h('p.details-limits.details-tool-note', { id: partId('copilot-off-note', rowId(row.kind, row.key), tool) },
    `Externally switched off in ${shownPath(`${root.replace(/[/\\]+$/, '')}${sep}settings.json`)} — remove "${copyName}" from disabledMcpServers to turn it on.`);
  const ownName = fact?.copies['copilot-cli']?.folder, plugins = ownName ? copilotSharedPlugins(ownName) : [];
  return plugins.length
    ? h('div.details-extra', {}, note, h('p.details-limits.details-tool-note', { id: partId('copilot-off-shared', rowId(row.kind, row.key), tool) },
      `Also affects enabled Copilot CLI ${plugins.length === 1 ? 'plugin' : 'plugins'} ${andList(plugins)} (shared bare name “${ownName}”).`))
    : note;
}
