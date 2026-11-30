const CACHE_NAME = 'gcm-static-v2';
const CACHEABLE_PATHS = new Set([
  '/favicon.ico',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.webmanifest',
]);

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

// Cache only same-origin static assets. Never cache HTML, API, private data, or
// arbitrary GET responses, even when the origin returns HTTP 200.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isStaticAsset = url.pathname.startsWith('/assets/') || CACHEABLE_PATHS.has(url.pathname);
  const hasSensitiveHeaders = event.request.headers.has('Authorization') || event.request.headers.has('Range');
  if (!isSameOrigin || !isStaticAsset || hasSensitiveHeaders) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const cacheControl = response.headers.get('Cache-Control') || '';
        if (response.ok && response.type === 'basic' && !response.headers.has('Set-Cookie') && !/\bno-store\b/i.test(cacheControl)) {
          const clone = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)));
        }
        return response;
      })
      .catch(() => caches.match(event.request)),
  );
});
