// @ts-check
// ============================================================================
// js/fichas-fotos-core.js — Fotos de placa en la ficha técnica (funciones puras)
// ----------------------------------------------------------------------------
// Lo comparten la Ficha técnica (js/fichas-equipo.js, subida manual) y la PWA
// Terreno (js/terreno-sync.js, fotos «Placa Motor/Reductor/Caja Rodam.» que se
// copian a la ficha al sincronizar el reporte). Mismo formato en RTDB:
//   moncon_fichas_equipo_v1/fichas/{MH}/fotos/{id}  → metadatos (url, path, tipo…)
//   moncon_fichas_equipo_v1/archivos/{MH}/{id}/data → jpeg dataURL (sin Storage)
//   moncon_fichas_equipo_v1/indice/{MH}/nFotos      → conteo para la lista
// La parte con navegador (canvas, Storage, firebase) está en js/fichas-fotos.js.
// ============================================================================

export const NODO_FICHAS = 'moncon_fichas_equipo_v1';
export const MH_FICHA_RE = /^MH[0-9]{3,6}[A-Z]?$/;
/** Sobre este tamaño la foto guardada en la base se vuelve a comprimir más. */
export const LIMITE_RTDB_BYTES = 350 * 1024;
/** Compresión de las fotos de ficha: normal (Storage) y liviana (base de datos). */
export const COMPRESION = Object.freeze({
  normal: Object.freeze({ max: 1600, calidad: 0.82 }),
  rtdb: Object.freeze({ max: 1280, calidad: 0.7 })
});
/** Etiquetas que Terreno pone a las fotos de placa (js/terreno.js). */
export const ETIQUETAS_PLACA = Object.freeze(['Placa Motor', 'Placa Reductor', 'Placa Caja Rodam.']);

/** @param {unknown} mh */
export const mhFichaValido = (mh) => MH_FICHA_RE.test(String(mh || ''));

/**
 * Mismo privilegio que canWrite() de la ficha y que las reglas de RTDB del nodo.
 * @param {unknown} rol
 */
export function puedeEscribirFicha(rol) {
  const r = String(rol || '').toLowerCase();
  return r === 'administrador' || r === 'analista';
}

/** @param {{ tipo?: string, etiqueta?: string } | null | undefined} m */
export function esFotoPlaca(m) {
  return Boolean(m) && m.tipo === 'image' && ETIQUETAS_PLACA.includes(String(m.etiqueta || ''));
}

/**
 * Id estable de la foto en la ficha a partir del reporte y la posición de la foto:
 * si la sincronización se reintenta, cae en la misma llave y no se duplica.
 * @param {unknown} reporteId
 * @param {number} indice
 */
export function idFotoTerreno(reporteId, indice) {
  const base = String(reporteId || '').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 80);
  return `t${base}_${Math.max(0, Math.trunc(Number(indice) || 0))}`;
}

/**
 * Metadatos de una foto de placa (fichas/{MH}/fotos/{id}).
 * @param {{ url?: string, path?: string, kb?: number, subidoEn?: number, subidoPor?: string,
 *   etiqueta?: string, origen?: string, reporteId?: string }} p
 */
export function metaFoto(p) {
  const url = String(p.url || '');
  /** @type {Record<string, any>} */
  const meta = {
    url,
    path: url ? String(p.path || '') : '',
    tipo: 'placa',
    kb: Math.max(0, Math.round(Number(p.kb) || 0)),
    subidoEn: Number(p.subidoEn) || 0,
    subidoPor: String(p.subidoPor || '')
  };
  if (p.etiqueta) meta.etiqueta = String(p.etiqueta).slice(0, 40);
  if (p.origen) meta.origen = String(p.origen).slice(0, 20);
  if (p.reporteId) meta.reporteId = String(p.reporteId).slice(0, 120);
  return meta;
}

/** Cuántas fotos quedan en la ficha al sumar ids nuevos a los existentes (sin contar dos veces). */
export function contarFotos(existentes, nuevos = []) {
  return new Set([...Object.keys(existentes || {}), ...nuevos]).size;
}

/**
 * Las rutas de UNA escritura multi-ruta (atómica) para una foto.
 * @param {{ nodo?: string, mh: string, id: string, meta: Record<string, any>, data?: string, nFotos: number }} p
 */
export function cambiosFotoFicha({ nodo = NODO_FICHAS, mh, id, meta, data, nFotos }) {
  /** @type {Record<string, any>} */
  const cambios = {
    [`${nodo}/fichas/${mh}/fotos/${id}`]: meta,
    [`${nodo}/indice/${mh}/nFotos`]: nFotos
  };
  if (data) cambios[`${nodo}/archivos/${mh}/${id}`] = { data };
  return cambios;
}

/**
 * Qué hacer con las fotos de placa de un reporte de Terreno al sincronizarlo.
 * Las fotos se ordenan por su id local para que la posición (y el id) no dependa
 * del orden en que la base local las devuelva.
 * @param {{ reporteId: string, mh: string, media?: Array<Record<string, any>>, rol?: unknown }} p
 */
