// @ts-check
// ============================================================================
// centro-360-core.js — Cálculos puros del Centro 360° por equipo (sin DOM)
// ----------------------------------------------------------------------------
// Una sola fuente para la ficha 360° de un MH: series históricas (vibración,
// temperatura, CF+ y aceite), peor valor de la última medición, nivel de
// aceite, RUL (calcularRul), índice de salud y dictamen para jefatura.
// Lo usan js/centro-operaciones.js (la página) y PanchItA (herramienta
// resumenEquipo), así las cifras del chat son las mismas de la pantalla.
// saludActivoDe360: el índice de salud v2 (salud-activo-core) desde los datos
// del equipo; lo usan la página, evaluarEquipo360 y el resumen mensual.
// ============================================================================

import { construirSaludActivo } from './salud-activo-core.js?v=2027-01-01v2';
import { evaluarAceiteEquipo } from './aceite-tendencias-core.js?v=2026-12-31m2';
import { cambiosAceiteDesdeSap } from './aceite-cambios-sap-core.js?v=2026-12-31m1';
import { CONFIG_PLANTA, obtenerReglasArea } from './config-planta.js?v=2026-12-30v2';
import { cicloEstandarDias } from './hallazgos-seguimiento.js?v=2027-01-01v1';
import { limitesVibracionEquipo, evaluarVibracionConLimites, esHallazgoAbierto, normalizarSeveridadHallazgo } from './umbrales-norma.js?v=2026-12-26r31';
import { dictaminarEquipo, textoJefatura, calcularRul, rangoRulDePrediccion, rulQueManda } from './decision-rul.js?v=2027-01-01v3';
import { anomaliaDePrediccion } from './anomalia-dynamox.js?v=2026-12-27tw4';
import { detencionesDeEquipo, restarDiasIso, DIAS_DETENCION_RECIENTE, DIAS_DETENCION_SALUD } from './detenciones-equipo.js?v=2027-01-01v1';
import { cortesReinicioIntervenciones } from './intervenciones-core.js?v=2026-12-30v3';
import { evaluarVariableTribologia } from './tribologia-core.js?v=2026-12-31v1';
import {
  normalizarCodigoEquipo,
  sensoresDynamoxDeEquipo,
  lecturasDynamoxDeEquipo,
  registrosVibracionDynamox,
  parseFlexibleDate
} from './dynamox-core.js?v=2027-01-01v1';

/**
 * Número de una celda de medición ("3,2", "1,234.5", "4.5 mm/s"); null si no es un valor.
 * @param {unknown} v
 * @returns {number|null}
 */
