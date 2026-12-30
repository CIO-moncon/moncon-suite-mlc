// @ts-check
// ============================================================================
// amenazas-semanal-core.js — Comparativo semanal de Amenazas y Vulnerabilidades
// ----------------------------------------------------------------------------
// Módulo puro (sin DOM ni Firebase). Compara el corte actual de hallazgos
// abiertos contra el corte de 7 días atrás (Δ por severidad, área real y
// equipos MH Bad Actors) para el bloque ejecutivo del portal y el PowerPoint
// semanal CPF (js/amenazas-pptx.js).
// ============================================================================

import { esHallazgoAbierto, normalizarSeveridadHallazgo } from './umbrales-norma.js?v=2026-12-26r31';
import { resolverAreaEquipo } from './portal-heatmap-core.js?v=2026-12-30v2';
import { hoySantiagoISO, calcularSemanaPms } from './semana-pms.js?v=2026-12-26a';
import { fechaCL, numCL } from './formato-cl.js?v=2026-12-28c';

export const VENTANA_MESES_PPTX = 6;

export const ORDEN_SEVERIDAD = /** @type {const} */ (['CRITICO', 'ALERTA', 'PRECAUCION', 'NORMAL', 'SIN_DATO']);

/** @type {Record<string, string>} */
export const ETIQUETA_SEVERIDAD = {
  CRITICO: 'Crítico',
  ALERTA: 'Alerta',
  PRECAUCION: 'Precaución',
  NORMAL: 'Normal',
  SIN_DATO: 'Sin dato'
};

/**
 * Normaliza una fecha de hallazgo (YYYY-MM-DD, ISO, dd-mm-yyyy, dd-mm-yy o ms)
 * a formato YYYY-MM-DD. Devuelve '' si no es reconocible.
 * @param {unknown} valor
 * @returns {string}
 */
