// ============================================================================
// enlaces-equipo.js — Monta en la página el menú «Ir a…» y el aviso
// «Filtrado por MHxxxx» (el marcado y las URLs vienen de enlaces-equipo-core.js).
// ----------------------------------------------------------------------------
// - montarIrA(host, mh, op): pinta el menú en un contenedor que crea junto a
//   `host` (antes o después) con id fijo, o lo vacía si no hay MH.
// - montarFiltroMh(host, mh, alQuitar, op): aviso con «Quitar filtro»; al
//   quitarlo limpia ?mh= (y ?om=) de la URL con history.replaceState, sin tocar
//   ?id= ni los otros parámetros, y llama a alQuitar().
// Sin Firebase: no lee ni escribe en la base.
// ============================================================================

import { htmlIrA, htmlChipFiltroMh, urlSinFiltroMh } from './enlaces-equipo-core.js?v=2027-01-01v1';

/**
 * Contenedor propio (id fijo) junto a `host`.
 * @param {Element|null} host
 * @param {string} id
 * @param {'antes'|'despues'|'dentro'} donde
 * @param {string} clase
 */
function contenedor(host, id, donde, clase) {
  let el = document.getElementById(id);
  if (el) return el;
  if (!host) return null;
  el = document.createElement('div');
  el.id = id;
  el.className = clase;
  if (donde === 'dentro') host.appendChild(el);
  else host.insertAdjacentElement(donde === 'antes' ? 'beforebegin' : 'afterend', el);
  return el;
}

/**
 * Menú «Ir a…» del equipo.
 * @param {Element|null} host
 * @param {string} mh
 * @param {{ id?: string, donde?: 'antes'|'despues'|'dentro', actual?: string, excluir?: string[], salud?: number|null, clase?: string }} [op]
 */
export function montarIrA(host, mh, op = {}) {
  const el = contenedor(host, op.id || 'irAEquipo', op.donde || 'despues', op.clase || 'no-print mt-2');
  if (!el) return null;
  const html = mh ? htmlIrA(mh, op) : '';
  el.innerHTML = html;
  el.classList.toggle('hidden', !html);
  return el;
}

/** Quita ?mh= (y ?om=) de la barra de direcciones sin recargar. */
export function limpiarMhDeLaUrl() {
  try {
    const nueva = urlSinFiltroMh(location.pathname + location.search + location.hash);
    history.replaceState(history.state, '', nueva);
  } catch { /* sin history */ }
}

/**
 * Aviso «Filtrado por MHxxxx» con «Quitar filtro».
 * @param {Element|null} host
 * @param {string} mh
 * @param {() => void} alQuitar
 * @param {{ id?: string, donde?: 'antes'|'despues'|'dentro', detalle?: string, clase?: string }} [op]
 */
export function montarFiltroMh(host, mh, alQuitar, op = {}) {
  const el = contenedor(host, op.id || 'filtroMhEquipo', op.donde || 'antes', op.clase || 'no-print flex flex-wrap items-start gap-2');
  if (!el) return null;
  const html = mh ? htmlChipFiltroMh(mh, { detalle: op.detalle || '' }) : '';
  el.innerHTML = html;
  el.classList.toggle('hidden', !html);
  const btn = el.querySelector('[data-quitar-filtro-mh]');
  if (btn) {
    btn.addEventListener('click', () => {
      limpiarMhDeLaUrl();
      el.innerHTML = '';
      el.classList.add('hidden');
      try { alQuitar(); } catch (e) { console.warn('Quitar filtro MH:', e); }
    }, { once: true });
  }
  return el;
}
