// @ts-check
// ============================================================================
// ciclos-seguimientos-core.js — Núcleo puro de la Ventana Especial de
// Seguimientos en Control de Ciclos (ciclos.html).
// ----------------------------------------------------------------------------
// Unifica dos fuentes críticas para que no se pierda de vista ningún equipo:
//   1) Seguimientos de ciclo acotado (cycleDays ≠ 28D o con hallazgo activo).
//   2) Seguimientos emergentes post-intervención (mínimo 4 mediciones).
// Sin DOM ni Firebase: se prueba con node --test.
// ============================================================================

import {
  evaluarIntervencionesEquipo,
  formatearFechaCortaCL
} from './intervenciones-core.js?v=2026-12-30v3';

/** @typedef {'todos' | 'urgentes' | 'ciclo' | 'emergentes' | 'listos'} FiltroTipoSeguimiento */

/**
 * Determina si un equipo del consolidado de ciclos está en seguimiento activo
 * (ciclo distinto de 28 días, hallazgo vinculado o seguimiento del módulo).
 * @param {any} eq
 * @param {number} [cicloBase]
 * @returns {boolean}
 */
export function esEquipoEnSeguimientoCiclo(eq, cicloBase = 28) {
  if (!eq || typeof eq !== 'object') return false;
  const days = Number(eq.cycleDays);
  if (Number.isFinite(days) && days > 0 && days !== cicloBase) return true;
  if (Number(eq.findingCount) > 0) return true;
  if (eq.findingId) return true;
  if (eq.seguimientoModulo) return true; // seguimiento activo en el módulo Seguimientos (D3)
  return String(eq.status || '').toUpperCase() === 'SEGUIMIENTO';
}

/**
 * Prioridad de urgencia para ordenar equipos en seguimiento de ciclo.
 * 0 = vencido, 1 = próximo (≤7d), 2 = al día / sin medición, 3 = Stand By.
 * @param {any} eq
 * @returns {number}
 */
export function prioridadSeguimientoCiclo(eq) {
  if (!eq || eq.isStandBy) return 3;
  const st = String(eq.status || '').toUpperCase();
  if (st === 'VENCIDO') return 0;
  if (st === 'PROXIMO') return 1;
  return 2;
}

/**
 * Construye el modelo unificado para el Radar y la Ventana Especial de Seguimientos.
 * @param {{
 *   equiposCiclo?: any[],
 *   activosMap?: Record<string, any>,
 *   intervencionesPorMh?: Record<string, any>,
 *   fechasPorMh?: Record<string, { fechasVib?: string[], fechasAceite?: string[] }>,
 *   filtroTipo?: FiltroTipoSeguimiento | string,
 *   filtroArea?: string,
 *   busqueda?: string,
 *   cicloBase?: number
 * }} [params]
 */
