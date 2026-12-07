// The exercises, driven through app.js (exercises spec §8; R1, R2, R7, R11, R12, R15, R17,
// R18, R22, R48, R49, R50; SR13, SR15), over the engine's I2 for the made-up lessons.
// Rewritten for the screen changes of 6 December 2026 (CON-52; spec v0.4, §15.2): one home
// with the choice and four activities, no lesson sections, no cards, no mixed practice and no
// said-differently list. Rewritten again for the two-level home of 7 December 2026 (CON-66;
// spec v0.7, §15.3, step 2): the home lists the choices and Progress; a tap on a choice opens
// its screen, with its three activities and the ways back; the open choice is held in the
// page's memory and never kept, so the app made anew opens on the home.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { madeUpI2, makeApp, strings, work, playAll, tapWay } from './exercises-helpers.js';
import { tiles, wrongMeanings, orNothing } from '../js/content.js';
import { createStore, PROGRESS, ANSWERS } from '../js/store.js';
import { V1_LAST, v1At } from './v1-written.js';
// v1's store as at its last commit: no longer in the tree from the switch of 7 December 2026.
const { createStore: createV1Store, STORAGE_KEY: V1_KEY } = (await v1At(V1_LAST)).store;
import { memoryStorage, throwingStorage } from './shell-helpers.js';
import { writeFormat1 } from './dec497d.js';
import { writeAsPhone, CHOSEN } from './built-1af45f7.js';

const i2 = await madeUpI2();
const sentencesOf = (lesson) => i2.sentences.filter((s) => s.lesson === lesson);
const byKey = new Map(i2.sentences.map((s) => [s.key, s]));
const answersIn = (storage) => createStore(storage).answers().map((x) => x.rec);
const itemScreens = ['question', 'build', 'understand'];
const LENGTHS = ['short', 'medium', 'long'];
const quiet = { saveFailed: false, unreadable: false, setAside: false, full: false, someMissing: false, noBuilt: false };
const ACTIVITIES = [{ activity: 'patterns', has: true }, { activity: 'builder', has: true }, { activity: 'quiz', has: true }];
// Every stored value, under every name.
const stored = (storage) => Object.fromEntries(storage.keys().sort().map((k) => [k, storage.getItem(k)]));

// Starts a round and gathers each item's view as first shown, working each one.
function itemsOf(app, right = true) {
  const seen = [];
  for (let i = 0; i < 60 && itemScreens.includes(app.view().screen); i++) { seen.push(app.view()); work(app, right); }
  return seen;
}
const lessonOf = (v) => (v.screen === 'question' ? i2.cards.find((c) => c.id === v.question.phraseId).lessonId : byKey.get(v.key).lesson);

// ---- The home, a choice's screen and the activities (§8.1; R2, R48) ----

test('R48: the home holds the heading, then all lessons so far, each lesson in order with its summary, then Progress, none marked as chosen, and no activity of a choice\'s, mixed practice or said-differently list', () => {
  const app = makeApp(i2), v = app.view();
  assert.deepEqual(v, { screen: 'home', heading: 'What do you want to work on?',
    choices: [{ id: 'all', label: 'All lessons so far' }, { id: 'lesson-01', label: 'Lesson 1', summary: 'Made-up words for the tests.' }, { id: 'lesson-02', label: 'Lesson 2' }],
    actions: ['progress'], installNote: false, notices: quiet });
  assert.deepEqual(Object.keys(v), ['screen', 'heading', 'choices', 'actions', 'installNote', 'notices'], 'the choices, then Progress; no choice marked, no activity');
  for (const gone of ['setChoice', 'openSection', 'startCards', 'openMixed', 'startMixed', 'setMixed', 'showDifferently', 'removeDifferently', 'mark', 'said']) assert.equal(app[gone], undefined, gone);
  // No activity of a choice's opens from the home.
  for (const open of ['openPatterns', 'startBuilder', 'openQuiz']) { app[open](); assert.equal(app.view().screen, 'home', open); }
  app.startQuiz('short'); assert.equal(app.view().screen, 'home');
});

test('R48: a tap on each choice opens its screen: the choice\'s name, a lesson\'s summary, then Notes and patterns, the sentence builder and the quiz in this order, then "Home", and no progress figure', () => {
  for (const [id, name, summary] of [['all', 'All lessons so far'], ['lesson-01', 'Lesson 1', 'Made-up words for the tests.'], ['lesson-02', 'Lesson 2']]) {
    const app = makeApp(i2);
    app.openChoice(id);
    const v = app.view();
    assert.deepEqual(v, { screen: 'choice', choice: id, name, ...(summary ? { summary } : {}), activities: ACTIVITIES, actions: ['home'], notices: quiet });
    assert.deepEqual(Object.keys(v).filter((k) => ['name', 'activities', 'actions'].includes(k)), ['name', 'activities', 'actions'], 'the name, the activities, then Home');
    app.goHome();
    assert.equal(app.view().screen, 'home', '"Home" opens the home');
  }
});

test('R48: a choice I2 does not hold opens nothing, and a choice is opened from the home alone', () => {
  for (const bad of ['lesson-09', 'Bad', 'constructor', '__proto__', undefined, null, 7]) {
    const app = makeApp(i2);
    app.openChoice(bad);
    assert.equal(app.view().screen, 'home', String(bad));
  }
  const app = makeApp(i2, { open: 'lesson-01' });
  app.openChoice('lesson-02');
  assert.equal(app.view().choice, 'lesson-01', 'from a choice\'s screen the way to another is "Home"');
  const none = makeApp({ ...i2, lessons: [], cards: [], patterns: [], sentences: [], problems: ['x'] });
  assert.deepEqual(none.view().choices, [], 'with no lesson loaded the home offers no choice');
  assert.deepEqual(none.view().actions, ['progress'], 'and still offers Progress');
  none.openChoice('all');
  assert.equal(none.view().screen, 'home');
});

test('R2: a tap on a choice changes no stored value under any name', async () => {
  const fresh = memoryStorage();
  const phone = await writeAsPhone();
  createV1Store(phone).save(createV1Store(phone).load());
  for (const storage of [fresh, phone]) {
    const app = makeApp(i2, { storage });
    const before = stored(storage);
    for (const id of ['lesson-01', 'all', 'lesson-02']) {
      app.openChoice(id);
      assert.equal(app.view().choice, id);
      assert.deepEqual(stored(storage), before, id);
      app.openPatterns(); app.back(); app.openQuiz(); app.back(); app.goHome();
    }
    assert.deepEqual(stored(storage), before);
  }
  assert.deepEqual(fresh.keys(), [], 'nothing is written at all');
  assert.equal(JSON.parse(phone.getItem(PROGRESS)).prefs.choice, CHOSEN, 'the choice the phone holds is as it was');
});

