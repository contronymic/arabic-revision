// The exercises over the real lessons in next/lessons/ (exercises spec §10: R1, R2, R11, R12,
// R17, R48, R49). R2's and R17's checks work from the model and the identities themselves,
// not from what the engine says (F48), and each is first seen to fail on a planted fault.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { realI2, makeApp, strings, work, playAll } from './exercises-helpers.js';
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

test('R11: building items drawn 1,000 times, in both sections, are I2 sentences only, from the lessons chosen', () => {
  let drawn = 0;
  for (let seed = 1; drawn < 1000; seed++) {
    const lesson = lessons[seed % lessons.length];
    const app = makeApp(i2, { seed });
    if (seed % 3 === 0) { app.openMixed(); app.setMixed(lesson, true); app.startMixed(); } else { app.openSection(lesson); app.startBuild(); }
    for (let i = 0; i < 12 && itemScreens.includes(app.view().screen); i++) {
      const v = app.view();
      if (v.screen === 'build') {
        drawn++;
        assert.ok(byKey.has(v.key), v.key);
        assert.equal(byKey.get(v.key).lesson, lesson);
      }
      work(app);
    }
  }
});

test('R17: understanding items drawn 1,000 times show no English before the tap, one right meaning and no two equal', () => {
  let drawn = 0;
  for (let seed = 1; drawn < 1000; seed++) {
    const app = makeApp(i2, { seed });
    if (seed % 2) { app.openSection(lessons[seed % lessons.length]); app.startQuiz(); } else { app.openMixed(); app.startMixed(); }
    for (let i = 0; i < 12 && itemScreens.includes(app.view().screen); i++) {
      const v = app.view();
      if (v.screen === 'understand') {
        drawn++;
        const s = byKey.get(v.key);
        assert.ok(s, v.key);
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

test('R49: mixed rounds drawn 1,000 times hold items of each kind, from the lessons chosen only, with no tiles stage, and only I2\'s sentences', () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const app = makeApp(i2, { seed });
    app.openMixed();
    const chosen = seed % 3 === 0 ? lessons : [lessons[seed % lessons.length]];
    if (chosen.length === 1) app.setMixed(chosen[0], true);
    app.startMixed();
    const kinds = new Set();
    for (let i = 0; i < 12 && itemScreens.includes(app.view().screen); i++) {
      const v = app.view();
      kinds.add(v.screen);
      if (v.screen === 'question') assert.ok(chosen.includes(i2.cards.find((c) => c.id === v.question.phraseId).lessonId));
      else { assert.ok(byKey.has(v.key)); assert.ok(chosen.includes(byKey.get(v.key).lesson)); }
      if (v.screen === 'build') { app.said(); assert.equal(app.view().stage, 'answer'); assert.equal(app.view().tiles, undefined); app.mark('right'); } else work(app);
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

// ---- A round of each kind, and each section (R1, R48) ----

test('R1, R48: from the real lessons, each section offers its four parts, and a round of each kind has its set number and ends on the finish', () => {
  for (const lesson of lessons) {
    const app = makeApp(i2, { seed: 2 });
    app.openSection(lesson);
    assert.deepEqual(app.view().parts.map((p) => [p.part, p.has]), [['cards', true], ['patterns', true], ['build', true], ['quiz', true]]);
    const sizes = {};
    for (const [start, arg] of [['startCards', 'en-ar'], ['startBuild'], ['startQuiz']]) {
      app.openSection(lesson); app[start](arg);
      let n = 0;
      for (; n < 20 && itemScreens.includes(app.view().screen); n++) work(app, false);
      sizes[start] = n;
      assert.equal(app.view().screen, 'done');
      assert.equal(app.view().missed.length, n);
      assert.ok(app.view().missed.every((m) => m.ar && m.en));
    }
    assert.deepEqual(sizes, { startCards: 10, startBuild: 5, startQuiz: 9 }, lesson);
  }
  const app = makeApp(i2); app.openMixed(); app.startMixed(); playAll(app);
  assert.equal(app.view().total, 9);
});
