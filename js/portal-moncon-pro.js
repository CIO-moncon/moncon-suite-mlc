// ============================================================================
// Módulo Ejecutivo MONCON Pro — Portal (index.html)
// 1. Hoja de Vida 360° del Activo (buscador unificado por MH)
// 2. Detector automático de Bad Actors (equipos reincidentes)
// 3. Indicador de Fallas Evitadas (Valor del MONCON)
// ============================================================================

import { normalizarCodigoMh } from './equipos-maestro.js?v=2026-12-26r31';
import { calcularRoiFallasEvitadas } from './confiabilidad-core.js?v=2026-12-28c';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
// Buscador 360° (MiniSearch, ~19 KB gzip): se descarga al enfocar o tocar el buscador, no al abrir el portal.
let buscador = null;
let cargaBuscador = null;
function cargarBuscador() {
  if (!cargaBuscador) {
    cargaBuscador = import('./buscador-equipos.js?v=2026-12-30v1')
      .then((m) => { buscador = m; return m; })
      .catch((e) => { cargaBuscador = null; throw e; });
  }
  return cargaBuscador;
}
import { suscribirResumenEquipos, suscribirKpisPortal } from './rtdb-lectura.js?v=2026-12-30v2';
import { debounce, escapeHtml as esc } from './utils.js?v=2026-12-22f';
// Igual que rtdb-lectura.js: firebase-config.js no lleva ?v= (misma instancia de la app).
import { db, ref, get, query, orderByChild, startAt } from './firebase-config.js';

const COL = CONFIG_PLANTA.firebase.colecciones;
const MH_RE = CONFIG_PLANTA.firebase.reglaMh.expresion || /^MH\d{3,6}[A-Z]?$/;

const data = {
  activos: {},
  hallazgos: {},
  ciclosCfg: {},
  dynamox: {},
  informes: {},
  resumen: {}
};

// Índice de búsqueda: equipos_resumen_v1 (en vivo) + catálogo de planta.
let indiceCache = null;
function indiceEquipos(b) {
  if (!indiceCache) {
    indiceCache = b.construirIndiceEquipos({
      equiposResumen: data.resumen,
      catalogo: CONFIG_PLANTA.areaPorEquipo || {},
      activos: data.activos
    });
  }
  return indiceCache;
}

// esc centralizado en ./utils.js

