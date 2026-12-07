// The gate setting (exercises spec §9.6; SR16): the first version is the founder's alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadContent, select } from '../js/content.js';
import { madeUp, fakeFetch, served } from './helpers.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test("SR16: the published gate.js says 'founder', in one line", () => {
  assert.equal(read('js/gate.js').trim().split('\n').filter((l) => !l.startsWith('//')).join('\n'), "export const GATE = 'founder';");
});

test('SR16: main.js gives select the gate from gate.js and nothing else, and none if gate.js cannot be loaded', () => {
  const main = read('js/main.js');
  const calls = [...main.matchAll(/select\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(calls.length > 0, 'main.js calls select');
  for (const args of calls) assert.equal(args, 'content, { gate: GATE }');
  assert.match(main, /const GATE = await import\('\.\/gate\.js'\)\.then\(\(m\) => m\.GATE, \(\) => undefined\);/);
});

test('SR16: with no gate given, the engine takes the class\'s setting and shows less', async () => {
  const content = await loadContent(fakeFetch(served(madeUp())), 'lessons/');
  const founder = select(content, { gate: 'founder' });
  const none = select(content, {});
  assert.ok(founder.sentences.length > 0);
  assert.ok(none.sentences.length < founder.sentences.length);
});
