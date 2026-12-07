// The content engine's entry (content-model §7; the interfaces I2, I9 and I11): loading the
// first version's lesson files, and what may be shown. The same module runs on the phone and
// in Node. Everything select returns has passed every gate, and is text, numbers, flags,
// lists and Maps only (SR3, SR4).

import { flatten, describeForm, englishAnswer } from './lessons.js';
import { checkIndex, checkLesson, checkModel, explainRefs, isObj } from './shape.js';
import { expandModel } from './sentences.js';
import { gateContext, heldBy, waysFor, patternShown, isOpen } from './gates.js';
import { tilesFor, wrongMeaningsFor, whoText } from './board.js';
import { CAPS } from './schema.js';

export { describeForm, englishAnswer };

class TooBig extends Error {}

const byteLength = (text) => new TextEncoder().encode(text).length;

async function readJson(fetchFn, url, cap) {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (byteLength(text) > cap) throw new TooBig();
  return JSON.parse(text);
}

// Reads index.json, model.json (by its fixed name) and each lesson file the index names
// (only names like lesson-01.json), keeping what it can and listing problems in plain words.
export async function loadContent(fetchFn, base = 'lessons/') {
  const problems = [];
  let files = [];
  try {
    const checked = checkIndex(await readJson(fetchFn, `${base}index.json`, CAPS.lessonBytes));
    files = checked.files;
    problems.push(...checked.problems);
  } catch {
    problems.push('Could not read the list of lessons.');
  }

  let model = null;
  let skipPatterns = new Set();
  let skipWords = new Set();
  try {
    const raw = await readJson(fetchFn, `${base}model.json`, CAPS.modelBytes);
    const checked = checkModel(raw, { strict: false });
    if (checked.ok) {
      model = raw;
      skipPatterns = checked.skipPatterns;
      skipWords = checked.skipWords;
      problems.push(...checked.problems);
    } else problems.push('The patterns could not be used, so no built sentence is shown.', ...checked.problems);
  } catch (err) {
    problems.push(err instanceof TooBig ? `The patterns file is over its size limit, so no built sentence is shown.` : 'Could not read the patterns, so no built sentence is shown.');
  }

  const results = await Promise.all(files.map(async ({ id, file }) => {
    try {
      const lesson = await readJson(fetchFn, base + file, CAPS.lessonBytes);
      if (checkLesson(lesson, { strict: false }).length) return { problem: `${id} is not in the expected shape.` };
      return { lesson };
    } catch (err) {
      return { problem: err instanceof TooBig ? `${id} is over its size limit.` : `Could not load ${id}.` };
    }
  }));
  const lessons = results.filter((r) => r.lesson).map((r) => r.lesson);
  problems.push(...results.filter((r) => r.problem).map((r) => r.problem));

  let byPattern = new Map();
  if (model) {
    const expanded = expandModel(model, { skipPatterns, skipWords });
    byPattern = expanded.byPattern;
    problems.push(...expanded.problems);
  }
  return { lessons, model, skipPatterns, skipWords, byPattern, problems };
}

// Start-up's guard (the security review's F76): the work's own result, or, if anything in the
// load or the selection throws, no lesson and the problem named, so the home still draws with
// its notice. Less, never more (SR6).
export async function orNothing(work) {
  try {
    return await work();
  } catch {
    return { i2: { lessons: [], cards: [], sets: new Map(), patterns: [], sentences: [], problems: ['The lessons could not be loaded.'] }, noBuilt: false };
  }
}

// What lies behind each sentence select gives, for tiles and wrongMeanings: kept here, so
// the sentence itself holds nothing but data.
const behind = new WeakMap();

