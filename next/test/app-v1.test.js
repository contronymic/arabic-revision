// v1's test/app.test.js, copied for the parts the first version keeps (exercises spec §8.8;
// R5, R6, R21): v1's quiz, missed list and recall figure, and v1's choice of lessons, which
// the first version's home takes back (R2, R48; CON-52). The app is made over I2 from v1's
// fixture lessons (select with no model), so its quiz holds v1's questions alone. Every other
// change is marked CHANGED with its reason, and listed in se/verification.md. Dropped, as the
// first version has no cards (R3, R4, retired 6 December 2026): "a card answer moves the card
// schedule but not progress" and "card rounds are all multiple choice, in their own
// direction"; and the card half of "quiz answers right on two days make a phrase remembered;
// card rounds never do".
// Changed again for the two-level home of 7 December 2026 (CON-66; spec v0.7, §8.1, §8.8,
// §15.3): the choice is no longer kept, and a lesson is reached by a tap on the home that
// opens its screen (openChoice), where the build of 6 December set a kept choice (setChoice).
// Each such change is marked CHANGED (CON-66), with its reason, and listed in se/verification.md
// for the read of this file against v1's by a session other than the builder's (F74).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, shouldShowInstallNote, PRAISE } from '../js/app.js';
import { select, tiles, wrongMeanings } from '../js/content.js';
import { createStore, emptyState, PROGRESS } from '../js/store.js';   // CHANGED (CON-66): PROGRESS, for the stored choice written as the build of 6 December wrote it
import { readJson, memoryStorage, throwingStorage, seededRng } from './shell-helpers.js';

const f1 = readJson('test/fixtures/lessons/lesson-01.json');
const f2 = readJson('test/fixtures/lessons/lesson-02.json');
const i2Of = (lessons, problems = []) => select({ lessons, problems });

// tapDelayMs: 0 because this clock never moves; the double-tap guard has its own test.
function makeApp({ storage = memoryStorage(), day = '2026-11-14', standalone, seed = 7, now } = {}) {
  const [y, m, d] = day.split('-').map(Number);
  return createApp({ i2: i2Of([f1, f2]), tiles, wrongMeanings, store: createStore(storage),   // CHANGED: made over I2
    now: now ?? (() => new Date(y, m - 1, d, 9, 0)), rng: seededRng(seed), standalone, tapDelayMs: now ? 400 : 0 });
}
const stats = (app) => { app.showProgress(); const s = app.view().stats; app.goHome(); return s; };
// Answers the current question right or wrong, then moves on.
function answer(app, right) {
  const q = app.view().question;
  app.choose(right ? q.answer : (q.answer + 1) % q.options.length);
  app.next();
}
const playAll = (app, right) => { for (let i = 0; i < 30 && app.view().screen === 'question'; i++) answer(app, right); };
// A question of this phrase and direction, from the first seed whose quiz asks it.
function questionFor(phraseId, dir) {
  for (let seed = 1; seed <= 60; seed++) {
    const app = makeApp({ seed }); app.openChoice('lesson-01'); app.startQuiz('medium');   // CHANGED (CON-66): the lesson's screen is opened; no choice is set
    for (let i = 0; i < 30 && app.view().screen === 'question'; i++) {
      const q = app.view().question;
      if (q.phraseId === phraseId && q.dir === dir) return app;
      answer(app, true);
    }
  }
  assert.fail(`no quiz asked ${phraseId} ${dir}`);
}

test("home shows the choices, all lessons so far first", () => {   // CHANGED: the figures are on the progress page only
  const v = makeApp().view();
  assert.equal(v.screen, 'home'); assert.equal(v.choice, undefined);   // CHANGED (CON-66): v1's scope, then the kept choice, is gone: the home marks none as chosen (R48)
  assert.deepEqual(v.choices.map((s) => s.label), ['All lessons so far', 'Fixture 1', 'Fixture 2']);
  assert.equal(stats(makeApp()).overall.total, 13);
});

test('quiz answers right on two days make a phrase remembered', () => {   // CHANGED: card rounds go (R3, R4)
  const storage = memoryStorage();
  const day1 = makeApp({ storage, day: '2026-11-14' }); day1.openChoice('lesson-02'); day1.startQuiz('short'); playAll(day1, true);   // CHANGED: the quiz has a length (R50). CHANGED (CON-66): setScope is openChoice
  const day2 = makeApp({ storage, day: '2026-11-15' }); day2.openChoice('lesson-02'); day2.startQuiz('short'); playAll(day2, true);   // CHANGED (CON-66): the choice is not kept from day 1, so lesson 2's screen is opened again (R2)
  day2.goHome(); assert.equal(stats(day2).lessons[1].remembered, 3);   // CHANGED: the figures are on the progress page only
});

