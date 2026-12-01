// An MCP server's own switch in one tool: read at each look for its mark (servers.ts) and, for a server in the library,
// cleared by the profiles migration (profilemigrate.ts; in a server's kept own part, ownWithoutSwitch, where its entry is out
// of the tool) and for a Claude Code deny an earlier build's migration kept (servers.ts releaseKeptDenies), and cleared or put
// back in Copilot CLI's shared `disabledMcpServers` list by profiles when no switchable plugin copy covers that name
// (profiles.ts runCopilotRules); a plugin's part is switched off and on with it (partswitch.ts). The server's entry stays where it is; the tool just doesn't start it. Each switch was
// exercised in a throwaway home on 2026-11-09 (notes: ck-feedback/profiles/evidence.md):
//   Claude Code  settings.json  "deniedMcpServers": [{ "serverName": "<name>" }]   (2.1.321: the server leaves `claude mcp list`)
//   Copilot CLI  settings.json  "disabledMcpServers": ["<name>"]                    (what `copilot mcp disable` writes on 1.0.107)
//   Codex        config.toml    [mcp_servers.<name>] enabled = false                (0.142.3: `codex mcp list` shows it disabled)
//   Pi           mcp.json       "mcpServers": { "<name>": { "enabled": false } }    (1.5.0: `pi mcp list` shows it disabled)
//   OpenCode     opencode.json  "mcp": { "<name>": { "enabled": false } }, or for an entry under "mcp": { "servers": … },
//                               "disabled": true   (2026-11-10, 1.19.5 and 2.2.5: `opencode mcp list` shows each disabled on both;
//                               `enabled: false` under "servers" is not honoured by 2.2.5, so it is not written there)
//   Antigravity  mcp_config.json  "mcpServers": { "<name>": { "disabled": true } }  (what `mcp disable` writes on 1.5.14; `mcp list`
//                               shows a hand-written one disabled too; `mcp enable` takes the key out)
// Claude Code's ~/.claude.json is never touched: its switch lives in settings.json, which Claude Code does not rewrite while it runs.
import { readFile } from 'node:fs/promises';
import { mcpFile, openCodeServer, type OwnPart } from './mcp.ts';
import { errorCode, type ShareContext } from './share.ts';
import { switchPath, type SwitchFile } from './skillswitch.ts';
import { jsonElements, memberAt, readTomlTables, setJsonMember } from './textedit.ts';
import { record, withoutBom } from './values.ts';
import { toolName } from './words.ts';
import type { HarnessId } from './types.ts';

/**
 * The file that holds a tool's MCP switches: Claude Code's and Copilot's settings.json (beside their skill switches), Codex's
 * config.toml (beside its skill switches, and its servers), and Pi's mcp.json, OpenCode's settings file and Antigravity's
 * mcp_config.json (each server's own entry).
 */
export function mcpSwitchPath(context: Pick<ShareContext, 'home' | 'overrides'>, tool: HarnessId): string {
  return tool === 'pi-cli' || tool === 'opencode-cli' || tool === 'antigravity-cli' ? mcpFile(context, tool) : switchPath(context, tool);
}

/** A settings file's JSON object ({} for an empty file). Throws when it is not one. */
const jsonOf = (text: string): Record<string, unknown> => {
  if (!text.trim()) return {};
  const json = record(JSON.parse(withoutBom(text)));
  if (!json) throw new Error('Not a JSON object.');
  return json;
};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** One tool's MCP switch file as read ('' when there is none yet), or why it can't be used: never written then. */
async function readMcpSwitchFile(context: Pick<ShareContext, 'home' | 'overrides'>, tool: HarnessId): Promise<SwitchFile> {
  const path = mcpSwitchPath(context, tool);
  let text: string;
  try { text = await readFile(path, 'utf8'); } catch (error) {
    return errorCode(error) === 'ENOENT' ? { tool, path, text: '', exists: false } : { tool, path, text: '', exists: true, problem: { file: path, reason: 'can’t be read.' } };
  }
  // A server named '' is asked about only to see whether the file parses as the tool's form.
  try { mcpDisabled(tool, text, ''); return { tool, path, text, exists: true }; }
  catch { return { tool, path, text, exists: true, problem: { file: path, reason: `isn’t valid ${tool === 'codex-cli' ? 'TOML' : 'JSON'}.` } }; }
}

