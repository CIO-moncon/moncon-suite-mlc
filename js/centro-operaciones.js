// ============================================================================
// Centro de Operaciones 360° por Equipo (MH) — MONCON Suite
// Cruza Ciclos, Hallazgos, Gestión SAP, Vibraciones/Temp y Análisis de Aceite
// para generar diagnóstico correlacionado, recomendaciones y gráficos cruzados.
// ============================================================================

import { urlModulo, MODULOS_EQUIPO } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarIrA } from './enlaces-equipo.js?v=2027-01-01v2';
import { db, ref, onValue, get, update, query, orderByChild, equalTo, limitToLast } from './firebase-config.js';
import { leerConCache, consultaClavesMh, TTL_LECTURA, ESTADO_HALLAZGO_ACTIVO, fusionarHallazgos, escuchar, suscribirVentanaDelta } from './rtdb-lectura.js?v=2027-01-02v1';
import { ultimosPorClave } from './ciclos-indice.js?v=2027-01-01v2';
import { CONFIG_PLANTA, obtenerReglasArea } from './config-planta.js?v=2026-12-30v2';
import { cicloEstandarDias, CICLO_ESTANDAR_DIAS } from './hallazgos-seguimiento.js?v=2027-01-01v1';
import { getChartTheme } from './utils.js?v=2026-12-22f';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2027-01-01v1';
import { fechaCL, fechaRef, textoCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import { textoCentro360Wa, separarUnidad } from './reportes-wa.js?v=2027-01-01v3';
import { chartDisponible } from './vendor-loader.js?v=2026-12-30v1';
import { analizarConPancha, getMensajeFalloTotal } from './pancha-router.js?v=2026-12-30v2';
import { generarBorradorSapOm, registrarFeedbackPancha } from './pancha-especialistas.js?v=2026-12-30v2';
import { textoPorQueSalud, fechaClSalud } from './salud-activo-core.js?v=2027-01-01v5';
import { leerInstantanea, guardarInstantanea } from './cache-local.js?v=2026-12-22j';
import { prepararEquipo, evaluarEquipoContraGrupo, puedeSerDelGrupo, lineaAvisoGrupo } from './grupo-mediana-core.js?v=2027-01-01v1';
import { construirLineaTiempoEquipo, filtrarLineaTiempo, contarPorFuente, FUENTES_LINEA, RANGOS_LINEA, TANDA_LINEA, fechaClLinea, TEXTO_LOCAL } from './linea-tiempo-core.js?v=2027-01-02v1';
import { hoySantiagoISO } from './semana-pms.js?v=2026-12-26a';
import { planGuardadoSalud, aplicarPlanSalud, serieSalud, textoTendenciaSalud, rutaSaludEquipo, rutaHistorialSalud, corteHistorialSalud, ESPERA_GUARDADO_SALUD_MS, ETIQUETA_BANDA, ANCLA_TENDENCIA, DIAS_LECTURA_HISTORIAL, MAX_RECORTE_POR_ESCRITURA, historialConActual } from './salud-guardada-core.js?v=2027-01-02v1';
// Consultas por llave acotadas del historial (firebase-config no las reexporta; misma versión que rtdb-lectura).
import { orderByKey, endBefore, limitToFirst } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';
import { SALUD_GUARDADA } from './salud-guardada-config.js?v=2027-01-01v3';
import { renderChipSemaforo, normalizarSeveridadHallazgo, limitesVibracionEquipo, evaluarVibracionConLimites, esHallazgoAbierto } from './umbrales-norma.js?v=2026-12-26r31';
import { dictaminarEquipo, textoJefatura, calcularRul, rangoRulDePrediccion, textoRangoRul, textoRangoRulCorto, rulQueManda } from './decision-rul.js?v=2027-01-01v3';
import { anomaliaDePrediccion, textoAnomalia } from './anomalia-dynamox.js?v=2026-12-27tw4';
import { parseNum, normalizeFechaIso, buildCrossSeries, parseFechaRulMs, limiteDefectoSerie, enrichAndSortSeries as enrichAndSortSeriesCore, rulDeSerie, rulDiasEfectivos, maximosUltimaMedicion, nivelesVibracion360, evaluarAceite360, ensamblarDatosEquipo360, aplicarCortesIntervencionDatos360, saludActivoDe360, VENTANA_DEFECTO_CENTRO, fechaCortePresetVentana, filtrarPuntosSerieCentro } from './centro-360-core.js?v=2027-01-01v9';
import { cortesReinicioIntervenciones, textoCorteReinicio } from './intervenciones-core.js?v=2026-12-30v3';
import { evaluarAceiteCentro, esSerieBanda, evaluarMotoresEquipo, ventanaCriticaMotores } from './motores-centro-core.js?v=2027-01-01v9';
import { detencionesDeEquipo, resumenImprevistasPorMh, restarDiasIso, DIAS_DETENCION_RECIENTE } from './detenciones-equipo.js?v=2027-01-01v1';
import { pluginCursorSincronizado } from './cursor-sync.js?v=2026-12-20a';
import { enlaceCrearSeguimientoHtml } from './seguimientos-integracion-core.js?v=2027-01-01bv1';
import { leerRangoDeUrl, escribirRangoEnUrl, etiquetaDePreset } from './rango-url.js?v=2026-12-20a';
import {
  normalizarCodigoEquipo,
  variantesCodigoEquipo,
  sensoresDynamoxDeEquipo,
  lecturasDynamoxDeEquipo,
  registrosVibracionDynamox
} from './dynamox-core.js?v=2027-01-01v1';

// Ciclo estándar del área (28 d en Planta MLC, igual que el cierre de Hallazgos):
// un ciclo más corto se muestra como «Ciclo acotado»; sin configuración vale el estándar.
const cicloEstandarEquipo = (asset) => cicloEstandarDias(obtenerReglasArea(String((asset && (asset.areaReal || asset.area)) || '')), CONFIG_PLANTA.operativo);

// Texto de gráficos según el tema: gris oscuro en claro, casi blanco en oscuro.
function coTextoGrafico() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? '#e7e5e2' : '#334155';
}

function toggleChartEmpty90d(canvas, isEmpty, msg = 'Sin datos en los últimos 90 días') {
  if (!canvas || !canvas.parentElement) return;
  const parent = canvas.parentElement;
  let badge = parent.querySelector('[data-empty-90d]');
  if (isEmpty) {
    canvas.classList.add('hidden');
    if (!badge) {
      badge = document.createElement('div');
      badge.setAttribute('data-empty-90d', '1');
      badge.className = 'flex items-center justify-center h-full min-h-[140px] text-xs font-semibold text-slate-400 text-center px-4';
      parent.appendChild(badge);
    }
    badge.textContent = msg;
  } else {
    canvas.classList.remove('hidden');
    if (badge) badge.remove();
  }
}

const COL = CONFIG_PLANTA.firebase.colecciones;
const MH_RE = CONFIG_PLANTA.firebase.reglaMh.expresion || /^MH\d{3,6}[A-Z]?$/;

let activosMap = {};
let allHallazgos = [];
let allSapOrders = [];
let allCiclosCfg = {};
let allDetenciones = {}; // moncon_paradas_v1/detenciones (registro de Paradas)
const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const detencionesDesde = (lista, dias) => { const desde = restarDiasIso(hoyChile(), dias); return (lista || []).filter((d) => d && d.fecha >= desde); };
let currentMh = '';
let currentData = null;
let availableSeries = []; // [{ id, label, unit, source, points: [{ fecha, val }] }]
let crossChart = null;
let triaxialChart = null;
let rulChart = null;
let radarChart = null;
let varsBarChart = null;
let activeVarsFilter = 'all';
let latestRulSummary = null;
/** Último resultado de los motores de análisis (motores-centro-core). */
let latestMotores = null;
let latestDecision = null;
let lastAllVarRows = [];
let sensoresDynamoxRaw = null; // moncon_sensores_dynamox_v1 (se lee una vez por página)

function canvasToWhitePngDataUrl(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return '';
  try {
    const tmp = document.createElement('canvas');
    tmp.width = canvas.width;
    tmp.height = canvas.height;
    const ctx = tmp.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(canvas, 0, 0);
    return tmp.toDataURL('image/png');
  } catch (e) {
    return canvas.toDataURL ? canvas.toDataURL('image/png') : '';
  }
}

const $ = (id) => document.getElementById(id);

// Rango de tiempo único de la página (idea del selector de Grafana): se toma de
// la URL (?rango=7d o ?desde=&hasta=) antes del primer render y se vuelve a
// escribir en la URL en cada cambio, para compartir el enlace con la misma vista.
function aplicarRangoDesdeUrl() {
  const r = leerRangoDeUrl(location.search);
  if (r) {
    if ($('coGlobalPreset')) $('coGlobalPreset').value = r.preset;
    if ($('coGlobalFrom')) $('coGlobalFrom').value = r.from;
    if ($('coGlobalTo')) $('coGlobalTo').value = r.to;
  }
  // Marca la píldora activa (por defecto 6m si la URL no indica rango) sin esperar a los datos.
  setTimeout(() => { try { updateRangeDataSpanAndPills(); } catch (e) {} }, 0);
}
function guardarRangoEnUrl() {
  try {
    const q = escribirRangoEnUrl(location.search, getActiveDateFilter());
    if (q !== location.search) history.replaceState(history.state, '', `${location.pathname}${q}${location.hash}`);
  } catch (e) {}
}
aplicarRangoDesdeUrl();

function notify(msg, type = 'info') {
  if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast(msg, type);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setBadge(id, text, cls) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = `px-1.5 py-0.5 rounded-sm text-[10px] font-bold ${cls}`;
}

// Límite por defecto de una serie (centro-360-core): en mm/s es la frontera C/D ISO del equipo.
function getDefaultLimitForSeries(s) {
  return limiteDefectoSerie(s, limitesIsoCentro(currentData && currentData.asset).cd);
}

function seriesFiltradasEnVentana(list = availableSeries) {
  return (list || [])
    .map((s) => ({ ...s, points: filterSeriesPointsByGlobalRange(s.points, s) }))
    .filter((s) => s.points.length > 0);
}

function enrichAndSortSeries(list, minPoints = 1) {
  // La viscosidad es una banda (motores-centro-core): no compite por «más cerca del
  // límite» ni entra al RUL; queda al final junto a aditivos y metadatos.
  const ranked = enrichAndSortSeriesCore(seriesFiltradasEnVentana(list), minPoints, getDefaultLimitForSeries)
    .map((x) => (esSerieBanda(x.series) ? { ...x, isMetaOrAdd: true, ratio: 0 } : x));
  return ranked.map((x, i) => [x, i]).sort((a, b) => (a[0].isMetaOrAdd === b[0].isMetaOrAdd ? a[1] - b[1] : (a[0].isMetaOrAdd ? 1 : -1))).map(([x]) => x);
}

function mensajeSinDatosVentana(corte = null) {
  const { from, to, preset } = getActiveDateFilter();
  if (!from && corte && corte.fecha) {
    return `Sin mediciones tras ${corte.etiqueta} (${corte.fechaCL})`;
  }
  if (from || to) return `Sin datos entre ${from || 'inicio'} y ${to || 'hoy'}`;
  const et = etiquetaDePreset(preset);
  return preset === 'all' ? 'Sin datos registrados' : `Sin datos en ${et.toLowerCase()}`;
}

function formatSeriesOptionText(item) {
  const icon = item.ratio >= 1 ? '🔴' : (item.ratio >= 0.7 ? '🟡' : '🟢');
  const valTxt = item.last ? `${item.last.val}/${item.lim}` : '';
  const dateTxt = item.last ? item.last.fechaIso : '';
  return `${icon} ${item.series.label} · ${valTxt} · ${dateTxt} (${item.count} pts)`;
}

const CROSS_SLOTS = [
  { id: 'coSeriesA', color: '#1D6FA5', bg: 'rgba(29, 111, 165, 0.10)' },
  { id: 'coSeriesB', color: '#6D28D9', bg: 'rgba(109, 40, 217, 0.08)' },
  { id: 'coSeriesC', color: '#0F766E', bg: 'rgba(15, 118, 110, 0.08)' },
  { id: 'coSeriesD', color: '#4338CA', bg: 'rgba(67, 56, 202, 0.08)' },
  { id: 'coSeriesE', color: '#475569', bg: 'rgba(71, 85, 105, 0.08)' }
];

function pickAutoCrossIds(ranked) {
  const topVibs = ranked.filter((x) => x.series.source === 'vib' && !x.isMetaOrAdd);
  const topOils = ranked.filter((x) => x.series.source === 'oil' && !x.isMetaOrAdd);
  const picks = [];
  if (topVibs.length && topOils.length) {
    if (topOils[0].ratio >= topVibs[0].ratio) {
      picks.push(...topOils.slice(0, 3).map((x) => x.series.id), ...topVibs.slice(0, 2).map((x) => x.series.id));
    } else {
      picks.push(...topVibs.slice(0, 2).map((x) => x.series.id), ...topOils.slice(0, 3).map((x) => x.series.id));
    }
  } else {
    ranked.filter((x) => !x.isMetaOrAdd).slice(0, 5).forEach((x) => picks.push(x.series.id));
    if (!picks.length && ranked[0]) picks.push(ranked[0].series.id);
  }
  return picks.slice(0, 5);
}

function populateCrossSelectors(preservar = false) {
  const selects = CROSS_SLOTS.map((sl) => $(sl.id)).filter(Boolean);
  const prevVals = preservar ? selects.map((s) => s.value) : [];
  selects.forEach((sel, idx) => {
    sel.innerHTML = idx === 0 ? '' : `<option value="">— Variable ${idx + 1} (opcional) —</option>`;
  });

  const ranked = enrichAndSortSeries(availableSeries, 1);
  if (!ranked.length) {
    if (selects[0]) selects[0].innerHTML = '<option value="">Sin series numéricas en la ventana</option>';
    return;
  }

  ranked.forEach((item) => {
    const labelTxt = formatSeriesOptionText(item);
    selects.forEach((sel) => {
      const opt = document.createElement('option');
      opt.value = item.series.id;
      opt.textContent = labelTxt;
      sel.appendChild(opt);
    });
  });

  const picks = pickAutoCrossIds(ranked);
  selects.forEach((sel, idx) => {
    const prev = prevVals[idx];
    if (preservar && prev && ranked.some((x) => x.series.id === prev)) sel.value = prev;
    else if (preservar && idx > 0 && prev === '') sel.value = '';
    else sel.value = picks[idx] || '';
  });
}

function applyCrossPreset(filterFn, emptyMsg) {
  const selects = CROSS_SLOTS.map((sl) => $(sl.id)).filter(Boolean);
  const ranked = enrichAndSortSeries(availableSeries, 1);
  const picks = filterFn ? filterFn(ranked) : pickAutoCrossIds(ranked);
  if (!picks.length) {
    if (emptyMsg) notify(emptyMsg, 'warning');
    return;
  }
  selects.forEach((sel, idx) => {
    sel.value = picks[idx] || '';
  });
  renderCrossChart();
}

function loadTop5OilInCrossChart() {
  applyCrossPreset(
    (ranked) => ranked.filter((x) => x.series.source === 'oil' && !x.isMetaOrAdd).slice(0, 5).map((x) => x.series.id),
    'Este equipo no tiene variables de aceite disponibles.'
  );
}

function loadTop5VibInCrossChart() {
  applyCrossPreset(
    (ranked) => ranked.filter((x) => x.series.source === 'vib' && !x.isMetaOrAdd).slice(0, 5).map((x) => x.series.id),
    'Este equipo no tiene variables de vibración/temperatura disponibles.'
  );
}

function loadAutoCrossInCrossChart() {
  applyCrossPreset(pickAutoCrossIds, 'Sin variables suficientes para cruzar.');
}

const HITOS_STORAGE_KEY = 'moncon_360_hitos_v1';

