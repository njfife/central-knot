// Shared editor and advanced actions. sharededitor.ts owns everyday saves, conflicts and recovery.
// This file keeps the tool-specific proposals, versions, recipient list and generated drafts with their review.
// One of the person's own tools can write the first draft (INS-06): it sorts every tool's instructions into the base and what
// stays only in each tool's file, and the draft is reviewed and saved like any other base change, each file's own text included.
// Its panel (draftPanel) opens under the base's text and says, before anything runs, which tool runs, on which model, and the
// whole prompt it is sent; the text above stays as it is while the tool writes.
import { comparison, latestSync, sharedEditor, sharedTargets } from './sharededitor.ts';
import { keepLineBreaks } from './drafts.ts';
import { acting, adoptProblemReason, applyBaseChange, baseDraftStale, baseDraftTyped, baseSaveDoesSomething, blockingOtherDraft, closeDraftPick, draftFile, draftStale, draftable,
  focusEditor, focusFirst, harnessInsUi, harnessTabShown, loadBaseVersion, openDraftPick, ownEdited, ownText, parkedFor, reportInstructionDraft, rerender, savingOff, showPage, shownPath, startBaseEdit,
  startBaseFromFile, startDraft, startTakeOut, state, stopDraft, toolDraftTyped, type BaseEdit, type DraftPick } from './app.ts';
import { adoptSourceProblem, baseAction, draftedOwn, fileWithBase, linesNotCarried, readersOfFile, sameBase, splitBase } from './basetext.ts';
import { lineDiff } from './diff.ts';
import { button, checkbox, h, icon, infoMark, lockAttrs as lockAttrsFor, pathText, scrollIntoBox } from './dom.ts';
import { changeCounts, diffView, discardConfirm, escapeTo, keys, legend, previewBlock, versionsList, type Stage } from './editparts.ts';
import { brandMark } from './matrix.ts';
import { fileName, lineCount, toolList, toolNames } from './words.ts';
import { plural } from './model.ts';
import type { HarnessId, InstructionFile } from './types.ts';

/** Tool rows whose difference or file change is open, and `'matching'` while the matching-tools fold is open. */
const shown = new Set<string>();
const toggle = (key: string) => { if (shown.has(key)) shown.delete(key); else shown.add(key); rerender(); };
/** Whether an inline Harnesses base review (stored choice/update or blocking typed base draft) is currently open. */
export const inlineReviewOpen = () => harnessInsUi.review === 'base' && !!state.baseEdit && (baseDraftTyped() || state.baseEdit.stage === 'review');

// Esc innermost-first: open discard confirm answers Keep, open review closes/steps back, and open choice on Harnesses closes.
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || acting()) return;
  const edit = state.baseEdit;
  if (state.page === 'instructions' && edit?.stage === 'review') {
    event.preventDefault();
    if (edit.confirmDiscard) {
      edit.confirmDiscard = false;
      rerender();
      focusFirst('base-save', 'base-back');
    } else if (edit.source?.kind === 'own' && !ownEdited(edit) && !!state.base?.text.trim()) {
      closeOwnDraft(edit);
    } else closeOrBack(edit);
    return;
  }
  if (harnessTabShown() !== 'instructions' || !state.harness) return;
  const tool = state.harness;
  // Let this tool's own open editor/review, an orphan confirm, and another tool's blocking draft/review handle Escape first.
  const otherDraftEsc = !!blockingOtherDraft(tool) && (state.instructionEdit!.confirmDiscard || harnessInsUi.review === 'draft');
  if (state.instructionEdit?.tool === tool || otherDraftEsc || (!draftFile() && toolDraftTyped() && state.instructionEdit!.confirmDiscard)) return;
  if (edit?.confirmDiscard && (inlineReviewOpen() || baseDraftTyped())) {
    event.preventDefault();
    edit.confirmDiscard = false;
    const review = inlineReviewOpen();
    rerender();
    focusFirst(review ? 'base-save' : 'harness-base-draft-discard', 'base-back', 'harness-base-draft-review');
  } else if (inlineReviewOpen()) {
    event.preventDefault();
    closeOrBack(edit!, tool);
  } else if (harnessInsUi.choose === tool && state.instructions.data?.find(file => file.tool === tool)?.base?.state === 'edited') {
    event.preventDefault();
    harnessInsUi.choose = undefined;
    rerender();
    focusFirst(`ins-base-go-${tool}`, `ins-edit-${tool}`, 'harness-tab-instructions');
  }
});

/** The base card's own button, where focus rests once its editor closes. */
const restingFocus = () => (state.base?.text.trim() ? 'base-edit' : 'base-write');
/** Closes an unedited file-adoption draft and returns focus to the button that opened it (or resting focus if absent). */
function closeOwnDraft(edit: BaseEdit) {
  const tool = edit.source?.kind === 'own' ? edit.source.tool : undefined;
  state.baseEdit = undefined;
  rerender();
  focusFirst(tool ? `base-from-${tool}` : '', restingFocus());
}
/** The draft started as a review on the card (an edited copy, putting the base back, an update, an earlier version). A tool-written
 *  draft always opens in review too, and replacing from a file opens in review, while both stay editable. */
const startedInReview = (edit: BaseEdit) => !!edit.source && edit.source.kind !== 'own' && edit.source.kind !== 'draft';
/** The tool that wrote the draft under review, by name; undefined for any other draft. */
export const draftedBy = (edit: BaseEdit) => (edit.source?.kind === 'draft' && edit.source.tool ? toolNames[edit.source.tool] : undefined);

/** Leaves the review: collapses a blocking typed base review on Harnesses keeping the draft intact, closes a stored review, or steps back to editing. */
function closeOrBack(edit: BaseEdit, inPlaceTool?: HarnessId) {
  if (inPlaceTool && baseDraftTyped()) {
    harnessInsUi.review = undefined;
    edit.confirmDiscard = false;
    rerender();
    focusFirst('harness-base-draft-review', 'harness-base-draft-discard', `ins-edit-${inPlaceTool}`, 'harness-tab-instructions');
    return;
  }
  const closes = !!inPlaceTool || startedInReview(edit);
  // Back from "Stop sharing": the ticks as they were before it.
  if (edit.ticksBeforeStop) Object.assign(edit, { tools: edit.ticksBeforeStop, all: edit.allBeforeStop, ticksBeforeStop: undefined });
  if (inPlaceTool) harnessInsUi.review = undefined;
  if (closes) state.baseEdit = undefined; else Object.assign(edit, { stage: 'edit', conflict: undefined, confirmDiscard: false });
  rerender();
  const kind = edit.source?.kind;
  const from = kind === 'copy' ? `base-usecopy-${edit.source!.tool}` : kind === 'putBack' ? `base-restore-${edit.source!.tool}`
    : kind === 'update' ? (inPlaceTool ? `ins-base-go-${inPlaceTool}` : 'base-update') : 'base-edit';
  if (inPlaceTool) focusFirst(from, `ins-base-go-${inPlaceTool}`, `ins-edit-${inPlaceTool}`, 'harness-tab-instructions');
  else document.getElementById(closes ? from : edit.quick ? 'shared-text' : 'base-text')?.focus();
}

/** The adopt / put-back part of the save request this draft makes (the review previews with the same request). */
const requestOf = (edit: BaseEdit) => ({ adopt: edit.source?.kind === 'own' ? edit.source.tool : undefined, overwrite: edit.source?.kind === 'putBack' && edit.source.tool ? [edit.source.tool] : undefined });

/** Tools reading one physical file (linked dotfiles) are one destination: shown once, under the first of them. */
const isFirstReader = (file: InstructionFile, files: InstructionFile[]) => !files.slice(0, files.indexOf(file)).some(other => file.sameFile.includes(other.tool));
const readers = (file: InstructionFile) => readersOfFile(file.tool, file.sameFile);
const readerNames = (file: InstructionFile) => toolList(readers(file));
/** Distinct managed tools reading these physical files (a shared symlinked file counts every tool that reads it). */
const toolCount = (list: InstructionFile[]) => new Set(list.flatMap(readers)).size;

