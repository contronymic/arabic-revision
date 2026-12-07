// The first version's saved progress and answers (exercises spec §7), in the browser's
// localStorage under names of its own, read and written by exact name only. Widened from
// v1's js/store.js. Every call is guarded: blocked or damaged storage never stops the app.
//
// What it never does (§5): write a name not its own, clear storage, or walk the stored names;
// write over an entry that did not read whole or names a format it does not know; drop a mark
// that fails its check (it is set aside and written back as it was stored); let a stored key
// become a property path (maps keyed by data have no prototype; a key set aside is held as a
// key and value pair); pass the ceiling on its own entries (SR19); or look into, delete,
// empty or write anew a part it no longer reads (§7.1, §5 item 9).
//
// It reads format 1, as the first version as built at dec497d wrote it, and format 2, and
// writes only format 2: a format-1 entry is carried whole at its first save, its records
// never rewritten, and its card schedules, said-differently list and mixed-practice choice
// held as JSON.parse gave them and written back value for value (§7.1, §7.4). So is the
// choice the build of 6 December kept (the site's 1af45f7): the choice is no longer kept
// (R2), so nothing here reads it or writes one anew, and an entry that held none is given none.
//
// The importer (R30, as ruled on 7 December 2026): once, at start-up, it reads v1's entry by
// its exact name, never writing, deleting or walking it, and merges into this entry each
// phrase's remembered days (the earliest two of the union, as each version records them), the
// quiz's missed list (the union) and the iPhone note's setting (dismissed if either is). It
// reads v1's entry as v1's own store does: days of the form YYYY-MM-DD, repeats dropped, the
// first two kept; an id kept only where it passes this store's check. It leaves a marker in
// this entry, so it never runs again; a v1 entry missing, damaged or not of format 1 changes
// nothing but the marker. Where this entry holds a value set aside for a phrase, that value is
// written back as it was, as every save does. A v1 entry that cannot be read just now, or an
// entry of its own unreadable, changes nothing, and no marker is left.
import { ID, isPlainObject, isId, isDay, isRecord, withFirstCheck } from './answers.js';

export const PROGRESS = 'arabic-revision-next:progress';
export const ANSWERS = 'arabic-revision-next:answers';
const PROBE = 'arabic-revision-next:probe';
export const CEILING = 500000;
// v1's entry, read once by the importer and never written (R30); and the marker it leaves.
export const V1 = 'arabic-revision:v1';
export const MARK = 'fromV1';
const V1_DAY = /^\d{4}-\d{2}-\d{2}$/;

const FORMAT = 2;
const READS = new Set([1, 2]);
// The parts of the progress entry this version reads; every other part is held as it was.
const KNOWN = new Set(['v', 'rightDays', 'quizMissed', 'prefs']);
// The parts of prefs no longer read, held only as a phone already holds them: the choice the
// build of 6 December kept, and the mixed-practice choice (§7.1).
const HELD_PREFS = new Set(['choice', 'mixed']);

export function emptyState() {
  return { v: FORMAT, rightDays: Object.create(null), quizMissed: [], prefs: { installNoteDismissed: false } };
}

const isDays = (v) => Array.isArray(v) && v.length >= 1 && v.length <= 2 && v.every(isDay) && new Set(v).size === v.length;

// A map part: the passing pairs in a map with no prototype; the failing pairs set aside as
// pairs; or, when the part is not an object at all, the whole part set aside.
function splitMap(raw, keyOk, valueOk) {
  const map = Object.create(null);
  const aside = [];
  if (raw === undefined) return { map, aside };
  if (!isPlainObject(raw)) return { map, aside, whole: raw };
  for (const [k, v] of Object.entries(raw)) {
    if (keyOk(k) && valueOk(v)) map[k] = v;
    else aside.push([k, v]);
  }
  return { map, aside };
}

function splitList(raw, ok) {
  const list = [];
  const aside = [];
  if (raw === undefined) return { list, aside };
  if (!Array.isArray(raw)) return { list, aside, whole: raw };
  for (const v of raw) (ok(v, list) ? list : aside).push(v);
  return { list, aside };
}