function readAllHitos() {
  try {
    return JSON.parse(localStorage.getItem(HITOS_STORAGE_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}

function getEquipoHitos(mh) {
  const all = readAllHitos();
  return Array.isArray(all[mh]) ? all[mh] : [];
}

function saveEquipoHitos(mh, list) {
  const all = readAllHitos();
  all[mh] = list;
  try { localStorage.setItem(HITOS_STORAGE_KEY, JSON.stringify(all)); } catch (e) {}
  if (currentData && currentData.mh === mh) reconstruirTimeline(false);
}

function getActiveDateFilter() {
  const from = ($('coGlobalFrom') && $('coGlobalFrom').value) || '';
  const to = ($('coGlobalTo') && $('coGlobalTo').value) || '';
  const preset = ($('coGlobalPreset') && $('coGlobalPreset').value) || VENTANA_DEFECTO_CENTRO;
  return { from, to, preset };
}

/** ¿Hay un filtro de fechas distinto de «Todo»? (el rango nocturno no lo usa). */
function filtroFechasActivo() {
  const { from, to, preset } = getActiveDateFilter();
  return Boolean(from || to || (preset && preset !== 'all'));
}

function updateRangeDataSpanAndPills() {
  const { from, to, preset } = getActiveDateFilter();
  const spanEl = $('coRangeDataSpan');
  if (spanEl) {
    const dates = new Set();
    availableSeries.forEach((s) => (s.points || []).forEach((p) => {
      const iso = normalizeFechaIso(p && p.fecha);
      if (iso) dates.add(iso);
    }));
    const sortedDates = Array.from(dates).sort();
    spanEl.textContent = sortedDates.length
      ? `Histórico: ${sortedDates[0]} → ${sortedDates[sortedDates.length - 1]} (${sortedDates.length} fechas)`
      : 'Histórico: sin fechas';
  }

  const pillsBox = $('coRangePills');
  if (pillsBox) {
    const activePreset = (from || to) ? '' : preset;
    pillsBox.querySelectorAll('[data-range-preset]').forEach((btn) => {
      const p = btn.getAttribute('data-range-preset');
      const isOn = p === activePreset;
      btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      btn.className = isOn
        ? 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-cyan-600 text-white border border-cyan-600 transition'
        : 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-slate-700 border border-slate-300 hover:border-cyan-500 transition';
    });
  }

  const rulPill = $('coRulActiveRangePill');
  if (rulPill) {
    const txt = (from || to)
      ? `${from || 'inicio'} → ${to || 'hoy'}`
      : etiquetaDePreset(preset);
    const cortesAct = !from && currentData && currentData.cortesReinicio
      ? currentData.cortesReinicio
      : null;
    const hayCorte = Boolean(cortesAct && (cortesAct.vibraciones || cortesAct.aceite));
    rulPill.textContent = `Ventana: ${txt}${hayCorte ? ' · Reinicio post-cambio' : ''} ↑`;
  }
}

function obtenerCorteAutomaticoSerie(seriesObj) {
  if (!currentData) return null;
  const hitos = getEquipoHitos(currentMh);
  const cached = currentData.cortesReinicio || null;
  if (seriesObj && seriesObj.source === 'oil') {
    const labelClean = String(seriesObj.label || '').replace(/^\[ACEITE[^\]]*\]\s*/i, '').trim();
    const porComp = cortesReinicioIntervenciones(currentData.intervenciones, {
      oilComponents: currentData.oilComponents || null,
      componente: labelClean,
      hitos
    }).aceite;
    return porComp || (cached && cached.aceite) || null;
  }
  if (seriesObj && seriesObj.source === 'vib') {
    return (cached && cached.vibraciones) || cortesReinicioIntervenciones(currentData.intervenciones, { hitos }).vibraciones || null;
  }
  return null;
}

function filterSeriesPointsByGlobalRange(points, seriesObj = null) {
  const { from, to, preset } = getActiveDateFilter();
  return filtrarPuntosSerieCentro(points, {
    from,
    to,
    preset,
    corteAuto: from ? null : obtenerCorteAutomaticoSerie(seriesObj),
    hoyIso: hoyChile()
  });
}

// Tendencia triaxial X/Y/Z (Dynamox con ejes, centro-360-core.seriesTriaxiales):
// se muestra solo si el equipo tiene lecturas con ejeX/ejeY/ejeZ.
const NOMBRE_EJE = { x: 'X horizontal', y: 'Y axial', z: 'Z vertical' };
function renderTriaxial() {
  const sec = $('coTriaxialSection');
  if (!sec) return;
  const lista = (currentData && currentData.dynamox && currentData.dynamox.triaxial) || [];
  sec.classList.toggle('hidden', !lista.length);
  if (!lista.length) {
    if (triaxialChart) { triaxialChart.destroy(); triaxialChart = null; }
    return;
  }
  const sel = $('coTriaxialSelect');
  const prev = sel.dataset.mh === currentMh ? sel.value : '';
  sel.innerHTML = lista.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.punto)} · ${escapeHtml(t.metrica)}${t.unidad ? ` (${escapeHtml(t.unidad)})` : ''}</option>`).join('');
  sel.dataset.mh = currentMh;
  if (prev && lista.some((t) => t.id === prev)) sel.value = prev;
  const serie = lista.find((t) => t.id === sel.value) || lista[0];
  const pts = filterSeriesPointsByGlobalRange(serie.puntos, { source: 'vib' });
  const ult = pts[pts.length - 1];
  const fmtN = (v) => (v === null || v === undefined ? '—' : String(Math.round(v * 100) / 100).replace('.', ','));
  if (ult) {
    const mayor = ['x', 'y', 'z'].filter((k) => ult[k] !== null).sort((a, b) => ult[b] - ult[a])[0];
    const lim = serie.metrica === 'velocidad' ? limitesIsoCentro(currentData && currentData.asset) : null;
    $('coTriaxialResumen').textContent = `Último día ${fechaCL(ult.fecha)}: X ${fmtN(ult.x)} · Y ${fmtN(ult.y)} · Z ${fmtN(ult.z)} ${serie.unidad}; eje mayor ${NOMBRE_EJE[mayor] || '—'}${lim ? ` (C/D ISO ${fmtN(lim.cd)} mm/s)` : ''}${mayor === 'y' && ult.y > 1.5 * Math.max(ult.x || 0, ult.z || 0) ? '. Axial dominante: revisar alineación.' : '.'} ${pts.length} días en la ventana.`;
  } else {
    $('coTriaxialResumen').textContent = 'Sin lecturas triaxiales en la ventana de tiempo elegida.';
  }
  const canvas = $('coTriaxialChart');
  if (!canvas || !chartDisponible('centro-triaxial', () => renderTriaxial())) return;
  if (triaxialChart) { triaxialChart.destroy(); triaxialChart = null; }
  if (!pts.length) { toggleChartEmpty90d(canvas, true, 'Sin lecturas triaxiales en la ventana'); return; }
  toggleChartEmpty90d(canvas, false);
  const ct = getChartTheme();
  const labels = pts.map((p) => p.fechaIso);
  const eje = (k, idx) => ({
    label: NOMBRE_EJE[k], data: pts.map((p) => p[k]), borderColor: ct.series[idx], backgroundColor: ct.series[idx],
    tension: 0.2, spanGaps: true, pointRadius: ct.isTv ? 3.5 : 2.5, borderWidth: 2 * (ct.isTv ? 1.25 : 1)
  });
  const datasets = [eje('x', 0), eje('y', 1), eje('z', 2)];
  if (serie.metrica === 'velocidad') {
    const lim = limitesIsoCentro(currentData && currentData.asset);
    datasets.push({ label: `C/D ISO ${fmtN(lim.cd)} mm/s`, data: labels.map(() => lim.cd), borderColor: ct.crit, borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5 });
  }
  triaxialChart = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: ct.animation(labels.length),
      interaction: { mode: 'index', intersect: false }, devicePixelRatio: ct.dpr,
      plugins: { legend: { labels: { color: ct.text, font: { size: Math.round(11 * ct.scale) } } } },
      scales: {
        x: { ticks: { color: ct.text, font: { size: Math.round(10 * ct.scale) }, maxRotation: 45 }, grid: { color: ct.grid } },
        y: { beginAtZero: true, title: { display: true, text: serie.unidad, color: ct.text }, ticks: { color: ct.text, font: { size: Math.round(10 * ct.scale) } }, grid: { color: ct.grid } }
      }
    }
  });
}

function renderCrossChart() {
  if (!chartDisponible('centro-cruce', () => renderCrossChart())) return;
  const canvas = $('coCrossChart');
  if (!canvas) return;

  const activeItems = CROSS_SLOTS.map((sl) => {
    const el = $(sl.id);
    const ser = el && el.value ? availableSeries.find((s) => s.id === el.value) : null;
    return ser ? { slot: sl, series: ser, pts: filterSeriesPointsByGlobalRange(ser.points, ser) } : null;
  }).filter(Boolean);

  if (crossChart) crossChart.destroy();
  if (!activeItems.length) {
    const cortesEq = (currentData && currentData.cortesReinicio) || {};
    toggleChartEmpty90d(canvas, true, mensajeSinDatosVentana(cortesEq.vibraciones || cortesEq.aceite || null));
    return;
  }
  toggleChartEmpty90d(canvas, false);

  // Unificar fechas ordenadas
  const dateSet = new Set();
  activeItems.forEach((it) => it.pts.forEach((p) => dateSet.add(p.fechaIso)));
  const labels = Array.from(dateSet).sort();

  const mapPoints = (pts) => {
    const m = {};
    pts.forEach((p) => { m[p.fechaIso] = p.val; });
    return labels.map((d) => (m[d] !== undefined ? m[d] : null));
  };

  // Si mezclamos vib y oil, vib en eje izquierdo ('y') y oil en derecho ('y1'); si todas son de una técnica, comparar en eje 'y'
  const hasMixedSources = activeItems.some((it) => it.series.source === 'vib')
    && activeItems.some((it) => it.series.source === 'oil');

  const ct = getChartTheme();
  const datasets = activeItems.map((it, idx) => {
    const col = ct.series[idx % ct.series.length] || it.slot.color;
    return {
      label: it.series.label,
      data: mapPoints(it.pts),
      borderColor: col,
      backgroundColor: it.slot.bg,
      yAxisID: hasMixedSources ? (it.series.source === 'vib' ? 'y' : 'y1') : 'y',
      tension: 0.25,
      spanGaps: true,
      pointRadius: ct.isTv ? 4.5 : 3.5,
      borderWidth: (idx === 0 ? 2.6 : 2.1) * (ct.isTv ? 1.25 : 1)
    };
  });

  crossChart = new Chart(canvas, {
    type: 'line',
    plugins: [pluginCursorSincronizado()],
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: ct.animation(labels.length),
      interaction: { mode: 'index', intersect: false },
      devicePixelRatio: ct.dpr,
      plugins: { legend: { labels: { color: ct.text, font: { size: Math.round(11 * ct.scale) } } } },
      scales: {
        x: { ticks: { color: ct.text, font: { size: Math.round(10 * ct.scale) }, maxRotation: 45 }, grid: { color: ct.grid } },
        y: { type: 'linear', position: 'left', beginAtZero: true, ticks: { color: ct.series[0], font: { size: Math.round(10 * ct.scale) } }, grid: { color: ct.grid } },
        y1: { type: 'linear', position: 'right', display: hasMixedSources, beginAtZero: true, ticks: { color: ct.series[1], font: { size: Math.round(10 * ct.scale) } }, grid: { drawOnChartArea: false } }
      }
    }
  });
}

function pearsonCorr(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  return den > 0 ? num / den : null;
}

function computeCrossCorrelations(seriesList) {
  const ranked = enrichAndSortSeries(seriesList, 3).filter((x) => !x.isMetaOrAdd);
  const vibs = ranked.filter((x) => x.series.source === 'vib').slice(0, 4);
  const oils = ranked.filter((x) => x.series.source === 'oil').slice(0, 6);
  const findings = [];
  const maxGapMs = 20 * 86400000;

  const pairCheck = (s1, s2) => {
    const p1 = filterSeriesPointsByGlobalRange(s1.points, s1);
    const p2 = filterSeriesPointsByGlobalRange(s2.points, s2);
    if (p1.length < 3 || p2.length < 3) return null;
    const xs = [];
    const ys = [];
    p1.forEach((a) => {
      let best = null;
      let bestDist = Infinity;
      p2.forEach((b) => {
        const d = Math.abs(a.ms - b.ms);
        if (d <= maxGapMs && d < bestDist) { bestDist = d; best = b; }
      });
      if (best) { xs.push(a.val); ys.push(best.val); }
    });
    if (xs.length < 3) return null;
    const r = pearsonCorr(xs, ys);
    if (r === null || Math.abs(r) < 0.68) return null;
    return { s1, s2, r, n: xs.length };
  };

  vibs.forEach((v) => {
    oils.forEach((o) => {
      const hit = pairCheck(v.series, o.series);
      if (hit) findings.push(hit);
    });
  });

  // También cruzar Silicio vs Fierro (desgaste abrasivo) si existen ambos en aceite
  const fe = oils.find((o) => /fierro|\(fe\)/i.test(o.series.label));
  const si = oils.find((o) => /silicio|\(si\)/i.test(o.series.label));
  if (fe && si) {
    const hit = pairCheck(si.series, fe.series);
    if (hit) findings.push(hit);
  }

  return findings.sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 3);
}

function renderAllVarsTableOnly() {
  const container = $('coAllVarsTable');
  const sumEl = $('coAllVarsSummary');
  if (!container) return;

  const rows = lastAllVarRows || [];
  if (!rows.length) {
    container.innerHTML = '<p class="text-xs text-slate-400 py-4 text-center">Sin variables registradas en la ventana seleccionada.</p>';
    if (sumEl) sumEl.textContent = 'Sin variables en rango.';
    return;
  }

  const critCount = rows.filter((r) => r.pct >= 100).length;
  const warnCount = rows.filter((r) => r.pct >= 70 && r.pct < 100).length;
  if (sumEl) {
    sumEl.textContent = `Total analizado: ${rows.length} variables · ${critCount} crítica(s) (≥100%) · ${warnCount} en alerta (70–99%).`;
  }

  const pillsBox = $('coVarsFilterPills');
  if (pillsBox) {
    pillsBox.querySelectorAll('[data-var-filter]').forEach((btn) => {
      const f = btn.getAttribute('data-var-filter');
      const isOn = f === activeVarsFilter;
      btn.className = isOn
        ? 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-600 text-white border border-indigo-600 transition'
        : 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-slate-700 border border-slate-300 hover:border-indigo-500 transition';
    });
  }

  const filtered = rows.filter((r) => {
    if (activeVarsFilter === 'alert') return r.pct >= 70;
    if (activeVarsFilter === 'vib') return r.source === 'vib';
    if (activeVarsFilter === 'oil') return r.source === 'oil';
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = '<p class="text-xs text-slate-400 py-4 text-center">Ninguna variable coincide con el filtro elegido.</p>';
    return;
  }

  container.innerHTML = `
    <table class="mp-table mp-table--compact w-full text-left border-collapse">
      <thead>
        <tr class="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
          <th class="py-1.5 px-2">Técnica</th>
          <th class="py-1.5 px-2">Variable / punto</th>
          <th class="py-1.5 px-2 text-right">Último</th>
          <th class="py-1.5 px-2 text-right">Tendencia</th>
          <th class="py-1.5 px-2 text-right">Límite</th>
          <th class="py-1.5 px-2 text-right">% Uso</th>
          <th class="py-1.5 px-2 text-right">RUL Est.</th>
          <th class="py-1.5 px-2">Fecha</th>
          <th class="py-1.5 px-2">Estado</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        ${filtered.map((r) => {
          const badgeCls = r.pct >= 100
            ? 'bg-rose-100 text-rose-800'
            : (r.pct >= 70 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800');
          const trendColor = r.deltaPct > 8 ? 'text-rose-600' : (r.deltaPct < -8 ? 'text-emerald-600' : 'text-slate-500');
          const trendTxt = r.prevVal === null ? '—' : `${r.deltaPct > 0 ? '↗ +' : (r.deltaPct < 0 ? '↘ ' : '→ ')}${r.deltaPct.toFixed(0)}%`;
          return `
            <tr>
              <td class="py-1.5 px-2 whitespace-nowrap font-bold ${r.source === 'vib' ? 'text-sky-700' : 'text-purple-700'}">${r.source === 'vib' ? 'VIB / °C' : 'ACEITE'}</td>
              <td class="py-1.5 px-2 font-semibold text-slate-800">${escapeHtml(r.cleanLabel)}</td>
              <td class="py-1.5 px-2 text-right mono font-bold">${r.lastVal} ${escapeHtml(r.unit)}</td>
              <td class="py-1.5 px-2 text-right mono font-semibold ${trendColor}">${trendTxt}</td>
              <td class="py-1.5 px-2 text-right mono text-slate-500">${r.lim}</td>
              <td class="py-1.5 px-2 text-right mono font-extrabold">${r.pct}%</td>
              <td class="py-1.5 px-2 text-right mono">${escapeHtml(r.rulTxt)}</td>
              <td class="py-1.5 px-2 whitespace-nowrap text-slate-500">${escapeHtml(r.lastFecha)}</td>
              <td class="py-1.5 px-2"><span class="px-1.5 py-0.5 rounded-sm text-[10px] font-bold ${badgeCls}">${r.estado}</span></td>
            </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

function renderAnalyticsChartsAndMatrix(metricsCtx = {}) {
  const { vibRecords = [], oilComponents = {}, activeHall = [], critHall = [], pendingSap = [], cycleDays = CICLO_ESTANDAR_DIAS, cicloEstandar = CICLO_ESTANDAR_DIAS } = metricsCtx;
  const rows = [];

  availableSeries.forEach((ser) => {
    const pts = filterSeriesPointsByGlobalRange(ser.points, ser);
    if (!pts.length) return;
    const isMetaOrAdd = /\b(horas|muestra|aditiv|calcio|magnesio|fosforo|fósforo|zinc|molibdeno|boro)\b/i.test(ser.label || '') || esSerieBanda(ser);
    const lim = getDefaultLimitForSeries(ser);
    const last = pts[pts.length - 1];
    const prev = pts.length >= 2 ? pts[pts.length - 2] : null;
    const prevVal = prev ? prev.val : null;
    const deltaPct = prevVal !== null && prevVal !== 0 ? ((last.val - prevVal) / Math.abs(prevVal)) * 100 : 0;
    const ratio = lim > 0 && !isMetaOrAdd ? (last.val / lim) : 0;
    const pct = Math.round(ratio * 100);

    // Mismo RUL que las tarjetas, el KPI y el dictamen (calcularRul, días desde hoy).
    let rulTxt = '—';
    if (pts.length >= 2 && !isMetaOrAdd) {
      const r = calcularRul({ pts: pts.map((q) => ({ ms: q.ms, val: q.val })), umbral: lim, ahora: Date.now() });
      if (r && r.superado) rulTxt = '0d (Superado)';
      else if (r && r.yaCruzo) rulTxt = '0d (Proyectado)';
      else if (r && Number.isFinite(r.dias)) rulTxt = r.dias > 999 ? '>999d' : `${r.dias}d`;
      else rulTxt = 'Estable';
      // Con rango del análisis nocturno, la celda muestra P50 (P10–P90) del punto o del equipo.
      if (ser.source === 'vib' && ser.unit === 'mm/s') {
        const pred = currentData && currentData.prediccion;
        const rango = ser.id === 'VIB::__GLOBAL_MAX__' ? rangoRulDePrediccion(pred) : rangoRulDePrediccion(pred, { punto: ser.label });
        if (rango) rulTxt = textoRangoRulCorto(rango);
      }
    }

    // Vibración (mm/s): estado por zona ISO del equipo; el resto, por % del límite.
    const esVibMm = ser.source === 'vib' && ser.unit === 'mm/s';
    const nivelIso = esVibMm ? evaluarVibracionConLimites(last.val, limitesIsoCentro(currentData && currentData.asset)).nivel : '';
    const estado = isMetaOrAdd ? 'INFO' : (esVibMm
      ? (nivelIso === 'CRITICO' ? 'CRÍTICO' : (nivelIso === 'ALERTA' ? 'ALERTA' : 'NORMAL'))
      : (pct >= 100 ? 'CRÍTICO' : (pct >= 70 ? 'ALERTA' : 'NORMAL')));
    rows.push({
      id: ser.id,
      source: ser.source,
      label: ser.label,
      cleanLabel: String(ser.label || '').replace(/^\[(VIB|TEMP|CF\+|ACEITE[^\]]*)\]\s*/i, ''),
      unit: ser.unit || '',
      lastVal: last.val,
      prevVal,
      deltaPct,
      lim,
      pct,
      ratio,
      rulTxt,
      lastFecha: last.fechaIso,
      isMetaOrAdd,
      estado,
      count: pts.length
    });
  });

  rows.sort((a, b) => {
    if (a.isMetaOrAdd !== b.isMetaOrAdd) return a.isMetaOrAdd ? 1 : -1;
    if (b.pct !== a.pct) return b.pct - a.pct;
    return b.lastFecha.localeCompare(a.lastFecha);
  });

  lastAllVarRows = rows;
  renderAllVarsTableOnly();

  // 1) Top 10 Variables Bar Chart
  const topVars = rows.filter((r) => !r.isMetaOrAdd && !r.id.startsWith('VIB::__GLOBAL_')).slice(0, 10);
  const finalTopVars = topVars.length ? topVars : rows.filter((r) => !r.isMetaOrAdd).slice(0, 10);
  if ($('coVarsBarCount')) {
    $('coVarsBarCount').textContent = finalTopVars.length ? `Top ${finalTopVars.length} de ${rows.filter((r) => !r.isMetaOrAdd).length}` : 'Sin datos';
  }
  const barCanvas = $('coVarsBarChart');
  if (barCanvas && chartDisponible('centro-analitica', () => renderAnalyticsChartsAndMatrix(metricsCtx))) {
    if (varsBarChart) { varsBarChart.destroy(); varsBarChart = null; }
    if (!finalTopVars.length) {
      const cortesEq = (currentData && currentData.cortesReinicio) || {};
      toggleChartEmpty90d(barCanvas, true, mensajeSinDatosVentana(cortesEq.vibraciones || cortesEq.aceite || null));
    } else {
      toggleChartEmpty90d(barCanvas, false);
      varsBarChart = new Chart(barCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: finalTopVars.map((r) => `${r.source === 'vib' ? 'VIB' : 'OIL'} · ${r.cleanLabel.slice(0, 26)}`),
          datasets: [{
            label: '% del límite crítico',
            data: finalTopVars.map((r) => Math.min(200, r.pct)),
            backgroundColor: finalTopVars.map((r) => (r.pct >= 100 ? 'rgba(225,29,72,0.82)' : (r.pct >= 70 ? 'rgba(217,119,6,0.82)' : 'rgba(5,150,105,0.78)'))),
            borderColor: finalTopVars.map((r) => (r.pct >= 100 ? '#be123c' : (r.pct >= 70 ? '#b45309' : '#047857'))),
            borderWidth: 1,
            borderRadius: 4
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: Math.max(2, window.devicePixelRatio || 1),
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const row = finalTopVars[ctx.dataIndex];
                  return row ? `${row.pct}% (${row.lastVal} ${row.unit} / Lím ${row.lim})` : '';
                }
              }
            }
          },
          scales: {
            x: { beginAtZero: true, suggestedMax: 110, title: { display: true, text: '% del límite crítico (100% = umbral falla)', font: { size: 10 } } },
            y: { ticks: { font: { size: 10 }, color: coTextoGrafico() } }
          }
        }
      });
    }
  }

  // 2) Radar de Severidad 360° (6 Dimensiones)
  const maxPctMatching = (fn) => {
    const sub = rows.filter((r) => !r.isMetaOrAdd && fn(r));
    return sub.length ? Math.min(130, Math.max(...sub.map((r) => r.pct))) : 0;
  };
  const dimVib = maxPctMatching((r) => r.source === 'vib' && r.unit === 'mm/s');
  const dimTempCf = maxPctMatching((r) => r.source === 'vib' && (r.unit === '°C' || r.unit === 'CF+'));
  const dimWear = maxPctMatching((r) => r.source === 'oil' && /fierro|\(fe\)|ferrocheck|\bpq\b|cobre|\(cu\)|aluminio|\(al\)|cromo|\(cr\)|plomo|\(pb\)/i.test(r.label));
  const dimContam = maxPctMatching((r) => r.source === 'oil' && /silicio|\(si\)|agua|>\s*(4|6|14)|iso|visc/i.test(r.label));
  const assetCritRadar = String(((activosMap[currentMh] || {}).criticidad || (activosMap[currentMh] || {}).estado || '')).trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const dimHall = (critHall.length || assetCritRadar === 'CRITICO')
    ? 110
    : ((activeHall.length || assetCritRadar === 'ALERTA') ? 75 : 15);
  const dimSap = pendingSap.length ? Math.min(115, 55 + pendingSap.length * 20) : (cycleDays < cicloEstandar ? 65 : 20);

  const dims = [dimVib, dimTempCf, dimWear, dimContam, dimHall, dimSap];
  const maxDim = Math.max(...dims);
  const hasAnyRadarData = Boolean(
    vibRecords.length || Object.keys(oilComponents).length || activeHall.length || pendingSap.length || assetCritRadar === 'ALERTA' || assetCritRadar === 'CRITICO'
  );
  const radarCanvas = $('coRadarChart');
  const saludScore = currentData && currentData.salud ? ` · Salud: ${currentData.salud.score}/100${currentData.salud.limitante ? ` (manda: ${currentData.salud.limitante})` : ''}` : '';
  if ($('coRadarSummary')) {
    if (!hasAnyRadarData) {
      $('coRadarSummary').textContent = `${mensajeSinDatosVentana()}${saludScore}`;
    } else {
      $('coRadarSummary').textContent = `Pico dimensión: ${maxDim}%${saludScore}`;
    }
  }
  if (radarCanvas && chartDisponible('centro-analitica', () => renderAnalyticsChartsAndMatrix(metricsCtx))) {
    if (radarChart) { radarChart.destroy(); radarChart = null; }
    if (!hasAnyRadarData) {
      toggleChartEmpty90d(radarCanvas, true, mensajeSinDatosVentana());
    } else {
      toggleChartEmpty90d(radarCanvas, false);
      radarChart = new Chart(radarCanvas.getContext('2d'), {
      type: 'radar',
      data: {
        labels: ['Vibraciones (mm/s)', 'Temp. / CF+', 'Desgaste Aceite', 'Contam. Aceite', 'Hallazgos', 'SAP / Ciclo'],
        datasets: [
          {
            label: 'Severidad actual (% límite)',
            data: dims,
            backgroundColor: maxDim >= 100 ? 'rgba(225,29,72,0.22)' : (maxDim >= 70 ? 'rgba(217,119,6,0.22)' : 'rgba(2,132,199,0.22)'),
            borderColor: maxDim >= 100 ? '#e11d48' : (maxDim >= 70 ? '#d97706' : '#0284c7'),
            borderWidth: 2.2,
            pointRadius: 3.5
          },
          {
            label: 'Umbral límite (100%)',
            data: [100, 100, 100, 100, 100, 100],
            backgroundColor: 'transparent',
            borderColor: 'rgba(239,68,68,0.65)',
            borderDash: [4, 4],
            borderWidth: 1.5,
            pointRadius: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: Math.max(2, window.devicePixelRatio || 1),
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } },
        scales: {
          r: {
            beginAtZero: true,
            suggestedMax: 120,
            ticks: { stepSize: 30, font: { size: 9 } },
            pointLabels: { font: { size: 10, weight: 'bold' }, color: coTextoGrafico() }
          }
        }
      }
    });
    }
  }
}

// ============================================================================
// Motor de Evaluación, Correlación y Recomendaciones 360°
// ============================================================================
// Texto para cuando el equipo tiene sensor Dynamox vinculado pero la
// exportación no trae valores RMS/temperatura (solo estado y fecha de descarga).
function resumenDynamoxSinValores(data) {
  const dyn = data && data.dynamox;
  if (!dyn || !Array.isArray(dyn.sensores) || !dyn.sensores.length || dyn.conValores > 0) return '';
  const s = [...dyn.sensores].sort((a, b) => String(b.fechaUltimaDescarga || '').localeCompare(String(a.fechaUltimaDescarga || '')))[0];
  const f = /^\d{4}-\d{2}-\d{2}$/.test(s.fechaUltimaDescarga || '')
    ? `${s.fechaUltimaDescarga.slice(8, 10)}-${s.fechaUltimaDescarga.slice(5, 7)}-${s.fechaUltimaDescarga.slice(2, 4)}`
    : 'sin fecha';
  return `Dynamox ${s.idSensor || 'sensor'} · última descarga ${f} · sin valores RMS en la exportación`;
}

// Límites ISO 20816 del equipo según su ficha (resolverLimitesVibracionEquipo).
// El selector Grupo/Soporte de la página solo los sobrescribe si no está en "Según ficha".
function limitesIsoCentro(asset) {
  return limitesVibracionEquipo(asset || {}, {
    grupo: $('coIsoGroup') ? $('coIsoGroup').value : 'auto',
    soporte: $('coIsoSupport') ? $('coIsoSupport').value : 'auto'
  });
}

function evaluateAndRender360(data) {
  const { from: fFiltro, to: tFiltro, preset: pFiltro } = getActiveDateFilter();
  const desdeVentanaIso = fFiltro || ((!tFiltro && pFiltro !== 'all' && pFiltro !== 'last6' && pFiltro !== 'last12')
    ? fechaCortePresetVentana(pFiltro, hoyChile())
    : '');
  const baseConRaw = { ...data, prediccion: data._prediccionRaw !== undefined ? data._prediccionRaw : data.prediccion };
  const vistaDatos = aplicarCortesIntervencionDatos360(baseConRaw, {
    hitos: getEquipoHitos(data.mh),
    desdeVentanaIso,
    hastaIso: tFiltro,
    aplicarIntervenciones: !fFiltro
  });
  data.cortesReinicio = vistaDatos.cortesReinicio;
  data.prediccion = vistaDatos.prediccion;
  const { mh, asset, cicloCfg, hallazgos, sapOrders } = data;
  const { vibRecords, oilComponents } = vistaDatos;

  // Ficha activo
  $('coAssetMh').textContent = mh;
  $('coAssetArea').textContent = (asset && asset.area) || 'Área s/i';
  $('coAssetDesc').textContent = (asset && (asset.descripcion || asset.nombre)) || 'Equipo registrado en MONCON suite';
  pintarEnlacesEquipo360(mh);

  // 1. Ciclo
  const cicloEstandar = cicloEstandarEquipo(asset);
  const cycleDays = cicloCfg && cicloCfg.cycleDays ? Number(cicloCfg.cycleDays) : cicloEstandar;
  const cicloAcotado = cycleDays < cicloEstandar;
  $('kpiCicloVal').textContent = `${cycleDays} días`;
  $('kpiCicloSub').textContent = (cicloCfg && cicloCfg.note) ? cicloCfg.note : (cicloAcotado ? 'Ciclo acotado por seguimiento' : 'Ciclo estándar');
  setBadge('kpiCicloBadge', cicloAcotado ? 'ACOTADO' : 'NORMAL', cicloAcotado ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800');
  // Módulo Seguimientos: abrir uno para este equipo (ventana de alta ya rellena) o ver su historial.
  const subCiclo = $('kpiCicloSub');
  if (subCiclo && subCiclo.parentElement) {
    let seg = $('coSeguimientoAcciones');
    if (!seg) {
      seg = document.createElement('div');
      seg.id = 'coSeguimientoAcciones';
      seg.className = 'mt-2 flex flex-wrap items-center gap-2';
      subCiclo.insertAdjacentElement('afterend', seg);
    }
    seg.innerHTML = `${enlaceCrearSeguimientoHtml({ mh, origen: 'manual', detalle: `Desde Centro 360° · ciclo ${cycleDays} días` })}`
      + `<a href="${escapeHtml(urlModulo('seguimientos', { mh }))}" class="text-xs font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-400">Ver seguimientos</a>`;
  }

  // 2. Hallazgos activos
  const activeHall = hallazgos.filter((h) => esHallazgoAbierto(h));
  const critHall = activeHall.filter((h) => /crit|emerg|deten|a2/i.test(String(h.criticidad || h.severidad || '')));
  $('kpiHallVal').textContent = `${activeHall.length} activo(s)`;
  $('kpiHallSub').textContent = hallazgos.length ? `${hallazgos.length} total en historial` : 'Sin hallazgos registrados';
  setBadge(
    'kpiHallBadge',
    critHall.length ? 'CRÍTICO' : (activeHall.length ? 'ALERTA' : 'OK'),
    critHall.length ? 'bg-rose-100 text-rose-800' : (activeHall.length ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800')
  );

  // 3. SAP
  const pendingSap = sapOrders.filter((o) => o.estadoSAP === 'PENDIENTE' || o.reprogramado);
  const notiSinAdj = sapOrders.filter((o) => o.estadoSAP === 'NOTI' && !o.tieneAdjunto);
  $('kpiSapVal').textContent = `${pendingSap.length} pend. / ${sapOrders.length} total`;
  $('kpiSapSub').textContent = notiSinAdj.length ? `${notiSinAdj.length} NOTI sin informe adjunto` : (sapOrders.length ? 'Órdenes al día' : 'Sin órdenes SAP cargadas');
  setBadge(
    'kpiSapBadge',
    pendingSap.length ? 'PENDIENTE' : (sapOrders.length ? 'AL DÍA' : 'S/D'),
    pendingSap.length ? 'bg-amber-100 text-amber-800' : (sapOrders.length ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600')
  );

  // 4. Vibraciones / Temp (peor valor en la última medición) — centro-360-core
  const { lastVib, maxVib, maxTemp, maxCf } = maximosUltimaMedicion(vibRecords);
  // Vibración contra los límites ISO del equipo (los mismos del dictamen y la
  // línea de tiempo); temperatura y CF+ se evalúan aparte con sus propios umbrales.
  const limIso = limitesIsoCentro(asset);
  const { evalVibIso, nivelVibIso, vibCrit, vibWarn } = nivelesVibracion360({ maxVib, maxTemp, maxCf }, limIso);
  $('kpiVibVal').textContent = lastVib ? `${maxVib !== null ? maxVib + ' mm/s' : '—'}${maxTemp !== null ? ' · ' + maxTemp + '°C' : ''}` : 'Sin datos';
  $('kpiVibSub').textContent = lastVib
    ? `Última: ${normalizeFechaIso(lastVib.fecha) || '—'} (${vibRecords.length} reg.)${maxVib !== null ? ` · ${evalVibIso.zona} ${limIso.norma}` : ''}`
    : ((!fFiltro && data.cortesReinicio && data.cortesReinicio.vibraciones)
        ? `Sin mediciones tras ${data.cortesReinicio.vibraciones.etiqueta} (${data.cortesReinicio.vibraciones.fechaCL})`
        : (resumenDynamoxSinValores(data) || (desdeVentanaIso ? mensajeSinDatosVentana() : 'Carga mediciones en mediciones TAG')));
  setBadge(
    'kpiVibBadge',
    !lastVib ? 'S/D' : (vibCrit ? 'CRÍTICO' : (vibWarn ? 'ALERTA' : 'NORMAL')),
    !lastVib ? 'bg-slate-100 text-slate-600' : (vibCrit ? 'bg-rose-100 text-rose-800' : (vibWarn ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'))
  );

  // 5. Análisis de Aceite (revisar TODAS las variables de cada componente contra su límite real o catálogo)
  const oilComps = Object.values(oilComponents || {});
  // Viscosidad como banda (motores-centro-core); el resto igual que evaluarAceite360.
  const { oilCrit, oilWarn, oilFeHigh, oilSiHigh, oilWaterHigh, oilSummaryParts, lastOilDate } = evaluarAceiteCentro(oilComponents, getDefaultLimitForSeries);
  $('kpiOilVal').textContent = oilComps.length ? (oilSummaryParts.length ? oilSummaryParts.slice(0, 2).join(' · ') : `${oilComps.length} comp. OK`) : 'Sin datos';
  $('kpiOilSub').textContent = oilComps.length
    ? `Última muestra: ${lastOilDate || '—'}`
    : ((!fFiltro && data.cortesReinicio && data.cortesReinicio.aceite)
        ? `Sin muestras tras ${data.cortesReinicio.aceite.etiqueta} (${data.cortesReinicio.aceite.fechaCL})`
        : (desdeVentanaIso ? mensajeSinDatosVentana() : 'Carga Excel en análisis aceite'));
  setBadge(
    'kpiOilBadge',
    !oilComps.length ? 'S/D' : (oilCrit ? 'CRÍTICO' : (oilWarn ? 'ALERTA' : 'NORMAL')),
    !oilComps.length ? 'bg-slate-100 text-slate-600' : (oilCrit ? 'bg-rose-100 text-rose-800' : (oilWarn ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'))
  );

  // Índice de salud v2 (salud-activo-core): el MISMO cálculo que evaluarEquipo360
  // (PanchItA) y el resumen mensual. Usa todos los datos del equipo recortados solo
  // por las intervenciones registradas (no la ventana de fechas, los hitos locales
  // ni el selector Grupo/Soporte, que cambian los gráficos y tarjetas pero no el
  // índice). Informativo: no cambia estados, alarmas, A1/A2, ISO ni el ciclo.
  data.salud = saludActivoDe360(aplicarCortesIntervencionDatos360(baseConRaw), { ahora: Date.now(), grupo: data.grupoAviso || null });
  renderSaludPorQue(data.salud);
  programarGuardadoSalud();

  const hasVib = Boolean(lastVib);
  const hasOil = oilComps.some((c) => c && Array.isArray(c.samples) && c.samples.length > 0);
  const faltantes = [];
  if (!hasVib) faltantes.push('Vibraciones');
  if (!hasOil) faltantes.push('Análisis de Aceite');

  // 6. Proyección RUF / RUL Predictivo Integrada (Vibración + Tribología + Rango de Fechas + Corte post-intervención)
  const filterPointsByRulRange = (points, seriesObj) => filterSeriesPointsByGlobalRange(points, seriesObj);

  // RUL único (calcularRul de decision-rul.js): regresión lineal de las últimas
  // mediciones en días reales, contado desde HOY. Lo usan la tarjeta, el KPI,
  // la ventana crítica, el dictamen y la tabla (antes eran cuatro cálculos).
  const ahoraRul = Date.now();
  const calcSeriesRul = (seriesObj, threshold) => rulDeSerie(seriesObj, threshold, { ahora: ahoraRul, filtrar: filterPointsByRulRange });

  // Poblar selectores de variable RUL (Principal + Cruce Aceite/Vibración)
  const populateRulSeriesSelector = () => {
    const sel = $('coRulSeries');
    const selCross = $('coRulCrossSeries');
    if (!sel) return;
    const isSameMh = sel.dataset.currentMh === mh;
    const prevVal = isSameMh ? sel.value : '';
    const prevCrossVal = selCross && selCross.dataset.currentMh === mh ? selCross.value : '__AUTO__';
    sel.innerHTML = '';
    sel.dataset.currentMh = mh;

    const ranked = enrichAndSortSeries(availableSeries, 2);
    if (!ranked.length) {
      sel.innerHTML = '<option value="">Sin series con ≥ 2 puntos</option>';
      if (selCross) {
        selCross.innerHTML = '<option value="">Sin cruce (1 variable)</option>';
        selCross.dataset.currentMh = mh;
      }
      return;
    }

    ranked.forEach((item) => {
      const opt = document.createElement('option');
      opt.value = item.series.id;
      opt.textContent = formatSeriesOptionText(item);
      sel.appendChild(opt);
    });

    if (prevVal && ranked.some((x) => x.series.id === prevVal)) {
      sel.value = prevVal;
    } else if (ranked[0]) {
      sel.value = ranked[0].series.id;
    }

    const chosen = ranked.find((x) => x.series.id === sel.value);
    const limInp = $('coRulLimit');
    if (chosen && limInp && (!prevVal || sel.dataset.lastAutoSeries !== chosen.series.id)) {
      limInp.value = chosen.lim;
      sel.dataset.lastAutoSeries = chosen.series.id;
    }

    if (selCross) {
      selCross.innerHTML = '<option value="">Sin cruce (1 variable en unidad real)</option>';
      selCross.dataset.currentMh = mh;
      ranked.forEach((item) => {
        const opt = document.createElement('option');
        opt.value = item.series.id;
        opt.textContent = formatSeriesOptionText(item);
        selCross.appendChild(opt);
      });

      if (prevCrossVal !== '__AUTO__' && (prevCrossVal === '' || ranked.some((x) => x.series.id === prevCrossVal))) {
        selCross.value = prevCrossVal;
      } else if (chosen) {
        const oppSource = chosen.series.source === 'vib' ? 'oil' : 'vib';
        const autoOpp = ranked.find((x) => x.series.source === oppSource && !x.isMetaOrAdd && (oppSource !== 'vib' || x.series.unit === 'mm/s'))
          || ranked.find((x) => x.series.source === oppSource && !x.isMetaOrAdd)
          || null;
        selCross.value = autoOpp ? autoOpp.series.id : '';
      }

      const chosenCross = ranked.find((x) => x.series.id === selCross.value);
      const crossLimInp = $('coRulCrossLimit');
      if (chosenCross && crossLimInp && (prevCrossVal === '__AUTO__' || selCross.dataset.lastAutoSeries !== chosenCross.series.id)) {
        crossLimInp.value = chosenCross.lim;
        selCross.dataset.lastAutoSeries = chosenCross.series.id;
      }
    }
  };

  const renderIntegratedRufRul = (syncLimitMode = false) => {
    const lim = limIso;
    const colapsoVal = Number($('coCollapseLimit') && $('coCollapseLimit').value) || 11.0;

    if ($('coRulIsoZones')) {
      $('coRulIsoZones').textContent = `A/B: ${lim.ab} · B/C: ${lim.bc} · C/D: ${lim.cd} mm/s · ${lim.norma}${lim.origen === 'manual' ? ' (manual)' : ''}`;
    }

    const rankedAll = enrichAndSortSeries(availableSeries, 2);
    const vibSeries = rankedAll.filter((x) => x.series.source === 'vib' && x.series.unit === 'mm/s').map((x) => x.series);
    const oilSeries = rankedAll.filter((x) => x.series.source === 'oil' && !x.isMetaOrAdd).map((x) => x.series);

    const gVibSerie = availableSeries.find((x) => x.id === 'VIB::__GLOBAL_MAX__') || vibSeries[0] || null;
    const vibRul = calcSeriesRul(gVibSerie, lim.cd);
    const vibColapso = calcSeriesRul(gVibSerie, colapsoVal);
    const oilRul = calcSeriesRul(oilSeries[0], getDefaultLimitForSeries(oilSeries[0]));

    const selId = ($('coRulSeries') && $('coRulSeries').value) || '';
    const activeSeriesObj = availableSeries.find((s) => s.id === selId) || vibSeries[0] || oilSeries[0] || null;
    if ((syncLimitMode === true || syncLimitMode === 'primary') && activeSeriesObj && $('coRulLimit')) {
      $('coRulLimit').value = getDefaultLimitForSeries(activeSeriesObj);
    }
    const activeLimit = Number($('coRulLimit') && $('coRulLimit').value) || getDefaultLimitForSeries(activeSeriesObj);
    const activeRul = calcSeriesRul(activeSeriesObj, activeLimit);

    const crossSelId = ($('coRulCrossSeries') && $('coRulCrossSeries').value) || '';
    const crossSeriesObj = crossSelId && crossSelId !== selId
      ? availableSeries.find((s) => s.id === crossSelId) || null
      : null;
    if (syncLimitMode === 'cross' && crossSeriesObj && $('coRulCrossLimit')) {
      $('coRulCrossLimit').value = getDefaultLimitForSeries(crossSeriesObj);
    }
    const crossLimit = Number($('coRulCrossLimit') && $('coRulCrossLimit').value) || getDefaultLimitForSeries(crossSeriesObj);
    const crossRul = calcSeriesRul(crossSeriesObj, crossLimit);

    const isCrossActive = Boolean(activeRul && crossRul);
    if ($('coRulDataCount')) {
      const { from: fManual } = getActiveDateFilter();
      const cortesEq = (currentData && currentData.cortesReinicio) || {};
      const notaCorte = !fManual
        ? [textoCorteReinicio(cortesEq.vibraciones), textoCorteReinicio(cortesEq.aceite)].filter(Boolean).join(' · ')
        : '';
      const sufCorte = notaCorte ? ` · ${notaCorte}` : '';
      if (isCrossActive) {
        $('coRulDataCount').textContent = `Cruce activo (% límite): ${activeRul.pts.length} pts (${activeRul.series.source === 'vib' ? 'Vib' : 'Aceite'}) × ${crossRul.pts.length} pts (${crossRul.series.source === 'vib' ? 'Vib' : 'Aceite'})${sufCorte}`;
      } else if (activeRul) {
        $('coRulDataCount').textContent = `${activeRul.pts.length} puntos en rango · R²=${(activeRul.r2 * 100).toFixed(0)}%${sufCorte}`;
      } else {
        $('coRulDataCount').textContent = `Sin ≥ 2 puntos en el rango elegido${sufCorte}`;
      }
    }

    const fmtRulCard = (r, valEl, subEl, emptyTxt, extra = '') => {
      if (!valEl || !subEl) return;
      if (!r) {
        valEl.textContent = 'S/D';
        subEl.textContent = emptyTxt;
      } else if (r.superado) {
        valEl.textContent = 'SUPERADO (0 d)';
        subEl.textContent = `${r.lastVal} > límite ${r.threshold} (${r.series.label})`;
      } else if (r.yaCruzo) {
        valEl.textContent = '0 días (proyectado)';
        subEl.textContent = `La tendencia ya habría pasado ${r.threshold}: última medición hace ${r.antiguedad} d`;
      } else if (r.estable) {
        valEl.textContent = 'Estable';
        subEl.textContent = `${r.lastVal} ${r.series.unit} (${r.slope < 0 ? 'a la baja' : 'sin alza'} en rango)`;
      } else {
        valEl.textContent = `${r.dias} días`;
        subEl.textContent = `+${r.slope.toFixed(3)} ${r.series.unit}/día → límite ${r.threshold}`;
      }
      if (extra) subEl.textContent += extra;
    };

    const colapsoTxt = vibColapso && colapsoVal > lim.cd
      ? ` · colapso ${colapsoVal}: ${vibColapso.superado || vibColapso.yaCruzo ? '0 d' : (vibColapso.dias !== null ? `${vibColapso.dias} d` : 'sin alza')}`
      : '';
    fmtRulCard(vibRul, $('coRulVibVal'), $('coRulVibSub'), 'Requiere ≥ 2 mediciones mm/s', vibRul ? ` (C/D ISO)${colapsoTxt}` : '');
    fmtRulCard(oilRul, $('coRulOilVal'), $('coRulOilSub'), 'Requiere ≥ 2 muestras de aceite');
    // Rango del análisis nocturno (máximo global vs C/D ISO): reemplaza el valor lineal de la tarjeta.
    // Se calcula con TODO el historial: con filtro de fechas se avisa en la tarjeta, el KPI y la ventana.
    const rangoVib = rangoRulDePrediccion(currentData && currentData.prediccion);
    const notaRangoFiltro = rangoVib && filtroFechasActivo() ? ' · rango nocturno con todo el historial (no usa el filtro de fechas)' : '';
    if (rangoVib && $('coRulVibVal') && $('coRulVibSub')) {
      $('coRulVibVal').textContent = rangoVib.superado ? 'SUPERADO (0 d)' : `${rangoVib.p50} días`;
      $('coRulVibSub').textContent = `${textoRangoRul(rangoVib)} (análisis nocturno, C/D ISO ${lim.cd} mm/s)${notaRangoFiltro}`;
    }
    // Comportamiento anómalo Dynamox (nightly, fase 4): aviso aunque no cruce ISO.
    const anom = anomaliaDePrediccion(currentData && currentData.prediccion);
    const anomBox = $('coAnomaliaBox');
    if (anomBox) {
      anomBox.classList.toggle('hidden', !anom);
      const anomTxt = $('coAnomaliaText');
      if (anomTxt) anomTxt.textContent = anom ? `${textoAnomalia(anom)} (sensores Dynamox, análisis nocturno; z ${String(anom.score).replace('.', ',')}).` : '';
    }

    const chartTarget = activeRul || crossRul || vibRul || oilRul;
    const rulEffDays = rulDiasEfectivos;

    // Ventana Crítica y KPI: vibración (máximo global vs C/D ISO del equipo) y
    // aceite (peor variable vs su límite). Las variables que se eligen a mano
    // para el gráfico no cambian el KPI, así coincide con el dictamen. Con rango
    // nocturno, la vibración vale su P50 (rulQueManda), igual que la tarjeta.
    const manda = rulQueManda({ vibDias: vibRul ? rulEffDays(vibRul) : null, oilDias: oilRul ? rulEffDays(oilRul) : null, rango: rangoVib });
    const mandaRango = manda.conRango && manda.fuente === 'vib';
    const winnerRul = manda.fuente === 'vib' ? vibRul : (manda.fuente === 'oil' ? oilRul : null);
    const winnerDays = manda.dias === null ? rulEffDays(null) : manda.dias;
    const textoP50 = (r) => (r.superado ? 'ya en zona D (análisis nocturno)' : `P50 nocturno (P10–P90: ${r.p10}–${r.p90 ?? '?'} d)`);

    if ($('coRulMinVal') && $('coRulMinSub') && mandaRango) {
      const dOilR = manda.oilDias;
      $('coRulMinVal').textContent = `${winnerDays} días`;
      $('coRulMinSub').textContent = `Primero en Vibración · ${textoP50(rangoVib)}${Number.isFinite(dOilR) ? ` vs Aceite: ${dOilR}d` : ''}${notaRangoFiltro}`;
    } else if ($('coRulMinVal') && $('coRulMinSub')) {
      if (!winnerRul) {
        $('coRulMinVal').textContent = 'S/D';
        $('coRulMinSub').textContent = 'Sin series suficientes en rango';
      } else if (winnerDays === 0) {
        const superados = [];
        if (vibRul && vibRul.superado) superados.push('Vibración');
        if (oilRul && oilRul.superado) superados.push('Aceite');
        if (!superados.length) superados.push(winnerRul.series.source === 'vib' ? 'Vibración' : 'Aceite');
        $('coRulMinVal').textContent = '0 días';
        $('coRulMinSub').textContent = winnerRul.superado
          ? `Superado en ${superados.join(' + ')} (${winnerRul.lastVal} > ${winnerRul.threshold})`
          : `Proyección ya pasó ${winnerRul.threshold} (medición de hace ${winnerRul.antiguedad} d)`;
      } else if (!Number.isFinite(winnerDays)) {
        $('coRulMinVal').textContent = 'Estable';
        $('coRulMinSub').textContent = vibRul && oilRul ? 'Vib y aceite sin alza en rango' : (winnerRul.slope < 0 ? 'Tendencia a la baja en rango' : 'Sin degradación activa');
      } else {
        const srcTag = winnerRul.series.source === 'vib' ? 'Vibración' : 'Tribología';
        const dVib = manda.vibDias === null ? rulEffDays(vibRul) : manda.vibDias;
        const dOil = rulEffDays(oilRul);
        const compNote = (Number.isFinite(dVib) && Number.isFinite(dOil))
          ? `Vib: ${dVib}d vs Aceite: ${dOil}d`
          : `Proyección lineal: ${winnerRul.dias}d`;
        $('coRulMinVal').textContent = `${winnerDays} días`;
        $('coRulMinSub').textContent = `Primero en ${srcTag} · ${compNote}`;
      }
    }

    // Dictamen RUF cruzado automático (Vibraciones × Tribología × Hitos)
    const rufEl = $('coRufText');
    let computedRufText = '';
    if (rufEl) {
      const hitos = getEquipoHitos(mh);
      const { from: fManualHito } = getActiveDateFilter();
      const cortesEqHito = (currentData && currentData.cortesReinicio) || {};
      const cortesTxt = !fManualHito
        ? [textoCorteReinicio(cortesEqHito.vibraciones), textoCorteReinicio(cortesEqHito.aceite)].filter(Boolean).join(' · ')
        : '';
      const hitoNota = [
        cortesTxt ? ` · Línea base reiniciada (${cortesTxt}).` : '',
        hitos.length ? ` · Hitos registrados: ${hitos.slice(-2).map((h) => `${h.fecha || 's/f'} (${h.nota})`).join(', ')}.` : ''
      ].join('');
      const vibModeTxt = (maxCf !== null && maxCf > 10)
        ? 'Patrón vibratorio compatible con impactos/daño incipiente en rodamiento (CF+ elevado).'
        : (vibCrit || vibWarn
            ? `Severidad ${nivelVibIso === 'CRITICO' || nivelVibIso === 'ALERTA' ? `vibratoria ISO ${evalVibIso.zona}` : 'térmica'} (${maxVib ?? '—'} mm/s${maxTemp !== null ? `, ${maxTemp}°C` : ''}).`
            : '');

      const vibDegrading = Boolean(vibRul && (vibRul.superado || (!vibRul.estable && vibRul.dias !== null)));
      const oilDegrading = Boolean(oilRul && (oilRul.superado || (!oilRul.estable && oilRul.dias !== null)));

      if (!winnerRul) {
        computedRufText = `Selecciona una variable con al menos 2 registros en el rango de fechas para calcular RUF y RUL.${hitoNota}`;
      } else if (vibDegrading && oilDegrading) {
        computedRufText = `CONVERGENCIA CRÍTICA VIBRACIÓN × TRIBOLOGÍA: Ambas técnicas muestran degradación activa (${vibRul.series.label} y ${oilRul.series.label}). Falla avanzada en curso (desgaste + respuesta dinámica) — priorizar intervención conjunta.${vibModeTxt ? ' ' + vibModeTxt : ''}${hitoNota}`;
      } else if (oilDegrading && vibRul && !vibDegrading) {
        computedRufText = `ALERTA TEMPRANA TRIBOLÓGICA: ${oilRul.series.label} proyecta agotamiento (${oilRul.superado ? 'límite superado' : `${rulEffDays(oilRul)} días`}) mientras la vibración global sigue estable (${vibRul.lastVal} mm/s). Desgaste/contaminación en etapa temprana antes de manifestarse en vibración.${hitoNota}`;
      } else if (vibDegrading && oilRul && !oilDegrading) {
        computedRufText = `MODO DE FALLA DINÁMICO/MECÁNICO: ${vibRul.series.label} degrada (${vibRul.superado ? 'límite superado' : `${rulEffDays(vibRul)} días`}) con lubricante estable (${oilRul.series.label}: ${oilRul.lastVal} ${oilRul.series.unit}). Evaluar desbalanceo, desalineamiento, soltura o falla eléctrica.${vibModeTxt ? ' ' + vibModeTxt : ''}${hitoNota}`;
      } else if (winnerRul.superado) {
        computedRufText = `${winnerRul.series.label} supera el límite (${winnerRul.lastVal} ≥ ${winnerRul.threshold}). ${vibModeTxt || (oilFeHigh ? 'Desgaste ferroso activo en lubricante.' : 'Requiere verificación en terreno o intervención.')}${hitoNota}`;
      } else if (winnerRul.estable) {
        computedRufText = `${winnerRul.series.label} presenta tendencia ${winnerRul.slope < 0 ? 'descendente (en recuperación)' : 'estable'} dentro del rango analizado. ${vibModeTxt || 'Continuar monitoreo preventivo.'}${hitoNota}`;
      } else {
        computedRufText = `Degradación proyectada en ${winnerRul.series.label} a +${winnerRul.slope.toFixed(2)} ${winnerRul.series.unit}/día (R² ${(winnerRul.r2 * 100).toFixed(0)}%). Ventana estimada: ${winnerDays} días. ${vibModeTxt}${hitoNota}`;
      }
      rufEl.textContent = computedRufText;
    }

    // Decisión para jefatura: intervenir, seguir con seguimiento o mantener monitoreo.
    try {
      const gSerie = gVibSerie;
      const vibPts = gSerie ? filterPointsByRulRange(gSerie.points, gSerie).map((q) => ({ ms: q.ms, val: q.val })) : [];
      const decision = dictaminarEquipo({
        vibPts,
        limites: lim,
        aceite: oilRul ? {
          label: oilRul.series.label.replace(/^\[ACEITE[^\]]*\]\s*/, ''),
          lastVal: oilRul.lastVal,
          limite: oilRul.threshold,
          dias: rulEffDays(oilRul),
          superado: oilRul.superado,
          degradando: !oilRul.estable
        } : null,
        hallazgosActivos: activeHall.map((h) => ({ nivel: normalizarSeveridadHallazgo(h.criticidad || h.severidad) })),
        detenciones: detencionesDesde(currentData && currentData.detenciones, DIAS_DETENCION_RECIENTE),
        cf: maxCf,
        ahora: ahoraRul,
        rangoRul: rangoRulDePrediccion(currentData && currentData.prediccion, { ahora: ahoraRul })
      });
      latestDecision = { ...decision, texto: textoJefatura(mh, decision, (currentData && currentData.asset && currentData.asset.area) || '') };
      renderDecision(latestDecision);
    } catch (e) { console.warn('Decisión RUL:', e); }

    latestRulSummary = {
      vibVal: ($('coRulVibVal') && $('coRulVibVal').textContent) || 'S/D',
      vibSub: ($('coRulVibSub') && $('coRulVibSub').textContent) || '',
      oilVal: ($('coRulOilVal') && $('coRulOilVal').textContent) || 'S/D',
      oilSub: ($('coRulOilSub') && $('coRulOilSub').textContent) || '',
      minVal: ($('coRulMinVal') && $('coRulMinVal').textContent) || 'S/D',
      minSub: ($('coRulMinSub') && $('coRulMinSub').textContent) || '',
      rufText: computedRufText || (($('coRufText') && $('coRufText').textContent) || '')
    };

    if ($('kpiRulVal') && $('kpiRulSub')) {
      const kpiTarget = winnerRul;
      if (mandaRango) {
        $('kpiRulVal').textContent = `${winnerDays} días`;
        $('kpiRulSub').textContent = `Vib · ${textoP50(rangoVib)}${notaRangoFiltro}`;
        if (winnerDays === 0) setBadge('kpiRulBadge', 'CRÍTICO', 'bg-rose-100 text-rose-800');
        else setBadge('kpiRulBadge', winnerDays <= 15 ? 'ACOTADO' : 'ESTIMADO', winnerDays <= 15 ? 'bg-amber-100 text-amber-800' : 'bg-cyan-100 text-cyan-800');
      } else if (!hasVib && !hasOil) {
        $('kpiRulVal').textContent = 'S/D';
        $('kpiRulSub').textContent = resumenDynamoxSinValores(currentData) ? 'Sin series: Dynamox vinculado sin valores RMS' : 'Sin series históricas';
        setBadge('kpiRulBadge', 'S/D', 'bg-slate-100 text-slate-600');
      } else if (!kpiTarget) {
        $('kpiRulVal').textContent = '≥ 2 reg.';
        $('kpiRulSub').textContent = 'Ajustar rango o variable';
        setBadge('kpiRulBadge', 'PARCIAL', 'bg-slate-100 text-slate-600');
      } else if (winnerDays === 0) {
        $('kpiRulVal').textContent = '0 días';
        $('kpiRulSub').textContent = `Superado (${kpiTarget.series.source === 'vib' ? 'Vib' : 'Aceite'}) · ver curva`;
        setBadge('kpiRulBadge', 'CRÍTICO', 'bg-rose-100 text-rose-800');
      } else if (!Number.isFinite(winnerDays)) {
        $('kpiRulVal').textContent = 'Estable';
        $('kpiRulSub').textContent = 'Sin degradación activa';
        setBadge('kpiRulBadge', 'OK', 'bg-emerald-100 text-emerald-800');
      } else {
        $('kpiRulVal').textContent = `${winnerDays} días`;
        $('kpiRulSub').textContent = `${kpiTarget.series.source === 'vib' ? 'Vib' : 'Aceite'} · ~${winnerDays * 24} h ↓`;
        setBadge('kpiRulBadge', winnerDays <= 15 ? 'ACOTADO' : 'ESTIMADO', winnerDays <= 15 ? 'bg-amber-100 text-amber-800' : 'bg-cyan-100 text-cyan-800');
      }
    }

    // Motores de análisis (2026-12-31): RUL del segmento vigente con rango, por
    // punto de vibración y por ciclo de aceite. Reemplazan a la proyección lineal
    // en las tarjetas y la ventana crítica; sin base dicen «Datos insuficientes».
    // El rango del análisis nocturno, si existe, sigue mandando en vibración.
    try {
      const motores = evaluarMotoresEquipo({
        series: availableSeries,
        oilComponents,
        intervenciones: (currentData && currentData.intervenciones) || [],
        cortesReinicio: (currentData && currentData.cortesReinicio) || {},
        limites: lim,
        // Órdenes de Control SAP del equipo: «cambio de aceite» NOTI/CTEC = cambio registrado (solo lectura).
        sapOrders: (currentData && currentData.sapOrders) || [],
        mh: (currentData && currentData.mh) || '',
        ahora: ahoraRul
      });
      latestMotores = motores;
      if (!rangoVib && $('coRulVibVal') && $('coRulVibSub') && motores.vibracion.puntos.length) {
        $('coRulVibVal').textContent = motores.tarjetaVib.valor;
        $('coRulVibSub').textContent = `${motores.tarjetaVib.sub} (C/D ISO ${lim.cd} mm/s)`;
      }
      if ($('coRulOilVal') && $('coRulOilSub') && motores.aceite.componentes.length) {
        $('coRulOilVal').textContent = motores.tarjetaOil.valor;
        $('coRulOilSub').textContent = motores.tarjetaOil.sub;
      }
      if (hasVib || hasOil) {
        const vc = ventanaCriticaMotores(motores, rangoVib);
        if ($('coRulMinVal') && $('coRulMinSub')) {
          $('coRulMinVal').textContent = vc.valor;
          $('coRulMinSub').textContent = `${vc.sub}${notaRangoFiltro}`;
        }
        if ($('kpiRulVal') && $('kpiRulSub')) {
          $('kpiRulVal').textContent = vc.valor;
          $('kpiRulSub').textContent = vc.insuficiente ? 'Sin base para un plazo · ver motivo ↓' : vc.sub;
          if (vc.insuficiente) setBadge('kpiRulBadge', 'S/D', 'bg-slate-100 text-slate-600');
          else if (vc.dias === 0) setBadge('kpiRulBadge', 'CRÍTICO', 'bg-rose-100 text-rose-800');
          else if (!Number.isFinite(vc.dias)) setBadge('kpiRulBadge', 'OK', 'bg-emerald-100 text-emerald-800');
          else setBadge('kpiRulBadge', vc.dias <= 15 ? 'ACOTADO' : 'ESTIMADO', vc.dias <= 15 ? 'bg-amber-100 text-amber-800' : 'bg-cyan-100 text-cyan-800');
        }
      }
      renderMotores(motores);
      latestRulSummary = {
        ...latestRulSummary,
        vibVal: ($('coRulVibVal') && $('coRulVibVal').textContent) || latestRulSummary.vibVal,
        vibSub: ($('coRulVibSub') && $('coRulVibSub').textContent) || latestRulSummary.vibSub,
        oilVal: ($('coRulOilVal') && $('coRulOilVal').textContent) || latestRulSummary.oilVal,
        oilSub: ($('coRulOilSub') && $('coRulOilSub').textContent) || latestRulSummary.oilSub,
        minVal: ($('coRulMinVal') && $('coRulMinVal').textContent) || latestRulSummary.minVal,
        minSub: ($('coRulMinSub') && $('coRulMinSub').textContent) || latestRulSummary.minSub
      };
    } catch (e) { console.warn('Motores de análisis:', e); }

    // Gráfico de proyección RUL (Modo Cruzado % del Límite si hay 2 variables, o unidad real si hay 1)
    const ctxRul = $('coRulChart');
    if (ctxRul && chartDisponible('centro-rul', () => evaluateAndRender360(data))) {
      if (rulChart) { rulChart.destroy(); rulChart = null; }
      if (isCrossActive) {
        const buildProjPoints = (r) => {
          const out = [];
          if (!r.estable && !r.superado && r.diasProy !== null) {
            const lastMs = r.pts[r.pts.length - 1].ms;
            const projDias = Math.min(365, r.diasProy);
            for (let s = 1; s <= 4; s++) {
              const dStep = Math.round((projDias * s) / 4);
              const dt = new Date(lastMs + dStep * 86400000);
              const val = Number((r.lastVal + r.slope * dStep).toFixed(2));
              out.push({ fechaIso: dt.toISOString().slice(0, 10), val });
            }
          }
          return out;
        };

        const p1Proj = buildProjPoints(activeRul);
        const p2Proj = buildProjPoints(crossRul);
        const dateSet = new Set([
          ...activeRul.pts.map((p) => p.fechaIso),
          ...p1Proj.map((p) => p.fechaIso),
          ...crossRul.pts.map((p) => p.fechaIso),
          ...p2Proj.map((p) => p.fechaIso)
        ]);
        const labels = Array.from(dateSet).sort();

        const mapSeriesToPct = (r, projArr) => {
          const histMap = new Map();
          r.pts.forEach((p) => histMap.set(p.fechaIso, p.val));
          const projMap = new Map();
          const lastHist = r.pts[r.pts.length - 1];
          if (projArr.length && lastHist) projMap.set(lastHist.fechaIso, lastHist.val);
          projArr.forEach((p) => projMap.set(p.fechaIso, p.val));

          const histPct = labels.map((d) => (histMap.has(d) ? Number(((histMap.get(d) / r.threshold) * 100).toFixed(1)) : null));
          const projPct = labels.map((d) => (projMap.has(d) ? Number(((projMap.get(d) / r.threshold) * 100).toFixed(1)) : null));
          const histRaw = labels.map((d) => (histMap.has(d) ? histMap.get(d) : null));
          const projRaw = labels.map((d) => (projMap.has(d) ? projMap.get(d) : null));
          return { histPct, projPct, histRaw, projRaw };
        };

        const m1 = mapSeriesToPct(activeRul, p1Proj);
        const m2 = mapSeriesToPct(crossRul, p2Proj);

        const datasets = [
          {
            label: `Histórico 1: ${activeRul.series.label} (% lím ${activeRul.threshold} ${activeRul.series.unit})`,
            data: m1.histPct,
            rawVals: m1.histRaw,
            unit: activeRul.series.unit,
            limit: activeRul.threshold,
            borderColor: document.documentElement.getAttribute('data-theme') === 'dark' ? '#a8a49e' : '#4a4744',
            backgroundColor: 'rgba(122,117,111,0.10)',
            borderWidth: 2.5,
            tension: 0.2,
            spanGaps: true,
            pointRadius: 4,
            fill: false
          },
          {
            label: `Proyección 1 (${activeRul.superado ? 'Superado' : activeRul.estable ? 'Estable' : `${activeRul.dias}d`})`,
            data: m1.projPct,
            rawVals: m1.projRaw,
            unit: activeRul.series.unit,
            limit: activeRul.threshold,
            borderColor: '#F59E0B',
            borderDash: [6, 4],
            borderWidth: 2.2,
            spanGaps: true,
            pointRadius: 3,
            fill: false
          },
          {
            label: `Histórico 2: ${crossRul.series.label} (% lím ${crossRul.threshold} ${crossRul.series.unit})`,
            data: m2.histPct,
            rawVals: m2.histRaw,
            unit: crossRul.series.unit,
            limit: crossRul.threshold,
            borderColor: '#9333EA',
            backgroundColor: 'rgba(147,51,234,0.10)',
            borderWidth: 2.5,
            tension: 0.2,
            spanGaps: true,
            pointRadius: 4,
            fill: false
          },
          {
            label: `Proyección 2 (${crossRul.superado ? 'Superado' : crossRul.estable ? 'Estable' : `${crossRul.dias}d`})`,
            data: m2.projPct,
            rawVals: m2.projRaw,
            unit: crossRul.series.unit,
            limit: crossRul.threshold,
            borderColor: '#059669',
            borderDash: [5, 3],
            borderWidth: 2.2,
            spanGaps: true,
            pointRadius: 3,
            fill: false
          },
          {
            label: 'Límite unificado de falla / colapso (100%)',
            data: labels.map(() => 100),
            borderColor: '#EF4444',
            borderDash: [4, 4],
            borderWidth: 1.8,
            pointRadius: 0,
            fill: false
          }
        ];

        const ctRul1 = getChartTheme();
        rulChart = new Chart(ctxRul.getContext('2d'), {
          type: 'line',
          plugins: [pluginCursorSincronizado()],
          data: { labels, datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: ctRul1.animation(labels.length),
            devicePixelRatio: ctRul1.dpr,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { position: 'top', labels: { color: ctRul1.text, boxWidth: 10, font: { size: Math.round(11 * ctRul1.scale) } } },
              tooltip: {
                callbacks: {
                  label: (ctx) => {
                    const ds = ctx.dataset;
                    const pct = ctx.parsed && ctx.parsed.y;
                    if (pct === null || pct === undefined) return null;
                    if (ds.rawVals && ds.rawVals[ctx.dataIndex] !== null && ds.rawVals[ctx.dataIndex] !== undefined) {
                      return `${ds.label.split(':')[0]}: ${pct}% (${ds.rawVals[ctx.dataIndex]} ${ds.unit} / Lím ${ds.limit})`;
                    }
                    return `${ds.label}: ${pct}%`;
                  }
                }
              }
            },
            scales: {
              x: { ticks: { color: ctRul1.text, font: { size: Math.round(10 * ctRul1.scale) } }, grid: { color: ctRul1.grid } },
              y: {
                beginAtZero: true,
                ticks: { color: ctRul1.text, font: { size: Math.round(10 * ctRul1.scale) } },
                grid: { color: ctRul1.grid },
                title: { display: true, color: ctRul1.text, text: '% respecto al límite crítico (100% = colapso)' }
              }
            }
          }
        });
      } else if (chartTarget && chartTarget.pts && chartTarget.pts.length) {
        const labels = chartTarget.pts.map((p) => p.fechaIso);
        const histData = chartTarget.pts.map((p) => p.val);
        const projLin = Array.from({ length: histData.length }, () => null);
        const projExp = Array.from({ length: histData.length }, () => null);
        projLin[projLin.length - 1] = chartTarget.lastVal;
        projExp[projExp.length - 1] = chartTarget.lastVal;

        if (!chartTarget.estable && !chartTarget.superado && chartTarget.diasProy !== null) {
          const lastMs = chartTarget.pts[chartTarget.pts.length - 1].ms;
          const projDias = Math.min(365, chartTarget.diasProy);
          const steps = 4;
          for (let s = 1; s <= steps; s++) {
            const dStep = Math.round((projDias * s) / steps);
            const dt = new Date(lastMs + dStep * 86400000);
            labels.push(dt.toISOString().slice(0, 10));
            histData.push(null);
            projLin.push(Number((chartTarget.lastVal + chartTarget.slope * dStep).toFixed(2)));
            if (chartTarget.expA && chartTarget.expB > 0.002) {
              const valExp = chartTarget.expA * Math.exp(chartTarget.expB * (chartTarget.lastX + dStep));
              projExp.push(Number(Math.min(chartTarget.threshold * 1.3, valExp).toFixed(2)));
            } else {
              projExp.push(null);
            }
          }
        }

        const datasets = [
          {
            label: `Histórico (${chartTarget.series.label})`,
            data: histData,
            borderColor: document.documentElement.getAttribute('data-theme') === 'dark' ? '#a8a49e' : '#4a4744',
            backgroundColor: 'rgba(122,117,111,0.12)',
            borderWidth: 2.5,
            tension: 0.2,
            pointRadius: 4,
            fill: true
          },
          {
            label: 'Proyección lineal',
            data: projLin,
            borderColor: '#F59E0B',
            borderDash: [6, 4],
            borderWidth: 2.5,
            pointRadius: 3,
            fill: false
          }
        ];

        if (projExp.slice(chartTarget.pts.length).some((v) => v !== null)) {
          datasets.push({
            label: 'Proyección exponencial',
            data: projExp,
            borderColor: '#9333EA',
            borderDash: [3, 3],
            borderWidth: 2,
            pointRadius: 2,
            fill: false
          });
        }

        datasets.push({
          label: `Límite (${chartTarget.threshold} ${chartTarget.series.unit})`,
          data: labels.map(() => chartTarget.threshold),
          borderColor: '#EF4444',
          borderDash: [4, 4],
          borderWidth: 1.5,
          pointRadius: 0,
          fill: false
        });

        const ctRul2 = getChartTheme();
        rulChart = new Chart(ctxRul.getContext('2d'), {
          type: 'line',
          plugins: [pluginCursorSincronizado()],
          data: { labels, datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: ctRul2.animation(labels.length),
            devicePixelRatio: ctRul2.dpr,
            plugins: { legend: { position: 'top', labels: { color: ctRul2.text, boxWidth: 10, font: { size: Math.round(11 * ctRul2.scale) } } } },
            scales: {
              x: { ticks: { color: ctRul2.text, font: { size: Math.round(10 * ctRul2.scale) } }, grid: { color: ctRul2.grid } },
              y: { beginAtZero: true, ticks: { color: ctRul2.text, font: { size: Math.round(10 * ctRul2.scale) } }, grid: { color: ctRul2.grid } }
            }
          }
        });
      }
    }
  };

  populateRulSeriesSelector();
  try { renderIntegratedRufRul(false); } catch (e) { console.warn('RUL render:', e); }

  const refreshAllVisualsForRange = () => {
    guardarRangoEnUrl();
    if (currentData) {
      try { evaluateAndRender360(currentData); } catch (e) { console.warn('Eval 360:', e); }
    } else {
      updateRangeDataSpanAndPills();
    }
    populateCrossSelectors(true);
    renderCrossChart();
    try { renderTriaxial(); } catch (e) { console.warn('Triaxial:', e); }
  };

  const renderHitosPills = () => {
    const box = $('coChangeList');
    if (!box) return;
    const hitos = getEquipoHitos(mh);
    const { from: fManualPills } = getActiveDateFilter();
    const cortesAuto = (!fManualPills && data && data.cortesReinicio) ? data.cortesReinicio : {};
    const autoTags = [];
    if (cortesAuto.vibraciones) autoTags.push(`Vib: ${textoCorteReinicio(cortesAuto.vibraciones)}`);
    if (cortesAuto.aceite) autoTags.push(`Aceite: ${textoCorteReinicio(cortesAuto.aceite)}`);
    if (!hitos.length && !autoTags.length) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    const autoHtml = autoTags.length
      ? `<span class="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] text-amber-900" title="Usa «Desde» si necesitas revisar el historial previo al cambio"><strong>Reinicio automático</strong> · ${escapeHtml(autoTags.join(' | '))}</span>`
      : '';
    const hitosHtml = hitos.length
      ? `<span class="text-[10px] font-bold uppercase text-slate-500 mr-1">Hitos/Cambios:</span>` + hitos.map((h, idx) => `
      <span class="inline-flex items-center gap-1.5 rounded-lg bg-cyan-50 border border-cyan-200 px-2 py-0.5 text-[11px] text-cyan-900">
        <strong>${escapeHtml(h.fecha || 's/f')}</strong> · ${escapeHtml(h.nota)}
        ${h.fecha ? `<button type="button" data-hito-from="${escapeHtml(h.fecha)}" class="text-blue-700 font-bold hover:underline" title="Filtrar todo desde esta fecha">Desde aquí</button>` : ''}
        <button type="button" data-hito-del="${idx}" class="text-slate-400 hover:text-rose-600" title="Eliminar hito">×</button>
      </span>
    `).join('')
      : '';
    box.innerHTML = `${autoHtml}${hitosHtml}`;

    box.querySelectorAll('[data-hito-from]').forEach((b) => {
      b.addEventListener('click', () => {
        const d = b.getAttribute('data-hito-from') || '';
        if ($('coGlobalFrom')) $('coGlobalFrom').value = d;
        refreshAllVisualsForRange();
      });
    });
    box.querySelectorAll('[data-hito-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.getAttribute('data-hito-del'));
        const next = getEquipoHitos(mh).filter((_, i) => i !== idx);
        saveEquipoHitos(mh, next);
        refreshAllVisualsForRange();
      });
    });
  };
  renderHitosPills();

  if ($('coChangeAddBtn') && !$('coChangeAddBtn').dataset.hitoBound) {
    $('coChangeAddBtn').dataset.hitoBound = '1';
    $('coChangeAddBtn').addEventListener('click', () => {
      if (!currentMh) return;
      const d = ($('coChangeDate') && $('coChangeDate').value) || '';
      const nota = ($('coChangeNote') && $('coChangeNote').value.trim()) || '';
      if (!nota) return;
      const next = [...getEquipoHitos(currentMh), { fecha: d, nota }];
      saveEquipoHitos(currentMh, next);
      if ($('coChangeNote')) $('coChangeNote').value = '';
      refreshAllVisualsForRange();
      notify('Hito/cambio anotado en el equipo.', 'success');
    });
  }

  const pillsContainer = $('coRangePills');
  if (pillsContainer && !pillsContainer.dataset.globalBound) {
    pillsContainer.dataset.globalBound = '1';
    pillsContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-range-preset]');
      if (!btn) return;
      const presetVal = btn.getAttribute('data-range-preset') || VENTANA_DEFECTO_CENTRO;
      if ($('coGlobalPreset')) $('coGlobalPreset').value = presetVal;
      if ($('coGlobalFrom')) $('coGlobalFrom').value = '';
      if ($('coGlobalTo')) $('coGlobalTo').value = '';
      refreshAllVisualsForRange();
    });
  }

  ['coGlobalFrom', 'coGlobalTo'].forEach((id) => {
    const el = $(id);
    if (el && !el.dataset.globalBound) {
      el.dataset.globalBound = '1';
      el.addEventListener('change', refreshAllVisualsForRange);
    }
  });
  if ($('coGlobalClear') && !$('coGlobalClear').dataset.globalBound) {
    $('coGlobalClear').dataset.globalBound = '1';
    $('coGlobalClear').addEventListener('click', () => {
      if ($('coGlobalFrom')) $('coGlobalFrom').value = '';
      if ($('coGlobalTo')) $('coGlobalTo').value = '';
      if ($('coGlobalPreset')) $('coGlobalPreset').value = VENTANA_DEFECTO_CENTRO;
      refreshAllVisualsForRange();
    });
  }

  if ($('coRulSeries') && !$('coRulSeries').dataset.rulBound) {
    $('coRulSeries').dataset.rulBound = '1';
    $('coRulSeries').addEventListener('change', () => { try { renderIntegratedRufRul('primary'); } catch (e) {} });
  }
  if ($('coRulCrossSeries') && !$('coRulCrossSeries').dataset.rulBound) {
    $('coRulCrossSeries').dataset.rulBound = '1';
    $('coRulCrossSeries').addEventListener('change', () => { try { renderIntegratedRufRul('cross'); } catch (e) {} });
  }
  // Cambiar grupo/soporte ISO cambia el KPI de vibración y el índice de salud: se recalcula todo.
  ['coIsoGroup', 'coIsoSupport'].forEach((id) => {
    const el = $(id);
    if (el && !el.dataset.rulBound) {
      el.dataset.rulBound = '1';
      el.addEventListener('change', () => { try { if (currentData) evaluateAndRender360(currentData); } catch (e) {} });
    }
  });
  ['coCollapseLimit', 'coRulLimit', 'coRulCrossLimit'].forEach((id) => {
    const el = $(id);
    if (el && !el.dataset.rulBound) {
      el.dataset.rulBound = '1';
      el.addEventListener('change', () => { try { renderIntegratedRufRul(false); } catch (e) {} });
    }
  });

  // ==========================================================================
  // Motor de Correlación Cruzada y Puntaje de Salud (0 - 100)
  // ==========================================================================

  let score = 100;
  const correlations = [];
  const actions = [];
  const assetObj = activosMap[mh] || {};
  const assetCritNorm = String((assetObj.criticidad || assetObj.estado || ''))
    .trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const comps = Array.isArray(assetObj.componentes)
    ? assetObj.componentes
    : (assetObj.componentes && typeof assetObj.componentes === 'object' ? Object.values(assetObj.componentes) : []);
  const compStates = comps.map((c) => String((c && (c.criticidad || c.estado)) || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const hasCompCrit = compStates.some((s) => s === 'CRITICO' || s === 'CRITICA');
  const hasCompAlert = compStates.some((s) => s === 'ALERTA' || s === 'PRECAUCION' || s === 'MEDIA');
  const hasPlantCrit = critHall.length > 0 || assetCritNorm === 'CRITICO' || hasCompCrit;
  const hasPlantAlert = hasPlantCrit || activeHall.length > 0 || assetCritNorm === 'ALERTA' || assetCritNorm === 'PRECAUCION' || hasCompAlert;

  if (!hasVib && !hasOil && !hasPlantAlert) {
    correlations.push('<strong class="text-slate-700">Sin datos para analizar:</strong> El equipo no registra mediciones de Vibraciones ni muestras de Análisis de Aceite.');
    actions.push('Cargar mediciones en <strong>Mediciones TAG</strong> o muestras en <strong>Análisis de aceite</strong> para habilitar el diagnóstico 360°.');
  } else if (!hasVib && !hasOil && hasPlantAlert) {
    score = hasPlantCrit ? 45 : 70;
    correlations.push(
      `<strong class="${hasPlantCrit ? 'text-rose-700' : 'text-amber-700'}">Condición ${hasPlantCrit ? 'CRÍTICA' : 'ALERTA'} registrada en planta:</strong> ` +
      `Estado en catálogo: <strong>${escapeHtml(assetCritNorm || 'ACTIVO')}</strong> · Hallazgos abiertos: <strong>${activeHall.length}</strong>. ` +
      'Aún no existen series de Mediciones TAG ni Análisis de Aceite cargadas para graficar tendencias.'
    );
    actions.push('Revisar los hallazgos abiertos o informes OM del equipo y cargar mediciones de Vibraciones/Aceite para seguimiento de tendencia.');
  } else {
    if (critHall.length) score -= 30;
    else if (activeHall.length) score -= 15;
    if (vibCrit) score -= 30;
    else if (vibWarn) score -= 15;
    if (oilCrit) score -= 30;
    else if (oilWarn) score -= 15;
    if (pendingSap.length) score -= 10;
    score = Math.max(5, score);

    if (faltantes.length === 1) {
      const faltaTxt = faltantes[0];
      const tieneTxt = hasVib ? 'Vibraciones' : 'Análisis de Aceite';
      correlations.push(`<strong class="text-slate-700">Datos insuficientes para cruce completo:</strong> Solo hay registros de ${tieneTxt}; faltan datos de <strong>${faltaTxt}</strong>.`);
      actions.push(`Ingresar datos de <strong>${faltaTxt}</strong> para completar la correlación integral del equipo.`);
    }

    // Reglas de cruce entre técnicas (Triángulo PdM)
    if (oilFeHigh && ((maxCf !== null && maxCf > 10) || vibCrit || vibWarn)) {
      correlations.push(`<strong class="text-rose-700">Triángulo PdM · falla de rodamiento etapa 2–3:</strong> Desgaste ferroso (${oilSummaryParts.filter((p) => /Fe|Ferro/i.test(p)).join(', ')}) combinado con impacto/vibración (${maxCf !== null ? `CF+ ${maxCf}` : `${maxVib ?? '—'} mm/s`}).`);
      actions.push('Tomar espectro de envolvente / alta frecuencia y emitir <strong>Aviso SAP A2</strong>.');
    }
    if (oilSiHigh && oilFeHigh) {
      correlations.push('<strong class="text-amber-700">Triángulo PdM · contaminación abrasiva:</strong> Silicio (Si) + Fierro elevados indican ingreso de polvo por sello o respiradero dañado.');
      actions.push('Inspeccionar sellos, retenes y respiraderos; programar filtración o cambio de aceite.');
    }
    if (maxTemp !== null && maxTemp > 46 && (oilWaterHigh || oilCrit || oilWarn)) {
      correlations.push(`<strong class="text-amber-700">Triángulo PdM · estrés térmico lubricante:</strong> Temperatura elevada (${maxTemp}°C) con condición tribológica alterada.`);
      actions.push('Verificar nivel/viscosidad de lubricante, enfriamiento y carga del equipo.');
    }

    if ((oilCrit || oilWarn) && (vibCrit || vibWarn)) {
      correlations.push('<strong class="text-rose-700">Cruce aceite + vibraciones:</strong> Desgaste/contaminación en lubricante confirmado por vibración/temperatura elevada. Alta probabilidad de falla mecánica activa (rodamiento/engranaje).');
      actions.push('Emitir/escalar <strong>Aviso SAP A2</strong> y planificar intervención correctiva.');
      actions.push('Acotar ciclo de monitoreo a <strong>7 días</strong> e inspeccionar tapón magnético/filtros.');
    } else if (oilCrit || oilWarn) {
      correlations.push(`<strong class="text-amber-700">Alerta tribológica (aceite):</strong> ${oilSummaryParts.join(', ') || 'Variables sobre límite'} ${hasVib ? 'sin confirmación severa aún en vibraciones' : '(sin datos de vibraciones para contrastar)'}.`);
      actions.push('Realizar remuestreo de confirmación, revisar respiración/sellos y evaluar filtración o cambio de aceite.');
      actions.push('Reforzar medición de vibraciones en el componente afectado en el próximo ciclo.');
    } else if (vibCrit || vibWarn) {
      correlations.push(`<strong class="text-amber-700">Alerta vibración/Temperatura:</strong> Máx. ${maxVib ?? '—'} mm/s / ${maxTemp ?? '—'} °C ${hasOil ? 'con aceite en rango normal' : '(sin datos de aceite para contrastar)'} (sugiere desalineamiento, soltura mecánica, desbalanceo o falta de lubricación en descanso).`);
      actions.push('Inspeccionar alineamiento, fijaciones, poleas/descansos y emitir <strong>Aviso SAP A1</strong>.');
    }

    if (activeHall.length && pendingSap.length) {
      correlations.push(`<strong class="text-rose-700">Riesgo de Backlog:</strong> Existen ${activeHall.length} hallazgo(s) abierto(s) y ${pendingSap.length} orden(es) SAP pendiente(s)/reprogramada(s).`);
      actions.push('Priorizar ejecución de OM pendiente en reunión de programación semanal.');
    }

    // Correlaciones estadísticas reales (Pearson r) entre series Vib × Aceite
    try {
      const statCorrs = computeCrossCorrelations(availableSeries);
      statCorrs.forEach((sc) => {
        const dirTxt = sc.r > 0 ? 'co-evolución directa' : 'relación inversa';
        correlations.push(`<strong class="text-sky-700">Correlación Estadística (r=${sc.r.toFixed(2)}, ${sc.n} pares):</strong> ${escapeHtml(sc.s1.label)} vs ${escapeHtml(sc.s2.label)} muestran ${dirTxt}.`);
      });
    } catch (e) {}

    // Detección de variables individuales puntuales fuera de límite (para que ninguna se escape)
    const rankedNow = enrichAndSortSeries(availableSeries, 1).filter((x) => !x.isMetaOrAdd && x.ratio >= 1);
    if (rankedNow.length) {
      const extraList = rankedNow.slice(0, 5).map((x) => `${x.series.label} (${x.last.val}/${x.lim})`).join(', ');
      correlations.push(`<strong class="text-rose-700">Variables sobre umbral crítico (${rankedNow.length}):</strong> ${escapeHtml(extraList)}.`);
    }

    if (!correlations.length) {
      correlations.push('Sin anomalías cruzadas detectadas entre las técnicas cargadas para este equipo.');
      actions.push(`Mantener monitoreo preventivo según el ciclo del equipo (${cycleDays} días).`);
    }
  }

  // Banner de decisión
  const banner = $('coDecisionBanner');
  const scoreEl = $('coHealthScore');
  const titleEl = $('coDecisionTitle');
  const subEl = $('coDecisionSub');
  const badgeEl = $('coDecisionBadge');

  if (!hasVib && !hasOil && !hasPlantAlert) {
    scoreEl.textContent = 'S/D';
    banner.className = 'rounded-xl border border-slate-300 bg-slate-100 p-4 flex flex-wrap items-center justify-between gap-4';
    scoreEl.className = 'score-ring w-14 h-14 rounded-2xl bg-slate-500 text-white flex flex-col items-center justify-center font-extrabold text-base shrink-0';
    titleEl.className = 'text-base font-extrabold text-slate-800 mt-0.5';
    titleEl.textContent = `${mh} — SIN DATOS PARA ANALIZAR`;
    subEl.className = 'text-xs text-slate-600 mt-0.5';
    subEl.textContent = 'No hay mediciones de Vibraciones ni de Análisis de Aceite registradas para este equipo.';
    badgeEl.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-slate-600 text-white';
    badgeEl.textContent = 'SIN DATOS';
  } else if (!hasVib && !hasOil && hasPlantAlert) {
    // El número es el índice de salud v2 (el mismo del «por qué», PanchItA y el resumen
    // mensual); el color y la etiqueta siguen saliendo del motor de correlación.
    scoreEl.textContent = String(currentData.salud ? currentData.salud.score : score);
    if (hasPlantCrit) {
      banner.className = 'rounded-xl border border-rose-300 bg-rose-50 p-4 flex flex-wrap items-center justify-between gap-4';
      scoreEl.className = 'score-ring w-14 h-14 rounded-2xl bg-rose-600 text-white flex flex-col items-center justify-center font-extrabold text-xl shrink-0';
      titleEl.className = 'text-base font-extrabold text-rose-900 mt-0.5';
      titleEl.textContent = `${mh} — CRÍTICO EN PLANTA (Sin series TAG/Aceite)`;
      subEl.className = 'text-xs text-rose-700 mt-0.5';
      subEl.textContent = `Condición crítica activa en Mapa/Hallazgos (${activeHall.length} hallazgo(s)); sin mediciones TAG ni aceite para graficar.`;
      badgeEl.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-rose-600 text-white';
      badgeEl.textContent = 'CRÍTICO · PLANTA';
    } else {
      banner.className = 'rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-4';
      scoreEl.className = 'score-ring w-14 h-14 rounded-2xl bg-amber-500 text-slate-950 flex flex-col items-center justify-center font-extrabold text-xl shrink-0';
      titleEl.className = 'text-base font-extrabold text-amber-900 mt-0.5';
      titleEl.textContent = `${mh} — ALERTA EN PLANTA (Sin series TAG/Aceite)`;
      subEl.className = 'text-xs text-amber-800 mt-0.5';
      subEl.textContent = `Condición de alerta activa en Mapa/Hallazgos (${activeHall.length} hallazgo(s)); sin mediciones TAG ni aceite para graficar.`;
      badgeEl.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-amber-500 text-slate-950';
      badgeEl.textContent = 'ALERTA · PLANTA';
    }
  } else {
    scoreEl.textContent = String(currentData.salud ? currentData.salud.score : score);
    const sufijoInsuf = faltantes.length ? ` (Datos insuficientes: falta ${faltantes[0]})` : '';
    if (score <= 55) {
      banner.className = 'rounded-xl border border-rose-300 bg-rose-50 p-4 flex flex-wrap items-center justify-between gap-4';
      scoreEl.className = 'score-ring w-14 h-14 rounded-2xl bg-rose-600 text-white flex flex-col items-center justify-center font-extrabold text-xl shrink-0';
      titleEl.className = 'text-base font-extrabold text-rose-900 mt-0.5';
      titleEl.textContent = `${mh} — CONDICIÓN CRÍTICA${sufijoInsuf}`;
      subEl.className = 'text-xs text-rose-700 mt-0.5';
      subEl.textContent = faltantes.length
        ? `Alerta crítica detectada; faltan datos de ${faltantes[0]} para completar el análisis cruzado.`
        : 'Se detectaron alertas críticas o convergencia entre técnicas. Revisar recomendaciones inmediatas.';
      badgeEl.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-rose-600 text-white';
      badgeEl.textContent = 'CRÍTICO · A2';
    } else if (score <= 80) {
      banner.className = 'rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-4';
      scoreEl.className = 'score-ring w-14 h-14 rounded-2xl bg-amber-500 text-slate-950 flex flex-col items-center justify-center font-extrabold text-xl shrink-0';
      titleEl.className = 'text-base font-extrabold text-amber-900 mt-0.5';
      titleEl.textContent = `${mh} — EN SEGUIMIENTO / ALERTA${sufijoInsuf}`;
      subEl.className = 'text-xs text-amber-800 mt-0.5';
      subEl.textContent = faltantes.length
        ? `Desviación detectada; faltan datos de ${faltantes[0]} para validar correlación completa.`
        : 'El equipo presenta desviaciones que requieren seguimiento acotado y planificación preventiva.';
      badgeEl.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-amber-500 text-slate-950';
      badgeEl.textContent = 'ALERTA · A1';
    } else if (faltantes.length) {
      banner.className = 'rounded-xl border border-slate-300 bg-slate-100 p-4 flex flex-wrap items-center justify-between gap-4';
      scoreEl.className = 'score-ring w-14 h-14 rounded-2xl bg-slate-500 text-white flex flex-col items-center justify-center font-extrabold text-xl shrink-0';
      titleEl.className = 'text-base font-extrabold text-slate-800 mt-0.5';
      titleEl.textContent = `${mh} — DATOS INSUFICIENTES (Falta ${faltantes[0]})`;
      subEl.className = 'text-xs text-slate-600 mt-0.5';
      subEl.textContent = `La técnica disponible está dentro de rango, pero faltan datos de ${faltantes[0]} para un diagnóstico integral.`;
      badgeEl.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-slate-600 text-white';
      badgeEl.textContent = 'DATOS INSUFICIENTES';
    } else {
      banner.className = 'rounded-xl border border-emerald-300 bg-emerald-50 p-4 flex flex-wrap items-center justify-between gap-4';
      scoreEl.className = 'score-ring w-14 h-14 rounded-2xl bg-emerald-600 text-white flex flex-col items-center justify-center font-extrabold text-xl shrink-0';
      titleEl.className = 'text-base font-extrabold text-emerald-900 mt-0.5';
      titleEl.textContent = `${mh} — OPERACIÓN NORMAL`;
      subEl.className = 'text-xs text-emerald-700 mt-0.5';
      subEl.textContent = 'Todas las técnicas disponibles se encuentran dentro de rangos aceptables.';
      badgeEl.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-emerald-600 text-white';
      badgeEl.textContent = 'NORMAL';
    }
  }

  $('coCorrelationsList').innerHTML = correlations.map((c) => `<li>${c}</li>`).join('');
  $('coActionsList').innerHTML = actions.map((a) => `<li>${a}</li>`).join('');
  $('coRecsContainer').classList.remove('hidden');

  // Enriquecimiento automático no bloqueante con Pancha solo si existen datos para analizar
  if (hasVib || hasOil) {
    autoEnrichTop360WithPancha(mh, { hasVib, hasOil, faltantes });
  } else {
    const pBox = $('coPanchaResult');
    if (pBox) pBox.innerHTML = '<span class="text-slate-500">Sin datos de vibraciones ni aceite para analizar con Pancha.</span>';
  }

  // Tablas consolidadas de Hallazgos y SAP
  $('coHallazgosTable').innerHTML = hallazgos.length
    ? `<table class="w-full text-left border-collapse"><thead><tr class="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600"><th class="py-1.5 px-2">Fecha</th><th class="py-1.5 px-2">Criticidad</th><th class="py-1.5 px-2">Estado</th><th class="py-1.5 px-2">Descripción</th></tr></thead><tbody class="divide-y divide-slate-100">${hallazgos.slice(0, 8).map((h) => `<tr><td class="py-1.5 px-2 whitespace-nowrap">${escapeHtml(h.fecha || '—')}</td><td class="py-1.5 px-2 font-bold">${escapeHtml(h.criticidad || h.severidad || '—')}</td><td class="py-1.5 px-2">${escapeHtml(h.estado || '—')}</td><td class="py-1.5 px-2">${escapeHtml(h.descripcion || h.sintoma || h.detalle || '—')}</td></tr>`).join('')}</tbody></table>`
    : '<p class="text-xs text-slate-400 py-4 text-center">Sin hallazgos registrados para este equipo.</p>';

  $('coSapTable').innerHTML = sapOrders.length
    ? `<table class="w-full text-left border-collapse"><thead><tr class="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600"><th class="py-1.5 px-2">Semana</th><th class="py-1.5 px-2">N° Orden</th><th class="py-1.5 px-2">Estado</th><th class="py-1.5 px-2">Trabajo</th></tr></thead><tbody class="divide-y divide-slate-100">${sapOrders.slice(0, 8).map((o) => `<tr><td class="py-1.5 px-2 whitespace-nowrap">${escapeHtml(o.semanaPlanificada || '—')}</td><td class="py-1.5 px-2 font-bold text-blue-700">${escapeHtml(o.numeroOrden || '—')}</td><td class="py-1.5 px-2 font-bold">${escapeHtml(o.estadoSAP || '—')}</td><td class="py-1.5 px-2">${escapeHtml(o.descripcionTrabajo || '—')}</td></tr>`).join('')}</tbody></table>`
    : '<p class="text-xs text-slate-400 py-4 text-center">Sin órdenes SAP asociadas a este equipo.</p>';

  currentData.latestMetrics = { vibRecords, oilComponents, activeHall, critHall, pendingSap, cycleDays, cicloEstandar };
  updateRangeDataSpanAndPills();
  try { renderAnalyticsChartsAndMatrix(currentData.latestMetrics); } catch (e) { console.warn('Analytics render:', e); }

  if ($('coBadActorsSection')) $('coBadActorsSection').classList.add('no-print');

  // Guardar resumen de texto plano para WhatsApp
  // Texto armado en js/reportes-wa.js: una variable por línea con su unidad,
  // coma decimal y sin entidades HTML (&amp;) en las recomendaciones.
  currentData.summaryText = textoCentro360Wa({
    planta: (CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) || '',
    fecha: new Date(),
    mh,
    area: asset && asset.area,
    salud: (!hasVib && !hasOil) ? null : (currentData.salud ? currentData.salud.score : score),
    estado: badgeEl.textContent,
    cicloDias: cycleDays,
    hallazgosActivos: activeHall.length,
    sapPendientes: pendingSap.length,
    sapTotal: sapOrders.length,
    vibracion: maxVib,
    temperatura: maxTemp,
    textoVib: $('kpiVibVal').textContent,
    aceite: oilSummaryParts.slice(0, 3).map((p) => {
      const i = p.lastIndexOf('=');
      const { nombre, unidad } = separarUnidad(p.slice(0, i));
      return { nombre, unidad, valor: Number(p.slice(i + 1)) };
    }),
    textoAceite: $('kpiOilVal').textContent,
    rul: $('kpiRulVal') ? $('kpiRulVal').textContent : '',
    decision: latestDecision ? { titulo: latestDecision.titulo, confianza: latestDecision.confianza } : null,
    recomendaciones: actions
  });
}

// «Por qué» del índice de salud: cada factor que lo bajó, del que más pesa al que menos.
/** Sección «Motores de análisis»: estado combinado, chips y razones (textos con textContent). */
function renderMotores(m) {
  const box = $('coMotoresBox');
  if (!box) return;
  const hay = Boolean(m && (m.vibracion.puntos.length || m.aceite.componentes.length));
  box.classList.toggle('hidden', !hay);
  if (!hay) return;
  const est = $('coMotoresEstado');
  if (est) {
    const nivel = m.combinado.nivel || 'SIN_DATO';
    const cls = { CRITICO: 'mp-chip--crit', ALERTA: 'mp-chip--warn', PRECAUCION: 'mp-chip--caution', NORMAL: 'mp-chip--ok' }[nivel] || 'mp-chip--nodata';
    const txt = { CRITICO: 'Crítico', ALERTA: 'Alerta', PRECAUCION: 'Precaución', NORMAL: 'Normal' }[nivel] || 'Sin dato';
    est.className = `mp-chip ${cls} text-xs`;
    est.textContent = m.combinado.convergencia ? `${txt} · vibración y aceite` : (m.combinado.fuente === 'ambas' || !m.combinado.fuente ? txt : `${txt} · ${m.combinado.fuente === 'vibracion' ? 'vibración' : 'aceite'}`);
  }
  const chips = $('coMotoresChips');
  if (chips) {
    chips.replaceChildren();
    const tonos = { ok: 'mp-chip--ok', info: 'mp-chip--info', warn: 'mp-chip--warn', crit: 'mp-chip--crit', caution: 'mp-chip--caution', neutral: 'mp-chip--neutral' };
    m.chips.forEach((c) => {
      const el = document.createElement('span');
      el.className = `mp-chip ${tonos[c.tono] || 'mp-chip--neutral'} text-xs`; // salto de línea en el celular: css/tremor-paginas.css (#coMotoresChips)
      el.textContent = c.texto;
      if (c.titulo) el.title = c.titulo;
      chips.appendChild(el);
    });
  }
  const ul = $('coMotoresRazones');
  if (ul) {
    ul.replaceChildren();
    [...m.combinado.razones, ...m.pistas.slice(0, 2)].slice(0, 5).forEach((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      ul.appendChild(li);
    });
  }
}

// «¿Por qué este puntaje?» del índice de salud v2: cada punto con su fuente, fecha y
// enlace al módulo con ?mh=, luego los avisos sin puntos y la confianza. Informativo.
const MODULO_ENLACE = {
  'Mediciones TAG': 'Mediciones TAG', 'Sensores Dynamox': 'Sensores Dynamox', 'Informes OM': 'Informes OM',
  'Análisis de aceite': 'Análisis de aceite', Hallazgos: 'Hallazgos', Paradas: 'Paradas', 'Control de Ciclos': 'Control de Ciclos',
  Seguimientos: 'Seguimientos', 'Control SAP': 'Control SAP', 'RUL nocturno': 'RUL', 'Termografía': 'Informes OM'
};
function lineaFuenteSalud(x) {
  const fecha = x.fecha ? fechaClSalud(x.fecha) : 'sin fecha';
  const destino = MODULO_ENLACE[x.fuente] || x.fuente || 'el módulo';
  const enlace = x.enlace
    ? `<a href="${escapeHtml(x.enlace)}" class="font-medium text-blue-700 underline underline-offset-2 dark:text-blue-400" aria-label="Ver ${escapeHtml(destino)} de ${escapeHtml(currentMh)}: ${escapeHtml(x.factor || x.motivo || '')}">Ver en ${escapeHtml(destino)}</a>`
    : '';
  return `<span class="text-[11px] text-slate-600">${escapeHtml(x.fuente || '—')} · ${escapeHtml(fecha)}</span>${enlace ? ` <span aria-hidden="true" class="text-slate-600">·</span> ${enlace}` : ''}`;
}

// Botones del equipo en la ficha (Ciclos, Hallazgos, SAP, Vibraciones, Aceite): ahora
// abren el módulo filtrado por el MH (enlaces-equipo-core) y el menú «Ir a…» agrega
// solo los módulos que no tenían botón, sin duplicarlos.
function pintarEnlacesEquipo360(mh) {
  const cont = $('coAssetLinks');
  if (!cont) return;
  const porPagina = new Map(Object.entries(MODULOS_EQUIPO).map(([k, m]) => [m.pagina, k]));
  const conBoton = [];
  cont.querySelectorAll('a[href]').forEach((a) => {
    if (!a.dataset.pagina) a.dataset.pagina = String(a.getAttribute('href') || '').split('?')[0];
    const k = porPagina.get(a.dataset.pagina);
    if (!k) return;
    a.setAttribute('href', urlModulo(k, { mh }));
    conBoton.push(k);
  });
  montarIrA(cont, mh, { id: 'coIrA', donde: 'despues', actual: 'centro', excluir: conBoton, clase: 'no-print pt-2' });
}

function renderSaludPorQue(salud) {
  const box = $('coSaludPorQue');
  if (!box) return;
  const f = (salud && salud.factores) || [];
  box.classList.toggle('hidden', !salud);
  if (!salud) return;
  const bandaTxt = { CRITICO: 'Crítico', ALERTA: 'Alerta', PRECAUCION: 'Precaución', SALUDABLE: 'Saludable' }[salud.banda] || salud.banda;
  $('coSaludPorQueTitulo').textContent = `¿Por qué este puntaje? · Índice de salud ${salud.score}/100 · ${bandaTxt}`;
  const filas = f.map((x) => `<li class="flex flex-col gap-0.5 border-t border-gray-100 pt-1.5 first:border-t-0 first:pt-0 dark:border-gray-800" data-factor="${escapeHtml(x.clave)}">`
    + `<div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"><span class="mono font-extrabold ${x.puntos <= -20 ? 'text-rose-700' : 'text-amber-700'}">${escapeHtml(String(x.puntos).replace('-', '−'))}</span><strong class="text-slate-900">${escapeHtml(x.factor)}</strong><span class="text-slate-600 break-words">${escapeHtml(x.motivo || x.detalle)}</span></div>`
    + `<div class="flex flex-wrap items-baseline gap-x-1.5">${lineaFuenteSalud(x)}</div></li>`);
  const avisos = (salud.avisos || []).map((a) => `<li class="flex flex-col gap-0.5 border-t border-gray-100 pt-1.5 dark:border-gray-800" data-aviso="${escapeHtml(a.clave)}">`
    + `<div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"><span class="mono font-extrabold text-slate-600">0</span><span class="mp-chip mp-chip--neutral text-[10px]">Sin puntos</span><span class="text-slate-600 break-words">${escapeHtml(a.motivo)}</span></div>`
    + `<div class="flex flex-wrap items-baseline gap-x-1.5">${lineaFuenteSalud({ ...a, factor: a.motivo })}</div></li>`);
  $('coSaludFactores').innerHTML = (filas.length
    ? filas.join('')
    : '<li class="text-slate-600">Ningún factor bajó el índice: técnicas en normal, sin hallazgos abiertos, sin detenciones recientes, al día con el ciclo, los seguimientos y las OM.</li>')
    + avisos.join('');
  const c = salud.confianza || { nivel: '', fuentes: [] };
  const vig = (c.fuentes || []).filter((x) => x.vigente).length;
  let pie = $('coSaludConfianza');
  if (!pie) {
    pie = document.createElement('p');
    pie.id = 'coSaludConfianza';
    pie.className = 'text-[11px] text-slate-600';
    $('coSaludFactores').insertAdjacentElement('afterend', pie);
  }
  pie.textContent = `Confianza ${c.nivel} (${vig} de ${(c.fuentes || []).length} fuentes al día: ${(c.fuentes || []).map((x) => `${x.fuente} ${x.detalle}`).join(', ')}). Informativo: no cambia estados, alarmas, A1/A2, ISO ni el ciclo.`;
  box.setAttribute('aria-label', `Índice de salud ${salud.score} de 100, ${bandaTxt}. ${textoPorQueSalud(salud)}`);
}

// ============================================================================
// Índice de salud guardado (etapa 4): tendencia 30/90 d y guardado del día
// ----------------------------------------------------------------------------
// Lecturas acotadas por equipo (nunca el nodo completo ni onValue): «actual» del
// resumen (~150 B) y los últimos 90 días del historial (orderByKey + limitToLast,
// ~4 KB). Escribe solo si SALUD_GUARDADA.escribirSaludGuardada es true: update()
// del historial y de salud/actual (nunca set), 4 s después del último cálculo, sin
// repetir si el día ya guardó lo mismo; solo antes de escribir busca llaves
// anteriores al corte de 400 días (endBefore + limitToFirst, casi siempre vacía).
// Si la base lo rechaza (rol sin permiso), no reintenta.
// ============================================================================
const NODE_RESUMEN_SALUD = COL.equiposResumen || 'equipos_resumen_v1';
const NODE_HISTORIAL_SALUD = COL.fichasEquipo || 'moncon_fichas_equipo_v1';

// Historial por equipo con la copia local de rtdb-lectura (leerConCache, TTL_LECTURA.saludHistorial):
// la misma consulta acotada (orderByKey + limitToLast(90)), pero solo vuelve a la red cuando la
// copia venció o se pidió «Actualizar ahora». «actual» (~150 B) se lee siempre de la red: sin ella
// (p. ej. sin conexión) ok=false y no se escribe, igual que antes.
const claveCopiaHistorialSalud = (mh) => `rtdb_salud_historial_${mh}`;

/** @returns {Promise<{ok: boolean, valor: {actual: any, historial: Record<string, any>}|null}>} */
async function leerSaludGuardada(mh) {
  const rA = rutaSaludEquipo(mh, NODE_RESUMEN_SALUD);
  const rH = rutaHistorialSalud(mh, NODE_HISTORIAL_SALUD);
  if (!rA || !rH) return { ok: false, valor: null };
  try {
    const [a, h] = await Promise.all([
      get(ref(db, `${rA}/actual`)),
      leerConCache({
        clave: claveCopiaHistorialSalud(mh),
        consulta: query(ref(db, rH), orderByKey(), limitToLast(DIAS_LECTURA_HISTORIAL)),
        ttlMs: TTL_LECTURA.saludHistorial,
        alRecibir: () => {}
      })
    ]);
    if (h === null) return { ok: false, valor: null };
    const actual = a.val() || null;
    return { ok: true, valor: { actual, historial: historialConActual(h, actual) } };
  } catch (e) {
    return { ok: false, valor: null };
  }
}
let saludTendenciaDias = 30;
let saludTendenciaChart = null;
let saludGuardadoTimer = null;
let saludGuardadoDenegado = false;

function programarGuardadoSalud() {
  if (SALUD_GUARDADA.escribirSaludGuardada !== true || saludGuardadoDenegado || !currentData) return;
  const mh = currentData.mh;
  clearTimeout(saludGuardadoTimer);
  saludGuardadoTimer = setTimeout(() => { guardarSaludDelDia(mh); }, ESPERA_GUARDADO_SALUD_MS);
}

async function guardarSaludDelDia(mh) {
  const d = currentData;
  // Sin la lectura previa no se recorta bien el historial: no se escribe.
  if (!d || d.mh !== mh || !d.salud || d.saludGuardadaLeida !== true) return;
  const op = { ahora: Date.now(), habilitado: SALUD_GUARDADA.escribirSaludGuardada === true, base: NODE_RESUMEN_SALUD, baseHistorial: NODE_HISTORIAL_SALUD };
  // Sin cambios en el día: ni siquiera se busca qué recortar.
  if (!planGuardadoSalud(mh, d.salud, d.saludGuardada, op)) return;
  try {
    const rH = rutaHistorialSalud(mh, NODE_HISTORIAL_SALUD);
    const v = await get(query(ref(db, rH), orderByKey(), endBefore(corteHistorialSalud(op.ahora)), limitToFirst(MAX_RECORTE_POR_ESCRITURA)));
    const plan = planGuardadoSalud(mh, d.salud, { ...d.saludGuardada, viejos: Object.keys(v.val() || {}) }, op);
    if (!plan) return;
    await update(ref(db, plan.rutaHistorial), plan.historial);
    await update(ref(db, plan.rutaActual), { actual: plan.actual });
    const guardada = aplicarPlanSalud(d.saludGuardada, plan);
    // La copia local del historial queda igual a lo escrito (sin esperar a que venza).
    guardarInstantanea(claveCopiaHistorialSalud(mh), guardada.historial).catch(() => {});
    if (currentData !== d) return;
    d.saludGuardada = guardada;
    renderTendenciaSalud();
    reconstruirTimeline(false);
  } catch (e) {
    saludGuardadoDenegado = true;
    console.warn('No se guardó el índice de salud del día:', e && e.message ? e.message : e);
  }
}

function cajaTendenciaSalud() {
  let box = $(ANCLA_TENDENCIA);
  if (box) return box;
  const ancla = $('coSaludPorQue');
  if (!ancla) return null;
  box = document.createElement('div');
  box.id = ANCLA_TENDENCIA;
  box.className = 'rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-3 space-y-2 text-xs text-gray-700 dark:text-gray-300';
  box.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">Tendencia del índice de salud</h3>
      <div class="flex gap-1" role="group" aria-label="Rango de la tendencia">${[30, 90].map((n) => `<button type="button" data-salud-dias="${n}" class="${CHIP_TL}">${n} días</button>`).join('')}</div>
    </div>
    <p id="coSaludTendenciaTexto" class="text-xs text-gray-700 dark:text-gray-300" aria-live="polite">Sin historial aún</p>
    <div id="coSaludTendenciaLienzo" class="hidden h-28 w-full"><canvas id="coSaludTendenciaChart" role="img" aria-label="Tendencia del índice de salud"></canvas></div>`;
  ancla.insertAdjacentElement('afterend', box);
  box.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('[data-salud-dias]') : null;
    if (!b) return;
    saludTendenciaDias = Number(b.getAttribute('data-salud-dias')) || 30;
    renderTendenciaSalud();
  });
  return box;
}

function renderTendenciaSalud() {
  const box = cajaTendenciaSalud();
  if (!box || !currentData) return;
  box.querySelectorAll('[data-salud-dias]').forEach((b) => {
    const on = Number(b.getAttribute('data-salud-dias')) === saludTendenciaDias;
    b.setAttribute('aria-pressed', String(on));
    b.className = `${CHIP_TL} ${on ? CHIP_TL_ON : CHIP_TL_OFF}`;
  });
  const serie = serieSalud(currentData.saludGuardada && currentData.saludGuardada.historial, { dias: saludTendenciaDias, hoy: hoySantiagoISO() });
  box.dataset.puntos = String(serie.length);
  $('coSaludTendenciaTexto').textContent = serie.length ? `Últimos ${saludTendenciaDias} días · ${textoTendenciaSalud(serie)}` : 'Sin historial aún';
  const lienzo = $('coSaludTendenciaLienzo');
  const canvas = $('coSaludTendenciaChart');
  if (saludTendenciaChart) { saludTendenciaChart.destroy(); saludTendenciaChart = null; }
  lienzo.classList.toggle('hidden', !serie.length);
  if (!serie.length || !canvas || !chartDisponible('centro-salud-tendencia', () => renderTendenciaSalud())) return;
  canvas.setAttribute('aria-label', `Tendencia del índice de salud, últimos ${saludTendenciaDias} días: ${textoTendenciaSalud(serie)}`);
  const ct = getChartTheme();
  saludTendenciaChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: serie.map((p) => fechaClLinea(p.fecha).slice(0, 5)),
      datasets: [{ label: 'Índice de salud', data: serie.map((p) => p.indice), borderColor: ct.series[0], backgroundColor: ct.series[0], borderWidth: 2, pointRadius: serie.length > 45 ? 0 : 2.5, tension: 0, spanGaps: true }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      devicePixelRatio: ct.dpr,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.parsed.y} · ${ETIQUETA_BANDA[serie[c.dataIndex].banda] || ''}` } } },
      scales: {
        x: { ticks: { color: ct.text, font: { size: 10 }, maxTicksLimit: 6, maxRotation: 0 }, grid: { display: false } },
        y: { min: 0, max: 100, ticks: { color: ct.text, font: { size: 10 }, stepSize: 25 }, grid: { color: ct.grid } }
      }
    }
  });
}

