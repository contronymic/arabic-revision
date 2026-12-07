// The shape check (content-model §7.1; SR1, SR2, SR4, SR7): lenient on the phone, strict in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkModel, checkLesson, checkIndex } from '../js/shape.js';
import { FORMAT } from '../js/schema.js';
import { madeUp, mutated, pattern, word } from './helpers.js';

const lenient = (model) => checkModel(model, { strict: false });
const strict = (model) => checkModel(model, { strict: true });
const mentions = (problems, text) => problems.some((p) => p.includes(text));

test('the made-up model passes both ways, with nothing skipped', () => {
  const { model } = madeUp();
  for (const result of [lenient(model), strict(model)]) {
    assert.equal(result.ok, true, result.problems.join('\n'));
    assert.deepEqual(result.problems, []);
    assert.equal(result.skipPatterns.size, 0);
    assert.equal(result.skipWords.size, 0);
  }
});

test('the made-up lessons and index pass', () => {
  const { index, lessons } = madeUp();
  for (const lesson of lessons) assert.deepEqual(checkLesson(lesson, { strict: true }), []);
  assert.deepEqual(checkIndex(index).problems, []);
  assert.deepEqual(checkIndex(index).files.map((f) => f.file), ['lesson-01.json', 'lesson-02.json']);
});

// The model as a whole: these leave no built sentence at all (all or nothing).
const wholeModelFaults = {
  'not an object': (s) => { s.model = [s.model]; },
  'a newer format': (s) => { s.model.format = FORMAT + 1; },
  'no format': (s) => { delete s.model.format; },
  'an unknown top-level key': (s) => { s.model.extra = true; },
  'the reserve not a list': (s) => { s.model.reserve = {}; },
  'a reserve entry with a bad identity': (s) => { s.model.reserve[0].id = 'P1-1/main(person=la)'; },
  'a reserve entry with no date': (s) => { delete s.model.reserve[0].on; },
  'reserveReturned not a date': (s) => { s.model.reserveReturned = 'soon'; },
  'a met entry with no where': (s) => { delete s.model.met[0].where; },
  'a question with no number': (s) => { delete s.model.questions[0].n; },
  'vowels not single letters': (s) => { s.model.vowels = ['ab']; },
  'two words with one id': (s) => { s.model.words.push(structuredClone(s.model.words[0])); },
  'two patterns with one id': (s) => { s.model.patterns.push(structuredClone(s.model.patterns[0])); },
};
for (const [name, fault] of Object.entries(wholeModelFaults)) {
  test(`the model fails whole on ${name}, both ways`, () => {
    const { model } = mutated(fault);
    const l = lenient(model);
    assert.equal(l.ok, false, name);
    assert.ok(l.problems.length > 0);
    assert.equal(strict(model).ok, false, name);
  });
}

// One pattern at fault: on the phone that pattern is skipped whole, and any pattern
// nesting it; in Node the model is refused.
const patternFaults = {
  'an unknown key': (m) => { pattern(m, 'p2-2').colour = 'red'; },
  'a state outside the four': (m) => { pattern(m, 'p2-2').states[0].is = 'approved'; },
  'a filler entry without shown': (m) => { delete pattern(m, 'p2-2').slots[0].fill[0].shown; },
  'a filler entry without lesson': (m) => { delete pattern(m, 'p2-2').slots[0].fill[0].lesson; },
  'a shape without lesson': (m) => { delete pattern(m, 'p2-2').shapes[0].lesson; },
  'a mark outside the set': (m) => { pattern(m, 'p2-2').shapes[0].parts.push({ punct: '!' }); },
  'a reference to no word': (m) => { pattern(m, 'p2-2').slots[0].fill[0].ref = 'nothing'; },
  'a reference to a form the word lacks': (m) => { pattern(m, 'p2-2').slots[0].fill[0].ref = 'dar.2f'; },
  'a form key outside the set': (m) => { pattern(m, 'p2-2').slots[0].form = 'dual'; },
  'a part naming no slot': (m) => { pattern(m, 'p2-2').shapes[0].parts[1].slot = 'where'; },
  'a date written wrong': (m) => { pattern(m, 'p2-2').states[0].on = '2026-11-8'; },
  'a template naming no slot': (m) => { pattern(m, 'p2-2').shapes[0].en.say = 'at {there}.'; },
  'a template field outside the set': (m) => { pattern(m, 'p2-2').shapes[0].en.say = 'at {place.plural}.'; },
  'no say template': (m) => { pattern(m, 'p2-2').shapes[0].en = { ask: 'at {place}?' }; },
  'no explanation line': (m) => { delete pattern(m, 'p2-2').explain.line; },
  'a string over 2,000 characters': (m) => { pattern(m, 'p2-2').name = 'a'.repeat(2001); },
  'a slot id used twice': (m) => { const p = pattern(m, 'p2-2'); p.slots.push(structuredClone(p.slots[0])); },
  'an open naming no question': (m) => { pattern(m, 'p2-2').slots[0].fill[0].open = [99]; },
  // CON-44: a person field or the choice asks for a person, and a noun in "the" stands for none.
  'a choice on a word that stands for no person': (m) => { pattern(m, 'p2-2').shapes[0].en.say = 'at the {place|is|are}.'; },
  'a person field of a word that stands for no person': (m) => { pattern(m, 'p2-2').shapes[0].en.say = 'at {place.my} {place}.'; },
  'a choice written wrong': (m) => { pattern(m, 'p2-2').shapes[0].en.say = 'at the {place|Is|are}.'; },
  'a plural the word lacks': (m) => { pattern(m, 'p2-2').shapes[0].en.say = 'at the {place.pl}.'; },
};
for (const [name, fault] of Object.entries(patternFaults)) {
  test(`a pattern with ${name} is skipped on the phone and refused in Node`, () => {
    const { model } = mutated((s) => fault(s.model));
    const l = lenient(model);
    assert.equal(l.ok, true, name);
    assert.deepEqual([...l.skipPatterns], ['p2-2'], name);
    assert.ok(mentions(l.problems, 'p2-2'), l.problems.join('\n'));
    const s = strict(model);
    assert.equal(s.ok, false, name);
    assert.ok(mentions(s.problems, 'p2-2'));
  });
}

