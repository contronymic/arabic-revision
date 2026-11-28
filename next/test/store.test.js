// The first version's store (exercises spec §7; R7, R22, R29 (3); SR12 to SR14, SR19).
// The first six tests are v1's test/store.test.js, copied: names changed, and three
// assertions changed, each for a reason the spec gives (listed in se/verification.md):
//   - 'fills in missing parts': rightDays is compared as {...rightDays}, since the store's
//     maps keyed by data have no prototype (SR14);
//   - 'drops saved values of the wrong kind': is now 'sets aside saved values of the wrong
//     kind', and four right days with one repeated fail their check and are set aside whole
//     rather than trimmed to two (§7.4, F46: a mark that fails is never cut down);
//   - the saved maps are compared as plain copies, for the same reason as the first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROGRESS, ANSWERS, CEILING, emptyState, createStore } from '../js/store.js';
import { createStore as createV1Store, STORAGE_KEY as V1_KEY } from '../../js/store.js';
import { memoryStorage, throwingStorage } from './shell-helpers.js';
import { readFileSync } from 'node:fs';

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
  const st = createStore(s).load();
  assert.equal(st.cards['yes|en-ar'].box, 1); assert.deepEqual({ ...st.rightDays }, {}); assert.deepEqual(st.prefs, emptyState().prefs);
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
  assert.deepEqual(Object.keys(st.cards), ['b|en-ar']);
  assert.deepEqual({ ...st.rightDays }, {});
});

test('says whether progress can be saved, leaving no probe behind', () => {
  const s = memoryStorage();
  assert.equal(createStore(s).available, true); assert.deepEqual(s.keys(), []);
  assert.equal(createStore(throwingStorage()).available, false); assert.equal(createStore(null).available, false);
});

// ---- The first version's own (§7) ----

const DAY = '2026-11-28';
const record = (over = {}) => ({ k: 'p1-1/main(person=ana:m,state=taban)', p: ['p1-1'], s: 'lesson-01', t: 'build', d: DAY, m: 'right', r: false, ...over });

test('R22: an answer is kept at once under its own name, and read back whole', () => {
  const s = memoryStorage(), store = createStore(s);
  const a = record({ f: true }), b = record({ t: 'understand', m: 'notyet', r: true, g: false, s: 'mixed' });
  assert.equal(store.addAnswer(a), 0);
  assert.equal(store.addAnswer(b), 1);
  assert.deepEqual(JSON.parse(s.getItem(ANSWERS)), { v: 1, a: [a, b] });
  assert.deepEqual(createStore(s).answers().map((x) => x.rec), [a, b]);
  assert.deepEqual(createStore(s).answers().map((x) => x.i), [0, 1]);
});

test('R22: a first check is added to the record already kept, and only to it', () => {
  const s = memoryStorage(), store = createStore(s);
  const a = record({ m: 'notyet', r: true });
  const i = store.addAnswer(a);
  store.addAnswer(record({ k: 'other' }));
  assert.equal(store.addFirstCheck(i, a, false), true);
  assert.deepEqual(createStore(s).answers()[0].rec, { ...a, f: false });
  assert.equal(store.addFirstCheck(i, a, true), false, 'the record is no longer the one written');
  assert.deepEqual(createStore(s).answers()[1].rec, record({ k: 'other' }));
});

test('R20: a said-differently entry is kept as an identity and a day, and survives a reload', () => {
  const s = memoryStorage(), store = createStore(s);
  const st = store.load();
  st.differently.push({ k: 'p1-1/main(person=ana:m,state=taban)', d: DAY });
  assert.equal(store.save(st), true);
  assert.deepEqual(createStore(s).load().differently, [{ k: 'p1-1/main(person=ana:m,state=taban)', d: DAY }]);
});

// SR13: a fixture for each kind of wrong shape; each is set aside, used for nothing, and
// written back as it was stored at the next save, and the learner is told.
const BAD_PROGRESS = {
  cards: {
    'A|en-ar': { box: 1, due: DAY, seen: DAY }, 'yes|xx': { box: 1, due: DAY, seen: DAY }, 'yes': { box: 1, due: DAY, seen: DAY },
    'no|en-ar': { box: 5, due: DAY, seen: DAY }, 'ok|en-ar': { box: 1, due: '2026-02-30', seen: DAY },
    'hi|en-ar': { box: 1, due: DAY, seen: DAY, extra: 1 }, 'bye|ar-en': { box: 1.5, due: DAY, seen: DAY },
  },
  rightDays: { 'Bad': [DAY], 'two': [DAY, DAY], 'three': ['2026-11-01', '2026-11-02', '2026-11-03'], 'none': [], 'day': ['28/11/2026'] },
  quizMissed: ['Bad id', 7],
  differently: [{ k: 'UPPER', d: DAY }, { k: 'x'.repeat(1001), d: DAY }, { k: 'ok', d: 'today' }, { k: 'ok2', d: DAY, extra: 1 }, 'text', { k: 'a b', d: DAY }],
};
const BAD_RECORDS = [
  record({ k: 'Has Upper' }), record({ k: 'y'.repeat(1001) }), record({ p: [] }), record({ p: ['Bad'] }), record({ s: 'Lesson 1' }),
  record({ t: 'swap' }), record({ d: '2026-13-01' }), record({ m: 'wrong' }), record({ r: 'no' }),
  record({ r: true, m: 'right' }), record({ g: true }), record({ t: 'understand', r: true, m: 'notyet' }),
  record({ t: 'understand', m: 'differently' }), record({ s: 'mixed', f: true }), record({ t: 'understand', f: true }),
  record({ extra: 1 }), (() => { const r = record(); delete r.d; return r; })(), 'text', null,
];