// «Fuera de su grupo» (informativo, 0 puntos) solo desde la copia local que ya dejó
// Mediciones TAG (misma clave): aquí no se descarga el nodo completo.
async function avisoGrupoDesdeCopia(mh, vibRaw) {
  try {
    const copia = await leerInstantanea('rtdb_mediciones_tag_grupo');
    const nodo = copia && copia.valor && typeof copia.valor === 'object' ? copia.valor : null;
    if (!nodo) return null;
    const registros = (raw) => Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([, x]) => x && typeof x === 'object').map(([k, x]) => (x.id ? x : { ...x, id: k }));
    const historyList = registros(vibRaw || nodo[mh]);
    const fecha = historyList.map((r) => normalizeFechaIso(r.fecha)).filter(Boolean).sort().pop() || '';
    if (!fecha) return null;
    const equipo = prepararEquipo({ mh, activo: activosMap[mh] || null, historyList });
    if (!equipo.firma) return null;
    const pares = [];
    for (const [otro, raw] of Object.entries(nodo)) {
      if (otro === mh || !puedeSerDelGrupo(equipo.familia, activosMap[otro])) continue;
      const eq = prepararEquipo({ mh: otro, activo: activosMap[otro] || null, historyList: registros(raw) });
      if (eq.firma === equipo.firma) pares.push(eq);
    }
    const r = evaluarEquipoContraGrupo({ equipo, pares, fecha });
    return r.fuera.length ? { lineas: r.fuera.map((p) => lineaAvisoGrupo(p)), fecha, miembros: r.miembros } : null;
  } catch (_) {
    return null;
  }
}

