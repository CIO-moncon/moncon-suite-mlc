// ============================================================================
// MOTOR COMPARTIDO DE CRUCE ÁREA REAL ↔ CICLOS ↔ TERRENO (MONCON Suite)
// ----------------------------------------------------------------------------
// Centraliza:
//   1. Evaluación en tiempo real del estado de cada MH en el ciclo vigente de
//      su área real (`PENDIENTE_EN_CICLO`, `MEDIDO_EN_CICLO`, `NO_MEDIDO`).
//   2. Cálculo en vivo del % de cumplimiento por área real para `ciclos.html`,
//      `mapa-planta.html`, `informes-om.html` y `sensores-dynamox.html`.
//   3. Actualización automática no destructiva de `moncon_ciclos_records_v3` y
//      `moncon_ciclos_config_v3/{MH}` al emitir un Informe OM o actualizar
//      lecturas desde Dynamox.
// ============================================================================

import { db, ref, get, update } from './firebase-config.js';
import {
  CONFIG_PLANTA,
  normalizarAreaPlanta,
  resolverAreaRealEquipo,
  obtenerReglasArea,
  obtenerCatalogoAreas
} from './config-planta.js?v=2026-12-30v2';
import { calcularSemanaPms } from './semana-pms.js?v=2026-12-26a';
import {
  llaveCiclos,
  calcularHuellaRegistro,
  construirResumenEquipoPatch
} from './import-incremental-core.js?v=2026-12-28c';
import { entradasResumenEquipo } from './resumen-equipo-core.js?v=2027-01-01v1';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
export const PATH_ACTIVOS_CRITICOS = COL.activosCriticos || 'activos_criticos';
export const PATH_CICLOS_RECORDS = COL.ciclosRecords || 'moncon_ciclos_records_v3';
export const PATH_CICLOS_REGISTROS_V2 = COL.ciclosRegistrosV2 || 'ciclos_registros_v2';
export const PATH_CICLOS_HUELLAS_V2 = COL.ciclosHuellasV2 || 'ciclos_huellas_v2';
export const PATH_CICLOS_CONFIG = COL.ciclosConfig || 'moncon_ciclos_config_v3';
export const PATH_EQUIPOS_RESUMEN = COL.equiposResumen || 'equipos_resumen_v1';
export const PATH_KPIS_PORTAL = COL.kpisPortal || 'kpis_portal_v1';

import {
  esCodigoMhValido,
  formatearFechaLocalISO,
  hoyLocalISO,
  formatearFechaNegocio,
  obtenerInfoSemanaPms,
  esMotivoDetencion,
  normalizarListaRecords,
  construirIndiceCiclosPorEquipo,
  calcularAvanceCiclosPorArea
} from './ciclos-indice.js?v=2027-01-01v2';

// Reexporta el cálculo puro para no romper a los módulos que ya importan desde aquí.
export {
  esCodigoMhValido,
  formatearFechaLocalISO,
  hoyLocalISO,
  formatearFechaNegocio,
  obtenerInfoSemanaPms,
  esMotivoDetencion,
  construirIndiceCiclosPorEquipo,
  calcularAvanceCiclosPorArea
};

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Genera el HTML estandarizado de la insignia de estado en el ciclo actual
 * (`Pendiente en Ciclo`, `Medido en Ciclo`, `No Medido`).
 */
