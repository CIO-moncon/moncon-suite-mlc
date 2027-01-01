// ============================================================================
// emergente-registro.js — Ventana "Registrar emergente / medición puntual"
// ----------------------------------------------------------------------------
// Se abre desde Ciclos > Seguimientos y desde una orden EMERGENTE de Control SAP.
// 1) Muestra los puntos del equipo (activos_criticos/{MH}/componentes ∪ spots
//    Dynamox, js/puntos-equipo-core.js) con casillas para marcar los medidos.
// 2) Pregunta si ese punto o puntos necesitan seguimiento; si es así, crea el
//    seguimiento con el mecanismo existente de intervenciones.
// 3) Guarda en moncon_fichas_equipo_v1/intervenciones/{MH}/{id} (nodo y reglas
//    existentes). Queda en la hoja de vida del equipo y NO cierra el ciclo.
// Sin estilos en línea; clases Tremor/Tailwind ya usadas por la suite.
// ============================================================================

import { db, ref, get, update } from './firebase-config.js';
import { CONFIG_PLANTA, tenantPath } from './config-planta.js?v=2026-12-30v2';
import { escapeHtml } from './utils.js?v=2026-12-22f';
import { rutaIntervencionesBase } from './intervenciones-core.js?v=2026-12-30v3';
import { listaPuntosEquipo } from './puntos-equipo-core.js?v=2026-12-30v1';
import { construirRegistroEmergente } from './emergente-registro-core.js?v=2026-12-30v1';
import { urlNuevoSeguimiento } from './seguimientos-integracion-core.js?v=2027-01-01bv1';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const RUTA_INTERV = tenantPath(rutaIntervencionesBase(COL));
const NODE_ACTIVOS = COL.activosCriticos || 'activos_criticos';
const NODE_DYNAMOX = COL.sensoresDynamox || 'moncon_sensores_dynamox_v1';
const MH_RE = /^MH\d{3,6}[A-Z]?$/;

let sensoresCache = null;

function hoyIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function usuario() {
  const auth = window.MonconAuth;
  const nombre = (auth && auth.profile && (auth.profile.nombre || auth.profile.name))
    || (auth && auth.user && (auth.user.displayName || auth.user.email)) || 'Analista';
  const rol = String((auth && (auth.role || (auth.profile && auth.profile.rol))) || 'usuario').toLowerCase();
  return { nombre: String(nombre).trim(), rol };
}

/**
 * Después de guardar una emergente con seguimiento: ofrece abrir el mismo
 * seguimiento en el módulo Seguimientos (ventana de alta ya rellena). No crea
 * nada solo: la persona confirma y termina el alta en seguimientos.html.
 */
async function ofrecerSeguimientoModulo(mh, res) {
  const reg = res.registro || {};
  const puntos = (reg.puntos && reg.puntos.seguimiento) || [];
  const ok = await window.MonconUI?.confirm({
    title: '¿Abrir también en el módulo Seguimientos?',
    message: `${mh}: se abrirá la ventana de alta del módulo con la emergente, la OM y ${puntos.length ? `los puntos ${puntos.join(', ')}` : 'sus puntos'} ya puestos.`,
    confirmText: 'Crear seguimiento',
    cancelText: 'Ahora no'
  });
  if (!ok) return;
  location.assign(urlNuevoSeguimiento({ mh, origen: 'emergente', om: reg.otSap || '', detalle: `Emergente ${reg.fecha || ''}${reg.otSap ? ` · OM ${reg.otSap}` : ''}`.trim(), motivo: reg.nota || '', puntos, intervencionId: res.id || '' }));
}

/** Solo administrador y analista escriben (igual que las reglas de moncon_fichas_equipo_v1). */
export function puedeRegistrarEmergente() {
  const { rol } = usuario();
  return rol === 'administrador' || rol === 'analista';
}

function toast(msg, tipo = 'info') {
  if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast(msg, { type: tipo });
}

async function leerActivo(mh, activosMap) {
  if (activosMap && activosMap[mh]) return activosMap[mh];
  try {
    const snap = await get(ref(db, `${NODE_ACTIVOS}/${mh}`));
    return snap.exists() ? snap.val() : null;
  } catch {
    return null;
  }
}