test('the quiz asks about phrases not yet remembered first', () => {
  const storage = memoryStorage(), st = emptyState();
  for (const id of ['hi', 'hi2', 'hi-back-m', 'hi-back-f', 'glad', 'glada', 'gladin', 'yes']) st.rightDays[id] = ['2026-11-01', '2026-11-02'];
  createStore(storage).save(st);
  const app = makeApp({ storage }); app.openChoice('all'); app.startQuiz('medium');   // CHANGED: the quiz has a length (R50). CHANGED (CON-66): a quiz starts from a choice's screen, here all lessons so far's
  const asked = [];
  for (let i = 0; i < 20 && app.view().screen === 'question'; i++) { asked.push(app.view().question.phraseId); answer(app, true); }
  for (const id of ['thanks', 'welcome', 'big', 'small', 'day']) assert.ok(asked.includes(id), `${id} was not asked`);
});

test('the quiz asks first about phrases missed in earlier quizzes, until they are answered right', () => {
  const storage = memoryStorage(), st = emptyState();
  for (const id of ['hi', 'hi2', 'hi-back-m', 'hi-back-f', 'glad', 'glada', 'gladin', 'yes', 'thanks', 'welcome']) st.rightDays[id] = ['2026-11-01'];
  st.quizMissed = ['big', 'day'];   // remembered or not, a miss comes first
  st.rightDays.big = ['2026-11-01', '2026-11-02'];
  createStore(storage).save(st);
  const app = makeApp({ storage }); app.openChoice('all'); app.startQuiz('short');   // CHANGED: the quiz has a length (R50); a short one asks 5. CHANGED (CON-66): from all lessons so far's screen
  const asked = [];
  for (let i = 0; i < 20 && app.view().screen === 'question'; i++) {
    const q = app.view().question; asked.push(q.phraseId);
    app.choose(q.phraseId === 'big' ? (q.answer + 1) % q.options.length : q.answer); app.next();
  }
  assert.ok(asked.includes('big') && asked.includes('day'), asked.join(' '));
  assert.deepEqual(createStore(storage).load().quizMissed, ['big']);   // day was answered right, big missed again
});

test('a quick second tap after Next, or after starting a round, does not answer the question', () => {
  let t = new Date(2026, 10, 14, 9, 0).getTime();
  const app = makeApp({ now: () => new Date(t) });
  app.openChoice('all'); app.startQuiz('short');   // CHANGED: the quiz has a length (R50). CHANGED (CON-66): from all lessons so far's screen
  const q = app.view().question; app.choose(q.answer);
  assert.equal(app.view().chosen, null, 'a tap at once after starting is ignored');
  t += 500; app.choose(q.answer); assert.equal(app.view().chosen, q.answer);
  app.next();
  const q2 = app.view().question; app.choose(q2.answer);
  assert.equal(app.view().chosen, null, 'a tap at once after Next is ignored');
  t += 100; app.choose(q2.answer); assert.equal(app.view().chosen, null);
  t += 400; app.choose(q2.answer); assert.equal(app.view().chosen, q2.answer);
});

test('lessons refreshed mid-round apply from the next round, and the round still finishes', () => {
  const app = makeApp(); app.openChoice('lesson-02'); app.startQuiz('short');   // CHANGED: the quiz has a length (R50). CHANGED (CON-66): setScope is openChoice
  const first = app.view().question;
  app.setContent(i2Of([f1]));   // CHANGED: setLessons is setContent, given I2. Lesson 2 has gone, as if a fresh download dropped it
  app.choose((first.answer + 1) % first.options.length);
  assert.ok(app.view().explain.length > 0); assert.ok(app.view().set.length > 0);
  app.next(); playAll(app, false);
  const v = app.view(); assert.equal(v.screen, 'done'); assert.equal(v.missed.length, v.total);
  assert.ok(v.missed.every((m) => m.ar && m.en));
  app.goHome(); assert.equal(stats(app).lessons.length, 1);   // CHANGED: the figures are on the progress page only
});

test('a choice is taken once; Next waits for it', () => {
  const app = makeApp(); app.openChoice('all'); app.startQuiz('short');   // CHANGED: the quiz has a length (R50). CHANGED (CON-66): from all lessons so far's screen
  app.next(); assert.equal(app.view().position, 1);
  const q = app.view().question; app.choose(q.answer); app.choose((q.answer + 1) % q.options.length);
  assert.equal(app.view().chosen, q.answer);
});

