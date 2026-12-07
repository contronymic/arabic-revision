// Tiles and wrong meanings (content-model §7.3, §7.4; R13, R16, R17).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent, select, tiles, wrongMeanings } from '../js/content.js';
import { madeUp, mutated, word, fakeFetch, served } from './helpers.js';

const view = async (set = madeUp(), gate = 'founder', lessons) => select(await loadContent(fakeFetch(served(set)), 'lessons/'), { gate, lessons });
const find = (v, key) => v.sentences.find((s) => s.key === key);

test('tiles: the answer\'s tokens, then look-alikes round by round, nine at most', async () => {
  const v = await view();
  assert.deepEqual(tiles(find(v, 'p1-1/main(person=lo,state=kotar)')),
    ['lo', 'kotār', 'mo', 'kotāra', 'tu', 'zibul', 'ti', 'la', 'nu']);
});

test('tiles: every accepted way\'s tokens first, a joined word one tile, no look-alike already on the board', async () => {
  const v = await view();
  assert.deepEqual(tiles(find(v, 'p1-4/main(s=p1-1/main(person=mo:m,state=zibul),you=tu)')),
    ['mo', 'zibul', 'u-tu', 'wo', 'tu', 'ti', 'zibula', 'u-ti', 'lo']);
});

test('tiles: no tile differs from a way\'s token only in how "the" joins; look-alikes take the token\'s place', async () => {
  const v = await view();
  const board = tiles(find(v, 'p2-2/main(place=dar)'));
  assert.deepEqual(board, ['bi', 'l-dār', 'dār', 'dāri', 'l-kum']);
  assert.ok(!board.includes('il-dār'));
});

test('tiles: no form from a later lesson, none withdrawn, none resting on an open question', async () => {
  const v = await view();
  const board = tiles(find(v, 'p1-1/main(person=lo,state=kotar)'));
  assert.ok(board.length > 0);
  for (const later of ['kotārīn', 'ḥamid', 'fafūl', 'ġarib']) assert.ok(!board.includes(later), later);
  const have = tiles(find(v, 'p2-1/main(person=mo,with=gab,thing=dar)'));
  assert.ok(!have.includes('dārha'), 'dar.3f rests on question 2');
  assert.ok(!have.includes('kum'), 'kum fills this slot only through an entry resting on question 2');
});

test('tiles: a token an accepted way uses twice appears twice', async () => {
  const v = await view();
  const board = tiles(find(v, 'p1-3/yes(q=p1-1/main(person=tu,state=zibul),yes=p1-1/main(person=mo:m,state=zibul))'));
  assert.equal(board.filter((t) => t === 'zibul').length, 2);
  assert.deepEqual(board.slice(0, 6), ['tu', 'zibul', 'ṭab', 'mo', 'zibul', 'ṭawa']);
  assert.ok(board.length >= 8 && board.length <= 9);
});

test('tiles: with fewer than two look-alikes there are none, and an unknown sentence has none', async () => {
  const set = mutated((s) => {
    s.model.patterns.push({ id: 'p2-9', lesson: 'lesson-02', name: 'No alone', states: [{ is: 'founder-checked', on: '2026-11-09' }],
      slots: [{ id: 'x', fill: [{ ref: 'naf', lesson: 'lesson-02', shown: null }] }],
      shapes: [{ id: 'main', lesson: 'lesson-02', shown: null, parts: [{ slot: 'x' }, { word: 'kamo' }], en: { say: '{x} too.' } }],
      examples: [], explain: { line: 'x' } });
  });
  const v = await view(set);
  assert.ok(find(v, 'p2-9/main(x=naf)'));
  assert.deepEqual(tiles(find(v, 'p2-9/main(x=naf)')), []);
  assert.ok(tiles(find(v, 'p2-2/main(place=dar)')).length > 0, 'the control: a sentence with look-alikes has tiles');
  assert.deepEqual(tiles({ key: 'p1-1/main(person=lo,state=kotar)' }), []);
});

test('tiles: a corrected spelling reaches every tile at once (R46)', async () => {
  const set = mutated((s) => { const f = word(s.model, 'kotar').forms.f; f.ar = 'kotāre'; });
  const board = tiles(find(await view(set), 'p1-1/main(person=lo,state=kotar)'));
  assert.ok(board.includes('kotāre') && !board.includes('kotāra'));
});

test('wrongMeanings: the same pattern\'s sentences one slot away, in a fixed order, never its own nor a reserved one', async () => {
  const v = await view();
  assert.deepEqual(wrongMeanings(find(v, 'p1-1/main(person=lo,state=kotar)')), [
    { en: 'I am sleepy.', who: 'a man speaking' },
    { en: 'I am sleepy.', who: 'a woman speaking' },
    { en: 'You are sleepy.', who: 'to a man' },
    { en: 'You are sleepy.', who: 'to a woman' },
    { en: 'He is glad.' },
  ]);
});

test('wrongMeanings: two slots away when one slot gives fewer than three', async () => {
  const v = await view();
  const list = wrongMeanings(find(v, 'p2-2/main(place=dar)'));
  assert.deepEqual(list, [{ en: 'At the cup.' }]);
  const yes = wrongMeanings(find(v, 'p1-3/yes(q=p1-1/main(person=tu,state=zibul),yes=p1-1/main(person=mo:m,state=zibul))'));
  assert.ok(yes.length >= 3);
  assert.ok(yes.every((m) => m.en !== 'Are you glad? — Yes, I am glad.' || m.who !== 'to a man; a man speaking'));
  assert.deepEqual(wrongMeanings({ key: 'nothing' }), []);
});

test('wrongMeanings: never the English of a reserved sentence or of a held-back carrier', async () => {
  const v = await view();
  let seen = 0;
  for (const s of v.sentences) {
    seen += wrongMeanings(s).length;
    for (const m of wrongMeanings(s)) assert.ok(m.en !== 'She is sleepy.' && m.en !== 'She is sleepy too.', `${s.key}: ${m.en}`);
  }
  assert.ok(seen > 100, String(seen));
});
