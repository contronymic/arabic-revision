// The model's closed sets, patterns and caps (content-model §6, §8.4). One home for each,
// read by the shape check, the engine and the lesson checks alike.

export const FORMAT = 2;

export const ID = /^[a-z0-9-]+$/;
export const LESSON = /^lesson-\d{2}$/;
export const LESSON_FILE = /^lesson-\d{2}\.json$/;
export const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const IDENTITY = /^[a-z0-9\-./(),=:]+$/;

export const FORM_KEYS = new Set(['m', 'f', 'pl', '1s', '2m', '2f', '3m', '3f', '1p', '2p', '3p', 'def', 'base']);
export const AGR = new Set(['m', 'f', 'pl']);
export const PERS = new Set(['1s', '2m', '2f', '3m', '3f', '1p', '2p', '3p']);
export const EN_FIELDS = new Set(['base', 'a', 'pl', 'be', 'me', 'my', 'who']);
// A person's own English, which a form with a person ending gives through its person (CON-44).
export const PERSON_FIELDS = new Set(['be', 'me', 'my']);
// The endings a template's choice reads as he or she: {slot|third|other} (CON-44).
export const THIRD = new Set(['3m', '3f']);
export const STATES = new Set(['drafted', 'founder-checked', 'teacher-seen', 'withdrawn']);
export const PUNCT = new Set([',', '?', '→', '…']);
export const BY = new Set(['teacher', 'founder']);
export const TEMPLATES = new Set(['say', 'ask']);
export const AS = new Set(['m', 'f']);

// Who-notes for a speaker said two ways (content-model §6.2).
export const SPEAKER = new Map([['m', 'a man speaking'], ['f', 'a woman speaking']]);

export const CAPS = {
  modelBytes: 1024 * 1024,
  lessonBytes: 256 * 1024,
  patternSentences: 10000,
  allSentences: 50000,
  depth: 3,
  stringLength: 2000,
};

// Is a lesson id earlier than or the same as another? Lesson ids are lesson-NN.
export const notLater = (a, b) => a <= b;
export const latest = (lessons) => lessons.reduce((a, b) => (b > a ? b : a));
