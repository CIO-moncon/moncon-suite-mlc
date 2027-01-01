// ============================================================================
// ciclos-indice.js — Índice consolidado de ciclos por equipo MH (módulo PURO)
// ----------------------------------------------------------------------------
// Única fuente de verdad del cálculo que muestra Control de Ciclos
// (ciclos.html): universo de equipos, estado VENCIDO / PRÓXIMO / AL DÍA /
// SIN MEDICIÓN / FUERA DE LÍNEA y avance por área real.
//
// No importa Firebase ni toca el DOM, para que lo usen por igual:
//   - js/ciclos.js (módulo Ciclos)
//   - index.html (KPI del portal)
//   - worker-pancha (herramienta MCP equiposFueraDeCiclo de Pancha)
//   - tests/ (node --test)
// ============================================================================

import {
  CONFIG_PLANTA,
  esAreaOficialPlanta,
  normalizarAreaPlanta,
  resolverAreaRealEquipo,
  obtenerReglasArea,
  obtenerCatalogoAreas
} from './config-planta.js?v=2026-12-30v2';
import { calcularSemanaPms } from './semana-pms.js?v=2026-12-26a';
import { normalizarCodigoEquipo, tagEquipoDeRegistro, parseFlexibleDate } from './dynamox-core.js?v=2027-01-01v1';
import { coberturaDynamoxEquipo, etiquetaCoberturaDynamox } from './puntos-equipo-core.js?v=2026-12-30v1';

const MH_REGEX = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.reglaMh && CONFIG_PLANTA.firebase.reglaMh.expresion) || /^MH\d{3,6}[A-Z]?$/;
const STAND_BY_WORDS = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.palabrasStandBy) || [
  'f/s', 'fuera de servicio', 'fuera de linea', 'fuera de línea',
  'detenido', 'detenida', 'reserva', 'stand by', 'standby', 'desarmado', 'desenergizado'
];

export function esCodigoMhValido(code) {
  return MH_REGEX.test(String(code || '').trim().toUpperCase());
}

export function formatearFechaLocalISO(dt = new Date()) {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function hoyLocalISO() {
  return formatearFechaLocalISO(new Date());
}

export function formatearFechaNegocio(dateStr) {
  const s = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '—';
  const [y, m, d] = s.split('-');
  return `${d}-${m}-${y.slice(-2)}`;
}

// Semana PMS unificada (America/Santiago, regla ISO-8601/SAP incluyendo semana 53)
export function obtenerInfoSemanaPms(dateOrIso = new Date()) {
  const pref = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.pms) || 'PMS';
  const info = calcularSemanaPms(dateOrIso);
  return {
    week: info.week,
    year: info.year,
    code: `${pref}${info.week}-${info.year}`
  };
}

export function esMotivoDetencion(texto) {
  const s = String(texto || '').toLowerCase();
  if (!s) return false;
  return STAND_BY_WORDS.some((w) => s.includes(w));
}

export function normalizarListaRecords(recordsRaw) {
  if (!recordsRaw) return [];
  const list = Array.isArray(recordsRaw) ? recordsRaw : Object.values(recordsRaw);
  return list.filter((r) => r && typeof r === 'object' && esCodigoMhCodeSafe(r.e));
}

function esCodigoMhCodeSafe(code) {
  return MH_REGEX.test(String(code || '').trim().toUpperCase());
}

function diffDaysLocal(refIso, targetIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(refIso || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(targetIso || ''))) {
    return null;
  }
  const refDt = new Date(`${refIso}T00:00:00`);
  const tgtDt = new Date(`${targetIso}T00:00:00`);
  if (Number.isNaN(refDt.getTime()) || Number.isNaN(tgtDt.getTime())) return null;
  return Math.round((refDt - tgtDt) / 86400000);
}

// ============================================================================
// REGLA DE CIERRE DEL CICLO (usuario, 2026-12-30)
// ----------------------------------------------------------------------------
// Lo único que cierra (reinicia) el ciclo de un equipo es SAP con una OM
// PROGRAMADA en NOTI/CTEC: en la ruta de ciclo se mide el equipo completo
// (conjunto motriz y poleas, todos sus puntos). Una OM emergente (aunque esté en
// NOTI/CTEC), una medición puntual, la planilla de Ciclos, terreno, un Informe OM
// suelto o una lectura Dynamox parcial pueden ser un solo punto en duda: quedan
// en el historial y NO reinician el ciclo. La planilla aporta el motivo de no
// medición (y el Stand By). La única excepción es Dynamox con el 100 % de los
// puntos del equipo sensorizados y reportando (ver coberturaDynamoxEquipo).
// ============================================================================

/** Origen de los registros derivados de Control SAP (únicos que cierran ciclo). */
export const ORIGEN_CIERRE_SAP = 'control-sap';

/**
 * Tipo de OM SAP con la misma regla que Control SAP (normalizeTipoOrden de
 * control-sap.js): vacío = PMS_PROGRAMADO.
 * @param {unknown} raw
 * @returns {'PMS_PROGRAMADO'|'EMERGENTE'|'CORRECTIVO'}
 */
export function tipoOrdenSapCiclo(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!s) return 'PMS_PROGRAMADO';
  if (s === 'EMERGENTE' || /EMERG|URG|PM03|ZEM|IMPREV|NO\s*PROG/.test(s)) return 'EMERGENTE';
  if (s === 'CORRECTIVO' || /CORR|PM04|ZCO|FALLA/.test(s)) return 'CORRECTIVO';
  return 'PMS_PROGRAMADO';
}

/**
 * ¿Este registro cierra el ciclo del equipo? Solo una OM PROGRAMADA de SAP en
 * NOTI/CTEC (registro derivado de Control SAP, o fila de historial a la que se
 * le cruzó esa misma OM con `cierreSap`). Todo lo demás es historial.
 * @param {any} r
 * @returns {boolean}
 */
