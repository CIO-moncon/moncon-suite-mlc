// ============================================================================
// cruce-ciclos-sap.js — Motor puro de cruce Ciclos (planilla interna) ↔ SAP
// ----------------------------------------------------------------------------
// - Sin dependencias de DOM ni Firebase (100 % puro y testeable).
// - Llave de cruce: (MH normalizado, semana PMS) + N° OM cuando exista en ambos.
// - Normaliza MH (mayúsculas, sin espacios) y áreas usando CONFIG_PLANTA.
// - Regla de los 28 días (usuario, 2026-12-30): el ciclo lo cierra SOLO una OM
//   PROGRAMADA de SAP en NOTI/CTEC. La planilla interna aporta el motivo de no
//   medición y su "medido" queda como historial (ultimaMedicionPlanillaISO).
//   Una OM emergente en NOTI/CTEC tampoco cierra ciclo ni cuenta como NOTI del cruce.
// ============================================================================

import { CONFIG_PLANTA, normalizarAreaPlanta } from './config-planta.js?v=2026-12-30v2';
import { tipoOrdenSapCiclo } from './ciclos-indice.js?v=2027-01-01v2';
import { normalizarCodigoMh } from './equipos-maestro.js?v=2027-01-01v1';
import {
  calcularSemanaPms,
  normalizarCodigoPms,
  hoySantiagoISO
} from './semana-pms.js?v=2026-12-26a';

export const ESTADOS_CRUCE_SAP = {
  OK: {
    codigo: 'OK',
    etiqueta: 'OK · Medido y CTEC',
    descripcion: 'Medido en planilla y notificado con CTEC y adjunto en SAP',
    prioridad: 5
  },
  FALTA_NOTI: {
    codigo: 'FALTA_NOTI',
    etiqueta: 'Falta NOTI en SAP',
    descripcion: 'Medido en planilla interna pero sin notificación en SAP',
    prioridad: 2
  },
  FALTA_CTEC_ANEXO: {
    codigo: 'FALTA_CTEC_ANEXO',
    etiqueta: 'Falta CTEC / anexo',
    descripcion: 'NOTI en SAP sin cierre técnico (CTEC) o sin adjunto',
    prioridad: 3
  },
  REVISAR_RESPALDO: {
    codigo: 'REVISAR_RESPALDO',
    etiqueta: 'Revisar respaldo',
    descripcion: 'NOTI en SAP pero sin medición registrada en la planilla interna',
    prioridad: 1
  },
  NO_MEDIDO: {
    codigo: 'NO_MEDIDO',
    etiqueta: 'No medido',
    descripcion: 'No medido en la semana según planilla interna',
    prioridad: 4
  }
};

function normalizarOm(raw) {
  return String(raw == null ? '' : raw).replace(/\s+/g, '').replace(/^0+(?=\d)/, '').toUpperCase();
}

function normalizarFechaIso(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const mCl = s.match(/^(\d{2})[-/](\d{2})[-/](\d{2,4})$/);
  if (mCl) {
    const y = mCl[3].length === 2 ? `20${mCl[3]}` : mCl[3];
    return `${y}-${mCl[2]}-${mCl[1]}`;
  }
  return '';
}

function diffDaysIso(refIso, targetIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refIso) || !/^\d{4}-\d{2}-\d{2}$/.test(targetIso)) return null;
  const [ry, rm, rd] = refIso.split('-').map(Number);
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const a = Date.UTC(ry, rm - 1, rd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((a - b) / 86400000);
}

function extraerSemanaRegistroCiclo(rec, fallbackYear) {
  if (!rec || typeof rec !== 'object') return '';
  const rawSem = rec.s ?? rec.semana ?? rec.pms ?? rec.semanaPms ?? rec.semanaPlanificada ?? '';
  const txt = String(rawSem).trim().toUpperCase();
  const fe = normalizarFechaIso(rec.fe || rec.fechaEjecucion || '');
  const fp = normalizarFechaIso(rec.fp || rec.fechaProgramada || '');
  const refDate = fe || fp;

  if (txt) {
    if (/^PMS\s*0?\d{1,2}\s*[-/]\s*\d{4}$/.test(txt)) {
      return normalizarCodigoPms(txt);
    }
    const mNum = txt.match(/^(?:S|SEM|W|PMS)?\s*0?(\d{1,2})$/);
    if (mNum) {
      const w = Number(mNum[1]);
      if (w >= 1 && w <= 53) {
        let year = fallbackYear;
        if (refDate) {
          const info = calcularSemanaPms(refDate);
          year = info.year;
        }
        return normalizarCodigoPms(`PMS${String(w).padStart(2, '0')}-${year}`);
      }
    }
  }
  if (refDate) return calcularSemanaPms(refDate).code;
  return '';
}

