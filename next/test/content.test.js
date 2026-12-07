// Loading, the gates and what may be shown (content-model §7.1, §7.5, §7.6; SR1, SR4, SR6, SR7; R16, R19, R36, R37, R39).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { loadContent, select, orNothing } from '../js/content.js';
import { FORMAT } from '../js/schema.js';
import { madeUp, mutated, pattern, word, fakeFetch, served } from './helpers.js';

const load = (set = madeUp(), base = 'lessons/') => loadContent(fakeFetch(served(set, base)), base);
const keys = (view) => view.sentences.map((s) => s.key);
const L1 = 'p1-1/main(person=lo,state=kotar)';

test('loadContent reads the index, the model by its fixed name and each lesson the index names', async () => {
  const set = madeUp();
  const fetchFn = fakeFetch(served(set));
  const content = await loadContent(fetchFn, 'lessons/');
  assert.deepEqual(fetchFn.asked.sort(), ['lessons/index.json', 'lessons/lesson-01.json', 'lessons/lesson-02.json', 'lessons/model.json']);
  assert.deepEqual(content.problems, []);
  assert.deepEqual(content.lessons.map((l) => l.id), ['lesson-01', 'lesson-02']);
});

test('SR4: an index entry naming a path, a folder or an address is skipped, named, and never fetched', async () => {
  const set = mutated((s) => { s.index.lessons.push({ id: 'lesson-03', file: '../x.json' }, { id: 'lesson-04', file: 'a/lesson-04.json' }, { id: 'lesson-05', file: 'https://example.org/lesson-05.json' }); });
  const fetchFn = fakeFetch(served(set));
  const content = await loadContent(fetchFn, 'lessons/');
  assert.equal(fetchFn.asked.length, 4);
  assert.equal(content.problems.length, 3);
});

test('SR7: a model over 1 MB is not read, so no built sentence is shown, and the cards still work', async () => {
  const set = madeUp();
  const files = served(set);
  files['lessons/model.json'] = JSON.stringify(set.model) + ' '.repeat(1024 * 1024);
  const view = select(await loadContent(fakeFetch(files), 'lessons/'), { gate: 'founder' });
  assert.deepEqual(view.sentences, []);
  assert.ok(view.cards.length > 0);
  assert.ok(view.problems.some((p) => p.includes('patterns')));
});

test('SR7: a lesson over 256 KB is skipped and named, and the rest still runs', async () => {
  const set = madeUp();
  const files = served(set);
  files['lessons/lesson-02.json'] = JSON.stringify(set.lessons[1]) + ' '.repeat(256 * 1024);
  const view = select(await loadContent(fakeFetch(files), 'lessons/'), { gate: 'founder' });
  assert.deepEqual(view.lessons.map((l) => l.id), ['lesson-01']);
  assert.ok(view.problems.some((p) => p.includes('lesson-02')));
  assert.ok(view.sentences.length > 0);
});

// The security review's F78 (CON-67).
test('SR2: a lesson holding a text over 2,000 characters is skipped and named on the phone, and the rest still runs', async () => {
  const set = mutated((s) => { s.lessons[1].sets[0].forms[0].en = `a${' '.repeat(30000)}b`; });
  const view = select(await load(set), { gate: 'founder' });
  assert.deepEqual(view.lessons.map((l) => l.id), ['lesson-01']);
  assert.ok(view.problems.some((p) => p.includes('lesson-02')));
  assert.ok(view.cards.length > 0 && view.sentences.length > 0);
});

test('a lesson file of the wrong shape is skipped whole, as v1 does', async () => {
  const set = mutated((s) => { s.lessons[1].sets = []; });
  const view = select(await load(set), { gate: 'founder' });
  assert.deepEqual(view.lessons.map((l) => l.id), ['lesson-01']);
});

test('I2: cards and sets are v1\'s, unchanged', async () => {
  const view = select(await load(), { gate: 'founder', lessons: ['lesson-01'] });
  assert.deepEqual(view.lessons, [{ id: 'lesson-01', title: 'Lesson 1', summary: 'Made-up words for the tests.' }]);
  assert.deepEqual(view.cards[1], { id: 'mo-zibul', ar: 'mo zibul', en: 'I am glad (said by a man)', setId: 'mo-zibul', lessonId: 'lesson-01' });
  assert.deepEqual(view.sets.get('tu-zibul-q'), { id: 'tu-zibul-q', lessonId: 'lesson-01', phraseIds: ['tu-zibul-q'], reply: 'tab-mo-zibul' });
});