export function parseNum(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (!s || /^(\?|-|sinreg|no\s*se|sin\s*insumos|n\/a|s\/m)/i.test(s)) return null;
  let cleaned = s.replace(/\*+$/g, '').replace(/\s*(mm\/s|°c|ppm|cst)\s*$/i, '').trim();
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) cleaned = cleaned.replace(/,/g, '');
  else if (/^\d+,\d+$/.test(cleaned)) cleaned = cleaned.replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Fecha de medición → `aaaa-mm-dd` (ISO, serial Excel o dd-mm-aa); '' si está vacía.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeFechaIso(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{5}$/.test(s)) {
    const ms = (Number(s) - 25569) * 86400000;
    return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : s;
  }
  const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2]}-${m[1]}`;
  }
  const dt = new Date(s);
  return Number.isFinite(dt.getTime()) ? dt.toISOString().slice(0, 10) : s;
}

// ============================================================================
// Extracción de series históricas (Vibraciones/Temp + Aceite) para gráfico cruzado
// ============================================================================
/**
 * Series del Centro 360°: una por punto + eje de vibración/temperatura/CF+, los máximos globales del equipo por fecha y una por variable de aceite.
 * @param {Moncon.MedicionVibracion[]} vibRecords
 * @param {Record<string, Moncon.ComponenteAceite>} oilComponents
 * @returns {Array<{id:string, label:string, unit:string, source:string, limit:number|null, points:Array<{fecha:string, val:number}>}>}  source: 'vib' | 'oil'
 */
export function buildCrossSeries(vibRecords, oilComponents) {
  const series = [];

  // 1. Series desde Mediciones TAG (Vibraciones / Temperatura / CF+) + Máximo Global por fecha
  const orderedVib = [...(vibRecords || [])]
    .map((r) => ({ ...r, _isoFecha: normalizeFechaIso(r && r.fecha) }))
    .filter((r) => r._isoFecha)
    .sort((a, b) => a._isoFecha.localeCompare(b._isoFecha));

  const vibBuckets = {};
  const globalVibByDate = {};
  const globalTempByDate = {};
  const globalCfByDate = {};

  orderedVib.forEach((rec) => {
    const fecha = rec._isoFecha;
    const pushPoint = (id, label, unit, val) => {
      if (!vibBuckets[id]) vibBuckets[id] = { id, label, unit, source: 'vib', points: [] };
      vibBuckets[id].points.push({ fecha, val });
    };

    if (Array.isArray(rec.sections)) {
      rec.sections.forEach((sec) => {
        const textCols = (sec.columns || []).filter((c) => c.type === 'text');
        const numCols = (sec.columns || []).filter((c) => c.type === 'vib' || c.type === 'temp' || c.type === 'cf');
        (sec.rows || []).forEach((row, rIdx) => {
          const rowName = textCols.map((c) => String(row[c.key] || '').trim()).filter(Boolean).join(' ') || `Fila ${rIdx + 1}`;
          numCols.forEach((col) => {
            const val = parseNum(row[col.key]);
            if (val === null) return;
            const unit = col.type === 'temp' ? '°C' : (col.type === 'cf' ? 'CF+' : 'mm/s');
            const label = `[VIB] ${rowName}${col.group ? ' ' + col.group : ''} (${col.label || unit})`;
            pushPoint(`VIB::${label}`, label, unit, val);
            if (col.type === 'vib' && (globalVibByDate[fecha] === undefined || val > globalVibByDate[fecha])) globalVibByDate[fecha] = val;
            if (col.type === 'temp' && (globalTempByDate[fecha] === undefined || val > globalTempByDate[fecha])) globalTempByDate[fecha] = val;
            if (col.type === 'cf' && (globalCfByDate[fecha] === undefined || val > globalCfByDate[fecha])) globalCfByDate[fecha] = val;
          });
        });
      });
    } else if (Array.isArray(rec.pulleys)) {
      rec.pulleys.forEach((pl, idx) => {
        const name = String(pl.elemento || pl.nombre || `Polea ${idx + 1}`).trim();
        [['laVib', 'L/A'], ['lbVib', 'L/B']].forEach(([k, side]) => {
          const v = parseNum(pl[k]);
          if (v !== null) {
            pushPoint(`VIB::[VIB] ${name} ${side} (mm/s)`, `[VIB] ${name} ${side} (mm/s)`, 'mm/s', v);
            if (globalVibByDate[fecha] === undefined || v > globalVibByDate[fecha]) globalVibByDate[fecha] = v;
          }
        });
        [['laTemp', 'L/A'], ['lbTemp', 'L/B']].forEach(([k, side]) => {
          const t = parseNum(pl[k]);
          if (t !== null) {
            pushPoint(`VIB::[TEMP] ${name} ${side} (°C)`, `[TEMP] ${name} ${side} (°C)`, '°C', t);
            if (globalTempByDate[fecha] === undefined || t > globalTempByDate[fecha]) globalTempByDate[fecha] = t;
          }
        });
        [['laCf', 'L/A'], ['lbCf', 'L/B']].forEach(([k, side]) => {
          const c = parseNum(pl[k]);
          if (c !== null) {
            pushPoint(`VIB::[CF+] ${name} ${side} (CF+)`, `[CF+] ${name} ${side} (CF+)`, 'CF+', c);
            if (globalCfByDate[fecha] === undefined || c > globalCfByDate[fecha]) globalCfByDate[fecha] = c;
          }
        });
      });
    } else {
      (rec.points || []).forEach((pt) => {
        const v = parseNum(pt.vib);
        if (v !== null) {
          const label = `[VIB] ${pt.componente} ${pt.punto} (mm/s)`;
          pushPoint(`VIB::${label}`, label, 'mm/s', v);
          if (globalVibByDate[fecha] === undefined || v > globalVibByDate[fecha]) globalVibByDate[fecha] = v;
        }
        const t = parseNum(pt.temp);
        if (t !== null) {
          const label = `[TEMP] ${pt.componente} ${pt.punto} (°C)`;
          pushPoint(`VIB::${label}`, label, '°C', t);
          if (globalTempByDate[fecha] === undefined || t > globalTempByDate[fecha]) globalTempByDate[fecha] = t;
        }
      });
    }
  });

  const gVibPts = Object.entries(globalVibByDate).sort((a, b) => a[0].localeCompare(b[0])).map(([fecha, val]) => ({ fecha, val }));
  if (gVibPts.length) {
    series.push({ id: 'VIB::__GLOBAL_MAX__', label: '[VIB] máximo global del equipo (mm/s)', unit: 'mm/s', source: 'vib', limit: 11.0, points: gVibPts });
  }
  const gTempPts = Object.entries(globalTempByDate).sort((a, b) => a[0].localeCompare(b[0])).map(([fecha, val]) => ({ fecha, val }));
  if (gTempPts.length) {
    series.push({ id: 'VIB::__GLOBAL_TEMP__', label: '[TEMP] máxima global del equipo (°C)', unit: '°C', source: 'vib', limit: 75, points: gTempPts });
  }
  const gCfPts = Object.entries(globalCfByDate).sort((a, b) => a[0].localeCompare(b[0])).map(([fecha, val]) => ({ fecha, val }));
  if (gCfPts.length) {
    series.push({ id: 'VIB::__GLOBAL_CF__', label: '[CF+] máximo global del equipo (CF+)', unit: 'CF+', source: 'vib', limit: 15, points: gCfPts });
  }

  Object.values(vibBuckets).forEach((s) => {
    if (s.points.length) series.push(s);
  });

  // 2. Series desde Análisis de Aceite (incluyendo límite real configurado en la variable)
  Object.values(oilComponents || {}).forEach((comp) => {
    if (!comp || !Array.isArray(comp.variables) || !Array.isArray(comp.samples)) return;
    const compShort = comp.id || comp.sheetName || 'Aceite';
    comp.variables.forEach((v) => {
      const pts = [];
      comp.samples.forEach((s) => {
        const fIso = normalizeFechaIso(s && s.fecha);
        if (!fIso) return;
        const val = parseNum(s.values && s.values[v.key]);
        if (val !== null) pts.push({ fecha: fIso, val });
      });
      if (pts.length) {
        pts.sort((a, b) => a.fecha.localeCompare(b.fecha));
        const vName = v.sublabel ? `${v.name} (${v.sublabel})` : v.name;
        const label = `[ACEITE ${compShort}] ${vName}`;
        const realLim = parseNum(v.limit);
        const unit = /ppm/i.test(vName) ? 'ppm' : (/^>\s*(4|6|14)/.test(v.name) ? 'ISO' : (/cst|visc/i.test(vName) ? 'cSt' : ''));
        series.push({ id: `OIL::${compShort}::${v.key}`, label, unit, source: 'oil', limit: realLim, points: pts });
      }
    });
  });

  return series;
}

/**
 * Fecha → ms a medianoche local (NaN si no es fecha).
 * @param {unknown} raw
 * @returns {number}
 */
export function parseFechaRulMs(raw) {
  const iso = normalizeFechaIso(raw);
  if (!iso) return NaN;
  return new Date(`${iso}T00:00:00`).getTime();
}

// Límite por defecto de una serie: en vibración (mm/s) es la frontera C/D ISO
// del equipo, la misma del dictamen y del RUL nocturno; el "colapso" queda
// como segunda referencia con su nombre.
/**
 * Límite de una serie: C/D ISO del equipo para mm/s, 75 °C, 15 CF+ o el del catálogo de aceite.
 * @param {{unit?:string, source?:string, label?:string, limit?:number|null}|null|undefined} s
 * @param {number} cdEquipo
 * @returns {number}
 */
export function limiteDefectoSerie(s, cdEquipo) {
  if (!s) return cdEquipo;
  if (s.source === 'vib') {
    if (s.unit === 'mm/s') return cdEquipo;
    if (s.unit === '°C') return 75;
    if (s.unit === 'CF+') return 15;
  }
  if (Number.isFinite(s.limit) && s.limit > 0) return s.limit;
  const lbl = String(s.label || '').toLowerCase();
  if (/fierro|\(fe\)/i.test(lbl)) return 120;
  if (/silicio|\(si\)/i.test(lbl)) return 35;
  if (/cobre|\(cu\)/i.test(lbl)) return 50;
  if (/aluminio|\(al\)/i.test(lbl)) return 25;
  if (/cromo|\(cr\)/i.test(lbl)) return 20;
  if (/plomo|\(pb\)/i.test(lbl)) return 40;
  if (/ferrocheck|\bpq\b/i.test(lbl)) return 500;
  if (/^.*>\s*6\b/i.test(lbl)) return 21;
  if (/^.*>\s*14\b/i.test(lbl)) return 18;
  if (/agua/i.test(lbl)) return 500;
  return 100;
}

// La viscosidad es una banda alrededor del grado ISO VG, no «más es peor» (2026-12-31,
// mismo criterio que js/motores-centro-core.js): sin límite numérico caía en 100 y un
// ISO VG 320 sano salía crítico y mandaba el RUL de aceite y el dictamen.
const RE_META_ADITIVO = /\b(horas|muestra|aditiv|calcio|magnesio|fosforo|fósforo|zinc|molibdeno|boro|viscosidad|visc)\b/i;
const RE_VISCOSIDAD = /\b(viscosidad|visc)\b|\bcst\b/i;

/** Ordena las series por frescura y cercanía a su límite (`limiteFn(serie)`). */
export function enrichAndSortSeries(list, minPoints = 1, limiteFn = (s) => limiteDefectoSerie(s, 7.1)) {
  const valid = (list || []).filter((s) => s && Array.isArray(s.points) && s.points.length >= minPoints);
  if (!valid.length) return [];
  let maxLastMs = 0;
  const enriched = valid.map((s) => {
    const sortedPts = s.points
      .map((p) => ({ ...p, fechaIso: normalizeFechaIso(p.fecha), ms: parseFechaRulMs(p.fecha) }))
      .filter((p) => p.fechaIso && Number.isFinite(p.ms))
      .sort((a, b) => a.ms - b.ms);
    const last = sortedPts[sortedPts.length - 1] || null;
    const lastMs = last ? last.ms : 0;
    if (lastMs > maxLastMs) maxLastMs = lastMs;
    const lim = limiteFn(s);
    const isMetaOrAdd = RE_META_ADITIVO.test(s.label || '');
    const ratio = last && lim > 0 && !isMetaOrAdd ? (last.val / lim) : 0;
    return { series: s, last, lastMs, lim, ratio, isMetaOrAdd, count: sortedPts.length };
  });

  const freshCutoff = maxLastMs - 90 * 86400000;
  enriched.sort((a, b) => {
    const aFresh = a.lastMs >= freshCutoff ? 1 : 0;
    const bFresh = b.lastMs >= freshCutoff ? 1 : 0;
    if (aFresh !== bFresh) return bFresh - aFresh;
    if (a.isMetaOrAdd !== b.isMetaOrAdd) return a.isMetaOrAdd ? 1 : -1;
    const aTier = a.ratio >= 1 ? 3 : (a.ratio >= 0.7 ? 2 : (a.ratio >= 0.4 ? 1 : 0));
    const bTier = b.ratio >= 1 ? 3 : (b.ratio >= 0.7 ? 2 : (b.ratio >= 0.4 ? 1 : 0));
    if (aTier !== bTier) return bTier - aTier;
    if (Math.abs(b.ratio - a.ratio) > 0.08) return b.ratio - a.ratio;
    if (b.lastMs !== a.lastMs) return b.lastMs - a.lastMs;
    if (a.series.id === 'VIB::__GLOBAL_MAX__') return -1;
    if (b.series.id === 'VIB::__GLOBAL_MAX__') return 1;
    return 0;
  });
  return enriched;
}

/** Puntos con fecha válida, ordenados (`{...p, fechaIso, ms}`), sin filtro de rango. */
export function puntosOrdenados(points) {
  return (points || [])
    .map((p) => {
      const iso = normalizeFechaIso(p.fecha);
      const ms = iso ? new Date(`${iso}T00:00:00`).getTime() : NaN;
      return { ...p, fechaIso: iso, ms };
    })
    .filter((p) => p.fechaIso && Number.isFinite(p.ms))
    .sort((a, b) => a.ms - b.ms);
}

/** RUL de una serie contra un umbral (calcularRul, días desde hoy). `filtrar` aplica el rango de fechas de la página. */
export function rulDeSerie(seriesObj, threshold, { ahora = Date.now(), filtrar = puntosOrdenados } = {}) {
  if (!seriesObj || !Array.isArray(seriesObj.points)) return null;
  const pts = /** @type {any} */ (filtrar)(seriesObj.points, seriesObj);
  if (pts.length < 2) return null;
  const r = calcularRul({ pts: pts.map((p) => ({ ms: p.ms, val: p.val })), umbral: threshold, ahora });
  if (!r) return null;
  return {
    dias: r.superado || r.yaCruzo ? 0 : (Number.isFinite(r.dias) ? r.dias : null),
    diasProy: Number.isFinite(r.diasDesdeUltimo) ? r.diasDesdeUltimo : null,
    yaCruzo: r.yaCruzo,
    antiguedad: r.antiguedad,
    superado: r.superado,
    estable: r.estable,
    slope: r.pendiente,
    r2: r.r2,
    lastVal: r.ultimo.val,
    threshold,
    pts,
    series: seriesObj
  };
}

/** Días efectivos de un RUL: 0 si ya superó, Infinity si está estable. */
export function rulDiasEfectivos(r) {
  if (!r) return Infinity;
  if (r.superado || r.yaCruzo) return 0;
  if (r.estable || r.dias === null) return Infinity;
  return r.dias;
}

/** Peor vibración, temperatura y CF+ de la última medición (mismo orden que la tarjeta 360°). */
export function maximosUltimaMedicion(vibRecords = []) {
  const sortedVib = [...(vibRecords || [])].sort((a, b) => normalizeFechaIso(b && b.fecha).localeCompare(normalizeFechaIso(a && a.fecha)));
  const lastVib = sortedVib[0] || null;
  let maxVib = null;
  let maxTemp = null;
  let maxCf = null;
  if (lastVib) {
    if (Array.isArray(lastVib.sections)) {
      lastVib.sections.forEach((sec) => {
        (sec.columns || []).forEach((col) => {
          if (col.type !== 'vib' && col.type !== 'temp' && col.type !== 'cf') return;
          (sec.rows || []).forEach((r) => {
            const n = parseNum(r[col.key]);
            if (n === null) return;
            if (col.type === 'vib' && (maxVib === null || n > maxVib)) maxVib = n;
            if (col.type === 'temp' && (maxTemp === null || n > maxTemp)) maxTemp = n;
            if (col.type === 'cf' && (maxCf === null || n > maxCf)) maxCf = n;
          });
        });
      });
    } else if (Array.isArray(lastVib.pulleys)) {
      lastVib.pulleys.forEach((pl) => {
        ['laVib', 'lbVib'].forEach((k) => { const v = parseNum(pl[k]); if (v !== null && (maxVib === null || v > maxVib)) maxVib = v; });
        ['laTemp', 'lbTemp'].forEach((k) => { const t = parseNum(pl[k]); if (t !== null && (maxTemp === null || t > maxTemp)) maxTemp = t; });
        ['laCf', 'lbCf'].forEach((k) => { const c = parseNum(pl[k]); if (c !== null && (maxCf === null || c > maxCf)) maxCf = c; });
      });
    } else {
      (lastVib.points || []).forEach((pt) => {
        const v = parseNum(pt.vib);
        const t = parseNum(pt.temp);
        if (v !== null && (maxVib === null || v > maxVib)) maxVib = v;
        if (t !== null && (maxTemp === null || t > maxTemp)) maxTemp = t;
      });
    }
  }
  return { lastVib, maxVib, maxTemp, maxCf, totalRegistros: sortedVib.length };
}

/** Niveles de vibración (contra límites ISO del equipo), temperatura y CF+. */
export function nivelesVibracion360({ maxVib = null, maxTemp = null, maxCf = null } = {}, limIso) {
  const evalVibIso = evaluarVibracionConLimites(maxVib, limIso);
  const nivelVibIso = evalVibIso.nivel;
  const nivelTemp = maxTemp === null ? 'SIN_DATO' : (maxTemp > 66 ? 'CRITICO' : (maxTemp > 46 ? 'ALERTA' : 'NORMAL'));
  const nivelCf = maxCf === null ? 'SIN_DATO' : (maxCf > 15 ? 'CRITICO' : (maxCf > 10 ? 'ALERTA' : 'NORMAL'));
  const vibCrit = [nivelVibIso, nivelTemp, nivelCf].includes('CRITICO');
  const vibWarn = !vibCrit && [nivelVibIso, nivelTemp, nivelCf].includes('ALERTA');
  return { evalVibIso, nivelVibIso, nivelTemp, nivelCf, vibCrit, vibWarn };
}

/** Revisa TODAS las variables de la última muestra de cada componente contra su límite real o de catálogo. */
export function evaluarAceite360(oilComponents = {}, limiteFn = (s) => limiteDefectoSerie(s, 7.1)) {
  const oilComps = Object.values(oilComponents || {});
  let oilCrit = false;
  let oilWarn = false;
  let oilFeHigh = false;
  let oilSiHigh = false;
  let oilWaterHigh = false;
  const oilSummaryParts = [];
  let lastOilDate = '';
  oilComps.forEach((comp) => {
    if (!comp || !Array.isArray(comp.samples) || !comp.samples.length) return;
    const compShort = comp.id || comp.sheetName || '';
    const s = comp.samples[comp.samples.length - 1];
    if (s.fecha && s.fecha > lastOilDate) lastOilDate = s.fecha;
    (comp.variables || []).forEach((v) => {
      const n = parseNum(s.values && s.values[v.key]);
      if (n === null) return;
      const name = String(v.name || '').toLowerCase();
      if (RE_VISCOSIDAD.test(`${name} ${v.sublabel || ''}`) && !/[ií]ndice/.test(name)) {
        const ev = evaluarVariableTribologia(v, s.values && s.values[v.key], { meta: comp.meta || {} });
        if (ev.level >= 2) {
          if (ev.level === 3) oilCrit = true; else oilWarn = true;
          const dev = ev.pctDev !== null ? ` (${ev.pctDev > 0 ? '+' : ''}${Math.round(ev.pctDev)} %)` : '';
          oilSummaryParts.push(`${compShort ? compShort + ' ' : ''}${v.name}=${n}${dev}`);
        }
        return;
      }
      if (RE_META_ADITIVO.test(name)) return;
      const realLim = parseNum(v.limit);
      const lim = realLim && realLim > 0 ? realLim : limiteFn({ source: 'oil', label: v.name, limit: realLim });
      const ratio = lim > 0 ? n / lim : 0;
      if (ratio >= 0.7 || (name.includes('agua') && n >= 200)) {
        if (ratio >= 1 || (name.includes('agua') && n >= 500)) oilCrit = true;
        else oilWarn = true;
        if (name.includes('fierro') || name.includes('ferrocheck')) oilFeHigh = true;
        if (name.includes('silicio')) oilSiHigh = true;
        if (name.includes('agua')) oilWaterHigh = true;
        oilSummaryParts.push(`${compShort ? compShort + ' ' : ''}${v.name}=${n}`);
      }
    });
  });
  return { componentes: oilComps.length, oilCrit, oilWarn, oilFeHigh, oilSiHigh, oilWaterHigh, oilSummaryParts, lastOilDate };
}

function hoyChileIso(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(ahora);
}

/** Ventana temporal por defecto del Centro 360° (últimos 6 meses). */
export const VENTANA_DEFECTO_CENTRO = '6m';

/**
 * Resta `meses` calendario a una fecha `AAAA-MM-DD`, ajustando al último día válido del mes destino.
 * @param {string} iso
 * @param {number} meses
 * @returns {string}
 */
export function restarMesesIsoCentro(iso, meses) {
  const s = normalizeFechaIso(iso);
  if (!s) return '';
  const [y0, m0, d0] = s.split('-').map(Number);
  const totalMeses = (y0 * 12 + (m0 - 1)) - Math.max(0, Math.round(Number(meses) || 0));
  const y = Math.floor(totalMeses / 12);
  const m = totalMeses - y * 12;
  const maxDia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const d = Math.min(d0, maxDia);
  return `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Devuelve la fecha mínima `AAAA-MM-DD` para un preset de ventana anclado a `hoyIso`
 * (fecha Chile). Devuelve '' para 'all', 'last6', 'last12' o presets desconocidos.
 * @param {string} preset
 * @param {string} [hoyIso]
 * @returns {string}
 */
