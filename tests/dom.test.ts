// Switch with its visible word inside the same native button (dom.ts wordToggle) and DOM-derived sticky header clearance (dom.ts stickyTopClear).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findNode, installDom, makeElement, textOf, type FakeNode } from './domstub.ts';

installDom({});
const { h, stickyTopClear, wordToggle } = await import('../src/dom.ts');

/** Simulates a real browser click bubbling from a descendant inside a native button (stopped if the button is disabled). */
function clickWithBubbling(target: FakeNode): boolean {
  const button = target.closest('button');
  if (button && button.disabled) return false;
  let stopped = false;
  const event = { stopPropagation() { stopped = true; } };
  for (let cur: FakeNode | undefined = target; cur && !stopped; cur = cur.parent) {
    if (cur.disabled) break;
    cur.onclick?.(event);
  }
  return stopped;
}

test('wordToggle puts the aria-hidden word and track inside one native switch button so clicking the word toggles it once', () => {
  const seen: boolean[] = [];
  let rowClicks = 0;
  const row = h('div', { onclick: () => { rowClicks++; } }) as unknown as FakeNode;
  const off = wordToggle({ word: 'Off', on: false, label: 'Put only release-notes here', id: 'line-test', attrs: { title: 'Puts only release-notes into Copilot CLI.' }, onchange: next => seen.push(next) }) as unknown as FakeNode;
  row.append(off);

  assert.equal(off.tag, 'button');
  assert.equal(off.classList.contains('tool-switch'), true);
  assert.equal(off.attrs.role, 'switch');
  assert.equal(off.attrs['aria-checked'], 'false');
  assert.equal(off.attrs['aria-label'], 'Put only release-notes here');
  assert.equal(off.attrs.title, 'Puts only release-notes into Copilot CLI.');
  assert.equal(off.attrs.id, 'line-test');

  const word = findNode(off, el => el.classList.contains('tool-switch-word'))!;
  const track = findNode(off, el => el.classList.contains('switch-track'))!;
  const knob = findNode(track, el => el.classList.contains('switch-knob'))!;
  assert.equal(word.parent, off, 'word lives directly inside the native button');
  assert.equal(word.attrs['aria-hidden'], 'true');
  assert.equal(textOf(word), 'Off');
  assert.equal(track.parent, off);
  assert.equal(track.attrs['aria-hidden'], 'true');
  assert.ok(knob);

  const stopped = clickWithBubbling(word);
  assert.deepEqual([seen, rowClicks, stopped], [[true], 0, true]);

  // On -> clicking the word turns it off once.
  const on = wordToggle({ word: 'On', on: true, label: 'code-review in Codex: on.', id: 'enable-test', onchange: next => seen.push(next) }) as unknown as FakeNode;
  const onWord = findNode(on, el => el.classList.contains('tool-switch-word'))!;
  assert.equal(on.attrs['aria-checked'], 'true');
  clickWithBubbling(onWord);
  assert.deepEqual(seen, [true, false]);
});

test('wordToggle ignores word clicks when disabled and keeps the disabled reason on the button', () => {
  const seen: boolean[] = [];
  const locked = wordToggle({ word: 'Off', on: false, label: 'Put only release-notes here', disabled: 'Done ends selecting', id: 'line-locked', attrs: { title: 'Normal hover.' }, onchange: next => seen.push(next) }) as unknown as FakeNode;
  const word = findNode(locked, el => el.classList.contains('tool-switch-word'))!;
  assert.equal(locked.disabled, true);
  assert.equal(locked.attrs.title, 'Done ends selecting');
  assert.equal(locked.attrs['aria-description'], 'Done ends selecting');
  clickWithBubbling(word);
  assert.equal(seen.length, 0);

  const plainDisabled = wordToggle({ word: 'On', on: true, label: 'Locked switch', disabled: true, onchange: next => seen.push(next) }) as unknown as FakeNode;
  clickWithBubbling(findNode(plainDisabled, el => el.classList.contains('tool-switch-word'))!);
  assert.equal(seen.length, 0);
});

