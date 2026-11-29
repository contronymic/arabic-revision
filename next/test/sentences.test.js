// Assembly, identities, English and expansion (content-model §6.2, §6.4, §6.6, §7.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble, expandModel } from '../js/sentences.js';
import { checkModel } from '../js/shape.js';
import { madeUp, mutated, pattern, word } from './helpers.js';

const VOWELS = madeUp().model.vowels;
const expand = (model) => expandModel(model);
const all = (model) => [...expand(model).byPattern.values()].flat();
const byKey = (model) => new Map(all(model).map((s) => [s.key, s]));

test('joining: a hyphen joins the next word, afterVowel follows a vowel, marks are no tokens', () => {
  assert.deepEqual(assemble([{ ar: 'mo' }, { ar: 'zibul' }, { punct: ',' }, { ar: 'u-' }, { ar: 'tu' }, { punct: '?' }], VOWELS),
    { ar: 'mo zibul, u-tu?', tokens: ['mo', 'zibul', 'u-tu'] });
  assert.deepEqual(assemble([{ ar: 'bi' }, { ar: 'il-dār', afterVowel: 'l-dār' }], VOWELS), { ar: 'bi l-dār', tokens: ['bi', 'l-dār'] });
  assert.deepEqual(assemble([{ ar: 'naf' }, { ar: 'il-dār', afterVowel: 'l-dār' }], VOWELS), { ar: 'naf il-dār', tokens: ['naf', 'il-dār'] });
  // A mark between breaks the vowel rule.
  assert.deepEqual(assemble([{ ar: 'bi' }, { punct: ',' }, { ar: 'il-dār', afterVowel: 'l-dār' }], VOWELS), { ar: 'bi, il-dār', tokens: ['bi', 'il-dār'] });
  assert.deepEqual(assemble([{ ar: 'tu' }, { ar: 'zibul' }, { punct: '?' }, { punct: '→' }, { ar: 'ṭab' }, { punct: ',' }, { ar: 'mo' }, { ar: 'zibul' }], VOWELS).ar,
    'tu zibul? → ṭab, mo zibul');
  assert.equal(assemble([{ ar: 'mo' }, { punct: '…' }, { ar: 'u-' }, { ar: 'tu' }, { punct: '?' }], VOWELS).ar, 'mo … u-tu?');
});

test('a sentence of 1.1: its identity, Arabic, English and who-note, ana said as a man', () => {
  const s = byKey(madeUp().model).get('p1-1/main(person=mo:m,state=zibul)');
  assert.ok(s);
  assert.equal(s.ar, 'mo zibul');
  assert.deepEqual(s.tokens, ['mo', 'zibul']);
  assert.equal(s.en, 'I am glad.');
  assert.deepEqual(s.who, ['a man speaking']);
  assert.equal(s.lesson, 'lesson-01');
  assert.equal(s.widens, false);
  assert.deepEqual(s.patterns, ['p1-1']);
  assert.deepEqual(s.carries, []);
});

test('a state agrees with its person', () => {
  const m = byKey(madeUp().model);
  assert.equal(m.get('p1-1/main(person=la,state=kotar)').ar, 'la kotāra');
  assert.equal(m.get('p1-1/main(person=nu,state=zibul)').ar, 'nu zibulīn');
  assert.equal(m.get('p1-1/main(person=mo:f,state=zibul)').ar, 'mo zibula');
  assert.deepEqual(m.get('p1-1/main(person=vu,state=zibul)').who, ['to a group']);
});

test('a filler entry admits only forms of its own lesson or earlier; a later entry adds the rest, once', () => {
  const sentences = all(madeUp().model);
  const keys = sentences.map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length, 'no identity twice');
  const m = new Map(sentences.map((s) => [s.key, s]));
  const pl = m.get('p1-1/main(person=nu,state=kotar)');
  assert.equal(pl.ar, 'nu kotārīn');
  assert.equal(pl.lesson, 'lesson-02');
  assert.equal(pl.widens, true);
  assert.equal(m.get('p1-1/main(person=lo,state=kotar)').lesson, 'lesson-01');
  // p1-2's only kotar entry is lesson 1's, so it makes no plural.
  assert.equal(m.has('p1-2/main(person=nu,state=kotar)'), false);
  // gab's 1p form is lesson 3's; p2-1's entry is lesson 2's.
  assert.equal(keys.some((k) => k.startsWith('p2-1/main(person=nu,')), false);
});

