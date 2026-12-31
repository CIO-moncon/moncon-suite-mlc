// Sin `// @ts-check`: el Worker de PanchItA importa este archivo con tsc estricto y
// checkJs:false; el pragma lo obligaría a pasar `strict`. Igual lo revisa
// `npx tsc -p tsconfig.json` (checkJs:true en la raíz).
// ============================================================================
// kpis-compartidos-core.js — KPI de Ciclos y Dynamox con la MISMA regla que los
// módulos de la suite (js/ciclos-indice.js y js/dynamox-core.js).
// ----------------------------------------------------------------------------
// Lo usan el Worker de Pancha (worker-pancha/src/agentes/kpis-compartidos.js lo
// reexporta) y el chat de PanchItA en el navegador. `store` es un lector de solo
// lectura: { read(ruta), queryRange(ruta, { orderBy, startAt, limitToLast }) }.
// ============================================================================

import {
  VENTANA_CICLOS,
  fechaDesdeVentanaCiclos,
  aplicarVentanaRegistrosV2,
  ultimosPorClave,
  ventanaHistorialOm,
  calcularEstadoCiclos,
  resumirKpisCiclos
} from './ciclos-indice.js?v=2026-12-30v5';
import { calcularKpisDynamox } from './dynamox-core.js?v=2026-12-31v1';
import { normalizarAreaPlanta } from './config-planta.js?v=2026-12-30v2';

/** Fecha de hoy (YYYY-MM-DD) en America/Santiago, la misma que ve el usuario en Ciclos. */
export function hoySantiagoIso(ahora = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(ahora instanceof Date ? ahora : new Date(ahora));
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function vacio(obj) {
  return !obj || typeof obj !== 'object' || Object.keys(obj).length === 0;
}

/**
 * Lee las fuentes de Ciclos con la misma ventana que ciclos.html. Si el store
 * soporta consultas (queryRange) se pide la ventana a RTDB; si no, se lee el
 * nodo completo y se aplica la ventana en memoria.
 */
export async function leerFuentesCiclos(store, { ahoraMs = Date.now() } = {}) {
  const leer = async (p) => (store && typeof store.read === 'function' ? store.read(p) : null);
  const rango = typeof (store && store.queryRange) === 'function' ? store.queryRange.bind(store) : null;

  const [activosRaw, configRaw, dynamoxRaw] = await Promise.all([
    leer('activos_criticos'),
    leer('moncon_ciclos_config_v3'),
    leer('moncon_sensores_dynamox_v1')
  ]);

  let registros = rango
    ? await rango('ciclos_registros_v2', {
      orderBy: 'fechaIso',
      startAt: fechaDesdeVentanaCiclos(ahoraMs),
      limitToLast: VENTANA_CICLOS.limiteRegistros
    })
    : aplicarVentanaRegistrosV2(await leer('ciclos_registros_v2'), ahoraMs);
  if (vacio(registros)) registros = (await leer('moncon_ciclos_records_v3')) || {};

  // Por fechaInspeccion (indexado), igual que ciclos.html: por clave quedaban fuera los MH de número bajo.
  const historialRaw = rango
    ? await rango('historial_informes', { orderBy: VENTANA_CICLOS.campoOrdenHistorialOm, limitToLast: VENTANA_CICLOS.limiteHistorialOm })
    : ventanaHistorialOm(await leer('historial_informes'));

  let sapRaw = rango
    ? await rango('sap_ordenes_v2', { orderBy: '$key', limitToLast: VENTANA_CICLOS.limiteSap })
    : ultimosPorClave(await leer('sap_ordenes_v2'), VENTANA_CICLOS.limiteSap);
  if (vacio(sapRaw)) sapRaw = (await leer('moncon_control_sap_v1')) || {};

  return {
    activosRaw: activosRaw || {},
    registrosRaw: Array.isArray(registros) ? registros : Object.values(registros || {}),
    configRaw: configRaw || {},
    historialRaw: historialRaw || {},
    dynamoxRaw: dynamoxRaw || {},
    sapRaw: sapRaw || {}
  };
}

/**
 * Equipos fuera de ciclo con la regla de Control de Ciclos: estado VENCIDO
 * (última medición + ciclo del equipo < fecha de referencia; ciclo = cycleDays
 * configurado o regla del área real, 28 d por defecto). Stand By no cuenta.
 * Los equipos sin ninguna medición se informan aparte (sinMedicion).
 */
export function calcularFueraDeCiclo(fuentes, { fecha = '', area = '' } = {}) {
  const refDateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '').trim()) ? String(fecha).trim() : hoySantiagoIso();
  const { list } = calcularEstadoCiclos({ ...fuentes, refDateStr });
  const areaNorm = area ? (normalizarAreaPlanta(area) || String(area).trim().toUpperCase()) : '';
  const universo = areaNorm ? list.filter((x) => String(x.area || '').toUpperCase() === areaNorm) : list;
  const kpis = resumirKpisCiclos(universo);
  const equipos = universo
    .filter((x) => x.status === 'VENCIDO')
    .map((x) => ({
      mh: x.equipo,
      area: x.area,
      ultimaMedicion: x.effectiveLastDate || null,
      diasTranscurridos: x.diasTranscurridos,
      cycleDays: x.cycleDays
    }))
    .sort((a, b) => (b.diasTranscurridos ?? 9999) - (a.diasTranscurridos ?? 9999));
  return {
    fechaReferencia: refDateStr,
    area: areaNorm || 'TODAS',
    regla: 'ciclos-indice',
    totalUniverso: kpis.total,
    totalFueraDeCiclo: kpis.fueraDeCiclo,
    sinMedicion: kpis.sinMedicion,
    fueraLinea: kpis.fueraLinea,
    enCiclo: kpis.enCiclo,
    universo: kpis.etiqueta,
    equipos
  };
}

/** KPI Dynamox con la regla del módulo (sensores con tagEquipo MH). */
export function calcularDynamox(dynamoxRaw, { ahora = new Date() } = {}) {
  // Día calendario de Santiago a mediodía, para que los "días sin descarga" no salten por zona horaria UTC.
  const hoy = new Date(`${hoySantiagoIso(ahora)}T12:00:00`);
  const k = calcularKpisDynamox(dynamoxRaw || {}, hoy);
  return {
    sensores: k.total,
    equipos: k.equipos,
    enLinea: k.enLinea,
    sinGateway: k.sinGateway,
    criticos30d: k.criticos,
    universo: k.universo,
    regla: 'dynamox-core',
    etiqueta: `${k.total} sensores Dynamox · ${k.equipos} equipos`
  };
}
