// Sports Day 2027 app: lets the site install as a phone app and open even with a weak signal.
// Pages, scripts and styles: always fetched fresh when online (so every update shows at once),
// with the last copy kept for when the network is down. Live data (/api) is never cached.
const CACHE = 'sd2027-app-v45';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './scorer.html', './scorer.webmanifest', './icons/scorer-192.png', './icons/scorer-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    } catch {
      const hit = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
      return hit || (req.mode === 'navigate' ? caches.match(url.pathname.endsWith('scorer.html') ? './scorer.html' : './index.html') : Response.error());
    }
  })());
});
