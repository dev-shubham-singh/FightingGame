// The build fills in FILES and VERSION so the whole game is available offline after one visit.
const FILES = ['__FILES__'];
const CACHE = 'storm-flame-__VERSION__';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Pages: newest from the network, cached copy when offline (invite links carry ?room=).
    if (req.mode === 'navigate') {
      try {
        return await fetch(req);
      } catch {
        return (await cache.match('./index.html')) ?? Response.error();
      }
    }
    return (await cache.match(req, { ignoreVary: true })) ?? fetch(req);
  })());
});