/** What saving the draft does to one destination's file: the new text, and a sentence saying so. Undefined: not involved. */
function planFor(file: InstructionFile, edit: BaseEdit): { next: string; says: string; /** In a tool's draft: the own text the file keeps, shown under its row. */ keeps?: string } | undefined {
  const chosen = !!(edit.all || readers(file).some(tool => edit.tools.includes(tool))) && !!edit.text.trim();
  // Involved when it gets the base now, or (not chosen) when it got it before or still holds a block it can lose; a missing file
  // is never created to take a block out.
  const canLoseBlock = file.exists && (file.base?.chosen || file.base?.copy !== undefined);
  if (!chosen && !canLoseBlock) return undefined;
  const name = fileName(file.path);
  if (file.blocked) return { next: file.text, says: file.blocked };
  const { own, copy } = splitBase(file.text);
  const action = baseAction(readers(file), requestOf(edit));
  // A draft a tool wrote also says what stays only in this file: that becomes its own text.
  const drafted = chosen ? draftedOwn(readers(file), edit.own) : undefined;
  const planned = fileWithBase(file.text, edit.text, { chosen, held: file.base, action, own: drafted });
  if ('left' in planned) return { next: file.text, says: chosen
    ? `Edited copy left as it is. Choose what to do with ${name} after saving.`
    : `Left as it is, block included: its copy of the base was edited in ${name}, so Central Knot doesn’t take it out.` };
  const { next } = planned;
  const says = (text: string) => ({ next, says: text });
  if (next === file.text) return says(chosen ? 'No change: it already has these base instructions.' : 'No change: the base isn’t in this file.');
  if (!chosen) return says(own.trim() ? 'Stops getting base updates: the base instructions come out, and its own instructions stay.'
    : `Stops getting base updates. The text stays in ${name} as ${readerNames(file)}’s own instructions, since the file would otherwise be empty; edit ${name} if you don’t want it.`);
  if (action === 'putBack') return says(`Its edited copy of the base is replaced by the base. The edited text is kept under ${toolNames[file.tool]}’s Earlier versions.`);
  if (!file.exists) return says('Created, holding only the base instructions.');
  // A draft's row shows the lines the file keeps, so the sentence only counts them.
  if (drafted !== undefined) return { next, keeps: drafted, says: drafted.trim() ? `Its own instructions become ${plural(lineCount(drafted), 'line')}, then the base:` : `No instructions of its own: ${name} will hold only the base.` };
  if (copy === undefined && file.base?.leftPlain) return says('Its plain copy of the base goes back into the base block, so it isn’t there twice.');
  if (action === 'adopt') {
    const who = readerNames(file), reads = readers(file).length === 1 ? 'reads' : 'read';
    if (copy !== undefined) {
      if (sameBase(own, edit.text) && sameBase(copy, edit.text))
        return says(`Its local ${plural(lineCount(own), 'line')} move into the shared section, removing the duplicate. The file as it was stays under Earlier versions.`);
      if (sameBase(own, edit.text))
        return says(`Its local ${plural(lineCount(own), 'line')} replace the shared section (the previous shared text leaves ${name}).`);
      if (lineDiff(own, edit.text).some(line => line.kind === 'removed'))
        return says(`${name} will hold only Shared instructions: its local ${plural(lineCount(own), 'line')} replace the shared section with your edits, so removed lines and the previous shared text leave the file. The file as it was stays under Earlier versions.`);
      return says(`Its local ${plural(lineCount(own), 'line')} replace the shared section, with what you added. The file as it was stays under Earlier versions.`);
    }
    return says(sameBase(own, edit.text) ? `Its ${plural(lineCount(own), 'line')} move into the shared section, so ${who} ${reads} the same as now. The file as it was stays under Earlier versions.`
      : lineDiff(own, edit.text).some(line => line.kind === 'removed')
        ? `${name} will hold only Shared instructions: its ${plural(lineCount(own), 'line')} move into it with your edits, so lines you took out of the draft leave the file. The file as it was stays under Earlier versions.`
        : `Its ${plural(lineCount(own), 'line')} move into the shared section, with what you added. The file as it was stays under Earlier versions.`);
  }
  // Its own text already says what the base says (as when the base started from another tool with the same file): it stays, so
  // the tool reads it twice until that own text is edited out.
  if (copy === undefined && own.trim() && sameBase(own, edit.text))
    return says(`Added after its own ${plural(lineCount(own), 'line')}, which already say the same, so ${readerNames(file)} ${readers(file).length === 1 ? 'reads' : 'read'} them twice. Edit ${name} after saving to remove the duplicate.`);
  if (copy === undefined) return says(own.trim() ? `Added after its own ${plural(lineCount(own), 'line')}.` : 'The base instructions are added.');
  return says(own.trim() ? 'Its copy of the base is updated. Its own instructions stay.' : 'Its copy of the base is updated.');
}

