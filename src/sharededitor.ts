// The everyday shared editor, comparison and recovery. basecard.ts owns advanced drafts and review.
// File previews use the writer's plan (basetext.ts). No proposal makes a file change until the checked save.
import { acting, applyBaseChange, baseDraftTyped, focusFirst, parkedAdditions, recoverShared, reportInstructionDraft, rerender, savingOff,
  showPage, shownPath, state, toolDraftTyped, type BaseEdit } from './app.ts';
import { canRecoverShared, fileWithBase, readersOfFile } from './basetext.ts';
import { lineDiff } from './diff.ts';
import { button, h } from './dom.ts';
import { keepLineBreaks } from './drafts.ts';
import { diffView, discardConfirm, legend } from './editparts.ts';
import type { BaseView, InstructionFile } from './types.ts';
import { fileName, pageNames, toolList, toolNames } from './words.ts';

const readers = (file: InstructionFile) => readersOfFile(file.tool, file.sameFile);
const distinct = (files: InstructionFile[]) => files.filter((file, index) => !files.slice(0, index).some(other => file.sameFile.includes(other.tool)));
const seen = (files: InstructionFile[]) => Object.fromEntries(files.map(file => [file.tool, { path: file.path, hash: file.hash, ...(file.location ? { location: file.location } : {}) }]));
const chosen = (file: InstructionFile, base: BaseView) => base.all || readers(file).some(id => base.tools.includes(id));
export const sharedTargets = (files: InstructionFile[], base: BaseView) => [...new Set([...base.tools, ...files.filter(file => chosen(file, base)).map(f => f.tool)])];

function preview(file: InstructionFile, text: string, repair = false) {
  const plan = fileWithBase(file.text, text, { chosen: true, held: file.base, action: repair ? 'putBack' : 'save' });
  const label = toolList(readers(file));
  return h('section.shared-preview', {}, h('strong', {}, label), h('span.base-file', {}, shownPath(file.path)),
    file.blocked ? h('p.ins-warn', {}, file.blocked)
      : h('pre.ins-preview', { tabindex: '0', 'aria-label': `${label} after saving` }, 'next' in plan ? plan.next : file.text));
}

/** A stored version, every distinct outside edit, and the unsaved draft remain independently selectable.
 * If a later read changes the files, reset the choice instead of applying a stale radio selection. */
let comparing: { home: string; key: string; index?: number } | undefined;
export function comparison(files: InstructionFile[], base: BaseView) {
  const targets = files.filter(file => chosen(file, base));
  const uncertain = distinct(targets).filter(file => !file.blocked && (file.base?.state === 'edited'
    || file.base?.issue === 'markers' || file.base?.issue === 'missing' || file.base?.issue === 'unknown'));
  const edit = state.baseEdit;
  const draft = baseDraftTyped() && !edit?.source ? edit?.text : undefined;
  const stale = draft !== undefined && edit?.hash !== base.hash;
  if ((!uncertain.length && !stale) || !base.text.trim()) { comparing = undefined; return null; }
  const home = state.home!.home;
  const key = JSON.stringify([base.hash, base.revision, seen(targets), draft]);
  const open = comparing?.home === home && comparing.key === key;
  const toggle = () => {
    comparing = open ? undefined : { home, key };
    rerender(); focusFirst(open ? 'shared-compare' : 'shared-choice-0');
  };
  const choices = [{ label: 'Saved shared instructions', text: base.text },
    ...uncertain.flatMap(file => file.base?.copy?.trim() && file.base.issue !== 'markers'
      ? [{ label: toolList(readers(file)) + ' · ' + fileName(file.path), text: file.base.copy }] : []),
    ...(draft?.trim() ? [{ label: 'Your unfinished draft', text: draft }] : [])];
  const selected = open && comparing?.index !== undefined ? choices[comparing.index] : undefined;
  const repair = uncertain.filter(file => file.base?.issue === 'markers' || file.base?.issue === 'missing');
  const disabled = acting() || savingOff() || toolDraftTyped() || !!edit?.source || !selected;
  const waiting = [...parkedAdditions(), ...(toolDraftTyped() && state.instructionEdit ? [state.instructionEdit] : [])];
  const cause = waiting.length ? `Waiting for your ${toolList(waiting.map(draft => draft.tool))} draft before sharing this change.`
    : repair.length ? `Check shared section boundaries in ${toolList(repair.flatMap(readers))}.`
    : uncertain.some(file => file.base?.issue === 'unknown') ? `Check the shared copy in ${toolList(uncertain.flatMap(readers))}.`
    : draft ? 'Shared text changed while you were editing.' : `Shared text changed in ${toolList(uncertain.flatMap(readers))}.`;
  return h('section.shared-compare', { id: 'shared-changes' },
    h('div.ins-actions', {}, h('strong', {}, cause),
      button({ label: open ? 'Decide later' : 'Compare edits', id: 'shared-compare', size: 'small', attrs: { 'aria-expanded': String(open) }, onclick: toggle })),
    open ? h('div.ins-editor', {},
      choices.map(({ label, text }, index) => h('div.shared-choice', {},
        h('label', {}, h('input', { type: 'radio', id: `shared-choice-${index}`, name: 'shared-choice', checked: comparing?.index === index,
          onchange: () => { comparing = { home, key, index }; rerender(); focusFirst(`shared-choice-${index}`); } }), label),
        index ? [legend('Saved', label), diffView(`shared-diff-${index}`, lineDiff(base.text, text), true, () => {}, label)] :
          h('pre.ins-preview', { tabindex: '0' }, text))),
      repair.map(file => h('div.shared-choice', {}, h('strong', {}, toolList(readers(file)) + ' · ' + fileName(file.path)),
        h('p.base-explain', {}, 'The existing lines stay local. Saving replaces any incomplete markers with one shared section.'),
        h('pre.ins-preview', { tabindex: '0' }, file.text || 'No text in this file.'),
        selected ? preview(file, selected.text, true) : null)),
      h('div.ins-actions', {}, button({ id: 'shared-resolve', variant: 'primary', label: base.all ? 'Sync to all' : 'Sync to selected tools', disabled,
        onclick: () => {
          if (!selected) return;
          comparing = undefined;
          void applyBaseChange({ text: selected.text, tools: sharedTargets(files, base), all: base.all,
            seen: seen(targets), overwrite: uncertain.flatMap(readers), retainDraft: draft }, written => `Shared instructions saved${written ? ' in ' + written : ''}.`, base);
        } }),
        h('span.base-explain', {}, selected ? 'Replaced text stays in Earlier versions.' : 'Choose a version to share.'))) : null);
}