test('a pattern nesting a skipped pattern is skipped too, and the rest still runs', () => {
  const { model } = mutated((s) => { pattern(s.model, 'p1-2').slots[0].fill[0].ref = 'nothing'; });
  const l = lenient(model);
  assert.equal(l.ok, true);
  assert.deepEqual([...l.skipPatterns].sort(), ['p1-2', 'p1-3', 'p2-4']);
});

test('a nesting loop is skipped whole', () => {
  const { model } = mutated((s) => {
    pattern(s.model, 'p2-3').slots[0].fill.push({ pattern: 'p2-4', lesson: 'lesson-02', shown: null });
    pattern(s.model, 'p2-4').slots[1].fill.push({ pattern: 'p2-3', lesson: 'lesson-02', shown: null });
  });
  const l = lenient(model);
  assert.deepEqual([...l.skipPatterns].sort(), ['p2-3', 'p2-4']);
  assert.ok(mentions(l.problems, 'loop'));
});

test('nesting deeper than three is skipped', () => {
  const { model } = mutated((s) => {
    const nest = (id, inner) => ({ id, lesson: 'lesson-02', name: id, states: [{ is: 'drafted', on: '2026-11-08' }],
      slots: [{ id: 's', fill: [{ pattern: inner, lesson: 'lesson-02', shown: null }] }],
      shapes: [{ id: 'main', lesson: 'lesson-02', shown: null, parts: [{ slot: 's' }], en: { say: '{s}.' } }],
      examples: [], explain: { line: 'x' } });
    // p2-3 nests p1-1 (one deep); n1 → p2-3 (two); n2 → n1 (three); n3 → n2 (four).
    s.model.patterns.push(nest('n1', 'p2-3'), nest('n2', 'n1'), nest('n3', 'n2'));
  });
  const l = lenient(model);
  assert.deepEqual([...l.skipPatterns], ['n3']);
});

test('a word at fault is skipped, with every pattern resting on it', () => {
  const { model } = mutated((s) => { word(s.model, 'hamid').forms.dual = { ar: 'ḥamdēn', lesson: 'lesson-02' }; });
  const l = lenient(model);
  assert.equal(l.ok, true);
  assert.deepEqual([...l.skipWords], ['hamid']);
  assert.ok(l.skipPatterns.has('p1-1') && l.skipPatterns.has('p1-3') && l.skipPatterns.has('p2-3'));
  assert.equal(strict(model).ok, false);
});

test('SR4: the ids __proto__ and toString are refused by the id pattern', () => {
  for (const bad of ['__proto__', 'toString']) {
    const { model } = mutated((s) => { word(s.model, 'bi').id = bad; });
    const l = lenient(model);
    assert.ok(l.skipWords.has(bad) || !l.ok, bad);
    assert.ok(mentions(strict(model).problems, bad), bad);
  }
});

