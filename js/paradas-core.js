// @ts-check
// ============================================================================
// js/paradas-core.js — Motor puro de Paradas de Planta & Certificación Post-Partida
// ----------------------------------------------------------------------------
// 100 % funciones puras (sin DOM ni Firebase) para priorización por riesgo real
// (Criticidad de Proceso A/B/C × Condición) y consolidación de alcance.
// ============================================================================

import { rulDePrediccion } from './decision-rul.js?v=2027-01-01v3';
import { esHallazgoAbierto, esHallazgoDescartado } from './umbrales-norma.js?v=2026-12-26r31';
import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';

export const CRITICIDAD_PROCESO = {
  A: { id: 'A', etiqueta: 'A · Crítico planta' },
  B: { id: 'B', etiqueta: 'B · Importante' },
  C: { id: 'C', etiqueta: 'C · Con respaldo' }
};

function normUpper(v) {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

/**
 * Prioridad P1/P2/P3 por severidad del hallazgo y criticidad de proceso (A/B/C).
 * @param {string} severidad
 * @param {string} [criticidadProceso]
 * @returns {{codigo:'P1'|'P2'|'P3', etiqueta:string, score:number, tono:string}}
 */
export function calcularPrioridadRiesgo(severidad, criticidadProceso = 'B') {
  const sev = normUpper(severidad);
  const cpRaw = normUpper(criticidadProceso);
  const cp = cpRaw === 'A' || cpRaw === 'B' || cpRaw === 'C' ? cpRaw : 'B';

  const esCrit = sev === 'CRITICA' || sev === 'CRITICO' || sev === 'DETENIDO' || sev === 'A2';
  const esAlta = sev === 'ALTA' || sev === 'ALERTA' || sev === 'A1';

  if (esCrit && cp === 'A') {
    return { codigo: 'P1', etiqueta: 'P1 · Inmediata / Parada obligatoria', score: 95, tono: 'crit' };
  }
  if (esCrit && cp === 'B') {
    return { codigo: 'P1', etiqueta: 'P1 · Parada prioritaria', score: 90, tono: 'crit' };
  }
  if (esAlta && cp === 'A') {
    return { codigo: 'P1', etiqueta: 'P1 · Atención en próxima parada', score: 85, tono: 'crit' };
  }
  if (esCrit && cp === 'C') {
    return { codigo: 'P2', etiqueta: 'P2 · Próxima parada programada', score: 75, tono: 'warn' };
  }
  if (esAlta && cp === 'B') {
    return { codigo: 'P2', etiqueta: 'P2 · Próxima parada programada', score: 65, tono: 'warn' };
  }
  if (esAlta && cp === 'C') {
    return { codigo: 'P3', etiqueta: 'P3 · Programada', score: 45, tono: 'caution' };
  }
  if (cp === 'A') {
    return { codigo: 'P3', etiqueta: 'P3 · Seguimiento programado', score: 40, tono: 'caution' };
  }
  return { codigo: 'P3', etiqueta: 'P3 · Monitoreo rutinario', score: 25, tono: 'neutral' };
}

function esMh(code) {
  return /^MH\d{3,6}[A-Z]?$/i.test(String(code || '').trim());
}

/**
 * Alcance de la próxima parada: hallazgos abiertos, RUL corto del nightly y avisos SAP, ordenados por riesgo.
 * @param {{hallazgos?:Moncon.Hallazgo[], activos?:Record<string, Moncon.Equipo>, predictivos?:Record<string, Moncon.ResultadoPredictivo>, sapOrdenes?:Moncon.OrdenSap[], certificaciones?:Record<string, any>, ventanaFiltro?:string}} [entrada]
 * @returns {Array<Record<string, any>>}
 */
export function construirAlcanceParada({
  hallazgos = [],
  activos = {},
  predictivos = {},
  sapOrdenes = [],
  certificaciones = {},
  ventanaFiltro = 'TODAS'
} = {}) {
  const items = [];
  const seenKeys = new Set();

  const hallList = Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || {});
  const sapList = Array.isArray(sapOrdenes) ? sapOrdenes : Object.values(sapOrdenes || {});
  const certMap = certificaciones && typeof certificaciones === 'object' ? certificaciones : {};

  // 1. Hallazgos activos
  for (const h of hallList) {
    if (!h || typeof h !== 'object') continue;
    if (!esHallazgoAbierto(h)) continue;
    const mh = String(h.equipo || '').trim().toUpperCase();
    if (!esMh(mh)) continue;

    const act = activos[mh] || {};
    const critProc = normUpper(h.criticidadProceso || act.criticidadProceso || 'B') || 'B';
    const sev = normUpper(h.severidad || 'ALTA');
    const riesgo = calcularPrioridadRiesgo(sev, critProc);
    const id = String(h.id || `H_${mh}_${items.length}`);
    const cert = certMap[id] || certMap[mh] || null;
    const rulInfo = rulDePrediccion(predictivos[mh]);
    const rulDias = rulInfo ? rulInfo.dias : null;

    const ventana = String(h.ventanaParada || (cert && cert.ventanaParada) || 'Sin asignar').trim();
    const item = {
      id,
      origen: 'HALLAZGO',
      mh,
      area: String(h.area || act.area || 'PLANTA').toUpperCase(),
      componente: h.componente || 'General',
      modoFalla: h.modoFalla || h.tecnica || 'Por clasificar',
      descripcion: h.descripcion || h.accion || '',
      severidad: sev,
      criticidadProceso: critProc,
      riesgo,
      avisoSap: h.aviso || '',
      rulDias,
      ventanaParada: ventana,
      asFound: (cert && cert.asFound) || h.valorAntes || '',
      asLeft: (cert && cert.asLeft) || h.valorDespues || '',
      zonaIso: (cert && cert.zonaIso) || '',
      certificacionEstado: (cert && cert.estado) || 'PENDIENTE',
      notaCertificacion: (cert && cert.nota) || ''
    };
    seenKeys.add(`H:${id}`);
    seenKeys.add(`MH:${mh}`);
    items.push(item);
  }

  // 2. Equipos predictivos con RUL <= 30 días sin hallazgo activo
  for (const [mhRaw, pred] of Object.entries(predictivos || {})) {
    const mh = String(mhRaw || '').trim().toUpperCase();
    if (!esMh(mh) || !pred || seenKeys.has(`MH:${mh}`)) continue;
    // Solo RUL en días (resultados nuevos del nocturno). Una proyección sin
    // tendencia firme no basta para una parada CRÍTICA/P1: queda en ALTA.
    const rulInfo = rulDePrediccion(pred);
    const rulDias = rulInfo ? rulInfo.dias : null;
    if (rulDias === null || rulDias > 30) continue;

    const act = activos[mh] || {};
    const critProc = normUpper(act.criticidadProceso || 'B') || 'B';
    const sev = rulDias <= 7 && (rulInfo.superado || rulInfo.firme) ? 'CRITICA' : 'ALTA';
    const id = `RUL_${mh}`;
    const cert = certMap[id] || certMap[mh] || null;
    items.push({
      id,
      origen: 'RUL',
      mh,
      area: String(act.area || 'PLANTA').toUpperCase(),
      componente: pred.componente || 'Equipo completo',
      modoFalla: 'Proyección RUL / Tendencia',
      descripcion: rulInfo.superado
        ? `Vibración sobre el límite C/D${rulInfo.limite ? ` (${rulInfo.limite} mm/s)` : ''}.`
        : `RUL estimado ${rulDias} día(s) antes de límite C/D${rulInfo.limite ? ` (${rulInfo.limite} mm/s)` : ''}${rulInfo.firme ? '' : ' (tendencia poco firme: confirmar con medición)'}.`,
      severidad: sev,
      criticidadProceso: critProc,
      riesgo: calcularPrioridadRiesgo(sev, critProc),
      avisoSap: '',
      rulDias,
      ventanaParada: String((cert && cert.ventanaParada) || (sev === 'CRITICA' ? 'Parada Próxima' : 'Sin asignar')).trim(),
      asFound: (cert && cert.asFound) || '',
      asLeft: (cert && cert.asLeft) || '',
      zonaIso: (cert && cert.zonaIso) || '',
      certificacionEstado: (cert && cert.estado) || 'PENDIENTE',
      notaCertificacion: (cert && cert.nota) || ''
    });
    seenKeys.add(`MH:${mh}`);
  }

  // 3. Órdenes SAP A1/A2 pendientes sin cierre CTEC
  for (const o of sapList) {
    if (!o || typeof o !== 'object') continue;
    const mh = String(o.tagEquipo || o.equipo || '').trim().toUpperCase();
    if (!esMh(mh) || seenKeys.has(`MH:${mh}`)) continue;
    const estadoSap = normUpper(o.estadoSAP || o.estado || '');
    if (estadoSap.includes('CTEC') || estadoSap.includes('TECO') || estadoSap.includes('CLSD') || estadoSap.includes('CERR')) continue;
    // Clase/tipo de orden y prioridad del aviso, no la descripción libre: antes
    // "Cambio de CORREA", "CORRIENTE" o "CORROSIÓN" pasaban por correctivo A1.
    const claseTxt = `${o.claseOrden || ''} ${o.tipoOrden || ''} ${o.prioridad || ''} ${o.prioridadAviso || ''}`
      .toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const esA2 = /\bA2\b|\bEMERGENCIA\b|\bURGENTE\b/.test(claseTxt);
    const esA1 = /\bA1\b|\bCORRECTIV/.test(claseTxt);
    if (!esA2 && !esA1) continue;

    const act = activos[mh] || {};
    const critProc = normUpper(act.criticidadProceso || 'B') || 'B';
    const sev = esA2 ? 'CRITICA' : 'ALTA';
    const numOrden = String(o.orden || o.aviso || o.id || '').trim();
    const id = `SAP_${mh}_${numOrden || items.length}`;
    const cert = certMap[id] || certMap[mh] || null;
    items.push({
      id,
      origen: 'SAP',
      mh,
      area: String(o.area || act.area || 'PLANTA').toUpperCase(),
      componente: o.componente || 'Orden SAP',
      modoFalla: esA2 ? 'Correctivo urgente (A2)' : 'Correctivo programado (A1)',
      descripcion: o.descripcion || o.textoBreve || `Orden SAP ${numOrden} pendiente de cierre.`,
      severidad: sev,
      criticidadProceso: critProc,
      riesgo: calcularPrioridadRiesgo(sev, critProc),
      avisoSap: numOrden || (esA2 ? 'A2' : 'A1'),
      rulDias: null,
      ventanaParada: String((cert && cert.ventanaParada) || 'Sin asignar').trim(),
      asFound: (cert && cert.asFound) || '',
      asLeft: (cert && cert.asLeft) || '',
      zonaIso: (cert && cert.zonaIso) || '',
      certificacionEstado: (cert && cert.estado) || 'PENDIENTE',
      notaCertificacion: (cert && cert.nota) || ''
    });
    seenKeys.add(`MH:${mh}`);
  }

  const filtro = String(ventanaFiltro || 'TODAS').trim();
  const filtered = filtro && filtro !== 'TODAS'
    ? items.filter((i) => i.ventanaParada === filtro)
    : items;

  filtered.sort((a, b) => b.riesgo.score - a.riesgo.score || a.mh.localeCompare(b.mh));
  return filtered;
}