/** The base editor: its text, the tools that get it, and Review / Cancel (with a discard question for a typed draft). */
function editView(files: InstructionFile[], edit: BaseEdit): Stage {
  // Read as the person types: the editor isn't redrawn on each key.
  const empty = () => !edit.text.trim();
  const ownStale = () => edit.source?.kind === 'own' && baseDraftStale(edit);
  const reviewable = () => baseSaveDoesSomething(edit) && !(edit.source?.kind === 'own' && empty()) && !ownStale();
  const hint = () => (ownStale() ? 'This source file changed. Cancel and open it again.' : reviewable() ? keys() : empty() ? 'Write the base instructions to review them.' : 'Make a change to review it.');
  const area = h('textarea.ins-text', { id: 'base-text', spellcheck: 'false', 'aria-label': 'Edit the base instructions', disabled: !!acting() || ownStale(),
    placeholder: 'Write what every tool should know, in Markdown. For example:\n# How I like to work\n- Explain changes before making them',
    oninput: (event: Event) => {
      const target = event.target as HTMLTextAreaElement;
      edit.text = keepLineBreaks(state.base?.text ?? '', target.value);
      reportInstructionDraft();
      // Typing answers an open discard question with "keep editing": it goes, and the caret stays where it was (dom.ts keepSelection).
      if (edit.confirmDiscard) { edit.confirmDiscard = false; rerender(); return; }
      // Said as you type, without redrawing the editor.
      const review = document.getElementById('base-review') as HTMLButtonElement | null;
      if (review) review.disabled = !reviewable();
      const line = document.getElementById('base-hint');
      if (line) line.textContent = hint();
    },
    onkeydown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && reviewable()) { event.preventDefault(); edit.stage = 'review'; rerender(); document.getElementById('base-save')?.focus(); }
    } }) as HTMLTextAreaElement;
  area.value = edit.text;
  area.rows = Math.min(30, Math.max(6, lineCount(edit.text) + 3));
  const from = edit.source?.tool ? files.find(file => file.tool === edit.source!.tool) : undefined;
  const hasBase = !!state.base?.text.trim();
  const ownNote = from && edit.source?.kind === 'own' ? (hasBase
    ? `${fileName(from.path)}’s ${from.base?.copy !== undefined ? 'local ' : ''}instructions will replace Shared instructions for the tools you choose. The current shared instructions stay in Earlier versions, and other tools’ local instructions stay in place.`
    : `${fileName(from.path)}’s instructions move into Shared instructions: ${readerNames(from)} still ${readers(from).length === 1 ? 'reads' : 'read'} them, now from the shared section, and the tools you choose get them too. A line meant only for ${readerNames(from)} can go back into its own instructions after saving.`)
    : undefined;
  const body = h('div.ins-editor', {},
    ownNote ? h('p.ins-note', {}, icon('info', 13, 'tone-muted'), h('span', {}, ownNote)) : null,
    draftedBy(edit) ? h('p.ins-note', {}, icon('wand-sparkles', 13, 'tone-muted'), h('span', {}, `${draftedBy(edit)}’s draft. Change anything, then Review changes.`)) : null,
    staleNote(edit),
    draftedBy(edit) ? h('h3.base-subhead', {}, 'The base, for every tool') : null,
    area,
    draftedOwnEditors(files, edit),
    h('fieldset.base-tools', {}, h('legend', {}, 'Shared instructions go to'),
      checkbox({ id: 'base-all', checked: !!edit.all, disabled: !!acting() || ownStale(), onchange: checked => {
        edit.all = checked;
        edit.confirmDiscard = false;
        if (checked) edit.tools = [...new Set([...edit.tools, ...files.map(file => file.tool)])];
        rerender();
      } }, 'All tools, including future tools'),
      files.filter(file => isFirstReader(file, files)).map(file => checkbox({ id: `base-tool-${file.tool}`, checked: !!edit.all || edit.tools.includes(file.tool), disabled: !!acting() || ownStale(), onchange: checked => {
        // One file read by several tools is ticked or unticked for all of them.
        edit.all = false;
        const group = readers(file);
        // Listed tools not found in this home right now stay listed.
        const absent = edit.tools.filter(tool => !files.some(entry => entry.tool === tool));
        edit.tools = [...absent, ...files.map(entry => entry.tool).filter(tool => group.includes(tool) ? checked : edit.tools.includes(tool))];
        edit.confirmDiscard = false; rerender();
      } }, ...readers(file).map(tool => brandMark(tool, 14)), h('span', {}, readerNames(file)), h('span.base-file', {}, fileName(file.path), file.sameFile.length ? ' (one file)' : '', file.exists ? '' : ' (new file)')))));
  const actions = edit.confirmDiscard
      ? h('div.ins-actions', {}, discardConfirm(draftedBy(edit) ? `${draftedBy(edit)}’s draft` : 'the base instructions', { discard: 'base-discard', keep: 'base-keep' }, 'Keep editing',
        { run: () => { state.baseEdit = undefined; }, focus: restingFocus() }, { run: () => { edit.confirmDiscard = false; }, focus: 'base-text' }, !!draftedBy(edit)))
      : h('div.ins-actions', {},
        button({ variant: 'primary', size: 'small', label: 'Review changes', id: 'base-review', disabled: !!acting() || !reviewable(), onclick: () => { edit.stage = 'review'; rerender(); document.getElementById('base-save')?.focus(); } }),
        button({ variant: 'ghost', size: 'small', label: draftedBy(edit) ? 'Discard the draft' : 'Cancel', id: 'base-cancel', disabled: !!acting(), onclick: () => {
          if (baseDraftTyped()) { edit.confirmDiscard = true; rerender(); document.getElementById('base-keep')?.focus(); return; }
          closeOwnDraft(edit);
        } }),
        h('span.ins-locked', { id: 'base-hint' }, hint()),
        state.base?.tools.length && !draftedBy(edit) && edit.source?.kind !== 'own' ? button({ variant: 'link', size: 'micro', label: 'Stop sharing with every tool…', id: 'base-stop', disabled: !!acting(), attrs: { title: 'Review what stopping does to each tool’s file; each tool’s own instructions stay' },
          onclick: () => { Object.assign(edit, { ticksBeforeStop: edit.tools, allBeforeStop: edit.all, all: false, tools: [], stage: 'review', confirmDiscard: false }); rerender(); document.getElementById('base-save')?.focus(); } }) : null);
  return { actions, body: [body] };
}

/** Said where a tool-written or file-adopted draft is shown, once a file it read holds something else: an unedited draft can't be saved. */
function staleNote(edit: BaseEdit) {
  const stale = draftStale(edit);
  if (!stale.files.length && !stale.gone.length && !stale.base) return null;
  if (edit.source?.kind === 'own') {
    const file = stale.files[0];
    const problem = file ? adoptSourceProblem(file) : 'missing';
    const why = problem ? adoptProblemReason(file, stale.gone[0], problem)
      : `${fileName(file!.path)} changed after it was loaded`;
    const tail = ownEdited(edit)
      ? (edit.stage === 'review' ? 'Your edited draft is kept; review the file changes below before saving.' : 'Your edited draft is kept; review the file changes before saving.')
      : 'Cancel and open it again.';
    return h('p.ins-note.ins-warn', { id: 'base-draft-stale' }, icon('triangle-alert', 13, 'tone-warning'),
      h('span', {}, `${why}. ${tail}`));
  }
  const files = stale.files.map(file => file.tool);
  const what = [...(stale.base ? ['the base instructions'] : []), ...(files.length ? [`${toolList(files)}’s ${files.length === 1 ? 'file' : 'files'}`] : [])].join(' and ');
  return h('p.ins-note.ins-warn', { id: 'base-draft-stale' }, icon('triangle-alert', 13, 'tone-warning'),
    h('span', {}, `${what.charAt(0).toUpperCase()}${what.slice(1)} changed after this draft was written, so the draft knows nothing of what is new there and can’t be saved. Discard it and have it written again.`));
}

/** In a draft a tool wrote: what stays only in each tool's file, to change like the base above it. An unticked tool's file
 *  stays as it is, so it has nothing to edit here. */
function draftedOwnEditors(files: InstructionFile[], edit: BaseEdit) {
  const sorted = files.filter(file => isFirstReader(file, files) && draftedOwn(readers(file), edit.own) !== undefined);
  if (!draftedBy(edit) || !sorted.length) return null;
  return h('div.base-own-list', {}, h('h3.base-subhead', {}, 'Each tool’s own instructions'),
    sorted.map(file => {
      const ticked = readers(file).some(tool => edit.tools.includes(tool));
      const key = readers(file).find(tool => edit.own?.[tool] !== undefined)!;
      const label = h('label.base-own-label', { for: `base-own-${file.tool}` }, readers(file).map(tool => brandMark(tool, 14)), h('strong', {}, readerNames(file)), h('span.base-file', {}, fileName(file.path)));
      if (!ticked) return h('div.base-own', {}, label, h('p.base-explain', {}, `Not ticked below, so its own instructions stay as they are.`));
      const area = h('textarea.ins-text.base-own-text', { id: `base-own-${file.tool}`, spellcheck: 'false', disabled: !!acting(), placeholder: `Nothing only for ${readerNames(file)}: its file will hold only the base.`,
        oninput: (event: Event) => { edit.own = { ...edit.own, [key]: (event.target as HTMLTextAreaElement).value }; } }) as HTMLTextAreaElement;
      area.value = edit.own![key]!;
      area.rows = Math.min(16, Math.max(3, lineCount(area.value) + 1));
      return h('div.base-own', {}, label, area);
    }));
}

