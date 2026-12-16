// A hook as the pages show it (hookLine, hookFingerprint, textHookRows, on a plugin's page, the hooks page and Instructions alike),
// each tool's strip of hooks/packages/plugins that can add text (sessionStrip, its kind, fold label hookFoldLabel, turned-off
// sentence hooksTurnedOff, standing warnings HOOK_RUN_WARN / HOOK_RUN_WARN_NAMED / hookRunWarn, visible page scope
// HOOKS_PAGE_SCOPE, info-card text hookStripHelp / hookStripCard / hooksPageHelp, and refusal HOOK_RUN_ACTUAL_ONLY),
// and what a hook run's result says in words (hookRunWords), drawn by hookspage.ts, pluginpage.ts sessionHookStrip
// and hooksourceview.ts. Pure: nothing here reads a file or runs a hook. Its facts:
// - each plugin installed whole in the tool and On there, with its hooks as its installed copy declares them (HomeView
//   pluginItems, read by pluginitems.ts readPluginItems);
// - the person's own hooks, and Pi's packages and OpenCode's plugins, as the tool's own settings name them (InstructionFile
//   ownHooks and extensions, read by pluginitems.ts sessionSettings).
// What it lists: hooks that start a program when a session starts or with a prompt, by each tool's rule (pluginoutcomes.ts
// addsText, whenItRuns, and the tool's card note, sessionTextCardNote). A hook's text is known only when it runs, so the strip says
// when it runs, never what it adds. Not listed: other kinds of hook (one that calls a URL or an MCP tool, or asks a model), a
// project's or an organisation's hooks, a skill's or an agent's own hooks, and `additionalContext` printed by other events.
import { dayAndTime, plural } from './model.ts';
import { addsText, hookEventLabel, ignoresText, sessionTextCardNote } from './pluginoutcomes.ts';
import { commandLine, toolNames } from './words.ts';
import type { DeclaredHook, HarnessId, HookRunOutcome, HookRunResult, HookSourceOwner, HookSourceRef, InstalledPlugin, InstructionFile } from './types.ts';

/** How a hook starts, in one line: its shell command as written, or its program with its arguments; '' for one that starts nothing here. */
export const hookLine = (hook: DeclaredHook) => (!hook.launch ? '' : 'shell' in hook.launch ? hook.launch.shell : commandLine(hook.launch.program, hook.launch.args));

/** Canonical fingerprint of every field of a hook's declaration that decides how it runs (checked by hooksource.ts findHook and keyed on the page). */
export function hookFingerprint(hook: DeclaredHook): string {
  const env = hook.env ? Object.entries(hook.env).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) : null;
  return JSON.stringify([hook.event, hook.matcher ?? null, hook.type ?? null, hook.shell ?? null, hook.launch ?? null, hook.cwd ?? null, env, hook.timeout ?? null]);
}

/** How many colours a plugin's or an extension's mark is drawn in: style.css .origin-0 onwards, light and dark. */
export const ORIGIN_COLOURS = 8;
/**
 * The class of an origin's mark, from its name (a plugin's `name@marketplace`, as the tools key it; an extension's name as
 * listed): one of ORIGIN_COLOURS by a hash, so nothing is stored and a plugin has one colour under every tool. Two may share a
 * colour, so the name is always written beside the mark. The person's own hooks have a fixed mark outside that list (`YOURS`).
 */
export function originMark(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return `origin-${hash % ORIGIN_COLOURS}`;
}
const YOURS = 'origin-yours';

/** One text-adding hook row as Instructions and a plugin's own page draw it: when it runs, its command, and its HookSourceRef. */
export interface TextHookRow { when: string; command: string; source: HookSourceRef; tag?: string }

/** Hooks of `hooks` that can add text in `tool`, mapped to their rows and HookSourceRefs for `owner`. */
export function textHookRows(tool: HarnessId, hooks: DeclaredHook[] | undefined, owner: HookSourceOwner): TextHookRow[] {
  return (hooks ?? []).filter(hook => addsText(tool, hook)).map(hook => {
    const command = hookLine(hook);
    return { when: hookEventLabel(hook, tool), command, source: { ...owner, declaredIn: hook.declaredIn, event: hook.event, at: hook.at, command, fingerprint: hookFingerprint(hook) } };
  });
}