let openEvent: string | undefined;

/** The timeline and the shared editor offer the same checked operation on the most recent eligible edit. */
export function recoveryButtons(id: string, keep: InstructionFile['tool'] | undefined, prefix: string) {
  return h('div.ins-actions', {}, keep
    ? button({ label: `Keep this line only in ${toolNames[keep]}`, id: prefix + '-keep', disabled: acting(), onclick: () => void recoverShared(id, 'keep') }) : null,
    button({ label: 'Undo', id: prefix + '-undo', disabled: acting(), onclick: () => void recoverShared(id, 'undo') }));
}

/** A durable recovery id refers to the last automatic edit, never to arbitrary text supplied by the page. */
export function latestSync(base: BaseView, files: InstructionFile[]) {
  const last = base.last;
  if (!last || last.after !== base.text) return null;
  const source = last.origins[0];
  const current = files.filter(file => file.base?.chosen);
  const parked = parkedAdditions().length;
  const ready = state.home?.sync.gate.state === 'ready' && !savingOff() && !parked && !toolDraftTyped()
    && !baseDraftTyped() && canRecoverShared(last, current);
  const label = last.trigger === 'outside' ? `Changed in ${fileName(last.path ?? '') || toolList(last.origins)}` : last.trigger === 'keep' ? `Kept only in ${toolNames[source]}`
    : last.trigger === 'undo' ? 'Restored shared instructions' : 'Shared instructions';
  return h('details.shared-latest', { id: 'shared-latest', open: openEvent === last.id,
    ontoggle: (event: Event) => { openEvent = (event.currentTarget as HTMLDetailsElement).open ? last.id : undefined; } },
    h('summary', {}, label, last.recipients.length ? ` · Updated ${toolList(last.recipients)}` : '', last.left.length ? ' · Some files unchanged' : ''),
    last.recipients.length ? h('p.base-explain', {}, 'Start a new session to use the change.') : null,
    parked && last.trigger === 'outside' ? h('p.base-explain', {}, 'Resume your local draft before undoing this change.') : null,
    last.before !== last.after ? diffView('shared-auto-diff', lineDiff(last.before, last.after), true, () => {}) : null,
    last.excluded.length ? h('p.base-explain', {}, `Excluded · ${toolList(last.excluded)}`) : null,
    last.left.map(entry => h('p.ins-warn', {}, toolNames[entry.tool], entry.why === 'failed' ? ' could not be updated.' : ' was left unchanged.')),
    ready ? recoveryButtons(last.id, last.addition && !current.find(file => file.tool === source)?.sameFile.length ? source : undefined, 'shared') : null);
}

