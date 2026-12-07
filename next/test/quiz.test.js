import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeQuestion, buildQuiz, fillsGap } from '../js/quiz.js';
import { flatten } from '../js/lessons.js';
import { readJson, seededRng } from './shell-helpers.js';

const f1 = readJson('test/fixtures/lessons/lesson-01.json');
const f2 = readJson('test/fixtures/lessons/lesson-02.json');
const { phrases, sets } = flatten([f1, f2]);
const byId = (id) => phrases.find((p) => p.id === id);
const askText = (q) => q.ask.map((p) => p.text).join('');

test('a meaning question shows the Arabic and never offers two right answers', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const q = makeQuestion('ar-en', byId('hi'), phrases, sets, seededRng(seed));
    assert.equal(q.type, 'meaning'); assert.equal(askText(q), 'What does this mean?'); assert.equal(q.prompt, 'zabi');
    assert.equal(q.options[q.answer], 'hello'); assert.equal(q.options.filter(o => o === 'hello').length, 1);
    assert.equal(new Set(q.options).size, q.options.length); assert.ok(q.options.length >= 2 && q.options.length <= 4);
  }
});

test("a meaning question's answers name the form, and offer the set's other forms", () => {
  const q = makeQuestion('ar-en', byId('hi-back-f'), phrases, sets, seededRng(1));
  assert.equal(q.options[q.answer], 'hi back, to a woman'); assert.ok(q.options.includes('hi back, to a man'));
  const g = makeQuestion('ar-en', byId('glada'), phrases, sets, seededRng(1));
  assert.equal(g.options[g.answer], 'glad (feminine)');
  assert.ok(g.options.includes('glad (masculine)') && g.options.includes('glad (plural)'));
});

test('a "how do you say" question shows the hint and leaves out the other "hello"', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const q = makeQuestion('en-ar', byId('hi2'), phrases, sets, seededRng(seed));
    assert.equal(q.type, 'say'); assert.equal(askText(q), 'How do you say ‘hello’?'); assert.equal(q.hint, '(not zabi)');
    assert.equal(q.prompt, undefined); assert.equal(q.options[q.answer], 'zubu'); assert.ok(!q.options.includes('zabi'));
  }
});

test("a form is asked by its label, with the set's own forms as choices", () => {
  const q = makeQuestion('en-ar', byId('glada'), phrases, sets, seededRng(1));
  assert.equal(askText(q), 'How do you say ‘glad’ (feminine)?'); assert.equal(q.options[q.answer], 'fāriza');
  assert.ok(q.options.includes('fāriz') && q.options.includes('fārizīn'));
});

test('a form named by who says it is asked that way, and its answer keeps the wording', () => {
  const lesson = { id: 'lesson-01', title: 'x', sets: [
    { id: 'sorry', forms: [ { id: 'sorry-m', ar: 'asif', en: 'sorry (said by a man)' },
      { id: 'sorry-f', ar: 'asifa', en: 'sorry (said by a woman)' } ] },
    { id: 'yes', forms: [ { id: 'yes', ar: 'ayzu', en: 'yes' } ] } ] };
  const { phrases: ps, sets: ss } = flatten([lesson]);
  const say = makeQuestion('en-ar', ps.find((p) => p.id === 'sorry-m'), ps, ss, seededRng(1));
  assert.equal(askText(say), 'How does a man say ‘sorry’?'); assert.equal(say.options[say.answer], 'asif');
  const mean = makeQuestion('ar-en', ps.find((p) => p.id === 'sorry-f'), ps, ss, seededRng(1));
  assert.equal(mean.options[mean.answer], 'sorry, said by a woman'); assert.ok(mean.options.includes('sorry, said by a man'));
});

test('a reply is asked as a reply, naming who spoke for a reply with forms', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const q = makeQuestion('en-ar', byId('hi-back-f'), phrases, sets, seededRng(seed));
    assert.equal(q.type, 'reply'); assert.equal(askText(q), 'How would you reply to a woman who says this?');
    assert.equal(q.prompt, 'zabi'); assert.equal(q.options[q.answer], 'zabi bik'); assert.ok(q.options.includes('zabi bak'));
    assert.ok(!q.options.includes('zabi'));
  }
  const w = makeQuestion('en-ar', byId('welcome'), phrases, sets, seededRng(1));
  assert.equal(askText(w), 'How would you reply to this?'); assert.equal(w.prompt, 'šukzi'); assert.equal(w.options[w.answer], 'عazwa');
});

