// The first version's store (exercises spec §7; R7, R22, R29 (3); SR12 to SR14, SR19).
// The first six tests are v1's test/store.test.js, copied: names changed, and assertions
// changed, each for a reason the spec gives (listed in se/verification.md):
//   - 'fills in missing parts': rightDays is compared as {...rightDays}, since the store's
//     maps keyed by data have no prototype (SR14); and, from format 2 (CON-52), the card
//     schedule is no longer read: it is held unread and written back as it was (§7.1, §8.8);
//   - 'drops saved values of the wrong kind': is now 'sets aside saved values of the wrong
//     kind', and four right days with one repeated fail their check and are set aside whole
//     rather than trimmed to two (§7.4, F46: a mark that fails is never cut down); from
//     format 2 its card assertion goes with the cards (R3, R4, retired 6 December 2026);
//   - the saved maps are compared as plain copies, for the same reason as the first.
// The two-level home (CON-66; spec v0.7, §15.3, step 1) changes none of the six: the choice
// the build of 6 December kept is no longer read or written by the store's own hand, and is
// held unread and written back as it was stored, the fourth of the parts no longer read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROGRESS, ANSWERS, CEILING, emptyState, createStore } from '../js/store.js';
import { V1_LAST, v1At } from './v1-written.js';
// v1's store as at its last commit: no longer in the tree from the switch of 7 December 2026.
const { createStore: createV1Store, STORAGE_KEY: V1_KEY } = (await v1At(V1_LAST)).store;
import { memoryStorage, throwingStorage } from './shell-helpers.js';
import { atBuilt, writeFormat1 } from './dec497d.js';
import { atBuild, writeAsPhone, CHOSEN } from './built-1af45f7.js';

const STORAGE_KEY = PROGRESS;
const plain = (o) => JSON.parse(JSON.stringify(o));

test('saves and loads under its own name only', () => {
  const s = memoryStorage(), store = createStore(s), state = emptyState();
  state.rightDays.yes = ['2026-11-14'];
  assert.equal(store.save(state), true);
  assert.deepEqual(s.keys(), ['arabic-revision-next:progress']);
  assert.deepEqual(createStore(s).load(), state);
});

test('starts fresh when nothing is saved, or the saved value is junk', () => {
  for (const raw of [null, '{not json', '{"v":99}', '"text"', 'null', '[]']) {
    const s = memoryStorage(); if (raw !== null) s.setItem(STORAGE_KEY, raw);
    assert.deepEqual(createStore(s).load(), emptyState(), String(raw));
  }
});

test('fills in missing parts and keeps what is there', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, '{"v":1,"cards":{"yes|en-ar":{"box":1,"due":"2026-11-15","seen":"2026-11-14"}},"rightDays":"bad"}');
  const store = createStore(s), st = store.load();
  assert.equal(st.cards, undefined); assert.deepEqual({ ...st.rightDays }, {}); assert.deepEqual(st.prefs, emptyState().prefs);   // CHANGED: no cards (§7.1); maps have no prototype (SR14)
  store.save(st);
  assert.deepEqual(JSON.parse(s.getItem(STORAGE_KEY)).cards, { 'yes|en-ar': { box: 1, due: '2026-11-15', seen: '2026-11-14' } });   // CHANGED: held, written back (§7.1)
});

test('never throws when storage throws or is missing', () => {
  for (const s of [throwingStorage(), null]) {
    const store = createStore(s);
    assert.deepEqual(store.load(), emptyState()); assert.equal(store.save(emptyState()), false);
  }
});

test('sets aside saved values of the wrong kind', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ v: 1,
    cards: { 'a|en-ar': { box: 'x', due: '2026-11-15', seen: '2026-11-14' }, 'b|en-ar': { box: 2, due: '2026-11-18', seen: '2026-11-15' } },
    rightDays: { x: 'bad', y: ['2026-11-14', '2026-11-14', '2026-11-15', '2026-11-16'], z: [3] } }));
  const st = createStore(s).load();
  assert.deepEqual({ ...st.rightDays }, {});   // CHANGED: set aside whole (F46); the cards' assertion goes with the cards (R3, R4)
});

