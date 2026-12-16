// Offline support. Every app file is cached on install; the app is served from
// the cache and refreshed in the background, so a new version shows up on the
// next launch. Bump VERSION whenever files change. Files are always fetched
// past the browser's HTTP cache, so a new version never stores an old copy.
const VERSION = 'v11';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'fonts/big-shoulders-800.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'js/app.js', 'js/db.js', 'js/model.js', 'js/ui.js', 'js/today.js', 'js/workout.js',
  'js/split.js', 'js/screens.js', 'js/seed/fall-block.js', 'js/muscles.js', 'js/library.js', 'js/progress.js', 'js/chart.js', 'js/notes-parse.js', 'js/import.js', 'js/backup.js',
  'data/library.json',
  'js/vendor/preact.js', 'js/vendor/preact-hooks.js', 'js/vendor/htm.js', 'js/vendor/dexie.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request.url, { cache: 'no-cache' }).then(res => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }).catch(() => hit);
    return hit || fresh;
  }));
});