test("a reply whose greeting isn't in the pool is asked as \"how do you say\"", () => {
  const pool = phrases.filter((p) => p.id !== 'thanks');
  assert.equal(makeQuestion('en-ar', byId('welcome'), pool, sets, seededRng(1)).type, 'say');
});

test('a reply question never offers the replies of a same-English greeting as wrong', () => {
  const g = structuredClone(f1); g.sets[1].reply = 'welcome';   // zubu ("hello") now answers with عazwa too
  const { phrases: ps, sets: ss } = flatten([g, f2]);
  for (let seed = 1; seed <= 50; seed++) {
    const q = makeQuestion('en-ar', ps.find((p) => p.id === 'welcome'), ps, ss, seededRng(seed));
    if (q.prompt !== 'zabi' && q.prompt !== 'zubu') continue;
    assert.ok(!q.options.includes('zabi bak') && !q.options.includes('zabi bik'), q.options.join(' / '));
  }
});

test('a pool of one gives no question', () => {
  const one = flatten([{ id: 'lesson-01', title: 'x', sets: [f1.sets[4]] }]);
  assert.equal(makeQuestion('ar-en', one.phrases[0], one.phrases, one.sets, seededRng(1)), null);
  assert.equal(makeQuestion('en-ar', one.phrases[0], one.phrases, one.sets, seededRng(1)), null);
});

test('buildQuiz gives ten questions about ten different phrases, in both directions', () => {
  const dirs = new Set();
  for (let seed = 1; seed <= 10; seed++) {
    const qs = buildQuiz(phrases, sets, 10, seededRng(seed));
    assert.equal(qs.length, 10); assert.equal(new Set(qs.map(q => q.phraseId)).size, 10);
    for (const q of qs) { assert.ok(q.answer >= 0 && q.answer < q.options.length); dirs.add(q.dir); }
  }
  assert.deepEqual([...dirs].sort(), ['ar-en', 'en-ar']);
});

test('buildQuiz on a tiny pool returns what it can and stops', () => {
  const two = flatten([f2]); two.phrases.pop();
  assert.ok(buildQuiz(two.phrases, two.sets, 10, seededRng(1)).length <= 2);
});

test('after a reply, both phrases are explained, and a wrong choice', async () => {
  const { explain } = await import('../js/quiz.js');
  const q = makeQuestion('en-ar', byId('hi-back-f'), phrases, sets, seededRng(1));
  const wrong = q.options.indexOf('zabi bak');
  assert.deepEqual(explain(q, wrong, phrases), [
    'zabi means ‘hello’.', 'zabi bik means ‘hi back, to a woman’.',
    'You chose zabi bak, the form for speaking to a man.']);
  assert.equal(explain(q, q.answer, phrases).length, 2);
});

test('after other questions, the form is explained, and what a wrong choice was', async () => {
  const { explain } = await import('../js/quiz.js');
  const say = makeQuestion('en-ar', byId('glada'), phrases, sets, seededRng(1));
  assert.deepEqual(explain(say, say.answer, phrases), ['fāriza is the feminine form, used for a woman.']);
  const yes = makeQuestion('en-ar', byId('yes'), phrases, sets, seededRng(1));
  const other = yes.options.findIndex((o, i) => i !== yes.answer);
  const p = phrases.find((x) => x.ar === yes.options[other]);
  assert.deepEqual(explain(yes, yes.answer, phrases), ['ayzu means ‘yes’.']);
  assert.ok(explain(yes, other, phrases)[1].startsWith(`You chose ${p.ar}, which means`));
  const m = makeQuestion('ar-en', byId('yes'), phrases, sets, seededRng(2));
  const mOther = m.options.findIndex((o, i) => i !== m.answer);
  assert.match(explain(m, mOther, phrases)[1], /^You chose ‘.+’, which is .+\.$/u);
});