test('R2: the app, made anew over the same storage, opens on the home: after a choice was open, and with a stored choice of each kind', async () => {
  const home = makeApp(i2).view();
  const storage = memoryStorage();
  const app = makeApp(i2, { storage, open: 'lesson-02' });
  app.startBuilder(); work(app);   // a choice open, a round under way and a mark kept
  assert.ok(answersIn(storage).length > 0);
  assert.deepEqual(makeApp(i2, { storage }).view(), home);
  // "all", a lesson I2 holds, one it does not, and values that are no id.
  for (const choice of ['all', 'lesson-02', 'lesson-09', 'Not an id', 7, null, ['lesson-01'], { id: 'lesson-01' }]) {
    const s = memoryStorage();
    s.setItem(PROGRESS, JSON.stringify({ v: 2, rightDays: {}, quizMissed: [], prefs: { choice, installNoteDismissed: false } }));
    assert.deepEqual(makeApp(i2, { storage: s }).view(), home, JSON.stringify(choice));
  }
  assert.deepEqual(makeApp(i2, { storage: await writeAsPhone() }).view(), home, 'over entries as the phone holds them');
});

test('R2: an open choice whose lesson is gone from I2 shows the home; a round under way keeps the I2 result it started with', () => {
  const without2 = { ...i2, lessons: i2.lessons.slice(0, 1) };
  const screens = { choice: () => {}, patterns: (a) => a.openPatterns(), lengths: (a) => a.openQuiz() };
  for (const [screen, go] of Object.entries(screens)) {
    const app = makeApp(i2, { open: 'lesson-02' });
    go(app);
    assert.equal(app.view().screen, screen);
    app.setContent(without2);
    assert.equal(app.view().screen, 'home', screen);
    assert.deepEqual(app.view().choices.map((c) => c.id), ['all', 'lesson-01']);
    // The choice is closed, not kept for the lesson's return.
    app.setContent(i2);
    assert.equal(app.view().screen, 'home');
  }
  // A new round would draw from it: "Another round" and "Back" on the finish show the home.
  for (const [start, leave] of [[(a) => a.startBuilder(), (a) => a.startBuilder()], [(a) => a.startQuiz('short'), (a) => a.startQuiz('short')], [(a) => a.startBuilder(), (a) => a.back()]]) {
    const app = makeApp(i2, { open: 'lesson-02' });
    start(app);
    const first = app.view();
    app.setContent(without2);
    assert.deepEqual(app.view(), first, 'the round under way goes on');
    playAll(app);
    assert.equal(app.view().screen, 'done');
    leave(app);
    assert.equal(app.view().screen, 'home');
  }
  // All lessons so far is never gone, and the other lesson's screen stays.
  for (const open of ['all', 'lesson-01']) {
    const app = makeApp(i2, { open });
    app.setContent(without2);
    assert.equal(app.view().screen, 'choice', open);
  }
});

test('R48: each activity opens on its own, from a choice\'s screen; Progress opens from the home, and from no choice\'s screen', () => {
  const opened = (go, open = 'lesson-01') => { const app = makeApp(i2, { open }); go(app); return app.view().screen; };
  assert.equal(opened((a) => a.openPatterns()), 'patterns');
  assert.equal(opened((a) => a.startBuilder()), 'build');
  assert.equal(opened((a) => a.openQuiz()), 'lengths');
  assert.equal(opened((a) => a.showProgress()), 'choice');
  const home = makeApp(i2); home.showProgress();
  assert.equal(home.view().screen, 'progress');
});

test('R48: an activity opens from a choice\'s screen alone, and a round from a finish too: from no other screen does one open or a round start', () => {
  const elsewhere = { patterns: (a) => a.openPatterns(), explain: (a) => { a.openPatterns(); a.showExplain(a.view().groups[0].patterns[0].id); },
    lengths: (a) => a.openQuiz(), round: (a) => a.startBuilder(), quiz: (a) => a.startQuiz('short') };
  const SCREENS = { patterns: ['patterns'], explain: ['explain'], lengths: ['lengths'], round: ['build'], quiz: ['question', 'build', 'understand'] };
  const taps = { openPatterns: (a) => a.openPatterns(), startBuilder: (a) => a.startBuilder(), openQuiz: (a) => a.openQuiz(), startQuiz: (a) => a.startQuiz('long') };
  for (const [where, go] of Object.entries(elsewhere)) {
    for (const [tap, press] of Object.entries(taps)) {
      if (where === 'lengths' && tap === 'startQuiz') continue;   // a length is chosen there
      const app = makeApp(i2, { open: 'lesson-01', seed: 5 });
      go(app);
      assert.ok(SCREENS[where].includes(app.view().screen), where + ' is reached');
      const before = JSON.stringify(app.view());
      press(app);
      assert.equal(JSON.stringify(app.view()), before, tap + ' on ' + where);
    }
  }
  const progress = makeApp(i2);
  progress.showProgress();
  for (const [tap, press] of Object.entries(taps)) { press(progress); assert.equal(progress.view().screen, 'progress', tap); }
});

test('R48: an activity with nothing to offer says so and opens nothing', () => {
  const bare = { ...i2, patterns: i2.patterns.filter((p) => p.lesson !== 'lesson-02'), sentences: sentencesOf('lesson-01'), cards: i2.cards.filter((c) => c.lessonId === 'lesson-01') };
  const app = makeApp(bare, { open: 'lesson-02' });
  assert.deepEqual(app.view().activities, [{ activity: 'patterns', has: false }, { activity: 'builder', has: false }, { activity: 'quiz', has: false }]);
  for (const open of ['openPatterns', 'startBuilder', 'openQuiz']) { app[open](); assert.equal(app.view().screen, 'choice', open); }
  app.startQuiz('short'); assert.equal(app.view().screen, 'choice');
  const full = makeApp(bare, { open: 'lesson-01' });
  assert.deepEqual(full.view().activities, ACTIVITIES, 'each choice\'s screen says what that choice has');
});

