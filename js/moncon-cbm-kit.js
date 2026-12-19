// ============================================================================
// js/moncon-cbm-kit.js — Kit CBM de Monitoreo de Condiciones (6 utilidades)
// ----------------------------------------------------------------------------
// 1. Armónicos por RPM (1X, 2X, 3X y GMF)
// 2. Detección de cambio de régimen (tipo ruptures)
// 3. Supresión de picos transitorios recurrentes (anti-fatiga ISA-18.2)
// 4. Kurtosis (indicador de falla incipiente de rodamientos)
// 5. Ranking de urgencia por RUL
// 6. Esquema estándar común de medición (tipo MIMOSA)
// ============================================================================

export function calcularArmonicosRpm(rpm, dientesEngrane = 0) {
  const r = Number(rpm);
  if (!Number.isFinite(r) || r <= 0) return null;
  const x1 = r / 60;
  const z = Number(dientesEngrane) || 0;
  return {
    rpm: r,
    hz1X: round(x1),
    hz2X: round(x1 * 2),
    hz3X: round(x1 * 3),
    gmfHz: z > 0 ? round(x1 * z) : null
  };
}

export function detectarCambioRegimen(valores = [], factor = 1.8) {
  const arr = valores.map(Number).filter(Number.isFinite);
  if (arr.length < 6) return { detectado: false, indice: null };
  let mejorIdx = null;
  let mejorScore = 0;
  for (let i = 2; i < arr.length - 2; i++) {
    const pre = arr.slice(0, i);
    const post = arr.slice(i);
    const mPre = media(pre);
    const mPost = media(post);
    const sd = Math.max(std(arr), 1e-6);
    const score = Math.abs(mPost - mPre) / sd;
    if (score > mejorScore) {
      mejorScore = score;
      mejorIdx = i;
    }
  }
  return {
    detectado: mejorScore >= factor,
    indice: mejorScore >= factor ? mejorIdx : null,
    score: round(mejorScore)
  };
}

export function evaluarSupresionRecurrente(valores = [], umbral = 4.5) {
  const arr = valores.map(Number).filter(Number.isFinite);
  if (arr.length < 4) return { suprimir: false, tipo: 'insuficiente' };
  const sobre = arr.map((v) => v > umbral);
  const ultimosDos = sobre.slice(-2).every(Boolean);
  const picosAislados = sobre.filter((x, i) => x && !sobre[i - 1] && !sobre[i + 1]).length;
  if (ultimosDos) return { suprimir: false, tipo: 'sostenida' };
  if (picosAislados >= 2) return { suprimir: true, tipo: 'transitorio_recurrente' };
  return { suprimir: false, tipo: 'normal' };
}

export function calcularKurtosis(valores = []) {
  const arr = valores.map(Number).filter(Number.isFinite);
  if (arr.length < 4) return null;
  const m = media(arr);
  const sd = std(arr);
  if (sd === 0) return 0;
  const k = arr.reduce((acc, v) => acc + Math.pow((v - m) / sd, 4), 0) / arr.length;
  return round(k - 3);
}

export function rankingUrgenciaRul(equipos = [], top = 10) {
  return [...(Array.isArray(equipos) ? equipos : [])]
    .filter((e) => e && typeof e === 'object' && Number.isFinite(Number(e.rulDias)))
    .sort((a, b) => Number(a.rulDias) - Number(b.rulDias))
    .slice(0, Math.max(1, top));
}

export function normalizarMedicionCbm(raw = {}) {
  const mh = String(raw.mh || raw.equipo || '').trim().toUpperCase();
  const valor = Number(String(raw.valor ?? raw.val ?? '').replace(',', '.'));
  return {
    mh,
    punto: String(raw.punto || '').trim().toUpperCase(),
    variable: String(raw.variable || 'vibracion').trim().toLowerCase(),
    valor: Number.isFinite(valor) ? valor : null,
    unidad: String(raw.unidad || 'mm/s').trim(),
    fecha: String(raw.fecha || '').trim().slice(0, 10),
    fuente: String(raw.fuente || 'manual').trim()
  };
}

function media(a) { return a.reduce((s, v) => s + v, 0) / a.length; }
function std(a) {
  const m = media(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
}
function round(n) { return Math.round(n * 1000) / 1000; }

if (typeof window !== 'undefined') {
  window.MONCON_CBM_KIT = {
    calcularArmonicosRpm,
    detectarCambioRegimen,
    evaluarSupresionRecurrente,
    calcularKurtosis,
    rankingUrgenciaRul,
    normalizarMedicionCbm
  };
}
