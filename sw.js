/* Service worker — makes the editor work fully offline and installable.
   - App shell (HTML/CSS/JS/icons/manifest): precached, stale-while-revalidate
   - vendor/monaco/* (editor engine): cache-first, filled as it is used
   - other same-origin GETs: network first, cache fallback
   - cross-origin (CDN fallback): network only                                        */
const VERSION = 'v1';
const SHELL_CACHE = 'ide-shell-' + VERSION;
const RUNTIME_CACHE = 'ide-runtime-' + VERSION;

const SHELL = [
  './',
  './index.html',
  './assets/app.css',
  './assets/app.js',
  './manifest.webmanifest',
  './assets/icons/favicon.svg',
  './assets/icons/icon.svg',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './vendor/monaco/vs/loader.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('ide-') && k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

const isShell = (url) => url.endsWith('/') || /\.(html|css|js|webmanifest|svg|png|ico)$/i.test(url);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // CDN fallback: leave to the browser
  if (url.pathname.indexOf('/api/') === 0) return;

  if (url.pathname.indexOf('/vendor/monaco/') > -1) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (isShell(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('./index.html').then(function(r){ return r || caches.match('./'); })));
    return;
  }
  event.respondWith(networkFirst(req));
});

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    return new Response('Offline: editor engine not cached yet', { status: 503 });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; })
    .catch(() => null);
  const res = cached || (await network);
  return res || new Response('Offline and not cached yet', { status: 503, headers: { 'Content-Type': 'text/plain' } });
}

async function networkFirst(req) {
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    const hit = await caches.match(req);
    return hit || new Response('Offline and not cached yet', { status: 503 });
  }
}
