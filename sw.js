/* Mise en cache pour l'usage hors ligne (app installée sur l'écran d'accueil).
   Stratégie : on sert la copie en cache tout de suite, et on la rafraîchit en arrière-plan
   quand le réseau répond. Changer VERSION force le renouvellement complet du cache. */
const VERSION = 'simu-impots-2026-12-11a';
const FICHIERS = ['./', 'index.html', 'parametres.js', 'moteur.js', 'manifest.webmanifest', 'theme.css', 'survol.js',
  'icones/icone-192.png', 'icones/icone-512.png', 'icones/icone-maskable-512.png', 'icones/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c => {
    const cle = req.mode === 'navigate' ? 'index.html' : req;
    const copie = await c.match(cle, { ignoreSearch: true });
    const reseau = fetch(req, { cache: 'no-cache' }).then(r => { if (r && r.ok) c.put(cle, r.clone()); return r; }).catch(() => null);
    if (copie) { e.waitUntil(reseau); return copie; }
    return (await reseau) || new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }));
});
