// ============================================================================
// filas-por-tandas.js — Pinta tablas largas por tandas, sin congelar la página
// ----------------------------------------------------------------------------
// Muestra de inmediato las primeras filas y agrega el resto en tandas cuando el
// navegador está libre (requestIdleCallback). Si la tabla se vuelve a pintar
// (otro filtro, otra búsqueda), las tandas pendientes de la pintura anterior
// se cancelan. Idea tomada de la virtualización de TanStack Virtual (MIT),
// pero sin bundler y sin cambiar cómo se arma cada fila.
// ============================================================================

const pinturaActual = new WeakMap();

const enReposo = (fn) => (typeof requestIdleCallback === 'function'
  ? requestIdleCallback(fn, { timeout: 200 })
  : setTimeout(fn, 16));

/**
 * @param {HTMLElement} tbody
 * @param {Array} items
 * @param {(item:any, i:number) => string} filaHtml
 * @param {{ primera?: number, tanda?: number, alTerminar?: Function }} [op]
 */
export function pintarFilasPorTandas(tbody, items, filaHtml, op = {}) {
  if (!tbody) return;
  const primera = op.primera || 120;
  const tanda = op.tanda || 250;
  const token = {};
  pinturaActual.set(tbody, token);
  const lista = Array.isArray(items) ? items : [];
  tbody.innerHTML = lista.slice(0, primera).map(filaHtml).join('');
  let desde = primera;
  const seguir = () => {
    if (pinturaActual.get(tbody) !== token) return;
    if (desde >= lista.length) { if (typeof op.alTerminar === 'function') op.alTerminar(); return; }
    const hasta = Math.min(lista.length, desde + tanda);
    let html = '';
    for (let i = desde; i < hasta; i++) html += filaHtml(lista[i], i);
    tbody.insertAdjacentHTML('beforeend', html);
    desde = hasta;
    enReposo(seguir);
  };
  enReposo(seguir);
}
