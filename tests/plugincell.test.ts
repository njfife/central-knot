import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { anotherWayWord, cellLook, findInstalledPlugin, gridHelpCard, rowReasons, type CellInput, type DrawnBox, type LinkedCellData } from '../src/plugincell.ts';
import { switchDrawn, toolSwitch } from '../src/libraryrow.ts';
import type { FilePart } from '../src/pluginfiles.ts';
import { readPluginItems } from '../src/pluginitems.ts';
import { setPart, type PluginContext } from '../src/plugins.ts';
import { INLINE_SKILLS_CONFIG, offByBareName, PREVIEW_ONLY, UNSAFE_SKILL_NAME } from '../src/pluginstatus.ts';
import { cantSwitch } from '../src/pluginswitch.ts';
import type { ItemRow } from '../src/itemrow.ts';
import type { LibraryItem } from '../src/library.ts';
import type { HarnessId, InstalledPlugin, MarketplaceView, PluginDetail, PluginItemLine, PluginView, PluginsView } from '../src/types.ts';

const ALL_TOOLS: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
const PLUGIN: PluginView = { name: 'rel', version: '1.0.0', description: 'Release.', folder: 'plugins/rel' };
const SKILL_PART: FilePart = { key: 'skills/notes', name: 'notes', description: '', copies: [{ who: 'Marketplace', text: '# Notes', marketplace: true }] };
const AGENT_PART: FilePart = { key: 'agents/rev.md', name: 'rev', description: '', copies: [{ who: 'Marketplace', text: '# Rev', marketplace: true }] };
const MCP_PART: FilePart = { key: 'mcp/tracker', name: 'tracker', description: '', copies: [{ who: 'Marketplace', text: '{}', marketplace: true }] };

const ACT_BOX: DrawnBox = { canAct: true };
const OFF_BOX: DrawnBox = { canAct: true };

function baseEntry(overrides: Partial<MarketplaceView> = {}): MarketplaceView {
  return {
    source: '/markets/team', origins: ['central-knot'], name: 'team', kind: 'folder', sourceLabel: 'Folder: team',
    plugins: [PLUGIN],
    states: { rel: {} },
    switches: {
      rel: {
        entry: { on: true, except: [] },
        tools: Object.fromEntries(ALL_TOOLS.map(t => [t, { has: 'whole', route: 'whole' }])) as NonNullable<MarketplaceView['switches']>['rel']['tools'],
      },
    },
    ...overrides,
  };
}

function baseView(entry: MarketplaceView, overrides: Partial<PluginsView> = {}): PluginsView {
  return {
    home: '/tmp/h', canWrite: true, tools: ALL_TOOLS, marketplaces: [entry],
    clis: { 'claude-cli': true, 'copilot-cli': true, 'codex-cli': true },
    ...overrides,
  };
}

function baseInstall(tool: HarnessId, overrides: Partial<InstalledPlugin> = {}): InstalledPlugin {
  return {
    tool, plugin: 'rel', marketName: 'team', listed: true,
    items: [
      { kind: 'skill', name: 'notes', path: 'skills/notes', description: '' },
      { kind: 'agent', name: 'rev', keyName: 'rev', description: '' },
      { kind: 'mcp', name: 'tracker', description: '' },
    ],
    ...overrides,
  };
}

function makeInput(overrides: Partial<CellInput> & { pluginItems?: InstalledPlugin[]; pluginRecordsUnread?: HarnessId[] } = {}): CellInput {
  const { pluginItems, pluginRecordsUnread, ...rest } = overrides;
  const entry = rest.entry ?? baseEntry();
  const view = rest.view ?? baseView(entry);
  const emptyKind = { items: [], library: {}, unread: [] };
  return {
    mode: 'unified', kind: 'skill', tool: 'copilot-cli', view, entry, plugin: PLUGIN, marketIndex: 0,
    part: SKILL_PART, drawnBox: ACT_BOX, cantChange: false,
    home: rest.home ?? { pluginItems, pluginRecordsUnread, skills: emptyKind, agents: emptyKind, mcp: emptyKind },
    ...rest,
  };
}

const baseLibItem = (overrides: Partial<LibraryItem> = {}): LibraryItem => ({
  key: 'notes', name: 'notes', on: true, hash: 'h1', except: [], applied: { 'pi-cli': 'h1' }, own: {},
  versions: [{ hash: 'h1', at: '2026-01-01T00:00:00Z', from: { how: 'source', link: 'plugin:rel@team' } }],
  source: 'plugin:rel@team',
  ...overrides,
});

const baseRow = (overrides: Partial<ItemRow> = {}): ItemRow => ({
  kind: 'skills', key: 'notes', name: 'notes', description: '', copies: { 'pi-cli': 'h1' }, on: true, except: [],
  hashes: { 'pi-cli': 'h1' }, cannot: {}, fromSource: { link: 'plugin:rel@team' },
  ...overrides,
});

const baseLine = (overrides: Partial<PluginItemLine> = {}): PluginItemLine => ({
  kind: 'skill', key: 'notes', name: 'notes', state: 'linked', on: true,
  ...overrides,
});

test('findInstalledPlugin matches normal installs and resolves Anthropic Directory bound ids', () => {
  const installs: InstalledPlugin[] = [
    baseInstall('claude-cli', { plugin: 'bound-alias', marketName: 'anthropic-plugin-directory' }),
    baseInstall('copilot-cli'),
  ];
  assert.equal(findInstalledPlugin(installs, 'claude-cli', 'rel', 'team', 'bound-alias@anthropic-plugin-directory')?.plugin, 'bound-alias');
  assert.equal(findInstalledPlugin(installs, 'claude-cli', 'rel', 'team', 'malformed'), undefined);
  assert.equal(findInstalledPlugin(installs, 'copilot-cli', 'rel', 'team')?.plugin, 'rel');
  assert.equal(findInstalledPlugin(undefined, 'copilot-cli', 'rel', 'team'), undefined);
});

