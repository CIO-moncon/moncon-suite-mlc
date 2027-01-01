import { esHallazgoAbierto } from './umbrales-norma.js?v=2026-12-26r31';
import { SEMANAS_PMS_FUSIONADAS } from './semana-pms.js?v=2026-12-26a';
// ============================================================================
// equipos-maestro.js — Maestro de equipos MH y conteo unificado (MONCON Suite)
// ============================================================================

export const MH_REGEX_OFICIAL = /^MH\d{3,6}[A-Z]?$/;

/**
 * Normalización ÚNICA del MH en la suite (2027-01-01; antes había una por módulo).
 * Normaliza un código de equipo escrito de cualquier forma al formato oficial.
 *   normalizarMh('MH-2712')         → 'MH2712'
 *   normalizarMh('2712')            → 'MH2712'
 *   normalizarMh('MH2712 - Correa') → 'MH2712'
 * Devuelve '' cuando no hay un código MH reconocible.
 */
export function normalizarMh(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!s) return '';
  // MH con separadores opcionales (espacio, guion, guion bajo, punto)
  const conPrefijo = s.match(/(?:^|[^A-Z0-9])MH[\s\-_.]*(\d{3,6})([A-Z]?)(?![0-9])/);
  if (conPrefijo) {
    // La letra final solo cuenta si no sigue otra letra ("MH2712A" sí, "MH2712AB" no)
    const fin = (conPrefijo.index || 0) + conPrefijo[0].length;
    const letra = conPrefijo[2] && !/[A-Z]/.test(s.charAt(fin)) ? conPrefijo[2] : '';
    return `MH${conPrefijo[1]}${letra}`;
  }
  // Solo número (con letra opcional): "2712", "2712A"
  const soloNumero = s.match(/^(\d{3,6})([A-Z]?)$/);
  if (soloNumero) return `MH${soloNumero[1]}${soloNumero[2]}`;
  return '';
}

/** MH oficial o '' (misma regla que normalizarMh: «MH-2704», «2704» y «MH2704 - Correa» → MH2704). */
export function normalizarCodigoMh(raw) {
  return normalizarMh(raw);
}

export const ETIQUETAS_UNIVERSO = {
  activos_criticos: 'activos críticos',
  ruta_ciclo: 'en ruta de ciclo',
  dynamox: 'con sensor Dynamox',
  dynamox_sensores: 'sensores Dynamox',
  espectros: 'activos críticos',
  hallazgos_activos: 'equipos con hallazgo activo',
  hallazgos_activos_registros: 'hallazgos activos (MH)'
};

