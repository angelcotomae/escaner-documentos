/* Service Worker: guarda la app y las librerías para abrirla rápido y sin conexión.
 * Estrategia: responde con lo guardado y actualiza en segundo plano.
 * Los envíos a Google Drive (POST) nunca se guardan ni se tocan. */
const CACHE = 'escaner-v3';
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/styles.css',
  'js/app.js', 'js/scanner.js', 'js/cropEditor.js', 'js/stampLayer.js',
  'js/signatures.js', 'js/pdf.js', 'js/drive.js',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(req);
    const net = fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    }).catch(() => hit || (req.mode === 'navigate' ? cache.match('index.html') : undefined));
    return hit || net;
  }));
});