export function registroCierraCiclo(r) {
  if (!r || typeof r !== 'object' || r.r !== 1 || !r.fe) return false;
  if (r.cierreSap === true) return true;
  return String(r.origen || '') === ORIGEN_CIERRE_SAP && String(r.tp || '') === 'Programada';
}

/**
 * Etiqueta corta del tipo de evento de historial (no cierra ciclo).
 * @param {any} r
 * @returns {string}
 */
export function tipoEventoHistorial(r) {
  const origen = String((r && r.origen) || '');
  const tp = String((r && r.tp) || '');
  if (origen === ORIGEN_CIERRE_SAP) return tp === 'Emergente' ? 'OM emergente' : (tp === 'Correctiva' ? 'OM correctiva' : 'OM SAP');
  if (origen === 'dynamox') return 'Dynamox parcial';
  if (origen === 'informes-om') return 'Informe OM';
  if (origen === 'emergente-puntos') return 'Emergente / puntual';
  if (origen === 'terreno' || origen === 'ciclos-manual') return 'Registro manual';
  return 'Planilla Ciclos';
}

/**
 * Consolida el estado de ciclo por equipo MH cruzando:
 *   - activos_criticos/{MH} (fuente maestra de `area` real)
 *   - moncon_ciclos_records_v3 (historial de mediciones e intentos)
 *   - moncon_ciclos_config_v3/{MH} (ciclos personalizados, standby y último cruce)
 *   - extraEquipments (opcional, ej. tags presentes en Dynamox)
 */
/** Días sin ningún dato (vibración, aceite, ciclo) para asumir Stand By. */
export const DIAS_STANDBY_SIN_DATOS = 365;

/**
 * Fecha ISO del último dato de un equipo según equipos_resumen_v1 (campo
 * ultimaMedicion, que actualizan Ciclos, Aceite y Mediciones TAG sin retroceder).
 */
export function ultimosDatosDesdeResumen(resumen = {}) {
  const out = {};
  Object.entries(resumen || {}).forEach(([k, v]) => {
    if (!v || typeof v !== 'object') return;
    const mh = String(v.mh || k || '').trim().toUpperCase();
    const f = String(v.ultimaMedicion || '').slice(0, 10);
    if (mh && /^\d{4}-\d{2}-\d{2}$/.test(f) && (!out[mh] || f > out[mh])) out[mh] = f;
  });
  return out;
}

