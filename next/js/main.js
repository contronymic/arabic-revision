// Start-up (exercises spec §9.3): register the worker, open the store, load the content through
// the engine's loader, select once for every lesson with the gate from gate.js, draw, and
// redraw after each tap. Widened from v1's js/main.js.
import { loadContent, select, orNothing, tiles, wrongMeanings } from './content.js';
import { createStore, PROGRESS, ANSWERS } from './store.js';
import { createApp } from './app.js';
import { render } from './ui.js';
import { getStorage, startOfflineCopy, checkForUpdate, isStandalone } from './platform.js';

// If gate.js cannot be loaded, select is given no gate and the engine shows less (SR16).
const GATE = await import('./gate.js').then((m) => m.GATE, () => undefined);

startOfflineCopy(navigator);

const store = createStore(getStorage(window));
// v1's progress, carried once into the first version's own entry before anything reads it (R30).
store.importV1();
const root = document.getElementById('app');

// Whatever goes wrong in the load or the selection, the home still draws, with its notice (F76).
async function fetchContent() {
  return orNothing(async () => {
    const content = await loadContent((url) => fetch(url));
    return { i2: select(content, { gate: GATE }), noBuilt: content.model === null };
  });
}

const first = await fetchContent();
const app = createApp({ i2: first.i2, tiles, wrongMeanings, store, standalone: isStandalone(navigator), noBuilt: first.noBuilt });

// A new screen, or a new stage of an item, moves the focus to its heading or region, so the
// screen reader reads it whole. A redraw within a stage (a tile, Undo, Check) puts the focus
// back on the button tapped, or the next one that can take it.
let shown = '';
let said = '';
function draw() {
  const view = app.view();
  const tapped = document.activeElement?.getAttribute?.('data-act');
  render(root, view, act);
  const where = `${view.screen}:${view.position ?? ''}:${view.stage ?? ''}`;
  if (where !== shown) {
    shown = where;
    window.scrollTo(0, 0);
    root.querySelector('[data-focus]')?.focus({ preventScroll: true });
  } else if (tapped) {
    const back = [...root.querySelectorAll('[data-act]')].find((b) => b.getAttribute('data-act') === tapped && !b.disabled)
      ?? root.querySelector('.tiles .tile:not([disabled]), [data-act="check"], [data-act="showAnswer"]');
    back?.focus({ preventScroll: true });
  }
  announce(where);
}

// A polite live region drawn afresh with its text in it may not be spoken, so a new message is
// put into the region a moment after it is drawn.
function announce(where) {
  const line = root.querySelector('[aria-live] p');
  const text = line?.textContent ?? '';
  if (!text || `${where}|${text}` === said) return;
  said = `${where}|${text}`;
  line.textContent = '';
  setTimeout(() => { line.textContent = text; }, 120);
}

const METHODS = ['openChoice', 'openPatterns', 'startBuilder', 'openQuiz', 'startQuiz', 'showExplain', 'back',
  'choose', 'next', 'yes', 'no', 'tile', 'undo', 'check', 'showAnswer', 'know', 'cantRemember', 'showMeanings', 'pick',
  'goHome', 'showProgress', 'dismissInstallNote'];
// Redraws only when the tap changed something, so a refused tap (a "Show the meanings" with no
// letter, or one inside the double-tap guard) leaves the screen, the field and the focus alone.
const act = Object.fromEntries(METHODS.map((name) => [name, (...args) => {
  const before = JSON.stringify(app.view());
  app[name](...args);
  if (JSON.stringify(app.view()) !== before) draw();
}]));

// Redraws the screens that show progress, after progress was re-read.
function refreshProgress() {
  app.refresh();
  if (['home', 'progress'].includes(app.view().screen)) draw();
}

draw();

// Another open copy of the first version saved; never for v1's names.
window.addEventListener('storage', (event) => {
  if (event.key === PROGRESS || event.key === ANSWERS || event.key === null) refreshProgress();
});

// A Home Screen app is often resumed rather than reloaded, so look for new or corrected
// lessons, and other copies' progress, whenever it comes back to the front.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  checkForUpdate(navigator);
  refreshProgress();
  if (app.view().screen !== 'home') return;
  const fresh = await fetchContent();
  if (fresh.i2.lessons.length === 0) return;
  app.setContent(fresh.i2, fresh.noBuilt);
  if (app.view().screen === 'home') draw();
});
