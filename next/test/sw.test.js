// The first version's worker (exercises spec §9.4; R8, R29). The first eight tests are v1's
// test/sw.test.js, copied: their assertions unchanged but for the names and paths R29 makes
// the first version's differ, the model stored beside the lessons (§9.4), and v1's own old
// copy kept rather than deleted. Every file is found from this file's location (Q18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSwEnv, createWorld } from './sw-env.js';

const folder = new URL('../', import.meta.url);
const repo = new URL('../../', import.meta.url);
const at = (base, path) => new URL(path, base);
const NEXT = '/arabic-revision/next/';

// A folder's files as served, keyed by their path under the site: text for most, raw
// bytes for the icons and fonts.
function filesOf(base, prefix) {
  const files = {};
  const list = (dir, ext) => readdirSync(at(base, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`);
  for (const f of ['index.html', 'app.css', 'manifest.webmanifest', 'sw.js', ...list('js', '.js'), ...list('lessons', '.json')]) {
    files[prefix + f] = readFileSync(at(base, f), 'utf8');
  }
  for (const f of [...list('icons', '.png'), ...list('fonts', '.woff2')]) files[prefix + f] = readFileSync(at(base, f));
  return files;
}
const fromDisk = () => filesOf(folder, 'next/');
const bothSites = () => ({ ...filesOf(repo, ''), ...fromDisk() });
const lessonIndex = () => JSON.parse(readFileSync(at(folder, 'lessons/index.json'), 'utf8'));

test('SHELL_FILES lists every file the page needs', () => {
  const env = createSwEnv(fromDisk());
  const expected = ['./', './index.html', './app.css', './manifest.webmanifest',
    ...readdirSync(at(folder, 'js')).filter(f => f.endsWith('.js')).map(f => './js/' + f), './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
    ...readdirSync(at(folder, 'fonts')).filter(f => f.endsWith('.woff2')).map(f => './fonts/' + f)];
  assert.deepEqual(new Set(env.run('SHELL_FILES')), new Set(expected));
});

test('install stores the page, the model and every lesson in the index', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install');
  assert.ok(env.cachedPaths(env.run('SHELL_CACHE')).includes(NEXT + 'js/app.js'));
  const listed = lessonIndex().lessons.map(l => NEXT + 'lessons/' + l.file);
  assert.deepEqual(env.cachedPaths('arabic-revision-next-lessons').sort(),
    [NEXT + 'lessons/index.json', NEXT + 'lessons/model.json', ...listed].sort());
});

test("activate removes only the first version's own old offline copies", async () => {
  const env = createSwEnv(fromDisk());
  for (const n of ['arabic-revision-next-shell-v0', 'arabic-revision-shell-v0', 'arabic-revision-lessons', 'other-project-cache', 'workbox-precache-v2']) env.addCache(n);
  await env.dispatch('install'); await env.dispatch('activate');
  assert.deepEqual(env.cacheNames().sort(), ['arabic-revision-next-lessons', env.run('SHELL_CACHE'), 'arabic-revision-shell-v0',
    'arabic-revision-lessons', 'other-project-cache', 'workbox-precache-v2'].sort());
});

test('offline, the page, the model and each lesson come from the offline copy', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install'); env.setOffline(true);
  assert.equal((await env.dispatch('fetch', { url: './' })).status, 200);
  assert.equal((await env.dispatch('fetch', { url: './lessons/model.json' })).status, 200);
  for (const l of lessonIndex().lessons) assert.equal((await env.dispatch('fetch', { url: './lessons/' + l.file })).status, 200, l.file);
});

test('a lesson added to the index is stored on the next visit', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install');
  env.setFile('next/lessons/index.json', JSON.stringify({ lessons: [...lessonIndex().lessons, { id: 'lesson-03', file: 'lesson-03.json' }] }));
  env.setFile('next/lessons/lesson-03.json', readFileSync(at(folder, 'test/fixtures/lessons/lesson-02.json'), 'utf8'));
  await env.dispatch('fetch', { url: './lessons/index.json' });
  assert.ok(env.cachedPaths('arabic-revision-next-lessons').includes(NEXT + 'lessons/lesson-03.json'));
});

test('requests to other sites are left alone', async () => {
  const env = createSwEnv(fromDisk());
  assert.equal(await env.dispatch('fetch', { url: 'https://elsewhere.example/x' }), undefined);
});

test('VERSION matches the page files', () => {
  const env = createSwEnv(fromDisk()), files = env.run('SHELL_FILES').filter(f => f !== './');
  const hash = createHash('sha256'); for (const f of files) hash.update(readFileSync(at(folder, f.slice(2))));
  const expected = hash.digest('hex').slice(0, 12);
  assert.equal(env.run('VERSION'), expected, `a page file changed: set VERSION in next/sw.js to '${expected}'`);
});

test('a failed download keeps the good offline copy', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install');
  env.setFile('next/lessons/lesson-01.json', null);
  env.setFile('next/lessons/model.json', null);
  await env.dispatch('fetch', { url: './lessons/index.json' });
  assert.equal((await env.dispatch('fetch', { url: './lessons/lesson-01.json' })).status, 200);
  assert.equal((await env.dispatch('fetch', { url: './lessons/model.json' })).status, 200);
});

// R8's owed test (requirements §8, item 3): a correction reaches the phone at the next good
// fetch. Run first on the worker as it is, then on a copy whose background refresh is cut,
// which keeps the old copy: there it must fail, or the test could not catch the fault.
async function correctionServed(transform) {
  const env = createSwEnv(fromDisk(), { transform }); await env.dispatch('install');
  env.setFile('next/lessons/lesson-01.json', '{"corrected":"lesson"}');
  env.setFile('next/lessons/model.json', '{"corrected":"model"}');
  await env.dispatch('fetch', { url: './lessons/index.json' });
  const lesson = await (await env.dispatch('fetch', { url: './lessons/lesson-01.json' })).text();
  const model = await (await env.dispatch('fetch', { url: './lessons/model.json' })).text();
  return { lesson, model };
}

test('a corrected lesson and a corrected model replace the stored copies at the next good fetch', async () => {
  assert.deepEqual(await correctionServed(), { lesson: '{"corrected":"lesson"}', model: '{"corrected":"model"}' });
  const stale = await correctionServed((text) => text.replace('event.waitUntil(refreshLessons());', ''));
  assert.notEqual(stale.lesson, '{"corrected":"lesson"}', 'the test cannot tell a worker that keeps the old copy');
  assert.notEqual(stale.model, '{"corrected":"model"}', 'the test cannot tell a worker that keeps the old copy');
});

// R29 (2): v1's own worker, on requests under next/, answers from the network and stores nothing.
// Run once more on a copy of v1's worker that stores what it fetches: there it must fail.
async function v1OnNextRequests(transform) {
  const files = bothSites();
  const v1 = createSwEnv(files, { script: 'sw.js', transform });
  await v1.dispatch('install'); await v1.dispatch('activate');
  const before = v1.world.snapshot();
  for (const path of ['next/', 'next/index.html', 'next/js/app.js', 'next/sw.js', 'next/lessons/index.json', 'next/lessons/model.json', 'next/lessons/lesson-01.json']) {
    const response = await v1.dispatch('fetch', { url: '/arabic-revision/' + path });
    const served = files[path === 'next/' ? 'next/index.html' : path];
    assert.equal(await response.text(), served.toString(), path);
  }
  return { before, after: v1.world.snapshot() };
}

test("R29 (2): v1's worker passes the first version's requests to the network and keeps its copies as they were", async () => {
  const { before, after } = await v1OnNextRequests();
  assert.deepEqual(after, before);
  const storing = await v1OnNextRequests((text) => text.replace('return cached || fetch(request);',
    'if (cached) return cached; const r = await fetch(request); await cache.put(request, r.clone()); return r;'));
  assert.notDeepEqual(storing.after, storing.before, 'the test cannot tell a worker that stores the requests');
});

// R29 (4): both workers in one world: each leaves the other's offline copies byte for byte.
const V1_NAMES = (env) => [env.run('SHELL_CACHE'), 'arabic-revision-lessons'];
const NEXT_NAMES = (env) => [env.run('SHELL_CACHE'), 'arabic-revision-next-lessons'];

async function lifecycle(env, urls) {
  await env.dispatch('install'); await env.dispatch('activate');
  for (const url of urls) await env.dispatch('fetch', { url });
}

test("R29 (4): the first version's worker, installed, taking over, fetching and updated, leaves v1's copies byte for byte", async () => {
  const world = createWorld(bothSites());
  const v1 = createSwEnv(null, { script: 'sw.js', world });
  await lifecycle(v1, ['./', './lessons/index.json', './lessons/lesson-01.json']);
  const before = world.snapshot(V1_NAMES(v1));
  const next = createSwEnv(null, { world });
  await lifecycle(next, ['./', './js/app.js', './lessons/index.json', './lessons/model.json', './lessons/lesson-02.json', '../sw.js']);
  world.setFile('next/app.css', 'body { color: red }');
  const updated = createSwEnv(null, { world, transform: (text) => text.replace(/const VERSION = '[0-9a-f]+';/, "const VERSION = 'updated0000';") });
  await lifecycle(updated, ['./', './lessons/index.json']);
  assert.deepEqual(world.snapshot(V1_NAMES(v1)), before);
  assert.ok(world.cacheNames().includes('arabic-revision-next-shell-updated0000'));
  assert.ok(!world.cacheNames().includes(next.run('SHELL_CACHE')), "the first version's own old copy is deleted");
});

test("R29 (4): v1's worker, installed, taking over, fetching and updated, leaves the first version's copies byte for byte", async () => {
  const world = createWorld(bothSites());
  const next = createSwEnv(null, { world });
  await lifecycle(next, ['./', './lessons/index.json']);
  const before = world.snapshot(NEXT_NAMES(next));
  const v1 = createSwEnv(null, { script: 'sw.js', world });
  await lifecycle(v1, ['./', './lessons/index.json', './lessons/lesson-01.json', './next/', './next/lessons/model.json']);
  const updated = createSwEnv(null, { script: 'sw.js', world, transform: (text) => text.replace(/const VERSION = '[0-9a-f]+';/, "const VERSION = 'updated0000';") });
  await lifecycle(updated, ['./', './lessons/index.json']);
  assert.deepEqual(world.snapshot(NEXT_NAMES(next)), before);
});

// R29 (7) and SR18: the worker asks the network for nothing outside the folder, whatever the
// index lists.
test('R29 (7): an index listing paths outside the folder makes the worker fetch nothing outside it', async () => {
  const files = fromDisk();
  files['next/lessons/index.json'] = JSON.stringify({ lessons: [
    { id: 'lesson-01', file: 'lesson-01.json' },
    { id: 'lesson-90', file: '../sw.js' }, { id: 'lesson-91', file: '/x.json' },
    { id: 'lesson-92', file: 'https://elsewhere.example/x.json' }, { id: 'lesson-93', file: '%2e%2e/x.json' },
  ] });
  const env = createSwEnv(files);
  await env.dispatch('install'); await env.dispatch('activate');
  await env.dispatch('fetch', { url: './lessons/index.json' });
  assert.ok(env.world.fetched.length > 0);
  const outside = env.world.fetched.filter((u) => !u.startsWith('https://owner.github.io' + NEXT));
  assert.deepEqual(outside, []);
  const lessonFetches = env.world.fetched.filter((u) => u.includes('/lessons/') && !/\/lessons\/(index|model|lesson-\d{2})\.json$/.test(u));
  assert.deepEqual(lessonFetches, []);
});
