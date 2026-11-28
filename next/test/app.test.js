// The exercises, driven through app.js (exercises spec §8; R1, R2, R7, R11, R12, R15, R17,
// R18, R20, R22, R48, R49; SR13, SR15), over the engine's I2 for the made-up lessons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { madeUpI2, makeApp, strings, work, playAll } from './exercises-helpers.js';
import { tiles, wrongMeanings } from '../js/content.js';
import { createStore, emptyState, PROGRESS, ANSWERS } from '../js/store.js';
import { createStore as createV1Store, STORAGE_KEY as V1_KEY } from '../../js/store.js';
import { memoryStorage, throwingStorage } from './shell-helpers.js';

const i2 = await madeUpI2();
const sentencesOf = (lesson) => i2.sentences.filter((s) => s.lesson === lesson);
const byKey = new Map(i2.sentences.map((s) => [s.key, s]));
const answersIn = (storage) => createStore(storage).answers().map((x) => x.rec);
const itemScreens = ['question', 'build', 'understand'];

// Starts a round and gathers each item's view as first shown, working each one.
function itemsOf(app, right = true) {
  const seen = [];
  for (let i = 0; i < 40 && itemScreens.includes(app.view().screen); i++) { seen.push(app.view()); work(app, right); }
  return seen;
}

// ---- The home and the sections (§8.1; R2, R48) ----

test('the home lists each lesson with its summary, mixed practice, said differently with its count, and progress', () => {
  const v = makeApp(i2).view();
  assert.equal(v.screen, 'home');
  assert.deepEqual(v.lessons, [{ id: 'lesson-01', title: 'Lesson 1', summary: 'Made-up words for the tests.' }, { id: 'lesson-02', title: 'Lesson 2' }]);
  assert.equal(v.differently, 0);
  assert.deepEqual(v.notices, { saveFailed: false, unreadable: false, setAside: false, full: false, someMissing: false, noBuilt: false });
});

test('R48: a lesson section offers its four parts in order, each with whether it has anything', () => {
  const app = makeApp(i2);
  app.openSection('lesson-02');
  const v = app.view();
  assert.equal(v.screen, 'section');
  assert.equal(v.lesson.id, 'lesson-02');
  assert.deepEqual(v.parts.map((p) => [p.part, p.has]), [['cards', true], ['patterns', true], ['build', true], ['quiz', true]]);
});

test('R48: a part with nothing to offer says so and opens nothing', () => {
  const bare = { ...i2, patterns: i2.patterns.filter((p) => p.lesson !== 'lesson-02') };
  const app = makeApp(bare);
  app.openSection('lesson-02');
  assert.equal(app.view().parts.find((p) => p.part === 'patterns').has, false);
  app.showPatterns();
  assert.equal(app.view().screen, 'section');
});

test('R2, R48: every part of a section draws only from its lesson', () => {
  for (const lesson of ['lesson-01', 'lesson-02']) {
    for (const [start, dir] of [['startCards', 'en-ar'], ['startCards', 'ar-en'], ['startBuild'], ['startQuiz']]) {
      for (let seed = 1; seed <= 5; seed++) {
        const app = makeApp(i2, { seed });
        app.openSection(lesson); app[start](dir);
        for (const v of itemsOf(app)) {
          if (v.screen === 'question') assert.equal(i2.cards.find((c) => c.id === v.question.phraseId).lessonId, lesson);
          else assert.equal(byKey.get(v.key).lesson, lesson, `${start} ${v.key}`);
        }
      }
    }
    const app = makeApp(i2); app.openSection(lesson); app.showPatterns();
    assert.deepEqual(app.view().patterns.map((p) => p.id), i2.patterns.filter((p) => p.lesson === lesson).map((p) => p.id));
  }
});

// ---- Rounds (§8.2; R1) ----

test('R1: each kind of round has its set number of items and ends on the finish', () => {
  const counts = (start, lesson) => {
    const app = makeApp(i2, { seed: 3 });
    if (lesson) { app.openSection(lesson); app[start](); } else { app.openMixed(); app.startMixed(); }
    const kinds = itemsOf(app).map((v) => v.screen);
    assert.equal(app.view().screen, 'done');
    return kinds;
  };
  assert.equal(counts('startBuild', 'lesson-02').filter((k) => k === 'build').length, 5);
  const quiz = counts('startQuiz', 'lesson-01');
  assert.equal(quiz.filter((k) => k === 'understand').length, 3);
  assert.equal(quiz.filter((k) => k === 'question').length, 6);
  const mixed = counts();
  assert.deepEqual([mixed.filter((k) => k === 'build').length, mixed.filter((k) => k === 'understand').length, mixed.filter((k) => k === 'question').length], [3, 2, 4]);
});

