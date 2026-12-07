// The site's worker (exercises spec §9.4; R8, R29, R30 (d)). The first eight tests are v1's
// test/sw.test.js, copied: their assertions unchanged but for the names R29 made the first
// version's differ and the switch of 7 December 2026 made the site's (arabic-revision-v2-), and
// the model stored beside the lessons (§9.4). From the switch the worker is at the site's root,
// replacing v1's, and next/ holds the first version frozen as it was, with its own worker.
// Every file is found from this file's location (Q18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSwEnv, createWorld } from './sw-env.js';
import { V1_LAST, v1At } from './v1-written.js';

const folder = new URL('../', import.meta.url);
const at = (base, path) => new URL(path, base);
const SITE = '/arabic-revision/';
const LESSONS = 'arabic-revision-v2-lessons';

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
const fromDisk = () => filesOf(folder, '');
const frozenNext = () => filesOf(at(folder, 'next/'), 'next/');
const withNext = () => ({ ...fromDisk(), ...frozenNext() });
const lessonIndex = () => JSON.parse(readFileSync(at(folder, 'lessons/index.json'), 'utf8'));

// v1's site as it was served at its last commit, read from git: every file but next/ and the tests.
function v1Site() {
  const root = fileURLToPath(folder);
  const paths = execFileSync('git', ['ls-tree', '-r', '--name-only', V1_LAST], { cwd: root, encoding: 'utf8' }).split('\n')
    .filter((p) => p && !p.startsWith('next/') && !p.startsWith('test/') && !['README.md', 'package.json'].includes(p));
  return Object.fromEntries(paths.map((p) => [p, execFileSync('git', ['show', `${V1_LAST}:${p}`], { cwd: root, maxBuffer: 64 * 1024 * 1024 })]));
}

test('SHELL_FILES lists every file the page needs', () => {
  const env = createSwEnv(fromDisk());
  const expected = ['./', './index.html', './app.css', './manifest.webmanifest',
    ...readdirSync(at(folder, 'js')).filter(f => f.endsWith('.js')).map(f => './js/' + f), './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
    ...readdirSync(at(folder, 'fonts')).filter(f => f.endsWith('.woff2')).map(f => './fonts/' + f)];
  assert.deepEqual(new Set(env.run('SHELL_FILES')), new Set(expected));
});

test('install stores the page, the model and every lesson in the index', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install');
  assert.ok(env.cachedPaths(env.run('SHELL_CACHE')).includes(SITE + 'js/app.js'));
  const listed = lessonIndex().lessons.map(l => SITE + 'lessons/' + l.file);
  assert.deepEqual(env.cachedPaths(LESSONS).sort(),
    [SITE + 'lessons/index.json', SITE + 'lessons/model.json', ...listed].sort());
});

test("R30 (d): activate removes the site's own old offline copies and v1's, and leaves the first version's and others'", async () => {
  const env = createSwEnv(fromDisk());
  for (const n of ['arabic-revision-v2-shell-v0', 'arabic-revision-shell-v0', 'arabic-revision-lessons', 'arabic-revision-next-shell-v0',
    'arabic-revision-next-lessons', 'other-project-cache', 'workbox-precache-v2']) env.addCache(n);
  await env.dispatch('install'); await env.dispatch('activate');
  assert.deepEqual(env.cacheNames().sort(), [LESSONS, env.run('SHELL_CACHE'), 'arabic-revision-next-shell-v0',
    'arabic-revision-next-lessons', 'other-project-cache', 'workbox-precache-v2'].sort());
});

test('offline, the page, the model and each lesson come from the offline copy', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install'); env.setOffline(true);
  assert.equal((await env.dispatch('fetch', { url: './' })).status, 200);
  assert.equal((await env.dispatch('fetch', { url: './lessons/model.json' })).status, 200);
  for (const l of lessonIndex().lessons) assert.equal((await env.dispatch('fetch', { url: './lessons/' + l.file })).status, 200, l.file);
});

test('a lesson added to the index is stored on the next visit', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install');
  env.setFile('lessons/index.json', JSON.stringify({ lessons: [...lessonIndex().lessons, { id: 'lesson-09', file: 'lesson-09.json' }] }));
  env.setFile('lessons/lesson-09.json', readFileSync(at(folder, 'test/fixtures/lessons/lesson-02.json'), 'utf8'));
  await env.dispatch('fetch', { url: './lessons/index.json' });
  assert.ok(env.cachedPaths(LESSONS).includes(SITE + 'lessons/lesson-09.json'));
});

