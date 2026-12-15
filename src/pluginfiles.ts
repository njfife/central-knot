// Shared rendering of a plugin's readable parts (skills, commands, agents, instruction files and MCP entries), used by both
// a plugin's page (pluginpage.ts) and the inline parts fold on the Plugins page (pluginspage.ts); `filePartsOf` shares
// `plugincell.ts matchToolParts` to fold moved installed skills and agents onto their listing rows.
import { shownPath } from './app.ts';
import { closeButton, fileBlocks, h, icon, infoMark, pathText } from './dom.ts';
import { inlineMarkdown } from './markdown.ts';
import { reloadButton, showInFolder } from './matrix.ts';
import { matchToolParts } from './plugincell.ts';
import { versionNote } from './pluginparts.ts';
import { openLink } from './pluginstate.ts';
import { comparableText, prettyJson, versionDiffers } from './pluginstatus.ts';
import type { HarnessId, PluginDetail } from './types.ts';
import { andList, toolNames as names } from './words.ts';

/**
 * What a group's rows add beside them (see fileGroup): an optional heading card, column count, lines above the list, and per part
 * one row callback returning end cells, note, sibling actions, whether the page's Update brings its Library copy up to date
 * (`libraryWaits`, said by the row's Update waiting) and its item's Library row (`library`: Open in the Library, drawn in the
 * head of its opened file), plus row key and optional inline Library-copy selector.
 */
export interface RowExtras {
  title?: string;
  suffix?: string;
  info?: string;
  cols?: number;
  head: (HTMLElement | null)[];
  rowKey?: (part: FilePart) => string | undefined;
  libraryCopy?: (part: FilePart, toggleId: string) => { label: string; active: boolean; panel?: HTMLElement; select: (showLibrary: boolean) => void } | undefined;
  row?: (part: FilePart, toggleId: string) => {
    end?: HTMLElement | null; note?: string; actions?: (Element | string | null | undefined)[]; ask?: HTMLElement | null; libraryWaits?: true; library?: { name: string; open: () => void };
  };
}

/** One copy of a part's file: who holds it (the marketplace or a tool), at which version, its text, and its real local file path when on disk. */
export interface FileCopy {
  who: string;
  tool?: HarnessId;
  version?: string;
  text: string;
  marketplace: boolean;
  file?: string;
  /** Installed copy of a skill or agent matched by name from another path than the marketplace listing. */
  moved?: true;
}

/**
 * A skill, command, agent or instruction file as listed: its row key (`key`: its path in the marketplace copy, or its own
 * path when an installed copy didn’t match a listing row; a uniquely matched moved installed skill or agent shares the listing’s key),
 * its name, what it says it does, and its file in each copy that has it.
 */
export interface FilePart {
  key: string;
  name: string;
  description: string;
  copies: FileCopy[];
}

export type NamedFileKind = 'skills' | 'commands' | 'agents' | 'instructions';
export type FileKind = NamedFileKind | 'mcp';
export const NAMED_FILE_KINDS: readonly NamedFileKind[] = ['skills', 'commands', 'agents', 'instructions'];

/** Open/toggle callbacks and host options for fileGroup (a plugin's detail page or an inline marketplace fold). */
export interface FileGroupState {
  isOpen: (kind: FileKind, key: string) => boolean;
  toggle: (kind: FileKind, key: string, id: string, fromClose?: boolean) => void;
  infoPrefix?: string;
  /** Plugin detail page: adds focusable section heading ids, [📄] document triggers and sticky preview headers with × close across all five readable kinds. */
  detail?: boolean;
  /**
   * What the page's Update does to a differing copy (pluginpage.ts updateDoes; `listed`: the marketplace's copy has the part), said by
   * Update waiting instead of its differs line, and the version it brings copies to (`updateTo`).
   */
  updateDoes?: (kind: FileKind, copy: FileCopy, listed: boolean) => UpdateEffect | undefined;
  updateTo?: string;
}

/** What the page's Update does to a differing copy: brings it in line, or removes it (a part the version it updates to doesn't list). */
export type UpdateEffect = 'brings' | 'removes';

/** Each kind of part with a file or entry: its group heading, optional heading suffix, info card and mono description, and what its block is called above its text. */
const fileKinds: Record<FileKind, { title: string; file: string; suffix?: string; info?: string; mono?: true }> = {
  skills: { title: 'Skills', file: 'SKILL.md' },
  commands: { title: 'Commands', file: 'Command file' },
  agents: { title: 'Agents', file: 'Agent file' },
  instructions: {
    title: 'Instruction files',
    file: 'Instruction file',
    suffix: ', not read by themselves',
    info: 'The model sees one only when something tells it to read the file, such as one of the plugin’s skills.',
  },
  mcp: { title: 'MCP servers', file: 'Entry', mono: true },
};

