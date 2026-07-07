// ConnectGlobal service worker
// Kept deliberately minimal: a service worker is required for a page to be installable
// as a PWA, but we intentionally do NOT precache or aggressively cache app.html/admin.html.
// Caching those would risk showing users a stale version of the app after you deploy
// updates (exactly the kind of stale-JS problem worth avoiding).

const CACHE_NAME = 'connectglobal-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(
      names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
    ))
  );
  self.clients.claim();
});

// Network-first: always try the network first so users get the latest deployed version.
// Only fall back to a cached copy if they're genuinely offline.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