/**
 * Conteo P1/P2/P3 y avance del alcance de parada.
 * @param {Array<Record<string, any>>} [items]
 * @returns {Record<string, any>}
 */
export function resumirEstadoParada(items = []) {
  const list = Array.isArray(items) ? items : [];
  const p1 = list.filter((i) => i.riesgo && i.riesgo.codigo === 'P1').length;
  const p2 = list.filter((i) => i.riesgo && i.riesgo.codigo === 'P2').length;
  const p3 = list.filter((i) => i.riesgo && i.riesgo.codigo === 'P3').length;
  const conformes = list.filter((i) => i.certificacionEstado === 'CONFORME_AB').length;
  const observados = list.filter((i) => i.certificacionEstado === 'OBSERVADO_CD').length;
  const certificados = conformes + observados;
  const pendientes = Math.max(0, list.length - certificados);
  const tasaConformidadPct = certificados > 0 ? Math.round((conformes / certificados) * 100) : 0;

  return {
    total: list.length,
    p1,
    p2,
    p3,
    certificados,
    conformes,
    observados,
    pendientes,
    tasaConformidadPct
  };
}

// ----------------------------------------------------------------------------
// Registro de detenciones (2026-12-25): planificadas vs imprevistas y la tasa
// de fallas catastróficas. Planta lineal: toda detención para la línea.
// ----------------------------------------------------------------------------
const soloFecha = (s) => String(s || '').slice(0, 10);

