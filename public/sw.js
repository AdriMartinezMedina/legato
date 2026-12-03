// Service worker de Legato: asistencia sin conexión (calendario, repertorio y partituras ya vistas).
// Todo lo cacheado puede ser privado: se borra por completo al cerrar sesión (mensaje 'clear').
const VERSION = 'v2'
// Assets del build de producción: /_nuxt/<hash>.js|css (sin subcarpetas como @fs, @vite o node_modules).
const IMMUTABLE_ASSET = /^\/_nuxt\/[\w.-]+\.(js|css|woff2?|png|svg|webp)$/
const STATIC = `legato-static-${VERSION}`
const DATA = `legato-data-${VERSION}`
const SCORES = `legato-scores-${VERSION}`
const PAGES = `legato-pages-${VERSION}`
const KEEP = [STATIC, DATA, SCORES, PAGES]

// Solo se cachean lecturas no sensibles; sociedad, facturación y autenticación quedan fuera.
const CACHEABLE_API = /^\/api\/(groups(\/[^/]+(\/(events|repertoire|communications|members)(\/[^/]+)?)?)?|notifications)\/?$/
const SCORE_FILE = /^\/api\/groups\/[^/]+\/repertoire\/[^/]+\/scores\/[^/]+\/?$/

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k)
    await self.clients.claim()
  })())
})
self.addEventListener('message', (e) => {
  if (e.data === 'clear') e.waitUntil(caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))))
})

// Notificaciones push: el servidor envía {title, body, link}.
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'Legato', body: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(d.title || 'Legato', {
    body: d.body || '', tag: d.tag || 'legato', icon: '/icon-192.png', badge: '/icon-192.png', data: { link: d.link || '/' }
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  let target = new URL('/', self.location.origin)
  try {
    const u = new URL(e.notification.data?.link || '/', self.location.origin)
    if (u.origin === self.location.origin) target = u
  } catch { /* enlace inválido: se abre la portada */ }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of wins) {
      if ('navigate' in w) { await w.navigate(target.href).catch(() => {}); return w.focus() }
    }
    return self.clients.openWindow(target.href)
  })())
})

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName)
  try {
    const res = await fetch(req)
    if (res.ok && !res.redirected) cache.put(req, res.clone())
    return res
  } catch (err) {
    const hit = await cache.match(req)
    if (hit) return hit
    throw err
  }
}
async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok) cache.put(req, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  const p = url.pathname
  // Solo ficheros del build con hash (inmutables); nunca módulos del servidor de desarrollo de Vite.
  if (IMMUTABLE_ASSET.test(p) && !url.search) return e.respondWith(cacheFirst(req, STATIC))
  if (/^\/(icon-\d+|apple-touch-icon)\.png$/.test(p)) return e.respondWith(cacheFirst(req, STATIC))
  if (SCORE_FILE.test(p)) return e.respondWith(cacheFirst(req, SCORES))
  if (p.startsWith('/api/')) {
    if (CACHEABLE_API.test(p)) e.respondWith(networkFirst(req, DATA))
    return
  }
  if (req.mode === 'navigate') e.respondWith(networkFirst(req, PAGES))
})