test('a withdrawn filler entry makes no sentence; a word widening makes its sentences at its lesson', () => {
  const sentences = all(madeUp().model);
  assert.equal(sentences.some((s) => s.key.includes('faful')), false);
  const cold = sentences.filter((s) => s.key.startsWith('p1-1/') && s.key.includes('state=hamid'));
  assert.equal(cold.length, 8);
  assert.ok(cold.every((s) => s.lesson === 'lesson-02' && s.widens));
});

test('nesting, a map and an equal constraint: 1.3 answered in kind', () => {
  const m = byKey(madeUp().model);
  const s = m.get('p1-3/yes(q=p1-1/main(person=tu,state=zibul),yes=p1-1/main(person=mo:m,state=zibul))');
  assert.ok(s);
  assert.equal(s.ar, 'tu zibul? → ṭab, mo zibul');
  assert.equal(s.en, 'Are you glad? — Yes, I am glad.');
  assert.deepEqual(s.who, ['to a man', 'a man speaking']);
  assert.deepEqual(s.patterns, ['p1-3', 'p1-1']);
  assert.deepEqual(s.carries, ['p1-1/main(person=tu,state=zibul)', 'p1-1/main(person=mo:m,state=zibul)']);
  assert.equal(s.lesson, 'lesson-01', 'a later accepted way does not move it');
  const yes = all(madeUp().model).filter((x) => x.key.startsWith('p1-3/yes('));
  assert.equal(yes.length, 16);
  assert.ok(yes.every((x) => x.values.get('yes') !== undefined));
  assert.equal(m.has('p1-3/yes(q=p1-1/main(person=tu,state=zibul),yes=p1-1/main(person=mo:f,state=zibul))'), false);
  assert.equal(m.has('p1-3/yes(q=p1-1/main(person=la,state=zibul),yes=p1-1/main(person=la,state=zibul))'), false, 'la is not asked');
});

test('a constraint on slots a shape does not use leaves that shape alone', () => {
  const no = all(madeUp().model).filter((s) => s.key.startsWith('p1-3/no('));
  assert.ok(no.length > 0);
  assert.ok(no.some((s) => s.ar === 'tu zibul? → naf, mo buš zibul'));
  assert.ok(!no.some((s) => s.key.includes('/front(')), 'the later shape has no person for the map to reach');
});

test('an accepted alternative rides on its word, and its lesson is kept apart', () => {
  const s = byKey(madeUp().model).get('p1-4/main(s=p1-1/main(person=mo:m,state=zibul),you=tu)');
  assert.equal(s.ar, 'mo zibul, u-tu?');
  assert.deepEqual(s.tokens, ['mo', 'zibul', 'u-tu']);
  assert.equal(s.en, 'I am glad, and you?');
  assert.deepEqual(s.who, ['a man speaking', 'to a man']);
  const unit = s.units.find((u) => u.word === 'u');
  assert.deepEqual(unit.alts.map((a) => [a.word, a.ar, a.lesson, a.shown]), [['wo', 'wo', 'lesson-02', null]]);
  assert.equal(s.lesson, 'lesson-01');
});

test('match equal and differ: not this, but that', () => {
  const sentences = all(madeUp().model).filter((s) => s.key.startsWith('p2-4/'));
  assert.ok(sentences.length > 0);
  for (const s of sentences) {
    assert.equal(s.nested.get('not').values.get('person'), s.nested.get('but').values.get('person'));
    assert.notEqual(s.nested.get('not').values.get('state'), s.nested.get('but').values.get('state'));
  }
  const s = sentences.find((x) => x.key === 'p2-4/main(not=p1-2/main(person=lo,state=zibul),but=p1-1/main(person=lo,state=kotar))');
  assert.equal(s.ar, 'naf, lo buš zibul, lo kotār');
  assert.equal(s.en, 'No, he is not glad, he is sleepy.');
});

test('agreement by person ending, ana said once, and a slot of the definite form after a vowel', () => {
  const m = byKey(madeUp().model);
  const have = m.get('p2-1/main(person=mo,with=gab,thing=dar)');
  assert.equal(have.ar, 'mo gabi dār');
  assert.equal(have.en, 'I am with a hut.');
  assert.deepEqual(have.who, []);
  const at = m.get('p2-2/main(place=dar)');
  assert.equal(at.ar, 'bi l-dār');
  assert.deepEqual(at.tokens, ['bi', 'l-dār']);
  assert.equal(at.en, 'At the hut.');
});

