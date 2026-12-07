// Test-only: v1's own code at a commit of the site, taken from git and run as it was, so that
// each entry v1 has saved on a phone is written by v1's code itself, never typed out by hand
// (R30's test; G11). From the switch of 7 December 2026 v1's code is no longer in the tree: it
// is read from git at its last commit, V1_LAST, frozen. Nothing here is served to phones.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seededRng } from './shell-helpers.js';

const root = fileURLToPath(new URL('../', import.meta.url));

// The site's last commit with v1 at its root, the importer published beside it at next/.
export const V1_LAST = 'a6cc858';
const loaded = new Map();

// The shapes v1 has saved, each by the code and lessons of its day.
export const SHAPES = {
  // Before the quiz's missed list: a phrase remembered from its English → Arabic cards, lesson 1 only.
  'before the missed list existed': '52543e9',
  // The missed list and the quiz, lessons 1 and 2: the commit before lesson 3.
  'lessons 1 and 2': '8432c2b^',
  // As v1 was at the switch, lessons 1 to 4.
  'lessons 1 to 4': V1_LAST,
};

// v1's js/ and lessons/ at a commit, unpacked into a folder of their own and imported from there.
export async function v1At(commit) {
  if (loaded.has(commit)) return loaded.get(commit);
  const dir = mkdtempSync(join(tmpdir(), 'arabic-revision-v1-'));
  const tar = execFileSync('git', ['archive', commit, 'js', 'lessons'], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  const base = pathToFileURL(join(dir, 'js/')).href;
  const [store, progress, lessonsJs] = await Promise.all(['store.js', 'progress.js', 'lessons.js'].map((f) => import(base + f)));
  const index = JSON.parse(readFileSync(join(dir, 'lessons/index.json'), 'utf8'));
  const lessons = index.lessons.map((l) => JSON.parse(readFileSync(join(dir, 'lessons', l.file), 'utf8')));
  let sw = null;   // v1's worker, where the commit had one
  try { sw = execFileSync('git', ['show', `${commit}:sw.js`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { sw = null; }
  rmSync(dir, { recursive: true, force: true });   // loaded: the copy is no longer needed
  const out = { store, progress, lessons, flatten: lessonsJs.flatten, sw };
  loaded.set(commit, out);
  return out;
}

// Practice in v1 over some days, as its app records it: the store loaded, each answer marked,
// the state saved after every answer. About a quarter of the phrases go unasked each day; of
// the rest, about one in four is wrong. Ends with the iPhone note dismissed if asked.
export async function practiseInV1(commit, storage, { days, seed = 5, dismissNote = false }) {
  const v1 = await v1At(commit);
  const rng = seededRng(seed);
  const ids = v1.flatten(v1.lessons).phrases.map((p) => p.id);
  for (const today of days) {
    const store = v1.store.createStore(storage);
    const state = store.load();
    for (const phraseId of ids) {
      const r = rng();
      if (r < 0.25) continue;
      const right = r < 0.8;
      if (v1.progress.recordQuizAnswer) v1.progress.recordQuizAnswer(state, { phraseId, right, today });
      else v1.progress.recordMark(state, { phraseId, dir: 'en-ar', right, today });
      store.save(state);
    }
  }
  if (dismissNote) {
    const store = v1.store.createStore(storage);
    const state = store.load();
    state.prefs.installNoteDismissed = true;
    store.save(state);
  }
  return v1;
}