export function contarEquipos(fuentes = {}, filtro = {}) {
  const universo = filtro.universo || 'activos_criticos';
  const areaFiltro = filtro.area ? String(filtro.area).trim().toUpperCase() : '';
  const critFiltro = filtro.criticidad ? String(filtro.criticidad).trim().toUpperCase() : '';
  const normArea = typeof filtro.normalizarArea === 'function' ? filtro.normalizarArea : (a) => String(a || '').trim().toUpperCase();
  const set = new Set();

  if (universo === 'activos_criticos' || universo === 'espectros') {
    const src = (fuentes.activosCriticos && Object.keys(fuentes.activosCriticos).length)
      ? fuentes.activosCriticos
      : (fuentes.equiposResumen || {});
    Object.entries(src).forEach(([k, v]) => {
      const mh = normalizarCodigoMh(k);
      if (!mh) return;
      const obj = v && typeof v === 'object' ? v : {};
      if (areaFiltro && normArea(obj.area || obj.areaReal || '', mh) !== areaFiltro) return;
      if (critFiltro && String(obj.criticidad || obj.estado || '').toUpperCase() !== critFiltro) return;
      set.add(mh);
    });
  } else if (universo === 'ruta_ciclo') {
    const recs = fuentes.ciclosRecords ? (Array.isArray(fuentes.ciclosRecords) ? fuentes.ciclosRecords : Object.values(fuentes.ciclosRecords)) : [];
    recs.forEach((r) => {
      if (!r || typeof r !== 'object') return;
      const mh = normalizarCodigoMh(r.e || r.equipo || r.mh);
      if (!mh) return;
      if (areaFiltro && normArea(r.a || r.area || '', mh) !== areaFiltro) return;
      set.add(mh);
    });
    Object.keys(fuentes.ciclosConfig || {}).forEach((k) => {
      const mh = normalizarCodigoMh(k);
      if (!mh) return;
      if (areaFiltro && normArea((fuentes.ciclosConfig[k] && fuentes.ciclosConfig[k].area) || '', mh) !== areaFiltro) return;
      set.add(mh);
    });
    Object.entries(fuentes.equiposResumen || {}).forEach(([k, r]) => {
      if (!r || typeof r !== 'object') return;
      const mh = normalizarCodigoMh(r.mh || k);
      if (!mh) return;
      if (!r.ultimaMedicion && !r.estadoCiclo && !r.enRutaCiclo) return;
      if (areaFiltro && normArea(r.area || '', mh) !== areaFiltro) return;
      set.add(mh);
    });
  } else if (universo === 'dynamox') {
    const dyn = fuentes.dynamox ? (Array.isArray(fuentes.dynamox) ? fuentes.dynamox : Object.values(fuentes.dynamox)) : [];
    dyn.forEach((s) => {
      if (!s || typeof s !== 'object') return;
      const mh = normalizarCodigoMh(s.equipo || s.mh || s.codigoMh || s.asset);
      if (!mh) return;
      if (areaFiltro && normArea(s.area || '', mh) !== areaFiltro) return;
      set.add(mh);
    });
  } else if (universo === 'dynamox_sensores') {
    const dyn = fuentes.dynamox ? (Array.isArray(fuentes.dynamox) ? fuentes.dynamox : Object.values(fuentes.dynamox)) : [];
    const list = dyn.filter((s) => {
      if (!s || typeof s !== 'object') return false;
      const mh = normalizarCodigoMh(s.equipo || s.mh || s.codigoMh || s.asset);
      if (!mh) return false;
      if (areaFiltro && normArea(s.area || '', mh) !== areaFiltro) return false;
      return true;
    });
    const etiqueta = ETIQUETAS_UNIVERSO[universo] || universo;
    return { total: list.length, universo, etiqueta, textoKpi: `${list.length} ${etiqueta}`, codigos: list.map((s) => String(s.id || s.sensorId || s.tag || '')) };
  } else if (universo === 'hallazgos_activos' || universo === 'hallazgos_activos_registros') {
    const halls = fuentes.hallazgos ? (Array.isArray(fuentes.hallazgos) ? fuentes.hallazgos : Object.values(fuentes.hallazgos)) : [];
    const activosList = halls.filter((h) => {
      if (!h || typeof h !== 'object') return false;
      if (!esHallazgoAbierto(h)) return false;
      const mh = normalizarCodigoMh(h.equipo || h.mh);
      if (!mh) return false;
      if (areaFiltro && normArea(h.area || '', mh) !== areaFiltro) return false;
      set.add(mh);
      return true;
    });
    if (universo === 'hallazgos_activos_registros') {
      const etiqueta = ETIQUETAS_UNIVERSO[universo] || universo;
      return {
        total: activosList.length,
        universo,
        etiqueta,
        textoKpi: `${activosList.length} ${etiqueta}`,
        equiposUnicos: set.size,
        codigos: Array.from(set).sort()
      };
    }
  }

  const codigos = Array.from(set).sort();
  const etiqueta = ETIQUETAS_UNIVERSO[universo] || universo;
  return { total: codigos.length, universo, etiqueta, textoKpi: `${codigos.length} ${etiqueta}`, codigos };
}

/**
 * Calcula el objeto compacto `kpis_portal_v1` con universo explícito y marca de tiempo.
 */