test('cellLook covers installed native skill, agent, and MCP states with positive evidence', () => {
  // Installed Copilot skill, present & enabled switch (also proves bypass of missing entry.switches and ownSettings: 'unknown').
  const entry1 = baseEntry({
    switches: undefined,
    states: { rel: { 'copilot-cli': { state: 'installed', path: '/tmp/g', skills: ['notes'], ownSettings: 'unknown' } } },
  });
  const r1 = cellLook(makeInput({ entry: entry1, tool: 'copilot-cli', pluginItems: [baseInstall('copilot-cli')] }));
  assert.equal(r1.look, 'switch');
  assert.equal(r1.act, 'skill');
  assert.equal(r1.state, 'on');
  assert.equal(r1.id, 'pskill-0-rel-notes-copilot-cli');
  assert.equal(r1.disabled, undefined);

  // Transient disable gives actual reason (`acting` vs `PREVIEW_ONLY`, never Preview only for acting).
  const r2Act = cellLook(makeInput({ entry: entry1, tool: 'copilot-cli', pluginItems: [baseInstall('copilot-cli')], acting: 'Waits until the switches clicked are done.' }));
  assert.equal(r2Act.look, 'switch');
  assert.equal(r2Act.disabled, 'Waits until the switches clicked are done.');
  assert.match(r2Act.label, /Waits until the switches clicked are done\./);
  assert.doesNotMatch(r2Act.label, /Preview only/);
  const r2Prev = cellLook(makeInput({ entry: entry1, view: baseView(entry1, { canWrite: false, reason: PREVIEW_ONLY }), tool: 'copilot-cli', pluginItems: [baseInstall('copilot-cli')] }));
  assert.equal(r2Prev.look, 'switch');
  assert.equal(r2Prev.disabled, PREVIEW_ONLY);
  assert.equal(r2Prev.rowReason, PREVIEW_ONLY);

  // Structurally blocked installed skill (On -> On beside the plugin mark; Off -> dash cannot).
  const entryBlocked = baseEntry({
    states: {
      rel: {
        'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['notes'], switchesHeld: INLINE_SKILLS_CONFIG },
        'copilot-cli': { state: 'installed', path: '/tmp/g', skills: ['notes'], skillsOff: [{ skill: 'notes', held: offByBareName('notes') }] },
      },
    },
  });
  const r3 = cellLook(makeInput({ entry: entryBlocked, tool: 'codex-cli', pluginItems: [baseInstall('codex-cli')] }));
  assert.equal(r3.look, 'quiet');
  assert.deepEqual([r3.dataCell, r3.text], ['with-plugin', 'On']);
  assert.match(r3.hover, /config\.toml/);
  const r4 = cellLook(makeInput({ entry: entryBlocked, tool: 'copilot-cli', pluginItems: [baseInstall('copilot-cli', { skillsOff: ['notes'] })] }));
  assert.equal(r4.look, 'dash');
  assert.equal(r4.dataCell, 'cannot');
  assert.equal(r4.hover, offByBareName('notes'));

  // Unsafe skill name on Copilot (On -> On) & missing CLI (Off -> dash cannot).
  const unsafePart: FilePart = { key: 'skills/bad', name: 'bad name!', description: '', copies: [{ who: 'Marketplace', text: '', marketplace: true }] };
  const entryUnsafe = baseEntry({ states: { rel: { 'copilot-cli': { state: 'installed', path: '/tmp/g', skills: ['bad name!'] } } } });
  const r3Unsafe = cellLook(makeInput({ entry: entryUnsafe, tool: 'copilot-cli', part: unsafePart, pluginItems: [baseInstall('copilot-cli', { items: [{ kind: 'skill', name: 'bad name!', path: 'skills/bad', description: '' }] })] }));
  assert.equal(r3Unsafe.look, 'quiet');
  assert.match(r3Unsafe.hover, new RegExp(UNSAFE_SKILL_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // Unreadable vs missing installed copy -> distinct hover wording, never active.
  const entryInst = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' }, 'copilot-cli': { state: 'installed', path: '/tmp/g', skills: ['notes'] } } } });
  const r5Missing = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('claude-cli', { problem: 'Missing', problemKind: 'missing', items: [] })] }));
  assert.equal(r5Missing.look, 'dash');
  assert.equal(r5Missing.dataCell, 'not-known');
  assert.match(r5Missing.hover, /installed files are missing/);
  const r5Unread = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('claude-cli', { problem: 'Unreadable', problemKind: 'unreadable', items: [] })] }));
  assert.equal(r5Unread.look, 'dash');
  assert.equal(r5Unread.dataCell, 'not-known');
  assert.match(r5Unread.hover, /copy can’t be read/);
  // Unobserved install (no pluginItems, no detail.installed, no st.skills) -> dash not-known.
  const r5Unobs = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [] }));
  assert.equal(r5Unobs.look, 'dash');
  assert.equal(r5Unobs.dataCell, 'not-known');

  // Absent from installed copy (skill, agent, MCP) -> dash not-in-copy.
  const emptyInstall = baseInstall('claude-cli', { items: [] });
  const r6Skill = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [emptyInstall] }));
  const r6Agent = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [emptyInstall] }));
  const r6Mcp = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [emptyInstall] }));
  assert.equal(r6Skill.look, 'dash');
  assert.equal(r6Agent.look, 'dash');
  assert.equal(r6Mcp.look, 'dash');
  assert.deepEqual([r6Skill.dataCell, r6Agent.dataCell, r6Mcp.dataCell], ['not-in-copy', 'not-in-copy', 'not-in-copy']);
  assert.equal(r6Skill.hover, 'The copy Claude Code has installed has no skill named “notes”.');
  assert.equal(r6Agent.hover, 'The copy Claude Code has installed has no agent named “rev”.');
  assert.equal(r6Mcp.hover, 'The copy Claude Code has installed has no MCP server named “tracker”.');

  // Claude skill / Copilot agent active -> On + no single switch + drawnBox advice ONLY when drawnBox.canAct.
  const r7Act = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')], drawnBox: ACT_BOX }));
  assert.equal(r7Act.look, 'quiet');
  assert.equal(r7Act.text, 'On');
  assert.match(r7Act.hover, /No switch for a single skill here; its box above turns rel off\./);
  const r7Working = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')], drawnBox: { canAct: false, reason: 'Running that tool’s own command…' } }));
  assert.equal(r7Working.look, 'quiet');
  assert.match(r7Working.hover, /Running that tool’s own command…/);
  assert.doesNotMatch(r7Working.hover, /turns rel off/);

  // Claude agent & MCP active/off and Copilot MCP off -> live part switches (on/off).
  const r8Mcp = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('claude-cli')] }));
  assert.equal(r8Mcp.look, 'switch');
  assert.equal(r8Mcp.act, 'part');
  assert.equal(r8Mcp.state, 'on');
  const r9AgentOff = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('claude-cli', { agentsOff: ['rev'] })] }));
  assert.equal(r9AgentOff.look, 'switch');
  assert.equal(r9AgentOff.act, 'part');
  assert.equal(r9AgentOff.state, 'off');
  const r9McpOff = cellLook(makeInput({ entry: entryInst, tool: 'copilot-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('copilot-cli', { serversOff: ['tracker'] })] }));
  assert.equal(r9McpOff.look, 'switch');
  assert.equal(r9McpOff.act, 'part');
  assert.equal(r9McpOff.state, 'off');

  // Partial read (`unread`) names only the unread kind (never claiming absence or whole copy unreadable).
  const rPartialMcp = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('claude-cli', { items: [], unread: ['mcp'] })] }));
  assert.equal(rPartialMcp.look, 'dash');
  assert.equal(rPartialMcp.dataCell, 'not-known');
  assert.equal(rPartialMcp.hover, 'Claude Code’s installed copy of rel: its MCP servers can’t be read.');

  // Codex agent while installed (On and Off) -> dash ignored.
  const entryCodex = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', off: true } } } });
  const r10 = cellLook(makeInput({ entry: entryCodex, tool: 'codex-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('codex-cli', { off: true })] }));
  assert.equal(r10.look, 'dash');
  assert.equal(r10.dataCell, 'ignored');
  assert.match(r10.hover, /\(turned off there now\)/);

  // Installed & Off -> quiet Off, boxTail respects drawnBox.canAct; conflicting st.off vs !install.off -> not-known.
  const entryOff = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c', off: true } } } });
  const r11 = cellLook(makeInput({ entry: entryOff, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli', { off: true })], drawnBox: OFF_BOX }));
  assert.equal(r11.look, 'quiet');
  assert.equal(r11.dataCell, 'plugin-off');
  assert.equal(r11.text, 'Off');
  assert.equal(r11.hover, 'rel is off in Claude Code. Its box above turns the plugin on.');
  const r11Conflict = cellLook(makeInput({ entry: entryOff, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli', { off: undefined })], drawnBox: OFF_BOX }));
  assert.equal(r11Conflict.look, 'dash');
  assert.equal(r11Conflict.dataCell, 'not-known');

  // Held, not-known, and omitted raw state (never Not installed).
  const entryHeld = baseEntry({ states: { rel: { 'claude-cli': { state: 'held', reason: 'Another marketplace.' }, 'copilot-cli': { state: 'not-known', reason: 'Files missing.' } } } });
  const r12 = cellLook(makeInput({ entry: entryHeld, tool: 'claude-cli', kind: 'mcp', part: MCP_PART }));
  assert.equal(r12.look, 'dash');
  assert.deepEqual([r12.dataCell, r12.hover], ['held', 'Another marketplace.']);
  const r13 = cellLook(makeInput({ entry: entryHeld, tool: 'copilot-cli', kind: 'mcp', part: MCP_PART }));
  assert.equal(r13.look, 'dash');
  assert.deepEqual([r13.dataCell, r13.hover], ['not-known', 'Files missing.']);
  const r13Omitted = cellLook(makeInput({ entry: entryHeld, tool: 'codex-cli', kind: 'mcp', part: MCP_PART }));
  assert.equal(r13Omitted.look, 'dash');
  assert.equal(r13Omitted.dataCell, 'not-known');

  // Confirmed not-installed MCP -> dash not-installed with boxTail.
  const entryAbsent = baseEntry({ states: { rel: { 'claude-cli': { state: 'not-installed' } } } });
  const r14 = cellLook(makeInput({ entry: entryAbsent, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, drawnBox: OFF_BOX }));
  assert.equal(r14.look, 'dash');
  assert.equal(r14.dataCell, 'not-installed');
  assert.equal(r14.hover, 'Not installed in Claude Code. Its box above installs rel.');
});

test('cellLook handles moved and renamed skills, unreadable offers, conflicting detail/install reads, and linked, placement, and another-way states', () => {
  // Moved skill (path changed between versions, unique same-name match in installed copy) keeps live switch.
  const movedPart: FilePart = { key: 'skills/moved', name: 'moved', description: '', copies: [{ who: 'Marketplace', text: '', marketplace: true }] };
  const entryMoved = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['moved'] } } } });
  const movedInst = baseInstall('codex-cli', { items: [{ kind: 'skill', name: 'moved', path: 'skills/previous-location', description: '' }] });
  const rMoved = cellLook(makeInput({ entry: entryMoved, tool: 'codex-cli', part: movedPart, pluginItems: [movedInst] }));
  assert.equal(rMoved.look, 'switch');
  assert.equal(rMoved.id, 'pskill-0-rel-moved-codex-cli');

  // Renamed skill at matching path: active -> static On; off -> dash switched-off; never a switch!
  const pdfPart: FilePart = { key: 'skills/pdf', name: 'pdf-reader', description: '', copies: [{ who: 'Marketplace', text: '', marketplace: true }] };
  const entryRenOn = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['pdf-tool'] } } } });
  const renInstOn = baseInstall('codex-cli', { items: [{ kind: 'skill', name: 'pdf-tool', path: 'skills/pdf', description: '' }] });
  const rRenOn = cellLook(makeInput({ entry: entryRenOn, tool: 'codex-cli', part: pdfPart, pluginItems: [renInstOn] }));
  assert.equal(rRenOn.look, 'quiet');
  assert.match(rRenOn.hover, /\(as “pdf-tool”\)/);

  const entryRenOff = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['pdf-tool'], skillsOff: [{ skill: 'pdf-tool' }] } } } });
  const renInstOff = baseInstall('codex-cli', { items: [{ kind: 'skill', name: 'pdf-tool', path: 'skills/pdf', description: '' }], skillsOff: ['pdf-tool'] });
  const rRenOff = cellLook(makeInput({ entry: entryRenOff, tool: 'codex-cli', part: pdfPart, pluginItems: [renInstOff] }));
  assert.equal(rRenOff.look, 'dash');
  assert.equal(rRenOff.dataCell, 'switched-off');
  assert.match(rRenOff.hover, /installed as “pdf-tool”/);

  // Conflicting detailCopy vs install -> dash not-known.
  const detailConflict: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: { 'codex-cli': { skills: [{ name: 'notes', description: '', text: '', path: 'skills/notes' }], commands: [], agents: [], instructions: [] } },
  };
  const rConf = cellLook(makeInput({
    entry: baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['notes'] } } } }),
    tool: 'codex-cli', detail: detailConflict, pluginItems: [baseInstall('codex-cli', { items: [] })],
  }));
  assert.equal(rConf.look, 'dash');
  assert.equal(rConf.dataCell, 'not-known');

  // Linked switch (with alert drift and with disabled reason).
  const linkedSw: LinkedCellData = {
    row: baseRow(), item: baseLibItem(), cell: 'switch',
    drawn: { at: 'switch', out: false, is: 'gets-it' }, alert: 'Waits for sync.', copyWord: 'folder', clashEligible: false,
  };
  const r15 = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: linkedSw }));
  assert.equal(r15.look, 'switch');
  assert.equal(r15.act, 'linked');
  assert.equal(r15.state, 'on');
  assert.equal(r15.alert, 'Waits for sync.');
  assert.equal(r15.rowReason, undefined);

  // Globally-Off owned standalone native switch (enabled & disabled with busyReason).
  const aloneData: LinkedCellData = {
    row: baseRow({ on: false }), item: baseLibItem({ on: false }), cell: 'switch', copyWord: 'folder', clashEligible: false,
  };
  const r16 = cellLook(makeInput({ entry: baseEntry({ states: { rel: { 'claude-cli': { state: 'not-installed' } } } }), tool: 'claude-cli', line: baseLine({ on: false }), linked: aloneData, busyReason: 'Waiting for another plugin change…' }));
  assert.equal(r16.look, 'switch');
  assert.equal(r16.act, 'alone-off');
  assert.equal(r16.disabled, 'Waiting for another plugin change…');
  assert.equal(r16.rowReason, 'Waiting for another plugin change…');

  // Put-only placement (fresh wording + stale detail disable + unreadable offer reason preserved).
  const offer: NonNullable<CellInput['offer']> = {
    offered: { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' },
    isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true,
  };
  const r17 = cellLook(makeInput({ tool: 'pi-cli', offer }));
  assert.equal(r17.look, 'switch');
  assert.equal(r17.act, 'put-only');
  assert.match(r17.label, /Click to put only notes in Pi, following rel; Undo takes it out again\./);
  const r17Stale = cellLook(makeInput({ tool: 'pi-cli', offer: { ...offer, currentDetail: false } }));
  assert.equal(r17Stale.look, 'switch');
  assert.equal(r17Stale.disabled, 'Reading…');
  const r17Unread = cellLook(makeInput({ tool: 'pi-cli', offer: { ...offer, uniqueOffer: false, offered: { ...offer.offered!, unreadable: 'SKILL.md is too large' } } }));
  assert.equal(r17Unread.look, 'dash');
  assert.equal(r17Unread.hover, 'Pi can’t take notes: SKILL.md is too large.');

  // Clash-eligible own-copy vs non-clash own-copy (both draw quiet Yours).
  const clashLinked: LinkedCellData = {
    row: baseRow(), item: baseLibItem(), cell: 'own-copy', drawn: { at: 'own-copy', out: true, is: 'own-copy' }, copyWord: 'folder', clashEligible: true,
  };
  const r18 = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: clashLinked }));
  assert.equal(r18.look, 'quiet');
  assert.deepEqual([r18.text, r18.dataCell], ['Yours', 'own-copy']);
  assert.deepEqual(r18.clash, { disabled: false });
  assert.match(r18.hover, /The button on this row replaces it with the plugin’s\./);
  const r18Dis = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: clashLinked, cantChange: PREVIEW_ONLY }));
  assert.equal(r18Dis.look, 'quiet');
  assert.deepEqual(r18Dis.clash, { disabled: PREVIEW_ONLY });
  assert.doesNotMatch(r18Dis.hover, /The button on this row replaces it/);
  const r19 = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: { ...clashLinked, clashEligible: false } }));
  assert.equal(r19.look, 'quiet');
  assert.equal(r19.text, 'Yours');
  assert.equal(r19.clash, undefined);

  // anotherWay observed load vs off-plugin hold vs switched-off vs whole-plugin hold.
  const viaRow = baseRow({ readsFrom: { 'opencode-cli': 'claude-cli' }, anotherWay: { 'opencode-cli': 'OpenCode reads Claude Code’s copy.' } });
  const r20Via = cellLook(makeInput({ tool: 'opencode-cli', line: baseLine(), linked: { ...linkedSw, row: viaRow, cell: 'another-way' } }));
  assert.deepEqual([r20Via.look, r20Via.look === 'quiet' ? r20Via.text : ''], ['quiet', 'Via Claude']);
  assert.equal(anotherWayWord(viaRow, 'opencode-cli', false), 'Via Claude Code');
  const offHoldRow = baseRow({ anotherWay: { 'pi-cli': 'Pi has it with the plugin other, turned off there, so no separate copy is placed there.' }, plugin: { 'pi-cli': { plugin: 'other', marketplace: 'team', off: true } } });
  const r20OffHold = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: { ...linkedSw, row: offHoldRow, cell: 'another-way' } }));
  assert.equal(r20OffHold.look, 'quiet');
  assert.equal(r20OffHold.dataCell, 'plugin-off');
  assert.equal(r20OffHold.text, 'Off');
  const swOffWayRow = baseRow({ anotherWay: { 'pi-cli': 'Switched off.' }, loads: { 'pi-cli': { folder: 'notes', name: 'notes', skillFile: '/a', switchedOff: true } } });
  const r20SwOff = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: { ...linkedSw, row: swOffWayRow, cell: 'another-way' } }));
  assert.equal(r20SwOff.look, 'dash');
  assert.equal(r20SwOff.dataCell, 'switched-off');

  // Switched-off, not-supported (Antigravity agent), and lifecycle/fallback none.
  const r21 = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: { ...linkedSw, cell: 'switched-off' } }));
  assert.equal(r21.look, 'dash');
  assert.equal(r21.dataCell, 'switched-off');
  const r22 = cellLook(makeInput({ tool: 'antigravity-cli', kind: 'agent', part: AGENT_PART }));
  assert.equal(r22.look, 'dash');
  assert.equal(r22.dataCell, 'not-supported');
  assert.equal(r22.hover, 'Antigravity takes no agents.');
  const r23Fb = cellLook(makeInput({ mode: 'fallback', tool: 'claude-cli', kind: 'skill', line: baseLine() }));
  assert.equal(r23Fb.look, 'dash');
  assert.equal(r23Fb.dataCell, 'none');
  assert.equal(r23Fb.hover, 'Claude Code doesn’t hold notes alone.');
});