test('R1: the finish says how it went and lists every item missed, not yet or said differently, with its prompt and answer', () => {
  const app = makeApp(i2, { seed: 5 });
  app.openSection('lesson-02'); app.startBuild();
  const first = app.view(); app.said(); app.showAnswer(); app.mark('notyet');
  const second = app.view(); app.said(); app.showAnswer(); app.mark('differently');
  playAll(app, true);
  const v = app.view();
  assert.equal(v.screen, 'done');
  assert.equal(v.heading, '3 of 5 said right');
  assert.deepEqual(v.missed.map((m) => [m.en, m.ar, m.how]), [
    [first.english, byKey.get(first.key).ar, 'notyet'], [second.english, byKey.get(second.key).ar, 'differently']]);
  const mixed = makeApp(i2, { seed: 5 }); mixed.openMixed(); mixed.startMixed(); playAll(mixed, false);
  assert.match(mixed.view().heading, /^0 of 9 right$/);
  assert.equal(mixed.view().missed.length, 9);
  assert.ok(mixed.view().missed.every((m) => m.ar && m.en));
});

test('R1 (F52): no round asks about one phrase twice, across its kinds', () => {
  // Every sentence that is not a lesson's phrase is answered already, so the phrases, never
  // answered, are drawn first: the case where a phrase could be asked twice.
  const storage = memoryStorage(), store = createStore(storage);
  for (const s of i2.sentences.filter((x) => !x.phraseId)) store.addAnswer({ k: s.key, p: s.patterns, s: s.lesson, t: 'build', d: '2026-11-27', m: 'right', r: false });
  let phraseSentences = 0;
  for (let seed = 1; seed <= 40; seed++) {
    for (const lesson of [null, 'lesson-01', 'lesson-02']) {
      const app = makeApp(i2, { seed, storage });
      if (lesson) { app.openSection(lesson); app.startQuiz(); } else { app.openMixed(); app.startMixed(); }
      const items = itemsOf(app);
      phraseSentences += items.filter((v) => v.screen !== 'question' && byKey.get(v.key).phraseId).length;
      const phrases = items.map((v) => (v.screen === 'question' ? v.question.phraseId : byKey.get(v.key).phraseId)).filter(Boolean);
      assert.equal(new Set(phrases).size, phrases.length, `seed ${seed} ${lesson}: ${phrases}`);
    }
  }
  assert.ok(phraseSentences > 0, 'no phrase was drawn as a sentence, so the case was never met');
});

test('a round keeps the I2 result it started with; new lessons apply from the next round', () => {
  const app = makeApp(i2);
  app.openSection('lesson-02'); app.startBuild();
  const key = app.view().key;
  app.setContent({ ...i2, sentences: [], lessons: i2.lessons.slice(0, 1) });
  app.said(); app.showAnswer();
  assert.equal(app.view().ar, byKey.get(key).ar);
  playAll(app);
  assert.equal(app.view().screen, 'done');
  app.goHome();
  assert.deepEqual(app.view().lessons.map((l) => l.id), ['lesson-01']);
});

// ---- Building (§8.3; R11, R12) ----

test('R12: at the say stage no Arabic of the sentence is anywhere in the screen\'s description', () => {
  for (const section of ['lesson-01', 'lesson-02', 'mixed']) {
    for (let seed = 1; seed <= 10; seed++) {
      const app = makeApp(i2, { seed });
      if (section === 'mixed') { app.openMixed(); app.startMixed(); } else { app.openSection(section); app.startBuild(); }
      for (let i = 0; i < 12 && itemScreens.includes(app.view().screen); i++) {
        const v = app.view();
        if (v.screen === 'build') {
          const s = byKey.get(v.key);
          assert.equal(v.stage, 'say');
          const text = strings({ ...v, key: undefined }).join('\n');
          const words = new Set(text.split(/[^\p{L}\p{M}ع]+/u));
          for (const ar of s.ways) assert.ok(!text.includes(ar), `${ar} shown at the say stage`);
          for (const t of [...s.wayTokens.flat(), ...tiles(s)]) assert.ok(!words.has(t), `the tile ${t} shown at the say stage`);
        }
        work(app);
      }
    }
  }
});

