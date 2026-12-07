// Test-only: the first version as built at the site's dec497d, taken from git and run as it
// was, so that what a phone already holds in format 1 is written by that code itself, never
// typed out by hand (exercises spec §15.2, step 1; §10, R22). Nothing here is served to phones.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { madeUp, fakeFetch, served } from './helpers.js';
import { memoryStorage, seededRng } from './shell-helpers.js';

export const BUILT = 'dec497d';
const root = fileURLToPath(new URL('../../', import.meta.url));

let loaded = null;

// dec497d's next/js/, unpacked into a folder of its own and imported from there.
export async function atBuilt() {
  if (loaded) return loaded;
  const dir = mkdtempSync(join(tmpdir(), 'arabic-revision-next-dec497d-'));
  const tar = execFileSync('git', ['archive', BUILT, 'next/js'], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  const base = pathToFileURL(join(dir, 'next/js/')).href;
  const [app, store, content] = await Promise.all(['app.js', 'store.js', 'content.js'].map((f) => import(base + f)));
  rmSync(dir, { recursive: true, force: true });   // loaded: the copy is no longer needed
  loaded = { createApp: app.createApp, createStore: store.createStore, content, PROGRESS: store.PROGRESS, ANSWERS: store.ANSWERS };
  return loaded;
}

// The app as built at dec497d, over the made-up lessons through its own engine.
export async function builtApp(storage, { day = '2026-11-30', seed = 11 } = {}) {
  const old = await atBuilt();
  const i2 = old.content.select(await old.content.loadContent(fakeFetch(served(madeUp())), 'lessons/'), { gate: 'founder' });
  const [y, m, d] = day.split('-').map(Number);
  const app = old.createApp({ i2, tiles: old.content.tiles, wrongMeanings: old.content.wrongMeanings, store: old.createStore(storage),
    now: () => new Date(y, m - 1, d, 9, 0), rng: seededRng(seed), standalone: true, tapDelayMs: 0 });
  return { app, i2, old };
}

// Builds the row of the item on the screen from its board: the first accepted way, or a wrong one.
function buildRow(app, i2, right) {
  const v = app.view();
  const s = i2.sentences.find((x) => x.key === v.key);
  const board = v.tiles.map((t) => t.text);
  const used = new Set();
  const way = right ? s.wayTokens[0] : [...s.wayTokens[0]].reverse();
  for (const t of way) {
    const i = board.findIndex((b, j) => b === t && !used.has(j));
    if (i === -1) continue;
    used.add(i);
    app.tile(i);
  }
  app.check();
}

// Works one item of the dec497d app, in the way named for its kind.
function workBuilt(app, i2, how) {
  const v = app.view();
  if (v.screen === 'question') {
    app.choose(how === 'right' ? v.question.answer : (v.question.answer + 1) % v.question.options.length);
    app.next();
  } else if (v.screen === 'build') {
    if (how === 'cantRemember') {
      app.cantRemember();
      if (app.view().stage === 'tiles') { buildRow(app, i2, false); app.showAnswer(); }
      app.next();
      return;
    }
    app.said();
    if (app.view().stage === 'tiles') { buildRow(app, i2, how === 'right'); app.showAnswer(); }
    app.mark(how);
  } else if (v.screen === 'understand') {
    const rightOnes = new Set(i2.sentences.filter((s) => s.ar === v.ar).map((s) => `${s.en}|${s.who ?? ''}`));
    if (how === 'cantRemember') app.cantRemember();
    else { app.know(); app.showMeanings('a guess'); }
    const i = app.view().meanings.findIndex((m) => rightOnes.has(`${m.en}|${m.who ?? ''}`) === (how !== 'notyet'));
    app.pick(i === -1 ? 0 : i);
    app.next();
  }
}

const ways = ['right', 'notyet', 'differently', 'cantRemember'];

// Runs rounds of every kind the first version had, at dec497d, into the storage given: card
// rounds both ways, building in a section with each mark, a section's quiz, mixed practice
// on one lesson, the said-differently list, and the iPhone note dismissed. Gives the storage.
export async function writeFormat1(storage = memoryStorage()) {
  const { app, i2 } = await builtApp(storage);
  const first = i2.lessons[0].id;
  const play = (n) => { for (let i = 0; i < 40 && ['question', 'build', 'understand'].includes(app.view().screen); i++) workBuilt(app, i2, ways[(i + n) % ways.length]); };
  app.openSection(first);
  app.startCards('en-ar'); play(0);
  app.openSection(first);
  app.startCards('ar-en'); play(1);
  app.openSection(first);
  app.startBuild(); play(0);
  app.openSection(first);
  app.startQuiz(); play(1);
  app.goHome();
  app.openMixed();
  app.setMixed(first, true);
  app.startMixed(); play(2);
  app.goHome();
  app.dismissInstallNote();
  return storage;
}