export function renderizarInsigniaCiclo(infoCiclo, { compact = false } = {}) {
  const estado = (infoCiclo && infoCiclo.estadoCicloActual) || 'PENDIENTE_EN_CICLO';
  const estadosDict = CONFIG_PLANTA.estadosCicloActual || {};
  const meta = (infoCiclo && infoCiclo.metaEstadoCiclo) || estadosDict[estado] || {
    etiqueta: 'Pendiente en ciclo',
    corta: 'Pendiente',
    css: 'mp-chip mp-chip--warn',
    icono: 'fa-clock'
  };

  let tooltip = meta.etiqueta;
  if (infoCiclo) {
    if (estado === 'MEDIDO_EN_CICLO' && infoCiclo.effectiveLastDate) {
      tooltip = `Medido en Ciclo · Últ. ejec: ${formatearFechaNegocio(infoCiclo.effectiveLastDate)} (${infoCiclo.diasRestantes >= 0 ? `+${infoCiclo.diasRestantes}d restantes` : `${infoCiclo.diasRestantes}d`})`;
    } else if (estado === 'NO_MEDIDO') {
      tooltip = `No Medido en Ciclo · Motivo: ${infoCiclo.motivoCiclo || 'Justificado en terreno'}`;
    } else if (infoCiclo.effectiveLastDate) {
      tooltip = `Pendiente en Ciclo · Últ. ejec: ${formatearFechaNegocio(infoCiclo.effectiveLastDate)} (${infoCiclo.diasRestantes}d)`;
    } else {
      tooltip = 'Pendiente en ciclo · sin ejecución registrada en el ciclo actual';
    }
  }

  const label = compact ? meta.corta : meta.etiqueta;
  return `<span class="${escapeHtml(meta.css)}" title="${escapeHtml(tooltip)}"><i class="fa-solid ${escapeHtml(meta.icono)} text-[9px]"></i><span>${escapeHtml(label)}</span></span>`;
}

/**
 * Inserta o actualiza un registro dentro del arreglo de `moncon_ciclos_records_v3`
 * haciendo MERGE inteligente por `semana + MH + OM/origen` sin perder historial,
 * y unificando el nombre de `area` real del equipo.
 */
function fusionarRegistroEnHistorialCiclos(recordsList, nuevoRec) {
  const cleanList = normalizarListaRecords(recordsList);
  const eqTarget = nuevoRec.e;
  const semTarget = nuevoRec.s;
  const omTarget = String(nuevoRec.om || '').trim().toUpperCase();

  let updated = false;
  const next = cleanList.map((r) => {
    const eq = String(r.e || '').trim().toUpperCase();
    // Si el equipo coincide, sincronizamos también su área histórica con el área real
    const baseRec = eq === eqTarget ? { ...r, a: nuevoRec.a } : r;

    if (
      !updated &&
      eq === eqTarget &&
      String(r.s || '').padStart(2, '0') === semTarget &&
      String(r.om || '').trim().toUpperCase() === omTarget
    ) {
      updated = true;
      return {
        ...baseRec,
        ...nuevoRec
      };
    }
    return baseRec;
  });

  if (!updated) {
    next.push(nuevoRec);
  }
  return next;
}

/**
 * Cruza automáticamente una medición o reporte de "No Medido" desde terreno
 * (`informes-om.html` o `sensores-dynamox.html`) hacia el ciclo vigente del
 * área real en `ciclos.html`.
 */
