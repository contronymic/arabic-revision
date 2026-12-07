// Tiles and wrong meanings (content-model §7.3, §7.4), for sentences that have passed the gates.

import { join } from './sentences.js';
import { waysFor, isOpen } from './gates.js';

const BOARD = 9;
const pairKey = (word, key) => `${word}\u0000${key}`;
export const whoText = (s) => s.who.join('; ');

// The board for a sentence: every token of every accepted way, then look-alikes round by
// round to nine (or two past the ways' own tokens), or nothing if fewer than two look-alikes.
export function tilesFor(s, env) {
  const ways = waysFor(s, env.ctx);
  const board = [];
  const counts = new Map();
  for (const way of ways) {
    const inWay = new Map();
    for (const t of way.tokens) {
      const k = (inWay.get(t) ?? 0) + 1;
      inWay.set(t, k);
      if ((counts.get(t) ?? 0) < k) { board.push(t); counts.set(t, k); }
    }
  }
  const used = new Set(ways.flatMap((w) => w.units.filter((u) => u.word !== undefined).map((u) => pairKey(u.word, u.key))));
  const target = Math.max(BOARD, board.length + 2);
  const main = ways[0];
  const gens = main.groups.map((group, gi) => lookalikes(s, main, group, gi, env, used));
  const onBoard = new Set(board);
  let added = 0;
  let live = true;
  while (board.length < target && live) {
    live = false;
    for (const gen of gens) {
      if (board.length >= target) break;
      let next = gen.next();
      while (!next.done && onBoard.has(next.value)) next = gen.next();
      if (!next.done) { board.push(next.value); onBoard.add(next.value); added += 1; live = true; }
    }
  }
  return added >= 2 ? board : [];
}

const usable = (word, key, lesson, ctx) => Boolean(word) && Object.hasOwn(word.forms, key)
  && word.lesson <= lesson && word.forms[key].lesson <= lesson
  && !(word.open ?? []).some((n) => isOpen(ctx, n)) && !(word.forms[key].open ?? []).some((n) => isOpen(ctx, n));

// A token's look-alikes, in order: for each of its words, last first, the word's other forms in
// the model's order, then the other words of its slot in the form the token takes. Each is
// spelt in the token's place, as the joining rules leave it.
function* lookalikes(s, main, group, gi, env, used) {
  for (const ui of [...group].reverse()) {
    const unit = main.units[ui];
    const word = env.words.get(unit.word);
    const spell = (w, key) => {
      const form = w.forms[key];
      const units = main.units.slice();
      units[ui] = form.afterVowel !== undefined ? { ar: form.ar, afterVowel: form.afterVowel } : { ar: form.ar };
      const joined = join(units, env.ctx.vowels);
      return joined.tokens.length === main.tokens.length ? joined.tokens[gi] : null;
    };
    const offer = function* (w, key) {
      if (used.has(pairKey(w.id, key))) return;
      const t = spell(w, key);
      if (t !== null) yield t;
    };
    for (const key of Object.keys(word.forms)) {
      if (key !== unit.key && usable(word, key, s.lesson, env.ctx)) yield* offer(word, key);
    }
    if (!unit.from) continue;
    const slot = env.patterns.get(unit.from.pattern).slots.find((x) => x.id === unit.from.slot);
    const seen = new Set([pairKey(word.id, unit.key)]);
    for (const entry of slot.fill) {
      if (entry.ref === undefined || entry.withdrawn !== undefined || entry.lesson > s.lesson) continue;
      if ((entry.open ?? []).some((n) => isOpen(env.ctx, n))) continue;
      const [wid, fixedKey] = entry.ref.split('.');
      const key = fixedKey ?? unit.key;
      if (seen.has(pairKey(wid, key))) continue;
      const w = env.words.get(wid);
      if (!usable(w, key, s.lesson, env.ctx)) continue;
      seen.add(pairKey(wid, key));
      yield* offer(w, key);
    }
  }
}

// Wrong meanings: the English of the same pattern's sentences, of the same shape, that pass the
// same gates and are no later than this one, one slot away; then two, if there are fewer than
// three. Never its own English, nor the English of a sentence held back as reserved or carrying one.
export function wrongMeaningsFor(s, env) {
  const own = `${s.en}\u0000${whoText(s)}`;
  const pool = (env.passing.get(s.pattern) ?? []).filter((x) => x.shape === s.shape && x.key !== s.key && x.lesson <= s.lesson);
  const apart = (x) => [...s.values.keys()].filter((k) => x.values.get(k) !== s.values.get(k)).length;
  const seen = new Set([own]);
  const out = [];
  const take = (n) => {
    for (const x of pool) {
      if (apart(x) !== n) continue;
      const k = `${x.en}\u0000${whoText(x)}`;
      if (seen.has(k) || env.blocked.has(k)) continue;
      seen.add(k);
      out.push(x.who.length ? { en: x.en, who: whoText(x) } : { en: x.en });
    }
  };
  take(1);
  if (out.length < 3) take(2);
  return out;
}
