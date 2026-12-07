// A small fake service-worker world for testing workers in Node: a fake network, fake
// caches, and a worker script run in a vm context. Test-only. Copied from v1's
// test/sw-env.js and widened (exercises spec §10, R8 and R29): files are keyed by their path
// under the site, so v1's worker and the first version's can run in one world, sharing its
// network and its caches, and every URL the network is asked for is recorded. From the switch
// of 7 December 2026 the site's worker is at the root; a worker's text may be given as `source`
// (v1's, read from git), where it is no longer on disk.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const SITE = 'https://owner.github.io/arabic-revision/';
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json',
  webmanifest: 'application/manifest+json', png: 'image/png' };
const typeOf = (path) => TYPES[path.split('.').pop()] ?? 'application/octet-stream';
const repo = new URL('../', import.meta.url);

// The network and the caches one browser shares across its workers.
export function createWorld(initialFiles = {}) {
  const files = { ...initialFiles };
  const stores = new Map();
  const fetched = [];
  let offline = false;

  // The site's path for a URL, or null when it is not under the site.
  const pathOf = (href) => {
    const u = new URL(href);
    if (u.origin !== new URL(SITE).origin || !u.pathname.startsWith('/arabic-revision/')) return null;
    const path = u.pathname.slice('/arabic-revision/'.length);
    return path === '' || path.endsWith('/') ? path + 'index.html' : path;
  };

  async function fakeFetch(input, init) {
    const request = input instanceof Request ? input : new Request(input, init);
    fetched.push(request.url);
    if (offline) throw new TypeError('Failed to fetch');
    const path = pathOf(request.url);
    if (path === null) throw new TypeError('Failed to fetch');
    const body = files[path];
    if (body === undefined || body === null) return new Response('Not found', { status: 404 });
    return new Response(body, { status: 200, headers: { 'content-type': typeOf(path) } });
  }

  const keyOf = (req) => (typeof req === 'string' ? new URL(req, SITE).href : req.url);
  const noSearch = (href) => href.split('?')[0];

  class FakeCache {
    constructor() { this.entries = new Map(); }
    async put(req, res) {
      const body = Buffer.from(await res.arrayBuffer());
      this.entries.set(keyOf(req), { body, status: res.status, headers: [...res.headers] });
    }
    async match(req, opts = {}) {
      const want = opts.ignoreSearch ? noSearch(keyOf(req)) : keyOf(req);
      for (const [key, e] of this.entries) {
        if ((opts.ignoreSearch ? noSearch(key) : key) === want) return new Response(e.body, { status: e.status, headers: e.headers });
      }
      return undefined;
    }
    async addAll(requests) {
      for (const r of requests) {
        const res = await fakeFetch(r);
        if (!res.ok) throw new TypeError(`addAll: ${res.status} for ${keyOf(r)}`);
        await this.put(r, res);
      }
    }
    async keys() { return [...this.entries.keys()].map((u) => new Request(u)); }
  }

  const caches = {
    async open(name) { if (!stores.has(name)) stores.set(name, new FakeCache()); return stores.get(name); },
    async keys() { return [...stores.keys()]; },
    async has(name) { return stores.has(name); },
    async delete(name) { return stores.delete(name); },
    async match(req, opts) {
      for (const cache of stores.values()) { const r = await cache.match(req, opts); if (r) return r; }
      return undefined;
    },
  };

  return {
    fakeFetch, caches, fetched,
    setOffline(value) { offline = value; },
    setFile(path, text) { files[path] = text; },
    cacheNames() { return [...stores.keys()]; },
    cachedPaths(name) { return [...(stores.get(name)?.entries.keys() ?? [])].map((u) => new URL(u).pathname); },
    addCache(name) { stores.set(name, new FakeCache()); },
    // Every cache and its entries, bodies included, as text: to show nothing changed.
    snapshot(names) {
      const out = {};
      for (const name of names ?? [...stores.keys()]) {
        const cache = stores.get(name);
        out[name] = cache ? [...cache.entries].map(([k, e]) => [k, e.status, e.body.toString('base64')]) : null;
      }
      return out;
    },
  };
}

// A worker (the script at `script`, a path under the site) running in a world of its own,
// or in `world` when one is given; `transform` may alter its text, to run a broken copy.
export function createSwEnv(initialFiles, { script = 'sw.js', source, world = createWorld(initialFiles), transform = (text) => text } = {}) {
  const listeners = {};
  const ctx = vm.createContext({
    console, URL, Request, Response, Headers, caches: world.caches, fetch: world.fakeFetch,
    location: new URL(SITE + script),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
  });
  ctx.self = ctx;
  vm.runInContext(transform(source ?? readFileSync(new URL(script, repo), 'utf8')), ctx, { filename: script });
  const scopeUrl = new URL('./', SITE + script);

  return {
    world,
    // Fires an event; resolves once respondWith and every waitUntil have settled. A fetch's
    // url is read against the worker's own folder.
    async dispatch(type, extra = {}) {
      const waits = [];
      let responded;
      const event = { waitUntil: (p) => { waits.push(Promise.resolve(p)); } };
      if (type === 'fetch') {
        event.request = new Request(new URL(extra.url, scopeUrl).href, { method: extra.method ?? 'GET' });
        event.respondWith = (p) => { responded = Promise.resolve(p); };
      }
      for (const fn of listeners[type] ?? []) fn(event);
      const response = responded ? await responded : undefined;
      await Promise.all(waits);
      return response;
    },
    setOffline: world.setOffline,
    setFile: world.setFile,
    cacheNames: world.cacheNames,
    cachedPaths: world.cachedPaths,
    run(expr) { return vm.runInContext(expr, ctx); },
    addCache: world.addCache,
  };
}