export async function sincronizarEventoCicloPorArea({
  mh,
  area = '',
  fecha = '',
  realizado = true,
  motivo = '',
  om = '',
  actividad = '',
  fuente = 'terreno',
  critico = undefined,
  activosMap = null
} = {}) {
  const eq = String(mh || '').trim().toUpperCase();
  if (!esCodigoMhValido(eq)) {
    return { synced: false, reason: 'codigo_no_mh' };
  }

  // 1. Resolver área real validada contra activos_criticos/{MH}
  let activosLookup = activosMap;
  if (!activosLookup || !activosLookup[eq]) {
    try {
      const snapAsset = await get(ref(db, `${PATH_ACTIVOS_CRITICOS}/${eq}`));
      if (snapAsset.exists()) {
        activosLookup = { ...activosLookup, [eq]: snapAsset.val() };
      }
    } catch (e) {
      // Continuar con respaldo de catálogo si falla lectura puntual
    }
  }

  const areaReal = resolverAreaRealEquipo(eq, area, activosLookup);
  const reglasArea = obtenerReglasArea(areaReal);
  const fechaIso = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '').trim()) ? String(fecha).trim() : hoyLocalISO();
  const pmsInfo = obtenerInfoSemanaPms(fechaIso);
  const omClean = String(om || fuente.toUpperCase()).trim().toUpperCase();
  const actClean = String(actividad || reglasArea.actividadCicloDefault || 'MONCON MEDICIÓN TERRENO').trim();
  const motivoClean = String(motivo || '').trim();

  // 2. Actualizar configuración individual del equipo en moncon_ciclos_config_v3/{MH}
  //    sin tocar otros equipos ni claves internas (_ruf_rul).
  let prevCfg = {};
  try {
    const cfgSnap = await get(ref(db, `${PATH_CICLOS_CONFIG}/${eq}`));
    if (cfgSnap.exists() && typeof cfgSnap.val() === 'object') {
      prevCfg = cfgSnap.val();
    }
  } catch (e) {}

  const nextCfg = {
    ...prevCfg,
    cycleDays: Number(prevCfg.cycleDays) || Number(reglasArea.cicloObjetivoDias) || 28,
    areaReal,
    ultimoCiclo: {
      estado: realizado ? 'MEDIDO' : 'NO_MEDIDO',
      fecha: fechaIso,
      semana: pmsInfo.week,
      pms: pmsInfo.code,
      area: areaReal,
      om: omClean,
      actividad: actClean,
      motivo: realizado ? motivoClean : (motivoClean || 'No medido en terreno'),
      fuente,
      updatedAt: Date.now()
    }
  };

  if (critico !== undefined) {
    nextCfg.critico = Boolean(critico);
  }

  if (realizado) {
    // Un registro de terreno, Informe OM o manual no cierra el ciclo (solo la OM
    // programada SAP NOTI/CTEC lo hace, js/ciclos-indice.js): queda en el historial
    // y no borra la fecha de última ejecución fijada a mano (overrideLastDate).
    nextCfg.standby = false;
  } else {
    nextCfg.standby = esMotivoDetencion(motivoClean);
    if (motivoClean) nextCfg.note = motivoClean;
  }

  // 3. Escribir únicamente la fila nueva/actualizada en ciclos_registros_v2
  //    (llave + huella) y actualizar equipos_resumen_v1 y kpis_portal_v1
  //    mediante update() multiruta atómico (sin reescribir moncon_ciclos_records_v3).
  const nowTs = Date.now();
  const nuevoRec = {
    s: pmsInfo.week,
    pms: pmsInfo.code,
    fp: fechaIso,
    fechaIso,
    a: areaReal,
    e: eq,
    equipo: eq,
    om: omClean,
    ac: actClean,
    t: 'D',
    tp: fuente === 'informes-om' ? 'Programada' : 'Seguimiento',
    r: realizado ? 1 : 0,
    fe: realizado ? fechaIso : '',
    m: realizado ? motivoClean : (motivoClean || 'No medido en terreno'),
    c: nextCfg.critico ? 1 : 0,
    origen: fuente
  };
  const llave = llaveCiclos(nuevoRec);
  const huella = await calcularHuellaRegistro(nuevoRec);
  const resumenPatch = construirResumenEquipoPatch(eq, {
    area: areaReal,
    ultimaMedicion: realizado ? fechaIso : (prevCfg.ultimoCiclo && prevCfg.ultimoCiclo.fecha) || '',
    ultimaOm: omClean,
    // DENTRO_CICLO solo lo da SAP (OM programada NOTI/CTEC); aquí no se marca.
    ...(realizado ? {} : { estadoCiclo: 'NO_MEDIDO' }),
    critico: Boolean(nextCfg.critico),
    actualizadoEn: nowTs
  });

  const multiPatch = {
    [`${PATH_CICLOS_CONFIG}/${eq}`]: nextCfg,
    [`${PATH_CICLOS_REGISTROS_V2}/${llave}`]: { ...nuevoRec, llave, huella, actualizadoEn: nowTs },
    [`${PATH_CICLOS_HUELLAS_V2}/${llave}`]: huella,
    // Campo por campo: no borra equipos_resumen_v1/{MH}/salud (índice guardado, etapa 4).
    ...entradasResumenEquipo(PATH_EQUIPOS_RESUMEN, eq, resumenPatch),
    [`${PATH_KPIS_PORTAL}/ultimaActualizacionCiclo`]: {
      mh: eq,
      area: areaReal,
      fecha: fechaIso,
      pms: pmsInfo.code,
      estado: realizado ? 'MEDIDO' : 'NO_MEDIDO',
      fuente,
      actualizadoEn: nowTs
    }
  };

  if (activosLookup && activosLookup[eq] && activosLookup[eq].area !== areaReal) {
    multiPatch[`${PATH_ACTIVOS_CRITICOS}/${eq}/area`] = areaReal;
    multiPatch[`${PATH_ACTIVOS_CRITICOS}/${eq}/updatedAt`] = nowTs;
  }

  await update(ref(db), multiPatch);

  return {
    synced: true,
    mh: eq,
    llave,
    area: areaReal,
    estadoCiclo: realizado ? 'REGISTRADO_EN_HISTORIAL' : 'NO_MEDIDO',
    semana: pmsInfo.week,
    pms: pmsInfo.code
  };
}