function mountPortalWidgets() {
  if (document.getElementById('monconProSection')) return;

  const slot = document.getElementById('portalSearchSlot');
  const main = document.querySelector('main') || document.body;
  const firstSection = main.querySelector('section');

  const section = document.createElement('section');
  section.id = 'monconProSection';
  section.className = 'mp-card portal-search-bar';
  section.innerHTML = `
    <div class="flex items-center gap-2 shrink-0">
      <span class="w-8 h-8 rounded-md flex items-center justify-center bg-sky-500/15 text-[var(--mp-accent-text)] border border-sky-500/30">
        <i class="fa-solid fa-magnifying-glass-chart text-xs" aria-hidden="true"></i>
      </span>
      <div class="leading-tight">
        <div class="text-xs font-extrabold uppercase tracking-wider text-[var(--mp-text)]">Buscador 360°</div>
        <div class="text-[10px] text-[var(--mp-text-muted)]">Abrir hoja de vida del equipo</div>
      </div>
    </div>
    <div class="portal-search-bar__field">
      <label for="proMhSearch" class="sr-only">Buscar equipo MH para abrir su Centro 360°</label>
      <input id="proMhSearch" type="text" autocomplete="off" placeholder="Buscar equipo (ej. 2712, MH-2712 o 5101)…"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="proMhResults"
        class="w-full rounded-md bg-[var(--mp-surface-2)] border border-[var(--mp-border)] px-3 py-2 text-xs font-bold uppercase text-[var(--mp-text)] focus:outline-hidden focus:border-sky-500" />
      <div id="proMhResults" role="listbox" aria-label="Equipos encontrados" class="hidden absolute left-0 right-0 top-full mt-1 z-40 max-h-56 overflow-y-auto rounded-md bg-white border border-slate-300 shadow-xl divide-y divide-slate-100"></div>
      <p id="proMhStatus" class="sr-only" role="status" aria-live="polite"></p>
    </div>
    <div class="portal-search-bar__stats shrink-0" title="Mismo cálculo que Confiabilidad (últimos 365 días): hallazgos cerrados marcados como falla evitada, o críticos/altos cerrados que no se marcaron como falsa alarma">
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 font-semibold text-[11px]">
        <i class="fa-solid fa-shield-halved" aria-hidden="true"></i>
        <span>Fallas evitadas: <strong id="proAvoidedCount" class="tabular-nums">—</strong> (<span id="proAvoidedHours" class="tabular-nums">—</span>)</span>
      </span>
    </div>
  `;

  if (slot) {
    slot.replaceWith(section);
  } else if (firstSection && firstSection.parentNode) {
    firstSection.insertAdjacentElement('afterend', section);
  } else {
    main.prepend(section);
  }

  // Modal Hoja de Vida 360°
  const modal = document.createElement('div');
  modal.id = 'proAsset360Modal';
  modal.className = 'fixed inset-0 z-[85] hidden bg-gray-950/75 backdrop-blur-xs flex items-center justify-center p-4';
  modal.innerHTML = `
    <div class="tr-legado bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-50 rounded-lg max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl" onclick="event.stopPropagation()">
      <div class="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
        <div class="min-w-0">
          <h3 id="pro360Title" class="text-base font-semibold text-gray-900 dark:text-gray-50 truncate">Hoja de vida 360°</h3>
          <p id="pro360Sub" class="text-xs text-gray-600 dark:text-gray-400 truncate"></p>
        </div>
        <button id="pro360Close" type="button" aria-label="Cerrar" class="w-8 h-8 rounded-md border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200 flex items-center justify-center">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
      <div id="pro360Body" class="tr-legado p-5 overflow-y-auto space-y-4 text-xs"></div>
    </div>
  `;
  modal.addEventListener('click', () => modal.classList.add('hidden'));
  document.body.appendChild(modal);
  document.getElementById('pro360Close').addEventListener('click', () => modal.classList.add('hidden'));

  // Eventos buscador 360° (índice MiniSearch + teclado: ↑ ↓ Enter Esc)
  const input = document.getElementById('proMhSearch');
  const results = document.getElementById('proMhResults');
  const estado = document.getElementById('proMhStatus');
  let opciones = [];
  let activa = -1;

  const cerrar = () => {
    results.classList.add('hidden');
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    activa = -1;
  };
  const marcar = (idx) => {
    activa = idx;
    Array.from(results.children).forEach((el, i) => {
      const sel = i === idx;
      el.setAttribute('aria-selected', sel ? 'true' : 'false');
      el.classList.toggle('bg-blue-50', sel);
    });
    if (idx >= 0 && results.children[idx]) {
      input.setAttribute('aria-activedescendant', results.children[idx].id);
      results.children[idx].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };
  const abrir = async (mh) => {
    const url = (buscador || await cargarBuscador()).urlCentro360(mh);
    if (!url) return;
    cerrar();
    input.value = mh;
    window.location.href = url;
  };

  input.addEventListener('focus', () => { cargarBuscador().catch(() => {}); }, { once: true });
  input.addEventListener('pointerdown', () => { cargarBuscador().catch(() => {}); }, { once: true });
  input.addEventListener('input', debounce(async () => {
    let b;
    try { b = buscador || await cargarBuscador(); } catch (err) {
      if (estado) estado.textContent = 'No se pudo cargar el buscador; revisa la conexión.';
      console.warn('Buscador 360°:', err);
      return;
    }
    opciones = b.buscarEquipos(indiceEquipos(b), input.value, 10);
    if (!opciones.length) {
      results.innerHTML = '';
      cerrar();
      if (estado) estado.textContent = (input.value || '').trim().length >= 2 ? 'Sin equipos que coincidan.' : '';
      return;
    }
    results.innerHTML = '';
    opciones.forEach((op, i) => {
      const item = document.createElement('div');
      item.id = `proMhOpt${i}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      item.className = 'w-full text-left px-3 py-2 cursor-pointer hover:bg-blue-50 flex items-center justify-between gap-2';
      item.innerHTML = `
        <div class="min-w-0">
          <div class="font-bold text-slate-900 text-xs">${esc(op.mh)}</div>
          <div class="text-[11px] text-slate-500 truncate">${esc(op.enIndice ? (op.descripcion || 'Abrir centro 360°') : 'Abrir Centro 360° de este código')}</div>
        </div>
        <span class="text-[10px] px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700 shrink-0">${esc(op.area || '—')}</span>
      `;
      item.addEventListener('mousedown', (e) => e.preventDefault());
      item.addEventListener('click', () => abrir(op.mh));
      results.appendChild(item);
    });
    results.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
    marcar(0);
    if (estado) estado.textContent = `${opciones.length} equipo${opciones.length === 1 ? '' : 's'}. Usa flechas y Enter para abrir el Centro 360°.`;
  }, 120));

  input.addEventListener('keydown', (e) => {
    const abierta = !results.classList.contains('hidden') && opciones.length > 0;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!abierta) { input.dispatchEvent(new Event('input')); return; }
      marcar((activa + 1) % opciones.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (abierta) marcar(activa <= 0 ? opciones.length - 1 : activa - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (abierta && activa >= 0) { abrir(opciones[activa].mh); return; }
      cargarBuscador().then((b) => {
        const directo = b.buscarEquipos(indiceEquipos(b), input.value, 1)[0];
        if (directo) abrir(directo.mh);
      }).catch(() => {});
    } else if (e.key === 'Escape') {
      if (abierta) { e.preventDefault(); cerrar(); }
    }
  });
  input.addEventListener('blur', () => setTimeout(cerrar, 120));

  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !results.contains(e.target)) {
      cerrar();
    }
  });
}

function openAsset360(mh) {
  const modal = document.getElementById('proAsset360Modal');
  const title = document.getElementById('pro360Title');
  const sub = document.getElementById('pro360Sub');
  const body = document.getElementById('pro360Body');

  const act = data.activos[mh] || {};
  const cfg = data.ciclosCfg[mh] || {};
  const hallazgosEq = Object.values(data.hallazgos || {})
    .filter((h) => h && String(h.equipo || '').toUpperCase() === mh)
    .sort((a, b) => (b.creadoEn || 0) - (a.creadoEn || 0));

  const dynamoxEq = Object.values(data.dynamox || {})
    .filter((s) => s && String(s.equipo || s.mh || '').toUpperCase() === mh);

  const informesEq = Object.values(data.informes || {})
    .filter((inf) => inf && String(inf.equipo || inf.mh || '').toUpperCase() === mh);

  title.textContent = `${mh} — ${act.descripcion || act.tipo || 'Hoja de vida 360°'}`;
  sub.textContent = `Área: ${act.area || cfg.areaReal || '—'} · Ciclo: ${cfg.cycleDays || 30} días · Criticidad: ${act.criticidad || '—'}`;

  const hallHtml = hallazgosEq.length
    ? hallazgosEq.slice(0, 8).map((h) => `
        <div class="rounded-md bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-2.5 flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="font-semibold text-gray-900 dark:text-gray-100">${esc(h.criticidad || 'ALERTA')} · ${esc(h.estado || h.condicion || 'ACTIVO')} <span class="text-gray-500 dark:text-gray-400 font-normal">(${esc(h.fecha || '—')})</span></div>
            <p class="text-gray-700 dark:text-gray-300 mt-0.5">${esc(h.descripcion || h.sintoma || '')}</p>
          </div>
          ${h.foto ? `<a href="${esc(h.foto)}" target="_blank" rel="noopener" class="shrink-0 text-blue-700 dark:text-blue-400 hover:underline text-[11px]">Ver foto</a>` : ''}
        </div>
      `).join('')
    : '<p class="text-gray-600 dark:text-gray-400">Sin hallazgos registrados para este equipo.</p>';

  body.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div class="rounded-md bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-3">
        <div class="text-[10px] text-gray-600 dark:text-gray-400">Hallazgos</div>
        <div class="text-lg font-semibold text-gray-900 dark:text-gray-50">${hallazgosEq.length}</div>
      </div>
      <div class="rounded-md bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-3">
        <div class="text-[10px] text-gray-600 dark:text-gray-400">Sensores Dynamox</div>
        <div class="text-lg font-semibold text-blue-700 dark:text-blue-400">${dynamoxEq.length}</div>
      </div>
      <div class="rounded-md bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-3">
        <div class="text-[10px] text-gray-600 dark:text-gray-400">Informes OM</div>
        <div class="text-lg font-semibold text-indigo-700 dark:text-indigo-400">${informesEq.length}</div>
      </div>
      <div class="rounded-md bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-3">
        <div class="text-[10px] text-gray-600 dark:text-gray-400">Último ciclo</div>
        <div class="text-sm font-semibold text-emerald-700 dark:text-emerald-400 mt-1">${esc((cfg.ultimoCiclo && cfg.ultimoCiclo.pms) || '—')}</div>
      </div>
    </div>

    <div class="space-y-2">
      <h4 class="text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">Historial de Hallazgos (${hallazgosEq.length})</h4>
      ${hallHtml}
    </div>
  `;

  modal.classList.remove('hidden');
}

function renderMonconProAnalytics() {
  const allH = Object.values(data.hallazgos || {}).filter((h) => h && h.equipo);

  // 1. Bad Actors (>= 2 hallazgos en el mismo MH)
  const byEq = {};
  allH.forEach((h) => {
    const eq = String(h.equipo).toUpperCase();
    if (!MH_RE.test(eq)) return;
    if (!byEq[eq]) byEq[eq] = [];
    byEq[eq].push(h);
  });

  const badActors = Object.entries(byEq)
    .filter(([, list]) => list.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 4);

  const baCount = document.getElementById('proBadActorsCount');
  const baList = document.getElementById('proBadActorsList');
  if (baCount) baCount.textContent = `${badActors.length} equipo${badActors.length === 1 ? '' : 's'}`;
  if (baList) {
    if (!badActors.length) {
      baList.innerHTML = '<p class="text-[11px] text-slate-400">Sin equipos reincidentes (≥ 2 hallazgos) por el momento.</p>';
    } else {
      baList.innerHTML = '';
      badActors.forEach(([eq, list]) => {
        const last = list[list.length - 1] || {};
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'w-full text-left rounded-md bg-gray-50 dark:bg-gray-900 hover:bg-rose-50 dark:hover:bg-rose-500/15 border border-gray-200 dark:border-gray-800 px-2.5 py-1.5 flex items-center justify-between gap-2 transition';
        row.innerHTML = `
          <div class="min-w-0">
            <span class="font-semibold text-gray-900 dark:text-gray-50">${esc(eq)}</span>
            <span class="text-[11px] text-gray-600 dark:text-gray-400 ml-1.5 truncate">${esc(last.area || '')}</span>
          </div>
          <span class="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-sm bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300">${list.length} hallazgos</span>
        `;
        row.addEventListener('click', () => openAsset360(eq));
        baList.appendChild(row);
      });
    }
  }

  // 2. "Fallas evitadas" se calcula aparte (cargarFallasEvitadas): consulta
  // propia de 365 días, una vez por carga, con caché en sessionStorage.
}

let fallasEvitadasCalculadas = false;
const DIAS_VENTANA_FALLAS_EVITADAS = 365; // periodo por defecto de Confiabilidad

// Solo los campos que usa calcularRoiFallasEvitadas (totalCasos/totalHoras).
const CAMPOS_FALLAS_EVITADAS = ['equipo', 'mh', 'severidad', 'criticidad', 'prioridad', 'estado', 'status', 'condicion', 'fallaEvitada',
  'resultadoIntervencion', 'horasEvitadas', 'area', 'fechaDeteccion', 'fechaResuelto'];
const CLAVE_SESION_FALLAS = 'moncon_portal_fallas_evitadas_v1';

function fechaLocalIso(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Deja en cada hallazgo solo los campos del cálculo (lo que se guarda en sessionStorage). */
export function proyectarHallazgosFallas(val) {
  const out = [];
  for (const h of (Array.isArray(val) ? val : Object.values(val || {}))) {
    if (!h || typeof h !== 'object') continue;
    const p = {};
    for (const c of CAMPOS_FALLAS_EVITADAS) if (h[c] !== undefined && h[c] !== null && h[c] !== '') p[c] = h[c];
    out.push(p);
  }
  return out;
}

let lecturaFallasEvitadas = null; // una sola lectura por carga de página

/**
 * Hallazgos de los últimos `dias` (solo lectura): sessionStorage si ya se leyó hoy
 * en esta pestaña; si no, una consulta acotada orderByChild('fechaDeteccion') +
 * startAt(desde). Devuelve la lista proyectada o lanza si la lectura falla.
 */
export async function leerHallazgosFallasEvitadas({
  ahora = Date.now(),
  dias = DIAS_VENTANA_FALLAS_EVITADAS,
  nodo = COL.hallazgos || 'moncon_hallazgos_v4',
  almacen = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
  leer = (n, desde) => get(query(ref(db, n), orderByChild('fechaDeteccion'), startAt(desde))).then((s) => s.val())
} = {}) {
  const desde = fechaLocalIso(ahora - dias * 86400000);
  try {
    const c = JSON.parse((almacen && almacen.getItem(CLAVE_SESION_FALLAS)) || 'null');
    if (c && c.nodo === nodo && c.desde === desde && Array.isArray(c.hallazgos)) return c.hallazgos;
  } catch (_) { /* copia dañada: se vuelve a leer */ }
  const hallazgos = proyectarHallazgosFallas(await leer(nodo, desde));
  try { if (almacen) almacen.setItem(CLAVE_SESION_FALLAS, JSON.stringify({ nodo, desde, hallazgos })); } catch (_) { /* cuota llena */ }
  return hallazgos;
}

/** Pinta "Fallas evitadas" con el cálculo de Confiabilidad; "—" si la lectura falla. */
async function cargarFallasEvitadas() {
  if (!lecturaFallasEvitadas) lecturaFallasEvitadas = leerHallazgosFallasEvitadas();
  let fe = null;
  let fallo = false;
  try {
    fe = fallasEvitadasPortal(await lecturaFallasEvitadas) || { totalCasos: 0, totalHoras: 0 };
  } catch (err) {
    fallo = true;
    console.warn('Fallas evitadas: no se pudieron leer los hallazgos', err);
  }
  fallasEvitadasCalculadas = true;
  const avCount = document.getElementById('proAvoidedCount');
  const avHours = document.getElementById('proAvoidedHours');
  if (avCount) avCount.textContent = fallo ? '—' : String(fe.totalCasos);
  if (avHours) avHours.textContent = fallo ? '—' : `${fe.totalHoras} h`;
}

/**
 * Fallas evitadas del portal con el cálculo de Confiabilidad. El equipo se
 * normaliza con normalizarCodigoMh y la severidad sale de severidad, criticidad
 * o prioridad (sin tildes). Devuelve null si no hay hallazgos con MH.
 */
export function fallasEvitadasPortal(hallazgos = [], { ahora = Date.now(), dias = DIAS_VENTANA_FALLAS_EVITADAS } = {}) {
  const d = new Date(ahora - dias * 86400000);
  const desde = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sinTilde = (v) => String(v || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const lista = (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || {}))
    .filter((h) => h && typeof h === 'object')
    .map((h) => ({ ...h, equipo: normalizarCodigoMh(h.equipo || h.mh), severidad: sinTilde(h.severidad || h.criticidad || h.prioridad) }))
    .filter((h) => h.equipo && !(h.fechaDeteccion && String(h.fechaDeteccion).slice(0, 10) < desde));
  if (!lista.length) return null;
  return calcularRoiFallasEvitadas(lista);
}

function startMonconPro() {
  mountPortalWidgets();
  cargarFallasEvitadas();
  // Prioridad 2 (ancho de banda): solo escuchamos el nodo resumen liviano kpis_portal_v1.
  // Reutiliza la misma suscripción compartida que el portal (0 lecturas extra).
  suscribirKpisPortal((val) => {
    const k = val || {};
    const avCount = document.getElementById('proAvoidedCount');
    const avHours = document.getElementById('proAvoidedHours');
    // kpis_portal_v1.fallasEvitadas/horasEvitadas solo como valor inicial: cuando la
    // lectura de hallazgos termina (bien o con "—"), manda esa (no se pisa con otra regla).
    if (fallasEvitadasCalculadas) return;
    if (avCount && k.fallasEvitadas !== undefined) avCount.textContent = String(k.fallasEvitadas);
    if (avHours && k.horasEvitadas !== undefined) avHours.textContent = `${k.horasEvitadas} h`;
  });

  // Diferimos equipos_resumen_v1 hasta que el usuario enfoque el buscador 360°;
  // mientras tanto el buscador responde al instante usando CONFIG_PLANTA.areaPorEquipo.
  let resumenIniciado = false;
  const input = document.getElementById('proMhSearch');
  const activarResumen = () => {
    if (resumenIniciado) return;
    resumenIniciado = true;
    suscribirResumenEquipos((val) => {
      data.resumen = val || {};
      indiceCache = null;
      renderMonconProAnalytics();
    });
  };
  if (input) {
    input.addEventListener('focus', activarResumen, { once: true });
  }
}

if (window.MonconAuth && window.MonconAuth.user) {
  startMonconPro();
} else {
  document.addEventListener('moncon-auth-ready', startMonconPro, { once: true });
}