export function construirPanelSeguimientos(params = {}) {
  const {
    equiposCiclo = [],
    activosMap = {},
    intervencionesPorMh = {},
    fechasPorMh = {},
    filtroTipo = 'todos',
    filtroArea = 'ALL',
    busqueda = '',
    cicloBase = 28
  } = params;

  const eqPorMh = new Map();
  (Array.isArray(equiposCiclo) ? equiposCiclo : []).forEach((eq) => {
    const mh = String((eq && (eq.equipo || eq.mh)) || '').trim().toUpperCase();
    if (mh) eqPorMh.set(mh, eq);
  });

  const resolverArea = (mh) => {
    const eq = eqPorMh.get(mh);
    if (eq && eq.area) return String(eq.area);
    const act = activosMap && activosMap[mh];
    if (act && act.area) return String(act.area);
    return '—';
  };

  const resolverDesc = (mh) => {
    const act = activosMap && activosMap[mh];
    return String((act && (act.descripcion || act.nombre)) || '').trim();
  };

  // 1) Seguimientos emergentes post-intervención (4 mediciones)
  /** @type {Array<Moncon.EvaluacionSeguimiento & { mh: string, area: string, descripcion: string }>} */
  const emergentesTodos = [];
  /** @type {Map<string, { activos: number, listos: number }>} */
  const emergentesPorMh = new Map();

  if (intervencionesPorMh && typeof intervencionesPorMh === 'object') {
    Object.entries(intervencionesPorMh).forEach(([mhRaw, mapMh]) => {
      const mh = String(mhRaw || '').trim().toUpperCase();
      if (!mh || !mapMh || typeof mapMh !== 'object') return;
      const ev = evaluarIntervencionesEquipo(mapMh, fechasPorMh[mh] || {});
      const relevantes = [...ev.emergentesActivos, ...ev.listosParaCerrar];
      if (!relevantes.length) return;
      emergentesPorMh.set(mh, {
        activos: ev.emergentesActivos.length,
        listos: ev.listosParaCerrar.length
      });
      const area = resolverArea(mh);
      const descripcion = resolverDesc(mh);
      relevantes.forEach((it) => {
        emergentesTodos.push({
          ...it,
          mh,
          area,
          descripcion
        });
      });
    });
  }

  emergentesTodos.sort((a, b) => {
    const pa = a.fase === 'EMERGENTE_ACTIVO' ? 0 : 1;
    const pb = b.fase === 'EMERGENTE_ACTIVO' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (a.progresoPct !== b.progresoPct) return a.progresoPct - b.progresoPct;
    const cmpFecha = (a.intervencion.fecha || '').localeCompare(b.intervencion.fecha || '');
    if (cmpFecha !== 0) return cmpFecha;
    return a.mh.localeCompare(b.mh, 'es', { numeric: true });
  });

  // 2) Seguimientos de ciclo acotado / hallazgo activo
  const cicloTodos = (Array.isArray(equiposCiclo) ? equiposCiclo : [])
    .filter((eq) => esEquipoEnSeguimientoCiclo(eq, cicloBase))
    .map((eq) => {
      const mh = String(eq.equipo || eq.mh || '').trim().toUpperCase();
      const cruce = emergentesPorMh.get(mh) || { activos: 0, listos: 0 };
      const rawRem = eq.daysRemaining;
      const daysRemaining = Number.isFinite(Number(rawRem)) ? Number(rawRem) : 9999;
      return {
        ...eq,
        mh,
        area: String(eq.area || resolverArea(mh) || '—'),
        descripcion: resolverDesc(mh),
        prioridad: prioridadSeguimientoCiclo(eq),
        daysRemainingNum: daysRemaining,
        emergentesActivos: cruce.activos,
        emergentesListos: cruce.listos
      };
    })
    .sort((a, b) => {
      if (a.prioridad !== b.prioridad) return a.prioridad - b.prioridad;
      if (a.daysRemainingNum !== b.daysRemainingNum) return a.daysRemainingNum - b.daysRemainingNum;
      return a.mh.localeCompare(b.mh, 'es', { numeric: true });
    });

  // 3) KPIs globales (sin filtros de vista)
  const mhsUnicos = new Set();
  let vencidosCiclo = 0;
  let proximosCiclo = 0;
  let alDiaCiclo = 0;
  let standByCiclo = 0;

  cicloTodos.forEach((eq) => {
    if (eq.isStandBy) {
      standByCiclo += 1;
      return;
    }
    mhsUnicos.add(eq.mh);
    if (eq.prioridad === 0) vencidosCiclo += 1;
    else if (eq.prioridad === 1) proximosCiclo += 1;
    else alDiaCiclo += 1;
  });

  const emergentesActivos = emergentesTodos.filter((x) => x.fase === 'EMERGENTE_ACTIVO').length;
  const emergentesListos = emergentesTodos.filter((x) => x.fase === 'LISTO_PARA_CERRAR').length;
  emergentesTodos.forEach((x) => mhsUnicos.add(x.mh));

  const kpis = {
    totalUnicos: mhsUnicos.size,
    totalCicloActivos: vencidosCiclo + proximosCiclo + alDiaCiclo,
    vencidosCiclo,
    proximosCiclo,
    alDiaCiclo,
    standByCiclo,
    emergentesActivos,
    emergentesListos,
    urgentesTotal: vencidosCiclo + emergentesActivos
  };

  // 4) Radar superior (top 8 más urgentes mezclando emergentes y vencidos)
  /** @type {Array<{ mh: string, origen: 'emergente' | 'listo' | 'ciclo', etiqueta: string, tono: 'critico' | 'alerta' | 'info' }>} */
  const radarUrgentes = [];
  const yaEnRadar = new Set();

  emergentesTodos.filter((x) => x.fase === 'EMERGENTE_ACTIVO').forEach((x) => {
    if (radarUrgentes.length >= 8 || yaEnRadar.has(x.mh)) return;
    yaEnRadar.add(x.mh);
    radarUrgentes.push({
      mh: x.mh,
      origen: 'emergente',
      etiqueta: `${x.mh} · ${x.contadas}/${x.meta} emerg.`,
      tono: 'alerta'
    });
  });

  cicloTodos.filter((x) => !x.isStandBy && x.prioridad === 0).forEach((x) => {
    if (radarUrgentes.length >= 8 || yaEnRadar.has(x.mh)) return;
    yaEnRadar.add(x.mh);
    const atraso = Number.isFinite(Number(x.daysRemaining)) ? `${Math.abs(Math.round(Number(x.daysRemaining)))}d venc.` : 'Vencido';
    radarUrgentes.push({
      mh: x.mh,
      origen: 'ciclo',
      etiqueta: `${x.mh} · ${atraso}`,
      tono: 'critico'
    });
  });

  emergentesTodos.filter((x) => x.fase === 'LISTO_PARA_CERRAR').forEach((x) => {
    if (radarUrgentes.length >= 8 || yaEnRadar.has(x.mh)) return;
    yaEnRadar.add(x.mh);
    radarUrgentes.push({
      mh: x.mh,
      origen: 'listo',
      etiqueta: `${x.mh} · ${x.contadas}/${x.meta} listo`,
      tono: 'info'
    });
  });

  // 5) Filtros de la ventana especial
  const areaNorm = String(filtroArea || 'ALL').trim().toUpperCase();
  const q = String(busqueda || '').trim().toLowerCase();

  const coincideArea = (area) => areaNorm === 'ALL' || String(area || '').trim().toUpperCase() === areaNorm;
  const coincideTexto = (campos) => !q || campos.some((c) => String(c || '').toLowerCase().includes(q));

  let emergentesVisibles = emergentesTodos.filter((x) => (
    coincideArea(x.area) &&
    coincideTexto([x.mh, x.area, x.descripcion, x.tipo.etiqueta, x.intervencion.componente, x.intervencion.otSap, x.intervencion.nota])
  ));

  let cicloVisibles = cicloTodos.filter((x) => (
    coincideArea(x.area) &&
    coincideTexto([x.mh, x.area, x.descripcion, x.note, x.lastActivity, x.findingId])
  ));

  if (filtroTipo === 'urgentes') {
    emergentesVisibles = emergentesVisibles.filter((x) => x.fase === 'EMERGENTE_ACTIVO');
    cicloVisibles = cicloVisibles.filter((x) => !x.isStandBy && (x.prioridad === 0 || x.prioridad === 1));
  } else if (filtroTipo === 'ciclo') {
    emergentesVisibles = [];
  } else if (filtroTipo === 'emergentes') {
    cicloVisibles = [];
  } else if (filtroTipo === 'listos') {
    emergentesVisibles = emergentesVisibles.filter((x) => x.fase === 'LISTO_PARA_CERRAR');
    cicloVisibles = [];
  }

  return {
    kpis,
    radarUrgentes,
    emergentesVisibles,
    cicloVisibles,
    emergentesTodos,
    cicloTodos
  };
}