test('R12: in a lesson section, either tap opens the tiles; the answer comes only through them', () => {
  for (const tap of ['said', 'cantRemember']) {
    const app = makeApp(i2);
    app.openSection('lesson-01'); app.startBuild();
    app.showAnswer(); assert.equal(app.view().stage, 'say', 'no way to the answer before the tap');
    app[tap]();
    const v = app.view();
    assert.equal(v.stage, 'tiles');
    assert.equal(v.ar, undefined);
    assert.ok(v.tiles.length >= 2 && v.tiles.length <= 9);
    app.showAnswer();
    assert.equal(app.view().stage, 'answer');
    assert.equal(app.view().ar, byKey.get(v.key).ar);
  }
});

test('R12, R49: mixed practice has no tiles stage: "I said it" opens the answer', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const app = makeApp(i2, { seed }); app.openMixed(); app.startMixed();
    for (let i = 0; i < 12 && itemScreens.includes(app.view().screen); i++) {
      if (app.view().screen === 'build') {
        assert.equal(app.view().tiles, undefined);
        app.said(); assert.equal(app.view().stage, 'answer'); assert.equal(app.view().tiles, undefined);
        app.mark('right');
      } else work(app);
    }
  }
});

test('R12: the answer shows the main answer and the other accepted ways as "also right", and offers the marks after "I said it"', () => {
  const two = i2.sentences.find((s) => s.ways.length > 1 && s.lesson === 'lesson-02');
  assert.ok(two, 'the made-up lessons hold a sentence with two ways');
  const app = makeApp({ ...i2, sentences: [two] });
  app.openSection('lesson-02'); app.startBuild(); app.said(); app.showAnswer();
  const v = app.view();
  assert.equal(v.ar, two.ar);
  assert.deepEqual(v.also, two.ways.slice(1));
  assert.deepEqual(v.actions, ['right', 'notyet', 'differently']);
});

test('R12: "I can\'t remember" ends as not yet, offers no mark, and is kept at that tap', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage }); app.openMixed(); app.startMixed();
  while (app.view().screen !== 'build') work(app);
  const key = app.view().key;
  const before = answersIn(storage).length;
  app.cantRemember();
  assert.equal(answersIn(storage).length, before + 1);
  assert.deepEqual(answersIn(storage).at(-1), { k: key, p: byKey.get(key).patterns, s: 'mixed', t: 'build', d: '2026-11-28', m: 'notyet', r: true });
  assert.deepEqual(app.view().actions, ['next']);
  app.mark('right'); assert.equal(answersIn(storage).length, before + 1, 'no mark after I can\'t remember');
});

test('R12: after "I said it", the item cannot end without a mark', () => {
  const app = makeApp(i2); app.openSection('lesson-01'); app.startBuild();
  app.said(); app.showAnswer();
  const position = app.view().position;
  app.next();
  assert.equal(app.view().position, position);
  assert.equal(app.view().stage, 'answer');
});

test('R12: a row is built right exactly when it equals one of the sentence\'s accepted ways, token for token', () => {
  for (const s of i2.sentences.filter((x) => tiles(x).length > 0)) {
    for (const way of s.wayTokens) {
      const app = makeApp({ ...i2, sentences: [s] }, { seed: 11 });
      app.openSection(s.lesson); app.startBuild(); app.said();
      const used = new Set();
      for (const token of way) {
        const i = app.view().tiles.findIndex((t, j) => t.text === token && !used.has(j));
        assert.notEqual(i, -1, `${s.key}: no tile for ${token}`);
        used.add(i); app.tile(i);
      }
      app.check();
      assert.equal(app.view().result, 'right', s.key);
    }
  }
  const s = i2.sentences.find((x) => x.wayTokens[0].length >= 2 && tiles(x).length > 0);
  const app = makeApp({ ...i2, sentences: [s] });
  app.openSection(s.lesson); app.startBuild(); app.said();
  const order = [...s.wayTokens[0]].reverse();
  const used = new Set();
  for (const token of order) { const i = app.view().tiles.findIndex((t, j) => t.text === token && !used.has(j)); used.add(i); app.tile(i); }
  app.check();
  assert.equal(app.view().result, 'notyet');
});

