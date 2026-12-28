const C = 'huercal-v2';
const F = ['./', 'index.html', 'app.js', 'config.js', 'escudo.png', 'icono-180.png', 'icono-512.png', 'manifest.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F))));
// Primero internet (para recibir cambios); sin cobertura, la copia guardada
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && u.hostname !== 'www.gstatic.com')) return;
  e.respondWith(
  fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(C).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request))
  );
});
