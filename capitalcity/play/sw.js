/* CapitalCity service worker: offline play for the web build (PRD §18 offline single-player).
   - navigations: network first, cached page as fallback (so a new deploy is picked up when online)
   - hashed build assets, art, audio, fonts: cache first, filled on first use
   - /api/* is never cached
   Registered only by the production web build (never in the iOS app, which bundles everything).
   Bump CACHE whenever a file in public/ (audio, art, icons) changes: those URLs carry no hash, so an old cache would
   keep serving the previous files (v3: the original audio of D-22, whose music stems must match each other). */
const CACHE = 'capitalcity-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }
  // The hub's audio loader asks for "Range: bytes=0-" (needed inside the iOS app). On the web, answer it with the
  // whole file from the cache (a 206 cannot be cached), so sound works offline too. Other ranges pass through.
  const range = req.headers.get('range');
  if (range && !(range === 'bytes=0-' && url.pathname.includes('/audio/'))) return;
  if (range) {
    e.respondWith(
      caches.match(url.pathname).then(
        (hit) =>
          hit ||
          fetch(url.pathname).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(url.pathname, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.includes('/assets/') || url.pathname.includes('/art/') || url.pathname.includes('/audio/') || url.pathname.endsWith('.woff2') || url.pathname.endsWith('.png'))) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
