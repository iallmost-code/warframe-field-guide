const scope = self.registration.scope;
const cacheName = 'warframe-field-guide-v1';
const shell = ['./', './index.html', './style.css?v=2', './app.mjs?v=2', './core.mjs', './view.mjs', './live.mjs', './player.mjs', './assets/excalibur.jpg', './assets/DarkLotusTheme.png', './assets/VitruvianTheme.png', './assets/POM-2Theme.png'];
const database = ['catalog', 'guides', 'drops', 'market', 'world'].map(name => `./data/${name}.json`);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names.filter(name => name.startsWith('warframe-field-guide-') && name !== cacheName).map(name => caches.delete(name)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok) {
        await cache.put(request, response.clone());
        return response;
      }
      return await cache.match(request) ?? response;
    } catch {
      return await cache.match(request) ?? (request.mode === 'navigate' ? await cache.match(new URL('./index.html', scope)) : null) ?? Response.error();
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data?.kind !== 'CACHE_OFFLINE') return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      await cache.addAll(database.map(path => new Request(new URL(path, scope), { cache: 'reload' })));
      event.ports[0]?.postMessage({ ok: true });
    } catch {
      event.ports[0]?.postMessage({ ok: false });
    }
  })());
});