test('says whether progress can be saved, leaving no probe behind', () => {
  const s = memoryStorage();
  assert.equal(createStore(s).available, true); assert.deepEqual(s.keys(), []);
  assert.equal(createStore(throwingStorage()).available, false); assert.equal(createStore(null).available, false);
});

// ---- The first version's own (§7) ----

const DAY = '2026-11-28';
// A format-2 record: a "Yes" in the sentence builder, built right at the first Check.
const record = (over = {}) => ({ k: 'p1-1/main(person=ana:m,state=taban)', p: ['p1-1'], w: 'builder', t: 'build', d: DAY, m: 'right', r: false, f: true, ...over });
// A format-1 record, as the first version as built wrote them.
const record1 = (over = {}) => ({ k: 'p1-1/main(person=ana:m,state=taban)', p: ['p1-1'], s: 'lesson-01', t: 'build', d: DAY, m: 'right', r: false, ...over });

test('R22: an answer is kept at once under its own name, in format 2, and read back whole', () => {
  const s = memoryStorage(), store = createStore(s);
  const a = record(), b = record({ w: 'quiz', t: 'understand', m: 'notyet', r: true, g: false, f: undefined });
  delete b.f;
  assert.equal(store.addAnswer(a), 0);
  assert.equal(store.addAnswer(b), 1);
  assert.deepEqual(JSON.parse(s.getItem(ANSWERS)), { v: 2, a: [a, b] });
  assert.deepEqual(createStore(s).answers().map((x) => x.rec), [a, b]);
  assert.deepEqual(createStore(s).answers().map((x) => x.i), [0, 1]);
});

// R12 (the founder's ruling of 6 December 2026, Q1): kept at the tap, completed by the first Check.
test('R12, R22: the first Check completes the record kept at the tap: after "Yes" right exactly when it was right; after "No" not yet, with f', () => {
  const s = memoryStorage(), store = createStore(s);
  const yes = { k: 'p1-1/a', p: ['p1-1'], w: 'builder', t: 'build', d: DAY, m: 'notyet', r: false };
  const no = { ...yes, k: 'p1-1/b', r: true };
  const yesWrong = { ...yes, k: 'p1-1/c', w: 'quiz' };
  const iYes = store.addAnswer(yes), iNo = store.addAnswer(no), iWrong = store.addAnswer(yesWrong);
  store.addAnswer(record({ k: 'other' }));
  assert.equal(store.addFirstCheck(iYes, yes, true), true);
  assert.equal(store.addFirstCheck(iNo, no, true), true);
  assert.equal(store.addFirstCheck(iWrong, yesWrong, false), true);
  const recs = createStore(s).answers().map((x) => x.rec);
  assert.deepEqual(recs[0], { ...yes, m: 'right', f: true });
  assert.deepEqual(recs[1], { ...no, f: true });
  assert.deepEqual(recs[2], { ...yesWrong, f: false });
  assert.equal(store.addFirstCheck(iYes, yes, false), false, 'the record is no longer the one written');
  assert.deepEqual(recs[3], record({ k: 'other' }));
});

// SR13: a fixture for each kind of wrong shape; each is set aside, used for nothing, and
// written back as it was stored at the next save, and the learner is told.
const BAD_PROGRESS = {
  rightDays: { 'Bad': [DAY], 'two': [DAY, DAY], 'three': ['2026-11-01', '2026-11-02', '2026-11-03'], 'none': [], 'day': ['28/11/2026'] },
  quizMissed: ['Bad id', 7],
};
const BAD_RECORDS = [
  // format 2
  record({ k: 'Has Upper' }), record({ k: 'y'.repeat(1001) }), record({ p: [] }), record({ p: ['Bad'] }), record({ w: 'mixed' }),
  record({ t: 'swap' }), record({ d: '2026-13-01' }), record({ m: 'wrong' }), record({ m: 'differently' }), record({ r: 'no' }),
  record({ r: true, m: 'right' }), record({ g: true }), record({ m: 'right', f: false }), (() => { const r = record(); delete r.f; return r; })(),
  record({ r: true, m: 'notyet', f: true, k: 'p1-1/ok', m2: 1 }), record({ f: 'yes' }), record({ t: 'understand', w: 'builder', m: 'right', f: undefined }),
  record({ t: 'understand', w: 'quiz', r: true, m: 'notyet', f: undefined }), record({ t: 'understand', w: 'quiz', m: 'notyet', f: true }),
  record({ s: 'lesson-01' }), record({ extra: 1 }), (() => { const r = record(); delete r.d; return r; })(), (() => { const r = record(); delete r.w; return r; })(),
  // format 1
  record1({ s: 'Lesson 1' }), record1({ m: 'wrong' }), record1({ r: true, m: 'right' }), record1({ t: 'understand', m: 'differently' }),
  record1({ s: 'mixed', f: true }), record1({ t: 'understand', f: true }), record1({ t: 'understand', r: true, m: 'notyet' }), record1({ extra: 1 }),
  'text', null,
].map((r) => (r && typeof r === 'object' ? Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) : r));

