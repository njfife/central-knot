// Instructions opens on one shared editor or a separate Only in… draft. The cards below it and on
// Harnesses keep full files, versions, imports, local reviews and session hooks accessible in place.
import { acting, announce, baseDraftStale, baseDraftTyped, blockingOtherDraft, draftFile, draftUnsaved, focusEditor, focusFirst, harnessInsUi, harnessPresent, harnessTabShown,
  loadInstructionVersion, ownText, parkedAdditions, reportInstructionDraft, rerender, showPage, switchAddition, saveInstructionText, savingOff, shownPath, startInstructionEdit, state, toolDraftTyped } from './app.ts';
import { baseCard, baseStrip, baseWaiting, draftedBy, editBaseOnInstructions, inlineReviewOpen, openBlockingBaseReview } from './basecard.ts';
import { changeCounts, diffView, discardConfirm, escapeTo, infoBox, keys, legend, previewBlock, versionsList, type Stage } from './editparts.ts';
import { fileName, lineCount, toolList, toolNames } from './words.ts';
import { button, h, icon, lockAttrs, pathText, rereadBand, scrollIntoBox } from './dom.ts';
import { noToolsState } from './pages.ts';
import { brandMark, outcomeBand, showInFolder } from './matrix.ts';
import { plural } from './model.ts';
import { sessionStrip } from './sessionhooks.ts';
import { runBand } from './pluginspage.ts';
import type { HarnessId, InstructionFile, InstructionPart } from './types.ts';
import { lineDiff } from './diff.ts';
import { withOwn } from './basetext.ts';
import { keepLineBreaks } from './drafts.ts';
import { hooksFold, runUnder } from './hookspage.ts';
export { lineDiff } from './diff.ts';


const openFiles = new Set<string>();
function fileDisclosure(file: InstructionFile, text: string, title: 'Preview file' | 'Full file', startOpen = false) {
  const key = JSON.stringify([state.home?.home, file.path, title]);
  return h(title === 'Full file' ? 'details.shared-file' : 'details.shared-preview', {
    open: openFiles.has(key) || startOpen,
    ontoggle: (event: Event) => {
      if ((event.currentTarget as HTMLDetailsElement).open) openFiles.add(key);
      else openFiles.delete(key);
    },
  }, h('summary', { id: title === 'Full file' ? `ins-full-${file.tool}` : undefined }, title),
  h('pre.ins-preview', { tabindex: '0', 'aria-label': `${toolNames[file.tool]} full file` }, text));
}

/** Leaves a tool's review: back to its editor (focus in the text), or, for an earlier version, closed (focus on its Edit). */
function leaveReview(tool: string) {
  const edit = state.instructionEdit;
  if (!edit) return;
  if (edit.restoring) state.instructionEdit = undefined; else Object.assign(edit, { stage: 'edit', confirmDiscard: false });
  rerender();
  document.getElementById(edit.restoring ? `ins-edit-${tool}` : `ins-text-${tool}`)?.focus();
}

/** Collapses another tool's inline draft review on Harnesses back to its blocking bar, keeping the draft and its stage intact. */
function closeInlineDraftReview(forTool: HarnessId) {
  harnessInsUi.review = undefined;
  if (state.instructionEdit) state.instructionEdit.confirmDiscard = false;
  rerender();
  focusFirst('ins-other-review', 'ins-other-discard', `ins-edit-${forTool}`, 'harness-tab-instructions');
}

/** Opens inline discard confirmation on a draft and moves focus to its Keep button. */
const askDiscard = (edit: { confirmDiscard?: boolean }, keepId: string) => () => { edit.confirmDiscard = true; rerender(); document.getElementById(keepId)?.focus(); };

// In a review (or a blocking/orphan draft confirm or inline review), Esc answers Keep on discard confirm first, then closes/leaves review.
document.addEventListener('keydown', event => {
  const edit = state.instructionEdit;
  if (event.key !== 'Escape' || event.defaultPrevented || acting() || !edit) return;
  const onIns = state.page === 'instructions' || harnessTabShown() === 'instructions';
  const ownReview = onIns && (state.page === 'instructions' || edit.tool === state.harness) && edit.stage === 'review';
  const orphanConfirm = onIns && !draftFile() && toolDraftTyped() && !!edit.confirmDiscard;
  const other = blockingOtherDraft();
  if (!ownReview && !orphanConfirm && !(other && (edit.confirmDiscard || harnessInsUi.review === 'draft'))) return;
  event.preventDefault();
  if (edit.confirmDiscard) {
    edit.confirmDiscard = false;
    const inReview = ownReview || (!!other && harnessInsUi.review === 'draft');
    rerender();
    focusFirst(orphanConfirm ? 'ins-orphan-discard' : inReview ? `ins-save-${edit.tool}` : 'ins-other-discard', `ins-back-${edit.tool}`, 'ins-other-review', 'ins-orphan-show');
  } else if (ownReview) leaveReview(edit.tool);
  else closeInlineDraftReview(state.harness!);
});

