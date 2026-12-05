// Offline support. Raise CACHE_VERSION with every release so devices pick up the new files.
const CACHE_VERSION = 'aloha-honey-0.3.3';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/tokens.css', 'css/app.css', 'assets/logo.png', 'assets/floral.png', 'assets/icon-180.png', 'assets/icon-512.png',
  'js/app.js', 'js/nav.js', 'js/ui.js', 'js/db.js', 'js/logic.js', 'js/seed.js', 'js/weather.js', 'js/advisor.js', 'js/sync.js',
  'js/views/parts.js', 'js/views/today.js', 'js/views/hives.js', 'js/views/inspect.js', 'js/views/tasks.js', 'js/views/map.js', 'js/views/more.js'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('open-meteo.com') || url.hostname === 'api.github.com') return; // the app keeps its own forecast copy
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && (url.origin === location.origin || url.hostname.includes('fonts.g'))) { const copy = res.clone(); caches.open(CACHE_VERSION).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
