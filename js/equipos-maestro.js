// ============================================================================
// equipos-maestro.js — Maestro de equipos MH y conteo unificado (MONCON Suite)
// ============================================================================

export const MH_REGEX_OFICIAL = /^MH\d{3,6}[A-Z]?$/;

export function normalizarCodigoMh(raw) {
  const clean = String(raw == null ? '' : raw).replace(/\s+/g, '').toUpperCase();
  return MH_REGEX_OFICIAL.test(clean) ? clean : '';
}

export const ETIQUETAS_UNIVERSO = {
  activos_criticos: 'activos críticos',
  ruta_ciclo: 'en ruta de ciclo',
  dynamox: 'con sensor Dynamox',
  dynamox_sensores: 'sensores Dynamox',
  espectros: 'activos críticos',
  hallazgos_activos: 'con hallazgo activo'
};

export function contarEquipos(fuentes = {}, filtro = {}) {
  const universo = filtro.universo || 'activos_criticos';
  const areaFiltro = filtro.area ? String(filtro.area).trim().toUpperCase() : '';
  const critFiltro = filtro.criticidad ? String(filtro.criticidad).trim().toUpperCase() : '';
  const normArea = typeof filtro.normalizarArea === 'function' ? filtro.normalizarArea : (a) => String(a || '').trim().toUpperCase();
  const set = new Set();

  if (universo === 'activos_criticos' || universo === 'espectros') {
    Object.entries(fuentes.activosCriticos || {}).forEach(([k, v]) => {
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
  } else if (universo === 'hallazgos_activos') {
    const halls = fuentes.hallazgos ? (Array.isArray(fuentes.hallazgos) ? fuentes.hallazgos : Object.values(fuentes.hallazgos)) : [];
    halls.forEach((h) => {
      if (!h || typeof h !== 'object') return;
      const st = String(h.estado || h.condicion || '').toUpperCase();
      if (st === 'RESUELTO' || st === 'CERRADO' || st === 'DESCARTADO') return;
      const mh = normalizarCodigoMh(h.equipo || h.mh);
      if (!mh) return;
      if (areaFiltro && normArea(h.area || '', mh) !== areaFiltro) return;
      set.add(mh);
    });
  }

  const codigos = Array.from(set).sort();
  const etiqueta = ETIQUETAS_UNIVERSO[universo] || universo;
  return { total: codigos.length, universo, etiqueta, textoKpi: `${codigos.length} ${etiqueta}`, codigos };
}
