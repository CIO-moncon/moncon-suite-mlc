// @ts-check
// ============================================================================
// intervenciones-core.js — Núcleo puro de intervenciones permanentes y
// seguimiento emergente post-intervención (mínimo 4 mediciones por defecto).
// ----------------------------------------------------------------------------
// Sin DOM ni Firebase: se reutiliza en mediciones-tag.html,
// analisis-aceite.html, centro-operaciones.html y pruebas unitarias.
// ============================================================================

/** @typedef {'vibraciones' | 'aceite' | 'ambas'} TecnicaSeguimiento */
/** @typedef {'EN_SEGUIMIENTO' | 'VALIDADO' | 'SIN_SEGUIMIENTO'} EstadoSeguimiento */
/** @typedef {'EMERGENTE_ACTIVO' | 'LISTO_PARA_CERRAR' | 'VALIDADO' | 'SIN_SEGUIMIENTO'} FaseSeguimiento */

/**
 * Catálogo inmutable de tipos de intervención técnica.
 * @type {ReadonlyArray<Readonly<{
 *   id: string,
 *   etiqueta: string,
 *   etiquetaCorta: string,
 *   icono: string,
 *   tono: 'amber' | 'blue' | 'rose' | 'sky' | 'violet' | 'slate',
 *   seguimientoDefault: boolean,
 *   metaDefault: number,
 *   tecnicaDefault: TecnicaSeguimiento
 * }>>}
 */
export const TIPOS_INTERVENCION = Object.freeze([
  Object.freeze({
    id: 'cambio_rodamiento',
    etiqueta: 'Cambio de rodamiento',
    etiquetaCorta: 'Rodamiento',
    icono: 'fa-circle-nodes',
    tono: 'amber',
    seguimientoDefault: true,
    metaDefault: 4,
    tecnicaDefault: 'vibraciones'
  }),
  Object.freeze({
    id: 'preventiva_rodamiento',
    etiqueta: 'Preventiva a rodamiento / lubricación',
    etiquetaCorta: 'Prev. rodamiento',
    icono: 'fa-screwdriver-wrench',
    tono: 'blue',
    seguimientoDefault: true,
    metaDefault: 4,
    tecnicaDefault: 'vibraciones'
  }),
  Object.freeze({
    id: 'cambio_aceite',
    etiqueta: 'Cambio de aceite',
    etiquetaCorta: 'Cambio aceite',
    icono: 'fa-oil-can',
    tono: 'amber',
    seguimientoDefault: true,
    metaDefault: 4,
    tecnicaDefault: 'aceite'
  }),
  Object.freeze({
    id: 'cambio_componente',
    etiqueta: 'Cambio de componente / reductor / motor',
    etiquetaCorta: 'Componente',
    icono: 'fa-gears',
    tono: 'rose',
    seguimientoDefault: true,
    metaDefault: 4,
    tecnicaDefault: 'ambas'
  }),
  Object.freeze({
    id: 'filtracion',
    etiqueta: 'Filtración / diálisis de aceite',
    etiquetaCorta: 'Filtración',
    icono: 'fa-filter',
    tono: 'sky',
    seguimientoDefault: true,
    metaDefault: 2,
    tecnicaDefault: 'aceite'
  }),
  Object.freeze({
    id: 'alineamiento_balanceo',
    etiqueta: 'Alineamiento / balanceo / ajuste',
    etiquetaCorta: 'Alineam./Bal.',
    icono: 'fa-compass-drafting',
    tono: 'violet',
    seguimientoDefault: true,
    metaDefault: 4,
    tecnicaDefault: 'vibraciones'
  }),
  Object.freeze({
    id: 'otra_intervencion',
    etiqueta: 'Otra intervención técnica',
    etiquetaCorta: 'Intervención',
    icono: 'fa-wrench',
    tono: 'slate',
    seguimientoDefault: false,
    metaDefault: 4,
    tecnicaDefault: 'ambas'
  })
]);

/** @type {Record<string, (typeof TIPOS_INTERVENCION)[number]>} */
export const MAPA_TIPOS_INTERVENCION = Object.freeze(
  TIPOS_INTERVENCION.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, /** @type {Record<string, (typeof TIPOS_INTERVENCION)[number]>} */ ({}))
);

const TIPO_FALLBACK = MAPA_TIPOS_INTERVENCION.otra_intervencion;
const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}/;
const TECNICAS_VALIDAS = new Set(['vibraciones', 'aceite', 'ambas']);

