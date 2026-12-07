// Test-only: the build of 6 December, the folder as built at the site's 1af45f7, taken from
// git and run as it was, so that what the founder's phone holds is written by the code that
// wrote it there, never typed out by hand (exercises spec §15.3, step 1; §10, R22; F71): the
// saved format-1 fixture, which the first version's own code wrote at dec497d, carried and
// written by this build's own store, with one lesson's choice kept as this build keeps it and
// an answer of each kind saved. Nothing here is served to phones.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { madeUp, fakeFetch, served } from './helpers.js';
import { memoryStorage, seededRng } from './shell-helpers.js';

export const BUILT = '1af45f7';
// The one lesson whose choice the fixture keeps: not the lesson its mixed-practice choice
// holds, so that a store which takes one for the other is seen.
export const CHOSEN = 'lesson-02';
const root = fileURLToPath(new URL('../../', import.meta.url));

let loaded = null;

// 1af45f7's next/js/, unpacked into a folder of its own and imported from there.
export async function atBuild() {
  if (loaded) return loaded;
  const dir = mkdtempSync(join(tmpdir(), 'arabic-revision-next-1af45f7-'));
  const tar = execFileSync('git', ['archive', BUILT, 'next/js'], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  const base = pathToFileURL(join(dir, 'next/js/')).href;
  const [app, store, content] = await Promise.all(['app.js', 'store.js', 'content.js'].map((f) => import(base + f)));
  rmSync(dir, { recursive: true, force: true });   // loaded: the copy is no longer needed
  loaded = { createApp: app.createApp, createStore: store.createStore, content, PROGRESS: store.PROGRESS, ANSWERS: store.ANSWERS };
  return loaded;
}

// The app as built at 1af45f7, over the made-up lessons through its own engine.
async function buildApp(storage, { day = '2026-12-07', seed = 13 } = {}) {
  const old = await atBuild();
  const i2 = old.content.select(await old.content.loadContent(fakeFetch(served(madeUp())), 'lessons/'), { gate: 'founder' });
  const [y, m, d] = day.split('-').map(Number);
  const app = old.createApp({ i2, tiles: old.content.tiles, wrongMeanings: old.content.wrongMeanings, store: old.createStore(storage),
    now: () => new Date(y, m - 1, d, 9, 0), rng: seededRng(seed), standalone: true, tapDelayMs: 0 });
  return { app, i2 };
}

// Taps a way's tiles into the row of the building item on the screen.
function tapWay(app, way) {
  const used = new Set();
  for (const token of way) {
    const i = app.view().tiles.findIndex((t, j) => t.text === token && !used.has(j) && !t.spent);
    if (i === -1) continue;
    used.add(i);
    app.tile(i);
  }
}

// Works one item of that build's app, the nth of its kind in its own way, so that every case
// of a record is made: "Yes" built right, built wrong and not checked, "No" likewise; "I know
// it" right and wrong, "I can't remember" guessed right and wrong; v1's questions right and wrong.
function workOne(app, i2, n) {
  const v = app.view();
  if (v.screen === 'question') {
    app.choose(n % 2 === 0 ? v.question.answer : (v.question.answer + 1) % v.question.options.length);
    app.next();
  } else if (v.screen === 'build') {
    const s = i2.sentences.find((x) => x.key === v.key);
    if (n % 2 === 0) app.yes(); else app.no();
    const how = (n >> 1) % 3;   // built right, built wrong, not checked
    if (how < 2) { tapWay(app, how === 0 ? s.wayTokens[0] : [...s.wayTokens[0]].reverse()); app.check(); }
    app.showAnswer();
    app.next();
  } else if (v.screen === 'understand') {
    const rightOnes = new Set(i2.sentences.filter((s) => s.ar === v.ar).map((s) => `${s.en}|${s.who ?? ''}`));
    if (n % 2 === 0) { app.know(); app.showMeanings('a guess'); } else app.cantRemember();
    const i = app.view().meanings.findIndex((m) => rightOnes.has(`${m.en}|${m.who ?? ''}`) === ((n >> 1) % 2 === 0));
    app.pick(i === -1 ? 0 : i);
    app.next();
  }
}

function play(app, i2) {
  const count = { question: 0, build: 0, understand: 0 };
  for (let i = 0; i < 60 && Object.hasOwn(count, app.view().screen); i++) workOne(app, i2, count[app.view().screen]++);
}

// The entries as the founder's phone holds them: the saved format-1 fixture put into the
// storage as it is, then the build of 6 December run over it: one lesson chosen on its home,
// a sentence builder round and a long quiz. Gives the storage.
export async function writeAsPhone(storage = memoryStorage()) {
  const format1 = JSON.parse(readFileSync(new URL('./fixtures/format1-dec497d.json', import.meta.url), 'utf8'));
  for (const [name, text] of Object.entries(format1)) storage.setItem(name, text);
  const { app, i2 } = await buildApp(storage);
  app.setChoice(CHOSEN);
  app.startBuilder(); play(app, i2);
  app.goHome();
  app.startQuiz('long'); play(app, i2);
  app.goHome();
  return storage;
}
