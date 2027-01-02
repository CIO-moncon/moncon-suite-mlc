// ============================================================================
// Service Worker — PWA Terreno (Sistema CPF)
// Caché del App Shell para operación 100% offline en terreno
// ============================================================================

const CACHE_VERSION = 'moncon-suite-v2027-01-02r187';
// Caché aparte para librerías externas con versión fija en la URL (Firebase 10.12.0,
// Font Awesome 6.5.1, Chart.js, Leaflet): no cambian, así que no se borran en cada
// publicación, pero la caché lleva versión propia: al subir CDN_VERSION, 'activate'
// borra las moncon-cdn-* anteriores (v1 podía guardar respuestas opacas con error).
const CDN_VERSION = 2;
const CDN_CACHE = `moncon-cdn-v${CDN_VERSION}`;
// Trozos compartidos de React/Tremor con hash de contenido en el nombre (js/tremor/react-AbC123.js):
// el mismo nombre es siempre el mismo contenido, así que van a una caché aparte que NO se borra al
// subir CACHE_VERSION. Una publicación que no cambió React no lo vuelve a descargar.
const INMUTABLE_CACHE = 'moncon-inmutable-v1';
const APP_SHELL_URLS = [
  // tremor:precarga:inicio (generado por scripts/sw-tremor.mjs, no editar a mano)
  './css/fa/fa-brands-400.woff2?v=2026-12-22a',
  './css/fa/fa-regular-400.woff2?v=2026-12-22a',
  './css/tremor.css?v=2026-12-31v3',
  './js/tema-tremor.js?v=2026-12-28b',
  './js/tremor/analisis-aceite-ui.js?v=2026-12-31t3',
  './js/tremor/arbol.js?v=2026-12-27t1',
  './js/tremor/biblioteca-ui.js?v=2026-12-27t1',
  './js/tremor/centro-operaciones-ui.js?v=2027-01-01v2',
  './js/tremor/ciclos-ui.js?v=2027-01-01v1',
  './js/tremor/comunes-D-6FOPeU.js',
  './js/tremor/confiabilidad-ui.js?v=2026-12-31v1',
  './js/tremor/control-sap-ui.js?v=2027-01-01v1',
  './js/tremor/espectros.js?v=2026-12-27t3',
  './js/tremor/fichas.js?v=2026-12-31v1',
  './js/tremor/hallazgos-ui.js?v=2027-01-02v1',
  './js/tremor/harneros.js?v=2026-12-27t1',
  './js/tremor/importar-ui.js?v=2026-12-28t1',
  './js/tremor/informes-om-ui.js?v=2026-12-27t1',
  './js/tremor/mapa-planta-ui.js?v=2026-12-27t1',
  './js/tremor/mediciones.js?v=2027-01-01v1',
  './js/tremor/paradas-ui.js?v=2026-12-31v1',
  './js/tremor/portal.js?v=2027-01-01v10',
  './js/tremor/prueba-dynamox.js?v=2026-12-27t1',
  './js/tremor/react-kKU-ek19.js',
  './js/tremor/rolldown-runtime-Dl_DZoUm.js',
  './js/tremor/seguimientos-ui.js?v=2027-01-01a',
  './js/tremor/sensores-dynamox-ui.js?v=2026-12-31t1',
  './js/tremor/tremor-DG91-JHP.js',
  './js/tremor/usuarios-ui.js?v=2026-12-27t1',
  './js/aceite-cambios-sap-core.js?v=2026-12-31m1',
  './js/aceite-ocr.js?v=2026-12-18a',
  './js/aceite-pdf.js?v=2026-12-30v1',
  './js/aceite-tendencias-core.js?v=2026-12-31m2',
  './js/alarmas-isa18.js?v=2026-12-28c',
  './js/amenazas-semanal-core.js?v=2027-01-01v1',
  './js/analisis-aceite.js?v=2027-01-02v1',
  './js/arbol-activos-core.js?v=2026-12-30v2',
  './js/arbol-activos.js?v=2027-01-02v1',
  './js/archivos-subidos.js?v=2026-12-30v1',
  './js/biblioteca-componentes-ui.js?v=2026-12-27tw4',
  './js/biblioteca-componentes.js?v=2026-12-20b',
  './js/biblioteca-contenido.js?v=2026-12-07g',
  './js/biblioteca-rodamientos-dimensiones.js?v=2026-12-20a',
  './js/biblioteca-simulador.js?v=2026-12-27tw4',
  './js/biblioteca-tecnica.js?v=2026-12-27tw4',
  './js/bitacora-sap-core.js?v=2027-01-01av2',
  './js/centro-operaciones.js?v=2027-01-02v3',
  './js/ciclos-guardado.js?v=2026-12-28c',
  './js/ciclos-import-core.js?v=2026-12-30v1',
  './js/ciclos-seguimientos-core.js?v=2027-01-01v1',
  './js/ciclos-seguimientos.js?v=2027-01-01v1',
  './js/ciclos-tracker.js?v=2026-12-20a',
  './js/ciclos.js?v=2027-01-02v1',
  './js/confiabilidad-detenciones.js?v=2026-12-26a',
  './js/confiabilidad.js?v=2027-01-02v1',
  './js/control-sap.js?v=2027-01-02v1',
  './js/cursor-sync.js?v=2026-12-20a',
  './js/diagnostico-espectral-ui.js?v=2026-12-30v1',
  './js/diagnostico-espectral.js?v=2026-12-26d',
  './js/dynamox-prueba-ejemplo.js?v=2026-12-22a',
  './js/dynamox-prueba.js?v=2027-01-02v1',
  './js/dynamox-tendencias-core.js?v=2026-12-30v1',
  './js/dynamox.js?v=2027-01-02v1',
  './js/emergente-registro-core.js?v=2026-12-30v1',
  './js/emergente-registro.js?v=2027-01-01v3',
  './js/enlaces-equipo-core.js?v=2027-01-01v2',
  './js/enlaces-equipo.js?v=2027-01-01v2',
  './js/espectros-frecuencias.js?v=2026-12-18a',
  './js/espectros-ia.js?v=2027-01-02v1',
  './js/estadistica-robusta-core.js?v=2026-12-31m1',
  './js/fichas-equipo.js?v=2027-01-02v1',
  './js/filas-por-tandas.js?v=2026-12-22a',
  './js/firma-inspector.js?v=2026-12-30v1',
  './js/forma-onda-almacen.js?v=2026-12-26a',
  './js/forma-onda-diagnostico.js?v=2026-12-28c',
  './js/forma-onda-lectores.js?v=2026-12-26a',
  './js/forma-onda-ui.js?v=2026-12-30v1',
  './js/grupo-mediana-core.js?v=2027-01-01v1',
  './js/grupo-mediana-ui.js?v=2027-01-02v1',
  './js/hallazgos-fotos-migracion.js?v=2027-01-02v2',
  './js/hallazgos-orden.js?v=2026-12-31h3',
  './js/hallazgos-pdf-core.js?v=2027-01-02v1',
  './js/hallazgos-seguimiento.js?v=2027-01-01v1',
  './js/hallazgos-seguridad.js?v=2027-01-02v2',
  './js/hallazgos-terreno-bridge.js?v=2027-01-02v2',
  './js/hallazgos-vista.js?v=2027-01-01v1',
  './js/hallazgos.js?v=2027-01-02v3',
  './js/historial-contador-core.js?v=2026-12-26a',
  './js/historial-contador.js?v=2026-12-30v2',
  './js/import-actualizacion-core.js?v=2026-12-30v1',
  './js/import-incremental.js?v=2026-12-30v2',
  './js/import-ui.js?v=2026-12-30v2',
  './js/importar-cola.js?v=2026-12-28f',
  './js/importar-detector.js?v=2026-12-28c',
  './js/importar-tendencias.js?v=2027-01-02v1',
  './js/importar.js?v=2027-01-02v1',
  './js/informe-gestion-core.js?v=2026-12-26a',
  './js/informe-gestion.js?v=2027-01-01v1',
  './js/informe-mensual.js?v=2027-01-01v6',
  './js/informes-om-core.js?v=2027-01-01v1',
  './js/informes-om.js?v=2027-01-02v1',
  './js/intervenciones-core.js?v=2026-12-30v3',
  './js/intervenciones-ui.js?v=2026-12-30v2',
  './js/kpi-tendencia-portal.js?v=2026-12-29a',
  './js/kpi-tendencia.js?v=2026-12-20a',
  './js/libro-excel.js?v=2026-12-28c',
  './js/linea-tiempo-core.js?v=2027-01-02v1',
  './js/lubricante-grado-core.js?v=2026-12-31m1',
  './js/mapa-planta.js?v=2027-01-02v1',
  './js/mediciones-tag-graficos-core.js?v=2027-01-01v2',
  './js/mediciones-tag.js?v=2027-01-02v1',
  './js/moncon-cbm-kit.js',
  './js/motores-centro-core.js?v=2027-01-01v9',
  './js/movimiento-core.js?v=2027-01-02v1',
  './js/orbitas-core.js?v=2026-12-26a',
  './js/orbitas.js?v=2027-01-01v1',
  './js/pancha-admin.js?v=2026-12-30v2',
  './js/pancha-propuestas.js?v=2027-01-02v1',
  './js/paradas.js?v=2027-01-02v1',
  './js/pdf-diferido.js?v=2027-01-01v1',
  './js/pdf-fotos.js?v=2027-01-02v1',
  './js/pdf-report.js?v=2027-01-01v1',
  './js/portal-clima-reloj.js?v=2027-01-02v1',
  './js/portal-controlador.js?v=2027-01-02v1',
  './js/portal-heatmap-core.js?v=2027-01-01v1',
  './js/portal-heatmap.js?v=2027-01-02v2',
  './js/portal-moncon-pro.js?v=2027-01-02v1',
  './js/presentacion-semanal-core.js?v=2026-12-26a',
  './js/presentacion-semanal.js?v=2026-12-30v2',
  './js/progreso-carga.js?v=2026-12-28c',
  './js/puntos-equipo-core.js?v=2026-12-30v1',
  './js/rango-url.js?v=2026-12-20a',
  './js/resumen-equipo-core.js?v=2027-01-01v1',
  './js/rtdb-lectura.js?v=2027-01-02v1',
  './js/rul-robusto-core.js?v=2026-12-31m1',
  './js/salud-activo-core.js?v=2027-01-01v5',
  './js/salud-guardada-config.js?v=2027-01-01v3',
  './js/salud-guardada-core.js?v=2027-01-02v1',
  './js/sap-upsert-core.js?v=2026-12-26ay',
  './js/seguimientos-core.js?v=2027-01-01av1',
  './js/seguimientos-integracion-core.js?v=2027-01-01bv1',
  './js/seguimientos-migracion-core.js?v=2027-01-01bv1',
  './js/seguimientos-sugerencias-core.js?v=2027-01-01a',
  './js/seguimientos.js?v=2027-01-02v1',
  './js/severidad-tag-core.js?v=2027-01-01a',
  './js/tribologia-core.js?v=2026-12-31v1',
  './js/tv.js?v=2026-12-28c',
  './js/usuarios-admin.js?v=2027-01-02v1',
  './js/vendor/reliability.js?v=2026-12-25i',
  './js/vibracion-global-core.js?v=2026-12-31m1',
  './js/visor-fotos.js?v=2026-12-30v1',
  './js/workers/excel-import.worker.js?v=2026-12-28a',
  './js/workers/forma-onda-core.js?v=2026-12-28c',
  './js/workers/forma-onda.worker.js?v=2026-12-30v1',
  './js/workers/libro-excel.worker.js?v=2026-12-26ax',
  // tremor:precarga:fin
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
  './seguimientos.html',
  './confiabilidad.html',
  './dynamox-prueba.html',
  './manifest.webmanifest',
  './css/fonts/Geist-Variable.woff2',
  './css/fonts/GeistMono-Variable.woff2',
  './css/fa/fa.css?v=2026-12-22a',
  './css/fa/fa-solid-900.woff2?v=2026-12-22a',
  './assets/logo-cpf.png?v=2026-12-27ox',
  './assets/logo-cpf.png', // lo pide la puerta de login (config-planta) sin ?v=
  './assets/login-industrial.webp',
  './assets/pancha-avatar.webp',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './js/firebase-config.js',
  './js/config-planta.js?v=2026-12-30v2',
  './js/auth.js?v=2026-12-30v1',
  './js/ui.js?v=2027-01-02v2',
  './js/cache-local.js?v=2026-12-22j',
  // Terreno completo sin red: todo el grafo de terreno.html con su ?v= exacto
  // (tests/auditoria-general.test.mjs falla si falta uno).
  './css/tailwind.min.css?v=2027-01-02v1',
  './js/audit.js?v=2026-12-06l',
  './js/terreno.js?v=2027-01-02v2',
  './js/utils.js?v=2026-12-22f',
  './js/paleta-comandos.js?v=2026-12-28c',
  './js/pancha-widget.js?v=2027-01-02v1',
  './js/recorrido-novedades.js?v=2026-12-22f',
  './js/terreno-db.js?v=2026-12-30v1',
  './js/terreno-media.js?v=2026-12-30v2',
  './js/terreno-sync.js?v=2027-01-02v2',
  './js/terreno-media-core.js?v=2027-01-02v1',
  './js/fotos-rtdb-core.js?v=2027-01-02v2',
  './js/cloudinary-core.js?v=2026-12-30v1',
  './js/terreno-originales.js?v=2027-01-02v1',
  './js/termografia-universal.js?v=2026-12-26r31',
  './js/faena-context.js?v=2026-12-22g',
  './js/paleta-comandos-core.js?v=2026-12-26a',
  './js/pancha-router.js?v=2026-12-30v2',
  './js/pancha-chat-core.js?v=2026-12-27tw4',
  './js/storage-diferido.js?v=2026-12-22a',
  './js/fichas-fotos.js?v=2026-12-30v2',
  './js/fichas-fotos-core.js?v=2026-12-28c',
  './js/ciclos-sync.js?v=2027-01-01v3',
  './js/umbrales-norma.js?v=2026-12-26r31',
  './js/faenas/mlc.js?v=2026-12-22g',
  './js/faenas/plantilla-nueva-faena.js?v=2026-12-22g',
  './js/pancha-especialistas.js?v=2026-12-30v2',
  './js/semana-pms.js?v=2026-12-26a',
  './js/import-incremental-core.js?v=2026-12-28c',
  './js/ciclos-indice.js?v=2027-01-01v2',
  './js/faenas/mlc-equipos.js?v=2026-12-22g',
  './js/dynamox-core.js?v=2027-01-01v1',
  './js/fechas-excel.js?v=2026-12-26by',
  // Helpers de reportes (WhatsApp y PDF), puros y compartidos por varios módulos
  './js/wa-texto.js?v=2027-01-01v1',
  './js/formato-cl.js?v=2026-12-28c',
  './js/vendor-loader.js?v=2026-12-30v1',
  './js/detenciones-equipo.js?v=2027-01-01v1',
  './js/reportes-wa.js?v=2027-01-01v3',
  // Chat de PanchItA con herramientas (se cargan al primer mensaje)
  './js/pancha-contexto.js?v=2026-12-26a',
  './js/pancha-acciones.js?v=2026-12-26a',
  './js/pancha-agente-chat.js?v=2026-12-26a',
  './js/pancha-rtdb-chat.js?v=2026-12-30v1',
  './js/pancha-herramientas-chat.js?v=2027-01-02v1',
  './js/biblioteca-rodamientos-datos.js?v=2026-12-20a',
  './js/centro-360-core.js?v=2027-01-01v9',
  './js/kpis-compartidos-core.js?v=2027-01-01v2',
  './js/cruce-ciclos-sap.js?v=2027-01-01v3',
  './js/paradas-core.js?v=2027-01-01v4',
  './js/confiabilidad-core.js?v=2026-12-28c',
  './js/fichas-equipo-core.js?v=2026-12-28c',
  './js/limites-equipo-core.js?v=2026-12-26b',
  './js/decision-rul.js?v=2027-01-01v3',
  './js/anomalia-dynamox.js?v=2026-12-27tw4',
  './js/rtdb-lectura-core.js?v=2027-01-02v1',
  './js/rtdb-sync-core.js?v=2027-01-01v1',
  './js/buscador-equipos.js?v=2027-01-01v1',
  // Bajo demanda (velocidad 2): el portal importa el generador PPTX al pedirlo; se
  // precarga igual para que el PowerPoint funcione sin red.
  './js/amenazas-pptx.js?v=2027-01-01v9',
  './js/indice-salud.js?v=2027-01-01v1',
  './js/equipos-maestro.js?v=2027-01-01v1',
  './js/vendor/minisearch.js?v=7.2.0'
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
  // Cloudinary: la subida (POST) nunca pasa por aquí, y las fotos se dejan a la caché HTTP del
  // navegador (Cloudinary responde max-age=2592000, immutable). No se guardan en Cache Storage:
  // un <img> trae respuestas opacas, que el navegador cuenta como varios MB cada una.
  'api.cloudinary.com',
  'res.cloudinary.com',
  '127.0.0.1'
];

