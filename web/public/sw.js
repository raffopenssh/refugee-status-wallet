// Service worker: offline wallet support.
// - App shell + static assets: stale-while-revalidate (works offline after first visit)
// - GET /api/*: network-first with cache fallback (last known data offline)
// - POST/uploads are NOT handled here; the app queues them in localStorage
//   and replays when back online (see offline.ts).
// Bumped when caching behaviour changes: activate() deletes every cache whose
// name does not start with VERSION, so old entries -- including any URL cached
// with a credential in its query string before that was forbidden -- are dropped.
const VERSION = 'rs-v3';
const API_CACHE = `${VERSION}-api`;
const SHELL_CACHE = `${VERSION}-shell`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(['/', '/manifest.webmanifest', '/favicon.svg'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!k.startsWith(VERSION)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  // Never write a URL carrying a credential into Cache Storage. Credentials ride
  // in the fragment now (see src/link.ts), which is not part of a cache key and
  // is not even sent with the request -- but links and printed stickers made
  // before that change put them in the query string, and caching one would leave
  // a working key sitting on disk long after the visit.
  const SECRETS = ['rejoin', 'invite', 'share', 'token', 'id'];
  const hasSecret = SECRETS.some(k => url.searchParams.has(k));
  if (hasSecret) { e.respondWith(fetch(e.request)); return; }

  if (url.pathname.startsWith('/api/')) {
    // network-first: fresh when online, last-known when offline.
    // Auth headers are part of the request; cache key is URL only, so never
    // cache responses to authenticated endpoints (they carry private data).
    const isPrivate = e.request.headers.has('X-Case-Token') || e.request.headers.has('X-Share-Code') || url.searchParams.has('token') || url.searchParams.has('share');
    e.respondWith((async () => {
      try {
        const r = await fetch(e.request);
        // Two independent reasons not to keep a copy: the request carried a
        // credential (checked above, on the request we sent), or the server said
        // no-store (checked here, on what came back). Cache Storage does not
        // honour Cache-Control by itself, so the second check has to be explicit
        // -- and it means a newly added private endpoint is safe here without
        // anyone remembering to edit this file.
        const noStore = /no-store/i.test(r.headers.get('Cache-Control') || '');
        if (r.ok && !isPrivate && !noStore) (await caches.open(API_CACHE)).put(e.request, r.clone());
        return r;
      } catch {
        const hit = await caches.match(e.request);
        if (hit) return hit;
        return new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
    })());
    return;
  }

  // app shell / assets: stale-while-revalidate; navigations fall back to cached '/'
  e.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(e.request);
    const fresh = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => null);
    if (cached) { fresh; return cached; }
    const r = await fresh;
    if (r) return r;
    if (e.request.mode === 'navigate') { const home = await cache.match('/'); if (home) return home; }
    return new Response('offline', { status: 503 });
  })());
});
