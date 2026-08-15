// Hash routing. Every screen the app can be in has an address, so a bookmark,
// a back button or a reload lands where the person left off.
//
// Why the *hash* and not a path: the app is served as a static bundle from
// exe.dev/any static host, and a bookmarked deep path would 404 without server
// rewrite rules. It is also the privacy-cheap option — a fragment is never
// sent to the server, so no proxy log ever learns which screen of "my case"
// someone was on. Nothing secret goes in it either: identifiers and codes stay
// in the query string, where they already were.
import { useMemo, useSyncExternalStore } from 'react';

const LISTENERS = new Set<() => void>();
function subscribe(cb: () => void) {
  LISTENERS.add(cb);
  window.addEventListener('hashchange', cb);
  return () => { LISTENERS.delete(cb); window.removeEventListener('hashchange', cb); };
}
const snapshot = () => location.hash;

/** Current hash split into segments: "#/mycase/checkin" -> ["mycase","checkin"]. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, snapshot, () => '');
  return useMemo(() => hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent), [hash]);
}

/** Go to a route. `replace` keeps the back button clean for redirects. */
export function navigate(path: string, replace = false) {
  const hash = '#' + (path.startsWith('/') ? path : '/' + path);
  if (location.hash === hash) return;
  if (replace) {
    history.replaceState(null, '', location.pathname + location.search + hash);
    LISTENERS.forEach(cb => cb());
  } else {
    location.hash = hash;
  }
}

/** Drop the query string (id/rejoin/invite/share) but keep the screen address. */
export function clearQuery() {
  history.replaceState(null, '', location.pathname + location.hash);
}