test('I2: a sentence as the exercises read it', async () => {
  const view = select(await load(), { gate: 'founder', lessons: ['lesson-01', 'lesson-02'] });
  const s = view.sentences.find((x) => x.key === 'p1-1/main(person=mo:m,state=zibul)');
  assert.deepEqual(s, { key: 'p1-1/main(person=mo:m,state=zibul)', phraseId: 'mo-zibul', lesson: 'lesson-01', widens: false,
    patterns: ['p1-1'], ar: 'mo zibul', ways: ['mo zibul'], wayTokens: [['mo', 'zibul']], en: 'I am glad.', who: 'a man speaking' });
  const yes = view.sentences.find((x) => x.key === 'p1-3/yes(q=p1-1/main(person=tu,state=zibul),yes=p1-1/main(person=mo:m,state=zibul))');
  assert.deepEqual(yes.ways, ['tu zibul? → ṭab, mo zibul', 'tu zibul? → ṭawa, mo zibul']);
  assert.deepEqual(yes.wayTokens, [['tu', 'zibul', 'ṭab', 'mo', 'zibul'], ['tu', 'zibul', 'ṭawa', 'mo', 'zibul']]);
  assert.equal(yes.who, 'to a man; a man speaking');
  assert.equal(yes.lesson, 'lesson-01');
});