test('R48: "Home" opens the home from each screen that offers it; "Back" opens the choice\'s screen from Notes and patterns, the quiz\'s lengths and a finish; "Another round" draws from the same choice', () => {
  const on = (go) => { const app = makeApp(i2, { open: 'lesson-02', seed: 5 }); go(app); return app; };
  const reach = { choice: () => {}, patterns: (a) => a.openPatterns(), round: (a) => a.startBuilder(), done: (a) => { a.startBuilder(); playAll(a); },
    quizDone: (a) => { a.startQuiz('short'); playAll(a); } };
  for (const [where, go] of Object.entries(reach)) {
    const app = on(go);
    app.goHome();
    assert.equal(app.view().screen, 'home', where);
    for (const open of ['openPatterns', 'startBuilder', 'openQuiz']) { app[open](); assert.equal(app.view().screen, 'home', 'the choice is closed by "Home"'); }
  }
  const progress = makeApp(i2); progress.showProgress(); progress.goHome();
  assert.equal(progress.view().screen, 'home');
  for (const where of ['patterns', 'done', 'quizDone']) {
    const app = on(reach[where]);
    app.back();
    assert.equal(app.view().screen, 'choice', where);
    assert.equal(app.view().choice, 'lesson-02', where);
  }
  const lengths = on((a) => a.openQuiz());
  assert.equal(lengths.view().screen, 'lengths');
  lengths.back();
  assert.deepEqual([lengths.view().screen, lengths.view().choice], ['choice', 'lesson-02']);
  // "Back" goes one step from an explanation, and nowhere from a round under way.
  const round = on((a) => a.startBuilder());
  const item = round.view(); round.back();
  assert.deepEqual(round.view(), item);
  // "Another round" draws again from the same choice, a quiz at the same length; so does a round after "Back".
  for (const [start, again] of [[(a) => a.startBuilder(), (a) => a.startBuilder()], [(a) => a.startQuiz('medium'), (a) => a.startQuiz('medium')],
    [(a) => a.startBuilder(), (a) => { a.back(); a.startQuiz('short'); }]]) {
    const app = on((a) => { start(a); playAll(a); });
    again(app);
    const items = itemsOf(app);
    assert.ok(items.length > 0);
    for (const v of items) assert.equal(lessonOf(v), 'lesson-02');
  }
});

test('R2, R48: with one lesson\'s screen open every item of the sentence builder and the quiz comes from it, its widenings among them; with all lessons so far\'s, from every lesson', () => {
  for (const choice of ['lesson-01', 'lesson-02']) {
    for (const start of [(a) => a.startBuilder(), ...LENGTHS.map((l) => (a) => a.startQuiz(l))]) {
      for (let seed = 1; seed <= 5; seed++) {
        const app = makeApp(i2, { seed, open: choice });
        start(app);
        const items = itemsOf(app);
        assert.ok(items.length > 0);
        for (const v of items) assert.equal(lessonOf(v), choice);
      }
    }
  }
  const widenings = sentencesOf('lesson-02').filter((s) => s.widens);
  assert.ok(widenings.length > 0, 'the made-up lesson 2 widens an earlier pattern');
  const drawn = new Set();
  for (let seed = 1; seed <= 30; seed++) { const app = makeApp(i2, { seed, open: 'lesson-02' }); app.startBuilder(); itemsOf(app).forEach((v) => drawn.add(v.key)); }
  assert.ok(widenings.some((s) => drawn.has(s.key)), 'a widening is drawn with the lesson that widens');
  const all = new Set();
  for (let seed = 1; seed <= 10; seed++) { const app = makeApp(i2, { seed, open: 'all' }); app.startQuiz('short'); itemsOf(app).forEach((v) => all.add(lessonOf(v))); }
  assert.deepEqual(all, new Set(['lesson-01', 'lesson-02']));
});

test('R21, R48: Progress, opened from the home, shows every lesson and the overall line, whichever choice was open before', () => {
  for (const choice of [undefined, 'all', 'lesson-01', 'lesson-02']) {
    const app = makeApp(i2, { open: choice }); app.goHome(); app.showProgress();
    assert.equal(app.view().screen, 'progress');
    assert.deepEqual(app.view().stats.lessons.map((l) => l.id), ['lesson-01', 'lesson-02'], String(choice));
    assert.ok(app.view().stats.overall);
  }
});

// ---- Rounds (§8.2; R1, R50) ----

test('R1: a sentence builder round has five building items and ends on the finish', () => {
  const app = makeApp(i2, { seed: 3, open: 'all' });
  app.startBuilder();
  const items = itemsOf(app);
  assert.deepEqual(items.map((v) => v.screen), Array(5).fill('build'));
  assert.equal(app.view().screen, 'done');
  assert.equal(app.view().short, undefined);
});

test('R50: the quiz opens on its three lengths, each with its number of items, and the length is not kept', () => {
  const app = makeApp(i2, { open: 'all' });
  app.openQuiz();
  assert.deepEqual(app.view().lengths, [{ length: 'short', items: 10 }, { length: 'medium', items: 20 }, { length: 'long', items: 40 }]);
  app.startQuiz('short');
  const counts = (items) => ['question', 'build', 'understand'].map((k) => items.filter((v) => v.screen === k).length);
  assert.deepEqual(counts(itemsOf(app)), [5, 3, 2]);
  assert.equal(app.view().screen, 'done');
  assert.equal(app.view().short, undefined);
  app.back(); app.openQuiz(); assert.equal(app.view().screen, 'lengths');
  app.startQuiz('huge'); assert.equal(app.view().screen, 'lengths', 'no such length');
});

test('R50: a choice too small runs with what it has, each kind up to its figure and none topped up, and says so above its first item and on its finish', () => {
  // The made-up lesson 2 has three phrases: a long quiz asks 3 of v1's 22 questions, and its
  // building and understanding keep their own figures, 13 and 5.
  const app = makeApp(i2, { seed: 2, open: 'lesson-02' });
  app.startQuiz('long');
  assert.deepEqual(app.view().short, { have: 21, of: 40 });
  const items = itemsOf(app);
  assert.ok(items.slice(1).every((v) => v.short === undefined), 'said above the first item only');
  assert.deepEqual(['question', 'build', 'understand'].map((k) => items.filter((v) => v.screen === k).length), [3, 13, 5]);
  assert.deepEqual(app.view().short, { have: 21, of: 40 });
  const few = sentencesOf('lesson-02').slice(0, 3);
  const small = makeApp({ ...i2, sentences: [...sentencesOf('lesson-01'), ...few] }, { open: 'lesson-02' });
  small.startBuilder();
  assert.deepEqual(small.view().short, { have: 3, of: 5 });
  playAll(small);
  assert.deepEqual(small.view().short, { have: 3, of: 5 });
});

test('R1: the finish says how it went and lists every item missed or kept not yet, with its prompt and answer; "Another round" draws again at the same length', () => {
  const app = makeApp(i2, { seed: 5, open: 'all' });
  app.startBuilder();
  const first = app.view(); app.no(); app.showAnswer(); app.next();
  const second = app.view(); app.yes(); app.showAnswer(); app.next();
  playAll(app, true);
  const v = app.view();
  assert.equal(v.screen, 'done');
  assert.equal(v.heading, '3 of 5 right');
  assert.deepEqual(v.missed.map((m) => [m.en, m.ar, m.how]), [[first.english, byKey.get(first.key).ar, 'notyet'], [second.english, byKey.get(second.key).ar, 'notyet']]);
  assert.deepEqual(v.again, { activity: 'builder' });
  const quiz = makeApp(i2, { seed: 5, open: 'all' }); quiz.startQuiz('short'); playAll(quiz, false);
  assert.equal(quiz.view().heading, '0 of 10 right');
  assert.equal(quiz.view().missed.length, 10);
  assert.ok(quiz.view().missed.every((m) => m.ar && m.en));
  assert.deepEqual(quiz.view().again, { activity: 'quiz', length: 'short' });
  quiz.startQuiz('short'); assert.equal(quiz.view().total, 10);
});