test('a nested sentence loses its full stop; ^ capitalises a placeholder', () => {
  assert.equal(byKey(madeUp().model).get('p2-3/main(s=p1-1/main(person=la,state=kotar))').en, 'She is sleepy too.');
  const { model } = mutated((s) => { pattern(s.model, 'p2-2').shapes[0].en.say = 'at the {place}^.'; });
  assert.equal(byKey(model).get('p2-2/main(place=dar)').en, 'At the Hut.');
});

test('a where naming a slot the nested sentence lacks excludes it; so does a rule reaching a missing slot', () => {
  const { model } = mutated((s) => {
    pattern(s.model, 'p1-2').shapes.push({ id: 'alone', lesson: 'lesson-02', shown: null, parts: [{ word: 'bus' }], en: { say: 'not.' } });
    pattern(s.model, 'p2-3').slots[0].fill = [{ pattern: 'p1-2', where: [{ slot: 'person', in: ['lo'] }], lesson: 'lesson-02', shown: null }];
  });
  const keys = all(model).map((s) => s.key);
  assert.ok(keys.includes('p1-2/alone()'), 'a shape with no slots is written with empty brackets');
  assert.ok(!keys.some((k) => k.startsWith('p2-3/') && k.includes('alone')));
  assert.ok(keys.some((k) => k.startsWith('p2-3/main(s=p1-2/main(person=lo,')));
  assert.ok(!keys.some((k) => k.startsWith('p1-3/no(') && k.includes('alone')), 'the map reaches no.person, which alone lacks');
});

test('a nested shape without the template asked is fine when the rules keep it out, and skips the pattern when they let it in', async () => {
  const { checkModel } = await import('../js/shape.js');
  const withName = (s) => pattern(s.model, 'p1-1').shapes.push({ id: 'name', lesson: 'lesson-01', shown: null,
    parts: [{ slot: 'person' }, { punct: '…' }], en: { say: '{person} {person.be} ….' } });
  const kept = mutated(withName).model;
  assert.equal(checkModel(kept, { strict: true }).ok, true, checkModel(kept, { strict: true }).problems.join('\n'));
  const keptOut = expand(kept);
  assert.equal(keptOut.byPattern.get('p1-3').filter((s) => s.key.startsWith('p1-3/yes(')).length, 16);
  assert.ok(keptOut.byPattern.get('p1-1').some((s) => s.key === 'p1-1/name(person=mo:m)' && s.ar === 'mo …'));
  const letIn = mutated((s) => { withName(s); pattern(s.model, 'p1-3').match = pattern(s.model, 'p1-3').match.filter((r) => !r.a.endsWith('.state')); }).model;
  const out = expand(letIn);
  assert.equal(out.byPattern.has('p1-3'), false);
  assert.ok(out.problems.some((p) => p.includes('p1-3') && p.includes('{q:ask}')));
});

test('expansion is the same each time', () => {
  const a = all(madeUp().model).map((s) => [s.key, s.ar, s.en]);
  const b = all(madeUp().model).map((s) => [s.key, s.ar, s.en]);
  assert.deepEqual(a, b);
});

// A pattern of two slots of made-up words, rows × cols sentences.
function grid(model, id, rows, cols) {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const wid = (prefix, i) => `${prefix}${letters[Math.floor(i / 26) % 26]}${letters[i % 26]}`;
  const ids = (prefix, n) => Array.from({ length: n }, (_, i) => wid(`${id}-${prefix}`, i));
  for (const w of [...ids('r', rows), ...ids('c', cols)]) model.words.push({ id: w, lesson: 'lesson-02', forms: { base: { ar: w.replace(/[0-9-]/g, ''), lesson: 'lesson-02' } }, en: { base: w } });
  const fill = (list) => list.map((ref) => ({ ref, lesson: 'lesson-02', shown: null }));
  model.patterns.push({ id, lesson: 'lesson-02', name: id, states: [{ is: 'drafted', on: '2026-11-08' }],
    slots: [{ id: 'r', fill: fill(ids('r', rows)) }, { id: 'c', fill: fill(ids('c', cols)) }],
    shapes: [{ id: 'main', lesson: 'lesson-02', shown: null, parts: [{ slot: 'r' }, { slot: 'c' }], en: { say: '{r} {c}.' } }],
    examples: [], explain: { line: 'x' } });
}