export function fechaCortePresetVentana(preset, hoyIso = hoyChileIso()) {
  const hoy = normalizeFechaIso(hoyIso) || hoyChileIso();
  const p = String(preset || '').trim().toLowerCase();
  if (p === '24h') return restarDiasIso(hoy, 1);
  if (p === '7d') return restarDiasIso(hoy, 7);
  if (p === '1m') return restarMesesIsoCentro(hoy, 1);
  if (p === '3m') return restarMesesIsoCentro(hoy, 3);
  if (p === '6m') return restarMesesIsoCentro(hoy, 6);
  if (p === '12m') return restarMesesIsoCentro(hoy, 12);
  return '';
}

/**
 * Filtra puntos de una serie según rango manual (`from`/`to`), corte automático
 * post-intervención (`corteAuto`, estricto: nunca vuelve a puntos pre-cambio)
 * y preset de ventana anclado a hoy (`hoyIso`).
 * @param {Array<Record<string, any>>} points
 * @param {{
 *   from?: string,
 *   to?: string,
 *   preset?: string,
 *   corteAuto?: { fecha?: string } | null,
 *   hoyIso?: string
 * }} [opciones]
 * @returns {Array<Record<string, any>>}
 */
export function filtrarPuntosSerieCentro(points, {
  from = '',
  to = '',
  preset = VENTANA_DEFECTO_CENTRO,
  corteAuto = null,
  hoyIso = ''
} = {}) {
  let out = puntosOrdenados(points);
  if (!out.length) return [];

  const fManual = normalizeFechaIso(from);
  const tManual = normalizeFechaIso(to);
  if (fManual) {
    out = out.filter((p) => p.fechaIso >= fManual);
  } else if (corteAuto && corteAuto.fecha) {
    const fCorte = normalizeFechaIso(corteAuto.fecha);
    if (fCorte) out = out.filter((p) => p.fechaIso >= fCorte);
  }
  if (tManual) out = out.filter((p) => p.fechaIso <= tManual);

  if (!fManual && !tManual) {
    const p = String(preset || '').trim().toLowerCase();
    if (p === 'last6') out = out.slice(-6);
    else if (p === 'last12') out = out.slice(-12);
    else {
      const cutIso = fechaCortePresetVentana(p, hoyIso || hoyChileIso());
      if (cutIso) out = out.filter((p) => p.fechaIso >= cutIso);
    }
  }
  return out;
}

