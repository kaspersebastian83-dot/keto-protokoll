// Minimal service worker for offline support.
//
// Keep CACHE_NAME's version synchronized with index.html, package.json, and
// package-lock.json so each release replaces the old service-worker cache.
const CACHE_NAME = 'keto-protokoll-v1.30.0';

// Written by erinnerung.js, read here while the app is closed. It outlives an update.
const REMINDER_CACHE = 'keto-erinnerung';
const REMINDER_NOTE = './erinnerung-stand.json';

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
  './erinnerung.js',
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
      .then(names => Promise.all(names.filter(n => n !== CACHE_NAME && n !== REMINDER_CACHE).map(n => caches.delete(n))))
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

// The reminder. The push carries no content; the words are chosen here, and they name no value, because they
// show on the lock screen. An iPhone expects a notification for every push, so there is always one.
async function reminderNote() {
  try {
    const cache = await caches.open(REMINDER_CACHE);
    return (await (await cache.match(REMINDER_NOTE))?.json()) || {};
  } catch (e) { return {}; }
}
function reminderText({ kept, evening }, now = new Date()) {
  const two = n => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = `${two(now.getHours())}:${two(now.getMinutes())}`;
  if (kept === date) return { title: 'Heute zählt schon', body: 'Du hast heute schon etwas eingetragen.', to: 'heute' };
  if (evening ? time >= evening : time >= '17:00') return { title: 'Heute ist noch offen', body: 'Eine Angabe genügt, dann zählt der Tag.', to: 'abend' };
  return { title: 'Morgen-Check', body: 'Ein Wert genügt, dann zählt der Tag.', to: 'morgen-check' };
}
self.addEventListener('push', event => {
  event.waitUntil(reminderNote().then(note => {
    const { title, body, to } = reminderText(note);
    return self.registration.showNotification(title, { body, tag: 'erinnerung', lang: 'de', icon: './icon-192.png', data: { to } });
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const to = event.notification.data?.to || 'heute';
  const home = new URL('./', self.registration.scope);
  const target = new URL(`index.html#${to}`, home).href;
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => c.url.startsWith(home.href));
    const page = open.find(c => [home.pathname, `${home.pathname}index.html`].includes(new URL(c.url).pathname));
    try {
      if (page) {
        await page.focus();
        page.postMessage({ type: 'erinnerung', to });
        return;
      }
      if (open[0]) {
        await open[0].navigate(target);
        await open[0].focus();
        return;
      }
    } catch (e) { /* the page is gone by now: open a new one */ }
    await self.clients.openWindow(target);
  })());
});
