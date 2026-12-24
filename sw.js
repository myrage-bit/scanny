// Réseau d'abord, copie locale si le réseau manque.
const C = 'fil-1', CM = 'musique-1', BASE = ['./', 'index.html', 'style.css', 'app.js', 'cards.json', 'icone.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== C && n !== CM).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.url.endsWith('.m4a')) return e.respondWith(musique(e.request).catch(() => fetch(e.request)));
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
// Musique : téléchargée une seule fois, puis servie par morceaux depuis la copie locale (Safari l'exige).
async function musique(req) {
  const c = await caches.open(CM);
  let r = await c.match(req.url);
  if (!r) { r = await fetch(req.url); if (r.status !== 200) return r; await c.put(req.url, r.clone()); }
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m) return r;
  const b = await r.blob(), d = +m[1], f = Math.min(m[2] ? +m[2] : b.size - 1, b.size - 1);
  if (d > f) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${b.size}` } });
  return new Response(b.slice(d, f + 1), { status: 206, headers: { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': f - d + 1, 'Content-Range': `bytes ${d}-${f}/${b.size}` } });
}