/**
 * Formatea un reporte breve y claro de seguimientos para WhatsApp.
 * @param {ReturnType<typeof construirPanelSeguimientos>} panel
 * @param {string} [fechaCorte]
 * @returns {string}
 */
export function formatearWhatsappSeguimientos(panel, fechaCorte = '') {
  const k = panel.kpis;
  const fTxt = fechaCorte ? formatearFechaCortaCL(fechaCorte) : 'hoy';
  const lineas = [
    `*RESUMEN SEGUIMIENTOS MONCON — ${fTxt}*`,
    `• Equipos únicos bajo seguimiento: ${k.totalUnicos}`,
    `• Ciclo vencido: ${k.vencidosCiclo} | Próximos (≤7d): ${k.proximosCiclo}`,
    `• Emergentes 4 med.: ${k.emergentesActivos} activos | Listos para cerrar: ${k.emergentesListos}`
  ];

  const emergAct = panel.emergentesTodos.filter((x) => x.fase === 'EMERGENTE_ACTIVO').slice(0, 12);
  if (emergAct.length) {
    lineas.push('', '*Seguimientos emergentes activos:*');
    emergAct.forEach((x) => {
      lineas.push(`- ${x.mh} (${x.area}): ${x.tipo.etiquetaCorta} · ${x.contadas}/${x.meta} med.`);
    });
  }

  const cicloCrit = panel.cicloTodos.filter((x) => !x.isStandBy && (x.prioridad === 0 || x.prioridad === 1)).slice(0, 15);
  if (cicloCrit.length) {
    lineas.push('', '*Ciclos acotados vencidos / próximos:*');
    cicloCrit.forEach((x) => {
      const rem = Number(x.daysRemaining);
      const est = !Number.isFinite(rem)
        ? String(x.status || 'SIN MED.')
        : (rem < 0 ? `VENCIDO ${Math.abs(Math.round(rem))}d` : (rem === 0 ? 'HOY' : `en ${Math.round(rem)}d`));
      lineas.push(`- ${x.mh} (${x.area}): ciclo ${x.cycleDays || 28}D · ${est}${x.note ? ` · ${String(x.note).slice(0, 55)}` : ''}`);
    });
  }

  return lineas.join('\n');
}