export function construirIndiceCiclosPorEquipo({
  recordsRaw = [],
  configRaw = {},
  activosRaw = {},
  extraEquipments = [],
  refDateStr = hoyLocalISO(),
  ultimosDatosPorMh = {},
  dynamoxSensoresRaw = {},
  seguimientosModulo = {}
} = {}) {
  const refIso = /^\d{4}-\d{2}-\d{2}$/.test(String(refDateStr || '')) ? refDateStr : hoyLocalISO();
  // Sensores Dynamox por MH (para la cobertura 100 %: ver puntos-equipo-core.js)
  const sensoresPorMh = new Map();
  Object.values((dynamoxSensoresRaw && typeof dynamoxSensoresRaw === 'object') ? dynamoxSensoresRaw : {}).forEach((sx) => {
    if (!sx || typeof sx !== 'object') return;
    const mhSx = tagEquipoDeRegistro(sx);
    if (!esCodigoMhValido(mhSx)) return;
    if (!sensoresPorMh.has(mhSx)) sensoresPorMh.set(mhSx, []);
    sensoresPorMh.get(mhSx).push(sx);
  });
  const refDate = new Date(`${refIso}T00:00:00`);
  const records = normalizarListaRecords(recordsRaw);
  const activos = (activosRaw && typeof activosRaw === 'object') ? activosRaw : {};
  const rawCfg = (configRaw && typeof configRaw === 'object') ? configRaw : {};

  const map = new Map();

  const ensureEntry = (mhRaw, rawAreaHint = '', critHint = false) => {
    const eq = String(mhRaw || '').trim().toUpperCase();
    if (!esCodigoMhValido(eq)) return null;
    if (!map.has(eq)) {
      const areaReal = resolverAreaRealEquipo(eq, rawAreaHint, activos);
      map.set(eq, {
        equipo: eq,
        area: areaReal,
        enActivosCriticos: Boolean(activos[eq]),
        critico: Boolean(critHint),
        lastEjecDate: '',
        lastEjecAct: '',
        lastEjecSem: '',
        lastEjecOm: '',
        fuenteCierre: '',
        lastHistDate: '',
        lastHistTipo: '',
        lastHistAct: '',
        totalHistorial: 0,
        lastProgDate: '',
        lastPendingProgDate: '',
        lastNoMedidoDate: '',
        lastNoMedidoMotivo: '',
        lastMotivo: '',
        latestRecordDate: '',
        latestSem: '',
        autoStandBy: false,
        totalMediciones: 0,
        totalPendientes: 0
      });
    } else if (rawAreaHint && (!activos[eq] || !activos[eq].area)) {
      const entry = map.get(eq);
      if (!entry.area || entry.area === CONFIG_PLANTA.areaPorDefecto) {
        entry.area = resolverAreaRealEquipo(eq, rawAreaHint, activos);
      }
    }
    return map.get(eq);
  };

  // 1. Sembrar todos los equipos de activos_criticos con su área real maestra
  Object.entries(activos).forEach(([mhKey, val]) => {
    if (!val || typeof val !== 'object') return;
    const critDirecto = String(val.criticidad || '').toUpperCase() === 'CRITICO';
    ensureEntry(mhKey, val.area || '', critDirecto);
  });

  // 2. Procesar todos los registros históricos de ciclos
  for (const r of records) {
    const eq = String(r.e || '').trim().toUpperCase();
    const item = ensureEntry(eq, r.a || '', r.c === 1);
    if (!item) continue;
    if (r.c === 1) item.critico = true;

    const recDate = r.fe || r.fp || '';
    const recSem = String(r.s || '').padStart(2, '0');
    const isMoreRecent = (recDate > item.latestRecordDate) || (recDate === item.latestRecordDate && recSem >= item.latestSem);

    if (isMoreRecent) {
      item.latestRecordDate = recDate;
      if (recSem) item.latestSem = recSem;
      if (!activos[eq] || !activos[eq].area) {
        const normRecArea = normalizarAreaPlanta(r.a, eq);
        if (normRecArea) item.area = normRecArea;
      }
      item.autoStandBy = (r.r !== 1 && esMotivoDetencion(r.m));
    }

    if (r.r === 1 && r.fe && registroCierraCiclo(r)) {
      // Cierre de ciclo: OM programada SAP NOTI/CTEC (equipo completo).
      item.totalMediciones += 1;
      if (!item.lastEjecDate || r.fe >= item.lastEjecDate) {
        item.lastEjecDate = r.fe;
        item.lastEjecAct = r.ac || '';
        item.lastEjecSem = r.s || '';
        item.lastEjecOm = r.om || '';
        item.fuenteCierre = 'SAP_PROGRAMADA';
      }
    } else if (r.r === 1 && r.fe) {
      // Emergente, puntual, planilla, terreno, Informe OM o Dynamox parcial:
      // queda en el historial, no reinicia el ciclo.
      item.totalHistorial += 1;
      if (!item.lastHistDate || r.fe >= item.lastHistDate) {
        item.lastHistDate = r.fe;
        item.lastHistTipo = tipoEventoHistorial(r);
        item.lastHistAct = r.ac || '';
      }
    } else if (r.r === 0) {
      item.totalPendientes += 1;
      const attemptDate = r.fp || r.fe || '';
      const motivoClean = String(r.m || '').trim();
      if (!item.lastProgDate || (attemptDate && attemptDate >= item.lastProgDate)) {
        item.lastProgDate = attemptDate;
        if (motivoClean) item.lastMotivo = motivoClean;
        if (!item.lastEjecAct) item.lastEjecAct = r.ac || '';
      }
      if (motivoClean) {
        if (!item.lastNoMedidoDate || (attemptDate && attemptDate >= item.lastNoMedidoDate)) {
          item.lastNoMedidoDate = attemptDate;
          item.lastNoMedidoMotivo = motivoClean;
        }
      } else if (attemptDate) {
        if (!item.lastPendingProgDate || attemptDate >= item.lastPendingProgDate) {
          item.lastPendingProgDate = attemptDate;
        }
      }
    }
  }

  // 3. Incorporar equipos configurados en moncon_ciclos_config_v3 (ignorando _ruf_rul)
  Object.entries(rawCfg).forEach(([mhKey, cfgVal]) => {
    if (!esCodigoMhValido(mhKey) || !cfgVal || typeof cfgVal !== 'object') return;
    const item = ensureEntry(mhKey, cfgVal.areaReal || '', Boolean(cfgVal.critico));
    if (!item) return;

    const uc = cfgVal.ultimoCiclo;
    if (uc && typeof uc === 'object' && uc.fecha) {
      if (!activos[item.equipo] && uc.area) {
        item.area = resolverAreaRealEquipo(item.equipo, uc.area, activos);
      }
      // ultimoCiclo MEDIDO lo escriben terreno, Informes OM, el botón manual y
      // Dynamox (nunca SAP): es historial, no cierra el ciclo.
      if (uc.estado === 'MEDIDO') {
        if (!item.lastHistDate || uc.fecha >= item.lastHistDate) {
          item.lastHistDate = uc.fecha;
          item.lastHistTipo = tipoEventoHistorial({ origen: uc.fuente });
          item.lastHistAct = uc.actividad || item.lastHistAct;
        }
      } else if (uc.estado === 'NO_MEDIDO' && (!item.lastNoMedidoDate || uc.fecha >= item.lastNoMedidoDate)) {
        item.lastNoMedidoDate = uc.fecha;
        item.lastNoMedidoMotivo = String(uc.motivo || 'No medido en terreno').trim();
        item.lastMotivo = item.lastNoMedidoMotivo;
      }
    }
  });

  // 4. Incorporar equipos adicionales (p. ej. sensores Dynamox registrados)
  (Array.isArray(extraEquipments) ? extraEquipments : []).forEach((ext) => {
    if (!ext) return;
    if (typeof ext === 'string') ensureEntry(ext);
    else if (typeof ext === 'object') ensureEntry(ext.mh || ext.tagEquipo || ext.equipo, ext.area || '');
  });

  // 5. Calcular estado consolidado y estado en el ciclo actual por equipo
  const list = [];
  const mapByMh = {};
  const estadosDict = CONFIG_PLANTA.estadosCicloActual || {};
  const umbralProximo = Number(CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.umbralProximoDias) || 7;

  for (const [eq, item] of map.entries()) {
    const cfg = (rawCfg[eq] && typeof rawCfg[eq] === 'object') ? rawCfg[eq] : {};
    const areaReal = resolverAreaRealEquipo(eq, item.area || cfg.areaReal || '', activos);
    const reglasArea = obtenerReglasArea(areaReal);
    const defaultCycle = Number(reglasArea.cicloObjetivoDias) || Number(CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.cicloEstandarDias) || 30;
    const cycleDaysConfig = cfg.cycleDays ? Number(cfg.cycleDays) : defaultCycle;
    // D3: un seguimiento ACTIVO del módulo Seguimientos acorta el ciclo (solo se
    // lee, no se escribe cycleDays). Lo que cierra el ciclo no cambia: la OM
    // PROGRAMADA (o la fecha fijada por un administrador / Dynamox 100 %).
    const segModulo = (seguimientosModulo && typeof seguimientosModulo === 'object' && seguimientosModulo[eq]) || null;
    const diasModulo = segModulo && Number(segModulo.dias) > 0 ? Number(segModulo.dias) : 0;
    const cicloPorModulo = diasModulo > 0 && diasModulo < cycleDaysConfig;
    const cycleDays = cicloPorModulo ? diasModulo : cycleDaysConfig;

    // Fecha que cierra el ciclo: OM programada SAP (o la fecha fijada a mano por un
    // administrador, la más reciente de las dos). Dynamox 100 % solo cuenta cuando
    // SAP no cerró dentro del ciclo: la OM programada SAP siempre prevalece.
    const overrideIso = /^\d{4}-\d{2}-\d{2}$/.test(String(cfg.overrideLastDate || '')) ? String(cfg.overrideLastDate) : '';
    let effectiveLastDate = item.lastEjecDate || '';
    let fuenteCierre = effectiveLastDate ? (item.fuenteCierre || 'SAP_PROGRAMADA') : '';
    if (overrideIso && overrideIso >= effectiveLastDate) {
      effectiveLastDate = overrideIso;
      fuenteCierre = 'MANUAL_ADMIN';
    }
    const coberturaDynamox = coberturaDynamoxEquipo({
      activo: activos[eq] || null,
      sensores: sensoresPorMh.get(eq) || [],
      refIso,
      cycleDays
    });
    const diasSap = effectiveLastDate ? diffDaysLocal(refIso, effectiveLastDate) : null;
    const sapDentroDeCiclo = diasSap !== null && diasSap <= cycleDays;
    if (coberturaDynamox.completo && coberturaDynamox.fecha && !sapDentroDeCiclo && coberturaDynamox.fecha > effectiveLastDate) {
      effectiveLastDate = coberturaDynamox.fecha;
      fuenteCierre = 'DYNAMOX_100';
    }
    const isCritico = cfg.critico !== undefined ? Boolean(cfg.critico) : Boolean(item.critico);
    // Stand By por antigüedad: el último dato conocido (ciclo, aceite, vibración) tiene más
    // de DIAS_STANDBY_SIN_DATOS. Lo marcado a mano en la configuración siempre manda.
    const fechasDato = [effectiveLastDate, (ultimosDatosPorMh && ultimosDatosPorMh[eq]) || ''].filter((f) => /^\d{4}-\d{2}-\d{2}/.test(String(f)));
    const ultimoDatoIso = fechasDato.length ? fechasDato.map((f) => String(f).slice(0, 10)).sort().pop() : '';
    const diasSinDatos = ultimoDatoIso ? diffDaysLocal(refIso, ultimoDatoIso) : null;
    const standbyPorAntiguedad = diasSinDatos !== null && diasSinDatos > DIAS_STANDBY_SIN_DATOS;
    const isStandBy = cfg.standby !== undefined ? Boolean(cfg.standby) : (Boolean(item.autoStandBy) || standbyPorAntiguedad);
    const isSeguimiento = !isStandBy && (cycleDays !== defaultCycle || Boolean(segModulo));

    let diasTranscurridos = null;
    let diasRestantes = null;
    let nextDateStr = '—';
    let projectedDateStr = '—';
    let projectedPms = '';
    let status = 'SIN_MEDICION';

    if (effectiveLastDate) {
      diasTranscurridos = diffDaysLocal(refIso, effectiveLastDate);
      if (diasTranscurridos !== null) {
        diasRestantes = cycleDays - diasTranscurridos;
        const lastDt = new Date(`${effectiveLastDate}T00:00:00`);
        const nextDt = new Date(lastDt);
        nextDt.setDate(nextDt.getDate() + cycleDays);
        nextDateStr = formatearFechaLocalISO(nextDt);

        const projected = new Date(nextDt);
        if (projected < refDate) {
          const deltaDays = Math.ceil((refDate - projected) / 86400000);
          const steps = Math.max(1, Math.ceil(deltaDays / cycleDays));
          projected.setDate(projected.getDate() + steps * cycleDays);
        }
        projectedDateStr = formatearFechaLocalISO(projected);
        projectedPms = obtenerInfoSemanaPms(projectedDateStr).code;
      }
    }

    if (isStandBy) {
      status = 'FUERA_DE_LINEA';
    } else if (effectiveLastDate && diasRestantes !== null) {
      if (diasRestantes < 0) status = 'VENCIDO';
      else if (diasRestantes <= umbralProximo) status = 'PROXIMO';
      else status = 'ALDIA';
    }

    // Determinación exacta del Estado en el Ciclo Actual:
    //   - NO_MEDIDO: Stand By activo o intento reciente (<= cycleDays) marcado como r=0 con motivo explícito
    //     cuya fecha sea >= última medición ejecutada.
    //   - MEDIDO_EN_CICLO: tiene medición válida dentro de su ventana de ciclo (diasRestantes >= 0) y no tiene
    //     una orden pendiente sin ejecutar posterior a esa medición.
    //   - PENDIENTE_EN_CICLO: vencido, sin medición histórica, o con orden programada pendiente posterior.
    const noMedidoDias = item.lastNoMedidoDate ? diffDaysLocal(refIso, item.lastNoMedidoDate) : null;
    const tieneNoMedidoVigente = Boolean(
      item.lastNoMedidoMotivo &&
      noMedidoDias !== null &&
      noMedidoDias <= cycleDays &&
      (!effectiveLastDate || item.lastNoMedidoDate >= effectiveLastDate)
    );

    let estadoCicloActual = 'PENDIENTE_EN_CICLO';
    let motivoCiclo = '';

    if (isStandBy || tieneNoMedidoVigente) {
      estadoCicloActual = 'NO_MEDIDO';
      motivoCiclo = tieneNoMedidoVigente
        ? item.lastNoMedidoMotivo
        : (cfg.note || item.lastMotivo || 'Stand By / Fuera de línea');
    } else if (
      effectiveLastDate &&
      diasRestantes !== null &&
      diasRestantes >= 0 &&
      (!item.lastPendingProgDate || effectiveLastDate >= item.lastPendingProgDate)
    ) {
      estadoCicloActual = 'MEDIDO_EN_CICLO';
    } else {
      estadoCicloActual = 'PENDIENTE_EN_CICLO';
    }

    const metaEstadoCiclo = estadosDict[estadoCicloActual] || {
      clave: estadoCicloActual,
      etiqueta: estadoCicloActual === 'MEDIDO_EN_CICLO' ? 'Medido en ciclo' : (estadoCicloActual === 'NO_MEDIDO' ? 'No Medido' : 'Pendiente en ciclo'),
      corta: estadoCicloActual === 'MEDIDO_EN_CICLO' ? 'Medido' : (estadoCicloActual === 'NO_MEDIDO' ? 'No Medido' : 'Pendiente'),
      css: estadoCicloActual === 'MEDIDO_EN_CICLO' ? 'mp-chip mp-chip--ok' : (estadoCicloActual === 'NO_MEDIDO' ? 'mp-chip mp-chip--neutral' : 'mp-chip mp-chip--warn'),
      icono: estadoCicloActual === 'MEDIDO_EN_CICLO' ? 'fa-circle-check' : (estadoCicloActual === 'NO_MEDIDO' ? 'fa-ban' : 'fa-clock'),
      orden: 0
    };

    const consolidated = {
      ...item,
      area: areaReal,
      reglasArea,
      critico: isCritico,
      isStandBy,
      standbyPorAntiguedad: cfg.standby === undefined && !item.autoStandBy && standbyPorAntiguedad,
      ultimoDatoIso,
      diasSinDatos,
      cycleDays,
      cycleDaysConfig,
      seguimientoModulo: segModulo,
      cicloPorModulo,
      defaultCycleDays: defaultCycle,
      isSeguimiento,
      effectiveLastDate,
      fuenteCierre,
      coberturaDynamox,
      etiquetaDynamox: etiquetaCoberturaDynamox(coberturaDynamox),
      diasTranscurridos,
      diasRestantes,
      nextDateStr,
      projectedDateStr: isStandBy ? '—' : projectedDateStr,
      projectedPms: isStandBy ? '' : projectedPms,
      status,
      estadoCicloActual,
      metaEstadoCiclo,
      motivoCiclo,
      note: cfg.note || '',
      ultimoCiclo: cfg.ultimoCiclo || null
    };

    list.push(consolidated);
    mapByMh[eq] = consolidated;
  }

  const areasResumen = calcularAvanceCiclosPorArea(list, activos);

  return {
    list,
    mapByMh,
    areasResumen,
    catalogoAreas: obtenerCatalogoAreas(activos, list.map((x) => x.area))
  };
}