test('R12: a tile used is spent; undo takes back the last; after "built right" the row is final', () => {
  const s = i2.sentences.find((x) => x.wayTokens[0].length >= 2 && x.lesson === 'lesson-01');
  const app = makeApp({ ...i2, sentences: [s] });
  app.openSection('lesson-01'); app.startBuild(); app.said();
  const first = app.view().tiles.findIndex((t) => t.text === s.wayTokens[0][0]);
  app.tile(first); app.tile(first);
  assert.deepEqual(app.view().row, [s.wayTokens[0][0]]);
  assert.equal(app.view().tiles[first].spent, true);
  app.undo(); assert.deepEqual(app.view().row, []); assert.equal(app.view().tiles[first].spent, false);
  const used = new Set();
  for (const token of s.wayTokens[0]) { const i = app.view().tiles.findIndex((t, j) => t.text === token && !used.has(j)); used.add(i); app.tile(i); }
  app.check(); assert.equal(app.view().result, 'right'); assert.equal(app.view().final, true);
  const row = app.view().row; app.undo(); app.tile(0);
  assert.deepEqual(app.view().row, row);
});

test('R12, R22: f is kept only when the row was checked, and is the first check\'s result', () => {
  const s = i2.sentences.find((x) => x.wayTokens[0].length >= 2 && x.lesson === 'lesson-01');
  const run = (steps) => {
    const storage = memoryStorage();
    const app = makeApp({ ...i2, sentences: [s] }, { storage });
    app.openSection('lesson-01'); app.startBuild();
    steps(app);
    return answersIn(storage);
  };
  const tapWay = (app, way) => { const used = new Set(); for (const t of way) { const i = app.view().tiles.findIndex((x, j) => x.text === t && !used.has(j)); used.add(i); app.tile(i); } };
  assert.equal(run((app) => { app.said(); app.showAnswer(); app.mark('right'); })[0].f, undefined);
  assert.equal(run((app) => { app.said(); tapWay(app, [...s.wayTokens[0]].reverse()); app.check(); app.undo(); app.undo(); tapWay(app, s.wayTokens[0]); app.check(); app.showAnswer(); app.mark('right'); })[0].f, false);
  assert.equal(run((app) => { app.said(); tapWay(app, s.wayTokens[0]); app.check(); app.showAnswer(); app.mark('notyet'); })[0].f, true);
  const remembered = run((app) => { app.cantRemember(); tapWay(app, s.wayTokens[0]); app.check(); app.showAnswer(); app.next(); });
  assert.equal(remembered.length, 1);
  assert.deepEqual(remembered[0], { k: s.key, p: s.patterns, s: 'lesson-01', t: 'build', d: '2026-11-28', m: 'notyet', r: true, f: true });
});

test('R12: a double tap within 400 milliseconds does nothing', () => {
  let t = new Date(2026, 10, 28, 9, 0).getTime();
  const app = makeApp(i2, { now: () => new Date(t) });
  app.openSection('lesson-01'); app.startBuild();
  app.said(); assert.equal(app.view().stage, 'say', 'a tap at once after the round starts is ignored');
  t += 500; app.said(); assert.equal(app.view().stage, 'tiles');
  app.showAnswer(); assert.equal(app.view().stage, 'tiles', 'a second tap at once is ignored');
  t += 500; app.showAnswer(); assert.equal(app.view().stage, 'answer');
  const position = app.view().position;
  app.mark('right'); assert.equal(app.view().position, position);
  t += 500; app.mark('right'); assert.equal(app.view().position, position + 1);
});

test('R11: building items are I2 sentences only, from the lessons chosen, and a section offers none without tiles', () => {
  const noBoard = i2.sentences.filter((s) => s.lesson === 'lesson-01').slice(0, 3).map((s) => ({ ...s }));
  const app = makeApp({ ...i2, sentences: noBoard });
  app.openSection('lesson-01');
  assert.equal(app.view().parts.find((p) => p.part === 'build').has, false, 'copies the engine never gave have no tiles');
});

// ---- Which sentence next (§8.7; R15) ----