test('rowReasons omits enabled switches, words and dashes; gridHelpCard adapts to rendered cell kinds', () => {
  const allLive = [
    cellLook(makeInput({ tool: 'pi-cli', offer: { offered: { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }, isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true } })),
    cellLook(makeInput({ tool: 'opencode-cli', offer: { offered: { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }, isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true } })),
  ];
  assert.deepEqual(rowReasons(['pi-cli', 'opencode-cli'], allLive), []);

  const claudeActive = cellLook(makeInput({
    entry: baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } }),
    tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')], drawnBox: ACT_BOX,
  }));
  const mixed = [
    claudeActive,
    cellLook(makeInput({ tool: 'antigravity-cli', kind: 'agent', part: AGENT_PART })),
    cellLook(makeInput({ tool: 'pi-cli', offer: { offered: { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }, isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: false } })),
  ];
  assert.deepEqual(rowReasons(['claude-cli', 'antigravity-cli', 'pi-cli'], mixed), ['Pi: Reading…']);

  const card = gridHelpCard('rel', { skill: true, linked: true, placement: true, withPlugin: true, ownCopy: true, dash: true });
  assert.equal(card.length, 6);
  assert.match(card[0]!, /installed skill with its own setting/);
  assert.match(card[1]!, /already in the Library.*following rel’s updates/);
  assert.match(card[2]!, /An off switch that offers to put only this item there follows the plugin’s updates\./);
  assert.match(card[3]!, /^On or Off beside the plugin mark: on or off with the plugin in that tool\.$/);
  assert.equal(card[4], 'Yours: you keep your own item of that name in that tool.');
  assert.equal(card[5], '–: hover or focus a dash for details.');
  assert.deepEqual(gridHelpCard('rel', { skill: false, linked: false, placement: false, withPlugin: true, dash: false }), [
    'On or Off beside the plugin mark: on or off with the plugin in that tool.',
  ]);
  assert.deepEqual(gridHelpCard('rel', { skill: false, linked: false, placement: false, withPlugin: false, dash: false }), []);
});

test('cellLook reports not-known when home install read has an agent missing from detail read', () => {
  const entryInst = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } });
  const detailMissingAgent: PluginDetail = {
    skills: [], commands: [], agents: [{ name: 'rev', description: '', text: '# Rev', path: 'agents/rev.md' }],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: { 'claude-cli': { skills: [], commands: [], agents: [], instructions: [], version: '1.0.0' } },
  };
  const cell = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, detail: detailMissingAgent, pluginItems: [baseInstall('claude-cli')] }));
  assert.equal(cell.look, 'dash');
  assert.equal(cell.dataCell, 'not-known', 'agent present in home install read but missing in detail read reports not-known, never not-in-copy');
  assert.equal(cell.hover, 'Claude Code’s installed copy couldn’t be confirmed right now.');
});

test('cellLook says not all its skills/agents could be read when another item of that kind was read', () => {
  const entryInst = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } });
  // One skill readable beside one unread skill -> "not all its skills could be read."
  const partialSkillInst = baseInstall('claude-cli', {
    items: [{ kind: 'skill', name: 'other', path: 'skills/other', description: '' }],
    unread: ['skill'],
  });
  const rPartialSkill = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [partialSkillInst] }));
  assert.equal(rPartialSkill.look, 'dash');
  assert.equal(rPartialSkill.dataCell, 'not-known');
  assert.equal(rPartialSkill.hover, 'Claude Code’s installed copy of rel: not all its skills could be read.');

  // One agent readable beside one unread agent -> "not all its agents could be read."
  const partialAgentInst = baseInstall('claude-cli', {
    items: [{ kind: 'agent', name: 'other-agent', description: '' }],
    unread: ['agent'],
  });
  const rPartialAgent = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [partialAgentInst] }));
  assert.equal(rPartialAgent.look, 'dash');
  assert.equal(rPartialAgent.dataCell, 'not-known');
  assert.equal(rPartialAgent.hover, 'Claude Code’s installed copy of rel: not all its agents could be read.');

  // Zero readable agents with unread: ['agent'] -> "its agents can’t be read."
  const noAgentInst = baseInstall('claude-cli', { items: [], unread: ['agent'] });
  const rNoAgent = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [noAgentInst] }));
  assert.equal(rNoAgent.look, 'dash');
  assert.equal(rNoAgent.hover, 'Claude Code’s installed copy of rel: its agents can’t be read.');
});

