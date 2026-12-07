// An understanding item's stages (exercises spec §8.4; R17): ask, then type and the meanings
// after "I know it", or the guess after "I can't remember", then the result. The typed meaning
// is held here for this item only and is never stored, logged or sent (SR15).
import { shuffle } from './random.js';

const LETTER = /\p{L}/u;
export const TYPED_MAX = 200;

const meaning = (m) => (m.who !== undefined ? { en: m.en, who: m.who } : { en: m.en });

// `wrong` is the engine's wrong meanings for the sentence; the first three are taken, closest
// first (F50), and shuffled once with the right one.
export function openUnderstand(s, wrong, rng) {
  const right = { ...meaning(s), right: true };
  const meanings = shuffle([right, ...wrong.slice(0, 3).map((w) => ({ ...meaning(w), right: false }))], rng);
  return { kind: 'understand', s, meanings, stage: 'ask', path: null, typed: undefined, picked: null, mark: null };
}

export const hasLetter = (text) => typeof text === 'string' && LETTER.test(text);
export const plainMeaning = meaning;