test('SR13: every wrong shape of mark, in either format, is set aside, used for nothing, and written back unchanged, with the learner told', () => {
  const s = memoryStorage();
  const good = [record(), record1()];
  s.setItem(PROGRESS, JSON.stringify({ v: 2, ...BAD_PROGRESS }));
  s.setItem(ANSWERS, JSON.stringify({ v: 2, a: [...BAD_RECORDS, ...good] }));
  const store = createStore(s);
  const st = store.load();
  assert.deepEqual(Object.keys(st.rightDays), []);
  assert.deepEqual(st.quizMissed, []);
  assert.deepEqual(store.answers().map((x) => x.rec), good);
  assert.deepEqual(store.answers().map((x) => x.i), [BAD_RECORDS.length, BAD_RECORDS.length + 1]);
  assert.equal(store.status().setAside, true);
  st.rightDays.yes = [DAY];
  assert.equal(store.save(st), true);
  assert.notEqual(store.addAnswer(record({ k: 'new' })), -1);
  const saved = JSON.parse(s.getItem(PROGRESS));
  for (const [k, v] of Object.entries(BAD_PROGRESS.rightDays)) assert.deepEqual(saved.rightDays[k], v, k);
  assert.deepEqual(saved.rightDays.yes, [DAY]);
  for (const v of BAD_PROGRESS.quizMissed) assert.ok(saved.quizMissed.some((x) => JSON.stringify(x) === JSON.stringify(v)));
  assert.deepEqual(JSON.parse(s.getItem(ANSWERS)).a, [...BAD_RECORDS, ...good, record({ k: 'new' })]);
});

test('SR13: the format-1 records the first version wrote, every case, pass their own format\'s check', () => {
  const s = memoryStorage();
  const ones = [record1({ f: true }), record1({ m: 'notyet', r: true, f: false }), record1({ m: 'differently' }), record1({ s: 'mixed' }),
    record1({ s: 'mixed', m: 'notyet', r: true }), record1({ t: 'understand' }), record1({ t: 'understand', m: 'notyet', r: true, g: true })];
  s.setItem(ANSWERS, JSON.stringify({ v: 1, a: ones }));
  assert.deepEqual(createStore(s).answers().map((x) => x.rec), ones);
});

test('R2, SR13: nothing reads a stored choice: of prefs the state holds the iPhone note\'s setting alone, which falls back to its default if it fails', () => {
  for (const [prefs, want] of [[{ choice: 'some one', installNoteDismissed: 'yes' }, false], [{ choice: ['lesson-01'] }, false], ['x', false],
    [{ choice: 'lesson-02', installNoteDismissed: true }, true], [{ choice: 'all' }, false], [{ installNoteDismissed: true }, true], [undefined, false]]) {
    const s = memoryStorage();
    s.setItem(PROGRESS, JSON.stringify({ v: 2, prefs }));
    assert.deepEqual(createStore(s).load().prefs, { installNoteDismissed: want }, JSON.stringify(prefs));
  }
  assert.deepEqual(emptyState().prefs, { installNoteDismissed: false });
});

// ---- The choice the build of 6 December kept (§7.1, §7.4; R22's row; F71) ----

