// A building item's stages (exercises spec §8.3; R11 to R13): say, then the tiles after
// either tap, then the answer. The learner's row is the learner's: shown as tiles, never as an
// answer, and accepted exactly when it equals one of the sentence's ways, token for token, as
// the engine gives them (R46): no joining rule is held here.
import { shuffle } from './random.js';

// Check's result, said three ways at once (R12): in words, by colour and with a face. The
// words are always there, so neither the colour nor the face is the only sign.
export const RESULTS = {
  right: { mark: 'right', words: 'Built right', colour: 'green', face: 'happy' },
  notyet: { mark: 'notyet', words: 'Not quite right', colour: 'red', face: 'sad' },
};

// `board` is the engine's tiles for the sentence, shuffled once as the item opens.
export function openBuild(s, board, rng) {
  return { kind: 'build', s, board: shuffle(board, rng), stage: 'say',
    row: [], result: null, final: false, r: null, m: null, recIndex: -1, rec: null };
}

export const rowTokens = (item) => item.row.map((i) => item.board[i]);

export function isAccepted(item) {
  const row = rowTokens(item);
  return item.s.wayTokens.some((way) => way.length === row.length && way.every((t, i) => t === row[i]));
}

export function tapTile(item, i) {
  if (item.stage !== 'tiles' || item.final || !Number.isInteger(i) || i < 0 || i >= item.board.length || item.row.includes(i)) return;
  item.row.push(i);
}

export function undoTile(item) {
  if (item.stage === 'tiles' && !item.final) item.row.pop();
}

// Checks the row; gives the result, or null when there is nothing to check.
export function checkRow(item) {
  if (item.stage !== 'tiles' || item.final || item.row.length === 0) return null;
  item.result = isAccepted(item) ? 'right' : 'notyet';
  if (item.result === 'right') item.final = true;
  return item.result;
}