export function calcularKpisPortal(fuentes = {}, { ahora = new Date() } = {}) {
  const activosInfo = contarEquipos(fuentes, { universo: 'activos_criticos' });
  const criticosInfo = contarEquipos(fuentes, { universo: 'activos_criticos', criticidad: 'CRITICO' });
  const alertaInfo = contarEquipos(fuentes, { universo: 'activos_criticos', criticidad: 'ALERTA' });
  const hallRegs = contarEquipos(fuentes, { universo: 'hallazgos_activos_registros' });
  const hallEqs = contarEquipos(fuentes, { universo: 'hallazgos_activos' });
  const rutaInfo = contarEquipos(fuentes, { universo: 'ruta_ciclo' });
  const dynEqs = contarEquipos(fuentes, { universo: 'dynamox' });
  const dynSens = contarEquipos(fuentes, { universo: 'dynamox_sensores' });

  const resumenVals = Object.values(fuentes.equiposResumen || {}).filter((r) => r && typeof r === 'object' && normalizarCodigoMh(r.mh));
  const dentroCiclo = resumenVals.filter((r) => String(r.estadoCiclo || '').toUpperCase() === 'DENTRO_CICLO').length;
  const totalCiclo = rutaInfo.total || resumenVals.length;
  const pctCiclo = totalCiclo > 0 ? Math.round((dentroCiclo / totalCiclo) * 100) : 0;

  return {
    calculadoEn: (ahora instanceof Date ? ahora : new Date(ahora)).toISOString(),
    criticosActivos: {
      valor: criticosInfo.total,
      enAlerta: alertaInfo.total,
      universo: 'activos_criticos',
      universoTotal: activosInfo.total,
      etiqueta: activosInfo.textoKpi
    },
    hallazgosActivos: {
      valor: hallRegs.total,
      equiposUnicos: hallEqs.total,
      universo: 'hallazgos_activos_registros',
      etiqueta: `${hallEqs.total} equipos con hallazgo activo`
    },
    equiposCiclo: {
      valor: totalCiclo,
      dentroCiclo,
      fueraCiclo: Math.max(0, totalCiclo - dentroCiclo),
      porcentaje: pctCiclo,
      universo: 'ruta_ciclo',
      etiqueta: rutaInfo.textoKpi
    },
    dynamox: {
      sensores: dynSens.total,
      equipos: dynEqs.total,
      universo: 'dynamox_sensores',
      etiqueta: `${dynSens.total} sensores Dynamox · ${dynEqs.total} equipos`
    }
  };
}

/**
 * Calcula la matriz compacta `heatmap_8sem_v1` (Área × 8 semanas PMS).
 */
export function calcularHeatmap8Sem({
  ciclosRecords = [],
  semanasPms = [],
  normalizarArea = (a) => String(a || 'SIN ÁREA').trim().toUpperCase() || 'SIN ÁREA',
  ahora = new Date()
} = {}) {
  const recs = Array.isArray(ciclosRecords) ? ciclosRecords : Object.values(ciclosRecords || {});
  const semanas = Array.isArray(semanasPms) ? semanasPms.map((s) => String(s).trim().toUpperCase()) : [];
  const semSet = new Set(semanas);
  const matriz = {};

  recs.forEach((r) => {
    if (!r || typeof r !== 'object') return;
    const mh = normalizarCodigoMh(r.e || r.equipo || r.mh);
    if (!mh) return;
    const pmsBase = String(r.pms || (r.s ? `PMS${String(r.s).padStart(2, '0')}-${String(r.fp || r.fe || '').slice(0, 4) || new Date().getFullYear()}` : '')).trim().toUpperCase();
    const pms = SEMANAS_PMS_FUSIONADAS[pmsBase] || pmsBase;
    if (semSet.size > 0 && !semSet.has(pms)) return;
    const area = normalizarArea(r.a || r.area || '', mh);
    if (!matriz[area]) matriz[area] = {};
    if (!matriz[area][pms]) matriz[area][pms] = { medidos: new Set(), total: new Set() };
    matriz[area][pms].total.add(mh);
    if (Number(r.r) === 1 || r.realizado === true || String(r.estado || '').toUpperCase() === 'MEDIDO') {
      matriz[area][pms].medidos.add(mh);
    }
  });

  const areasOut = {};
  Object.entries(matriz).forEach(([area, bySem]) => {
    areasOut[area] = {};
    Object.entries(bySem).forEach(([pms, sets]) => {
      const total = sets.total.size;
      const medidos = sets.medidos.size;
      areasOut[area][pms] = {
        medidos,
        total,
        pct: total > 0 ? Math.round((medidos / total) * 100) : 0
      };
    });
  });

  return {
    calculadoEn: (ahora instanceof Date ? ahora : new Date(ahora)).toISOString(),
    semanas,
    areas: areasOut
  };
}