/**
 * Calcula en tiempo real el porcentaje de cumplimiento y desglose del ciclo
 * vigente para cada área real de la planta.
 */
export function calcularAvanceCiclosPorArea(consolidatedList = [], activosRaw = null) {
  const catalog = obtenerCatalogoAreas(activosRaw, consolidatedList.map((x) => x.area));
  const byArea = new Map();

  catalog.forEach((cat) => {
    byArea.set(cat.codigo, {
      area: cat.codigo,
      etiqueta: cat.etiqueta || cat.codigo,
      proceso: cat.proceso,
      reglas: cat.reglas,
      total: 0,
      enActivosCriticos: cat.totalActivosCriticos || 0,
      medidos: 0,
      pendientes: 0,
      noMedidos: 0,
      vencidos: 0,
      proximos: 0,
      pctCumplimiento: 0,
      pctCoberturaGestionada: 0
    });
  });

  consolidatedList.forEach((item) => {
    let areaKey = item.area || CONFIG_PLANTA.areaPorDefecto || 'PLANTA';
    if (!esAreaOficialPlanta(areaKey)) {
      areaKey = resolverAreaRealEquipo(item.equipo, '', activosRaw);
    }
    if (!esAreaOficialPlanta(areaKey)) return;
    if (!byArea.has(areaKey)) {
      const reglas = obtenerReglasArea(areaKey);
      byArea.set(areaKey, {
        area: areaKey,
        etiqueta: areaKey,
        proceso: reglas.proceso,
        reglas,
        total: 0,
        enActivosCriticos: 0,
        medidos: 0,
        pendientes: 0,
        noMedidos: 0,
        vencidos: 0,
        proximos: 0,
        pctCumplimiento: 0,
        pctCoberturaGestionada: 0
      });
    }
    const row = byArea.get(areaKey);
    row.total += 1;
    if (item.estadoCicloActual === 'MEDIDO_EN_CICLO') row.medidos += 1;
    else if (item.estadoCicloActual === 'NO_MEDIDO') row.noMedidos += 1;
    else row.pendientes += 1;

    if (item.status === 'VENCIDO') row.vencidos += 1;
    else if (item.status === 'PROXIMO') row.proximos += 1;
  });

  return Array.from(byArea.values())
    .filter((r) => esAreaOficialPlanta(r.area) && (r.total > 0 || r.enActivosCriticos > 0))
    .map((r) => {
      const pctCumplimiento = r.total > 0 ? Math.round((r.medidos / r.total) * 100) : 0;
      const pctCoberturaGestionada = r.total > 0 ? Math.round(((r.medidos + r.noMedidos) / r.total) * 100) : 0;
      return {
        ...r,
        pctCumplimiento,
        pctCoberturaGestionada
      };
    });
}