test('a reply about yourself is asked with the greeting in the matching form', () => {
  const lesson = { id: 'lesson-01', title: 'x', sets: [
    { id: 'how', reply: 'fine', forms: [ { id: 'how-m', ar: 'kayfu', en: 'how are you? (to a man)' },
      { id: 'how-f', ar: 'kayfi', en: 'how are you? (to a woman)' } ] },
    { id: 'fine', forms: [ { id: 'fine-m', ar: 'zayn', en: 'fine (m)' }, { id: 'fine-f', ar: 'zayna', en: 'fine (f)' } ] },
    { id: 'yes', forms: [ { id: 'yes', ar: 'ayzu', en: 'yes' } ] } ] };
  const { phrases: ps, sets: ss } = flatten([lesson]);
  for (let seed = 1; seed <= 30; seed++) {
    const q = makeQuestion('en-ar', ps.find((p) => p.id === 'fine-f'), ps, ss, seededRng(seed));
    assert.equal(q.type, 'reply'); assert.equal(q.prompt, 'kayfi'); assert.equal(q.options[q.answer], 'zayna');
    assert.ok(q.options.includes('zayn'));
  }
});

test('a reply never offers another reply ending in the same word as wrong', () => {
  const lesson = { id: 'lesson-01', title: 'x', sets: [
    { id: 'q', reply: 'a', forms: [ { id: 'q', ar: 'inti zayna?', en: 'are you fine? (to a woman)' } ] },
    { id: 'a', forms: [ { id: 'a', ar: 'ayzu, ana zayna', en: 'yes, I am fine (said by a woman)' } ] },
    { id: 'h', reply: 'b', forms: [ { id: 'h', ar: 'kayfi?', en: 'how are you? (to a woman)' } ] },
    { id: 'b', forms: [ { id: 'b', ar: 'hamdu zayna', en: 'fine, thanks (said by a woman)' } ] },
    { id: 'n', forms: [ { id: 'n', ar: 'lā', en: 'no' } ] } ] };
  const { phrases: ps, sets: ss } = flatten([lesson]);
  for (let seed = 1; seed <= 30; seed++) {
    const q = makeQuestion('en-ar', ps.find((p) => p.id === 'a'), ps, ss, seededRng(seed));
    assert.ok(!q.options.includes('hamdu zayna'), q.options.join(' / '));
  }
});

test('a reply never offers, as wrong, the reply to the same question asked of someone else', () => {
  const lesson = { id: 'lesson-01', title: 'x', sets: [
    { id: 'who', reply: 'i-am', forms: [ { id: 'who', ar: 'mazu inta?', en: 'who are you? (to a man)' } ] },
    { id: 'i-am', forms: [ { id: 'i-am', ar: 'ana …', en: 'I am …' } ] },
    { id: 'who-pl', reply: 'we-are', forms: [ { id: 'who-pl', ar: 'mazu intu?', en: 'who are you? (to a group)' } ] },
    { id: 'we-are', forms: [ { id: 'we-are', ar: 'niḥna … w…', en: 'we are … and …' } ] },
    { id: 'yes', forms: [ { id: 'yes', ar: 'ayzu', en: 'yes' } ] },
    { id: 'no', forms: [ { id: 'no', ar: 'lā', en: 'no' } ] },
    { id: 'thanks', forms: [ { id: 'thanks', ar: 'šukzi', en: 'thank you' } ] } ] };
  const { phrases: ps, sets: ss } = flatten([lesson]);
  for (let seed = 1; seed <= 30; seed++) {
    const q = makeQuestion('en-ar', ps.find((p) => p.id === 'we-are'), ps, ss, seededRng(seed));
    assert.equal(q.type, 'reply'); assert.equal(q.prompt, 'mazu intu?');
    assert.ok(!q.options.includes('ana …'), q.options.join(' / '));
  }
});

test('a reply with a gap never offers, as wrong, a reply that fills the gap', () => {
  const lesson = { id: 'lesson-01', title: 'x', sets: [
    { id: 'q-f', reply: 'no-i-am', forms: [ { id: 'q-f', ar: 'inti …?', en: 'are you …? (to a woman)' } ] },
    { id: 'no-i-am', forms: [ { id: 'no-i-am', ar: 'lā, ana miš …, ana …', en: 'no, I am not …, I am …' } ] },
    { id: 'q-m', reply: 'yes-i-am', forms: [ { id: 'q-m', ar: 'inta …?', en: 'are you …? (to a man)' } ] },
    { id: 'yes-i-am', forms: [ { id: 'yes-i-am', ar: 'ayzu, ana …', en: 'yes, I am …' } ] },
    { id: 'q-fine', reply: 'yes-fine', forms: [ { id: 'q-fine', ar: 'inti zayna?', en: 'are you fine? (to a woman)' } ] },
    { id: 'yes-fine', forms: [ { id: 'yes-fine', ar: 'ayzu, ana zayna', en: 'yes, I am fine (said by a woman)' } ] },
    { id: 'thanks', forms: [ { id: 'thanks', ar: 'šukzi', en: 'thank you' } ] },
    { id: 'hello', forms: [ { id: 'hello', ar: 'zubu', en: 'hello' } ] } ] };
  const { phrases: ps, sets: ss } = flatten([lesson]);
  for (let seed = 1; seed <= 30; seed++) {
    const q = makeQuestion('en-ar', ps.find((p) => p.id === 'no-i-am'), ps, ss, seededRng(seed));
    assert.equal(q.type, 'reply'); assert.equal(q.prompt, 'inti …?');
    assert.ok(!q.options.includes('ayzu, ana zayna'), q.options.join(' / '));
  }
});