/**
 * Obtiene la definición de un tipo de intervención.
 * @param {string} tipo
 */
export function obtenerTipoIntervencion(tipo) {
  const key = String(tipo || '').trim();
  if (key === 'cambio_reductor') return MAPA_TIPOS_INTERVENCION.cambio_componente;
  return MAPA_TIPOS_INTERVENCION[key] || TIPO_FALLBACK;
}

/**
 * Ruta base en RTDB para intervenciones permanentes (vive bajo
 * moncon_fichas_equipo_v1 para operar de inmediato con las reglas publicadas).
 * @param {Record<string, string>} [colecciones]
 * @returns {string}
 */
export function rutaIntervencionesBase(colecciones) {
  const raiz = (colecciones && colecciones.fichasEquipo) || 'moncon_fichas_equipo_v1';
  return `${raiz}/intervenciones`;
}

/**
 * Normaliza una fecha a formato YYYY-MM-DD si es válida.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizarFechaIntervencion(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (FECHA_ISO_RE.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

/**
 * Formatea YYYY-MM-DD a dd-mm-aaaa para lectura en pantalla.
 * @param {string} fechaIso
 * @returns {string}
 */
export function formatearFechaCortaCL(fechaIso) {
  const f = normalizarFechaIntervencion(fechaIso);
  if (!f) return '—';
  const [y, m, d] = f.split('-');
  return `${d}-${m}-${y}`;
}

/**
 * Normaliza un registro de intervención proveniente de RTDB o formulario.
 * @param {any} raw
 * @param {string} [idFallback]
 * @returns {Moncon.IntervencionEquipo}
 */