test('R15: rounds draw only sentences not yet shown until none is left, and a lesson\'s phrase only with those shown before', () => {
  const storage = memoryStorage();
  const lesson = sentencesOf('lesson-01');
  const fresh = lesson.filter((s) => !s.phraseId);
  const store = createStore(storage);
  for (const s of fresh.slice(0, fresh.length - 2)) store.addAnswer({ k: s.key, p: s.patterns, s: 'lesson-01', t: 'build', d: '2026-11-27', m: 'right', r: false });
  const app = makeApp(i2, { storage, seed: 9 });
  app.openSection('lesson-01'); app.startBuild();
  const keys = itemsOf(app).map((v) => v.key);
  const notShown = new Set(fresh.slice(-2).map((s) => s.key));
  assert.deepEqual(new Set(keys.slice(0, 2)), notShown);
  const phrases = new Set(lesson.filter((s) => s.phraseId).map((s) => s.key));
  assert.ok(keys.slice(2).every((k) => phrases.has(k)), 'phrases never answered come before sentences shown before');
});

// ---- Mixed practice (§8.1, §8.2; R2, R49) ----

test('R2, R49: mixed practice narrowed to one lesson draws every item from it; the choice survives a reload', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage }); app.openMixed();
  assert.deepEqual(app.view().choice, { all: true, lessons: [{ id: 'lesson-01', title: 'Lesson 1', chosen: false }, { id: 'lesson-02', title: 'Lesson 2', chosen: false }] });
  app.setMixed('lesson-02', true);
  const again = makeApp(i2, { storage }); again.openMixed();
  assert.deepEqual(again.view().choice.lessons.map((l) => l.chosen), [false, true]);
  assert.equal(again.view().choice.all, false);
  for (let seed = 1; seed <= 10; seed++) {
    const one = makeApp(i2, { storage, seed }); one.openMixed(); one.startMixed();
    for (const v of itemsOf(one)) {
      if (v.screen === 'question') assert.equal(i2.cards.find((c) => c.id === v.question.phraseId).lessonId, 'lesson-02');
      else assert.equal(byKey.get(v.key).lesson, 'lesson-02');
    }
  }
  again.setMixed('lesson-02', false);
  assert.equal(again.view().choice.all, true);
});

test('R2: a chosen lesson gone from I2 is dropped from the mixed choice', () => {
  const storage = memoryStorage(), st = emptyState(); st.prefs.mixed = ['lesson-09', 'lesson-02']; createStore(storage).save(st);
  const app = makeApp(i2, { storage }); app.openMixed();
  assert.deepEqual(app.view().choice.lessons.map((l) => l.chosen), [false, true]);
  const gone = emptyState(); gone.prefs.mixed = ['lesson-09']; const s2 = memoryStorage(); createStore(s2).save(gone);
  const app2 = makeApp(i2, { storage: s2 }); app2.openMixed();
  assert.equal(app2.view().choice.all, true);
});

// ---- Explanations, and the way in (§8.6; R18) ----

test('R18: an explanation shows what I2 holds and nothing it does not; Back returns to the list', () => {
  const app = makeApp(i2); app.openSection('lesson-01'); app.showPatterns();
  const full = i2.patterns.find((p) => p.id === 'p1-1');
  app.showExplain('p1-1');
  assert.deepEqual(app.view().pattern, { name: full.name, line: full.line, more: full.more, slips: full.slips, apart: full.apart });
  app.back(); assert.equal(app.view().screen, 'patterns');
  app.showExplain('p1-2');
  const bare = i2.patterns.find((p) => p.id === 'p1-2');
  assert.deepEqual(Object.keys(app.view().pattern).filter((k) => app.view().pattern[k] !== undefined && !(Array.isArray(app.view().pattern[k]) && app.view().pattern[k].length === 0)),
    ['name', 'line', ...(bare.more ? ['more'] : []), ...(bare.slips.length ? ['slips'] : []), ...(bare.apart ? ['apart'] : [])]);
});