test('SR7: a pattern over 10,000 sentences is skipped whole and named, and the rest still runs', () => {
  const { model } = mutated((s) => grid(s.model, 'big', 101, 100));
  const { byPattern, problems } = expand(model);
  assert.equal(byPattern.has('big'), false);
  assert.ok(problems.some((p) => p.includes('big')));
  assert.ok(byPattern.get('p1-1').length > 0);
});

test('SR7: past 50,000 sentences in all, the patterns beyond are skipped whole and named', () => {
  const { model } = mutated((s) => { for (const id of ['g1', 'g2', 'g3', 'g4', 'g5', 'g6']) grid(s.model, id, 95, 95); });
  const { byPattern, problems } = expand(model);
  const total = [...byPattern.values()].reduce((n, list) => n + list.length, 0);
  assert.ok(total <= 50000, String(total));
  assert.ok(byPattern.has('g1') && !byPattern.has('g6'));
  assert.ok(problems.some((p) => p.includes('g6')));
});

test('SR6: an error inside one pattern\'s expansion skips that pattern alone', () => {
  const { model } = mutated((s) => { delete s.model.words.find((w) => w.id === 'dar').en.a; });
  const { byPattern, problems } = expand(model);
  assert.equal(byPattern.has('p2-1'), false);
  assert.ok(problems.some((p) => p.includes('p2-1')));
  assert.ok(byPattern.get('p2-2').length > 0);
});

test('F11: a map with two pairs from one value honours both', () => {
  const keys = all(mutated((s) => { pattern(s.model, 'p1-3').maps[0].pairs.push(['vu', 'vu']); }).model).map((x) => x.key);
  assert.ok(keys.includes('p1-3/yes(q=p1-1/main(person=vu,state=zibul),yes=p1-1/main(person=nu,state=zibul))'));
  assert.ok(keys.includes('p1-3/yes(q=p1-1/main(person=vu,state=zibul),yes=p1-1/main(person=vu,state=zibul))'));
});

// CON-44 (content-model §6.2, §6.4, v0.5): a noun's plural, a person's "me" and "my", the
// choice by he or she, and a form with a person ending speaking for its person.
const PERSON_EN = { mo: ['me', 'my'], tu: ['you', 'your'], ti: ['you', 'your'], lo: ['him', 'his'], la: ['her', 'her'], nu: ['us', 'our'], vu: ['you', 'your'] };
const withEnglish = (s) => {
  for (const [id, [me, my]] of Object.entries(PERSON_EN)) Object.assign(word(s.model, id).en, { me, my });
  word(s.model, 'dar').en.pl = 'huts';
  word(s.model, 'kum').en.pl = 'cups';
};
const madePattern = (id, slots, shapes) => ({
  id, lesson: 'lesson-02', name: id, states: [{ is: 'drafted', on: '2026-11-08' }, { is: 'founder-checked', on: '2026-11-09' }],
  slots: slots.map(([sid, refs, more = {}]) => ({ id: sid, ...more, fill: refs.map((ref) => ({ ref, lesson: 'lesson-02', shown: null })) })),
  shapes: shapes.map(([shid, parts, say]) => ({ id: shid, lesson: 'lesson-02', shown: null, parts, en: { say } })),
  examples: [], explain: { line: 'Made up.' },
});
const english = (fn) => {
  const { model } = mutated((s) => { withEnglish(s); fn(s.model); });
  const strict = checkModel(model, { strict: true });
  assert.equal(strict.ok, true, strict.problems.join('\n'));
  return byKey(model);
};

test('CON-44: a noun\'s plural, by its own field', () => {
  const m = english((model) => {
    model.patterns.push(madePattern('p2-9', [['thing', ['dar', 'kum']]], [['main', [{ word: 'bi' }, { slot: 'thing' }], 'at the {thing.pl}.']]));
  });
  assert.equal(m.get('p2-9/main(thing=dar)').en, 'At the huts.');
  assert.equal(m.get('p2-9/main(thing=kum)').en, 'At the cups.');
});

