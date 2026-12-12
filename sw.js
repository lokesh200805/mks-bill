/* Service Worker: मालवी किराना स्टोर (ऑफ़लाइन PWA कैश) */
const CACHE_NAME = 'malvi-kirana-v2.1.1';

const CORE_ASSETS = [
  './',
  './index.html',
  './favicon.ico',
  './manifest.webmanifest',
  './css/styles.css',
  './js/utils.js',
  './js/qr.js',
  './js/db.js',
  './js/store.js',
  './js/pdf-generator.js',
  './js/whatsapp.js',
  './js/ui.js',
  './js/views/dashboard.js',
  './js/views/billing.js',
  './js/views/history.js',
  './js/views/customers.js',
  './js/views/settings.js',
  './js/app.js',
  './assets/fonts/NotoSansDevanagari-devanagari.woff2',
  './assets/fonts/NotoSansDevanagari-latin-ext.woff2',
  './assets/fonts/NotoSansDevanagari-latin.woff2',
  './assets/images/logo.png',
  './assets/images/logo-transparent.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    const scopePath = new URL('./', self.location).pathname;
    const isAppShell =
      url.pathname === scopePath ||
      url.pathname === scopePath + 'index.html' ||
      url.pathname === '/';

    if (isAppShell) {
      event.respondWith(
        caches.match('./index.html').then((cached) => cached || fetch(event.request))
      );
    } else {
      event.respondWith(
        fetch(event.request).catch(() => caches.match('./index.html'))
      );
    }
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