test('R22 (F71): the choice the build of 6 December kept is held unread and written back value for value, with every other part either build wrote, at format 2', async () => {
  const s = await writeAsPhone();
  const before = JSON.parse(s.getItem(PROGRESS)), answersBefore = s.getItem(ANSWERS);
  assert.equal(before.v, 2);
  assert.equal(before.prefs.choice, CHOSEN, 'the fixture holds one lesson\'s choice');
  assert.ok(Array.isArray(before.prefs.mixed) && !before.prefs.mixed.includes(CHOSEN), 'and a mixed-practice choice that is not it');
  for (const part of ['cards', 'differently']) assert.ok(Object.keys(before[part]).length > 0, `the fixture holds ${part}`);

  const store = createStore(s);
  const st = store.load();
  assert.deepEqual(Object.keys(st).sort(), ['prefs', 'quizMissed', 'rightDays', 'v'], 'nothing reads the parts no longer read');
  assert.deepEqual(st.prefs, { installNoteDismissed: true }, 'nothing reads the choice');
  assert.equal(store.status().setAside, false);
  st.rightDays['new-one'] = [DAY];
  assert.equal(store.save(st), true);

  const after = JSON.parse(s.getItem(PROGRESS));
  assert.equal(after.v, 2);
  assert.deepEqual(after.prefs, before.prefs, 'the choice, the mixed-practice choice and the note\'s setting, each as it was');
  assert.deepEqual(after, { ...before, rightDays: { ...before.rightDays, 'new-one': [DAY] } }, 'every other part either build wrote');
  assert.equal(s.getItem(ANSWERS), answersBefore);
  assert.deepEqual(store.answers().map((x) => x.rec), JSON.parse(answersBefore).a, 'every record of either format reads whole');
});

test('R22: a stored choice is written back as JSON.parse gave it, whatever it is, and looked into by nothing', () => {
  for (const choice of ['all', 'lesson-09', 'Not an id', '', 7, null, false, ['lesson-01'], { later: { kept: true } }]) {
    const s = memoryStorage();
    s.setItem(PROGRESS, JSON.stringify({ v: 2, rightDays: { yes: [DAY] }, prefs: { choice, mixed: ['lesson-01'], installNoteDismissed: true } }));
    const store = createStore(s), st = store.load();
    assert.deepEqual(st.prefs, { installNoteDismissed: true }, JSON.stringify(choice));
    assert.equal(store.status().setAside, false, 'a part no longer read is not checked');
    st.quizMissed.push('no');
    assert.equal(store.save(st), true);
    const saved = JSON.parse(s.getItem(PROGRESS));
    assert.ok(Object.hasOwn(saved.prefs, 'choice'), JSON.stringify(choice));
    assert.deepEqual(saved.prefs, { choice, mixed: ['lesson-01'], installNoteDismissed: true }, JSON.stringify(choice));
    assert.deepEqual(saved.quizMissed, ['no']);
  }
});

test('R22 (Q29): the build of 6 December, run on entries the changed code has written, reads them whole, sets nothing aside and still saves', async () => {
  const old = await atBuild();
  // Entries as the phone holds them, then written by the changed code; and entries the changed
  // code alone wrote, which hold no choice: that build reads none as all lessons so far.
  const phone = await writeAsPhone();
  for (const [s, choice] of [[phone, CHOSEN], [memoryStorage(), 'all']]) {
    const store = createStore(s), st = store.load();
    st.rightDays['new-one'] = [DAY];
    assert.equal(store.save(st), true);
    const added = record({ k: 'p1-1/new' });
    assert.notEqual(store.addAnswer(added), -1);
    const written = JSON.parse(s.getItem(ANSWERS)).a;

    const build = old.createStore(s);
    const seen = build.load();
    assert.equal(seen.prefs.choice, choice);
    assert.deepEqual(seen.rightDays['new-one'], [DAY]);
    assert.deepEqual(build.answers().map((x) => x.rec), written, 'every record reads whole');
    assert.deepEqual(build.status(), { unreadable: false, setAside: false, full: false });
    seen.rightDays.older = [DAY];
    assert.equal(build.save(seen), true);
    assert.equal(build.addAnswer(record({ k: 'p1-1/older' })), written.length);
    // And the changed code reads what that build then wrote, the choice it wrote among it.
    const back = createStore(s), again = back.load();
    assert.deepEqual([again.rightDays['new-one'], again.rightDays.older], [[DAY], [DAY]]);
    assert.equal(back.save(again), true);
    assert.equal(JSON.parse(s.getItem(PROGRESS)).prefs.choice, choice, 'a choice that build wrote is left as it wrote it');
  }
});

