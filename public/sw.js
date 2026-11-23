const CACHE_NAME = 'finansal-tablo-shell-v12';
const APP_SHELL_URLS = [
  '/',
  '/manifest.json',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

  // Navigation requests & JS bundles: network-first so mobile/tablet web always gets the latest deployment
  if (request.mode === 'navigate' || url.pathname.startsWith('/_expo/') || url.pathname.endsWith('.json')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            const cacheKey = request.mode === 'navigate' ? '/' : request;
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          if (request.mode === 'navigate') {
            const cachedRoot = await caches.match('/');
            if (cachedRoot) return cachedRoot;
            const cachedIndex = await caches.match('/index.html');
            if (cachedIndex) return cachedIndex;
            return new Response('Çevrimdışı modda sayfa bulunamadı.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            });
          }
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response('', { status: 503 });
        })
    );
    return;
  }

  // Static image/icon assets: cache-first
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.ico')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
  }
});
