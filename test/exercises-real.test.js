// The exercises over the real lessons in next/lessons/ (exercises spec §10: R1, R2, R11, R12,
// R17, R48, R49, R50). R2's and R17's checks work from the model and the identities themselves,
// not from what the engine says (F48), and each is first seen to fail on a planted fault.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { realI2, makeApp, strings, work } from './exercises-helpers.js';
import { tiles, wrongMeanings } from '../js/content.js';
import { openBuild, tapTile, checkRow } from '../js/build.js';
import { seededRng } from './shell-helpers.js';

const i2 = await realI2();
const model = JSON.parse(readFileSync(new URL('../lessons/model.json', import.meta.url), 'utf8'));
const byKey = new Map(i2.sentences.map((s) => [s.key, s]));
const lessons = i2.lessons.map((l) => l.id);
const itemScreens = ['question', 'build', 'understand'];

test('the real lessons give the exercises something to draw from', () => {
  assert.ok(lessons.length >= 2);
  for (const id of lessons) assert.ok(i2.sentences.some((s) => s.lesson === id), id);
});

// ---- Identities, read by the test itself (content-model §6.6) ----

// pattern/shape(slot=value,...), a value a word id (with :m or :f), or a nested identity.
function parse(key) {
  let i = 0;
  const until = (stops) => { const start = i; while (i < key.length && !stops.includes(key[i])) i++; return key.slice(start, i); };
  function identity() {
    const pattern = until('/'); i++;
    const shape = until('('); i++;
    const slots = [];
    while (key[i] !== ')') {
      const slot = until('='); i++;
      const start = i;
      const word = until(',()/');
      let value;
      if (key[i] === '/') { i -= word.length; value = identity(); } else value = { word: word.split(':')[0], as: word.split(':')[1] };
      slots.push({ slot, value, raw: key.slice(start, i) });
      if (key[i] === ',') i++;
    }
    i++;
    return { pattern, shape, slots };
  }
  const out = identity();
  assert.equal(i, key.length, `identity not read whole: ${key}`);
  return out;
}

const patterns = new Map(model.patterns.map((p) => [p.id, p]));
const earliest = (entries) => entries.reduce((a, b) => (b.lesson < a.lesson ? b : a));

// The latest lesson of the shapes and filler entries an identity names, nested ones included.
function lessonOf(id) {
  const p = patterns.get(id.pattern);
  let latest = p.shapes.find((s) => s.id === id.shape).lesson;
  for (const { slot, value } of id.slots) {
    const fill = p.slots.find((s) => s.id === slot).fill;
    const entries = value.pattern !== undefined ? fill.filter((e) => e.pattern === value.pattern) : fill.filter((e) => e.ref === value.word);
    assert.ok(entries.length > 0, `${id.pattern}.${slot}: no filler entry for ${JSON.stringify(value)}`);
    const entry = earliest(entries).lesson;
    if (entry > latest) latest = entry;
    if (value.pattern !== undefined) { const inner = lessonOf(value); if (inner > latest) latest = inner; }
  }
  return latest;
}

const wrongLessons = (sentences) => sentences.filter((s) => lessonOf(parse(s.key)) !== s.lesson);

test('R2 (F48): every real sentence\'s lesson is the latest lesson its identity\'s shapes and filler entries name, worked out from the model', () => {
  const planted = { ...i2.sentences.find((s) => s.lesson === 'lesson-02'), lesson: 'lesson-01' };
  assert.deepEqual(wrongLessons([planted]).map((s) => s.key), [planted.key], 'the check cannot see a wrong lesson');
  const wrong = wrongLessons(i2.sentences);
  assert.deepEqual(wrong.slice(0, 5).map((s) => `${s.key} says ${s.lesson}, model ${lessonOf(parse(s.key))}`), [], `${wrong.length} wrong`);
});

// Each slot of an identity and what fills it: a word, or a nested sentence as a whole by its
// identity. A slot is a top-level slot of the pattern's shape (content-model §7.4).
const values = (id) => new Map(id.slots.map(({ slot, raw }) => [slot, raw]));
const apart = (a, b) => { const va = values(a), vb = values(b); return [...new Set([...va.keys(), ...vb.keys()])].filter((k) => va.get(k) !== vb.get(k)).length; };
const label = (x) => `${x.en}|${x.who ?? ''}`;

