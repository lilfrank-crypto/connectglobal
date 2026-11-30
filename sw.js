// ConnectGlobal service worker
// Minimal, network-first. Never caches app.html/admin.html aggressively, and never
// touches cross-origin requests (Firebase, M-Pesa, fonts, etc.).

const CACHE_NAME = 'connectglobal-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only handle same-origin GETs; let everything else go straight to the network.
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  if (req.url.includes('/api/')) return;

  event.respondWith(
    (async () => {
      try {
        const response = await fetch(req);
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return response;
      } catch (err) {
        const cached = await caches.match(req);
        if (cached) return cached;
        return new Response('You appear to be offline. Please check your connection.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' },
        });
      }
    })()
  );
});