/** Detenciones desde hace `dias` días (fecha de Chile). */
export function detencionesDesdeDias(lista, dias, ahora = new Date()) {
  const desde = restarDiasIso(hoyChileIso(ahora), dias);
  return (lista || []).filter((d) => d && d.fecha >= desde);
}

const UNIDAD_METRICA = { velocidad: 'mm/s', aceleracion: 'g', temperatura: '°C' };

/**
 * Tendencia triaxial X/Y/Z de los sensores Dynamox (lecturas diarias de
 * dynamox_lecturas_v2 con ejeX/ejeY/ejeZ). Una serie por punto y métrica con
 * al menos un eje; los días con el equipo detenido no entran (igual que el
 * RMS del Centro 360°). Sin ejes, devuelve [] y el gráfico no se muestra.
 * @param {Array<Record<string, any>>} lecturas  lecturasDynamoxDeEquipo
 * @returns {Array<{id:string, punto:string, metrica:string, unidad:string, puntos:Array<{fecha:string, x:number|null, y:number|null, z:number|null}>}>}
 */
export function seriesTriaxiales(lecturas = []) {
  const grupos = new Map();
  (lecturas || []).forEach((l) => {
    if (!l || typeof l !== 'object' || l.equipoDetenido === true) return;
    const ejes = ['ejeX', 'ejeY', 'ejeZ'].map((k) => parseNum(l[k]));
    if (ejes.every((v) => v === null)) return;
    const fecha = parseFlexibleDate(l.fechaHoraDescarga || l.fechaIso || l.fecha || l.fechaUltimaDescarga);
    if (!fecha) return;
    const metrica = String(l.metrica || (l.tipoDato === 'TENDENCIA_VELOCIDAD' ? 'velocidad' : '') || 'velocidad').toLowerCase();
    const punto = String(l.puntoMedicion || l.punto || l.idSensor || 'Sensor').trim();
    const id = `${punto}::${metrica}`;
    if (!grupos.has(id)) grupos.set(id, { id, punto, metrica, unidad: String(l.unidad || UNIDAD_METRICA[metrica] || ''), porFecha: new Map() });
    const g = grupos.get(id);
    const prev = g.porFecha.get(fecha) || { fecha, x: null, y: null, z: null };
    const max = (a, b) => (a === null ? b : (b === null ? a : Math.max(a, b)));
    g.porFecha.set(fecha, { fecha, x: max(prev.x, ejes[0]), y: max(prev.y, ejes[1]), z: max(prev.z, ejes[2]) });
  });
  const orden = { velocidad: 0, aceleracion: 1, temperatura: 2 };
  return Array.from(grupos.values())
    .map((g) => ({ id: g.id, punto: g.punto, metrica: g.metrica, unidad: g.unidad, puntos: Array.from(g.porFecha.values()).sort((a, b) => a.fecha.localeCompare(b.fecha)) }))
    .sort((a, b) => (orden[a.metrica] ?? 9) - (orden[b.metrica] ?? 9) || a.punto.localeCompare(b.punto));
}