test('a round ends with a summary of what was missed', () => {
  const app = makeApp(); app.openChoice('lesson-02'); app.startQuiz('short');   // CHANGED: a quiz in place of a card round (R3, R4). CHANGED (CON-66): setScope is openChoice
  answer(app, false); answer(app, true); answer(app, true);
  const v = app.view(); assert.equal(v.screen, 'done'); assert.equal(v.right, 2); assert.equal(v.total, 3); assert.equal(v.missed.length, 1);
  assert.equal(v.stats, undefined);   // progress has its own page, not the end of a round
});

test('progress has its own page, with every lesson and the overall figures, and Home goes back', () => {
  const app = makeApp(); app.showProgress();
  const v = app.view(); assert.equal(v.screen, 'progress');
  assert.equal(v.stats.lessons.length, 2); assert.equal(v.stats.overall.total, 13);
  app.goHome(); assert.equal(app.view().screen, 'home');
});

test('after answering, the whole set and its note are shown, labelled by form', () => {
  const app = questionFor('glada', 'en-ar');   // CHANGED: a quiz in place of an English → Arabic card round (R3, R4)
  const q = app.view().question;
  assert.deepEqual(q.ask, [{ text: 'How do you say ' }, { text: '‘glad’', strong: true }, { text: ' (feminine)?' }]);
  assert.equal(app.view().set, undefined);
  app.choose(q.answer);
  assert.equal(app.view().note, 'A note.');
  assert.deepEqual(app.view().set, [
    { ar: 'fāriz', en: 'glad (masculine)', current: false }, { ar: 'fāriza', en: 'glad (feminine)', current: true },
    { ar: 'fārizīn', en: 'glad (plural)', current: false } ]);
});

test('an English → Arabic question shows its hint', () => {
  const app = questionFor('hi', 'en-ar');   // CHANGED: a quiz in place of an English → Arabic card round (R3, R4)
  assert.equal(app.view().question.hint, '(not zubu)');
});

// CHANGED (CON-66): v1's "a saved scope for a lesson that has gone falls back to all". No choice
// is kept or read now (R2), so a stored one, written here as the build of 6 December wrote it,
// bears on nothing: the app opens on the home, with every lesson I2 holds and none chosen.
test('a stored choice for a lesson that has gone is read by nothing: the app opens on the home', () => {
  const storage = memoryStorage();
  storage.setItem(PROGRESS, JSON.stringify({ v: 2, rightDays: {}, quizMissed: [], prefs: { choice: 'gone-lesson', installNoteDismissed: false } }));
  const v = makeApp({ storage }).view();
  assert.equal(v.screen, 'home'); assert.equal(v.choice, undefined);
  assert.deepEqual(v.choices.map((s) => s.id), ['all', 'lesson-01', 'lesson-02']);
});

test('a quiz has its length\'s number of questions and scores them', () => {
  const app = makeApp(); app.openChoice('all'); app.startQuiz('medium'); playAll(app, true);   // CHANGED (CON-66): from all lessons so far's screen
  assert.equal(app.view().right, app.view().total); assert.equal(app.view().total, 11);   // CHANGED: a medium quiz asks 11 of v1's questions (R50); these fixtures hold no sentences
});

test('with no lessons, rounds do not start', () => {
  const app = createApp({ i2: i2Of([], ['x']), tiles, wrongMeanings, store: createStore(memoryStorage()) });   // CHANGED: made over I2
  app.openChoice('all'); app.startBuilder(); app.openQuiz(); app.startQuiz('short'); assert.equal(app.view().screen, 'home'); assert.equal(app.view().notices.someMissing, true);   // CHANGED: the first version's activities; the home says so as a notice. CHANGED (CON-66): with no lessons no choice's screen opens either
});

test('the iPhone note shows only in Safari outside the Home Screen app, until OK', () => {
  assert.equal(shouldShowInstallNote(false, false), true);
  assert.equal(shouldShowInstallNote(true, false), false);
  assert.equal(shouldShowInstallNote(undefined, false), false);
  assert.equal(shouldShowInstallNote(false, true), false);
  const storage = memoryStorage(), app = makeApp({ storage, standalone: false });
  assert.equal(app.view().installNote, true); app.dismissInstallNote();
  assert.equal(makeApp({ storage, standalone: false }).view().installNote, false);
});

