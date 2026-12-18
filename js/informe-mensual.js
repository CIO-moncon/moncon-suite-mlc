// ============================================================================
// informe-mensual.js — Resumen ejecutivo mensual automático (FASE 6, ítem 57)
// ----------------------------------------------------------------------------
// Consolida cumplimiento de ruta por área, hallazgos, fallas evitadas con
// valor estimado, NOTI/CTEC al día, MTBF, trabajo planificado vs no
// planificado, backlog con antigüedad y los 10 equipos en mayor riesgo.
// ============================================================================

import { calcularIndiceSaludEquipo } from './indice-salud.js?v=2026-12-18a';

export function construirResumenMensual({
  activos = {},
  hallazgos = {},
  sapOrdenes = {},
  cruceCiclos = null,
  predictivos = {},
  valorFallaEvitadaUsd = 15000
} = {}) {
  const hallList = Object.values(hallazgos || {}).filter((h) => h && typeof h === 'object');
  const resueltos = hallList.filter((h) => ['RESUELTO', 'CERRADO', 'MITIGADO'].includes(String(h.estado || '').toUpperCase()));
  const activosHall = hallList.filter((h) => !['RESUELTO', 'CERRADO', 'MITIGADO', 'DESCARTADO'].includes(String(h.estado || '').toUpperCase()));

  const sapList = Object.values(sapOrdenes || {}).filter((o) => o && typeof o === 'object');
  const planificadas = sapList.filter((o) => String(o.tipoOrden || '').toUpperCase() !== 'CORRECTIVO').length;
  const noPlanificadas = sapList.filter((o) => String(o.tipoOrden || '').toUpperCase() === 'CORRECTIVO').length;
  const notiOk = sapList.filter((o) => ['NOTI', 'CTEC'].includes(String(o.estadoSAP || '').toUpperCase())).length;
  const ctecOk = sapList.filter((o) => String(o.estadoSAP || '').toUpperCase() === 'CTEC').length;

  const hallByMh = new Map();
  activosHall.forEach((h) => {
    const mh = String(h.equipo || '').trim().toUpperCase();
    if (!mh) return;
    if (!hallByMh.has(mh)) hallByMh.set(mh, []);
    hallByMh.get(mh).push(h);
  });

  const riesgos = Object.entries(activos || {})
    .filter(([mh, a]) => /^MH\d{3,6}[A-Z]?$/i.test(mh) && a && typeof a === 'object')
    .map(([mhRaw, a]) => {
      const mh = mhRaw.toUpperCase();
      const pred = predictivos[mh] || {};
      const salud = calcularIndiceSaludEquipo({
        nivelVibracion: String(a.criticidad || 'NORMAL').toUpperCase(),
        hallazgosAbiertos: hallByMh.get(mh) || []
      });
      return {
        mh,
        area: a.area || 'SIN ÁREA',
        indiceSalud: salud.score,
        banda: salud.banda,
        rulDias: pred.rulDias ?? null
      };
    })
    .sort((a, b) => a.indiceSalud - b.indiceSalud)
    .slice(0, 10);

  return {
    cumplimientoRutaPorArea: (cruceCiclos && cruceCiclos.porArea) || {},
    hallazgosTotales: hallList.length,
    hallazgosActivos: activosHall.length,
    fallasEvitadas: resueltos.length,
    valorEstimadoEvitadoUsd: resueltos.length * Number(valorFallaEvitadaUsd || 15000),
    sapNotiAlDia: notiOk,
    sapCtecAlDia: ctecOk,
    trabajoPlanificado: planificadas,
    trabajoNoPlanificado: noPlanificadas,
    top10Riesgo: riesgos
  };
}