/** Each tool's MCP switch file as read, or why it can't be used. */
export async function readMcpSwitches(context: Pick<ShareContext, 'home' | 'overrides'>, tools: HarnessId[]): Promise<Map<HarnessId, SwitchFile>> {
  return new Map(await Promise.all(tools.map(async tool => [tool, await readMcpSwitchFile(context, tool)] as const)));
}

/** Copilot CLI's `disabledMcpServers` from its settings.json text; undefined when the field is present and not a list (throws on invalid JSON). */
export function copilotDisabledServers(text: string): string[] | undefined {
  const raw = jsonOf(text).disabledMcpServers;
  if (raw !== undefined && !Array.isArray(raw)) return undefined;
  return list(raw).filter((name): name is string => typeof name === 'string');
}

const deniesByName = (entry: unknown, name: string) => record(entry)?.serverName === name;

/** Pi and Antigravity: the server's own entry in their file's `mcpServers`, if it is there as an object. */
const serversEntry = (text: string, name: string) => record(record(jsonOf(text).mcpServers)?.[name]);

/** The key inside a server's entry that turns it off, with its value: `disabled: true` in Antigravity and under OpenCode's `mcp.servers`, else `enabled: false`. */
const entryOff = (tool: HarnessId, place: string[] = []): [string, boolean] =>
  (tool === 'antigravity-cli' || (tool === 'opencode-cli' && place.length === 3) ? ['disabled', true] : ['enabled', false]);

/** Codex: the server's own `[mcp_servers.<name>]` table, if it has one. */
const codexTable = (text: string, name: string) => readTomlTables(text).find(table => !table.array && table.path.length === 2 && table.path[0] === 'mcp_servers' && table.path[1] === name);

/** Whether the text turns this server off in the tool. Throws when the text isn't the tool's format. */
export function mcpDisabled(tool: HarnessId, text: string, name: string): boolean {
  switch (tool) {
    case 'claude-cli': return list(jsonOf(text).deniedMcpServers).some(entry => deniesByName(entry, name));
    case 'copilot-cli': return list(jsonOf(text).disabledMcpServers).includes(name);
    case 'codex-cli': return codexTable(text, name)?.entries.find(entry => entry.key === 'enabled')?.value === false;
    case 'pi-cli': case 'antigravity-cli': {
      const [key, off] = entryOff(tool);
      return serversEntry(text, name)?.[key] === off;
    }
    case 'opencode-cli': {
      const found = openCodeServer(text, name);
      const [key, off] = entryOff(tool, found?.place);
      return record(found?.raw)?.[key] === off;
    }
  }
}

/** Losslessly edits Copilot CLI's `disabledMcpServers` array, keeping untouched elements' raw JSON tokens verbatim. */
function withCopilotSwitch(text: string, name: string, disabled: boolean): string {
  const member = memberAt(text, ['disabledMcpServers']);
  if (!member || text[member.value.start] !== '[') return setJsonMember(text, ['disabledMcpServers'], disabled ? [name] : undefined);
  const spans = jsonElements(text, member.value.start);
  const kept = spans.map(span => text.slice(span.start, span.end)).filter(raw => !(raw[0] === '"' && JSON.parse(raw) === name));
  const items = disabled ? [...kept, JSON.stringify(name)] : kept;
  if (!items.length) return setJsonMember(text, ['disabledMcpServers'], undefined);
  const rawArray = text.slice(member.value.start, member.value.end);
  if (!rawArray.includes('\n')) return `${text.slice(0, member.value.start)}[${items.join(', ')}]${text.slice(member.value.end)}`;
  const lineStart = (at: number) => text.lastIndexOf('\n', at - 1) + 1;
  const outer = /^[ \t]*/.exec(text.slice(lineStart(member.keySpan.start)))![0];
  const firstIndent = spans.length ? text.slice(lineStart(spans[0]!.start), spans[0]!.start) : '';
  const inner = /^[ \t]+$/.test(firstIndent) ? firstIndent : `${outer}  `;
  return `${text.slice(0, member.value.start)}[\n${items.map(raw => `${inner}${raw}`).join(',\n')}\n${outer}]${text.slice(member.value.end)}`;
}