/** Semana PMS de una orden SAP (semanaPlanificada o fechaProgramada; la usa también salud-activo-core). */
export function extraerSemanaOrdenSap(ord, fallbackYear) {
  if (!ord || typeof ord !== 'object') return '';
  const rawSem = ord.semanaPlanificada || ord.semana || ord.pms || '';
  const txt = String(rawSem).trim().toUpperCase();
  if (txt) {
    if (/^PMS\s*0?\d{1,2}\s*[-/]\s*\d{4}$/.test(txt)) return normalizarCodigoPms(txt);
    const mNum = txt.match(/^(?:S|SEM|W|PMS)?\s*0?(\d{1,2})$/);
    if (mNum) {
      const w = Number(mNum[1]);
      if (w >= 1 && w <= 53) {
        const fp = normalizarFechaIso(ord.fechaProgramada || '');
        const y = fp ? calcularSemanaPms(fp).year : fallbackYear;
        return normalizarCodigoPms(`PMS${String(w).padStart(2, '0')}-${y}`);
      }
    }
  }
  const fp = normalizarFechaIso(ord.fechaProgramada || ord.fechaCreacion || '');
  if (fp) return calcularSemanaPms(fp).code;
  return '';
}

function normalizarEstadoSap(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  if (/\bCTEC\b|\bTECO\b|\bCLSD\b|CERR/.test(s)) return 'CTEC';
  if (/\bNOTI\b|\bNOTP\b|\bCNF\b|\bPCNF\b|NOTIF|EJEC|REALIZ/.test(s)) return 'NOTI';
  return 'PENDIENTE';
}

export function normalizarAreaCanon(rawArea, mh = '', activosCriticos = null, normalizarAreaFn = null) {
  if (typeof normalizarAreaFn === 'function') {
    const custom = normalizarAreaFn(rawArea, mh);
    if (custom) return custom;
  }
  const act = activosCriticos && mh ? activosCriticos[mh] : null;
  const candidate = (act && (act.area || act.areaReal)) || rawArea || '';
  const norm = normalizarAreaPlanta(candidate);
  if (norm && norm !== 'SIN ÁREA') return norm;
  const fallback = String(candidate || '').trim().toUpperCase();
  const m = fallback.match(/^(?:AR|AREA|ÁREA)\s*0*(\d{2})$/);
  if (m) {
    const code = `AREA ${m[1]}`;
    const matched = normalizarAreaPlanta(code);
    return matched || code;
  }
  return fallback || 'SIN ÁREA';
}

/**
 * Cruza los registros de la planilla interna de Ciclos con las órdenes exportadas de SAP
 * para una semana PMS determinada.
 *
 * @param {Array|Object} registrosCiclos - moncon_ciclos_records_v3
 * @param {Array|Object} ordenesSap - moncon_control_sap_v1
 * @param {string|Date} semana - Código PMS (ej. 'PMS51-2026', 'PMS53-2026') o fecha
 * @param {Object} [opciones]
 * @param {string} [opciones.fechaReferencia] - Fecha YYYY-MM-DD para cálculo de 28 días
 * @param {number} [opciones.cicloDiasDefecto=28] - Ciclo estándar en días (planilla interna)
 * @param {Object} [opciones.activosCriticos] - Mapa activos_criticos/{MH} para resolver área real
 * @param {Object} [opciones.configCiclos] - Mapa moncon_ciclos_config_v3/{MH} opcional
 * @param {Function} [opciones.normalizarArea] - Normalizador de área opcional
 */