export function select(content, options = {}) {
  const gate = options?.gate;
  const loaded = content.lessons ?? [];
  const asked = Array.isArray(options?.lessons) ? new Set(options.lessons) : new Set(loaded.map((l) => l.id));
  const chosen = loaded.filter((l) => asked.has(l.id));
  const { phrases, sets } = flatten(chosen);
  const view = {
    lessons: chosen.map((l) => (l.summary !== undefined ? { id: l.id, title: l.title, summary: l.summary } : { id: l.id, title: l.title })),
    cards: phrases,
    sets,
    patterns: [],
    sentences: [],
    problems: [...(content.problems ?? [])],
  };
  const model = content.model;
  if (!model) return view;

  const ctx = gateContext(model, loaded, gate);
  const allPhrases = new Map(flatten(loaded).phrases.map((p) => [p.id, p]));
  const madeBy = new Map();
  for (const l of loaded) for (const set of l.sets) for (const f of set.forms) if (typeof f.made === 'string' && !madeBy.has(f.made)) madeBy.set(f.made, f.id);
  const words = new Map(model.words.filter((w) => isObj(w) && !content.skipWords.has(w.id)).map((w) => [w.id, w]));
  const patterns = new Map(model.patterns.filter((p) => isObj(p) && !content.skipPatterns.has(p.id)).map((p) => [p.id, p]));

  for (const p of patterns.values()) {
    if (!content.byPattern.has(p.id) || !patternShown(ctx, p.id) || !asked.has(p.lesson)) continue;
    const explained = explain(p, words, allPhrases, ctx);
    if (explained === null) view.problems.push(`Pattern "${p.id}": its explanation names a phrase that is not loaded, or a form waiting on a question.`);
    else view.patterns.push(explained);
  }

  const passing = new Map();
  const blocked = new Set();
  for (const [pid, list] of content.byPattern) {
    const ok = [];
    for (const s of list) {
      const why = heldBy(s, ctx);
      if (why === null) ok.push(s);
      else if (why === 'reserved' || why === 'carrier') blocked.add(`${s.en}\u0000${whoText(s)}`);
    }
    passing.set(pid, ok);
  }
  const env = { ctx, words, patterns, passing, blocked };
  for (const list of passing.values()) {
    for (const s of list) {
      if (!asked.has(s.lesson)) continue;
      const ways = waysFor(s, ctx);
      const out = { key: s.key };
      if (madeBy.has(s.key)) out.phraseId = madeBy.get(s.key);
      Object.assign(out, {
        lesson: s.lesson, widens: s.widens, patterns: s.patterns.slice(), ar: ways[0].ar,
        ways: ways.map((w) => w.ar), wayTokens: ways.map((w) => w.tokens), en: s.en,
      });
      if (s.who.length) out.who = whoText(s);
      behind.set(out, { s, env });
      view.sentences.push(out);
    }
  }
  return view;
}

// A pattern's explanation with its Arabic filled in from the data, or null if it names a
// phrase that is not loaded. A taken-apart phrase that is not loaded is left out alone.
function explain(p, words, phrases, ctx) {
  const held = (w, f) => [...(w.open ?? []), ...(f.open ?? [])].some((n) => isOpen(ctx, n));
  const fill = (text) => {
    let out = text;
    for (const r of explainRefs(text)) {
      let ar;
      if (r.phrase !== undefined) { const ph = phrases.get(r.phrase); if (!ph) return null; ar = ph.ar; }
      else { const w = words.get(r.word); const f = w.forms[r.key]; if (held(w, f)) return null; ar = f.ar; }
      out = out.replace(r.text, () => ar);
    }
    return out;
  };
  const line = fill(p.explain.line);
  const more = p.explain.more !== undefined ? fill(p.explain.more) : undefined;
  const slips = (p.explain.slips ?? []).map(fill);
  if (line === null || more === null || slips.includes(null)) return null;
  const out = { id: p.id, lesson: p.lesson, name: p.name, line };
  if (more !== undefined) out.more = more;
  out.slips = slips;
  const apart = p.explain.apart;
  const pieceHeld = (piece) => { const [wid, key] = piece.ref.split('.'); return held(words.get(wid), words.get(wid).forms[key]); };
  if (apart && phrases.has(apart.phrase) && !apart.pieces.some(pieceHeld)) {
    const ph = phrases.get(apart.phrase);
    out.apart = { phraseId: ph.id, ar: ph.ar, en: ph.en,
      pieces: apart.pieces.map((piece) => { const [wid, key] = piece.ref.split('.'); return { ar: words.get(wid).forms[key].ar, en: piece.en }; }) };
  }
  return out;
}

// The board for a sentence select gave (content-model §7.3); the exercises shuffle it.
export function tiles(sentence) {
  const b = behind.get(sentence);
  return b ? tilesFor(b.s, b.env) : [];
}

// Wrong meanings for a sentence select gave, as { en, who? } (content-model §7.4).
export function wrongMeanings(sentence) {
  const b = behind.get(sentence);
  return b ? wrongMeaningsFor(b.s, b.env) : [];
}