/**
 * Arma los datos de un equipo como loadEquipo360 (Centro 360°) a partir de lo
 * leído de RTDB: hallazgos del MH, órdenes SAP, registros de vibración (TAG +
 * Dynamox con valores), componentes de aceite y días sin medir.
 */
export function ensamblarDatosEquipo360(mh, {
  activos = {}, cicloCfg = null, vibRaw = null, dynRaw = null, oilRaw = null, oilV2Raw = null, rulRaw = null,
  sapV2Raw = null, sensoresRaw = null, hallazgosTodos = [], sapTodas = [], detencionesRaw = {}, predRaw = null,
  intervRaw = null, seguimientosRaw = undefined, informesRaw = undefined
} = {}, { ahora = Date.now() } = {}) {
  const hallazgos = (hallazgosTodos || []).filter((h) => h && normalizarCodigoEquipo(h.equipo || h.tag) === mh);
  const sapV2List = Object.values(sapV2Raw || {});
  const sapOrders = sapV2List.length
    ? sapV2List
    : (sapTodas || []).filter((o) => o && normalizarCodigoEquipo(o.tagEquipo) === mh);
  const tagRecords = vibRaw ? Object.values(vibRaw).filter(Boolean) : [];
  const dynSensores = sensoresDynamoxDeEquipo(sensoresRaw || {}, mh);
  const dynLecturas = lecturasDynamoxDeEquipo(dynRaw || {}, mh, dynSensores.map((s) => s.idSensor));
  const dynRecords = registrosVibracionDynamox(dynLecturas, dynSensores);
  const vibRecords = [...tagRecords, ...dynRecords];
  let oilComponents = oilRaw || {};
  const oilV2List = Object.values(oilV2Raw || {}).filter(Boolean);
  if ((!oilComponents || Object.keys(oilComponents).length === 0) && oilV2List.length > 0) {
    oilComponents = { GENERAL: { id: 'GENERAL', sheetName: 'Aceite v2', variables: [], samples: oilV2List } };
  }
  // Sin fecha de la planilla: null («sin fecha»), ya no 30 supuestos.
  const diasSinMedir = cicloCfg && cicloCfg.ultimoCiclo && cicloCfg.ultimoCiclo.fecha
    ? Math.max(0, Math.floor((ahora - Date.parse(`${cicloCfg.ultimoCiclo.fecha}T00:00:00Z`)) / 86400000))
    : null;
  return {
    mh,
    asset: (activos && activos[mh]) || null,
    cicloCfg,
    rul: rulRaw || null,
    // resultados_predictivos_v1/{mh} del análisis nocturno (rango P10/P50/P90).
    prediccion: predRaw && typeof predRaw === 'object' ? predRaw : null,
    salud: null,
    diasSinMedir,
    hallazgos,
    sapOrders,
    detenciones: detencionesDeEquipo(detencionesRaw || {}, mh),
    sapDesdeV2: sapV2List.length > 0,
    vibRecords,
    oilComponents,
    intervenciones: intervRaw && typeof intervRaw === 'object' ? intervRaw : {},
    // Módulo Seguimientos (moncon_fichas_equipo_v1/seguimientos/{MH}) e Informes OM del MH
    // (historial_informes); undefined = quien llama no los leyó (el índice lo dice en la confianza).
    seguimientos: seguimientosRaw === undefined ? undefined : (seguimientosRaw || {}),
    informesOm: informesRaw === undefined ? undefined : (informesRaw || {}),
    dynamox: { sensores: dynSensores, lecturas: dynLecturas.length, conValores: dynRecords.length, triaxial: seriesTriaxiales(dynLecturas) }
  };
}