test('R22 (F71): the fixture of entries as the founder\'s phone holds them is what the build of 6 December writes over the format-1 fixture, and holds the four parts together', async () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/phone-1af45f7.json', import.meta.url), 'utf8'));
  const s = await writeAsPhone();
  assert.deepEqual(fixture, { [PROGRESS]: s.getItem(PROGRESS), [ANSWERS]: s.getItem(ANSWERS) });
  const progress = JSON.parse(fixture[PROGRESS]), answers = JSON.parse(fixture[ANSWERS]);
  const format1 = JSON.parse(readFileSync(new URL('./fixtures/format1-dec497d.json', import.meta.url), 'utf8'));
  const progress1 = JSON.parse(format1[PROGRESS]), answers1 = JSON.parse(format1[ANSWERS]);
  assert.deepEqual([progress.v, answers.v], [2, 2]);
  assert.deepEqual([progress.cards, progress.differently, progress.prefs.mixed], [progress1.cards, progress1.differently, progress1.prefs.mixed]);
  assert.equal(progress.prefs.choice, CHOSEN);
  assert.deepEqual(answers.a.slice(0, answers1.a.length), answers1.a, 'the format-1 records in their places');
  const kinds = new Set(answers.a.slice(answers1.a.length).map((r) => `${r.w}:${r.t}`));
  assert.deepEqual([...kinds].sort(), ['builder:build', 'quiz:build', 'quiz:understand'], 'an answer of each kind, made by that build');
  assert.ok(Object.keys(progress.rightDays).length > Object.keys(progress1.rightDays).length, 'and an answer to one of v1\'s questions');
});

test('SR13: a part of the wrong kind is kept whole and written back unchanged', () => {
  const s = memoryStorage();
  s.setItem(PROGRESS, JSON.stringify({ v: 1, cards: [1, 2], rightDays: 'bad', quizMissed: { a: 1 }, differently: 'x', later: { kept: true } }));
  const store = createStore(s);
  const st = store.load();
  assert.equal(store.status().setAside, true);
  assert.equal(store.save(st), true);
  const saved = JSON.parse(s.getItem(PROGRESS));
  assert.deepEqual([saved.cards, saved.rightDays, saved.quizMissed, saved.differently, saved.later], [[1, 2], 'bad', { a: 1 }, 'x', { kept: true }]);
});

test('SR13: an entry that does not read whole, or names a later format, is never written, and the learner is told', () => {
  for (const raw of ['{not json', '{"v":3,"a":[]}', '{"v":0}', '"text"', 'null', '[]', '{"v":1,"a":"x"}', '{"v":2,"a":"x"}']) {
    for (const name of [PROGRESS, ANSWERS]) {
      if (name === PROGRESS && raw.includes('"a":"x"')) continue;   // a field the progress entry does not know is kept
      const s = memoryStorage(); s.setItem(name, raw);
      const store = createStore(s);
      const st = store.load();
      st.rightDays.yes = [DAY];
      store.save(st);
      store.addAnswer(record());
      assert.equal(s.getItem(name), raw, `${name} ${raw}`);
      assert.equal(store.status().unreadable, true, `${name} ${raw}`);
    }
  }
});

test('SR14: stored keys __proto__, constructor and toString change no prototype; two are set aside, one counts for nothing', () => {
  const s = memoryStorage();
  const hostile = '{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":2}},"toString":"x"}';
  const text = `{"v":1,"cards":{"__proto__":{"box":1,"due":"2026-11-28","seen":"2026-11-28"}},"rightDays":{"__proto__":["2026-11-28"],"constructor":["2026-11-27","2026-11-28"],"toString":["2026-11-28"]},"prefs":{"choice":${hostile},"mixed":${hostile}}}`;
  s.setItem(PROGRESS, text);
  const store = createStore(s), st = store.load();
  assert.equal(Object.getPrototypeOf(st.rightDays), null);
  assert.deepEqual(Object.keys(st.rightDays), ['constructor']);
  assert.equal(st.rightDays.toString, undefined);
  assert.equal({}.polluted, undefined); assert.equal(Object.prototype.box, undefined);
  assert.equal(store.save(st), true);
  const saved = s.getItem(PROGRESS);
  assert.ok(saved.includes('"cards":{"__proto__":{"box":1,"due":"2026-11-28","seen":"2026-11-28"}}'), saved);
  assert.ok(saved.includes('"__proto__":["2026-11-28"]') && saved.includes('"toString":["2026-11-28"]') && saved.includes('"constructor":["2026-11-27","2026-11-28"]'), saved);
  // The same three keys inside the parts of prefs no longer read, the kept choice among them (§7.1).
  assert.deepEqual(Object.keys(st.prefs), ['installNoteDismissed']);
  assert.ok(saved.includes(`"choice":${hostile}`) && saved.includes(`"mixed":${hostile}`), saved);
  assert.equal({}.polluted, undefined); assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.prototype.box, undefined);
});