/** The open file's editor, or its review before saving (`inlineFor`: another tool's Harnesses tab reviewing this draft without mutating `edit.stage`). */
function editor(file: InstructionFile, inlineFor?: HarnessId): Stage {
  const edit = state.instructionEdit!;
  const name = fileName(file.path);
  // With the base, the editor holds this tool's own text; the base block stays as it is. Restoring compares whole files.
  const original = edit.restoring ? file.text : ownText(file);
  if (edit.stage === 'review' || !!inlineFor) {
    const next = edit.restoring ? edit.text : withOwn(file.text, edit.text);
    const diff = lineDiff(file.text, next);
    const { total, text: counts } = changeCounts(diff);
    // An edit that only adds or removes the final line break is still a change, and says so.
    const onlyBreak = !total && next !== file.text;
    const changed = total + (onlyBreak ? 1 : 0);
    const title = !changed ? 'Nothing changed.'
      : inlineFor ? (onlyBreak ? `The final line break is ${edit.text.endsWith('\n') ? 'added' : 'removed'}.` : `${counts}.`)
      : onlyBreak ? `Review before saving ${name}: the final line break is ${edit.text.endsWith('\n') ? 'added' : 'removed'}.`
      : !file.exists ? `Review before creating ${name}: ${counts}.`
      : edit.takeOut ? `Take the base block out of ${name}: ${counts}.`
      : edit.restoring ? `Going back to an earlier version of ${name}: ${counts}.`
      : `Review before saving ${name}: ${counts}.`;
    const empties = changed && original.trim() && !edit.text.trim() && !file.base?.copy?.trim();
    const saveWhy = file.blocked ?? (savingOff() ? 'Saving is off in this home.' : undefined), saveDisabled = !!acting() || !!saveWhy || !changed;
    const saveLabel = edit.takeOut ? 'Take the block out' : edit.restoring ? 'Restore this version' : file.exists ? `Save ${name}` : `Create ${name}`;
    const discardFocus = inlineFor ? (savingOff() ? 'harness-tab-instructions' : `ins-edit-${inlineFor}`) : `ins-edit-${file.tool}`;
    const backLabel = inlineFor ? 'Close review' : edit.restoring ? 'Cancel' : 'Back to editing';
    return {
      // While the discard question is open it is the only decision on screen.
      actions: edit.confirmDiscard
        ? h('div.ins-actions', {}, discardConfirm(name, { discard: `ins-review-discard-yes-${file.tool}`, keep: `ins-review-keep-${file.tool}` }, 'Keep reviewing',
          { run: () => { state.instructionEdit = undefined; if (inlineFor) harnessInsUi.review = undefined; }, focus: discardFocus },
          { run: () => { edit.confirmDiscard = false; }, focus: saveDisabled ? `ins-back-${file.tool}` : `ins-save-${file.tool}` }))
        : h('div.ins-actions', {},
          button({ variant: 'primary', size: 'small', label: saveLabel, id: `ins-save-${file.tool}`,
            disabled: saveDisabled, attrs: lockAttrs(acting() ?? saveWhy), onclick: () => void saveInstructionText(file, edit.text) }),
          button({ variant: 'ghost', size: 'small', label: backLabel, id: `ins-back-${file.tool}`, disabled: !!acting(),
            onclick: () => (inlineFor ? closeInlineDraftReview(inlineFor) : leaveReview(file.tool)) }),
          edit.restoring ? null : button({ variant: 'ghost', size: 'small', label: 'Discard changes', id: `ins-review-discard-${file.tool}`, disabled: !!acting(), onclick: askDiscard(edit, `ins-review-keep-${file.tool}`) })),
      body: [h('div.ins-editor', {},
        h('p.ins-review-title', {}, title),
        edit.takeOut ? h('p.base-explain', {}, `${toolNames[file.tool]}’s own instructions stay; the earlier text is kept under Earlier versions.`)
          : edit.restoring && file.base ? h('p.base-explain', {}, `This restores the whole file, including its base instructions as they were then. The base itself and the other tools’ files stay as they are.`) : null,
        empties ? h('p.ins-note.ins-warn', {}, icon('triangle-alert', 13, 'tone-warning'), h('span', {}, `This leaves ${name} empty. ${toolNames[file.tool]} will start sessions with no instructions from it.`)) : null,
        edit.conflict ? h('p.ins-note.ins-warn', {}, icon('triangle-alert', 13, 'tone-warning'), h('span', {}, `${name} changed outside Central Knot. Your draft is kept; this review now compares it with the file as it is now.`)) : null,
        legend(`${name} now`, edit.restoring && !edit.takeOut ? 'the earlier version' : 'after saving'),
        diffView(`ins-changes-${file.tool}`, diff, !!edit.fullDiff, () => { edit.fullDiff = true; rerender(); }),
        fileDisclosure(file, next, 'Preview file', !!edit.addition)),
      ...(inlineFor || edit.addition ? [] : [baseStrip(file, 'Finish or cancel this edit first.')])],
    };
  }
  const area = h('textarea.ins-text', { id: `ins-text-${file.tool}`, spellcheck: 'false', 'aria-label': `Edit ${name}`, disabled: !!acting() || !!file.blocked || savingOff(),
    placeholder: file.base ? `Write what only ${toolNames[file.tool]} should know. For example:\n# Only for ${toolNames[file.tool]}\n- …`
      : `Write what ${toolNames[file.tool]} should always know, in Markdown. For example:\n# How I like to work\n- Explain changes before making them`,
    oninput: (event: Event) => {
      const target = event.target as HTMLTextAreaElement;
      edit.text = keepLineBreaks(edit.from.text, target.value);
      reportInstructionDraft();
      const direct = document.getElementById('addition-save') as HTMLButtonElement | null;
      if (direct) direct.disabled = !draftUnsaved();
      if (edit.confirmDiscard) { edit.confirmDiscard = false; rerender(); return; }
      // Said as you type, without redrawing the editor: the pill and Review follow whether the text differs.
      const changed = draftUnsaved();
      const review = document.getElementById(`ins-review-${file.tool}`) as HTMLButtonElement | null;
      if (review) review.disabled = !changed;
      document.getElementById(`ins-draft-${file.tool}`)?.toggleAttribute('hidden', !changed);
      const hint = document.getElementById(`ins-hint-${file.tool}`);
      if (hint) hint.textContent = changed ? keys() : file.exists ? 'Make a change to review it.' : 'Write something to review it.';
    },
    onkeydown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && draftUnsaved()) { event.preventDefault(); edit.stage = 'review'; rerender(); document.getElementById(`ins-save-${file.tool}`)?.focus(); }
    } }) as HTMLTextAreaElement;
  area.value = edit.text;
  area.rows = edit.text ? Math.min(30, Math.max(8, lineCount(edit.text) + 3)) : 6;
  if (!original) area.classList.add('ins-text-new');
  const actions = edit.confirmDiscard
    ? h('div.ins-actions', {}, discardConfirm(name, { discard: `ins-discard-${file.tool}`, keep: `ins-keep-${file.tool}` }, 'Keep editing',
      { run: () => { state.instructionEdit = undefined; }, focus: edit.addition ? 'ins-only' : `ins-edit-${file.tool}` }, { run: () => { edit.confirmDiscard = false; }, focus: `ins-text-${file.tool}` }))
    : h('div.ins-actions', {},
      edit.addition && state.page === 'instructions' ? button({ variant: 'primary', id: 'addition-save',
        label: `Save only in ${toolList([file.tool, ...file.sameFile])}`, disabled: !!acting() || !!file.blocked || savingOff() || !draftUnsaved(),
        onclick: () => {
          if (!edit.text.trim() && !file.base?.copy?.trim()) { edit.stage = 'review'; rerender(); focusFirst(`ins-save-${file.tool}`); }
          else void saveInstructionText(file, edit.text);
        } }) : null,
      button({ variant: edit.addition ? 'link' : 'primary', size: 'small', label: edit.addition ? 'Preview file' : file.exists ? 'Review changes' : 'Review new file', id: `ins-review-${file.tool}`, disabled: !!acting() || !draftUnsaved(), onclick: () => { edit.stage = 'review'; rerender(); document.getElementById(`ins-save-${file.tool}`)?.focus(); } }),
      button({ variant: 'ghost', size: 'small', label: 'Cancel', id: `ins-cancel-${file.tool}`, disabled: !!acting(), onclick: () => { const ask = draftUnsaved(); if (ask) edit.confirmDiscard = true; else state.instructionEdit = undefined; rerender(); document.getElementById(ask ? `ins-keep-${file.tool}` : edit.addition ? 'ins-only' : `ins-edit-${file.tool}`)?.focus(); } }),
      h('span.ins-locked', { id: `ins-hint-${file.tool}` }, draftUnsaved() ? keys() : file.exists ? 'Make a change to review it.' : 'Write something to review it.'));
  return { actions, body: [h('div.ins-editor', {},
    file.exists ? null : h('p.ins-empty', {}, `New file: saving creates ${name} here.`),
    file.base?.copy !== undefined ? h('p.base-explain', {}, 'The shared section stays in place.') : null,
    area), edit.addition && state.page === 'instructions' ? null : baseStrip(file, 'Finish or cancel this edit first.')] };
}