test('R18: the way into each pattern a sentence uses is offered at its answer, and none before; Back returns to the stage unchanged', () => {
  const nested = i2.sentences.find((s) => s.patterns.length > 1 && s.lesson === 'lesson-02');
  assert.ok(nested, 'a sentence with a nested pattern');
  const app = makeApp({ ...i2, sentences: [nested] });
  app.openSection('lesson-02'); app.startBuild();
  assert.equal(app.view().patterns, undefined);
  app.said(); assert.equal(app.view().patterns, undefined);
  app.showAnswer();
  const answer = app.view();
  assert.deepEqual(answer.patterns.map((p) => p.id), nested.patterns.filter((id) => i2.patterns.some((p) => p.id === id)));
  app.showExplain(nested.patterns[0]);
  assert.equal(app.view().screen, 'explain');
  app.back();
  assert.deepEqual(app.view(), answer);
});

// ---- Said differently, and the progress page (§7.3, §8.8; R7, R20) ----

test('R20: "said it differently" is kept as such, adds one entry or moves its day, survives a reload, and can be removed', () => {
  const storage = memoryStorage();
  const s = sentencesOf('lesson-01')[0];
  const mark = (day) => { const app = makeApp({ ...i2, sentences: [s] }, { storage, day }); app.openSection('lesson-01'); app.startBuild(); app.said(); app.showAnswer(); app.mark('differently'); return app; };
  mark('2026-11-27');
  assert.equal(answersIn(storage).at(-1).m, 'differently');
  const app = mark('2026-11-28');
  app.goHome(); assert.equal(app.view().differently, 1);
  const reloaded = makeApp(i2, { storage }); reloaded.showDifferently();
  const v = reloaded.view();
  assert.deepEqual(v.entries, [{ k: s.key, d: '2026-11-28', en: s.en, ...(s.who ? { who: s.who } : {}), ar: s.ar, also: s.ways.slice(1) }]);
  reloaded.removeDifferently(s.key);
  assert.deepEqual(reloaded.view().entries, []);
  assert.deepEqual(createStore(storage).load().differently, []);
});

test('R20: an entry I2 no longer holds shows as no longer offered, with no Arabic', () => {
  const storage = memoryStorage(), st = emptyState(); st.differently = [{ k: 'p9-9/gone(x=y)', d: '2026-11-20' }]; createStore(storage).save(st);
  const app = makeApp(i2, { storage }); app.showDifferently();
  assert.deepEqual(app.view().entries, [{ k: 'p9-9/gone(x=y)', d: '2026-11-20', gone: true }]);
});

test('R7: the progress page keeps v1\'s figures and adds where progress is kept', () => {
  const app = makeApp(i2); app.showProgress();
  const v = app.view();
  assert.deepEqual(v.stats.lessons.map((l) => [l.id, l.total]), [['lesson-01', 6], ['lesson-02', 3]]);
  assert.deepEqual(v.lines, ['Your progress is kept in this browser, on this phone only.', 'This first version keeps its own progress, apart from the site\'s.']);
});

test('R7: storage that passes the probe then refuses a save: the learner is told and the round goes on', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage });
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  app.openSection('lesson-01'); app.startBuild();
  work(app);
  assert.equal(app.view().notices.saveFailed, true);
  assert.equal(app.view().position, 2);
  const blocked = makeApp(i2, { storage: throwingStorage() }); assert.equal(blocked.view().notices.saveFailed, true);
});

// ---- Understanding (§8.4; R17, SR15) ----

test('R17: no English before "I know it" or "I can\'t remember"; one right meaning, no two equal; the guess path keeps g', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const storage = memoryStorage();
    const app = makeApp(i2, { storage, seed }); app.openSection('lesson-02'); app.startQuiz();
    while (app.view().screen !== 'understand') work(app);
    const v = app.view(); const s = byKey.get(v.key);
    assert.equal(v.stage, 'ask'); assert.equal(v.ar, s.ar);
    const text = strings({ ...v, key: undefined }).join('\n');
    for (const en of [s.en, ...wrongMeanings(s).map((w) => w.en)]) assert.ok(!text.includes(en), `${en} shown at the ask stage`);
    if (seed % 2) app.know(); else app.cantRemember();
    if (app.view().stage === 'type') app.showMeanings('my own words');
    const meanings = app.view().meanings;
    const labels = meanings.map((m) => `${m.en}|${m.who ?? ''}`);
    assert.equal(new Set(labels).size, labels.length);
    assert.equal(labels.filter((l) => l === `${s.en}|${s.who ?? ''}`).length, 1);
    assert.ok(meanings.length >= 2 && meanings.length <= 4);
    const wrongAt = labels.findIndex((l) => l !== `${s.en}|${s.who ?? ''}`);
    app.pick(wrongAt);
    const rec = answersIn(storage).at(-1);
    assert.equal(rec.m, 'notyet'); assert.equal(rec.t, 'understand');
    if (seed % 2) assert.equal(rec.g, undefined); else assert.equal(rec.g, false);
    assert.equal(app.view().stage, 'result');
  }
});