/**
 * Cruza en lote un conjunto de lecturas/sincronizaciones de sensores Dynamox
 * hacia los ciclos vigentes por área en una sola operación atómica.
 */
export async function sincronizarLoteDynamoxConCiclos(sensorPayloads = [], activosMap = null) {
  const items = Array.isArray(sensorPayloads) ? sensorPayloads : [];
  const byMh = new Map();

  items.forEach((p) => {
    if (!p || typeof p !== 'object') return;
    const eq = String(p.tagEquipo || p.mh || '').trim().toUpperCase();
    if (!esCodigoMhValido(eq)) return;
    if (!byMh.has(eq)) byMh.set(eq, []);
    byMh.get(eq).push(p);
  });

  if (byMh.size === 0) return { syncedCount: 0, areas: [] };

  let activosLookup = activosMap;
  if (!activosLookup || Object.keys(activosLookup).length === 0) {
    try {
      const snap = await get(ref(db, PATH_ACTIVOS_CRITICOS));
      activosLookup = snap.val() || {};
    } catch (e) {
      activosLookup = {};
    }
  }

  let currentConfig = {};
  try {
    const snapCfg = await get(ref(db, PATH_CICLOS_CONFIG));
    currentConfig = snapCfg.val() || {};
  } catch (e) {}

  const today = hoyLocalISO();
  const nowTs = Date.now();
  const multiPatch = {};
  const touchedAreas = new Set();
  let syncedCount = 0;

  for (const [eq, sensors] of byMh.entries()) {
    const sampleArea = sensors[0].area || '';
    const areaReal = resolverAreaRealEquipo(eq, sampleArea, activosLookup);
    const reglasArea = obtenerReglasArea(areaReal);
    const prevCfg = (currentConfig[eq] && typeof currentConfig[eq] === 'object') ? currentConfig[eq] : {};
    const cycleDays = Number(prevCfg.cycleDays) || Number(reglasArea.cicloObjetivoDias) || 28;

    const activeSensors = sensors.filter((s) => String(s.estadoConexion || '').toUpperCase() !== 'FUERA_DE_SERVICIO');
    let latestDate = '';
    let latestSensorInfo = null;

    activeSensors.forEach((s) => {
      const dt = String(s.fechaUltimaDescarga || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && (!latestDate || dt >= latestDate)) {
        latestDate = dt;
        latestSensorInfo = s;
      }
    });

    const elapsed = latestDate ? diffDaysLocal(today, latestDate) : null;

    if (latestDate && elapsed !== null && elapsed <= cycleDays) {
      const pmsInfo = obtenerInfoSemanaPms(latestDate);
      const actText = `LECTURA DYNAMOX (${latestSensorInfo.idSensor || 'SENSOR'}${latestSensorInfo.puntoMedicion ? ` · ${latestSensorInfo.puntoMedicion}` : ''})`;
      const nextEqCfg = {
        ...prevCfg,
        cycleDays,
        areaReal,
        standby: false,
        ultimoCiclo: {
          estado: 'MEDIDO',
          fecha: latestDate,
          semana: pmsInfo.week,
          pms: pmsInfo.code,
          area: areaReal,
          om: 'DYNAMOX',
          actividad: actText,
          motivo: '',
          fuente: 'dynamox',
          updatedAt: nowTs
        }
      };
      // Lectura Dynamox: historial. No borra overrideLastDate ni marca DENTRO_CICLO.

      const nuevoRec = {
        s: pmsInfo.week,
        pms: pmsInfo.code,
        fp: latestDate,
        fechaIso: latestDate,
        a: areaReal,
        e: eq,
        equipo: eq,
        om: 'DYNAMOX',
        ac: actText,
        t: 'D',
        tp: 'Seguimiento',
        r: 1,
        fe: latestDate,
        m: '',
        c: nextEqCfg.critico ? 1 : 0,
        origen: 'dynamox'
      };
      const llave = llaveCiclos(nuevoRec);
      const huella = await calcularHuellaRegistro(nuevoRec);

      multiPatch[`${PATH_CICLOS_CONFIG}/${eq}`] = nextEqCfg;
      multiPatch[`${PATH_CICLOS_REGISTROS_V2}/${llave}`] = { ...nuevoRec, llave, huella, actualizadoEn: nowTs };
      multiPatch[`${PATH_CICLOS_HUELLAS_V2}/${llave}`] = huella;
      Object.assign(multiPatch, entradasResumenEquipo(PATH_EQUIPOS_RESUMEN, eq, construirResumenEquipoPatch(eq, {
        area: areaReal,
        ultimaMedicion: latestDate,
        ultimaOm: 'DYNAMOX',
        critico: Boolean(nextEqCfg.critico),
        actualizadoEn: nowTs
      })));
      touchedAreas.add(areaReal);
      syncedCount += 1;
    } else if (activeSensors.length === 0 && sensors.length > 0) {
      const pmsInfo = obtenerInfoSemanaPms(today);
      const motivoFs = String(sensors[0].observaciones || 'Sensor Dynamox fuera de servicio').trim();
      const nextEqCfg = {
        ...prevCfg,
        cycleDays,
        areaReal,
        standby: esMotivoDetencion(motivoFs),
        note: motivoFs,
        ultimoCiclo: {
          estado: 'NO_MEDIDO',
          fecha: today,
          semana: pmsInfo.week,
          pms: pmsInfo.code,
          area: areaReal,
          om: 'DYNAMOX',
          actividad: 'CONTROL SENSORES DYNAMOX',
          motivo: motivoFs,
          fuente: 'dynamox',
          updatedAt: nowTs
        }
      };
      const nuevoRec = {
        s: pmsInfo.week,
        pms: pmsInfo.code,
        fp: today,
        fechaIso: today,
        a: areaReal,
        e: eq,
        equipo: eq,
        om: 'DYNAMOX',
        ac: 'CONTROL SENSORES DYNAMOX',
        t: 'D',
        tp: 'Seguimiento',
        r: 0,
        fe: '',
        m: motivoFs,
        c: prevCfg.critico ? 1 : 0,
        origen: 'dynamox'
      };
      const llave = llaveCiclos(nuevoRec);
      const huella = await calcularHuellaRegistro(nuevoRec);

      multiPatch[`${PATH_CICLOS_CONFIG}/${eq}`] = nextEqCfg;
      multiPatch[`${PATH_CICLOS_REGISTROS_V2}/${llave}`] = { ...nuevoRec, llave, huella, actualizadoEn: nowTs };
      multiPatch[`${PATH_CICLOS_HUELLAS_V2}/${llave}`] = huella;
      Object.assign(multiPatch, entradasResumenEquipo(PATH_EQUIPOS_RESUMEN, eq, construirResumenEquipoPatch(eq, {
        area: areaReal,
        ultimaOm: 'DYNAMOX',
        estadoCiclo: 'NO_MEDIDO',
        critico: Boolean(prevCfg.critico),
        actualizadoEn: nowTs
      })));
      touchedAreas.add(areaReal);
      syncedCount += 1;
    }
  }

  const keys = Object.keys(multiPatch);
  if (keys.length > 0) {
    multiPatch[`${PATH_KPIS_PORTAL}/ultimaActualizacionDynamox`] = {
      equiposSincronizados: syncedCount,
      actualizadoEn: nowTs
    };
    const allEntries = Object.entries(multiPatch);
    for (let i = 0; i < allEntries.length; i += 450) {
      await update(ref(db), Object.fromEntries(allEntries.slice(i, i + 450)));
    }
  }

  return {
    syncedCount,
    areas: Array.from(touchedAreas)
  };
}
