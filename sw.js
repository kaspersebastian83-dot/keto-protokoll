// Minimal service worker for offline support.
//
// Keep CACHE_NAME's version synchronized with index.html, package.json, and
// package-lock.json so each release replaces the old service-worker cache.
const CACHE_NAME = 'keto-protokoll-v1.24.1';

const PRECACHE_URLS = [
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './bereiche.css',
  './fonts/inter-latin.woff2',
  './leiste.js',
  './orb.js',
  './sync-merge.js',
  './sync.js',
  './essen-daten.js',
  './essen/index.html',
  './gym/index.html',
  './mahlzeit/index.html',
  './mahlzeit/assets/redroom/redroom-heart-arteries.jpeg',
  './mahlzeit/assets/redroom/redroom-liver.jpeg',
  './mahlzeit/assets/redroom/redroom-metabolism.jpeg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  // Back from the Dropbox sign-in: the address holds a one-time code and must not end up in the cache.
  if (new URL(event.request.url).searchParams.has('code')) return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