// The iPhone note's setting is the one part of prefs still read; it falls back to its default
// if it fails, as v1's does (§7.4).
function cleanPrefs(raw) {
  return { installNoteDismissed: isPlainObject(raw) && raw.installNoteDismissed === true };
}

const pairText = ([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`;

// A map part as JSON text: the passing pairs, then those set aside, a set-aside key keeping
// its stored value over any new one (an object holds one value a key).
function mapText(map, part) {
  if (part.whole !== undefined) return JSON.stringify(part.whole);
  const asideKeys = new Set(part.aside.map(([k]) => k));
  const pairs = Object.keys(map).filter((k) => !asideKeys.has(k)).map((k) => [k, map[k]]);
  return `{${[...pairs, ...part.aside].map(pairText).join(',')}}`;
}

const listText = (list, part) => JSON.stringify(part.whole !== undefined ? part.whole : [...list, ...part.aside]);

// What v1's entry holds that this version uses, read as v1's own store reads it; null if the
// entry is missing, damaged or not of v1's format.
function fromV1(text) {
  if (typeof text !== 'string' || text.length > CEILING) return null;
  let raw;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  const rightDays = [];
  if (isPlainObject(raw.rightDays)) {
    for (const [id, days] of Object.entries(raw.rightDays)) {
      if (!ID.test(id) || !Array.isArray(days)) continue;
      const kept = [...new Set(days.filter((d) => typeof d === 'string' && V1_DAY.test(d)))].slice(0, 2);
      if (isDays(kept)) rightDays.push([id, kept]);
    }
  }
  const quizMissed = Array.isArray(raw.quizMissed) ? [...new Set(raw.quizMissed.filter(isId))] : [];
  const dismissed = isPlainObject(raw.prefs) && raw.prefs.installNoteDismissed === true;
  return { rightDays, quizMissed, dismissed };
}

export function createStore(storage) {
  let available = false;
  if (storage) {
    try {
      storage.setItem(PROBE, '1');
      storage.removeItem(PROBE);
      available = true;
    } catch {
      available = false;
    }
  }

  const unreadable = new Set();
  let progressAside = false;
  let answersAside = false;
  let full = false;
  // What the last read of the progress entry set aside, written back at each save.
  const nothingKept = () => ({ rightDays: { aside: [] }, quizMissed: { aside: [] }, prefs: [], extra: [] });
  let kept = nothingKept();

  // An entry by its exact name: none, unreadable (kept whole and never written), or its value.
  // A read that throws did not read whole, so it counts as unreadable: nothing is written from it.
  function read(name) {
    let text = null;
    try {
      text = storage ? storage.getItem(name) : null;
    } catch {
      unreadable.add(name);
      return { kind: 'unreadable', text: '' };
    }
    if (text === null || text === undefined) { unreadable.delete(name); return { kind: 'none', text: '' }; }
    let value;
    if (typeof text === 'string' && text.length <= CEILING) {
      try { value = JSON.parse(text); } catch { value = undefined; }
    }
    if (!isPlainObject(value) || !READS.has(value.v) || (name === ANSWERS && value.a !== undefined && !Array.isArray(value.a))) {
      unreadable.add(name);
      return { kind: 'unreadable', text: String(text) };
    }
    unreadable.delete(name);
    return { kind: 'ok', value, text };
  }

  // Writes one entry, unless it is unreadable or the two entries together would pass the ceiling.
  function write(name, text) {
    if (!storage || read(name).kind === 'unreadable') return false;
    const other = name === PROGRESS ? ANSWERS : PROGRESS;
    const otherText = read(other).text;
    const size = name.length + text.length + (otherText ? other.length + otherText.length : 0);
    if (size > CEILING) { full = true; return false; }
    try {
      storage.setItem(name, text);
    } catch {
      return false;
    }
    full = false;
    return true;
  }

  function readAnswers() {
    const entry = read(ANSWERS);
    if (entry.kind !== 'ok') return { entry, list: [] };
    return { entry, list: entry.value.a ?? [] };
  }

  const api = {
    available,

    // Once, at start-up, before the first load (R30). Gives true if the merge and the marker
    // were written.
    importV1() {
      if (!storage) return false;
      const own = read(PROGRESS);
      if (own.kind === 'unreadable' || (own.kind === 'ok' && Object.hasOwn(own.value, MARK))) return false;
      let text;
      try { text = storage.getItem(V1); } catch { return false; }
      const v1 = fromV1(text);
      const state = api.load();
      if (v1) {
        for (const [id, days] of v1.rightDays) {
          state.rightDays[id] = [...new Set([...(state.rightDays[id] ?? []), ...days])].sort().slice(0, 2);
        }
        for (const id of v1.quizMissed) if (!state.quizMissed.includes(id)) state.quizMissed.push(id);
        if (v1.dismissed) state.prefs.installNoteDismissed = true;
      }
      kept.extra.push([MARK, 1]);
      return api.save(state);
    },

    load() {
      const entry = read(PROGRESS);
      const state = emptyState();
      kept = nothingKept();
      progressAside = false;
      if (entry.kind !== 'ok') return state;
      const raw = entry.value;
      const rightDays = splitMap(raw.rightDays, (k) => ID.test(k), isDays);
      const quizMissed = splitList(raw.quizMissed, (v, list) => isId(v) && !list.includes(v));
      state.rightDays = rightDays.map;
      state.quizMissed = quizMissed.list;
      state.prefs = cleanPrefs(raw.prefs);
      // Held, never looked into: the choice and the mixed-practice choice a phone may hold, and
      // every part this version does not read (the card schedules and the said-differently
      // list among them). Each as a key and value pair, never as an object's key (SR14).
      const prefs = isPlainObject(raw.prefs) ? Object.entries(raw.prefs).filter(([k]) => HELD_PREFS.has(k)) : [];
      kept = { rightDays, quizMissed, prefs, extra: Object.entries(raw).filter(([k]) => !KNOWN.has(k)) };
      progressAside = [rightDays, quizMissed].some((p) => p.whole !== undefined || p.aside.length > 0);
      return state;
    },

    save(state) {
      // The note's setting is checked as it is read, so nothing JSON cannot write (an undefined
      // one) makes the entry unreadable, and so never written again (the review of the build, 1).
      // No choice is taken from the state: only what the entry already held is written back.
      const dismissed = state.prefs?.installNoteDismissed === true;
      const prefs = [['installNoteDismissed', dismissed], ...kept.prefs];
      const parts = [`"v":${FORMAT}`,
        `"rightDays":${mapText(state.rightDays, kept.rightDays)}`,
        `"quizMissed":${listText(state.quizMissed, kept.quizMissed)}`,
        `"prefs":{${prefs.map(pairText).join(',')}}`,
        ...kept.extra.map(pairText)];
      return write(PROGRESS, `{${parts.join(',')}}`);
    },

    // The answers kept, those that pass their check, each with its place in the entry.
    answers() {
      const { list } = readAnswers();
      const out = [];
      list.forEach((rec, i) => { if (isRecord(rec)) out.push({ i, rec }); });
      answersAside = out.length < list.length;
      return out;
    },

    // Keeps one answer at once, re-reading first, so another open copy's answers stay.
    // Gives its place in the entry, or -1 if it could not be kept.
    addAnswer(rec) {
      const { entry, list } = readAnswers();
      if (entry.kind === 'unreadable') return -1;
      const value = entry.kind === 'ok' ? entry.value : {};
      const a = [...list, rec];
      return write(ANSWERS, JSON.stringify({ ...value, v: FORMAT, a })) ? a.length - 1 : -1;
    },

    // Completes the building record already kept at place i with the first Check of the
    // tiles (§8.3), if that record is still the one written there.
    addFirstCheck(i, rec, f) {
      const { entry, list } = readAnswers();
      if (entry.kind !== 'ok' || JSON.stringify(list[i]) !== JSON.stringify(rec)) return false;
      const a = list.slice();
      a[i] = withFirstCheck(rec, f);
      return write(ANSWERS, JSON.stringify({ ...entry.value, v: FORMAT, a }));
    },

    // What the learner is told: an entry not being added to, a mark set aside, storage full.
    status() {
      return { unreadable: unreadable.size > 0, setAside: progressAside || answersAside, full };
    },
  };
  return api;
}