/** This card's last save, shown on the card itself so nothing on the page moves; its Undo stays while other cards are edited. */
const savedHere = (file: InstructionFile) => draftFile() !== file && state.outcome?.page === state.page && state.outcome.tool === file.tool && state.outcome.kind === 'saved';

/** The file holds a copy of the base, so its tool reads base instructions whatever its own text says. */
const holdsBase = (file: InstructionFile) => file.base?.copy !== undefined;

/**
 * A card at rest: its own text, which a click or Enter opens in the editor as Edit does, under the same lock (`lockedWhy`, or else
 * whatever the page is doing: app.ts acting), then the base block it holds; and its one action, with the card's own reason beside
 * it (omitted on Harnesses when `blockingDraft` / inline review sits right above). With no text of its own, the action says whose
 * instructions it adds, and whether they come on top of the base.
 */
function resting(file: InstructionFile, lockedWhy: string | undefined, showLocked: boolean): Stage {
  const own = ownText(file);
  const name = toolNames[file.tool];
  const label = own.trim() ? 'Edit' : holdsBase(file) ? `Add additional instructions for ${name}` : `Add instructions for ${name}`;
  const held = lockedWhy ?? acting();
  return {
    actions: h('div.ins-actions', {},
      button({ variant: 'outline', size: 'small', label, id: `ins-edit-${file.tool}`, disabled: held ?? false, attrs: lockAttrs(held), onclick: () => startInstructionEdit(file) }),
      showLocked && lockedWhy ? h('span.ins-locked', {}, lockedWhy) : null),
    body: [h('div.ins-body', {},
      file.exists && own.trim() ? previewBlock(own, file.tool, `${fileName(file.path)} contents`, `ins-more-${file.tool}`, { start: caret => startInstructionEdit(file, caret), locked: held })
        : file.exists && !holdsBase(file) ? h('p.ins-empty', {}, 'The file is empty.') : null,
      baseStrip(file, lockedWhy))],
  };
}

