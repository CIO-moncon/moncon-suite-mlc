// @ts-check
// ============================================================================
// portal-heatmap-core.js — Lógica pura del Mapa de Calor del Portal
// ----------------------------------------------------------------------------
// Sin DOM ni Firebase (se prueba en Node: tests/portal-heatmap.test.mjs).
// - construirMatrizHeatmap(): Área × últimas 8 semanas PMS desde ciclos
//   (registros y equipos_resumen_v1), informes OM, hallazgos y activos.
// - El área se resuelve con el MH (areaPorEquipo / activos) cuando la fila no la
//   trae: equipos_resumen_v1 normalmente NO guarda `area`, y antes toda medición
//   sin área se descartaba en silencio (mapa sin información).
// - diagnosticarVacio(): razón legible cuando ninguna celda tiene datos.
// ============================================================================

import { CONFIG_PLANTA, esAreaOficialPlanta, normalizarAreaPlanta } from './config-planta.js?v=2026-12-30v2';
import { calcularSemanaPms } from './semana-pms.js?v=2026-12-26a';
import { normalizarCodigoMh } from './equipos-maestro.js?v=2026-12-26r31';
import {
  NIVELES_SEMAFORO,
  normalizarSeveridadHallazgo,
  resolverLimitesVibracionEquipo,
  esHallazgoAbierto
} from './umbrales-norma.js?v=2026-12-26r31';

/**
 * Técnica (VIBRACION, ACEITE o TERMOGRAFIA) a partir del texto.
 * @param {string} [texto]
 * @returns {'VIBRACION'|'ACEITE'|'TERMOGRAFIA'}
 */
export function detectarTecnica(texto = '') {
  const t = String(texto || '').toLowerCase();
  if (/aceite|lubric|tribolog|iso\s*4406|visc|ferro/.test(t)) return 'ACEITE';
  if (/termo|infrarroj|Δt|delta\s*t|temp/.test(t)) return 'TERMOGRAFIA';
  return 'VIBRACION';
}

/**
 * Primera fecha del registro (fecha, fechaIso, fechaDeteccion…) como `aaaa-mm-dd`; '' si no hay.
 * @param {Record<string, any>} [obj]
 * @returns {string}
 */
export function extraerFechaIso(obj = {}) {
  const raw = obj.fecha || obj.fechaDeteccion || obj.fechaEmision || obj.fe || obj.fechaIso || obj.fp || '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2]}-${m[1]}`;
  return '';
}

/** Área oficial de planta de un equipo: la de la fila, la de activos o la del catálogo por MH. */
export function resolverAreaEquipo(mh, activos = {}, ...candidatas) {
  const act = (activos && activos[mh]) || {};
  for (const c of [act.area, act.areaReal, ...candidatas]) {
    const a = normalizarAreaPlanta(c || '', '');
    if (esAreaOficialPlanta(a)) return a;
  }
  const cat = normalizarAreaPlanta('', mh) || '';
  return esAreaOficialPlanta(cat) ? cat : '';
}

/** equipos_resumen_v1 → filas tipo ciclo. Toda `ultimaMedicion` es una medición hecha. */
export function resumenAFilasCiclo(resumen = {}) {
  return Object.entries(resumen || {}).map(([k, r]) => {
    if (!r || typeof r !== 'object') return null;
    const fe = r.ultimaMedicion || '';
    return { e: r.mh || k, a: r.area || r.areaReal || '', fe, om: r.ultimaOm || '', r: fe ? 1 : 0 };
  }).filter(Boolean);
}

const PESO = (nivel) => (NIVELES_SEMAFORO[nivel] || NIVELES_SEMAFORO.SIN_DATO).peso;

/**
 * @returns {{ semanas, areas, cells, eventosAlarmas, stats }}
 * stats cuenta lo descartado para explicar un mapa vacío.
 */
