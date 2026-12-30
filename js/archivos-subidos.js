// =============================================================================
// archivos-subidos.js — "Archivos subidos" de Aceite y Mediciones TAG
// -----------------------------------------------------------------------------
// - Cada Excel importado queda anotado (nombre, equipo, quién, cuándo y qué
//   rutas creó) en el nodo `importaciones` con modulo "archivo_<modulo>".
//   Se usa ese nodo porque ya tiene reglas e índice (modulo, cuando).
// - Eliminar (solo administrador) copia primero lo que se va a borrar a una
//   papelera (`importaciones/papelera_*`, modulo "papelera") y recién después
//   borra. Desde la misma ventana se puede Restaurar.
// - También lista los equipos ya cargados, para poder quitar uno que se subió
//   antes de existir este registro (ej. un equipo que ya no existe).
// =============================================================================
import { db, auth, ref, get, update, query, orderByChild, equalTo } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODE_IMPORTACIONES = COL.importaciones || 'importaciones';
const NODE_OIL = COL.analisisAceite || 'moncon_analisis_aceite_v1';
const NODE_OIL_V2 = COL.aceiteMuestrasV2 || 'aceite_muestras_v2';
const NODE_OIL_HUELLAS_V2 = COL.aceiteHuellasV2 || 'aceite_huellas_v2';
const NODE_TAG = COL.medicionesTag || 'moncon_mediciones_tag_v1';

export const MODULOS_ARCHIVOS = {
  aceite: { etiqueta: 'Análisis de Aceite', nodoEquipos: NODE_OIL, unidad: 'componente(s)' },
  mediciones_tag: { etiqueta: 'Mediciones TAG', nodoEquipos: NODE_TAG, unidad: 'medición(es)' }
};

