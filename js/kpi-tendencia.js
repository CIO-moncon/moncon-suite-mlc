// ============================================================================
// js/kpi-tendencia.js — Lógica pura de minitendencia y cambio vs. periodo
// anterior para los KPI del portal.
// ----------------------------------------------------------------------------
// Idea de diseño inspirada en las tarjetas KPI de Tremor (Apache-2.0); el código
// es propio. No toca la RTDB: las instantáneas diarias viven solo en
// localStorage del dispositivo y la vista no muestra nada hasta tener 2 puntos.
// ============================================================================

export const CLAVE_INSTANTANEAS_KPI = 'moncon_kpi_instantaneas_v1';
export const DIAS_RETENCION_KPI = 120;
export const PUNTOS_SPARKLINE = 8;

const DIA_MS = 86400000;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function isoAMs(iso) {
  return ISO_RE.test(String(iso || '')) ? Date.parse(`${iso}T00:00:00Z`) : NaN;
}

/** Fecha local YYYY-MM-DD (no UTC) para agrupar una instantánea por día. */
export function fechaLocalIso(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Convierte el texto visible de un KPI en número.
 * Acepta formato es-CL ("1.380", "87,5 %") y punto decimal ("87.5%").
 * Devuelve null para vacío, "—" o texto sin cifra.
 */
export function parsearValorKpi(texto) {
  let t = String(texto == null ? '' : texto).trim().replace(/[%\s\u00a0]/g, '');
  if (!t || !/\d/.test(t)) return null;
  if (!/^[-−]?[\d.,]+$/.test(t)) return null;
  t = t.replace('−', '-');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Agrega o reemplaza la instantánea del día para un KPI y poda lo antiguo.
 * hist: { [id]: [[fechaIso, valor], ...] } — devuelve un objeto nuevo.
 */
export function registrarInstantanea(hist, id, fechaIso, valor, retencionDias = DIAS_RETENCION_KPI) {
  const base = (hist && typeof hist === 'object') ? hist : {};
  const out = { ...base };
  if (!id || !ISO_RE.test(String(fechaIso || '')) || !Number.isFinite(valor)) return out;
  const corte = isoAMs(fechaIso) - retencionDias * DIA_MS;
  const previa = Array.isArray(base[id]) ? base[id] : [];
  const serie = previa
    .filter((p) => Array.isArray(p) && ISO_RE.test(String(p[0])) && Number.isFinite(p[1]) && p[0] !== fechaIso && isoAMs(p[0]) >= corte)
    .concat([[fechaIso, valor]])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  out[id] = serie;
  return out;
}

/** Últimos n puntos [[fecha, valor]] de un KPI. */
export function serieKpi(hist, id, n = PUNTOS_SPARKLINE) {
  const s = hist && Array.isArray(hist[id]) ? hist[id] : [];
  return s.slice(-Math.max(1, n));
}

/**
 * Cambio del último valor frente al periodo anterior.
 * Usa el punto más reciente con al menos `diasPeriodo` días de antigüedad
 * («vs. semana pasada»); si aún no existe, el punto anterior («vs. ayer» /
 * «vs. hace N d»). Devuelve null con menos de 2 puntos.
 */
export function calcularDelta(serie, { diasPeriodo = 7 } = {}) {
  const s = (Array.isArray(serie) ? serie : []).filter((p) => Array.isArray(p) && Number.isFinite(isoAMs(p[0])) && Number.isFinite(p[1]));
  if (s.length < 2) return null;
  const ultimo = s[s.length - 1];
  const tUlt = isoAMs(ultimo[0]);
  let ref = null;
  for (let i = s.length - 2; i >= 0; i--) {
    if (tUlt - isoAMs(s[i][0]) >= diasPeriodo * DIA_MS) { ref = s[i]; break; }
  }
  let etiqueta;
  if (ref) {
    etiqueta = diasPeriodo === 7 ? 'vs. semana pasada' : `vs. hace ${diasPeriodo} d`;
  } else {
    ref = s[s.length - 2];
    const dias = Math.round((tUlt - isoAMs(ref[0])) / DIA_MS);
    etiqueta = dias <= 1 ? 'vs. ayer' : `vs. hace ${dias} d`;
  }
  const delta = Math.round((ultimo[1] - ref[1]) * 10) / 10;
  return { delta, etiqueta, desde: ref[0], hasta: ultimo[0] };
}

/** "+3", "−2,5" o "sin cambio". */
export function formatearDelta(delta) {
  if (!Number.isFinite(delta)) return '';
  if (delta === 0) return 'sin cambio';
  const abs = Math.abs(delta).toLocaleString('es-CL', { maximumFractionDigits: 1 });
  return `${delta > 0 ? '+' : '−'}${abs}`;
}

/**
 * Tono del cambio: 'bien' / 'mal' solo si el sentido del KPI es claro;
 * en otro caso (o sin cambio) 'neutro'.
 */
export function tonoDelta(delta, sentido = 'neutro') {
  if (!Number.isFinite(delta) || delta === 0) return 'neutro';
  if (sentido === 'mas-es-mejor') return delta > 0 ? 'bien' : 'mal';
  if (sentido === 'menos-es-mejor') return delta < 0 ? 'bien' : 'mal';
  return 'neutro';
}

/** Trazo SVG (atributo d) de una minitendencia en un lienzo ancho×alto. */
export function rutaSparkline(valores, ancho = 64, alto = 16, margen = 1.5) {
  const v = (Array.isArray(valores) ? valores : []).filter(Number.isFinite);
  if (v.length < 2) return '';
  const min = Math.min(...v);
  const max = Math.max(...v);
  const rango = max - min || 1;
  const paso = (ancho - margen * 2) / (v.length - 1);
  return v.map((y, i) => {
    const px = margen + i * paso;
    const py = max === min ? alto / 2 : margen + (1 - (y - min) / rango) * (alto - margen * 2);
    return `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
  }).join(' ');
}