/**
 * The text with this server turned on or off in the tool. Only the switch changes; every other byte stays, except that an explicit
 * Codex `enabled` line (with any comment on it) is replaced by `enabled = false`, or removed to turn the server on: on is the default.
 */
export function withMcpSwitch(tool: HarnessId, text: string, name: string, disabled: boolean): string {
  if (mcpDisabled(tool, text, name) === disabled) return text;
  switch (tool) {
    case 'claude-cli': {
      const others = list(jsonOf(text).deniedMcpServers).filter(entry => !deniesByName(entry, name));
      return setJsonMember(text, ['deniedMcpServers'], disabled ? [...others, { serverName: name }] : others.length ? others : undefined);
    }
    case 'copilot-cli': return withCopilotSwitch(text, name, disabled);
    case 'codex-cli': {
      const table = codexTable(text, name);
      if (!table) throw new Error(`Codex has no [mcp_servers.${name}] table to switch.`);
      const line = table.entries.find(entry => entry.key === 'enabled');
      // An `enabled = …` line is replaced (or, to turn on, removed); otherwise one goes right after the table's last key.
      if (line) return `${text.slice(0, line.start)}${disabled ? 'enabled = false\n' : ''}${text.slice(line.end)}`;
      const at = table.entries.at(-1)?.end ?? (text.indexOf('\n', table.start) + 1 || text.length);
      const before = text.slice(0, at);
      return `${before}${before.endsWith('\n') ? '' : '\n'}enabled = false\n${text.slice(at)}`;
    }
    case 'pi-cli': case 'antigravity-cli': {
      // Only an entry that is there is switched: one removed meanwhile is never made again as a bare switch.
      if (!serversEntry(text, name)) throw new Error(`${toolName(tool)} has no "${name}" server to switch.`);
      const [key, off] = entryOff(tool);
      return setJsonMember(text, ['mcpServers', name, key], disabled ? off : undefined);
    }
    case 'opencode-cli': {
      const found = openCodeServer(text, name);
      if (!found || !record(found.raw)) throw new Error(`OpenCode has no "${name}" server to switch.`);
      const [key, off] = entryOff(tool, found.place);
      return setJsonMember(text, [...found.place, key], disabled ? off : undefined);
    }
  }
}

/**
 * A server's own part in a tool (mcp.ts OwnPart, as Central Knot keeps it while the entry is out of the tool) with the tool's
 * switch inside the entry cleared, as withMcpSwitch clears it in the file: Codex's `enabled = false` line, Pi's and OpenCode's
 * `enabled: false`, OpenCode's `disabled: true` under `mcp.servers`, Antigravity's `disabled: true`. Undefined when the part has
 * no such switch on (or the tool keeps its switch outside the entry: Claude Code, Copilot CLI). Every other own field stays.
 */
export function ownWithoutSwitch(tool: HarnessId, own: OwnPart): OwnPart | undefined {
  if (tool === 'claude-cli' || tool === 'copilot-cli') return undefined;
  const [key, off] = entryOff(tool, own.place);
  const value = own.extras[key];
  // Codex's own lines are kept as written: the switch is its `enabled = false` line.
  if (tool === 'codex-cli' ? !(typeof value === 'string' && /^\s*enabled\s*=\s*false\b/.test(value)) : value !== off) return undefined;
  const { [key]: _cleared, ...extras } = own.extras;
  return { ...own, extras };
}