test('cellLook says couldn’t be confirmed right now when home install record is absent without an observed read failure', () => {
  const entryInst = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } });
  // Absent home install record while detail read is fine -> "couldn’t be confirmed right now.", NEVER "copy can’t be read".
  const cleanDetail: PluginDetail = {
    skills: [{ name: 'notes', description: '', text: '# Notes', path: 'skills/notes' }],
    commands: [],
    agents: [{ name: 'rev', description: '', text: '# Rev', path: 'agents/rev.md' }],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [{ name: 'tracker', runs: 'https://t', transport: 'http', entry: '{}' }],
    mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: {
      'claude-cli': {
        skills: [{ name: 'notes', description: '', text: '# Notes', path: 'skills/notes' }],
        commands: [],
        agents: [{ name: 'rev', description: '', text: '# Rev', path: 'agents/rev.md' }],
        instructions: [], version: '1.0.0',
      },
    },
  };
  const rAbsentMcp = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, detail: cleanDetail, pluginItems: [] }));
  assert.equal(rAbsentMcp.look, 'dash');
  assert.equal(rAbsentMcp.dataCell, 'not-known');
  assert.equal(rAbsentMcp.hover, 'Claude Code’s installed copy couldn’t be confirmed right now.');

  const rAbsentAgent = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, detail: cleanDetail, pluginItems: [] }));
  assert.equal(rAbsentAgent.look, 'dash');
  assert.equal(rAbsentAgent.dataCell, 'not-known');
  assert.equal(rAbsentAgent.hover, 'Claude Code’s installed copy couldn’t be confirmed right now.');

  const rUnobsSkill = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [] }));
  assert.equal(rUnobsSkill.look, 'dash');
  assert.equal(rUnobsSkill.dataCell, 'not-known');
  assert.equal(rUnobsSkill.hover, 'Claude Code’s installed copy couldn’t be confirmed right now.');
});

test('cellLook says it sits in another folder (skill) or at another path (agent) when an installed copy holds it on another row, while preserving unread and conflict guards', () => {
  const v1Skill: FilePart = { key: 'skills/v1/pdf-reader', name: 'pdf-reader', description: 'V1.', copies: [{ who: 'Copilot CLI', text: '# V1', marketplace: false }] };
  const v2Skill: FilePart = { key: 'skills/v2/pdf-reader', name: 'pdf-reader', description: 'V2.', copies: [{ who: 'Codex', text: '# V2', marketplace: false }] };
  const twoSkillDetail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: {
      'copilot-cli': { skills: [{ name: 'pdf-reader', description: 'V1.', text: '# V1', path: 'skills/v1/pdf-reader' }], commands: [], agents: [], instructions: [], version: '1.2.0' },
      'codex-cli': { skills: [{ name: 'pdf-reader', description: 'V2.', text: '# V2', path: 'skills/v2/pdf-reader' }], commands: [], agents: [], instructions: [], version: '1.2.0' },
    },
  };
  const skillInstalls: InstalledPlugin[] = [
    baseInstall('copilot-cli', { items: [{ kind: 'skill', name: 'pdf-reader', path: 'skills/v1/pdf-reader', description: '' }] }),
    baseInstall('codex-cli', { items: [{ kind: 'skill', name: 'pdf-reader', path: 'skills/v2/pdf-reader', description: '' }] }),
  ];
  const skillEntry = baseEntry({
    states: {
      rel: {
        'copilot-cli': { state: 'installed', path: '/tmp/g', skills: ['pdf-reader'] },
        'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['pdf-reader'] },
      },
    },
  });
  const codexOnV1 = cellLook(makeInput({ entry: skillEntry, tool: 'codex-cli', kind: 'skill', part: v1Skill, detail: twoSkillDetail, pluginItems: skillInstalls }));
  assert.equal(codexOnV1.look, 'dash');
  assert.equal(codexOnV1.dataCell, 'not-in-copy');
  assert.equal(codexOnV1.hover, 'In Codex it sits in another folder.');

  const copilotOnV2 = cellLook(makeInput({ entry: skillEntry, tool: 'copilot-cli', kind: 'skill', part: v2Skill, detail: twoSkillDetail, pluginItems: skillInstalls }));
  assert.equal(copilotOnV2.look, 'dash');
  assert.equal(copilotOnV2.dataCell, 'not-in-copy');
  assert.equal(copilotOnV2.hover, 'In Copilot CLI it sits in another folder.');

  // Partial unread on skills still yields not-known instead of other-folder.
  const unreadSkillDetail: PluginDetail = {
    ...twoSkillDetail,
    installed: { ...twoSkillDetail.installed, 'codex-cli': { ...twoSkillDetail.installed!['codex-cli']!, unread: ['skill'] } },
  };
  const codexUnread = cellLook(makeInput({ entry: skillEntry, tool: 'codex-cli', kind: 'skill', part: v1Skill, detail: unreadSkillDetail, pluginItems: skillInstalls }));
  assert.equal(codexUnread.look, 'dash');
  assert.equal(codexUnread.dataCell, 'not-known');

  // Disagreement on hasName between detailCopy and install still yields not-known.
  const skillDisagree = cellLook(makeInput({
    entry: skillEntry, tool: 'codex-cli', kind: 'skill', part: v1Skill, detail: twoSkillDetail,
    pluginItems: [baseInstall('codex-cli', { items: [] })],
  }));
  assert.equal(skillDisagree.look, 'dash');
  assert.equal(skillDisagree.dataCell, 'not-known');

  // Same-folder rename for an unoffered agent (agents/old.md in Claude Code, agents/new.md in Copilot CLI).
  const oldAgent: FilePart = { key: 'agents/old.md', name: 'reviewer', description: 'V1.', copies: [{ who: 'Claude Code', text: '# V1', marketplace: false }] };
  const newAgent: FilePart = { key: 'agents/new.md', name: 'reviewer', description: 'V2.', copies: [{ who: 'Copilot CLI', text: '# V2', marketplace: false }] };
  const twoAgentDetail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: {
      'claude-cli': { skills: [], commands: [], agents: [{ name: 'reviewer', description: 'V1.', text: '# V1', path: 'agents/old.md' }], instructions: [], version: '1.0.0' },
      'copilot-cli': { skills: [], commands: [], agents: [{ name: 'reviewer', description: 'V2.', text: '# V2', path: 'agents/new.md' }], instructions: [], version: '1.0.0' },
    },
  };
  const agentInstalls: InstalledPlugin[] = [
    baseInstall('claude-cli', { items: [{ kind: 'agent', name: 'reviewer', keyName: 'old', description: '' }] }),
    baseInstall('copilot-cli', { items: [{ kind: 'agent', name: 'reviewer', keyName: 'new', description: '' }] }),
  ];
  const agentEntry = baseEntry({
    states: {
      rel: {
        'claude-cli': { state: 'installed', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', path: '/tmp/g' },
      },
    },
  });
  const copilotAgentOnOld = cellLook(makeInput({ entry: agentEntry, tool: 'copilot-cli', kind: 'agent', part: oldAgent, detail: twoAgentDetail, pluginItems: agentInstalls }));
  assert.equal(copilotAgentOnOld.look, 'dash');
  assert.equal(copilotAgentOnOld.dataCell, 'not-in-copy');
  assert.equal(copilotAgentOnOld.hover, 'In Copilot CLI it sits at another path.');

  const claudeAgentOnNew = cellLook(makeInput({ entry: agentEntry, tool: 'claude-cli', kind: 'agent', part: newAgent, detail: twoAgentDetail, pluginItems: agentInstalls }));
  assert.equal(claudeAgentOnNew.look, 'dash');
  assert.equal(claudeAgentOnNew.dataCell, 'not-in-copy');
  assert.equal(claudeAgentOnNew.hover, 'In Claude Code it sits at another path.');

  // Agent kindUnread and detailCopy/install hasName disagreement both stay not-known.
  const unreadAgentDetail: PluginDetail = {
    ...twoAgentDetail,
    installed: { ...twoAgentDetail.installed, 'copilot-cli': { ...twoAgentDetail.installed!['copilot-cli']!, unread: ['agent'] } },
  };
  const agentUnread = cellLook(makeInput({ entry: agentEntry, tool: 'copilot-cli', kind: 'agent', part: oldAgent, detail: unreadAgentDetail, pluginItems: agentInstalls }));
  assert.equal(agentUnread.look, 'dash');
  assert.equal(agentUnread.dataCell, 'not-known');

  const agentDisagree = cellLook(makeInput({
    entry: agentEntry, tool: 'copilot-cli', kind: 'agent', part: oldAgent, detail: twoAgentDetail,
    pluginItems: [baseInstall('copilot-cli', { items: [] })],
  }));
  assert.equal(agentDisagree.look, 'dash');
  assert.equal(agentDisagree.dataCell, 'not-known');
});

