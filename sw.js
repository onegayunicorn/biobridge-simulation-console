/* BioBridge service worker.
 *
 * Offline-first shell: caches the app's own files on first visit and serves
 * them from cache afterwards. It deliberately never caches cross-origin
 * requests (GitHub, CDNs) so a token can never be stored or replayed here.
 */
const CACHE = 'biobridge-shell-v4';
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
  './verify.js',
  './verify_vectors.js',
  './verify_controller.js',
  './dna_lab.js',
  './dna_lab_controller.js',
  './dna_vectors.js',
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
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    try {
      // Network first for same-origin app files: a published update must
      // never be masked by an older cached shell. The cache stays as the
      // offline fallback.
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    } catch {
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }
  })());
});