test('SR19: a save that would pass the ceiling is refused, nothing kept is dropped, and the learner is told', () => {
  const s = memoryStorage(), store = createStore(s);
  const first = record();
  assert.equal(store.addAnswer(first), 0);
  const big = emptyState();
  for (let i = 0; i < 9000; i++) big.rightDays[`p${'y'.repeat(40)}${i}`] = [DAY];
  assert.ok(JSON.stringify(big).length + JSON.stringify({ v: 2, a: [first] }).length > CEILING);
  const before = s.getItem(PROGRESS);
  assert.equal(store.save(big), false);
  assert.equal(s.getItem(PROGRESS), before);
  assert.equal(store.status().full, true);
  assert.deepEqual(JSON.parse(s.getItem(ANSWERS)).a, [first]);
});

test('SR19: an entry longer than the ceiling is set aside unread, even when it is good JSON', () => {
  const s = memoryStorage();
  const long = JSON.stringify({ v: 2, a: Array.from({ length: 5000 }, () => record()) });
  assert.ok(long.length > CEILING);
  s.setItem(ANSWERS, long);
  const store = createStore(s);
  assert.deepEqual(store.answers(), []);
  assert.equal(store.status().unreadable, true);
  store.addAnswer(record());
  assert.equal(s.getItem(ANSWERS), long);
});

// R29 (3): run on storage holding entries written by v1's own js/store.js.
test("R29 (3): the first version's store leaves v1's entry byte for byte, and writes no name but its own", () => {
  const s = memoryStorage();
  const v1 = createV1Store(s), v1State = v1.load();
  v1State.cards['yes|en-ar'] = { box: 2, due: DAY, seen: DAY };
  v1State.rightDays.yes = ['2026-11-26', DAY];
  v1State.quizMissed = ['no'];
  v1State.prefs.scope = 'lesson-02';
  v1.save(v1State);
  const before = s.getItem(V1_KEY);
  const store = createStore(s), st = store.load();
  st.rightDays.yes = [DAY]; st.prefs.installNoteDismissed = true;
  store.save(st);
  const yes = record({ m: 'notyet' }); delete yes.f;
  store.addAnswer(yes); store.addFirstCheck(0, yes, true);
  createStore(s).load();
  assert.equal(s.getItem(V1_KEY), before);
  assert.deepEqual(s.keys().sort(), [ANSWERS, PROGRESS, V1_KEY].sort());
  assert.equal(createV1Store(s).load().prefs.scope, 'lesson-02');
});

test('the store re-reads before each answer, so two copies open on one phone never erase each other\'s answers', () => {
  const s = memoryStorage(), one = createStore(s), two = createStore(s);
  one.addAnswer(record({ k: 'one' }));
  two.addAnswer(record({ k: 'two' }));
  one.addAnswer(record({ k: 'three' }));
  assert.deepEqual(createStore(s).answers().map((x) => x.rec.k), ['one', 'two', 'three']);
});

test('the saved progress holds every part §7.1 names, in format 2, and nothing a phone never held', () => {
  const s = memoryStorage(), store = createStore(s);
  store.save(emptyState());
  assert.deepEqual(plain(JSON.parse(s.getItem(PROGRESS))), { v: 2, rightDays: {}, quizMissed: [], prefs: { installNoteDismissed: false } });
});

// ---- What a phone already holds: format 1, carried (§7.1, §7.4; R22) ----