function renderDecision(r) {
  const box = $('coDecisionBox');
  if (!box) return;
  box.classList.remove('hidden');
  const fac = Array.isArray(r.factores) ? r.factores : [];
  if ($('coDecisionPorQue')) {
    $('coDecisionPorQue').classList.toggle('hidden', !fac.length);
    $('coDecisionFactores').innerHTML = fac.map((x) => `<li class="flex flex-wrap items-baseline gap-2"><span class="mp-chip ${x.nivel === 'INTERVENIR' ? 'mp-chip--crit' : 'mp-chip--warn'} text-[10px]">${x.nivel === 'INTERVENIR' ? 'Intervenir' : 'Seguimiento'}</span><strong class="text-slate-900">${escapeHtml(x.fuente)}</strong><span>${escapeHtml(x.motivo)}</span></li>`).join('');
  }
  $('coDecisionChip').innerHTML = renderChipSemaforo(r.nivel, { texto: r.titulo });
  $('coDecisionFrase').textContent = r.frase + (r.motivos.length ? ` Motivo: ${r.motivos.join('; ')}.` : '');
  $('coDecisionRazones').innerHTML = r.razones.map((x) => `<li>${escapeHtml(x)}</li>`).join('');
  $('coDecisionAccion').textContent = r.accion + (r.proximaMedicion ? ` Próxima medición: ${r.proximaMedicion}.` : '');
  $('coDecisionConfianza').textContent = `Confianza ${r.confianza.toLowerCase()}.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''}`;
}

