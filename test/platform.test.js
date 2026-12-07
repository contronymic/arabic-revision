// Browser features that can throw or be missing must never stop the site starting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getStorage, startOfflineCopy, checkForUpdate, isStandalone } from '../js/platform.js';

// An object whose named properties throw when read, as Firefox's do with site data blocked.
function throwing(names) {
  const o = {};
  for (const n of names) Object.defineProperty(o, n, { get() { throw new Error('SecurityError'); } });
  return o;
}

test('blocked storage gives null instead of crashing', () => {
  assert.equal(getStorage(throwing(['localStorage'])), null);
  const ls = {}; assert.equal(getStorage({ localStorage: ls }), ls);
});

test('a browser that refuses the offline copy still starts', async () => {
  assert.doesNotThrow(() => startOfflineCopy(throwing(['serviceWorker', 'storage'])));
  assert.doesNotThrow(() => startOfflineCopy({}));   // no service worker support at all
  const refusing = { serviceWorker: { register: () => Promise.reject(new Error('no')) },
    storage: { persist: () => Promise.reject(new Error('no')) } };
  assert.doesNotThrow(() => startOfflineCopy(refusing));
  assert.doesNotThrow(() => checkForUpdate(throwing(['serviceWorker'])));
  await new Promise((r) => setTimeout(r, 10));   // an unhandled rejection would fail the run
});

test('the offline copy is registered from sw.js', () => {
  let url;
  startOfflineCopy({ serviceWorker: { register: (u) => { url = u; return Promise.resolve(); } } });
  assert.equal(url, './sw.js');
});

test('standalone is read safely', () => {
  assert.equal(isStandalone({ standalone: true }), true);
  assert.equal(isStandalone({}), undefined);
  assert.equal(isStandalone(throwing(['standalone'])), undefined);
});

// R29 (6) and SR18 (exercises spec §9.5): the page looks for updates only on the registration
// it made itself, never on one asked for by the page's address, which before the first
// version's worker is installed is v1's.
test("R29 (6): the page updates only its own worker's registration, never v1's", async () => {
  const calls = [];
  const own = { scope: 'https://owner.github.io/arabic-revision/next/', update: () => { calls.push('own.update'); return Promise.resolve(); } };
  const v1 = { scope: 'https://owner.github.io/arabic-revision/', update: () => { calls.push('v1.update'); return Promise.resolve(); },
    unregister: () => { calls.push('v1.unregister'); return Promise.resolve(true); } };
  const nav = { serviceWorker: {
    register: (url) => { calls.push(`register ${url}`); return Promise.resolve(own); },
    getRegistration: () => { calls.push('getRegistration'); return Promise.resolve(v1); },
    getRegistrations: () => { calls.push('getRegistrations'); return Promise.resolve([v1, own]); },
  } };
  startOfflineCopy(nav);
  checkForUpdate(nav);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(calls, ['register ./sw.js', 'own.update']);
});

test('with no registration made, looking for an update asks nothing of the browser', async () => {
  const calls = [];
  const v1 = { update: () => { calls.push('v1.update'); return Promise.resolve(); } };
  const nav = { serviceWorker: { register: () => Promise.reject(new Error('no')), getRegistration: () => { calls.push('getRegistration'); return Promise.resolve(v1); } } };
  startOfflineCopy(nav);
  checkForUpdate(nav);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(calls, []);
});