export function construirMatrizHeatmap({
  semanas = [],
  ciclos = [],
  informes = {},
  hallazgos = {},
  activos = {},
  filtroTecnica = 'TODAS'
} = {}) {
  const semanaSet = new Set(semanas);
  const areasSet = new Set((CONFIG_PLANTA.areas || []).map((a) => a.etiqueta || a.codigo).filter(Boolean));
  const cells = new Map();
  const stats = { muestras: 0, sinArea: 0, fueraDeRango: 0, sinFecha: 0, porFiltro: 0, enMapa: 0 };

  const pushSample = (area, sem, mh, nivel, detalle, norma, tecnica) => {
    stats.muestras += 1;
    if (filtroTecnica !== 'TODAS' && tecnica !== filtroTecnica) { stats.porFiltro += 1; return; }
    if (!area || !esAreaOficialPlanta(area)) { stats.sinArea += 1; return; }
    if (!semanaSet.has(sem)) { stats.fueraDeRango += 1; return; }
    areasSet.add(area);
    const k = `${area}|${sem}`;
    if (!cells.has(k)) cells.set(k, new Map());
    const cell = cells.get(k);
    const prev = cell.get(mh);
    if (!prev) stats.enMapa += 1;
    if (!prev || PESO(nivel) > PESO(prev.nivel)) cell.set(mh, { mh, nivel, detalle, norma, tecnica });
  };

  // 1. Ciclos: mediciones realizadas → al menos NORMAL en su semana
  const ciclosList = Array.isArray(ciclos) ? ciclos : Object.values(ciclos || {});
  for (const r of ciclosList) {
    if (!r || Number(r.r) !== 1) continue;
    const mh = normalizarCodigoMh(r.e || r.equipo || r.mh);
    if (!mh) continue;
    const iso = extraerFechaIso(r);
    if (!iso) { stats.sinFecha += 1; continue; }
    const act = activos[mh] || {};
    const fecha = iso.split('-').reverse().join('-');
    pushSample(resolverAreaEquipo(mh, activos, r.a, r.area), calcularSemanaPms(iso).code, mh, 'NORMAL',
      `Medido el ${fecha}`, resolverLimitesVibracionEquipo(act).norma, detectarTecnica(r.ac || ''));
  }

  // 2. Informes OM
  for (const inf of Object.values(informes || {})) {
    if (!inf || typeof inf !== 'object') continue;
    const mh = normalizarCodigoMh(inf.equipo || inf.mh || inf.tagEquipo);
    if (!mh) continue;
    const iso = extraerFechaIso(inf);
    if (!iso) { stats.sinFecha += 1; continue; }
    const act = activos[mh] || {};
    const nivel = normalizarSeveridadHallazgo(inf.criticidad || inf.estado || 'NORMAL');
    pushSample(resolverAreaEquipo(mh, activos, inf.area), calcularSemanaPms(iso).code, mh,
      nivel === 'SIN_DATO' ? 'NORMAL' : nivel, `Informe OM ${inf.om || '—'} (${nivel})`,
      resolverLimitesVibracionEquipo(act).norma, detectarTecnica(inf.tecnica || inf.actividad || ''));
  }

  // 3. Hallazgos (sin fecha → semana actual)
  const semanaActual = semanas[semanas.length - 1];
  const eventosAlarmas = [];
  for (const h of Object.values(hallazgos || {})) {
    if (!h || typeof h !== 'object') continue;
    const mh = normalizarCodigoMh(h.equipo || h.mh);
    if (!mh) continue;
    const act = activos[mh] || {};
    const area = resolverAreaEquipo(mh, activos, h.area);
    const nivel = normalizarSeveridadHallazgo(h.criticidad || h.severidad || h.prioridad);
    const tecnica = detectarTecnica(h.tecnica || h.descripcion || '');
    const lim = resolverLimitesVibracionEquipo(act);
    const iso = extraerFechaIso(h);
    const sem = iso ? calcularSemanaPms(iso).code : semanaActual;
    if (nivel !== 'SIN_DATO') pushSample(area, sem, mh, nivel, h.descripcion || `Hallazgo ${nivel}`, lim.norma, tecnica);

    if (esHallazgoAbierto(h) && nivel !== 'NORMAL' && nivel !== 'SIN_DATO') {
      eventosAlarmas.push({
        mh, area, nivel, tecnica,
        norma: tecnica === 'VIBRACION' ? lim.norma : (tecnica === 'ACEITE' ? 'ISO 4406 / ASTM D7720' : 'ISO 18434-1 / NETA ΔT'),
        detalle: String(h.descripcion || h.titulo || `Hallazgo ${nivel}`).slice(0, 95),
        // Hora real del registro (no la medianoche UTC del día) para que un
        // hallazgo creado después de un reconocimiento vuelva a alarmar.
        fechaMs: Number(h.creadoEn || h.createdAt || h.timestamp || h.actualizadoEn) || (iso ? (Date.parse(iso) || 0) : 0)
      });
    }
  }

  // 4. Activos críticos en ALERTA/CRITICO/PRECAUCION sin hallazgo explícito
  for (const [k, act] of Object.entries(activos || {})) {
    const mh = normalizarCodigoMh(k);
    if (!mh || !act || typeof act !== 'object') continue;
    const area = resolverAreaEquipo(mh, activos);
    const nivel = normalizarSeveridadHallazgo(act.criticidad || act.estado);
    const lim = resolverLimitesVibracionEquipo(act);
    if (nivel === 'CRITICO' || nivel === 'ALERTA' || nivel === 'PRECAUCION') {
      pushSample(area, semanaActual, mh, nivel, `Catálogo activos_criticos (${nivel})`, lim.norma, 'VIBRACION');
      eventosAlarmas.push({ mh, area, nivel, tecnica: 'Condición planta', norma: lim.norma, detalle: `Estado ${nivel} en activos_criticos`, fechaMs: Number(act.actualizadoEn || act.updatedAt || act.fechaEstadoMs) || 0 });
    }
  }

  const areas = Array.from(areasSet).filter((a) => esAreaOficialPlanta(a));
  return { semanas, areas, cells, eventosAlarmas, stats };
}