/** A review's headline, its Save label, and the result sentence once saved (given the files written), for where the draft came from. */
function reviewWords(files: InstructionFile[], edit: BaseEdit, writes: InstructionFile[], putBackFile: string, inPlace = false) {
  const before = state.base?.text ?? '';
  const { text: counts } = changeCounts(lineDiff(before, edit.text));
  const writesText = writes.length === 1 ? fileName(writes[0].path) : `${writes.length} files`;
  const sourceFile = edit.source?.tool ? files.find(file => file.tool === edit.source!.tool) : undefined;
  const from = edit.source?.tool ? toolNames[edit.source.tool] : '';
  const owner = sourceFile ? readerNames(sourceFile) : from;
  const saved = (lead: string) => (written: string) => `${lead}${written ? ` in ${written}` : ''}.`;
  const kind = edit.source?.kind;
  if (kind === 'putBack') return { title: `Put the base instructions back in ${putBackFile}.`, save: `Put the base back in ${putBackFile}`,
    // Said only when it was written; otherwise the note after it says why not.
    done: (written: string) => (written ? `The base instructions are back in ${putBackFile}. The edited copy is under ${from}’s Earlier versions.` : `${putBackFile} was not changed.`) };
  if (kind === 'update') return { title: '', save: `Update ${writesText}`, done: (written: string) => `Updated ${written || 'nothing'} with the base instructions.` };
  const save = writes.length ? `Save and update ${writesText}` : 'Save';
  if (kind === 'version') return { title: `Going back to earlier base instructions: ${counts || 'the same text'}.`, save, done: saved('The earlier base instructions are back') };
  if (kind === 'copy') return { title: `Using ${from}’s edited copy as the base instructions: ${counts}.`, save,
    done: (written: string) => `${owner}’s copy is now the base.${written ? ` ${written} updated.` : ''}` };
  if (draftedBy(edit)) return { title: `${draftedBy(edit)}’s draft. Check it, then save.`, save, done: saved('Base instructions saved') };
  if (kind === 'own') {
    if (!edit.text.trim()) return { title: 'Write Shared instructions before saving.', save: 'Save', done: saved('Shared instructions saved') };
    const sourceName = sourceFile ? fileName(sourceFile.path) : from;
    const localWord = sourceFile?.base?.copy !== undefined ? 'local ' : '';
    const replacing = !!before.trim() && !sameBase(before, edit.text);
    const stopping = !edit.all && !edit.tools.length && !!state.base?.tools.length;
    if (replacing && stopping) {
      return {
        title: `Replace Shared instructions with ${sourceName}’s ${localWord}instructions and stop sharing with every tool: ${counts}.`,
        save: 'Replace and stop sharing',
        done: (written: string) => `Shared instructions replaced from ${sourceName} and no longer shared${written ? `; ${written} updated` : ''}.`,
      };
    }
    if (replacing) {
      return {
        title: `Replace Shared instructions with ${sourceName}’s ${localWord}instructions: ${counts}.`,
        save: writes.length ? `Replace and update ${writesText}` : 'Replace Shared instructions',
        done: (written: string) => `Shared instructions replaced from ${sourceName}${written ? ` in ${written}` : ''}.`,
      };
    }
    if (before.trim() && !stopping) {
      if (!writes.length) {
        return {
          title: `${sourceName}’s ${localWord}instructions already match Shared instructions.`,
          save,
          done: saved('Shared instructions saved'),
        };
      }
      return {
        title: `Move ${sourceName}’s ${localWord}instructions into Shared instructions (the shared text stays the same).`,
        save,
        done: (written: string) => saved('Shared instructions saved')(written) + (sourceName ? ` ${sourceName}’s instructions are now shared.` : ''),
      };
    }
    if (!before.trim()) {
      return {
        title: `${inPlace ? '' : `Start Shared instructions from ${sourceName}: `}${plural(lineCount(edit.text), 'line')}.`,
        save,
        done: (written: string) => saved('Shared instructions saved')(written) + (sourceName && writes.length ? ` ${sourceName}’s instructions are now shared.` : ''),
      };
    }
  }
  if (!edit.all && !edit.tools.length && state.base?.tools.length) return { title: 'Stop sharing the base with every tool. Each file below says what stays in it; the base is kept here for later.',
    save, done: (written: string) => `Stopped sharing the base instructions${written ? `; ${written} no longer ${written.includes(' and ') ? 'get' : 'gets'} them` : ''}. The base is kept here for later.` };
  const title = !before.trim() ? `${inPlace ? '' : 'Review the base instructions: '}${plural(lineCount(edit.text), 'line')}.`
    : edit.text === before ? `${inPlace ? 'The' : 'Review: the'} base instructions stay the same; the tools that get them change.`
    : `${inPlace ? '' : 'Review the base instructions: '}${counts}.`;
  return { title, save, done: saved('Base instructions saved') };
}

/** Clears per-review fold state so each newly opened review starts folded cleanly. */
const clearReviewShown = () => { for (const key of [...shown]) if (key.startsWith('plan-') || key.startsWith('lost-')) shown.delete(key); };

/** Why writing to the base is locked right now, shared by Base instructions, its review, and Harnesses' inline controls. */
function baseLock(files: InstructionFile[]) {
  const toolDraft = toolDraftTyped() ? state.instructionEdit : undefined;
  const why = savingOff() ? 'Saving is off in this home.'
    : !toolDraft ? undefined
    : files.some(file => file.tool === toolDraft.tool) ? `Finish or cancel the ${fileName(toolDraft.from.path)} edit first.`
    : 'Discard the unsaved draft above first.';
  return { why, locked: !!acting() || !!why, attrs: lockAttrsFor(why) };
}

/** Update review draft and hover shared by the review view and both Update openers. */
const updateHover = 'Review the changes to these files';
const updateDraft = (): BaseEdit | undefined => (state.base ? { text: state.base.text, hash: state.base.hash, all: state.base.all, tools: state.base.tools, stage: 'review', source: { kind: 'update' } } : undefined);
/** Destination plans a review shows and writes, shared by reviewView and Update openers. */
function reviewPlans(files: InstructionFile[], edit: BaseEdit) {
  const kind = edit.source?.kind;
  const all = files.filter(file => isFirstReader(file, files) && (kind !== 'putBack' || file.tool === edit.source!.tool))
    .map(file => ({ file, plan: planFor(file, edit) })).filter(entry => entry.plan);
  const writes = all.filter(entry => entry.plan!.next !== entry.file.text);
  return { writes, plans: kind === 'update' ? writes : all };
}
/** Files an Update review writes (chosen files behind the base plus any unchosen file holding a removable base block). */
const updateWrites = (files: InstructionFile[], edit = updateDraft()) => (edit ? reviewPlans(files, edit).writes.map(entry => entry.file) : []);