test('R22: format 1, as the first version\'s own code wrote it at dec497d, is read whole and carried into format 2 at the first save, nothing dropped', async () => {
  const s = await writeFormat1();
  const progress1 = JSON.parse(s.getItem(PROGRESS)), answers1 = JSON.parse(s.getItem(ANSWERS));
  assert.equal(progress1.v, 1); assert.equal(answers1.v, 1);
  for (const part of ['cards', 'differently']) assert.ok(Object.keys(progress1[part]).length > 0, `the fixture holds ${part}`);
  assert.ok(Array.isArray(progress1.prefs.mixed), 'the fixture holds a mixed-practice choice');
  assert.ok(answers1.a.length > 0);

  const store = createStore(s);
  const st = store.load();
  assert.deepEqual(Object.keys(st).sort(), ['prefs', 'quizMissed', 'rightDays', 'v'], 'nothing reads the parts no longer read');
  assert.deepEqual(Object.keys(st.prefs), ['installNoteDismissed']);
  assert.deepEqual(store.answers().map((x) => x.rec), answers1.a, 'every format-1 record reads whole');
  assert.equal(store.status().setAside, false);
  st.rightDays['new-one'] = [DAY];
  assert.equal(store.save(st), true);
  const added = record({ k: 'p1-1/new' });
  assert.equal(store.addAnswer(added), answers1.a.length);

  const progress2 = JSON.parse(s.getItem(PROGRESS)), answers2 = JSON.parse(s.getItem(ANSWERS));
  assert.equal(progress2.v, 2); assert.equal(answers2.v, 2);
  assert.deepEqual(progress2.cards, progress1.cards);
  assert.deepEqual(progress2.differently, progress1.differently);
  assert.deepEqual(progress2.prefs.mixed, progress1.prefs.mixed);
  assert.equal(progress2.prefs.installNoteDismissed, progress1.prefs.installNoteDismissed);
  assert.equal(Object.hasOwn(progress2.prefs, 'choice'), false, 'an entry that held no choice is given none');
  assert.deepEqual(progress2.rightDays, { ...progress1.rightDays, 'new-one': [DAY] });
  assert.deepEqual(progress2.quizMissed, progress1.quizMissed);
  assert.deepEqual(answers2.a, [...answers1.a, added], 'each format-1 record in its place, never rewritten');
});

test('R22: a phone that never held the parts no longer read, the choice among them, is given none of them', () => {
  const s = memoryStorage();
  s.setItem(PROGRESS, JSON.stringify({ v: 1, rightDays: { yes: [DAY] }, quizMissed: [], prefs: { installNoteDismissed: true } }));
  const store = createStore(s);
  store.save(store.load());
  const saved = JSON.parse(s.getItem(PROGRESS));
  assert.deepEqual(Object.keys(saved).sort(), ['prefs', 'quizMissed', 'rightDays', 'v']);
  assert.deepEqual(saved.prefs, { installNoteDismissed: true });
});

test('R22 (F46, F55): the first version as built, run on entries the changed code has written, sets them aside and writes nothing', async () => {
  const old = await atBuilt();
  const s = await writeFormat1();
  const store = createStore(s);
  store.save(store.load());
  store.addAnswer(record());
  const before = [s.getItem(PROGRESS), s.getItem(ANSWERS)];
  const stale = old.createStore(s);
  const st = stale.load();
  st.rightDays.stale = [DAY];
  assert.equal(stale.save(st), false);
  assert.equal(stale.addAnswer({ ...record1(), k: 'p1-1/stale' }), -1);
  assert.equal(stale.status().unreadable, true);
  assert.deepEqual([s.getItem(PROGRESS), s.getItem(ANSWERS)], before);
});

// R22, R30(e): fixtures of records in each format, every case, kept for the release's reader.
test('R22: the fixture of format 1 is what the first version as built at dec497d writes, and reads back whole', async () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/format1-dec497d.json', import.meta.url), 'utf8'));
  const s = await writeFormat1();
  assert.deepEqual(fixture, { [PROGRESS]: s.getItem(PROGRESS), [ANSWERS]: s.getItem(ANSWERS) });
  assert.deepEqual(createStore(s).answers().map((x) => x.rec), JSON.parse(fixture[ANSWERS]).a);
});