// ============================================================================
// Carga paralela de todos los módulos para un MH
// ============================================================================
async function loadEquipo360(mhRaw) {
  // Acepta MH2712, MH-2712, mh 2712 o 2712 (mismo mapeo que Dynamox)
  const mh = normalizarCodigoEquipo(mhRaw);
  if (!mh || !MH_RE.test(mh)) {
    notify('Ingresa un código MH válido (ej. MH2705).', 'warning');
    return;
  }
  currentMh = mh;
  $('coEquipoInput').value = mh;
  $('coEquipoSuggest').classList.add('hidden');

  const safeGet = async (path) => {
    try {
      const s = await get(ref(db, path));
      return s.val();
    } catch (e) {
      return null;
    }
  };
  const safeQueryEq = async (node, field, val) => {
    try {
      const s = await get(query(ref(db, node), orderByChild(field), equalTo(val)));
      return s.exists() ? (s.val() || {}) : {};
    } catch (e) {
      return {};
    }
  };

  // Dynamox guarda el equipo en `tagEquipo` (no en `equipo`) y con formatos
  // variados (MH2712, MH-2712, 2712): se consultan todas las variantes.
  const NODE_DYN_V2 = COL.dynamoxLecturasV2 || 'dynamox_lecturas_v2';
  const dynQueries = [
    safeQueryEq(NODE_DYN_V2, 'equipo', mh),
    ...variantesCodigoEquipo(mh).map((v) => safeQueryEq(NODE_DYN_V2, 'tagEquipo', v))
  ];
  const sensoresPromise = sensoresDynamoxRaw
    ? Promise.resolve(sensoresDynamoxRaw)
    : leerConCache({
        clave: 'rtdb_sensores_dynamox',
        consulta: ref(db, COL.sensoresDynamox || 'moncon_sensores_dynamox_v1'),
        ttlMs: TTL_LECTURA.sensoresDynamox,
        alRecibir: (val) => {
          sensoresDynamoxRaw = val || {};
        }
      });

  const [cicloCfg, vibRaw, dynRaw, oilRaw, oilV2Raw, rulRaw, sapV2Raw, sensoresRaw, predRaw, intervRaw, seguimientosRaw, informesRaw, saludLeida] = await Promise.all([
    safeGet(`${COL.ciclosConfig || 'moncon_ciclos_config_v3'}/${mh}`),
    safeGet(`${COL.medicionesTag || 'moncon_mediciones_tag_v1'}/${mh}`),
    Promise.all(dynQueries).then((parts) => Object.assign({}, ...parts)),
    safeGet(`${COL.analisisAceite || 'moncon_analisis_aceite_v1'}/${mh}`),
    safeQueryEq(COL.aceiteMuestrasV2 || 'aceite_muestras_v2', 'mh', mh),
    safeGet(`${COL.rufRul || 'moncon_ruf_rul_v1'}/${mh}`),
    safeQueryEq(COL.sapOrdenesV2 || 'sap_ordenes_v2', 'tagEquipo', mh),
    sensoresPromise,
    // Rango P10/P50/P90 del análisis nocturno (solo lectura; sin él sigue calcularRul).
    safeGet(`resultados_predictivos_v1/${mh}`),
    // Historial permanente de intervenciones técnicas (cambios de rodamiento, aceite, preventivas).
    safeGet(`${COL.fichasEquipo || 'moncon_fichas_equipo_v1'}/intervenciones/${mh}`),
    // Índice de salud v2: seguimientos del módulo del MH e Informes OM del MH (solo lectura,
    // ruta directa y consulta por «mh»; undefined si la lectura falla = «no consultados»).
    get(ref(db, `${COL.fichasEquipo || 'moncon_fichas_equipo_v1'}/seguimientos/${mh}`)).then((s) => s.val() || {}).catch(() => undefined),
    get(query(ref(db, COL.historialInformes || 'historial_informes'), orderByChild('mh'), equalTo(mh))).then((s) => s.val() || {}).catch(() => undefined),
    // Etapa 4: índice guardado del equipo (solo su nodo «salud»; ok=false si la lectura falla).
    leerSaludGuardada(mh)
  ]);
  if (sensoresRaw && !sensoresDynamoxRaw) sensoresDynamoxRaw = sensoresRaw;

  // Mismo armado que PanchItA (centro-360-core): hallazgos, SAP, TAG + Dynamox, aceite, intervenciones y días sin medir.
  currentData = ensamblarDatosEquipo360(mh, {
    activos: activosMap, cicloCfg, vibRaw, dynRaw, oilRaw, oilV2Raw, rulRaw, sapV2Raw, sensoresRaw,
    hallazgosTodos: allHallazgos, sapTodas: allSapOrders, detencionesRaw: allDetenciones, predRaw, intervRaw,
    seguimientosRaw, informesRaw
  });
  currentData._prediccionRaw = currentData.prediccion;
  currentData.saludGuardada = saludLeida.valor;
  currentData.saludGuardadaLeida = saludLeida.ok;
  const { vibRecords, oilComponents } = currentData;
  // «Fuera de su grupo» entra como aviso sin puntos cuando hay copia local de Mediciones TAG.
  avisoGrupoDesdeCopia(mh, vibRaw).then((g) => {
    if (!g || !currentData || currentData.mh !== mh) return;
    currentData.grupoAviso = g;
    const base = { ...currentData, prediccion: currentData._prediccionRaw !== undefined ? currentData._prediccionRaw : currentData.prediccion };
    currentData.salud = saludActivoDe360(aplicarCortesIntervencionDatos360(base), { ahora: Date.now(), grupo: g });
    renderSaludPorQue(currentData.salud);
    programarGuardadoSalud();
  });

  availableSeries = buildCrossSeries(vibRecords, oilComponents);
  evaluateAndRender360(currentData);
  renderTendenciaSalud();
  populateCrossSelectors();
  renderCrossChart();
  try { renderTriaxial(); } catch (e) { console.warn('Triaxial:', e); }
  reconstruirTimeline(true);
}

