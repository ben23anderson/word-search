// Lets the app open and play offline.
//   App files: use the newest, or the saved copy if the network is slow or missing.
//   Word data: kept once fetched. The files refer to each other, so after
//   rebuilding data/, change the number in DATA here and in js/app.js.
const APP = 'word_app';
const DATA = 'word_data_2';
const APP_FILES = ['./', 'css/style.css', 'js/app.js', 'js/grid.js', 'js/themes.js', 'js/categories.js', 'js/store.js',
  'js/daily.js', 'js/levels.js', 'js/share.js', 'js/sound.js',
  'js/cloud.js', 'js/together.js', 'js/backup.js', 'js/firebase-config.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(APP).then(cache => cache.addAll(APP_FILES.map(path => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('word_') && name !== APP && name !== DATA) await caches.delete(name);
    }
    await clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  const is_data = url.pathname.includes('/data/');
  event.respondWith((async () => {
    const cache = await caches.open(is_data ? DATA : APP);
    const saved = await cache.match(event.request, { ignoreSearch: true });
    if (saved && is_data) return saved;
    const fresh = fetch(event.request, { cache: 'no-cache' }).then(async response => {
      if (response.ok) await cache.put(event.request, response.clone()).catch(() => {});
      return response;
    });
    if (!saved) return fresh;
    event.waitUntil(fresh.catch(() => {}));
    const slow = new Promise(resolve => setTimeout(resolve, 2500, saved));
    return Promise.race([fresh.then(response => response.ok ? response : saved, () => saved), slow]);
  })());
});
