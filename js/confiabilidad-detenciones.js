// ============================================================================
// js/confiabilidad-detenciones.js — MTBF, MTTR, disponibilidad y Weibull desde
// el registro de detenciones de Paradas (usa @opexcg/reliability, Apache-2.0).
// Solo cuentan las detenciones imprevistas (fallas). Planta lineal: la planta
// está detenida cuando cualquier equipo lo está (se fusionan solapes).
// ============================================================================
import { summarizeDowntime, timeBetweenFailures, fitWeibull } from './vendor/reliability.js?v=2026-12-25i';

const H = 3600 * 1000;

function evento(d) {
  const f = String(d.fecha || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return null;
  // Sin hora registrada: se asume mediodía de Chile (UTC-3) para no cruzar el día
  const start = Date.parse(`${f}T15:00:00Z`);
  const horas = Math.max(0, Number(d.horas) || 0);
  return { start, end: start + horas * H };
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
    const s = summarizeDowntime(ds.map((d) => d.ev), { start: ws, end: we });
    const tbf = timeBetweenFailures(ds.map((d) => d.ev.start));
    const fit = tbf.length >= 2 ? fitWeibull(tbf) : null;
    return {
      mh,
      fallas: s.failures,
      mtbfH: r1(s.mtbfHours),
      mttrH: r1(s.mttrHours),
      disponibilidadPct: Math.round(s.availability * 1000) / 10,
      beta: fit ? Math.round(fit.shape * 100) / 100 : null,
      etaH: fit ? Math.round(fit.scale) : null,
      patron: fit ? patronWeibull(fit.shape) : ''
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
