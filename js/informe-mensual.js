// ============================================================================
// informe-mensual.js — Resumen ejecutivo mensual automático (FASE 6, ítem 57)
// ----------------------------------------------------------------------------
// Consolida cumplimiento de ruta por área, hallazgos, fallas evitadas con
// valor estimado, NOTI/CTEC al día, MTBF, trabajo planificado vs no
// planificado, backlog con antigüedad y los 10 equipos en mayor riesgo.
//
// Top 10 riesgo (2027-01-01): índice de salud v2 de salud-activo-core con el
// MISMO armado que el Centro 360° y PanchItA (ensamblarDatosEquipo360 →
// aplicarCortesIntervencionDatos360 → saludActivoDe360), desde los nodos que el
// portal lee al pedir el informe. Antes usaba `activos_criticos.criticidad` (un
// campo casi fijo) como si fuera la vibración y daba otro número.
// ============================================================================

import { esHallazgoAbierto, esHallazgoResuelto } from './umbrales-norma.js?v=2026-12-26r31';
import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';
import { ensamblarDatosEquipo360, aplicarCortesIntervencionDatos360, saludActivoDe360 } from './centro-360-core.js?v=2027-01-01v9';
import { tagEquipoDeRegistro } from './dynamox-core.js?v=2027-01-01v1';

const objetos = (v) => Object.entries(v && typeof v === 'object' ? v : {}).filter(([, x]) => x && typeof x === 'object');

/**
 * Agrupa por MH lo que los nodos completos traen mezclado (lecturas Dynamox por
 * tagEquipo o sensor, muestras de aceite v2, OM SAP e Informes OM), para armar
 * cada equipo igual que las consultas por MH del Centro 360°.
 * @param {Record<string, any>} nodos
 */
export function indexarNodosPorMh(nodos = {}) {
  const porMh = (raw, campo) => {
    /** @type {Map<string, Record<string, any>>} */
    const m = new Map();
    objetos(raw).forEach(([k, v]) => {
      const mh = normalizarMh(campo(v));
      if (!mh) return;
      if (!m.has(mh)) m.set(mh, {});
      m.get(mh)[k] = v;
    });
    return m;
  };
  /** @type {Map<string, Record<string, any>>} */
  const dynTag = new Map();
  /** @type {Map<string, Record<string, any>>} */
  const dynSensor = new Map();
  objetos(nodos.dynamoxLecturas).forEach(([k, v]) => {
    const tag = tagEquipoDeRegistro(v);
    const sid = String(v.idSensor || v.sensor || v.serial || '').trim().toUpperCase();
    const [mapa, llave] = tag ? [dynTag, tag] : [dynSensor, sid];
    if (!llave) return;
    if (!mapa.has(llave)) mapa.set(llave, {});
    mapa.get(llave)[k] = v;
  });
  return {
    dynTag,
    dynSensor,
    aceiteV2: porMh(nodos.aceiteV2, (v) => v.mh),
    sap: porMh(nodos.sapOrdenes, (v) => v.tagEquipo),
    informes: porMh(nodos.informes, (v) => v.mh || v.equipo)
  };
}

/**
 * Datos 360° de un MH desde los nodos completos (misma forma que loadEquipo360).
 * @param {string} mh
 * @param {Record<string, any>} nodos
 * @param {ReturnType<typeof indexarNodosPorMh>} idx
 * @param {{activos?: Record<string, any>, hallazgosTodos?: Array<any>, ahora?: number}} o
 */
