// ============================================================================
// buscador-equipos.js — Índice de búsqueda de equipos MH (módulo PURO)
// ----------------------------------------------------------------------------
// Lo usa el buscador "Hoja de Vida 360°" del portal (js/portal-moncon-pro.js)
// y tests/. Sin Firebase ni DOM. Usa MiniSearch (MIT) desde js/vendor/ para
// que funcione igual en el sitio estático (sin bundler) y en Vite.
//
// Causa raíz del buscador mudo: tras la optimización de ancho de banda el
// portal solo escucha equipos_resumen_v1, pero el buscador seguía filtrando
// activos_criticos / ciclos / hallazgos en memoria, que ya nunca se cargan.
// Además comparaba el texto tal cual, así que "2712" o "MH-2712" no calzaban.
// ============================================================================

import MiniSearch from './vendor/minisearch.js?v=7.2.0';
import { normalizarCodigoEquipo } from './dynamox-core.js?v=2027-01-01v1';

export const RUTA_CENTRO_360 = './centro-operaciones.html';

/** URL del Centro 360° para un equipo (acepta MH2712, MH-2712 o 2712). */
export function urlCentro360(mhRaw) {
  const mh = normalizarCodigoEquipo(mhRaw);
  return mh ? `${RUTA_CENTRO_360}?mh=${encodeURIComponent(mh)}` : '';
}

/**
 * Normaliza lo que escribe el usuario:
 *   'mh-2712' → { mh: 'MH2712', numero: '2712', texto: 'MH2712' }
 *   '27'      → { mh: '',       numero: '27',   texto: '27' }
 *   'chancado'→ { mh: '',       numero: '',     texto: 'CHANCADO' }
 */
export function normalizarConsultaEquipo(raw) {
  const limpio = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  const mh = normalizarCodigoEquipo(limpio);
  const sinPrefijo = limpio.replace(/^MH[\s\-_.]*/, '');
  const numero = /^\d+[A-Z]?$/.test(sinPrefijo) ? sinPrefijo : '';
  const texto = mh || (numero && limpio.startsWith('MH') ? `MH${numero}` : limpio.replace(/\s+/g, ' '));
  return { mh, numero, texto };
}

function documentoEquipo(mh, datos = {}) {
  return {
    id: mh,
    mh,
    numero: mh.slice(2),
    area: String(datos.area || datos.areaReal || '').trim().toUpperCase(),
    descripcion: String(datos.descripcion || datos.nombre || datos.tipo || datos.nombreEquipo || '').trim()
  };
}

/**
 * Construye el índice desde las fuentes livianas que el portal ya tiene:
 *   - equiposResumen: equipos_resumen_v1 ({ mh: { mh, area?, ... } })
 *   - catalogo: CONFIG_PLANTA.areaPorEquipo ({ MH2712: 'AREA 52' })
 *   - activos (opcional): activos_criticos si estuviera cargado
 */
export function construirIndiceEquipos({ equiposResumen = {}, catalogo = {}, activos = {} } = {}) {
  const docs = new Map();
  const agregar = (clave, datos) => {
    const mh = normalizarCodigoEquipo((datos && datos.mh) || clave);
    if (!mh) return;
    const prev = docs.get(mh) || documentoEquipo(mh);
    const nuevo = documentoEquipo(mh, datos || {});
    docs.set(mh, {
      ...prev,
      area: prev.area || nuevo.area,
      descripcion: prev.descripcion || nuevo.descripcion
    });
  };
  Object.entries(activos || {}).forEach(([k, v]) => agregar(k, v && typeof v === 'object' ? v : {}));
  Object.entries(equiposResumen || {}).forEach(([k, v]) => agregar(k, v && typeof v === 'object' ? v : {}));
  Object.entries(catalogo || {}).forEach(([k, area]) => agregar(k, { area }));

  const ms = new MiniSearch({
    fields: ['mh', 'numero', 'area', 'descripcion'],
    storeFields: ['mh', 'area', 'descripcion'],
    searchOptions: { boost: { mh: 3, numero: 3 }, prefix: true, fuzzy: 0 }
  });
  ms.addAll(Array.from(docs.values()));
  return ms;
}

/**
 * Busca equipos. Orden: coincidencia exacta del código normalizado, luego
 * códigos que empiezan por lo escrito (MH o número), luego el resto de
 * MiniSearch (área / descripción). Si lo escrito es un MH válido que no está
 * en el índice, igual se ofrece (al final) para abrir su Centro 360°.
 */
export function buscarEquipos(indice, consulta, limite = 10) {
  const q = normalizarConsultaEquipo(consulta);
  if (!q.texto || (q.texto.length < 2 && !q.mh)) return [];
  const out = new Map();
  const push = (r, enIndice = true) => {
    if (!r || !r.mh || out.has(r.mh)) return;
    out.set(r.mh, { mh: r.mh, area: r.area || '', descripcion: r.descripcion || '', enIndice });
  };

  if (indice && typeof indice.search === 'function') {
    if (q.mh) {
      const exacto = indice.search(q.mh, { fields: ['mh'], prefix: false }).find((r) => r.mh === q.mh);
      push(exacto);
    }
    if (q.numero) {
      // Prefijo por número ("27" → MH27xx) y por código completo ("MH27")
      indice.search(q.numero, { fields: ['numero'], prefix: true })
        .filter((r) => String(r.mh).slice(2).startsWith(q.numero))
        .sort((a, b) => a.mh.localeCompare(b.mh, 'es', { numeric: true }))
        .forEach((r) => push(r));
    }
    indice.search(q.texto, { prefix: true }).forEach((r) => push(r));
  }
  // Un MH válido escrito completo que aún no está en el índice igual se ofrece
  // (al final, para no tapar equipos conocidos que empiezan igual).
  const lista = Array.from(out.values()).slice(0, q.mh && !out.has(q.mh) ? limite - 1 : limite);
  if (q.mh && !out.has(q.mh)) lista.push({ mh: q.mh, area: '', descripcion: '', enIndice: false });
  return lista;
}