// ============================================================================
// Hoja de vida (línea de tiempo con lo ya cargado; no lee la base de nuevo)
// ============================================================================
let timelineEventos = [];
/** @type {Set<string>} fuentes elegidas (vacío = todas) */
let timelineFuentes = new Set();
let timelineRango = 'todo';
let timelineLimite = TANDA_LINEA;

/** Arma la línea de tiempo con lo ya cargado (mismas entradas que el índice; no lee la base). */
function reconstruirTimeline(reiniciar) {
  if (!currentData) return;
  try {
    timelineEventos = construirLineaTiempoEquipo(currentData, { hitos: getEquipoHitos(currentData.mh), ahora: Date.now() });
    if (reiniciar) { timelineFuentes = new Set(); timelineRango = 'todo'; timelineLimite = TANDA_LINEA; }
    renderTimeline();
  } catch (e) { console.warn('Línea de tiempo:', e); }
}

const CHIP_TL = 'inline-flex min-h-11 sm:min-h-8 items-center gap-1 px-2.5 rounded-full border text-[11px] font-semibold';
const CHIP_TL_ON = 'bg-slate-800 text-white border-slate-800 dark:bg-gray-50 dark:text-gray-900 dark:border-gray-50';
const CHIP_TL_OFF = 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 dark:bg-gray-950 dark:text-gray-300 dark:border-gray-800';