test('R17: "I know it" reaches the meanings only through the type stage, which acts only with a letter typed', () => {
  const app = makeApp(i2); app.openSection('lesson-01'); app.startQuiz();
  while (app.view().screen !== 'understand') work(app);
  app.know(); assert.equal(app.view().stage, 'type'); assert.equal(app.view().meanings, undefined);
  for (const typed of ['', '   ', '123', '?!']) { app.showMeanings(typed); assert.equal(app.view().stage, 'type', JSON.stringify(typed)); }
  app.showMeanings('x'); assert.equal(app.view().stage, 'meanings'); assert.equal(app.view().typed, 'x');
});

test('R17: the right meaning marks right and any other tap not yet; "I can\'t remember" marks not yet whatever is tapped', () => {
  const marks = (path, pickRight) => {
    const storage = memoryStorage();
    const app = makeApp(i2, { storage }); app.openSection('lesson-01'); app.startQuiz();
    while (app.view().screen !== 'understand') work(app);
    const s = byKey.get(app.view().key);
    app[path]();
    if (app.view().stage === 'type') app.showMeanings('a word');
    const i = app.view().meanings.findIndex((m) => (m.en === s.en && (m.who ?? '') === (s.who ?? '')) === pickRight);
    app.pick(i);
    return answersIn(storage).at(-1);
  };
  assert.deepEqual([marks('know', true).m, marks('know', false).m], ['right', 'notyet']);
  assert.deepEqual([marks('cantRemember', true).m, marks('cantRemember', true).g, marks('cantRemember', false).g], ['notyet', true, false]);
  const storage = memoryStorage();
  const app = makeApp(i2, { storage }); app.openSection('lesson-01'); app.startQuiz();
  while (app.view().screen !== 'understand') work(app);
  app.know(); app.showMeanings('a word'); app.pick('none');
  assert.equal(answersIn(storage).at(-1).m, 'notyet');
});

test('R17, SR15: a distinctive typed string is in no stored value at all, under any name, after the item', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage }); app.openSection('lesson-01'); app.startQuiz();
  while (app.view().screen !== 'understand') work(app);
  const typed = 'zqxjv-distinctive-7731';
  app.know(); app.showMeanings(typed);
  assert.equal(app.view().typed, typed);
  app.pick(0);
  assert.equal(app.view().typed, typed, 'shown again at the result');
  app.next();
  playAll(app);
  for (const name of storage.keys()) assert.ok(!storage.getItem(name).includes(typed), name);
  assert.ok(!strings(app.view()).some((x) => x.includes(typed)), 'dropped when the item ends');
});

test('R17: the result shows the right meaning, what was tapped, and the way into each pattern', () => {
  const app = makeApp(i2); app.openSection('lesson-01'); app.startQuiz();
  while (app.view().screen !== 'understand') work(app);
  const s = byKey.get(app.view().key);
  app.cantRemember(); app.pick(0);
  const v = app.view();
  assert.deepEqual(v.rightMeaning, { en: s.en, ...(s.who ? { who: s.who } : {}) });
  assert.ok(v.picked);
  assert.deepEqual(v.patterns.map((p) => p.id), s.patterns.filter((id) => i2.patterns.some((p) => p.id === id)));
  assert.deepEqual(v.actions, ['next']);
});

test('R17: a sentence with no wrong meaning is not offered for understanding', () => {
  const lonely = sentencesOf('lesson-01').filter((s) => wrongMeanings(s).length > 0).slice(0, 1).map((s) => ({ ...s }));
  const app = makeApp({ ...i2, sentences: lonely }); app.openSection('lesson-01'); app.startQuiz();
  assert.ok(itemsOf(app).every((v) => v.screen === 'question'));
});

// ---- Marks kept from the first use (§7.1, §7.4; R22, SR13, R29 (3)) ----

