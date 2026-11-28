// Browser features that can be missing, or can throw when site data is blocked. Copied from
// v1's js/platform.js; widened so the page acts only on its own worker's registration (R29).
// None of them is essential, so a failure here never stops the site starting.

export function getStorage(win) {
  try {
    return win.localStorage ?? null;
  } catch {
    return null;
  }
}

// The registration this page made, as register() returned it: the only one it ever acts on
// (exercises spec §9.5). Asked for by the page's address instead, it could be v1's.
let registration = null;

// The offline copy (the service worker) and a request to keep this site's storage.
export function startOfflineCopy(nav) {
  registration = null;
  try {
    const made = nav.serviceWorker?.register('./sw.js');
    if (made) {
      registration = made;
      made.catch(() => {});
    }
  } catch {
    // No offline copy in this browser; the site still works online.
  }
  try {
    nav.storage?.persist?.()?.catch(() => {});
  } catch {
    // Nothing to do.
  }
}

// Looks for an update of this page's own worker only; never by the page's address, never
// all registrations, never an unregister. `nav` is kept for v1's call shape.
export function checkForUpdate(nav) { // eslint-disable-line no-unused-vars
  try {
    registration?.then((r) => r?.update()).catch(() => {});
  } catch {
    // Nothing to do.
  }
}

// Only Safari on iPhone and iPad has navigator.standalone.
export function isStandalone(nav) {
  try {
    return nav.standalone;
  } catch {
    return undefined;
  }
}
