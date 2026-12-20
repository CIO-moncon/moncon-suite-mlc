// ============================================================================
// js/rango-url.js — Rango de tiempo único de la página, guardado en la URL.
// ----------------------------------------------------------------------------
// Idea del selector de tiempo de Grafana (solo el concepto; sin código de
// Grafana): un único control que aplica a todos los gráficos de la página y
// viaja en la URL (?rango=7d o ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD) para poder
// compartir el enlace. Lógica pura, sin DOM.
// ============================================================================

// Valor en la URL ↔ preset interno de Centro de Operaciones, con su ventana en
// días contada desde la última medición disponible (no desde "ahora").
export const PRESETS_RANGO = Object.freeze({
  '24h': { preset: '24h', dias: 1, etiqueta: 'Últimas 24 h' },
  '7d': { preset: '7d', dias: 7, etiqueta: 'Últimos 7 días' },
  '30d': { preset: '1m', dias: 31, etiqueta: 'Últimos 30 días' },
  '90d': { preset: '3m', dias: 92, etiqueta: 'Últimos 90 días' },
  '6m': { preset: '6m', dias: 183, etiqueta: 'Últimos 6 meses' },
  '12m': { preset: '12m', dias: 365, etiqueta: 'Último año' },
  ult6: { preset: 'last6', dias: null, etiqueta: 'Últimas 6 med.' },
  ult12: { preset: 'last12', dias: null, etiqueta: 'Últimas 12 med.' },
  todo: { preset: 'all', dias: null, etiqueta: 'Todo el historial' }
});

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function esIsoValida(s) {
  if (!ISO_RE.test(String(s || ''))) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Valor de URL para un preset interno ('1m' → '30d'); null si no existe. */
export function valorUrlDePreset(preset) {
  const k = Object.keys(PRESETS_RANGO).find((key) => PRESETS_RANGO[key].preset === preset);
  return k || null;
}

/** Días de ventana de un preset interno, o null si no es por días. */
export function diasDePreset(preset) {
  const k = valorUrlDePreset(preset);
  return k ? PRESETS_RANGO[k].dias : null;
}

/** Etiqueta legible de un preset interno. */
export function etiquetaDePreset(preset) {
  const k = valorUrlDePreset(preset);
  return k ? PRESETS_RANGO[k].etiqueta : PRESETS_RANGO.todo.etiqueta;
}

/**
 * Lee el rango desde la query de la URL.
 * - ?desde=/?hasta= válidos ganan y dejan preset 'all' (rango personalizado);
 *   si vienen invertidos se ordenan.
 * - ?rango= con un valor conocido da su preset.
 * Devuelve null cuando la URL no trae un rango válido.
 */
export function leerRangoDeUrl(search) {
  const q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  let from = esIsoValida(q.get('desde')) ? q.get('desde') : '';
  let to = esIsoValida(q.get('hasta')) ? q.get('hasta') : '';
  if (from || to) {
    if (from && to && from > to) [from, to] = [to, from];
    return { preset: 'all', from, to };
  }
  const r = String(q.get('rango') || '').trim().toLowerCase();
  if (r && PRESETS_RANGO[r]) return { preset: PRESETS_RANGO[r].preset, from: '', to: '' };
  return null;
}

/**
 * Devuelve la query (con "?" o vacía) que representa el rango, conservando el
 * resto de parámetros. 'all' sin fechas no escribe nada (URL limpia).
 */
export function escribirRangoEnUrl(search, { preset = 'all', from = '', to = '' } = {}) {
  const q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  q.delete('rango');
  q.delete('desde');
  q.delete('hasta');
  if (esIsoValida(from) || esIsoValida(to)) {
    if (esIsoValida(from)) q.set('desde', from);
    if (esIsoValida(to)) q.set('hasta', to);
  } else if (preset && preset !== 'all') {
    const v = valorUrlDePreset(preset);
    if (v) q.set('rango', v);
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}
