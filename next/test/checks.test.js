// The lesson checks C1 to C19 (content-model §8.3), each seen to fail on a broken copy of the
// made-up lesson set, and to pass on the set as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, v1Copy, COURSE_LETTERS } from './checks.js';
import { ALLOWED_AR } from '../../test/lesson-rules.js';
import { madeUp, mutated, pattern, word } from './helpers.js';

// The made-up set as a publish would check it, with any parts of the call changed.
function check(set = madeUp(), extra = {}) {
  return runChecks({ ...set, v1: v1Copy(set), previous: madeUp(), trackedFiles: ['index.html', 'next/icons/icon-192.png'], ...extra });
}
const labels = (problems) => [...new Set(problems.map((p) => p.check))].sort();
const only = (problems, c) => problems.filter((p) => p.check === c);
const fails = (c, set, extra) => {
  const problems = check(set, extra);
  assert.ok(only(problems, c).length > 0, `${c} should fail; got ${JSON.stringify(problems.slice(0, 3))}`);
  return only(problems, c);
};

test('the made-up set passes every check', () => {
  assert.deepEqual(check(), []);
  assert.deepEqual(check(madeUp(), { previous: null }), [], 'a first publish, with nothing live');
});

test('the first version\'s letters are v1\'s', () => assert.equal(COURSE_LETTERS.source, ALLOWED_AR.source));

test('C4, C10 and C16 fail, never pass, when no copy being replaced is given', () => {
  assert.deepEqual(labels(check(madeUp(), { previous: undefined })), ['C10', 'C16', 'C4']);
});

test('C1: a key outside the model\'s shape', () => { fails('C1', mutated((s) => { word(s.model, 'tu').colour = 'red'; })); });
test('C1: a lesson the index does not name, or an index naming no lesson', () => {
  fails('C1', mutated((s) => { s.index.lessons.pop(); }));
  fails('C1', mutated((s) => { s.index.lessons.push({ id: 'lesson-03', file: 'lesson-03.json' }); }));
});

test('C2: letters outside the course\'s, Arabic script, an arrow in a phrase, a text not in NFC, a link', () => {
  fails('C2', mutated((s) => { s.lessons[0].sets[0].forms[0].ar = 'salu!'; }));
  fails('C2', mutated((s) => { s.lessons[0].sets[0].forms[0].ar = 'مرحبا'; }));
  fails('C2', mutated((s) => { s.lessons[0].sets[0].forms[0].ar = 'salu → salu'; }));
  fails('C2', mutated((s) => { s.lessons[0].sets[0].forms[0].ar = 'salā'; }));
  fails('C2', mutated((s) => { word(s.model, 'zibul').forms.m.ar = 'zibul7'; }));
  fails('C2', mutated((s) => { pattern(s.model, 'p1-1').explain.more = 'See https://example.org.'; }));
});

// The security review's F79 (CON-67): an address needs no scheme to be one.
test('C2: an address with no scheme is a link too, and a slash between two words is not', () => {
  fails('C2', mutated((s) => { pattern(s.model, 'p1-1').explain.more = 'See //example.org/picture.png.'; }));
  fails('C2', mutated((s) => { s.lessons[0].sets[0].forms[0].en = 'hello ![x](//example.org/picture.png)'; }));
  fails('C2', mutated((s) => { s.lessons[0].sets[0].note = '//example.org'; }));
  assert.deepEqual(only(check(mutated((s) => { s.lessons[0].sets[0].note = 'he/she, either / or'; })), 'C2'), [], 'the control');
});

test('C3: a duplicated id, a dangling reference, an entry without its date', () => {
  fails('C3', mutated((s) => { s.lessons[1].sets[0].forms[0].id = 'salu'; }));
  fails('C3', mutated((s) => { pattern(s.model, 'p1-1').examples.push({ phrase: 'nothing', slide: 1 }); }));
  fails('C3', mutated((s) => { s.model.reserve.push({ id: 'p1-1/main(person=la,state=nothing)', lesson: 'lesson-02', on: '2026-11-09' }); }));
  fails('C3', mutated((s) => { delete pattern(s.model, 'p2-2').slots[0].fill[1].shown; }));
});

test('C4: against the copy being replaced, an id gone, a live shape changed, an entry removed, a withdrawal taken off', () => {
  const previous = madeUp();
  fails('C4', mutated((s) => { s.model.words = s.model.words.filter((w) => w.id !== 'kum'); for (const p of s.model.patterns) for (const sl of p.slots) sl.fill = sl.fill.filter((e) => e.ref !== 'kum'); }), { previous });
  fails('C4', mutated((s) => { pattern(s.model, 'p2-2').shapes[0].parts.reverse(); }), { previous });
  fails('C4', mutated((s) => { pattern(s.model, 'p1-4').slots[1].fill.pop(); }), { previous });
  fails('C4', mutated((s) => { delete pattern(s.model, 'p1-1').slots[1].fill[3].withdrawn; }), { previous });
  fails('C4', mutated((s) => { delete word(s.model, 'dar').forms['1s']; }), { previous });
  fails('C4', mutated((s) => { s.lessons[0].sets[0].forms[0].id = 'salu-2'; s.lessons[0].sets[0].id = 'salu-2'; }), { previous });
});

