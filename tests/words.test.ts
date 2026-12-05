import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as words from '../src/words.ts';
import { capitalToolsPhrase, changedCard, changedName, drawnProfileLine, fewNames, pageNames, profileCameIntoUse, profileLeftUse, profileStops, profileUseParts, toolsPhrase, touchedTools } from '../src/words.ts';

test('A page named otherwise on screen is spelled once, in words.ts pageNames: every other sentence, link and button reads it from there', () => {
  const src = new URL('../src/', import.meta.url);
  const files = readdirSync(src).filter(file => file.endsWith('.ts') && file !== 'words.ts');
  for (const name of Object.values(pageNames)) {
    assert.deepEqual(files.filter(file => readFileSync(new URL(file, src), 'utf8').includes(name)), [], `“${name}” is spelled outside words.ts`);
  }
});

test('"all N tools" means exactly the home’s tools, compared by which tools they are', () => {
  const event = ['claude-cli', 'copilot-cli', 'codex-cli'];
  assert.equal(toolsPhrase(event, ['claude-cli', 'copilot-cli', 'codex-cli']), 'all 3 tools');
  // Copilot CLI left the home and Pi joined after the event: still three tools, but not the same three.
  assert.equal(toolsPhrase(event, ['claude-cli', 'codex-cli', 'pi-cli']), 'Claude Code, Copilot CLI and Codex');
  // Two tools are always named, even when they are the whole home.
  assert.equal(toolsPhrase(['codex-cli', 'claude-cli'], ['claude-cli', 'codex-cli']), 'Codex and Claude Code');
});

test('touchedTools folds 3+ non-all tools as "N of M tools" when all are in the home, else "N tools"', () => {
  const six = ['claude-cli', 'copilot-cli', 'codex-cli', 'pi-cli', 'opencode-cli', 'antigravity-cli'];
  assert.equal(touchedTools(six.slice(0, 5), six).fold, '5 of 6 tools');
  assert.equal(touchedTools(['claude-cli', 'copilot-cli', 'old-cli'], six).fold, '3 tools');
  assert.deepEqual([touchedTools(six, six).fold, touchedTools(six.slice(0, 2), six).fold], [undefined, undefined]);
});

test('the same phrase can start a label: "All 3 tools", or the names as they are', () => {
  const home = ['claude-cli', 'copilot-cli', 'codex-cli'];
  assert.equal(capitalToolsPhrase(home, home), 'All 3 tools');
  assert.equal(capitalToolsPhrase(['codex-cli', 'claude-cli'], home), 'Codex and Claude Code');
});

test('many names in a sentence: four in full, then the first three and how many more', () => {
  const names = (count: number) => Array.from({ length: count }, (_, index) => `item${index + 1}`);
  assert.deepEqual([fewNames(names(4)), fewNames(names(40))], ['item1, item2, item3 and item4', 'item1, item2, item3 and 37 more']);
});

test('before an act that would end the profile in use, its words are those said after it: Everyday · changed where it is the one last switched to', () => {
  const ending = { names: ['Everyday'], may: false, changed: 'Everyday' };
  assert.deepEqual([changedName('Everyday'), changedCard('Everyday', true)], ['Everyday · changed',
    'What is on differs from Everyday, the profile in use. Everyday itself is as you saved it; applying it sets what Central Knot manages as it says.'],
    'after it: the name, and what it means behind its (?)');
  assert.equal(changedCard('Everyday', false), 'What is on differs from Everyday, the profile in use. Everyday itself is as you saved it.',
    'where it can’t be switched to now (nothing in it), no promise of a switch');
  assert.equal(changedCard('Everyday', true, true),
    'Everyday was in use earlier. What is on now differs from it. Everyday itself is as you saved it; applying it sets what Central Knot manages as it says.',
    'inferred: the one in use before, never switched to');
  assert.equal(profileStops(ending), 'the status bar will say Everyday · changed');
  assert.equal(profileStops({ ...ending, may: true }), 'the status bar may say Everyday · changed',
    'while other clicks still wait');
  // With none last switched to, as before: the sentence after it is profileLeftUse's.
  const before = { names: ['Everyday', 'Focus'], may: false };
  assert.equal(profileStops(before), 'Everyday and Focus stay saved but stop being the profiles in use');
  assert.equal('profileBack' in words, false, 'unused profileBack helper removed');
  assert.equal(profileStops.length, 1, 'unused short parameter removed from profileStops');
});

test('a profile leaving use: singular and plural', () => {
  assert.equal(profileLeftUse([]), '');
  assert.equal(profileLeftUse(['Everyday']), 'Everyday stopped being the profile in use.');
  assert.equal(profileLeftUse(['Everyday', 'Focus']), 'Everyday and Focus stopped being the profiles in use.');
  assert.equal(profileLeftUse(['Everyday', 'Focus', 'Incident']), 'Everyday, Focus and Incident stopped being the profiles in use.');
});

test('a profile coming into use, said after the act as why the status bar names it: one and several', () => {
  assert.equal(profileCameIntoUse([]), '');
  assert.equal(profileCameIntoUse(['Everyday']), 'Your tools now match Everyday.');
  assert.equal(profileCameIntoUse(['Everyday', 'Focus']), 'Your tools now match Everyday and Focus.');
});

test('a sentence about the profiles in use splits back into the words around its names, as words.ts built it', () => {
  const names = ['Every day', 'Focus · changed'];
  assert.deepEqual(profileUseParts(profileCameIntoUse(names)), { lead: 'Your tools now match ', names: 'Every day and Focus · changed', rest: '.' });
  assert.deepEqual(profileUseParts(profileLeftUse(names)), { lead: '', names: 'Every day and Focus · changed', rest: ' stopped being the profiles in use.' });
  assert.deepEqual(profileUseParts(profileLeftUse(['Everyday'])), { lead: '', names: 'Everyday', rest: ' stopped being the profile in use.' });
  assert.equal(profileUseParts(changedName('Everyday')), undefined, '`Everyday · changed` is no sentence of these: no result draws it (drawnProfileLine)');
  assert.equal(profileUseParts('Switched to Everyday.'), undefined, 'any other line');
});

test('a result draws its profile sentence, never `<Profile> · changed`: the status bar’s profile item says that, and the result keeps it spoken', () => {
  assert.equal(drawnProfileLine(changedName('Everyday')), undefined);
  assert.equal(drawnProfileLine(profileLeftUse(['Everyday'])), 'Everyday stopped being the profile in use.');
  assert.equal(drawnProfileLine(profileCameIntoUse(['Focus · changed'])), 'Your tools now match Focus · changed.', 'a profile whose own name ends “ · changed” is still named in its sentence');
  assert.equal(drawnProfileLine(undefined), undefined);
});
