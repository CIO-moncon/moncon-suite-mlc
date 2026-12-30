// ============================================================================
// intervenciones-ui.js — Registro permanente de intervenciones técnicas y
// seguimiento emergente post-intervención (mínimo 4 mediciones por defecto).
// ----------------------------------------------------------------------------
// Compartido entre mediciones-tag.html y analisis-aceite.html.
// Persiste en Firebase RTDB bajo moncon_fichas_equipo_v1/intervenciones/{mh}/{id}
// (reglas ya publicadas: lectura usuarios activos, escritura admin/analista).
// Sin estilos inline; tema único Tremor claro/oscuro.
// ============================================================================

import { db, ref, onValue, set, update, remove, get } from './firebase-config.js';
import { CONFIG_PLANTA, tenantPath } from './config-planta.js?v=2026-12-30v1';
import { escapeHtml } from './utils.js?v=2026-12-22f';
import {
  TIPOS_INTERVENCION,
  obtenerTipoIntervencion,
  rutaIntervencionesBase,
  normalizarIntervencion,
  formatearFechaCortaCL,
  extraerFechasMedicionesVib,
  extraerFechasMedicionesAceite,
  evaluarIntervencionesEquipo,
  resumenSeguimientosPlanta
} from './intervenciones-core.js?v=2026-12-30v2';

const COL = CONFIG_PLANTA.firebase.colecciones;
const NODE_TAG = COL.medicionesTag || 'moncon_mediciones_tag_v1';
const NODE_OIL = COL.analisisAceite || 'moncon_analisis_aceite_v1';
const RUTA_INTERV = tenantPath(rutaIntervencionesBase(COL));

const TONO_CHIP = {
  amber: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200',
  blue: 'border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-200',
  rose: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200',
  sky: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-200',
  violet: 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-500/40 dark:bg-violet-950/40 dark:text-violet-200',
  slate: 'border-gray-300 bg-gray-100 text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'
};

const ETIQUETA_TECNICA = {
  vibraciones: 'Vibraciones',
  aceite: 'Aceite',
  ambas: 'Vib. + Aceite'
};

function hoyIsoLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function usuarioActual() {
  const auth = window.MonconAuth;
  if (!auth) return { nombre: 'Analista', rol: 'usuario' };
  const nombre = (auth.profile && (auth.profile.nombre || auth.profile.name))
    || (auth.user && (auth.user.displayName || auth.user.email))
    || 'Analista';
  const rol = String((auth.role || (auth.profile && auth.profile.rol) || 'usuario')).toLowerCase();
  return { nombre: String(nombre).trim(), rol };
}

function puedeEditar() {
  const { rol } = usuarioActual();
  return rol === 'administrador' || rol === 'analista';
}

function esAdmin() {
  return usuarioActual().rol === 'administrador';
}

function notify(msg, type = 'info') {
  if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast(msg, type);
}

async function confirmar({ title, message, confirmText = 'Confirmar', cancelText = 'Cancelar' }) {
  if (window.MonconUI && typeof window.MonconUI.confirm === 'function') {
    return window.MonconUI.confirm({ title, message, confirmText, cancelText });
  }
  return true;
}

function renderPasos(contadas, meta, fase) {
  const total = Math.min(8, Math.max(1, meta));
  const llenos = Math.min(total, Math.round((contadas / Math.max(1, meta)) * total));
  const colorLleno = fase === 'VALIDADO'
    ? 'bg-emerald-600 border-emerald-600 dark:bg-emerald-400 dark:border-emerald-400'
    : (fase === 'LISTO_PARA_CERRAR'
      ? 'bg-blue-600 border-blue-600 dark:bg-blue-400 dark:border-blue-400'
      : 'bg-amber-600 border-amber-600 dark:bg-amber-400 dark:border-amber-400');
  const colorVacio = 'bg-transparent border-gray-400 dark:border-gray-500';
  let dots = '';
  for (let i = 0; i < total; i += 1) {
    dots += `<span class="inline-block h-2.5 w-2.5 rounded-full border ${i < llenos ? colorLleno : colorVacio}" aria-hidden="true"></span>`;
  }
  return `<span class="inline-flex items-center gap-1" role="img" aria-label="${contadas} de ${meta} mediciones">${dots}</span>`;
}

/**
 * Crea y monta el controlador compartido de intervenciones y seguimiento emergente.
 * @param {{
 *   bannerEl: HTMLElement | null,
 *   panelEl: HTMLElement | null,
 *   tecnicaPagina: 'vibraciones' | 'aceite',
 *   prefijo?: string,
 *   getMhActual: () => string,
 *   getComponenteSugerido?: () => string,
 *   onSelectMh?: (mh: string) => void,
 *   onGraficarDesde?: (fecha: string) => void,
 *   onIntervencionGuardada?: (reg: any) => void,
 *   getFechasLocales?: (mh: string) => { fechasVib?: string[], fechasAceite?: string[] }
 * }} opts
 */