/** One kind of part across the marketplace's copy and each tool's installed copy, matched per tool by path then unique same-name skill or agent fold, each copy with its version. */
export function filePartsOf(kind: NamedFileKind, detail: PluginDetail, offered: string | undefined): FilePart[] {
  const byKey = new Map<string, FilePart>();
  const add = (key: string, part: { name: string; description: string; text: string; file?: string }, copy: Omit<FileCopy, 'text' | 'file'>) => {
    if (!byKey.has(key)) byKey.set(key, { key, name: part.name, description: part.description, copies: [] });
    byKey.get(key)!.copies.push({ ...copy, text: part.text, ...(part.file ? { file: part.file } : {}) });
  };
  for (const part of detail[kind]) add(part.path, part, { who: 'Marketplace', version: offered, marketplace: true });
  const matchKind = kind === 'skills' ? 'skill' : kind === 'agents' ? 'agent' : undefined;
  const offeredParts = matchKind && detail.offered ? detail[kind] : [];
  for (const [rawTool, copy] of Object.entries(detail.installed ?? {})) {
    const tool = rawTool as HarnessId;
    const holder = { who: names[tool], tool, version: copy.version, marketplace: false };
    const matched = matchKind ? matchToolParts(matchKind, offeredParts, copy[kind]) : undefined;
    for (const part of copy[kind]) {
      const { key, moved } = matched ? matched.rowOf(part) : { key: part.path, moved: false };
      add(key, part, moved ? { ...holder, moved: true } : holder);
    }
  }
  return [...byKey.values()].sort((first, second) => first.name.localeCompare(second.name) || first.key.localeCompare(second.key));
}

/** Projects a plugin's MCP servers (marketplace copy and each tool's installed copy) into FileParts with pretty-printed JSON entries for fileGroup. */
export function mcpPartsOf(detail: PluginDetail, offered: string | undefined): FilePart[] {
  const byKey = new Map<string, FilePart>();
  const add = (server: { name: string; runs: string; entry: string }, copy: Omit<FileCopy, 'text'>) => {
    const key = `mcp/${server.name}`;
    if (!byKey.has(key)) byKey.set(key, { key, name: server.name, description: server.runs, copies: [] });
    byKey.get(key)!.copies.push({ ...copy, text: prettyJson(server.entry) });
  };
  for (const server of detail.mcpServers) add(server, { who: 'Marketplace', version: offered, marketplace: true });
  for (const [rawTool, copy] of Object.entries(detail.installed ?? {})) {
    const tool = rawTool as HarnessId;
    for (const server of copy.mcpServers ?? []) add(server, { who: names[tool], tool, version: copy.version, marketplace: false });
  }
  return [...byKey.values()].sort((first, second) => first.name.localeCompare(second.name) || first.key.localeCompare(second.key));
}

/** Who holds one text, each with its version: "Marketplace (1.2.0), Codex (1.2.0) and Claude Code (1.1.0)". */
const holdersLine = (holders: FileCopy[]) =>
  andList(holders.map(holder => (holder.version ? `${holder.who} (${holder.version})` : holder.who)));

/**
 * The tools whose copy of a part's file differs from the marketplace's, with their versions (none when the marketplace's
 * isn't known). Line endings alone are no difference (see comparableText in pluginstatus.ts).
 */
export function differsIn(part: FilePart): FileCopy[] {
  const offered = part.copies.find(copy => copy.marketplace);
  return offered ? part.copies.filter(copy => !copy.marketplace && comparableText(copy.text) !== comparableText(offered.text)) : [];
}

/**
 * The line above one text of a part's file: the file, then who holds that text ("SKILL.md · Claude Code (1.1.0)"). When
 * every copy has the same text (`distinct` is 1) and there is more than one copy, it says so ("SKILL.md · the same in …").
 */
const fileCaption = (kind: FileKind, holders: FileCopy[], distinct: number) =>
  `${fileKinds[kind].file} · ${distinct === 1 && holders.length > 1 ? 'the same in ' : ''}${holdersLine(holders)}`;