test('when storage fails, rounds still work and the view says so', () => {
  const app = makeApp({ storage: throwingStorage() }); assert.equal(app.view().notices.saveFailed, true);   // CHANGED: the home says so as a notice
  app.openChoice('all'); app.startQuiz('short'); answer(app, true);   // CHANGED: a quiz in place of a card round (R3, R4). CHANGED (CON-66): from all lessons so far's screen
  assert.equal(app.view().saveFailed, true); assert.equal(app.view().position, 2);
});

test('setLessons swaps the lessons and keeps progress', () => {
  const storage = memoryStorage(), app = makeApp({ storage }); app.openChoice('lesson-01');   // CHANGED (CON-66): lesson 1's screen opened, where the build of 6 December set the choice
  app.startQuiz('short'); const id = app.view().question.phraseId; answer(app, true); app.goHome();   // CHANGED: a quiz in place of a card round (R3, R4)
  app.setContent(i2Of([f1]));   // CHANGED: setLessons is setContent, given I2
  assert.equal(stats(app).overall.total, 10);
  assert.deepEqual(createStore(storage).load().rightDays[id], ['2026-11-14']);   // CHANGED: the quiz's right day in place of the card's box
});

test("two copies open on one phone never erase each other's marks", () => {
  const storage = memoryStorage();
  const b = makeApp({ storage, standalone: false });   // opened first, then left in the background. CHANGED (CON-66): in Safari, so the iPhone note shows, for the last line
  const a = makeApp({ storage, standalone: false });   // CHANGED (CON-66): in Safari too, so it has the note to dismiss
  a.openChoice('lesson-01'); a.startQuiz('medium'); playAll(a, true);   // 10 marks. CHANGED: a quiz in place of a card round (R3, R4). CHANGED (CON-66): setScope is openChoice
  b.openChoice('lesson-02'); b.startQuiz('short'); answer(b, true);   // one mark in the older copy, on lesson 2. CHANGED (CON-66): its own screen opened, since no choice is kept for it to re-read
  assert.equal(Object.keys(createStore(storage).load().rightDays).length, 11);
  a.goHome(); a.dismissInstallNote();   // CHANGED (CON-66): the other copy's change is the note dismissed, where v1's was its scope and the build of 6 December's its choice: no choice is kept now (R2)
  b.goHome(); assert.equal(b.view().installNote, true);   // CHANGED (CON-66): until it re-reads, the older copy still shows the note
  b.refresh();
  assert.equal(b.view().installNote, false);   // CHANGED (CON-66): coming back to the front picks up the other copy's changes, here the note dismissed
});

test('the finish screen lists the right answer for every missed question, replies included', () => {
  let replies = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const app = makeApp({ seed }); app.openChoice('all'); app.startQuiz('medium');   // CHANGED: the quiz has a length (R50). CHANGED (CON-66): from all lessons so far's screen
    const asked = [];
    for (let i = 0; i < 20 && app.view().screen === 'question'; i++) { asked.push(app.view().question); answer(app, false); }
    const missed = app.view().missed;
    asked.forEach((q, i) => {
      if (q.type === 'reply') replies++;
      const right = q.options[q.answer];
      assert.ok(missed[i].ar === right || missed[i].en === right, `${q.type}: ${JSON.stringify(missed[i])} lacks ${right}`);
    });
  }
  assert.ok(replies > 0, 'no reply question came up');
});

test('a right answer gets a word of praise, kept until Next', () => {
  const app = makeApp(); app.openChoice('all'); app.startQuiz('short');   // CHANGED: a quiz in place of a card round (R3, R4). CHANGED (CON-66): from all lessons so far's screen
  const q = app.view().question; app.choose(q.answer);
  const praise = app.view().praise; assert.ok(PRAISE.includes(praise));
  assert.equal(app.view().praise, praise);
  app.next(); const q2 = app.view().question; app.choose((q2.answer + 1) % q2.options.length);
  assert.equal(app.view().praise, undefined);
});

test("the praise mixes the course's own aywa! and tamam! with English, in letters the praise font has", () => {
  assert.ok(PRAISE.includes('aywa!') && PRAISE.includes('tamam!'), PRAISE.join(' / '));
  assert.ok(PRAISE.some((p) => /[A-Z]/.test(p)), 'no English left');
  // The praise is set in the pixel font, which carries plain Latin letters only.
  for (const p of PRAISE) assert.match(p, /^[A-Za-z !]+$/);
});