/**
 * Hora de inicio opcional de una detención ('HH:MM', hora de Chile). Acepta
 * 'H:MM' y devuelve '' si viene vacía o no es una hora válida (no se escribe).
 */
export function normalizarHoraInicio(v) {
  const m = String(v ?? '').trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m || Number(m[1]) > 23) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/** ¿Había un hallazgo abierto para ese equipo antes de la detención? */
// "MH 2783", "mh2783", "MH-2783" y "MH2783" son el mismo equipo (regla única: equipos-maestro.normalizarMh).
const normMh = (v) => normalizarMh(v) || normUpper(v).replace(/\s+/g, '');

/**
 * ¿Había un hallazgo abierto para ese equipo antes de la detención?
 * @param {Moncon.Detencion|null|undefined} det
 * @param {Moncon.Hallazgo[]|Record<string, Moncon.Hallazgo>} [hallazgos]
 * @returns {boolean}
 */
export function teniaAlertaPrevia(det, hallazgos = []) {
  const mh = normMh(det && det.mh);
  const f = soloFecha(det && det.fecha);
  if (!mh || !f) return false;
  return (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || {})).some((h) => {
    if (!h || normMh(h.equipo || h.mh) !== mh) return false;
    // Un descarte o una falsa alarma no es un aviso previo.
    if (esHallazgoDescartado(h)) return false;
    const det0 = soloFecha(h.fechaDeteccion);
    if (!det0 || det0 > f) return false;
    // Cerrado sin fecha de cierre (dato antiguo o importado): se toma como
    // cerrado el mismo día en que se detectó, no abierto para siempre.
    const cierre = soloFecha(h.fechaResuelto) || (esHallazgoAbierto(h) ? '' : det0);
    return !cierre || cierre >= f;
  });
}

