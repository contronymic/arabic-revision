// The lesson checks and the engine's tests over the real lessons (content-model §8.3, §9).
// Before a publish: SAVED_COPY=<folder holding the live lessons/ files, saved> node --test
// From the switch of 7 December 2026 (CON-69) the lessons are the site's, at lessons/, published
// once: C9, which held v1's copy equal to the first version's, is retired with v1's copy.
// An empty folder stands for a first publish, with nothing live. With no SAVED_COPY, the checks
// that judge against the copy being replaced (C4, C10, C16) fail, never pass (F38).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join as joinPath } from 'node:path';
import { runChecks, previousFrom } from './checks.js';
import { loadContent, select, tiles, wrongMeanings } from '../js/content.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const LABELS = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C10', 'C11', 'C12', 'C13', 'C14', 'C15', 'C16', 'C17', 'C18', 'C19', 'R14'];

// A folder of lesson files: { index, model, lessons, texts }, or null if it holds no index.
function readFolder(dir) {
  if (!existsSync(joinPath(dir, 'index.json'))) return null;
  const texts = {};
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) texts[f] = readFileSync(joinPath(dir, f), 'utf8');
  const index = JSON.parse(texts['index.json']);
  const lessons = index.lessons.map((l) => JSON.parse(texts[l.file]));
  return { index, model: texts['model.json'] === undefined ? undefined : JSON.parse(texts['model.json']), lessons, texts };
}

const live = readFolder(joinPath(root, 'lessons'));

if (live === null) {
  test('no first-version lessons yet, so nothing to check', { skip: 'lessons/ holds no index.json' }, () => {});
} else {
  const v1 = null;   // C9 retired at the switch
  const trackedFiles = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const previous = previousFrom(process.env.SAVED_COPY, trackedFiles);
  const problems = runChecks({ model: live.model, lessons: live.lessons, index: live.index, v1, previous, texts: live.texts, trackedFiles });

  for (const label of LABELS) {
    test(`${label} passes over the first version's lessons`, () => {
      const mine = problems.filter((p) => p.check === label).map((p) => p.problem);
      assert.deepEqual(mine.slice(0, 25), [], `${mine.length} problem(s)`);
    });
  }

  // The engine over the real data, every pattern read as founder-checked, so that what the
  // gates would hold back for its state alone does not hide what these tests look at.
  const asChecked = () => {
    const model = structuredClone(live.model);
    for (const p of model.patterns) if (p.states.at(-1).is === 'drafted') p.states.push({ is: 'founder-checked', on: p.states.at(-1).on });
    return model;
  };
  const files = (model) => {
    const out = { 'lessons/index.json': live.index, 'lessons/model.json': model };
    for (const l of live.index.lessons) out[`lessons/${l.file}`] = JSON.parse(live.texts[l.file]);
    return out;
  };
  const fetchFrom = (served) => async (url) => {
    if (!Object.hasOwn(served, url)) throw new TypeError('Failed to fetch');
    const text = JSON.stringify(served[url]);
    return { ok: true, status: 200, text: async () => text };
  };

  test('R13: every real sentence that carries tiles has a fair board; those with none are named', async (t) => {
    const content = await loadContent(fetchFrom(files(asChecked())), 'lessons/');
    const view = select(content, { gate: 'founder' });
    assert.ok(view.sentences.length > 0);
    const spellings = new Set(live.model.words.flatMap((w) => Object.values(w.forms).flatMap((f) => [f.ar, f.afterVowel].filter(Boolean))));
    const untiled = [];
    for (const s of view.sentences) {
      const board = tiles(s);
      if (board.length === 0) { untiled.push(s.key); continue; }
      const wayCount = Math.max(...s.wayTokens.map((w) => w.length));
      for (const way of s.wayTokens) {
        const left = [...board];
        for (const tok of way) { const i = left.indexOf(tok); assert.ok(i >= 0, `${s.key}: ${tok} missing from ${board}`); left.splice(i, 1); }
      }
      const extras = board.length - new Set(s.wayTokens.flat()).size;
      assert.ok(extras >= 2 || board.length - wayCount >= 2, `${s.key}: fewer than two look-alikes on ${board}`);
      assert.ok(board.length <= Math.max(9, new Set(s.wayTokens.flat()).size + 2 + wayCount), `${s.key}: ${board.length} tiles`);
      for (const tile of board) if (!s.wayTokens.flat().includes(tile)) assert.ok(spellings.has(tile) || /-/.test(tile), `${s.key}: the tile ${tile} is no form the model holds`);
    }
    t.diagnostic(`${view.sentences.length} sentences; ${untiled.length} carry no tiles${untiled.length ? `: ${untiled.slice(0, 20).join(', ')}` : ''}`);
  });

  test('R16, R37: at either setting, every sentence shown is made by a pattern in the right state, none reserved or carrying one', async () => {
    for (const model of [live.model, asChecked()]) {
      const content = await loadContent(fetchFrom(files(model)), 'lessons/');
      const all = new Map([...content.byPattern.values()].flat().map((s) => [s.key, s]));
      const reserve = new Set(model.reserve.map((r) => r.id));
      for (const gate of ['founder', 'class']) {
        const allowed = gate === 'founder' ? ['founder-checked', 'teacher-seen'] : ['teacher-seen'];
        for (const s of select(content, { gate }).sentences) {
          assert.ok(all.has(s.key), s.key);
          for (const pid of s.patterns) assert.ok(allowed.includes(model.patterns.find((p) => p.id === pid).states.at(-1).is), `${gate}: ${s.key}`);
          if (!model.reserveReturned) {
            assert.ok(!reserve.has(s.key) || live.lessons.some((l) => l.sets.some((set) => set.forms.some((f) => f.made === s.key))), s.key);
            for (const k of all.get(s.key).carries) assert.ok(!reserve.has(k), `${s.key} carries ${k}`);
            for (const m of wrongMeanings(s)) assert.ok(![...reserve].some((r) => all.get(r)?.en === m.en && (all.get(r)?.who.join('; ') || undefined) === m.who), `${s.key}: ${m.en}`);
          }
        }
      }
    }
  });
}
