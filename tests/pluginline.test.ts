// Every state a tool's line can be in on a plugin's item opened in the Library or on a tool's tab (`tab`), with its control (pluginline.ts lineControl): a
// switch where a click changes only this item in that tool, a button whose title says the act where a click does more, a sentence
// alone where nothing can be done. Both kinds of row ask it: an item only through a plugin, and a library item from the plugin
// in a tool that takes plugins. Not asked here (the library's own line, as before): a library item from the plugin in Pi,
// OpenCode or Antigravity, On, kept out, Off ("No copy while it is off."), held, or there another way (libraryrow.ts hasLine).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineControl, placeWhole, prepareTakeApart, takeApartAsk, takeApartPlan, type LineFacts } from '../src/pluginline.ts';
import { pluginToolsCard } from '../src/libraryrow.ts';
import { DIRECTORY, FROM_DIRECTORY } from '../src/pluginstatus.ts';
import type { Components, HarnessId, InstalledPlugin, OfferedPart, PartKind, PluginDetail } from '../src/types.ts';

/** varo-risk as a tool has it installed: skills `handoff`, `review` and `notes`, MCP server `jira`, agent `lead` (none in Codex, which loads no plugin agents). */
const installed = (tool: HarnessId, more: Partial<InstalledPlugin> = {}): InstalledPlugin => ({
  tool, plugin: 'varo-risk', marketName: 'varo', version: '1.10.0', listed: true, source: 'https://example.com/varo.git',
  items: [{ kind: 'skill', name: 'handoff', description: '' }, { kind: 'skill', name: 'review', description: '' }, { kind: 'skill', name: 'notes', description: '' },
    { kind: 'mcp', name: 'jira', description: '' }, ...(tool === 'codex-cli' ? [] : [{ kind: 'agent' as const, name: 'lead', description: '' }])],
  ...more });