const sanear = (s) => String(s || '').replace(/[.#$[\]/]/g, '-');
const usuarioActual = () =>
  (auth && auth.currentUser && auth.currentUser.email) ||
  (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) ||
  'analista';
const rolActual = () => String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
// esc centralizado en ./utils.js => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fechaHora = (ms) => {
  const n = Number(ms);
  if (!n) return '—';
  const d = new Date(n);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function partirRutas(entries, tam = 400) {
  const out = [];
  for (let i = 0; i < entries.length; i += tam) out.push(Object.fromEntries(entries.slice(i, i + tam)));
  return out;
}

/** Anota un Excel subido. `rutas` = lo que ese archivo creó (para poder quitarlo). */
export async function registrarArchivoSubido({ modulo, archivoNombre, archivoSha256 = '', mh = '', rutas = [], resumen = '' }) {
  const lista = Array.from(new Set((rutas || []).filter(Boolean)));
  if (!modulo || !lista.length) return null;
  const id = sanear(`arch_${modulo}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  await update(ref(db, `${NODE_IMPORTACIONES}/${id}`), {
    id,
    tipo: 'archivo',
    modulo: `archivo_${modulo}`,
    archivoNombre: String(archivoNombre || ''),
    archivoSha256: String(archivoSha256 || ''),
    mh: String(mh || ''),
    rutas: lista,
    resumen: String(resumen || ''),
    usuario: usuarioActual(),
    cuando: { '.sv': 'timestamp' },
    eliminado: false
  });
  return id;
}

async function listarPorModulo(moduloClave) {
  const snap = await get(query(ref(db, NODE_IMPORTACIONES), orderByChild('modulo'), equalTo(moduloClave)));
  return snap.exists() ? Object.values(snap.val() || {}).filter(Boolean) : [];
}

/** Rutas que ocupa un equipo completo en el módulo (para quitar un equipo). */
export async function rutasDeEquipo(modulo, mh) {
  const rutas = [];
  if (modulo === 'aceite') {
    rutas.push(`${NODE_OIL}/${mh}`);
    try {
      const snap = await get(query(ref(db, NODE_OIL_V2), orderByChild('mh'), equalTo(mh)));
      Object.keys((snap.exists() && snap.val()) || {}).forEach((llave) => {
        rutas.push(`${NODE_OIL_V2}/${llave}`);
        rutas.push(`${NODE_OIL_HUELLAS_V2}/${llave}`);
      });
    } catch (e) {
      console.warn('No se pudieron leer las muestras v2 del equipo', mh, e);
    }
  } else if (modulo === 'mediciones_tag') {
    rutas.push(`${NODE_TAG}/${mh}`);
  }
  return rutas;
}

/**
 * Copia a la papelera lo que hay en cada ruta y luego lo borra.
 * Si la copia falla, no se borra nada.
 */
export async function eliminarConPapelera({ modulo, etiqueta, rutas, archivoId = '' }) {
  const items = [];
  for (const ruta of Array.from(new Set(rutas || []))) {
    const snap = await get(ref(db, ruta)).catch(() => null);
    if (snap && snap.exists()) items.push({ ruta, valor: snap.val() });
  }
  if (!items.length) return { borradas: 0, papeleraId: null };
  const papeleraId = sanear(`papelera_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  await update(ref(db, `${NODE_IMPORTACIONES}/${papeleraId}`), {
    id: papeleraId,
    tipo: 'papelera',
    modulo: 'papelera',
    origen: modulo,
    etiqueta: String(etiqueta || ''),
    archivoId: String(archivoId || ''),
    items,
    usuario: usuarioActual(),
    cuando: { '.sv': 'timestamp' },
    restaurada: false
  });
  const borrar = items.map((it) => [it.ruta, null]);
  if (archivoId) borrar.push([`${NODE_IMPORTACIONES}/${archivoId}/eliminado`, true]);
  for (const lote of partirRutas(borrar)) await update(ref(db), lote);
  return { borradas: items.length, papeleraId };
}

export async function restaurarDePapelera(papeleraId) {
  const snap = await get(ref(db, `${NODE_IMPORTACIONES}/${papeleraId}`));
  const p = snap.exists() ? snap.val() : null;
  if (!p || !Array.isArray(p.items)) throw new Error('No se encontró ese elemento en la papelera.');
  const entries = p.items.filter((it) => it && it.ruta).map((it) => [it.ruta, it.valor]);
  if (p.archivoId) entries.push([`${NODE_IMPORTACIONES}/${p.archivoId}/eliminado`, false]);
  for (const lote of partirRutas(entries)) await update(ref(db), lote);
  await update(ref(db, `${NODE_IMPORTACIONES}/${papeleraId}`), { restaurada: true, restauradaEn: { '.sv': 'timestamp' } });
  return entries.length;
}

/**
 * Lista solo los nombres de equipo del nodo (sin bajar sus datos), con la API REST
 * "shallow" de Firebase. Bajar el nodo completo de Mediciones TAG dejaba la ventana
 * en "Cargando…".
 */
export async function equiposDelNodo(nodo, opts = {}) {
  return (await clavesDelNodo(nodo, opts)).filter((k) => /^MH\d{3,6}[A-Z]?$/.test(k)).sort();
}

/** Solo las claves hijas de una ruta (sin bajar sus datos). Una sola consulta. */
export async function clavesDelNodo(nodo, { timeoutMs = 20000 } = {}) {
  const base = String((db && db.app && db.app.options && db.app.options.databaseURL) || '').replace(/\/$/, '');
  const user = auth && auth.currentUser;
  if (!base || !user) throw new Error('Sin sesión iniciada.');
  const token = await user.getIdToken();
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(`${base}/${nodo}.json?shallow=true&auth=${encodeURIComponent(token)}`, ctrl ? { signal: ctrl.signal } : {});
    if (!resp.ok) throw new Error(`Firebase respondió ${resp.status}`);
    const json = (await resp.json()) || {};
    return Object.keys(json);
  } finally {
    if (t) clearTimeout(t);
  }
}

const conTiempo = (promesa, ms, msg) => Promise.race([
  promesa,
  new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))
]);

function contarEquipo(modulo, val) {
  if (!val || typeof val !== 'object') return { n: 0, detalle: '' };
  if (modulo === 'aceite') {
    const comps = Object.values(val).filter((c) => c && typeof c === 'object');
    const muestras = comps.reduce((a, c) => a + (Array.isArray(c.samples) ? c.samples.filter(Boolean).length : Object.keys(c.samples || {}).length), 0);
    return { n: comps.length, detalle: `${comps.length} componente(s) · ${muestras} muestra(s)` };
  }
  const n = Object.keys(val).length;
  return { n, detalle: `${n} medición(es)` };
}

function confirmar(texto) {
  const ui = window.MonconUI;
  if (ui && typeof ui.confirm === 'function') {
    return ui.confirm({ title: 'Confirmar', message: texto, confirmText: 'Eliminar', tone: 'danger' });
  }
  return Promise.resolve(window.confirm(texto));
}

function aviso(msg, tipo = 'info') {
  if (window.MonconUI && typeof window.MonconUI.toast === 'function') window.MonconUI.toast(msg, tipo);
  else if (typeof window.notify === 'function') window.notify(msg, tipo);
  else console.log(msg);
}

