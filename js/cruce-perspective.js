// ============================================================================
// js/cruce-perspective.js — Etapa 5 (Punto 59)
// ----------------------------------------------------------------------------
// Prepara dataset plano tipado y esquema de columnas para Perspective
// (Apache 2.0) cruzando Dynamox + Ciclos + Control SAP solo en vista análisis.
// ============================================================================

import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';

export const ESQUEMA_PERSPECTIVE = {
  mh: 'string',
  area: 'string',
  cicloEstado: 'string',
  sapEstado: 'string',
  dynamoxEstado: 'string',
  ultimaFecha: 'string',
  diasSinMedir: 'integer',
  riesgoScore: 'float'
};

// MH con la regla única (equipos-maestro.normalizarMh); un código que no es MH queda como venía.
function normMh(raw) {
  return normalizarMh(raw) || String(raw || '').trim().toUpperCase();
}

/**
 * Construye filas planas listas para table.load() en @finos/perspective.
 */
export function construirCrucePerspective({ ciclos = [], sap = [], dynamox = [] } = {}) {
  const map = new Map();
  const ensure = (mhRaw) => {
    const mh = normMh(mhRaw);
    if (!mh) return null;
    if (!map.has(mh)) {
      map.set(mh, {
        mh,
        area: 'S/A',
        cicloEstado: 'SIN_REGISTRO',
        sapEstado: 'SIN_ORDEN',
        dynamoxEstado: 'SIN_SENSOR',
        ultimaFecha: '',
        diasSinMedir: 0,
        riesgoScore: 0
      });
    }
    return map.get(mh);
  };

  for (const r of Array.isArray(ciclos) ? ciclos : []) {
    const row = ensure(r.mh || r.equipo);
    if (!row) continue;
    if (r.area) row.area = String(r.area).trim();
    row.cicloEstado = String(r.estado || r.cicloEstado || 'OK').trim().toUpperCase();
    if (r.fecha) row.ultimaFecha = String(r.fecha).trim();
    if (Number.isFinite(Number(r.diasSinMedir))) row.diasSinMedir = Math.max(0, Number(r.diasSinMedir));
  }

  for (const s of Array.isArray(sap) ? sap : []) {
    const row = ensure(s.mh || s.equipo);
    if (!row) continue;
    if (row.area === 'S/A' && s.area) row.area = String(s.area).trim();
    row.sapEstado = String(s.estado || s.sapEstado || 'PENDIENTE').trim().toUpperCase();
  }

  for (const d of Array.isArray(dynamox) ? dynamox : []) {
    const row = ensure(d.mh || d.equipo);
    if (!row) continue;
    if (row.area === 'S/A' && d.area) row.area = String(d.area).trim();
    row.dynamoxEstado = String(d.estado || d.dynamoxEstado || 'ACTIVO').trim().toUpperCase();
  }

  const filas = Array.from(map.values()).map((row) => {
    let score = 0;
    if (row.cicloEstado.includes('FUERA') || row.cicloEstado.includes('VENC')) score += 40;
    if (row.sapEstado.includes('FALTA') || row.sapEstado.includes('REVISAR')) score += 30;
    if (row.dynamoxEstado.includes('ALERT') || row.dynamoxEstado.includes('CRIT')) score += 30;
    score += Math.min(20, Math.round(row.diasSinMedir / 3));
    return { ...row, riesgoScore: Math.min(100, score) };
  });

  filas.sort((a, b) => b.riesgoScore - a.riesgoScore || a.mh.localeCompare(b.mh));
  return {
    motor: '@finos/perspective (Apache 2.0)',
    esquema: ESQUEMA_PERSPECTIVE,
    filas
  };
}