/** The other files whose text is open on their card, by tool and path, across redraws. */
const openParts = new Set<string>();
/** Each part's own number, by tool and path, given when it is first drawn: its controls' ids, distinct for every path. */
const partNumbers = new Map<string, number>();
const numberOf = (key: string) => partNumbers.get(key) ?? partNumbers.set(key, partNumbers.size).size - 1;
/** An opened part longer than this many lines has a second Hide at its end, so its closer is in reach from there too. */
const LONG_PART = 30;

/**
 * The other files a tool reads with its own (instructionparts.ts), after its file and base strip: under "Also read with" the
 * file's name, those read in every session, then those read only for matching files, each in the tool's order.
 */
function otherFiles(file: InstructionFile) {
  if (!file.parts?.length) return null;
  const heading = `Also read with ${fileName(file.path)}`;
  const group = (title: string, parts: InstructionPart[]) => (parts.length ? h('div.ins-parts-group', {}, h('p.ins-parts-sub', {}, title), parts.map(part => partView(file.tool, part))) : null);
  return h('section.ins-parts', { id: `ins-parts-${file.tool}`, 'aria-label': heading },
    h('p.ins-parts-head', {}, icon('link', 13, 'tone-muted'), h('strong', {}, heading)),
    group('In every session', file.parts.filter(part => !part.only)), group('Only for matching files', file.parts.filter(part => part.only)));
}

/**
 * One part: a line with where it comes from, its scope, whose own file it is when another tool's, and its size; or why it isn't
 * shown; or, in the warning tone, why the tool can't read it. Show opens its text below as quoted text (a plugin file's look) and
 * Hide closes it, in place: the card is not redrawn, so an editor open on it keeps its caret. Keyed by its path, not its place.
 */
function partView(tool: HarnessId, part: InstructionPart): HTMLElement {
  const key = `${tool}:${part.path}`, open = openParts.has(key), id = `ins-part-${tool}-${numberOf(key)}`;
  const toggle = () => {
    if (open) openParts.delete(key); else openParts.add(key);
    const next = partView(tool, part);
    view.replaceWith(next);
    next.querySelector<HTMLElement>(`#${id}`)?.focus();
  };
  const press = (pressId: string) => button({ variant: 'link', size: 'micro', label: open ? 'Hide' : 'Show', id: pressId, attrs: { 'aria-expanded': String(open) }, onclick: toggle });
  const shown = 'text' in part ? (part.text ? plural(lineCount(part.text), 'line') : 'empty') : 'notShown' in part ? part.notShown : part.problem;
  const says = [part.from, part.only && `for ${part.only}`, part.ownedBy && `${toolNames[part.ownedBy]}’s own file: edited on its card`, shown];
  const saysText = says.filter(Boolean).join(' · ');
  const folder = (path: string) => {
    const control = showInFolder(path);
    control.setAttribute('id', `${id}-folder`);
    return control;
  };
  const view = h('div.ins-part', { 'data-path': part.path },
    h('div.ins-part-line', {}, pathText(shownPath(part.path), part.path),
      h(`span.ins-part-says${'problem' in part ? '.tone-warning' : ''}`, {}, ...('problem' in part ? [icon('triangle-alert', 12), h('span', {}, saysText)] : [saysText])),
      'text' in part ? h('span.ins-part-actions', {}, press(id), folder(part.path)) : null),
    'text' in part && open ? h('pre.content.mono', { id: `${id}-text`, tabindex: '0', 'aria-label': `${fileName(part.path)} contents` }, part.text.replace(/\n$/, '')) : null,
    'text' in part && open && lineCount(part.text) > LONG_PART ? h('div.ins-part-end', {}, press(`${id}-end`)) : null);
  return view;
}

