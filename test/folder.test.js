// Checks on the folder's own files (exercises spec §6.2, §9.1, §10 and §11): R29's tests (1),
// (5) and (8), R33's, R34's and R36's static tests, and SR11's policy. Each check is first
// run on planted text it must refuse, so that a check that cannot see passes nothing (G11).
// Every file is found from this file's location (Q18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(join(folder, f), 'utf8');

// Every file the folder serves, test/ left out (§6.2, rule 2). From the switch of 7 December 2026
// the folder is the site's root, and next/, the first version frozen as it was, is not this build's.
function served(dir = folder) {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'test' || name.startsWith('.') || (dir === folder && name === 'next')) return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? served(full) : [relative(folder, full)];
  });
}
const files = served();
// The kinds that can name a file for the page or the worker to load (F51).
const textFiles = files.filter((f) => /\.(html|css|js|json|webmanifest)$/.test(f));
const code = files.filter((f) => /\.js$/.test(f) || f === 'index.html');
const htmlPages = files.filter((f) => f.endsWith('.html'));

test('the folder holds the files the checks below read', () => {
  for (const f of ['index.html', 'app.css', 'manifest.webmanifest', 'sw.js', 'js/content.js', 'lessons/index.json', 'lessons/model.json']) {
    assert.ok(textFiles.includes(f), f);
  }
});

