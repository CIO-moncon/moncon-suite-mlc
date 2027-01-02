// ============================================================================
// js/confiabilidad.js — Controlador de Confiabilidad, Bad Actors y ROI
// ============================================================================

import { db, ref, onValue, set, query, orderByChild, equalTo } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import {
  leerConCache,
  escuchar,
  TTL_LECTURA,
  ESTADO_HALLAZGO_ACTIVO,
  fusionarHallazgos
} from './rtdb-lectura.js?v=2027-01-01v2';
import { chartDisponible } from './vendor-loader.js?v=2026-12-30v1';
import { escapeHtml as esc, safeStorageGet, safeStorageSet } from './utils.js?v=2026-12-22f';
import {
  TARIFAS_HORA_DEFECTO,
  calcularBadActors,
  calcularMtbfPorFamilia,
  calcularRoiFallasEvitadas,
  calcularSaludTribologica
} from './confiabilidad-core.js?v=2026-12-28c';
import { listaDetenciones } from './detenciones-equipo.js?v=2027-01-01v1';
import { confiabilidadDetenciones } from './confiabilidad-detenciones.js?v=2026-12-26a';
import { numCL, usdCL, fechaCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2027-01-01v1';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODE_ROI_CFG = COL.roiConfig || 'moncon_roi_config_v1';
const LOCAL_TARIFAS_KEY = 'moncon_roi_tarifas_v1';

const state = {
  hallazgosHistorico: {},
  hallazgosActivos: {},
  activos: {},
  aceiteRaw: {},
  detencionesRaw: {},
  tarifas: { ...TARIFAS_HORA_DEFECTO },
  ultimo: { badActors: { topEquipos: [], paretoModosFalla: [] }, mtbf: [], detPlanta: null, roi: { totalCasos: 0, totalHoras: 0, totalUsd: 0, leadTimePromedioDias: 0, tasaCierrePct: 0, casos: [] }, tribologia: [] }
};

let chartBad = null;
let chartModos = null;

function desdeDelPeriodo() {
  const periodo = document.getElementById('confPeriodoSelect')?.value || '365';
  if (periodo === 'all') return '';
  const d = new Date(Date.now() - Number(periodo) * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

/** Detenciones de Paradas del período y del área elegidos (normalizadas por MH). */
function filtrarDetenciones() {
  const areaFiltro = document.getElementById('confAreaSelect')?.value || 'TODAS';
  return listaDetenciones(state.detencionesRaw, { desde: desdeDelPeriodo(), hasta: hoyChile() }).filter((d) => {
    if (areaFiltro === 'TODAS') return true;
    const area = String((state.activos[d.mh] && state.activos[d.mh].area) || d.area || '').toUpperCase();
    return area === areaFiltro;
  });
}

function filtrarHallazgos() {
  const todos = fusionarHallazgos(state.hallazgosHistorico, state.hallazgosActivos);
  const periodo = document.getElementById('confPeriodoSelect')?.value || '365';
  const areaFiltro = document.getElementById('confAreaSelect')?.value || 'TODAS';

  let desdeIso = '';
  if (periodo !== 'all') {
    const d = new Date(Date.now() - Number(periodo) * 86400000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    desdeIso = `${yyyy}-${mm}-${dd}`;
  }

  return todos.filter((h) => {
    if (!h) return false;
    if (desdeIso && h.fechaDeteccion && String(h.fechaDeteccion).slice(0, 10) < desdeIso) return false;
    if (areaFiltro !== 'TODAS' && String(h.area || '').toUpperCase() !== areaFiltro) return false;
    return true;
  });
}

function fmtUsd(n) {
  return `$${Math.round(Number(n) || 0).toLocaleString('es-CL')}`;
}

function recomputar() {
  const todos = fusionarHallazgos(state.hallazgosHistorico, state.hallazgosActivos);
  const areaSet = new Set(todos.map((h) => String((h && h.area) || '').toUpperCase()).filter(Boolean));
  const areaSel = document.getElementById('confAreaSelect');
  if (areaSel) {
    const prev = areaSel.value || 'TODAS';
    areaSel.innerHTML = ['<option value="TODAS">Todas las áreas</option>']
      .concat(Array.from(areaSet).sort().map((a) => `<option value="${esc(a)}">${esc(a)}</option>`))
      .join('');
    if (Array.from(areaSel.options).some((o) => o.value === prev)) areaSel.value = prev;
  }

  const periodoVal = document.getElementById('confPeriodoSelect')?.value || '365';
  // "Todo": la ventana real va desde la primera falla hasta hoy (null).
  const diasVentana = periodoVal === 'all' ? null : Number(periodoVal) || 365;
  const filtrados = filtrarHallazgos();

  // Detenciones imprevistas de Paradas: cuentan como fallas en el MTBF por familia y en Bad Actors,
  // y dan el MTBF/MTTR/disponibilidad sobre tiempo de operación del período.
  const detenciones = filtrarDetenciones();
  const badActors = calcularBadActors(filtrados, state.activos, { detenciones });
  const mtbf = calcularMtbfPorFamilia(filtrados, state.activos, diasVentana, { area: document.getElementById('confAreaSelect')?.value || 'TODAS', detenciones, hoy: hoyChile() });
  let detPlanta = null;
  if (detenciones.some((d) => d.imprevista)) {
    const fechas = detenciones.map((d) => d.fecha).sort();
    const desdeDet = desdeDelPeriodo() || fechas[0];
    try { detPlanta = confiabilidadDetenciones(detenciones, { desde: desdeDet, hasta: hoyChile() }).planta; } catch (e) { console.warn('Confiabilidad por detenciones:', e); }
  }
  const roi = calcularRoiFallasEvitadas(filtrados, state.tarifas);
  const tribologia = calcularSaludTribologica(state.aceiteRaw, state.activos);

  state.ultimo = { badActors, mtbf, roi, tribologia, detPlanta };
  renderTablas();
  renderGraficos();
}

const TH_CALENDARIO = 'Tiempo calendario (equipos × días de la ventana) / fallas; no es tiempo de operación';
export function encabezadoMtbf(conParadas) {
  const th = (t, title = '') => `<th class="px-3 py-2"${title ? ` title="${title}"` : ''}>${t}</th>`;
  const base = th('Familia') + th('Equipos') + th('Fallas', 'Hallazgos críticos o altos confirmados y detenciones imprevistas, uno por equipo y día');
  return `<tr>${base}${conParadas
    ? th('MTBF operación (días)', 'Tiempo de operación (equipos × días de la ventana − horas detenidas registradas en Paradas) / fallas')
      + th('Calendario (días)', 'Intervalo en tiempo calendario (equipos × días de la ventana) / fallas; incluye el tiempo detenido')
    : th('Intervalo (días)', TH_CALENDARIO)}</tr>`;
}

function renderTablas() {
  const { badActors, mtbf, roi, tribologia, detPlanta } = state.ultimo;
  const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
  setT('kpiRoiCasos', roi.totalCasos.toLocaleString('es-CL'));
  setT('kpiRoiHoras', `${roi.totalHoras.toLocaleString('es-CL')} h`);
  setT('kpiRoiUsd', fmtUsd(roi.totalUsd));
  setT('kpiLeadTime', roi.leadTimePromedioDias ? `${roi.leadTimePromedioDias} d` : '—');
  setT('kpiTasaCierre', `${roi.tasaCierrePct}%`);

  const baBody = document.getElementById('badActorsBody');
  if (baBody) {
    baBody.innerHTML = badActors.topEquipos.length
      ? badActors.topEquipos.map((e) => `
          <tr>
            <td class="px-3 py-2"><a href="./centro-operaciones.html?mh=${encodeURIComponent(e.mh)}" class="font-extrabold mono text-[var(--mp-accent-text)] hover:underline">${esc(e.mh)}</a></td>
            <td class="px-3 py-2 mono">${esc(e.area)}</td>
            <td class="px-3 py-2 font-bold mono">${e.total}</td>
            <td class="px-3 py-2 mono ${e.criticos > 0 ? 'text-rose-600 font-bold' : ''}">${e.criticos}</td>
            <td class="px-3 py-2 mono ${e.detImprevistas > 0 ? 'text-rose-600 font-bold' : ''}">${e.detImprevistas || 0}</td>
            <td class="px-3 py-2">${esc(e.modoPrincipal)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="6" class="px-3 py-6 text-center text-[var(--mp-text-muted)]">Sin datos suficientes en el período.</td></tr>';
  }

  // Con datos de Paradas: MTBF en tiempo de operación como columna principal y el
  // intervalo calendario al lado, rotulado. Sin Paradas: solo calendario.
  const conParadas = mtbf.some((m) => m.conParadas);
  const mtbfHead = document.getElementById('mtbfHead');
  if (mtbfHead) mtbfHead.innerHTML = encabezadoMtbf(conParadas);
  const mtbfBody = document.getElementById('mtbfBody');
  if (mtbfBody) {
    const cal = (m) => (m.mtbfDias === null ? `&gt; ${Number(m.diasVentana || 0).toLocaleString('es-CL')} d` : `${m.mtbfDias.toLocaleString('es-CL')} d`);
    mtbfBody.innerHTML = mtbf.length
      ? mtbf.map((m) => `
          <tr>
            <td class="px-3 py-2 font-semibold">${esc(m.familia)}</td>
            <td class="px-3 py-2 mono">${m.equipos}</td>
            <td class="px-3 py-2 mono">${m.eventos}</td>
            ${conParadas
              ? `<td class="px-3 py-2 font-bold mono">${m.mtbfOperacionDias === null ? 'sin fallas' : `${m.mtbfOperacionDias.toLocaleString('es-CL')} d`}</td>
            <td class="px-3 py-2 mono text-[var(--mp-text-muted)]">${cal(m)}</td>`
              : `<td class="px-3 py-2 font-bold mono">${cal(m)}</td>`}
          </tr>
        `).join('')
      : `<tr><td colspan="${conParadas ? 5 : 4}" class="px-3 py-6 text-center text-[var(--mp-text-muted)]">Sin equipos clasificados.</td></tr>`;
  }

  const detEl = document.getElementById('confDetPlanta');
  if (detEl) {
    const h = (x) => (x == null ? '—' : `${numCL(x, 1)} h`);
    detEl.textContent = detPlanta
      ? `Detenciones imprevistas de Paradas en el período: ${detPlanta.failures} · MTBF ${h(detPlanta.mtbfH)} · MTTR ${h(detPlanta.mttrH)} · Disponibilidad ${numCL(detPlanta.disponibilidadPct, 1)}% (tiempo de operación, planta lineal).`
      : 'Sin detenciones imprevistas registradas en Paradas para el período.';
  }

  const roiBody = document.getElementById('roiBody');
  if (roiBody) {
    roiBody.innerHTML = roi.casos.length
      ? roi.casos.slice(0, 100).map((c) => `
          <tr>
            <td class="px-3 py-2"><a href="./centro-operaciones.html?mh=${encodeURIComponent(c.mh)}" class="font-extrabold mono text-[var(--mp-accent-text)] hover:underline">${esc(c.mh)}</a></td>
            <td class="px-3 py-2 mono">${esc(c.area)}</td>
            <td class="px-3 py-2">${esc(c.modoFalla)}</td>
            <td class="px-3 py-2 mono">${esc(c.avisoSap || '—')}</td>
            <td class="px-3 py-2 mono">${c.leadTimeDias !== null ? `${c.leadTimeDias} d` : '—'}</td>
            <td class="px-3 py-2 mono text-[11px]">${esc(c.asFound || '—')} → ${esc(c.asLeft || '—')}</td>
            <td class="px-3 py-2 text-right mono">${c.horasEvitadas} h</td>
            <td class="px-3 py-2 text-right mono font-bold text-emerald-600">${fmtUsd(c.ahorroUsd)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="8" class="px-3 py-6 text-center text-[var(--mp-text-muted)]">Sin fallas evitadas registradas en el período.</td></tr>';
  }

  const trBody = document.getElementById('tribologiaBody');
  if (trBody) {
    trBody.innerHTML = tribologia.length
      ? tribologia.map((t) => `
          <tr>
            <td class="px-3 py-2 font-bold mono">${esc(t.area)}</td>
            <td class="px-3 py-2 mono">${t.muestras}</td>
            <td class="px-3 py-2 mono ${t.criticos > 0 ? 'text-rose-600 font-bold' : ''}">${t.criticos}</td>
            <td class="px-3 py-2 mono ${t.alertas > 0 ? 'text-amber-600 font-bold' : ''}">${t.alertas}</td>
            <td class="px-3 py-2 mono text-emerald-600">${t.normales}</td>
            <td class="px-3 py-2 text-[11px] text-[var(--mp-text-muted)]">${esc(t.principalesAlertas.join(' · ') || 'Sin alertas')}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="6" class="px-3 py-6 text-center text-[var(--mp-text-muted)]">Sin muestras de aceite registradas.</td></tr>';
  }
}

function renderGraficos() {
  if (!chartDisponible('confiabilidad-charts', () => renderGraficos())) return;
  const Chart = window.Chart;
  if (!Chart) return;
  const dpr = Math.max(2, window.devicePixelRatio || 1);
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const tickColor = dark ? '#cbd5e1' : '#334155';

  const { badActors } = state.ultimo;
  const c1 = document.getElementById('chartBadActors');
  if (c1) {
    if (chartBad) chartBad.destroy();
    chartBad = new Chart(c1.getContext('2d'), {
      type: 'bar',
      data: {
        labels: badActors.topEquipos.map((e) => e.mh),
        datasets: [{
          label: 'Hallazgos',
          data: badActors.topEquipos.map((e) => e.total),
          backgroundColor: '#0284c7',
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: dpr,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: tickColor } },
          y: { beginAtZero: true, ticks: { color: tickColor, precision: 0 } }
        }
      }
    });
  }

  const c2 = document.getElementById('chartModosFalla');
  if (c2) {
    if (chartModos) chartModos.destroy();
    const topModos = badActors.paretoModosFalla.slice(0, 8);
    chartModos = new Chart(c2.getContext('2d'), {
      type: 'bar',
      data: {
        labels: topModos.map((m) => m.modo),
        datasets: [{
          label: 'Cantidad',
          data: topModos.map((m) => m.cantidad),
          backgroundColor: '#f59e0b',
          borderRadius: 4
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: dpr,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { color: tickColor, precision: 0 } },
          y: { ticks: { color: tickColor, font: { size: 10 } } }
        }
      }
    });
  }
}

function bindEvents() {
  document.getElementById('confPeriodoSelect')?.addEventListener('change', recomputar);
  document.getElementById('confAreaSelect')?.addEventListener('change', recomputar);

  document.querySelectorAll('[data-conf-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-conf-tab');
      document.querySelectorAll('[data-conf-tab]').forEach((b) => b.classList.toggle('mp-btn--primary', b === btn));
      ['tabBadActors', 'tabRoi', 'tabTribologia'].forEach((id) => {
        document.getElementById(id)?.classList.toggle('hidden', id !== target);
      });
    });
  });

  const modal = document.getElementById('tarifasModal');
  const cerrarModal = () => modal?.classList.add('hidden');
  document.getElementById('tarifasCerrarBtn')?.addEventListener('click', cerrarModal);
  document.getElementById('tarifasCancelarBtn')?.addEventListener('click', cerrarModal);
  document.getElementById('btnRoiTarifas')?.addEventListener('click', () => {
    document.getElementById('tarifaDefault').value = state.tarifas.default ?? 4500;
    document.getElementById('tarifaA51').value = state.tarifas['AREA 51'] ?? 8500;
    document.getElementById('tarifaA52').value = state.tarifas['AREA 52'] ?? 8500;
    document.getElementById('tarifaA53').value = state.tarifas['AREA 53'] ?? 6500;
    document.getElementById('tarifaA61').value = state.tarifas['AREA 61'] ?? 6000;
    modal?.classList.remove('hidden');
  });
  document.getElementById('tarifasGuardarBtn')?.addEventListener('click', async () => {
    state.tarifas = {
      ...state.tarifas,
      default: Math.max(0, Number(document.getElementById('tarifaDefault').value || 4500)),
      'AREA 51': Math.max(0, Number(document.getElementById('tarifaA51').value || 8500)),
      'AREA 52': Math.max(0, Number(document.getElementById('tarifaA52').value || 8500)),
      'AREA 53': Math.max(0, Number(document.getElementById('tarifaA53').value || 6500)),
      'AREA 61': Math.max(0, Number(document.getElementById('tarifaA61').value || 6000))
    };
    safeStorageSet(LOCAL_TARIFAS_KEY, JSON.stringify(state.tarifas));
    try {
      await set(ref(db, NODE_ROI_CFG), { tarifas: state.tarifas, actualizadoEn: Date.now() });
    } catch (_) {}
    cerrarModal();
    recomputar();
    window.MonconUI?.toast('Tarifas USD/h actualizadas.', { type: 'success' });
  });

  document.getElementById('btnConfPdf')?.addEventListener('click', async () => {
    const { roi, badActors } = state.ultimo;
    try {
      await generateCorporatePdf({
        title: 'Informe ejecutivo de confiabilidad, bad actors y ROI',
        fileName: nombreArchivoPdf('Confiabilidad', document.getElementById('confAreaSelect')?.value || ''),
        reference: referenciaPdf('CONF'),
        meta: [
          { label: 'Fecha de emisión', value: fechaCL(new Date()) },
          { label: 'Área', value: (document.getElementById('confAreaSelect')?.value || 'TODAS') === 'TODAS' ? 'Todas las áreas' : document.getElementById('confAreaSelect').value }
        ],
        subtitle: subtituloPdf(CONFIG_PLANTA.identidad.unidad),
        kpis: [
          { label: 'Fallas evitadas', value: String(roi.totalCasos) },
          { label: 'Horas evitadas', value: `${numCL(roi.totalHoras, 1)} h` },
          { label: 'Ahorro estimado', value: usdCL(roi.totalUsd) },
          { label: 'Anticipación P–F', value: `${numCL(roi.leadTimePromedioDias, 1)} d` }
        ],
        sections: [
          {
            heading: 'Top 10 bad actors',
            table: {
              headers: ['Equipo', 'Área', 'Hallazgos', 'Críticos', 'Modo principal'],
              rows: badActors.topEquipos.map((e) => [e.mh, e.area, String(e.total), String(e.criticos), e.modoPrincipal])
            }
          },
          {
            heading: 'Fallas evitadas de mayor impacto',
            table: {
              headers: ['Equipo', 'Área', 'Modo de falla', 'Horas', 'Ahorro USD'],
              rows: roi.casos.slice(0, 20).map((c) => [c.mh, c.area, c.modoFalla, `${numCL(c.horasEvitadas, 1)} h`, usdCL(c.ahorroUsd)])
            }
          }
        ]
      });
    } catch (err) {
      window.MonconUI?.toast(`Error generando PDF: ${err.message}`, { type: 'error' });
    }
  });
}

function initConfiabilidad() {
  bindEvents();

  try {
    const saved = JSON.parse(safeStorageGet(LOCAL_TARIFAS_KEY) || 'null');
    if (saved && typeof saved === 'object') state.tarifas = { ...TARIFAS_HORA_DEFECTO, ...saved };
  } catch (_) {}

  leerConCache({
    clave: 'rtdb_activos_criticos',
    consulta: ref(db, COL.activosCriticos || 'activos_criticos'),
    ttlMs: TTL_LECTURA.activosCriticos,
    alRecibir: (val) => { state.activos = val || {}; recomputar(); }
  });

  const nodoHall = COL.hallazgos || 'moncon_hallazgos_v4';
  escuchar(() => onValue(query(ref(db, nodoHall), orderByChild('estado'), equalTo(ESTADO_HALLAZGO_ACTIVO)), (snap) => {
    state.hallazgosActivos = snap.val() || {};
    recomputar();
  }, () => {}));

  leerConCache({
    clave: 'rtdb_hallazgos_historico',
    consulta: ref(db, nodoHall),
    ttlMs: TTL_LECTURA.hallazgosHistorico,
    alRecibir: (val) => { state.hallazgosHistorico = val || {}; recomputar(); }
  });

  leerConCache({
    clave: 'rtdb_aceite_confiabilidad',
    consulta: ref(db, COL.analisisAceite || 'moncon_analisis_aceite_v1'),
    ttlMs: 30 * 60 * 1000,
    alRecibir: (val) => { state.aceiteRaw = val || {}; recomputar(); }
  });

  // Detenciones de Paradas (solo lectura), misma copia local que el Centro 360°.
  leerConCache({
    clave: 'rtdb_paradas_detenciones',
    consulta: ref(db, `${COL.paradasPlanta || 'moncon_paradas_v1'}/detenciones`),
    ttlMs: 10 * 60 * 1000,
    alRecibir: (val) => { state.detencionesRaw = val && typeof val === 'object' ? val : {}; recomputar(); },
    alError: () => {}
  });

  escuchar(() => onValue(ref(db, NODE_ROI_CFG), (snap) => {
    const val = snap.val();
    if (val && val.tarifas && typeof val.tarifas === 'object') {
      state.tarifas = { ...TARIFAS_HORA_DEFECTO, ...val.tarifas };
      recomputar();
    }
  }, () => {}));
}

if (window.MonconAuth && window.MonconAuth.user) {
  initConfiabilidad();
} else {
  document.addEventListener('moncon-auth-ready', initConfiabilidad, { once: true });
}