test('R1 (F52): no round asks about one phrase twice, across its kinds', () => {
  // Every sentence that is not a lesson's phrase is answered already, so the phrases, never
  // answered, are drawn first: the case where a phrase could be asked twice.
  const storage = memoryStorage(), store = createStore(storage);
  for (const s of i2.sentences.filter((x) => !x.phraseId)) store.addAnswer({ k: s.key, p: s.patterns, w: 'builder', t: 'build', d: '2026-11-27', m: 'notyet', r: true });
  let phraseSentences = 0;
  for (let seed = 1; seed <= 30; seed++) {
    for (const choice of ['all', 'lesson-01', 'lesson-02']) {
      for (const length of LENGTHS) {
        const app = makeApp(i2, { seed, storage, open: choice });
        app.startQuiz(length);
        const items = itemsOf(app);
        phraseSentences += items.filter((v) => v.screen !== 'question' && byKey.get(v.key).phraseId).length;
        const phrases = items.map((v) => (v.screen === 'question' ? v.question.phraseId : byKey.get(v.key).phraseId)).filter(Boolean);
        assert.equal(new Set(phrases).size, phrases.length, `seed ${seed} ${choice} ${length}: ${phrases}`);
        const keys = items.filter((v) => v.screen !== 'question').map((v) => v.key);
        assert.equal(new Set(keys).size, keys.length, 'no sentence twice');
      }
    }
  }
  assert.ok(phraseSentences > 0, 'no phrase was drawn as a sentence, so the case was never met');
});

test('a round keeps the I2 result it started with; new lessons apply from the next round', () => {
  const app = makeApp(i2, { open: 'all' });
  app.startBuilder();
  const key = app.view().key;
  app.setContent({ ...i2, sentences: [], lessons: i2.lessons.slice(0, 1) });
  app.yes(); app.showAnswer();
  assert.equal(app.view().ar, byKey.get(key).ar);
  playAll(app);
  assert.equal(app.view().screen, 'done');
  app.goHome();
  assert.deepEqual(app.view().choices.map((c) => c.id), ['all', 'lesson-01']);
});

// ---- Building (§8.3; R11, R12), in the sentence builder and in the quiz alike ----

const starts = { builder: (a) => { a.openChoice('all'); a.startBuilder(); }, quiz: (a) => { a.openChoice('all'); a.startQuiz('long'); } };
// Moves to the first building item of a round of this activity, on all lessons so far.
function toBuild(app, activity) {
  starts[activity](app);
  for (let i = 0; i < 60 && itemScreens.includes(app.view().screen) && app.view().screen !== 'build'; i++) work(app);
  assert.equal(app.view().screen, 'build');
  return app.view();
}