/**
 * Arma filas unificadas para exportar la Ventana de Seguimientos a CSV.
 * @param {ReturnType<typeof construirPanelSeguimientos>} panel
 * @returns {{ headers: string[], rows: string[][] }}
 */
export function construirFilasCsvSeguimientos(panel) {
  const headers = [
    'Origen',
    'Equipo',
    'Área',
    'Estado',
    'Detalle / Tipo',
    'Ciclo o Avance',
    'Fecha referencia',
    'Nota / OT'
  ];
  /** @type {string[][]} */
  const rows = [];

  panel.emergentesVisibles.forEach((x) => {
    const it = x.intervencion;
    rows.push([
      'EMERGENTE 4 MED.',
      x.mh,
      x.area,
      x.fase === 'LISTO_PARA_CERRAR' ? 'LISTO PARA CERRAR' : 'EMERGENTE ACTIVO',
      `${x.tipo.etiqueta}${it.componente ? ` · ${it.componente}` : ''}`,
      `${x.contadas}/${x.meta} med.`,
      formatearFechaCortaCL(it.fecha),
      [it.otSap ? `OT ${it.otSap}` : '', it.nota || ''].filter(Boolean).join(' · ')
    ]);
  });

  panel.cicloVisibles.forEach((x) => {
    const rem = Number(x.daysRemaining);
    const est = x.isStandBy
      ? 'STAND BY / F/S'
      : (x.prioridad === 0 ? `VENCIDO (${Math.round(rem)}d)` : (x.prioridad === 1 ? `PRÓXIMO (${Math.round(rem)}d)` : (Number.isFinite(rem) ? `AL DÍA (+${Math.round(rem)}d)` : String(x.status || 'SIN MED.'))));
    rows.push([
      'CICLO SEGUIMIENTO',
      x.mh,
      x.area,
      est,
      x.findingId ? `Hallazgo ${x.findingId}` : (x.lastActivity || 'Ciclo acotado'),
      `${x.cycleDays || 28}D`,
      x.lastDate ? formatearFechaCortaCL(x.lastDate) : '—',
      String(x.note || '')
    ]);
  });

  return { headers, rows };
}