/** Copies that trigger a differing-copy, moved-folder, or "Only in …" warning: what a row says, by Update waiting or its differs line (fileGroup). */
export const differCopies = (part: FilePart, offeredRead: boolean, differs = differsIn(part)): FileCopy[] => {
  const moved = part.copies.filter(copy => copy.moved);
  if (differs.length || moved.length) return [...new Set([...differs, ...moved])];
  return offeredRead && !part.copies.some(copy => copy.marketplace) ? part.copies : [];
};

/**
 * Which of `copies` (some or all of differCopies' `holders`) differ, sit in another folder or at another path, or exist only in
 * installed copies, in words: "Only in" where they are every copy that has it, "Present in" where they are some.
 */
const differsWords = (kind: FileKind, differs: FileCopy[], copies: FileCopy[], holders: FileCopy[]) => {
  const moved = copies.filter(copy => copy.moved), differing = differs.filter(copy => copies.includes(copy));
  const parts: string[] = [];
  if (differing.length) parts.push(`${holdersLine(differing)} ${differing.length > 1 ? 'differ' : 'differs'} from the marketplace’s copy${moved.length ? '.' : ''}`);
  if (moved.length) parts.push(`In ${holdersLine(moved)} this ${kind === 'agents' ? 'agent sits at another path.' : 'skill sits in another folder.'}`);
  return parts.length ? parts.join(' ') : `${copies.length < holders.length ? 'Present in' : 'Only in'} ${holdersLine(copies)}`;
};
/** Under a closed row's description, in the warning tone: differsWords for `copies` (fileGroup's: those no Update on the page changes). */
const differsNote = (kind: FileKind, differs: FileCopy[], copies: FileCopy[], holders: FileCopy[]) => (copies.length ? versionNote(differsWords(kind, differs, copies, holders)) : null);

/**
 * Update waiting's words, where the page's Update would change a row: the differences it changes (`effects`), its Library copy's
 * update (`library`), then what the Update does there: brings it to `updateTo` (to the marketplace's copy where a copy it brings is
 * at that version already, edited) in each tool and the Library, removes it from each tool whose new version lacks it. Empty where
 * neither waits.
 */
function updateWaitingWords(kind: FileKind, differs: FileCopy[], holders: FileCopy[], effects: Map<FileCopy, UpdateEffect>, library: boolean, updateTo?: string): string {
  const covered = holders.filter(copy => effects.has(copy));
  if (!covered.length && !library) return '';
  const brought = covered.filter(copy => effects.get(copy) === 'brings'), removed = covered.filter(copy => effects.get(copy) === 'removes');
  const to = updateTo && brought.every(copy => versionDiffers(copy.version, updateTo)) ? updateTo : 'the marketplace’s copy';
  const does = [brought.length || library ? `brings it to ${to} in ${andList([...new Set(brought.map(copy => copy.who)), ...(library ? ['the Library'] : [])])}` : '',
    removed.length ? `removes it from ${andList([...new Set(removed.map(copy => copy.who))])}` : ''].filter(Boolean);
  return [covered.length ? differsWords(kind, differs, covered, holders).replace(/([^.])$/, '$1.') : '', library ? 'An update is ready for its Library copy.' : '',
    `Update above ${does.join(' and ')}.`].filter(Boolean).join(' ');
}

/** Holder-labelled path footer with Show in folder and Copy path for each real local file sharing one text block. */
function fileFooter(id: string, holders: FileCopy[], blockIndex: number): HTMLElement | null {
  const paths = holders.filter((copy): copy is FileCopy & { file: string } => !!copy.file);
  if (!paths.length) return null;
  return h('div.plugin-file-paths', {}, paths.map((copy, at) => {
    const who = copy.version ? `${copy.who} (${copy.version})` : copy.who;
    const show = showInFolder(copy.file);
    show.setAttribute('aria-label', `Show in folder (${who})`);
    const copyBtn = reloadButton({ command: copy.file, title: `Copy path (${who})` }, `${id}-copy-${blockIndex}-${at}`);
    return h('div.plugin-file-foot', {},
      h('span.plugin-file-who', {}, who),
      pathText(shownPath(copy.file), copy.file),
      h('span.file-open-foot-actions', {}, show, copyBtn));
  }));
}

/**
 * Element ids for parts, readable and unique within one prefix: "skills/pdf-reader" gives "skills-pdf-reader"; a second part
 * that would read the same (commands/git/commit.md and commands/git-commit.md) gets "-2" after it.
 */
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