function reviewView(files: InstructionFile[], edit: BaseEdit, inPlaceTool?: HarnessId): Stage {
  const before = state.base?.text ?? '';
  const diff = lineDiff(before, edit.text);
  // Putting the base back concerns one file, and an update only the files it writes; other reviews list each file involved.
  const kind = edit.source?.kind;
  const { writes, plans } = reviewPlans(files, edit);
  const putBackFile = kind === 'putBack' ? fileName(plans[0]?.file.path ?? '') : '';
  const { title, save, done } = reviewWords(files, edit, writes.map(entry => entry.file), putBackFile, !!inPlaceTool);
  const lock = baseLock(files);
  const stale = baseDraftStale(edit);
  const emptyOwn = kind === 'own' && !edit.text.trim();
  const replacingBase = kind === 'own' && !!before.trim() && !emptyOwn && !sameBase(before, edit.text);
  const sourceFile = kind === 'own' && edit.source?.tool ? files.find(file => file.tool === edit.source!.tool) : undefined;
  const sourceExcluded = !!sourceFile && !edit.all && !readers(sourceFile).some(tool => edit.tools.includes(tool));
  const noOpOwn = kind === 'own' && !!before.trim() && !emptyOwn && sameBase(before, edit.text) && !writes.length;
  const saveWhy = stale ? (kind === 'own' ? 'The source file changed or is missing. Cancel and open it again.' : 'Something changed after this draft was written. Discard it and have it written again.')
    : emptyOwn ? 'Write shared instructions before saving.'
    : noOpOwn ? (sourceExcluded ? `${fileName(sourceFile.path)} already matches Shared instructions and isn’t in the selected tools.` : 'Nothing changes.')
    : lock.why;
  const saveDisabled = lock.locked || stale || noOpOwn || emptyOwn;
  const backLabel = startedInReview(edit) ? 'Cancel' : inPlaceTool && baseDraftTyped() ? 'Close review'
    : draftedBy(edit) ? 'Edit the draft'
    : kind === 'own' && before.trim() ? 'Edit before replacing'
    : 'Back to editing';
  const uneditedOwn = kind === 'own' && !ownEdited(edit) && !inPlaceTool;
  const backDisabled = !!acting() || (uneditedOwn && stale);
  const body = h('div.ins-editor', {},
    title ? h('p.ins-review-title', {}, title) : null,
    replacingBase ? h('p.base-explain', {}, 'The current Shared instructions stay under Earlier versions, and this change can be undone.') : null,
    sourceExcluded ? h('p.base-explain', {}, `${fileName(sourceFile.path)} stays as ${readerNames(sourceFile)}’s local file because ${readerNames(sourceFile)} ${readers(sourceFile).length === 1 ? 'isn’t' : 'aren’t'} in the selected tools${inPlaceTool ? '.' : `; use ${backLabel} to include it.`}`) : null,
    edit.conflict ? h('p.ins-note.ins-warn', {}, icon('triangle-alert', 13, 'tone-warning'), h('span', {}, `${edit.conflict} This review now shows things as they are.`)) : null,
    staleNote(edit),
    // A first base has nothing to compare with: it is shown as it is. A changed one shows what changes.
    emptyOwn || (kind === 'own' && sameBase(before, edit.text)) || edit.text === before ? null
      : before.trim() ? [legend(replacingBase ? 'Shared instructions now' : 'the base now', replacingBase ? 'Shared instructions after saving' : 'the base after saving'), diffView('base-changes', diff, !!edit.fullDiff, () => { edit.fullDiff = true; rerender(); }, 'Changes to the base instructions')]
      : [h('h3.base-subhead', {}, 'The base, for every tool'), ...previewBlock(edit.text, 'base-new', 'The base instructions', 'base-new-more')],
    plans.length ? null : h('p.ins-empty', {}, 'No tool is chosen, so no file changes. The base instructions are kept here for later.'),
    h('ul.plain-list.base-plan', {}, plans.map(({ file, plan }) => {
      const key = `plan-${file.tool}`;
      const changes = plan!.next !== file.text;
      return h('li.base-plan-row', {},
        h('div.base-plan-line', {}, readers(file).map(tool => brandMark(tool, 14)), h('strong', {}, readerNames(file)), h('span.base-file', {}, fileName(file.path)), h('span.base-plan-says', {}, plan!.says),
          changes ? button({ variant: 'link', size: 'micro', label: shown.has(key) ? 'Hide changes' : 'Show changes', id: `base-${key}`, attrs: { 'aria-expanded': String(shown.has(key)) }, onclick: () => toggle(key) }) : null),
        changes && shown.has(key) ? [legend(`${fileName(file.path)} now`, 'after saving'), diffView(`base-${key}-changes`, lineDiff(file.text, plan!.next), shown.has(`${key}-all`), () => { shown.add(`${key}-all`); rerender(); }, `Changes to ${fileName(file.path)}`)] : null,
        plan!.keeps?.trim() ? previewBlock(plan!.keeps, `keeps-${file.tool}`, `What ${fileName(file.path)} keeps of its own`, `base-keeps-more-${file.tool}`) : null,
        changes ? notCarried(file, edit) : null);
    })));
  // While the discard question is open it is the only decision on screen.
  const discardFocus = inPlaceTool ? (savingOff() ? 'harness-tab-instructions' : `ins-edit-${inPlaceTool}`) : restingFocus();
  const actions = edit.confirmDiscard
      ? h('div.ins-actions', {}, discardConfirm(draftedBy(edit) ? `${draftedBy(edit)}’s draft` : 'the base instructions', { discard: 'base-review-discard-yes', keep: 'base-review-keep' }, 'Keep reviewing',
        { run: () => { state.baseEdit = undefined; if (inPlaceTool) harnessInsUi.review = undefined; }, focus: discardFocus },
        { run: () => { edit.confirmDiscard = false; }, focus: saveDisabled ? 'base-back' : 'base-save' }, !!draftedBy(edit)))
      : h('div.ins-actions', {},
        button({ variant: 'primary', size: 'small', label: save, id: 'base-save', disabled: saveDisabled,
          attrs: { ...(lockAttrsFor(saveWhy) ?? {}), ...(kind === 'own' ? { onkeydown: (event: KeyboardEvent) => { if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault(); } } : {}) },
          onclick: (event: MouseEvent) => {
            if (kind === 'own' && event && event.detail > 1) return;
            // Exactly the files listed above, plus an unedited excluded source file, as they were when listed: anything else changed since stops the save.
            const seenFiles = kind === 'own' && !ownEdited(edit) && sourceFile && !plans.some(({ file }) => file.tool === sourceFile.tool)
              ? [...plans.map(({ file }) => file), sourceFile] : plans.map(({ file }) => file);
            const seen = Object.fromEntries(seenFiles.map(file => [file.tool, { path: file.path, hash: file.hash, ...(file.location ? { location: file.location } : {}) }]));
            const tools = edit.all ? [...new Set([...edit.tools, ...files.map(file => file.tool)])] : edit.tools;
            void applyBaseChange({ text: edit.text, ...(edit.all !== undefined ? { all: edit.all } : {}), tools: edit.text.trim() ? tools : [], seen, ...requestOf(edit), ...(draftedBy(edit) ? { own: edit.own } : {}) }, done);
          } }),
        button({ variant: 'ghost', size: 'small', label: backLabel, id: 'base-back', disabled: backDisabled, attrs: lockAttrsFor(uneditedOwn && stale ? saveWhy : undefined),
          onclick: () => closeOrBack(edit, inPlaceTool) }),
        startedInReview(edit) ? null : button({ variant: 'ghost', size: 'small', label: uneditedOwn ? 'Cancel' : draftedBy(edit) ? 'Discard the draft' : 'Discard changes', id: 'base-review-discard', disabled: !!acting(),
          onclick: () => {
            if (uneditedOwn) { closeOwnDraft(edit); return; }
            edit.confirmDiscard = true; rerender(); document.getElementById('base-review-keep')?.focus();
          } }));
  return { actions, body: [body] };
}

/**
 * Under a file a tool's draft sorted: its lines that the draft carries nowhere word for word, neither in the base nor in what
 * it kept for the file. The tool was asked to lose nothing, and this shows where to look in case it did.
 */
function notCarried(file: InstructionFile, edit: BaseEdit) {
  const drafted = readers(file).some(tool => edit.tools.includes(tool)) ? draftedOwn(readers(file), edit.own) : undefined;
  if (drafted === undefined) return null;
  const lines = linesNotCarried(splitBase(file.text).own, edit.text, drafted);
  if (!lines.length) return null;
  const key = `lost-${file.tool}`;
  // Said quietly: a draft that merges what files share rewords lines as a matter of course.
  return [h('p.base-explain.base-not-carried', {}, icon('info', 13, 'tone-muted'),
    h('span', {}, lines.length === 1 ? `1 line of ${fileName(file.path)} isn’t in the draft as written. It may be reworded or left out.` : `${lines.length} lines of ${fileName(file.path)} aren’t in the draft as written. They may be reworded or left out.`),
    button({ variant: 'link', size: 'micro', label: `${shown.has(key) ? 'Hide' : 'Show'} ${lines.length === 1 ? 'it' : 'them'}`, id: `base-${key}`, attrs: { 'aria-expanded': String(shown.has(key)) }, onclick: () => toggle(key) })),
    shown.has(key) ? h('pre.ins-preview', { tabindex: '0', 'aria-label': `Lines of ${fileName(file.path)} not in the draft as written` }, lines.join('\n')) : null];
}

/**
 * The panel that sets up a draft, under the base's text in place of the card's actions: the tool whose command line runs (a
 * choice when there are several), the model it is asked for, what it does and doesn't do, and the whole prompt it is sent,
 * selectable; then Start and Cancel. While the tool writes, the same panel says so and offers Stop.
 */
