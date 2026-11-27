// Shared test utilities for the first version's engine. Nothing here is served to phones.
import { readFileSync } from 'node:fs';

const fixtureDir = new URL('./fixtures/made-up/', import.meta.url);

// The made-up lesson set, read fresh each time so a test may change its copy freely.
export function madeUp() {
  const read = (name) => JSON.parse(readFileSync(new URL(name, fixtureDir), 'utf8'));
  return {
    index: read('index.json'),
    model: read('model.json'),
    lessons: [read('lesson-01.json'), read('lesson-02.json')],
  };
}

// The made-up set with one change made to a copy of it: fn(set) changes it in place.
export function mutated(fn) {
  const set = madeUp();
  fn(set);
  return set;
}

export const pattern = (model, id) => model.patterns.find((p) => p.id === id);
export const word = (model, id) => model.words.find((w) => w.id === id);

// A stand-in for fetch, serving files by URL: an object is served as its JSON text,
// a string as itself; a missing URL behaves like being offline. Every URL asked for
// is recorded in `asked`.
export function fakeFetch(files) {
  const asked = [];
  const fetchFn = async (url) => {
    asked.push(url);
    if (!Object.hasOwn(files, url)) throw new TypeError('Failed to fetch');
    const value = files[url];
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
  };
  fetchFn.asked = asked;
  return fetchFn;
}

// The files of a lesson set, as fakeFetch serves them under a base path.
export function served(set, base = 'lessons/') {
  const files = { [base + 'index.json']: set.index, [base + 'model.json']: set.model };
  for (const lesson of set.lessons) files[base + lesson.id + '.json'] = lesson;
  return files;
}
