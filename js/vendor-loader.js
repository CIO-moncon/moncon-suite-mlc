// ============================================================================
// Cargador bajo demanda de librerías pesadas (SheetJS XLSX, Tesseract OCR,
// jsPDF y Chart.js).
// SheetJS 0.20.3 no se publica en npm/jsDelivr; su SRI está fijado localmente.
// Uso: await ensureXLSX();  /  await ensureTesseract();
// ============================================================================

const VENDORS = {
  xlsx: {
    global: 'XLSX',
    url: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    integrity: 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT'
  },
  tesseract: {
    global: 'Tesseract',
    url: 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/4.1.1/tesseract.min.js',
    integrity: 'sha384-llrj4SUC221pVa/E3xKZwmp2zd8q9ReUcs9N37u6A5pQhjiymLsQRg+1AysLVKOZ'
  },
  dexie: {
    global: 'Dexie',
    url: 'https://cdn.jsdelivr.net/npm/dexie@4.0.10/dist/dexie.min.js'
  },
  jspdf: {
    global: 'jspdf',
    url: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    integrity: 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk'
  },
  chart: {
    global: 'Chart',
    url: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js',
    integrity: 'sha384-JUh163oCRItcbPme8pYnROHQMC6fNKTBWtRG3I3I0erJkzNgL7uxKlNwcrcFKeqF'
  },
  // Leaflet.heat 1.0.1 (BSD-2-Clause): capa de mapa de calor sobre Leaflet 1.9.
  leafletHeat: {
    global: 'L',
    listo: () => !!(window.L && window.L.heatLayer),
    url: 'https://cdn.jsdelivr.net/npm/leaflet.heat@1.0.1/dist/leaflet-heat-global.js',
    integrity: 'sha384-TITVcr8hzDYAhJwHixnOsEO/8Ug9O67qMlgsTdTYkjBUt6N4xiwBPBqJbnGHAEBl'
  },
  // PhotoSwipe 5.4.4 (MIT): visor de fotos con zoom (js/visor-fotos.js).
  photoswipe: {
    global: 'PhotoSwipe',
    url: 'https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/umd/photoswipe.umd.min.js',
    integrity: 'sha384-k8EKyYcONphQ7zH4cQ0888JapXwrLTXQl/Ue1/jYgjVYahln1NWpnt2S4IC56LNh',
    cssUrl: 'https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/photoswipe.css'
  },
  // signature_pad 5.1.10 (MIT): firma a mano del inspector (js/firma-inspector.js).
  signaturePad: {
    global: 'SignaturePad',
    url: 'https://cdn.jsdelivr.net/npm/signature_pad@5.1.10/dist/signature_pad.umd.min.js',
    integrity: 'sha384-+195A0liOuNJHH63IwsjkRYg3HK8pVnRnRsVLEL0gHMFOx4/deTalWVTF3Ym4NLD'
  },
  // pdf.js 3.11.174 (Apache-2.0): lee el texto del PDF del laboratorio de aceite (js/aceite-pdf.js).
  pdfjs: {
    global: 'pdfjsLib',
    url: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    integrity: 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e'
  },
  // PptxGenJS 4.0.1 (MIT): presentación semanal en PowerPoint (js/presentacion-semanal.js).
  pptxgen: {
    global: 'PptxGenJS',
    url: 'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js',
    integrity: 'sha384-qb0Xhi7LLYpvW1HCK6oMrmDLSY9sy7vwm6ZlV6KjtrlL9yg30+YN4neTwnmX+Kp8'
  },
  // Leaflet 1.9.4 (BSD-2-Clause): mapas de Terreno. SRI publicado en leafletjs.com/download.
  leaflet: {
    global: 'L',
    url: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',
    cssUrl: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    cssIntegrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='
  },
  uplot: {
    global: 'uPlot',
    url: 'https://cdn.jsdelivr.net/npm/uplot@1.6.31/dist/uPlot.iife.min.js',
    cssUrl: 'https://cdn.jsdelivr.net/npm/uplot@1.6.31/dist/uPlot.min.css'
  }
};

