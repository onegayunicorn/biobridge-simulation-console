/* BioBridge service worker.
 *
 * Offline-first shell: caches the app's own files on first visit and serves
 * them from cache afterwards. It deliberately never caches cross-origin
 * requests (GitHub, CDNs) so a token can never be stored or replayed here.
 */
const CACHE = 'biobridge-shell-v2';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './main.js',
  './content.js',
  './lab.js',
  './protocol.js',
  './production.js',
  './interlocks.js',
  './submission.js',
  './kernel.js',
  './kernel_drivers.js',
  './repos.js',
  './repos_content.js',
  './telemetry_crypto.js',
  './scaffold.js',
  './simulation.js',
  './recovery.js',
  './production_content.js',
  './submission_content.js',
  './interlock_script.js',
  './esp32_node.js',
  './deploy.js',
  './pwa.js',
  './locales/en.json',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