test('cellLook names duplicate installed skills or agents explicitly instead of saying couldn’t be confirmed right now', () => {
  const pdfListing: FilePart = { key: 'skills/pdf-reader', name: 'pdf-reader', description: '', copies: [{ who: 'Marketplace', text: '# PDF', marketplace: true }] };
  const pdfV1: FilePart = { key: 'skills/v1/pdf-reader', name: 'pdf-reader', description: '', copies: [{ who: 'Copilot CLI', text: '# V1', marketplace: false }] };
  const pdfV2: FilePart = { key: 'skills/v2/pdf-reader', name: 'pdf-reader', description: '', copies: [{ who: 'Copilot CLI', text: '# V2', marketplace: false }] };
  const dupSkillDetail: PluginDetail = {
    skills: [{ name: 'pdf-reader', description: '', text: '# PDF', path: 'skills/pdf-reader' }],
    commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: {
      'copilot-cli': {
        skills: [
          { name: 'pdf-reader', description: '', text: '# V1', path: 'skills/v1/pdf-reader' },
          { name: 'pdf-reader', description: '', text: '# V2', path: 'skills/v2/pdf-reader' },
        ],
        commands: [], agents: [], instructions: [], version: '1.2.0',
      },
    },
  };
  const dupSkillInst = baseInstall('copilot-cli', {
    items: [
      { kind: 'skill', name: 'pdf-reader', path: 'skills/v1/pdf-reader', description: '' },
      { kind: 'skill', name: 'pdf-reader', path: 'skills/v2/pdf-reader', description: '' },
    ],
  });
  const dupSkillEntry = baseEntry({ states: { rel: { 'copilot-cli': { state: 'installed', path: '/tmp/g', skills: ['pdf-reader'] } } } });
  const wantSkill = 'Copilot CLI’s installed copy has more than one skill named “pdf-reader”.';
  for (const part of [pdfListing, pdfV1, pdfV2]) {
    const cell = cellLook(makeInput({ entry: dupSkillEntry, tool: 'copilot-cli', kind: 'skill', part, detail: dupSkillDetail, pluginItems: [dupSkillInst] }));
    assert.equal(cell.look, 'dash');
    assert.equal(cell.dataCell, 'not-known');
    assert.equal(cell.hover, wantSkill);
  }

  const revListing: FilePart = { key: 'agents/reviewer.md', name: 'reviewer', description: '', copies: [{ who: 'Marketplace', text: '# Rev', marketplace: true }] };
  const dupAgentDetail: PluginDetail = {
    skills: [], commands: [], agents: [{ name: 'reviewer', description: '', text: '# Rev', path: 'agents/reviewer.md' }],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: {
      'claude-cli': {
        skills: [], commands: [],
        agents: [
          { name: 'reviewer', description: '', text: '# V1', path: 'agents/v1/reviewer.md' },
          { name: 'reviewer', description: '', text: '# V2', path: 'agents/v2/reviewer.md' },
        ],
        instructions: [], version: '1.0.0',
      },
    },
  };
  const dupAgentInst = baseInstall('claude-cli', {
    items: [
      { kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' },
      { kind: 'agent', name: 'reviewer', keyName: 'reviewer', description: '' },
    ],
  });
  const dupAgentEntry = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } });
  const wantAgent = 'Claude Code’s installed copy has more than one agent named “reviewer”.';
  const agentCell = cellLook(makeInput({ entry: dupAgentEntry, tool: 'claude-cli', kind: 'agent', part: revListing, detail: dupAgentDetail, pluginItems: [dupAgentInst] }));
  assert.equal(agentCell.look, 'dash');
  assert.equal(agentCell.dataCell, 'not-known');
  assert.equal(agentCell.hover, wantAgent);
});

test('a word’s or a dash’s card says its reason in full across every cell kind, its tool named once, and none reaches the row’s (i)', () => {
  const entryInst = baseEntry({
    states: {
      rel: {
        'claude-cli': { state: 'installed', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', path: '/tmp/g', skills: ['notes'], skillsOff: [{ skill: 'notes' }] },
        'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['pdf-tool'] },
      },
    },
  });
  const pdfPart: FilePart = { key: 'skills/pdf', name: 'pdf-reader', description: '', copies: [{ who: 'Marketplace', text: '', marketplace: true }] };
  const entryOff = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c', off: true } } } });
  const entryAbsent = baseEntry({ states: { rel: { 'claude-cli': { state: 'not-installed' } } } });
  const entryRenOff = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['pdf-tool'], skillsOff: [{ skill: 'pdf-tool' }] } } } });
  const entryCantSwitch = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['notes'], switchesHeld: INLINE_SKILLS_CONFIG } } } });
  const v1Skill: FilePart = { key: 'skills/v1/notes', name: 'notes', description: '', copies: [{ who: 'Copilot CLI', text: '', marketplace: false }] };
  const otherFolderDetail: PluginDetail = {
    skills: [], commands: [], agents: [], instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {},
    mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: { 'codex-cli': { skills: [{ name: 'notes', description: '', text: '', path: 'skills/v2/notes' }], commands: [], agents: [], instructions: [], version: '1.0.0' } },
  };
  const entryOtherFolder = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', skills: ['notes'] } } } });

  const cases: [HarnessId, ReturnType<typeof cellLook>, string][] = [
    ['claude-cli', cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')] })),
      'On in Claude Code with rel. No switch for a single skill here; its box above turns rel off.'],
    ['codex-cli', cellLook(makeInput({ entry: entryInst, tool: 'codex-cli', kind: 'skill', part: pdfPart, pluginItems: [baseInstall('codex-cli', { items: [{ kind: 'skill', name: 'pdf-tool', path: 'skills/pdf', description: '' }] })] })),
      'On in Codex with rel (as “pdf-tool”). Its box above turns rel off.'],
    ['codex-cli', cellLook(makeInput({ entry: entryCantSwitch, tool: 'codex-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('codex-cli')] })),
      `On in Codex with rel. ${INLINE_SKILLS_CONFIG}`],
    ['claude-cli', cellLook(makeInput({ entry: entryOff, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli', { off: true })] })),
      'rel is off in Claude Code. Its box above turns the plugin on.'],
    ['claude-cli', cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('claude-cli', { agentsOff: ['rev'], unread: ['agent'] })] })),
      'Off in Claude Code’s own settings while rel is on.'],
    ['codex-cli', cellLook(makeInput({ entry: entryRenOff, tool: 'codex-cli', kind: 'skill', part: pdfPart, pluginItems: [baseInstall('codex-cli', { items: [{ kind: 'skill', name: 'pdf-tool', path: 'skills/pdf', description: '' }], skillsOff: ['pdf-tool'] })] })),
      'Off in Codex’s own settings while rel is on (installed as “pdf-tool”).'],
    ['claude-cli', cellLook(makeInput({ entry: entryAbsent, tool: 'claude-cli', kind: 'mcp', part: MCP_PART })),
      'Not installed in Claude Code. Its box above installs rel.'],
    ['claude-cli', cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli', { items: [] })] })),
      'The copy Claude Code has installed has no skill named “notes”.'],
    ['codex-cli', cellLook(makeInput({ entry: entryOtherFolder, tool: 'codex-cli', kind: 'skill', part: v1Skill, detail: otherFolderDetail, pluginItems: [baseInstall('codex-cli', { items: [{ kind: 'skill', name: 'notes', path: 'skills/v2/notes', description: '' }] })] })),
      'In Codex it sits in another folder.'],
    ['claude-cli', cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli', { items: [{ kind: 'skill', name: 'other', path: 'skills/other', description: '' }], unread: ['skill'] })] })),
      'Claude Code’s installed copy of rel: not all its skills could be read.'],
    ['claude-cli', cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('claude-cli', { items: [], unread: ['mcp'] })] })),
      'Claude Code’s installed copy of rel: its MCP servers can’t be read.'],
    ['copilot-cli', cellLook(makeInput({
      entry: entryInst, view: baseView(entryInst, { clis: { 'claude-cli': true, 'copilot-cli': false, 'codex-cli': true } }),
      tool: 'copilot-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('copilot-cli', { skillsOff: ['notes'] })],
    })), 'Off in Copilot CLI. Copilot CLI’s command-line tool wasn’t found, and its plugin skill switch is its `copilot skill` command, so it can’t run.'],
  ];

  for (const [tool, cell, want] of cases) {
    assert.deepEqual(cell.look === 'switch' ? cell.label : cell.hover, want);
    assert.deepEqual(rowReasons([tool], [cell]), [], 'its card, not the row’s (i)');
  }
});

test('cellLook linkedLook renders an On plugin-linked item with an unreadable tool as a not-known dash with row.unseen instead of a live switch', () => {
  const item = baseLibItem({ on: true, applied: { 'pi-cli': 'h1' } });
  const unseenReason = 'Pi’s skills folder couldn’t be read right now.';
  const row = baseRow({ unseen: { 'pi-cli': unseenReason } });
  const cell = toolSwitch(row, item, 'pi-cli');
  assert.equal(cell, 'unseen', 'toolSwitch returns unseen when row.unseen names the tool');
  const look = cellLook(makeInput({
    mode: 'unified', kind: 'skill', tool: 'pi-cli', part: SKILL_PART, line: baseLine(),
    linked: { row, item, cell, drawn: switchDrawn(row, item, 'pi-cli'), copyWord: 'folder', clashEligible: false },
  }));
  assert.deepEqual(look, { look: 'dash', dataCell: 'not-known', hover: unseenReason });

  // Fallback hover when linkedLook receives cell === 'unseen' without row.unseen[tool].
  const fallback = cellLook(makeInput({
    mode: 'unified', kind: 'skill', tool: 'pi-cli', part: SKILL_PART, line: baseLine(),
    linked: { row: baseRow(), item, cell: 'unseen' as LinkedCellData['cell'], copyWord: 'folder', clashEligible: false },
  }));
  assert.deepEqual(fallback, { look: 'dash', dataCell: 'not-known', hover: 'Pi’s skills couldn’t be read just now.' });
});