test('R12: at the say stage no Arabic of the sentence is anywhere in the screen\'s description, and the prompt asks for it said', () => {
  for (const activity of ['builder', 'quiz']) {
    for (let seed = 1; seed <= 10; seed++) {
      const app = makeApp(i2, { seed });
      starts[activity](app);
      for (let i = 0; i < 40 && itemScreens.includes(app.view().screen); i++) {
        const v = app.view();
        if (v.screen === 'build') {
          const s = byKey.get(v.key);
          assert.equal(v.stage, 'say');
          assert.equal(v.prompt, 'Can you say this in Arabic?');
          assert.deepEqual(v.actions, ['yes', 'no']);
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

test('R12: "Yes" and "No" each open the tiles under their own prompt; the answer comes only through them, with "Next" alone and no mark', () => {
  for (const activity of ['builder', 'quiz']) {
    for (const [tap, prompt] of [['yes', 'Show me :)'], ['no', 'Can you build the sentence with the tiles below?']]) {
      const app = makeApp(i2);
      const say = toBuild(app, activity);
      app.showAnswer(); app.next(); assert.equal(app.view().stage, 'say', 'no way past the say stage but its taps');
      app[tap]();
      const v = app.view();
      assert.equal(v.stage, 'tiles');
      assert.equal(v.prompt, prompt);
      assert.equal(v.ar, undefined);
      assert.ok(v.tiles.length >= 2 && v.tiles.length <= 9);
      app.next(); assert.equal(app.view().stage, 'tiles', 'no way to the next item from the tiles');
      app.showAnswer();
      const answer = app.view();
      assert.equal(answer.stage, 'answer');
      assert.equal(answer.ar, byKey.get(say.key).ar);
      assert.deepEqual(answer.actions, ['next']);
      app.next();
      assert.notEqual(app.view().key, say.key);
    }
  }
});

test('R12: the answer shows the main answer and the other accepted ways as "also right"', () => {
  const two = i2.sentences.find((s) => s.ways.length > 1 && s.lesson === 'lesson-02');
  assert.ok(two, 'the made-up lessons hold a sentence with two ways');
  const app = makeApp({ ...i2, sentences: [two] }, { open: 'all' });
  app.startBuilder(); app.yes(); app.showAnswer();
  const v = app.view();
  assert.equal(v.ar, two.ar);
  assert.deepEqual(v.also, two.ways.slice(1));
});

test('R12: a row is built right exactly when it equals one of the sentence\'s accepted ways, token for token', () => {
  for (const s of i2.sentences.filter((x) => tiles(x).length > 0)) {
    for (const way of s.wayTokens) {
      const app = makeApp({ ...i2, sentences: [s] }, { seed: 11, open: 'all' });
      app.startBuilder(); app.yes();
      assert.ok(tapWay(app, way), `${s.key}: no tile for a token of ${way}`);
      app.check();
      assert.equal(app.view().result.mark, 'right', s.key);
    }
  }
  const s = i2.sentences.find((x) => x.wayTokens[0].length >= 2 && tiles(x).length > 0);
  const app = makeApp({ ...i2, sentences: [s] }, { open: 'all' });
  app.startBuilder(); app.yes();
  tapWay(app, [...s.wayTokens[0]].reverse());
  app.check();
  assert.equal(app.view().result.mark, 'notyet');
});

test('R12: Check says right or wrong in words, by colour and with a face, each in the description', () => {
  const s = i2.sentences.find((x) => x.wayTokens[0].length >= 2 && x.lesson === 'lesson-01');
  const app = makeApp({ ...i2, sentences: [s] }, { open: 'all' });
  app.startBuilder(); app.yes();
  tapWay(app, [...s.wayTokens[0]].reverse()); app.check();
  assert.deepEqual(app.view().result, { mark: 'notyet', words: 'Not quite right', colour: 'red', face: 'sad' });
  app.undo(); app.undo();
  while (app.view().row.length > 0) app.undo();
  tapWay(app, s.wayTokens[0]); app.check();
  assert.deepEqual(app.view().result, { mark: 'right', words: 'Built right', colour: 'green', face: 'happy' });
  app.showAnswer();
  assert.deepEqual(app.view().result, { mark: 'right', words: 'Built right', colour: 'green', face: 'happy' });
});

test('R12: a tile used is spent; undo takes back the last; after "built right" the row is final', () => {
  const s = i2.sentences.find((x) => x.wayTokens[0].length >= 2 && x.lesson === 'lesson-01');
  const app = makeApp({ ...i2, sentences: [s] }, { open: 'all' });
  app.startBuilder(); app.yes();
  const first = app.view().tiles.findIndex((t) => t.text === s.wayTokens[0][0]);
  app.tile(first); app.tile(first);
  assert.deepEqual(app.view().row, [s.wayTokens[0][0]]);
  assert.equal(app.view().tiles[first].spent, true);
  app.undo(); assert.deepEqual(app.view().row, []); assert.equal(app.view().tiles[first].spent, false);
  tapWay(app, s.wayTokens[0]);
  app.check(); assert.equal(app.view().result.mark, 'right'); assert.equal(app.view().final, true);
  assert.deepEqual(app.view().actions, ['showAnswer']);
  const row = app.view().row; app.undo(); app.tile(0);
  assert.deepEqual(app.view().row, row);
});

test('R12, R22: the kept mark comes from the first tap and the first Check, kept at the tap and completed by the first Check', () => {
  const s = i2.sentences.find((x) => x.wayTokens[0].length >= 2 && x.lesson === 'lesson-01' && x.phraseId === undefined);
  const wrong = [...s.wayTokens[0]].reverse();
  const run = (activity, steps) => {
    const storage = memoryStorage();
    const app = makeApp({ ...i2, sentences: [s] }, { storage, open: activity === 'quiz' ? 'lesson-01' : 'all' });
    if (activity === 'quiz') { app.startQuiz('short'); for (let i = 0; i < 20 && app.view().screen === 'question'; i++) work(app); } else app.startBuilder();
    assert.equal(app.view().screen, 'build');
    const before = answersIn(storage).length;
    steps(app, storage, before);
    const recs = answersIn(storage).slice(before);
    assert.equal(recs.length, 1, 'one record for the item');
    return recs[0];
  };
  const base = (w, r) => ({ k: s.key, p: s.patterns, w, t: 'build', d: '2026-11-28', r });
  for (const w of ['builder', 'quiz']) {
    // Kept at the tap, before any Check.
    run(w, (app, storage, before) => { app.yes(); assert.deepEqual(answersIn(storage)[before], { ...base(w, false), m: 'notyet' }); });
    run(w, (app, storage, before) => { app.no(); assert.deepEqual(answersIn(storage)[before], { ...base(w, true), m: 'notyet' }); });
    // After "Yes": right exactly when the first Check was right.
    assert.deepEqual(run(w, (app) => { app.yes(); tapWay(app, s.wayTokens[0]); app.check(); app.showAnswer(); app.next(); }), { ...base(w, false), m: 'right', f: true });
    assert.deepEqual(run(w, (app) => { app.yes(); tapWay(app, wrong); app.check(); while (app.view().row.length) app.undo(); tapWay(app, s.wayTokens[0]); app.check(); app.showAnswer(); app.next(); }), { ...base(w, false), m: 'notyet', f: false });
    assert.deepEqual(run(w, (app) => { app.yes(); app.showAnswer(); app.next(); }), { ...base(w, false), m: 'notyet' });
    // After "No": not yet whatever the tiles, the first Check's result beside it.
    assert.deepEqual(run(w, (app) => { app.no(); tapWay(app, s.wayTokens[0]); app.check(); app.showAnswer(); app.next(); }), { ...base(w, true), m: 'notyet', f: true });
    assert.deepEqual(run(w, (app) => { app.no(); tapWay(app, wrong); app.check(); app.showAnswer(); app.next(); }), { ...base(w, true), m: 'notyet', f: false });
  }
});

test('R12: a double tap within 400 milliseconds does nothing', () => {
  let t = new Date(2026, 10, 28, 9, 0).getTime();
  const app = makeApp(i2, { now: () => new Date(t), open: 'all' });
  app.startBuilder();
  app.yes(); assert.equal(app.view().stage, 'say', 'a tap at once after the round starts is ignored');
  t += 500; app.yes(); assert.equal(app.view().stage, 'tiles');
  app.showAnswer(); assert.equal(app.view().stage, 'tiles', 'a second tap at once is ignored');
  t += 500; app.showAnswer(); assert.equal(app.view().stage, 'answer');
  const position = app.view().position;
  app.next(); assert.equal(app.view().position, position);
  t += 500; app.next(); assert.equal(app.view().position, position + 1);
});

test('R11: building items are I2 sentences with tiles only; an activity has no building without them', () => {
  const noBoard = sentencesOf('lesson-01').slice(0, 3).map((s) => ({ ...s }));
  const app = makeApp({ ...i2, sentences: noBoard, cards: [] }, { open: 'all' });
  assert.equal(app.view().activities.find((a) => a.activity === 'builder').has, false, 'copies the engine never gave have no tiles');
  app.startBuilder(); assert.equal(app.view().screen, 'choice');
});

// ---- Which sentence next (§8.7; R15) ----

test('R15: rounds draw only sentences not yet shown, by records of either format, until none is left, and a lesson\'s phrase only with those shown before', () => {
  const storage = memoryStorage();
  const lesson = sentencesOf('lesson-01');
  const fresh = lesson.filter((s) => !s.phraseId);
  const shown = fresh.slice(0, fresh.length - 2);
  storage.setItem(ANSWERS, JSON.stringify({ v: 1, a: shown.filter((_, i) => i % 2).map((s) => ({ k: s.key, p: s.patterns, s: 'lesson-01', t: 'build', d: '2026-11-27', m: 'differently', r: false })) }));
  const store = createStore(storage);
  for (const s of shown.filter((_, i) => i % 2 === 0)) store.addAnswer({ k: s.key, p: s.patterns, w: 'quiz', t: 'build', d: '2026-11-28', m: 'notyet', r: true });
  const app = makeApp(i2, { storage, seed: 9, open: 'lesson-01' });
  app.startBuilder();
  const keys = itemsOf(app).map((v) => v.key);
  assert.deepEqual(new Set(keys.slice(0, 2)), new Set(fresh.slice(-2).map((s) => s.key)));
  const phrases = new Set(lesson.filter((s) => s.phraseId).map((s) => s.key));
  assert.ok(keys.slice(2).every((k) => phrases.has(k)), 'phrases never answered come before sentences shown before');
});

// ---- Notes and patterns, and the way in (§8.6; R18) ----

test('R18: Notes and patterns lists one lesson\'s patterns, then the earlier ones it adds to; with all lessons so far, every lesson\'s under its title', () => {
  const one = makeApp(i2, { open: 'lesson-02' }); one.openPatterns();
  const v = one.view();
  assert.equal(v.screen, 'patterns');
  const brief = (p) => ({ id: p.id, name: p.name, line: p.line });
  const widened = new Set(sentencesOf('lesson-02').filter((s) => s.widens).map((s) => s.patterns[0]));
  assert.deepEqual(v.groups, [{ lesson: { id: 'lesson-02', title: 'Lesson 2' }, patterns: i2.patterns.filter((p) => p.lesson === 'lesson-02').map(brief),
    widened: i2.patterns.filter((p) => widened.has(p.id) && p.lesson < 'lesson-02').map(brief) }]);
  assert.ok(v.groups[0].widened.length > 0);
  const all = makeApp(i2, { open: 'all' }); all.openPatterns();
  assert.deepEqual(all.view().groups, i2.lessons.map((l) => ({ lesson: { id: l.id, title: l.title }, patterns: i2.patterns.filter((p) => p.lesson === l.id).map(brief), widened: [] })));
});

test('R18: an explanation shows what I2 holds and nothing it does not; Back returns to the list, and from the list to the choice\'s screen', () => {
  const app = makeApp(i2, { open: 'all' }); app.openPatterns();
  const full = i2.patterns.find((p) => p.id === 'p1-1');
  app.showExplain('p1-1');
  assert.deepEqual(app.view().pattern, { name: full.name, line: full.line, more: full.more, slips: full.slips, apart: full.apart });
  app.back(); assert.equal(app.view().screen, 'patterns');
  app.showExplain('p1-2');
  const bare = i2.patterns.find((p) => p.id === 'p1-2');
  assert.deepEqual(Object.keys(app.view().pattern).filter((k) => app.view().pattern[k] !== undefined && !(Array.isArray(app.view().pattern[k]) && app.view().pattern[k].length === 0)),
    ['name', 'line', ...(bare.more ? ['more'] : []), ...(bare.slips.length ? ['slips'] : []), ...(bare.apart ? ['apart'] : [])]);
  app.back(); app.back(); assert.deepEqual([app.view().screen, app.view().choice], ['choice', 'all']);
});

test('R18: the way into each pattern a sentence uses is offered at its answer, and none before; Back returns to the stage unchanged; it follows the sentence, not the choice', () => {
  const nested = i2.sentences.find((s) => s.patterns.length > 1 && s.lesson === 'lesson-02' && s.patterns.some((id) => i2.patterns.find((p) => p.id === id)?.lesson === 'lesson-01'));
  assert.ok(nested, 'a lesson-2 sentence using a lesson-1 pattern');
  const app = makeApp({ ...i2, sentences: [nested] }, { open: 'lesson-02' });
  app.startBuilder();
  assert.equal(app.view().patterns, undefined);
  app.yes(); assert.equal(app.view().patterns, undefined);
  app.showAnswer();
  const answer = app.view();
  assert.deepEqual(answer.patterns.map((p) => p.id), nested.patterns.filter((id) => i2.patterns.some((p) => p.id === id)));
  const earlier = nested.patterns.find((id) => i2.patterns.find((p) => p.id === id).lesson === 'lesson-01');
  app.showExplain(earlier);
  assert.equal(app.view().screen, 'explain');
  assert.equal(app.view().pattern.name, i2.patterns.find((p) => p.id === earlier).name);
  app.back();
  assert.deepEqual(app.view(), answer);
});

// ---- The progress page (§8.8; R7) ----

test('R7: the progress page keeps v1\'s figures and adds where progress is kept', () => {
  const app = makeApp(i2); app.showProgress();
  const v = app.view();
  assert.deepEqual(v.stats.lessons.map((l) => [l.id, l.total]), [['lesson-01', 6], ['lesson-02', 3]]);
  // From the switch of 7 December 2026 the page is the site, so the line on keeping progress apart from it goes (CON-69).
  assert.deepEqual(v.lines, ['Your progress is kept in this browser, on this phone only.']);
});

test('R7: storage that passes the probe then refuses a save: the learner is told and the round goes on', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage, open: 'all' });
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  app.startBuilder();
  work(app);
  assert.equal(app.view().notices.saveFailed, true);
  assert.equal(app.view().position, 2);
  const blocked = makeApp(i2, { storage: throwingStorage() }); assert.equal(blocked.view().notices.saveFailed, true);
});

// ---- Understanding, in the quiz alone (§8.4; R17, SR15) ----

// Moves to the first understanding item of a quiz.
function toUnderstand(app, choice = 'lesson-01') {
  app.openChoice(choice); app.startQuiz('long');
  for (let i = 0; i < 60 && itemScreens.includes(app.view().screen) && app.view().screen !== 'understand'; i++) work(app);
  assert.equal(app.view().screen, 'understand');
  return app.view();
}

test('R17: no English before "I know it" or "I can\'t remember"; one right meaning, no two equal; the guess path keeps g', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const storage = memoryStorage();
    const app = makeApp(i2, { storage, seed });
    const v = toUnderstand(app, 'lesson-02'); const s = byKey.get(v.key);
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
    assert.equal(rec.m, 'notyet'); assert.equal(rec.t, 'understand'); assert.equal(rec.w, 'quiz');
    if (seed % 2) assert.equal(rec.g, undefined); else assert.equal(rec.g, false);
    assert.equal(app.view().stage, 'result');
  }
});

test('R17: "I know it" reaches the meanings only through the type stage, which acts only with a letter typed', () => {
  const app = makeApp(i2); toUnderstand(app);
  app.know(); assert.equal(app.view().stage, 'type'); assert.equal(app.view().meanings, undefined);
  for (const typed of ['', '   ', '123', '?!']) { app.showMeanings(typed); assert.equal(app.view().stage, 'type', JSON.stringify(typed)); }
  app.showMeanings('x'); assert.equal(app.view().stage, 'meanings'); assert.equal(app.view().typed, 'x');
});

test('R17: the right meaning marks right and any other tap not yet; "I can\'t remember" marks not yet whatever is tapped', () => {
  const marks = (path, pickRight) => {
    const storage = memoryStorage();
    const app = makeApp(i2, { storage });
    const s = byKey.get(toUnderstand(app).key);
    app[path]();
    if (app.view().stage === 'type') app.showMeanings('a word');
    const i = app.view().meanings.findIndex((m) => (m.en === s.en && (m.who ?? '') === (s.who ?? '')) === pickRight);
    app.pick(i);
    return answersIn(storage).at(-1);
  };
  assert.deepEqual([marks('know', true).m, marks('know', false).m], ['right', 'notyet']);
  assert.deepEqual([marks('cantRemember', true).m, marks('cantRemember', true).g, marks('cantRemember', false).g], ['notyet', true, false]);
  const storage = memoryStorage();
  const app = makeApp(i2, { storage }); toUnderstand(app);
  app.know(); app.showMeanings('a word'); app.pick('none');
  assert.equal(answersIn(storage).at(-1).m, 'notyet');
});

test('R17, SR15: a distinctive typed string is in no stored value at all, under any name, after the item', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage }); toUnderstand(app);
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
  const app = makeApp(i2);
  const s = byKey.get(toUnderstand(app).key);
  app.cantRemember(); app.pick(0);
  const v = app.view();
  assert.deepEqual(v.rightMeaning, { en: s.en, ...(s.who ? { who: s.who } : {}) });
  assert.ok(v.picked);
  assert.deepEqual(v.patterns.map((p) => p.id), s.patterns.filter((id) => i2.patterns.some((p) => p.id === id)));
  assert.deepEqual(v.actions, ['next']);
});