test('R22: the fixture of answers in format 1 holds every case, and each record reads back whole', () => {
  const text = readFileSync(new URL('./fixtures/answers-v1.json', import.meta.url), 'utf8');
  const s = memoryStorage(); s.setItem(ANSWERS, text);
  const fixture = JSON.parse(text);
  assert.equal(fixture.v, 1);
  assert.deepEqual(createStore(s).answers().map((x) => x.rec), fixture.a);
  const cases = new Set(fixture.a.map((r) => `${r.t}:${r.s === 'mixed' ? 'mixed' : 'section'}:${r.m}:${r.r}:${'f' in r}:${'g' in r}`));
  for (const c of ['build:section:right:false:true:false', 'build:section:notyet:true:true:false', 'build:section:differently:false:false:false',
    'build:mixed:right:false:false:false', 'build:mixed:notyet:true:false:false', 'understand:section:right:false:false:false',
    'understand:mixed:notyet:false:false:false', 'understand:section:notyet:true:false:true']) assert.ok(cases.has(c), c);
});

test('R22: the fixture of answers in format 2 holds every case, and each record reads back whole', () => {
  const text = readFileSync(new URL('./fixtures/answers-v2.json', import.meta.url), 'utf8');
  const s = memoryStorage(); s.setItem(ANSWERS, text);
  const fixture = JSON.parse(text);
  assert.equal(fixture.v, 2);
  assert.deepEqual(createStore(s).answers().map((x) => x.rec), fixture.a);
  const cases = new Set(fixture.a.map((r) => `${r.w}:${r.t}:${r.m}:${r.r}:${'f' in r ? r.f : '-'}:${'g' in r ? r.g : '-'}`));
  for (const w of ['builder', 'quiz']) {
    for (const c of ['build:right:false:true:-', 'build:notyet:false:false:-', 'build:notyet:false:-:-', 'build:notyet:true:true:-',
      'build:notyet:true:false:-', 'build:notyet:true:-:-']) assert.ok(cases.has(`${w}:${c}`), `${w}:${c}`);
  }
  for (const c of ['quiz:understand:right:false:-:-', 'quiz:understand:notyet:false:-:-', 'quiz:understand:notyet:true:-:true',
    'quiz:understand:notyet:true:-:false']) assert.ok(cases.has(c), c);
});

// Review finding 1: a read that throws did not read whole, so nothing is written from it.
test('SR13: a read that throws counts as unreadable, and nothing is written over the entry from it', () => {
  const s = memoryStorage(), store = createStore(s);
  store.addAnswer(record({ k: 'first' }));
  const st = store.load(); st.rightDays.yes = [DAY]; store.save(st);
  const answersBefore = s.getItem(ANSWERS), progressBefore = s.getItem(PROGRESS);
  const getItem = s.getItem;
  s.getItem = () => { throw new Error('SecurityError'); };
  const blind = store.load();
  assert.equal(store.addAnswer(record({ k: 'second' })), -1);
  blind.rightDays.no = [DAY];
  assert.equal(store.save(blind), false);
  s.getItem = getItem;
  assert.equal(s.getItem(ANSWERS), answersBefore);
  assert.equal(s.getItem(PROGRESS), progressBefore);
});

// The review of the build, finding 1: the saved prefs are written pair by pair, so a value
// JSON cannot write (an undefined choice) must never make the entry unreadable, and so locked.
test('SR13: a note setting of the wrong kind is saved as its default, a choice handed to the save is written nowhere, and the entry still reads whole', () => {
  for (const prefs of [{ choice: undefined, installNoteDismissed: undefined }, { choice: 'Bad id', installNoteDismissed: 'yes' }, { choice: 'lesson-02' }, { choice: 'all' }, {}, undefined]) {
    const s = memoryStorage(), store = createStore(s), st = store.load();
    st.prefs = prefs;
    st.rightDays.yes = [DAY];
    assert.equal(store.save(st), true);
    assert.deepEqual(JSON.parse(s.getItem(PROGRESS)).prefs, { installNoteDismissed: false }, `no choice written anew: ${JSON.stringify(prefs)}`);
    const again = createStore(s);
    assert.deepEqual(again.load().prefs, { installNoteDismissed: false }, JSON.stringify(prefs));
    assert.deepEqual({ ...again.load().rightDays }, { yes: [DAY] });
    assert.equal(again.status().unreadable, false);
  }
});
