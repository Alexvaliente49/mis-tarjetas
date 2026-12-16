// Guarda la app en el móvil para que abra sin internet.
// Al cambiar cualquier archivo, sube el número de versión.
const CACHE = 'mis-tarjetas-1';
const ARCHIVOS = ['./', 'style.css', 'app.js', 'lib/bwip-js-min.js', 'lib/zxing.min.js',
  'manifest.webmanifest', 'icono-180.png', 'icono-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('mis-tarjetas-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(r => r || fetch(e.request)));
});