// A one-word card's wrong choices: after its set's other forms, the one-word cards of its own
// lesson nearest to it (three of the nearest six), so a number is asked among numbers.
const greetings = { id: 'lesson-01', title: 'x', sets: [
  { id: 'hi', forms: [ { id: 'hi', ar: 'zabi', en: 'hello' } ] },
  { id: 'bye', forms: [ { id: 'bye', ar: 'zubi', en: 'goodbye' } ] },
  { id: 'thanks', forms: [ { id: 'thanks', ar: 'šukzi', en: 'thank you' } ] } ] };
const counting = { id: 'lesson-02', title: 'x', sets: [
  ...['un', 'du', 'tri', 'kat', 'pen'].map((w, i) => ({ id: w, forms: [ { id: w, ar: w, en: ['one', 'two', 'three', 'four', 'five'][i] } ] })),
  { id: 'five-books', forms: [ { id: 'five-books', ar: 'pen kitu', en: 'five books' } ] },
  ...['sis', 'sep', 'ok', 'nev', 'dek'].map((w, i) => ({ id: w, forms: [ { id: w, ar: w, en: ['six', 'seven', 'eight', 'nine', 'ten'][i] } ] })),
  { id: 'how-many', forms: [ { id: 'how-many', ar: 'kam kitu endak?', en: 'how many books do you have?' } ] },
  { id: 'fine-but', forms: [ { id: 'fine-but', ar: 'ana zayna bas tabe', en: 'I am fine but tired' } ] } ] };
const counted = flatten([greetings, counting]);
const countedById = (id) => counted.phrases.find((p) => p.id === id);
const wrongOf = (q) => q.options.filter((_, i) => i !== q.answer);

test("a one-word card's wrong choices are the one-word cards nearest it in its own lesson", () => {
  // Nearest first, the sentence between pen and sis skipped, lesson 1's cards never taken.
  const near = { pen: ['kat', 'tri', 'sis', 'du', 'sep', 'un'], un: ['du', 'tri', 'kat', 'pen', 'sis', 'sep'] };
  for (const [id, ids] of Object.entries(near)) {
    for (let seed = 1; seed <= 50; seed++) {
      const say = makeQuestion('en-ar', countedById(id), counted.phrases, counted.sets, seededRng(seed));
      assert.equal(say.type, 'say'); assert.equal(say.options.length, 4);
      for (const w of wrongOf(say)) assert.ok(ids.includes(w), `${id}, seed ${seed}: ${say.options.join(' / ')}`);
      const mean = makeQuestion('ar-en', countedById(id), counted.phrases, counted.sets, seededRng(seed));
      assert.equal(mean.options.length, 4);
      const english = ids.map((x) => countedById(x).en);
      for (const w of wrongOf(mean)) assert.ok(english.includes(w), `${id}, seed ${seed}: ${mean.options.join(' / ')}`);
    }
  }
});

test('with too few one-word cards in its lesson, the rest of the pool fills the choices', () => {
  const lesson = { id: 'lesson-01', title: 'x', sets: [
    { id: 'yes', forms: [ { id: 'yes', ar: 'ayzu', en: 'yes' } ] },
    { id: 'thanks-a-lot', forms: [ { id: 'thanks-a-lot', ar: 'šukzi ktir', en: 'thanks a lot' } ] },
    { id: 'no', forms: [ { id: 'no', ar: 'lā', en: 'no' } ] },
    { id: 'good-night', forms: [ { id: 'good-night', ar: 'tisba ala zubu', en: 'good night' } ] },
    { id: 'good-day', forms: [ { id: 'good-day', ar: 'sabaḥ zubu', en: 'good morning' } ] } ] };
  const { phrases: ps, sets: ss } = flatten([lesson]);
  for (let seed = 1; seed <= 30; seed++) {
    const q = makeQuestion('en-ar', ps.find((p) => p.id === 'yes'), ps, ss, seededRng(seed));
    assert.equal(q.options.length, 4); assert.ok(q.options.includes('lā'), q.options.join(' / '));
  }
});

