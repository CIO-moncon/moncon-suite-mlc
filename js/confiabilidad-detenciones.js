// ============================================================================
// js/confiabilidad-detenciones.js — MTBF, MTTR, disponibilidad y Weibull desde
// el registro de detenciones de Paradas (usa @opexcg/reliability, Apache-2.0).
// Solo cuentan las detenciones imprevistas (fallas). Planta lineal: la planta
// está detenida cuando cualquier equipo lo está (se fusionan solapes).
// ============================================================================
import { summarizeDowntime, fitWeibull } from './vendor/reliability.js?v=2026-12-25i';

const H = 3600 * 1000;

// Tiempo mínimo de operación supuesto entre dos fallas del mismo equipo el
// mismo día cuando no hay hora registrada (evita TBF = 0 y no pierde la falla).
export const MIN_OPERACION_H = 1;

function evento(d) {
  const f = String(d.fecha || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return null;
  // Hora de inicio si se registró ('HH:MM', hora de Chile); si no, mediodía de
  // Chile (UTC-3) para no cruzar el día.
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(d.hora || '').trim()) ? String(d.hora).trim() : '';
  const start = hora ? Date.parse(`${f}T${hora}:00-03:00`) : Date.parse(`${f}T15:00:00Z`);
  const horas = Math.max(0, Number(d.horas) || 0);
  return { start, end: start + horas * H, conHora: Boolean(hora) };
}

/**
 * Eventos de UN equipo en secuencia: ordenados por inicio (y por orden de
 * registro dentro del mismo día). Si una falla sin hora empieza antes de que
 * termine la anterior (mismo día), se corre al fin de la anterior más
 * MIN_OPERACION_H: así cada falla cuenta y ningún tiempo entre fallas es 0.
 */
export function secuenciaEquipo(detenciones = []) {
  const evs = detenciones
    .map((d, i) => ({ d, i, ev: evento(d) }))
    .filter((x) => x.ev)
    .sort((a, b) => a.ev.start - b.ev.start || a.i - b.i)
    .map((x) => ({ ...x.ev }));
  for (let k = 1; k < evs.length; k++) {
    const prev = evs[k - 1];
    if (evs[k].start <= prev.end) {
      const dur = evs[k].end - evs[k].start;
      evs[k].start = prev.end + MIN_OPERACION_H * H;
      evs[k].end = evs[k].start + dur;
    }
  }
  return evs;
}

/**
 * Datos de vida para Weibull: tiempo operando entre fallas (inicio_i − fin_{i−1},
 * sin el tiempo detenido) y la suspensión final (fin de la última falla →
 * cierre de la ventana, failed: false). Nunca devuelve 0 horas de falla.
 */
export function datosVidaWeibull(eventos = [], finVentanaMs) {
  const out = [];
  for (let k = 1; k < eventos.length; k++) {
    const h = (eventos[k].start - eventos[k - 1].end) / H;
    if (h > 0) out.push({ hours: h, failed: true });
  }
  const ultimo = eventos[eventos.length - 1];
  if (ultimo && Number.isFinite(finVentanaMs)) {
    const susp = (finVentanaMs - ultimo.end) / H;
    if (susp > 0) out.push({ hours: susp, failed: false });
  }
  return out;
}

/** Patrón de falla según el parámetro de forma β de Weibull. */
export function patronWeibull(beta) {
  if (!Number.isFinite(beta)) return '';
  if (beta < 0.9) return 'Mortalidad infantil (β<1): revisar montaje, arranque o calidad de repuesto';
  if (beta <= 1.1) return 'Aleatoria (β≈1): el predictivo es la mejor defensa';
  return 'Desgaste (β>1): conviene reemplazo preventivo por horas';
}

/**
 * @param lista detenciones enriquecidas (resumirDetenciones().lista)
 * @param ventana { desde: 'YYYY-MM-DD', hasta: 'YYYY-MM-DD' }
 */
export function confiabilidadDetenciones(lista = [], { desde, hasta }) {
  const ws = Date.parse(`${desde}T03:00:00Z`);
  const we = Date.parse(`${hasta}T03:00:00Z`) + 24 * H;
  const fallas = lista.filter((d) => d && d.imprevista).map((d) => ({ ...d, ev: evento(d) })).filter((d) => d.ev);
  const vacio = { failures: 0, mtbfHours: null, mttrHours: null, availability: 1 };
  if (!(we > ws)) return { planta: vacio, equipos: [] };
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  const planta = summarizeDowntime(fallas.map((d) => d.ev), { start: ws, end: we });
  const porMh = new Map();
  for (const d of fallas) {
    const mh = String(d.mh || '').toUpperCase();
    if (!porMh.has(mh)) porMh.set(mh, []);
    porMh.get(mh).push(d);
  }
  const equipos = [...porMh.entries()].map(([mh, ds]) => {
    const evs = secuenciaEquipo(ds);
    const s = summarizeDowntime(evs, { start: ws, end: we });
    const vida = datosVidaWeibull(evs, we);
    const nFallasVida = vida.filter((v) => v.failed).length;
    let fit = null;
    try { fit = nFallasVida >= 2 ? fitWeibull(vida) : null; } catch (_) { fit = null; }
    if (fit && !(Number.isFinite(fit.shape) && fit.shape > 0 && Number.isFinite(fit.scale) && fit.scale > 0)) fit = null;
    return {
      mh,
      fallas: s.failures,
      mtbfH: r1(s.mtbfHours),
      mttrH: r1(s.mttrHours),
      disponibilidadPct: Math.round(s.availability * 1000) / 10,
      beta: fit ? Math.round(fit.shape * 100) / 100 : null,
      etaH: fit ? Math.round(fit.scale) : null,
      suspensionH: vida.some((v) => !v.failed) ? Math.round(vida.find((v) => !v.failed).hours) : null,
      // Con 3+ fallas el usuario espera un patrón: si el ajuste no converge, decirlo.
      patron: fit ? patronWeibull(fit.shape) : (s.failures >= 3 ? 'β no estimable (intervalos sin dispersión suficiente)' : '')
    };
  }).sort((a, b) => b.fallas - a.fallas || a.disponibilidadPct - b.disponibilidadPct);
  return {
    planta: {
      failures: planta.failures,
      mtbfH: r1(planta.mtbfHours),
      mttrH: r1(planta.mttrHours),
      disponibilidadPct: Math.round(planta.availability * 1000) / 10
    },
    equipos
  };
}