test('SR13: every wrong shape of mark is set aside, used for nothing, and written back unchanged, with the learner told', () => {
  const s = memoryStorage();
  const good = record();
  s.setItem(PROGRESS, JSON.stringify({ v: 1, ...BAD_PROGRESS, cards: { ...BAD_PROGRESS.cards, 'b|en-ar': { box: 2, due: DAY, seen: DAY } } }));
  s.setItem(ANSWERS, JSON.stringify({ v: 1, a: [...BAD_RECORDS, good] }));
  const store = createStore(s);
  const st = store.load();
  assert.deepEqual(Object.keys(st.cards), ['b|en-ar']);
  assert.deepEqual(Object.keys(st.rightDays), []);
  assert.deepEqual(st.quizMissed, []);
  assert.deepEqual(st.differently, []);
  assert.deepEqual(store.answers().map((x) => x.rec), [good]);
  assert.deepEqual(store.answers().map((x) => x.i), [BAD_RECORDS.length]);
  assert.equal(store.status().setAside, true);
  st.rightDays.yes = [DAY];
  st.differently.push({ k: 'p1-1/x', d: DAY });
  assert.equal(store.save(st), true);
  assert.notEqual(store.addAnswer(record({ k: 'new' })), -1);
  const saved = JSON.parse(s.getItem(PROGRESS));
  for (const [k, v] of Object.entries(BAD_PROGRESS.cards)) assert.deepEqual(saved.cards[k], v, k);
  for (const [k, v] of Object.entries(BAD_PROGRESS.rightDays)) assert.deepEqual(saved.rightDays[k], v, k);
  assert.deepEqual(saved.rightDays.yes, [DAY]);
  for (const v of BAD_PROGRESS.quizMissed) assert.ok(saved.quizMissed.some((x) => JSON.stringify(x) === JSON.stringify(v)));
  for (const v of BAD_PROGRESS.differently) assert.ok(saved.differently.some((x) => JSON.stringify(x) === JSON.stringify(v)));
  assert.ok(saved.differently.some((x) => x.k === 'p1-1/x'));
  assert.deepEqual(JSON.parse(s.getItem(ANSWERS)).a, [...BAD_RECORDS, good, record({ k: 'new' })]);
});

test('SR13: a choice that fails falls back to its default; a lesson choice that passes is kept', () => {
  for (const [prefs, want] of [[{ mixed: 'some', installNoteDismissed: 'yes' }, { mixed: 'all', installNoteDismissed: false }],
    [{ mixed: ['Bad'] }, { mixed: 'all', installNoteDismissed: false }], ['x', { mixed: 'all', installNoteDismissed: false }],
    [{ mixed: ['lesson-02'], installNoteDismissed: true }, { mixed: ['lesson-02'], installNoteDismissed: true }]]) {
    const s = memoryStorage();
    s.setItem(PROGRESS, JSON.stringify({ v: 1, prefs }));
    assert.deepEqual(createStore(s).load().prefs, want, JSON.stringify(prefs));
  }
});

test('SR13: a part of the wrong kind is kept whole and written back unchanged', () => {
  const s = memoryStorage();
  s.setItem(PROGRESS, JSON.stringify({ v: 1, cards: [1, 2], rightDays: 'bad', quizMissed: { a: 1 }, differently: 'x', later: { kept: true } }));
  const store = createStore(s);
  const st = store.load();
  assert.equal(store.status().setAside, true);
  st.differently.push({ k: 'p1-1/x', d: DAY });
  assert.equal(store.save(st), true);
  const saved = JSON.parse(s.getItem(PROGRESS));
  assert.deepEqual([saved.cards, saved.rightDays, saved.quizMissed, saved.differently, saved.later], [[1, 2], 'bad', { a: 1 }, 'x', { kept: true }]);
});