// The wrong meanings of a sentence that do not come from another sentence of the same pattern
// and shape, one slot away, or two where fewer than three meanings lie one slot away.
function badWrongMeanings(s, given) {
  const me = parse(s.key);
  const kin = i2.sentences.filter((x) => x.key !== s.key && x.lesson <= s.lesson)
    .map((x) => ({ x, id: parse(x.key) })).filter(({ id }) => id.pattern === me.pattern && id.shape === me.shape);
  const oneAway = new Set(kin.filter(({ id }) => apart(id, me) === 1).map(({ x }) => label(x)));
  oneAway.delete(label(s));
  return given.filter((w) => !kin.some(({ x, id }) => label(x) === label(w) && (apart(id, me) === 1 || (apart(id, me) === 2 && oneAway.size < 3))));
}

test('R17 (F48): every wrong meaning is another sentence\'s English and who-note, of the same pattern, one slot away, or two where fewer than three are one away', () => {
  const s = i2.sentences.find((x) => wrongMeanings(x).length > 0);
  assert.deepEqual(badWrongMeanings(s, [{ en: 'A meaning from nowhere.' }]), [{ en: 'A meaning from nowhere.' }], 'the check cannot see a wrong meaning');
  const bad = [];
  for (const x of i2.sentences) {
    const given = wrongMeanings(x).slice(0, 3);
    assert.ok(!given.some((w) => label(w) === label(x)), `${x.key} offers its own meaning as wrong`);
    for (const w of badWrongMeanings(x, given)) bad.push(`${x.key}: ${w.en}`);
  }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} wrong meaning(s) without their source`);
});

// ---- Drawn 1,000 times (R11, R17, R49) ----

const LENGTHS = ['short', 'medium', 'long'];
const choices = ['all', ...lessons];
const chosenOf = (choice) => (choice === 'all' ? lessons : [choice]);

test('R11: building items drawn 1,000 times, in the sentence builder and in the quiz, are I2 sentences only, from the choice', () => {
  let drawn = 0;
  const where = new Set();
  for (let seed = 1; drawn < 1000; seed++) {
    const choice = choices[seed % choices.length];
    const app = makeApp(i2, { seed, open: choice });
    if (seed % 3 === 0) app.startQuiz(LENGTHS[seed % 9 / 3 | 0]); else app.startBuilder();
    for (let i = 0; i < 60 && itemScreens.includes(app.view().screen); i++) {
      const v = app.view();
      if (v.screen === 'build') {
        drawn++;
        where.add(v.activity);
        assert.ok(byKey.has(v.key), v.key);
        assert.ok(chosenOf(choice).includes(byKey.get(v.key).lesson), `${choice}: ${v.key}`);
      }
      work(app);
    }
  }
  assert.deepEqual([...where].sort(), ['builder', 'quiz']);
});

test('R17: understanding items drawn 1,000 times, in quizzes, show no English before the tap, one right meaning and no two equal', () => {
  let drawn = 0;
  for (let seed = 1; drawn < 1000; seed++) {
    const app = makeApp(i2, { seed, open: choices[seed % choices.length] });
    app.startQuiz(LENGTHS[seed % 3]);
    for (let i = 0; i < 60 && itemScreens.includes(app.view().screen); i++) {
      const v = app.view();
      if (v.screen === 'understand') {
        drawn++;
        const s = byKey.get(v.key);
        assert.ok(s, v.key);
        assert.equal(v.activity, 'quiz');
        const text = strings({ ...v, key: undefined }).join('\n');
        for (const en of [s.en, ...wrongMeanings(s).slice(0, 3).map((w) => w.en)]) assert.ok(!text.includes(en), `${s.key}: ${en} before the tap`);
        if (seed % 4 < 2) app.know(); else app.cantRemember();
        if (app.view().stage === 'type') app.showMeanings('my guess');
        const shown = app.view().meanings.map(label);
        assert.equal(new Set(shown).size, shown.length, s.key);
        assert.equal(shown.filter((l) => l === label(s)).length, 1, s.key);
        app.pick(0); app.next();
      } else work(app);
    }
  }
});

test('R49: quizzes drawn 1,000 times hold items of each kind, from the choice only, a tiles stage on every building item, and only I2\'s sentences', () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const app = makeApp(i2, { seed });
    const choice = choices[seed % choices.length];
    app.openChoice(choice); app.startQuiz(LENGTHS[seed % 3]);
    const kinds = new Set();
    for (let i = 0; i < 60 && itemScreens.includes(app.view().screen); i++) {
      const v = app.view();
      kinds.add(v.screen);
      if (v.screen === 'question') assert.ok(chosenOf(choice).includes(i2.cards.find((c) => c.id === v.question.phraseId).lessonId));
      else { assert.ok(byKey.has(v.key)); assert.ok(chosenOf(choice).includes(byKey.get(v.key).lesson)); }
      if (v.screen === 'build') { app.no(); assert.equal(app.view().stage, 'tiles'); assert.ok(app.view().tiles.length > 0); app.showAnswer(); app.next(); } else work(app);
    }
    assert.deepEqual([...kinds].sort(), ['build', 'question', 'understand'], `seed ${seed}`);
  }
});

// ---- Every accepted way of every real sentence with a board (R12) ----

test('R12: every accepted way of every real sentence with a board is built right from its tiles, token for token', () => {
  const rng = seededRng(5);
  let ways = 0;
  for (const s of i2.sentences) {
    const board = tiles(s);
    if (board.length === 0) continue;
    for (const way of s.wayTokens) {
      const item = openBuild(s, board, rng);
      item.stage = 'tiles';
      for (const token of way) tapTile(item, item.board.findIndex((t, j) => t === token && !item.row.includes(j)));
      assert.equal(checkRow(item), 'right', `${s.key}: ${way.join(' ')}`);
      ways++;
    }
  }
  assert.ok(ways >= i2.sentences.length);
});

// ---- The home, a choice's screen, and a round of each kind (R1, R2, R48, R50) ----

test('R1, R2, R48, R50: from the real lessons, the home lists all lessons so far, each lesson with its summary and Progress; each choice\'s screen has its name and three activities, and from it a builder round has five items and a quiz of each length its number of each kind, each ending on the finish; Notes and patterns lists the choice\'s patterns; Progress, from the home, shows every lesson', () => {
  const counts = (items) => ['question', 'build', 'understand'].map((k) => items.filter((x) => x === k).length);
  for (const choice of choices) {
    const app = makeApp(i2, { seed: 2 });
    const home = app.view();
    assert.equal(home.heading, 'What do you want to work on?');
    assert.deepEqual(home.choices, [{ id: 'all', label: 'All lessons so far' }, ...i2.lessons.map((l) => ({ id: l.id, label: l.title, summary: l.summary }))]);
    assert.ok(i2.lessons.every((l) => typeof l.summary === 'string' && l.summary.length > 0), 'every real lesson has a summary');
    assert.deepEqual(home.actions, ['progress']);
    assert.equal('choice' in home || 'activities' in home, false, 'none marked as chosen, and no activity of a choice\'s');
    app.openChoice(choice);
    const v = app.view();
    const lesson = i2.lessons.find((l) => l.id === choice);
    assert.deepEqual([v.screen, v.name, v.summary], ['choice', lesson ? lesson.title : 'All lessons so far', lesson?.summary], choice);
    assert.deepEqual(v.activities, [{ activity: 'patterns', has: true }, { activity: 'builder', has: true }, { activity: 'quiz', has: true }], choice);
    assert.equal(v.stats, undefined, 'no progress figure');
    const run = (start) => {
      start(app);
      const kinds = [];
      for (let n = 0; n < 60 && itemScreens.includes(app.view().screen); n++) { kinds.push(app.view().screen); work(app, false); }
      const done = app.view();
      assert.equal(done.screen, 'done');
      assert.equal(done.short, undefined, `${choice} ran short`);
      assert.equal(done.missed.length, kinds.length);
      assert.ok(done.missed.every((m) => m.ar && m.en));
      app.back();
      assert.deepEqual([app.view().screen, app.view().choice], ['choice', choice], '"Back" on the finish opens the choice\'s screen');
      return kinds;
    };
    assert.deepEqual(run((a) => a.startBuilder()), Array(5).fill('build'), choice);
    assert.deepEqual(counts(run((a) => a.startQuiz('short'))), [5, 3, 2], choice);
    assert.deepEqual(counts(run((a) => a.startQuiz('medium'))), [11, 6, 3], choice);
    assert.deepEqual(counts(run((a) => a.startQuiz('long'))), [22, 13, 5], choice);
    app.openPatterns();
    const listed = app.view().groups.flatMap((g) => g.patterns.map((p) => p.id));
    assert.deepEqual(listed, i2.patterns.filter((p) => chosenOf(choice).includes(p.lesson)).map((p) => p.id), choice);
    app.goHome(); app.showProgress();
    assert.deepEqual(app.view().stats.lessons.map((l) => l.id), lessons, `${choice}: Progress shows every lesson`);
  }
});
