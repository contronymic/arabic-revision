// The first version's saved progress and answers (exercises spec §7), in the browser's
// localStorage under names of its own, read and written by exact name only. Widened from
// v1's js/store.js. Every call is guarded: blocked or damaged storage never stops the app.
//
// What it never does (§5): write a name not its own, clear storage, or walk the stored names;
// write over an entry that did not read whole or names a format it does not know; drop a mark
// that fails its check (it is set aside and written back as it was stored); let a stored key
// become a property path (maps keyed by data have no prototype; a key set aside is held as a
// key and value pair); or pass the ceiling on its own entries (SR19).
import { ID, isPlainObject, isId, isDay, isRecord, isDifferently } from './answers.js';

export const PROGRESS = 'arabic-revision-next:progress';
export const ANSWERS = 'arabic-revision-next:answers';
const PROBE = 'arabic-revision-next:probe';
export const CEILING = 500000;

const CARD_KEY = /^[a-z0-9-]+\|(en-ar|ar-en)$/;
const KNOWN = new Set(['v', 'cards', 'rightDays', 'quizMissed', 'prefs', 'differently']);

export function emptyState() {
  return { v: 1, cards: Object.create(null), rightDays: Object.create(null), quizMissed: [],
    prefs: { mixed: 'all', installNoteDismissed: false }, differently: [] };
}

const hasExactly = (o, keys) => Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const isCard = (v) => isPlainObject(v) && hasExactly(v, ['box', 'due', 'seen'])
  && Number.isInteger(v.box) && v.box >= 0 && v.box <= 4 && isDay(v.due) && isDay(v.seen);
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

function cleanPrefs(raw) {
  const prefs = { mixed: 'all', installNoteDismissed: false };
  if (!isPlainObject(raw)) return prefs;
  const m = raw.mixed;
  if (Array.isArray(m) && m.length > 0 && m.every(isId) && new Set(m).size === m.length) prefs.mixed = [...m];
  if (typeof raw.installNoteDismissed === 'boolean') prefs.installNoteDismissed = raw.installNoteDismissed;
  return prefs;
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
  let kept = { cards: { aside: [] }, rightDays: { aside: [] }, quizMissed: { aside: [] }, differently: { aside: [] }, extra: [] };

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
    if (!isPlainObject(value) || value.v !== 1 || (name === ANSWERS && value.a !== undefined && !Array.isArray(value.a))) {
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

  return {
    available,

    load() {
      const entry = read(PROGRESS);
      const state = emptyState();
      kept = { cards: { aside: [] }, rightDays: { aside: [] }, quizMissed: { aside: [] }, differently: { aside: [] }, extra: [] };
      progressAside = false;
      if (entry.kind !== 'ok') return state;
      const raw = entry.value;
      const cards = splitMap(raw.cards, (k) => CARD_KEY.test(k), isCard);
      const rightDays = splitMap(raw.rightDays, (k) => ID.test(k), isDays);
      const quizMissed = splitList(raw.quizMissed, (v, list) => isId(v) && !list.includes(v));
      const differently = splitList(raw.differently, (v, list) => isDifferently(v) && !list.some((e) => e.k === v.k));
      state.cards = cards.map;
      state.rightDays = rightDays.map;
      state.quizMissed = quizMissed.list;
      state.differently = differently.list;
      state.prefs = cleanPrefs(raw.prefs);
      kept = { cards, rightDays, quizMissed, differently, extra: Object.entries(raw).filter(([k]) => !KNOWN.has(k)) };
      progressAside = [cards, rightDays, quizMissed, differently].some((p) => p.whole !== undefined || p.aside.length > 0);
      return state;
    },

    save(state) {
      const parts = ['"v":1',
        `"cards":${mapText(state.cards, kept.cards)}`,
        `"rightDays":${mapText(state.rightDays, kept.rightDays)}`,
        `"quizMissed":${listText(state.quizMissed, kept.quizMissed)}`,
        `"prefs":${JSON.stringify({ mixed: state.prefs.mixed, installNoteDismissed: state.prefs.installNoteDismissed })}`,
        `"differently":${listText(state.differently, kept.differently)}`,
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
      const value = entry.kind === 'ok' ? entry.value : { v: 1 };
      const a = [...list, rec];
      return write(ANSWERS, JSON.stringify({ ...value, a })) ? a.length - 1 : -1;
    },

    // Adds the first check of the tiles to the record already kept at place i, if that
    // record is still the one written there.
    addFirstCheck(i, rec, f) {
      const { entry, list } = readAnswers();
      if (entry.kind !== 'ok' || JSON.stringify(list[i]) !== JSON.stringify(rec)) return false;
      const a = list.slice();
      a[i] = { ...rec, f };
      return write(ANSWERS, JSON.stringify({ ...entry.value, a }));
    },

    // What the learner is told: an entry not being added to, a mark set aside, storage full.
    status() {
      return { unreadable: unreadable.size > 0, setAside: progressAside || answersAside, full };
    },
  };
}
