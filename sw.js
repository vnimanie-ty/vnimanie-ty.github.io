// Service worker: приложение открывается и без интернета.
// Сначала пробуем сеть (чтобы видеть свежую версию), при ошибке — берём из кэша.
const CACHE = 'vt-v3';
const ASSETS = [
  './', 'index.html', 'app.html', 'manifest.webmanifest',
  'css/fonts.css', 'css/landing.css', 'css/app.css', 'js/data.js', 'js/app.js',
  'fonts/rubik-cyrillic.woff2', 'fonts/rubik-latin.woff2', 'fonts/cormorant-600i-cyrillic.woff2', 'fonts/cormorant-600i-latin.woff2',
  'img/partners/mospolytech.svg', 'img/partners/profkom-mark.png',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