export function datosEquipoDesdeNodos(mh, nodos, idx, { activos = {}, hallazgosTodos = [], ahora = Date.now() } = {}) {
  const sensoresRaw = nodos.sensoresDynamox || {};
  const ids = objetos(sensoresRaw).map(([, s]) => s).filter((s) => normalizarMh(s.tagEquipo || s.equipo) === mh).map((s) => String(s.idSensor || '').trim().toUpperCase());
  const dynRaw = Object.assign({}, idx.dynTag.get(mh) || {}, ...ids.map((id) => idx.dynSensor.get(id) || {}));
  const get = (nodo) => (nodo && typeof nodo === 'object' ? nodo[mh] : undefined);
  return ensamblarDatosEquipo360(mh, {
    activos,
    cicloCfg: get(nodos.ciclosConfig) || null,
    vibRaw: get(nodos.medicionesTag) || null,
    dynRaw,
    oilRaw: get(nodos.aceite) || null,
    oilV2Raw: idx.aceiteV2.get(mh) || null,
    sapV2Raw: idx.sap.get(mh) || null,
    sensoresRaw,
    hallazgosTodos,
    detencionesRaw: nodos.detenciones || {},
    predRaw: get(nodos.predictivos) || null,
    intervRaw: get(nodos.intervenciones) || null,
    seguimientosRaw: nodos.seguimientos ? (get(nodos.seguimientos) || {}) : undefined,
    informesRaw: nodos.informes ? (idx.informes.get(mh) || {}) : undefined
  }, { ahora });
}

/**
 * @param {{activos?: Record<string, any>, hallazgos?: any, sapOrdenes?: any, cruceCiclos?: any,
 *   predictivos?: Record<string, any>, valorFallaEvitadaUsd?: number, nodos?: Record<string, any>, ahora?: number}} [p]
 *   nodos: { ciclosConfig, medicionesTag, dynamoxLecturas, sensoresDynamox, aceite, aceiteV2,
 *   detenciones, predictivos, intervenciones, seguimientos, informes } (solo lectura).
 */
export function construirResumenMensual({
  activos = {},
  hallazgos = {},
  sapOrdenes = {},
  cruceCiclos = null,
  predictivos = {},
  valorFallaEvitadaUsd = 15000,
  nodos = {},
  ahora = Date.now()
} = {}) {
  const hallList = Object.values(hallazgos || {}).filter((h) => h && typeof h === 'object');
  const resueltos = hallList.filter((h) => esHallazgoResuelto(h));
  const activosHall = hallList.filter((h) => esHallazgoAbierto(h));

  const sapList = Object.values(sapOrdenes || {}).filter((o) => o && typeof o === 'object');
  const planificadas = sapList.filter((o) => String(o.tipoOrden || '').toUpperCase() !== 'CORRECTIVO').length;
  const noPlanificadas = sapList.filter((o) => String(o.tipoOrden || '').toUpperCase() === 'CORRECTIVO').length;
  const notiOk = sapList.filter((o) => ['NOTI', 'CTEC'].includes(String(o.estadoSAP || '').toUpperCase())).length;
  const ctecOk = sapList.filter((o) => String(o.estadoSAP || '').toUpperCase() === 'CTEC').length;

  const n = { ...nodos, sapOrdenes: (nodos && nodos.sapOrdenes) || sapOrdenes, predictivos: (nodos && nodos.predictivos) || predictivos };
  const idx = indexarNodosPorMh(n);
  const activosMap = activos && typeof activos === 'object' ? activos : {};
  const riesgos = Object.entries(activosMap)
    .filter(([mh, a]) => /^MH\d{3,6}[A-Z]?$/i.test(mh) && a && typeof a === 'object')
    .map(([mhRaw, a]) => {
      const mh = mhRaw.toUpperCase();
      const pred = (n.predictivos && n.predictivos[mh]) || {};
      // Mismo armado que el Centro 360° y PanchItA: mismo índice.
      const datos = datosEquipoDesdeNodos(mh, n, idx, { activos: activosMap, hallazgosTodos: hallList, ahora });
      const salud = saludActivoDe360(aplicarCortesIntervencionDatos360(datos), { ahora });
      const principal = salud.factores[0] || null;
      return {
        mh,
        area: a.area || 'SIN ÁREA',
        indiceSalud: salud.score,
        banda: salud.banda,
        factorPrincipal: principal ? `${principal.factor} ${String(principal.puntos).replace('-', '−')}` : '',
        confianza: salud.confianza.nivel,
        rulDias: pred.rulDias ?? null
      };
    })
    .sort((a, b) => a.indiceSalud - b.indiceSalud || a.mh.localeCompare(b.mh))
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
