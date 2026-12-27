// @ts-check
// ============================================================================
// paleta-comandos-core.js — Sugerencias del buscador rápido (módulo PURO)
// ----------------------------------------------------------------------------
// Idea de cmdk / kbar (MIT): una sola caja para saltar a un módulo o a un
// equipo. Sin DOM ni Firebase, para poder probarlo con node --test.
// ============================================================================

/**
 * Minúsculas, sin tildes y sin espacios a los lados.
 * @param {unknown} s
 * @returns {string}
 */
export function normalizarTexto(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** 'mh-2704' | '2704' | 'MH27204' → 'MH2704' / 'MH27204'; si no parece equipo, ''. */
export function codigoEquipoDesdeTexto(texto) {
  const t = String(texto || '').toUpperCase().replace(/[\s-]/g, '');
  const m = t.match(/^(?:MH)?(\d{3,6})$/);
  return m ? `MH${m[1]}` : '';
}

/**
 * @param {string} texto lo que escribe el usuario
 * @param {Array<{id:string,href:string,etiqueta:string,icono?:string}>} modulos
 * @param {string[]} recientes códigos MH usados antes
 * @returns {Array<{tipo:'equipo'|'modulo', etiqueta:string, detalle:string, href:string, icono:string}>}
 */
export function sugerenciasPaleta(texto, modulos = [], recientes = []) {
  const q = normalizarTexto(texto);
  /** @type {Array<{tipo:'equipo'|'modulo', etiqueta:string, detalle:string, href:string, icono:string}>} */
  const out = [];
  const mh = codigoEquipoDesdeTexto(texto);
  const equipos = mh ? [mh] : (!q ? recientes.slice(0, 4) : recientes.filter((r) => normalizarTexto(r).includes(q)).slice(0, 4));
  for (const e of equipos) {
    const p = encodeURIComponent(e);
    out.push({ tipo: 'equipo', etiqueta: e, detalle: 'Centro 360°', href: `./centro-operaciones.html?mh=${p}`, icono: 'fa-satellite-dish' });
    out.push({ tipo: 'equipo', etiqueta: e, detalle: 'Ciclos', href: `./ciclos.html?mh=${p}`, icono: 'fa-rotate' });
  }
  const mods = (modulos || []).filter((m) => m && m.href && (!q || normalizarTexto(`${m.etiqueta} ${m.id}`).includes(q)));
  for (const m of mods) out.push({ tipo: 'modulo', etiqueta: m.etiqueta, detalle: 'Módulo', href: m.href, icono: m.icono || 'fa-arrow-right' });
  return out.slice(0, 12);
}