test('requests to other sites are left alone', async () => {
  const env = createSwEnv(fromDisk());
  assert.equal(await env.dispatch('fetch', { url: 'https://elsewhere.example/x' }), undefined);
});

test('VERSION matches the page files', () => {
  const env = createSwEnv(fromDisk()), files = env.run('SHELL_FILES').filter(f => f !== './');
  const hash = createHash('sha256'); for (const f of files) hash.update(readFileSync(at(folder, f.slice(2))));
  const expected = hash.digest('hex').slice(0, 12);
  assert.equal(env.run('VERSION'), expected, `a page file changed: set VERSION in sw.js to '${expected}'`);
});

test('a failed download keeps the good offline copy', async () => {
  const env = createSwEnv(fromDisk()); await env.dispatch('install');
  env.setFile('lessons/lesson-01.json', null);
  env.setFile('lessons/model.json', null);
  await env.dispatch('fetch', { url: './lessons/index.json' });
  assert.equal((await env.dispatch('fetch', { url: './lessons/lesson-01.json' })).status, 200);
  assert.equal((await env.dispatch('fetch', { url: './lessons/model.json' })).status, 200);
});

// R8's owed test (requirements §8, item 3): a correction reaches the phone at the next good
// fetch. Run first on the worker as it is, then on a copy whose background refresh is cut,
// which keeps the old copy: there it must fail, or the test could not catch the fault.
async function correctionServed(transform) {
  const env = createSwEnv(fromDisk(), { transform }); await env.dispatch('install');
  env.setFile('lessons/lesson-01.json', '{"corrected":"lesson"}');
  env.setFile('lessons/model.json', '{"corrected":"model"}');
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

async function lifecycle(env, urls) {
  await env.dispatch('install'); await env.dispatch('activate');
  for (const url of urls) await env.dispatch('fetch', { url });
}

// R30 (d): a phone running v1, its worker at v1's last published version, comes to the site by
// v1's own update route: the site's files are published at the same address, and the new
// worker installs, takes over, serves the site's page, model and lessons, and deletes v1's copies.
// Run once more on a copy of the worker that keeps v1's copies: there it must fail.
async function v1TakenOver(transform) {
  const v1 = await v1At(V1_LAST);
  const before = v1Site();
  const world = createWorld(before);
  const old = createSwEnv(null, { source: v1.sw, world });
  await lifecycle(old, ['./', './lessons/index.json', './lessons/lesson-01.json']);
  const v1Names = world.cacheNames();
  for (const path of Object.keys(before)) world.setFile(path, null);
  for (const [path, body] of Object.entries(fromDisk())) world.setFile(path, body);
  const site = createSwEnv(null, { world, transform });
  await lifecycle(site, ['./lessons/index.json']);
  world.setOffline(true);
  const page = await (await site.dispatch('fetch', { url: './' })).text();
  const model = (await site.dispatch('fetch', { url: './lessons/model.json' })).status;
  return { v1Names, after: world.cacheNames(), page, model, own: [site.run('SHELL_CACHE'), LESSONS] };
}

test("R30 (d): v1's worker at its last published version takes the site's files, and v1's copies go", async () => {
  const r = await v1TakenOver();
  assert.ok(r.v1Names.some((n) => n.startsWith('arabic-revision-shell-')) && r.v1Names.includes('arabic-revision-lessons'), 'v1 made its copies');
  assert.deepEqual(r.after.sort(), r.own.sort());
  assert.equal(r.page, readFileSync(at(folder, 'index.html'), 'utf8'));
  assert.equal(r.model, 200);
  const keeping = await v1TakenOver((text) => text.replace(' || name.startsWith(V1_SHELL_PREFIX) || name === V1_LESSONS_CACHE', ''));
  assert.notDeepEqual(keeping.after.sort(), keeping.own.sort(), 'the test cannot tell a worker that keeps v1\'s copies');
});

// The site's worker, on requests under next/ (the first version, frozen), answers from the
// network and stores nothing, as v1's did (R29 (2)). Run once more on a copy that stores what
// it fetches: there it must fail.
async function siteOnNextRequests(transform) {
  const files = withNext();
  const site = createSwEnv(files, { transform });
  await site.dispatch('install'); await site.dispatch('activate');
  const before = site.world.snapshot();
  for (const path of ['next/', 'next/index.html', 'next/js/app.js', 'next/sw.js', 'next/lessons/index.json', 'next/lessons/model.json', 'next/lessons/lesson-01.json']) {
    const response = await site.dispatch('fetch', { url: SITE + path });
    const served = files[path === 'next/' ? 'next/index.html' : path];
    assert.equal(await response.text(), served.toString(), path);
  }
  return { before, after: site.world.snapshot() };
}

test("R29 (2): the site's worker passes the frozen first version's requests to the network and keeps its copies as they were", async () => {
  const { before, after } = await siteOnNextRequests();
  assert.deepEqual(after, before);
  const storing = await siteOnNextRequests((text) => text.replace('return cached || fetch(request);',
    'if (cached) return cached; const r = await fetch(request); await cache.put(request, r.clone()); return r;'));
  assert.notDeepEqual(storing.after, storing.before, 'the test cannot tell a worker that stores the requests');
});

// R29 (4), from the switch: the site's worker and the frozen first version's in one world:
// each leaves the other's offline copies byte for byte.
const NEXT_NAMES = (env) => [env.run('SHELL_CACHE'), 'arabic-revision-next-lessons'];
const SITE_NAMES = (env) => [env.run('SHELL_CACHE'), LESSONS];

test("R29 (4): the site's worker, installed, taking over, fetching and updated, leaves the frozen first version's copies byte for byte", async () => {
  const world = createWorld(withNext());
  const next = createSwEnv(null, { script: 'next/sw.js', world });
  await lifecycle(next, ['./', './lessons/index.json', './lessons/model.json']);
  const before = world.snapshot(NEXT_NAMES(next));
  const site = createSwEnv(null, { world });
  await lifecycle(site, ['./', './js/app.js', './lessons/index.json', './lessons/model.json', './next/', './next/lessons/model.json']);
  world.setFile('app.css', 'body { color: red }');
  const updated = createSwEnv(null, { world, transform: (text) => text.replace(/const VERSION = '[0-9a-f]+';/, "const VERSION = 'updated0000';") });
  await lifecycle(updated, ['./', './lessons/index.json']);
  assert.deepEqual(world.snapshot(NEXT_NAMES(next)), before);
  assert.ok(world.cacheNames().includes('arabic-revision-v2-shell-updated0000'));
  assert.ok(!world.cacheNames().includes(site.run('SHELL_CACHE')), "the site's own old copy is deleted");
});

test("R29 (4): the frozen first version's worker, installed, taking over, fetching and updated, leaves the site's copies byte for byte", async () => {
  const world = createWorld(withNext());
  const site = createSwEnv(null, { world });
  await lifecycle(site, ['./', './lessons/index.json']);
  const before = world.snapshot(SITE_NAMES(site));
  const next = createSwEnv(null, { script: 'next/sw.js', world });
  await lifecycle(next, ['./', './lessons/index.json', './lessons/model.json']);
  const updated = createSwEnv(null, { script: 'next/sw.js', world, transform: (text) => text.replace(/const VERSION = '[0-9a-f]+';/, "const VERSION = 'updated0000';") });
  await lifecycle(updated, ['./', './lessons/index.json']);
  assert.deepEqual(world.snapshot(SITE_NAMES(site)), before);
});

// R29 (7) and SR18: the worker asks the network for nothing outside the site, whatever the
// index lists.
test('R29 (7): an index listing paths outside the site makes the worker fetch nothing outside it', async () => {
  const files = fromDisk();
  files['lessons/index.json'] = JSON.stringify({ lessons: [
    { id: 'lesson-01', file: 'lesson-01.json' },
    { id: 'lesson-90', file: '../sw.js' }, { id: 'lesson-91', file: '/x.json' },
    { id: 'lesson-92', file: 'https://elsewhere.example/x.json' }, { id: 'lesson-93', file: '%2e%2e/x.json' },
  ] });
  const env = createSwEnv(files);
  await env.dispatch('install'); await env.dispatch('activate');
  await env.dispatch('fetch', { url: './lessons/index.json' });
  assert.ok(env.world.fetched.length > 0);
  const outside = env.world.fetched.filter((u) => !u.startsWith('https://owner.github.io' + SITE));
  assert.deepEqual(outside, []);
  const lessonFetches = env.world.fetched.filter((u) => u.includes('/lessons/') && !/\/lessons\/(index|model|lesson-\d{2})\.json$/.test(u));
  assert.deepEqual(lessonFetches, []);
});