test('stickyTopClear derives clearance from sticky opened-row head and column heads in DOM, dock-only heads in dock, and 0 when unpinned', () => {
  const positions = new WeakMap<object, string>();
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  (globalThis as Record<string, unknown>).getComputedStyle = (el: object) => ({ position: positions.get(el) ?? 'static' });
  try {
    // Inline opened row with sticky head (40px) and sticky column heads (27px).
    const opened = makeElement('div');
    opened.className = 'ov-opened';
    const head = makeElement('div');
    head.className = 'ov-row open';
    head.rect = { top: 0, bottom: 40, height: 40 };
    const headBtn = makeElement('button');
    head.append(headBtn);
    const details = makeElement('div');
    details.className = 'details';
    const detailsHead = makeElement('div');
    detailsHead.className = 'details-head';
    const desc = makeElement('p');
    detailsHead.append(desc);
    const section = makeElement('div');
    section.className = 'details-tools-section';
    const cols = makeElement('p');
    cols.className = 'details-tools-head details-tools-head-cols';
    cols.rect = { top: 40, bottom: 67, height: 27 };
    const colsInfo = makeElement('button');
    cols.append(colsInfo);
    const tools = makeElement('div');
    tools.className = 'details-tools';
    const line = makeElement('div');
    line.className = 'details-tool';
    const result = makeElement('p');
    result.className = 'details-tool-result';
    line.append(result);
    tools.append(line);
    section.append(cols, tools);
    details.append(detailsHead, section);
    opened.append(head, details);
    // Support :scope direct-child query in fake DOM.
    opened.querySelector = (sel: string) => (sel.includes('.ov-row.open') ? head : null);

    const asEl = (node: FakeNode) => node as unknown as Element;
    positions.set(head, 'sticky');
    positions.set(cols, 'sticky');
    assert.equal(stickyTopClear(asEl(result)), 67, 'inline tool result clears head + column heads');
    assert.equal(stickyTopClear(asEl(colsInfo)), 40, 'control inside column heads clears only row head');
    assert.equal(stickyTopClear(asEl(desc)), 40, 'description above column heads clears only row head');
    assert.equal(stickyTopClear(asEl(headBtn)), 0, 'control inside sticky head clears nothing');

    // Unpinned column heads: only sticky head counts.
    positions.set(cols, 'static');
    assert.equal(stickyTopClear(asEl(result)), 40);
    // Unpinned head too: 0.
    positions.set(head, 'static');
    assert.equal(stickyTopClear(asEl(result)), 0);

    // Dock: #dock-scroll reserves only the column-head height (dock-head is outside #dock-scroll).
    const dock = makeElement('div');
    dock.id = 'dock-scroll';
    dock.className = 'scroll dock-scroll';
    const dockDetails = makeElement('div');
    dockDetails.className = 'details details-bare';
    const dockSection = makeElement('div');
    dockSection.className = 'details-tools-section';
    const dockCols = makeElement('p');
    dockCols.className = 'details-tools-head details-tools-head-cols';
    dockCols.rect = { top: 0, bottom: 29, height: 29 };
    const dockResult = makeElement('p');
    dockResult.className = 'details-tool-result';
    dockSection.append(dockCols, dockResult);
    dockDetails.append(dockSection);
    dock.append(dockDetails);
    positions.set(dockCols, 'sticky');
    assert.equal(stickyTopClear(asEl(dockResult)), 29);
    assert.equal(stickyTopClear(asEl(dockCols)), 0);
  } finally {
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
  }
});

