// The lesson checks C1 to C19, and R14's (content-model §8.3, §9). They run on the computer only:
// in `node --test` over the first version's lesson files before every publish, and in the draft
// check (the notes repository's tools/check-draft.mjs) over every draft. Each returns problems
// as { check, problem }; an empty list is a pass. A check that cannot run fails, never passes.
import { checkModel, checkLesson, checkIndex, explainRefs } from '../js/shape.js';
import { expandModel, join } from '../js/sentences.js';
import { gateContext, heldBy } from '../js/gates.js';
import { CAPS } from '../js/schema.js';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join as joinPath } from 'node:path';

// A folder of lesson files: { index, model, lessons, texts }, or null if it holds no index.
export function readFolder(dir) {
  if (!existsSync(joinPath(dir, 'index.json'))) return null;
  const texts = {};
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) texts[f] = readFileSync(joinPath(dir, f), 'utf8');
  const index = JSON.parse(texts['index.json']);
  const lessons = index.lessons.map((l) => JSON.parse(texts[l.file]));
  return { index, model: texts['model.json'] === undefined ? undefined : JSON.parse(texts['model.json']), lessons, texts };
}

// The copy being replaced, from the saved-copy path: { model, lessons }; null for a first publish
// (an empty folder, and nothing of next/lessons/ tracked yet); undefined, so that C4, C10 and C16
// fail, for no path, an empty one, a missing folder, or a folder that holds no lessons.
export function previousFrom(path, trackedFiles) {
  if (typeof path !== 'string' || path === '' || !existsSync(path) || !statSync(path).isDirectory()) return undefined;
  const saved = readFolder(path);
  if (saved !== null) return saved.model === undefined ? undefined : { model: saved.model, lessons: saved.lessons };
  const nothingLive = !trackedFiles.some((f) => f.startsWith('next/lessons/'));
  return readdirSync(path).length === 0 && nothingLive ? null : undefined;
}