// ============================================================================
// FUENTES Y KPI DEL MÓDULO CICLOS (mismo cálculo en ciclos.html, portal y Pancha)
// ============================================================================

/**
 * Ventana de lectura que usa Control de Ciclos. El portal y Pancha leen con la
 * MISMA ventana para que el universo de equipos sea idéntico.
 *   - ciclos_registros_v2: orderByChild('fechaIso') desde hoy-90 d, limitToLast(800)
 *   - historial_informes: orderByChild('fechaInspeccion'), limitToLast(400)
 *     (antes era limitToLast(400) por CLAVE; la clave empieza con el MH, así que
 *     quedaban fuera los MH de número bajo como MH2712 aunque fueran los más
 *     recientes. Misma corrección que informes-om.js, commit fa42eef)
 *   - sap_ordenes_v2: limitToLast(600) por clave (si está vacío, moncon_control_sap_v1)
 */
export const VENTANA_CICLOS = Object.freeze({
  dias: 90,
  limiteRegistros: 800,
  limiteHistorialOm: 400,
  campoOrdenHistorialOm: 'fechaInspeccion',
  limiteSap: 600
});

/** Fecha ISO (YYYY-MM-DD, UTC) desde la que Ciclos lee ciclos_registros_v2. */
export function fechaDesdeVentanaCiclos(ahoraMs = Date.now()) {
  return new Date(Number(ahoraMs) - VENTANA_CICLOS.dias * 86400000).toISOString().slice(0, 10);
}