test('cellLook handles uninstalled native Yours, put-only placement, linked switches, SSE cannot, wholeBlock, and absent-offer fallback', () => {
  const entryAbsent = baseEntry({ states: { rel: { 'claude-cli': { state: 'not-installed' }, 'copilot-cli': { state: 'not-installed' }, 'codex-cli': { state: 'not-installed' } } } });
  const emptyKind = { items: [], library: {}, unread: [] };

  // Uninstalled Claude Code agent where user already has their own active copy -> quiet Yours (not not-installed dash).
  const sqlPart: FilePart = { key: 'agents/sql-reviewer.md', name: 'sql-reviewer', description: '', copies: [{ who: 'Marketplace', text: '# SQL', marketplace: true }] };
  const sqlOffer: NonNullable<CellInput['offer']> = {
    offered: { kind: 'agent', path: 'agents/sql-reviewer.md', key: 'sql-reviewer', name: 'sql-reviewer' },
    isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true,
  };
  const ownAgentHome = {
    skills: emptyKind,
    mcp: emptyKind,
    agents: {
      items: [{
        key: 'sql-reviewer', name: 'sql-reviewer', description: '', on: false, except: [], edited: [], cannot: {},
        copies: { 'claude-cli': { hash: 'h-own', summary: '', writable: true, folder: 'sql-reviewer', directory: '/tmp/h/.claude/agents', rootLabel: 'Claude Code', lines: 1, modified: '2026-01-01T00:00:00Z' } },
      }],
      library: {},
      unread: [],
    },
  };
  const rOwnClaude = cellLook(makeInput({ entry: entryAbsent, tool: 'claude-cli', kind: 'agent', part: sqlPart, offer: sqlOffer, home: ownAgentHome }));
  assert.equal(rOwnClaude.look, 'quiet');
  assert.deepEqual([rOwnClaude.dataCell, rOwnClaude.text], ['own-copy', 'Yours']);
  assert.match(rOwnClaude.hover, /Claude Code has its own copy of sql-reviewer/);

  // Uninstalled offered stdio/http MCP in Codex -> live Off put-only switch; linked -> live linked switch; SSE cannot -> dash cannot.
  const mcpOffer: NonNullable<CellInput['offer']> = {
    offered: { kind: 'mcp', path: 'mcp/tracker', key: 'tracker', name: 'tracker' },
    isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true,
  };
  const rCodexMcp = cellLook(makeInput({ entry: entryAbsent, tool: 'codex-cli', kind: 'mcp', part: MCP_PART, offer: mcpOffer }));
  assert.equal(rCodexMcp.look, 'switch');
  assert.equal(rCodexMcp.act, 'put-only');
  assert.equal(rCodexMcp.state, 'off');
  assert.equal(rCodexMcp.id, 'pitem-0-rel-codex-cli-mcp-tracker');
  const linkedMcp: LinkedCellData = {
    row: baseRow({ kind: 'mcp', key: 'tracker', name: 'tracker', copies: { 'codex-cli': 'h1' }, hashes: { 'codex-cli': 'h1' } }),
    item: baseLibItem({ key: 'tracker', name: 'tracker', applied: { 'codex-cli': 'h1' } }),
    cell: 'switch', drawn: { at: 'switch', out: false, is: 'current' }, copyWord: 'entry', clashEligible: false,
  };
  const rCodexLinked = cellLook(makeInput({ entry: entryAbsent, tool: 'codex-cli', kind: 'mcp', part: MCP_PART, line: baseLine({ kind: 'mcp', key: 'tracker', name: 'tracker' }), linked: linkedMcp }));
  assert.equal(rCodexLinked.look, 'switch');
  assert.equal(rCodexLinked.act, 'linked');
  assert.equal(rCodexLinked.state, 'on');
  const sseOffer: NonNullable<CellInput['offer']> = {
    offered: { kind: 'mcp', path: 'mcp/tracker', key: 'tracker', name: 'tracker', cannot: { 'codex-cli': 'Codex has no SSE transport.' } },
    isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true,
  };
  const rCodexSse = cellLook(makeInput({ entry: entryAbsent, tool: 'codex-cli', kind: 'mcp', part: MCP_PART, offer: sseOffer }));
  assert.equal(rCodexSse.look, 'dash');
  assert.deepEqual([rCodexSse.dataCell, rCodexSse.hover], ['cannot', 'Codex has no SSE transport.']);

  // Uninstalled offered agent in Copilot CLI -> live Off put-only switch.
  const agentOffer: NonNullable<CellInput['offer']> = {
    offered: { kind: 'agent', path: 'agents/rev.md', key: 'rev', name: 'rev' },
    isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true,
  };
  const rCopAgent = cellLook(makeInput({ entry: entryAbsent, tool: 'copilot-cli', kind: 'agent', part: AGENT_PART, offer: agentOffer }));
  assert.equal(rCopAgent.look, 'switch');
  assert.equal(rCopAgent.act, 'put-only');
  assert.equal(rCopAgent.id, 'pitem-0-rel-copilot-cli-agent-rev');

  // wholeBlock stays ahead of both uninstalled-native linked and placement routes.
  const rBlocked = cellLook(makeInput({
    entry: entryAbsent, tool: 'codex-cli', kind: 'mcp', part: MCP_PART, offer: mcpOffer,
    wholeBlock: { reason: 'Codex’s plugin record couldn’t be read.', unread: true },
  }));
  assert.equal(rBlocked.look, 'dash');
  assert.deepEqual([rBlocked.dataCell, rBlocked.hover], ['not-known', 'Codex’s plugin record couldn’t be read.']);
});

test('cellLook draws live part switches for installed MCP servers and Claude Code agents with safety guards, bound targets, and Copilot by-name warnings', () => {
  const entryInst = baseEntry({
    states: {
      rel: {
        'claude-cli': { state: 'installed', path: '/tmp/c' },
        'copilot-cli': { state: 'installed', path: '/tmp/g' },
        'codex-cli': { state: 'installed', path: '/tmp/x' },
      },
    },
  });

  // Active & switched-off installed MCP in Claude Code, Copilot CLI, Codex -> live part switch with typed target.
  for (const tool of ['claude-cli', 'copilot-cli', 'codex-cli'] as HarnessId[]) {
    const onCell = cellLook(makeInput({ entry: entryInst, tool, kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall(tool, { source: '/markets/team' })] }));
    assert.equal(onCell.look, 'switch');
    assert.equal(onCell.act, 'part');
    assert.equal(onCell.state, 'on');
    assert.equal(onCell.id, `ppart-0-rel-mcp-tracker-${tool}`);
    assert.deepEqual((onCell as { target?: unknown }).target, { source: '/markets/team', marketName: 'team', plugin: 'rel', part: { kind: 'mcp', name: 'tracker' } });
    const offCell = cellLook(makeInput({ entry: entryInst, tool, kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall(tool, { source: '/markets/team', serversOff: ['tracker'] })] }));
    assert.equal(offCell.look, 'switch');
    assert.equal(offCell.act, 'part');
    assert.equal(offCell.state, 'off');
    if (tool === 'copilot-cli') {
      assert.match(onCell.label, /Copilot CLI goes by the name.*goes off too/);
      assert.match(offCell.label, /Copilot CLI goes by the name.*goes on too/);
      const disCell = cellLook(makeInput({ entry: entryInst, view: baseView(entryInst, { canWrite: false, reason: PREVIEW_ONLY }), tool, kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall(tool)] }));
      assert.equal(disCell.look, 'switch');
      assert.match(disCell.label, /Copilot CLI goes by the name.*goes off too/);
    }
  }

  // Installed Claude Code agent (on & off) -> live part switch; Copilot CLI agent stays static On (noSingle).
  const claudeAgentOn = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('claude-cli')] }));
  assert.equal(claudeAgentOn.look, 'switch');
  assert.equal(claudeAgentOn.act, 'part');
  assert.equal(claudeAgentOn.state, 'on');
  assert.equal(claudeAgentOn.id, 'ppart-0-rel-agent-rev-claude-cli');
  const claudeAgentOff = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('claude-cli', { agentsOff: ['rev'] })] }));
  assert.equal(claudeAgentOff.look, 'switch');
  assert.equal(claudeAgentOff.act, 'part');
  assert.equal(claudeAgentOff.state, 'off');
  const copilotAgent = cellLook(makeInput({ entry: entryInst, tool: 'copilot-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('copilot-cli')] }));
  assert.equal(copilotAgent.look, 'quiet');
  assert.equal(copilotAgent.text, 'On');
  assert.match(copilotAgent.hover, /No switch for a single agent here/);

  // Codex serversHeld -> static On (active) or dash cannot (off).
  const heldReason = 'Codex’s config.toml sets this plugin’s MCP servers in a form Central Knot doesn’t edit.';
  const codexHeldOn = cellLook(makeInput({ entry: entryInst, tool: 'codex-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('codex-cli', { serversHeld: { tracker: heldReason } })] }));
  assert.equal(codexHeldOn.look, 'quiet');
  assert.equal(codexHeldOn.text, 'On');
  assert.match(codexHeldOn.hover, /doesn’t edit/);
  const codexHeldOff = cellLook(makeInput({ entry: entryInst, tool: 'codex-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('codex-cli', { serversOff: ['tracker'], serversHeld: { tracker: heldReason } })] }));
  assert.equal(codexHeldOff.look, 'dash');
  assert.equal(codexHeldOff.dataCell, 'cannot');
  assert.match(codexHeldOff.hover, /doesn’t edit/);

  // Renamed installed agent (!exactName) -> static On / switched-off.
  const renDetail: PluginDetail = {
    skills: [], commands: [], agents: [{ name: 'rev', description: '', text: '# Rev', path: 'agents/rev.md' }],
    instructions: [], onlyInstructions: false, hooks: [], hooksByTool: {}, mcpServers: [], mcpUsesPluginRoot: false, lspServers: [], bin: false, offered: true,
    installed: { 'claude-cli': { skills: [], commands: [], agents: [{ name: 'rev-local', description: '', text: '# Local', path: 'agents/rev.md' }], instructions: [] } },
  };
  const renAgentOn = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, detail: renDetail, pluginItems: [baseInstall('claude-cli', { items: [{ kind: 'agent', name: 'rev-local', keyName: 'rev', description: '' }] })] }));
  assert.equal(renAgentOn.look, 'quiet');
  assert.match(renAgentOn.hover, /\(as “rev-local”\)/);
  const renAgentOff = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, detail: renDetail, pluginItems: [baseInstall('claude-cli', { items: [{ kind: 'agent', name: 'rev-local', keyName: 'rev', description: '' }], agentsOff: ['rev-local'] })] }));
  assert.equal(renAgentOff.look, 'dash');
  assert.equal(renAgentOff.dataCell, 'switched-off');
  assert.match(renAgentOff.hover, /installed as “rev-local”/);

  // Duplicate MCP keys (exact) and duplicate agents (samePart case-insensitive) -> dash not-known duplicateInCopy.
  const dupMcp = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [baseInstall('claude-cli', { items: [{ kind: 'mcp', name: 'tracker', description: '' }, { kind: 'mcp', name: 'tracker', description: '' }] })] }));
  assert.equal(dupMcp.look, 'dash');
  assert.equal(dupMcp.dataCell, 'not-known');
  assert.match(dupMcp.hover, /more than one MCP server named “tracker”/);
  const dupAgentCase = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('claude-cli', { items: [{ kind: 'agent', name: 'rev', keyName: 'a', description: '' }, { kind: 'agent', name: 'REV', keyName: 'b', description: '' }] })] }));
  assert.equal(dupAgentCase.look, 'dash');
  assert.equal(dupAgentCase.dataCell, 'not-known');
  assert.match(dupAgentCase.hover, /more than one agent named “rev”/);

  // Partial installed agent listing (unread includes 'agent' even though rev was read) stays static rather than drawing an actionable switch.
  const partialAgent = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('claude-cli', { unread: ['agent'] })] }));
  assert.equal(partialAgent.look, 'quiet');
  assert.equal(partialAgent.text, 'On');

  // Overlong (>200 chars) or blank installed part name stays static rather than drawing a guaranteed-refusal switch.
  const longName = 'a'.repeat(201);
  const longPart: FilePart = { key: `mcp/${longName}`, name: longName, description: '', copies: [{ who: 'Marketplace', text: '{}', marketplace: true }] };
  const overlongMcp = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: longPart, pluginItems: [baseInstall('claude-cli', { items: [{ kind: 'mcp', name: longName, description: '' }] })] }));
  assert.equal(overlongMcp.look, 'quiet');
  assert.equal(overlongMcp.text, 'On');

  // Anthropic Directory alias supplies bound marketName, plugin, and source ('' when unlisted) in target.
  const dirEntry = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/dir', directory: 'bound-alias@anthropic-plugin-directory' } } } });
  const dirInstall = baseInstall('claude-cli', { plugin: 'bound-alias', marketName: 'anthropic-plugin-directory', listed: false });
  const dirCell = cellLook(makeInput({ entry: dirEntry, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [dirInstall] }));
  assert.equal(dirCell.look, 'switch');
  assert.equal(dirCell.act, 'part');
  assert.deepEqual((dirCell as { target?: unknown }).target, { source: '', marketName: 'anthropic-plugin-directory', plugin: 'bound-alias', part: { kind: 'agent', name: 'rev' } });
});