/**
 * Recorta automáticamente vibraciones, aceite y RUL nocturno a partir de la
 * última intervención que reinicia cada técnica (cambio de rodamiento,
 * componente, alineamiento/balanceo, cambio de aceite o filtración) y, si se
 * indica, acota también por una ventana temporal (`desdeVentanaIso` / `hastaIso`).
 * @param {Record<string, any>} data
 * @param {{
 *   hastaIso?: string,
 *   desdeVentanaIso?: string,
 *   hitos?: Array<{ fecha?: string, nota?: string, componente?: string }> | null,
 *   aplicarIntervenciones?: boolean
 * }} [opciones]
 */
export function aplicarCortesIntervencionDatos360(data, {
  hastaIso = '',
  desdeVentanaIso = '',
  hitos = null,
  aplicarIntervenciones = true
} = {}) {
  if (!data || typeof data !== 'object') return data;
  const desdeWin = normalizeFechaIso(desdeVentanaIso);
  const hasta = normalizeFechaIso(hastaIso);
  const maxIso = (a, b) => (!a ? b : (!b ? a : (a >= b ? a : b)));

  const cortes = aplicarIntervenciones
    ? cortesReinicioIntervenciones(data.intervenciones, {
        oilComponents: data.oilComponents || null,
        hastaIso: hasta,
        hitos
      })
    : { vibraciones: null, aceite: null };

  let vibRecords = Array.isArray(data.vibRecords) ? data.vibRecords : [];
  const desdeVib = maxIso(desdeWin, cortes.vibraciones ? normalizeFechaIso(cortes.vibraciones.fecha) : '');
  if (desdeVib || hasta) {
    vibRecords = vibRecords.filter((r) => {
      const f = normalizeFechaIso(r && (r.fecha || r.fechaIso || r.date));
      if (!f) return false;
      if (desdeVib && f < desdeVib) return false;
      if (hasta && f > hasta) return false;
      return true;
    });
  }

  /** @type {Record<string, any>} */
  const oilComponents = {};
  Object.entries(data.oilComponents && typeof data.oilComponents === 'object' ? data.oilComponents : {}).forEach(([k, comp]) => {
    if (!comp || typeof comp !== 'object') return;
    const compNombre = String(comp.sheetName || comp.id || k || '').trim();
    const corteComp = aplicarIntervenciones
      ? cortesReinicioIntervenciones(data.intervenciones, {
          oilComponents: { [k]: comp },
          componente: compNombre,
          hastaIso: hasta,
          hitos
        }).aceite
      : null;
    const desdeOil = maxIso(desdeWin, corteComp ? normalizeFechaIso(corteComp.fecha) : '');
    if (!desdeOil && !hasta) {
      oilComponents[k] = comp;
      return;
    }
    const rawSamples = Array.isArray(comp.samples) ? comp.samples : Object.values(comp.samples || {});
    const samples = rawSamples.filter((s) => {
      const f = normalizeFechaIso(s && (s.fecha || s.fechaMuestra || s.fechaIso || s.date));
      if (!f) return false;
      if (desdeOil && f < desdeOil) return false;
      if (hasta && f > hasta) return false;
      return true;
    });
    if (samples.length > 0) oilComponents[k] = { ...comp, samples };
  });

  let prediccion = data.prediccion || null;
  if (cortes.vibraciones && prediccion && typeof prediccion === 'object') {
    const copia = { ...prediccion };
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
    const anomIso = copia.anomaliaDesde ? normalizeFechaIso(copia.anomaliaDesde) : '';
    const anomPost = Boolean(anomIso && anomIso >= cortes.vibraciones.fecha && vibRecords.length > 0);
    prediccion = anomPost ? copia : null;
  }

  return {
    ...data,
    vibRecords,
    oilComponents,
    prediccion,
    cortesReinicio: cortes
  };
}