test('SR4: the id constructor loads, resolves to its own entry, and pollutes nothing', () => {
  const { model } = mutated((s) => {
    word(s.model, 'bi').id = 'constructor';
    pattern(s.model, 'p2-2').shapes[0].parts[0].word = 'constructor';
  });
  const before = Object.getOwnPropertyNames(Object.prototype).sort();
  const s = strict(model);
  assert.equal(s.ok, true, s.problems.join('\n'));
  assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(), before);
  assert.equal(({}).constructor, Object);
  // And with no word of that id, a reference to it dangles: it never reaches Object's own.
  const dangling = mutated((t) => { pattern(t.model, 'p2-2').shapes[0].parts[0].word = 'constructor'; }).model;
  assert.ok(lenient(dangling).skipPatterns.has('p2-2'));
  assert.ok(mentions(strict(dangling).problems, 'constructor'));
});

// The security review's observation 1 (CON-67): the form-name guard had no test of its own.
test('SR4: a form named after something every object holds is no form of any word', () => {
  for (const key of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
    const places = {
      'a slot\'s entry': (s) => { pattern(s.model, 'p2-2').slots[0].fill[0].ref = `dar.${key}`; },
      'a shape\'s part': (s) => { pattern(s.model, 'p2-2').shapes[0].parts[0].form = key; },
      'an explanation': (s) => { pattern(s.model, 'p2-2').explain.line = `As in {dar.${key.toLowerCase()}}.`; },
    };
    for (const [place, change] of Object.entries(places)) {
      const { model } = mutated(change);
      assert.ok(lenient(model).skipPatterns.has('p2-2'), `${key} in ${place}: skipped on the phone`);
      assert.equal(strict(model).ok, false, `${key} in ${place}: refused at publish`);
    }
  }
  assert.equal(lenient(madeUp().model).skipPatterns.size, 0, 'the control');
});

test('a lesson in the wrong shape is refused; strictly, a form needs its source', () => {
  const lesson = madeUp().lessons[0];
  const noSource = structuredClone(lesson); delete noSource.sets[0].forms[0].source;
  assert.equal(checkLesson(noSource, { strict: false }).length, 0);
  assert.ok(mentions(checkLesson(noSource, { strict: true }), 'source'));
  const extraKey = structuredClone(lesson); extraKey.sets[0].forms[0].colour = 'red';
  assert.ok(checkLesson(extraKey, { strict: true }).length > 0);
  const badSource = structuredClone(lesson); badSource.sets[0].forms[0].source = { page: 3 };
  assert.ok(checkLesson(badSource, { strict: true }).length > 0);
  const badMade = structuredClone(lesson); badMade.sets[1].forms[0].made = 'P1-1 main';
  assert.ok(mentions(checkLesson(badMade, { strict: true }), 'made'));
  const noForms = structuredClone(lesson); noForms.sets[0].forms = [];
  assert.ok(checkLesson(noForms, { strict: false }).length > 0);
});

test('SR4: index entries naming a path, a folder or an address are skipped and named', () => {
  const index = { lessons: [
    { id: 'lesson-01', file: 'lesson-01.json' },
    { id: 'lesson-02', file: '../x.json' },
    { id: 'lesson-03', file: 'a/lesson-03.json' },
    { id: 'lesson-04', file: 'https://example.org/lesson-04.json' },
    { id: 'lesson-05', file: 'lesson-5.json' },
  ] };
  const { files, problems } = checkIndex(index);
  assert.deepEqual(files.map((f) => f.file), ['lesson-01.json']);
  assert.equal(problems.length, 4);
});

// The security review's F78 (CON-67): the cap on a string (content-model §8.4) holds for a
// lesson on the phone as at publish, and for every text of a lesson.
test('SR2: a lesson text over 2,000 characters is a problem on the phone as at publish, wherever it is', () => {
  const long = 'a'.repeat(2001);
  const places = {
    'the title': (l) => { l.title = long; },
    'the summary': (l) => { l.summary = long; },
    'a set\'s note': (l) => { l.sets[0].note = long; },
    'a set\'s reply': (l) => { l.sets[0].reply = long; },
    'a set\'s id': (l) => { l.sets[0].id = long; },
    'a form\'s id': (l) => { l.sets[0].forms[0].id = long; },
    'a form\'s Arabic': (l) => { l.sets[0].forms[0].ar = long; },
    'a form\'s English': (l) => { l.sets[0].forms[0].en = `a${' '.repeat(2000)}b`; },
    'a form\'s hint': (l) => { l.sets[0].forms[0].hint = long; },
    'a form\'s made': (l) => { l.sets[0].forms[0].made = long; },
    'a form\'s notMade': (l) => { l.sets[0].forms[0].notMade = long; },
  };
  for (const [place, change] of Object.entries(places)) {
    for (const strict of [false, true]) {
      const lesson = madeUp().lessons[0];
      change(lesson);
      const problems = checkLesson(lesson, { strict });
      assert.ok(problems.length > 0, `${place}, ${strict ? 'at publish' : 'on the phone'}`);
      assert.ok(problems.every((p) => p.length < 200), 'a problem never repeats the long text');
    }
  }
  const atTheCap = madeUp().lessons[0];
  atTheCap.sets[0].forms[0].en = 'a'.repeat(2000);
  atTheCap.sets[0].note = 'a'.repeat(2000);
  for (const strict of [false, true]) assert.deepEqual(checkLesson(atTheCap, { strict }), [], 'the control: 2,000 characters pass');
});

