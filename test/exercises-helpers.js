// Test-only helpers for the exercises and the shell: the engine's I2 over the made-up lessons
// or the real ones, and an app over it. Nothing here is served to phones.
import { readFileSync } from 'node:fs';
import { loadContent, select, tiles, wrongMeanings } from '../js/content.js';
import { createApp } from '../js/app.js';
import { createStore } from '../js/store.js';
import { madeUp, fakeFetch, served } from './helpers.js';
import { memoryStorage, seededRng } from './shell-helpers.js';

const folder = new URL('../', import.meta.url);

export async function madeUpI2(gate = 'founder') {
  return select(await loadContent(fakeFetch(served(madeUp())), 'lessons/'), { gate });
}

// The real lessons as published in next/lessons/, read from disk.
export async function realI2(gate = 'founder') {
  const fetchFn = async (url) => {
    const text = readFileSync(new URL(url, folder), 'utf8');
    return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
  };
  return select(await loadContent(fetchFn, 'lessons/'), { gate });
}

// An app over an I2 result. tapDelayMs is 0 because this clock never moves, unless `now` is given.
// `open` taps a choice on the home, "all" or a lesson's id, so the app shows that choice's screen.
export function makeApp(i2, { storage = memoryStorage(), day = '2026-11-28', seed = 7, now, standalone, noBuilt = false, open } = {}) {
  const [y, m, d] = day.split('-').map(Number);
  const app = createApp({ i2, tiles, wrongMeanings, store: createStore(storage), noBuilt,
    now: now ?? (() => new Date(y, m - 1, d, 9, 0)), rng: seededRng(seed), standalone, tapDelayMs: now ? 400 : 0 });
  app.testI2 = i2;   // for work() below, which must find the right meaning without the view saying it
  if (open !== undefined) app.openChoice(open);
  return app;
}

// Every string anywhere in a view, walked deep.
export function strings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

// Taps the tiles of a way into the row, from the board on the screen; false if a token has no tile.
export function tapWay(app, way) {
  const used = new Set();
  for (const token of way) {
    const i = app.view().tiles.findIndex((t, j) => t.text === token && !used.has(j) && !t.spent);
    if (i === -1) return false;
    used.add(i); app.tile(i);
  }
  return true;
}

// Works one item of whatever kind is on the screen, right or not, and moves on. A building item
// is taken by "Yes", built right or wrong from its first accepted way, checked, and its answer shown.
export function work(app, right = true) {
  const v = app.view();
  if (v.screen === 'question') {
    const q = v.question;
    app.choose(right ? q.answer : (q.answer + 1) % q.options.length);
    app.next();
  } else if (v.screen === 'build') {
    const s = app.testI2.sentences.find((x) => x.key === v.key);
    if (v.stage !== 'say') { app.showAnswer(); app.next(); return; }   // an item already begun: finish it
    app.yes();
    const way = right ? s.wayTokens[0] : [...s.wayTokens[0]].reverse();
    tapWay(app, way);
    if (!right && way.join(' ') === s.wayTokens[0].join(' ')) app.undo();   // a one-word way reversed is still right
    app.check();
    app.showAnswer();
    app.next();
  } else if (v.screen === 'understand') {
    app.know();
    if (app.view().stage === 'type') app.showMeanings('a guess');
    const meanings = app.view().meanings;
    const rightOnes = new Set(app.testI2.sentences.filter((s) => s.ar === v.ar).map((s) => `${s.en}|${s.who ?? ''}`));
    const i = meanings.findIndex((m) => rightOnes.has(`${m.en}|${m.who ?? ''}`) === right);
    app.pick(i === -1 ? 'none' : i);
    app.next();
  }
}

export function playAll(app, right = true) {
  for (let i = 0; i < 60 && ['question', 'build', 'understand'].includes(app.view().screen); i++) work(app, right);
}