/** Ciclo estándar del área del equipo (28 d en Planta MLC). */
export function cicloEstandarDeActivo(asset) {
  return cicloEstandarDias(obtenerReglasArea(String((asset && (asset.areaReal || asset.area)) || '')), CONFIG_PLANTA.operativo);
}

/**
 * Índice de salud v2 (salud-activo-core) desde los datos del equipo (forma de
 * ensamblarDatosEquipo360, ya recortados por intervención): vibración ISO con los
 * límites del equipo (ficha), aceite con la viscosidad como banda, tendencia
 * D7720, hallazgos, detenciones de 30 d, ciclo, OM, seguimientos, Informes OM,
 * RUL y anomalía del nightly. La página Centro 360°, evaluarEquipo360 (PanchItA)
 * y el resumen mensual llaman a esta función: mismo número en los tres.
 * No depende de la ventana de fechas ni del selector Grupo/Soporte de la página.
 * @param {Record<string, any>} data
 * @param {{ahora?: number, grupo?: {lineas?: string[], fecha?: string}|null}} [op]
 */
export function saludActivoDe360(data = {}, { ahora = Date.now(), grupo = null } = {}) {
  const asset = data.asset || {};
  const limIso = limitesVibracionEquipo(asset, { grupo: 'auto', soporte: 'auto' });
  const limiteFn = (s) => limiteDefectoSerie(s, limIso.cd);
  const vib = maximosUltimaMedicion(data.vibRecords || []);
  const niv = nivelesVibracion360(vib, limIso);
  const oil = evaluarAceite360(data.oilComponents || {}, limiteFn);
  const nivelVibracion = !vib.lastVib ? 'SIN_DATO' : (niv.vibCrit ? 'CRITICO' : (niv.vibWarn ? 'ALERTA' : 'NORMAL'));
  const nivelAceite = !oil.componentes ? 'SIN_DATO' : (oil.oilCrit ? 'CRITICO' : (oil.oilWarn ? 'ALERTA' : 'NORMAL'));
  let tendencia = null;
  if (oil.componentes) {
    const intervenciones = Array.isArray(data.intervenciones) ? data.intervenciones : Object.values(data.intervenciones || {});
    const ev = evaluarAceiteEquipo(data.oilComponents || {}, { intervenciones, cambiosSap: cambiosAceiteDesdeSap(data.sapOrders || [], { mh: data.mh }), ahora });
    tendencia = { nivel: ev.nivel, fecha: oil.lastOilDate, razon: (ev.razones || [])[0] || '' };
  }
  return construirSaludActivo(data.mh, {
    asset,
    vibracion: {
      nivel: nivelVibracion,
      fecha: vib.lastVib ? normalizeFechaIso(vib.lastVib.fecha) : '',
      valor: vib.maxVib,
      zona: vib.maxVib !== null ? `${niv.evalVibIso.zona} ${limIso.norma}` : '',
      fuente: vib.lastVib && vib.lastVib.origen === 'dynamox' ? 'Dynamox' : 'TAG'
    },
    aceite: { nivel: nivelAceite, fecha: oil.lastOilDate, resumen: oil.oilSummaryParts },
    aceiteTendencia: tendencia,
    hallazgos: data.hallazgos || [],
    detenciones: detencionesDesdeDias(data.detenciones, DIAS_DETENCION_SALUD, new Date(ahora)),
    cicloCfg: data.cicloCfg || null,
    sapOrders: data.sapOrders || [],
    seguimientos: data.seguimientos,
    informesOm: data.informesOm,
    prediccion: data.prediccion || null,
    sensoresDynamox: (data.dynamox && data.dynamox.sensores) || [],
    grupo
  }, { ahora, cicloEstandar: cicloEstandarDeActivo(asset) });
}

