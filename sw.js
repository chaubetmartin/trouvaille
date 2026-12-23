// Réseau d'abord (les mises à jour arrivent tout de suite), cache en secours.
const CACHE = 'trouvaille-v2';
const FILES = ['./', 'style.css', 'fonts/young-serif.woff2', 'fire.js', 'config.js', 'spotify.js', 'discover.js', 'app.js', 'manifest.webmanifest', 'icons/icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    // Jamais l'adresse de retour de Spotify, qui contient un code.
    if (r.ok && !url.search) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