/**
 * One group of skills, commands, agents, instruction files or MCP servers, with its heading suffix and info card where it has them (fileKinds, or extras.info for skills). A row
 * opens its file as written (or its parsed MCP entry formatted as JSON), in the view the Library's Files view gives a standalone SKILL.md, each text named by who holds it, and
 * a text that differs from the marketplace's in the warning tone. A closed row says which tools' copies differ: by Update waiting after its name where the page's Update
 * changes them (`state.updateDoes`) or brings its Library copy up to date (`extras.row`'s libraryWaits), its words on hover and at the top of the opened file, else under
 * its description. A closed row's description stays at two lines (one in the compact grid); opening lifts the compact one-line
 * clamp back to two lines so a long description never pushes the opened reader off-screen.
 * `idFor` gives each part its element id; `offeredRead` says the marketplace's own copy was read (see differsNote);
 * `state` supplies open/toggle callbacks and an optional info-card id prefix (`infoPrefix`, defaulting to `'plugin'`);
 * `extras` adds the group's inline switches, Library actions and state notes (see groupColumns).
 */
export function fileGroup(
  idFor: (key: string) => string,
  kind: FileKind,
  parts: FilePart[],
  offeredRead: boolean,
  state: FileGroupState,
  extras?: RowExtras,
) {
  if (!parts.length) return null;
  const { title: baseTitle, suffix: baseSuffix = '', info, file, mono } = fileKinds[kind];
  const title = extras?.title ?? baseTitle;
  const suffix = extras?.suffix ?? baseSuffix;
  const card = info ?? extras?.info;
  const infoPrefix = state.infoPrefix ?? 'plugin';
  const heading = h('h4', state.detail ? { id: `plugin-sec-${kind}`, tabindex: '-1' } : {}, `${title} (${parts.length})${suffix}`);
  const docPreview = !!state.detail;
  return h(
    `div.plugin-group${extras?.cols ? '.plugin-skills' : ''}`,
    extras?.cols ? { 'data-cols': String(extras.cols) } : {},
    card ? h('div.plugin-group-head', { 'data-info-block': true }, heading, infoMark(`${infoPrefix}-${kind}-info`, title, card)) : heading,
    ...(extras?.head ?? []),
    h('ul.plugin-parts', {}, parts.map(part => {
      const open = state.isOpen(kind, part.key);
      const id = idFor(part.key);
      const idSuffix = id.replace(/^pfile-/, '');
      const previewId = `pfile-preview-${idSuffix}`;
      const closeId = `pfile-close-${idSuffix}`;
      const libraryId = `pfile-library-${idSuffix}`;
      const closeLabel = `Close ${part.name} ${kind === 'mcp' ? 'entry' : 'file'}`;
      const differs = differsIn(part);
      const label = `${part.name}: ${file}`;
      const isOdd = (holders: FileCopy[]) => differs.length > 0 && !holders.some(holder => holder.marketplace);
      const rowKey = extras?.rowKey?.(part);
      const { end, note, actions: rawActions, ask, libraryWaits, library } = extras?.row?.(part, id) ?? {};
      const actions = rawActions?.filter((item): item is Element | string => !!item) ?? [];
      const meta = note || actions.length
        ? h('div.plugin-part-meta', {},
          note ? h('span.plugin-part-note', {}, ...inlineMarkdown(note, openLink)) : null,
          note && actions.length ? h('span.plugin-part-sep', { 'aria-hidden': 'true' }, '·') : null,
          actions.length ? h('span.plugin-part-actions', {}, actions) : null)
        : null;
      // What differs is said once: by Update waiting where the page's Update changes it, else under the description.
      const copies = differCopies(part, offeredRead, differs), listed = part.copies.some(copy => copy.marketplace);
      const effects = new Map(copies.flatMap(copy => { const does = state.updateDoes?.(kind, copy, listed); return does ? [[copy, does] as const] : []; }));
      const waiting = updateWaitingWords(kind, differs, copies, effects, !!libraryWaits, state.updateTo);
      const differ = differsNote(kind, differs, copies.filter(copy => !effects.has(copy)), copies);
      const differRow = differ ? h('div.plugin-part-differs', {}, differ) : null;
      const libCopy = docPreview && open ? extras?.libraryCopy?.(part, id) : undefined;
      const pluginCopy = part.copies.length > 1 ? 'Plugin copies' : 'Plugin copy';
      const copySelect = libCopy ? h('span.select.file-copy-select.plugin-file-copy-select', {},
        h('select', { id: `pfile-copy-${idSuffix}`, 'aria-label': kind === 'mcp' ? 'Entry to show' : 'Copy to show', title: libCopy.active ? libCopy.label : pluginCopy,
          onchange: (event: Event) => libCopy.select((event.target as HTMLSelectElement).value === 'library') },
        h('option', { value: 'plugin', selected: !libCopy.active }, pluginCopy), h('option', { value: 'library', selected: libCopy.active }, libCopy.label)),
        icon('chevrons-up-down', 14)) : null;
      let stickyTitle = libCopy?.active ? part.name : label;
      let liftedTabs: HTMLElement | null = null;
      let liftedLead: HTMLElement | null = null;
      let liftedHolder: HTMLElement | null = null;
      if (docPreview && open && libCopy?.active && libCopy.panel) {
        // Lift filepanel.ts's .file-copy-select, multi-tab .file-open-tabs, and .file-open-lead into .plugin-file-sticky before discarding .file-open-head.
        const head = libCopy.panel.querySelector<HTMLElement>('.file-open-head');
        const holder = head?.querySelector<HTMLElement>('.file-copy-select') ?? null;
        const tabList = head?.querySelector<HTMLElement>('.file-open-tabs') ?? null;
        const multiTabs = !!tabList && tabList.querySelectorAll('[role="tab"]').length > 1;
        const lead = head?.querySelector<HTMLElement>('.file-open-lead') ?? null;
        const singleFile = !multiTabs && !lead
          ? (tabList?.querySelector('[role="tab"]')?.textContent?.trim() || head?.querySelector('.file-open-name')?.textContent?.trim() || '')
          : '';
        stickyTitle = singleFile ? `${part.name}: ${singleFile}` : part.name;
        if (holder) { holder.remove(); liftedHolder = holder; }
        if (multiTabs) { tabList!.remove(); liftedTabs = tabList; }
        if (lead) { lead.remove(); liftedLead = lead; }
        head?.remove();
      }
      return h(
        `li${open ? '.open' : ''}${end ? '.with-end' : ''}${docPreview ? '.plugin-file-doc' : ''}`,
        rowKey ? { 'data-key': rowKey } : {},
        h(
          'button.plugin-file-toggle',
          {
            type: 'button',
            id,
            'aria-expanded': String(open),
            ...(open ? { 'aria-controls': previewId } : {}),
            title: `${open ? 'Hide' : 'Show'} ${label}`,
            ...(waiting ? { 'aria-description': waiting } : {}),
            onclick: () => state.toggle(kind, part.key, id),
          },
          h('span.plugin-file-name', {},
            docPreview
              ? [h('code.plugin-name', { title: part.name }, part.name), h(`span.plugin-file-mark${open ? '.open' : ''}`, { 'aria-hidden': 'true' }, icon('file-text', 13))]
              : [icon(open ? 'chevron-down' : 'chevron-right', 13), h('code.plugin-name', { title: part.name }, part.name)],
            waiting ? h('span.plugin-file-waits', { title: waiting }, versionNote('Update waiting')) : null),
          h(
            'span.plugin-part-body',
            {},
            part.description ? h(`span.plugin-part-what${mono ? '.mono' : ''}`, { title: part.description }, part.description) : null,
          ),
        ),
        differRow,
        end ?? null,
        meta,
        ask ?? null,
        open
          ? h('div.plugin-file', { id: previewId },
            docPreview
              ? h('div.plugin-file-sticky', {},
                h('span.plugin-file-sticky-title', {}, stickyTitle),
                liftedTabs,
                liftedLead,
                h('span.plugin-file-sticky-controls', {},
                  library ? h('button.inline-link.plugin-part-link', { type: 'button', id: libraryId, title: `Open ${library.name} in the Library`,
                    'aria-label': `Open ${library.name} in the Library`, onclick: library.open }, 'Open in the Library') : null,
                  liftedHolder,
                  copySelect,
                  closeButton(event => { event.stopPropagation(); state.toggle(kind, part.key, id, true); }, { id: closeId, label: closeLabel, title: closeLabel })))
              : null,
            waiting ? h('p.plugin-file-waits-why', {}, versionNote(waiting)) : null,
            libCopy?.active && libCopy.panel ? libCopy.panel
              : fileBlocks(`${id}-text`, label, part.copies, (holders, distinct) => fileCaption(kind, holders, distinct), { named: true, warn: isOdd, same: comparableText, footer: (holders, blockIndex) => fileFooter(id, holders, blockIndex) }))
          : null,
      );
    })),
  );
}