const ETIQUETA_TECNICA = { VIBRACION: 'vibración', ACEITE: 'aceite', TERMOGRAFIA: 'termografía' };

/**
 * null si el mapa tiene al menos una celda; si no, { titulo, detalle } con la razón.
 * @param {{cells?:Map<string, any>, stats?:Record<string, any>, semanas?:string[], filtroTecnica?:string, datosRecibidos?:boolean}} [entrada]
 * @returns {{titulo:string, detalle:string}|null}
 */
export function diagnosticarVacio({ cells, stats, semanas = [], filtroTecnica = 'TODAS', datosRecibidos = true } = {}) {
  if (cells && cells.size > 0) return null;
  const rango = semanas.length ? `${semanas[0]} a ${semanas[semanas.length - 1]}` : 'las últimas 8 semanas PMS';
  if (!datosRecibidos) {
    return { titulo: 'No llegaron datos de la base', detalle: 'Sin conexión o sin permiso de lectura. Recarga la página; si sigue igual, revisa la sesión.' };
  }
  const s = stats || {};
  if (!s.muestras && !s.sinFecha) {
    return { titulo: 'Sin mediciones en las últimas 8 semanas', detalle: `No hay ciclos, informes ni hallazgos registrados (${rango}).` };
  }
  if (filtroTecnica !== 'TODAS' && s.porFiltro === s.muestras) {
    return { titulo: `Sin mediciones de ${ETIQUETA_TECNICA[filtroTecnica] || filtroTecnica.toLowerCase()}`, detalle: `En ${rango} no hay registros de esta técnica. Prueba con «Todas».` };
  }
  if (s.sinArea && !s.fueraDeRango) {
    return { titulo: 'Mediciones sin área asignada', detalle: `${s.sinArea} registro(s) no tienen área de planta ni el equipo está en el catálogo.` };
  }
  return { titulo: 'Sin mediciones en estas 8 semanas', detalle: `La última medición registrada es anterior a ${semanas[0] || 'este periodo'} (${rango}).` };
}