async function leerSensores(mh, sensoresMap) {
  let mapa = sensoresMap && Object.keys(sensoresMap).length ? sensoresMap : null;
  if (!mapa) {
    if (!sensoresCache) {
      try {
        const snap = await get(ref(db, NODE_DYNAMOX));
        sensoresCache = snap.val() || {};
      } catch {
        sensoresCache = {};
      }
    }
    mapa = sensoresCache;
  }
  return Object.values(mapa || {}).filter((s) => s && typeof s === 'object'
    && String(s.tagEquipo || s.equipo || s.mh || '').trim().toUpperCase().replace(/[\s-]/g, '') === mh);
}

const CLS_INPUT = 'w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500';
const CLS_LABEL = 'block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1';

/**
 * Abre la ventana. Devuelve el registro guardado o null si se cancela.
 * @param {{ mh?: string, om?: string, fecha?: string, area?: string, activosMap?: Record<string, any>, sensoresMap?: Record<string, any>, opcionesMh?: string[], onGuardado?: (r: any) => void }} [opts]
 * @returns {Promise<any>}
 */
export function abrirRegistroEmergente(opts = {}) {
  if (!puedeRegistrarEmergente()) {
    toast('Solo administrador o analista pueden registrar emergentes.', 'warning');
    return Promise.resolve(null);
  }
  const previo = document.getElementById('emergenteRegistroModal');
  if (previo) previo.remove();

  let mh = String(opts.mh || '').trim().toUpperCase();
  let lista = { puntos: [], completa: false, fuente: 'ninguna' };
  let extras = [];

  const overlay = document.createElement('div');
  overlay.id = 'emergenteRegistroModal';
  overlay.className = 'fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'emgTitulo');
  const opcionesMh = Array.isArray(opts.opcionesMh) ? opts.opcionesMh : [];
  overlay.innerHTML = `
    <div class="rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#090E1A] max-w-lg w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
      <div class="flex items-start justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h3 id="emgTitulo" class="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
            <i class="fa-solid fa-bolt text-amber-700 dark:text-amber-400" aria-hidden="true"></i>
            <span>Registrar emergente / medición puntual</span>
          </h3>
          <p id="emgSub" class="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Queda en el historial del equipo. No cierra el ciclo (eso lo hace la OM programada en SAP).</p>
        </div>
        <button type="button" data-emg="cerrar" aria-label="Cerrar" class="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i class="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div class="col-span-2 ${mh ? 'hidden' : ''}">
          <label for="emgMh" class="${CLS_LABEL}">Equipo *</label>
          <input id="emgMh" type="text" list="emgMhLista" placeholder="Ej: MH2712" value="${escapeHtml(mh)}" class="${CLS_INPUT} uppercase mono" />
          <datalist id="emgMhLista">${opcionesMh.slice(0, 600).map((x) => `<option value="${escapeHtml(x)}"></option>`).join('')}</datalist>
        </div>
        <div>
          <label for="emgFecha" class="${CLS_LABEL}">Fecha *</label>
          <input id="emgFecha" type="date" value="${escapeHtml(opts.fecha || hoyIso())}" class="${CLS_INPUT} mono" />
        </div>
        <div>
          <label for="emgOm" class="${CLS_LABEL}">OM emergente</label>
          <input id="emgOm" type="text" placeholder="Ej: 20012345" value="${escapeHtml(opts.om || '')}" class="${CLS_INPUT} mono" />
        </div>
      </div>
      <fieldset class="space-y-2">
        <legend class="text-xs font-semibold text-gray-900 dark:text-gray-50">Puntos del equipo: marca los que se midieron</legend>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p id="emgFuente" class="text-xs text-gray-600 dark:text-gray-400">Elige un equipo para ver sus puntos.</p>
          <button type="button" data-emg="todos" class="px-2.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 text-xs font-semibold">Marcar todos</button>
        </div>
        <div id="emgPuntos" class="grid grid-cols-1 sm:grid-cols-2 gap-1.5"></div>
        <div class="flex items-center gap-2">
          <input id="emgNuevoPunto" type="text" aria-label="Agregar un punto que no está en la lista" placeholder="Otro punto (ej. Descanso LA)" class="${CLS_INPUT}" />
          <button type="button" data-emg="agregar" class="px-3 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 whitespace-nowrap">Agregar</button>
        </div>
      </fieldset>
      <fieldset class="space-y-2">
        <legend class="text-xs font-semibold text-gray-900 dark:text-gray-50">¿Este punto o puntos necesitan seguimiento?</legend>
        <div class="flex items-center gap-4 text-xs text-gray-700 dark:text-gray-300">
          <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="emgSeg" value="si" /> <span>Sí, crear seguimiento</span></label>
          <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="emgSeg" value="no" checked /> <span>No, solo historial</span></label>
        </div>
        <div id="emgSegBloque" class="hidden rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/40 p-3 space-y-2">
          <p class="text-xs text-amber-800 dark:text-amber-300">Puntos en seguimiento (de los medidos):</p>
          <div id="emgSegPuntos" class="grid grid-cols-1 sm:grid-cols-2 gap-1.5"></div>
          <label class="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
            <span>Mediciones de seguimiento:</span>
            <input id="emgMeta" type="number" min="1" max="20" value="4" class="w-16 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2 py-1 text-xs text-gray-900 dark:text-gray-50 mono text-center" />
          </label>
        </div>
      </fieldset>
      <div>
        <label for="emgNota" class="${CLS_LABEL}">Nota</label>
        <textarea id="emgNota" rows="2" placeholder="Ej: alza en Motor LA, se confirma con espectro" class="${CLS_INPUT}"></textarea>
      </div>
      <p id="emgError" class="hidden text-xs font-semibold text-rose-700 dark:text-rose-400" aria-live="polite"></p>
      <div class="flex justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button type="button" data-emg="cerrar" class="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700">Cancelar</button>
        <button type="button" data-emg="guardar" class="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white">Guardar en historial</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const $ = (sel) => overlay.querySelector(sel);
  const puntosActuales = () => [...lista.puntos, ...extras];
  const marcados = (cont) => Array.from(overlay.querySelectorAll(`${cont} input[type=checkbox]:checked`)).map((x) => x.value);
  const casilla = (p, nombre, marcado) => `
    <label class="flex items-center gap-2 rounded-md border border-gray-200 dark:border-gray-800 px-2.5 py-1.5 text-xs text-gray-800 dark:text-gray-200 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-900/50">
      <input type="checkbox" name="${nombre}" value="${escapeHtml(p.id)}" ${marcado ? 'checked' : ''} />
      <span class="flex-1">${escapeHtml(p.nombre)}</span>
      ${p.fuente === 'dynamox' ? '<span class="text-[10px] text-gray-500 dark:text-gray-400">Dynamox</span>' : ''}
      ${p.fuente === 'manual' ? '<span class="text-[10px] text-gray-500 dark:text-gray-400">agregado</span>' : ''}
      ${p.sensores && p.sensores.length ? '<i class="fa-solid fa-tower-broadcast text-[10px] text-sky-700 dark:text-sky-400" title="Punto con sensor Dynamox" aria-label="con sensor Dynamox"></i>' : ''}
    </label>`;

  const pintarSeguimiento = () => {
    const si = ($('input[name=emgSeg]:checked') || {}).value === 'si';
    $('#emgSegBloque').classList.toggle('hidden', !si);
    const prev = new Set(marcados('#emgSegPuntos'));
    const med = new Set(marcados('#emgPuntos'));
    const yaHabia = overlay.querySelectorAll('#emgSegPuntos input').length > 0;
    $('#emgSegPuntos').innerHTML = puntosActuales().filter((p) => med.has(p.id))
      .map((p) => casilla(p, 'emgSegPunto', yaHabia ? prev.has(p.id) : true)).join('')
      || '<p class="text-xs text-gray-600 dark:text-gray-400">Marca primero los puntos medidos.</p>';
  };

  const pintarPuntos = () => {
    const prev = new Set(marcados('#emgPuntos'));
    const pts = puntosActuales();
    $('#emgPuntos').innerHTML = pts.map((p) => casilla(p, 'emgPunto', prev.has(p.id))).join('')
      || '<p class="text-xs text-gray-600 dark:text-gray-400 sm:col-span-2">Sin puntos registrados para este equipo: agrega el punto medido.</p>';
    const n = lista.puntos.filter((p) => p.fuente === 'activos').length;
    $('#emgFuente').textContent = !mh
      ? 'Elige un equipo para ver sus puntos.'
      : (lista.completa
        ? `${pts.length} punto(s) · lista desde activos críticos${pts.length > n ? ' y Dynamox' : ''}`
        : (lista.fuente === 'dynamox' ? `${pts.length} punto(s) desde sensores Dynamox · lista incompleta (sin puntos en activos críticos)` : 'Sin lista de puntos en activos críticos ni Dynamox'));
    $('#emgSub').textContent = `${mh || 'Equipo'}${($('#emgOm').value || '').trim() ? ` · OM ${$('#emgOm').value.trim()}` : ''} · queda en el historial y no cierra el ciclo (eso lo hace la OM programada en SAP).`;
    pintarSeguimiento();
  };

  const cargar = async () => {
    if (!MH_RE.test(mh)) { lista = { puntos: [], completa: false, fuente: 'ninguna' }; pintarPuntos(); return; }
    const [activo, sensores] = await Promise.all([leerActivo(mh, opts.activosMap), leerSensores(mh, opts.sensoresMap)]);
    lista = listaPuntosEquipo({ activo, sensores });
    extras = [];
    pintarPuntos();
  };

  return new Promise((resolve) => {
    const cerrar = (res) => {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(res);
    };
    const onKey = (e) => { if (e.key === 'Escape') cerrar(null); };
    document.addEventListener('keydown', onKey);

    overlay.addEventListener('change', (e) => {
      const t = e.target;
      if (t && (t.name === 'emgPunto' || t.name === 'emgSeg')) pintarSeguimiento();
      if (t && t.id === 'emgMh') { mh = String(t.value || '').trim().toUpperCase(); cargar(); }
    });
    overlay.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-emg]');
      if (!btn) { if (e.target === overlay) cerrar(null); return; }
      const acc = btn.dataset.emg;
      if (acc === 'cerrar') cerrar(null);
      else if (acc === 'todos') { overlay.querySelectorAll('#emgPuntos input[type=checkbox]').forEach((x) => { x.checked = true; }); pintarSeguimiento(); }
      else if (acc === 'agregar') {
        const nombre = String($('#emgNuevoPunto').value || '').trim();
        if (!nombre) return;
        const id = `manual-${nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}`;
        if (!puntosActuales().some((p) => p.id === id)) extras.push({ id, nombre, fuente: 'manual', sensores: [] });
        $('#emgNuevoPunto').value = '';
        pintarPuntos();
        const nuevo = overlay.querySelector(`#emgPuntos input[value="${CSS.escape(id)}"]`);
        if (nuevo) { nuevo.checked = true; pintarSeguimiento(); }
      } else if (acc === 'guardar') {
        if (!mh) mh = String($('#emgMh').value || '').trim().toUpperCase();
        const res = construirRegistroEmergente({
          mh,
          fecha: $('#emgFecha').value,
          om: $('#emgOm').value,
          area: opts.area || '',
          puntos: puntosActuales(),
          medidos: marcados('#emgPuntos'),
          necesitaSeguimiento: ($('input[name=emgSeg]:checked') || {}).value === 'si',
          puntosSeguimiento: marcados('#emgSegPuntos'),
          meta: Number($('#emgMeta').value),
          nota: $('#emgNota').value,
          autor: usuario().nombre,
          listaCompleta: lista.completa,
          fuenteLista: lista.fuente
        });
        const err = $('#emgError');
        if (!res.ok) { err.textContent = res.error; err.classList.remove('hidden'); return; }
        btn.disabled = true;
        try {
          await update(ref(db, `${RUTA_INTERV}/${res.ruta}`), res.registro);
          window.MonconAudit?.log('ciclos', 'emergente_puntos', mh, res.registro.nota);
          toast(res.registro.seguimiento.activo
            ? `${mh}: emergente guardado en el historial y seguimiento creado (${res.registro.puntos.seguimiento.join(', ')}).`
            : `${mh}: emergente guardado en el historial (no cierra el ciclo).`, 'success');
          if (typeof opts.onGuardado === 'function') opts.onGuardado(res.registro);
          cerrar(res.registro);
          if (res.registro.seguimiento && res.registro.seguimiento.activo) ofrecerSeguimientoModulo(mh, res);
        } catch (ex) {
          btn.disabled = false;
          err.textContent = `No se pudo guardar: ${ex && ex.message ? ex.message : ex}`;
          err.classList.remove('hidden');
        }
      }
    });

    cargar().then(() => {
      const foco = mh ? overlay.querySelector('#emgPuntos input') || $('#emgFecha') : $('#emgMh');
      if (foco) foco.focus();
    });
  });
}
