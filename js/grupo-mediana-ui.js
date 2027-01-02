// ============================================================================
// grupo-mediana-ui.js — Aviso informativo «Fuera de su grupo» en Mediciones TAG.
// ----------------------------------------------------------------------------
// Lee (solo lectura) las mediciones de todos los TAG con copia local de 6 h,
// prepara en pausas cortas los equipos que pueden ser del mismo grupo y muestra
// los puntos del registro abierto que superan la mediana de su grupo
// (reglas en js/grupo-mediana-core.js). No es una alarma: no cambia el estado,
// el veredicto ni los avisos A1/A2 de la página. Sin grupo válido no muestra nada.
// ============================================================================

import { sincronizarPorEquipo } from './rtdb-lectura.js?v=2027-01-01v1';
import {
  prepararEquipo,
  evaluarEquipoContraGrupo,
  puedeSerDelGrupo,
  lineaAvisoGrupo,
  notaAvisoGrupo
} from './grupo-mediana-core.js?v=2027-01-01v1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pausa = () => new Promise((r) => setTimeout(r, 0));

/** Registros de un TAG como los arma Mediciones TAG (objetos con id). */
function registrosDe(raw) {
  return Object.entries(raw && typeof raw === 'object' ? raw : {})
    .filter(([, x]) => x && typeof x === 'object')
    .map(([k, x]) => (x.id ? x : { ...x, id: k }));
}

/**
 * @param {{ contenedor: HTMLElement | null, ruta: string, getActivos: () => Record<string, any> }} o
 */
export function crearAvisoGrupo({ contenedor, ruta, getActivos }) {
  let nodo = null;
  let carga = null;
  /** @type {Map<string, { raw: any, eq: ReturnType<typeof prepararEquipo> }>} */
  const preparados = new Map();
  let turno = 0;
  /** @type {null | { mh: string, fecha: string, firma: string, miembros: number, lineas: string[], nota: string }} */
  let ultimo = null;

  function cargarNodo() {
    if (!carga) {
      // Copia local con sincronización incremental (solo registros nuevos por MH;
      // lectura completa 1 vez por semana). Misma copia que el portal y Seguimientos.
      carga = sincronizarPorEquipo({
        clave: 'rtdb_tag_sync_v1',
        ruta,
        mhsExtra: () => Object.keys((getActivos && getActivos()) || {}),
        alRecibir: (val) => { nodo = val || {}; },
        alError: () => { carga = null; }
      });
    }
    return carga;
  }

  function limpiar() {
    turno++;
    ultimo = null;
    if (contenedor) {
      contenedor.innerHTML = '';
      contenedor.classList.add('hidden');
    }
  }

  function pintar(r) {
    if (!contenedor) return;
    const filas = r.lineas.map((l) => `<li>${esc(l)}</li>`).join('');
    contenedor.innerHTML = `
      <div class="space-y-2 rounded-lg border border-blue-400 bg-blue-50 p-3.5 shadow-2xs dark:border-blue-600/70 dark:bg-blue-950/40">
        <div class="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-blue-950 dark:text-blue-200">
          <i class="fa-solid fa-layer-group text-blue-700 dark:text-blue-400" aria-hidden="true"></i>
          <span>Fuera de su grupo</span>
          <span class="mp-chip mp-chip--neutral normal-case">Informativo</span>
        </div>
        <ul class="list-disc space-y-1 pl-5 text-xs text-blue-950 dark:text-blue-100">${filas}</ul>
        <p class="text-[11px] text-blue-900 dark:text-blue-200">${esc(r.nota)}</p>
      </div>`;
    contenedor.classList.remove('hidden');
  }

  /**
   * Recalcula el aviso para el registro abierto. `historyList` es la del TAG abierto
   * (la que ve la página); los demás TAG salen de la copia del nodo.
   * @param {{ mh: string, historyList: Array<Record<string, any>>, fecha: string }} o
   */
  async function actualizar({ mh, historyList, fecha }) {
    limpiar();
    const t = turno;
    if (!mh || !fecha || !Array.isArray(historyList) || !historyList.length) return;
    try {
      await cargarNodo();
    } catch (_) { return; }
    if (t !== turno || !nodo) return;
    const activos = (typeof getActivos === 'function' && getActivos()) || {};
    const equipo = prepararEquipo({ mh, activo: activos[mh] || null, historyList });
    if (!equipo.firma || !equipo.series.some((s) => s.serie.some((p) => p.fecha === fecha))) return;
    const pares = [];
    let desde = performance.now();
    for (const [otro, raw] of Object.entries(nodo)) {
      if (otro === mh || !puedeSerDelGrupo(equipo.familia, activos[otro])) continue;
      let p = preparados.get(otro);
      if (!p || p.raw !== raw) {
        p = { raw, eq: prepararEquipo({ mh: otro, activo: activos[otro] || null, historyList: registrosDe(raw) }) };
        preparados.set(otro, p);
      }
      if (p.eq.firma === equipo.firma) pares.push(p.eq);
      if (performance.now() - desde > 25) {
        await pausa();
        if (t !== turno) return;
        desde = performance.now();
      }
    }
    const r = evaluarEquipoContraGrupo({ equipo, pares, fecha });
    if (t !== turno || !r.fuera.length) return;
    ultimo = {
      mh,
      fecha,
      firma: r.firma,
      miembros: r.miembros,
      lineas: r.fuera.map((p) => lineaAvisoGrupo(p)),
      nota: notaAvisoGrupo(r)
    };
    pintar(ultimo);
  }

  return {
    actualizar,
    limpiar,
    /** Último aviso mostrado (para el PDF), o null. */
    ultimo: () => ultimo
  };
}