test('CON-44: a form with a person ending gives "me" and "my" through its person, and its who-note', () => {
  const m = english((model) => {
    model.patterns.push(madePattern('p2-9',
      [['w', ['gab.1s', 'gab.2m', 'gab.3f']], ['mine', ['dar'], { form: '1s' }], ['hers', ['dar'], { form: '3f' }]],
      [['with', [{ slot: 'w' }], 'with {w.me}'], ['mine', [{ slot: 'mine' }], '{mine.my} {mine}'], ['hers', [{ slot: 'hers' }], '{hers.my} {hers}']]));
  });
  const gabi = m.get('p2-9/with(w=gab.1s)');
  assert.equal(gabi.en, 'With me');
  assert.deepEqual(gabi.who, []);
  const gabak = m.get('p2-9/with(w=gab.2m)');
  assert.equal(gabak.en, 'With you');
  assert.deepEqual(gabak.who, ['to a man']);
  assert.equal(m.get('p2-9/with(w=gab.3f)').en, 'With her');
  assert.equal(m.get('p2-9/mine(mine=dar)').en, 'My hut');
  assert.equal(m.get('p2-9/hers(hers=dar)').en, 'Her hut');
});

test('CON-44: a fixed word with a person ending gives its person\'s who-note, in order, each once', () => {
  const m = english((model) => {
    model.patterns.push(madePattern('p2-9', [['person', ['ti', 'tu']]],
      [['main', [{ slot: 'person' }, { word: 'gab', form: '2m' }], '{person} {person.be} with you']]));
  });
  assert.deepEqual(m.get('p2-9/main(person=ti)').who, ['to a woman', 'to a man']);
  assert.deepEqual(m.get('p2-9/main(person=tu)').who, ['to a man']);
});

test('CON-44: the choice by he or she, through a person and through an agreeing ending', () => {
  const m = english((model) => {
    pattern(model, 'p2-1').shapes[0].en.say = '{person} {person|has|have} {thing.a}, and {with|doesn\'t|don\'t} mind.';
  });
  assert.equal(m.get('p2-1/main(person=lo,with=gab,thing=dar)').en, 'He has a hut, and doesn\'t mind.');
  assert.equal(m.get('p2-1/main(person=la,with=gab,thing=dar)').en, 'She has a hut, and doesn\'t mind.');
  assert.equal(m.get('p2-1/main(person=mo,with=gab,thing=dar)').en, 'I have a hut, and don\'t mind.');
  const vu = m.get('p2-1/main(person=vu,with=gab,thing=dar)');
  assert.equal(vu.en, 'You have a hut, and don\'t mind.');
  assert.deepEqual(vu.who, ['to a group']);
  // Said twice over, by the person and by the ending, the who-note is gathered once.
  assert.deepEqual(m.get('p2-1/main(person=tu,with=gab,thing=dar)').who, ['to a man']);
});

test('CON-44: "me" through a person in a slot of its own, and a capitalised choice', () => {
  const m = english((model) => {
    model.patterns.push(madePattern('p2-9', [['alone', ['mo', 'lo']]],
      [['main', [{ word: 'bus' }, { slot: 'alone' }], 'not {alone.me}.'], ['has', [{ slot: 'alone' }, { word: 'kamo' }], '{alone|has|have}^ one too.']]));
  });
  assert.equal(m.get('p2-9/main(alone=mo)').en, 'Not me.');
  assert.equal(m.get('p2-9/main(alone=lo)').en, 'Not him.');
  assert.equal(m.get('p2-9/has(alone=lo)').en, 'Has one too.');
  assert.equal(m.get('p2-9/has(alone=mo)').en, 'Have one too.');
});

test('CON-44: no identity moves when only English changes', () => {
  const before = [...byKey(madeUp().model).keys()];
  const after = [...byKey(mutated((s) => { withEnglish(s); pattern(s.model, 'p2-1').shapes[0].en.say = '{person} {person|has|have} {thing.a}.'; }).model).keys()];
  assert.deepEqual(after, before);
});

test('CON-44: a model of format 1 gathers no who-note from an ending, so an older model reads as it did', () => {
  const { model } = mutated((s) => {
    s.model.format = 1;
    s.model.patterns.push(madePattern('p2-9', [['person', ['ti']]],
      [['main', [{ slot: 'person' }, { word: 'gab', form: '2m' }], '{person} {person.be} with you (to a man)']]));
  });
  assert.deepEqual(byKey(model).get('p2-9/main(person=ti)').who, ['to a woman']);
});
