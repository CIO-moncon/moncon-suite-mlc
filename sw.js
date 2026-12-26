// ============================================================================
// Service Worker — PWA Terreno (Sistema CPF)
// Caché del App Shell para operación 100% offline en terreno
// ============================================================================

const CACHE_VERSION = 'moncon-suite-v2026-12-26r04g1';
// Caché aparte para librerías externas con versión fija en la URL (Firebase 10.12.0,
// Font Awesome 6.5.1, Chart.js, Leaflet): no cambian, así que no se borran al publicar.
const CDN_CACHE = 'moncon-cdn-v1';
const APP_SHELL_URLS = [
  './index.html',
  './ciclos.html',
  './hallazgos.html',
  './control-sap.html',
  './sensores-dynamox.html',
  './informes-om.html',
  './centro-operaciones.html',
  './terreno.html',
  './mapa-planta.html',
  './analisis-aceite.html',
  './espectros-ia.html',
  './mediciones-tag.html',
  './biblioteca.html',
  './fichas-equipo.html',
  './usuarios.html',
  './importar.html',
  './activos.html',
  './orbitas.html',
  './paradas.html',
  './confiabilidad.html',
  './dynamox-prueba.html',
  './manifest.webmanifest',
  './css/theme.css?v=2026-12-22i',
  './css/skin-hark.css?v=2026-12-22d',
  './css/fonts/Geist-Variable.woff2',
  './css/fonts/GeistMono-Variable.woff2',
  './css/tema-dia.css?v=2026-12-20a',
  './css/fa/fa.css?v=2026-12-22a',
  './css/fa/fa-solid-900.woff2?v=2026-12-22a',
  './assets/logo-cpf.png?v=2026-12-22a',
  './assets/login-industrial.webp',
  './assets/pancha-avatar.webp',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './js/firebase-config.js',
  './js/config-planta.js?v=2026-12-22l',
  './js/auth.js?v=2026-12-22k',
  './js/ui.js?v=2026-12-23a',
  './js/tema-dia.js?v=2026-12-22m',
  './js/tarjetas.js?v=2026-12-22f',
  './js/cache-local.js?v=2026-12-22j'
];

// Dominios externos seguros para cachear (CDNs de UI y SDK de Firebase)
const CACHEABLE_CDN_HOSTS = [
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdn.tailwindcss.com',
  'cdnjs.cloudflare.com',
  'www.gstatic.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

// Dominios que NUNCA deben interceptarse/cachearse (datos en vivo, auth y uploads)
const BYPASS_HOSTS = [
  'firebaseio.com',
  'firebasestorage.googleapis.com',
  'firebasestorage.app',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'generativelanguage.googleapis.com',
  'text.pollinations.ai',
  'api.groq.com',
  'api.cerebras.ai',
  'api.sambanova.ai',
  'router.huggingface.co',
  'openrouter.ai',
  '127.0.0.1'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => Promise.allSettled(APP_SHELL_URLS.map((url) => cache.add(url))))
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_VERSION && k !== CDN_CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Nunca interceptar tráfico de APIs de Firebase en vivo
  if (BYPASS_HOSTS.some((h) => url.hostname.endsWith(h))) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isAllowedCdn = CACHEABLE_CDN_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h));

  if (!isSameOrigin && !isAllowedCdn) return;

  // Navegación HTML: Network-First con fallback a caché offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./terreno.html')))
    );
    return;
  }

  // Librerías externas con versión en la URL: caché primero, sin volver a la red.
  if (isAllowedCdn && /\d+\.\d+\.\d+/.test(url.pathname)) {
    event.respondWith(
      caches.open(CDN_CACHE).then((cache) => cache.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(() => new Response('', { status: 503, statusText: 'Offline' }))))
        .catch(() => new Response('', { status: 503, statusText: 'Offline' }))
    );
    return;
  }

  // Assets estáticos y CDNs: Stale-While-Revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});

// Background Sync (cuando el navegador lo soporte)
self.addEventListener('sync', (event) => {
  if (event.tag === 'cpf-terreno-sync') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true, type: 'window' }).then((clients) => {
        clients.forEach((client) => client.postMessage({ type: 'TRIGGER_TERRENO_SYNC' }));
      })
    );
  }
});