test('I2 holds only strings, numbers, booleans, arrays and Maps', async () => {
  const view = select(await load(), { gate: 'founder' });
  assert.ok(view.sentences.length > 0 && view.patterns.length > 0 && view.cards.length > 0);
  const walk = (v, path) => {
    if (v instanceof Map) { for (const [k, x] of v) { assert.equal(typeof k, 'string', path); walk(x, `${path}.${k}`); } return; }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}[${i}]`)); return; }
    if (v !== null && typeof v === 'object') {
      assert.equal(Object.getPrototypeOf(v), Object.prototype, path);
      for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
      return;
    }
    assert.ok(['string', 'number', 'boolean'].includes(typeof v), `${path} is ${typeof v}`);
  };
  walk(view, 'view');
});

test('sections: a lesson offers its own sentences, a widening\'s at the lesson that widens', async () => {
  const content = await load();
  const one = select(content, { gate: 'founder', lessons: ['lesson-01'] });
  const two = select(content, { gate: 'founder', lessons: ['lesson-02'] });
  assert.ok(one.sentences.every((s) => s.lesson === 'lesson-01'));
  assert.ok(!keys(one).some((k) => k.includes('hamid')));
  const cold = two.sentences.find((s) => s.key === 'p1-1/main(person=lo,state=hamid)');
  assert.ok(cold && cold.widens);
  assert.ok(keys(one).includes('p1-4/main(s=p1-1/main(person=mo:m,state=zibul),you=tu)'), 'a later accepted way leaves it in lesson 1');
});

test('R39: at the founder\'s setting a drafted pattern gives nothing, and a widening gives its sentences at once', async () => {
  const view = select(await load(), { gate: 'founder' });
  assert.ok(!keys(view).some((k) => k.startsWith('p2-4/')));
  assert.ok(keys(view).includes('p1-1/main(person=nu,state=kotar)'));
  assert.ok(view.patterns.every((p) => p.id !== 'p2-4'));
});

test('R39: at the class\'s setting only teacher-seen patterns, and only their dated entries, give anything', async () => {
  const view = select(await load(), { gate: 'class' });
  assert.ok(view.sentences.length > 0);
  assert.ok(view.sentences.every((s) => s.patterns.every((p) => p === 'p1-1')));
  assert.ok(keys(view).includes(L1));
  assert.ok(!keys(view).some((k) => k.includes('hamid')), 'a word widening waits on its date');
  assert.ok(!keys(view).includes('p1-1/main(person=nu,state=kotar)'), 'a form widening waits on its date');
  assert.deepEqual(view.patterns.map((p) => p.id), ['p1-1']);
});

test('SR6: a missing or unknown setting is the class\'s', async () => {
  const content = await load();
  const cls = keys(select(content, { gate: 'class' }));
  assert.ok(cls.length > 0);
  assert.notDeepEqual(keys(select(content, { gate: 'founder' })), cls);
  for (const gate of [undefined, 'Founder', 'teacher', 1, null]) assert.deepEqual(keys(select(content, { gate })), cls, String(gate));
  assert.deepEqual(keys(select(content)), cls);
});

test('R39: a widening by a shape or an accepted way waits on its own date at the class\'s setting', async () => {
  const set = mutated((s) => {
    for (const id of ['p1-2', 'p1-3']) {
      const p = pattern(s.model, id);
      p.states.push({ is: 'teacher-seen', on: '2026-11-12' });
      for (const slot of p.slots) for (const e of slot.fill) e.shown = '2026-11-12';
      p.shapes.find((sh) => sh.lesson === 'lesson-01').shown = '2026-11-12';
    }
  });
  const content = await load(set);
  const cls = select(content, { gate: 'class' });
  assert.ok(!keys(cls).some((k) => k.includes('/front(')), 'the later shape waits');
  const yes = cls.sentences.find((x) => x.key.startsWith('p1-3/yes(q=p1-1/main(person=tu,state=zibul)'));
  assert.deepEqual(yes.ways, ['tu zibul? → ṭab, mo zibul'], 'the undated alternative is dropped; the sentence stays');
  const fdr = select(content, { gate: 'founder' });
  assert.equal(fdr.sentences.find((x) => x.key === yes.key).ways.length, 2);
});

test('R37: an open question on a word, on an entry or on an alternative holds back what rests on it', async () => {
  const view = select(await load(mutated((s) => { pattern(s.model, 'p1-3').shapes[0].parts[3].alt[0].open = [2]; })), { gate: 'founder' });
  assert.ok(!keys(view).some((k) => k.includes('garib')), 'the word');
  assert.ok(!keys(view).some((k) => k.startsWith('p2-1/') && k.includes('thing=kum')), 'the entry');
  assert.ok(keys(view).some((k) => k.startsWith('p2-1/') && k.includes('thing=dar')));
  assert.ok(view.sentences.filter((s) => s.key.startsWith('p1-3/yes')).every((s) => s.ways.length === 1), 'the alternative');
  const closed = select(await load(mutated((s) => { word(s.model, 'garib').open = [3]; })), { gate: 'founder' });
  assert.ok(keys(closed).some((k) => k.includes('garib')), 'a closed question holds nothing back');
});

test('R37: an open question on a shape holds back that shape\'s sentences alone', async () => {
  const set = mutated((s) => { pattern(s.model, 'p1-2').shapes[1].open = [2]; });
  const { checkModel } = await import('../js/shape.js');
  assert.equal(checkModel(set.model, { strict: true }).ok, true);
  const view = select(await load(set), { gate: 'founder' });
  assert.ok(!keys(view).some((k) => k.includes('/front(')));
  assert.ok(keys(view).some((k) => k.startsWith('p1-2/main(')));
});

test('R16: the reserve is held back, a made phrase takes its sentence out, and a carrier is held back too', async () => {
  const view = select(await load(), { gate: 'founder' });
  assert.ok(!keys(view).includes('p1-1/main(person=la,state=kotar)'));
  assert.ok(keys(view).includes('p1-1/main(person=lo,state=zibul)'), 'lesson 2 declares it made');
  assert.ok(!keys(view).includes('p2-3/main(s=p1-1/main(person=la,state=kotar))'), 'it carries a reserved sentence');
  assert.ok(keys(view).includes('p2-3/main(s=p1-1/main(person=la,state=zibul))'));
});

test('SR6: without the lesson that declares it made, a reserved sentence stays held back', async () => {
  const set = madeUp();
  const files = served(set);
  delete files['lessons/lesson-02.json'];
  const view = select(await loadContent(fakeFetch(files), 'lessons/'), { gate: 'founder' });
  assert.ok(!keys(view).includes('p1-1/main(person=lo,state=zibul)'));
  assert.ok(keys(view).includes('p1-1/main(person=lo,state=kotar)'), 'the control');
});

test('R16: once the reserve returns to practice, nothing is reserved', async () => {
  const view = select(await load(mutated((s) => { s.model.reserveReturned = '2026-12-20'; })), { gate: 'founder' });
  assert.ok(keys(view).includes('p1-1/main(person=la,state=kotar)'));
});

test('SR6: a model that fails its check, or a reserve that cannot be read, shows no built sentence and no explanation', async () => {
  for (const fault of [(s) => { s.model.format = FORMAT + 1; }, (s) => { s.model.reserve = 'none'; }, (s) => { s.model.reserve[0].on = 'later'; }]) {
    const view = select(await load(mutated(fault)), { gate: 'founder' });
    assert.deepEqual(view.sentences, []);
    assert.deepEqual(view.patterns, []);
    assert.ok(view.cards.length > 0);
  }
});

test('SR6: a dangling reference skips the pattern holding it, and what nests it', async () => {
  const view = select(await load(mutated((s) => { pattern(s.model, 'p1-2').slots[1].fill[0].ref = 'nothing'; })), { gate: 'founder' });
  assert.ok(!keys(view).some((k) => k.startsWith('p1-2/') || k.startsWith('p1-3/')));
  assert.ok(keys(view).some((k) => k.startsWith('p1-1/')));
});

test('R46: a withdrawn alternative is no accepted way at either setting', async () => {
  const view = select(await load(mutated((s) => { pattern(s.model, 'p1-3').shapes[0].parts[3].alt[0].withdrawn = '2026-11-20'; })), { gate: 'founder' });
  assert.ok(view.sentences.filter((s) => s.key.startsWith('p1-3/yes')).length > 0);
  assert.ok(view.sentences.filter((s) => s.key.startsWith('p1-3/yes')).every((s) => s.ways.length === 1));
});

test('explanations: Arabic filled in from the data, the taken-apart phrase with its pieces', async () => {
  const view = select(await load(), { gate: 'founder', lessons: ['lesson-01'] });
  const p = view.patterns.find((x) => x.id === 'p1-1');
  assert.deepEqual(p, { id: 'p1-1', lesson: 'lesson-01', name: 'Saying how someone is',
    line: 'The state takes the person\'s form: zibul, zibula, zibulīn.', more: 'No word for am, is or are, as in lo kotār.',
    slips: ['Saying zibul of a woman.'],
    apart: { phraseId: 'lo-kotar', ar: 'lo kotār', en: 'he is sleepy', pieces: [{ ar: 'lo', en: 'he' }, { ar: 'kotār', en: 'sleepy' }] } });
  assert.ok(view.patterns.every((x) => x.lesson === 'lesson-01'));
});

test('R36: markup and script in every text field come out as the same strings', async () => {
  const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const set = mutated((s) => {
    s.lessons[0].title = evil;
    s.lessons[0].sets[0].forms[0].en = evil;
    s.lessons[0].sets[0].forms[0].hint = evil;
    s.lessons[0].sets[3].note = evil;
    pattern(s.model, 'p1-1').name = evil;
    pattern(s.model, 'p1-1').explain.line = evil;
    word(s.model, 'lo').en.base = evil;
  });
  const view = select(await load(set), { gate: 'founder', lessons: ['lesson-01'] });
  assert.equal(view.lessons[0].title, evil);
  assert.equal(view.cards[0].en, evil);
  assert.equal(view.cards[0].hint, evil);
  assert.equal(view.sets.get('tu-zibul-q').note, evil);
  const p = view.patterns.find((x) => x.id === 'p1-1');
  assert.equal(p.name, evil);
  assert.equal(p.line, evil);
  assert.equal(view.sentences.find((s) => s.key === L1).en, `${evil[0].toUpperCase()}${evil.slice(1)} is sleepy.`);
});

// The engine's half; the tools' is in the notes repository, tools/test/lib.test.mjs (the security
// review's F80).
test('R36: no code of the engine evaluates data or builds markup', () => {
  const banned = /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser/;
  assert.match('el.innerHTML = x', banned, 'the check can fail');
  assert.match('eval(text)', banned, 'the check can fail');
  const dir = new URL('../js/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.includes('content.js') && files.includes('sentences.js'));
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), banned, f);
});

// The security review's F77 (CON-67): every pattern in the code is written in the code.
test('SR4: no code of the first version builds a regular expression while it runs', () => {
  const built = /\bnew\s+RegExp\b|\bRegExp\s*\(/;
  assert.match("new RegExp('^' + phrase + '$')", built, 'the check can fail');
  const dir = new URL('../js/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.includes('quiz.js') && files.includes('shape.js'));
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), built, f);
});

test('R46: a pattern set to withdrawn gives nothing; a shape withdrawn alone takes only its sentences', async () => {
  const off = select(await load(mutated((s) => { pattern(s.model, 'p2-2').states.push({ is: 'withdrawn', on: '2026-11-20' }); })), { gate: 'founder' });
  assert.ok(!keys(off).some((k) => k.startsWith('p2-2/')));
  assert.ok(keys(off).some((k) => k.startsWith('p2-1/')), 'the control');
  const shape = select(await load(mutated((s) => { pattern(s.model, 'p1-2').shapes[1].withdrawn = '2026-11-20'; })), { gate: 'founder' });
  assert.ok(!keys(shape).some((k) => k.startsWith('p1-2/front(')));
  assert.ok(keys(shape).some((k) => k.startsWith('p1-2/main(')), 'the rest stays');
});

test('R47: a spelling corrected in its word moves no identity; a phrase declaring a sentence gives it its phrase id', async () => {
  const before = select(await load(), { gate: 'founder' });
  const after = select(await load(mutated((s) => { word(s.model, 'kotar').forms.m.ar = 'kotāre'; })), { gate: 'founder' });
  assert.deepEqual(keys(after), keys(before));
  const s = after.sentences.find((x) => x.key === L1);
  assert.equal(s.ar, 'lo kotāre');
  const declared = select(await load(mutated((s2) => { s2.lessons[1].sets.push({ id: 'tu-zibul', forms: [{ id: 'tu-zibul', ar: 'tu zibul', en: 'you are glad (to a man)', source: { slide: 12 }, made: 'p1-1/main(person=tu,state=zibul)' }] }); })), { gate: 'founder' });
  assert.equal(declared.sentences.find((x) => x.key === 'p1-1/main(person=tu,state=zibul)').phraseId, 'tu-zibul');
});

test('F10: an explanation naming a form that rests on an open question is not shown', async () => {
  const view = select(await load(mutated((s) => { pattern(s.model, 'p2-1').explain.line = 'As in {dar.3f}.'; })), { gate: 'founder' });
  assert.ok(!view.patterns.some((p) => p.id === 'p2-1'));
  assert.ok(view.patterns.some((p) => p.id === 'p2-2'), 'the control');
});

// ---- The security review's F76 (CON-67): an entry that is not an object is skipped, and the
// page still starts ----

test('F76: a word that is not an object is skipped and named, and the rest still runs', async () => {
  const content = await load(mutated((s) => { s.model.words.push(null); }));
  const view = select(content, { gate: 'founder' });
  assert.ok(keys(view).includes(L1), 'the rest still runs');
  assert.ok(view.problems.some((p) => p.startsWith('Word ')), 'named');
});

test('F76: a pattern that is not an object is skipped and named, and the rest still runs', async () => {
  const content = await load(mutated((s) => { s.model.patterns.splice(1, 0, null); }));
  const view = select(content, { gate: 'founder' });
  assert.ok(keys(view).includes(L1), 'the rest still runs');
  assert.ok(view.patterns.some((p) => p.id === 'p2-2'), 'and the patterns after it');
  assert.ok(view.problems.some((p) => p.startsWith('Pattern ')), 'named');
});

test('F76: a pattern with a state that is not an object is skipped whole, and the rest still runs', async () => {
  const content = await load(mutated((s) => { pattern(s.model, 'p2-2').states.push(null); }));
  const view = select(content, { gate: 'founder' });
  assert.ok(!keys(view).some((k) => k.startsWith('p2-2/')), 'the pattern is skipped whole');
  assert.ok(!view.patterns.some((p) => p.id === 'p2-2'));
  assert.ok(keys(view).some((k) => k.startsWith('p2-1/')), 'the control');
  assert.ok(view.problems.some((p) => p.includes('p2-2')), 'named');
});

test('F76: when the load or the selection throws, start-up is handed nothing to show and a problem to name', async () => {
  const got = await orNothing(async () => { throw new TypeError('made to fail'); });
  assert.deepEqual({ ...got.i2, problems: got.i2.problems.length }, { lessons: [], cards: [], sets: new Map(), patterns: [], sentences: [], problems: 1 });
  assert.equal(got.noBuilt, false, 'with no lesson there is no quiz to promise');
  assert.equal(await orNothing(async () => 'kept'), 'kept', 'a load that works is handed on as it is');
});

test('F76: main.js loads and selects inside orNothing, at start-up and on every return to the front', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /async function fetchContent\(\) \{\n  return orNothing\(async \(\) => \{\n    const content = await loadContent\(/);
  assert.equal([...main.matchAll(/loadContent\(/g)].length, 1, 'the one load is the guarded one');
  assert.equal([...main.matchAll(/await fetchContent\(\)/g)].length, 2);
});
