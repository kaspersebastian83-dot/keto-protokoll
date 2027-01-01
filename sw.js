// Minimal service worker for offline support.
//
// Keep CACHE_NAME's version synchronized with index.html, package.json, and
// package-lock.json so each release replaces the old service-worker cache.
const CACHE_NAME = 'keto-protokoll-v1.28.0';

const PRECACHE_URLS = [
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './bereiche.css',
  './fonts/inter-latin.woff2',
  './leiste.js',
  './glas.js',
  './orb.js',
  './geraete.js',
  './geraete.css',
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
      // GitHub Pages lets the browser keep files for ten minutes. 'reload' goes past that copy, so an update
      // never stores the files of the version before.
      .then(cache => cache.addAll(PRECACHE_URLS.map(url => new Request(url, { cache: 'reload' }))))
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
  const url = new URL(event.request.url);
  if (url.searchParams.has('code')) return;
  // The address of a folder shows its index.html, which is in the cache under its full name.
  if (url.origin === self.location.origin && url.pathname.endsWith('/')) url.pathname += 'index.html';

  event.respondWith(
    caches.match(url.href).then(cached => {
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