test('C5: a phrase with no source; in the draft check, a builder\'s phrase not on the approved list', () => {
  fails('C5', mutated((s) => { delete s.lessons[0].sets[0].forms[0].source; }));
  fails('C5', madeUp(), { builderPhrases: new Set() });
  assert.deepEqual(only(check(madeUp(), { builderPhrases: new Set(['lo-zibul']) }), 'C5'), []);
});

test('C6: a retired spelling, naming the card that holds it', () => {
  const problems = fails('C6', mutated((s) => { s.lessons[0].sets[0].forms[0].ar = 'fafool'; }));
  assert.ok(problems.some((p) => p.problem.includes('salu')));
});

test('C7: a built sentence a phrase spells but does not declare; a made the engine does not spell so', () => {
  fails('C7', mutated((s) => { s.lessons[1].sets.push({ id: 'la-zibula', forms: [{ id: 'la-zibula', ar: 'la zibula', en: 'she is glad', source: { slide: 12 } }] }); }));
  fails('C7', mutated((s) => { s.lessons[0].sets[2].forms[0].ar = 'lo kotar'; }));
  fails('C7', mutated((s) => { s.lessons[0].sets[2].forms[0].made = 'p1-1/main(person=lo,state=zibul)'; }));
});

test('C8: a slide\'s example its pattern does not make', () => {
  fails('C8', mutated((s) => { pattern(s.model, 'p1-1').examples.push({ phrase: 'salu', slide: 1 }); }));
});

test('C9: v1\'s copy and the first version\'s differ in v1\'s fields, or one lacks a phrase', () => {
  const set = madeUp();
  const v1 = v1Copy(set);
  v1.lessons[0].sets[0].forms[0].en = 'hi';
  fails('C9', set, { v1 });
  const v1b = v1Copy(set);
  v1b.lessons[1].sets.pop();
  fails('C9', set, { v1: v1b });
});

test('C10: a reserve entry changed or removed, an entry after the return, the return date moved', () => {
  fails('C10', mutated((s) => { s.model.reserve[0].on = '2026-11-03'; }));
  fails('C10', mutated((s) => { s.model.reserve.shift(); }));
  const returned = mutated((s) => { s.model.reserveReturned = '2026-12-20'; });
  fails('C10', mutated((s) => { s.model.reserveReturned = '2026-12-20'; s.model.reserve.push({ id: 'p1-1/main(person=tu,state=kotar)', lesson: 'lesson-02', on: '2026-12-21' }); }), { previous: returned });
  fails('C10', mutated((s) => { s.model.reserveReturned = '2026-12-21'; }), { previous: returned });
});

test('C11: a file over its cap; nesting deeper than three', () => {
  const set = madeUp();
  fails('C11', set, { texts: { 'model.json': ' '.repeat(1024 * 1024 + 1) } });
  fails('C11', mutated((s) => {
    const nest = (id, inner) => ({ id, lesson: 'lesson-02', name: id, states: [{ is: 'drafted', on: '2026-11-08' }],
      slots: [{ id: 's', fill: [{ pattern: inner, lesson: 'lesson-02', shown: null }] }],
      shapes: [{ id: 'main', lesson: 'lesson-02', shown: null, parts: [{ slot: 's' }, { word: 'kamo' }], en: { say: '{s}.' } }],
      examples: [], explain: { line: 'x' } });
    s.model.patterns.push(nest('n1', 'p2-3'), nest('n2', 'n1'), nest('n3', 'n2'));
  }));
});

test('C12: a move out of order, dates out of order, teacher-seen with an undated entry of its own lesson', () => {
  fails('C12', mutated((s) => { pattern(s.model, 'p1-2').states = [{ is: 'drafted', on: '2026-11-01' }, { is: 'teacher-seen', on: '2026-11-02' }]; }));
  fails('C12', mutated((s) => { pattern(s.model, 'p1-2').states[1].on = '2026-10-01'; }));
  fails('C12', mutated((s) => { pattern(s.model, 'p1-2').states.shift(); }));
  fails('C12', mutated((s) => { pattern(s.model, 'p1-1').slots[0].fill[2].shown = null; }));
});

test('C13: an open naming a question the register does not hold', () => {
  fails('C13', mutated((s) => { word(s.model, 'zibul').open = [99]; }));
});

test('C14: a taken-apart phrase whose pieces do not join back into it', () => {
  fails('C14', mutated((s) => { pattern(s.model, 'p1-1').explain.apart.pieces.reverse(); }));
});