/** One origin on the strip: whose it is (`name`, beside its `mark`), where it is turned off, and its hooks beneath. */
export interface SessionGroup {
  name: string;
  mark: string;
  /** The plugin it comes with, whose page holds its switch when its marketplace is listed (InstalledPlugin listed). */
  plugin?: InstalledPlugin;
  /** The person's own settings file that declares its hooks or extensions. */
  settings?: string;
  /** Why its hooks aren't known: its installed copy couldn't be read. */
  problem?: string;
  /** Each of its hooks files that couldn't be read: what those declare isn't known. */
  unread: string[];
  /** Each hook that can add text: when it runs, its command (hookLine), and what identifies it for View source. */
  hooks: TextHookRow[];
}
export type StripKind = 'hooks' | 'packages' | 'plugins';
export interface SessionStrip { kind: StripKind; note?: string; groups: SessionGroup[] }

/** Each tool's own word for what it loads into every session from its settings: Pi's packages, OpenCode's plugins. */
const EXTENSIONS: Partial<Record<HarnessId, 'packages' | 'plugins'>> = { 'pi-cli': 'packages', 'opencode-cli': 'plugins' };

/**
 * The strip of a tool's hooks, packages or plugins: its kind, the tool's note, then the person's own hooks that can add text
 * (a group per settings file), each plugin installed whole in the tool and On there, by name (its hooks, or why they aren't
 * known), and Pi's or OpenCode's extensions. Undefined with nothing to show; a tool whose note says why its hooks have no
 * rows (Copilot CLI's prompt hooks) returns an empty `groups` list with its note.
 */
export function sessionStrip(tool: HarnessId, items: InstalledPlugin[], file: Pick<InstructionFile, 'ownHooks' | 'ownHooksUnread' | 'extensions' | 'extensionsSettings'>): SessionStrip | undefined {
  const plugins = items.filter(install => install.tool === tool && !install.off)
    .sort((first, second) => first.plugin.localeCompare(second.plugin) || first.marketName.localeCompare(second.marketName));
  // One plugin name in two marketplaces is told apart by its marketplace.
  const named = (install: InstalledPlugin) => (plugins.some(other => other !== install && other.plugin === install.plugin) ? `${install.plugin} (${install.marketName})` : install.plugin);
  const own = file.ownHooks ?? [], unread = file.ownHooksUnread ?? [];
  const groups: SessionGroup[] = [
    ...[...new Set([...own.filter(hook => addsText(tool, hook)).map(hook => hook.declaredIn), ...unread])].map(settings =>
      ({ name: 'yours', mark: YOURS, settings, unread: unread.filter(path => path === settings), hooks: textHookRows(tool, own.filter(hook => hook.declaredIn === settings), { from: 'own', tool }) })),
    ...plugins.map((install): SessionGroup => ({ name: named(install), mark: originMark(`${install.plugin}@${install.marketName}`), plugin: install,
      ...(install.problem ? { problem: `${install.problem} What its hooks add isn’t known.` } : {}), unread: install.hooksUnread ?? [],
      hooks: textHookRows(tool, install.hooks, { from: 'installed', tool, plugin: install.plugin, marketName: install.marketName }) }))
      .filter(group => group.problem || group.unread.length || group.hooks.length),
    ...(file.extensions ?? []).map(name => ({ name, mark: originMark(name), ...(file.extensionsSettings ? { settings: file.extensionsSettings } : {}), unread: [], hooks: [] })),
  ];
  const note = sessionTextCardNote(tool, groups.length > 0), word = EXTENSIONS[tool];
  if (!groups.length && ![...own, ...plugins.flatMap(install => install.hooks ?? [])].some(hook => ignoresText(tool, hook))) return undefined;
  return word ? { kind: word, groups } : { kind: 'hooks', groups, ...(note ? { note } : {}) };
}

