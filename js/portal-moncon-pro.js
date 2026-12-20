// ============================================================================
// Módulo Ejecutivo MONCON Pro — Portal (index.html)
// 1. Hoja de Vida 360° del Activo (buscador unificado por MH)
// 2. Detector automático de Bad Actors (equipos reincidentes)
// 3. Indicador de Fallas Evitadas (Valor del MONCON)
// ============================================================================

import { db, ref, onValue } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-17x';
import { construirIndiceEquipos, buscarEquipos, urlCentro360 } from './buscador-equipos.js?v=2026-12-19a';
import { suscribirResumenEquipos } from './rtdb-lectura.js?v=2026-12-19x';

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
function indiceEquipos() {
  if (!indiceCache) {
    indiceCache = construirIndiceEquipos({
      equiposResumen: data.resumen,
      catalogo: CONFIG_PLANTA.areaPorEquipo || {},
      activos: data.activos
    });
  }
  return indiceCache;
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mountPortalWidgets() {
  if (document.getElementById('monconProSection')) return;

  // Insertar justo después del primer <section> principal del portal
  const main = document.querySelector('main') || document.body;
  const firstSection = main.querySelector('section');

  const section = document.createElement('section');
  section.id = 'monconProSection';
  section.className = 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-5 mb-2';
  section.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <!-- 1. Buscador 360° Hoja de Vida -->
      <div class="glass-card mp-card rounded-2xl bg-white border border-slate-200 p-4 text-slate-800 shadow-sm flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <h3 class="text-xs font-bold uppercase tracking-wider text-blue-700">
              <i class="fa-solid fa-magnifying-glass-chart mr-1.5"></i>Hoja de Vida 360° del Equipo
            </h3>
            <span class="text-[10px] text-slate-500">Vista unificada</span>
          </div>
          <p class="text-[11px] text-slate-500 mb-2.5">Busca un equipo MH y abre su Centro 360°: ciclo, hallazgos, sensores Dynamox, informes OM y RUL.</p>
          <div class="relative">
            <label for="proMhSearch" class="sr-only">Buscar equipo MH para abrir su Centro 360°</label>
            <input id="proMhSearch" type="text" autocomplete="off" placeholder="Buscar MH (ej. 2712, MH-2712 o 5101)..."
              role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="proMhResults"
              class="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-bold uppercase text-slate-900 focus:outline-none focus:border-blue-500" />
            <div id="proMhResults" role="listbox" aria-label="Equipos encontrados" class="hidden absolute left-0 right-0 top-full mt-1 z-40 max-h-56 overflow-y-auto rounded-xl bg-white border border-slate-300 shadow-xl divide-y divide-slate-100"></div>
            <p id="proMhStatus" class="sr-only" role="status" aria-live="polite"></p>
          </div>
        </div>
      </div>

      <!-- 2. Top Bad Actors (Equipos Reincidentes) -->
      <div class="glass-card mp-card rounded-2xl bg-white border border-rose-200 p-4 text-slate-800 shadow-sm">
        <div class="flex items-center justify-between gap-2 mb-2">
          <h3 class="text-xs font-bold uppercase tracking-wider text-rose-700">
            <i class="fa-solid fa-fire-flame-curved mr-1.5"></i>Bad Actors (Reincidentes)
          </h3>
          <span id="proBadActorsCount" class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">—</span>
        </div>
        <div id="proBadActorsList" class="space-y-1.5 text-xs text-slate-600">Analizando reincidencia...</div>
      </div>

      <!-- 3. Valor MONCON: Fallas Evitadas -->
      <div class="glass-card mp-card rounded-2xl bg-white border border-emerald-200 p-4 text-slate-800 shadow-sm flex flex-col justify-between">
        <div class="flex items-center justify-between gap-2 mb-1">
          <h3 class="text-xs font-bold uppercase tracking-wider text-emerald-700">
            <i class="fa-solid fa-shield-halved mr-1.5"></i>Valor MONCON · Fallas Evitadas
          </h3>
          <span class="text-[10px] text-emerald-700 font-semibold">Confiabilidad</span>
        </div>
        <div class="flex items-baseline gap-4 my-1">
          <div>
            <div id="proAvoidedCount" class="text-2xl font-extrabold text-slate-900 tabular-nums">—</div>
            <div class="text-[11px] text-slate-500">Intervenciones planificadas</div>
          </div>
          <div class="border-l border-slate-200 pl-4">
            <div id="proAvoidedHours" class="text-2xl font-extrabold text-emerald-600 tabular-nums">—</div>
            <div class="text-[11px] text-slate-500">Detención estimada evitada</div>
          </div>
        </div>
        <p class="text-[11px] text-slate-500 mt-1">Calculado desde hallazgos críticos/alerta cerrados y marcados como falla evitada.</p>
      </div>
    </div>
  `;

  if (firstSection && firstSection.parentNode) {
    firstSection.insertAdjacentElement('afterend', section);
  } else {
    main.prepend(section);
  }

  // Modal Hoja de Vida 360°
  const modal = document.createElement('div');
  modal.id = 'proAsset360Modal';
  modal.className = 'fixed inset-0 z-[85] hidden bg-black/80 backdrop-blur-sm flex items-center justify-center p-4';
  modal.innerHTML = `
    <div class="bg-slate-900 border border-slate-700 text-slate-100 rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl" onclick="event.stopPropagation()">
      <div class="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800">
        <div class="min-w-0">
          <h3 id="pro360Title" class="text-base font-extrabold text-white truncate">Hoja de Vida 360°</h3>
          <p id="pro360Sub" class="text-xs text-slate-400 truncate"></p>
        </div>
        <button id="pro360Close" type="button" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
      <div id="pro360Body" class="p-5 overflow-y-auto space-y-4 text-xs"></div>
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
  const abrir = (mh) => {
    const url = urlCentro360(mh);
    if (!url) return;
    cerrar();
    input.value = mh;
    window.location.href = url;
  };

  input.addEventListener('input', () => {
    opciones = buscarEquipos(indiceEquipos(), input.value, 10);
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
          <div class="text-[11px] text-slate-500 truncate">${esc(op.enIndice ? (op.descripcion || 'Abrir Centro 360°') : 'Abrir Centro 360° de este código')}</div>
        </div>
        <span class="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">${esc(op.area || '—')}</span>
      `;
      item.addEventListener('mousedown', (e) => e.preventDefault());
      item.addEventListener('click', () => abrir(op.mh));
      results.appendChild(item);
    });
    results.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
    marcar(0);
    if (estado) estado.textContent = `${opciones.length} equipo${opciones.length === 1 ? '' : 's'}. Usa flechas y Enter para abrir el Centro 360°.`;
  });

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
      const directo = buscarEquipos(indiceEquipos(), input.value, 1)[0];
      if (directo) abrir(directo.mh);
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

  title.textContent = `${mh} — ${act.descripcion || act.tipo || 'Hoja de Vida 360°'}`;
  sub.textContent = `Área: ${act.area || cfg.areaReal || '—'} · Ciclo: ${cfg.cycleDays || 30} días · Criticidad: ${act.criticidad || '—'}`;

  const hallHtml = hallazgosEq.length
    ? hallazgosEq.slice(0, 8).map((h) => `
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-2.5 flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="font-bold text-slate-100">${esc(h.criticidad || 'ALERTA')} · ${esc(h.estado || h.condicion || 'ACTIVO')} <span class="text-slate-400 font-normal">(${esc(h.fecha || '—')})</span></div>
            <p class="text-slate-300 mt-0.5">${esc(h.descripcion || h.sintoma || '')}</p>
          </div>
          ${h.foto ? `<a href="${esc(h.foto)}" target="_blank" rel="noopener" class="shrink-0 text-sky-400 hover:underline text-[11px]">Ver foto</a>` : ''}
        </div>
      `).join('')
    : '<p class="text-slate-400">Sin hallazgos registrados para este equipo.</p>';

  body.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div class="rounded-xl bg-slate-950 border border-slate-800 p-3">
        <div class="text-[10px] text-slate-400">Hallazgos</div>
        <div class="text-lg font-extrabold text-white">${hallazgosEq.length}</div>
      </div>
      <div class="rounded-xl bg-slate-950 border border-slate-800 p-3">
        <div class="text-[10px] text-slate-400">Sensores Dynamox</div>
        <div class="text-lg font-extrabold text-sky-300">${dynamoxEq.length}</div>
      </div>
      <div class="rounded-xl bg-slate-950 border border-slate-800 p-3">
        <div class="text-[10px] text-slate-400">Informes OM</div>
        <div class="text-lg font-extrabold text-indigo-300">${informesEq.length}</div>
      </div>
      <div class="rounded-xl bg-slate-950 border border-slate-800 p-3">
        <div class="text-[10px] text-slate-400">Último Ciclo</div>
        <div class="text-sm font-bold text-emerald-300 mt-1">${esc((cfg.ultimoCiclo && cfg.ultimoCiclo.pms) || '—')}</div>
      </div>
    </div>

    <div class="space-y-2">
      <h4 class="text-xs font-bold uppercase tracking-wider text-amber-300">Historial de Hallazgos (${hallazgosEq.length})</h4>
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
        row.className = 'w-full text-left rounded-lg bg-slate-950/80 hover:bg-rose-500/15 border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2 transition';
        row.innerHTML = `
          <div class="min-w-0">
            <span class="font-bold text-white">${esc(eq)}</span>
            <span class="text-[11px] text-slate-400 ml-1.5 truncate">${esc(last.area || '')}</span>
          </div>
          <span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300">${list.length} hallazgos</span>
        `;
        row.addEventListener('click', () => openAsset360(eq));
        baList.appendChild(row);
      });
    }
  }

  // 2. Valor MONCON: Fallas Evitadas
  const normToken = (v) => String(v || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const CLOSED_STATES = new Set(['RESUELTO', 'CERRADO', 'ATENDIDO', 'EJECUTADO', 'NORMALIZADO']);
  const RELEVANT_CRIT = new Set(['CRITICO', 'CRITICA', 'ALERTA', 'ALTA', 'MEDIA', 'A1', 'A2']);
  const avoided = allH.filter((h) => {
    const st = normToken(h.estado || h.condicion);
    const crit = normToken(h.criticidad || h.severidad || h.prioridad);
    return h.fallaEvitada === true || (CLOSED_STATES.has(st) && RELEVANT_CRIT.has(crit));
  });
  const totalHours = avoided.reduce((acc, h) => {
    const explicit = Number(h.horasEvitadas);
    if (Number.isFinite(explicit) && explicit > 0) return acc + explicit;
    const crit = normToken(h.criticidad || h.severidad || h.prioridad);
    return acc + (crit === 'CRITICO' || crit === 'CRITICA' || crit === 'A2' ? 8 : 4);
  }, 0);

  const avCount = document.getElementById('proAvoidedCount');
  const avHours = document.getElementById('proAvoidedHours');
  if (avCount) avCount.textContent = String(avoided.length);
  if (avHours) avHours.textContent = `${totalHours} h`;
}

function startMonconPro() {
  mountPortalWidgets();
  // Prioridad 2 (ancho de banda): solo escuchamos nodos resumen livianos en tiempo real.
  // Evita descargar activos_criticos, ciclos_config, dynamox, historial_informes y hallazgos completos.
  onValue(ref(db, COL.kpisPortal || 'kpis_portal_v1'), (s) => {
    const k = s.val() || {};
    const avCount = document.getElementById('proAvoidedCount');
    const avHours = document.getElementById('proAvoidedHours');
    if (avCount && k.fallasEvitadas !== undefined) avCount.textContent = String(k.fallasEvitadas);
    if (avHours && k.horasEvitadas !== undefined) avHours.textContent = `${k.horasEvitadas} h`;
  }, () => {});
  // #12: misma lectura compartida que portal-heatmap.js (copia local + delta por actualizadoEn).
  suscribirResumenEquipos((val) => {
    data.resumen = val || {};
    indiceCache = null;
    renderMonconProAnalytics();
  });
}

if (window.MonconAuth && window.MonconAuth.user) {
  startMonconPro();
} else {
  document.addEventListener('moncon-auth-ready', startMonconPro, { once: true });
}