/**
 * On a harness's Instructions tab: compact blocking bar above the card whenever another tool's file, Base instructions, or an
 * orphaned draft holds typed unsaved work, settling it in place via inline review, Show/Copy, or Discard (with a quiet link to
 * its tab/page where one exists). Replaced by `#ins-blocking-review` while reviewing another tool's draft, or null while
 * `baseReviewBox` shows a blocking base review above.
 */
export function blockingDraft(file: InstructionFile, goToOther: (tool: HarnessId) => void): HTMLElement | null {
  const other = blockingOtherDraft(file.tool);
  if (!other && !baseDraftTyped()) return orphanDraft(true);
  if (!other && inlineReviewOpen()) return null;
  if (other && harnessInsUi.review === 'draft') {
    const name = fileName(other.path), stage = editor(other, file.tool);
    // Reuses `.base-review-card` (accent review frame and `focusEditor` scroll target) for an inline tool-file review too.
    return h('section.card.ins-card.base-review-card', { id: 'ins-blocking-review', 'aria-label': `Review ${name}` },
      h('header.ins-head', { id: `ins-head-${other.tool}` },
        h('div.ins-title', {}, brandMark(other.tool, 18), h('h2.tool-title', {}, `Review ${name}`), pathText(shownPath(other.path), other.path)),
        stage.actions),
      ...stage.body);
  }
  const edit = other ? state.instructionEdit! : state.baseEdit!, name = other ? fileName(other.path) : '', drafter = other ? undefined : draftedBy(state.baseEdit!);
  const ids = other ? { review: 'ins-other-review', discard: 'ins-other-discard', yes: 'ins-other-discard-yes', keep: 'ins-other-keep', edit: `ins-go-${other.tool}` }
    : { review: 'harness-base-draft-review', discard: 'harness-base-draft-discard', yes: 'harness-base-discard-yes', keep: 'harness-base-keep', edit: 'harness-base-draft-edit' };
  const openReview = () => {
    if (!other) { openBlockingBaseReview(); return; }
    harnessInsUi.review = 'draft';
    edit.confirmDiscard = false;
    rerender();
    focusEditor([`ins-save-${other.tool}`, `ins-back-${other.tool}`], `ins-head-${other.tool}`);
  };
  const drop = () => { if (other) state.instructionEdit = undefined; else state.baseEdit = undefined; };
  const text = other ? `Unsaved changes in ${name} (${toolNames[other.tool]}): save or discard them before editing here.`
    : drafter ? `${drafter}’s draft of the base instructions isn’t saved yet: ${baseDraftStale() ? 'discard' : 'save or discard'} it before editing here.`
    : 'Unsaved changes to the base instructions: save or discard them before editing here.';
  const goLabel = other ? `Go to ${toolNames[other.tool]}’s tab` : 'Go to Instructions';
  const discardFocus = savingOff() ? 'harness-tab-instructions' : `ins-edit-${file.tool}`;
  return h('div.ins-blocking-draft', { id: 'ins-blocking-draft', role: 'status' },
    edit.confirmDiscard
      ? discardConfirm(other ? name : drafter ? `${drafter}’s draft` : 'the base instructions', { discard: ids.yes, keep: ids.keep }, drafter ? 'Keep draft' : 'Keep changes',
        { run: drop, focus: discardFocus }, { run: () => { edit.confirmDiscard = false; }, focus: ids.discard }, !!drafter)
      : [icon('triangle-alert', 14, 'tone-warning'),
        h('span.ins-blocking-text', {}, text),
        h('div.ins-blocking-actions', {},
          button({ variant: 'outline', size: 'small', label: 'Review & save…', id: ids.review, onclick: openReview }),
          button({ variant: 'ghost', size: 'small', label: 'Discard…', id: ids.discard, disabled: !!acting(), onclick: askDiscard(edit, ids.keep) }),
          button({ variant: 'link', size: 'micro', label: goLabel, id: ids.edit,
            disabled: !!state.busy, onclick: () => (other ? goToOther(other.tool) : editBaseOnInstructions()) }))]);
}

/**
 * One tool's file: shown on Instructions for every tool, and on that tool's Harnesses page. `titled`: false on a harness's
 * page, where the header already names the tool, so the card leads with the file's path. `blockingBar`: true on Harnesses,
 * where `blockingDraft` / inline review sits above the card and carries the lock wording instead of repeating it in `.ins-head`.
 */