/**
 * Replica en memoria la consulta RTDB de Ciclos sobre ciclos_registros_v2
 * (orderByChild('fechaIso'), startAt(desde), limitToLast(800)). Útil cuando el
 * nodo se leyó completo (Worker o pruebas).
 */
export function aplicarVentanaRegistrosV2(rawMap, ahoraMs = Date.now()) {
  if (!rawMap || typeof rawMap !== 'object') return {};
  const desde = fechaDesdeVentanaCiclos(ahoraMs);
  const entries = Object.entries(rawMap)
    .filter(([, v]) => v && typeof v === 'object' && typeof v.fechaIso === 'string' && v.fechaIso >= desde)
    .sort(([ka, a], [kb, b]) => (a.fechaIso < b.fechaIso ? -1 : (a.fechaIso > b.fechaIso ? 1 : (ka < kb ? -1 : (ka > kb ? 1 : 0)))));
  return Object.fromEntries(entries.slice(-VENTANA_CICLOS.limiteRegistros));
}

/** Replica limitToLast(n) por clave de RTDB sobre un nodo leído completo. */
export function ultimosPorClave(rawMap, n) {
  if (!rawMap || typeof rawMap !== 'object') return {};
  const keys = Object.keys(rawMap).sort();
  return Object.fromEntries(keys.slice(-n).map((k) => [k, rawMap[k]]));
}

function rangoTipoRtdb(v) {
  if (v === null || v === undefined) return 0;
  if (v === false) return 1;
  if (v === true) return 2;
  if (typeof v === 'number') return 3;
  if (typeof v === 'string') return 4;
  return 5;
}

/** Orden de orderByChild de RTDB: null < false < true < números < textos < objetos; empate por clave. */
function compararHijoRtdb([ka, a], [kb, b], campo) {
  const va = a && typeof a === 'object' ? a[campo] : undefined;
  const vb = b && typeof b === 'object' ? b[campo] : undefined;
  const ra = rangoTipoRtdb(va);
  const rb = rangoTipoRtdb(vb);
  if (ra !== rb) return ra - rb;
  if ((ra === 3 || ra === 4) && va !== vb) return va < vb ? -1 : 1;
  return ka < kb ? -1 : (ka > kb ? 1 : 0);
}

/** Replica orderByChild(campo) + limitToLast(n) de RTDB sobre un nodo leído completo. */
export function ultimosPorCampo(rawMap, campo, n) {
  if (!rawMap || typeof rawMap !== 'object') return {};
  const entries = Object.entries(rawMap).sort((x, y) => compararHijoRtdb(x, y, campo));
  return Object.fromEntries(entries.slice(-n));
}

/** Ventana de historial_informes que lee Ciclos (por fechaInspeccion, no por clave). */
export function ventanaHistorialOm(rawMap) {
  return ultimosPorCampo(rawMap, VENTANA_CICLOS.campoOrdenHistorialOm, VENTANA_CICLOS.limiteHistorialOm);
}

/** Fecha de un informe OM como YYYY-MM-DD (acepta ISO, dd-mm-aa y dd/mm/aaaa). */
function fechaInformeCiclos(rep) {
  const raw = String((rep && rep.fechaInspeccion) || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) return raw.slice(0, 10);
  return raw ? parseFlexibleDate(raw) : '';
}

/** activos_criticos limpio: solo claves MH, con su área real resuelta (igual que ciclos.js). */
export function limpiarActivosCiclos(raw) {
  const clean = {};
  Object.entries(raw || {}).forEach(([k, v]) => {
    const mh = String(k || '').trim().toUpperCase();
    if (esCodigoMhValido(mh) && v && typeof v === 'object') {
      clean[mh] = { ...v, area: resolverAreaRealEquipo(mh, v.area || '', { [mh]: v }) };
    }
  });
  return clean;
}

/** moncon_ciclos_config_v3 limpio: solo claves MH (las internas como _ruf_rul se ignoran). */
export function limpiarConfigCiclos(raw) {
  const out = {};
  Object.keys(raw || {}).forEach((eq) => {
    const mh = String(eq || '').trim().toUpperCase();
    if (esCodigoMhValido(mh) && raw[eq] && typeof raw[eq] === 'object') out[mh] = raw[eq];
  });
  return out;
}