test('F5: "as" in a slot nothing agrees with by agr is refused', () => {
  const { model } = mutated((s) => { const fill = pattern(s.model, 'p2-1').slots[0].fill; fill[0] = { ...fill[0], as: 'm' }; fill.splice(1, 0, { ref: 'mo', as: 'f', lesson: 'lesson-02', shown: null }); });
  assert.ok(lenient(model).skipPatterns.has('p2-1'));
  assert.equal(strict(model).ok, false);
});

test('F6: a word with no agreement where a slot agrees by agr, a shape without its agreeing slot\'s target, an agree on a slot of patterns', () => {
  assert.equal(strict(mutated((s) => { pattern(s.model, 'p1-1').slots[0].fill.splice(0, 2, { ref: 'mo', lesson: 'lesson-01', shown: '2026-11-05' }); }).model).ok, false);
  assert.equal(strict(mutated((s) => { pattern(s.model, 'p1-1').shapes.push({ id: 'bare', lesson: 'lesson-02', shown: null, parts: [{ slot: 'state' }], en: { say: '{state}.' } }); }).model).ok, false);
  assert.equal(strict(mutated((s) => { const p = pattern(s.model, 'p2-3'); p.slots.push({ id: 'st', agree: { with: 's', by: 'agr' }, fill: [{ ref: 'zibul', lesson: 'lesson-02', shown: null }] }); p.shapes[0].parts.push({ slot: 'st' }); }).model).ok, false);
});

test('F8: a wrong-typed ref skips its pattern and never throws', () => {
  const { model } = mutated((s) => { pattern(s.model, 'p2-2').slots[0].fill[0] = { ref: 5, as: 'm', lesson: 'lesson-02', shown: null }; });
  assert.deepEqual([...lenient(model).skipPatterns], ['p2-2']);
  assert.equal(strict(model).ok, false);
});

// CON-44 (content-model §6.2, §6.4, v0.5).
test('CON-44: a choice or a person field on a nested sentence is refused', () => {
  const { model } = mutated((s) => { pattern(s.model, 'p2-3').shapes[0].en.say = '{s|is|are} too.'; });
  const l = lenient(model);
  assert.deepEqual([...l.skipPatterns], ['p2-3'], l.problems.join('\n'));
  assert.equal(strict(model).ok, false);
});

test('CON-44: a person field a person does not hold skips the pattern asking it', () => {
  const { model } = mutated((s) => { pattern(s.model, 'p2-1').shapes[0].en.say = '{person} {person.be} with {person.me}.'; });
  const l = lenient(model);
  assert.deepEqual([...l.skipPatterns], ['p2-1'], l.problems.join('\n'));
  assert.ok(mentions(l.problems, '"me"'), l.problems.join('\n'));
  assert.equal(strict(model).ok, false);
});

test('CON-44: two persons with one ending: the later is skipped, and the patterns resting on it', () => {
  const { model } = mutated((s) => {
    s.model.words.push({ id: 'ta', lesson: 'lesson-01', forms: { base: { ar: 'ta', lesson: 'lesson-01' } },
      en: { base: 'you', be: 'are', who: 'to a man' }, agr: 'm', pers: '2m' });
  });
  const l = lenient(model);
  assert.deepEqual([...l.skipWords], ['ta']);
  assert.ok(mentions(l.problems, '2m'), l.problems.join('\n'));
  assert.equal(l.skipPatterns.size, 0);
  assert.equal(strict(model).ok, false);
});

test('CON-44: a form in an ending no person holds stands for no person', () => {
  const { model } = mutated((s) => {
    word(s.model, 'gab').forms['3p'] = { ar: 'gabhum', lesson: 'lesson-02' };
    s.model.patterns.push({ id: 'p2-9', lesson: 'lesson-02', name: 'p2-9', states: [{ is: 'drafted', on: '2026-11-08' }],
      slots: [{ id: 'w', fill: [{ ref: 'gab.3p', lesson: 'lesson-02', shown: null }] }],
      shapes: [{ id: 'main', lesson: 'lesson-02', shown: null, parts: [{ slot: 'w' }], en: { say: 'with {w.me}' } }],
      examples: [], explain: { line: 'Made up.' } });
  });
  const l = lenient(model);
  assert.deepEqual([...l.skipPatterns], ['p2-9'], l.problems.join('\n'));
  assert.equal(strict(model).ok, false);
});