export function instructionCard(file: InstructionFile, { titled = true, blockingBar = false }: { titled?: boolean; blockingBar?: boolean } = {}) {
  const editing = draftFile() === file && !(state.page === 'instructions' && state.instructionEdit?.addition);
  // An open editor with no typed changes (or a restoring review) locks nothing: Edit elsewhere just replaces it.
  const toolDirty = !editing && toolDraftTyped();
  const otherDirty = toolDirty || baseDraftTyped();
  const readOnly = savingOff();
  const baseWhy = blockingBar ? (baseDraftStale() ? 'Discard the unsaved draft above first.' : 'Save or discard the unsaved changes above first.')
    : `Finish or cancel the base instructions ${state.baseEdit?.stage === 'review' ? 'review' : 'edit'} first.`;
  const lockedWhy = file.blocked ?? (readOnly ? 'Saving is off in this home.' : baseDraftTyped() ? baseWhy
    : !toolDirty ? undefined : !draftFile() ? 'Discard the unsaved draft above first.'
    : blockingBar ? 'Save or discard the unsaved changes above first.'
    : `Finish or cancel the ${fileName(state.instructionEdit!.from.path)} edit first.`);
  const showLocked = readOnly || (!state.instructionEdit?.addition && !((toolDirty && !draftFile()) || (blockingBar && (!!blockingOtherDraft(file.tool) || baseDraftTyped()))));
  const stage = editing ? editor(file) : resting(file, lockedWhy, showLocked);
  const fold = hooksFold(file, sessionStrip(file.tool, state.home?.pluginItems ?? [], file));
  // Esc anywhere in the card while its editor is open (the text, a button in its head) is Cancel.
  const escape = editing && state.instructionEdit!.stage === 'edit' ? escapeTo(`ins-cancel-${file.tool}`, `ins-keep-${file.tool}`) : undefined;
  return h('article.card.ins-card', { 'aria-label': `${toolNames[file.tool]} instructions`, onkeydown: escape },
    h('header.ins-head', { id: `ins-head-${file.tool}` },
      h('div.ins-title', {}, titled ? [brandMark(file.tool, 18), h('h2.tool-title', { id: `ins-title-${file.tool}`, tabindex: '-1' }, toolNames[file.tool])] : null, pathText(shownPath(file.path), file.path), fold.head,
        file.exists || editing ? null : h('span.ins-missing', {}, 'No file yet'),
        savedHere(file) ? h('span.ins-saved-group', { 'data-outcome': '' }, h('span.ins-missing.ins-saved', {}, 'Saved'),
          state.outcome!.act ? button({ variant: 'link', size: 'micro', label: 'Undo save', id: state.outcome!.act.id, attrs: { title: 'Put back the text this save replaced' }, onclick: () => state.outcome!.act!.run() }) : null) : null,
        editing ? h('span.ins-missing.ins-draft', { id: `ins-draft-${file.tool}`, hidden: !draftUnsaved() }, 'Unsaved changes') : null),
      stage.actions),
    fold.body,
    stage.body,
    file.exists && !editing ? fileDisclosure(file, file.text, 'Full file') : null,
    otherFiles(file),
    versionsList(file.versions, { id: version => `ins-load-${file.tool}-${version}`, disabled: !!acting() || readOnly || !!file.blocked || otherDirty || (editing && draftUnsaved()),
      why: editing ? 'Finish or cancel this edit first.' : lockedWhy, run: version => void loadInstructionVersion(file, version) }));
}

/**
 * What explains the files, behind one info box at the top of the page (and of a harness's Instructions tab, for its one file):
 * how they are read and saved, what the base does (with `base`), and who reads each file, with its tool's own notes.
 */
export function aboutInstructions(files: InstructionFile[], base: boolean): HTMLElement {
  return infoBox('about-instructions', 'ins-about', 'How these files are read',
    h('p', {}, 'Each tool reads its own file when a session starts. Replaced files stay in Earlier versions.'),
    base ? h('p', {}, 'Automatic sync shares edits inside a known shared section. Local lines stay in place. Compare competing edits here before syncing.') : null,
    h('ul.plain-list.info-box-files', {}, files.map(file => h('li', {}, brandMark(file.tool, 14),
      h('div', {}, h('p', {}, h('strong', {}, fileName(file.path)), ` · ${file.readers}`),
        file.notes.map(note => h('p', {}, note)),
        holdsBase(file) && !ownText(file).trim() ? h('p', {}, `No instructions of its own: ${toolNames[file.tool]} reads only the base instructions.`) : null)))));
}

/** Whether the orphaned draft's text preview is currently open in place inside `#ins-orphan`. */
let orphanShown = false;

/**
 * A draft with unsaved changes whose file is no longer on the page (its tool left this home, or another home is open):
 * it can't be saved here, so it is offered to show, copy or discard (asking first), and it stays until discarded.
 * `asBar`: true on a harness's Instructions tab, where it uses the blocking bar's frame and ink directly above the card.
 */