/** Registros de ciclo MH con equipo en mayúsculas y área real resuelta. */
export function normalizarRegistrosCiclos(list, activosLimpios = {}) {
  const arr = Array.isArray(list) ? list : Object.values(list || {});
  return arr
    .filter((r) => r && typeof r === 'object')
    .map((r) => ({ r, eq: normalizarCodigoEquipo(r.e) }))
    .filter(({ eq }) => esCodigoMhValido(eq))
    .map(({ r, eq }) => ({ ...r, e: eq, a: resolverAreaRealEquipo(eq, r.a || '', activosLimpios) }));
}

function semanaPmsDeFecha(fechaIso) {
  return calcularSemanaPms(new Date(`${fechaIso}T00:00:00`)).week;
}

/**
 * Registros virtuales derivados en vivo desde Informes OM, sensores Dynamox y
 * órdenes SAP NOTI/CTEC, más los equipos extra (tags Dynamox).
 */
export function construirRegistrosDerivadosEnVivo({
  historialInformes = {},
  dynamoxSensores = {},
  controlSap = {},
  activos = {}
} = {}) {
  const derived = [];
  const extraEquipments = [];

  // 1. Informes Técnicos OM emitidos en historial_informes
  Object.values(historialInformes || {}).forEach((rep) => {
    if (!rep || typeof rep !== 'object') return;
    // Código normalizado con dynamox-core ("MH-2712", "mh 2712" y "2712" → MH2712)
    const eq = normalizarCodigoEquipo(rep.mh || rep.equipo || rep.codigoMh);
    if (!esCodigoMhValido(eq)) return;

    const fecha = fechaInformeCiclos(rep);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return;

    const area = resolverAreaRealEquipo(eq, rep.area || '', activos);
    const sem = semanaPmsDeFecha(fecha);
    const totalPts = Number(rep.puntosTotales) || (Array.isArray(rep.lecturas) ? rep.lecturas.length : 0);
    const medidosPts = Number(rep.puntosMedidos) || 0;
    const esRealizado = totalPts === 0 ? true : medidosPts > 0;

    let motivoNoMed = '';
    if (!esRealizado && Array.isArray(rep.lecturas)) {
      const firstReason = rep.lecturas.find((l) => l && l.noMedido && l.motivoNoMedido);
      motivoNoMed = firstReason ? String(firstReason.motivoNoMedido).trim() : 'Equipo no medido en informe OM';
    }

    const omCode = String(rep.numeroOrden || 'INFORME-OM').trim().toUpperCase();
    // Un Informe OM no cierra el ciclo por sí solo (puede ser parcial o de una OM
    // emergente). Si es completo y de una OM programada, esa OM en NOTI/CTEC en
    // SAP es la que cierra; el informe queda como respaldo en el historial.
    derived.push({
      s: sem,
      fp: fecha,
      a: area,
      e: eq,
      om: omCode,
      ac: `INFORME TÉCNICO OM ${omCode}`,
      t: 'D',
      tp: 'Informe OM',
      puntosTotales: totalPts,
      puntosMedidos: medidosPts,
      completo: totalPts > 0 && medidosPts >= totalPts,
      r: esRealizado ? 1 : 0,
      fe: esRealizado ? fecha : '',
      m: esRealizado ? '' : motivoNoMed,
      c: String(rep.criticidadGlobal || '').toUpperCase() === 'CRITICO' ? 1 : 0,
      origen: 'informes-om'
    });
  });

  // 2. Sensores Dynamox sincronizados en moncon_sensores_dynamox_v1
  const sensorsByMh = new Map();
  Object.values(dynamoxSensores || {}).forEach((s) => {
    if (!s || typeof s !== 'object') return;
    const eq = tagEquipoDeRegistro(s);
    if (!esCodigoMhValido(eq)) return;
    if (!sensorsByMh.has(eq)) sensorsByMh.set(eq, []);
    sensorsByMh.get(eq).push(s);
    extraEquipments.push({ mh: eq, area: s.area || '' });
  });

  sensorsByMh.forEach((sensors, eq) => {
    const area = resolverAreaRealEquipo(eq, (sensors[0] && sensors[0].area) || '', activos);
    const activeSensors = sensors.filter((s) => String(s.estadoConexion || '').toUpperCase() !== 'FUERA_DE_SERVICIO');
    let latestDate = '';
    let latestSensor = null;
    activeSensors.forEach((s) => {
      const dt = String(s.fechaUltimaDescarga || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && (!latestDate || dt >= latestDate)) {
        latestDate = dt;
        latestSensor = s;
      }
    });

    if (latestDate && latestSensor) {
      const sem = semanaPmsDeFecha(latestDate);
      const spot = latestSensor.puntoMedicion ? ` · ${latestSensor.puntoMedicion}` : '';
      derived.push({
        s: sem,
        fp: latestDate,
        a: area,
        e: eq,
        om: 'DYNAMOX',
        ac: `LECTURA DYNAMOX (${latestSensor.idSensor || 'SENSOR'}${spot})`,
        t: 'D',
        tp: 'Seguimiento',
        r: 1,
        fe: latestDate,
        m: '',
        c: 0,
        origen: 'dynamox'
      });
    }
  });

  // 3. Órdenes SAP notificadas / cerradas (NOTI / CTEC)
  Object.values(controlSap || {}).forEach((o) => {
    if (!o || typeof o !== 'object') return;
    const eq = normalizarCodigoEquipo(o.tagEquipo);
    if (!esCodigoMhValido(eq)) return;

    const estadoSap = String(o.estadoSAP || '').trim().toUpperCase();
    const fecha = String(o.fechaProgramada || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return;

    const area = resolverAreaRealEquipo(eq, o.area || '', activos);
    const semMatch = String(o.semanaPlanificada || '').match(/PMS(\d{2})/i);
    const sem = semMatch ? semMatch[1] : semanaPmsDeFecha(fecha);
    const omCode = String(o.numeroOrden || '').trim().toUpperCase();

    if (estadoSap === 'NOTI' || estadoSap === 'CTEC') {
      derived.push({
        s: sem,
        fp: fecha,
        a: area,
        e: eq,
        om: omCode || 'SAP',
        ac: String(o.descripcionTrabajo || `ORDEN SAP ${estadoSap}`).trim(),
        t: 'D',
        tp: ({ EMERGENTE: 'Emergente', CORRECTIVO: 'Correctiva' })[tipoOrdenSapCiclo(o.tipoOrden)] || 'Programada',
        r: 1,
        fe: fecha,
        m: '',
        c: 0,
        origen: 'control-sap'
      });
    } else if (o.motivoDesviacion) {
      derived.push({
        s: sem,
        fp: fecha,
        a: area,
        e: eq,
        om: omCode || 'SAP',
        ac: String(o.descripcionTrabajo || 'ORDEN SAP PENDIENTE').trim(),
        t: 'D',
        tp: 'Programada',
        r: 0,
        fe: '',
        m: String(o.motivoDesviacion).trim(),
        c: 0,
        origen: 'control-sap'
      });
    }
  });

  return { derived, extraEquipments };
}

/**
 * Combina el historial persistido con los eventos derivados sin duplicar filas
 * ya sincronizadas (misma llave semana|equipo|OM|fecha).
 */
export function combinarRegistrosCiclos(base = [], derived = []) {
  if (!derived.length) return base;
  const keyOf = (r) => `${String(r.s || '').padStart(2, '0')}|${String(r.e || '').toUpperCase()}|${String(r.om || '').trim().toUpperCase()}|${r.r === 1 ? (r.fe || r.fp || '') : (r.fp || '')}`;
  const posPorLlave = new Map();
  base.forEach((r, i) => { const k = keyOf(r); if (!posPorLlave.has(k)) posPorLlave.set(k, i); });
  const combined = base.slice();
  derived.forEach((d) => {
    const k = keyOf(d);
    if (!posPorLlave.has(k)) {
      posPorLlave.set(k, combined.length);
      combined.push(d);
    } else if (registroCierraCiclo(d)) {
      // La misma OM ya está en el historial (p. ej. la planilla): no se duplica la
      // fila, pero se le cruza que SAP la tiene PROGRAMADA en NOTI/CTEC.
      const i = posPorLlave.get(k);
      if (!registroCierraCiclo(combined[i])) combined[i] = { ...combined[i], cierreSap: true };
    }
  });
  return combined;
}

/**
 * Estado consolidado de Ciclos a partir de las fuentes crudas de RTDB, con las
 * mismas reglas que ciclos.html (activos ∪ registros ∪ config ∪ tags Dynamox,
 * ciclo por área real o cycleDays del equipo, Stand By fuera de línea).
 * Las fuentes deben venir leídas con VENTANA_CICLOS.
 */
export function calcularEstadoCiclos({
  activosRaw = {},
  registrosRaw = [],
  configRaw = {},
  historialRaw = {},
  dynamoxRaw = {},
  sapRaw = {},
  refDateStr = hoyLocalISO(),
  ultimosDatosPorMh = {}
} = {}) {
  const activos = limpiarActivosCiclos(activosRaw);
  const config = limpiarConfigCiclos(configRaw);
  const base = normalizarRegistrosCiclos(registrosRaw, activos);
  const { derived, extraEquipments } = construirRegistrosDerivadosEnVivo({
    historialInformes: historialRaw,
    dynamoxSensores: dynamoxRaw,
    controlSap: sapRaw,
    activos
  });
  return construirIndiceCiclosPorEquipo({
    recordsRaw: combinarRegistrosCiclos(base, derived),
    configRaw: config,
    activosRaw: activos,
    extraEquipments,
    refDateStr,
    ultimosDatosPorMh,
    dynamoxSensoresRaw: dynamoxRaw
  });
}

export const ETIQUETA_UNIVERSO_CICLOS = 'en ruta de ciclo (activos críticos ∪ registros 90 d ∪ config ∪ Dynamox)';

/**
 * Conteos que muestran las tarjetas KPI de ciclos.html. "Fuera de ciclo" es
 * la tarjeta CICLO VENCIDO: equipos activos (no Stand By) cuya última medición
 * supera su ciclo (28 d por defecto, 90 d en áreas con esa regla, o cycleDays
 * del equipo). Los equipos sin ninguna medición se informan aparte.
 */
export function resumirKpisCiclos(list = []) {
  const arr = Array.isArray(list) ? list : [];
  const total = arr.length;
  const vencidos = arr.filter((x) => x.status === 'VENCIDO').length;
  const proximos = arr.filter((x) => x.status === 'PROXIMO').length;
  const alDia = arr.filter((x) => x.status === 'ALDIA').length;
  const sinMedicion = arr.filter((x) => x.status === 'SIN_MEDICION').length;
  const fueraLinea = arr.filter((x) => x.status === 'FUERA_DE_LINEA').length;
  const seguimiento = arr.filter((x) => x.isSeguimiento).length;
  const enCiclo = alDia + proximos;
  return {
    total,
    vencidos,
    fueraDeCiclo: vencidos,
    proximos,
    alDia,
    enCiclo,
    sinMedicion,
    fueraLinea,
    seguimiento,
    porcentajeEnCiclo: total > 0 ? Math.round((enCiclo / total) * 100) : 0,
    universo: 'ruta_ciclo',
    etiqueta: ETIQUETA_UNIVERSO_CICLOS
  };
}