const pendingLoads = new Map();
const failedAt = new Map();
const RETRY_COOLDOWN_MS = 30000;

export function loadVendor(name) {
  const cfg = VENDORS[name];
  const yaEsta = cfg.listo ? cfg.listo() : !!window[cfg.global];
  if (yaEsta) return Promise.resolve(window[cfg.global]);
  if (pendingLoads.has(name)) return pendingLoads.get(name);
  const lastFail = failedAt.get(name) || 0;
  if (lastFail && Date.now() - lastFail < RETRY_COOLDOWN_MS) {
    return Promise.reject(new Error(`La librería ${cfg.global} falló recientemente; reintenta en unos segundos.`));
  }

  const promise = new Promise((resolve, reject) => {
    if (cfg.cssUrl && !document.querySelector(`link[href="${cfg.cssUrl}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = cfg.cssUrl;
      // CORS siempre: respuesta legible (no opaca), así el SW solo guarda descargas correctas.
      link.crossOrigin = 'anonymous';
      if (cfg.cssIntegrity) link.integrity = cfg.cssIntegrity;
      document.head.appendChild(link);
    }
    const script = document.createElement('script');
    script.src = cfg.url;
    // CORS siempre (los CDN usados envían Access-Control-Allow-Origin: *): sin respuestas
    // opacas, el SW puede comprobar res.ok antes de guardar en caché.
    script.crossOrigin = 'anonymous';
    if (cfg.integrity) script.integrity = cfg.integrity;
    script.onload = () => {
      failedAt.delete(name);
      resolve(window[cfg.global]);
    };
    script.onerror = () => {
      pendingLoads.delete(name);
      failedAt.set(name, Date.now());
      script.remove();
      reject(new Error(`No se pudo cargar la librería ${cfg.global}. Revisa la conexión a Internet.`));
    };
    document.head.appendChild(script);
  });

  pendingLoads.set(name, promise);
  return promise;
}

export const ensureXLSX = () => loadVendor('xlsx');
export const ensureTesseract = () => loadVendor('tesseract');
export const ensureDexie = () => loadVendor('dexie');
export const ensureUPlot = () => loadVendor('uplot');
export const ensureLeafletHeat = () => loadVendor('leafletHeat');
export const ensureLeaflet = () => loadVendor('leaflet');

// jsPDF (~93 KB gzip) solo se descarga al exportar un PDF (js/pdf-report.js).
export const ensureJsPDF = () => loadVendor('jspdf');

// Chart.js (~68 KB gzip) se descarga la primera vez que un módulo dibuja un gráfico.
// Al quedar listo avisa con 'moncon-chart-listo' para que tv.js aplique densidad,
// tamaño de fuente y colores del tema antes de redibujar.
let chartListo = null;
export function ensureChart() {
  if (!chartListo) {
    chartListo = loadVendor('chart').then((Chart) => {
      document.dispatchEvent(new CustomEvent('moncon-chart-listo'));
      return Chart;
    }).catch((err) => {
      chartListo = null;
      throw err;
    });
  }
  return chartListo;
}

const chartRedibujos = new Map();
/**
 * true si Chart.js ya está cargado. Si no, lo descarga y, al terminar, llama una
 * sola vez a `redibujar` (se guarda el último por `clave`). Uso típico:
 *   if (!chartDisponible('ciclos-analitica', () => renderCiclosAnalytics(list))) return;
 */
export function chartDisponible(clave, redibujar) {
  if (window.Chart) return true;
  if (typeof redibujar === 'function') chartRedibujos.set(clave, redibujar);
  ensureChart().then(() => {
    const pendientes = Array.from(chartRedibujos.values());
    chartRedibujos.clear();
    pendientes.forEach((fn) => {
      try { fn(); } catch (e) { console.warn('No se pudo redibujar el gráfico:', e); }
    });
  }).catch((e) => console.warn(e && e.message ? e.message : e));
  return false;
}