function orphanDraft(asBar = false) {
  const edit = state.instructionEdit;
  if (!edit || draftFile() || !toolDraftTyped()) { orphanShown = false; return null; }
  const name = fileName(edit.from.path);
  const why = edit.from.home !== state.home?.home ? 'it was opened in another home'
    : state.home && harnessPresent(state.home, edit.tool) ? `${toolNames[edit.tool]} is left out of Central Knot here`
    : `${toolNames[edit.tool]} is no longer in this home`;
  const target = harnessTabShown() === 'instructions' ? state.harness : state.instructions.data?.[0]?.tool;
  const discardFocus = !savingOff() && target ? `ins-edit-${target}` : 'harness-tab-instructions';
  const drop = () => { state.instructionEdit = undefined; orphanShown = false; };
  const tail = savingOff() ? 'Copy it to keep it, or discard it.' : 'Copy it to keep it; discard it to edit here.';
  const shown = !edit.text ? '(empty)' : /^\r?\n$/.test(edit.text) ? '(one blank line)' : edit.text.replace(/\r?\n$/, '');
  return h(asBar ? 'div.ins-blocking-draft.ins-orphan' : 'div.band.ins-orphan', { role: 'status', id: 'ins-orphan' },
    edit.confirmDiscard
      ? discardConfirm(`your draft of ${name}`, { discard: 'ins-orphan-discard-yes', keep: 'ins-orphan-keep' }, 'Keep draft',
        { run: drop, focus: discardFocus }, { run: () => { edit.confirmDiscard = false; }, focus: 'ins-orphan-discard' }, true)
      : [icon('triangle-alert', 14, 'tone-warning'),
        h(asBar ? 'span.ins-blocking-text' : 'span.band-text', {}, `Your unsaved draft of ${name} can’t be saved here: ${why}. ${tail}`),
        h('div.ins-blocking-actions', {},
          button({ variant: 'link', size: 'micro', label: orphanShown ? 'Hide' : 'Show', id: 'ins-orphan-show', attrs: { 'aria-expanded': String(orphanShown) },
            onclick: () => { orphanShown = !orphanShown; rerender(); focusFirst('ins-orphan-show'); } }),
          button({ variant: 'outline', size: 'small', icon: 'copy', label: 'Copy draft', id: 'ins-orphan-copy',
            onclick: () => void navigator.clipboard.writeText(edit.text).then(() => announce(`Copied your draft of ${name}.`), () => announce('Could not copy the draft.')) }),
          button({ variant: 'ghost', size: 'small', label: 'Discard…', id: 'ins-orphan-discard', disabled: !!acting(), onclick: askDiscard(edit, 'ins-orphan-keep') }))],
    orphanShown ? h('pre.ins-preview', { id: 'ins-orphan-text', tabindex: '0', 'aria-label': `Unsaved draft of ${name}` }, shown) : null);
}

let picking = false;

/** Only in… names every reader of a linked file. Parked drafts live in app.ts, not in the DOM. */
function additionPicker(files: InstructionFile[], active?: InstructionFile) {
  const canPick = !savingOff() && !acting() && !state.draftPick && (!state.instructionEdit || !!draftFile())
    && !state.baseEdit?.source && state.baseEdit?.stage !== 'review';
  const drafts = parkedAdditions();
  const select = (file: InstructionFile) => { picking = false; switchAddition(file); };
  return h('div.shared-options', {},
    button({ id: 'ins-only', label: active ? `Only in ${toolList([active.tool, ...active.sameFile])}…` : 'Only in…',
      variant: active ? 'secondary' : 'ghost', size: 'small', disabled: !canPick, attrs: { 'aria-expanded': String(picking), 'aria-pressed': String(!!active) },
      onclick: () => { picking = !picking; rerender(); focusFirst('ins-only'); } }),
    drafts.map(draft => {
      const file = files.find(file => file.tool === draft.tool);
      return file ? button({ variant: 'link', size: 'small', label: `Resume draft · ${toolList([file.tool, ...file.sameFile])}`, disabled: !canPick, onclick: () => select(file) })
        : h('details', {}, h('summary', {}, `${toolNames[draft.tool]} draft`), h('pre.ins-preview', {}, draft.text),
          button({ label: 'Discard draft', onclick: () => { state.additions.delete(draft.from.home + '/' + draft.tool); rerender(); } }));
    }),
    picking && canPick ? h('div.shared-picks', {}, files.filter((file, at) => !files.slice(0, at).some(other => file.sameFile.includes(other.tool)))
      .map(file => button({ size: 'small', label: toolList([file.tool, ...file.sameFile]), id: `ins-only-${file.tool}`,
        disabled: file.blocked || false, onclick: () => select(file) }))) : null);
}

