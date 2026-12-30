// @ts-check
// ============================================================================
// arbol-activos-core.js — Jerarquía Faena > Área > Equipo > Componente (puro)
// ----------------------------------------------------------------------------
// Idea tomada de ThingsBoard / OpenRemote (Apache-2.0): ver la planta como un
// árbol de activos. Solo lee; no escribe nada en la base.
// ============================================================================

import { CONFIG_PLANTA, normalizarAreaPlanta } from './config-planta.js?v=2026-12-30v1';

const ORDEN_NIVEL = { CRITICO: 4, ALERTA: 3, PRECAUCION: 2, NORMAL: 1, SIN_DATO: 0 };

/**
 * Nivel del semáforo a partir de un texto libre de criticidad/estado.
 * @param {unknown} v
 * @returns {Moncon.Nivel}
 */
export function nivelDeTexto(v) {
  const s = String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (/CRITIC|INACEPT|P1\b|ROJO/.test(s)) return 'CRITICO';
  if (/ALERT|INSATISF|P2\b|AMARILL|AMBAR/.test(s)) return 'ALERTA';
  if (/PRECAU|P3\b|SATISF/.test(s)) return 'PRECAUCION';
  if (/NORMAL|BUENO|OK|VERDE/.test(s)) return 'NORMAL';
  return 'SIN_DATO';
}

const peor = (a, b) => ((ORDEN_NIVEL[a] || 0) >= (ORDEN_NIVEL[b] || 0) ? a : b);

function listaComponentes(act) {
  const c = act && act.componentes;
  const arr = Array.isArray(c) ? c : (c && typeof c === 'object' ? Object.values(c) : []);
  return arr.map((x) => (typeof x === 'string' ? { nombre: x } : x))
    .filter((x) => x && (x.nombre || x.tag || x.codigo))
    .map((x) => ({ nombre: String(x.nombre || x.tag || x.codigo), nivel: nivelDeTexto(x.estado || x.criticidad || x.nivel) }));
}

/**
 * @param {{ activos?: object, resumen?: object, faena?: string }} p
 * @returns {{ faena: string, nivel: string, totalEquipos: number, areas: Array }}
 */
export function construirArbol({ activos = {}, resumen = {}, faena = (CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.faena) || 'Faena' } = {}) {
  const equipos = new Map();
  const tocar = (mhRaw) => {
    const mh = String(mhRaw || '').trim().toUpperCase();
    if (!mh) return null;
    if (!equipos.has(mh)) equipos.set(mh, { mh, nombre: '', area: '', nivel: 'SIN_DATO', ultimaMedicion: '', critico: false, componentes: [] });
    return equipos.get(mh);
  };
  for (const [k, a] of Object.entries(activos || {})) {
    if (!a || typeof a !== 'object') continue;
    const e = tocar(a.mh || k);
    if (!e) continue;
    e.nombre = String(a.descripcion || a.nombre || e.nombre || '');
    e.area = a.area || a.areaReal || e.area;
    e.nivel = peor(e.nivel, nivelDeTexto(a.criticidad || a.estado));
    e.critico = e.critico || a.critico === true;
    e.componentes = listaComponentes(a);
  }
  for (const [k, r] of Object.entries(resumen || {})) {
    if (!r || typeof r !== 'object') continue;
    const e = tocar(r.mh || k);
    if (!e) continue;
    if (!e.area) e.area = r.area || r.areaReal || '';
    if (r.ultimaMedicion && String(r.ultimaMedicion) > String(e.ultimaMedicion)) e.ultimaMedicion = String(r.ultimaMedicion).slice(0, 10);
    if (r.ultimoNivel) e.nivel = peor(e.nivel, nivelDeTexto(r.ultimoNivel));
    e.critico = e.critico || r.critico === true;
  }

  const catalogo = new Map((CONFIG_PLANTA.areas || []).map((a) => [a.codigo, a]));
  const areas = new Map();
  for (const e of equipos.values()) {
    const area = normalizarAreaPlanta(e.area || '', e.mh) || 'SIN ÁREA';
    if (!areas.has(area)) {
      /** @type {Record<string, any>} */
      const cat = catalogo.get(area) || {};
      areas.set(area, { area, proceso: cat.proceso || '', nivel: 'SIN_DATO', conteo: { CRITICO: 0, ALERTA: 0, PRECAUCION: 0, NORMAL: 0, SIN_DATO: 0 }, equipos: [] });
    }
    const g = areas.get(area);
    g.equipos.push({ ...e, area });
    g.conteo[e.nivel] += 1;
    g.nivel = peor(g.nivel, e.nivel);
  }
  const lista = Array.from(areas.values());
  for (const g of lista) g.equipos.sort((a, b) => (ORDEN_NIVEL[b.nivel] - ORDEN_NIVEL[a.nivel]) || a.mh.localeCompare(b.mh, 'es', { numeric: true }));
  lista.sort((a, b) => Number(a.area === 'SIN ÁREA') - Number(b.area === 'SIN ÁREA') || a.area.localeCompare(b.area, 'es', { numeric: true }));
  return {
    faena,
    nivel: lista.reduce((n, g) => peor(n, g.nivel), 'SIN_DATO'),
    totalEquipos: equipos.size,
    areas: lista
  };
}

/** Filtra el árbol por texto (MH, nombre, componente o área). */
export function filtrarArbol(arbol, texto) {
  const q = String(texto || '').trim().toUpperCase();
  if (!q) return arbol;
  const areas = arbol.areas.map((g) => {
    if (g.area.toUpperCase().includes(q)) return g;
    const equipos = g.equipos.filter((e) => e.mh.includes(q) || e.nombre.toUpperCase().includes(q)
      || e.componentes.some((c) => c.nombre.toUpperCase().includes(q)));
    return equipos.length ? { ...g, equipos } : null;
  }).filter(Boolean);
  return { ...arbol, areas };
}
