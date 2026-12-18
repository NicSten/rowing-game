// Network first, so a new push shows up on the next launch. The cache keeps the game playable offline.
const CACHE = 'swing-league-v24'
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'src/app.mjs', 'src/data.mjs', 'src/sim.mjs', 'src/league.mjs', 'src/race-view.mjs', 'src/commentary.mjs', 'src/sound.mjs', 'src/share.mjs',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png']
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)) }
    return res
  }).catch(() => caches.match(e.request, { ignoreSearch: true })))
})