test('stickyTopClear counts column heads only inside details-tools-section and omits them for details-folds and details-actions below', () => {
  const positions = new WeakMap<object, string>();
  const prevStyle = (globalThis as Record<string, unknown>).getComputedStyle;
  (globalThis as Record<string, unknown>).getComputedStyle = (el: object) => ({ position: positions.get(el) ?? 'static' });
  try {
    const opened = makeElement('div');
    opened.className = 'ov-opened';
    const head = makeElement('div');
    head.className = 'ov-row open';
    head.rect = { top: 0, bottom: 40, height: 40 };
    const details = makeElement('div');
    details.className = 'details';
    const section = makeElement('div');
    section.className = 'details-tools-section';
    const cols = makeElement('p');
    cols.className = 'details-tools-head details-tools-head-cols';
    cols.rect = { top: 40, bottom: 67, height: 27 };
    const colsInfo = makeElement('button');
    cols.append(colsInfo);
    const tools = makeElement('div');
    tools.className = 'details-tools';
    const line = makeElement('div');
    line.className = 'details-tool';
    const result = makeElement('p');
    result.className = 'details-tool-result';
    line.append(result);
    tools.append(line);
    section.append(cols, tools);
    const folds = makeElement('div');
    folds.className = 'details-folds';
    const versionBtn = makeElement('button');
    folds.append(versionBtn);
    const actions = makeElement('div');
    actions.className = 'details-actions details-danger';
    const deleteBtn = makeElement('button');
    actions.append(deleteBtn);
    details.append(section, folds, actions);
    opened.append(head, details);
    // Match real DOM direct-child selectors on opened.
    opened.querySelector = (sel: string) => {
      if (sel === ':scope > .ov-row.open') return opened.children.find(c => typeof c === 'object' && (c as FakeNode).classList.contains('open')) as FakeNode ?? null;
      if (sel === ':scope > .details > .details-tools-head') return details.children.find(c => typeof c === 'object' && (c as FakeNode).classList.contains('details-tools-head')) as FakeNode ?? null;
      return null;
    };

    const asEl = (node: FakeNode) => node as unknown as Element;
    positions.set(head, 'sticky');
    positions.set(cols, 'sticky');
    assert.equal(stickyTopClear(asEl(result)), 67, 'tool result inside details-tools-section clears head + column heads');
    assert.equal(stickyTopClear(asEl(colsInfo)), 40, 'control inside column heads clears only row head');
    assert.equal(stickyTopClear(asEl(versionBtn)), 40, 'control in details-folds below tools clears only row head');
    assert.equal(stickyTopClear(asEl(deleteBtn)), 40, 'control in details-actions below tools clears only row head');

    // Docked: column heads apply only inside details-tools-section, not in details-folds or details-actions.
    const dock = makeElement('div');
    dock.id = 'dock-scroll';
    dock.className = 'scroll dock-scroll';
    const dockDetails = makeElement('div');
    dockDetails.className = 'details details-bare';
    const dockSection = makeElement('div');
    dockSection.className = 'details-tools-section';
    const dockCols = makeElement('p');
    dockCols.className = 'details-tools-head details-tools-head-cols';
    dockCols.rect = { top: 0, bottom: 29, height: 29 };
    const dockTools = makeElement('div');
    dockTools.className = 'details-tools';
    const dockResult = makeElement('p');
    dockResult.className = 'details-tool-result';
    dockTools.append(dockResult);
    dockSection.append(dockCols, dockTools);
    const dockFolds = makeElement('div');
    dockFolds.className = 'details-folds';
    const dockVersionBtn = makeElement('button');
    dockFolds.append(dockVersionBtn);
    const dockActions = makeElement('div');
    dockActions.className = 'details-actions details-danger';
    const dockDeleteBtn = makeElement('button');
    dockActions.append(dockDeleteBtn);
    dockDetails.append(dockSection, dockFolds, dockActions);
    dock.append(dockDetails);
    dock.querySelector = (sel: string) => (sel === '.details > .details-tools-head'
      ? (dockDetails.children.find(c => typeof c === 'object' && (c as FakeNode).classList.contains('details-tools-head')) as FakeNode ?? null)
      : null);
    positions.set(dockCols, 'sticky');
    assert.equal(stickyTopClear(asEl(dockResult)), 29, 'dock tool result inside details-tools-section clears column heads');
    assert.equal(stickyTopClear(asEl(dockCols)), 0, 'dock column heads clear nothing');
    assert.equal(stickyTopClear(asEl(dockVersionBtn)), 0, 'dock details-folds below tools clear nothing');
    assert.equal(stickyTopClear(asEl(dockDeleteBtn)), 0, 'dock details-actions below tools clear nothing');
  } finally {
    if (prevStyle === undefined) delete (globalThis as Record<string, unknown>).getComputedStyle;
    else (globalThis as Record<string, unknown>).getComputedStyle = prevStyle;
  }
});
