const SHELL_CACHE = 'senselearn-reattempt-images-v1';
const STATIC_CACHE = 'senselearn-static-v6-reattempt-images';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/css/styles.css',
  '/js/app.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => ![SHELL_CACHE, STATIC_CACHE].includes(key))
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    const update = fetch(request)
      .then(response => {
        if (response.ok) caches.open(SHELL_CACHE).then(cache => cache.put('/index.html', response.clone()));
        return response;
      });
    event.waitUntil(update.catch(() => null));
    event.respondWith(
      caches.match('/index.html')
        .then(cached => cached || update)
        .catch(() => caches.match('/'))
    );
    return;
  }

  const update = fetch(request)
    .then(response => {
      if (response.ok) caches.open(STATIC_CACHE).then(cache => cache.put(request, response.clone()));
      return response;
    });
  event.waitUntil(update.catch(() => null));
  event.respondWith(
    caches.match(request)
      .then(cached => cached || update)
      .catch(() => caches.match('/index.html'))
  );
});