function draftPanel(pick: DraftPick): HTMLElement {
  const drafters = state.base?.drafters ?? [];
  const writing = state.drafting;
  const name = toolNames[pick.tool];
  return h('section.draft-panel', { id: 'base-draft-panel', 'aria-label': 'Draft with a tool', onkeydown: writing ? undefined : escapeTo('base-draft-cancel', 'base-draft-cancel') },
    h('h3.base-subhead', {}, 'Draft with a tool'),
    h('p.base-explain', {}, `A tool sorts your instruction files: what every tool should get becomes the base, and the rest stays in each tool’s file. Central Knot runs ${name}’s command line once, in an empty folder, and sends it the prompt below. It writes a draft and changes nothing: your files change only when you review the draft and save it.`),
    drafters.length > 1 ? h('fieldset.draft-tools', { disabled: !!writing }, h('legend', {}, 'The tool that writes it'),
      drafters.map(tool => h('label.draft-tool', {}, h('input', { type: 'radio', name: 'draft-tool', id: `base-draft-by-${tool}`, checked: tool === pick.tool,
        // A model is one tool's name for it: another tool starts on its own default.
        onchange: () => { Object.assign(pick, { tool, model: '' }); rerender(); document.getElementById(`base-draft-by-${tool}`)?.focus(); } }), brandMark(tool, 14), h('span', {}, toolNames[tool])))) : null,
    h('label.draft-model', { for: 'base-draft-model' }, 'Model'),
    h('div.draft-model-line', {},
      h('input.draft-model-input', { id: 'base-draft-model', type: 'text', value: pick.model, spellcheck: 'false', placeholder: `${name}’s default`, disabled: !!writing,
        oninput: (event: Event) => { pick.model = (event.target as HTMLInputElement).value; } }),
      h('span.base-explain', {}, 'Passed as --model, by the name the tool knows it by. Empty: the tool’s own default.')),
    h('p.base-subhead', {}, 'The prompt it is sent'),
    h('pre.ins-preview.draft-prompt', { id: 'base-draft-prompt', tabindex: '0', 'aria-label': 'The prompt it is sent' }, pick.prompt),
    pick.problem ? h('p.ins-note.ins-warn', { id: 'base-draft-problem', role: 'alert', tabindex: '-1' }, icon('triangle-alert', 13, 'tone-warning'), h('span', {}, pick.problem)) : null,
    writing ? h('p.ins-review-title.base-writing', { role: 'status' }, icon('refresh-cw', 14, 'spin tone-muted'), `${toolNames[writing]} is writing a draft of the base instructions. This can take a minute or two.`) : null,
    h('div.ins-actions', {}, writing ? button({ variant: 'outline', size: 'small', label: 'Stop', id: 'base-draft-stop', onclick: stopDraft })
      : [button({ variant: 'primary', size: 'small', label: 'Start', id: 'base-draft-start', disabled: acting() ?? false, onclick: () => void startDraft() }),
        button({ variant: 'ghost', size: 'small', label: 'Cancel', id: 'base-draft-cancel', onclick: closeDraftPick })]));
}

/** The choice for an edited base copy, shared by Base instructions' row and Harnesses' inline strip. */
function editedChoice(file: InstructionFile, locked: boolean, lockAttrs: Record<string, string> | undefined) {
  if (!state.base) return null;
  const base = file.base!, name = fileName(file.path), owner = readerNames(file), key = `copy-${file.tool}`, open = shown.has(key);
  return h('div.base-choice', {},
    h('p.base-explain', {}, `Changed outside Central Knot, so ${name} was left as it is.`),
    h('div.base-diff-bar', {},
      button({ variant: 'link', size: 'micro', label: open ? 'Hide the difference' : 'See the difference',
        id: `base-diff-${file.tool}`, attrs: { 'aria-expanded': String(open) }, onclick: () => toggle(key) }),
      open ? legend('the base', `${name}’s copy`) : null),
    open ? diffView(`base-copy-changes-${file.tool}`, lineDiff(state.base.text, base.copy ?? ''), true, () => {}, `${name}’s copy compared with the base`) : null,
    h('div.ins-actions', {},
      // An emptied copy can't be the base (an empty base shares nothing): only replacing it with the base is offered.
      base.copy?.trim() && base.issue !== 'markers' ? button({ variant: 'outline', size: 'small', label: `Make ${owner}’s copy the base…`, id: `base-usecopy-${file.tool}`, disabled: locked,
        attrs: lockAttrs ?? { title: `Review making ${owner}’s copy the base for every tool. Shows the change first, keeps the replaced text under Earlier versions, and can be undone.` },
        onclick: () => startBaseEdit({ text: base.copy ?? '', tools: state.base!.tools, stage: 'review', source: { kind: 'copy', tool: file.tool } }) }) : null,
      button({ variant: 'outline', size: 'small', label: `Replace ${owner}’s copy with the base…`, id: `base-restore-${file.tool}`, disabled: locked,
        attrs: lockAttrs ?? { title: `Review replacing ${owner}’s edited copy in ${name} with the base. Shows the change first, keeps the replaced text under Earlier versions, and can be undone.` },
        onclick: () => startBaseEdit({ text: state.base!.text, tools: state.base!.tools, stage: 'review', source: { kind: 'putBack', tool: file.tool } }) })));
}

/** One chosen tool on the resting card: whether its file has the base as it is now, and the choice when it was edited there. */
function toolRow(file: InstructionFile, locked: boolean, lockAttrs: Record<string, string> | undefined) {
  const base = file.base!;
  const name = fileName(file.path);
  const owner = readerNames(file);
  const status = file.blocked || base.issue === 'markers' || base.issue === 'unknown' && base.state === 'same'
    ? h('span.base-state.base-edited', {}, file.blocked ? 'Unavailable' : 'Check this section')
    : base.state === 'same' ? h('span.base-state', {}, icon('check', 13, 'tone-success'), 'Matches the base')
    : base.state === 'edited' ? h('span.base-state.base-edited', {}, icon('triangle-alert', 13, 'tone-warning'), `Edited in ${name}`)
    : h('span.base-state', {}, icon('circle-dashed', 13, 'tone-muted'), base.state === 'older' ? 'Has an older version' : file.exists ? 'Shared text missing' : 'No file yet');
  return h('li.base-tool', {},
    h('div.base-tool-line', {}, readers(file).map(tool => brandMark(tool, 14)), h('strong', {}, owner), h('span.base-file', {}, name), status),
    base.state !== 'edited' ? null : editedChoice(file, locked, lockAttrs));
}

const baseStatus = (files: InstructionFile[]) => {
  const chosen = files.filter(file => file.base?.chosen && isFirstReader(file, files));
  return { chosen, edited: chosen.filter(file => file.base!.state === 'edited'), behind: chosen.filter(file => file.base!.state === 'older' || file.base!.state === 'missing') };
};

/** Actionable base status for the top-of-page jump link (same deduplicated file counts as baseCard). */
export function baseWaiting(files: InstructionFile[]): string {
  if (!state.base?.text.trim()) return '';
  const { edited, behind } = baseStatus(files);
  return [edited.length ? plural(edited.length, 'edited copy', 'edited copies') : '', behind.length ? `${plural(behind.length, 'file')} to update` : ''].filter(Boolean).join(' · ');
}

const dirtyDraftWhy = 'Save or discard your shared draft first.';

/** Keeps the Start from / Replace with bar in sync while typing in `#shared-text` without redrawing away focus or undo history. */
function syncStartsBarDirty(dirty: boolean) {
  document.getElementById('base-starts-dirty')?.toggleAttribute('hidden', !dirty);
  document.getElementById('base-starts-parked')?.toggleAttribute('hidden', dirty);
  const bar = document.getElementById('base-starts-bar');
  if (!bar) return;
  for (const btn of bar.querySelectorAll('.base-from-btn') as Iterable<HTMLButtonElement>) {
    if (btn.dataset.baseLocked) continue;
    btn.disabled = dirty;
    btn.setAttribute('title', dirty ? dirtyDraftWhy : (btn.dataset.baseTip ?? ''));
    if (dirty) btn.setAttribute('aria-description', dirtyDraftWhy);
    else btn.removeAttribute('aria-description');
  }
}

