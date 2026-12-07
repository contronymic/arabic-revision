// The one-time importer of v1's progress (requirements R30, as ruled on 7 December 2026; CON-69).
// v1's entries are written by v1's own code at each commit whose shape it has saved
// (v1-written.js), never typed out. v1's count is what v1 shows today: its live store and
// progress over its live lessons. v2's is what v2's Progress screen shows over its own lessons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROGRESS, ANSWERS, V1, MARK, emptyState, createStore } from '../js/store.js';
import { recordQuizAnswer } from '../js/progress.js';
import { createStore as createV1Store } from '../../js/store.js';
import { stats as v1Stats } from '../../js/progress.js';
import { flatten as v1Flatten } from '../../js/lessons.js';
import { memoryStorage } from './shell-helpers.js';
import { realI2, makeApp } from './exercises-helpers.js';
import { SHAPES, v1At, practiseInV1 } from './v1-written.js';
import { writeFormat1 } from './dec497d.js';

const DAYS = ['2026-11-15', '2026-11-16', '2026-11-18', '2026-11-21'];
const i2 = await realI2();

const v1Lessons = (() => {
  const dir = new URL('../../lessons/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
  return index.lessons.map((l) => JSON.parse(readFileSync(new URL(l.file, dir), 'utf8')));
})();

// Each lesson's remembered count, as v1 shows it today, from what the storage holds.
const v1Counts = (s) => Object.fromEntries(v1Stats(createV1Store(s).load(), v1Lessons).lessons.map((l) => [l.id, l.remembered]));
// Each lesson's remembered count, as v2's Progress screen shows it.
function v2Counts(s) {
  const app = makeApp(i2, { storage: s });
  app.showProgress();
  return Object.fromEntries(app.view().stats.lessons.map((l) => [l.id, l.remembered]));
}
const snapshot = (s) => Object.fromEntries(s.keys().sort().map((k) => [k, s.getItem(k)]));
const sorted = (a) => [...a].sort();

for (const [shape, commit] of Object.entries(SHAPES)) {
  test(`R30 (b), (c): v1's entry ${shape} (${commit}) carries every lesson's count, and stays byte for byte`, async () => {
    const s = memoryStorage();
    await practiseInV1(commit, s, { days: DAYS, dismissNote: true });
    const before = s.getItem(V1);
    const counts = v1Counts(s);
    assert.ok(Object.values(counts).some((n) => n > 0), 'v1 shows something remembered');   // the operands are not empty (G11)
    assert.ok(Object.values(v2Counts(memoryStorage())).every((n) => n === 0), 'an empty v2 shows nothing');

    assert.equal(createStore(s).importV1(), true);
    assert.deepEqual(v2Counts(s), counts);
    assert.equal(s.getItem(V1), before);
    assert.deepEqual(s.keys().sort(), [PROGRESS, V1].sort());

    const v1State = createV1Store(s).load();
    const v2State = createStore(s).load();
    assert.deepEqual({ ...v2State.rightDays }, Object.fromEntries(Object.entries(v1State.rightDays).map(([k, d]) => [k, sorted(d)])));
    assert.deepEqual(v2State.quizMissed, v1State.quizMissed);
    assert.equal(v2State.prefs.installNoteDismissed, true);
    assert.equal(JSON.parse(s.getItem(PROGRESS))[MARK], 1);
  });
}

test('R30 (b): an entry written before a correction that kept its ids counts over the lessons as they are now', async () => {
  const old = await v1At(SHAPES['before the missed list existed']);
  const now = new Map(v1Flatten(v1Lessons).phrases.map((p) => [p.id, p]));
  const changed = old.flatten(old.lessons).phrases.filter((p) => now.has(p.id) && (now.get(p.id).ar !== p.ar || now.get(p.id).en !== p.en));
  assert.ok(changed.length > 0, 'lesson 1 has a phrase corrected since, its id kept');
});

test('R30: the importer reads v1\'s entry by its exact name and writes no name but v2\'s', async () => {
  const s = memoryStorage();
  await practiseInV1('HEAD', s, { days: DAYS });
  const asked = [];
  const watched = { ...s, getItem: (k) => { asked.push(['get', k]); return s.getItem(k); },
    setItem: (k, v) => { asked.push(['set', k]); s.setItem(k, v); }, removeItem: (k) => { asked.push(['remove', k]); s.removeItem(k); } };
  createStore(watched).importV1();
  assert.ok(asked.some(([op, k]) => op === 'get' && k === V1));
  assert.deepEqual(asked.filter(([op, k]) => op !== 'get' && !k.startsWith('arabic-revision-next')), []);
});

test('R30: a second open changes nothing, and a missed phrase cleared in v2 stays cleared', async () => {
  const s = memoryStorage();
  await practiseInV1('HEAD', s, { days: DAYS });
  const store = createStore(s);
  assert.equal(store.importV1(), true);
  const state = store.load();
  const cleared = state.quizMissed[0];
  assert.ok(cleared, 'v1 left a missed phrase');
  recordQuizAnswer(state, { phraseId: cleared, right: true, today: '2026-12-07' });
  store.save(state);
  const after = snapshot(s);

  const again = createStore(s);
  assert.equal(again.importV1(), false);
  assert.deepEqual(snapshot(s), after);
  assert.equal(again.load().quizMissed.includes(cleared), false);
});

test('R30: a missing, damaged or unknown v1 entry changes nothing but the marker', () => {
  const big = JSON.stringify({ v: 1, rightDays: { yes: ['2026-11-15', '2026-11-16'] }, pad: 'x'.repeat(600000) });
  for (const raw of [null, '{not json', '[]', '"text"', 'null', '{"v":2,"rightDays":{"yes":["2026-11-15","2026-11-16"]}}', '{"rightDays":{"yes":["2026-11-15","2026-11-16"]}}', big]) {
    for (const own of [null, 'held']) {
      const s = memoryStorage();
      if (raw !== null) s.setItem(V1, raw);
      if (own) {
        const st = emptyState(); st.rightDays.no = ['2026-12-01']; st.quizMissed.push('thanks');
        createStore(s).save(st);
      }
      const ownBefore = s.getItem(PROGRESS);
      assert.equal(createStore(s).importV1(), true, String(raw).slice(0, 40));
      assert.equal(s.getItem(V1), raw);
      const entry = JSON.parse(s.getItem(PROGRESS));
      assert.equal(entry[MARK], 1);
      delete entry[MARK];
      assert.deepEqual(entry, ownBefore === null ? JSON.parse(JSON.stringify(emptyState())) : JSON.parse(ownBefore), String(raw).slice(0, 40));
    }
  }
});

test('R30: from v1\'s entry, only ids and days that pass v2\'s checks are carried; the rest of it is left in v1\'s entry alone', () => {
  const s = memoryStorage();
  const raw = JSON.stringify({ v: 1, rightDays: { 'Bad Key': ['2026-11-15', '2026-11-16'], ['__proto__']: ['2026-11-15', '2026-11-16'], yes: ['2026-11-15', '2026-11-16', '2026-11-18'], no: ['2026-02-30'], ok: 'x' },
    quizMissed: ['Bad Key', 'yes', 3, 'yes'], prefs: { scope: 'all', installNoteDismissed: 'yes' } });
  s.setItem(V1, raw);
  assert.equal(createStore(s).importV1(), true);
  const entry = JSON.parse(s.getItem(PROGRESS));
  assert.deepEqual(entry.rightDays, { yes: ['2026-11-15', '2026-11-16'] });
  assert.deepEqual(entry.quizMissed, ['yes']);
  assert.equal(entry.prefs.installNoteDismissed, false);
  assert.equal(s.getItem(V1), raw);
});

test('R30: a v1 entry that cannot be read just now changes nothing, so the next open tries again', () => {
  const s = memoryStorage();
  s.setItem(V1, '{"v":1,"rightDays":{"yes":["2026-11-15","2026-11-16"]}}');
  const flaky = { ...s, getItem: (k) => { if (k === V1) throw new Error('blocked'); return s.getItem(k); } };
  assert.equal(createStore(flaky).importV1(), false);
  assert.equal(s.getItem(PROGRESS), null);
  assert.equal(createStore(s).importV1(), true);
  assert.deepEqual({ ...createStore(s).load().rightDays }, { yes: ['2026-11-15', '2026-11-16'] });
});

test('R30: v2\'s own entry, unreadable, is left as it was and nothing is imported', () => {
  const s = memoryStorage();
  s.setItem(V1, '{"v":1,"rightDays":{"yes":["2026-11-15","2026-11-16"]}}');
  s.setItem(PROGRESS, '{"v":99}');
  assert.equal(createStore(s).importV1(), false);
  assert.equal(s.getItem(PROGRESS), '{"v":99}');
});

test('R30 (b): a merge with progress v2 already holds loses no remembered phrase, no day count and no missed phrase', async () => {
  const s = memoryStorage();
  await practiseInV1('HEAD', s, { days: ['2026-11-15', '2026-11-16'] });
  const v1State = createV1Store(s).load();
  const [both, early, only1] = Object.keys(v1State.rightDays).filter((k) => v1State.rightDays[k].length === 1);
  assert.ok(both && early && only1, 'v1 left phrases with one day');
  const two = Object.keys(v1State.rightDays).find((k) => v1State.rightDays[k].length === 2);
  assert.ok(two, 'v1 left a phrase remembered');
  // v2's own practice, by its own code: a day for a phrase v1 also has, an earlier day for another,
  // two days for a phrase v1 has none of, and a missed phrase of its own.
  const fresh = Object.keys(Object.fromEntries(i2.cards.map((c) => [c.id, 1]))).find((id) => !v1State.rightDays[id] && !v1State.quizMissed.includes(id));
  const store = createStore(s);
  const st = store.load();
  recordQuizAnswer(st, { phraseId: both, right: true, today: '2026-12-01' });
  recordQuizAnswer(st, { phraseId: early, right: true, today: '2026-11-01' });
  recordQuizAnswer(st, { phraseId: two, right: true, today: '2026-11-02' });
  recordQuizAnswer(st, { phraseId: fresh, right: true, today: '2026-12-01' });
  recordQuizAnswer(st, { phraseId: fresh, right: true, today: '2026-12-02' });
  recordQuizAnswer(st, { phraseId: only1, right: false, today: '2026-12-02' });
  store.save(st);
  const v2Before = createStore(s).load();
  const v1Before = v1Counts(s), v2CountsBefore = v2Counts(s);

  assert.equal(createStore(s).importV1(), true);
  const merged = createStore(s).load();
  for (const [id, days] of Object.entries({ ...v1State.rightDays, ...v2Before.rightDays })) {
    const union = sorted(new Set([...(v1State.rightDays[id] ?? []), ...(v2Before.rightDays[id] ?? [])]));
    assert.deepEqual(merged.rightDays[id], union.slice(0, 2), id);   // the earliest two (the founder's ruling, 7 December 2026)
    assert.ok(merged.rightDays[id].length >= days.length);
  }
  assert.deepEqual(merged.rightDays[both], sorted([v1State.rightDays[both][0], '2026-12-01']));
  assert.deepEqual(merged.rightDays[early], sorted([v1State.rightDays[early][0], '2026-11-01']));
  assert.deepEqual(merged.rightDays[two], ['2026-11-02', sorted(v1State.rightDays[two])[0]]);   // three days held: the earliest two
  for (const id of [...v1State.quizMissed, ...v2Before.quizMissed]) assert.ok(merged.quizMissed.includes(id), id);
  assert.equal(new Set(merged.quizMissed).size, merged.quizMissed.length);
  const after = v2Counts(s);
  for (const [lesson, n] of Object.entries(after)) {
    assert.ok(n >= v1Before[lesson] && n >= v2CountsBefore[lesson], lesson);
  }
  assert.ok(Object.keys(after).some((l) => after[l] > v1Before[l]), 'the merge added what v2 held');
});

test('R30 (b): the iPhone note stays dismissed if either version dismissed it', () => {
  for (const [v1Dismissed, v2Dismissed] of [[true, false], [false, true], [false, false]]) {
    const s = memoryStorage();
    s.setItem(V1, JSON.stringify({ v: 1, cards: {}, rightDays: {}, quizMissed: [], prefs: { scope: 'all', installNoteDismissed: v1Dismissed } }));
    const st = emptyState(); st.prefs.installNoteDismissed = v2Dismissed; createStore(s).save(st);
    createStore(s).importV1();
    assert.equal(createStore(s).load().prefs.installNoteDismissed, v1Dismissed || v2Dismissed);
  }
});

test('R30: a merge keeps the parts of v2\'s entry it sets aside or no longer reads, as they were, and the answers untouched', async () => {
  const s = memoryStorage();
  await writeFormat1(s);   // as the first version as built at dec497d wrote it: cards and parts no longer read
  const aside = JSON.parse(s.getItem(PROGRESS));
  aside.rightDays['Bad Key'] = ['2026-11-20', '2026-11-21'];
  s.setItem(PROGRESS, JSON.stringify(aside));
  const answers = s.getItem(ANSWERS);
  const v1 = memoryStorage();
  await practiseInV1('HEAD', v1, { days: DAYS });
  s.setItem(V1, v1.getItem(V1));

  assert.equal(createStore(s).importV1(), true);
  const entry = JSON.parse(s.getItem(PROGRESS));
  for (const [k, v] of Object.entries(aside)) {
    if (['v', 'rightDays', 'quizMissed', 'prefs'].includes(k)) continue;
    assert.deepEqual(entry[k], v, k);
  }
  assert.deepEqual(entry.rightDays['Bad Key'], ['2026-11-20', '2026-11-21']);
  assert.equal(s.getItem(ANSWERS), answers);
});

test('R30: the page runs the importer once at start-up, before the app first reads progress', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const at = main.indexOf('store.importV1()');
  assert.ok(at > main.indexOf('createStore('), 'after the store opens');
  assert.ok(at > -1 && at < main.indexOf('createApp('), 'before the app reads progress');
});