function additionEditor(file: InstructionFile) {
  const stage = editor(file);
  return h('article.card.ins-card.base-card', { id: 'base-card', tabindex: '-1', 'aria-label': toolList([file.tool, ...file.sameFile]) + ' additions',
    onkeydown: state.instructionEdit?.stage === 'edit' ? escapeTo(`ins-cancel-${file.tool}`, `ins-keep-${file.tool}`) : undefined },
    h('header.ins-head', { id: 'base-head' }, h('div.ins-title', {}, brandMark(file.tool, 18),
      h('h2.tool-title', {}, toolList([file.tool, ...file.sameFile]) + ' additions'), pathText(shownPath(file.path), file.path))),
    ...stage.body, stage.actions);
}

export function instructionsPage() {
  // From the files' own read (pagedata.ts): what it found, else that it is reading or could not read.
  const files = state.instructions.data;
  if (!files || !files.length) {
    const done = state.outcome?.kind === 'saved' ? null : outcomeBand();
    const bands = done ? h('div.bands', {}, done) : null;
    return h('div.page', {}, bands, files ? noToolsState('instructions') : h('div.scroll', {}, instructionsNotRead()));
  }
  const local = state.instructionEdit?.addition ? draftFile() : undefined;
  const waiting = baseWaiting(files);
  const scope = state.base?.all ? 'All tools' : 'Selected tools';
  const goBase = state.base ? h('button.btn.link.micro.ins-go-base', { id: 'ins-go-base', type: 'button', 'aria-pressed': String(!local), onclick: () => {
    picking = false;
    if (local) { switchAddition(); return; }
    const card = document.getElementById('base-card');
    scrollIntoBox(card);
    const target = card?.querySelector<HTMLElement>('#base-review-keep:not(:disabled), #base-keep:not(:disabled)')
      ?? card?.querySelector<HTMLElement>('#shared-text:not(:disabled)')
      ?? card?.querySelector<HTMLElement>('#shared-text:not(:disabled), #base-text:not(:disabled), #base-save:not(:disabled), #base-edit:not(:disabled), #base-write:not(:disabled)')
      // Not a (?) mark: focusing one would open its card.
      ?? card?.querySelector<HTMLElement>('button:not(:disabled):not(.info-mark), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex="0"]')
      ?? card;
    target?.focus({ preventScroll: true });
  } }, h('span.ins-go-label', {}, local && baseDraftTyped() ? `Resume draft · ${scope}` : scope), waiting ? [' ', h('span.ins-go-wait.base-pill-warn', {}, waiting)] : null) : null;
  const jumpStrip = files.length > 1 ? h('nav.ins-jump-strip', { 'aria-label': 'Jump to tool instructions' },
    ...files.map(file => button({
      variant: 'link', size: 'micro', label: toolNames[file.tool], id: `ins-jump-${file.tool}`,
      onclick: () => {
        scrollIntoBox(document.getElementById(`ins-head-${file.tool}`));
        document.getElementById(`ins-title-${file.tool}`)?.focus({ preventScroll: true });
      },
    }))) : null;
  const navBar = h('div.ins-nav-bar', {}, goBase, additionPicker(files, local), jumpStrip,
    button({ id: 'ins-hooks', label: 'Session hooks', variant: 'link', size: 'small', onclick: () => showPage('hooks') }));
  return h('div.page', {}, instructionBands(), navBar,
    h('div.scroll.cards-scroll', { id: 'instructions-scroll' },
      local ? additionEditor(local) : baseCard(files),
      h('div.ins-about-line', {}, aboutInstructions(files, !!state.base), h('h2.tool-title', {}, 'What each tool reads')),
      h('div.ins-tool-cards', {}, files.map(file => instructionCard(file)))));
}

/** Shown while the files are not here yet: their read is under way, or it failed (Refresh reads again). */
export const instructionsNotRead = (): HTMLElement => h('p.empty', {}, state.instructions.state === 'failed' ? 'Instruction files could not be read.' : 'Reading instruction files…');

/**
 * The bands above instruction cards: a re-read under way, an orphaned draft, the last result (a save's own result sits on its card
 * instead), the last plugin run when its tool's rows are not open here (hookspage.ts runUnder) and, where saving is off, why.
 */
export function instructionBands(withOrphan = true): HTMLElement | null {
  const done = state.outcome?.kind === 'saved' ? null : outcomeBand();
  const run = runUnder() ? null : runBand();
  const access = state.home?.sync.access;
  const preview = access && !access.allowed ? h('div.band', { role: 'status' }, icon('lock', 14, 'tone-warning'), h('span.band-text', {}, 'Preview only: you can read these files here, but saving is off in this home.')) : null;
  const orphan = withOrphan ? orphanDraft() : null;
  const reread = state.base?.problem ? h('div.band.reread-failed', { role: 'status' }, state.base.problem) : rereadBand(state.instructions);
  return done || run || preview || orphan || reread ? h('div.bands', {}, reread, orphan, done, run, preview) : null;
}
