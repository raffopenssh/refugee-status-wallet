// Service worker: offline wallet support.
// - App shell + static assets: stale-while-revalidate (works offline after first visit)
// - GET /api/*: network-first with cache fallback (last known data offline)
// - POST/uploads are NOT handled here; the app queues them in localStorage
//   and replays when back online (see offline.ts).
const VERSION = 'rs-v1';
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

  if (url.pathname.startsWith('/api/')) {
    // network-first: fresh when online, last-known when offline.
    // Auth headers are part of the request; cache key is URL only, so never
    // cache responses to authenticated endpoints (they carry private data).
    const isPrivate = e.request.headers.has('X-Case-Token') || e.request.headers.has('X-Share-Code') || url.searchParams.has('token') || url.searchParams.has('share');
    e.respondWith((async () => {
      try {
        const r = await fetch(e.request);
        if (r.ok && !isPrivate) (await caches.open(API_CACHE)).put(e.request, r.clone());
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
