// Drawing a round (exercises spec §8.2, §8.7). The figures are starting figures, set again
// after the first version's check (Q20).
import { shuffle } from './random.js';

const quiz = (questions, build, understand) => ({ questions, build, understand, total: questions + build + understand });

// The quiz's figures are the founder's, of 6 December 2026 (R50; §8.2). If understanding is
// cut (plan §3), its share goes to v1's questions: 7 and 3, 14 and 6, 27 and 13.
export const FIGURES = {
  builder: 5,
  quiz: { short: quiz(5, 3, 2), medium: quiz(11, 6, 3), long: quiz(22, 13, 5) },
};
export const LENGTHS = ['short', 'medium', 'long'];

// The place in the answers entry where each identity was last answered (R15).
export function lastShown(answers) {
  const last = new Map();
  for (const { i, rec } of answers) last.set(rec.k, i);
  return last;
}

// Up to n sentences of the pool, not already in the round and about no phrase the round asks
// about already: first those not shown before (no record, not a lesson's phrase), at random;
// then those shown before, a lesson's phrases among them, least recently shown first, a
// phrase never answered counting as least recent. `usable` is asked only as needed.
export function drawSentences(pool, n, { last, exclude = new Set(), phrasesAsked = new Set(), usable = () => true, rng }) {
  const open = pool.filter((s) => !exclude.has(s.key) && !(s.phraseId !== undefined && phrasesAsked.has(s.phraseId)));
  const fresh = shuffle(open.filter((s) => !last.has(s.key) && s.phraseId === undefined), rng);
  const before = shuffle(open.filter((s) => last.has(s.key) || s.phraseId !== undefined), rng)
    .sort((a, b) => (last.get(a.key) ?? -1) - (last.get(b.key) ?? -1));
  const out = [];
  for (const s of [...fresh, ...before]) {
    if (out.length === n) break;
    if (usable(s)) out.push(s);
  }
  return out;
}