test('R17: a sentence with no wrong meaning is not offered for understanding, and no understanding item is drawn outside the quiz', () => {
  const lonely = sentencesOf('lesson-01').filter((s) => wrongMeanings(s).length > 0).slice(0, 1).map((s) => ({ ...s }));
  const app = makeApp({ ...i2, sentences: lonely }, { open: 'lesson-01' }); app.startQuiz('short');
  assert.ok(itemsOf(app).every((v) => v.screen === 'question'));
  for (let seed = 1; seed <= 10; seed++) {
    const b = makeApp(i2, { seed, open: 'all' }); b.startBuilder();
    assert.ok(itemsOf(b).every((v) => v.screen === 'build'));
  }
});

// ---- Marks kept from the first use (§7.1, §7.4; R22, SR13, R29 (3)) ----

test('R22: a round closed half-way, a building item left at its tiles among it, has kept every answer made, each with every field its case names', () => {
  const storage = memoryStorage();
  const app = makeApp(i2, { storage, seed: 4, open: 'all' }); app.startQuiz('medium');
  const made = [];
  for (let i = 0; i < 8; i++) { const v = app.view(); if (v.screen !== 'question') made.push(v.key); work(app); }
  for (let i = 0; i < 20 && app.view().screen !== 'build'; i++) { const v = app.view(); if (v.screen !== 'question') made.push(v.key); work(app); }
  const left = app.view().key;
  app.yes();
  app.goHome();
  const kept = answersIn(storage);
  assert.deepEqual(kept.map((r) => r.k), [...made, left]);
  for (const r of kept) {
    const want = r.t === 'build' ? ['k', 'p', 'w', 't', 'd', 'm', 'r', ...('f' in r ? ['f'] : [])] : ['k', 'p', 'w', 't', 'd', 'm', 'r', ...(r.r ? ['g'] : [])];
    assert.deepEqual(Object.keys(r), want);
    assert.equal(r.w, 'quiz');
  }
  assert.deepEqual(kept.at(-1), { k: left, p: byKey.get(left).patterns, w: 'quiz', t: 'build', d: '2026-11-28', m: 'notyet', r: false });
});

