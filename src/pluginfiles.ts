// Shared rendering of a plugin's readable parts (skills, commands, agents, instruction files and MCP entries), used by both
// a plugin's page (pluginpage.ts) and the inline parts fold on the Plugins page (pluginspage.ts).
import { fileBlocks, h, icon, infoMark } from './dom.ts';
import { inlineMarkdown } from './markdown.ts';
import { versionNote } from './pluginparts.ts';
import { openLink } from './pluginstate.ts';
import { comparableText, prettyJson } from './pluginstatus.ts';
import type { HarnessId, PluginDetail } from './types.ts';
import { andList, toolNames as names } from './words.ts';

export interface RowExtras { info?: string; head: (HTMLElement | null)[]; end?: (skill: string) => HTMLElement; note: (skill: string) => string | undefined }
export interface FileCopy { who: string; version?: string; text: string; marketplace: boolean }
export interface FilePart { key: string; name: string; description: string; copies: FileCopy[] }
export type NamedFileKind = 'skills' | 'commands' | 'agents' | 'instructions';
export type FileKind = NamedFileKind | 'mcp';
export const NAMED_FILE_KINDS: readonly NamedFileKind[] = ['skills', 'commands', 'agents', 'instructions'];
export interface FileGroupState { isOpen: (kind: FileKind, key: string) => boolean; toggle: (kind: FileKind, key: string) => void; infoPrefix?: string }

const fileKinds: Record<FileKind, { title: string; file: string; suffix?: string; info?: string; mono?: true }> = {
  skills: { title: 'Skills', file: 'SKILL.md' }, commands: { title: 'Commands', file: 'Command file' }, agents: { title: 'Agents', file: 'Agent file' },
  instructions: { title: 'Instruction files', file: 'Instruction file', suffix: ', read by no tool', info: 'The model sees one only when something tells it to read the file, such as one of the plugin’s skills.' },
  mcp: { title: 'MCP servers', file: 'Entry', mono: true },
};

/** One kind of part across the marketplace's copy and each tool's installed copy, matched by place in the plugin. */
export function filePartsOf(kind: NamedFileKind, detail: PluginDetail, offered: string | undefined): FilePart[] {
  const sources = [{ who: 'Marketplace', version: offered, marketplace: true, parts: detail[kind] },
    ...Object.entries(detail.installed ?? {}).map(([tool, copy]) => ({ who: names[tool as HarnessId], version: copy.version, marketplace: false, parts: copy[kind] }))];
  const byKey = new Map<string, FilePart>();
  for (const { parts, ...holder } of sources) for (const part of parts) {
    if (!byKey.has(part.path)) byKey.set(part.path, { key: part.path, name: part.name, description: part.description, copies: [] });
    byKey.get(part.path)!.copies.push({ ...holder, text: part.text });
  }
  return [...byKey.values()].sort((first, second) => first.name.localeCompare(second.name) || first.key.localeCompare(second.key));
}

/** Projects a plugin's MCP servers into FileParts with pretty-printed JSON entries. */
export const mcpPartsOf = (detail: PluginDetail, offered: string | undefined): FilePart[] =>
  detail.mcpServers.map(server => ({ key: `mcp/${server.name}`, name: server.name, description: server.runs, copies: [{ who: 'Marketplace', version: offered, marketplace: true, text: prettyJson(server.entry) }] }));

const holdersLine = (holders: FileCopy[]) => andList(holders.map(holder => (holder.version ? `${holder.who} (${holder.version})` : holder.who)));
const differsIn = (part: FilePart): FileCopy[] => {
  const offered = part.copies.find(copy => copy.marketplace);
  return offered ? part.copies.filter(copy => !copy.marketplace && comparableText(copy.text) !== comparableText(offered.text)) : [];
};
const fileCaption = (kind: FileKind, holders: FileCopy[], distinct: number) =>
  `${fileKinds[kind].file} · ${distinct === 1 && holders.length > 1 ? 'the same in ' : ''}${holdersLine(holders)}`;
const differsNote = (part: FilePart, differs: FileCopy[], offeredRead: boolean) =>
  differs.length ? versionNote(`${holdersLine(differs)} ${differs.length > 1 ? 'differ' : 'differs'} from the marketplace’s copy`)
    : offeredRead && !part.copies.some(copy => copy.marketplace) ? versionNote(`Only in ${holdersLine(part.copies)}`) : null;

/** Element ids for parts, readable and unique within one prefix: collisions get "-2", "-3"… */
export function partIds(prefix: string) {
  const used = new Set<string>();
  return (key: string) => {
    const base = `${prefix}-${key.replace(/[^\w-]+/g, '-')}`;
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
  };
}

/** One group of skills, commands, agents, instruction files or MCP servers whose rows open their file or entry inline via fileBlocks. */
export function fileGroup(idFor: (key: string) => string, kind: FileKind, parts: FilePart[], offeredRead: boolean,
  { isOpen, toggle, infoPrefix = 'plugin' }: FileGroupState, extras?: RowExtras) {
  if (!parts.length) return null;
  const { title, suffix = '', info, file, mono } = fileKinds[kind], card = info ?? extras?.info;
  const heading = h('h4', {}, `${title} (${parts.length})${suffix}`);
  return h(`div.plugin-group${extras ? '.plugin-skills' : ''}`, {},
    card ? h('div.plugin-group-head', { 'data-info-block': true }, heading, infoMark(`${infoPrefix}-${kind}-info`, title, card)) : heading,
    ...(extras?.head ?? []), h('ul.plugin-parts', {}, parts.map(part => {
    const open = isOpen(kind, part.key), id = idFor(part.key), differs = differsIn(part), label = `${part.name}: ${file}`;
    const isOdd = (holders: FileCopy[]) => differs.length > 0 && !holders.some(holder => holder.marketplace);
    const end = extras?.end?.(part.name), note = extras?.note(part.name);
    return h(`li${open ? '.open' : ''}${end ? '.with-end' : ''}`, {},
      h('button.plugin-file-toggle', { type: 'button', id, 'aria-expanded': String(open), title: `${open ? 'Hide' : 'Show'} ${label}`, onclick: () => toggle(kind, part.key) },
        h('span.plugin-file-name', {}, icon(open ? 'chevron-down' : 'chevron-right', 13), h('code.plugin-name', {}, part.name)),
        h('span.plugin-part-body', {}, part.description ? h(`span.plugin-part-what${mono ? '.mono' : ''}`, { title: part.description }, part.description) : null, differsNote(part, differs, offeredRead))),
      end ?? null, note ? h('span.plugin-part-note', {}, ...inlineMarkdown(note, openLink)) : null,
      open ? h('div.plugin-file', {}, fileBlocks(`${id}-text`, label, part.copies, (holders, distinct) => fileCaption(kind, holders, distinct), { named: true, warn: isOdd, same: comparableText })) : null);
  })));
}