/** Dedicated Start from / Replace with bar above the shared editor, shown both initially and after a base exists. */
function startsBar(files: InstructionFile[], hasBase: boolean, locked: boolean, lockedWhy: string | undefined, compareBlocked: boolean) {
  const starts = files.filter(file => isFirstReader(file, files) && !adoptSourceProblem(file));
  if (!starts.length) return null;
  const quickDirty = !!state.baseEdit?.quick && baseDraftTyped();
  const labelFor = (file: InstructionFile) => (starts.some(other => other !== file && fileName(other.path) === fileName(file.path))
    ? `${readerNames(file)}’s ${fileName(file.path)}` : fileName(file.path));
  const single = starts.length === 1 ? labelFor(starts[0]!) : undefined;
  const effect = hasBase
    ? `Replaces Shared instructions with ${single ? `${single}’s` : 'a file’s'} local instructions after review. Other tools’ own instructions stay; replaced text stays in Earlier versions.`
    : `Moves ${single ? `${single}’s` : 'a file’s'} instructions into Shared instructions and shares them with chosen tools. Review before saving.`;
  const initialAll = !hasBase && !state.base!.tools.length;
  const targetTools = initialAll ? files.map(entry => entry.tool) : sharedTargets(files, state.base!);
  const parkedTools = starts.filter(file => !!parkedFor(file));
  const parkedWhy = !locked && !compareBlocked && parkedTools.length
    ? `Save or discard your parked ${toolList(parkedTools.flatMap(readers))} draft first.` : undefined;
  return h(`div.base-starts-bar.${hasBase ? 'base-starts-replace' : 'base-starts-initial'}`, { id: 'base-starts-bar' },
    h('div.base-starts', {}, starts.map(file => {
      const label = labelFor(file), own = ownText(file), owner = readerNames(file);
      const parked = parkedFor(file);
      const otherWhy = lockedWhy ?? (compareBlocked ? 'Resolve the comparison above first.'
        : parked ? `Save or discard your parked ${owner} draft first.` : undefined);
      const why = otherWhy ?? (quickDirty ? dirtyDraftWhy : undefined);
      const disabled = locked || compareBlocked || quickDirty || !!parked;
      const readyTip = hasBase
        ? `Review replacing Shared instructions with ${owner}’s local ${plural(lineCount(own), 'line')}. Current shared text stays in Earlier versions, and other tools’ own instructions stay.`
        : `${owner}’s ${plural(lineCount(own), 'line')} move into Shared instructions and share with chosen tools. Opens a draft to review before saving.`;
      return h('button.btn.outline.small.base-from-btn', {
        type: 'button', id: `base-from-${file.tool}`, disabled, title: why ?? readyTip, ...(lockAttrsFor(why) ?? {}),
        'data-base-tip': readyTip, ...(otherWhy || locked ? { 'data-base-locked': '1' } : {}),
        onclick: () => startBaseFromFile(file, targetTools),
      }, ...readers(file).map(tool => brandMark(tool, 14)), h('span.btn-label', {}, hasBase ? `Replace with ${label}` : `Start from ${label}`));
    }),
    h('span.ins-locked', { id: 'base-starts-dirty', hidden: !quickDirty || locked || compareBlocked }, dirtyDraftWhy),
    parkedWhy ? h('span.ins-locked', { id: 'base-starts-parked', hidden: quickDirty }, parkedWhy) : null),
    h('p.base-explain.base-starts-effect', {}, effect));
}

/** Shared text first. The existing advanced review stays available from Choose tools. */
export function baseCard(files: InstructionFile[]) {
  const base = state.base;
  if (!base) return null;
  const edit = state.baseEdit?.quick && state.baseEdit.stage === 'edit' ? undefined : state.baseEdit;
  const pick = edit ? undefined : state.draftPick;
  const compare = !pick && !edit ? comparison(files, base) : null;
  // What was opened in one review (a file's changes, lines a draft didn't carry) starts closed in the next.
  if (!edit) clearReviewShown();
  const { why: lockedWhy, locked, attrs: lockAttrs } = baseLock(files);
  const { chosen, edited } = baseStatus(files);
  const updates = updateWrites(files);
  const chosenTools = toolCount(chosen);
  const matching = chosen.filter(file => file.base!.state === 'same' && !file.blocked && !file.base!.issue);
  const matchingTools = toolCount(matching);
  const matchLabel = matchingTools === 1 ? '1 tool matches the base' : `${matchingTools} tools match the base`;
  const needing = chosen.filter(file => !matching.includes(file));
  const others = files.filter(file => !file.base?.chosen);
  const hasBase = !!base.text.trim();

  // A tool can write a draft when one is on this computer and some file has instructions of its own to sort.
  const canDraft = !!base.drafters.length && draftable().length > 0;
  const draftButton = () => (canDraft ? button({ variant: 'outline', size: 'small', icon: 'wand-sparkles', label: 'Draft with a tool…', id: 'base-draft', disabled: locked,
    attrs: lockAttrs ?? { title: 'Have one of your tools sort your files into base instructions and what stays in each file; you review the draft before anything is saved' }, onclick: openDraftPick }) : null);
  const stage: Stage = edit ? (edit.stage === 'review' ? reviewView(files, edit) : editView(files, edit))
    : !hasBase ? {
      actions: h('div.ins-actions.base-start', {},
        button({ variant: 'outline', size: 'small', label: 'Choose tools', id: 'base-write', disabled: locked, attrs: lockAttrs, onclick: () => startBaseEdit({ text: '', tools: files.map(file => file.tool) }) }),
        draftButton(),
        lockedWhy ? h('span.ins-locked', {}, lockedWhy) : null),
      body: [],
    } : {
      actions: h('div.ins-actions', {},
        button({ variant: 'outline', size: 'small', label: 'Choose tools', id: 'base-edit', disabled: locked, attrs: lockAttrs, onclick: () => startBaseEdit({ text: base.text, tools: sharedTargets(files, base) }) }),
        updates.length ? button({ variant: 'outline', size: 'small', label: `Update ${updates.length === 1 ? fileName(updates[0].path) : `${updates.length} files`}…`, id: 'base-update',
          disabled: locked, attrs: lockAttrs ?? { title: updateHover }, onclick: () => startBaseEdit(updateDraft()!) }) : null,
        draftButton(),
        lockedWhy ? h('span.ins-locked', {}, lockedWhy) : null),
      body: [
        chosen.length ? null : h('p.ins-readers', {}, 'Kept here only.'),
        // Wide windows put the tools beside the text; narrow ones stack them.
        h('div.base-columns', {},
          h('div.base-column', {},
            needing.length ? h('ul.plain-list.base-tool-list', {}, needing.map(file => toolRow(file, locked, lockAttrs))) : null,
            matching.length && !needing.length
              ? h('p.base-matching-line', { id: 'base-matching' }, icon('check', 13, 'tone-success'), matchLabel)
              : matching.length ? h('details.base-matching', {
              id: 'base-matching', open: shown.has('matching'),
              ontoggle: (event: Event) => {
                if ((event.currentTarget as HTMLDetailsElement).open) shown.add('matching');
                else shown.delete('matching');
              },
            },
              h('summary', { id: 'base-matching-toggle' }, icon('check', 13, 'tone-success'),
                matchLabel,
                icon('chevron-right', 12, 'base-matching-chevron')),
              h('ul.plain-list.base-tool-list', {}, matching.map(file => toolRow(file, locked, lockAttrs)))) : null,
            others.length && chosen.length ? h('p.ins-empty', {}, `Not added to ${toolList(others.map(file => file.tool))}.`) : null),
          pick || savingOff() ? h('div.base-column', {},
            edited.length ? h('p.base-subhead', {}, 'The base instructions') : null,
            // A click or Enter on the text opens it as Edit text or tools does, under the same lock.
            previewBlock(base.text, 'base', 'Base instructions', 'base-more', { start: caret => startBaseEdit({ text: base.text, tools: sharedTargets(files, base) }, caret), locked: lockedWhy ?? acting() })) : null),
      ],
    };
  // While a draft is set up or written, its panel takes the actions' place, under the text, which stays as it is.
  const head = h('header.ins-head', { id: 'base-head' },
    h('div.ins-title', {}, icon('layers', 18, 'tone-muted'), h('h2.tool-title', {}, 'Shared instructions'),
      infoMark('base-info', 'Shared instructions', 'One marked section per file. Local text stays in place.'),
      hasBase || edit ? pathText(shownPath(base.path), base.path) : null,
      !edit && hasBase ? h(`span.ins-missing${edited.length ? '.base-pill-warn' : ''}`, {}, (chosenTools ? `In ${plural(chosenTools, 'tool')}` : 'In no tool') + (edited.length ? ` · ${plural(edited.length, 'edited copy', 'edited copies')}` : '')) : null),
    pick ? null : stage.actions);
  const versions = edit || pick ? null : versionsList(base.versions, { id: version => `base-load-${version}`, disabled: locked, why: lockedWhy, run: version => void loadBaseVersion(version) });
  // Esc anywhere in the card while its editor is open (the text, a tool box, a button in its head) is Cancel.
  return h('article.card.ins-card.base-card', { id: 'base-card', tabindex: '-1', 'aria-label': 'Shared instructions', onkeydown: edit?.stage === 'edit' ? escapeTo('base-cancel', 'base-keep') : undefined },
    compare, head,
    !edit && !pick ? startsBar(files, hasBase, locked, lockedWhy, !!compare) : null,
    !edit && !pick && (!savingOff() || state.baseEdit?.quick) ? sharedEditor(files, base, locked, !!compare, syncStartsBarDirty) : null,
    !edit && !pick ? latestSync(base, files) : null,
    ...stage.body, pick ? draftPanel(pick) : null, versions);
}