test('cellLook returns quiet Off cells for off plugins and gridHelpCard adapts to part switches and Off', () => {
  const entryOff = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c', off: true } } } });
  const offCell = cellLook(makeInput({ entry: entryOff, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli', { off: true })], drawnBox: OFF_BOX }));
  assert.equal(offCell.look, 'quiet');
  assert.equal(offCell.dataCell, 'plugin-off');
  assert.equal(offCell.text, 'Off');
  assert.equal(offCell.hover, 'rel is off in Claude Code. Its box above turns the plugin on.');

  const offHoldRow = baseRow({ anotherWay: { 'pi-cli': 'Pi has it with the plugin other, turned off there, so no separate copy is placed there.' }, plugin: { 'pi-cli': { plugin: 'other', marketplace: 'team', off: true } } });
  const linkedSw: LinkedCellData = { row: offHoldRow, item: baseLibItem(), cell: 'another-way', copyWord: 'folder', clashEligible: false };
  const offHold = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: linkedSw }));
  assert.equal(offHold.look, 'quiet');
  assert.equal(offHold.dataCell, 'plugin-off');
  assert.equal(offHold.text, 'Off');

  const helpWithPart = gridHelpCard('rel', { skill: true, part: true, linked: false, placement: false, withPlugin: false, pluginOff: true, dash: false } as Parameters<typeof gridHelpCard>[1]);
  assert.deepEqual(helpWithPart, [
    'On an installed item with its own setting in that tool, a switch turns it on or off.',
    'On or Off beside the plugin mark: on or off with the plugin in that tool.',
  ]);
});