// Quoted strings, and CSS url() values: where a file names another.
function strings(text) {
  const out = [];
  for (const m of text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) out.push(m[2]);
  for (const m of text.matchAll(/url\(\s*([^)'"]*)\s*\)/g)) out.push(m[1]);
  return out;
}
// A path outside the folder: a `..` segment (as %2e too), a path from the site's root, or a
// full or scheme-relative URL.
const outside = (s) => /(^|\/)(\.|%2e){2}(\/|$)/i.test(s) || /^\/[\w.~%-]/.test(s) || /^\/\//.test(s) || /^[a-z][a-z\d+.-]*:\/\//i.test(s);
const outsideIn = (text) => strings(text).filter(outside);

test('R29 (1): no page, style, code, data or manifest file of the folder names a path outside it', () => {
  const planted = `fetch('../sw.js'); a = "/x.json"; b = 'https://elsewhere.example/x.json'; c = '//cdn.example/x.js'; d = '%2e%2e/x.json'; e = url(../x.woff2);`;
  assert.deepEqual(outsideIn(planted), ['../sw.js', '/x.json', 'https://elsewhere.example/x.json', '//cdn.example/x.js', '%2e%2e/x.json', '../x.woff2']);
  assert.deepEqual(outsideIn(`fetch('lessons/index.json'); r('./sw.js'); s = '→'; t = 'a/b'; u = url(fonts/x.woff2); v = '/'`), []);
  for (const f of textFiles) assert.deepEqual(outsideIn(read(f)), [], f);
});

// The names the site's code keeps things under (§6.3): storage, still under the first version's
// names (arabic-revision-next:), and from the switch of 7 December 2026 offline copies of the
// site's own (arabic-revision-v2-). The exceptions, each named once: the store names v1's entry,
// to read it (R30); the worker names v1's offline copies, to delete them (R30 (d)).
const NAME = /arabic-revision[\w:-]*/g;
const notOwn = (text) => [...text.matchAll(NAME)].map((m) => m[0]).filter((n) => !n.startsWith('arabic-revision-next:') && !n.startsWith('arabic-revision-v2-'));
const EXCEPTIONS = { 'js/store.js': ['arabic-revision:v1'], 'sw.js': ['arabic-revision-shell-', 'arabic-revision-lessons'] };
const ownCode = code.filter((f) => f.endsWith('.js'));

test('R29 (5): every name the site\'s code uses is its own, but v1\'s entry in the store and v1\'s copies in the worker', () => {
  assert.deepEqual(notOwn(`const A = 'arabic-revision:v1'; const B = 'arabic-revision-shell-'; const C = 'arabic-revision-next:progress';`),
    ['arabic-revision:v1', 'arabic-revision-shell-']);
  const named = ownCode.flatMap((f) => [...read(f).matchAll(NAME)].map((m) => m[0]));
  assert.ok(named.includes('arabic-revision-v2-shell-'), 'the worker\'s names are seen');
  assert.deepEqual(notOwn("const A = 'arabic-revision-next-shell-'; const B = 'arabic-revision-next:progress';"), ['arabic-revision-next-shell-']);
  // store.test.js and import-v1.test.js test what the store writes; sw.test.js what the worker deletes.
  for (const f of ownCode) assert.deepEqual(notOwn(read(f)), EXCEPTIONS[f] ?? [], f);
});

const clears = (text) => /\.clear\s*\(|\.key\s*\(/.test(text);

test('R29 (8): no code of the folder calls clear() on storage, or walks the stored names', () => {
  assert.equal(clears('storage.clear();'), true);
  assert.equal(clears('for (let i = 0; i < localStorage.length; i++) localStorage.key(i);'), true);
  for (const f of code) assert.equal(clears(read(f)), false, f);
});

const POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
const policyOf = (html) => html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)?.[1] ?? null;

test('SR11, R33: every page of the folder carries the content policy of §9.1, token for token', () => {
  assert.equal(policyOf(`<meta http-equiv="Content-Security-Policy" content="default-src *">`) === POLICY, false);
  assert.ok(htmlPages.length > 0);
  for (const f of htmlPages) assert.equal(policyOf(read(f)), POLICY, f);
});

test('R34, SR17: every page of the folder carries the robots and referrer tags', () => {
  const tagged = (html) => /<meta name="robots" content="noindex">/.test(html) && /<meta name="referrer" content="no-referrer">/.test(html);
  assert.equal(tagged('<meta name="robots" content="noindex">'), false);
  for (const f of htmlPages) assert.equal(tagged(read(f)), true, f);
});

// Building markup from text, or running text as code (SR10, SR12; R36).
const UNSAFE = /\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment|\bsrcdoc\b|\beval\s*\(|\bFunction\s*\(/g;
const unsafeIn = (text) => [...text.matchAll(UNSAFE)].map((m) => m[0]);

test('R36, SR10: no code of the folder builds markup from text or runs text as code', () => {
  const planted = 'a.innerHTML = x; b.outerHTML = y; c.insertAdjacentHTML("x", z); document.write(q); new DOMParser(); r.createContextualFragment(s); f.srcdoc = t; eval(u); new Function(v);';
  assert.equal(unsafeIn(planted).length, 9);
  assert.deepEqual(unsafeIn('isFunction(x); medieval(y); typeof z === "function"'), []);
  for (const f of code) assert.deepEqual(unsafeIn(read(f)), [], f);
});

// The browser's permissions (SR20; R33): never the microphone, the camera, the location,
// notifications or the clipboard.
const PERMISSIONS = /getUserMedia|mediaDevices|geolocation|\bNotification\b|clipboard|permissions\.request/g;

test('R33, SR20: no code of the folder asks for the microphone, the camera, the location, notifications or the clipboard', () => {
  assert.equal([...'navigator.mediaDevices.getUserMedia(); navigator.geolocation; new Notification(); navigator.clipboard'.matchAll(PERMISSIONS)].length, 5);
  for (const f of code) assert.deepEqual([...read(f).matchAll(PERMISSIONS)].map((m) => m[0]), [], f);
});

// §6.2, rule 1: the Home Screen app's start, scope and id are the folder.
test("R29 (rule 1): the manifest's start_url, scope and id are the folder", () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual([m.start_url, m.scope, m.id], ['./', './', './']);
  assert.equal(m.name, 'Arabic revision');   // v1's name, from the switch of 7 December 2026
});