function renderTimeline(enfocarDesde = -1) {
  const box = $('coTimeline');
  const filtros = $('coTimelineFiltros');
  if (!box || !filtros) return;
  const cuenta = contarPorFuente(timelineEventos);
  const chip = (clave, etiqueta, n, activo) => `<button type="button" data-tl-fuente="${escapeHtml(clave)}" aria-pressed="${activo}" class="${CHIP_TL} ${activo ? CHIP_TL_ON : CHIP_TL_OFF}">${escapeHtml(etiqueta)} <span class="mp-tabular">${n}</span></button>`;
  const fuentesHtml = FUENTES_LINEA.filter((f) => cuenta[f.clave] || timelineFuentes.has(f.clave))
    .map((f) => chip(f.clave, f.etiqueta, cuenta[f.clave] || 0, timelineFuentes.has(f.clave))).join('');
  const lista = filtrarLineaTiempo(timelineEventos, { fuentes: [...timelineFuentes], rango: timelineRango, hoy: hoySantiagoISO() });
  const visibles = lista.slice(0, timelineLimite);
  filtros.innerHTML = `<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por fuente">${chip('', 'Todas', timelineEventos.length, timelineFuentes.size === 0)}${fuentesHtml}</div>
    <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-gray-400">
      <label for="coTimelineRango" class="font-semibold">Rango</label>
      <select id="coTimelineRango" class="min-h-11 sm:min-h-8 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-800 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200">${RANGOS_LINEA.map((r) => `<option value="${r.clave}"${r.clave === timelineRango ? ' selected' : ''}>${escapeHtml(r.etiqueta)}</option>`).join('')}</select>
      <span id="coTimelineCuenta" aria-live="polite">Mostrando ${visibles.length} de ${lista.length} eventos</span>
    </div>`;
  filtros.querySelectorAll('[data-tl-fuente]').forEach((b) => b.addEventListener('click', () => {
    const k = b.getAttribute('data-tl-fuente');
    if (!k) timelineFuentes = new Set();
    else if (timelineFuentes.has(k)) timelineFuentes.delete(k);
    else timelineFuentes.add(k);
    timelineLimite = TANDA_LINEA;
    renderTimeline();
    const vuelta = filtros.querySelector(`[data-tl-fuente="${CSS.escape(k || '')}"]`);
    if (vuelta) vuelta.focus();
  }));
  const sel = $('coTimelineRango');
  if (sel) sel.addEventListener('change', () => { timelineRango = sel.value; timelineLimite = TANDA_LINEA; renderTimeline(); const s2 = $('coTimelineRango'); if (s2) s2.focus(); });

  if (!lista.length) {
    box.innerHTML = `<li class="py-4 text-center text-slate-500 dark:text-gray-400">${timelineEventos.length ? 'Sin eventos con estos filtros.' : 'Sin registros para este equipo.'}</li>`;
    return;
  }
  let mesPrevio = null;
  const filas = visibles.map((e, i) => {
    const mes = e.fecha ? e.fecha.slice(0, 7) : '';
    const cab = mes !== mesPrevio
      ? `<li class="pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-gray-400" aria-hidden="true">${escapeHtml(mes ? new Date(`${mes}-01T12:00:00`).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }) : 'Sin fecha')}</li>`
      : '';
    mesPrevio = mes;
    const chipNivel = e.nivel && e.nivel !== 'SIN_DATO' ? renderChipSemaforo(e.nivel) : '';
    const local = e.local ? `<span class="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-400/10 dark:text-amber-200"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>${escapeHtml(TEXTO_LOCAL)}</span>` : '';
    return `${cab}<li class="flex gap-2 py-1.5 border-b border-slate-100 dark:border-gray-800" data-fuente="${escapeHtml(e.fuente)}" data-fecha="${escapeHtml(e.fecha || 'sin-fecha')}"${e.local ? ' data-local="1"' : ''}>
      <span class="w-[5.5rem] shrink-0"><span class="block mp-tabular text-slate-600 dark:text-gray-400">${escapeHtml(fechaClLinea(e.fecha))}</span><span class="block font-semibold text-slate-700 dark:text-gray-300 break-words">${escapeHtml(e.tipo)}</span></span>
      <span class="flex-1 min-w-0"><a href="${escapeHtml(e.enlace)}" data-tl-i="${i}" class="text-slate-900 underline-offset-2 hover:underline dark:text-gray-100 break-words">${escapeHtml(e.titulo)}</a>${e.detalle && !e.local ? `<span class="block text-slate-600 dark:text-gray-400 break-words">${escapeHtml(e.detalle)}</span>` : ''}${local}${chipNivel ? `<span class="block mt-0.5">${chipNivel}</span>` : ''}</span>
    </li>`;
  }).join('');
  const resto = lista.length - visibles.length;
  box.innerHTML = filas
    + (resto > 0 ? `<li class="pt-2 text-center"><button type="button" id="coTimelineMas" class="${CHIP_TL} ${CHIP_TL_OFF}">Ver ${Math.min(resto, TANDA_LINEA)} más (quedan ${resto})</button></li>` : '');
  const mas = $('coTimelineMas');
  if (mas) mas.addEventListener('click', () => { const desde = timelineLimite; timelineLimite += TANDA_LINEA; renderTimeline(desde); });
  if (enfocarDesde >= 0) { const a = box.querySelector(`[data-tl-i="${enfocarDesde}"]`); if (a) a.focus(); }
}