/** One sentence for a tool whose hooks are turned off in its own settings (used by hookFoldLabel, hooksPage, and hookrun.ts). */
export const hooksTurnedOff = (tool: HarnessId) => `Hooks are turned off in ${toolNames[tool]}’s settings`;

const KIND_WORD: Record<StripKind, [string, string, string]> = {
  hooks: ['hook', 'hooks', 'Hooks'],
  packages: ['package', 'packages', 'Packages'],
  plugins: ['plugin', 'plugins', 'Plugins'],
};

/** The closed fold's label in an instruction card's head (hookspage.ts hooksFold): counts the same rows or groups drawn; undefined when there is nothing to open. */
export function hookFoldLabel(tool: HarnessId, strip: SessionStrip | undefined, file: Pick<InstructionFile, 'ownHooksDisabled'>, pluginRecordUnread = false): { text?: string; warn?: string } | undefined {
  if (!strip?.groups.length && !pluginRecordUnread) return undefined;
  const kind = strip?.kind ?? 'hooks';
  if (kind === 'hooks' && file.ownHooksDisabled) return pluginRecordUnread ? { text: hooksTurnedOff(tool), warn: 'some couldn’t be read' } : { text: hooksTurnedOff(tool) };
  const [one, many, title] = KIND_WORD[kind];
  const count = !strip ? 0 : kind === 'hooks'
    ? strip.groups.reduce((sum, group) => sum + group.hooks.length, 0)
    : strip.groups.filter(group => !group.problem && !group.unread.length).length;
  const hasUnread = pluginRecordUnread || !!strip?.groups.some(group => group.problem || group.unread.length > 0);
  if (!count && hasUnread) return { warn: `${title} couldn’t be read` };
  const text = `${plural(count, one, many)} can also add text`;
  return hasUnread ? { text, warn: 'some couldn’t be read' } : { text };
}

/** One source for main's hookrun.ts refusal and hooksourceview.ts stripCantRunReason outside this computer's home. */
export const HOOK_RUN_ACTUAL_ONLY = 'See what it adds works only on this computer’s home.';
/** Chosen-folder (?) card wording (quotes the button name; main's refusal stays unquoted in HOOK_RUN_ACTUAL_ONLY). */
export const HOOK_RUN_ACTUAL_CARD = '“See what it adds” works only on this computer’s home.';
const KEPT_HOOK_OUTCOMES = new Set<HookRunOutcome>(['adds', 'empty', 'copilot-ignored', 'claude-exit-2', 'failed', 'timeout', 'missing', 'not-added']);
/** Whether a hook run's outcome is kept for later visits (stopped, refused and unknown outcomes are never kept). */
export const isKeptHookOutcome = (outcome: unknown): outcome is HookRunOutcome =>
  typeof outcome === 'string' && KEPT_HOOK_OUTCOMES.has(outcome as HookRunOutcome);

/** Standing line above the first row of a plugin page's runnable hooks strip. */
export const HOOK_RUN_WARN = 'Runs locally (may change files); nothing is added to any session.';
/** Standing line on the hooks page and in an opened instruction card fold, naming the button from HOOK_RUN_WARN. */
export const HOOK_RUN_WARN_NAMED = `“See what it adds” ${HOOK_RUN_WARN[0]!.toLowerCase()}${HOOK_RUN_WARN.slice(1)}`;
/** Standing line for a runnable strip (shared across tools; Codex's /hooks trust distinction sits in its (?) card). */
export const hookRunWarn = (_tool: HarnessId): string => HOOK_RUN_WARN;
/** Single-sentence Codex /hooks trust distinction shown in runnable Codex (?) cards on Instructions and Plugin pages. */
const CODEX_RUN_TRUST = 'Codex runs a hook only once trusted in /hooks, while “See what it adds” runs regardless.';