test('R22: a round closed half-way has kept every answer made, each with every field its case names', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage, seed: 4 }); app.openMixed(); app.startMixed();
  const made = [];
  for (let i = 0; i < 5; i++) { const v = app.view(); if (v.screen !== 'question') made.push(v.key); work(app); }
  app.goHome();
  const kept = answersIn(storage);
  assert.deepEqual(kept.map((r) => r.k), made);
  for (const r of kept) {
    const want = r.t === 'build' ? ['k', 'p', 's', 't', 'd', 'm', 'r'] : ['k', 'p', 's', 't', 'd', 'm', 'r', ...(r.r ? ['g'] : [])];
    assert.deepEqual(Object.keys(r), want);
    assert.equal(r.s, 'mixed');
  }
});

test('SR13: an unreadable entry and one of v: 2 are byte for byte unchanged after rounds of each kind, and the learner is told', () => {
  for (const [name, raw] of [[ANSWERS, '{"v":2,"a":[]}'], [PROGRESS, '{not json'], [ANSWERS, '[]']]) {
    const storage = memoryStorage(); storage.setItem(name, raw);
    const app = makeApp(i2, { storage });
    assert.equal(app.view().notices.unreadable, true);
    for (const start of [['openSection', 'startCards'], ['openSection', 'startBuild'], ['openSection', 'startQuiz'], ['openMixed', 'startMixed']]) {
      app[start[0]]('lesson-01'); app[start[1]]('en-ar'); playAll(app); app.goHome();
    }
    assert.equal(storage.getItem(name), raw);
    assert.equal(app.view().notices.unreadable, true);
  }
});

test("R29 (3): after rounds of each kind, v1's entry is byte for byte as v1's own store wrote it", () => {
  const storage = memoryStorage();
  const v1 = createV1Store(storage), st = v1.load();
  st.cards['mo-zibul|en-ar'] = { box: 3, due: '2026-11-30', seen: '2026-11-26' }; st.rightDays['mo-zibul'] = ['2026-11-25']; st.prefs.scope = 'lesson-01';
  v1.save(st);
  const before = storage.getItem(V1_KEY);
  const app = makeApp(i2, { storage });
  for (const start of [['openSection', 'startCards'], ['openSection', 'startBuild'], ['openSection', 'startQuiz'], ['openMixed', 'startMixed']]) {
    app[start[0]]('lesson-01'); app[start[1]]('ar-en'); playAll(app); app.goHome();
  }
  app.openMixed(); app.setMixed('lesson-02', true); app.dismissInstallNote(); app.showDifferently();
  assert.equal(storage.getItem(V1_KEY), before);
  assert.deepEqual(storage.keys().sort(), [ANSWERS, PROGRESS, V1_KEY].sort());
});

// ---- The day, by the phone's own calendar (R6) ----

test('R6: an answer begun at 23:59 and made at 00:01 is kept under the day it was made, by the phone\'s calendar', () => {
  let t = new Date(2026, 10, 28, 23, 59, 0).getTime();
  const storage = memoryStorage();
  const app = makeApp(i2, { storage, now: () => new Date(t) });
  app.openSection('lesson-01'); app.startBuild();
  t = new Date(2026, 10, 29, 0, 1, 0).getTime();
  app.said(); t += 500; app.showAnswer(); t += 500; app.mark('right');
  assert.equal(answersIn(storage)[0].d, '2026-11-29');
});

// ---- Notices (§8.1) ----

test('the home tells of lessons that could not be loaded, and of built sentences unavailable', () => {
  const app = makeApp({ ...i2, problems: ['Could not load lesson-03.'] }, { noBuilt: true });
  assert.equal(app.view().notices.someMissing, true);
  assert.equal(app.view().notices.noBuilt, true);
});

// Review finding 3: a save refused because an entry is unreadable, or storage is full, is told
// as that, not as a browser that is not saving.
test('a save refused for an unreadable entry or a full store does not say the browser is not saving', () => {
  const storage = memoryStorage(); storage.setItem(PROGRESS, '{"v":2}');
  const app = makeApp(i2, { storage });
  app.dismissInstallNote();
  assert.equal(app.view().notices.unreadable, true);
  assert.equal(app.view().notices.saveFailed, false);
  const blocked = makeApp(i2, { storage: throwingStorage() });
  assert.deepEqual([blocked.view().notices.saveFailed, blocked.view().notices.unreadable], [true, false]);
});