let previewing: string | undefined;
/** The untouched textarea follows live reads. The first keystroke creates a regular BaseEdit. */
export function sharedEditor(files: InstructionFile[], base: BaseView, locked: boolean, blocked: boolean, onDirtyChange?: (dirty: boolean) => void) {
  const targets = files.filter(file => chosen(file, base));
  const available = targets.filter(file => !file.blocked);
  const draft: BaseEdit = state.baseEdit ?? { text: base.text, tools: sharedTargets(files, base), hash: base.hash, revision: base.revision,
    all: base.all, stage: 'edit', quick: true };
  const canSave = () => !blocked && !locked && draft.text !== base.text && !!draft.text.trim();
  const save = () => {
    if (!canSave()) return;
    void applyBaseChange({ text: draft.text, all: base.all, tools: sharedTargets(files, base), seen: seen(targets) },
      written => `Shared instructions saved${written ? ' in ' + written : ''}.`);
  };
  const previewKey = JSON.stringify([state.home?.home, base.hash, base.revision]);
  const previewBox = h('div.shared-preview-box', { hidden: previewing !== previewKey });
  const updatePreview = () => previewBox.replaceChildren(...distinct(targets).map(file => preview(file, draft.text)));
  if (previewing === previewKey) updatePreview();
  const editor = h('textarea.ins-text', { id: 'shared-text', spellcheck: 'false', rows: 6, 'aria-label': 'Shared instructions',
    placeholder: 'For example, run the relevant tests before finishing.', value: draft.text, disabled: locked, readonly: blocked,
    oninput: (event: Event) => {
      draft.text = keepLineBreaks(base.text, (event.target as HTMLTextAreaElement).value);
      const isDirty = draft.text !== base.text;
      state.baseEdit = isDirty ? draft : undefined;
      reportInstructionDraft();
      if (draft.confirmDiscard) { draft.confirmDiscard = false; rerender(); return; }
      (document.getElementById('shared-save') as HTMLButtonElement).disabled = !canSave();
      document.getElementById('shared-discard')?.toggleAttribute('hidden', !isDirty);
      onDirtyChange?.(baseDraftTyped());
      if (!previewBox.hidden) updatePreview();
    },
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); save(); } } });
  const blockedTools = targets.filter(file => file.blocked && !file.leftOutReads);
  const scope = blockedTools.length ? `Automatic sharing waits for ${toolList(blockedTools.map(file => file.tool))} to be readable.`
    : available.length ? `Changes sync to ${toolList(available.map(file => file.tool))}${base.all ? ' and future managed tools' : ''}.`
    : base.all ? 'For future managed tools.' : 'Saved here only. Choose tools to share.';
  return h('div.ins-editor.shared-write', {},
    h('p.base-explain', {}, scope, state.home?.syncOn === false ? ' Automatic sync is paused.' : state.home?.sync.gate.state !== 'ready' ? ' Outside edits wait for sync to start.' : ''),
    distinct(targets).filter(f => f.blocked).map(f => h('p.ins-warn', {}, toolList(readers(f)) + ' · ' + f.blocked)),
    editor,
    draft.confirmDiscard ? discardConfirm('your shared draft', { discard: 'base-discard', keep: 'base-keep' }, 'Keep editing',
      { run: () => { state.baseEdit = undefined; }, focus: 'shared-text' }, { run: () => { draft.confirmDiscard = false; }, focus: 'shared-text' })
      : h('div.ins-actions', {},
        button({ variant: 'primary', label: base.all ? 'Save & sync to all' : available.length ? 'Save & sync to selected' : 'Save here', id: 'shared-save', disabled: !canSave(), onclick: save }),
        button({ variant: 'ghost', label: 'Discard draft', id: 'shared-discard', attrs: { hidden: draft.text === base.text },
          onclick: () => { draft.confirmDiscard = true; rerender(); focusFirst('base-keep'); } }),
        button({ variant: 'link', size: 'small', label: pageNames.history, id: 'shared-events', onclick: () => showPage('history') }),
        button({ variant: 'link', size: 'small', label: 'Preview files', id: 'shared-preview', attrs: { 'aria-expanded': String(previewing === previewKey) },
          onclick: event => {
            previewBox.hidden = !previewBox.hidden;
            previewing = previewBox.hidden ? undefined : previewKey;
            (event.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!previewBox.hidden));
            if (!previewBox.hidden) updatePreview();
          } })),
    previewBox);
}