/**
 * @param detenciones objeto o lista { fecha, mh, area, horas, tipo: 'IMPREVISTA'|'PLANIFICADA', catastrofica, nota }
 * @returns resumen del período y la lista enriquecida (más reciente primero)
 */
export function resumirDetenciones(detenciones = {}, { desde = '', hasta = '9999-12-31', hallazgos = [] } = {}) {
  const lista = (Array.isArray(detenciones) ? detenciones : Object.entries(detenciones || {}).map(([id, d]) => ({ id, ...d })))
    .filter((d) => d && soloFecha(d.fecha) && soloFecha(d.fecha) >= desde && soloFecha(d.fecha) <= hasta)
    .map((d) => {
      const imprevista = normUpper(d.tipo) !== 'PLANIFICADA';
      return {
        ...d,
        imprevista,
        catastrofica: imprevista && Boolean(d.catastrofica),
        horas: Math.max(0, Number(d.horas) || 0),
        alertaPrevia: imprevista ? teniaAlertaPrevia(d, hallazgos) : null
      };
    })
    .sort((a, b) => soloFecha(b.fecha).localeCompare(soloFecha(a.fecha)));
  const imprevistas = lista.filter((d) => d.imprevista);
  const catastroficas = imprevistas.filter((d) => d.catastrofica);
  const sinAviso = imprevistas.filter((d) => !d.alertaPrevia);
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  return {
    total: lista.length,
    planificadas: lista.length - imprevistas.length,
    imprevistas: imprevistas.length,
    catastroficas: catastroficas.length,
    sinAvisoPrevio: sinAviso.length,
    horasImprevistas: Math.round(imprevistas.reduce((s, d) => s + d.horas, 0) * 10) / 10,
    pctImprevistas: pct(imprevistas.length, lista.length),
    tasaFallasCatastroficas: pct(catastroficas.length, imprevistas.length),
    pctSinAvisoPrevio: pct(sinAviso.length, imprevistas.length),
    lista
  };
}
