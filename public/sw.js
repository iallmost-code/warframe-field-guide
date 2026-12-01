const scope = self.registration.scope;
const cacheName = 'warframe-field-guide-v2';
const shell = [
  './', './index.html', './style.css?v=3', './editorial.css?v=5', './route-themes.css?v=1', './app.mjs?v=10',
  './sections.css?v=1', './world-chart.css?v=4', './world-chart.mjs?v=4', './core.mjs?v=3', './core.mjs?v=4', './knowledge.mjs?v=5', './view.mjs?v=3', './view.mjs?v=5', './live.mjs?v=5',
  './player.mjs?v=2', './vault.mjs?v=5', './assets/DarkLotusTheme.png', './assets/VitruvianTheme.png',
  './assets/POM-2Theme.png', './assets/visuals/sources.json',
  ...['hero', 'progression', 'guides', 'quest', 'farming', 'syndicates', 'vault', 'endgame', 'live'].map(name => `./assets/visuals/${name}.webp`),
  ...['arsenal', 'mod-station', 'sanctum', 'dry-dock', 'landscapes', 'fortuna', 'workbench', 'incubator', 'isolation-vault'].map(name => `./assets/visuals/${name}.jpg`),
  './assets/visuals/archwing-flight.webp',
];
const guidePacks = ['adversary', 'zariman', 'system', 'foundation', 'advanced', 'quest', 'frame'];
const database = [
  'catalog', 'guides', 'drops', 'market', 'world', 'resource-research',
  ...guidePacks.map(name => name + '-guides'),
  ...[...guidePacks, 'procurement', 'equipment', 'catalog', 'resource'].map(name => name + '-acquisition'),
].map(name => `./data/${name}.json`);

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