function renderBadActorsRanking() {
  const container = $('coBadActorsTable');
  const badge = $('coBadActorsBadge');
  if (!container) return;

  const map = new Map();
  const ensure = (mh) => {
    const clean = String(mh || '').trim().toUpperCase();
    if (!MH_RE.test(clean)) return null;
    if (!map.has(clean)) {
      const asset = activosMap[clean] || {};
      map.set(clean, {
        mh: clean,
        area: asset.area || '—',
        desc: asset.descripcion || asset.nombre || '—',
        critHall: 0,
        activeHall: 0,
        totalHall: 0,
        sapPend: 0,
        detImprev: 0,
        cycleDays: cicloEstandarEquipo(asset),
        risk: 0
      });
    }
    return map.get(clean);
  };

  allHallazgos.forEach((h) => {
    const item = ensure(h.equipo || h.tag);
    if (!item) return;
    item.totalHall++;
    const closed = !esHallazgoAbierto(h);
    if (!closed) {
      item.activeHall++;
      if (/crit|emerg|deten|a2/i.test(String(h.criticidad || h.severidad || ''))) {
        item.critHall++;
        item.risk += 25;
      } else {
        item.risk += 12;
      }
    }
  });

  allSapOrders.forEach((o) => {
    const item = ensure(o.tagEquipo);
    if (!item) return;
    if (o.estadoSAP === 'PENDIENTE' || o.reprogramado) {
      item.sapPend++;
      item.risk += 12;
    } else if (o.estadoSAP === 'NOTI' && !o.tieneAdjunto) {
      item.risk += 6;
    }
  });

  // Detenciones imprevistas de Paradas en 90 días: una falla consumada pesa más que un hallazgo abierto.
  const hoyBa = hoyChile();
  resumenImprevistasPorMh(allDetenciones, { desde: restarDiasIso(hoyBa, DIAS_DETENCION_RECIENTE), hasta: hoyBa }).forEach((r, mh) => {
    const item = ensure(mh);
    if (!item) return;
    item.detImprev = r.imprevistas;
    item.risk += (r.imprevistas - r.catastroficas) * 20 + r.catastroficas * 30;
  });

  Object.entries(allCiclosCfg || {}).forEach(([mh, cfg]) => {
    const item = ensure(mh);
    if (!item || !cfg) return;
    const estandar = cicloEstandarEquipo(activosMap[item.mh]);
    const days = Number(cfg.cycleDays) || estandar;
    item.cycleDays = days;
    if (days < estandar) item.risk += 15;
  });

  map.forEach((item) => {
    if (item.totalHall > 2) item.risk += (item.totalHall - 2) * 5;
  });

  const top = Array.from(map.values())
    .filter((x) => x.risk > 0)
    .sort((a, b) => b.risk - a.risk || b.critHall - a.critHall || b.detImprev - a.detImprev || b.activeHall - a.activeHall)
    .slice(0, 10);

  if (badge) badge.textContent = `${top.length} priorizado(s)`;
  if (!top.length) {
    container.innerHTML = '<p class="text-xs text-slate-400 py-4 text-center">Sin equipos con riesgo acumulado en PdM / SAP.</p>';
    return;
  }

  container.innerHTML = `
    <table class="mp-table mp-table--compact w-full text-left border-collapse">
      <thead>
        <tr>
          <th>#</th>
          <th>Equipo</th>
          <th>Área</th>
          <th>Ciclo</th>
          <th>Hall. activos (crít.)</th>
          <th>Histórico</th>
          <th>SAP Pend.</th>
          <th title="Detenciones imprevistas registradas en Paradas en los últimos 90 días">Det. imprev.</th>
          <th class="text-right">Índice riesgo</th>
        </tr>
      </thead>
      <tbody>
        ${top.map((r, i) => `
          <tr data-bad-mh="${escapeHtml(r.mh)}" data-severity="${r.critHall > 0 || r.risk >= 50 ? 'crit' : 'warn'}" class="cursor-pointer">
            <td class="num font-bold">${i + 1}</td>
            <td class="num font-extrabold text-cyan-400">${escapeHtml(r.mh)}</td>
            <td>${escapeHtml(r.area)}</td>
            <td class="num">${r.cycleDays}d</td>
            <td class="num">${r.activeHall} (${r.critHall})</td>
            <td class="num">${r.totalHall}</td>
            <td class="num">${r.sapPend}</td>
            <td class="num ${r.detImprev > 0 ? 'font-bold text-rose-600' : ''}">${r.detImprev}</td>
            <td class="num text-right font-extrabold">${r.risk}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>`;

  container.querySelectorAll('tr[data-bad-mh]').forEach((tr) => {
    tr.addEventListener('click', () => loadEquipo360(tr.getAttribute('data-bad-mh')));
  });
}

function initModule() {
  const btnDecision = $('coDecisionCopiar');
  if (btnDecision) btnDecision.addEventListener('click', async () => {
    if (!latestDecision) return;
    try {
      await navigator.clipboard.writeText(latestDecision.texto);
      notify('Decisión copiada. Pégala en el correo o WhatsApp.', 'success');
    } catch (e) {
      notify('No se pudo copiar. Selecciona el texto a mano.', 'warning');
    }
  });
  // #12 (ancho de banda RTDB): ninguna escucha baja un nodo completo en cada visita.
  let badActorsTimer = 0;
  const programarBadActors = () => {
    if (badActorsTimer) clearTimeout(badActorsTimer);
    badActorsTimer = setTimeout(() => {
      badActorsTimer = 0;
      renderBadActorsRanking();
    }, 120);
  };

  let refrescoMemoriaTimer = 0;
  const refrescarDatosEnMemoriaEquipo = () => {
    if (!currentMh || !currentData || currentData.mh !== currentMh) return;
    if (refrescoMemoriaTimer) clearTimeout(refrescoMemoriaTimer);
    refrescoMemoriaTimer = setTimeout(() => {
      refrescoMemoriaTimer = 0;
      if (!currentMh || !currentData || currentData.mh !== currentMh) return;
      const mh = currentMh;
      const hallazgos = allHallazgos.filter((h) => normalizarCodigoEquipo(h.equipo || h.tag) === mh);
      const sapOrders = currentData.sapDesdeV2
        ? currentData.sapOrders
        : allSapOrders.filter((o) => normalizarCodigoEquipo(o.tagEquipo) === mh);
      const cicloCfg = allCiclosCfg[mh] || currentData.cicloCfg;
      // Sin fecha: null («sin fecha» en el índice), ya no 30 supuestos.
      const diasSinMedir = cicloCfg && cicloCfg.ultimoCiclo && cicloCfg.ultimoCiclo.fecha
        ? Math.max(0, Math.floor((Date.now() - Date.parse(`${cicloCfg.ultimoCiclo.fecha}T00:00:00Z`)) / 86400000))
        : null;
      currentData.asset = activosMap[mh] || currentData.asset;
      currentData.cicloCfg = cicloCfg;
      currentData.hallazgos = hallazgos;
      currentData.sapOrders = sapOrders;
      currentData.diasSinMedir = diasSinMedir;
      currentData.detenciones = detencionesDeEquipo(allDetenciones, mh);
      evaluateAndRender360(currentData);
      reconstruirTimeline(false);
    }, 120);
  };

  // activos_criticos: catálogo casi fijo, copia local compartida con vigencia de 6 h.
  leerConCache({
    clave: 'rtdb_activos_criticos',
    consulta: ref(db, COL.activosCriticos || 'activos_criticos'),
    ttlMs: TTL_LECTURA.activosCriticos,
    alRecibir: (val) => {
      activosMap = val || {};
      programarBadActors();
      refrescarDatosEnMemoriaEquipo();
    }
  });

  // Hallazgos: los ACTIVOS en vivo (índice "estado" ya publicado) y el histórico
  // (solo para el conteo "Histórico") desde copia local de 6 h.
  let hallazgosHistorico = {};
  let hallazgosActivos = {};
  const refrescarHallazgos = () => {
    allHallazgos = fusionarHallazgos(hallazgosHistorico, hallazgosActivos);
    programarBadActors();
    refrescarDatosEnMemoriaEquipo();
  };
  const nodoHallazgos = COL.hallazgos || 'moncon_hallazgos_v4';
  escuchar(() => onValue(query(ref(db, nodoHallazgos), orderByChild('estado'), equalTo(ESTADO_HALLAZGO_ACTIVO)), (snap) => {
    hallazgosActivos = snap.val() || {};
    refrescarHallazgos();
  }));
  leerConCache({
    clave: 'rtdb_hallazgos_historico',
    consulta: ref(db, nodoHallazgos),
    ttlMs: TTL_LECTURA.hallazgosHistorico,
    alRecibir: (val) => {
      hallazgosHistorico = val || {};
      refrescarHallazgos();
    }
  });

  // SAP: misma ventana que Control SAP y Ciclos (sap_ordenes_v2, limitToLast 600);
  // el nodo legado moncon_control_sap_v1 solo si v2 está vacío.
  suscribirVentanaDelta({
    clave: 'rtdb_sap_ventana_v3',
    ruta: COL.sapOrdenesV2 || 'sap_ordenes_v2',
    consultaCompleta: query(ref(db, COL.sapOrdenesV2 || 'sap_ordenes_v2'), limitToLast(600)),
    ventana: (m) => ultimosPorClave(m, 600),
    ttlCompletoMs: TTL_LECTURA.sapVentanaCompleta,
    alRecibir: async (rawRed) => {
      let raw = rawRed;
      if (!raw || Object.keys(raw).length === 0) {
        const legacy = await get(ref(db, COL.controlSap || 'moncon_control_sap_v1')).catch(() => null);
        raw = (legacy && legacy.val()) || {};
      }
      allSapOrders = Object.values(raw).filter(Boolean);
      programarBadActors();
      refrescarDatosEnMemoriaEquipo();
    }
  });

  // Detenciones de Paradas (solo lectura): línea de tiempo, índice de salud,
  // dictamen y Bad Actors. Copia local compartida de 10 min.
  leerConCache({
    clave: 'rtdb_paradas_detenciones',
    consulta: ref(db, `${COL.paradasPlanta || 'moncon_paradas_v1'}/detenciones`),
    ttlMs: 10 * 60 * 1000,
    alRecibir: (val) => {
      allDetenciones = val && typeof val === 'object' ? val : {};
      programarBadActors();
      refrescarDatosEnMemoriaEquipo();
    },
    alError: () => {}
  });

  // Configuración de ciclos: copia local compartida (10 min), solo claves MH.
  leerConCache({
    clave: 'portal_ciclos_config_mh',
    consulta: consultaClavesMh(COL.ciclosConfig || 'moncon_ciclos_config_v3'),
    ttlMs: TTL_LECTURA.portalVentanas,
    alRecibir: (val) => {
      allCiclosCfg = val || {};
      programarBadActors();
      refrescarDatosEnMemoriaEquipo();
    }
  });

  $('coEquipoInput').addEventListener('input', () => {
    const q = ($('coEquipoInput').value || '').trim().toUpperCase();
    const box = $('coEquipoSuggest');
    if (q.length < 2) { box.classList.add('hidden'); return; }
    const qMh = normalizarCodigoEquipo(q);
    const qCompacto = q.replace(/[\s\-_.]/g, '');
    const matches = Object.keys(activosMap)
      .filter((mh) => MH_RE.test(mh) && (mh === qMh || `${mh} ${(activosMap[mh] && activosMap[mh].descripcion) || ''}`.toUpperCase().replace(/[\s\-_.]/g, '').includes(qCompacto)))
      .sort()
      .slice(0, 12);
    if (!matches.length) { box.classList.add('hidden'); return; }
    box.innerHTML = '';
    matches.forEach((mh) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center justify-between text-xs';
      const mhSpan = document.createElement('span');
      mhSpan.className = 'font-bold text-slate-900';
      mhSpan.textContent = mh;
      const areaSpan = document.createElement('span');
      areaSpan.className = 'text-slate-500 truncate ml-2';
      areaSpan.textContent = (activosMap[mh] && activosMap[mh].area) || '';
      btn.append(mhSpan, areaSpan);
      btn.addEventListener('click', () => loadEquipo360(mh));
      box.appendChild(btn);
    });
    box.classList.remove('hidden');
  });

  $('coEquipoInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      loadEquipo360($('coEquipoInput').value);
    }
  });

  $('coBtnLoad').addEventListener('click', () => loadEquipo360($('coEquipoInput').value));
  CROSS_SLOTS.forEach((sl) => {
    const el = $(sl.id);
    if (el) el.addEventListener('change', renderCrossChart);
  });
  if ($('coBtnAutoCross')) $('coBtnAutoCross').addEventListener('click', loadAutoCrossInCrossChart);
  if ($('coTriaxialSelect')) $('coTriaxialSelect').addEventListener('change', () => { try { renderTriaxial(); } catch (e) { console.warn('Triaxial:', e); } });
  if ($('coBtnTop5Oil')) $('coBtnTop5Oil').addEventListener('click', loadTop5OilInCrossChart);
  if ($('coBtnTop5Vib')) $('coBtnTop5Vib').addEventListener('click', loadTop5VibInCrossChart);

  if ($('coVarsFilterPills')) {
    $('coVarsFilterPills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-var-filter]');
      if (!btn) return;
      activeVarsFilter = btn.getAttribute('data-var-filter') || 'all';
      renderAllVarsTableOnly();
    });
  }

async function exportCoPdf() {
  if (!currentData || !currentMh) {
    notify('Consulta un equipo MH antes de generar el PDF.', 'warning');
    return;
  }

  const { mh, asset, cicloCfg, hallazgos, sapOrders } = currentData;
  const now = new Date();
  // Formato común de reportes (js/formato-cl.js): dd-mm-aaaa y referencia aaaammdd.
  const stamp = fechaCL(now);
  const refFecha = fechaRef(now);
  const identidad = CONFIG_PLANTA.identidad || {};

  const badgeText = ($('coDecisionBadge') && $('coDecisionBadge').textContent.trim()) || 'NORMAL';
  const scoreVal = ($('coHealthScore') && $('coHealthScore').textContent.trim()) || '—';
  const statusLabel = scoreVal && scoreVal !== 'S/D' && scoreVal !== '—' ? `SALUD ${scoreVal}/100 · ${badgeText}` : badgeText;
  const statusTone = /cr[ií]tico|a2/i.test(badgeText)
    ? 'critical'
    : /alerta|atenci|a1|acotado|insuficiente|sin datos/i.test(badgeText)
      ? 'warning'
      : 'normal';
  const cycleDays = cicloCfg && cicloCfg.cycleDays ? Number(cicloCfg.cycleDays) : cicloEstandarEquipo(asset);

  const rangePillTxt = ($('coRulActiveRangePill') && $('coRulActiveRangePill').textContent.replace('↑', '').trim()) || etiquetaDePreset(VENTANA_DEFECTO_CENTRO);
  const hitos = getEquipoHitos(mh);
  const cortesPdf = (!getActiveDateFilter().from && currentData && currentData.cortesReinicio) ? currentData.cortesReinicio : {};
  const cortesPdfTxt = [textoCorteReinicio(cortesPdf.vibraciones), textoCorteReinicio(cortesPdf.aceite)].filter(Boolean).join(' · ');
  const hitosSummary = [
    hitos.length ? `${hitos.length} registrado${hitos.length === 1 ? '' : 's'} (detalle en la línea cronológica)` : 'Sin hitos registrados',
    cortesPdfTxt ? `Reinicio automático: ${cortesPdfTxt}` : ''
  ].filter(Boolean).join(' · ');

  const correlations = Array.from(document.querySelectorAll('#coCorrelationsList li')).map((li) => li.textContent.trim()).filter(Boolean);
  const actions = Array.from(document.querySelectorAll('#coActionsList li')).map((li) => li.textContent.trim()).filter(Boolean);

  const sections = [];
  if (correlations.length || actions.length) {
    sections.push({
      heading: 'Diagnóstico correlacionado 360° y acciones',
      tone: statusTone,
      paragraphs: [
        ...correlations.map((c) => `Hallazgo / Correlación: ${c}`),
        ...actions.map((a) => `Acción Recomendada: ${a}`)
      ]
    });
  }

  if (lastPancha360Diag) {
    const pCausas = Array.isArray(lastPancha360Diag.causasProbables) ? lastPancha360Diag.causasProbables : [];
    const pPuntos = Array.isArray(lastPancha360Diag.puntosVerificar) ? lastPancha360Diag.puntosVerificar : [];
    sections.push({
      heading: 'Análisis IA asistido · Pancha 360°',
      tone: /cr[ií]t|deten/i.test(String(lastPancha360Diag.severidadSugerida || '')) ? 'critical' : 'info',
      paragraphs: [
        `Severidad Sugerida IA: ${lastPancha360Diag.severidadSugerida || '—'}`,
        pCausas.length ? `Causas Probables: ${pCausas.join(' · ')}` : '',
        pPuntos.length ? `Puntos a Verificar: ${pPuntos.join(' · ')}` : '',
        lastPancha360Diag.recomendacion ? `Recomendación IA: ${lastPancha360Diag.recomendacion}` : ''
      ].filter(Boolean)
    });
  }

  if (latestRulSummary) {
    sections.push({
      heading: 'Proyección RUF / RUL predictivo (vibración × aceite)',
      tone: /0 d|superado/i.test(latestRulSummary.minVal) ? 'critical' : 'info',
      paragraphs: [
        ...(latestDecision ? [`Decisión: ${latestDecision.titulo}. ${latestDecision.frase}`, ...latestDecision.razones, `Acción: ${latestDecision.accion}`, `Confianza: ${latestDecision.confianza}.`] : []),
        `RUL Vibración: ${latestRulSummary.vibVal} (${latestRulSummary.vibSub})`,
        `RUL Tribología (Aceite): ${latestRulSummary.oilVal} (${latestRulSummary.oilSub})`,
        `Ventana Crítica (Menor RUL): ${latestRulSummary.minVal} — ${latestRulSummary.minSub}`,
        `Dictamen RUF: ${latestRulSummary.rufText}`
      ]
    });
  }

  if (rulChart && rulChart.canvas) {
    const dataUrl = canvasToWhitePngDataUrl(rulChart.canvas);
    if (dataUrl) {
      sections.push({
        heading: 'Curva predictiva RUF / RUL',
        image: {
          dataUrl,
          width: rulChart.canvas.width,
          height: rulChart.canvas.height,
          caption: `Proyección de vida útil remanente para ${mh} (${rangePillTxt})`
        }
      });
    }
  }

  if (radarChart && radarChart.canvas) {
    const dataUrl = canvasToWhitePngDataUrl(radarChart.canvas);
    if (dataUrl) {
      sections.push({
        heading: 'Perfil de severidad 360° (6 dimensiones)',
        image: {
          dataUrl,
          width: radarChart.canvas.width,
          height: radarChart.canvas.height,
          caption: `Uso porcentual de límites en Vibraciones, Temp/CF+, Desgaste, Contaminación, Hallazgos y SAP`
        }
      });
    }
  }

  if (varsBarChart && varsBarChart.canvas && lastAllVarRows.length) {
    const dataUrl = canvasToWhitePngDataUrl(varsBarChart.canvas);
    if (dataUrl) {
      sections.push({
        heading: 'Ranking top variables más exigidas (% límite)',
        image: {
          dataUrl,
          width: varsBarChart.canvas.width,
          height: varsBarChart.canvas.height,
          caption: `Variables con mayor exigencia relativa al umbral crítico (${mh})`
        }
      });
    }
  }

  if (crossChart && crossChart.canvas) {
    const activeNames = CROSS_SLOTS.map((sl) => {
      const el = $(sl.id);
      const ser = el && el.value ? availableSeries.find((s) => s.id === el.value) : null;
      return ser ? ser.label : null;
    }).filter(Boolean);
    const dataUrl = canvasToWhitePngDataUrl(crossChart.canvas);
    if (dataUrl) {
      sections.push({
        heading: 'Tendencia cruzada multitécnica (hasta 5 variables)',
        image: {
          dataUrl,
          width: crossChart.canvas.width,
          height: crossChart.canvas.height,
          caption: activeNames.length ? `Series: ${activeNames.join(' | ')}` : `Comparativo histórico para ${mh}`
        }
      });
    }
  }

  if (lastAllVarRows.length) {
    const topRows = lastAllVarRows.slice(0, 28);
    const highlight = {};
    topRows.forEach((r, idx) => {
      if (r.pct >= 100) highlight[idx] = 'critical';
      else if (r.pct >= 70) highlight[idx] = 'warning';
    });
    sections.push({
      heading: 'Matriz de variables monitoreadas (vibraciones & aceite)',
      note: `Mostrando las ${topRows.length} variables más relevantes de ${lastAllVarRows.length} totales (${rangePillTxt}).`,
      table: {
        headers: ['Técnica', 'Variable', 'Último', 'Límite', '% Uso', 'RUL / Fecha', 'Estado'],
        rows: topRows.map((r) => [
          r.source === 'vib' ? 'VIB/°C' : 'ACEITE',
          r.cleanLabel,
          `${r.lastVal} ${r.unit}`.trim(),
          String(r.lim),
          `${r.pct}%`,
          `${r.rulTxt} (${r.lastFecha})`,
          r.estado
        ]),
        widths: [0.7, 1.9, 0.85, 0.6, 0.65, 1.25, 0.75],
        highlight
      }
    });
  }

  // Hitos y cambios del equipo en línea cronológica (del más antiguo al más reciente).
  if (hitos.length) {
    sections.push({
      heading: 'Hitos y cambios del equipo',
      timeline: {
        items: hitos.map((h) => ({ fecha: h.fecha || 's/f', titulo: h.nota || 'Hito', tone: 'info' }))
      }
    });
  }

  if (hallazgos.length) {
    const hRows = hallazgos.slice(0, 20);
    const hHi = {};
    hRows.forEach((h, i) => {
      if (/crit|emerg|deten|a2/i.test(String(h.criticidad || h.severidad || ''))) hHi[i] = 'critical';
      else if (esHallazgoAbierto(h)) hHi[i] = 'warning';
    });
    sections.push({
      heading: 'Hallazgos del equipo',
      table: {
        headers: ['Fecha', 'Criticidad', 'Estado', 'Descripción'],
        rows: hRows.map((h) => [
          h.fecha || '—',
          h.criticidad || h.severidad || '—',
          h.estado || '—',
          h.descripcion || h.sintoma || h.detalle || '—'
        ]),
        widths: [1, 1.1, 1, 2.9],
        highlight: hHi
      }
    });
  }

  if (sapOrders.length) {
    const sRows = sapOrders.slice(0, 20);
    const sHi = {};
    sRows.forEach((o, i) => {
      if (o.estadoSAP === 'PENDIENTE' || o.reprogramado) sHi[i] = 'warning';
    });
    sections.push({
      heading: 'Órdenes SAP asociadas',
      table: {
        headers: ['Semana', 'N° Orden', 'Estado', 'Trabajo'],
        rows: sRows.map((o) => [
          o.semanaPlanificada || '—',
          o.numeroOrden || '—',
          o.estadoSAP || '—',
          o.descripcionTrabajo || '—'
        ]),
        widths: [1, 1.1, 1, 2.9],
        highlight: sHi
      }
    });
  }

  try {
    await generateCorporatePdf({
      unaHoja: true,
      title: `Centro de operaciones 360° · ${mh}`,
      subtitle: subtituloPdf((asset && (asset.descripcion || asset.nombre)) || 'Dossier integral PdM × tribología × SAP'),
      fileName: nombreArchivoPdf('Centro360', mh, now),
      reference: referenciaPdf('CO360', now, mh),
      status: { text: statusLabel, tone: statusTone },
      meta: [
        { label: 'Equipo (MH)', value: mh },
        { label: 'Área planta', value: (asset && asset.area) || '—' },
        { label: 'Fecha emisión', value: stamp },
        { label: 'Descripción', value: (asset && (asset.descripcion || asset.nombre)) || '—' },
        { label: 'Ventana analizada', value: rangePillTxt },
        { label: 'Hitos / cambios', value: hitosSummary, wide: true }
      ],
      kpis: [
        { label: 'Ciclo / hallazgos', value: `${cycleDays}d · ${($('kpiHallVal') && $('kpiHallVal').textContent) || '0'}`, sub: `SAP: ${($('kpiSapVal') && $('kpiSapVal').textContent) || '—'}`, tone: statusTone },
        { label: 'Vibraciones / °C', value: textoCL(($('kpiVibVal') && $('kpiVibVal').textContent) || '—'), sub: textoCL(($('kpiVibSub') && $('kpiVibSub').textContent) || ''), tone: 'info' },
        { label: 'Análisis aceite', value: textoCL(($('kpiOilVal') && $('kpiOilVal').textContent) || '—'), sub: textoCL(($('kpiOilSub') && $('kpiOilSub').textContent) || ''), tone: 'navy' },
        { label: 'RUL Estimado', value: ($('kpiRulVal') && $('kpiRulVal').textContent) || 'S/D', sub: textoCL(($('kpiRulSub') && $('kpiRulSub').textContent) || ''), tone: /0 d|cr[ií]tico/i.test(($('kpiRulVal') && $('kpiRulVal').textContent) || '') ? 'critical' : 'normal' }
      ],
      sections
    });
  } catch (err) {
    console.error('Error generando PDF centro 360°:', err);
    notify('No se pudo generar el PDF del equipo.', 'error');
  }
}

  $('coBtnPdf').addEventListener('click', exportCoPdf);

  $('coBtnCopySummary').addEventListener('click', async () => {
    if (!currentData || !currentData.summaryText) {
      notify('Consulta un equipo MH primero para copiar su resumen.', 'warning');
      return;
    }
    try {
      await navigator.clipboard.writeText(currentData.summaryText);
      notify('Resumen ejecutivo copiado al portapapeles (listo para WhatsApp).', 'success');
    } catch (e) {
      notify('No se pudo copiar automáticamente al portapapeles.', 'warning');
    }
  });

  // Soportar ?mh=MH2705 en la URL
  const params = new URLSearchParams(window.location.search);
  const initialMh = normalizarCodigoEquipo(params.get('mh'));
  if (initialMh) {
    loadEquipo360(initialMh);
  }
}

let lastPancha360Diag = null;
let pancha360Seq = 0;
const pancha360Cache = new Map();
const PANCHA_360_CACHE_TTL_MS = 5 * 60 * 1000;

function renderPancha360Diag(mh, d, { corrList, actList, box, copyBtn }) {
  lastPancha360Diag = d;
  if (copyBtn) copyBtn.classList.remove('hidden');

  const causas = Array.isArray(d.causasProbables) ? d.causasProbables : [];
  const puntos = Array.isArray(d.puntosVerificar) ? d.puntosVerificar : [];

  if (corrList && causas.length && !corrList.querySelector('[data-pancha-enrich="1"]')) {
    const iaCorrHtml = `<li data-pancha-enrich="1" class="text-cyan-700 font-medium"><strong>Pancha (${escapeHtml(d.severidadSugerida)}):</strong> ${escapeHtml(causas.join(' · '))}</li>`;
    corrList.insertAdjacentHTML('beforeend', iaCorrHtml);
  }
  if (actList && (d.recomendacion || puntos.length) && !actList.querySelector('[data-pancha-enrich="1"]')) {
    const iaRecHtml = [
      d.recomendacion ? `<li data-pancha-enrich="1" class="text-cyan-700 font-medium"><strong>Pancha:</strong> ${escapeHtml(d.recomendacion)}</li>` : '',
      puntos.length ? `<li data-pancha-enrich="1" class="text-slate-600"><strong>Verificar:</strong> ${escapeHtml(puntos.slice(0, 3).join(' · '))}</li>` : ''
    ].filter(Boolean).join('');
    if (iaRecHtml) actList.insertAdjacentHTML('beforeend', iaRecHtml);
  }

  if (box) {
    box.innerHTML = `
      <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3.5 space-y-2.5 text-xs text-[var(--mp-text)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2 py-0.5 rounded-md bg-[var(--mp-accent-bg)] border border-[var(--mp-accent-border)] text-[var(--mp-accent)] font-bold">Severidad sugerida: ${escapeHtml(d.severidadSugerida)}</span>
            <span class="text-[11px] text-[var(--mp-text-muted)] font-semibold">${escapeHtml(mh)} · Correlación 360°</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" data-co-fb="util" class="px-2 py-1 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] hover:border-[var(--status-ok-border)] text-[11px] font-semibold">👍 Útil</button>
            <button type="button" data-co-fb="ajustar" class="px-2 py-1 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] hover:border-[var(--status-warn-border)] text-[11px] font-semibold">✏️ Ajustar</button>
          </div>
        </div>
        ${causas.length ? `<div><div class="font-bold mb-1">Causas probables</div><ul class="list-disc pl-4 space-y-0.5 text-[var(--mp-text-muted)]">${causas.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul></div>` : ''}
        ${puntos.length ? `<div><div class="font-bold mb-1">Puntos a verificar</div><ul class="list-disc pl-4 space-y-0.5 text-[var(--mp-text-muted)]">${puntos.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></div>` : ''}
        ${d.recomendacion ? `<div class="rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] p-2.5"><span class="font-bold text-[var(--mp-accent)]">Recomendación: </span>${escapeHtml(d.recomendacion)}</div>` : ''}
      </div>
    `;
    box.querySelectorAll('[data-co-fb]').forEach((b) => {
      b.addEventListener('click', () => {
        const voto = b.getAttribute('data-co-fb');
        registrarFeedbackPancha(mh, 'correlacion_360', voto);
        notify(voto === 'util' ? 'Gracias, feedback registrado.' : 'Feedback registrado para ajustar criterio.', 'info');
      });
    });
  }
}

function autoEnrichTop360WithPancha(mh, cobertura = {}) {
  if (!mh) return;
  const mySeq = ++pancha360Seq;
  const corrList = $('coCorrelationsList');
  const actList = $('coActionsList');
  const box = $('coPanchaResult');
  const copyBtn = $('coPanchaCopySapBtn');

  setTimeout(async () => {
    if (mySeq !== pancha360Seq || mh !== currentMh || !currentData) return;
    try {
      const resumen360 = String(currentData.summaryText || '').slice(0, 1800);
      const seriesResumen = seriesFiltradasEnVentana(availableSeries).slice(0, 8).map((s) => {
        const last = s.points && s.points.length ? s.points[s.points.length - 1] : null;
        return `${s.label}: ${last ? `${last.val} ${s.unit} (${last.fechaIso || last.fecha})` : 'N/D'}`;
      }).join(' | ');

      const esp = cobertura.hasOil && !cobertura.hasVib ? 'lubricantes' : 'vibraciones';
      const notaCobertura = Array.isArray(cobertura.faltantes) && cobertura.faltantes.length
        ? `Nota: Datos insuficientes para cruce completo; falta ${cobertura.faltantes.join(', ')}.`
        : '';

      const hitosTxt = getEquipoHitos(mh).map((h) => `${h.fecha || 's/f'}: ${h.nota}`).join(' | ');
      const { from, to, preset } = getActiveDateFilter();
      const cortesEq = (!from && currentData.cortesReinicio) ? currentData.cortesReinicio : {};
      const cortesTxt = [textoCorteReinicio(cortesEq.vibraciones), textoCorteReinicio(cortesEq.aceite)].filter(Boolean).join(' · ');
      const rangoTxt = (from || to)
        ? `Rango analizado: ${from || 'inicio'} a ${to || 'hoy'}.`
        : `Ventana activa: ${etiquetaDePreset(preset)}${cortesTxt ? ` (${cortesTxt})` : ''}.`;

      const cacheKey = `${mh}|${esp}|${resumen360.slice(0, 300)}|${rangoTxt}`;
      const hit = pancha360Cache.get(cacheKey);
      if (hit && Date.now() - hit.ts < PANCHA_360_CACHE_TTL_MS) {
        renderPancha360Diag(mh, hit.data, { corrList, actList, box, copyBtn });
        return;
      }

      const res = await analizarConPancha(
        {
          equipo: mh,
          tecnica: esp === 'lubricantes' ? 'Lubricación / análisis de aceite' : 'Correlación 360° vibraciones y lubricantes',
          descripcion: [
            `Análisis correlacionado 360° del equipo ${mh}.`,
            notaCobertura,
            rangoTxt,
            hitosTxt ? `Hitos / cambios realizados en equipo: ${hitosTxt}` : '',
            resumen360,
            seriesResumen ? `Últimas series: ${seriesResumen}` : ''
          ].filter(Boolean).join('\n\n')
        },
        { especialista: esp }
      );

      if (mySeq !== pancha360Seq || mh !== currentMh) return;

      if (!res || !res.ok || !res.data) {
        if (box) box.innerHTML = `<div class="rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] p-3 text-xs text-[var(--status-warn)] font-semibold">${escapeHtml(getMensajeFalloTotal())}</div>`;
        return;
      }

      pancha360Cache.set(cacheKey, { ts: Date.now(), data: res.data });
      renderPancha360Diag(mh, res.data, { corrList, actList, box, copyBtn });
    } catch (e) {}
  }, 500);
}

function bindPancha360() {
  const runBtn = $('coPanchaRunBtn');
  const copyBtn = $('coPanchaCopySapBtn');
  const box = $('coPanchaResult');
  if (!runBtn || runBtn.dataset.panchaBound) return;
  runBtn.dataset.panchaBound = '1';

  runBtn.addEventListener('click', async () => {
    if (!currentMh || !currentData) {
      notify('Consulta un equipo MH primero para ejecutar la correlación 360°.', 'warning');
      return;
    }

    runBtn.disabled = true;
    const orig = runBtn.innerHTML;
    runBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Correlacionando 360°...';
    if (box) box.innerHTML = '<div class="text-xs text-[var(--mp-accent)] font-medium"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Consultando asistente...</div>';

    try {
      const resumen360 = String(currentData.summaryText || '').slice(0, 1800);
      const seriesResumen = seriesFiltradasEnVentana(availableSeries).slice(0, 8).map((s) => {
        const last = s.points && s.points.length ? s.points[s.points.length - 1] : null;
        return `${s.label}: ${last ? `${last.val} ${s.unit} (${last.fechaIso || last.fecha})` : 'N/D'}`;
      }).join(' | ');

      const hitosTxt = getEquipoHitos(currentMh).map((h) => `${h.fecha || 's/f'}: ${h.nota}`).join(' | ');
      const { from, to, preset } = getActiveDateFilter();
      const cortesEq = (!from && currentData.cortesReinicio) ? currentData.cortesReinicio : {};
      const cortesTxt = [textoCorteReinicio(cortesEq.vibraciones), textoCorteReinicio(cortesEq.aceite)].filter(Boolean).join(' · ');
      const rangoTxt = (from || to)
        ? `Rango analizado: ${from || 'inicio'} a ${to || 'hoy'}.`
        : `Ventana activa: ${etiquetaDePreset(preset)}${cortesTxt ? ` (${cortesTxt})` : ''}.`;

      const res = await analizarConPancha(
        {
          equipo: currentMh,
          tecnica: 'Correlación 360° vibraciones y lubricantes',
          descripcion: [
            `Análisis correlacionado 360° del equipo ${currentMh}.`,
            rangoTxt,
            hitosTxt ? `Hitos / cambios realizados en equipo: ${hitosTxt}` : '',
            resumen360,
            seriesResumen ? `Últimas series: ${seriesResumen}` : ''
          ].filter(Boolean).join('\n\n')
        },
        { especialista: 'vibraciones' }
      );

      if (!res || !res.ok || !res.data) {
        lastPancha360Diag = null;
        if (copyBtn) copyBtn.classList.add('hidden');
        if (box) box.innerHTML = `<div class="rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] p-3 text-xs text-[var(--status-warn)] font-semibold">${escapeHtml(getMensajeFalloTotal())}</div>`;
        return;
      }

      const d = res.data;
      lastPancha360Diag = d;
      if (copyBtn) copyBtn.classList.remove('hidden');

      const causas = Array.isArray(d.causasProbables) ? d.causasProbables : [];
      const puntos = Array.isArray(d.puntosVerificar) ? d.puntosVerificar : [];
      if (box) {
        box.innerHTML = `
          <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3.5 space-y-2.5 text-xs text-[var(--mp-text)]">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-2 py-0.5 rounded-md bg-[var(--mp-accent-bg)] border border-[var(--mp-accent-border)] text-[var(--mp-accent)] font-bold">Severidad sugerida: ${escapeHtml(d.severidadSugerida)}</span>
                <span class="text-[11px] text-[var(--mp-text-muted)] font-semibold">${escapeHtml(currentMh)} · Correlación 360°</span>
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" data-co-fb="util" class="px-2 py-1 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] hover:border-[var(--status-ok-border)] text-[11px] font-semibold">👍 Útil</button>
                <button type="button" data-co-fb="ajustar" class="px-2 py-1 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] hover:border-[var(--status-warn-border)] text-[11px] font-semibold">✏️ Ajustar</button>
              </div>
            </div>
            ${causas.length ? `<div><div class="font-bold mb-1">Causas probables</div><ul class="list-disc pl-4 space-y-0.5 text-[var(--mp-text-muted)]">${causas.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul></div>` : ''}
            ${puntos.length ? `<div><div class="font-bold mb-1">Puntos a verificar</div><ul class="list-disc pl-4 space-y-0.5 text-[var(--mp-text-muted)]">${puntos.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></div>` : ''}
            ${d.recomendacion ? `<div class="rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] p-2.5"><span class="font-bold text-[var(--mp-accent)]">Recomendación: </span>${escapeHtml(d.recomendacion)}</div>` : ''}
          </div>
        `;
        box.querySelectorAll('[data-co-fb]').forEach((b) => {
          b.addEventListener('click', () => {
            const voto = b.getAttribute('data-co-fb');
            registrarFeedbackPancha(currentMh, 'correlacion_360', voto);
            notify(voto === 'util' ? 'Gracias, feedback registrado.' : 'Feedback registrado para ajustar criterio.', 'info');
          });
        });
      }
    } catch (e) {
      if (box) box.innerHTML = `<div class="rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] p-3 text-xs text-[var(--status-warn)] font-semibold">${escapeHtml(getMensajeFalloTotal())}</div>`;
    } finally {
      runBtn.disabled = false;
      runBtn.innerHTML = orig;
    }
  });

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      if (!lastPancha360Diag || !currentMh) return;
      const text = generarBorradorSapOm(currentMh, lastPancha360Diag);
      try {
        await navigator.clipboard.writeText(text);
        notify('Borrador de aviso SAP / informe OM copiado al portapapeles.', 'success');
      } catch (e) {
        notify('No se pudo copiar al portapapeles.', 'warning');
      }
    });
  }
}

if (window.MonconAuth && window.MonconAuth.user) {
  initModule();
  bindPancha360();
} else {
  document.addEventListener('moncon-auth-ready', () => {
    initModule();
    bindPancha360();
  }, { once: true });
}