/** Opens the blocking typed base draft's review inline on Harnesses without mutating `edit.stage`. */
export function openBlockingBaseReview() {
  const edit = state.baseEdit;
  if (!edit || !baseDraftTyped()) return;
  clearReviewShown();
  harnessInsUi.review = 'base';
  edit.confirmDiscard = false;
  rerender();
  focusEditor(['base-save', 'base-back'], 'base-head');
}

/** Leaves Harnesses for the Instructions page's Base instructions editor/review (optional convenience link). */
export function editBaseOnInstructions() {
  showPage('instructions');
  scrollIntoBox(document.getElementById('base-card'));
  focusFirst('base-text', 'base-save', 'base-back', 'base-card');
}

/** Inline base-change review on a harness's Instructions tab (edited-copy choice, Update…, or blocking typed base draft), reusing reviewView. */
export function baseReviewBox(files: InstructionFile[], file: InstructionFile) {
  const edit = state.baseEdit;
  if (!edit) clearReviewShown();
  if (!inlineReviewOpen()) return null;
  const stage = reviewView(files, edit!, file.tool);
  return h('section.card.ins-card.base-review-card', { id: 'base-review-card', 'aria-label': 'Review base instructions' },
    h('header.ins-head', { id: 'base-head' },
      h('div.ins-title', {}, icon('layers', 18, 'tone-muted'), h('h2.tool-title', {}, 'Review base instructions')),
      stage.actions),
    ...stage.body);
}

/** On a tool's card: its base block (or missing chosen base on Harnesses, where `harnessTabShown() === 'instructions'` acts in place), shown on request. */
export function baseStrip(file: InstructionFile, lockedWhy?: string) {
  const base = file.base;
  const inPlace = harnessTabShown() === 'instructions';
  const missingChosen = inPlace && !!base?.chosen && base.state === 'missing' && !!state.base?.text.trim();
  if (!base || (base.copy === undefined && !missingChosen)) return null;
  const files = state.instructions.data ?? [];
  // Canonical first reader for symlinked files, matching toolRow / isFirstReader.
  const firstFile = files.find(entry => entry.tool === file.tool || file.sameFile.includes(entry.tool)) ?? file;
  const row = firstFile.tool, hasCopy = base.copy !== undefined, isEdited = base.state === 'edited';
  const key = `strip-${file.tool}`;
  const said = !base.chosen ? 'not on the base list; left as it is' : base.state === 'same' ? ''
    : isEdited ? 'edited in this file' : base.state === 'older' ? 'an older version' : file.exists ? 'not in this file yet' : 'not added yet';
  const updates = base.chosen && (base.state === 'older' || base.state === 'missing') ? updateWrites(files) : [];
  const goTo = base.chosen && base.state !== 'same' ? (isEdited ? `base-diff-${row}` : 'base-update') : undefined;
  const reviewOpen = inPlace && inlineReviewOpen();
  const baseAbove = inPlace && baseDraftTyped();
  // The choice lives on the resting Base instructions card (or inline on Harnesses), which an open base edit or review replaces.
  const goWhy = !state.base ? (state.instructions.state === 'failed' ? 'Instruction files could not be read.' : 'Reading instruction files…')
    : inPlace && savingOff() ? 'Saving is off in this home.'
    : baseAbove ? (baseDraftStale() ? 'Discard the unsaved draft above first.' : 'Save or discard the unsaved changes above first.')
    : reviewOpen ? 'Finish or cancel the review below first.'
    : !inPlace && state.baseEdit ? `Finish or cancel the base instructions ${state.baseEdit.stage === 'review' ? 'review' : 'edit'} first.`
    : inPlace && blockingOtherDraft(file.tool) ? 'Save or discard the unsaved changes above first.'
    : (inPlace && draftFile() !== file ? baseLock(files).why : lockedWhy);
  const goDisabled = inPlace ? !!acting() || !!goWhy : !!goWhy;
  const chooseOpen = inPlace && isEdited && !!state.base && !reviewOpen && harnessInsUi.choose === file.tool;
  const goAttrs = { ...(inPlace && isEdited ? { 'aria-expanded': String(chooseOpen) } : {}),
    ...(inPlace && !isEdited && updates.length > 1 ? { title: updateHover } : {}), ...(lockAttrsFor(goWhy) ?? {}) };
  const onGo = () => {
    if (inPlace) {
      if (!state.base) return;
      if (isEdited) {
        harnessInsUi.choose = chooseOpen ? undefined : file.tool;
        rerender();
        focusFirst(chooseOpen ? `ins-base-go-${file.tool}` : `base-diff-${row}`, `ins-base-go-${file.tool}`);
      } else startBaseEdit(updateDraft()!);
      return;
    }
    if (!document.getElementById(goTo!)) showPage('instructions');
    const target = document.getElementById(goTo!);
    scrollIntoBox(target, 'center');
    target?.focus({ preventScroll: true });
  };
  const headLabel = !hasCopy ? 'Base instructions' : ownText(file).trim() || draftFile() === file ? 'Shared instructions' : 'Only the base instructions';
  const summary = !hasCopy ? ` · ${said}` : ` · ${plural(lineCount(base.copy!), 'line')}${said ? `, ${said}` : ''}`;
  const previewText = hasCopy ? base.copy! : state.base?.text.trim() ? state.base.text : undefined;
  return h('div.base-strip', {},
    // After the tool's own text, or its editor; with neither, the base is all the file holds.
    h('div.base-strip-line', {}, icon('layers', 13, 'tone-muted'), h('span', {}, h('strong', {}, headLabel), summary),
      goTo ? button({ variant: 'link', size: 'micro', label: isEdited ? (chooseOpen ? 'Close' : 'Choose what to do…') : (inPlace && updates.length > 1 ? `Update ${updates.length} files…` : 'Update…'),
        id: `ins-base-go-${file.tool}`, disabled: goDisabled, attrs: goAttrs, onclick: onGo }) : null,
      // Not on the list any more: its block (an edited copy the list change left) can be taken out here, after a review.
      // Hidden under its own open review, so that review is the one decision on screen.
      !base.chosen && !state.instructionEdit?.takeOut ? button({ variant: 'link', size: 'micro', label: 'Take the block out…', id: `ins-base-out-${file.tool}`, disabled: acting() || !!lockedWhy, attrs: lockAttrsFor(lockedWhy), onclick: () => startTakeOut(file) }) : null,
      previewText !== undefined ? button({ variant: 'link', size: 'micro', label: shown.has(key) ? 'Hide' : 'Show',
        id: `ins-base-${file.tool}`, attrs: { 'aria-expanded': String(shown.has(key)) }, onclick: () => toggle(key) }) : null),
    chooseOpen ? editedChoice(firstFile, goDisabled, lockAttrsFor(goWhy)) : null,
    previewText !== undefined && shown.has(key) ? h('pre.ins-preview.base-copy',
      { tabindex: '0', 'aria-label': hasCopy ? `Base instructions in ${fileName(file.path)}` : `Base instructions to add to ${fileName(file.path)}` }, previewText.replace(/\n$/, '')) : null);
}
