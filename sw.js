/* PsychoPlan Service Worker */
const CACHE_VERSION = 'uniplaner-anna-v1.1.1';
const CACHE_NAME = `uniplaner-anna-static-${CACHE_VERSION}`;

const APP_SHELL_FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/app.css',
  './js/db.js',  
  './js/scheduler.js',
  './js/ics.js',
  './js/app.js',
  './js/seed.js',
  './js/views/today.js',
  './js/views/semester.js',
  './js/views/planner.js',
  './js/views/materials.js',
  './js/views/settings.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Einzeln cachen, damit noch fehlende optionale Dateien im Aufbau die Installation nicht abbrechen
      const results = await Promise.allSettled(
        APP_SHELL_FILES.map(async (url) => {
          const request = new Request(url, { cache: 'reload' });
          const response = await fetch(request);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status} für ${url}`);
          }
          await cache.put(url, response);
        })
      );

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.warn('[SW] Nicht vorab gecacht:', APP_SHELL_FILES[index], result.reason);
        }
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('uniplaner-anna-static-') && key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Nur GET-Requests im selben Origin behandeln
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation: Network-first mit Offline-Fallback auf ./index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put('./index.html', networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cachedShell =
            (await caches.match('./index.html')) ||
            (await caches.match('./'));
          if (cachedShell) return cachedShell;
          return new Response(
            '<h1>Offline</h1><p>Bitte stelle kurz eine Internetverbindung her, um UniPlaner Anna erstmalig zu laden.</p>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })()
    );
    return;
  }

  // Statische Ressourcen: Cache-first + Laufzeit-Caching
  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;

      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        return new Response('Offline – Datei nicht im Cache.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (data.type === 'GET_VERSION' && event.ports?.[0]) {
    event.ports[0].postMessage({ version: CACHE_VERSION });
  }
});