// What a phone already holds (§7.1; R22's row): entries written by the first version's own
// code at dec497d, then rounds of each kind under the changed code.
test('R22: over entries the first version wrote at dec497d, rounds of each kind leave every one of them, value for value, the format-1 records in their places and still counted as shown', async () => {
  const storage = await writeFormat1();
  const progress1 = JSON.parse(storage.getItem(PROGRESS)), answers1 = JSON.parse(storage.getItem(ANSWERS));
  const shown1 = new Set(answers1.a.map((r) => r.k));
  const app = makeApp(i2, { storage, seed: 6 });
  assert.equal(app.view().notices.setAside, false);
  app.openChoice('lesson-01');
  app.startBuilder();
  const drawn = itemsOf(app).map((v) => v.key);
  assert.ok(drawn.every((k) => !shown1.has(k)), 'a sentence a format-1 record holds counts as shown');
  app.back();
  for (const length of LENGTHS) { app.startQuiz(length); playAll(app, false); app.back(); }
  app.goHome(); app.openChoice('all'); app.openPatterns(); app.showExplain('p1-1'); app.back(); app.back();
  app.goHome(); app.showProgress(); app.goHome();
  const progress2 = JSON.parse(storage.getItem(PROGRESS)), answers2 = JSON.parse(storage.getItem(ANSWERS));
  assert.equal(progress2.v, 2); assert.equal(answers2.v, 2);
  assert.deepEqual(progress2.cards, progress1.cards);
  assert.deepEqual(progress2.differently, progress1.differently);
  assert.deepEqual(progress2.prefs.mixed, progress1.prefs.mixed);
  assert.equal(progress2.prefs.installNoteDismissed, true);
  assert.equal(Object.hasOwn(progress2.prefs, 'choice'), false, 'entries that held no choice are given none');
  for (const [id, days] of Object.entries(progress1.rightDays)) assert.ok(days.every((d) => progress2.rightDays[id].includes(d)), id);
  assert.deepEqual(answers2.a.slice(0, answers1.a.length), answers1.a);
  assert.ok(answers2.a.length > answers1.a.length);
  assert.ok(answers2.a.slice(answers1.a.length).every((r) => r.w && !('s' in r)));
});

// The choice the build of 6 December kept (§7.1; R22's row; F71): entries as the founder's
// phone holds them, then rounds of each kind under the changed code, on a lesson's screen and
// on all lessons so far's.
test('R22 (F71): over entries as the founder\'s phone holds them, rounds of each kind leave the kept choice value for value, with every other part either build wrote, and nothing reads it', async () => {
  const storage = await writeAsPhone();
  const progress1 = JSON.parse(storage.getItem(PROGRESS)), answers1 = JSON.parse(storage.getItem(ANSWERS));
  assert.equal(progress1.prefs.choice, CHOSEN);
  const app = makeApp(i2, { storage, seed: 6, standalone: false });
  assert.equal(app.view().screen, 'home', 'nothing reads the choice: the app opens on the home');
  assert.equal(app.view().notices.setAside, false);
  for (const choice of ['lesson-01', 'all']) {
    app.openChoice(choice);
    app.startBuilder(); playAll(app); app.back();
    for (const length of LENGTHS) { app.startQuiz(length); playAll(app, false); app.back(); }
    app.openPatterns(); app.showExplain('p1-1'); app.back(); app.back();
    app.goHome();
  }
  app.dismissInstallNote(); app.showProgress(); app.goHome();
  const progress2 = JSON.parse(storage.getItem(PROGRESS)), answers2 = JSON.parse(storage.getItem(ANSWERS));
  assert.deepEqual([progress2.v, answers2.v], [2, 2]);
  assert.deepEqual(progress2.prefs, progress1.prefs, 'the choice, the mixed-practice choice and the note\'s setting');
  assert.deepEqual(progress2.cards, progress1.cards);
  assert.deepEqual(progress2.differently, progress1.differently);
  assert.deepEqual(Object.keys(progress2).sort(), Object.keys(progress1).sort());
  for (const [id, days] of Object.entries(progress1.rightDays)) assert.ok(days.every((d) => progress2.rightDays[id].includes(d)), id);
  assert.deepEqual(answers2.a.slice(0, answers1.a.length), answers1.a, 'every record either build wrote, in its place');
  assert.ok(answers2.a.length > answers1.a.length);
});

