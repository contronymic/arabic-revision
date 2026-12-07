// The site's offline copy (exercises spec §9.4), copied from v1's sw.js and widened; at v1's
// address from the switch of 7 December 2026 (R30, CON-69). A classic script (not a module) so
// every phone can run it. It replaces v1's worker at the site's root by v1's own update route:
// on taking over it deletes v1's offline copies and its own old ones, and leaves every other
// copy alone, the frozen first version's under next/ among them (R30 (d)). Its requests under
// next/ go to the network and nothing of them is stored.
// The page is served from its own copy, renewed whenever VERSION changes. The lesson index,
// the model (by its fixed name) and each listed lesson file are served from their copy at
// once and refreshed in the background; a listed file is fetched only if its name is of the
// lesson-file pattern and it lies in lessons/ (SR18).

// The first 12 hex characters of the SHA-256 of SHELL_FILES (except './').
// `node --test` gives the right value whenever a page file changes.
const VERSION = '5eaf8ca0c383';
const SHELL_PREFIX = 'arabic-revision-v2-shell-';
const SHELL_CACHE = SHELL_PREFIX + VERSION;
const LESSONS_CACHE = 'arabic-revision-v2-lessons';
// v1's offline copies, deleted when this worker takes over from v1's (R30 (d)).
const V1_SHELL_PREFIX = 'arabic-revision-shell-';
const V1_LESSONS_CACHE = 'arabic-revision-lessons';
const SHELL_FILES = [
  './',
  './index.html',
  './app.css',
  './manifest.webmanifest',
  './js/answers.js',
  './js/app.js',
  './js/board.js',
  './js/build.js',
  './js/content.js',
  './js/dates.js',
  './js/gate.js',
  './js/gates.js',
  './js/lessons.js',
  './js/main.js',
  './js/platform.js',
  './js/progress.js',
  './js/quiz.js',
  './js/random.js',
  './js/rounds.js',
  './js/schedule.js',
  './js/schema.js',
  './js/sentences.js',
  './js/shape.js',
  './js/store.js',
  './js/ui.js',
  './js/understand.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './fonts/alegreya-latin.woff2',
  './fonts/alegreya-latin-ext.woff2',
  './fonts/alegreya-italic-latin.woff2',
  './fonts/alegreya-italic-latin-ext.woff2',
  './fonts/pixelify-sans-latin.woff2',
  './fonts/vt323-latin.woff2',
];

const toUrl = (path) => new URL(path, self.location).href;
const SCOPE = toUrl('./');
const LESSONS_DIR = toUrl('./lessons/');
const LESSON_INDEX = toUrl('./lessons/index.json');
const LESSON_MODEL = toUrl('./lessons/model.json');
const LESSON_FILE = /^lesson-\d{2}\.json$/;
const withoutSearch = (href) => href.split('#')[0].split('?')[0];

// Stores a lesson file only if it arrived intact, so an error page never
// replaces a good copy.
async function storeIfGood(cache, key, response) {
  if (!response || !response.ok) return false;
  try {
    await response.clone().json();
  } catch {
    return false;
  }
  await cache.put(key, response);
  return true;
}

// The lesson file a listed name stands for, or null unless the name is of the lesson-file
// pattern and the file lies in lessons/.
function listedLesson(file) {
  if (typeof file !== 'string' || !LESSON_FILE.test(file)) return null;
  const href = new URL(file, LESSONS_DIR).href;
  return href.startsWith(LESSONS_DIR) ? href : null;
}

// Fetches the lesson list, the model and every lesson in the list, keeping what arrives intact.
async function refreshLessons() {
  try {
    const cache = await caches.open(LESSONS_CACHE);
    const indexResponse = await fetch(LESSON_INDEX, { cache: 'no-cache' });
    if (!indexResponse.ok) return;
    let index;
    try {
      index = await indexResponse.clone().json();
    } catch {
      return;
    }
    await cache.put(LESSON_INDEX, indexResponse);
    const files = Array.isArray(index.lessons)
      ? index.lessons.map((l) => listedLesson(l && l.file)).filter((href) => href !== null)
      : [];
    await Promise.all([LESSON_MODEL, ...files].map(async (href) => {
      try {
        await storeIfGood(cache, href, await fetch(href, { cache: 'no-cache' }));
      } catch {
        // Offline or failed: keep whatever copy there is.
      }
    }));
  } catch {
    // Offline: keep whatever copy there is.
  }
}

async function lessonFile(request) {
  const cache = await caches.open(LESSONS_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  await storeIfGood(cache, withoutSearch(request.url), response.clone());
  return response;
}

async function pageFile(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  return cached || fetch(request);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL_FILES.map((path) => new Request(toUrl(path), { cache: 'reload' })));
    await refreshLessons();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => (name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE) || name.startsWith(V1_SHELL_PREFIX) || name === V1_LESSONS_CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const href = withoutSearch(request.url);
  if (href === LESSON_INDEX) {
    event.respondWith(lessonFile(request));
    event.waitUntil(refreshLessons());
  } else if (href === LESSON_MODEL || (href.startsWith(LESSONS_DIR) && listedLesson(href.slice(LESSONS_DIR.length)) === href)) {
    event.respondWith(lessonFile(request));
  } else if (!href.startsWith(LESSONS_DIR)) {
    event.respondWith(pageFile(request));
  }
});