test('SR13: an entry that does not read whole, or names a later format, is never written, and the learner is told', () => {
  for (const raw of ['{not json', '{"v":2,"a":[]}', '"text"', 'null', '[]', '{"v":1,"a":"x"}']) {
    for (const name of [PROGRESS, ANSWERS]) {
      if (name === PROGRESS && raw === '{"v":1,"a":"x"}') continue;   // a field the progress entry does not know is kept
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

test('SR13: a set-aside card keeps its stored value even when the same card is marked again', () => {
  const s = memoryStorage();
  s.setItem(PROGRESS, JSON.stringify({ v: 1, cards: { 'yes|en-ar': { box: 9, due: DAY, seen: DAY } } }));
  const store = createStore(s), st = store.load();
  st.cards['yes|en-ar'] = { box: 1, due: DAY, seen: DAY };
  store.save(st);
  assert.deepEqual(JSON.parse(s.getItem(PROGRESS)).cards, { 'yes|en-ar': { box: 9, due: DAY, seen: DAY } });
});

test('SR14: stored keys __proto__, constructor and toString change no prototype; two are set aside, one counts for nothing', () => {
  const s = memoryStorage();
  const text = '{"v":1,"cards":{"__proto__":{"box":1,"due":"2026-11-28","seen":"2026-11-28"}},"rightDays":{"__proto__":["2026-11-28"],"constructor":["2026-11-27","2026-11-28"],"toString":["2026-11-28"]}}';
  s.setItem(PROGRESS, text);
  const store = createStore(s), st = store.load();
  assert.equal(Object.getPrototypeOf(st.cards), null);
  assert.equal(Object.getPrototypeOf(st.rightDays), null);
  assert.deepEqual(Object.keys(st.cards), []);
  assert.deepEqual(Object.keys(st.rightDays), ['constructor']);
  assert.equal(st.rightDays.toString, undefined);
  assert.equal({}.polluted, undefined); assert.equal(Object.prototype.box, undefined);
  assert.equal(store.save(st), true);
  const saved = s.getItem(PROGRESS);
  assert.ok(saved.includes('"cards":{"__proto__":{"box":1,"due":"2026-11-28","seen":"2026-11-28"}}'), saved);
  assert.ok(saved.includes('"__proto__":["2026-11-28"]') && saved.includes('"toString":["2026-11-28"]') && saved.includes('"constructor":["2026-11-27","2026-11-28"]'), saved);
});

test('SR19: a save that would pass the ceiling is refused, nothing kept is dropped, and the learner is told', () => {
  const s = memoryStorage(), store = createStore(s);
  const first = record();
  assert.equal(store.addAnswer(first), 0);
  const big = emptyState();
  big.differently = Array.from({ length: 6000 }, (_, i) => ({ k: `p1-1/x${'y'.repeat(70)}${i}`, d: DAY }));
  assert.ok(JSON.stringify(big).length + JSON.stringify({ v: 1, a: [first] }).length > CEILING);
  const before = s.getItem(PROGRESS);
  assert.equal(store.save(big), false);
  assert.equal(s.getItem(PROGRESS), before);
  assert.equal(store.status().full, true);
  assert.deepEqual(JSON.parse(s.getItem(ANSWERS)).a, [first]);
});

test('SR19: an entry longer than the ceiling is set aside unread, even when it is good JSON', () => {
  const s = memoryStorage();
  const long = JSON.stringify({ v: 1, a: Array.from({ length: 5000 }, () => record()) });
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
  st.rightDays.yes = [DAY]; st.prefs.mixed = ['lesson-01']; st.differently.push({ k: 'p1-1/x', d: DAY });
  store.save(st); store.addAnswer(record()); store.addFirstCheck(0, record(), true);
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

test('the saved progress holds every part §7.1 names', () => {
  const s = memoryStorage(), store = createStore(s);
  store.save(emptyState());
  assert.deepEqual(plain(JSON.parse(s.getItem(PROGRESS))), { v: 1, cards: {}, rightDays: {}, quizMissed: [], prefs: { mixed: 'all', installNoteDismissed: false }, differently: [] });
});

// R22, R30(e): a fixture of records in §7.1's format, every case, kept for the release's reader.
test('R22: the fixture of answers in §7.1\'s format holds every case, and each record reads back whole', () => {
  const text = readFileSync(new URL('./fixtures/answers-v1.json', import.meta.url), 'utf8');
  const s = memoryStorage(); s.setItem(ANSWERS, text);
  const store = createStore(s);
  const fixture = JSON.parse(text);
  assert.equal(fixture.v, 1);
  assert.deepEqual(store.answers().map((x) => x.rec), fixture.a);
  const cases = new Set(fixture.a.map((r) => `${r.t}:${r.s === 'mixed' ? 'mixed' : 'section'}:${r.m}:${r.r}:${'f' in r}:${'g' in r}`));
  for (const c of ['build:section:right:false:true:false', 'build:section:notyet:true:true:false', 'build:section:differently:false:false:false',
    'build:mixed:right:false:false:false', 'build:mixed:notyet:true:false:false', 'understand:section:right:false:false:false',
    'understand:mixed:notyet:false:false:false', 'understand:section:notyet:true:false:true']) assert.ok(cases.has(c), c);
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
  blind.cards['no|en-ar'] = { box: 1, due: DAY, seen: DAY };
  assert.equal(store.save(blind), false);
  s.getItem = getItem;
  assert.equal(s.getItem(ANSWERS), answersBefore);
  assert.equal(s.getItem(PROGRESS), progressBefore);
});