/** Short visible scope explanation at the top of the hooks page (no hover needed): what it affects and its actual supported scope. */
export const HOOKS_PAGE_SCOPE =
  'Shows what else can add text to managed tools’ sessions from user settings and enabled plugins: '
  + `session-start and prompt hooks with commands (${toolNames['claude-cli']}, ${toolNames['codex-cli']}); `
  + `session-start hooks only (${toolNames['copilot-cli']}); ${toolNames['pi-cli']}’s packages and ${toolNames['opencode-cli']}’s plugins. `
  + `Not listed here: project, organisation, URL or MCP hooks, other events or ${toolNames['antigravity-cli']}. `
  + 'Your own hooks aren’t copied between tools.';

/** Whole-sentence parts for a hooks strip's or the hooks page's (?) card (at most 2 sentences, ≤30 words). */
const hookStripHelpParts = (tool: HarnessId | undefined, runnable: boolean): string[] => [
  `This lists ${tool === 'copilot-cli' ? 'session-start' : 'session-start and prompt'} hooks, not URL, MCP, project or organisation.`,
  ...(runnable ? [tool === 'codex-cli' ? CODEX_RUN_TRUST : '“See what it adds” uses your home or the hook’s folder, and plugin hooks can change installed files.'] : []),
];

/** Information-mark card text on a hooks strip (≤2 sentences, ≤30 words). */
export const hookStripHelp = (tool: HarnessId, runnable: boolean): string => hookStripHelpParts(tool, runnable).join(' ');

/** Information-mark card text at the top of the hooks page, adding Pi/OpenCode and Copilot CLI notes when present. */
export const hooksPageHelp = (anyRunnable: boolean, copilotPromptOnly = false, hasExtensions = false): string => [
  ...hookStripHelpParts(undefined, anyRunnable),
  ...(hasExtensions ? ['Pi’s packages and OpenCode’s plugins are listed because they can add text too.'] : []),
  ...(copilotPromptOnly ? [sessionTextCardNote('copilot-cli', false)!] : []),
].join(' ');

/** Standing text for one hooks strip's (?) card: at most two whole sentences, in order (why not runnable, tool note, then first-strip help if room). */
export function hookStripCard(tool: HarnessId, strip: Pick<SessionStrip, 'note'>,
  info: { first: boolean; anyRunnable: boolean; cantRun?: string; runnable?: boolean; hooksOff?: boolean }): string | undefined {
  const note = info.hooksOff ? undefined : tool === 'codex-cli' && !info.cantRun && (info.runnable ?? info.anyRunnable) ? CODEX_RUN_TRUST : strip.note;
  const parts = [info.cantRun, note, ...(info.first ? hookStripHelpParts(tool, info.anyRunnable) : [])]
    .filter((part): part is string => !!part).slice(0, 2);
  return parts.length ? parts.join(' ') : undefined;
}

const KEEP_CAP = /^(?:Central Knot|Claude Code|Codex|Copilot CLI|See what it adds|Windows)\b|^\S+ is turned off in /;
const lowerLead = (text: string) => (KEEP_CAP.test(text) ? text : text.replace(/^[A-Z](?=[a-z])/, ch => ch.toLowerCase()));

/** What a hook run's result block shows (sentence, leading when + hover detail, notes, and output slots), pure. */
export interface HookRunView {
  sentence: string;
  meta?: string;
  metaTitle?: string;
  notes: string[];
  added?: string;
  allFold?: string;
  errFold?: string;
  errDirect?: string;
}