test('real Claude Code settings reader with commented JSONC and matching deny rules suppresses live part switches without mutating settings.json', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'ck-plugincell-jsonc-')));
  const put = async (file: string, body: string) => { await mkdir(join(file, '..'), { recursive: true }); await writeFile(file, body); };
  try {
    const home = join(base, 'home');
    const cache = join(home, '.claude/plugins/cache/team/rel/1.0.0');
    await put(join(cache, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'rel', version: '1.0.0' }));
    await put(join(cache, 'skills/notes/SKILL.md'), '---\nname: notes\ndescription: Notes.\n---\n# Notes\n');
    await put(join(cache, 'agents/rev.md'), '---\nname: rev\ndescription: Reviews.\n---\n# Rev\n');
    await put(join(cache, '.mcp.json'), JSON.stringify({ mcpServers: { tracker: { command: 'npx', args: ['-y', 'tracker'] } } }));
    await put(join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({
      version: 2,
      plugins: { 'rel@team': [{ scope: 'user', installPath: cache, version: '1.0.0' }] },
    }));
    const settingsPath = join(home, '.claude/settings.json');
    const commented = '// Hand-commented Claude settings\n' + JSON.stringify({
      enabledPlugins: { 'rel@team': true },
      permissions: { deny: ['Agent(rel:rev)'] },
      deniedMcpServers: [{ serverName: 'plugin:rel:tracker' }],
    }, null, 2) + '\n';
    await put(settingsPath, commented);

    const context: PluginContext = { home, dataDir: join(base, 'data'), binaries: {} };
    const pluginItems = await readPluginItems(context, ['claude-cli']);
    assert.equal(pluginItems.length, 1);
    const install = pluginItems[0]!;
    assert.match(cantSwitch({ kind: 'agent', name: 'rev', tool: 'claude-cli', install }) ?? '', /Claude Code’s settings\.json/);
    assert.match(cantSwitch({ kind: 'mcp', name: 'tracker', tool: 'claude-cli', install }) ?? '', /Claude Code’s settings\.json/);
    assert.equal(cantSwitch({ kind: 'skill', name: 'notes', tool: 'claude-cli', install }), undefined);

    const entryInst = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', version: '1.0.0', path: cache } } } });
    const agentCell = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems }));
    assert.equal(agentCell.look, 'dash', 'commented settings.json never offers a live On switch or claims On beside the plugin mark for a denied agent');
    assert.equal(agentCell.dataCell, 'not-known');
    assert.match(agentCell.hover, /Claude Code’s settings\.json/);

    const mcpCell = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems }));
    assert.equal(mcpCell.look, 'dash', 'commented settings.json never offers a live On switch or claims On beside the plugin mark for a denied MCP server');
    assert.equal(mcpCell.dataCell, 'not-known');
    assert.match(mcpCell.hover, /Claude Code’s settings\.json/);

    // Claude Code skills have no per-skill switch in settings.json, so skills remain On beside the plugin mark.
    const skillCell = cellLook(makeInput({ entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems }));
    assert.equal(skillCell.look, 'quiet');
    assert.equal(skillCell.text, 'On');

    // Direct setPart still refuses cleanly and leaves the commented JSONC file untouched.
    const report = await setPart(context, 'team', 'rel', { kind: 'agent', name: 'rev' }, 'claude-cli', false, '/markets/team');
    assert.equal(report.outcome, 'failed');
    assert.equal(await readFile(settingsPath, 'utf8'), commented);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test('findInstalledPlugin and cellLook bind regular part switches to entry.source, suppress conflicting sources A vs B, allow equivalent spellings, and preserve Anthropic Directory alias binding', () => {
  const folderA = baseEntry({ source: '/markets/folder-a', states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/a' } } } });
  const installB = baseInstall('claude-cli', { source: '/markets/folder-b' });

  // Conflicting sources A vs B sharing (tool, marketplace, plugin, part) names -> suppressed (no live switch targeting B).
  assert.equal(
    findInstalledPlugin([installB], 'claude-cli', 'rel', 'team', undefined, '/markets/folder-a'),
    undefined,
    'findInstalledPlugin rejects non-directory install whose source conflicts with displayed listing',
  );
  const conflictMcp = cellLook(makeInput({ entry: folderA, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [installB] }));
  assert.equal(conflictMcp.look, 'dash', 'conflicting source B never yields an actionable MCP switch on A’s page');
  assert.equal(conflictMcp.dataCell, 'not-known');
  const conflictAgent = cellLook(makeInput({ entry: folderA, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [installB] }));
  assert.equal(conflictAgent.look, 'dash', 'conflicting source B never yields an actionable agent switch on A’s page');
  assert.equal(conflictAgent.dataCell, 'not-known');

  // Equivalent spellings of the same source (GitHub shorthand vs .git URL with differing case, and folder trailing slash) match and bind to entry.source.
  const ghEntry = baseEntry({ source: 'acme/team', kind: 'git', states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/gh' } } } });
  const ghInstall = baseInstall('claude-cli', { source: 'https://github.com/Acme/Team.git' });
  const ghMcp = cellLook(makeInput({ entry: ghEntry, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, pluginItems: [ghInstall] }));
  assert.equal(ghMcp.look, 'switch');
  assert.equal(ghMcp.act, 'part');
  assert.deepEqual((ghMcp as { target?: unknown }).target, { source: 'acme/team', marketName: 'team', plugin: 'rel', part: { kind: 'mcp', name: 'tracker' } });

  const slashInstall = baseInstall('claude-cli', { source: '/markets/folder-a/' });
  const slashAgent = cellLook(makeInput({ entry: folderA, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [slashInstall] }));
  assert.equal(slashAgent.look, 'switch');
  assert.equal(slashAgent.act, 'part');
  assert.deepEqual((slashAgent as { target?: unknown }).target, { source: '/markets/folder-a', marketName: 'team', plugin: 'rel', part: { kind: 'agent', name: 'rev' } });

  // Anthropic Directory alias preserves its deliberate bound install identity even when install.source differs from entry.source.
  const dirEntry = baseEntry({ source: '/markets/folder-a', states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/dir', directory: 'bound-alias@anthropic-plugin-directory' } } } });
  const dirInstall = baseInstall('claude-cli', { plugin: 'bound-alias', marketName: 'anthropic-plugin-directory', source: 'https://github.com/anthropics/claude-plugins-official', listed: false });
  const dirCell = cellLook(makeInput({ entry: dirEntry, tool: 'claude-cli', kind: 'agent', part: AGENT_PART, pluginItems: [dirInstall] }));
  assert.equal(dirCell.look, 'switch');
  assert.equal(dirCell.act, 'part');
  assert.deepEqual((dirCell as { target?: unknown }).target, { source: 'https://github.com/anthropics/claude-plugins-official', marketName: 'anthropic-plugin-directory', plugin: 'bound-alias', part: { kind: 'agent', name: 'rev' } });
});

// ---------- A cell's face, its card, the row's (i) and the key (the plugin page, step 3) ----------

test('a cell’s face is On or Off where a plugin decides it in that tool, Yours for his own copy; its hover names the box above, and Codex’s agents say the plugin is turned off there', () => {
  const faceOf = (cell: ReturnType<typeof cellLook>) => (cell.look === 'quiet' ? [cell.dataCell, cell.text, cell.hover] : cell.look === 'dash' ? [cell.look, cell.dataCell, cell.hover] : [cell.look, cell.id]);
  const installed = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } });
  assert.deepEqual(faceOf(cellLook(makeInput({ entry: installed, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')], drawnBox: ACT_BOX }))),
    ['with-plugin', 'On', 'On in Claude Code with rel. No switch for a single skill here; its box above turns rel off.']);
  const kept = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c', off: true } } } });
  assert.deepEqual(faceOf(cellLook(makeInput({ entry: kept, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli', { off: true })], drawnBox: ACT_BOX }))),
    ['plugin-off', 'Off', 'rel is off in Claude Code. Its box above turns the plugin on.']);
  // Another plugin that has it in Pi, turned off there: Off beside the plugin mark too.
  const otherOff = baseRow({ anotherWay: { 'pi-cli': 'Pi has it with the plugin other, turned off there, so no separate copy is placed there.' }, plugin: { 'pi-cli': { plugin: 'other', marketplace: 'team', off: true } } });
  const viaOther = cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: { row: otherOff, item: baseLibItem(), cell: 'another-way', copyWord: 'folder', clashEligible: false } }));
  assert.deepEqual(faceOf(viaOther).slice(0, 2), ['plugin-off', 'Off']);
  const absent = baseEntry({ states: { rel: { 'claude-cli': { state: 'not-installed' } } } });
  assert.deepEqual(faceOf(cellLook(makeInput({ entry: absent, tool: 'claude-cli', kind: 'mcp', part: MCP_PART, drawnBox: ACT_BOX }))),
    ['dash', 'not-installed', 'Not installed in Claude Code. Its box above installs rel.']);
  const codexOff = baseEntry({ states: { rel: { 'codex-cli': { state: 'installed', path: '/tmp/x', off: true } } } });
  assert.deepEqual(faceOf(cellLook(makeInput({ entry: codexOff, tool: 'codex-cli', kind: 'agent', part: AGENT_PART, pluginItems: [baseInstall('codex-cli', { off: true })] }))),
    ['dash', 'ignored', 'Codex ignores a plugin’s agents while rel is installed there (turned off there now).']);
  // His own copy in Pi, which Use the plugin's copy can replace or not: Yours either way.
  const own: LinkedCellData = { row: baseRow(), item: baseLibItem(), cell: 'own-copy', drawn: { at: 'own-copy', out: true, is: 'own-copy' }, copyWord: 'folder', clashEligible: true };
  assert.deepEqual(faceOf(cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: own }))).slice(0, 2), ['own-copy', 'Yours']);
  assert.deepEqual(faceOf(cellLook(makeInput({ tool: 'pi-cli', line: baseLine(), linked: { ...own, clashEligible: false } }))).slice(0, 2), ['own-copy', 'Yours']);
});

test('rowReasons gives a row’s (i) a line only for a switch that can’t be pressed now, led by its tool; a word’s or a dash’s reason is that cell’s own card', () => {
  const offer: NonNullable<CellInput['offer']> = { offered: { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }, isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true };
  const installed = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } });
  const word = cellLook(makeInput({ entry: installed, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')], drawnBox: ACT_BOX }));
  const dash = cellLook(makeInput({ tool: 'antigravity-cli', kind: 'agent', part: AGENT_PART }));
  const live = cellLook(makeInput({ tool: 'pi-cli', offer }));
  const greyed = cellLook(makeInput({ tool: 'opencode-cli', offer: { ...offer, currentDetail: false } }));
  assert.deepEqual([word.look, dash.look, live.look, greyed.look], ['quiet', 'dash', 'switch', 'switch']);
  assert.deepEqual(rowReasons(['claude-cli', 'antigravity-cli'], [word, dash]), [], 'a row of words and dashes has no (i)');
  assert.deepEqual(rowReasons(['claude-cli', 'antigravity-cli', 'pi-cli', 'opencode-cli'], [word, dash, live, greyed]), ['OpenCode: Reading…'], 'only the greyed switch, led by its tool');
  assert.deepEqual([Object.hasOwn(word, 'rowReason'), Object.hasOwn(dash, 'rowReason')], [false, false], 'no second wording of a card');
});

test('rowReasons groups tools sharing one disabled-switch reason with andList in first-seen order', () => {
  const damaged = 'The skills record is damaged. Nothing was written or deleted. Put the record back, then try again.';
  const offer: NonNullable<CellInput['offer']> = { offered: { kind: 'skill', path: 'skills/notes', key: 'notes', name: 'notes' }, isOffered: true, uniqueOffer: true, canOffer: true, currentDetail: true };
  const fiveTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli'];
  const five = fiveTools.map(tool => cellLook(makeInput({ tool, offer, cantChange: damaged })));
  assert.deepEqual(rowReasons(fiveTools, five), [`Claude Code, Copilot CLI, Codex, Pi and OpenCode: ${damaged}`]);
  const mixedTools: HarnessId[] = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli'];
  const mixed = [
    cellLook(makeInput({ tool: 'claude-cli', offer, cantChange: 'Reason A' })),
    cellLook(makeInput({ tool: 'copilot-cli', offer, cantChange: 'Reason B' })),
    cellLook(makeInput({ tool: 'codex-cli', offer, cantChange: 'Reason A' })),
    cellLook(makeInput({ tool: 'pi-cli', offer, cantChange: 'Pi’s own reason.' })),
  ];
  assert.deepEqual(rowReasons(mixedTools, mixed), ['Claude Code and Codex: Reason A', 'Copilot CLI: Reason B', 'Pi’s own reason.']);
});

test('the key’s item lines: On or Off beside the plugin mark once for either, Yours, and the dash, each only where the grid drew it', () => {
  const ON_OFF = 'On or Off beside the plugin mark: on or off with the plugin in that tool.';
  const YOURS = 'Yours: you keep your own item of that name in that tool.';
  const DASH = '–: hover or focus a dash for details.';
  const drew = (seen: Partial<Parameters<typeof gridHelpCard>[1]>) => gridHelpCard('rel', { skill: false, linked: false, placement: false, withPlugin: false, dash: false, ...seen });
  assert.deepEqual(drew({ withPlugin: true, pluginOff: true, ownCopy: true, dash: true }), [ON_OFF, YOURS, DASH]);
  assert.deepEqual(drew({ withPlugin: true }), [ON_OFF]);
  assert.deepEqual(drew({ pluginOff: true }), [ON_OFF]);
  assert.deepEqual(drew({ ownCopy: true }), [YOURS]);
  assert.deepEqual(drew({ dash: true }), [DASH]);
  assert.deepEqual(drew({}), []);
});

test('cellLook offers a take-apart switch for eligible active installed Claude Code skills, keeps ineligible cells quiet, and gridHelpCard updates wording', () => {
  const entryInst = baseEntry({ states: { rel: { 'claude-cli': { state: 'installed', path: '/tmp/c' } } } });
  const fakePlan = {
    placed: [{ kind: 'skill' as const, path: 'skills/other', key: 'other', name: 'other' }],
    newlyOffered: [], mcpPlaced: [], cannotPlace: [], installedOnly: [], yours: [], alreadyOff: [],
    usesPluginRoot: [], readers: [], hooks: 0, hooksUnread: false, commands: 0, lspServers: [], outputStyles: [],
  };
  const takeApart = (() => ({ key: 'notes', name: 'notes', plan: fakePlan })) as unknown;
  const eligible = cellLook(makeInput({
    entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')], drawnBox: ACT_BOX,
    ...({ takeApart } as object),
  }));
  assert.equal(eligible.look, 'switch');
  assert.equal(eligible.act, 'take-apart' as string);
  assert.equal(eligible.state, 'on');
  assert.equal(eligible.id, 'ptakeapart-0-rel-notes-claude-cli');
  assert.match(eligible.label, /^notes in Claude Code: on\..*Take apart/i);

  const ineligible = cellLook(makeInput({
    entry: entryInst, tool: 'claude-cli', kind: 'skill', part: SKILL_PART, pluginItems: [baseInstall('claude-cli')], drawnBox: ACT_BOX,
    ...({ takeApart: () => undefined } as object),
  }));
  assert.equal(ineligible.look, 'quiet');
  assert.equal(ineligible.text, 'On');
  assert.match(ineligible.hover, /No switch for a single skill here; its box above turns rel off\./);

  const fullCard = gridHelpCard('rel', {
    skill: true, part: true, linked: true, placement: true, withPlugin: true, ownCopy: true, dash: true,
    ...({ takeApart: true } as object),
  } as Parameters<typeof gridHelpCard>[1]);
  assert.deepEqual(fullCard, [
    'On an installed item with its own setting in that tool, a switch turns it on or off.',
    'On some Claude Code skills, switching off opens Take apart so you can review what will change.',
    'Where this item is already in the Library, its switch turns it on or off in that tool, following rel’s updates.',
    'An off switch that offers to put only this item there follows the plugin’s updates.',
    'On or Off beside the plugin mark: on or off with the plugin in that tool.',
    'Yours: you keep your own item of that name in that tool.',
    '–: hover or focus a dash for details.',
  ]);
  const noTakeApartCard = gridHelpCard('rel', {
    skill: true, linked: false, placement: false, withPlugin: true, dash: false,
    ...({ takeApart: false } as object),
  } as Parameters<typeof gridHelpCard>[1]);
  assert.deepEqual(noTakeApartCard, [
    'On an installed skill with its own setting in that tool, a switch turns that skill on or off.',
    'On or Off beside the plugin mark: on or off with the plugin in that tool.',
  ]);
});