export function normalizarIntervencion(raw, idFallback = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const idRaw = String(src.id || idFallback || '').trim();
  const id = idRaw.replace(/[.#$[\]/]/g, '-');
  const mh = String(src.mh || '').trim().toUpperCase();
  const fecha = normalizarFechaIntervencion(src.fecha);
  const tipoId = String(src.tipo || 'otra_intervencion').trim();
  const tipoMeta = obtenerTipoIntervencion(tipoId);
  const segRaw = src.seguimiento && typeof src.seguimiento === 'object' ? src.seguimiento : {};

  const activo = segRaw.activo !== undefined ? Boolean(segRaw.activo) : tipoMeta.seguimientoDefault;
  const metaNum = Number(segRaw.meta);
  const meta = Number.isFinite(metaNum) ? Math.min(20, Math.max(1, Math.round(metaNum))) : tipoMeta.metaDefault;
  const tecRaw = String(segRaw.tecnica || tipoMeta.tecnicaDefault || 'ambas').trim().toLowerCase();
  /** @type {TecnicaSeguimiento} */
  const tecnica = TECNICAS_VALIDAS.has(tecRaw) ? /** @type {TecnicaSeguimiento} */ (tecRaw) : tipoMeta.tecnicaDefault;

  /** @type {EstadoSeguimiento} */
  let estado = 'SIN_SEGUIMIENTO';
  if (activo) {
    estado = String(segRaw.estado || '').toUpperCase() === 'VALIDADO' ? 'VALIDADO' : 'EN_SEGUIMIENTO';
  }

  const manualRaw = Array.isArray(segRaw.medicionesManuales)
    ? segRaw.medicionesManuales
    : (segRaw.medicionesManuales && typeof segRaw.medicionesManuales === 'object'
      ? Object.values(segRaw.medicionesManuales)
      : []);
  const manualSet = new Set();
  manualRaw.forEach((f) => {
    const nf = normalizarFechaIntervencion(f);
    if (nf) manualSet.add(nf);
  });

  return {
    id,
    mh,
    fecha,
    tipo: tipoMeta.id,
    componente: String(src.componente || '').trim(),
    otSap: String(src.otSap || '').trim(),
    nota: String(src.nota || '').trim(),
    autor: String(src.autor || '').trim(),
    creadoEn: String(src.creadoEn || '').trim(),
    seguimiento: {
      activo,
      meta,
      tecnica,
      estado,
      medicionesManuales: Array.from(manualSet).sort(),
      cerradoEn: String(segRaw.cerradoEn || '').trim(),
      cerradoPor: String(segRaw.cerradoPor || '').trim(),
      notaCierre: String(segRaw.notaCierre || '').trim()
    }
  };
}

/**
 * Extrae fechas únicas (YYYY-MM-DD) de registros de vibraciones TAG.
 * @param {any} vibMapOLista
 * @returns {string[]}
 */
export function extraerFechasMedicionesVib(vibMapOLista) {
  const fechas = new Set();
  const items = Array.isArray(vibMapOLista)
    ? vibMapOLista
    : (vibMapOLista && typeof vibMapOLista === 'object' ? Object.values(vibMapOLista) : []);
  items.forEach((rec) => {
    if (!rec || typeof rec !== 'object') return;
    const f = normalizarFechaIntervencion(rec.fecha);
    if (f) fechas.add(f);
  });
  return Array.from(fechas).sort();
}

/**
 * Extrae fechas únicas (YYYY-MM-DD) de muestras de análisis de aceite por equipo.
 * @param {any} oilMapEquipo
 * @returns {string[]}
 */
export function extraerFechasMedicionesAceite(oilMapEquipo) {
  const fechas = new Set();
  if (!oilMapEquipo || typeof oilMapEquipo !== 'object') return [];
  const comps = Array.isArray(oilMapEquipo) ? oilMapEquipo : Object.values(oilMapEquipo);
  comps.forEach((comp) => {
    if (!comp || !Array.isArray(comp.samples)) return;
    comp.samples.forEach((sample) => {
      if (!sample || typeof sample !== 'object') return;
      const f = normalizarFechaIntervencion(sample.fecha);
      if (f) fechas.add(f);
    });
  });
  return Array.from(fechas).sort();
}

/**
 * Evalúa el avance del seguimiento emergente (p. ej. 4 mediciones) de una intervención.
 * Cuenta fechas únicas estrictamente posteriores a la fecha de intervención más
 * mediciones manuales >= fecha de intervención.
 * @param {any} intervencionRaw
 * @param {{ fechasVib?: string[], fechasAceite?: string[] }} [fechas]
 * @returns {Moncon.EvaluacionSeguimiento}
 */
export function evaluarSeguimientoIntervencion(intervencionRaw, fechas = {}) {
  const intervencion = normalizarIntervencion(intervencionRaw, intervencionRaw && intervencionRaw.id);
  const tipo = obtenerTipoIntervencion(intervencion.tipo);
  const seg = intervencion.seguimiento;
  const fBase = intervencion.fecha;

  const fechasVib = Array.isArray(fechas.fechasVib) ? fechas.fechasVib : [];
  const fechasAceite = Array.isArray(fechas.fechasAceite) ? fechas.fechasAceite : [];
  const pool = seg.tecnica === 'vibraciones'
    ? fechasVib
    : (seg.tecnica === 'aceite' ? fechasAceite : [...fechasVib, ...fechasAceite]);

  const unicas = new Set();
  pool.forEach((raw) => {
    const f = normalizarFechaIntervencion(raw);
    if (f && (!fBase || f > fBase)) unicas.add(f);
  });
  (seg.medicionesManuales || []).forEach((raw) => {
    const f = normalizarFechaIntervencion(raw);
    if (f && (!fBase || f >= fBase)) unicas.add(f);
  });

  const fechasContadas = Array.from(unicas).sort();
  const contadas = fechasContadas.length;
  const meta = seg.meta;
  const faltantes = Math.max(0, meta - contadas);
  const progresoPct = meta > 0 ? Math.min(100, Math.round((contadas / meta) * 100)) : 100;

  /** @type {FaseSeguimiento} */
  let fase = 'SIN_SEGUIMIENTO';
  let requiereEmergente = false;
  let listoParaCerrar = false;
  let cerrado = false;
  let resumenCorto = 'Solo registro';
  let mensajeEmergente = 'Registrado en el historial permanente sin seguimiento emergente.';

  if (seg.activo) {
    if (seg.estado === 'VALIDADO') {
      fase = 'VALIDADO';
      cerrado = true;
      resumenCorto = `Falla corregida · ${contadas}/${meta}`;
      mensajeEmergente = `Validado y archivado permanentemente (${contadas}/${meta} mediciones post-intervención).`;
    } else if (contadas >= meta) {
      fase = 'LISTO_PARA_CERRAR';
      listoParaCerrar = true;
      resumenCorto = `Listo para cerrar (${contadas}/${meta})`;
      mensajeEmergente = `Meta cumplida (${contadas}/${meta} mediciones). Confirma que la falla quedó resuelta para archivarlo en el historial permanente.`;
    } else {
      fase = 'EMERGENTE_ACTIVO';
      requiereEmergente = true;
      resumenCorto = `Emergente ${contadas}/${meta}`;
      const sufFecha = fBase ? ` del ${formatearFechaCortaCL(fBase)}` : '';
      mensajeEmergente = `Debes realizar seguimiento como EMERGENTE (${contadas}/${meta}): faltan ${faltantes} medición(es) tras ${tipo.etiqueta}${sufFecha}.`;
    }
  }

  return {
    intervencion,
    tipo,
    fase,
    contadas,
    meta,
    faltantes,
    progresoPct,
    fechasContadas,
    requiereEmergente,
    listoParaCerrar,
    cerrado,
    resumenCorto,
    mensajeEmergente
  };
}

/**
 * Evalúa y ordena todas las intervenciones de un equipo.
 * @param {any} listaOMapa
 * @param {{ fechasVib?: string[], fechasAceite?: string[] }} [fechas]
 */
export function evaluarIntervencionesEquipo(listaOMapa, fechas = {}) {
  const pares = Array.isArray(listaOMapa)
    ? listaOMapa.map((v, i) => [v && v.id ? String(v.id) : String(i), v])
    : (listaOMapa && typeof listaOMapa === 'object' ? Object.entries(listaOMapa) : []);

  /** @type {Moncon.EvaluacionSeguimiento[]} */
  const items = pares
    .filter(([, val]) => val && typeof val === 'object')
    .map(([k, val]) => evaluarSeguimientoIntervencion(normalizarIntervencion(val, k), fechas))
    .sort((a, b) => {
      const cmpFecha = (b.intervencion.fecha || '').localeCompare(a.intervencion.fecha || '');
      if (cmpFecha !== 0) return cmpFecha;
      return (b.intervencion.creadoEn || '').localeCompare(a.intervencion.creadoEn || '');
    });

  const emergentesActivos = items.filter((x) => x.fase === 'EMERGENTE_ACTIVO');
  const listosParaCerrar = items.filter((x) => x.fase === 'LISTO_PARA_CERRAR');
  const validados = items.filter((x) => x.fase === 'VALIDADO');

  return {
    items,
    emergentesActivos,
    listosParaCerrar,
    validados,
    requiereEmergente: emergentesActivos.length > 0
  };
}

/**
 * Resume el estado de seguimientos emergentes en toda la planta.
 * @param {Record<string, any>} intervencionesPorMh
 * @param {Record<string, { fechasVib?: string[], fechasAceite?: string[] }>} [fechasPorMh]
 */
export function resumenSeguimientosPlanta(intervencionesPorMh, fechasPorMh = {}) {
  let totalIntervenciones = 0;
  let totalEmergentesActivos = 0;
  let totalListosParaCerrar = 0;
  let totalValidados = 0;
  /** @type {Array<{
   *   mh: string,
   *   activos: number,
   *   listos: number,
   *   prioridad: number,
   *   mejorItem: Moncon.EvaluacionSeguimiento
   * }>} */
  const equiposPendientes = [];

  if (intervencionesPorMh && typeof intervencionesPorMh === 'object') {
    Object.entries(intervencionesPorMh).forEach(([mhRaw, mapMh]) => {
      const mh = String(mhRaw || '').trim().toUpperCase();
      if (!mh || !mapMh || typeof mapMh !== 'object') return;
      const ev = evaluarIntervencionesEquipo(mapMh, fechasPorMh[mh] || {});
      totalIntervenciones += ev.items.length;
      totalEmergentesActivos += ev.emergentesActivos.length;
      totalListosParaCerrar += ev.listosParaCerrar.length;
      totalValidados += ev.validados.length;

      if (ev.emergentesActivos.length > 0 || ev.listosParaCerrar.length > 0) {
        const mejorItem = ev.emergentesActivos[0] || ev.listosParaCerrar[0];
        equiposPendientes.push({
          mh,
          activos: ev.emergentesActivos.length,
          listos: ev.listosParaCerrar.length,
          prioridad: ev.emergentesActivos.length > 0 ? 2 : 1,
          mejorItem
        });
      }
    });
  }

  equiposPendientes.sort((a, b) => {
    if (b.prioridad !== a.prioridad) return b.prioridad - a.prioridad;
    if (b.activos !== a.activos) return b.activos - a.activos;
    return a.mh.localeCompare(b.mh, 'es', { numeric: true });
  });

  return {
    totalIntervenciones,
    totalEmergentesActivos,
    totalListosParaCerrar,
    totalValidados,
    equiposPendientes
  };
}