export function crearControladorIntervenciones(opts) {
  const {
    bannerEl,
    panelEl,
    tecnicaPagina,
    prefijo = tecnicaPagina === 'aceite' ? 'oilInt' : 'mtInt',
    getMhActual,
    getComponenteSugerido,
    onSelectMh,
    onGraficarDesde,
    onIntervencionGuardada,
    getFechasLocales
  } = opts;

  let intervencionesPorMh = {};
  let fechasVibCache = {};
  let fechasAceiteCache = {};
  let cargasEnCurso = new Set();
  let filtroEstado = 'todas';
  let plantaExpandida = false;
  let lastMhForm = '';
  let formTipo = tecnicaPagina === 'aceite' ? 'cambio_aceite' : 'cambio_rodamiento';
  let formFecha = hoyIsoLocal();
  let formComp = '';
  let formOt = '';
  let formNota = '';
  let formSegActivo = true;
  let formSegMeta = '4';
  let formSegTecnica = tecnicaPagina === 'aceite' ? 'aceite' : 'vibraciones';
  let destruido = false;

  function fechasParaMh(mh) {
    const locales = (typeof getFechasLocales === 'function' ? getFechasLocales(mh) : null) || {};
    const vibLocal = Array.isArray(locales.fechasVib) ? locales.fechasVib : [];
    const oilLocal = Array.isArray(locales.fechasAceite) ? locales.fechasAceite : [];
    const vibCache = Array.isArray(fechasVibCache[mh]) ? fechasVibCache[mh] : [];
    const oilCache = Array.isArray(fechasAceiteCache[mh]) ? fechasAceiteCache[mh] : [];
    return {
      fechasVib: Array.from(new Set([...vibCache, ...vibLocal])).sort(),
      fechasAceite: Array.from(new Set([...oilCache, ...oilLocal])).sort()
    };
  }

  function mapaFechasPlanta() {
    const out = {};
    Object.keys(intervencionesPorMh).forEach((mh) => {
      out[mh] = fechasParaMh(mh);
    });
    return out;
  }

  async function asegurarFechasRemotas(mh, tecnicaNecesaria) {
    if (!mh || destruido) return;
    const needVib = tecnicaNecesaria === 'vibraciones' || tecnicaNecesaria === 'ambas';
    const needOil = tecnicaNecesaria === 'aceite' || tecnicaNecesaria === 'ambas';
    const tareas = [];

    if (needVib && !(mh in fechasVibCache) && !cargasEnCurso.has(`vib:${mh}`)) {
      cargasEnCurso.add(`vib:${mh}`);
      tareas.push(
        get(ref(db, `${NODE_TAG}/${mh}`))
          .then((snap) => {
            fechasVibCache[mh] = extraerFechasMedicionesVib(snap.val() || {});
          })
          .catch(() => { fechasVibCache[mh] = []; })
          .finally(() => { cargasEnCurso.delete(`vib:${mh}`); })
      );
    }
    if (needOil && !(mh in fechasAceiteCache) && !cargasEnCurso.has(`oil:${mh}`)) {
      cargasEnCurso.add(`oil:${mh}`);
      tareas.push(
        get(ref(db, `${NODE_OIL}/${mh}`))
          .then((snap) => {
            fechasAceiteCache[mh] = extraerFechasMedicionesAceite(snap.val() || {});
          })
          .catch(() => { fechasAceiteCache[mh] = []; })
          .finally(() => { cargasEnCurso.delete(`oil:${mh}`); })
      );
    }

    if (tareas.length) {
      await Promise.all(tareas);
      if (!destruido) render();
    }
  }

  function precargarFechasActivas() {
    Object.entries(intervencionesPorMh).forEach(([mhRaw, mapMh]) => {
      const mh = String(mhRaw || '').trim().toUpperCase();
      if (!mh || !mapMh || typeof mapMh !== 'object') return;
      let needVib = false;
      let needOil = false;
      Object.values(mapMh).forEach((raw) => {
        const reg = normalizarIntervencion(raw);
        if (!reg.seguimiento.activo || reg.seguimiento.estado === 'VALIDADO') return;
        if (reg.seguimiento.tecnica === 'vibraciones' || reg.seguimiento.tecnica === 'ambas') needVib = true;
        if (reg.seguimiento.tecnica === 'aceite' || reg.seguimiento.tecnica === 'ambas') needOil = true;
      });
      if (needVib || needOil) {
        asegurarFechasRemotas(mh, needVib && needOil ? 'ambas' : (needVib ? 'vibraciones' : 'aceite'));
      }
    });
  }

  async function registrarManual(mh, evItem) {
    const fecha = hoyIsoLocal();
    const ok = await confirmar({
      title: `Contar medición manual — ${mh}`,
      message: `Se sumará una medición de seguimiento con fecha ${formatearFechaCortaCL(fecha)} para "${evItem.tipo.etiqueta}". ¿Confirmar?`,
      confirmText: 'Sumar +1'
    });
    if (!ok) return;
    const reg = evItem.intervencion;
    const manuales = Array.from(new Set([...(reg.seguimiento.medicionesManuales || []), fecha])).sort();
    try {
      await update(ref(db, `${RUTA_INTERV}/${mh}/${reg.id}/seguimiento`), {
        medicionesManuales: manuales
      });
      if (window.MonconAudit && window.MonconAudit.log) {
        window.MonconAudit.log('intervenciones', 'contar_manual', mh, `${evItem.tipo.etiqueta} · ${fecha}`);
      }
      notify(`Medición manual sumada (${manuales.length} manuales).`, 'success');
    } catch (err) {
      notify(`No se pudo actualizar el seguimiento: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  async function validarCierre(mh, evItem) {
    const reg = evItem.intervencion;
    const anticipado = evItem.contadas < evItem.meta;
    const msg = anticipado
      ? `Lleva ${evItem.contadas} de ${evItem.meta} mediciones post-intervención. ¿Deseas cerrar el seguimiento igualmente y archivarlo como "Falla corregida" en el historial permanente de ${mh}?`
      : `Se completaron ${evItem.contadas}/${evItem.meta} mediciones tras "${evItem.tipo.etiqueta}". ¿Confirmas que la falla quedó corregida? El registro quedará guardado permanentemente en el historial.`;
    const ok = await confirmar({
      title: `Validar falla corregida — ${mh}`,
      message: msg,
      confirmText: 'Confirmar cierre'
    });
    if (!ok) return;
    const { nombre } = usuarioActual();
    try {
      await update(ref(db, `${RUTA_INTERV}/${mh}/${reg.id}/seguimiento`), {
        estado: 'VALIDADO',
        cerradoEn: hoyIsoLocal(),
        cerradoPor: nombre,
        notaCierre: `Validado con ${evItem.contadas}/${evItem.meta} mediciones post-intervención.`
      });
      if (window.MonconAudit && window.MonconAudit.log) {
        window.MonconAudit.log('intervenciones', 'validar_seguimiento', mh, `${evItem.tipo.etiqueta} · ${evItem.contadas}/${evItem.meta}`);
      }
      notify(`Seguimiento de ${mh} cerrado y archivado en el historial permanente.`, 'success');
    } catch (err) {
      notify(`No se pudo validar el cierre: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  async function extenderMeta(mh, evItem) {
    const reg = evItem.intervencion;
    const nuevaMeta = Math.min(20, evItem.meta + 2);
    try {
      await update(ref(db, `${RUTA_INTERV}/${mh}/${reg.id}/seguimiento`), {
        meta: nuevaMeta,
        estado: 'EN_SEGUIMIENTO'
      });
      if (window.MonconAudit && window.MonconAudit.log) {
        window.MonconAudit.log('intervenciones', 'extender_seguimiento', mh, `${evItem.tipo.etiqueta} · meta ${nuevaMeta}`);
      }
      notify(`Seguimiento extendido a ${nuevaMeta} mediciones.`, 'info');
    } catch (err) {
      notify(`No se pudo extender la meta: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  async function reabrirSeguimiento(mh, evItem) {
    const reg = evItem.intervencion;
    const ok = await confirmar({
      title: `Reabrir seguimiento — ${mh}`,
      message: `Volverá a aparecer como seguimiento emergente activo hasta alcanzar ${Math.max(evItem.contadas + 2, evItem.meta)} mediciones.`,
      confirmText: 'Reabrir'
    });
    if (!ok) return;
    const nuevaMeta = Math.max(evItem.contadas + 2, evItem.meta);
    try {
      await update(ref(db, `${RUTA_INTERV}/${mh}/${reg.id}/seguimiento`), {
        activo: true,
        estado: 'EN_SEGUIMIENTO',
        meta: nuevaMeta,
        cerradoEn: '',
        cerradoPor: '',
        notaCierre: ''
      });
      if (window.MonconAudit && window.MonconAudit.log) {
        window.MonconAudit.log('intervenciones', 'reabrir_seguimiento', mh, `${evItem.tipo.etiqueta} · meta ${nuevaMeta}`);
      }
      notify(`Seguimiento reabierto en ${mh}.`, 'info');
    } catch (err) {
      notify(`No se pudo reabrir: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  async function eliminarRegistro(mh, evItem) {
    const ok = await confirmar({
      title: `Eliminar intervención — ${mh}`,
      message: `Este registro es parte del historial permanente ("${evItem.tipo.etiqueta}" del ${formatearFechaCortaCL(evItem.intervencion.fecha)}). ¿Seguro que deseas eliminarlo?`,
      confirmText: 'Eliminar'
    });
    if (!ok) return;
    try {
      await remove(ref(db, `${RUTA_INTERV}/${mh}/${evItem.intervencion.id}`));
      if (window.MonconAudit && window.MonconAudit.log) {
        window.MonconAudit.log('intervenciones', 'eliminar_intervencion', mh, `${evItem.tipo.etiqueta} · ${evItem.intervencion.fecha}`);
      }
      notify('Intervención eliminada.', 'info');
    } catch (err) {
      notify(`No se pudo eliminar: ${(err && err.message) || 'error'}`, 'error');
    }
  }

  function renderBanner(mh, evEquipo, resumenPlanta) {
    if (!bannerEl) return;
    const editor = puedeEditar();
    const bloques = [];

    // 1) Alertas de seguimiento emergente activo para el equipo seleccionado
    if (mh && evEquipo.emergentesActivos.length) {
      const filas = evEquipo.emergentesActivos.map((it) => {
        const reg = it.intervencion;
        const fechasTxt = it.fechasContadas.length
          ? `Contadas: ${it.fechasContadas.map(formatearFechaCortaCL).join(', ')}`
          : 'Aún sin mediciones posteriores registradas';
        return `
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/80 bg-white/80 px-3 py-2 dark:border-amber-700/60 dark:bg-gray-950/60">
            <div class="min-w-0 space-y-0.5">
              <div class="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-950 dark:text-amber-100">
                <i class="fa-solid ${escapeHtml(it.tipo.icono)} text-amber-700 dark:text-amber-400" aria-hidden="true"></i>
                <span>${escapeHtml(it.tipo.etiqueta)}${reg.componente ? ` · ${escapeHtml(reg.componente)}` : ''}</span>
                <span class="mono font-normal text-amber-800 dark:text-amber-300">(${escapeHtml(formatearFechaCortaCL(reg.fecha))})</span>
                ${renderPasos(it.contadas, it.meta, it.fase)}
                <span class="mono rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:bg-amber-900/70 dark:text-amber-100">${it.contadas}/${it.meta}</span>
              </div>
              <p class="text-[11px] text-amber-900 dark:text-amber-200">${escapeHtml(it.mensajeEmergente)} <span class="opacity-80">(${escapeHtml(ETIQUETA_TECNICA[reg.seguimiento.tecnica] || 'Ambas')} · ${escapeHtml(fechasTxt)})</span></p>
            </div>
            ${editor ? `
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" data-int-act="manual" data-int-id="${escapeHtml(reg.id)}" class="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-600 dark:bg-gray-900 dark:text-amber-200 dark:hover:bg-amber-950">+1 medición manual</button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      bloques.push(`
        <div role="alert" class="space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-3.5 shadow-2xs dark:border-amber-600/70 dark:bg-amber-950/40">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-950 dark:text-amber-200">
              <i class="fa-solid fa-triangle-exclamation text-amber-700 dark:text-amber-400" aria-hidden="true"></i>
              <span>Debes realizar seguimiento como emergente — ${escapeHtml(mh)} (${evEquipo.emergentesActivos.length} pendiente${evEquipo.emergentesActivos.length === 1 ? '' : 's'})</span>
            </div>
            <a href="#${escapeHtml(prefijo)}Panel" class="text-[11px] font-semibold text-amber-900 underline hover:text-amber-950 dark:text-amber-300 dark:hover:text-amber-100">Ver historial completo</a>
          </div>
          <div class="space-y-1.5">${filas}</div>
        </div>
      `);
    }

    // 2) Alertas de meta cumplida (ej. 4/4) listas para confirmar cierre
    if (mh && evEquipo.listosParaCerrar.length) {
      const filas = evEquipo.listosParaCerrar.map((it) => {
        const reg = it.intervencion;
        return `
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-300/80 bg-white/85 px-3 py-2 dark:border-blue-700/60 dark:bg-gray-950/60">
            <div class="min-w-0 space-y-0.5">
              <div class="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-950 dark:text-blue-100">
                <i class="fa-solid fa-circle-check text-blue-700 dark:text-blue-400" aria-hidden="true"></i>
                <span>${escapeHtml(it.tipo.etiqueta)}${reg.componente ? ` · ${escapeHtml(reg.componente)}` : ''}</span>
                ${renderPasos(it.contadas, it.meta, it.fase)}
                <span class="mono rounded-full bg-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-950 dark:bg-blue-900/70 dark:text-blue-100">${it.contadas}/${it.meta} completado</span>
              </div>
              <p class="text-[11px] text-blue-900 dark:text-blue-200">${escapeHtml(it.mensajeEmergente)}</p>
            </div>
            ${editor ? `
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" data-int-act="validar" data-int-id="${escapeHtml(reg.id)}" class="rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500">Confirmar falla corregida</button>
                <button type="button" data-int-act="extender" data-int-id="${escapeHtml(reg.id)}" class="rounded-md border border-blue-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-900 transition hover:bg-blue-100 dark:border-blue-600 dark:bg-gray-900 dark:text-blue-200 dark:hover:bg-blue-950">Extender +2</button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      bloques.push(`
        <div role="status" class="space-y-2 rounded-lg border border-blue-400 bg-blue-50 p-3.5 shadow-2xs dark:border-blue-600/70 dark:bg-blue-950/40">
          <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-blue-950 dark:text-blue-200">
            <i class="fa-solid fa-clipboard-check text-blue-700 dark:text-blue-400" aria-hidden="true"></i>
            <span>Meta de seguimiento cumplida — ${escapeHtml(mh)}</span>
          </div>
          <div class="space-y-1.5">${filas}</div>
        </div>
      `);
    }

    // 3) Franja global de planta (visión compartida para todo el equipo)
    const pendientes = resumenPlanta.equiposPendientes;
    if (pendientes.length) {
      const limiteChips = plantaExpandida ? pendientes.length : 10;
      const visibles = pendientes.slice(0, limiteChips);
      const chips = visibles.map((eq) => {
        const it = eq.mejorItem;
        const esActivo = eq.activos > 0;
        const cls = esActivo
          ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60'
          : 'border-blue-400 bg-blue-100 text-blue-950 hover:bg-blue-200 dark:border-blue-600 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60';
        const actualCls = eq.mh === mh ? ' ring-2 ring-blue-600 dark:ring-blue-400' : '';
        return `<button type="button" data-int-mh="${escapeHtml(eq.mh)}" class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${cls}${actualCls}">
          <span class="mono font-bold">${escapeHtml(eq.mh)}</span>
          <span>${esActivo ? `${it.contadas}/${it.meta} emergente` : `${it.contadas}/${it.meta} por cerrar`}</span>
        </button>`;
      }).join('');
      const resto = pendientes.length - visibles.length;
      bloques.push(`
        <div class="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs dark:border-gray-800 dark:bg-gray-900/60">
          <span class="inline-flex items-center gap-1.5 font-semibold text-gray-800 dark:text-gray-200">
            <i class="fa-solid fa-bell text-amber-600 dark:text-amber-400" aria-hidden="true"></i>
            Seguimientos emergentes en planta (${resumenPlanta.totalEmergentesActivos} activos · ${resumenPlanta.totalListosParaCerrar} por cerrar):
          </span>
          <div class="flex flex-wrap items-center gap-1.5">${chips}</div>
          ${resto > 0 ? `<button type="button" data-int-expand="1" class="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400">Ver ${resto} más</button>` : ''}
        </div>
      `);
    }

    bannerEl.innerHTML = bloques.join('');

    bannerEl.querySelectorAll('button[data-int-mh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onSelectMh === 'function') onSelectMh(btn.dataset.intMh || '');
      });
    });
    const expBtn = bannerEl.querySelector('button[data-int-expand]');
    if (expBtn) {
      expBtn.addEventListener('click', () => {
        plantaExpandida = true;
        renderBanner(mh, evEquipo, resumenPlanta);
      });
    }
    bannerEl.querySelectorAll('button[data-int-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.intId;
        const evItem = evEquipo.items.find((x) => x.intervencion.id === id);
        if (!evItem) return;
        if (btn.dataset.intAct === 'manual') registrarManual(mh, evItem);
        else if (btn.dataset.intAct === 'validar') validarCierre(mh, evItem);
        else if (btn.dataset.intAct === 'extender') extenderMeta(mh, evItem);
      });
    });
  }

  function renderPanel(mh, evEquipo) {
    if (!panelEl) return;
    const editor = puedeEditar();
    const admin = esAdmin();
    if (mh && mh !== lastMhForm) {
      lastMhForm = mh;
      const sug = typeof getComponenteSugerido === 'function' ? String(getComponenteSugerido() || '').trim() : '';
      if (sug && !formComp) formComp = sug;
    }

    const filtrados = evEquipo.items.filter((it) => {
      if (filtroEstado === 'activos') return it.fase === 'EMERGENTE_ACTIVO';
      if (filtroEstado === 'listos') return it.fase === 'LISTO_PARA_CERRAR';
      if (filtroEstado === 'validados') return it.fase === 'VALIDADO';
      return true;
    });

    const inputCls = 'w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-50 dark:placeholder:text-gray-500';
    const labelCls = 'mb-1 block text-[11px] font-semibold text-gray-700 dark:text-gray-300';

    const optsTipos = TIPOS_INTERVENCION.map((t) => (
      `<option value="${escapeHtml(t.id)}"${t.id === formTipo ? ' selected' : ''}>${escapeHtml(t.etiqueta)}</option>`
    )).join('');

    const formHtml = editor && mh ? `
      <form id="${escapeHtml(prefijo)}Form" class="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3.5 dark:border-gray-800 dark:bg-gray-900/50">
        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div class="sm:col-span-2">
            <label for="${escapeHtml(prefijo)}Fecha" class="${labelCls}">Fecha</label>
            <input id="${escapeHtml(prefijo)}Fecha" type="date" value="${escapeHtml(formFecha)}" class="${inputCls}" required />
          </div>
          <div class="sm:col-span-4">
            <label for="${escapeHtml(prefijo)}Tipo" class="${labelCls}">Tipo de intervención</label>
            <select id="${escapeHtml(prefijo)}Tipo" class="${inputCls}">${optsTipos}</select>
          </div>
          <div class="sm:col-span-3">
            <label for="${escapeHtml(prefijo)}Comp" class="${labelCls}">Componente / posición</label>
            <input id="${escapeHtml(prefijo)}Comp" type="text" value="${escapeHtml(formComp)}" placeholder="Ej: Motor LA · Rod. 6318" class="${inputCls}" />
          </div>
          <div class="sm:col-span-3">
            <label for="${escapeHtml(prefijo)}Ot" class="${labelCls}">OT SAP (opcional)</label>
            <input id="${escapeHtml(prefijo)}Ot" type="text" value="${escapeHtml(formOt)}" placeholder="Ej: 40012345" class="${inputCls}" />
          </div>
        </div>
        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
          <div class="sm:col-span-6">
            <label for="${escapeHtml(prefijo)}Nota" class="${labelCls}">Detalle técnico / repuesto instalado</label>
            <input id="${escapeHtml(prefijo)}Nota" type="text" value="${escapeHtml(formNota)}" placeholder="Ej: Cambio rodamiento SKF 22224 + grasa LGMT2" class="${inputCls}" />
          </div>
          <div class="sm:col-span-2">
            <label for="${escapeHtml(prefijo)}Meta" class="${labelCls}">Mediciones seg.</label>
            <select id="${escapeHtml(prefijo)}Meta" class="${inputCls}"${formSegActivo ? '' : ' disabled'}>
              ${['2', '3', '4', '6', '8'].map((n) => `<option value="${n}"${n === formSegMeta ? ' selected' : ''}>${n} mediciones${n === '4' ? ' (recomend.)' : ''}</option>`).join('')}
            </select>
          </div>
          <div class="sm:col-span-2">
            <label for="${escapeHtml(prefijo)}Tec" class="${labelCls}">Técnica a contar</label>
            <select id="${escapeHtml(prefijo)}Tec" class="${inputCls}"${formSegActivo ? '' : ' disabled'}>
              <option value="vibraciones"${formSegTecnica === 'vibraciones' ? ' selected' : ''}>Vibraciones</option>
              <option value="aceite"${formSegTecnica === 'aceite' ? ' selected' : ''}>Aceite</option>
              <option value="ambas"${formSegTecnica === 'ambas' ? ' selected' : ''}>Ambas técnicas</option>
            </select>
          </div>
          <div class="sm:col-span-2">
            <button type="submit" class="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-blue-700">
              <i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>
              <span>Guardar</span>
            </button>
          </div>
        </div>
        <label for="${escapeHtml(prefijo)}SegActivo" class="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-gray-800 dark:text-gray-200">
          <input id="${escapeHtml(prefijo)}SegActivo" type="checkbox" class="tr-check"${formSegActivo ? ' checked' : ''} />
          <span>Activar seguimiento emergente post-intervención (el sistema avisará hasta completar las mediciones y confirmar cierre)</span>
        </label>
      </form>
    ` : (!mh
      ? '<p class="rounded-md border border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-400">Selecciona un equipo MH para registrar o revisar sus intervenciones permanentes.</p>'
      : '');

    const filtroBtn = (key, label, count) => {
      const active = filtroEstado === key;
      const cls = active
        ? 'border-blue-600 bg-blue-600 text-white'
        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800';
      return `<button type="button" data-int-filtro="${escapeHtml(key)}" aria-pressed="${active}" class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${cls}">${escapeHtml(label)} (${count})</button>`;
    };

    const listaHtml = !mh
      ? ''
      : (filtrados.length ? filtrados.map((it) => {
        const reg = it.intervencion;
        const chipCls = TONO_CHIP[it.tipo.tono] || TONO_CHIP.slate;
        let estadoBadge = '<span class="rounded-full border border-gray-300 bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">Historial permanente</span>';
        if (it.fase === 'EMERGENTE_ACTIVO') {
          estadoBadge = `<span class="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:border-amber-600 dark:bg-amber-950/70 dark:text-amber-200">${renderPasos(it.contadas, it.meta, it.fase)} Emergente ${it.contadas}/${it.meta}</span>`;
        } else if (it.fase === 'LISTO_PARA_CERRAR') {
          estadoBadge = `<span class="inline-flex items-center gap-1.5 rounded-full border border-blue-400 bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-950 dark:border-blue-600 dark:bg-blue-950/70 dark:text-blue-200">${renderPasos(it.contadas, it.meta, it.fase)} Listo ${it.contadas}/${it.meta}</span>`;
        } else if (it.fase === 'VALIDADO') {
          estadoBadge = `<span class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400 bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-200"><i class="fa-solid fa-check" aria-hidden="true"></i> Falla corregida · ${it.contadas}/${it.meta}</span>`;
        }

        const fechasTxt = it.fechasContadas.length
          ? it.fechasContadas.map(formatearFechaCortaCL).join(' · ')
          : '';
        const cierreTxt = it.fase === 'VALIDADO' && reg.seguimiento.cerradoEn
          ? `Cerrado el ${formatearFechaCortaCL(reg.seguimiento.cerradoEn)}${reg.seguimiento.cerradoPor ? ` por ${reg.seguimiento.cerradoPor}` : ''}`
          : '';

        return `
          <article class="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900/40 sm:flex-row sm:items-start sm:justify-between">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="mono text-xs font-bold text-gray-900 dark:text-gray-50">${escapeHtml(formatearFechaCortaCL(reg.fecha))}</span>
                <span class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${chipCls}">
                  <i class="fa-solid ${escapeHtml(it.tipo.icono)}" aria-hidden="true"></i>${escapeHtml(it.tipo.etiqueta)}
                </span>
                ${estadoBadge}
              </div>
              <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-700 dark:text-gray-300">
                ${reg.componente ? `<span><strong>Comp.:</strong> ${escapeHtml(reg.componente)}</span>` : ''}
                ${reg.otSap ? `<span class="mono"><strong>OT:</strong> ${escapeHtml(reg.otSap)}</span>` : ''}
                ${reg.autor ? `<span class="text-gray-500 dark:text-gray-400">Reg.: ${escapeHtml(reg.autor)}</span>` : ''}
                ${reg.seguimiento.activo ? `<span class="text-gray-500 dark:text-gray-400">Seg.: ${escapeHtml(ETIQUETA_TECNICA[reg.seguimiento.tecnica] || 'Ambas')}</span>` : ''}
              </div>
              ${reg.nota ? `<p class="text-xs text-gray-800 dark:text-gray-200">${escapeHtml(reg.nota)}</p>` : ''}
              ${fechasTxt ? `<p class="text-[11px] text-gray-600 dark:text-gray-400"><strong>Mediciones post-intervención:</strong> <span class="mono">${escapeHtml(fechasTxt)}</span></p>` : ''}
              ${cierreTxt ? `<p class="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">${escapeHtml(cierreTxt)}</p>` : ''}
            </div>
            <div class="flex shrink-0 flex-wrap items-center gap-1.5">
              ${typeof onGraficarDesde === 'function' ? `<button type="button" data-int-row-act="graficar" data-int-id="${escapeHtml(reg.id)}" class="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"><i class="fa-solid fa-chart-line mr-1" aria-hidden="true"></i>Graficar</button>` : ''}
              ${editor && it.fase === 'EMERGENTE_ACTIVO' ? `<button type="button" data-int-row-act="manual" data-int-id="${escapeHtml(reg.id)}" class="rounded-md border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200">+1 manual</button>` : ''}
              ${editor && (it.fase === 'LISTO_PARA_CERRAR' || it.fase === 'EMERGENTE_ACTIVO') ? `<button type="button" data-int-row-act="validar" data-int-id="${escapeHtml(reg.id)}" class="rounded-md ${it.fase === 'LISTO_PARA_CERRAR' ? 'bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600' : 'border border-emerald-400 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'} px-2 py-1 text-[11px] font-semibold transition">${it.fase === 'LISTO_PARA_CERRAR' ? 'Confirmar falla corregida' : 'Cerrar'}</button>` : ''}
              ${editor && it.fase === 'LISTO_PARA_CERRAR' ? `<button type="button" data-int-row-act="extender" data-int-id="${escapeHtml(reg.id)}" class="rounded-md border border-blue-300 bg-white px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-50 dark:border-blue-700 dark:bg-gray-900 dark:text-blue-300">+2 med.</button>` : ''}
              ${editor && it.fase === 'VALIDADO' ? `<button type="button" data-int-row-act="reabrir" data-int-id="${escapeHtml(reg.id)}" class="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">Reabrir</button>` : ''}
              ${admin ? `<button type="button" data-int-row-act="eliminar" data-int-id="${escapeHtml(reg.id)}" aria-label="Eliminar intervención" title="Eliminar (solo administrador)" class="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-gray-900 dark:text-rose-400 dark:hover:bg-rose-950/50"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>` : ''}
            </div>
          </article>
        `;
      }).join('') : '<p class="rounded-md border border-dashed border-gray-300 px-3 py-3 text-center text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">No hay intervenciones en este filtro para el equipo.</p>');

    panelEl.innerHTML = `
      <section id="${escapeHtml(prefijo)}Panel" class="space-y-4 rounded-lg border border-gray-200 bg-white p-5 shadow-2xs dark:border-gray-800 dark:bg-gray-950" aria-label="Historial permanente de intervenciones y seguimiento emergente">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-50">
              <i class="fa-solid fa-screwdriver-wrench mr-1.5 text-amber-600 dark:text-amber-400" aria-hidden="true"></i>
              Historial permanente de intervenciones y seguimiento emergente${mh ? ` · <span class="mono">${escapeHtml(mh)}</span>` : ''}
            </h2>
            <p class="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
              Cambios de rodamiento, preventivas, cambios de aceite o componente. Se guardan para siempre y todo el equipo ve los seguimientos emergentes (por defecto 4 mediciones).
            </p>
          </div>
          ${mh ? `
            <div class="flex flex-wrap items-center gap-1.5">
              ${filtroBtn('todas', 'Todas', evEquipo.items.length)}
              ${filtroBtn('activos', 'Emergentes', evEquipo.emergentesActivos.length)}
              ${filtroBtn('listos', 'Por cerrar', evEquipo.listosParaCerrar.length)}
              ${filtroBtn('validados', 'Validadas', evEquipo.validados.length)}
            </div>
          ` : ''}
        </div>
        ${formHtml}
        <div class="space-y-2">${listaHtml}</div>
      </section>
    `;

    const tipoSel = panelEl.querySelector(`#${prefijo}Tipo`);
    const fechaInp = panelEl.querySelector(`#${prefijo}Fecha`);
    const compInp = panelEl.querySelector(`#${prefijo}Comp`);
    const otInp = panelEl.querySelector(`#${prefijo}Ot`);
    const notaInp = panelEl.querySelector(`#${prefijo}Nota`);
    const segChk = panelEl.querySelector(`#${prefijo}SegActivo`);
    const metaSel = panelEl.querySelector(`#${prefijo}Meta`);
    const tecSel = panelEl.querySelector(`#${prefijo}Tec`);
    const formEl = panelEl.querySelector(`#${prefijo}Form`);

    if (fechaInp) fechaInp.addEventListener('change', () => { formFecha = fechaInp.value; });
    if (compInp) compInp.addEventListener('input', () => { formComp = compInp.value; });
    if (otInp) otInp.addEventListener('input', () => { formOt = otInp.value; });
    if (notaInp) notaInp.addEventListener('input', () => { formNota = notaInp.value; });
    if (metaSel) metaSel.addEventListener('change', () => { formSegMeta = metaSel.value; });
    if (tecSel) tecSel.addEventListener('change', () => { formSegTecnica = tecSel.value; });
    if (segChk) {
      segChk.addEventListener('change', () => {
        formSegActivo = segChk.checked;
        if (metaSel) metaSel.disabled = !formSegActivo;
        if (tecSel) tecSel.disabled = !formSegActivo;
      });
    }
    if (tipoSel) {
      tipoSel.addEventListener('change', () => {
        formTipo = tipoSel.value;
        const t = obtenerTipoIntervencion(formTipo);
        formSegActivo = t.seguimientoDefault;
        formSegMeta = String(t.metaDefault);
        formSegTecnica = t.tecnicaDefault;
        if (segChk) segChk.checked = formSegActivo;
        if (metaSel) {
          metaSel.value = formSegMeta;
          metaSel.disabled = !formSegActivo;
        }
        if (tecSel) {
          tecSel.value = formSegTecnica;
          tecSel.disabled = !formSegActivo;
        }
      });
    }

    if (formEl) {
      formEl.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (!mh) return;
        const fecha = (fechaInp && fechaInp.value) || hoyIsoLocal();
        const tipo = (tipoSel && tipoSel.value) || 'cambio_rodamiento';
        const componente = (compInp && compInp.value.trim()) || '';
        const otSap = (otInp && otInp.value.trim()) || '';
        const nota = (notaInp && notaInp.value.trim()) || '';
        const segActivo = Boolean(segChk && segChk.checked);
        const segMeta = Number((metaSel && metaSel.value) || 4);
        const segTec = (tecSel && tecSel.value) || 'ambas';
        const { nombre } = usuarioActual();
        const id = `INT-${Date.now()}`;
        const reg = normalizarIntervencion({
          id,
          mh,
          fecha,
          tipo,
          componente,
          otSap,
          nota,
          autor: nombre,
          creadoEn: new Date().toISOString(),
          seguimiento: {
            activo: segActivo,
            meta: segMeta,
            tecnica: segTec,
            estado: segActivo ? 'EN_SEGUIMIENTO' : 'SIN_SEGUIMIENTO',
            medicionesManuales: [],
            cerradoEn: '',
            cerradoPor: '',
            notaCierre: ''
          }
        }, id);

        try {
          await set(ref(db, `${RUTA_INTERV}/${mh}/${id}`), reg);
          if (window.MonconAudit && window.MonconAudit.log) {
            window.MonconAudit.log('intervenciones', 'registrar_intervencion', mh, `${obtenerTipoIntervencion(tipo).etiqueta} · ${fecha}${segActivo ? ` · seg ${segMeta}` : ''}`);
          }
          formOt = '';
          formNota = '';
          formComp = typeof getComponenteSugerido === 'function' ? String(getComponenteSugerido() || '').trim() : '';
          if (typeof onIntervencionGuardada === 'function') onIntervencionGuardada(reg);
          notify(
            segActivo
              ? `Intervención guardada permanentemente en ${mh}. Seguimiento emergente activo (0/${segMeta} mediciones).`
              : `Intervención guardada permanentemente en ${mh}.`,
            'success'
          );
        } catch (err) {
          console.error('Error guardando intervención:', err);
          notify(
            err && err.code === 'PERMISSION_DENIED'
              ? 'Firebase rechazó guardar la intervención. Verifica tu rol o publica firebase-rules.json.'
              : `No se pudo guardar la intervención: ${(err && err.message) || 'error'}`,
            'error'
          );
        }
      });
    }

    panelEl.querySelectorAll('button[data-int-filtro]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filtroEstado = btn.dataset.intFiltro || 'todas';
        renderPanel(mh, evEquipo);
      });
    });

    panelEl.querySelectorAll('button[data-int-row-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.intId;
        const evItem = evEquipo.items.find((x) => x.intervencion.id === id);
        if (!evItem) return;
        const act = btn.dataset.intRowAct;
        if (act === 'graficar' && typeof onGraficarDesde === 'function') {
          onGraficarDesde(evItem.intervencion.fecha);
          notify(`Gráfico filtrado desde ${formatearFechaCortaCL(evItem.intervencion.fecha)}.`, 'info');
        } else if (act === 'manual') registrarManual(mh, evItem);
        else if (act === 'validar') validarCierre(mh, evItem);
        else if (act === 'extender') extenderMeta(mh, evItem);
        else if (act === 'reabrir') reabrirSeguimiento(mh, evItem);
        else if (act === 'eliminar') eliminarRegistro(mh, evItem);
      });
    });
  }

  function render() {
    if (destruido) return;
    const mh = String((typeof getMhActual === 'function' ? getMhActual() : '') || '').trim().toUpperCase();
    const mapMh = mh ? (intervencionesPorMh[mh] || {}) : {};
    const evEquipo = evaluarIntervencionesEquipo(mapMh, mh ? fechasParaMh(mh) : {});
    const resumenPlanta = resumenSeguimientosPlanta(intervencionesPorMh, mapaFechasPlanta());
    renderBanner(mh, evEquipo, resumenPlanta);
    renderPanel(mh, evEquipo);
  }

  const unsub = onValue(
    ref(db, RUTA_INTERV),
    (snap) => {
      intervencionesPorMh = snap.val() || {};
      precargarFechasActivas();
      render();
    },
    (err) => {
      console.warn('No se pudo leer intervenciones permanentes:', err && err.message);
      render();
    }
  );

  // Render inicial inmediato mientras llega Firebase
  render();

  return {
    setMh(mh) {
      const clean = String(mh || '').trim().toUpperCase();
      if (clean) {
        formComp = typeof getComponenteSugerido === 'function' ? String(getComponenteSugerido() || '').trim() : '';
        asegurarFechasRemotas(clean, 'ambas');
      }
      render();
    },
    refrescarFechas(mh, fechas = {}) {
      const clean = String(mh || '').trim().toUpperCase();
      if (!clean) return;
      if (Array.isArray(fechas.fechasVib)) fechasVibCache[clean] = fechas.fechasVib.slice().sort();
      if (Array.isArray(fechas.fechasAceite)) fechasAceiteCache[clean] = fechas.fechasAceite.slice().sort();
      render();
    },
    obtenerIntervencionesEquipo(mh) {
      const clean = String(mh || '').trim().toUpperCase();
      return evaluarIntervencionesEquipo(clean ? (intervencionesPorMh[clean] || {}) : {}, clean ? fechasParaMh(clean) : {});
    },
    destruir() {
      destruido = true;
      if (typeof unsub === 'function') unsub();
    }
  };
}