test('a card of more than one word still takes its choices from the whole pool', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 50; seed++) {
    const q = makeQuestion('en-ar', countedById('five-books'), counted.phrases, counted.sets, seededRng(seed));
    for (const w of wrongOf(q)) seen.add(/\s/.test(w) ? 'sentence' : 'word');
  }
  assert.deepEqual([...seen].sort(), ['sentence', 'word']);
});

// The security review's F77 (CON-67): a gapped reply is matched piece by piece, with no
// pattern built from the phrase.
test('a phrase fills a gapped reply when the pieces come in order, with something in every gap', () => {
  const fills = [['ayzu, ana …', 'ayzu, ana zayna'], ['lā, ana miš …, ana …', 'lā, ana miš zayna, ana ġariba'],
    ['niḥna … w…', 'niḥna zayna wġariba'], ['a…a', 'aba'], ['a…a', 'aaa'], ['a…a…a', 'aaaaa'], ['…', 'x'], ['a.c …', 'a.c d'], ['zubu', 'zubu']];
  const not = [['ayzu, ana …', 'ayzu, ana '], ['ayzu, ana …', 'ayzu, ana'], ['ayzu, ana …', 'x ayzu, ana zayna'], ['… ana', 'ana'],
    ['a…a', 'aa'], ['a…a…a', 'aaaa'], ['a…b…c', 'axbc'], ['a…b…c', 'abxc'], ['a.c …', 'abc d'], ['…', ''], ['a……', 'ab'], ['zubu', 'zubu!'], ['(a+)+ …', 'aaaa b']];
  for (const [gapped, text] of fills) assert.equal(fillsGap(gapped, text), true, `${gapped} / ${text}`);
  for (const [gapped, text] of not) assert.equal(fillsGap(gapped, text), false, `${gapped} / ${text}`);
});

test('the piece-by-piece match agrees with the pattern it replaces, over every short phrase and reply', () => {
  const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const old = (gapped, text) => new RegExp('^' + gapped.split('…').map(escape).join('.+') + '$', 'u').test(text);
  const all = (letters, max) => { let out = ['']; const every = ['']; for (let i = 0; i < max; i++) { out = out.flatMap((s) => letters.map((l) => s + l)); every.push(...out); } return every; };
  const texts = all(['a', 'b'], 7);
  let compared = 0;
  for (const gapped of all(['a', 'b', '…'], 5).filter((g) => g.includes('…'))) {
    for (const text of texts) { assert.equal(fillsGap(gapped, text), old(gapped, text), `${gapped} / ${text}`); compared += 1; }
  }
  assert.ok(compared > 50000, 'the control');
});

test('a reply with many gaps does not slow a question', () => {
  const long = `x${'a'.repeat(100)}b`;
  const lesson = { id: 'lesson-01', title: 'x', sets: [
    { id: 'q', reply: 'r', forms: [ { id: 'q', ar: 'mazu?', en: 'what?' } ] },
    { id: 'r', forms: [ { id: 'r', ar: `x${'…a'.repeat(6)}`, en: 'this and that' } ] },
    { id: 'long', forms: [ { id: 'long', ar: long, en: 'a long one' } ] },
    { id: 'yes', forms: [ { id: 'yes', ar: 'ayzu', en: 'yes' } ] },
    { id: 'no', forms: [ { id: 'no', ar: 'lā', en: 'no' } ] } ] };
  const { phrases: ps, sets: ss } = flatten([lesson]);
  const start = performance.now();
  const q = makeQuestion('en-ar', ps.find((p) => p.id === 'r'), ps, ss, seededRng(1));
  const took = performance.now() - start;
  assert.equal(q.type, 'reply');
  assert.ok(q.options.includes(long), 'the long phrase fills no gap, so it is offered as wrong');
  assert.ok(took < 500, `took ${Math.round(took)} ms`);
});