/** What the marketplace lists in it: 3 skills, 1 agent, 1 MCP server, hooks and a command. */
const parts: Components = { skills: 3, commands: 1, agents: 1, mcp: 1, mcpRootVariable: false, bin: false, hooks: true, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
/** The tool has the item through the plugin. */
const through = (tool: HarnessId, kind: PartKind, name: string, more: Partial<InstalledPlugin> = {}): LineFacts =>
  ({ tool, kind, plugin: 'varo-risk', marketName: 'varo', through: { kind, name, tool, install: installed(tool, more) }, box: { ticked: true }, parts });
/** The tool lacks the plugin: its box on the plugin's page (pluginstatus.ts boxOf) decides. */
const lacks = (tool: HarnessId, kind: PartKind, box: LineFacts['box'], more: Partial<LineFacts> = {}): LineFacts => ({ tool, kind, plugin: 'varo-risk', marketName: 'varo', box, parts, ...more });

const SWITCH = { control: 'switch' } as const;
const cases: [string, LineFacts, ReturnType<typeof lineControl>][] = [
  // The tool has the item through the plugin.
  ['its own switch, the plugin on there: the switch, as before', through('copilot-cli', 'skill', 'handoff'), SWITCH],
  ['its own switch can’t be written (Codex’s inline rules): the switch, drawn off with its reason, as before',
    through('codex-cli', 'skill', 'handoff', { switchesHeld: 'Codex’s config.toml writes skills.config as a value.' }),
    { control: 'switch' }],
  ['its own switch, the plugin off there without keptOff: Turn the plugin on as its box ticked (let-in)', { ...through('codex-cli', 'skill', 'handoff', { off: true }), box: { ticked: false } },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Codex.' }],
  ['its own switch, the plugin off there, and it is all the plugin has: Turn the plugin on as its box ticked (let-in)', { ...through('codex-cli', 'skill', 'handoff', { off: true, items: [{ kind: 'skill', name: 'handoff', description: '' }] }), box: { ticked: false } },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Codex.' }],
  ['the plugin kept off there by the plugins record (its box unticked): Turn the plugin on, as its box ticked, never the item’s switch', { ...through('codex-cli', 'skill', 'handoff', { off: true, keptOff: true }), box: { ticked: false } },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Codex.' }],
  ['off there, its box held (a home that can’t be written): why, and no control', { ...through('codex-cli', 'skill', 'handoff', { off: true, keptOff: true }), box: { ticked: false, off: 'Preview only.' } },
    { control: 'none', sentence: 'Preview only.' }],
  ['off there without keptOff, its box held (Anthropic Directory): why, and no control', { ...through('claude-cli', 'skill', 'handoff', { off: true }), box: { ticked: false, off: FROM_DIRECTORY } },
    { control: 'none', sentence: FROM_DIRECTORY, uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['Copilot CLI’s MCP server, the plugin off there: Turn the plugin on as its box ticked (let-in)', { ...through('copilot-cli', 'mcp', 'jira', { off: true }), box: { ticked: false } },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Copilot CLI.' }],
  ['a skill in Claude Code, which has no switch for one: Turn the plugin off (keep-out), with what goes with it and whole-plugin hover on Uninstall when standalone placement isn’t proven', through('claude-cli', 'skill', 'handoff'),
    { control: 'button', act: 'keep-out', title: 'Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['a skill in Claude Code whose installed copy has hooks too: line and hover both name the hooks',
    through('claude-cli', 'skill', 'handoff', { hooks: [{ declaredIn: 'hooks/hooks.json', event: 'SessionStart', at: 1 }] }),
    { control: 'button', act: 'keep-out', title: 'Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server, 1 agent and 1 hook.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['an agent in Copilot CLI, which has no switch for one, the plugin on: Turn the plugin off (keep-out), with what goes with it', through('copilot-cli', 'agent', 'lead'),
    { control: 'button', act: 'keep-out', title: 'Turns the whole plugin varo-risk off in Copilot CLI, with its 3 skills and 1 MCP server.' }],
  ['an agent in Copilot CLI, the plugin off without keptOff: Turn the plugin on (let-in)', { ...through('copilot-cli', 'agent', 'lead', { off: true }), box: { ticked: false } },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Copilot CLI.' }],
  ['an agent in Copilot CLI that is all the plugin has: the switch, naming whole scope', through('copilot-cli', 'agent', 'lead', { items: [{ kind: 'agent', name: 'lead', description: '' }] }),
    { control: 'switch' }],
  ['an agent of a plugin Copilot CLI loads live from a folder: Turn the plugin off (keep-out), as any other copy', through('copilot-cli', 'agent', 'lead', { live: true }),
    { control: 'button', act: 'keep-out', title: 'Turns the whole plugin varo-risk off in Copilot CLI, with its 3 skills and 1 MCP server.' }],
  ['the same, kept off by the plugins record: Turn the plugin on, as its box ticked',
    { ...through('copilot-cli', 'agent', 'lead', { live: true, off: true, keptOff: true }), box: { ticked: false } },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Copilot CLI.' }],
  ['the same, off in Copilot CLI’s own settings without keptOff: Turn the plugin on (let-in)', { ...through('copilot-cli', 'agent', 'lead', { live: true, off: true }), box: { ticked: false } },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Copilot CLI.' }],

  // On a tool's tab (`tab`) every line acts on the tool it names alone. An item that tool loads only whole: its line turns the plugin
  // off by that tool's own setting (`turn`), whatever lists it, never by its box unticked; on, by its box ticked for that tool alone
  // (let-in) where a listing here has it, else by the tool's own setting.
  ['on a tab, a skill in Claude Code from a marketplace it registers, listed: the turn, with what goes with it', { ...through('claude-cli', 'skill', 'handoff'), tab: true },
    { control: 'turn', title: 'Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['on a tab, the same off, listed: Turn the plugin on as its box ticked for Claude Code alone (let-in)', { ...through('claude-cli', 'skill', 'handoff', { off: true }), box: { ticked: false }, tab: true },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Claude Code.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['on a tab, the same off where no listing here has it (nothing to tick): the turn on, by Claude Code’s own setting', { ...through('claude-cli', 'skill', 'handoff', { off: true }), box: 'unlisted', tab: true },
    { control: 'turn', title: 'Turns the whole plugin varo-risk on in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['on a tab, the same off while the plugins’ page is still being read: its state, no control yet', { ...through('claude-cli', 'skill', 'handoff', { off: true }), box: undefined, tab: true },
    { control: 'none', sentence: 'Off in Claude Code.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['on a tab, from a marketplace Claude Code doesn’t register (no source) that two listings of its name have: the turn all the same, by its installed id',
    { ...through('claude-cli', 'skill', 'handoff', { source: undefined, listed: false }), box: 'ambiguous', tab: true },
    { control: 'turn', title: 'Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['on a tab, from a registered marketplace no listing here has: the turn all the same', { ...through('claude-cli', 'skill', 'handoff'), box: 'unlisted', tab: true },
    { control: 'turn', title: 'Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  ['on a tab, its box held: the turn all the same (a home that can’t be written dims it where it is drawn)', { ...through('copilot-cli', 'agent', 'lead'), box: { ticked: true, off: 'Preview only.' }, tab: true },
    { control: 'turn', title: 'Turns the whole plugin varo-risk off in Copilot CLI, with its 3 skills and 1 MCP server.' }],
  ['in the Library, from a marketplace its tool registers that no listing here has (no catalog says it dropped it): why, and no turn', { ...through('claude-cli', 'skill', 'handoff'), box: 'unlisted' },
    { control: 'none', sentence: 'Its marketplace “varo” isn’t added in Central Knot or in any tool here, so it can’t be turned off from here.', uninstallTitle: 'Claude Code loads plugins whole.' }],
  // The other controls on a tab are the Library's, each for its own tool: the item's switch, Turn the plugin on, Install, Put only.
  ['on a tab, an item with its own switch: the switch', { ...through('copilot-cli', 'skill', 'handoff'), tab: true }, SWITCH],
  ['on a tab, a switch that can’t be written there: the switch, drawn off with its reason', { ...through('codex-cli', 'skill', 'handoff', { switchesHeld: 'Codex’s config.toml writes skills.config as a value.' }), tab: true },
    { control: 'switch' }],
  ['on a tab, a plugin that is this item alone: its Whole plugin switch', { ...through('copilot-cli', 'agent', 'lead', { items: [{ kind: 'agent', name: 'lead', description: '' }] }), tab: true },
    { control: 'switch' }],
  ['on a tab, the plugin off where its items have switches of their own: Turn the plugin on as its box ticked (let-in)',
    { ...through('copilot-cli', 'skill', 'handoff', { off: true }), box: { ticked: false }, tab: true },
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Copilot CLI.' }],
  ['on a tab, a tool that takes plugins and lacks it: Put only <item> here, Plugin not installed, and Install whole plugin beside it',
    { ...lacks('copilot-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' } }), tab: true },
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Copilot CLI, following varo-risk.', only: { kind: 'skill', key: 'handoff' },
      alt: { act: 'install', title: 'Comes whole, with 1 agent and 1 command. Installs varo-risk in Copilot CLI. Its skills and MCP servers can then be switched off one by one.' } }],
  ['on a tab, the item not known: Install <plugin>, as in the Library', { ...lacks('claude-cli', 'agent', { ticked: false }), tab: true },
    { control: 'button', act: 'install', title: 'Comes whole, with 3 skills, 1 MCP server and 1 command. Installs varo-risk in Claude Code, with its 3 skills, 1 agent and 1 MCP server on.' }],
  ['on a tab, a tool that takes no plugins: Put only <item> here, and Put all of <plugin>’s items here beside it, as in the Library (each writes Pi alone: marketplaces.ts turn)',
    { ...lacks('pi-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' } }), tab: true },
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Pi, following varo-risk.', only: { kind: 'skill', key: 'handoff' },
      alt: { title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Hooks and commands can’t.' } }],
  ['on a tab, the same where the item is a name of his own there (no Put only): Put its <kinds> here, his name staying his',
    { ...lacks('pi-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' }, yours: [{ kind: 'skill', name: 'handoff' }] }), tab: true },
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Your own handoff stays as it is. Hooks and commands can’t.' }],
  ['on a tab, a tool that takes no plugins, the item not known: Put its <kinds> here, as in the Library', { ...lacks('opencode-cli', 'skill', { ticked: false }), tab: true },
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills, agents and MCP servers into OpenCode, following the plugin. Hooks and commands can’t.' }],
  ['on a tab, no marketplace here lists it: as in the Library', { ...lacks('copilot-cli', 'agent', 'unlisted'), tab: true },
    { control: 'none', sentence: 'Can’t install here', title: 'Not installed in Copilot CLI. Its marketplace “varo” isn’t added in Central Knot or in any tool here, so it can’t be installed from here.' }],
  ['on a tab, its catalog dropped it: as in the Library', { ...lacks('pi-cli', 'skill', { ticked: false, off: 'Pi: it is no longer offered in this marketplace.' }, { dropped: true }), tab: true },
    { control: 'none', sentence: 'Can’t put its items here', title: 'Pi takes no plugins, and its marketplace “varo” no longer lists varo-risk, so its items can’t be put there.' }],
  ['on a tab, two listings of its name and the row can’t tell which: as in the Library', { ...lacks('copilot-cli', 'skill', 'ambiguous'), tab: true },
    { control: 'none', sentence: 'Not installed in Copilot CLI. More than one marketplace here named “varo” lists varo-risk, so which one to install it from can’t be told here.' }],
  ['in the Library, from a marketplace no tool here registers (no source), no listing: why, and no turn', { ...through('claude-cli', 'skill', 'handoff', { source: undefined, listed: false }), box: 'unlisted' },
    { control: 'none', sentence: 'Its marketplace “varo” isn’t added in Central Knot or in any tool here, so it can’t be turned off from here.', uninstallTitle: 'Claude Code loads plugins whole.' }],

  // The tool has the plugin, but its copy lacks this item.
  ['its copy can’t be read', lacks('copilot-cli', 'agent', { ticked: true }, { installed: installed('copilot-cli', { problem: 'unreadable', items: [] }) }),
    { control: 'none', sentence: 'Copilot CLI has varo-risk installed, but its files couldn’t be read.' }],
  ['an agent in Codex, which loads no plugin’s agents', lacks('codex-cli', 'agent', { ticked: true }, { installed: installed('codex-cli') }),
    { control: 'none', sentence: 'Codex has varo-risk installed, but Codex doesn’t load a plugin’s agents.' }],
  ['its copy, another version, lacks it', lacks('claude-cli', 'agent', { ticked: true }, { installed: installed('claude-cli', { items: [] }) }),
    { control: 'none', sentence: 'Claude Code has varo-risk installed, but its copy doesn’t have this agent.' }],

  // A tool that takes plugins lacks it.
  ['its box can be ticked: Install <plugin>, with what else Claude Code loads of it beside this agent, as its marketplace counts it', lacks('claude-cli', 'agent', { ticked: false }),
    { control: 'button', act: 'install', title: 'Comes whole, with 3 skills, 1 MCP server and 1 command. Installs varo-risk in Claude Code, with its 3 skills, 1 agent and 1 MCP server on.' }],
  ['Claude Code has a name of his own: it stays his, and is named; this skill is not one of the others', lacks('claude-cli', 'skill', { ticked: false }, { yours: [{ kind: 'skill', name: 'handoff' }] }),
    { control: 'button', act: 'install', title: 'Comes whole, with 2 other skills, 1 MCP server, 1 agent and 1 command. Installs varo-risk in Claude Code, with its 3 skills, 1 agent and 1 MCP server on. Your own handoff stays as it is.' }],
  ['Claude Code after the plugin’s uninstall, on its one skill: the plugin’s server and its hooks come with it', lacks('claude-cli', 'skill', { ticked: false }, { parts: { ...parts, skills: 1, agents: 0, commands: 0, hooksIn: ['claude-cli'] } }),
    { control: 'button', act: 'install', title: 'Comes whole, with 1 MCP server and its hooks. Installs varo-risk in Claude Code, with its 1 skill and 1 MCP server on.' }],
  ['a skill its marketplace no longer lists (only an installed copy had it): every listed skill is another, on Install’s hover beside Put only', lacks('claude-cli', 'skill', { ticked: false }, { parts: { ...parts, agents: 0, mcp: 0, commands: 0, skillNames: ['review', 'notes', 'tools'] }, item: { name: 'handoff', key: 'handoff' } }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Claude Code, following varo-risk.', only: { kind: 'skill', key: 'handoff' },
      alt: { act: 'install', title: 'Comes whole, with 3 other skills. Installs varo-risk in Claude Code, with its 3 skills on.' } }],

  // A tool that takes plugins lacks it, and the item's own name is known: Put only <item> here first, Install whole plugin a second act.
  ['Copilot CLI, the item known: Put only <item> here, its line saying the tool’s state (Plugin not installed), nothing the card says once (it follows the plugin); Install whole plugin beside it as its own act, saying what comes whole on hover',
    lacks('copilot-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' } }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Copilot CLI, following varo-risk.', only: { kind: 'skill', key: 'handoff' },
      alt: { act: 'install', title: 'Comes whole, with 1 agent and 1 command. Installs varo-risk in Copilot CLI. Its skills and MCP servers can then be switched off one by one.' } }],
  ['Claude Code, the item known, with OpenCode reading its skills folder: Put only <item> here says Plugin not installed, and its hover that OpenCode reads the copy too if on; Install’s hover counts what comes whole',
    lacks('claude-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' }, readers: ['opencode-cli'] }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Claude Code, following varo-risk. If on, OpenCode reads it too.', only: { kind: 'skill', key: 'handoff' },
      alt: { act: 'install', title: 'Comes whole, with 2 other skills, 1 MCP server, 1 agent and 1 command. Installs varo-risk in Claude Code, with its 3 skills, 1 agent and 1 MCP server on.' } }],
  ['Claude Code, the item known, with two tools reading its skills folder: both named on its hover',
    lacks('claude-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' }, readers: ['opencode-cli', 'pi-cli'] }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Claude Code, following varo-risk. If on, OpenCode and Pi read it too.', only: { kind: 'skill', key: 'handoff' },
      alt: { act: 'install', title: 'Comes whole, with 2 other skills, 1 MCP server, 1 agent and 1 command. Installs varo-risk in Claude Code, with its 3 skills, 1 agent and 1 MCP server on.' } }],
  ['Codex, an agent, the item known: Put only <item> here, with clickable Install beside it stating Codex doesn’t load a plugin’s agents and not promising a post-install switch',
    lacks('codex-cli', 'agent', { ticked: false }, { item: { name: 'lead', key: 'lead' } }),
    { control: 'button', act: 'place', label: 'Put only lead here', title: 'Puts only lead into Codex, following varo-risk.', only: { kind: 'agent', key: 'lead' },
      alt: { act: 'install', title: 'Comes whole. Agents are ignored, and 2 more limits. Installs varo-risk in Codex. In Codex: Agents are ignored: copied, never offered; Commands are turned into skills when installed; MCP servers may not start: not confirmed in Codex. Codex doesn’t load a plugin’s agents, so installing varo-risk won’t bring lead there; use its switch first to place it alone.' } }],
  ['Codex, an agent already placed alone (aloneIn): Install hover states it keeps its own switch',
    lacks('codex-cli', 'agent', { ticked: false }, { item: { name: 'lead', key: 'lead' }, placedAlone: true }),
    { control: 'button', act: 'place', label: 'Put only lead here', title: 'Puts only lead into Codex, following varo-risk.', only: { kind: 'agent', key: 'lead' },
      alt: { act: 'install', title: 'Comes whole. Agents are ignored, and 2 more limits. Installs varo-risk in Codex. In Codex: Agents are ignored: copied, never offered; Commands are turned into skills when installed; MCP servers may not start: not confirmed in Codex. Codex doesn’t load a plugin’s agents; lead keeps its own switch.' } }],
  ['Copilot CLI has a name of his own the same as the item: Install alone, his staying his, as before',
    lacks('copilot-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' }, parts: { ...parts, agents: 0, commands: 0 }, yours: [{ kind: 'skill', name: 'handoff' }] }),
    { control: 'button', act: 'install', title: 'Comes whole. Installs varo-risk in Copilot CLI. Its skills and MCP servers can then be switched off one by one. Your own handoff stays as it is.' }],
  ['what Copilot CLI has installed isn’t known (its record unread), its box off for installing alone: Put only, its line not saying Plugin not installed',
    lacks('copilot-cli', 'skill', { ticked: false, off: 'No Copilot CLI command-line tool was found here.', installOnly: true }, { item: { name: 'handoff', key: 'handoff' }, unknownHere: true }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Copilot CLI, following varo-risk.', only: { kind: 'skill', key: 'handoff' } }],
  ['Copilot CLI’s box ticked, the plugin still not there: no Put only, as before', lacks('copilot-cli', 'skill', { ticked: true }, { item: { name: 'handoff', key: 'handoff' } }),
    { control: 'none', sentence: 'Not installed in Copilot CLI.' }],
  ['Codex with no command-line tool here, its box off for that alone: the agent still goes in alone; no Install beside it',
    lacks('codex-cli', 'agent', { ticked: false, off: 'No Codex command-line tool was found here.', installOnly: true }, { item: { name: 'lead', key: 'lead' } }),
    { control: 'button', act: 'place', label: 'Put only lead here', title: 'Puts only lead into Codex, following varo-risk.', only: { kind: 'agent', key: 'lead' } }],
  ['Copilot CLI with no command-line tool here: Put only, no Install; the item unknown, why, as before',
    lacks('copilot-cli', 'skill', { ticked: false, off: 'No Copilot CLI command-line tool was found here.', installOnly: true }, { item: { name: 'handoff', key: 'handoff' } }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Copilot CLI, following varo-risk.', only: { kind: 'skill', key: 'handoff' } }],
  ['Copilot CLI with no command-line tool here and the item not known: why, and no button', lacks('copilot-cli', 'skill', { ticked: false, off: 'No Copilot CLI command-line tool was found here.', installOnly: true }),
    { control: 'none', sentence: 'No Copilot CLI command-line tool was found here.' }],
  ['Codex reads its own manifest, not counted here: it comes whole, with Codex’s first limit and how many more', lacks('codex-cli', 'skill', { ticked: false }),
    { control: 'button', act: 'install', title: 'Comes whole. Agents are ignored, and 2 more limits. Installs varo-risk in Codex. In Codex: Agents are ignored: copied, never offered; Commands are turned into skills when installed; MCP servers may not start: not confirmed in Codex.' }],
  ['Copilot CLI comes whole: the line names what stays on whatever is switched there (its command; not this agent; no skill count, which its own skills rule decides), and the hover says what can be switched off one by one',
    lacks('copilot-cli', 'agent', { ticked: false }),
    { control: 'button', act: 'install', title: 'Comes whole, with 1 command. Installs varo-risk in Copilot CLI. Its skills and MCP servers can then be switched off one by one.' }],
  ['Copilot CLI runs its hooks too: named with them', lacks('copilot-cli', 'skill', { ticked: false }, { parts: { ...parts, agents: 2, hooksIn: ['copilot-cli'] } }),
    { control: 'button', act: 'install', title: 'Comes whole, with 2 agents, 1 command and its hooks. Installs varo-risk in Copilot CLI. Its skills and MCP servers can then be switched off one by one.' }],
  ['Copilot CLI with no agent, command or hook of it to run: the whole plugin, said plainly; his own name still said', lacks('copilot-cli', 'skill', { ticked: false }, { parts: { ...parts, agents: 0, commands: 0 }, yours: [{ kind: 'skill', name: 'handoff' }] }),
    { control: 'button', act: 'install', title: 'Comes whole. Installs varo-risk in Copilot CLI. Its skills and MCP servers can then be switched off one by one. Your own handoff stays as it is.' }],
  ['Copilot CLI, what it holds not known: blank line', lacks('copilot-cli', 'skill', { ticked: false }, { parts: undefined }),
    { control: 'button', act: 'install', title: 'Installs varo-risk in Copilot CLI.' }],
  ['what it holds isn’t known (a plugin kept in another repository, not read yet): no counts, blank line', lacks('claude-cli', 'agent', { ticked: false }, { parts: undefined }),
    { control: 'button', act: 'install', title: 'Installs varo-risk in Claude Code.' }],
  ['an agent in Codex, which loads no plugin’s agents: offers Install whole plugin stating installing won’t bring this agent', lacks('codex-cli', 'agent', { ticked: false }),
    { control: 'button', act: 'install', title: 'Comes whole. Agents are ignored, and 2 more limits. Installs varo-risk in Codex. In Codex: Agents are ignored: copied, never offered; Commands are turned into skills when installed; MCP servers may not start: not confirmed in Codex. Codex doesn’t load a plugin’s agents, so installing varo-risk won’t bring this agent there.' }],
  ['two marketplaces here of that name list it, and the row can’t tell which it comes from: no button, and why', lacks('copilot-cli', 'skill', 'ambiguous'),
    { control: 'none', sentence: 'Not installed in Copilot CLI. More than one marketplace here named “varo” lists varo-risk, so which one to install it from can’t be told here.' }],
  ['its box is off with why (another marketplace of that name, no command-line tool, refused, its record unread, a preview): why, and no button',
    lacks('copilot-cli', 'agent', { ticked: false, off: 'Copilot CLI has a different marketplace named “varo” (/other). Central Knot leaves it alone.' }),
    { control: 'none', sentence: 'Copilot CLI has a different marketplace named “varo” (/other). Central Knot leaves it alone.' }],
  ['the plugins’ page is still being read: what it is, and no button yet', lacks('copilot-cli', 'agent', undefined), { control: 'none', sentence: 'Not installed in Copilot CLI.' }],
  ['no marketplace here lists it: no button, and why', lacks('copilot-cli', 'agent', 'unlisted'),
    { control: 'none', sentence: 'Can’t install here', title: 'Not installed in Copilot CLI. Its marketplace “varo” isn’t added in Central Knot or in any tool here, so it can’t be installed from here.' }],
  ['its marketplace’s catalog dropped it (the listing’s gone mark): no button, and that it no longer lists it',
    lacks('copilot-cli', 'agent', { ticked: false, off: 'Copilot CLI: it is no longer offered in this marketplace.' }, { dropped: true }),
    { control: 'none', sentence: 'Can’t install here', title: 'Not installed in Copilot CLI. Its marketplace “varo” no longer lists varo-risk, so it can’t be installed from here.' }],
  ['the same where what Copilot CLI has installed isn’t known (its record unread): the reason, without saying it isn’t installed',
    lacks('copilot-cli', 'agent', { ticked: false, off: 'Copilot CLI’s record of its plugins can’t be read now, so nothing is changed there.' }, { dropped: true, unknownHere: true }),
    { control: 'none', sentence: 'Can’t install here', title: 'Its marketplace “varo” no longer lists varo-risk, so it can’t be installed from here.' }],
  ['from the Anthropic Directory: no button, and why', lacks('copilot-cli', 'skill', 'unlisted', { marketName: DIRECTORY }),
    { control: 'none', sentence: 'Can’t install here', title: 'Not installed in Copilot CLI. It comes from the Anthropic Directory, which only Claude Code installs from.' }],

  // Pi, OpenCode or Antigravity, which take no plugins, lack it (an item only through a plugin).
  ['its box can be ticked: Put its <kinds> here, its line blank (the plugin’s strip says once that what is put follows it), full explanation on hover', lacks('pi-cli', 'skill', { ticked: false }),
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Hooks and commands can’t.' }],
  ['a name Pi has of his own stays his: named on its line', lacks('pi-cli', 'skill', { ticked: false }, { yours: [{ kind: 'skill', name: 'handoff' }] }),
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Your own handoff stays as it is. Hooks and commands can’t.' }],
  ['every name his own, as many as its marketplace lists of each kind: nothing could go in, so no button', lacks('pi-cli', 'skill', { ticked: false }, { yours: [
    { kind: 'skill', name: 'handoff' }, { kind: 'skill', name: 'review' }, { kind: 'skill', name: 'notes' }, { kind: 'agent', name: 'lead' }, { kind: 'mcp', name: 'jira' }] }),
    { control: 'none', sentence: 'Your own handoff, review, notes, lead and jira stay as they are, so none of varo-risk’s items can go into Pi.' }],
  ['a tool that holds no agents: none named on button', lacks('antigravity-cli', 'skill', { ticked: false }, { parts: { ...parts, hooks: false, commands: 0 } }),
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills and MCP servers into Antigravity, following the plugin.' }],
  ['the item’s own name known: Put only <item> here first, Put all of <plugin>’s items here a second act', lacks('pi-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' } }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Pi, following varo-risk.', only: { kind: 'skill', key: 'handoff' },
      alt: { title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Hooks and commands can’t.' } }],
  ['an MCP server in OpenCode keeps its key as the Library has it', lacks('opencode-cli', 'mcp', { ticked: false }, { item: { name: 'Jira', key: 'jira' } }),
    { control: 'button', act: 'place', label: 'Put only Jira here', title: 'Puts only Jira into OpenCode, following varo-risk.', only: { kind: 'mcp', key: 'jira' },
      alt: { title: 'Puts varo-risk’s skills, agents and MCP servers into OpenCode, following the plugin. Hooks and commands can’t.' } }],
  ['the item is a name of his own there: the whole plugin alone, his staying his, as before', lacks('pi-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' }, yours: [{ kind: 'skill', name: 'handoff' }] }),
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Your own handoff stays as it is. Hooks and commands can’t.' }],
  ['the item is a name of his own there in another case: the whole plugin alone', lacks('pi-cli', 'skill', { ticked: false }, { item: { name: 'notes', key: 'notes' }, yours: [{ kind: 'skill', name: 'Notes' }] }),
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Your own Notes stays as it is. Hooks and commands can’t.' }],
  ['a sibling of his own name there leaves this item its Put only', lacks('pi-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' }, yours: [{ kind: 'skill', name: 'Notes' }] }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Pi, following varo-risk.', only: { kind: 'skill', key: 'handoff' },
      alt: { title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Your own Notes stays as it is. Hooks and commands can’t.' } }],
  ['an agent in Antigravity, which holds no agents: the whole plugin’s skills and servers alone, as before', lacks('antigravity-cli', 'agent', { ticked: false }, { item: { name: 'lead', key: 'lead' }, parts: { ...parts, hooks: false, commands: 0 } }),
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills and MCP servers into Antigravity, following the plugin.' }],
  ['its other items are there and this one isn’t (placement can’t mend it): said, and no button', lacks('pi-cli', 'skill', { ticked: true }),
    { control: 'none', sentence: 'varo-risk’s other items are in Pi, following the plugin; this one isn’t.' }],
  ['selectively populated items-only box widens with Put all items here and keeps Put only for an unplaced item',
    lacks('pi-cli', 'skill', { ticked: true }, { selective: true, item: { name: 'handoff', key: 'handoff' } }),
    { control: 'button', act: 'place', label: 'Put only handoff here', title: 'Puts only handoff into Pi, following varo-risk.', only: { kind: 'skill', key: 'handoff' },
      alt: { title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Hooks and commands can’t.' } }],
  ['selectively populated items-only box without an item offers whole-plugin placement directly',
    lacks('pi-cli', 'skill', { ticked: true }, { selective: true }),
    { control: 'button', act: 'place', title: 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Hooks and commands can’t.' }],
  ['selectively populated items-only box still refuses when every supported part clashes with his own names',
    lacks('pi-cli', 'skill', { ticked: true }, { selective: true, yours: [
      { kind: 'skill', name: 'handoff' }, { kind: 'skill', name: 'review' }, { kind: 'skill', name: 'notes' }, { kind: 'agent', name: 'lead' }, { kind: 'mcp', name: 'jira' }] }),
    { control: 'none', sentence: 'Your own handoff, review, notes, lead and jira stay as they are, so none of varo-risk’s items can go into Pi.' }],
  ['its box is off with why (its parts wait to be moved, nothing it can take, names of his own, its marketplace unread): why, and no button',
    lacks('pi-cli', 'skill', { ticked: false, off: 'Parts of it from an earlier version wait to be moved to the library, so nothing changes there until they are.' }),
    { control: 'none', sentence: 'Parts of it from an earlier version wait to be moved to the library, so nothing changes there until they are.' }],
  ['the plugins’ page is still being read', lacks('pi-cli', 'skill', undefined), { control: 'none', sentence: 'Pi takes no plugins.' }],
  ['its marketplace’s catalog dropped it (the listing’s gone mark)', lacks('pi-cli', 'skill', { ticked: false, off: 'Pi: it is no longer offered in this marketplace.' }, { dropped: true }),
    { control: 'none', sentence: 'Can’t put its items here', title: 'Pi takes no plugins, and its marketplace “varo” no longer lists varo-risk, so its items can’t be put there.' }],
  ['no marketplace here lists it', lacks('pi-cli', 'skill', 'unlisted'),
    { control: 'none', sentence: 'Can’t put its items here', title: 'Pi takes no plugins, and its marketplace “varo” isn’t added in Central Knot or in any tool here, so its items can’t be put there.' }],
];

for (const [name, facts, expected] of cases) test(`a tool’s line: ${name}`, () => assert.deepEqual(lineControl(facts), expected));

test('on a tool’s tab no line unticks the plugin’s box: every example above, drawn on a tab', () => {
  for (const [name, facts] of cases) {
    const said = lineControl({ ...facts, tab: true });
    assert.ok(!(said.control === 'button' && said.act === 'keep-out'), name);
  }
});

test('on a tool’s tab a line in a tool that takes no plugins offers what the Library’s does: every such example above, drawn on a tab and in the Library alike', () => {
  for (const [name, facts] of cases.filter(([, facts]) => ['pi-cli', 'opencode-cli', 'antigravity-cli'].includes(facts.tool))) {
    const { tab: _tab, ...library } = facts;
    assert.deepEqual(lineControl({ ...library, tab: true }), lineControl(library), name);
  }
});

test('no line offers the way to another page to act: no sentence says to go to the plugin’s page', () => {
  for (const [name, facts] of cases) { const said = lineControl(facts); assert.ok(!('sentence' in said) || !/plugin’s page|Plugin marketplaces|Uninstall it on/.test(said.sentence), name); }
});

test('placeWhole evaluates whole-plugin placement for no-native-plugin tools independently of putOnly', () => {
  const piWhole = placeWhole(lacks('pi-cli', 'skill', { ticked: false }, { item: { name: 'handoff', key: 'handoff' }, yours: [{ kind: 'skill', name: 'handoff' }] }));
  assert.equal(piWhole, 'Puts varo-risk’s skills, agents and MCP servers into Pi, following the plugin. Your own handoff stays as it is. Hooks and commands can’t.',
    'still offers whole placement even when the row item itself clashes with his own name');
  assert.equal(placeWhole(lacks('claude-cli', 'skill', { ticked: false })), undefined, 'native plugin tool returns undefined');
  assert.equal(placeWhole(lacks('pi-cli', 'skill', { ticked: true })), undefined, 'ticked box returns undefined');
  assert.equal(placeWhole(lacks('pi-cli', 'skill', { ticked: false, off: 'Preview only.' })), undefined, 'blocked box returns undefined');
  assert.equal(placeWhole(lacks('pi-cli', 'skill', 'unlisted')), undefined, 'unlisted returns undefined');
  assert.equal(placeWhole(lacks('pi-cli', 'skill', 'ambiguous')), undefined, 'ambiguous returns undefined');
  assert.equal(placeWhole(lacks('pi-cli', 'skill', { ticked: false }, { yours: [
    { kind: 'skill', name: 'handoff' }, { kind: 'skill', name: 'review' }, { kind: 'skill', name: 'notes' }, { kind: 'agent', name: 'lead' }, { kind: 'mcp', name: 'jira' }] })), undefined, 'all supported parts clashed returns undefined');

  // Skill conflict matching uses parts.skillNames when present so stale names from an older installed version don't hide a valid Put all.
  const v2Parts: Components = { skills: 2, skillNames: ['triage', 'new'], commands: 0, agents: 0, mcp: 0, mcpRootVariable: false, bin: false, hooks: false, hooksIn: [], startHooksIn: [], promptHooksIn: [], sessionTextHooks: [] };
  const staleClash = placeWhole(lacks('pi-cli', 'skill', { ticked: false }, { parts: v2Parts, yours: [{ kind: 'skill', name: 'triage' }, { kind: 'skill', name: 'old' }] }));
  assert.equal(staleClash, 'Puts varo-risk’s skills into Pi, following the plugin. Your own triage and old stay as they are.', 'stale skill name from v1 does not block offered v2 skill `new`');
  assert.equal(placeWhole(lacks('pi-cli', 'skill', { ticked: false }, { parts: v2Parts, yours: [{ kind: 'skill', name: 'triage' }, { kind: 'skill', name: 'new' }] })), undefined, 'clashing both offered v2 skills suppresses Put all');
  assert.equal(placeWhole(lacks('pi-cli', 'skill', { ticked: false }, { parts: v2Parts, yours: [{ kind: 'skill', name: 'Triage' }, { kind: 'skill', name: 'NEW' }] })), undefined, 'case-insensitive samePart match on offered v2 skills suppresses Put all');
});

test('Claude Code whole-plugin skill line keeps installed sibling counts inline and gates standalone placement promise on Uninstall hover', () => {
  const offeredParts: Components = { ...parts, skillNames: ['handoff', 'review', 'notes'] };
  const offeredItems: OfferedPart[] = [
    { kind: 'skill', path: 'skills/handoff', key: 'handoff', name: 'handoff' },
    { kind: 'skill', path: 'skills/review', key: 'review', name: 'review' },
    { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' },
  ];
  const base = { ...through('claude-cli', 'skill', 'handoff'), parts: offeredParts, offeredItems, item: { name: 'handoff', key: 'handoff' }, rowSurvivesUninstall: true };
  const uninstallOf = (facts: LineFacts) => { const c = lineControl(facts); return c.control === 'button' ? [c.title, c.uninstallTitle] : []; };

  // All gates satisfied: sibling-bearing active Claude Code skill + uninstallOffered + matching readable eligible OfferedPart + no own-copy clash.
  const full = lineControl({ ...base, uninstallOffered: true });
  assert.deepEqual(full, {
    control: 'button', act: 'keep-out', title: 'Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.',
    uninstallTitle: 'Claude Code loads plugins whole: uninstall it to place just this skill here.',
  });

  // Omit placement promise when uninstall arm is absent/disabled.
  assert.deepEqual(uninstallOf({ ...base, uninstallOffered: false }),
    ['Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', 'Claude Code loads plugins whole.']);

  // Omit placement promise when offeredItems evidence is missing/unknown (even if components.skillNames still lists the display name).
  assert.deepEqual(uninstallOf({ ...base, offeredItems: undefined, uninstallOffered: true }),
    ['Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', 'Claude Code loads plugins whole.']);

  // Moved folder key with unchanged frontmatter display name: key 'old-folder' is not offered even though name 'handoff' matches.
  assert.deepEqual(uninstallOf({
    ...base,
    item: { name: 'handoff', key: 'old-folder' },
    offeredItems: [{ kind: 'skill', path: 'skills/new-folder', key: 'new-folder', name: 'handoff' }],
    uninstallOffered: true,
  }), ['Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', 'Claude Code loads plugins whole.']);

  // Unreadable offered item (e.g., unreadable companion file in the skill folder) or leftOut -> omits placement promise.
  assert.deepEqual(uninstallOf({
    ...base,
    offeredItems: [{ kind: 'skill', path: 'skills/handoff', key: 'handoff', name: 'handoff', unreadable: 'Could not read helper file' }],
    uninstallOffered: true,
  }), ['Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', 'Claude Code loads plugins whole.']);
  assert.deepEqual(uninstallOf({
    ...base,
    offeredItems: [{ kind: 'skill', path: 'skills/handoff', key: 'handoff', name: 'handoff', leftOut: true }],
    uninstallOffered: true,
  }), ['Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', 'Claude Code loads plugins whole.']);

  // Claude Code ineligible offered item (cannot['claude-cli']) -> omits placement promise.
  assert.deepEqual(uninstallOf({
    ...base,
    offeredItems: [{ kind: 'skill', path: 'skills/handoff', key: 'handoff', name: 'handoff', cannot: { 'claude-cli': 'Claude Code cannot load this skill.' } }],
    uninstallOffered: true,
  }), ['Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', 'Claude Code loads plugins whole.']);

  // Omit placement promise when Claude Code has a clashing own copy (case-insensitive via putOnly).
  assert.deepEqual(uninstallOf({ ...base, yours: [{ kind: 'skill', name: 'Handoff' }], uninstallOffered: true }),
    ['Turns the whole plugin varo-risk off in Claude Code, with its 2 other skills, 1 MCP server and 1 agent.', 'Claude Code loads plugins whole.']);

  // A single-item plugin's switch and an Off install's let-in derive uninstallTitle by the same rule.
  assert.deepEqual(lineControl({ ...through('claude-cli', 'skill', 'handoff', { items: [{ kind: 'skill', name: 'handoff', description: '' }] }), parts: offeredParts, offeredItems, item: { name: 'handoff', key: 'handoff' }, uninstallOffered: true }),
    { control: 'switch', uninstallTitle: 'Claude Code loads plugins whole.' });
  assert.deepEqual(lineControl({ ...through('claude-cli', 'skill', 'handoff', { off: true }), box: { ticked: false }, parts: offeredParts, offeredItems, item: { name: 'handoff', key: 'handoff' }, uninstallOffered: true }),
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Claude Code.', uninstallTitle: 'Claude Code loads plugins whole.' });
});

test('W16: writable on-plugin Claude Code agent has its own switch, and Copilot CLI’s whole-plugin agent the plugin’s box, its hover naming what turns with it', () => {
  // Writable, on-plugin Claude Code agent (on or off by its own deny rule) leaves the line blank (In each tool card says switches affect only this item).
  assert.deepEqual(lineControl(through('claude-cli', 'agent', 'lead')), SWITCH);
  assert.deepEqual(lineControl(through('claude-cli', 'agent', 'lead', { agentsOff: ['lead'] })), SWITCH);
  // Whole install off still uses Turn the plugin on (let-in).
  assert.deepEqual(lineControl({ ...through('claude-cli', 'agent', 'lead', { off: true }), box: { ticked: false } }),
    { control: 'button', act: 'let-in', title: 'Turns varo-risk on in Claude Code.' });
  // Non-agent / other tools: the switch; Copilot CLI's whole-plugin agent: the plugin's box, its hover naming what turns with it.
  assert.deepEqual(lineControl(through('claude-cli', 'mcp', 'jira')), SWITCH);
  assert.deepEqual(lineControl(through('copilot-cli', 'skill', 'handoff')), SWITCH);
  assert.deepEqual(lineControl(through('copilot-cli', 'agent', 'lead')),
    { control: 'button', act: 'keep-out', title: 'Turns the whole plugin varo-risk off in Copilot CLI, with its 3 skills and 1 MCP server.' });
});

test('W16 last list (Item 3): Claude Code uninstall invitation requires a surviving row and derives identically for single-skill and kept-off installs', () => {
  const offeredParts: Components = { ...parts, skillNames: ['handoff', 'review', 'notes'] };
  const offeredItems: OfferedPart[] = [
    { kind: 'skill', path: 'skills/handoff', key: 'handoff', name: 'handoff' },
    { kind: 'skill', path: 'skills/review', key: 'review', name: 'review' },
    { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' },
  ];
  const base = { ...through('claude-cli', 'skill', 'handoff'), parts: offeredParts, offeredItems, item: { name: 'handoff', key: 'handoff' }, uninstallOffered: true };
  const titleOf = (facts: LineFacts & { rowSurvivesUninstall?: boolean }) =>
    (lineControl(facts) as { uninstallTitle?: string }).uninstallTitle;

  // Multi-item active Claude Code install: omits invitation when Claude Code is the sole supplier (!rowSurvivesUninstall), includes it when row survives.
  assert.equal(titleOf({ ...base, rowSurvivesUninstall: false }), 'Claude Code loads plugins whole.');
  assert.equal(titleOf({ ...base, rowSurvivesUninstall: true }), 'Claude Code loads plugins whole: uninstall it to place just this skill here.');

  // Single-skill Claude Code switch (!bringsMore): derives uninstallTitle identically.
  const single = { ...through('claude-cli', 'skill', 'handoff', { items: [{ kind: 'skill', name: 'handoff', description: '' }] }), parts: offeredParts, offeredItems, item: { name: 'handoff', key: 'handoff' }, uninstallOffered: true };
  assert.equal(titleOf({ ...single, rowSurvivesUninstall: false }), 'Claude Code loads plugins whole.');
  assert.equal(titleOf({ ...single, rowSurvivesUninstall: true }), 'Claude Code loads plugins whole: uninstall it to place just this skill here.');

  // Kept-off Claude Code install (install.off): derives uninstallTitle identically.
  const keptOff = { ...through('claude-cli', 'skill', 'handoff', { off: true }), box: { ticked: false }, parts: offeredParts, offeredItems, item: { name: 'handoff', key: 'handoff' }, uninstallOffered: true };
  assert.equal(titleOf({ ...keptOff, rowSurvivesUninstall: false }), 'Claude Code loads plugins whole.');
  assert.equal(titleOf({ ...keptOff, rowSurvivesUninstall: true }), 'Claude Code loads plugins whole: uninstall it to place just this skill here.');
});

test('Taking a plugin apart in Claude Code offers its switch only when every condition holds, keeps With plugin when any single condition fails, and builds exact question sentences from installed & offered inventory', () => {
  const hook = (event: string) => ({ declaredIn: 'hooks/hooks.json', event, at: 0 });
  const named = (name: string, path: string, text = `---\nname: ${name}\n---\nBody\n`) => ({ name, description: '', text, path });
  const releaseInstall: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'release-helper', marketName: 'team', version: '1.0.0', listed: true, source: '/m/team',
    items: [
      { kind: 'skill', name: 'release-notes', description: '', path: 'skills/release-notes', keyName: 'release-notes' },
      { kind: 'skill', name: 'changelog-check', description: '', path: 'skills/changelog-check', keyName: 'changelog-check' },
      { kind: 'agent', name: 'release-reviewer', description: '' },
    ],
    hooks: [hook('PreToolUse'), hook('Stop')],
  };
  const releaseDetail: PluginDetail = {
    offered: true,
    skills: [named('release-notes', 'skills/release-notes'), named('changelog-check', 'skills/changelog-check')],
    commands: [named('cut-release', 'commands/cut-release.md')],
    agents: [named('release-reviewer', 'agents/release-reviewer.md')],
    instructions: [],
    onlyInstructions: false,
    hooks: [hook('PreToolUse'), hook('Stop')],
    hooksByTool: { 'claude-cli': [hook('PreToolUse'), hook('Stop')] },
    mcpServers: [],
    mcpUsesPluginRoot: false,
    lspServers: [],
    bin: false,
    version: '1.0.0',
    offeredItems: [
      { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
      { kind: 'skill', path: 'skills/changelog-check', key: 'changelog-check', name: 'changelog-check' },
      { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
    ],
    installed: {
      'claude-cli': {
        skills: [named('release-notes', 'skills/release-notes'), named('changelog-check', 'skills/changelog-check')],
        commands: [named('cut-release', 'commands/cut-release.md')],
        agents: [named('release-reviewer', 'agents/release-reviewer.md')],
        instructions: [],
        hooks: [hook('PreToolUse'), hook('Stop')],
        mcpServers: [],
        lspServers: [],
        version: '1.0.0',
      },
    },
  };
  const releaseFacts = {
    tool: 'claude-cli' as const,
    kind: 'skill' as const,
    plugin: 'release-helper',
    marketName: 'team',
    through: { kind: 'skill' as const, name: 'release-notes', tool: 'claude-cli' as const, install: releaseInstall },
    box: { ticked: true },
    item: { name: 'release-notes', key: 'release-notes' },
    uninstallOffered: true,
    offeredItems: releaseDetail.offeredItems,
    detail: releaseDetail,
    uninstall: { cannot: undefined, app: undefined, version: '1.0.0', offered: '1.0.0', copy: 'same' as const, ownSettings: false as const },
  };
  const ctrl = lineControl(releaseFacts as LineFacts) as ReturnType<typeof lineControl> & { takeApart?: { title: string; plan: unknown } };
  assert.ok(ctrl.takeApart, 'takeApart switch offered for release-helper in Library');
  assert.match(ctrl.takeApart.title, /^release-notes in Claude Code: on, with release-helper\. Off takes release-helper apart there.*so release-notes can be off alone; it asks first\.$/);
  assert.equal(ctrl.uninstallTitle, 'Claude Code loads plugins whole.');
  // Offered on Claude Code's tab AND on Codex's, Copilot CLI's, and Pi's tabs!
  const claudeTab = lineControl({ ...releaseFacts, tab: 'claude-cli' } as unknown as LineFacts) as typeof ctrl;
  assert.ok(claudeTab.takeApart, 'takeApart offered on Claude Code tab');
  assert.equal(claudeTab.control, 'turn');
  const codexTab = lineControl({ ...releaseFacts, tab: 'codex-cli' } as unknown as LineFacts) as typeof ctrl;
  assert.ok(codexTab.takeApart, 'takeApart offered on Codex tab too');
  assert.equal(codexTab.control, 'turn');
  const copilotTab = lineControl({ ...releaseFacts, tab: 'copilot-cli' } as unknown as LineFacts) as typeof ctrl;
  assert.ok(copilotTab.takeApart, 'takeApart offered on Copilot CLI tab too');
  assert.equal(copilotTab.control, 'turn');
  const piTab = lineControl({ ...releaseFacts, tab: 'pi-cli' } as unknown as LineFacts) as typeof ctrl;
  assert.ok(piTab.takeApart, 'takeApart offered on Pi tab too');
  assert.equal(piTab.control, 'turn');

  // Every condition alone false -> takeApart NOT offered!
  const noCases: [string, Record<string, unknown>][] = [
    ['uninstallOffered false', { uninstallOffered: false }],
    ['standaloneTarget true', { standaloneTarget: true }],
    ['plugin off', { through: { ...releaseFacts.through, install: { ...releaseInstall, off: true } }, box: { ticked: false } }],
    ['single item (!bringsMore)', { through: { ...releaseFacts.through, install: { ...releaseInstall, items: [releaseInstall.items[0]!], hooks: [] } } }],
    ['box off', { box: { ticked: true, off: 'Preview only.' } }],
    ['box unlisted', { box: 'unlisted' }],
    ['missing detail', { detail: undefined }],
    ['detail not offered', { detail: { ...releaseDetail, offered: false } }],
    ['detail problem', { detail: { ...releaseDetail, problem: 'Unreadable' } }],
    ['target missing from offeredItems', { detail: { ...releaseDetail, offeredItems: releaseDetail.offeredItems!.slice(1) } }],
    ['target unreadable', { detail: { ...releaseDetail, offeredItems: [{ ...releaseDetail.offeredItems![0]!, unreadable: 'bad' }, ...releaseDetail.offeredItems!.slice(1)] } }],
    ['target leftOut', { detail: { ...releaseDetail, offeredItems: [{ ...releaseDetail.offeredItems![0]!, leftOut: true }, ...releaseDetail.offeredItems!.slice(1)] } }],
    ['target cannot claude-cli', { detail: { ...releaseDetail, offeredItems: [{ ...releaseDetail.offeredItems![0]!, cannot: { 'claude-cli': 'bad' } }, ...releaseDetail.offeredItems!.slice(1)] } }],
    ['zero eligible siblings (all personal copies)', { yours: [{ kind: 'skill', name: 'changelog-check' }, { kind: 'agent', name: 'release-reviewer' }] }],
    ['zero eligible siblings (all leftOut)', { detail: { ...releaseDetail, offeredItems: [releaseDetail.offeredItems![0]!, { kind: 'mcp', path: 'mcp/local', key: 'local', name: 'local', leftOut: true }] } }],
    ['zero eligible siblings (owned by another source)', { otherOwned: [{ kind: 'skill', name: 'changelog-check' }, { kind: 'agent', name: 'release-reviewer' }] }],
    ['target missing from installed Claude copy', { detail: { ...releaseDetail, installed: { 'claude-cli': { ...releaseDetail.installed!['claude-cli']!, skills: [named('changelog-check', 'skills/changelog-check')] } } } }],
  ];
  for (const [label, override] of noCases) {
    const res = lineControl({ ...releaseFacts, ...override } as unknown as LineFacts) as typeof ctrl;
    assert.equal(res.takeApart, undefined, `must NOT offer take-apart when ${label}`);
  }

  // takeApartAsk sentences across all scenarios.
  assert.equal(typeof takeApartAsk, 'function', 'takeApartAsk exported');
  const releaseText = takeApartAsk('release-helper', 'release-notes', ctrl.takeApart.plan as Parameters<typeof takeApartAsk>[2]);
  assert.equal(
    releaseText,
    'Claude Code loads release-helper whole. To turn release-notes off alone, Central Knot uninstalls release-helper there and puts back changelog-check and release-reviewer under their own names, each with its own switch. release-helper’s 2 hooks and 1 command stop. A part that uses the plugin’s own folder may stop working. Undo puts release-helper back whole.',
  );

  // OpenCode readership of Claude Code's skills folder.
  const withOpenCode = lineControl({ ...releaseFacts, readers: ['opencode-cli'] } as unknown as LineFacts) as typeof ctrl;
  assert.match(takeApartAsk('release-helper', 'release-notes', withOpenCode.takeApart!.plan), /OpenCode reads changelog-check from Claude Code’s skills folder too\./);

  // Rich plugin: 1 MCP server, installed left-out MCP server, personal copy, literal ${CLAUDE_PLUGIN_ROOT}, LSP + output style, version-only installed skill, saved options, newer version.
  const richDetail: PluginDetail = {
    ...releaseDetail,
    skills: [
      named('release-notes', 'skills/release-notes'),
      named('changelog-check', 'skills/changelog-check', '---\nname: changelog-check\n---\nRun ${CLAUDE_PLUGIN_ROOT}/check.sh\n'),
    ],
    offeredItems: [
      { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
      { kind: 'skill', path: 'skills/changelog-check', key: 'changelog-check', name: 'changelog-check' },
      { kind: 'agent', path: 'agents/release-reviewer.md', key: 'release-reviewer', name: 'release-reviewer' },
      { kind: 'mcp', path: 'mcp/release-api', key: 'release-api', name: 'release-api' },
      { kind: 'mcp', path: 'mcp/local-tool', key: 'local-tool', name: 'local-tool', leftOut: true },
    ],
    installed: {
      'claude-cli': {
        ...releaseDetail.installed!['claude-cli']!,
        skills: [
          named('release-notes', 'skills/release-notes'),
          named('changelog-check', 'skills/changelog-check'),
          named('legacy-only', 'skills/legacy-only'),
        ],
        mcpServers: [
          { name: 'release-api', runs: 'npx', entry: '{}' },
          { name: 'local-tool', runs: '${CLAUDE_PLUGIN_ROOT}/bin/local', entry: '{}' },
        ],
        lspServers: ['rel-lsp'],
        outputStyles: [named('terse', 'output-styles/terse.md')],
        ownSettings: true,
        version: '0.4.1',
      },
    },
  };
  const richCtrl = lineControl({
    ...releaseFacts,
    detail: richDetail,
    offeredItems: richDetail.offeredItems,
    yours: [{ kind: 'agent', name: 'release-reviewer' }],
    uninstall: { cannot: undefined, app: undefined, version: '0.4.1', offered: '0.5.0', copy: 'same' as const, ownSettings: true as const },
  } as unknown as LineFacts) as typeof ctrl;
  const richText = takeApartAsk('release-helper', 'release-notes', richCtrl.takeApart!.plan);
  assert.match(richText, /puts back changelog-check and release-api under their own names, each with its own switch\./);
  assert.match(richText, /release-helper’s 2 hooks, 1 command, 1 LSP server and 1 output style stop\./);
  assert.match(richText, /release-api may need signing in again\./);
  assert.match(richText, /local-tool and legacy-only can’t be put back alone, and stop too\./);
  assert.match(richText, /Your own release-reviewer stays as it is\./);
  assert.match(richText, /changelog-check refers to \$\{CLAUDE_PLUGIN_ROOT\} and may stop working\./);
  assert.equal(richText.includes('saved options there are deleted for good'), false);
  assert.match(richText, /Undo puts release-helper back whole as 0\.5\.0 \(this 0\.4\.1 can’t be brought back\), without its saved options\.$/);

  // Two placed MCP servers -> plural grammar; edited copy (`differs`) + unknown saved options; comparing state.
  const twoMcpCtrl = lineControl({
    ...releaseFacts,
    detail: {
      ...releaseDetail,
      offeredItems: [
        { kind: 'skill', path: 'skills/release-notes', key: 'release-notes', name: 'release-notes' },
        { kind: 'mcp', path: 'mcp/api-a', key: 'api-a', name: 'api-a' },
        { kind: 'mcp', path: 'mcp/api-b', key: 'api-b', name: 'api-b' },
      ],
      installed: {
        'claude-cli': {
          ...releaseDetail.installed!['claude-cli']!,
          mcpServers: [{ name: 'api-a', runs: 'npx', entry: '{}' }, { name: 'api-b', runs: 'npx', entry: '{}' }],
        },
      },
    },
    uninstall: { cannot: undefined, app: undefined, version: '1.0.0', offered: '1.0.0', copy: 'differs' as const, ownSettings: 'unknown' as const },
  } as unknown as LineFacts) as typeof ctrl;
  const twoMcpText = takeApartAsk('release-helper', 'release-notes', twoMcpCtrl.takeApart!.plan);
  assert.match(twoMcpText, /api-a and api-b may need signing in again\./);
  assert.match(twoMcpText, /Claude Code’s record of its plugins couldn’t be read, so it isn’t known whether release-helper’s saved options will be deleted\./);
  assert.match(twoMcpText, /Undo puts release-helper back whole from the marketplace \(edits to this copy are lost\)\.$/);

  const comparingCtrl = lineControl({
    ...releaseFacts,
    uninstall: { cannot: undefined, app: undefined, version: '1.0.0', offered: '1.0.0', copy: 'comparing' as const, ownSettings: false as const },
  } as unknown as LineFacts) as typeof ctrl;
  assert.equal(takeApartAsk('release-helper', 'release-notes', comparingCtrl.takeApart!.plan), 'Comparing Claude Code’s copy…');

  // Unread installed hooks sentence names the plugin explicitly.
  const unreadHooksCtrl = lineControl({
    ...releaseFacts,
    detail: {
      ...releaseDetail,
      installed: { 'claude-cli': { ...releaseDetail.installed!['claude-cli']!, hooks: [], hooksUnread: ['hooks/hooks.json'] } },
    },
  } as unknown as LineFacts) as typeof ctrl;
  assert.match(
    takeApartAsk('release-helper', 'release-notes', unreadHooksCtrl.takeApart!.plan),
    /release-helper’s hooks couldn’t be read, so any hooks it has stop too\./,
  );
});

test('Take-apart counts losses strictly from the installed copy, respects per-part Off switches, uses clear non-dangling wording and one Undo sentence', () => {
  const hook = (event: string) => ({ declaredIn: 'hooks/hooks.json', event, at: 0 });
  const named = (name: string, path: string, text = `---\nname: ${name}\n---\nBody\n`) => ({ name, description: '', text, path });
  const install: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'deploy-suite', marketName: 'team', version: '1.0.0', listed: true, source: '/m/team',
    items: [
      { kind: 'skill', name: 'deploy-check', description: '', path: 'skills/deploy-check', keyName: 'deploy-check' },
      { kind: 'skill', name: 'smoke-test', description: '', path: 'skills/smoke-test', keyName: 'smoke-test' },
      { kind: 'mcp', name: 'deploy-api', description: '' },
      { kind: 'agent', name: 'releaser', description: '' },
    ],
    hooks: [hook('PreToolUse')],
  };
  const baseDetail: PluginDetail = {
    offered: true,
    skills: [named('deploy-check', 'skills/deploy-check'), named('smoke-test', 'skills/smoke-test'), named('extra-offered', 'skills/extra-offered')],
    commands: [],
    agents: [named('releaser', 'agents/releaser.md')],
    instructions: [],
    onlyInstructions: false,
    hooks: [hook('PreToolUse')],
    hooksByTool: { 'claude-cli': [hook('PreToolUse')] },
    mcpServers: [{ name: 'deploy-api', runs: 'npx', entry: '{}' }],
    mcpUsesPluginRoot: true,
    lspServers: [],
    outputStyles: [named('offered-only-style', 'output-styles/offered-only-style.md')],
    bin: false,
    version: '2.0.0',
    offeredItems: [
      { kind: 'skill', path: 'skills/deploy-check', key: 'deploy-check', name: 'deploy-check' },
      { kind: 'skill', path: 'skills/smoke-test', key: 'smoke-test', name: 'smoke-test' },
      { kind: 'skill', path: 'skills/extra-offered', key: 'extra-offered', name: 'extra-offered' },
      { kind: 'mcp', path: 'mcp/deploy-api', key: 'deploy-api', name: 'deploy-api' },
      { kind: 'mcp', path: 'mcp/future-local', key: 'future-local', name: 'future-local', leftOut: true },
      { kind: 'agent', path: 'agents/releaser.md', key: 'releaser', name: 'releaser' },
    ],
    installed: {
      'claude-cli': {
        skills: [named('deploy-check', 'skills/deploy-check'), named('smoke-test', 'skills/smoke-test')],
        commands: [],
        agents: [named('releaser', 'agents/releaser.md')],
        instructions: [],
        hooks: [hook('PreToolUse')],
        mcpServers: [{ name: 'deploy-api', runs: 'npx', entry: '{}' }],
        lspServers: [],
        version: '1.0.0',
        ownSettings: true,
      },
    },
  };
  const facts: LineFacts = {
    tool: 'claude-cli', kind: 'skill', plugin: 'deploy-suite', marketName: 'team',
    through: { kind: 'skill', name: 'deploy-check', tool: 'claude-cli', install },
    box: { ticked: true }, item: { name: 'deploy-check', key: 'deploy-check' },
    uninstallOffered: true, offeredItems: baseDetail.offeredItems, detail: baseDetail,
    uninstall: { cannot: undefined, app: undefined, version: '1.0.0', offered: '2.0.0', copy: 'same', ownSettings: true },
  };

  // 1. Offered-only unplaceable MCP server (future-local) and offered-only output style MUST NOT be reported as stopping.
  const ctrl = lineControl(facts);
  assert.ok(ctrl.takeApart);
  const ask = takeApartAsk('deploy-suite', 'deploy-check', ctrl.takeApart.plan);
  assert.equal(ask.includes('future-local'), false, 'offered-only unplaceable server never says it stops');
  assert.equal(ask.includes('output style'), false, 'offered-only output style never counts as stopped when installed has none');
  // 2. Newly offered sibling distinguished from installed ones being put back; no duplicate bare/own name phrasing.
  assert.match(ask, /adds extra-offered from the marketplace/);
  assert.equal(ask.includes('under their bare names'), false, 'uses one own-name phrase');
  assert.match(ask, /deploy-api may need signing in again\./);
  assert.equal(ask.includes('comes back under its own name'), false, 'no repeated own-name clause for MCP');
  // 3. No dangling "Its " and exactly one Undo sentence carrying permanent loss + version diff.
  assert.equal(/\bIts /.test(ask), false, `no dangling "Its " in confirmation: ${ask}`);
  assert.match(ask, /deploy-suite’s 1 hook stops\./);
  assert.equal(ask.includes('saved options there are deleted for good'), false);
  assert.equal((ask.match(/\bUndo\b/g) ?? []).length, 1, `exactly one Undo sentence: ${ask}`);
  assert.match(ask, /without its saved options\./);

  // 4. Individually Off MCP server & agent skipped from placed/mcpPlaced, and all-Off refuses take-apart.
  const offCtrl = lineControl({
    ...facts,
    through: { ...facts.through!, install: { ...install, serversOff: ['deploy-api'], agentsOff: ['releaser'] } },
  });
  assert.ok(offCtrl.takeApart);
  assert.deepEqual(offCtrl.takeApart.plan.placed.map(p => p.key), ['smoke-test', 'extra-offered']);
  assert.deepEqual(offCtrl.takeApart.plan.mcpPlaced, []);
  const allOff = lineControl({
    ...facts,
    detail: {
      ...baseDetail,
      offeredItems: baseDetail.offeredItems!.filter(p => p.key !== 'smoke-test' && p.key !== 'extra-offered'),
    },
    through: { ...facts.through!, install: { ...install, serversOff: ['deploy-api'], agentsOff: ['releaser'] } },
  });
  assert.equal(allOff.takeApart, undefined, 'when every remaining sibling is individually Off, take-apart is not offered');

  // 5. Help card phrasing (libraryrow.ts).
  const card = pluginToolsCard('deploy-suite', { item: 'deploy-check', kind: 'skill', noPlugins: [], takeApart: true }).join('\n');
  assert.match(card, /puts the parts Claude Code can load separately back with their own switches\./);
});

test('Take-apart combines saved-options warning into the single Undo sentence without repeating it', () => {
  const hook = (event: string) => ({ declaredIn: 'hooks/hooks.json', event, at: 0 });
  const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
  const install: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'deploy-suite', marketName: 'team', version: '1.0.0', listed: true, source: '/m/team',
    items: [
      { kind: 'skill', name: 'deploy-check', description: '', path: 'skills/deploy-check', keyName: 'deploy-check' },
      { kind: 'skill', name: 'smoke-test', description: '', path: 'skills/smoke-test', keyName: 'smoke-test' },
    ],
    hooks: [hook('PreToolUse')],
  };
  const detail: PluginDetail = {
    offered: true,
    skills: [named('deploy-check', 'skills/deploy-check'), named('smoke-test', 'skills/smoke-test')],
    commands: [], agents: [], instructions: [], onlyInstructions: false,
    hooks: [hook('PreToolUse')], hooksByTool: { 'claude-cli': [hook('PreToolUse')] },
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0',
    offeredItems: [
      { kind: 'skill', path: 'skills/deploy-check', key: 'deploy-check', name: 'deploy-check' },
      { kind: 'skill', path: 'skills/smoke-test', key: 'smoke-test', name: 'smoke-test' },
    ],
    installed: {
      'claude-cli': {
        skills: [named('deploy-check', 'skills/deploy-check'), named('smoke-test', 'skills/smoke-test')],
        commands: [], agents: [], instructions: [], hooks: [hook('PreToolUse')], mcpServers: [], lspServers: [], version: '1.0.0', ownSettings: true,
      },
    },
  };
  const ctrl = lineControl({
    tool: 'claude-cli', kind: 'skill', plugin: 'deploy-suite', marketName: 'team',
    through: { kind: 'skill', name: 'deploy-check', tool: 'claude-cli', install },
    box: { ticked: true }, item: { name: 'deploy-check', key: 'deploy-check' },
    uninstallOffered: true, offeredItems: detail.offeredItems, detail,
    uninstall: { cannot: undefined, app: undefined, version: '1.0.0', offered: '1.0.0', copy: 'same', ownSettings: true },
  });
  assert.ok(ctrl.takeApart);
  const ask = takeApartAsk('deploy-suite', 'deploy-check', ctrl.takeApart.plan);
  assert.match(ask, /Undo puts deploy-suite back whole, without its saved options\./);
  assert.equal(ask.includes('saved options there are deleted for good'), false, `redundant saved-options sentence must be dropped: ${ask}`);
  assert.equal((ask.match(/saved options/g) ?? []).length, 1, `saved options mentioned once: ${ask}`);
});

test('W23 Last List item 2: takeApartPlan and prepareTakeApart share target-eligibility and sibling-projection gates', () => {
  const named = (name: string, path: string) => ({ name, description: '', text: `---\nname: ${name}\n---\nBody\n`, path });
  const install: InstalledPlugin = {
    tool: 'claude-cli', plugin: 'pair-kit', marketName: 'team', version: '1.0.0', listed: true, source: '/m/team',
    items: [
      { kind: 'skill', name: 'keep-a', description: '', path: 'skills/keep-a', keyName: 'keep-a' },
      { kind: 'skill', name: 'keep-b', description: '', path: 'skills/keep-b', keyName: 'keep-b' },
      { kind: 'skill', name: 'dup-s', description: '', path: 'skills/dup-s', keyName: 'dup-s' },
      { kind: 'skill', name: 'unreadable-s', description: '', path: 'skills/unreadable-s', keyName: 'unreadable-s' },
      { kind: 'skill', name: 'left-s', description: '', path: 'skills/left-s', keyName: 'left-s' },
      { kind: 'skill', name: 'cant-s', description: '', path: 'skills/cant-s', keyName: 'cant-s' },
    ],
  };
  const offeredItems: OfferedPart[] = [
    { kind: 'skill', path: 'skills/keep-a', key: 'keep-a', name: 'keep-a' },
    { kind: 'skill', path: 'skills/keep-b', key: 'keep-b', name: 'keep-b' },
    { kind: 'skill', path: 'skills/dup-s', key: 'dup-s', name: 'dup-s' },
    { kind: 'skill', path: 'skills/dup-s-2', key: 'dup-s', name: 'dup-s' },
    { kind: 'skill', path: 'skills/unreadable-s', key: 'unreadable-s', name: 'unreadable-s', unreadable: 'unreadable' },
    { kind: 'skill', path: 'skills/left-s', key: 'left-s', name: 'left-s', leftOut: true },
    { kind: 'skill', path: 'skills/cant-s', key: 'cant-s', name: 'cant-s', cannot: { 'claude-cli': 'unsupported' } },
    { kind: 'skill', path: 'skills/offered-only', key: 'offered-only', name: 'offered-only' },
  ];
  const detail: PluginDetail = {
    offered: true,
    skills: offeredItems.map(p => named(p.name, p.path)),
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, version: '1.0.0',
    offeredItems,
    installed: {
      'claude-cli': {
        skills: install.items.map(i => named(i.name, i.path!)),
        commands: [], agents: [], instructions: [], hooks: [], mcpServers: [], lspServers: [], version: '1.0.0',
      },
    },
  };
  const baseFacts: Omit<LineFacts, 'through' | 'item'> = {
    tool: 'claude-cli', kind: 'skill', plugin: 'pair-kit', marketName: 'team',
    box: { ticked: true }, uninstallOffered: true, detail, offeredItems,
    yours: [{ kind: 'skill', name: 'keep-b' }],
  };
  const prepared = prepareTakeApart(install, baseFacts);
  assert.ok(prepared);
  const eligible = new Set(['keep-a', 'keep-b']);
  for (const key of ['keep-a', 'keep-b', 'dup-s', 'unreadable-s', 'left-s', 'cant-s', 'offered-only']) {
    const at = { kind: 'skill' as const, name: key, tool: 'claude-cli' as const, install };
    const full = takeApartPlan(at, { ...baseFacts, through: at, item: { key, name: key } });
    const fast = prepared(at, { key, name: key }, false, false);
    assert.equal(Boolean(full), eligible.has(key), `takeApartPlan eligibility for ${key}`);
    assert.deepEqual(
      fast ? { placed: fast.placed.map(p => p.key), newlyOffered: fast.newlyOffered.map(p => p.key) } : undefined,
      full ? { placed: full.placed.map(p => p.key), newlyOffered: full.newlyOffered.map(p => p.key) } : undefined,
      `prepareTakeApart matches takeApartPlan for target ${key} (including yours projection without inspectSibling)`,
    );
  }
  // keep-b is personal (yours), so keep-a excludes keep-b and marks offered-only as newly offered.
  const keepA = prepared({ kind: 'skill', name: 'keep-a', tool: 'claude-cli', install }, { key: 'keep-a', name: 'keep-a' }, false, false);
  assert.equal(keepA?.placed.some(p => p.key === 'keep-b'), false, 'personal keep-b is excluded from placed');
  assert.deepEqual(keepA?.newlyOffered.map(p => p.key), ['offered-only']);
});
