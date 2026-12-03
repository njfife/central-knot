// The focus kept across a redraw (app.ts keepingFocus): a control drawn again is a new element, found again by its id. One drawn
// disabled for a moment while it had the focus (a strip's Turn off on Instructions while the marketplaces are read again after an
// Undo) gets the focus back when a later draw enables it: in the same place (places.ts placeDrawn: the home, the page, a tool and its
// tab under Harnesses), and only while nothing else has the focus, the draw itself included.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HomeView } from '../src/types.ts';
import { installDom } from './domstub.ts';

installDom({}, { userAgent: 'Macintosh' });
const { busy, focusWhenDone, keepingFocus, rerender, setPlaceDrawn, setRenderer, state } = await import('../src/app.ts');
// As renderer.ts does: where a waiting focus belongs is the place drawn.
setPlaceDrawn((await import('../src/places.ts')).placeDrawn);

/** A button as the browser keeps one: a disabled one takes no focus. */
interface Control { id: string; disabled: boolean; focus(): void }
const doc = document as unknown as { body: object; activeElement: object | null; getElementById(id: string): Control | null };
const control = (id: string, disabled = false): Control => ({ id, disabled, focus() { if (!this.disabled) doc.activeElement = this; } });
let onPage: Control[] = [];
const statusBar = doc.getElementById('announcement');
doc.getElementById = id => onPage.find(each => each.id === id) ?? (id === 'announcement' ? statusBar : null);
/** One draw of the page: each control a new element, so the focus on one drawn over falls to the body. */
const draw = (...controls: Control[]) => () => {
  if (doc.activeElement !== doc.body && !controls.includes(doc.activeElement as Control)) doc.activeElement = doc.body;
  onPage = controls;
};
const focusedId = () => (doc.activeElement as Partial<Control> | null)?.id ?? '';
const OFF = 'session-off-claude-cli-team-alpha';
/** A home whose Claude Code and Codex have pages under Harnesses. */
const homeAt = (home: string) => ({ home, sync: { present: ['claude-cli', 'codex-cli'], managed: ['claude-cli', 'codex-cli'] } }) as unknown as HomeView;

/** On Instructions in /home, with Turn off drawn enabled and focused, then drawn again disabled while marketplaces are read. */
function focusedThenDisabled() {
  Object.assign(state, { home: homeAt('/home'), page: 'instructions' });
  onPage = [control(OFF)];
  onPage[0]!.focus();
  keepingFocus(draw(control(OFF, true), control('ins-edit-claude-cli')));
  assert.equal(focusedId(), '', 'a disabled control takes no focus: it falls to the body');
}

test('A control drawn disabled while it had the focus gets it back when a later draw enables it', () => {
  focusedThenDisabled();
  keepingFocus(draw(control(OFF, true), control('ins-edit-claude-cli')));
  assert.equal(focusedId(), '', 'still read again: still disabled, still nothing focused');
  keepingFocus(draw(control(OFF), control('ins-edit-claude-cli')));
  assert.equal(focusedId(), OFF);
});

test('A control drawn disabled does not take the focus back from another control the person moved it to', () => {
  focusedThenDisabled();
  onPage[1]!.focus();
  keepingFocus(draw(control(OFF), control('ins-edit-claude-cli')));
  assert.equal(focusedId(), 'ins-edit-claude-cli');

  focusedThenDisabled();
  const noId = control('');
  noId.focus();
  keepingFocus(draw(control(OFF), noId));
  assert.equal(doc.activeElement, noId, 'nor from one with no id');
});

test('A control drawn disabled does not take the focus back on another page or home, nor after coming back', () => {
  focusedThenDisabled();
  state.page = 'plugins';
  keepingFocus(draw(control(OFF)));
  assert.equal(focusedId(), '', 'on another page');
  state.page = 'instructions';
  keepingFocus(draw(control(OFF)));
  assert.equal(focusedId(), '', 'back on Instructions: forgotten once the page changed');

  focusedThenDisabled();
  state.home = homeAt('/other');
  keepingFocus(draw(control(OFF)));
  assert.equal(focusedId(), '', 'in another home');
});

test('A control drawn disabled does not take the focus back under another tool’s tab of the same name', () => {
  // Claude Code's Plugins tab under Harnesses, its tab control focused, then drawn disabled while the page acts.
  Object.assign(state, { home: homeAt('/home'), page: 'harnesses', harness: 'claude-cli', harnessTab: 'plugins' });
  onPage = [control('harness-tab-plugins')];
  onPage[0]!.focus();
  keepingFocus(draw(control('harness-tab-plugins', true)));
  state.harness = 'codex-cli';
  keepingFocus(draw(control('harness-tab-plugins')));
  assert.equal(focusedId(), '', 'Codex’s tab control has the same id, in another place');
});

test('A control drawn disabled does not take the focus from the control a draw focuses itself', () => {
  focusedThenDisabled();
  const edit = control('ins-edit-claude-cli');
  keepingFocus(() => { draw(control(OFF), edit)(); edit.focus(); });
  assert.equal(focusedId(), 'ins-edit-claude-cli');
});

test('The control an action ends on, drawn disabled as it ends, gets the focus when a later draw enables it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  Object.assign(state, { home: homeAt('/home'), page: 'instructions' });
  let drawn = [control(OFF)];
  setRenderer(() => keepingFocus(draw(...drawn)));
  doc.activeElement = doc.body;
  await busy('Undoing…', async () => { focusWhenDone(OFF); drawn = [control(OFF, true)]; });
  assert.equal(focusedId(), '', 'Undo ends while the marketplaces are still read: its button is disabled');
  drawn = [control(OFF)];
  rerender();
  assert.equal(focusedId(), OFF);
});
