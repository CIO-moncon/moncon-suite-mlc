// ============================================================================
// js/detenciones-equipo.js — Lector compartido de las detenciones de Paradas
// (moncon_paradas_v1/detenciones) por equipo MH. Módulo puro (sin Firebase).
// Antes solo Paradas las leía: una falla registrada ahí no llegaba a la línea
// de tiempo, al índice de salud, al dictamen, a Bad Actors ni a Confiabilidad.
// MH normalizado con normalizarCodigoMh ("MH 2783", "mh2783" → MH2783).
// ============================================================================
import { normalizarCodigoMh } from './equipos-maestro.js?v=2026-12-26r30';

/** Ventana por defecto para "detención reciente" en el dictamen y Bad Actors. */
export const DIAS_DETENCION_RECIENTE = 90;
/** Ventana del índice de salud (una falla pesa en la salud del equipo un mes). */
export const DIAS_DETENCION_SALUD = 30;

const soloFecha = (s) => {
  const f = String(s || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : '';
};

export function restarDiasIso(iso, dias) {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - dias);
  return t.toISOString().slice(0, 10);
}

/**
 * Lista normalizada (más reciente primero). Mantiene los campos originales y
 * agrega id, mh normalizado, fecha 'YYYY-MM-DD', horas ≥ 0, imprevista y catastrofica.
 * @param raw objeto { id: detencion } o lista
 */
export function listaDetenciones(raw = {}, { desde = '', hasta = '9999-12-31' } = {}) {
  const arr = Array.isArray(raw)
    ? raw.map((d, i) => (d && typeof d === 'object' ? { id: d.id || String(i), ...d } : null))
    : Object.entries(raw || {}).map(([id, d]) => (d && typeof d === 'object' ? { id, ...d } : null));
  return arr
    .filter(Boolean)
    .map((d) => {
      const fecha = soloFecha(d.fecha);
      const imprevista = String(d.tipo || '').trim().toUpperCase() !== 'PLANIFICADA';
      return {
        ...d,
        mh: normalizarCodigoMh(d.mh),
        fecha,
        horas: Math.max(0, Number(d.horas) || 0),
        imprevista,
        catastrofica: imprevista && Boolean(d.catastrofica)
      };
    })
    .filter((d) => d.mh && d.fecha && d.fecha >= desde && d.fecha <= hasta)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** Detenciones de un equipo (planificadas e imprevistas), más reciente primero. */
export function detencionesDeEquipo(raw, mh, ventana = {}) {
  const m = normalizarCodigoMh(mh);
  if (!m) return [];
  return listaDetenciones(raw, ventana).filter((d) => d.mh === m);
}

/** Solo las imprevistas de un equipo en los últimos `dias` hasta `hoy` (incluido). */
export function imprevistasRecientes(raw, mh, hoy, dias = DIAS_DETENCION_RECIENTE) {
  return detencionesDeEquipo(raw, mh, { desde: restarDiasIso(hoy, dias), hasta: hoy }).filter((d) => d.imprevista);
}

/**
 * Conteo de imprevistas por MH en la ventana.
 * @returns Map(mh → { imprevistas, catastroficas, horas, ultima })
 */
export function resumenImprevistasPorMh(raw, ventana = {}) {
  const out = new Map();
  for (const d of listaDetenciones(raw, ventana)) {
    if (!d.imprevista) continue;
    const r = out.get(d.mh) || { imprevistas: 0, catastroficas: 0, horas: 0, ultima: '' };
    r.imprevistas += 1;
    if (d.catastrofica) r.catastroficas += 1;
    r.horas = Math.round((r.horas + d.horas) * 10) / 10;
    if (d.fecha > r.ultima) r.ultima = d.fecha;
    out.set(d.mh, r);
  }
  return out;
}