export function extraerFechaIsoHallazgo(valor) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    if (valor > 30000 && valor < 70000) {
      const epoch = Date.UTC(1899, 11, 30) + Math.floor(valor) * 86400000;
      return new Date(epoch).toISOString().slice(0, 10);
    }
    if (valor > 100000000000) {
      const d = new Date(valor);
      return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    }
    return '';
  }
  const s = String(valor).trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    const yy = Number(m[1]);
    const mm = Number(m[2]);
    const dd = Number(m[3]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${String(yy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
    return '';
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const dd = Number(m[1]);
    const mm = Number(m[2]);
    let yy = Number(m[3]);
    if (yy < 100) yy += 2000;
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${String(yy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
    return '';
  }
  return '';
}

/**
 * Resta `dias` en aritmética UTC a una fecha YYYY-MM-DD.
 * @param {string} iso
 * @param {number} dias
 * @returns {string}
 */
export function restarDiasIso(iso, dias) {
  const base = extraerFechaIsoHallazgo(iso) || hoySantiagoISO();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - Number(dias || 0));
  return dt.toISOString().slice(0, 10);
}

/**
 * @param {Record<string, any>} h
 * @returns {string}
 */
function fechaCreacionHallazgo(h) {
  return extraerFechaIsoHallazgo(
    h.fechaDeteccion || h.detectado || h.fecha || h.fechaRegistro || h.fechaInicio || h.createdAt || h.fechaCreacion
  );
}

/**
 * @param {Record<string, any>} h
 * @returns {string}
 */
function fechaCierreHallazgo(h) {
  return extraerFechaIsoHallazgo(
    h.fechaCierre || h.fechaResolucion || h.cerradoEn || h.resueltoEn || h.closedAt || h.resolvedAt
  );
}

/**
 * Determina si un hallazgo estaba activo en un corte dado.
 * - Corte actual (`esCorteActual = true`): se usa `esHallazgoAbierto(h)`.
 * - Corte anterior: existía antes o en el corte, y o sigue abierto hoy o se
 *   cerró estrictamente después del corte.
 * @param {unknown} hallazgo
 * @param {string} corteIso
 * @param {boolean} esCorteActual
 * @returns {boolean}
 */
export function estaActivoAlCorte(hallazgo, corteIso, esCorteActual) {
  if (!hallazgo || typeof hallazgo !== 'object') return false;
  const h = /** @type {Record<string, any>} */ (hallazgo);
  const abiertoHoy = esHallazgoAbierto(h);
  if (esCorteActual) return abiertoHoy;

  const fc = fechaCreacionHallazgo(h);
  if (fc && fc > corteIso) return false;
  if (abiertoHoy) return true;
  const fCierre = fechaCierreHallazgo(h);
  return Boolean(fCierre && fCierre > corteIso);
}

/**
 * Formatea una variación entera: +4, -2 o 0.
 * @param {number} n
 * @returns {string}
 */
export function formatearDelta(n) {
  const v = Number(n || 0);
  if (v > 0) return `+${v}`;
  return String(v);
}

/**
 * Formatea una variación porcentual en formato chileno (coma decimal).
 * @param {number} antes
 * @param {number} hoy
 * @returns {string}
 */
export function formatearDeltaPct(antes, hoy) {
  const a = Number(antes || 0);
  const b = Number(hoy || 0);
  if (a === 0 && b === 0) return '';
  if (a === 0 && b > 0) return 'nuevo';
  const pct = ((b - a) / a) * 100;
  const signo = pct > 0 ? '+' : '';
  return `${signo}${numCL(pct, 1, '0')} %`;
}

/**
 * @param {unknown} hallazgos
 * @returns {Record<string, any>[]}
 */
function listaHallazgos(hallazgos) {
  if (!hallazgos) return [];
  if (Array.isArray(hallazgos)) return hallazgos.filter((h) => h && typeof h === 'object');
  if (typeof hallazgos === 'object') {
    return Object.values(/** @type {Record<string, any>} */ (hallazgos)).filter((h) => h && typeof h === 'object');
  }
  return [];
}

/**
 * @param {Record<string, any>} h
 * @returns {string}
 */
function equipoDeHallazgo(h) {
  return String(h.equipo || h.mh || h.tagEquipo || h.tag || '').trim().toUpperCase() || 'SIN TAG';
}

/**
 * @param {unknown} raw
 * @returns {string}
 */
function limpiarSrcImagen(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s) return '';
  if (/^(https?:|data:image\/)/i.test(s)) return s;
  return '';
}

/**
 * Extrae hasta `maxFotos` URLs/dataUrls de imagen (sin videos) desde un hallazgo.
 * Orden: adjuntos → fotos → foto portada → último seguimiento con foto.
 * @param {Record<string, any>} h
 * @param {number} [maxFotos]
 * @returns {string[]}
 */
export function extraerFotosHallazgo(h, maxFotos = 2) {
  if (!h || typeof h !== 'object') return [];
  /** @type {string[]} */
  const out = [];
  /** @type {Set<string>} */
  const vistas = new Set();
  const agregar = (/** @type {unknown} */ cand) => {
    if (out.length >= maxFotos) return;
    const s = limpiarSrcImagen(cand);
    if (!s || vistas.has(s)) return;
    vistas.add(s);
    out.push(s);
  };

  const adjLista = h.adjuntos ? (Array.isArray(h.adjuntos) ? h.adjuntos : Object.values(h.adjuntos)) : [];
  for (const a of adjLista) {
    if (!a || typeof a !== 'object') continue;
    const tipo = String(a.tipo || '').toLowerCase();
    const mime = String(a.mimeType || a.mime || '').toLowerCase();
    if (tipo === 'video' || mime.startsWith('video/')) continue;
    agregar(a.url || a.dataUrl || a.thumbUrl);
    if (out.length >= maxFotos) return out;
  }

  const fotosLista = h.fotos ? (Array.isArray(h.fotos) ? h.fotos : Object.values(h.fotos)) : [];
  for (const f of fotosLista) {
    if (typeof f === 'string') agregar(f);
    else if (f && typeof f === 'object') {
      const mime = String(f.mimeType || f.mime || '').toLowerCase();
      if (String(f.tipo || '').toLowerCase() === 'video' || mime.startsWith('video/')) continue;
      agregar(f.url || f.dataUrl || f.thumbUrl);
    }
    if (out.length >= maxFotos) return out;
  }

  agregar(h.foto);
  if (out.length >= maxFotos) return out;

  const segLista = h.seguimientos ? (Array.isArray(h.seguimientos) ? h.seguimientos : Object.values(h.seguimientos)) : [];
  const segOrden = segLista
    .filter((s) => s && typeof s === 'object')
    .slice()
    .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  for (const s of segOrden) {
    agregar(s.foto);
    const sAdj = s.adjuntos ? (Array.isArray(s.adjuntos) ? s.adjuntos : Object.values(s.adjuntos)) : [];
    for (const a of sAdj) {
      if (!a || typeof a !== 'object') continue;
      const mime = String(a.mimeType || a.mime || '').toLowerCase();
      if (String(a.tipo || '').toLowerCase() === 'video' || mime.startsWith('video/')) continue;
      agregar(a.url || a.dataUrl || a.thumbUrl);
      if (out.length >= maxFotos) return out;
    }
    if (out.length >= maxFotos) return out;
  }

  return out;
}

/**
 * Días enteros entre dos fechas ISO (YYYY-MM-DD) en aritmética UTC.
 * Devuelve null si alguna falta o el resultado es negativo.
 * @param {string} desdeIso
 * @param {string} hastaIso
 * @returns {number|null}
 */
function diasEntreIso(desdeIso, hastaIso) {
  const m1 = String(desdeIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const m2 = String(hastaIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  const diff = Math.round((t2 - t1) / 86400000);
  return diff >= 0 ? diff : null;
}

/**
 * Último seguimiento con nota de un hallazgo.
 * @param {Record<string, any>} h
 * @returns {{ fechaCL: string, nota: string } | null}
 */
function ultimoSeguimientoHallazgo(h) {
  const segRaw = h && h.seguimientos;
  const lista = segRaw
    ? (Array.isArray(segRaw) ? segRaw : Object.values(segRaw))
      .filter((s) => s && typeof s === 'object' && String(s.nota || '').trim())
    : [];
  if (!lista.length) return null;
  const ult = lista.slice().sort((a, b) =>
    extraerFechaIsoHallazgo(b.fecha).localeCompare(extraerFechaIsoHallazgo(a.fecha))
  )[0];
  const fIso = extraerFechaIsoHallazgo(ult.fecha);
  return {
    fechaCL: fIso ? fechaCL(fIso) : '',
    nota: String(ult.nota || '').trim().replace(/\s+/g, ' ')
  };
}

/**
 * Resta `meses` calendario en aritmética UTC a una fecha YYYY-MM-DD, ajustando
 * al último día del mes destino si este tiene menos días (ej. 31-08 − 6 → 28-02).
 * @param {string} iso
 * @param {number} meses
 * @returns {string}
 */
export function restarMesesIso(iso, meses) {
  const base = extraerFechaIsoHallazgo(iso) || hoySantiagoISO();
  const [y, m, d] = base.split('-').map(Number);
  const totalMeses = y * 12 + (m - 1) - Math.max(0, Math.round(Number(meses || 0)));
  const ny = Math.floor(totalMeses / 12);
  const nm = ((totalMeses % 12) + 12) % 12;
  const maxDia = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const nd = Math.min(d, maxDia);
  return `${String(ny).padStart(4, '0')}-${String(nm + 1).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

/**
 * Determina si una fecha en cualquier formato habitual cae dentro de [desdeIso, hastaIso].
 * Devuelve false si la fecha no es reconocible.
 * @param {unknown} fechaRaw
 * @param {string} desdeIso
 * @param {string} hastaIso
 * @returns {boolean}
 */
export function estaEnVentanaIso(fechaRaw, desdeIso = '', hastaIso = '') {
  const f = extraerFechaIsoHallazgo(fechaRaw);
  if (!f) return false;
  if (desdeIso && f < desdeIso) return false;
  if (hastaIso && f > hastaIso) return false;
  return true;
}

/**
 * Filtra una lista de puntos `{ fechaIso?, fechaCL?, fecha?, date?, val }` a la
 * ventana `[desdeIso, hastaIso]`. Si no se define ventana, devuelve copia intacta.
 * @param {unknown} puntos
 * @param {{ desdeIso?: string, hastaIso?: string }} [ventana]
 * @returns {Array<Record<string, any>>}
 */
export function filtrarPuntosVentana(puntos, { desdeIso = '', hastaIso = '' } = {}) {
  const arr = Array.isArray(puntos) ? puntos : [];
  if (!desdeIso && !hastaIso) return arr.slice();
  return arr.filter((pt) => {
    if (!pt || typeof pt !== 'object') return false;
    const raw = pt.fechaIso || pt.fechaCL || pt.fecha || pt.date || '';
    return estaEnVentanaIso(raw, desdeIso, hastaIso);
  });
}

/**
 * Fecha de referencia de un hallazgo para evaluar pertenencia a la ventana:
 * fecha de detección primero, o último seguimiento si no tiene detección.
 * @param {Record<string, any>} h
 * @returns {string}
 */
function fechaReferenciaVentanaHallazgo(h) {
  const fc = fechaCreacionHallazgo(h);
  if (fc) return fc;
  const ult = ultimoSeguimientoHallazgo(h);
  return ult ? extraerFechaIsoHallazgo(ult.fechaCL) : '';
}

/**
 * Restringe todos los datos temporales de `ensamblarDatosEquipo360(...)` a la
 * ventana `[desdeIso, hastaIso]`. Elimina también los campos históricos de RUL
 * nocturno (`rulP10`/`rulP50`/`rulP90`/`probZonaD30d`/`rulModelo`/`rulConfianza`)
 * para que el RUL se calcule estrictamente sobre la ventana filtrada.
 * @param {Record<string, any>} datos
 * @param {{ desdeIso?: string, hastaIso?: string }} [ventana]
 * @returns {Record<string, any>}
 */
export function filtrarDatos360Ventana(datos, { desdeIso = '', hastaIso = '' } = {}) {
  if (!datos || typeof datos !== 'object') return datos;
  if (!desdeIso && !hastaIso) return { ...datos };

  const vibRecords = (Array.isArray(datos.vibRecords) ? datos.vibRecords : []).filter((r) => {
    if (!r || typeof r !== 'object') return false;
    return estaEnVentanaIso(r.fecha || r.fechaIso || r.date, desdeIso, hastaIso);
  });

  /** @type {Record<string, any>} */
  const oilComponents = {};
  Object.entries(datos.oilComponents && typeof datos.oilComponents === 'object' ? datos.oilComponents : {}).forEach(([k, comp]) => {
    if (!comp || typeof comp !== 'object') return;
    const rawSamples = Array.isArray(comp.samples) ? comp.samples : Object.values(comp.samples || {});
    const samples = rawSamples.filter((s) => {
      if (!s || typeof s !== 'object') return false;
      return estaEnVentanaIso(s.fecha || s.fechaMuestra || s.fechaIso || s.date, desdeIso, hastaIso);
    });
    if (samples.length > 0) oilComponents[k] = { ...comp, samples };
  });

  const hallazgos = (Array.isArray(datos.hallazgos) ? datos.hallazgos : []).filter((h) => {
    if (!h || typeof h !== 'object') return false;
    return estaEnVentanaIso(fechaReferenciaVentanaHallazgo(h), desdeIso, hastaIso);
  });

  const sapOrders = (Array.isArray(datos.sapOrders) ? datos.sapOrders : []).filter((o) => {
    if (!o || typeof o !== 'object') return false;
    return estaEnVentanaIso(
      o.fecha || o.fechaProgramada || o.fechaEjecucion || o.fechaInicio || o.fechaNotificacion || o.createdAt,
      desdeIso,
      hastaIso
    );
  });

  const detenciones = (Array.isArray(datos.detenciones) ? datos.detenciones : []).filter((d) => {
    if (!d || typeof d !== 'object') return false;
    return estaEnVentanaIso(d.fecha || d.fechaInicio || d.fechaIso, desdeIso, hastaIso);
  });

  let rul = null;
  if (Array.isArray(datos.rul)) {
    const filt = datos.rul.filter((x) => x && typeof x === 'object' && estaEnVentanaIso(x.fecha || x.fechaIso || x.actualizadoEn, desdeIso, hastaIso));
    rul = filt.length ? filt : null;
  } else if (datos.rul && typeof datos.rul === 'object') {
    const rFecha = datos.rul.fecha || datos.rul.fechaIso || datos.rul.actualizadoEn;
    if (rFecha) {
      rul = estaEnVentanaIso(rFecha, desdeIso, hastaIso) ? datos.rul : null;
    } else {
      /** @type {Record<string, any>} */
      const limpio = {};
      Object.entries(datos.rul).forEach(([k, v]) => {
        if (v && typeof v === 'object' && (v.fecha || v.fechaIso || v.actualizadoEn)) {
          if (estaEnVentanaIso(v.fecha || v.fechaIso || v.actualizadoEn, desdeIso, hastaIso)) limpio[k] = v;
        }
      });
      rul = Object.keys(limpio).length ? limpio : null;
    }
  }

  let prediccion = null;
  if (datos.prediccion && typeof datos.prediccion === 'object' && vibRecords.length > 0) {
    const copia = { ...datos.prediccion };
    delete copia.rulP10;
    delete copia.rulP50;
    delete copia.rulP90;
    delete copia.probZonaD30d;
    delete copia.rulModelo;
    delete copia.rulConfianza;
    if (Array.isArray(copia.puntos)) {
      copia.puntos = copia.puntos.map((pt) => {
        if (!pt || typeof pt !== 'object') return pt;
        const p2 = { ...pt };
        delete p2.rulP10;
        delete p2.rulP50;
        delete p2.rulP90;
        delete p2.probZonaD30d;
        delete p2.rulModelo;
        delete p2.rulConfianza;
        return p2;
      });
    }
    const anomDesde = copia.anomaliaDesde ? extraerFechaIsoHallazgo(copia.anomaliaDesde) : '';
    const anomValida = Boolean(anomDesde && estaEnVentanaIso(anomDesde, desdeIso, hastaIso));
    prediccion = anomValida ? copia : null;
  }

  return {
    ...datos,
    vibRecords,
    oilComponents,
    hallazgos,
    sapOrders,
    detenciones,
    rul,
    prediccion
  };
}

/**
 * Construye el resumen semanal comparativo de Amenazas y Vulnerabilidades.
 * @param {unknown} hallazgos Mapa u arreglo de hallazgos (`moncon_hallazgos_v4`).
 * @param {Record<string, any>} [activos] Mapa `activos_criticos` para resolver áreas reales.
 * @param {{ corteActualIso?: string, corteAnteriorIso?: string, maxMeses?: number }} [opciones]
 */
export function resumirAmenazasSemanales(hallazgos, activos = {}, opciones = {}) {
  const corteActualIso = extraerFechaIsoHallazgo(opciones.corteActualIso) || hoySantiagoISO();
  const corteAnteriorIso = extraerFechaIsoHallazgo(opciones.corteAnteriorIso) || restarDiasIso(corteActualIso, 7);
  const maxMesesNum = Number(opciones.maxMeses || 0);
  const ventanaMeses = Number.isFinite(maxMesesNum) && maxMesesNum > 0 ? Math.round(maxMesesNum) : null;
  const ventanaDesdeIso = ventanaMeses ? restarMesesIso(corteActualIso, ventanaMeses) : '';
  const semanaPms = calcularSemanaPms(corteActualIso).code;
  const lista = listaHallazgos(hallazgos);

  /** @type {Record<string, { antes: number, hoy: number }>} */
  const sevCount = {};
  for (const k of ORDEN_SEVERIDAD) sevCount[k] = { antes: 0, hoy: 0 };

  /** @type {Map<string, { area: string, antes: number, hoy: number, critAntes: number, critHoy: number, porSevHoy: Record<string, number> }>} */
  const areasMap = new Map();
  /** @type {Map<string, { mh: string, area: string, antes: number, hoy: number, critico: number, alerta: number, precaucion: number, normal: number, sinDato: number }>} */
  const eqMap = new Map();
  /** @type {Map<string, { mh: string, area: string, antes: number, hoy: number, critico: number, alerta: number }>} */
  const eqCritMap = new Map();

  /** @type {Array<{ mh: string, area: string, severidad: string, etiquetaSeveridad: string, fechaIso: string, fechaCL: string, esNuevoSemana: boolean, componente: string, tecnica: string, descripcion: string, recomendacion: string, aviso: string, om: string, diasAbierto: number | null, proximoSegCL: string, segVencido: boolean, ultimoSeguimiento: { fechaCL: string, nota: string } | null, fotos: string[] }>} */
  const hallazgosConFotoRaw = [];

  let totalAntes = 0;
  let totalHoy = 0;
  let critAlertaAntes = 0;
  let critAlertaHoy = 0;

  for (const h of lista) {
    if (ventanaDesdeIso && !estaEnVentanaIso(fechaReferenciaVentanaHallazgo(h), ventanaDesdeIso, corteActualIso)) continue;
    const activoHoy = estaActivoAlCorte(h, corteActualIso, true);
    const activoAntes = estaActivoAlCorte(h, corteAnteriorIso, false);
    if (!activoHoy && !activoAntes) continue;

    const sev = normalizarSeveridadHallazgo(h.severidad ?? h.criticidad ?? h.prioridad);
    const sevKey = sevCount[sev] ? sev : 'SIN_DATO';
    const esCritAl = sevKey === 'CRITICO' || sevKey === 'ALERTA';
    const mh = equipoDeHallazgo(h);
    const area = resolverAreaEquipo(mh, activos || {}, h.area) || 'Sin área';

    if (activoAntes) {
      totalAntes += 1;
      sevCount[sevKey].antes += 1;
      if (esCritAl) critAlertaAntes += 1;
    }
    if (activoHoy) {
      totalHoy += 1;
      sevCount[sevKey].hoy += 1;
      if (esCritAl) critAlertaHoy += 1;

      const fotos = extraerFotosHallazgo(h, 2);
      if (fotos.length > 0) {
        const fc = fechaCreacionHallazgo(h);
        const proxIso = extraerFechaIsoHallazgo(h.proximoSeg || h.proximoSeguimiento || h.fechaSeguimiento);
        hallazgosConFotoRaw.push({
          mh,
          area,
          severidad: sevKey,
          etiquetaSeveridad: ETIQUETA_SEVERIDAD[sevKey] || sevKey,
          fechaIso: fc,
          fechaCL: fc ? fechaCL(fc) : '—',
          esNuevoSemana: Boolean(fc && fc > corteAnteriorIso && fc <= corteActualIso),
          componente: String(h.componente || h.sistema || '').trim(),
          tecnica: String(h.tecnica || h.especialidad || '').trim(),
          descripcion: String(h.descripcion || h.condicion || h.hallazgo || h.titulo || '').trim(),
          recomendacion: String(h.recomendacion || h.accion || h.accionPropuesta || '').trim(),
          aviso: String(h.aviso || h.numeroAviso || h.avisoSap || '').trim(),
          om: String(h.om || h.numeroOrden || h.ordenSap || '').trim(),
          diasAbierto: fc ? diasEntreIso(fc, corteActualIso) : null,
          proximoSegCL: proxIso ? fechaCL(proxIso) : '',
          segVencido: Boolean(proxIso && proxIso <= corteActualIso),
          ultimoSeguimiento: ultimoSeguimientoHallazgo(h),
          fotos
        });
      }
    }

    if (!areasMap.has(area)) {
      areasMap.set(area, {
        area,
        antes: 0,
        hoy: 0,
        critAntes: 0,
        critHoy: 0,
        porSevHoy: { CRITICO: 0, ALERTA: 0, PRECAUCION: 0, NORMAL: 0, SIN_DATO: 0 }
      });
    }
    const ar = /** @type {NonNullable<ReturnType<typeof areasMap.get>>} */ (areasMap.get(area));
    if (activoAntes) {
      ar.antes += 1;
      if (esCritAl) ar.critAntes += 1;
    }
    if (activoHoy) {
      ar.hoy += 1;
      ar.porSevHoy[sevKey] += 1;
      if (esCritAl) ar.critHoy += 1;
    }

    if (!eqMap.has(mh)) {
      eqMap.set(mh, { mh, area, antes: 0, hoy: 0, critico: 0, alerta: 0, precaucion: 0, normal: 0, sinDato: 0 });
    }
    const eq = /** @type {NonNullable<ReturnType<typeof eqMap.get>>} */ (eqMap.get(mh));
    if (activoAntes) eq.antes += 1;
    if (activoHoy) {
      eq.hoy += 1;
      if (sevKey === 'CRITICO') eq.critico += 1;
      else if (sevKey === 'ALERTA') eq.alerta += 1;
      else if (sevKey === 'PRECAUCION') eq.precaucion += 1;
      else if (sevKey === 'NORMAL') eq.normal += 1;
      else eq.sinDato += 1;
    }

    if (esCritAl) {
      if (!eqCritMap.has(mh)) {
        eqCritMap.set(mh, { mh, area, antes: 0, hoy: 0, critico: 0, alerta: 0 });
      }
      const ec = /** @type {NonNullable<ReturnType<typeof eqCritMap.get>>} */ (eqCritMap.get(mh));
      if (activoAntes) ec.antes += 1;
      if (activoHoy) {
        ec.hoy += 1;
        if (sevKey === 'CRITICO') ec.critico += 1;
        else if (sevKey === 'ALERTA') ec.alerta += 1;
      }
    }
  }

  const porSeveridadBase = ORDEN_SEVERIDAD
    .filter((clave) => clave !== 'SIN_DATO' || sevCount.SIN_DATO.antes > 0 || sevCount.SIN_DATO.hoy > 0)
    .map((clave) => {
      const { antes, hoy } = sevCount[clave];
      const delta = hoy - antes;
      return {
        clave,
        etiqueta: ETIQUETA_SEVERIDAD[clave] || clave,
        antes,
        hoy,
        delta,
        deltaPct: formatearDeltaPct(antes, hoy),
        pctHoy: totalHoy > 0 ? Math.round((hoy / totalHoy) * 1000) / 10 : 0
      };
    });

  const cambiosSev = porSeveridadBase.filter((s) => s.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const titularSeveridad = cambiosSev.length === 0
    ? `Entre el ${fechaCL(corteAnteriorIso)} y el ${fechaCL(corteActualIso)} no hubo variación neta por severidad.`
    : `Entre el ${fechaCL(corteAnteriorIso)} y el ${fechaCL(corteActualIso)}, la mayor variación fue en ${cambiosSev[0].etiqueta.toLowerCase()} (${cambiosSev[0].antes} → ${cambiosSev[0].hoy}, ${formatearDelta(cambiosSev[0].delta)}).`;

  const porArea = Array.from(areasMap.values())
    .map((a) => ({
      ...a,
      delta: a.hoy - a.antes,
      deltaCrit: a.critHoy - a.critAntes
    }))
    .sort((a, b) => b.hoy - a.hoy || b.delta - a.delta || a.area.localeCompare(b.area, 'es'));

  const areaAlza = porArea.filter((a) => a.delta > 0).sort((a, b) => b.delta - a.delta)[0];
  const areaTopCrit = porArea.filter((a) => a.critHoy > 0).sort((a, b) => b.critHoy - a.critHoy)[0];
  /** @type {string[]} */
  const titularesArea = [];
  if (areaAlza) {
    titularesArea.push(`${areaAlza.area} aumenta de ${areaAlza.antes} a ${areaAlza.hoy} (${formatearDelta(areaAlza.delta)}${formatearDeltaPct(areaAlza.antes, areaAlza.hoy) ? `; ${formatearDeltaPct(areaAlza.antes, areaAlza.hoy)}` : ''}).`);
  }
  if (areaTopCrit && critAlertaHoy > 0) {
    const share = (areaTopCrit.critHoy / critAlertaHoy) * 100;
    titularesArea.push(`${areaTopCrit.area} concentra ${areaTopCrit.critHoy} hallazgo(s) crítico/alerta (${numCL(share, 1)} % del total crítico/alerta).`);
  }

  const porEquipoCritico = Array.from(eqCritMap.values())
    .map((e) => ({ ...e, delta: e.hoy - e.antes }))
    .sort((a, b) => b.hoy - a.hoy || b.critico - a.critico || b.delta - a.delta || a.mh.localeCompare(b.mh));

  let titularCriticos = '';
  if (porEquipoCritico.length >= 2 && critAlertaHoy > 0) {
    const top2 = porEquipoCritico.slice(0, 2);
    const suma = top2[0].hoy + top2[1].hoy;
    if (suma > 0) {
      titularCriticos = `${top2[0].mh} (${top2[0].hoy}) y ${top2[1].mh} (${top2[1].hoy}) concentran el ${numCL((suma / critAlertaHoy) * 100, 1)} % de los críticos/alerta.`;
    }
  } else if (porEquipoCritico.length === 1 && critAlertaHoy > 0) {
    titularCriticos = `${porEquipoCritico[0].mh} concentra ${porEquipoCritico[0].hoy} hallazgo(s) crítico/alerta.`;
  }

  const porEquipoTodos = Array.from(eqMap.values())
    .map((e) => ({ ...e, delta: e.hoy - e.antes }))
    .sort((a, b) => b.hoy - a.hoy || (b.critico + b.alerta) - (a.critico + a.alerta) || b.delta - a.delta || a.mh.localeCompare(b.mh));

  let titularBadActors = '';
  if (porEquipoTodos.length >= 2 && totalHoy > 0) {
    const top2 = porEquipoTodos.slice(0, 2);
    const suma = top2[0].hoy + top2[1].hoy;
    if (suma > 0) {
      titularBadActors = `${top2[0].mh} y ${top2[1].mh} concentran ${suma} de ${totalHoy} (${numCL((suma / totalHoy) * 100, 1)} %).`;
    }
  } else if (porEquipoTodos.length === 1 && totalHoy > 0) {
    titularBadActors = `${porEquipoTodos[0].mh} concentra ${porEquipoTodos[0].hoy} hallazgo(s) activo(s).`;
  }

  const participacionAntes = totalAntes > 0 ? Math.round((critAlertaAntes / totalAntes) * 1000) / 10 : 0;
  const participacionHoy = totalHoy > 0 ? Math.round((critAlertaHoy / totalHoy) * 1000) / 10 : 0;
  const equiposConHallazgos = porEquipoTodos.filter((e) => e.hoy > 0).length;
  const equipoCriticoTop = porEquipoCritico.find((e) => e.hoy > 0)?.mh || '—';

  /** @type {Record<string, number>} */
  const pesoSev = { CRITICO: 0, ALERTA: 1, PRECAUCION: 2, NORMAL: 3, SIN_DATO: 4 };
  const hallazgosConFoto = hallazgosConFotoRaw
    .sort((a, b) =>
      (pesoSev[a.severidad] ?? 9) - (pesoSev[b.severidad] ?? 9) ||
      b.fechaIso.localeCompare(a.fechaIso) ||
      a.mh.localeCompare(b.mh)
    )
    .slice(0, 24);

  return {
    semanaPms,
    corteAnteriorIso,
    corteActualIso,
    corteAnteriorCL: fechaCL(corteAnteriorIso),
    corteActualCL: fechaCL(corteActualIso),
    ventanaMeses,
    ventanaDesdeIso,
    ventanaDesdeCL: ventanaDesdeIso ? fechaCL(ventanaDesdeIso) : '',
    totales: {
      antes: totalAntes,
      hoy: totalHoy,
      delta: totalHoy - totalAntes,
      deltaPct: formatearDeltaPct(totalAntes, totalHoy),
      critAlertaAntes,
      critAlertaHoy,
      deltaCritAlerta: critAlertaHoy - critAlertaAntes,
      deltaCritAlertaPct: formatearDeltaPct(critAlertaAntes, critAlertaHoy),
      participacionAntes,
      participacionHoy,
      deltaPp: Math.round((participacionHoy - participacionAntes) * 10) / 10,
      equiposConHallazgos,
      equipoCriticoTop
    },
    porSeveridad: porSeveridadBase,
    titularSeveridad,
    porArea,
    titularesArea,
    porEquipoCritico,
    titularCriticos,
    porEquipoTodos,
    titularBadActors,
    hallazgosConFoto
  };
}