// The course's letters, as v1's (test/lesson-rules.js, ALLOWED_AR); a test keeps the two equal,
// since every phrase is published to both copies.
export const COURSE_LETTERS = /^[a-zāēīōūḥṭşḍġšع ?…,-]+$/u;
// A built sentence may also hold the arrow, between a question and its answer.
const BUILT_LETTERS = /^[a-zāēīōūḥṭşḍġšع ?…,→-]+$/u;
const ARABIC_SCRIPT = /[؀-ظغ-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u;
// A link: a scheme, or an address with none, "//host/…" (the security review's F79).
const LINK = /http|:\/\/|\/\/[^\s/]/i;
const SPECIAL = /[āēīōūḥṭşḍġšع]/u;
const DECK = /\.(pptx?|key|odp)$/i;
const PICTURE = /\.(png|jpe?g|gif|webp|heic|heif|bmp|tiff?|svg|avif)$/i;
const ICONS_OR_FONTS = /(^|\/)(icons|fonts)\//;

// v1's copy of a lesson set: the first version's phrases without the fields v1 does not hold.
export function v1Copy(set) {
  return {
    index: structuredClone(set.index),
    lessons: set.lessons.map((l) => {
      const c = structuredClone(l);
      for (const s of c.sets) for (const f of s.forms) { delete f.source; delete f.made; delete f.notMade; }
      return c;
    }),
  };
}

function* strings(value, path) {
  if (typeof value === 'string') yield [path, value];
  else if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* strings(v, `${path}[${i}]`);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* strings(v, `${path}.${k}`);
}

// The words of an Arabic text for matching, its marks aside but "…", which stands for a name.
export const matchTokens = (ar) => ar.replace(/[,?→]/gu, ' ').split(/\s+/u).filter(Boolean);
const runAt = (hay, needle, i) => needle.every((t, j) => hay[i + j] === t);
const holdsRun = (hay, needle) => needle.length > 0 && hay.length >= needle.length
  && Array.from({ length: hay.length - needle.length + 1 }, (_, i) => i).some((i) => runAt(hay, needle, i));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Every way of a sentence, the alternatives not withdrawn, whatever the setting.
export function allWays(s, vowels) {
  const options = s.units.map((u) => (u.punct !== undefined ? [u] : [u, ...u.alts.filter((a) => a.withdrawn === undefined)]));
  const out = [];
  const pick = (i, chosen) => {
    if (i === options.length) { out.push(join(chosen, vowels)); return; }
    for (const o of options[i]) { chosen.push(o); pick(i + 1, chosen); chosen.pop(); }
  };
  pick(0, []);
  return out;
}

// Expands a model as the phone would, or returns null if its frame fails.
export function expanded(model) {
  const lenient = checkModel(model, { strict: false });
  if (!lenient.ok) return null;
  return { lenient, ...expandModel(model, lenient) };
}

const phrasesOf = (lessons) => lessons.flatMap((l) => (Array.isArray(l?.sets) ? l.sets : [])
  .flatMap((set) => (Array.isArray(set?.forms) ? set.forms : []).map((f) => ({ ...f, lessonId: l.id, setId: set.id, reply: set.reply, note: set.note }))));

function restShown(model, rest) {
  const [pid, kind, a, b] = rest.split(':');
  const p = model.patterns.find((x) => x.id === pid);
  if (!p) return null;
  if (kind === 's') return p.shapes.find((s) => s.id === a)?.shown ?? null;
  return p.slots.find((s) => s.id === a)?.fill[Number(b)]?.shown ?? null;
}

const stateNow = (p) => (Array.isArray(p?.states) && p.states.length ? p.states[p.states.length - 1].is : undefined);

export function runChecks({ model, lessons, index, v1, previous, texts = {}, trackedFiles = [], builderPhrases }) {
  const out = [];
  const add = (check, problem) => out.push({ check, problem });
  const guarded = (check, fn) => {
    try { fn(); } catch (err) { add(check, `${check} could not run: ${err.message}`); }
  };

  // C1 — the model's shape, strictly; the lessons and the index.
  const strict = checkModel(model, { strict: true });
  for (const p of strict.problems) add('C1', p);
  for (const l of lessons) for (const p of checkLesson(l, { strict: true })) add('C1', p);
  const idx = checkIndex(index);
  for (const p of idx.problems) add('C1', p);
  const listed = new Set(idx.files.map((f) => f.id));
  for (const f of idx.files) if (f.file !== `${f.id}.json` || !lessons.some((l) => l.id === f.id)) add('C1', `The index names ${f.id} (${f.file}), which is not a lesson file here.`);
  for (const l of lessons) if (!listed.has(l.id)) add('C1', `${l.id} is not in the index.`);

  const ex = expanded(model);
  if (ex === null) { add('C1', 'The model\'s frame fails, so no sentence can be checked.'); return out; }
  for (const p of ex.problems) add(/more than|would pass/.test(p) ? 'C11' : 'C1', p);
  const sentences = [...ex.byPattern.values()].flat();
  // What the model makes with nothing withdrawn: a withdrawal takes a sentence out of practice,
  // never out of the record, so the reserve, the met list, a card's made and a slide's example
  // may still name it (content-model §6.3, F35).
  const unwithdrawn = structuredClone(model);
  for (const p of unwithdrawn.patterns ?? []) {
    for (const sl of p.slots ?? []) for (const e of sl.fill ?? []) delete e.withdrawn;
    for (const sh of p.shapes ?? []) { delete sh.withdrawn; for (const part of sh.parts ?? []) for (const a of part.alt ?? []) delete a.withdrawn; }
  }
  const everEx = expanded(unwithdrawn) ?? ex;
  const ever = [...everEx.byPattern.values()].flat();
  const everKeys = new Set(ever.map((s) => s.key));
  const everWays = new Map(ever.map((s) => [s.key, allWays(s, model.vowels)]));
  const keys = new Set(sentences.map((s) => s.key));
  const ways = new Map(sentences.map((s) => [s.key, allWays(s, model.vowels)]));
  const phrases = phrasesOf(lessons);
  const phraseById = new Map(phrases.map((p) => [p.id, p]));
  const words = new Map((Array.isArray(model.words) ? model.words : []).map((w) => [w.id, w]));
  const register = new Set((model.questions ?? []).map((q) => q.n));
  const patterns = Array.isArray(model.patterns) ? model.patterns : [];

  guarded('C2', () => {
    const arabicOk = (text, letters) => letters.test(text) && text === text.normalize('NFC') && !ARABIC_SCRIPT.test(text);
    for (const p of phrases) {
      if (typeof p.ar !== 'string' || !arabicOk(p.ar, COURSE_LETTERS)) add('C2', `Card ${p.id}: "${p.ar}" uses letters outside the course's, or is not in NFC.`);
    }
    for (const w of words.values()) for (const [key, f] of Object.entries(w.forms ?? {})) {
      for (const text of [f?.ar, f?.afterVowel].filter((t) => t !== undefined)) if (typeof text !== 'string' || !arabicOk(text, COURSE_LETTERS)) add('C2', `Word ${w.id}.${key}: "${text}" uses letters outside the course's, or is not in NFC.`);
    }
    for (const s of sentences) for (const w of ways.get(s.key)) if (!arabicOk(w.ar, BUILT_LETTERS)) add('C2', `Sentence ${s.key}: "${w.ar}" uses letters outside the course's, or is not in NFC.`);
    for (const [path, text] of [...strings(model, 'model'), ...strings(lessons, 'lessons')]) if (LINK.test(text)) add('C2', `${path} holds a link.`);
  });

  guarded('C3', () => {
    const seen = (list, kind) => {
      const set = new Set();
      for (const id of list) { if (set.has(id)) add('C3', `The ${kind} id "${id}" is used twice.`); set.add(id); }
    };
    seen(phrases.map((p) => p.id), 'phrase');
    seen(lessons.flatMap((l) => (l.sets ?? []).map((s) => s.id)), 'set');
    seen(patterns.map((p) => p.id), 'pattern');
    seen([...(model.words ?? [])].map((w) => w.id), 'word');
    const setIds = new Set(lessons.flatMap((l) => (l.sets ?? []).map((s) => s.id)));
    for (const l of lessons) for (const s of l.sets ?? []) if (s.reply !== undefined && !setIds.has(s.reply)) add('C3', `Set ${s.id} replies to "${s.reply}", which is not a set.`);
    for (const p of patterns) {
      for (const e of p.examples ?? []) if (!phraseById.has(e.phrase)) add('C3', `Pattern ${p.id}: its example "${e.phrase}" is not a phrase.`);
      if (p.explain?.apart && !phraseById.has(p.explain.apart.phrase)) add('C3', `Pattern ${p.id}: its taken-apart phrase "${p.explain.apart.phrase}" is not a phrase.`);
      for (const sl of p.slots ?? []) {
        const entries = new Set();
        for (const [i, e] of (sl.fill ?? []).entries()) {
          if (e.lesson === undefined || !Object.hasOwn(e, 'shown')) add('C3', `Pattern ${p.id}, slot ${sl.id}, entry ${i + 1}: no lesson or no shown.`);
          // The same filler from the same lesson twice: harmless to expansion, which keeps one,
          // but never meant (a later lesson's entry for a word's new form differs in its lesson).
          const k = JSON.stringify([e.ref ?? null, e.as ?? null, e.pattern ?? null, e.where ?? null, e.lesson ?? null]);
          if (entries.has(k)) add('C3', `Pattern ${p.id}, slot ${sl.id}: entry ${i + 1} repeats an earlier entry.`);
          entries.add(k);
        }
      }
      for (const sh of p.shapes ?? []) {
        if (sh.lesson === undefined || !Object.hasOwn(sh, 'shown')) add('C3', `Pattern ${p.id}, shape ${sh.id}: no lesson or no shown.`);
        for (const part of sh.parts ?? []) for (const a of part.alt ?? []) if (a.lesson === undefined || !Object.hasOwn(a, 'shown')) add('C3', `Pattern ${p.id}, shape ${sh.id}: an alternative with no lesson or no shown.`);
      }
    }
    for (const r of model.reserve ?? []) if (!everKeys.has(r.id)) add('C3', `The reserve holds "${r.id}", which no pattern makes.`);
    for (const m of model.met ?? []) if (!everKeys.has(m.id)) add('C3', `The met list holds "${m.id}", which no pattern makes.`);
  });

  guarded('C4', () => {
    if (previous === undefined) { add('C4', 'No copy being replaced was given: give the saved copy\'s path.'); return; }
    if (previous === null) return;
    const pm = previous.model;
    for (const pw of pm.words) {
      const w = words.get(pw.id);
      if (!w) { add('C4', `Word ${pw.id} is gone.`); continue; }
      for (const key of Object.keys(pw.forms)) if (!Object.hasOwn(w.forms, key)) add('C4', `Word ${pw.id}: its form ${key} is gone.`);
    }
    const core = (e) => ({ ref: e.ref, pattern: e.pattern, where: e.where, as: e.as, lesson: e.lesson });
    const withoutAlt = (parts) => parts.map(({ alt, ...rest }) => rest);
    const withdrawal = (was, now, where) => {
      if (was.withdrawn !== undefined && now.withdrawn !== was.withdrawn) add('C4', `${where}: its withdrawn date was taken off or changed.`);
    };
    for (const pp of pm.patterns) {
      const p = patterns.find((x) => x.id === pp.id);
      if (!p) { add('C4', `Pattern ${pp.id} is gone.`); continue; }
      for (const ps of pp.slots) {
        const s = p.slots.find((x) => x.id === ps.id);
        if (!s) { add('C4', `Pattern ${pp.id}: slot ${ps.id} is gone.`); continue; }
        ps.fill.forEach((pe, i) => {
          const e = s.fill[i];
          if (!e || !same(core(pe), core(e))) add('C4', `Pattern ${pp.id}, slot ${ps.id}: entry ${i + 1} was removed or changed rather than withdrawn.`);
          else withdrawal(pe, e, `Pattern ${pp.id}, slot ${ps.id}, entry ${i + 1}`);
        });
      }
      for (const psh of pp.shapes) {
        const sh = p.shapes.find((x) => x.id === psh.id);
        if (!sh) { add('C4', `Pattern ${pp.id}: shape ${psh.id} is gone.`); continue; }
        if (!same(withoutAlt(psh.parts), withoutAlt(sh.parts))) { add('C4', `Pattern ${pp.id}: the live shape ${psh.id} changed its parts.`); continue; }
        withdrawal(psh, sh, `Pattern ${pp.id}, shape ${psh.id}`);
        psh.parts.forEach((part, i) => (part.alt ?? []).forEach((pa, j) => {
          const a = sh.parts[i].alt?.[j];
          if (!a || a.word !== pa.word || a.form !== pa.form || a.lesson !== pa.lesson) add('C4', `Pattern ${pp.id}, shape ${psh.id}: an alternative was removed or changed rather than withdrawn.`);
          else withdrawal(pa, a, `Pattern ${pp.id}, shape ${psh.id}, an alternative`);
        }));
      }
    }
    for (const pp of phrasesOf(previous.lessons)) if (!phraseById.has(pp.id)) add('C4', `Phrase ${pp.id} is gone.`);
  });

  guarded('C5', () => {
    for (const p of phrases) if (p.source === undefined) add('C5', `Card ${p.id} has no source.`);
    if (builderPhrases instanceof Set) {
      for (const p of phrases) if (p.source?.builder === true && !builderPhrases.has(p.id)) add('C5', `Card ${p.id} is the builder's, and on no approved draft's list.`);
    }
  });

  guarded('C6', () => {
    const retired = new Map();
    for (const w of words.values()) for (const list of Object.values(w.was ?? {})) for (const old of list) retired.set(old, w.id);
    if (retired.size === 0) return;
    const pieces = (tokens) => tokens.flatMap((t) => [t, ...t.split('-').filter(Boolean)]);
    for (const p of phrases) for (const t of pieces(matchTokens(p.ar))) if (retired.has(t)) add('C6', `Card ${p.id} holds "${t}", a spelling retired from ${retired.get(t)}.`);
    for (const s of sentences) for (const w of ways.get(s.key)) for (const t of pieces(w.tokens)) if (retired.has(t)) add('C6', `Pattern ${s.pattern} makes "${w.ar}" (${s.key}), holding the retired "${t}".`);
  });

  guarded('C7', () => {
    const byAr = new Map();
    for (const s of sentences) for (const w of ways.get(s.key)) byAr.set(w.ar, [...(byAr.get(w.ar) ?? []), s.key]);
    for (const p of phrases) {
      if (p.made !== undefined) {
        if (!everKeys.has(p.made)) add('C7', `Card ${p.id} says it is ${p.made}, which no pattern makes.`);
        else if (!everWays.get(p.made).some((w) => w.ar === p.ar)) add('C7', `Card ${p.id} says it is ${p.made}, which the engine spells "${everWays.get(p.made)[0].ar}", not "${p.ar}".`);
      }
      if (p.notMade !== undefined && !everKeys.has(p.notMade)) add('C7', `Card ${p.id} says it is not ${p.notMade}, which no pattern makes.`);
      for (const k of new Set(byAr.get(p.ar) ?? [])) if (p.made !== k && p.notMade !== k) add('C7', `Card ${p.id} spells "${p.ar}", as ${k} is spelt, and does not say whether it is that sentence.`);
    }
  });

  guarded('C8', () => {
    for (const p of patterns) {
      const own = everEx.byPattern.get(p.id) ?? [];
      for (const e of p.examples ?? []) {
        const ph = phraseById.get(e.phrase);
        if (!ph) continue;
        const t = matchTokens(ph.ar);
        const ok = own.some((s) => everWays.get(s.key).some((w) => { const st = matchTokens(w.ar); return holdsRun(st, t) || holdsRun(t, st); }));
        if (!ok) add('C8', `Pattern ${p.id}: its example ${e.phrase} ("${ph.ar}", slide ${e.slide}) is not a sentence it makes, nor part of one, nor holds one.`);
      }
    }
  });

  guarded('C9', () => {
    if (!v1 || !Array.isArray(v1.lessons)) { add('C9', 'v1\'s copy was not given.'); return; }
    const fields = (p) => JSON.stringify([p.lessonId, p.setId, p.ar, p.en, p.hint ?? null, p.reply ?? null, p.note ?? null]);
    const mine = new Map(phrases.map((p) => [p.id, fields(p)]));
    const theirs = new Map(phrasesOf(v1.lessons).map((p) => [p.id, fields(p)]));
    for (const [id, f] of mine) if (!theirs.has(id)) add('C9', `Card ${id} is in the first version's copy and not v1's.`); else if (theirs.get(id) !== f) add('C9', `Card ${id} differs between v1's copy and the first version's.`);
    for (const id of theirs.keys()) if (!mine.has(id)) add('C9', `Card ${id} is in v1's copy and not the first version's.`);
  });

  guarded('C10', () => {
    if (previous === undefined) { add('C10', 'No copy being replaced was given: give the saved copy\'s path.'); return; }
    if (previous === null) return;
    const was = previous.model.reserve;
    was.forEach((r, i) => { if (!same(r, model.reserve[i])) add('C10', `Reserve entry ${i + 1} (${r.id}) was changed or removed.`); });
    if (previous.model.reserveReturned !== null && model.reserveReturned !== previous.model.reserveReturned) add('C10', 'The date the reserve returned was changed once set.');
    if (model.reserveReturned !== null && model.reserve.length > was.length) add('C10', 'A reserve entry was added after the reserve returned to practice.');
  });

  guarded('C11', () => {
    for (const [name, text] of Object.entries(texts)) {
      const cap = name === 'model.json' ? CAPS.modelBytes : CAPS.lessonBytes;
      if (new TextEncoder().encode(text).length > cap) add('C11', `${name} is over its size cap.`);
    }
    for (const p of strict.problems) if (/deeper than/.test(p)) add('C11', p);
  });

  guarded('C12', () => {
    const NEXT = new Map([['drafted', 'founder-checked'], ['founder-checked', 'teacher-seen']]);
    for (const p of patterns) {
      const st = p.states ?? [];
      if (st.length === 0 || st[0].is !== 'drafted') add('C12', `Pattern ${p.id}: its first state is not drafted.`);
      for (let i = 1; i < st.length; i += 1) {
        if (st[i].on < st[i - 1].on) add('C12', `Pattern ${p.id}: its states' dates are out of order.`);
        const ok = st[i - 1].is !== 'withdrawn' && (st[i].is === 'withdrawn' || NEXT.get(st[i - 1].is) === st[i].is);
        if (!ok) add('C12', `Pattern ${p.id}: the move ${st[i - 1].is} → ${st[i].is} is not allowed.`);
      }
      if (stateNow(p) === 'teacher-seen') {
        for (const sl of p.slots ?? []) for (const [i, e] of (sl.fill ?? []).entries()) {
          if (e.lesson === p.lesson && e.shown === null) add('C12', `Pattern ${p.id} is teacher-seen, but slot ${sl.id}'s entry ${i + 1}, of its own lesson, is undated.`);
        }
      }
    }
  });

  guarded('C13', () => {
    const check = (open, where) => { for (const n of open ?? []) if (!register.has(n)) add('C13', `${where} rests on question ${n}, which the register does not hold.`); };
    for (const w of words.values()) { check(w.open, `Word ${w.id}`); for (const [k, f] of Object.entries(w.forms ?? {})) check(f?.open, `Word ${w.id}.${k}`); }
    for (const p of patterns) {
      for (const sl of p.slots ?? []) for (const e of sl.fill ?? []) check(e.open, `Pattern ${p.id}, slot ${sl.id}`);
      for (const sh of p.shapes ?? []) { check(sh.open, `Pattern ${p.id}, shape ${sh.id}`); for (const part of sh.parts ?? []) for (const a of part.alt ?? []) check(a.open, `Pattern ${p.id}, shape ${sh.id}, an alternative`); }
    }
  });

  guarded('C14', () => {
    for (const p of patterns) {
      const apart = p.explain?.apart;
      if (!apart) continue;
      const ph = phraseById.get(apart.phrase);
      const units = [];
      let ok = true;
      for (const piece of apart.pieces ?? []) {
        const [wid, key] = String(piece.ref).split('.');
        const f = words.get(wid)?.forms?.[key];
        if (!f || !Object.hasOwn(words.get(wid).forms, key)) { add('C14', `Pattern ${p.id}: the piece ${piece.ref} is not a form the model holds.`); ok = false; continue; }
        units.push(f.afterVowel !== undefined ? { ar: f.ar, afterVowel: f.afterVowel } : { ar: f.ar });
      }
      if (!ok || !ph) continue;
      const joined = join(units, model.vowels).tokens;
      const plain = ph.ar.replace(/[,?…→]/gu, ' ').split(/\s+/u).filter(Boolean);
      if (!same(joined, plain)) add('C14', `Pattern ${p.id}: the pieces of ${apart.phrase} join to "${joined.join(' ')}", not "${plain.join(' ')}".`);
    }
  });

  guarded('C15', () => {
    for (const f of trackedFiles) {
      if (DECK.test(f)) add('C15', `${f} is a deck, tracked.`);
      else if (PICTURE.test(f) && !ICONS_OR_FONTS.test(f)) add('C15', `${f} is a picture outside the icons and fonts, tracked.`);
    }
  });

  guarded('C16', () => {
    if (previous === undefined) { add('C16', 'No copy being replaced was given: give the saved copy\'s path.'); return; }
    if (previous === null) return;
    const before = expanded(previous.model);
    const ctxBefore = before ? gateContext(previous.model, previous.lessons, 'class') : null;
    const passedBefore = new Set(before ? [...before.byPattern.values()].flat().filter((s) => heldBy(s, ctxBefore) === null).map((s) => s.key) : []);
    const ctx = gateContext(model, lessons, 'class');
    const prevPattern = new Map(previous.model.patterns.map((p) => [p.id, p]));
    for (const s of sentences) {
      if (heldBy(s, ctx) !== null || passedBefore.has(s.key)) continue;
      const dateSet = s.rests.some((r) => restShown(previous.model, r) === null && restShown(model, r) !== null);
      const seenNow = s.patterns.some((pid) => stateNow(prevPattern.get(pid)) !== 'teacher-seen');
      const closedNow = [...s.opens].some((n) => (ctxBefore === null || ctxBefore.register.get(n) !== false) && ctx.register.get(n) === false);
      const freedNow = ctxBefore !== null && [s.key, ...s.carries].some((k) => ctxBefore.reserve.has(k) && !ctx.reserve.has(k));
      if (!dateSet && !seenNow && !closedNow && !freedNow) add('C16', `${s.key} ("${s.ar}") is newly open to the class, and this publish sets no date or teacher-seen state it rests on.`);
    }
  });

  guarded('C17', () => {
    const seen = new Map();
    for (const s of sentences) for (const ar of new Set(ways.get(s.key).map((w) => w.ar))) {
      const k = `${ar}\u0000${s.en}\u0000${s.who.join('; ')}`;
      if (seen.has(k) && seen.get(k) !== s.key) add('C17', `${seen.get(k)} and ${s.key} are both "${ar}", "${s.en}".`);
      else seen.set(k, s.key);
    }
  });

  guarded('C18', () => {
    const tokens = new Map(sentences.map((s) => [s.key, matchTokens(s.ar)]));
    const byFirst = new Map();
    for (const s of sentences) { const t = tokens.get(s.key); byFirst.set(t[0], [...(byFirst.get(t[0]) ?? []), s]); }
    for (const s of sentences) {
      const hay = tokens.get(s.key);
      const found = new Set();
      hay.forEach((tok, i) => {
        for (const t of byFirst.get(tok) ?? []) {
          if (t.pattern === s.pattern || found.has(t.key) || s.carries.includes(t.key)) continue;
          if (runAt(hay, tokens.get(t.key), i) && tokens.get(t.key).length <= hay.length - i) { found.add(t.key); add('C18', `${s.key} ("${s.ar}") holds ${t.key} ("${t.ar}") whole and does not carry it.`); }
        }
      });
    }
  });

  guarded('C19', () => {
    for (const p of patterns) {
      const texts2 = [p.explain?.line, p.explain?.more, ...(p.explain?.slips ?? [])].filter((t) => typeof t === 'string');
      for (const text of texts2) {
        const refs = explainRefs(text);
        if (refs === null) { add('C19', `Pattern ${p.id}: an explanation holds a reference written wrong.`); continue; }
        if (SPECIAL.test(text.replace(/\{[^{}]*\}/gu, ''))) add('C19', `Pattern ${p.id}: "${text}" holds Arabic typed in, not referenced.`);
        for (const r of refs) {
          if (r.phrase !== undefined && !phraseById.has(r.phrase)) add('C19', `Pattern ${p.id}: ${r.text} names no phrase.`);
          if (r.word !== undefined && !(words.has(r.word) && Object.hasOwn(words.get(r.word).forms, r.key))) add('C19', `Pattern ${p.id}: ${r.text} names no form the model holds.`);
        }
      }
    }
  });

  guarded('R14', () => {
    const seen = new Map();
    for (const s of sentences) {
      const k = `${s.en}\u0000${s.who.join('; ')}`;
      const mine = new Set(ways.get(s.key).map((w) => w.ar));
      const other = seen.get(k);
      if (other && !other.ways.some((ar) => mine.has(ar))) add('R14', `${other.key} and ${s.key} share the English "${s.en}"${s.who.length ? ` (${s.who.join('; ')})` : ''} with different Arabic.`);
      else if (!other) seen.set(k, { key: s.key, ways: [...mine] });
    }
  });

  return out;
}