/**
 * Evaluación 360° completa de un equipo con el rango "Todo" de la página:
 * los mismos pasos de evaluateAndRender360 (tarjetas, índice de salud, RUL
 * vibración C/D ISO y aceite, ventana crítica y dictamen).
 */
export function evaluarEquipo360(data = {}, { limites = null, ahora = Date.now(), aplicarIntervenciones = true } = {}) {
  const base = aplicarIntervenciones ? aplicarCortesIntervencionDatos360(data) : data;
  const asset = base.asset || {};
  const limIso = limites || limitesVibracionEquipo(asset, { grupo: 'auto', soporte: 'auto' });
  const limiteFn = (s) => limiteDefectoSerie(s, limIso.cd);
  const hallazgos = base.hallazgos || [];
  const activeHall = hallazgos.filter((h) => esHallazgoAbierto(h));
  const critHall = activeHall.filter((h) => /crit|emerg|deten|a2/i.test(String(h.criticidad || h.severidad || '')));
  const sapOrders = base.sapOrders || [];
  const pendingSap = sapOrders.filter((o) => o.estadoSAP === 'PENDIENTE' || o.reprogramado);
  const notiSinAdj = sapOrders.filter((o) => o.estadoSAP === 'NOTI' && !o.tieneAdjunto);
  // Sin configuración vale el estándar del área (28 d), igual que la página (antes 30).
  const cycleDays = base.cicloCfg && base.cicloCfg.cycleDays ? Number(base.cicloCfg.cycleDays) : cicloEstandarDeActivo(asset);

  const vib = maximosUltimaMedicion(base.vibRecords || []);
  const niv = nivelesVibracion360(vib, limIso);
  const oil = evaluarAceite360(base.oilComponents || {}, limiteFn);
  const nivelVibracion = !vib.lastVib ? 'SIN_DATO' : (niv.vibCrit ? 'CRITICO' : (niv.vibWarn ? 'ALERTA' : 'NORMAL'));
  const nivelAceite = !oil.componentes ? 'SIN_DATO' : (oil.oilCrit ? 'CRITICO' : (oil.oilWarn ? 'ALERTA' : 'NORMAL'));
  const ahoraDate = new Date(ahora);
  // Índice v2: el mismo cálculo que la página y el resumen mensual (salud-activo-core).
  const salud = saludActivoDe360(base, { ahora });

  const series = buildCrossSeries(base.vibRecords || [], base.oilComponents || {});
  const rankedAll = enrichAndSortSeries(series, 2, limiteFn);
  const vibSeries = rankedAll.filter((x) => x.series.source === 'vib' && x.series.unit === 'mm/s').map((x) => x.series);
  const oilSeries = rankedAll.filter((x) => x.series.source === 'oil' && !x.isMetaOrAdd).map((x) => x.series);
  const gVibSerie = series.find((x) => x.id === 'VIB::__GLOBAL_MAX__') || vibSeries[0] || null;
  const vibRul = rulDeSerie(gVibSerie, limIso.cd, { ahora });
  const oilRul = rulDeSerie(oilSeries[0], limiteFn(oilSeries[0]), { ahora });
  // Rango probabilístico del nightly (máximo global del equipo); null → solo calcularRul.
  const rango = rangoRulDePrediccion(base.prediccion, { ahora });
  // Mismo criterio que el KPI y la ventana crítica del Centro 360°: con rango, la vibración vale su P50.
  const manda = rulQueManda({ vibDias: vibRul ? rulDiasEfectivos(vibRul) : null, oilDias: oilRul ? rulDiasEfectivos(oilRul) : null, rango });
  const ganador = manda.fuente === 'vib' ? vibRul : (manda.fuente === 'oil' ? oilRul : null);

  const vibPts = gVibSerie ? puntosOrdenados(gVibSerie.points).map((q) => ({ ms: q.ms, val: q.val })) : [];
  const decision = dictaminarEquipo({
    vibPts,
    limites: limIso,
    aceite: oilRul ? {
      label: oilRul.series.label.replace(/^\[ACEITE[^\]]*\]\s*/, ''),
      lastVal: oilRul.lastVal,
      limite: oilRul.threshold,
      dias: rulDiasEfectivos(oilRul),
      superado: oilRul.superado,
      degradando: !oilRul.estable
    } : null,
    hallazgosActivos: activeHall.map((h) => ({ nivel: normalizarSeveridadHallazgo(h.criticidad || h.severidad) })),
    detenciones: detencionesDesdeDias(base.detenciones, DIAS_DETENCION_RECIENTE, ahoraDate),
    cf: vib.maxCf,
    ahora,
    rangoRul: rango
  });

  return {
    mh: base.mh,
    limites: limIso,
    ciclo: { cycleDays, diasSinMedir: salud.ciclo.diasSinMedir, cicloSalud: salud.ciclo.dias, ultimaMedicion: salud.ciclo.ultimaMedicion },
    hallazgos: { activos: activeHall, criticos: critHall, total: hallazgos.length },
    sap: { pendientes: pendingSap, notiSinAdjunto: notiSinAdj, total: sapOrders.length },
    vibracion: { ...vib, ...niv, nivel: nivelVibracion },
    aceite: { ...oil, nivel: nivelAceite },
    salud,
    rul: { vibracion: vibRul, aceite: oilRul, ganador, diasGanador: manda.dias === null ? rulDiasEfectivos(null) : manda.dias, fuenteGanador: manda.fuente, rango },
    // Comportamiento anómalo Dynamox del nightly (fase 4); null = sin anomalía vigente.
    anomalia: anomaliaDePrediccion(base.prediccion, { ahora }),
    decision: { ...decision, texto: textoJefatura(base.mh, decision, asset.area || '') },
    cortesReinicio: base.cortesReinicio || { vibraciones: null, aceite: null },
    series
  };
}
