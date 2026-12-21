// SDG Launcher — service worker : launcher et jeu disponibles hors ligne
const SHELL = 'sdg-shell-v2';
const SHELL_FILES = ['./', 'index.html', 'launcher/style.css', 'launcher/app.js', 'launcher/fond.jpg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon.png', 'icons/logo.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // version en ligne : toujours le réseau
  if (url.pathname.endsWith('/version.json')) return;
  // fichiers du jeu : d'abord la version installée par le launcher
  if (url.pathname.includes('/jeu/')) {
    e.respondWith(caches.match(url.origin + url.pathname).then((hit) => hit || fetch(req)));
    return;
  }
  // launcher : réseau d'abord (pour avoir la dernière version), sinon le cache
  e.respondWith(fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(SHELL).then((c) => c.put(req, cp)); } return r; }).catch(() => caches.match(req, { ignoreSearch: true }).then((h) => h || caches.match('index.html'))));
});