export function cruzarCiclosSap(registrosCiclos, ordenesSap, semana, opciones = {}) {
  const fechaReferencia = normalizarFechaIso(opciones.fechaReferencia) || hoySantiagoISO();
  const semanaNorm = normalizarCodigoPms(semana || fechaReferencia, fechaReferencia);
  const yearMatch = semanaNorm.match(/PMS\d{2}-(\d{4})/);
  const targetYear = yearMatch ? Number(yearMatch[1]) : calcularSemanaPms(fechaReferencia).year;
  const cicloDiasDefecto = Number(opciones.cicloDiasDefecto) || 28;
  const activosCriticos = opciones.activosCriticos || {};
  const configCiclos = opciones.configCiclos || {};
  const normalizarAreaFn = opciones.normalizarArea || null;

  const listaCiclos = Array.isArray(registrosCiclos)
    ? registrosCiclos
    : Object.values(registrosCiclos || {});
  const listaSap = Array.isArray(ordenesSap)
    ? ordenesSap
    : Object.values(ordenesSap || {});

  // 1. Consolidar historial completo de planilla interna por MH (para regla de 28 días)
  const historialPorMh = new Map();
  const semanaCiclosPorMh = new Map();

  for (const rec of listaCiclos) {
    if (!rec || typeof rec !== 'object') continue;
    const mh = normalizarCodigoMh(rec.e || rec.equipo || rec.mh || rec.tagEquipo);
    if (!mh) continue;

    const fe = normalizarFechaIso(rec.fe || rec.fechaEjecucion || '');
    const fp = normalizarFechaIso(rec.fp || rec.fechaProgramada || '');
    const realizado = Number(rec.r) === 1 || rec.realizado === true;
    const obs = String(rec.m || rec.motivo || rec.observacion || '').trim();
    const om = normalizarOm(rec.om || rec.numeroOrden || '');
    const areaRaw = rec.a || rec.area || '';
    const semRec = extraerSemanaRegistroCiclo(rec, targetYear);

    if (!historialPorMh.has(mh)) {
      historialPorMh.set(mh, {
        mh,
        ultimaMedicionISO: '',
        ultimaObs: '',
        areaRaw: ''
      });
    }
    const hist = historialPorMh.get(mh);
    if (areaRaw && !hist.areaRaw) hist.areaRaw = areaRaw;

    if (realizado) {
      const fechaMed = fe || fp;
      if (fechaMed && (!hist.ultimaMedicionISO || fechaMed > hist.ultimaMedicionISO)) {
        hist.ultimaMedicionISO = fechaMed;
      }
    } else if (obs) {
      hist.ultimaObs = obs;
    }

    if (semRec === semanaNorm) {
      if (!semanaCiclosPorMh.has(mh)) {
        semanaCiclosPorMh.set(mh, {
          mh,
          medido: false,
          fechaMedicion: '',
          observaciones: [],
          oms: [],
          areaRaw: '',
          registros: []
        });
      }
      const entry = semanaCiclosPorMh.get(mh);
      entry.registros.push(rec);
      if (areaRaw && !entry.areaRaw) entry.areaRaw = areaRaw;
      if (om && !entry.oms.includes(om)) entry.oms.push(om);
      if (realizado) {
        entry.medido = true;
        const f = fe || fp;
        if (f && (!entry.fechaMedicion || f > entry.fechaMedicion)) entry.fechaMedicion = f;
      } else if (obs && !entry.observaciones.includes(obs)) {
        entry.observaciones.push(obs);
      }
    }
  }

  // 2. Indexar órdenes SAP de la semana objetivo por MH. De paso, la última OM
  //    PROGRAMADA en NOTI/CTEC de cada MH (cualquier semana) es la que cierra el ciclo.
  const semanaSapPorMh = new Map();
  const ultimoCierreSapPorMh = new Map();
  for (const ord of listaSap) {
    if (!ord || typeof ord !== 'object') continue;
    const mh = normalizarCodigoMh(ord.tagEquipo || ord.equipo || ord.mh || ord.e);
    if (!mh) continue;
    const estadoCierre = normalizarEstadoSap(ord.estadoSAP || ord.estado || '');
    const fechaCierre = normalizarFechaIso(ord.fechaProgramada || '');
    if ((estadoCierre === 'NOTI' || estadoCierre === 'CTEC') && fechaCierre
      && tipoOrdenSapCiclo(ord.tipoOrden) === 'PMS_PROGRAMADO'
      && (!ultimoCierreSapPorMh.has(mh) || fechaCierre > ultimoCierreSapPorMh.get(mh))) {
      ultimoCierreSapPorMh.set(mh, fechaCierre);
    }
    const semOrd = extraerSemanaOrdenSap(ord, targetYear);
    if (semOrd !== semanaNorm) continue;

    const om = normalizarOm(ord.numeroOrden || ord.om || '');
    const estadoSap = normalizarEstadoSap(ord.estadoSAP || ord.estado || '');
    const tieneAdjunto = Boolean(ord.tieneAdjunto || ord.adjunto || ord.urlAdjunto);
    const reprogramado = Boolean(ord.reprogramado)
      || /REPROG/i.test(`${ord.estadoSAP || ''} ${ord.estado || ''} ${ord.motivoDesviacion || ''} ${ord.observacion || ''}`);
    const areaRaw = ord.area || ord.areaPlanta || '';

    if (!semanaSapPorMh.has(mh)) {
      semanaSapPorMh.set(mh, {
        mh,
        ordenes: [],
        oms: [],
        areaRaw: ''
      });
    }
    const entry = semanaSapPorMh.get(mh);
    if (areaRaw && !entry.areaRaw) entry.areaRaw = areaRaw;
    if (om && !entry.oms.includes(om)) entry.oms.push(om);
    entry.ordenes.push({
      om,
      estadoSAP: estadoSap,
      tieneAdjunto,
      reprogramado,
      tipoOrden: tipoOrdenSapCiclo(ord.tipoOrden),
      descripcion: String(ord.descripcionTrabajo || '').trim()
    });
  }

  // 3. Evaluar cada MH presente en la semana (en planilla o en SAP)
  const mhsSemana = new Set([...semanaCiclosPorMh.keys(), ...semanaSapPorMh.keys()]);
  const items = [];
  const porEquipo = {};
  const conteos = {
    total: 0,
    OK: 0,
    FALTA_NOTI: 0,
    FALTA_CTEC_ANEXO: 0,
    REVISAR_RESPALDO: 0,
    NO_MEDIDO: 0,
    conReprog: 0,
    dentro28d: 0,
    fuera28d: 0
  };

  for (const mh of mhsSemana) {
    const cic = semanaCiclosPorMh.get(mh) || null;
    const sap = semanaSapPorMh.get(mh) || null;
    const hist = historialPorMh.get(mh) || null;

    const area = normalizarAreaCanon(
      (cic && cic.areaRaw) || (sap && sap.areaRaw) || (hist && hist.areaRaw) || '',
      mh,
      activosCriticos,
      normalizarAreaFn
    );

    const medidoEnSemana = Boolean(cic && cic.medido);
    const observacionPlanilla = cic && cic.observaciones.length
      ? cic.observaciones.join(' · ')
      : '';

    const ordenes = sap ? sap.ordenes : [];
    const omsCiclo = cic ? cic.oms : [];
    const omsSap = sap ? sap.oms : [];
    const omCoincidente = omsCiclo.find((om) => om && omsSap.includes(om)) || '';

    // Si hay OM coincidente, priorizar esa orden SAP para evaluar estado; si no, evaluar el conjunto de órdenes de la semana
    const ordenesClave = omCoincidente
      ? ordenes.filter((o) => o.om === omCoincidente)
      : ordenes;

    // Solo la OM programada cuenta como NOTI del cruce; una emergente no cierra ciclo.
    const ordenesProgClave = ordenesClave.filter((o) => o.tipoOrden === 'PMS_PROGRAMADO');
    const tieneNoti = ordenesProgClave.some((o) => o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC');
    const tieneCtec = ordenesProgClave.some((o) => o.estadoSAP === 'CTEC');
    const soloEmergenteNoti = !tieneNoti && ordenesClave.some((o) => o.tipoOrden !== 'PMS_PROGRAMADO' && (o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC'));
    const tieneAdjunto = ordenesClave.some((o) => o.tieneAdjunto);
    const tieneReprog = ordenes.some((o) => o.reprogramado);

    let estadoCruce;
    let detalleEstado;
    if (medidoEnSemana && tieneNoti && tieneCtec && tieneAdjunto) {
      estadoCruce = 'OK';
      detalleEstado = 'Medido y NOTI con CTEC y adjunto';
    } else if (medidoEnSemana && tieneNoti) {
      estadoCruce = 'FALTA_CTEC_ANEXO';
      const faltantes = [];
      if (!tieneCtec) faltantes.push('CTEC');
      if (!tieneAdjunto) faltantes.push('adjunto');
      detalleEstado = `NOTI en SAP · falta ${faltantes.join(' y ')}`;
    } else if (medidoEnSemana && !tieneNoti) {
      estadoCruce = 'FALTA_NOTI';
      detalleEstado = soloEmergenteNoti
        ? 'Medido en planilla · solo OM emergente en SAP (no cierra ciclo)'
        : (ordenes.length
          ? 'Medido en planilla · orden SAP aún PENDIENTE'
          : 'Medido en planilla · sin orden NOTI en SAP');
    } else if (!medidoEnSemana && tieneNoti) {
      estadoCruce = 'REVISAR_RESPALDO';
      detalleEstado = 'NOTI en SAP sin medición en planilla interna';
    } else {
      estadoCruce = 'NO_MEDIDO';
      detalleEstado = soloEmergenteNoti && !observacionPlanilla
        ? 'Solo OM emergente en SAP (historial, no cierra ciclo)'
        : observacionPlanilla
        ? `${observacionPlanilla}${tieneReprog ? ' · REPROG en SAP' : ''}`
        : (tieneReprog ? 'No medido · REPROG en SAP' : 'No medido en la semana');
    }

    // Regla de los 28 días: desde la última OM programada SAP NOTI/CTEC. Lo
    // "medido" de la planilla queda como historial (ultimaMedicionPlanillaISO).
    const ultimaMedicionISO = ultimoCierreSapPorMh.get(mh) || '';
    const ultimaMedicionPlanillaISO = hist ? hist.ultimaMedicionISO : '';
    const diasDesdeUltimaMedicion = ultimaMedicionISO
      ? diffDaysIso(fechaReferencia, ultimaMedicionISO)
      : null;
    const cfgEq = configCiclos[mh];
    const cicloDias = (cfgEq && Number(cfgEq.cycleDays) > 0) ? Number(cfgEq.cycleDays) : cicloDiasDefecto;
    const dentroCiclo28d = diasDesdeUltimaMedicion !== null && diasDesdeUltimaMedicion <= cicloDias;
    const estadoCiclo = diasDesdeUltimaMedicion === null
      ? 'SIN_MEDICION'
      : (dentroCiclo28d ? 'DENTRO_28D' : 'FUERA_28D');

    const item = {
      mh,
      area,
      semana: semanaNorm,
      estadoCruce,
      etiquetaEstado: ESTADOS_CRUCE_SAP[estadoCruce].etiqueta,
      detalleEstado,
      medidoEnSemana,
      fechaMedicionSemana: cic ? cic.fechaMedicion : '',
      observacionPlanilla,
      omsCiclo,
      omsSap,
      omCoincidente,
      tieneOrdenSap: ordenes.length > 0,
      tieneNoti,
      tieneCtec,
      tieneAdjunto,
      tieneReprog,
      soloEmergenteNoti,
      estadoSapDominante: tieneCtec ? 'CTEC' : (tieneNoti ? 'NOTI' : (ordenes.length ? 'PENDIENTE' : 'SIN_OM')),
      ultimaMedicionISO,
      ultimaMedicionPlanillaISO,
      diasDesdeUltimaMedicion,
      cicloDias,
      dentroCiclo28d,
      estadoCiclo
    };

    items.push(item);
    porEquipo[mh] = item;

    conteos.total += 1;
    conteos[estadoCruce] += 1;
    if (tieneReprog) conteos.conReprog += 1;
    if (dentroCiclo28d) conteos.dentro28d += 1;
    else conteos.fuera28d += 1;
  }

  items.sort((a, b) => {
    const pa = ESTADOS_CRUCE_SAP[a.estadoCruce].prioridad;
    const pb = ESTADOS_CRUCE_SAP[b.estadoCruce].prioridad;
    if (pa !== pb) return pa - pb;
    if (a.area !== b.area) return a.area.localeCompare(b.area, 'es');
    return a.mh.localeCompare(b.mh);
  });

  // 4. Resumen de cumplimiento unificado sobre el universo completo de la planilla interna
  const mhsCicloUniverso = new Set([...historialPorMh.keys(), ...ultimoCierreSapPorMh.keys()]);
  let dentroTotal = 0;
  let fueraTotal = 0;
  let sinMedTotal = 0;
  for (const mh of mhsCicloUniverso) {
    const fCierre = ultimoCierreSapPorMh.get(mh) || '';
    const d = fCierre ? diffDaysIso(fechaReferencia, fCierre) : null;
    const cfgEq = configCiclos[mh];
    const cicloDias = (cfgEq && Number(cfgEq.cycleDays) > 0) ? Number(cfgEq.cycleDays) : cicloDiasDefecto;
    if (d === null) {
      sinMedTotal += 1;
      fueraTotal += 1;
    } else if (d <= cicloDias) {
      dentroTotal += 1;
    } else {
      fueraTotal += 1;
    }
  }
  const totalEquiposCiclo = mhsCicloUniverso.size;
  const porcentajeCumplimiento = totalEquiposCiclo > 0
    ? Math.round((dentroTotal / totalEquiposCiclo) * 100)
    : null;

  return {
    semana: semanaNorm,
    fechaReferencia,
    items,
    porEquipo,
    conteos,
    resumenCumplimiento: {
      totalEquipos: totalEquiposCiclo,
      dentroCiclo28d: dentroTotal,
      fueraCiclo28d: fueraTotal,
      sinMedicion: sinMedTotal,
      porcentajeCumplimiento,
      medidosSemana: items.filter((i) => i.medidoEnSemana).length,
      okSapSemana: conteos.OK
    }
  };
}