/** Maps one HookRunResult to its exact sentence, leading when (Collected/Tried + day and time, plus empty prompt on the line) with tool/plugin-version/place on hover, notes, and stdout/stderr display slots. */
export function hookRunWords(tool: HarnessId, result: HookRunResult, shownCwd: string, time = dayAndTime(result.at), runAs?: HarnessId): HookRunView {
  if (result.outcome === 'refused') return { sentence: result.problem ? `Not run: ${lowerLead(result.problem)}` : 'Couldn’t run it.', notes: [] };
  const place = shownCwd || '~';
  const started = result.outcome !== 'missing' && result.detail !== 'spawn-error';
  const promptPart = started && result.emptyPrompt ? ', with an empty prompt' : '';
  const version = result.pluginVersion?.trim();
  const who = runAs ? `as ${toolNames[runAs]}${version ? `, plugin ${version}` : ''}` : '';
  const when = time.includes(' at ') ? time : `at ${time}`;
  const meta = `${started ? 'Collected' : 'Tried'} ${when}${promptPart}`;
  const metaTitle = [who, started ? `run in ${place}` : ''].filter(Boolean).join(', ') || undefined;
  const baseNotes = started && result.missingOptions ? ['Ran without some of the plugin’s options.'] : [];
  const err = result.stderr || undefined;
  const out = result.allPrinted || undefined;
  const view = (sentence: string, more: Partial<HookRunView> = {}): HookRunView => ({ sentence, meta, ...(metaTitle ? { metaTitle } : {}), ...more, notes: [...(more.notes ?? []), ...baseNotes] });
  if (result.outcome === 'adds') {
    const notes: string[] = [];
    if (tool === 'codex-cli') notes.push('Codex adds it only once trusted in /hooks.');
    if (result.overLimit) {
      const unit = result.overLimit.unit === 'chars' ? 'characters' : 'tokens';
      const limit = result.overLimit.limit.toLocaleString('en-US');
      notes.push(`Longer than ${toolNames[tool]}’s limit of ${limit} ${unit}: it would add only part.`);
    }
    const added = result.added ?? '';
    const allFold = out && out.trim() !== added.trim() ? out : undefined;
    return view('Would add', { notes, added, allFold, errFold: err });
  }
  if (result.outcome === 'empty') {
    const why = result.allPrinted.length ? 'it printed only blank lines.' : 'it printed nothing.';
    return view(`Would add nothing: ${why}`, { errDirect: err });
  }
  if (result.outcome === 'copilot-ignored') return view('Copilot CLI would ignore this: no top-level additionalContext.', { allFold: out, errDirect: err });
  if (result.outcome === 'claude-exit-2') {
    const hasErr = !!err?.trim();
    const what = result.emptyPrompt
      ? (hasErr ? 'Claude Code would block the prompt and show this error.' : 'Claude Code would block the prompt.')
      : (hasErr ? 'Claude Code would show you this error and add nothing.' : 'Claude Code would add nothing.');
    return view(`Exited 2: ${what}`, { errDirect: hasErr ? err : undefined });
  }
  if (result.outcome === 'failed' || result.detail === 'codex-prompt-exit-2') {
    const lead = result.signal ? `Ended by ${result.signal}: it` : result.exitCode !== undefined ? `Exited ${result.exitCode}: it` : 'It';
    return view(`${lead} would add nothing.`, { allFold: out, errDirect: err });
  }
  if (result.outcome === 'timeout') {
    const after = result.limitSec !== undefined ? `after ${result.limitSec} s, its time limit` : 'at its time limit';
    return view(`Stopped ${after}: it would add nothing.`, { errDirect: err });
  }
  if (result.outcome === 'stopped') return view('Stopped. What it changed stays; a program it started may still be running.');
  if (result.outcome === 'missing') return view(result.program ? `Couldn’t start: ${result.program} not found.` : 'Couldn’t start.');
  if (result.detail === 'spawn-error') return view(result.problem ? `Couldn’t start: ${result.problem}` : 'Couldn’t start.', { errDirect: err });
  const detailLine = result.detail === 'json-no-context' ? 'Would add nothing: its JSON has no additionalContext.'
    : result.detail === 'json-block' ? 'Would add nothing: its JSON says to block or stop.'
    : result.detail === 'invalid-json' ? `Would add nothing: ${toolNames[tool]} can’t read its JSON.`
    : result.detail === 'overflow' ? 'Stopped: it printed more than Central Knot reads.'
    : 'Would add nothing.';
  return view(detailLine, { allFold: out, errDirect: err });
}