/** Abre la ventana "Archivos subidos" del módulo. `onCambio` se llama tras eliminar o restaurar. */
export async function abrirArchivosSubidos(modulo, { onCambio } = {}) {
  const cfg = MODULOS_ARCHIVOS[modulo];
  if (!cfg) return;
  const puedeEliminar = rolActual() === 'administrador';
  document.getElementById('monconArchivosSubidos')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'monconArchivosSubidos';
  wrap.className = 'fixed inset-0 bg-gray-950/60 backdrop-blur-xs flex items-start justify-center p-4 overflow-y-auto';
  wrap.style.zIndex = '9999';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', `Archivos subidos — ${cfg.etiqueta}`);
  wrap.innerHTML = `
    <div class="tr-legado bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-50 rounded-lg shadow-2xl w-full max-w-4xl mt-8">
      <div class="flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-800">
        <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-50">Archivos subidos — ${esc(cfg.etiqueta)}</h2>
        <button type="button" data-cerrar class="text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50 text-lg px-2" aria-label="Cerrar">×</button>
      </div>
      <div class="px-5 py-4 space-y-5 text-xs text-gray-700 dark:text-gray-300" data-cuerpo>Cargando…</div>
    </div>`;
  document.body.appendChild(wrap);
  const cerrar = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-cerrar]')) cerrar(); });
  document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { cerrar(); document.removeEventListener('keydown', esc_); } });

  const cuerpo = wrap.querySelector('[data-cuerpo]');
  const pintar = async () => {
    cuerpo.textContent = 'Cargando…';
    let archivos = [];
    let papelera = [];
    let listaEquipos = [];
    let errorEquipos = '';
    try {
      [archivos, papelera] = await conTiempo(
        Promise.all([listarPorModulo(`archivo_${modulo}`), listarPorModulo('papelera')]),
        20000, 'Firebase tardó demasiado en responder.'
      );
    } catch (e) {
      cuerpo.textContent = `No se pudo leer: ${e && e.message ? e.message : e}`;
      return;
    }
    try {
      listaEquipos = await equiposDelNodo(cfg.nodoEquipos);
    } catch (e) {
      errorEquipos = e && e.message ? e.message : String(e);
    }
    archivos = archivos.filter((a) => !a.eliminado).sort((a, b) => Number(b.cuando || 0) - Number(a.cuando || 0));
    papelera = papelera.filter((p) => p.origen === modulo && !p.restaurada).sort((a, b) => Number(b.cuando || 0) - Number(a.cuando || 0));
    const filasEq = listaEquipos.map((mh) => ({ mh, detalle: '' }));

    const btnDel = (attr) => puedeEliminar
      ? `<button type="button" ${attr} class="text-rose-700 hover:text-rose-900 font-bold">Eliminar</button>`
      : '<span class="text-slate-400">—</span>';

    cuerpo.innerHTML = `
      <section>
        <h3 class="font-bold text-slate-900 mb-2">Excel subidos (${archivos.length})</h3>
        ${archivos.length ? `<div class="overflow-x-auto"><table class="w-full text-left">
          <thead><tr class="text-slate-500 border-b"><th class="py-1.5 pr-2">Archivo</th><th class="pr-2">Equipo</th><th class="pr-2">Subido</th><th class="pr-2">Por</th><th class="pr-2">Contenido</th><th></th></tr></thead>
          <tbody>${archivos.map((a) => `<tr class="border-b border-slate-100">
            <td class="py-1.5 pr-2 font-semibold text-slate-900">${esc(a.archivoNombre || '—')}</td>
            <td class="pr-2">${esc(a.mh || '—')}</td>
            <td class="pr-2 whitespace-nowrap">${fechaHora(a.cuando)}</td>
            <td class="pr-2">${esc(a.usuario || '—')}</td>
            <td class="pr-2">${esc(a.resumen || `${(a.rutas || []).length} registro(s)`)}</td>
            <td class="text-right">${btnDel(`data-del-archivo="${esc(a.id)}"`)}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="text-slate-500">Todavía no hay Excel anotados. Los que subas desde ahora aparecerán aquí; los de antes se pueden quitar por equipo, más abajo.</p>'}
      </section>
      <section>
        <h3 class="font-bold text-slate-900 mb-2">Equipos cargados (${filasEq.length})</h3>
        ${errorEquipos ? `<p class="text-rose-700 mb-2">No se pudo leer la lista de equipos: ${esc(errorEquipos)}</p>` : ''}
        <input type="search" data-filtro placeholder="Filtrar por equipo (ej. 2704)" class="mb-2 w-full max-w-xs border border-slate-300 rounded-md px-2 py-1" aria-label="Filtrar equipos" />
        <div class="overflow-x-auto max-h-72 overflow-y-auto"><table class="w-full text-left">
          <tbody>${filasEq.map((r) => `<tr class="border-b border-slate-100" data-fila-eq="${esc(r.mh)}">
            <td class="py-1.5 pr-2 font-semibold text-slate-900">${esc(r.mh)}</td>
            <td class="pr-2 text-slate-500" data-detalle-eq="${esc(r.mh)}">${esc(r.detalle)}</td>
            <td class="text-right">${btnDel(`data-del-equipo="${esc(r.mh)}"`)}</td></tr>`).join('')}</tbody></table></div>
      </section>
      <section>
        <h3 class="font-bold text-slate-900 mb-2">Papelera (${papelera.length})</h3>
        ${papelera.length ? `<table class="w-full text-left"><tbody>${papelera.map((p) => `<tr class="border-b border-slate-100">
            <td class="py-1.5 pr-2 font-semibold text-slate-900">${esc(p.etiqueta || p.id)}</td>
            <td class="pr-2 whitespace-nowrap">${fechaHora(p.cuando)}</td>
            <td class="pr-2">${esc(p.usuario || '—')}</td>
            <td class="text-right">${puedeEliminar ? `<button type="button" data-restaurar="${esc(p.id)}" class="text-blue-700 hover:text-blue-900 font-bold">Restaurar</button>` : ''}</td></tr>`).join('')}</tbody></table>`
          : '<p class="text-slate-500">Vacía.</p>'}
      </section>
      ${puedeEliminar ? '' : '<p class="text-slate-500">Eliminar y restaurar están disponibles solo para administrador.</p>'}`;

    const filtro = cuerpo.querySelector('[data-filtro]');
    if (filtro) filtro.addEventListener('input', () => {
      const q = filtro.value.replace(/\s+/g, '').toUpperCase();
      cuerpo.querySelectorAll('[data-fila-eq]').forEach((tr) => { tr.hidden = Boolean(q) && !tr.getAttribute('data-fila-eq').includes(q); });
    });

    cuerpo.querySelectorAll('[data-del-archivo]').forEach((b) => b.addEventListener('click', async () => {
      const a = archivos.find((x) => x.id === b.getAttribute('data-del-archivo'));
      if (!a) return;
      if (!(await confirmar(`¿Eliminar lo que trajo «${a.archivoNombre}» (${a.mh || 'sin equipo'})? Queda en la papelera y se puede restaurar.`))) return;
      b.disabled = true;
      try {
        const r = await eliminarConPapelera({ modulo, etiqueta: `${a.archivoNombre} · ${a.mh || ''}`, rutas: a.rutas || [], archivoId: a.id });
        aviso(`Eliminado «${a.archivoNombre}» (${r.borradas} registro(s)). Está en la papelera.`, 'success');
        if (onCambio) onCambio();
        pintar();
      } catch (e) { aviso(`No se pudo eliminar: ${e && e.message ? e.message : e}`, 'error'); b.disabled = false; }
    }));

    cuerpo.querySelectorAll('[data-del-equipo]').forEach((b) => b.addEventListener('click', async () => {
      const mh = b.getAttribute('data-del-equipo');
      let detalle = '';
      try {
        const snapUno = await get(ref(db, `${cfg.nodoEquipos}/${mh}`));
        detalle = contarEquipo(modulo, snapUno.exists() ? snapUno.val() : null).detalle;
      } catch { /* sin detalle */ }
      if (!(await confirmar(`¿Eliminar todo ${mh} de ${cfg.etiqueta}${detalle ? ` (${detalle})` : ''}? Queda en la papelera y se puede restaurar.`))) return;
      b.disabled = true;
      try {
        const rutas = await rutasDeEquipo(modulo, mh);
        const r = await eliminarConPapelera({ modulo, etiqueta: `Equipo ${mh} completo`, rutas });
        aviso(`${mh} eliminado de ${cfg.etiqueta} (${r.borradas} registro(s)). Está en la papelera.`, 'success');
        if (onCambio) onCambio();
        pintar();
      } catch (e) { aviso(`No se pudo eliminar: ${e && e.message ? e.message : e}`, 'error'); b.disabled = false; }
    }));

    cuerpo.querySelectorAll('[data-restaurar]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const n = await restaurarDePapelera(b.getAttribute('data-restaurar'));
        aviso(`Restaurado (${n} registro(s)).`, 'success');
        if (onCambio) onCambio();
        pintar();
      } catch (e) { aviso(`No se pudo restaurar: ${e && e.message ? e.message : e}`, 'error'); b.disabled = false; }
    }));
  };
  pintar();
}