// Rutas (pathname) de los trozos con hash: los de js/tremor/ que la lista precarga sin ?v=.
const BASE_SW = (self.location && self.location.href) || `${self.location.origin}/sw.js`;
const RUTAS_INMUTABLES = new Set(APP_SHELL_URLS
  .filter((u) => u.startsWith('./js/tremor/') && !u.includes('?'))
  .map((u) => new URL(u, BASE_SW).pathname));
const esInmutable = (url) => url.origin === self.location.origin && RUTAS_INMUTABLES.has(url.pathname);

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.all([caches.open(CACHE_VERSION), caches.open(INMUTABLE_CACHE)])
    .then(([cache, inmutable]) => Promise.allSettled(APP_SHELL_URLS.map(async (url) => {
      // cache: 'reload' salta la caché HTTP del navegador: la precarga de una versión nueva
      // nunca guarda una copia vieja que el servidor (o un proxy) haya dejado en disco.
      if (!esInmutable(new URL(url, BASE_SW))) return cache.add(new Request(url, { cache: 'reload' }));
      // Ya guardado por una versión anterior: mismo nombre = mismo contenido, no se descarga.
      if (await inmutable.match(url)) return undefined;
      return inmutable.add(new Request(url, { cache: 'reload' }));
    }))));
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
        keys.filter((k) => k !== CACHE_VERSION && k !== CDN_CACHE && k !== INMUTABLE_CACHE).map((k) => caches.delete(k))
      ))
      // Trozos con hash que ya no usa ninguna página: se sueltan para no acumular versiones viejas.
      .then(() => caches.open(INMUTABLE_CACHE))
      .then((c) => c.keys().then((reqs) => Promise.all(reqs
        .filter((r) => !esInmutable(new URL(r.url)))
        .map((r) => c.delete(r)))))
      .catch(() => {}) // la limpieza es opcional: nunca impide activar el SW nuevo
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

  // Trozos React/Tremor con hash: caché primero (no cambian nunca con el mismo nombre).
  if (esInmutable(url)) {
    event.respondWith(
      caches.open(INMUTABLE_CACHE).then((cache) => cache.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      })))
        .catch(() => caches.match(req).then((hit) => hit || new Response('', { status: 503, statusText: 'Offline' })))
    );
    return;
  }

  // Módulos propios con ?v= (./js/x.js?v=2026-12-30v1): caché primero. Cada cambio publica una
  // ?v= nueva (scripts/version-cambia.mjs lo exige), o sea, una URL nueva que no está en caché y
  // se pide a la red; la misma ?v= es siempre el mismo contenido. Antes se revalidaban en cada
  // carga (~400 KB por página). La copia se guarda en la caché de la versión, que 'activate'
  // borra al publicar: nada queda para siempre.
  if (isSameOrigin && url.searchParams.has('v')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })).catch(() => caches.match(req).then((hit) => hit || new Response('', { status: 503, statusText: 'Offline' })))
    );
    return;
  }

  // Librerías externas con versión en la URL: caché primero, sin volver a la red.
  if (isAllowedCdn && /\d+\.\d+\.\d+/.test(url.pathname)) {
    event.respondWith(
      caches.open(CDN_CACHE).then((cache) => cache.match(req).then((hit) => hit || fetch(req).then((res) => {
        // Solo respuestas correctas y legibles: una opaca puede ser un 404/500 y quedaría para siempre.
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => new Response('', { status: 503, statusText: 'Offline' }))))
        .catch(() => new Response('', { status: 503, statusText: 'Offline' }))
    );
    return;
  }

  // Assets estáticos sin ?v= y CDNs: Stale-While-Revalidate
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