export function planPlacasTerreno({ reporteId, mh, media = [], rol }) {
  const ordenadas = [...(media || [])].filter(Boolean)
    .sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')));
  const fotos = ordenadas
    .map((m, indice) => ({ m, indice }))
    .filter(({ m }) => esFotoPlaca(m))
    .map(({ m, indice }) => ({ indice, id: idFotoTerreno(reporteId, indice), etiqueta: String(m.etiqueta), media: m }));
  if (!fotos.length) return { estado: 'sin_placas', mh, fotos: [] };
  const mhN = String(mh || '').trim().toUpperCase();
  if (!mhFichaValido(mhN)) return { estado: 'sin_mh', mh: mhN, fotos };
  if (!puedeEscribirFicha(rol)) return { estado: 'sin_permiso', mh: mhN, fotos };
  return { estado: 'guardar', mh: mhN, fotos };
}

/**
 * Copia las fotos de placa del plan a la ficha, una escritura atómica por foto.
 * La E/S llega inyectada (así se prueba sin Firebase):
 *   leerFotos(mh) → fotos ya en la ficha; preparar(foto) → { url, path, data, kb };
 *   escribir(cambios) → update multi-ruta.
 * Una foto que ya está (reintento) se salta; una que falla no detiene a las otras.
 * @param {{ plan: ReturnType<typeof planPlacasTerreno>, reporteId: string, nodo?: string,
 *   subidoPor?: string, ahora?: () => number,
 *   leerFotos: (mh: string) => Promise<Record<string, any> | null>,
 *   preparar: (foto: { id: string, etiqueta: string, media: Record<string, any> }) => Promise<{ url?: string, path?: string, data?: string, kb?: number }>,
 *   escribir: (cambios: Record<string, any>) => Promise<unknown> }} p
 */
export async function copiarPlacasAFicha({ plan, reporteId, nodo = NODO_FICHAS, subidoPor = '', ahora = Date.now, leerFotos, preparar, escribir }) {
  const res = { estado: plan.estado, mh: plan.mh, total: plan.fotos.length, guardadas: 0, yaEstaban: 0, fallidas: 0, errores: /** @type {string[]} */ ([]) };
  if (plan.estado !== 'guardar') return res;
  const existentes = { ...((await leerFotos(plan.mh)) || {}) };
  for (const foto of plan.fotos) {
    if (existentes[foto.id]) { res.yaEstaban += 1; continue; }
    try {
      const r = await preparar(foto);
      const meta = metaFoto({
        url: r.url, path: r.path, kb: r.kb, subidoEn: ahora(), subidoPor,
        etiqueta: foto.etiqueta, origen: 'terreno', reporteId
      });
      await escribir(cambiosFotoFicha({ nodo, mh: plan.mh, id: foto.id, meta, data: r.data, nFotos: contarFotos(existentes, [foto.id]) }));
      existentes[foto.id] = meta;
      res.guardadas += 1;
    } catch (err) {
      res.fallidas += 1;
      res.errores.push(`${foto.etiqueta}: ${(err && /** @type {any} */ (err).message) || String(err)}`);
    }
  }
  return res;
}

/**
 * Aviso corto para el técnico tras la sincronización (null = nada que decir).
 * @param {{ estado: string, mh?: string, total?: number, guardadas?: number, yaEstaban?: number, fallidas?: number }} r
 * @returns {{ nivel: 'success' | 'info' | 'warning', mensaje: string } | null}
 */
export function avisoPlacasTerreno(r) {
  if (!r || r.estado === 'sin_placas') return null;
  const n = Number(r.total) || 0;
  const fotoTxt = n === 1 ? 'La foto de placa quedó' : 'Las fotos de placa quedaron';
  if (r.estado === 'sin_permiso') {
    return { nivel: 'info', mensaje: `${fotoTxt} en el reporte. No se agregó a la ficha técnica: solo administrador o analista pueden editar fichas.` };
  }
  if (r.estado === 'sin_mh') {
    return { nivel: 'warning', mensaje: `${fotoTxt} en el reporte. No se agregó a la ficha técnica porque el reporte no tiene un código MH válido.` };
  }
  if (r.fallidas) {
    return { nivel: 'warning', mensaje: `El reporte se envió, pero ${r.fallidas === 1 ? 'una foto de placa no se pudo' : `${r.fallidas} fotos de placa no se pudieron`} agregar a la ficha técnica de ${r.mh}. Quedan en el reporte.` };
  }
  if (r.guardadas) {
    return { nivel: 'success', mensaje: `${r.guardadas === 1 ? 'Foto de placa agregada' : `${r.guardadas} fotos de placa agregadas`} a la ficha técnica de ${r.mh}.` };
  }
  return null;
}

/**
 * Cómo mostrar en la ficha de dónde viene una foto (null = subida en la ficha).
 * @param {Record<string, any> | null | undefined} meta
 */
export function origenFotoFicha(meta) {
  if (!meta || meta.origen !== 'terreno') return null;
  const reporteId = String(meta.reporteId || '');
  return {
    texto: meta.etiqueta ? `Terreno · ${meta.etiqueta}` : 'Desde Terreno',
    enlace: reporteId ? `./hallazgos.html?id=${encodeURIComponent(reporteId)}` : ''
  };
}