test('C15: a deck or a picture tracked outside the icons and fonts', () => {
  fails('C15', madeUp(), { trackedFiles: ['next/notes/slides.pptx'] });
  fails('C15', madeUp(), { trackedFiles: ['next/lessons/slide-24.png'] });
  assert.deepEqual(only(check(madeUp(), { trackedFiles: ['icons/icon.svg', 'next/fonts/x.woff2', 'next/icons/icon-512.png'] }), 'C15'), []);
});

test('C16: a sentence newly open to the class with no date set in this publish; one resting on a date set now passes', () => {
  // A form moved to an earlier lesson lets a dated entry admit it: a widening no entry declares.
  fails('C16', mutated((s) => { word(s.model, 'kotar').forms.pl.lesson = 'lesson-01'; }));
  const dated = mutated((s) => { pattern(s.model, 'p1-1').slots[1].fill[4].shown = '2026-11-12'; });
  assert.deepEqual(only(check(dated), 'C16'), []);
});

test('C17: two identities with one Arabic, English and who-note', () => {
  fails('C17', mutated((s) => {
    s.model.words.push({ ...structuredClone(word(s.model, 'zibul')), id: 'zibul-2' });
    pattern(s.model, 'p1-1').slots[1].fill.push({ ref: 'zibul-2', lesson: 'lesson-02', shown: null });
  }));
});

test('C18: a sentence holding another pattern\'s whole sentence that it does not carry', () => {
  fails('C18', mutated((s) => {
    const p = structuredClone(pattern(s.model, 'p1-2'));
    p.id = 'p2-8';
    p.lesson = 'lesson-02';
    p.slots = p.slots.filter((sl) => sl.id !== 's');
    p.shapes = [{ id: 'main', lesson: 'lesson-02', shown: null, parts: [{ slot: 'person' }, { slot: 'state' }, { word: 'kamo' }], en: { say: '{person} {person.be} {state} as well.' } }];
    p.examples = [];
    s.model.patterns.push(p);
  }));
});

test('C19: Arabic typed into an explanation, or a reference that does not resolve', () => {
  fails('C19', mutated((s) => { pattern(s.model, 'p1-1').explain.line = 'The state follows: zibulā.'; }));
  fails('C19', mutated((s) => { pattern(s.model, 'p1-1').explain.more = 'As in {phrase:nothing}.'; }));
});

test('R14: two sentences with different accepted ways and one English and who-note', () => {
  fails('R14', mutated((s) => {
    s.model.words.push({ id: 'zibal', lesson: 'lesson-02', forms: { m: { ar: 'zibal', lesson: 'lesson-02' }, f: { ar: 'zibala', lesson: 'lesson-02' }, pl: { ar: 'zibalīn', lesson: 'lesson-02' } }, en: { base: 'glad' } });
    pattern(s.model, 'p1-1').slots[1].fill.push({ ref: 'zibal', lesson: 'lesson-02', shown: null });
  }));
});

test('C3: a filler entry listed twice in one slot (a later lesson\'s entry for a new form is not one)', () => {
  fails('C3', mutated((s) => { const fill = pattern(s.model, 'p1-4').slots[1].fill; fill.push(structuredClone(fill[0])); }));
  assert.deepEqual(only(check(), 'C3'), [], 'kotar\'s two entries in p1-1, of lessons 1 and 2, pass');
});

import { previousFrom } from './checks.js';
import { mkdtempSync, writeFileSync as writeFile } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';

test('F1: withdrawing an entry leaves its reserve and met entries, its cards and its examples standing', () => {
  assert.deepEqual(check(mutated((s) => { pattern(s.model, 'p1-1').slots[1].fill[0].withdrawn = '2026-11-20'; })), []);
});

test('F2: a saved copy that is missing, empty-named or not lessons fails; an empty folder is a first publish only while nothing is live', () => {
  assert.equal(previousFrom(undefined, []), undefined);
  assert.equal(previousFrom('', []), undefined);
  assert.equal(previousFrom('/no/such/folder-xyz', []), undefined);
  const empty = mkdtempSync(joinPath(tmpdir(), 'saved-'));
  assert.equal(previousFrom(empty, []), null);
  assert.equal(previousFrom(empty, ['next/lessons/index.json']), undefined);
  const other = mkdtempSync(joinPath(tmpdir(), 'saved-'));
  writeFile(joinPath(other, 'notes.txt'), 'x');
  assert.equal(previousFrom(other, []), undefined);
});

test('F3: C16 lets through a sentence opened by a question closed, by a card declaring it, or by the reserve returning', () => {
  assert.deepEqual(only(check(mutated((s) => { s.model.questions[0].open = false; })), 'C16'), []);
  assert.deepEqual(only(check(mutated((s) => { s.lessons[1].sets.push({ id: 'la-kotara', forms: [{ id: 'la-kotara', ar: 'la kotāra', en: 'she is sleepy', source: { slide: 12 }, made: 'p1-1/main(person=la,state=kotar)' }] }); })), 'C16'), []);
  assert.deepEqual(only(check(mutated((s) => { s.model.reserveReturned = '2026-12-20'; })), 'C16'), []);
});