test('SR13: an unreadable entry and one of a later format are byte for byte unchanged after rounds of each kind, and the learner is told', () => {
  for (const [name, raw] of [[ANSWERS, '{"v":3,"a":[]}'], [PROGRESS, '{not json'], [ANSWERS, '[]']]) {
    const storage = memoryStorage(); storage.setItem(name, raw);
    const app = makeApp(i2, { storage });
    assert.equal(app.view().notices.unreadable, true);
    app.openChoice('lesson-01');
    assert.equal(app.view().notices.unreadable, true, 'a choice\'s screen carries the home\'s notices');
    for (const start of [(a) => a.startBuilder(), ...LENGTHS.map((l) => (a) => a.startQuiz(l))]) { start(app); playAll(app); app.back(); }
    app.goHome();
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
  app.openChoice('lesson-02');
  for (const start of [(a) => a.startBuilder(), ...LENGTHS.map((l) => (a) => a.startQuiz(l))]) { start(app); playAll(app); app.back(); }
  app.openPatterns(); app.goHome(); app.openChoice('all'); app.goHome(); app.dismissInstallNote(); app.showProgress();
  assert.equal(storage.getItem(V1_KEY), before);
  assert.deepEqual(storage.keys().sort(), [ANSWERS, PROGRESS, V1_KEY].sort());
});

// ---- The day, by the phone's own calendar (R6) ----

test('R6: an answer begun at 23:59 and made at 00:01 is kept under the day it was made, by the phone\'s calendar', () => {
  let t = new Date(2026, 10, 28, 23, 59, 0).getTime();
  const storage = memoryStorage();
  const app = makeApp(i2, { storage, now: () => new Date(t), open: 'all' });
  app.startBuilder();
  t = new Date(2026, 10, 29, 0, 1, 0).getTime();
  app.no();
  assert.equal(answersIn(storage)[0].d, '2026-11-29');
});

// ---- Notices (§8.1) ----

test('the home tells of lessons that could not be loaded, and of built sentences unavailable', () => {
  const app = makeApp({ ...i2, problems: ['Could not load lesson-03.'] }, { noBuilt: true });
  assert.equal(app.view().notices.someMissing, true);
  assert.equal(app.view().notices.noBuilt, true);
  app.openChoice('all');
  assert.deepEqual(app.view().notices, { ...quiet, someMissing: true, noBuilt: true }, 'a choice\'s screen carries them too');
  assert.equal('installNote' in app.view(), false, 'but for the iPhone note, which is the home\'s alone');
});

// Review finding 3: a save refused because an entry is unreadable, or storage is full, is told
// as that, not as a browser that is not saving.
test('a save refused for an unreadable entry or a full store does not say the browser is not saving', () => {
  const storage = memoryStorage(); storage.setItem(PROGRESS, '{"v":3}');
  const app = makeApp(i2, { storage });
  app.dismissInstallNote();
  assert.equal(app.view().notices.unreadable, true);
  assert.equal(app.view().notices.saveFailed, false);
  const blocked = makeApp(i2, { storage: throwingStorage() });
  assert.deepEqual([blocked.view().notices.saveFailed, blocked.view().notices.unreadable], [true, false]);
});

// The review of the build, finding 2: only v1's questions feed the recall figure (R21, R49).
test('R21, R49: building and understanding answers, right or wrong, leave the recall figure and the missed list alone, even on a lesson\'s phrase', () => {
  const phrases = i2.sentences.filter((s) => s.phraseId !== undefined && tiles(s).length > 0 && wrongMeanings(s).length > 0);
  assert.ok(phrases.length >= 2, 'the made-up lessons hold sentences that are phrases');
  const storage = memoryStorage();
  for (const right of [true, false]) {
    for (const start of [(a) => a.startBuilder(), ...LENGTHS.map((l) => (a) => a.startQuiz(l))]) {
      const app = makeApp({ ...i2, cards: [], sentences: phrases }, { storage, open: 'all' });
      start(app);
      const items = itemsOf(app, right);
      assert.ok(items.length > 0 && items.every((v) => v.screen !== 'question'));
    }
  }
  assert.ok(answersIn(storage).some((r) => r.m === 'right' && r.t === 'build') && answersIn(storage).some((r) => r.m === 'right' && r.t === 'understand'));
  const st = createStore(storage).load();
  assert.deepEqual({ ...st.rightDays }, {});
  assert.deepEqual(st.quizMissed, []);
});

// The review of the build, F69: the store is re-read before a quiz answer and before the iPhone
// note's setting is saved, so a copy open in the background never writes its old picture over
// another's marks. (Until CON-66 the second save was the choice's, which is no longer kept.)
test('a copy open in the background re-reads the store before a quiz answer and before saving the iPhone note\'s setting', () => {
  const storage = memoryStorage();
  const older = makeApp(i2, { storage, seed: 3, open: 'lesson-01' });
  older.startQuiz('short');   // its round begun, then left open
  while (older.view().screen !== 'question') work(older);
  const newer = makeApp(i2, { storage, seed: 4, open: 'lesson-02' });
  newer.startQuiz('short');
  for (let i = 0; i < 30 && newer.view().screen !== 'done'; i++) work(newer, true);
  const newerDays = Object.keys(createStore(storage).load().rightDays);
  assert.ok(newerDays.length > 0);
  work(older, true);   // one quiz answer in the older copy
  const afterAnswer = Object.keys(createStore(storage).load().rightDays);
  assert.ok(newerDays.every((id) => afterAnswer.includes(id)), 'the newer copy\'s right days are kept');
  older.goHome();
  newer.goHome(); newer.openChoice('lesson-01'); newer.startQuiz('medium');   // the newer copy saves again meanwhile
  for (let i = 0; i < 30 && newer.view().screen !== 'done'; i++) work(newer, true);
  const beforeNote = Object.keys(createStore(storage).load().rightDays);
  assert.ok(beforeNote.length > afterAnswer.length);
  older.dismissInstallNote();   // the note's setting saved by the older copy
  const afterNote = createStore(storage).load();
  assert.ok(beforeNote.every((id) => Object.keys(afterNote.rightDays).includes(id)), 'kept through the setting\'s save');
  assert.equal(afterNote.prefs.installNoteDismissed, true);
});

// ---- The security review's F76 (CON-67) ----

test('F76: with nothing loaded, the home still draws: no choice, Progress, and the notice that something could not be loaded', async () => {
  const nothing = await orNothing(async () => { throw new TypeError('made to fail'); });
  const app = makeApp(nothing.i2, { noBuilt: nothing.noBuilt });
  assert.deepEqual(app.view(), { screen: 'home', heading: 'What do you want to work on?', choices: [],
    actions: ['progress'], installNote: false, notices: { ...quiet, someMissing: true } });
});
