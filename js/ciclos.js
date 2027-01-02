// ============================================================================
// CONTROL DE CICLOS MONCON — MÓDULO SINCRONIZADO EN TIEMPO REAL
// ----------------------------------------------------------------------------
// Fuente centralizada de ciclos por equipo MH y cumplimiento por Área Real:
//   - Lee y actualiza en tiempo real:
//       * activos_criticos/{MH}           (fuente maestra de áreas reales)
//       * moncon_ciclos_records_v3        (historial semanal de mediciones)
//       * moncon_ciclos_config_v3/{MH}    (seguimientos, standby y último ciclo)
//       * historial_informes              (cruce en vivo con Informes OM)
//       * moncon_sensores_dynamox_v1      (cruce en vivo con Sensores Dynamox)
//       * moncon_control_sap_v1           (cruce informativo con órdenes SAP)
//   - Preserva siempre claves internas de moncon_ciclos_config_v3 (ej. _ruf_rul)
//     y metadatos de Hallazgos (findingId, findingSince, findingCount).
//   - Publica presencia de edición multiusuario vía MonconUI.marcarEdicion().
// ============================================================================

import { leerMhDeUrl } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarIrA } from './enlaces-equipo.js?v=2027-01-01v2';
import { db, ref, onValue, set, update, get, query, orderByChild, startAt, limitToLast } from './firebase-config.js';
import { leerConCache, consultaClavesMh, TTL_LECTURA, escuchar, suscribirVentanaDelta, suscribirResumenEquipos } from './rtdb-lectura.js?v=2026-12-30v2';
import {
  CONFIG_PLANTA,
  normalizarAreaPlanta,
  resolverAreaRealEquipo,
  obtenerReglasArea,
  obtenerCatalogoAreas
} from './config-planta.js?v=2026-12-30v2';
import {
  construirIndiceCiclosPorEquipo,
  renderizarInsigniaCiclo,
  sincronizarEventoCicloPorArea,
  PATH_ACTIVOS_CRITICOS,
  PATH_CICLOS_RECORDS,
  PATH_CICLOS_CONFIG,
  esMotivoDetencion
} from './ciclos-sync.js?v=2027-01-01v2';
import {
  VENTANA_CICLOS,
  fechaDesdeVentanaCiclos,
  limpiarActivosCiclos,
  limpiarConfigCiclos,
  normalizarRegistrosCiclos,
  construirRegistrosDerivadosEnVivo,
  combinarRegistrosCiclos,
  resumirKpisCiclos,
  aplicarVentanaRegistrosV2,
  ultimosPorClave,
  ultimosDatosDesdeResumen
} from './ciclos-indice.js?v=2027-01-01v2';
import { calcularSemanaPms } from './semana-pms.js?v=2026-12-26a';
import { cruzarCiclosSap } from './cruce-ciclos-sap.js?v=2027-01-01v3';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2027-01-01v1';
import { fechaCL, fechaRef, nombreArchivoPdf } from './formato-cl.js?v=2026-12-28c';
import { textoCiclosWa } from './reportes-wa.js?v=2027-01-01v3';
import { pintarFilasPorTandas } from './filas-por-tandas.js?v=2026-12-22a';
import { ensureXLSX, chartDisponible } from './vendor-loader.js?v=2026-12-30v1';
import {
  parsearExcelEnWorker,
  verificarArchivoDuplicado,
  avisarFaseImport,
  llaveCiclos,
  normalizarFechaIso,
  prepararVistaPreviaIncremental,
  ejecutarImportacionIncremental,
  construirResumenEquipoPatch,
  textoResumenImportacion
} from './import-incremental.js?v=2026-12-30v2';
import { confirmarVistaPreviaIncremental } from './import-ui.js?v=2026-12-30v2';
import { guardarRegistrosCache, leerRegistrosCache, getUltimaActualizacion, leerInstantanea, guardarInstantanea } from './cache-local.js?v=2026-12-22j';
import { construirTrackerCiclos, trackerHtml } from './ciclos-tracker.js?v=2026-12-20a';
import { construirPatchRegistrosCiclos, huellasDesdeSnapshot } from './ciclos-guardado.js?v=2026-12-28c';
import { filasCiclosDesdeLibro } from './ciclos-import-core.js?v=2026-12-30v1';
import { crearControladorSeguimientosCiclos } from './ciclos-seguimientos.js?v=2027-01-01v1';
import { listaSeguimientos, frecuenciaCicloPorEquipo, rutaSeguimientos } from './seguimientos-core.js?v=2027-01-01av1';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODE_RECORDS = PATH_CICLOS_RECORDS;
const NODE_RECORDS_V2 = COL.ciclosRegistrosV2 || 'ciclos_registros_v2';
const NODE_HUELLAS_V2 = COL.ciclosHuellasV2 || 'ciclos_huellas_v2';
// #14: huella conocida por llave en ciclos_registros_v2 (lo último leído o escrito),
// para que saveRecords() escriba solo filas nuevas o cambiadas.
let huellasRegistrosV2 = new Map();
const NODE_CONFIG = PATH_CICLOS_CONFIG;
const NODE_ACTIVOS = PATH_ACTIVOS_CRITICOS;
const NODE_HISTORIAL_OM = COL.historialInformes || 'historial_informes';
const NODE_DYNAMOX = COL.sensoresDynamox || 'moncon_sensores_dynamox_v1';
const NODE_CONTROL_SAP = COL.controlSap || 'moncon_control_sap_v1';
const NODE_CONTROL_SAP_V2 = COL.sapOrdenesV2 || 'sap_ordenes_v2';

const MH_REGEX = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.reglaMh && CONFIG_PLANTA.firebase.reglaMh.expresion) || /^MH\d{3,6}[A-Z]?$/;
const DEFAULT_CYCLE_FALLBACK = Number(CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.cicloEstandarDias) || 28;
const CYCLE_MIN = Number(CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.rangoCicloDias && CONFIG_PLANTA.operativo.rangoCicloDias.min) || 1;
const CYCLE_MAX = Number(CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.rangoCicloDias && CONFIG_PLANTA.operativo.rangoCicloDias.max) || 365;

// ============================================================================
// UTILIDADES DE NOTIFICACIÓN, FECHA, SEMANA PMS Y VALIDACIÓN MH
// ============================================================================

function notifyUser(message, explicitType = '') {
  const text = String(message == null ? '' : message);
  const type = explicitType || (/error|no se pudo|solo se|debe|ingresa|pega |formato|por favor|solo lectura/i.test(text) ? 'error' : 'success');
  if (window.MonconUI && typeof window.MonconUI.toast === 'function') {
    window.MonconUI.toast(text, { type });
  } else {
    console.log(`[${type}] ${text}`);
  }
}

function canEdit() {
  const role = String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
  return role === 'administrador' || role === 'analista';
}

function formatDateLocal(dt) {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function todayISO() {
  return formatDateLocal(new Date());
}

function formatDateDisplay(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return dateStr || '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(-2)}`;
}

// Semana PMS unificada (America/Santiago, regla ISO-8601/SAP incluyendo semana 53)
function pmsWeekInfo(date = new Date()) {
  const info = calcularSemanaPms(date);
  return { week: info.week, year: info.year };
}

function currentPmsWeek(date = new Date()) {
  return pmsWeekInfo(date).week;
}

function pmsCodeForDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '';
  const dt = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(dt.getTime())) return '';
  const info = pmsWeekInfo(dt);
  const pref = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.pms) || 'PMS';
  return `${pref}${info.week}-${info.year}`;
}

function updatePmsBadge() {
  const badge = document.getElementById('pmsBadge');
  const refInput = document.getElementById('refDateInput');
  const refStr = (refInput && refInput.value) || todayISO();
  const refDate = new Date(refStr + 'T00:00:00');
  const info = pmsWeekInfo(refDate);
  const pref = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.pms) || 'PMS';
  if (badge) badge.textContent = `Consolidado ${pref}${info.week}-${info.year}`;

  // Poblar selector de Proyección PMS (por defecto próxima semana = +7 días, ej. PMS51-2026)
  const nextDate = new Date(refDate.getTime() + 7 * 86400000);
  const nextInfo = pmsWeekInfo(nextDate);
  const tabLbl = document.getElementById('tabProyeccionLabel');
  if (tabLbl) tabLbl.textContent = `${pref}${nextInfo.week}`;

  const sel = document.getElementById('proyeccionWeekSelect');
  if (sel) {
    const prev = sel.value;
    const opts = [];
    for (let offset = 0; offset <= 4; offset++) {
      const dt = new Date(refDate.getTime() + offset * 7 * 86400000);
      const wi = pmsWeekInfo(dt);
      const code = `${pref}${wi.week}-${wi.year}`;
      const tag = offset === 0 ? ' (Actual)' : offset === 1 ? ' (Próxima)' : '';
      opts.push(`<option value="${code}">${code}${tag}</option>`);
    }
    sel.innerHTML = opts.join('');
    if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
      sel.value = prev;
    } else {
      sel.value = `${pref}${nextInfo.week}-${nextInfo.year}`;
    }
  }
}

function isValidMhCode(code) {
  return MH_REGEX.test(String(code || '').trim().toUpperCase());
}

function isMhRecord(r) {
  return !!r && isValidMhCode(r.e);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsArg(value) {
  return escapeHtml(JSON.stringify(String(value == null ? '' : value)));
}

function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// ============================================================================
// DATOS DE EJEMPLO SOLO PARA EMULADOR LOCAL (?demo=1)
// ============================================================================
function isDemoModeAllowed() {
  try {
    const host = String(location.hostname || '').toLowerCase();
    const isLocal = host === '127.0.0.1' || host === 'localhost';
    return isLocal && new URLSearchParams(location.search).get('demo') === '1';
  } catch (e) {
    return false;
  }
}

const SEED_RECORDS = [{ s: "51", fp: "2026-12-14", a: "AR52", e: "MH9001", om: "90000001", ac: "DEMO VIBRACION Y TERMOGRAFIA 28D", t: "D", tp: "Programada", r: 1, fe: "2026-12-14", m: "", c: 0 }, { s: "51", fp: "2026-12-14", a: "AR53", e: "MH9002", om: "90000002", ac: "DEMO VIBRACION Y TERMOGRAFIA 28D", t: "D", tp: "Programada", r: 0, fe: "", m: "Equipo detenido (demo)", c: 0 }, { s: "50", fp: "2026-12-07", a: "AR61", e: "MH9003", om: "90000003", ac: "DEMO VIBRACION Y TERMOGRAFIA 28D", t: "D", tp: "Programada", r: 1, fe: "2026-12-07", m: "", c: 1 }];

// ============================================================================
// ESTADO EN MEMORIA Y CRUCE EN VIVO CON TERRENO (OM, DYNAMOX, SAP)
// ============================================================================

let records = [];
let eqConfig = {};
let activosCriticosMap = {};
let historialInformesMap = {};
// Último dato por equipo (aceite, vibración, ciclo) desde equipos_resumen_v1: Stand By por antigüedad.
let ultimosDatosPorMh = {};
// D3: seguimientos ACTIVOS del módulo Seguimientos por MH ({ dias, n, titulo }); solo lectura.
let seguimientosModuloPorMh = {};
let dynamoxSensorsMap = {};
let controlSapMap = {};

let editingEquipo = null;
let currentTab = 'consolidado';
let seguimientosCtrl = null;
let firebaseSyncStarted = false;
let urlParamsApplied = false;
let chartTrendInst = null;
let chartParetoInst = null;
let chartAgingInst = null;

function getMhRecords() {
  return records.filter(isMhRecord);
}

function normalizeRecordsAreas(list) {
  // Regla compartida con el portal y Pancha (js/ciclos-indice.js)
  return normalizarRegistrosCiclos(list, activosCriticosMap);
}

/**
 * Construye registros virtuales derivados en tiempo real desde:
 *   1. historial_informes (Informes OM emitidos en terreno)
 *   2. moncon_sensores_dynamox_v1 (Última descarga de sensores Dynamox activos)
 *   3. moncon_control_sap_v1 (Órdenes SAP en estado NOTI / CTEC para MH)
 * De esta forma el consolidado y los porcentajes por Área Real en ciclos.html
 * reflejan al instante toda actividad en terreno sin sobrescribir el historial base.
 */
function buildLiveFieldDerivedRecords() {
  // Cálculo compartido con el portal y Pancha (js/ciclos-indice.js)
  return construirRegistrosDerivadosEnVivo({
    historialInformes: historialInformesMap,
    dynamoxSensores: dynamoxSensorsMap,
    controlSap: controlSapMap,
    activos: activosCriticosMap
  });
}

/**
 * Combina el historial persistido de ciclos con los eventos derivados en vivo
 * sin duplicar filas que ya hayan sido sincronizadas en moncon_ciclos_records_v3.
 */
function getCombinedRecordsForIndex() {
  const base = getMhRecords();
  const { derived, extraEquipments } = buildLiveFieldDerivedRecords();
  return { combinedRecords: combinarRegistrosCiclos(base, derived), extraEquipments };
}

function getLatestLiveSourceForMh(mh, item) {
  if (item && item.ultimoCiclo && item.ultimoCiclo.fuente) {
    return item.ultimoCiclo;
  }
  // Respaldo si vino en vivo desde historial_informes, Dynamox o Control SAP
  const reports = Object.values(historialInformesMap || {})
    .filter((r) => r && String(r.mh || '').trim().toUpperCase() === mh && r.fechaInspeccion)
    .sort((a, b) => String(b.fechaInspeccion || '').localeCompare(String(a.fechaInspeccion || '')));
  if (reports.length && (!item.effectiveLastDate || reports[0].fechaInspeccion >= item.effectiveLastDate)) {
    return {
      fuente: 'informes-om',
      om: reports[0].numeroOrden || '',
      fecha: reports[0].fechaInspeccion
    };
  }
  return null;
}

// ============================================================================
// INICIALIZACIÓN UI Y SUSCRIPCIÓN FIREBASE (DESPUÉS DE moncon-auth-ready)
// ============================================================================

function updateHeaderIdentity() {
  const identidad = CONFIG_PLANTA.identidad || {};
  const plantaBadge = document.getElementById('plantaBadge');
  if (plantaBadge && identidad.planta) {
    plantaBadge.textContent = identidad.planta;
  }
}

function applyInitialUrlFilters() {
  if (urlParamsApplied) return;
  try {
    const params = new URLSearchParams(location.search);
    const areaParam = params.get('area');
    const mhParam = leerMhDeUrl(location.search);
    const statusParam = params.get('estado') || params.get('status');

    if (areaParam) {
      const normArea = normalizarAreaPlanta(areaParam);
      const areaSel = document.getElementById('areaFilter');
      if (areaSel && normArea) {
        ensureSelectAreaOption(areaSel, normArea);
        areaSel.value = normArea;
      }
    }
    if (mhParam) {
      const searchEl = document.getElementById('searchInput');
      if (searchEl) searchEl.value = mhParam;
      // Menú «Ir a…» del equipo pedido por la URL, junto a la búsqueda.
      montarIrA(searchEl ? (searchEl.closest('.grid') || searchEl.parentElement) : null, mhParam, { id: 'ciclosIrA', donde: 'antes', actual: 'ciclos', clase: 'no-print mb-3' });
    }
    if (statusParam) {
      const statusSel = document.getElementById('statusFilter');
      if (statusSel && Array.from(statusSel.options).some((o) => o.value === statusParam)) {
        statusSel.value = statusParam;
      }
    }
    if (params.get('vista') === 'seguimientos') {
      switchTab('seguimientos');
    }
    urlParamsApplied = true;
  } catch (e) {
    urlParamsApplied = true;
  }
}

function bindUiListeners() {
  updateHeaderIdentity();

  const refInput = document.getElementById('refDateInput');
  if (refInput) {
    refInput.value = todayISO();
    updatePmsBadge();
    refInput.addEventListener('change', () => {
      updatePmsBadge();
      renderAll();
    });
  }

  document.getElementById('searchInput')?.addEventListener('input', debounce(renderAll, 200));
  document.getElementById('areaFilter')?.addEventListener('change', renderAll);
  document.getElementById('statusFilter')?.addEventListener('change', renderAll);
  document.getElementById('criticoFilter')?.addEventListener('change', renderAll);
  document.getElementById('sortFilter')?.addEventListener('change', renderAll);
  document.getElementById('semanaFilter')?.addEventListener('change', renderHistorial);
  document.getElementById('realizadoFilter')?.addEventListener('change', renderHistorial);
  document.getElementById('proyeccionWeekSelect')?.addEventListener('change', () => renderProyeccionPms());
  document.getElementById('proyeccionIncludeOverdue')?.addEventListener('change', () => renderProyeccionPms());
  document.getElementById('proyeccionMaxInput')?.addEventListener('input', debounce(() => renderProyeccionPms(), 160));
  document.getElementById('excelFileInput')?.addEventListener('change', handleExcelUpload);

  const nmEq = document.getElementById('nmEquipo');
  if (nmEq) {
    nmEq.addEventListener('input', () => {
      const val = nmEq.value.trim().toUpperCase();
      if (!isValidMhCode(val)) return;
      const areaReal = resolverAreaRealEquipo(val, '', activosCriticosMap);
      const areaSel = document.getElementById('nmArea');
      if (areaSel && areaReal) {
        ensureSelectAreaOption(areaSel, areaReal);
        areaSel.value = areaReal;
      }
      const actInp = document.getElementById('nmActividad');
      const reglas = obtenerReglasArea(areaReal);
      if (actInp && reglas && reglas.actividadCicloDefault) {
        actInp.value = reglas.actividadCicloDefault;
      }
    });
  }

  // Cerrar modales con tecla Escape o clic en el fondo oscuro
  ['editModal', 'newMedModal', 'batchModal', 'waModal', 'eqDetailModal'].forEach((id) => {
    const modal = document.getElementById(id);
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal(id);
      });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['editModal', 'newMedModal', 'batchModal', 'waModal', 'eqDetailModal'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) closeModal(id);
      });
    }
  });
}

function setSyncBadgeState(state, detail = '') {
  const el = document.getElementById('syncStatusBadge');
  if (!el) return;
  if (state === 'ok') {
    el.innerHTML = `<i class="fa-solid fa-circle-check text-emerald-600"></i><span>${escapeHtml(detail || 'Sincronizado en tiempo real con Firebase RTDB')}</span>`;
  } else if (state === 'error') {
    el.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-rose-600"></i><span>${escapeHtml(detail || 'Error de conexión con Firebase')}</span>`;
  } else {
    el.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-sky-600"></i><span>Conectando con Firebase…</span>';
  }
}

const ciclosLoadedSources = {
  activos: false,
  records: false,
  config: false,
  historial: false,
  dynamox: false
};
let ciclosLoadFallbackDone = false;

function areCiclosKpisReady() {
  return (
    ciclosLoadedSources.activos &&
    ciclosLoadedSources.records &&
    ciclosLoadedSources.config &&
    ciclosLoadedSources.historial &&
    ciclosLoadedSources.dynamox
  ) || ciclosLoadFallbackDone;
}

let renderAllFrame = 0;
function scheduleRenderAll() {
  if (renderAllFrame) return;
  renderAllFrame = requestAnimationFrame(() => {
    renderAllFrame = 0;
    renderAll();
  });
}

function initFirebaseSync() {
  if (firebaseSyncStarted) return;
  firebaseSyncStarted = true;
  setSyncBadgeState('loading');
  seguimientosCtrl = crearControladorSeguimientosCiclos({
    radarEl: document.getElementById('ciclosSeguimientosRadar'),
    viewEl: document.getElementById('viewSeguimientos'),
    tabBadgeEl: document.getElementById('segTabBadge'),
    headerBadgeEl: document.getElementById('hdrSegBadge'),
    cicloBase: DEFAULT_CYCLE_FALLBACK,
    onAbrirVentana: (f) => abrirVentanaSeguimientos(f),
    onMedidoHoy: (eq) => markMeasuredToday(eq),
    onEditarCiclo: (eq) => openEditModal(eq),
    onVolverA28D: (eq) => quickUpdateCycle(eq, DEFAULT_CYCLE_FALLBACK),
    onAbrirDetalle: (eq) => openEqDetail(eq),
    // Emergente / medición puntual por puntos: historial + seguimiento opcional, no cierra ciclo
    onRegistrarEmergente: () => import('./emergente-registro.js?v=2027-01-01v3').then((m) => m.abrirRegistroEmergente({
      activosMap: activosCriticosMap,
      sensoresMap: dynamoxSensorsMap,
      opcionesMh: Object.keys(activosCriticosMap || {}).sort()
    })).catch((err) => notifyUser('No se pudo abrir el registro de emergente: ' + err.message, 'error')),
    getFechaCorte: () => (document.getElementById('refDateInput') && document.getElementById('refDateInput').value) || todayISO()
  });
  renderAll();

  setTimeout(() => {
    if (!areCiclosKpisReady()) {
      ciclosLoadFallbackDone = true;
      scheduleRenderAll();
    }
  }, 3500);

  // #12: activos_criticos es catálogo casi fijo. Copia local compartida con vigencia
  // de 6 h en vez de bajar el nodo completo en cada visita.
  leerConCache({
    clave: 'rtdb_activos_criticos',
    consulta: ref(db, NODE_ACTIVOS),
    ttlMs: TTL_LECTURA.activosCriticos,
    alRecibir: (valActivos) => {
    ciclosLoadedSources.activos = true;
    activosCriticosMap = limpiarActivosCiclos(valActivos || {});
    if (records.length) {
      records = normalizeRecordsAreas(records);
    }
    populateFilterDropdowns();
    applyInitialUrlFilters();
    scheduleRenderAll();
    },
    alError: (error) => {
    ciclosLoadedSources.activos = true;
    console.warn('Error leyendo activos_criticos en ciclos:', error);
    scheduleRenderAll();
    }
  });

  // #11: la copia local (registros y KPI) ya se leyó al cargar el módulo
  // (hidratarCiclosDesdeCopiaLocal), sin esperar moncon-auth-ready.
  const desdeVentanaIso = fechaDesdeVentanaCiclos();

  const qCiclosVentana = query(
    ref(db, NODE_RECORDS_V2),
    orderByChild('fechaIso'),
    startAt(desdeVentanaIso),
    limitToLast(VENTANA_CICLOS.limiteRegistros)
  );
  // Copia local + sólo registros cambiados (actualizadoEn); ventana completa cada 6 h.
  suscribirVentanaDelta({
    clave: 'rtdb_ciclos_ventana_v3',
    ruta: NODE_RECORDS_V2,
    consultaCompleta: qCiclosVentana,
    ventana: (m) => aplicarVentanaRegistrosV2(m),
    ttlCompletoMs: TTL_LECTURA.ciclosVentanaCompleta,
    alRecibir: async (dataV2) => {
    ciclosLoadedSources.records = true;
    if (dataV2 && Object.keys(dataV2).length > 0) {
      huellasRegistrosV2 = huellasDesdeSnapshot(dataV2);
      const list = Object.values(dataV2);
      records = normalizeRecordsAreas(list);
      guardarRegistrosCache('ciclos', dataV2).catch(() => {});
    } else {
      const legacySnap = await get(ref(db, NODE_RECORDS)).catch(() => null);
      const legacyData = legacySnap && legacySnap.val();
      if (legacyData) {
        const list = Array.isArray(legacyData) ? legacyData : Object.values(legacyData);
        records = normalizeRecordsAreas(list);
      } else if (isDemoModeAllowed()) {
        records = normalizeRecordsAreas(SEED_RECORDS);
      } else {
        records = [];
      }
    }
    setSyncBadgeState('ok');
    populateFilterDropdowns();
    applyInitialUrlFilters();
    scheduleRenderAll();
    },
    alError: (error) => {
    ciclosLoadedSources.records = true;
    console.error('Error sincronizando ciclos:', error);
    setSyncBadgeState('error', 'Error sincronizando ciclos');
    notifyUser('No se pudo leer el historial de ciclos desde Firebase: ' + error.message, 'error');
    scheduleRenderAll();
    }
  });

  // Último dato por equipo (copia local + solo cambios) para el Stand By por antigüedad.
  suscribirResumenEquipos((val) => {
    ultimosDatosPorMh = ultimosDatosDesdeResumen(val);
    scheduleRenderAll();
  });

  // #12: solo claves MH (orderByKey MH…MH\uf8ff); _ruf_rul y otras internas no se bajan.
  const qConfigMh = consultaClavesMh(NODE_CONFIG);
  escuchar(() => onValue(qConfigMh, (snapshot) => {
    ciclosLoadedSources.config = true;
    const raw = snapshot.val() || {};
    // Solo configuración de equipos MH; las claves internas (p. ej. _ruf_rul) jamás se tocan.
    eqConfig = limpiarConfigCiclos(raw);
    populateFilterDropdowns();
    scheduleRenderAll();
  }, (error) => {
    ciclosLoadedSources.config = true;
    console.error('Error sincronizando configuración de ciclos:', error);
    scheduleRenderAll();
  }));

  // D3: el módulo Seguimientos acorta el ciclo mostrado (lectura en vivo del nodo
  // liviano moncon_fichas_equipo_v1/seguimientos; Ciclos no escribe en él).
  escuchar(() => onValue(ref(db, rutaSeguimientos(CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones)), (snapshot) => {
    seguimientosModuloPorMh = frecuenciaCicloPorEquipo(listaSeguimientos(snapshot.val() || {}));
    scheduleRenderAll();
  }, (error) => {
    console.warn('No se pudo leer el módulo Seguimientos:', error);
  }));

  // Escucha en vivo acotada de Informes OM para reflejar mediciones de terreno sin bajar el historial completo.
  // La ventana va por fechaInspeccion (indexado): por clave dejaba fuera a los MH de número bajo (MH2712).
  escuchar(() => onValue(query(ref(db, NODE_HISTORIAL_OM), orderByChild(VENTANA_CICLOS.campoOrdenHistorialOm), limitToLast(VENTANA_CICLOS.limiteHistorialOm)), (snapshot) => {
    ciclosLoadedSources.historial = true;
    historialInformesMap = snapshot.val() || {};
    scheduleRenderAll();
  }, (error) => {
    ciclosLoadedSources.historial = true;
    console.warn('Lectura opcional de historial_informes no disponible:', error);
    scheduleRenderAll();
  }));

  // #12: Ciclos solo cruza fechas de descarga; no necesita tiempo real del inventario.
  // Una lectura con copia local de 15 min (antes: onValue al nodo completo).
  leerConCache({
    clave: 'rtdb_sensores_dynamox',
    consulta: ref(db, NODE_DYNAMOX),
    ttlMs: TTL_LECTURA.sensoresDynamox,
    alRecibir: (valDynamox) => {
      ciclosLoadedSources.dynamox = true;
      dynamoxSensorsMap = valDynamox || {};
      populateFilterDropdowns();
      scheduleRenderAll();
    },
    alError: (error) => {
      ciclosLoadedSources.dynamox = true;
      console.warn('Lectura opcional de sensores Dynamox no disponible:', error);
      scheduleRenderAll();
    }
  });

  // Escucha en vivo acotada de Control SAP (v2 incremental con respaldo a nodo legado)
  suscribirVentanaDelta({
    clave: 'rtdb_sap_ventana_v3',
    ruta: NODE_CONTROL_SAP_V2,
    consultaCompleta: query(ref(db, NODE_CONTROL_SAP_V2), limitToLast(VENTANA_CICLOS.limiteSap)),
    ventana: (m) => ultimosPorClave(m, VENTANA_CICLOS.limiteSap),
    ttlCompletoMs: TTL_LECTURA.sapVentanaCompleta,
    alRecibir: async (valRed) => {
      let val = valRed;
      if (!val || Object.keys(val).length === 0) {
        const legacy = await get(ref(db, NODE_CONTROL_SAP)).catch(() => null);
        val = (legacy && legacy.val()) || {};
      }
      controlSapMap = val;
      scheduleRenderAll();
    },
    alError: (error) => {
      console.warn('Lectura opcional de control SAP no disponible:', error);
    }
  });
}

// ============================================================================
// PERSISTENCIA NO DESTRUCTIVA EN FIREBASE RTDB
// ============================================================================

function saveRecords() {
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return Promise.resolve();
  }
  records = normalizeRecordsAreas(records);
  // #14: antes set() reescribía el arreglo completo en el nodo legado. Ahora un
  // update() multiruta sobre ciclos_registros_v2 (+ ciclos_huellas_v2) con solo
  // las filas nuevas o con huella distinta (llaveCiclos / calcularHuellaRegistro).
  // No borra filas existentes.
  return construirPatchRegistrosCiclos(records, huellasRegistrosV2, {
    nodoRegistros: NODE_RECORDS_V2,
    nodoHuellas: NODE_HUELLAS_V2
  })
    .then(({ patch, huellas }) => {
      if (!Object.keys(patch).length) return;
      return update(ref(db), patch).then(() => { huellasRegistrosV2 = huellas; });
    })
    .catch((err) => notifyUser('Error guardando registros de ciclos: ' + err.message, 'error'));
}

function saveSingleEquipmentConfig(equipo, nextEqObj) {
  const mh = String(equipo || '').trim().toUpperCase();
  if (!isValidMhCode(mh)) return Promise.resolve();
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return Promise.resolve();
  }
  eqConfig[mh] = nextEqObj;
  // Escritura puntual en moncon_ciclos_config_v3/{MH}: preserva _ruf_rul y los demás equipos.
  return set(ref(db, `${NODE_CONFIG}/${mh}`), nextEqObj)
    .catch((err) => notifyUser('Error guardando configuración del equipo: ' + err.message, 'error'));
}

function saveConfigPatch(patchByMh) {
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return Promise.resolve();
  }
  const cleanPatch = {};
  Object.entries(patchByMh || {}).forEach(([eq, val]) => {
    const mh = String(eq || '').trim().toUpperCase();
    if (!isValidMhCode(mh)) return;
    if (val === null) {
      delete eqConfig[mh];
      cleanPatch[mh] = null;
    } else if (val && typeof val === 'object') {
      eqConfig[mh] = val;
      cleanPatch[mh] = val;
    }
  });
  if (Object.keys(cleanPatch).length === 0) return Promise.resolve();
  return update(ref(db, NODE_CONFIG), cleanPatch)
    .catch((err) => notifyUser('Error guardando configuración de ciclos: ' + err.message, 'error'));
}

async function resetToBaseHistory() {
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return;
  }
  const ok = await window.MonconUI.confirm({
    title: 'Restaurar historial base',
    message: 'Se restaurará el historial base en la nube (nodo v3) y se limpiarán las configuraciones personalizadas de equipos MH (conservando _ruf_rul).',
    confirmText: 'Restaurar',
    tone: 'danger',
    icon: 'fa-clock-rotate-left'
  });
  if (!ok) return;

  if (!isDemoModeAllowed()) {
    notifyUser('Los datos de producción se cargan desde Firebase o importando la planilla Excel. El seed de ejemplo solo está habilitado en modo emulador (?demo=1).', 'error');
    return;
  }

  window.MonconAudit?.log('ciclos', 'restaurar', NODE_CONFIG, 'Historial demo restaurado en emulador local');
  records = normalizeRecordsAreas(SEED_RECORDS);

  // Elimina solo las claves MH; conserva intactas claves internas como _ruf_rul.
  const deletions = {};
  Object.keys(eqConfig).forEach((eq) => {
    if (isValidMhCode(eq)) deletions[eq] = null;
  });
  eqConfig = {};
  await saveRecords();
  await saveConfigPatch(deletions);
  notifyUser('Historial base restaurado correctamente.');
}

function isStoppageReason(text) {
  return esMotivoDetencion(text);
}

// ============================================================================
// CÁLCULO CONSOLIDADO Y RENDERIZADO DE INTERFAZ
// ============================================================================

function getConsolidatedState() {
  const refInput = document.getElementById('refDateInput');
  const refStr = (refInput && refInput.value) || todayISO();
  const { combinedRecords, extraEquipments } = getCombinedRecordsForIndex();
  return construirIndiceCiclosPorEquipo({
    recordsRaw: combinedRecords,
    configRaw: eqConfig,
    activosRaw: activosCriticosMap,
    extraEquipments,
    refDateStr: refStr,
    ultimosDatosPorMh,
    dynamoxSensoresRaw: dynamoxSensorsMap,
    seguimientosModulo: seguimientosModuloPorMh
  });
}

function getConsolidatedEquipments() {
  return getConsolidatedState().list;
}

function filterByAreaCard(areaCode) {
  const areaSel = document.getElementById('areaFilter');
  if (!areaSel) return;
  if (areaSel.value === areaCode) {
    areaSel.value = 'ALL';
  } else {
    ensureSelectAreaOption(areaSel, areaCode);
    areaSel.value = areaCode;
  }
  switchTab('consolidado');
  renderAll();
}

function renderAreaComplianceCards(areasResumen, allEquipments) {
  const grid = document.getElementById('areaComplianceGrid');
  const globalPctEl = document.getElementById('globalCyclePctBadge');
  const globalBrkEl = document.getElementById('globalCycleBreakdownBadge');
  const selectedArea = (document.getElementById('areaFilter') && document.getElementById('areaFilter').value) || 'ALL';

  const totalGlobal = allEquipments.length;
  const medidosGlobal = allEquipments.filter((x) => x.estadoCicloActual === 'MEDIDO_EN_CICLO').length;
  const pendientesGlobal = allEquipments.filter((x) => x.estadoCicloActual === 'PENDIENTE_EN_CICLO').length;
  const noMedidosGlobal = allEquipments.filter((x) => x.estadoCicloActual === 'NO_MEDIDO').length;
  const pctGlobal = totalGlobal > 0 ? Math.round((medidosGlobal / totalGlobal) * 100) : 0;

  if (globalPctEl) {
    globalPctEl.textContent = `${pctGlobal}% cumplimiento global (${medidosGlobal}/${totalGlobal})`;
  }
  if (globalBrkEl) {
    globalBrkEl.textContent = `✓ ${medidosGlobal} medidos · ⏳ ${pendientesGlobal} pendientes · ⊘ ${noMedidosGlobal} no medidos`;
  }
  if (!grid) return;

  if (!areasResumen.length) {
    grid.innerHTML = '<div class="col-span-full text-xs text-slate-400 py-4">Sin áreas con activos MH registrados.</div>';
    return;
  }

  grid.innerHTML = areasResumen.map((ar) => {
    const isSelected = selectedArea === ar.area;
    const pctMed = ar.total > 0 ? Math.round((ar.medidos / ar.total) * 100) : 0;
    const pctNoMed = ar.total > 0 ? Math.round((ar.noMedidos / ar.total) * 100) : 0;
    const pctPend = Math.max(0, 100 - pctMed - pctNoMed);
    const toneClass = pctMed >= 80
      ? 'text-emerald-700'
      : (pctMed >= 40 ? 'text-amber-700' : 'text-rose-700');
    const borderClass = isSelected
      ? 'border-blue-500 ring-2 ring-blue-500/30 bg-blue-50/40'
      : 'border-slate-200 hover:border-blue-400 bg-white/80';
    const tecnicasTxt = (ar.reglas && Array.isArray(ar.reglas.tecnicasAplicables))
      ? ar.reglas.tecnicasAplicables.slice(0, 3).join(' · ')
      : 'Monitoreo estándar';

    return `
      <button type="button" onclick="filterByAreaCard(${jsArg(ar.area)})" class="area-card text-left rounded-xl border ${borderClass} p-3 transition space-y-2 shadow-xs">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-slate-900 flex flex-wrap items-center gap-1.5">
              <span>${escapeHtml(ar.area)}</span>
              ${ar.enActivosCriticos > 0 ? `<span class="px-1.5 py-0.5 rounded-sm text-[9px] font-bold bg-[var(--mp-accent-bg)] text-[var(--mp-text)] border border-[var(--mp-border)]" title="${ar.enActivosCriticos} equipo(s) en el catálogo de activos críticos">${ar.enActivosCriticos} activos críticos</span>` : ''}
            </div>
            <p class="text-[10px] text-slate-500 truncate mt-0.5" title="${escapeHtml(ar.proceso)}">${escapeHtml(ar.proceso)}</p>
          </div>
          <span class="mp-tabular text-base font-extrabold mono ${toneClass}">${ar.pctCumplimiento}%</span>
        </div>

        <div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden flex" title="Medidos: ${ar.medidos} · No Medidos: ${ar.noMedidos} · Pendientes: ${ar.pendientes}">
          <div class="h-full bg-emerald-500 transition-all" style="width:${pctMed}%"></div>
          <div class="h-full bg-slate-400 transition-all" style="width:${pctNoMed}%"></div>
          <div class="h-full bg-amber-500 transition-all" style="width:${pctPend}%"></div>
        </div>

        <div class="flex items-center justify-between text-[10px] font-bold mp-tabular">
          <span class="text-emerald-700" title="Medidos en ciclo actual">✓ ${ar.medidos}</span>
          <span class="text-amber-700" title="Pendientes en ciclo actual">⏳ ${ar.pendientes}</span>
          <span class="text-slate-500" title="No medidos (con motivo explícito o Stand By)">⊘ ${ar.noMedidos}</span>
          <span class="text-slate-400">Total ${ar.total}</span>
        </div>

        <div class="pt-1.5 border-t border-slate-200/70 flex items-center justify-between gap-1 text-[10px] text-slate-500">
          <span class="truncate" title="Reglas del área: ${escapeHtml(tecnicasTxt)}">${escapeHtml(tecnicasTxt)}</span>
          <span class="mp-tabular font-semibold shrink-0">${ar.reglas ? ar.reglas.cicloObjetivoDias : DEFAULT_CYCLE_FALLBACK}D</span>
        </div>
      </button>
    `;
  }).join('');
}

// #11: últimos KPI calculados, guardados en el dispositivo. Se leen al cargar el
// módulo (no al recibir moncon-auth-ready) para pintar al instante mientras llegan
// las fuentes; en cuanto están todas, se reemplazan por el cálculo en vivo.
const CLAVE_KPIS_CICLOS = 'kpis_ciclos';
let kpisCiclosGuardados = null;
let kpisCiclosUltimoJson = '';

function pintarKpisCiclosGuardados() {
  const k = kpisCiclosGuardados;
  if (!k || !k.valores || areCiclosKpisReady()) return false;
  const v = k.valores;
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  setText('kpiTotal', v.total);
  setText('kpiVencidos', v.vencidos);
  setText('kpiProximos', v.proximos);
  setText('kpiSeguimiento', v.seguimiento);
  setText('kpiAlDia', v.alDia);
  setText('kpiFueraLinea', v.fueraLinea);
  const mins = k.ts > 0 ? Math.max(0, Math.round((Date.now() - k.ts) / 60000)) : 0;
  setText('kpiRecordsSub', `Guardado en este equipo hace ${mins} min · actualizando…`);
  return true;
}

function guardarKpisCiclos(valores) {
  const json = JSON.stringify(valores);
  if (json === kpisCiclosUltimoJson) return;
  kpisCiclosUltimoJson = json;
  guardarInstantanea(CLAVE_KPIS_CICLOS, valores).catch(() => {});
}

function renderAll() {
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  if (!areCiclosKpisReady()) {
    if (pintarKpisCiclosGuardados()) return;
    ['kpiTotal', 'kpiVencidos', 'kpiProximos', 'kpiSeguimiento', 'kpiAlDia', 'kpiFueraLinea', 'kpiBacklogWeeks', 'kpiSegCompliance'].forEach((id) => setText(id, '—'));
    setText('kpiRecordsSub', 'Cargando fuentes de ciclo…');
    return;
  }

  const { list: allEquipments, areasResumen } = getConsolidatedState();
  const mhRecordsCount = getMhRecords().length;

  // Mismos conteos que muestra el portal (js/ciclos-indice.js → resumirKpisCiclos)
  const { total, vencidos, proximos, seguimiento, alDia, fueraLinea } = resumirKpisCiclos(allEquipments);
  if (!ciclosLoadFallbackDone || Object.values(ciclosLoadedSources).every(Boolean)) {
    guardarKpisCiclos({ total, vencidos, proximos, seguimiento, alDia, fueraLinea });
  }

  setText('kpiTotal', total);
  setText('kpiRecordsSub', `${total} en ruta de ciclo · ${mhRecordsCount.toLocaleString('es-CL')} registros MH`);
  setText('kpiVencidos', vencidos);
  setText('kpiProximos', proximos);
  setText('kpiSeguimiento', seguimiento);
  setText('kpiAlDia', alDia);
  setText('kpiFueraLinea', fueraLinea);
  setText('histCountBadge', mhRecordsCount);

  renderAreaComplianceCards(areasResumen, allEquipments);
  renderCiclosAnalytics(allEquipments);
  renderConsolidadoTable(allEquipments);
  if (seguimientosCtrl) seguimientosCtrl.actualizarEquipos(allEquipments, activosCriticosMap);
  if (currentTab === 'historial') renderHistorial();
  if (currentTab === 'proyeccion') renderProyeccionPms(allEquipments);
}

function ciclosUiScale() {
  return document.documentElement.classList.contains('tv-mode') ? 1.5 : 1;
}

function renderCiclosAnalytics(allEquipments) {
  const active = allEquipments.filter((e) => !e.isStandBy);
  const vencidos = active.filter((e) => e.status === 'VENCIDO');
  const cap = 40;
  const weeks = (vencidos.length / cap).toFixed(1);

  const elBacklog = document.getElementById('kpiBacklogWeeks');
  const elBacklogSub = document.getElementById('kpiBacklogSub');
  if (elBacklog) elBacklog.textContent = `${weeks} sem`;
  if (elBacklogSub) elBacklogSub.textContent = `${vencidos.length} vencidos activos ÷ ${cap} eq./sem`;

  const segList = active.filter((e) => e.cycleDays < DEFAULT_CYCLE_FALLBACK || e.findingCount > 0 || Boolean(e.findingId) || Boolean(e.seguimientoModulo));
  const segOk = segList.filter((e) => e.status !== 'VENCIDO').length;
  const elSeg = document.getElementById('kpiSegCompliance');
  const elSegSub = document.getElementById('kpiSegSub');
  if (elSeg) elSeg.textContent = segList.length ? `${Math.round((segOk / segList.length) * 100)}%` : '—';
  if (elSegSub) elSegSub.textContent = segList.length ? `${segOk} de ${segList.length} equipos en seguimiento al día` : 'Sin equipos en seguimiento acortado';

  if (!chartDisponible('ciclos-analitica', () => renderCiclosAnalytics(allEquipments))) return;
  const scale = ciclosUiScale();
  const dpr = Math.max(2, window.devicePixelRatio || 1);

  // 1. Tendencia Semanal (últimas 10 semanas con registros)
  const trendCanvas = document.getElementById('chartCiclosTrend');
  if (trendCanvas) {
    if (chartTrendInst) { chartTrendInst.destroy(); chartTrendInst = null; }
    const byWeek = new Map();
    records.forEach((r) => {
      if (!r || !isMhRecord(r)) return;
      const wk = String(r.s || '').trim();
      if (!wk) return;
      if (!byWeek.has(wk)) byWeek.set(wk, { ok: 0, fail: 0 });
      if (Number(r.r) === 1) byWeek.get(wk).ok += 1;
      else byWeek.get(wk).fail += 1;
    });
    const sortedWeeks = Array.from(byWeek.entries())
      .sort((a, b) => (Number(a[0]) || 0) - (Number(b[0]) || 0))
      .slice(-10);

    chartTrendInst = new window.Chart(trendCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: sortedWeeks.map(([w]) => `S${w}`),
        datasets: [
          { label: 'Realizados', data: sortedWeeks.map(([, v]) => v.ok), backgroundColor: '#10b981', borderRadius: 3 },
          { label: 'No Realiz.', data: sortedWeeks.map(([, v]) => v.fail), backgroundColor: '#e11d48', borderRadius: 3 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: dpr,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 * scale } } } },
        scales: {
          x: { stacked: true, ticks: { font: { size: 10 * scale } } },
          y: { stacked: true, beginAtZero: true, ticks: { font: { size: 10 * scale }, precision: 0 } }
        }
      }
    });
  }

  // 2. Pareto Motivos de No Realizado
  const paretoCanvas = document.getElementById('chartCiclosPareto');
  if (paretoCanvas) {
    if (chartParetoInst) { chartParetoInst.destroy(); chartParetoInst = null; }
    const reasons = new Map();
    records.forEach((r) => {
      if (!r || !isMhRecord(r) || Number(r.r) === 1) return;
      const rawM = String(r.m || '').trim();
      const label = rawM ? rawM.slice(0, 28) : 'Sin motivo registrado';
      reasons.set(label, (reasons.get(label) || 0) + 1);
    });
    const topReasons = Array.from(reasons.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);

    chartParetoInst = new window.Chart(paretoCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: topReasons.map(([m]) => m),
        datasets: [{ label: 'Ocurrencias', data: topReasons.map(([, c]) => c), backgroundColor: '#f59e0b', borderRadius: 4 }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: dpr,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { font: { size: 10 * scale }, precision: 0 } },
          y: { ticks: { font: { size: 10 * scale } } }
        }
      }
    });
  }

  // 3. Envejecimiento del Atraso (Aging)
  const agingCanvas = document.getElementById('chartCiclosAging');
  if (agingCanvas) {
    if (chartAgingInst) { chartAgingInst.destroy(); chartAgingInst = null; }
    const buckets = { '1-15d': 0, '16-30d': 0, '31-60d': 0, '> 60d': 0 };
    vencidos.forEach((e) => {
      const over = e.diasRestantes !== null ? Math.abs(Math.min(0, e.diasRestantes)) : 999;
      if (over <= 15) buckets['1-15d'] += 1;
      else if (over <= 30) buckets['16-30d'] += 1;
      else if (over <= 60) buckets['31-60d'] += 1;
      else buckets['> 60d'] += 1;
    });

    chartAgingInst = new window.Chart(agingCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: Object.keys(buckets),
        datasets: [{
          label: 'Equipos vencidos',
          data: Object.values(buckets),
          backgroundColor: ['#fbbf24', '#f97316', '#e11d48', '#881337'],
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: dpr,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { font: { size: 10 * scale } } },
          y: { beginAtZero: true, ticks: { font: { size: 10 * scale }, precision: 0 } }
        }
      }
    });
  }
}

function formatSourceBadgeLabel(src) {
  if (!src || !src.fuente) return '';
  if (src.fuente === 'informes-om') return `Informe OM ${src.om || ''}`.trim();
  if (src.fuente === 'dynamox') return 'Lectura Dynamox';
  if (src.fuente === 'control-sap') return `Control SAP ${src.om || ''}`.trim();
  if (src.fuente === 'ciclos-manual') return 'Registro manual ciclos';
  return src.fuente;
}

function renderConsolidadoTable(allEquipments) {
  const q = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const areaVal = document.getElementById('areaFilter')?.value || 'ALL';
  const statusVal = document.getElementById('statusFilter')?.value || 'ALL';
  const critVal = document.getElementById('criticoFilter')?.value || 'ALL';
  const sortVal = document.getElementById('sortFilter')?.value || 'URGENCIA';

  const filtered = allEquipments.filter((item) => {
    if (areaVal !== 'ALL' && item.area !== areaVal) return false;
    if (critVal === 'CRITICO' && !item.critico) return false;
    if (critVal === 'NORMAL' && item.critico) return false;

    if (statusVal === 'CICLO_PENDIENTE' && item.estadoCicloActual !== 'PENDIENTE_EN_CICLO') return false;
    else if (statusVal === 'CICLO_MEDIDO' && item.estadoCicloActual !== 'MEDIDO_EN_CICLO') return false;
    else if (statusVal === 'CICLO_NO_MEDIDO' && item.estadoCicloActual !== 'NO_MEDIDO') return false;
    else if (statusVal === 'PROX_Y_VENC' && !(item.status === 'PROXIMO' || item.status === 'VENCIDO')) return false;
    else if (statusVal === 'SEGUIMIENTO' && !item.isSeguimiento) return false;
    else if (
      statusVal !== 'ALL' &&
      !statusVal.startsWith('CICLO_') &&
      statusVal !== 'PROX_Y_VENC' &&
      statusVal !== 'SEGUIMIENTO' &&
      item.status !== statusVal
    ) return false;

    if (q) {
      const hay = `${item.equipo} ${item.area} ${item.lastEjecOm || ''} ${item.lastEjecAct} ${item.note} ${item.lastMotivo} ${item.motivoCiclo || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortVal === 'URGENCIA') {
      if (a.isStandBy !== b.isStandBy) return a.isStandBy ? 1 : -1;
      const scoreA = a.diasRestantes === null ? 9999 : a.diasRestantes;
      const scoreB = b.diasRestantes === null ? 9999 : b.diasRestantes;
      return scoreA - scoreB;
    }
    if (sortVal === 'RECIENTES') {
      return (b.effectiveLastDate || '').localeCompare(a.effectiveLastDate || '');
    }
    if (sortVal === 'AREA') {
      return a.area.localeCompare(b.area) || a.equipo.localeCompare(b.equipo);
    }
    return a.equipo.localeCompare(b.equipo);
  });

  const visibleEl = document.getElementById('visibleCount');
  if (visibleEl) visibleEl.textContent = String(filtered.length);

  const tbody = document.getElementById('consolidadoBody');
  if (!tbody) return;

  const editable = canEdit();
  const refStrCruce = (document.getElementById('refDateInput')?.value) || todayISO();
  const sapCruceSemana = cruzarCiclosSap(records, controlSapMap, refStrCruce, {
    fechaReferencia: refStrCruce,
    activosCriticos: activosCriticosMap,
    configCiclos: eqConfig
  });
  const sapChipStyle = {
    OK: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    FALTA_NOTI: 'bg-amber-50 text-amber-800 border-amber-200',
    FALTA_CTEC_ANEXO: 'bg-sky-50 text-sky-800 border-sky-200',
    REVISAR_RESPALDO: 'bg-rose-50 text-rose-700 border-rose-200',
    NO_MEDIDO: 'bg-slate-100 text-slate-600 border-slate-300'
  };

  // Tracker de los últimos 8 ciclos por equipo (idea Tremor): registros agrupados una sola vez.
  const trackerHoy = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const registrosPorEquipo = new Map();
  getCombinedRecordsForIndex().combinedRecords.forEach((r) => {
    if (!isMhRecord(r)) return;
    if (!registrosPorEquipo.has(r.e)) registrosPorEquipo.set(r.e, []);
    registrosPorEquipo.get(r.e).push(r);
  });

  // Primeras filas al tiro y el resto por tandas en reposo (con 400 equipos congelaba la página).
  tbody.dataset.tandas = 'pendiente';
  pintarFilasPorTandas(tbody, filtered, (item) => {
    let badge = '';
    let rowTint = 'hover:bg-slate-100';
    let restBadge = '<span class="text-slate-500">—</span>';

    if (item.status === 'FUERA_DE_LINEA') {
      badge = item.standbyPorAntiguedad
        ? `<span title="Sin datos de ciclo, aceite ni vibración desde ${escapeHtml(formatDateDisplay(item.ultimoDatoIso))} (más de 12 meses). Usa «En servicio» si está operando." class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-500 border border-slate-300"><i class="fa-solid fa-power-off text-[10px]"></i> Stand By · sin datos &gt;12 m</span>`
        : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-500 border border-slate-300"><i class="fa-solid fa-power-off text-[10px]"></i> Stand By / F/S</span>';
      rowTint = 'bg-slate-50 text-slate-500 opacity-75 hover:opacity-100';
      restBadge = '<span class="px-2 py-0.5 rounded-sm bg-slate-100 text-slate-500 font-semibold mono text-[11px]">En pausa</span>';
    } else if (item.status === 'VENCIDO') {
      badge = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200"><i class="fa-solid fa-circle-exclamation"></i> Vencido</span>';
      rowTint = 'bg-rose-50 hover:bg-rose-100';
      restBadge = `<span class="px-2 py-0.5 rounded-sm bg-rose-100 text-rose-700 font-bold mono">${item.diasRestantes} d</span>`;
    } else if (item.status === 'PROXIMO') {
      badge = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200"><i class="fa-solid fa-clock"></i> Próximo</span>';
      rowTint = 'bg-amber-50 hover:bg-amber-100';
      restBadge = `<span class="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-700 font-bold mono">+${item.diasRestantes} d</span>`;
    } else if (item.status === 'ALDIA') {
      badge = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><i class="fa-solid fa-check"></i> Al día</span>';
      restBadge = `<span class="text-emerald-700 font-semibold mono">+${item.diasRestantes} d</span>`;
    } else {
      badge = '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">Sin ejec.</span>';
    }

    const critIcon = item.critico
      ? `<span title="Equipo Crítico" class="ml-1.5 px-1.5 py-0.5 rounded-sm text-[10px] font-bold ${item.isStandBy ? 'bg-slate-100 text-slate-500 border border-slate-200' : 'bg-orange-100 text-orange-700 border border-orange-200'}">CRÍTICO</span>`
      : '';

    const rawEqCfg = eqConfig[item.equipo] || {};
    const hallazgoTag = rawEqCfg.findingId
      ? `<a href="./hallazgos.html?mh=${encodeURIComponent(item.equipo)}" class="block text-[10px] text-amber-700 hover:underline font-semibold mt-0.5" title="Seguimiento sincronizado desde Hallazgos (${escapeHtml(rawEqCfg.findingId)})"><i class="fa-solid fa-clipboard-check mr-1 text-[9px]"></i>Hallazgo activo</a>`
      : '';

    const segTag = item.isSeguimiento
      ? '<span class="block text-[10px] text-purple-700 font-semibold mt-0.5">Seguimiento</span>'
      : '';

    const cycleBadge = renderizarInsigniaCiclo(item);
    const trackerCiclos = trackerHtml(
      construirTrackerCiclos({ registros: registrosPorEquipo.get(item.equipo) || [], cicloDias: item.cycleDays, n: 8, hoyIso: trackerHoy }),
      { cicloDias: item.cycleDays, equipo: item.equipo }
    );
    const liveSrc = getLatestLiveSourceForMh(item.equipo, item);
    const srcLabel = formatSourceBadgeLabel(liveSrc);
    const syncedSourceTag = srcLabel
      ? `<span class="block text-[10px] font-semibold text-sky-700 mt-0.5"><i class="fa-solid fa-bolt mr-1 text-[9px]"></i>${escapeHtml(srcLabel)}</span>`
      : '';

    // Cobertura Dynamox visible: 100 % (cuenta como medido si SAP no cerró en el ciclo) o parcial x/y.
    const cobDx = item.coberturaDynamox;
    const dynamoxChip = item.etiquetaDynamox
      ? `<span class="${cobDx && cobDx.completo ? 'mp-chip mp-chip--ok' : 'mp-chip mp-chip--neutral'} mt-0.5" data-cobertura-dynamox="${cobDx && cobDx.completo ? '100' : 'parcial'}" title="${escapeHtml(cobDx && cobDx.completo
        ? (item.fuenteCierre === 'DYNAMOX_100' ? 'Todos los puntos de vibración del equipo tienen sensor Dynamox reportando dentro del ciclo: cuenta como medido.' : 'Todos los puntos tienen sensor Dynamox reportando; la OM programada SAP prevalece.')
        : `Sin sensor reportando en: ${(cobDx && cobDx.puntosSinSensor && cobDx.puntosSinSensor.length) ? cobDx.puntosSinSensor.join(', ') : 'lista de puntos no registrada en activos críticos'}. No reinicia el ciclo.`)}"><i class="fa-solid fa-tower-broadcast text-[9px]"></i><span>${escapeHtml(item.etiquetaDynamox)}</span></span>`
      : '';

    const effectiveReason = item.motivoCiclo || item.note || item.lastMotivo;
    const noteText = item.estadoCicloActual === 'NO_MEDIDO' && item.motivoCiclo
      ? `<span class="text-amber-800 font-semibold"><i class="fa-solid fa-ban mr-1 text-[10px]"></i>No Medido: ${escapeHtml(item.motivoCiclo)}</span>`
      : (item.note
        ? `<span class="${item.isStandBy ? 'text-slate-500' : 'text-purple-700'} font-medium"><i class="fa-solid fa-thumbtack mr-1 text-[10px]"></i>${escapeHtml(item.note)}</span>`
        : (item.lastMotivo ? `<span class="text-slate-500 italic">${escapeHtml(item.lastMotivo)}</span>` : '<span class="text-slate-500">—</span>'));

    const standByBtn = item.isStandBy
      ? `<button onclick="toggleStandBy(${jsArg(item.equipo)}, false)" title="Reactivar equipo (volver a en servicio)" class="px-2 py-1 rounded-sm bg-sky-100 hover:bg-sky-200 text-sky-700 border border-sky-200 text-[11px] font-semibold">
           <i class="fa-solid fa-play"></i>
         </button>`
      : `<button onclick="toggleStandBy(${jsArg(item.equipo)}, true)" title="Dejar en Stand By / Fuera de Línea (Plomo)" class="px-2 py-1 rounded-sm bg-slate-100 hover:bg-slate-200 text-slate-500 border border-slate-200 text-[11px]">
           <i class="fa-solid fa-power-off"></i>
         </button>`;

    const omQuickLink = `<a href="./informes-om.html?mh=${encodeURIComponent(item.equipo)}" title="Abrir Informe Técnico OM para ${escapeHtml(item.equipo)}" class="inline-flex items-center justify-center px-2 py-1 rounded-sm bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-semibold">
      <i class="fa-solid fa-file-shield"></i>
    </a>`;

    const cycleCellContent = editable
      ? `<input type="number" min="${CYCLE_MIN}" max="${CYCLE_MAX}" value="${item.cycleDaysConfig || item.cycleDays}" ${item.isStandBy ? 'disabled' : ''}
            onchange="quickUpdateCycle(${jsArg(item.equipo)}, this.value)"
            class="w-16 text-center mono font-bold text-xs py-1 px-1.5 rounded-sm border ${item.isStandBy ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed' : (item.isSeguimiento ? 'bg-purple-50 border-purple-300 text-purple-700' : 'bg-white border-slate-200 text-slate-900')} focus:outline-hidden focus:border-blue-500"
            title="Modificar días de ciclo para este equipo" />`
      : `<span class="mono font-bold text-xs px-2 py-0.5 rounded-sm ${item.isSeguimiento ? 'bg-purple-50 text-purple-700 border border-purple-200' : 'text-slate-800'}">${item.cycleDays}D</span>`;
    // Chip «Seg.» si el módulo Seguimientos tiene uno activo (y acorta el ciclo si es más corto).
    const chipSegModulo = item.seguimientoModulo
      ? `<a href="./seguimientos.html?mh=${encodeURIComponent(item.equipo)}" class="mt-0.5 inline-flex items-center rounded-sm border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[11px] font-bold text-purple-700 mono" title="${escapeHtml(`Seguimiento activo: ${item.seguimientoModulo.titulo || ''} · cada ${item.seguimientoModulo.dias} d${item.cicloPorModulo ? ` (acorta el ciclo de ${item.cycleDaysConfig} d)` : ''}`)}">Seg. ${item.seguimientoModulo.dias}D</a>`
      : '';

    const actionsCell = editable
      ? `<td class="py-2.5 px-3 text-right whitespace-nowrap space-x-1" data-roles="administrador,analista">
          ${omQuickLink}
          ${standByBtn}
          <button onclick="markMeasuredToday(${jsArg(item.equipo)}, ${jsArg(item.area)})" title="Marcar medido en fecha de corte (reinicia ciclo y pone en servicio)" class="px-2 py-1 rounded-sm bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
            <i class="fa-solid fa-check"></i>
          </button>
          <button onclick="openEditModal(${jsArg(item.equipo)})" title="Configurar seguimiento, estado y nota" class="px-2 py-1 rounded-sm bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px]">
            <i class="fa-solid fa-pen"></i>
          </button>
        </td>`
      : '';

    const sapEntry = sapCruceSemana.porEquipo[item.equipo] || null;
    const sapWeekChip = sapEntry
      ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[10px] font-bold border ${sapChipStyle[sapEntry.estadoCruce] || 'bg-slate-100 text-slate-600 border-slate-200'}" title="Cruce ${escapeHtml(sapEntry.semana)}: ${escapeHtml(sapEntry.detalleEstado)}">SAP: ${escapeHtml(sapEntry.estadoCruce === 'NO_MEDIDO' && sapEntry.tieneReprog ? 'REPROG' : sapEntry.etiquetaEstado)}</span>`
      : '';

    return `
      <tr class="${rowTint} transition">
        <td class="py-2 px-2 whitespace-nowrap">
          <div class="flex flex-col items-start gap-1">
            ${cycleBadge}
            ${trackerCiclos}
            <div>${badge}</div>
            ${sapWeekChip}
          </div>
        </td>
        <td class="py-2 px-2 whitespace-nowrap font-semibold ${item.isStandBy ? 'text-slate-500' : 'text-slate-700'} mono" title="${escapeHtml(item.reglasArea ? item.reglasArea.proceso : item.area)}">
          ${escapeHtml(item.area)}
          ${item.enActivosCriticos ? '<span class="block text-[9px] text-[var(--mp-text-muted)] font-sans font-semibold" title="Equipo registrado en el catálogo de activos críticos">Activos críticos</span>' : ''}
        </td>
        <td class="py-2 px-2 whitespace-nowrap">
          <button onclick="openEqDetail(${jsArg(item.equipo)})" class="font-bold ${item.isStandBy ? 'text-slate-500' : 'text-slate-900 hover:text-blue-600'} mono underline decoration-slate-300 underline-offset-2">
            ${escapeHtml(item.equipo)}
          </button>
          ${critIcon}
          ${hallazgoTag}
        </td>
        <td class="py-2 px-2 max-w-[165px] truncate text-slate-500" title="${escapeHtml(item.lastEjecAct)}">
          ${escapeHtml(item.lastEjecAct || '—')}
          ${syncedSourceTag}
        </td>
        <td class="py-2 px-2 whitespace-nowrap mono ${item.isStandBy ? 'text-slate-500' : 'text-slate-700'}">
          ${item.effectiveLastDate ? formatDateDisplay(item.effectiveLastDate) : '<span class="text-slate-500">Sin registro</span>'}
          ${item.lastEjecSem ? `<span class="text-[10px] text-slate-500 ml-1">(S${escapeHtml(item.lastEjecSem)})</span>` : ''}
          ${item.lastHistDate && (!item.effectiveLastDate || item.lastHistDate > item.effectiveLastDate)
            ? `<span class="block text-[10px] text-[var(--mp-text-muted)] font-sans" data-historial-ciclo="${escapeHtml(item.lastHistTipo)}" title="${escapeHtml(`${item.lastHistTipo}: ${item.lastHistAct || ''} · historial, no reinicia el ciclo`)}">Historial ${escapeHtml(formatDateDisplay(item.lastHistDate))} · ${escapeHtml(item.lastHistTipo)}</span>`
            : ''}
          ${dynamoxChip ? `<div class="font-sans">${dynamoxChip}</div>` : ''}
        </td>
        <td class="py-2 px-2 text-center whitespace-nowrap mono text-slate-500">
          ${item.diasTranscurridos !== null ? `${item.diasTranscurridos} d` : '—'}
        </td>
        <td class="py-2 px-2 text-center whitespace-nowrap">
          <div class="inline-flex flex-col items-center">
            ${cycleCellContent}
            ${segTag}${chipSegModulo}
          </div>
        </td>
        <td class="py-2 px-2 text-center whitespace-nowrap">${restBadge}</td>
        <td class="py-2 px-2 whitespace-nowrap mono text-slate-500">${item.isStandBy ? '—' : formatDateDisplay(item.nextDateStr)}</td>
        <td class="py-2 px-2 whitespace-nowrap">
          ${item.isStandBy || !item.projectedPms
            ? '<span class="text-slate-500">—</span>'
            : `<div class="text-[11px] font-bold ${item.status === 'VENCIDO' ? 'text-rose-700' : (item.status === 'PROXIMO' ? 'text-amber-700' : 'text-sky-700')}">${escapeHtml(item.projectedPms)}</div>
               <div class="text-[10px] text-slate-500 mono">${escapeHtml(formatDateDisplay(item.projectedDateStr))}</div>`}
        </td>
        <td class="py-2 px-2 max-w-[140px] truncate" title="${escapeHtml(effectiveReason)}">${noteText}</td>
        ${actionsCell}
      </tr>
    `;
  }, { primera: 60, tanda: 60, alTerminar: () => { tbody.dataset.tandas = 'listo'; } });
}

function renderHistorial() {
  const q = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const areaVal = document.getElementById('areaFilter')?.value || 'ALL';
  const semVal = document.getElementById('semanaFilter')?.value || 'ALL';
  const realVal = document.getElementById('realizadoFilter')?.value || 'ALL';

  const { combinedRecords } = getCombinedRecordsForIndex();

  const filtered = combinedRecords.filter((r) => {
    if (!isMhRecord(r)) return false;
    if (areaVal !== 'ALL' && r.a !== areaVal) return false;
    if (semVal !== 'ALL' && r.s !== semVal) return false;
    if (realVal === 'TRUE' && r.r !== 1) return false;
    if (realVal === 'FALSE' && r.r !== 0) return false;
    if (q) {
      const hay = `${r.e} ${r.a} ${r.om} ${r.ac} ${r.m}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => (b.s || '').localeCompare(a.s || '') || (b.fp || '').localeCompare(a.fp || ''));

  const slice = filtered.slice(0, 300);
  const shownEl = document.getElementById('histShownCount');
  if (shownEl) shownEl.textContent = `${slice.length} de ${filtered.length}`;

  const tbody = document.getElementById('historialBody');
  if (!tbody) return;

  tbody.innerHTML = slice.map((r) => `
    <tr class="hover:bg-slate-100">
      <td class="py-2 px-3 font-bold text-blue-700 mono">S${escapeHtml(r.s)}</td>
      <td class="py-2 px-3 mono text-slate-500">${r.fp ? escapeHtml(formatDateDisplay(r.fp)) : '—'}</td>
      <td class="py-2 px-3 font-semibold text-slate-500 mono">${escapeHtml(r.a)}</td>
      <td class="py-2 px-3 font-bold text-slate-900 mono">${escapeHtml(r.e)}</td>
      <td class="py-2 px-3 mono text-slate-500">${escapeHtml(r.om)}</td>
      <td class="py-2 px-3 text-slate-500 max-w-[260px] truncate" title="${escapeHtml(r.ac)}">${escapeHtml(r.ac)}</td>
      <td class="py-2 px-3 text-center">
        ${r.r === 1
          ? '<span class="px-2 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 font-bold text-[10px]">✓ Realizado</span>'
          : '<span class="px-2 py-0.5 rounded-sm bg-rose-100 text-rose-700 font-bold text-[10px]">✕ Pendiente</span>'}
      </td>
      <td class="py-2 px-3 mono text-slate-700">${r.fe ? escapeHtml(formatDateDisplay(r.fe)) : '—'}</td>
      <td class="py-2 px-3 text-slate-500 italic max-w-[240px] truncate" title="${escapeHtml(r.m)}">${escapeHtml(r.m || '—')}</td>
    </tr>
  `).join('');
}

// ============================================================================
// CARGA DE EXCEL SEMANAL (MERGE INTELIGENTE SIN REEMPLAZAR HISTORIAL)
// ============================================================================

async function handleExcelUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (!canEdit()) {
    const msg = 'Tu perfil es de solo lectura. No puedes importar archivos Excel.';
    notifyUser(msg, 'error');
    avisarFaseImport('error', { texto: msg });
    event.target.value = '';
    return;
  }
  if (window.MonconUI && typeof window.MonconUI.isEditMode === 'function' && !window.MonconUI.isEditMode()) {
    const msg = 'Modo solo lectura activo. Activa "Modo edición" en la barra superior para importar un Excel.';
    notifyUser(msg, 'error');
    avisarFaseImport('error', { texto: msg });
    event.target.value = '';
    return;
  }

  try {
    // raw:true: las fechas llegan como serial. Con raw:false SheetJS entrega el texto
    // formateado ("12/7/26" para el 7-dic) y día/mes se invertían.
    const parsed = await parsearExcelEnWorker(file, { cellDates: false, raw: true });
    const duplicado = await verificarArchivoDuplicado(parsed.archivoSha256, 'ciclos');
    if (duplicado) {
      const msg = `El archivo "${file.name}" ya fue importado anteriormente (SHA-256 idéntico). No se procesó.`;
      notifyUser(msg, 'info');
      avisarFaseImport('duplicado', { texto: `El archivo "${file.name}" ya fue importado anteriormente (sin cambios).` });
      event.target.value = '';
      return;
    }

    avisarFaseImport('paso', { texto: `Procesando hojas de «${file.name}»…`, fraccion: 0.36 });
    const { items, resumenPorEquipo, skippedNonMh, avisos = [], hojasConEncabezado = 0 } = filasCiclosDesdeLibro(parsed, {
      esMhValido: isValidMhCode,
      resolverArea: (eq, areaExcel) => resolverAreaRealEquipo(eq, areaExcel, activosCriticosMap)
    });

    if (avisos.length) notifyUser(avisos.slice(0, 3).join(' '), 'info');

    if (items.length === 0) {
      const hojasN = (parsed.sheetNames || []).length;
      const msg = hojasConEncabezado === 0
        ? `No se encontraron columnas "Equipo" y "OM" en "${file.name}" (${hojasN} hojas). Abre "Ver lo encontrado" para revisar los encabezados.`
        : skippedNonMh > 0
          ? `No se encontraron registros MH válidos en "${file.name}" (${skippedNonMh} filas omitidas sin código MH).`
          : `No se encontraron registros MH válidos en "${file.name}".`;
      notifyUser(msg, 'error');
      avisarFaseImport('error', { texto: msg });
      event.target.value = '';
      return;
    }

    const diff = await prepararVistaPreviaIncremental(items, NODE_HUELLAS_V2, NODE_RECORDS_V2);
    const confirmar = await confirmarVistaPreviaIncremental({
      moduloLabel: 'Control de Ciclos',
      fileName: file.name,
      diff
    });

    if (!confirmar || (diff.nuevas.length + diff.modificadas.length) === 0) {
      event.target.value = '';
      return;
    }

    // Excel históricos: llaves nuevas completas; en las existentes solo los campos que cambiaron.
    const affectedMhs = new Set([...diff.nuevas, ...diff.modificadas].map((x) => x.registro && x.registro.e).filter(Boolean));
    const resumenAfectados = {};
    affectedMhs.forEach((mh) => {
      if (resumenPorEquipo[mh]) resumenAfectados[mh] = resumenPorEquipo[mh];
    });

    const res = await ejecutarImportacionIncremental({
      modulo: 'ciclos',
      nodoRegistros: NODE_RECORDS_V2,
      nodoHuellas: NODE_HUELLAS_V2,
      fileName: file.name,
      archivoSha256: parsed.archivoSha256,
      diff,
      resumenPorEquipo: resumenAfectados
    });

    const resumenTxt = textoResumenImportacion({ nuevas: res.escritas || 0, modificadas: res.actualizadas || 0, yaExistian: diff.yaExistian.length + (res.yaExistian || 0) });
    window.MonconAudit?.log('ciclos', 'importar_excel_incremental', file.name, `${resumenTxt} (${res.lotes || 0} lotes)`);

    const banner = document.getElementById('uploadBanner');
    const bannerText = document.getElementById('uploadBannerText');
    if (banner && bannerText) {
      banner.classList.remove('hidden');
      bannerText.textContent = `Excel "${file.name}": ${resumenTxt}${skippedNonMh ? ` (${skippedNonMh} no-MH omitidas)` : ''}.`;
      setTimeout(() => banner.classList.add('hidden'), 8000);
    }
    notifyUser(`Importación completada: ${resumenTxt}.`);
  } catch (err) {
    const msg = 'Error al leer el archivo Excel: ' + (err && err.message || err);
    notifyUser(msg, 'error');
    avisarFaseImport('error', { texto: msg });
  }
  event.target.value = '';
}

// ============================================================================
// ACCIONES OPERATIVAS Y EDICIÓN SINCRONIZADA DE EQUIPOS MH
// ============================================================================

function toggleStandBy(equipo, setStandBy) {
  const mh = String(equipo || '').trim().toUpperCase();
  if (!isValidMhCode(mh)) return;
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return;
  }
  const prev = (eqConfig[mh] && typeof eqConfig[mh] === 'object') ? eqConfig[mh] : {};
  const areaReal = resolverAreaRealEquipo(mh, prev.areaReal || '', activosCriticosMap);
  const next = {
    ...prev,
    areaReal,
    standby: Boolean(setStandBy)
  };
  if (setStandBy && !next.note) {
    next.note = 'Stand By / Fuera de línea';
  } else if (!setStandBy && next.note === 'Stand By / Fuera de línea') {
    next.note = '';
  }
  window.MonconAudit?.log('ciclos', setStandBy ? 'standby_on' : 'standby_off', mh, `Stand By: ${setStandBy ? 'Activo' : 'En servicio'}`);
  saveSingleEquipmentConfig(mh, next);
}

function quickUpdateCycle(equipo, newDaysVal) {
  const mh = String(equipo || '').trim().toUpperCase();
  if (!isValidMhCode(mh)) return;
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    renderAll();
    return;
  }
  const prev = (eqConfig[mh] && typeof eqConfig[mh] === 'object') ? eqConfig[mh] : {};
  const areaReal = resolverAreaRealEquipo(mh, prev.areaReal || '', activosCriticosMap);
  const defaultAreaDays = Number(obtenerReglasArea(areaReal).cicloObjetivoDias) || DEFAULT_CYCLE_FALLBACK;
  const days = Math.max(CYCLE_MIN, Math.min(CYCLE_MAX, parseInt(newDaysVal, 10) || defaultAreaDays));

  const next = {
    ...prev,
    areaReal,
    cycleDays: days
  };
  window.MonconAudit?.log('ciclos', 'ajustar_ciclo', mh, `Ciclo ajustado a ${days} días (${areaReal})`);
  saveSingleEquipmentConfig(mh, next);
}

async function markMeasuredToday(equipo, area) {
  const mh = String(equipo || '').trim().toUpperCase();
  if (!isValidMhCode(mh)) {
    notifyUser('Solo se pueden registrar equipos con código MH.', 'error');
    return;
  }
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return;
  }
  const refStr = document.getElementById('refDateInput')?.value || todayISO();
  const ok = await window.MonconUI.confirm({
    title: 'Registrar medición',
    message: `Se registrará una medición ejecutada el ${formatDateDisplay(refStr)} para ${mh}. Si estaba en Stand By se reactivará y su ciclo se reiniciará.`,
    confirmText: 'Registrar',
    icon: 'fa-clipboard-check'
  });
  if (!ok) return;

  const areaReal = resolverAreaRealEquipo(mh, area || '', activosCriticosMap);
  const reglas = obtenerReglasArea(areaReal);
  try {
    await sincronizarEventoCicloPorArea({
      mh,
      area: areaReal,
      fecha: refStr,
      realizado: true,
      om: 'MANUAL',
      actividad: reglas.actividadCicloDefault || 'MEDICIÓN MONCON (ACTUALIZACIÓN CICLO)',
      fuente: 'ciclos-manual',
      critico: eqConfig[mh] ? eqConfig[mh].critico : undefined,
      activosMap: activosCriticosMap
    });
    window.MonconAudit?.log('ciclos', 'medicion', mh, `Medición registrada para ${refStr} en ${areaReal}`);
    notifyUser(`Medición de ${mh} (${areaReal}) registrada en el historial. El ciclo se cierra con la OM programada en NOTI/CTEC de SAP.`);
  } catch (err) {
    notifyUser('No se pudo sincronizar la medición: ' + err.message, 'error');
  }
}

function openEditModal(equipo) {
  const mh = String(equipo || '').trim().toUpperCase();
  editingEquipo = mh;
  const all = getConsolidatedEquipments();
  const item = all.find((x) => x.equipo === mh);
  if (!item) return;

  if (window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion(item.equipo);
  }

  document.getElementById('editModalSubtitle').textContent = `Equipo ${item.equipo} · Área ${item.area} · Última ejecución: ${item.effectiveLastDate ? formatDateDisplay(item.effectiveLastDate) : 'Sin registro'}`;
  document.getElementById('editCycleDays').value = item.cycleDays;
  document.getElementById('editLastDate').value = item.effectiveLastDate || '';
  document.getElementById('editCritico').checked = item.critico;
  document.getElementById('editStandBy').checked = item.isStandBy;
  document.getElementById('editNote').value = item.note || '';

  document.getElementById('editModal').classList.remove('hidden');
}

function setModalDays(d) {
  const el = document.getElementById('editCycleDays');
  if (el) el.value = d;
}

function saveEquipmentConfig() {
  if (!editingEquipo) return;
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return;
  }

  const prev = (eqConfig[editingEquipo] && typeof eqConfig[editingEquipo] === 'object') ? eqConfig[editingEquipo] : {};
  const areaReal = resolverAreaRealEquipo(editingEquipo, prev.areaReal || '', activosCriticosMap);
  const defaultAreaDays = Number(obtenerReglasArea(areaReal).cicloObjetivoDias) || DEFAULT_CYCLE_FALLBACK;

  const days = Math.max(CYCLE_MIN, Math.min(CYCLE_MAX, parseInt(document.getElementById('editCycleDays').value, 10) || defaultAreaDays));
  const lastDt = document.getElementById('editLastDate').value;
  const critico = document.getElementById('editCritico').checked;
  const standby = document.getElementById('editStandBy').checked;
  const note = document.getElementById('editNote').value.trim();

  // Preservar campos cruzados desde Hallazgos e Informes OM / Dynamox (findingId, ultimoCiclo, etc.)
  const next = {
    ...prev,
    areaReal,
    cycleDays: days,
    critico,
    standby,
    note
  };
  if (lastDt) {
    next.overrideLastDate = lastDt;
  } else {
    delete next.overrideLastDate;
  }

  window.MonconAudit?.log('ciclos', 'configurar_equipo', editingEquipo, `Ciclo ${days}D · Crítico:${critico ? 'SI' : 'NO'} · StandBy:${standby ? 'SI' : 'NO'}`);
  saveSingleEquipmentConfig(editingEquipo, next);
  closeModal('editModal');
  notifyUser(`Configuración de ${editingEquipo} guardada.`);
}

function openNewMedicionModal() {
  const refStr = document.getElementById('refDateInput')?.value || todayISO();
  document.getElementById('nmFecha').value = refStr;
  document.getElementById('nmEquipo').value = '';
  document.getElementById('nmArea').value = '';
  document.getElementById('nmEstadoResultado').value = 'MEDIDO';
  document.getElementById('nmMotivoNoMedido').value = '';
  document.getElementById('nmSemana').value = currentPmsWeek(new Date(refStr + 'T00:00:00'));
  document.getElementById('nmActividad').value = CONFIG_PLANTA.reglaAreaPorDefecto.actividadCicloDefault || 'MONCON VIB Y TERMOGRAFÍA';
  if (window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion('NUEVA MEDICIÓN CICLO');
  }
  document.getElementById('newMedModal').classList.remove('hidden');
}

async function saveNewMeasurement() {
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return;
  }
  const eq = document.getElementById('nmEquipo').value.trim().toUpperCase();
  const rawArea = document.getElementById('nmArea').value.trim();
  const area = resolverAreaRealEquipo(eq, rawArea, activosCriticosMap);
  const fecha = document.getElementById('nmFecha').value;
  const semOrOmRaw = document.getElementById('nmSemana').value.trim();
  const act = document.getElementById('nmActividad').value.trim() || obtenerReglasArea(area).actividadCicloDefault || 'MONCON VIB Y TERMG';
  const resultado = (document.getElementById('nmEstadoResultado') && document.getElementById('nmEstadoResultado').value) || 'MEDIDO';
  const motivoNoMed = (document.getElementById('nmMotivoNoMedido') && document.getElementById('nmMotivoNoMedido').value.trim()) || '';
  const esMedido = resultado !== 'NO_MEDIDO';

  if (!isValidMhCode(eq)) {
    notifyUser('El código de equipo debe tener el formato MH + números (ej. MH2702, MH27100A).', 'error');
    return;
  }
  if (!fecha) {
    notifyUser('Debes ingresar la fecha de ejecución.', 'error');
    return;
  }
  if (!esMedido && !motivoNoMed) {
    notifyUser('Debes ingresar el motivo explícito cuando el equipo queda marcado como No Medido.', 'error');
    return;
  }

  // Si el usuario ingresó un N° de OM largo (ej. 90000001), se guarda como OM; si puso 1-2 dígitos, es semana y OM='MANUAL'.
  const omValue = /^\d{5,}$/.test(semOrOmRaw) ? semOrOmRaw : 'MANUAL';

  try {
    await sincronizarEventoCicloPorArea({
      mh: eq,
      area,
      fecha,
      realizado: esMedido,
      motivo: esMedido ? '' : motivoNoMed,
      om: omValue,
      actividad: act,
      fuente: 'ciclos-manual',
      critico: eqConfig[eq] ? eqConfig[eq].critico : undefined,
      activosMap: activosCriticosMap
    });
    window.MonconAudit?.log('ciclos', esMedido ? 'medicion_manual' : 'no_medido_manual', eq, `${esMedido ? 'Medido' : 'No medido'} el ${fecha} (${area})`);
    closeModal('newMedModal');
    notifyUser(esMedido
      ? `${eq}: medición registrada en el historial (${area}). El ciclo se cierra con la OM programada en NOTI/CTEC de SAP.`
      : `${eq} actualizado como No Medido (${area}).`);
  } catch (err) {
    notifyUser('Error registrando en ciclos: ' + err.message, 'error');
  }
}

function openBatchCycleModal() {
  if (window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion('AJUSTE MASIVO CICLOS');
  }
  document.getElementById('batchModal').classList.remove('hidden');
}

function applyBatchCycles() {
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return;
  }
  const raw = document.getElementById('batchEquipos').value.toUpperCase();
  const codes = Array.from(new Set(raw.split(/[\s,;]+/).map((s) => s.trim()).filter(isValidMhCode)));
  const days = Math.max(CYCLE_MIN, Math.min(CYCLE_MAX, parseInt(document.getElementById('batchDays').value, 10) || 14));
  const note = document.getElementById('batchNote').value.trim();

  if (codes.length === 0) {
    notifyUser('Ingresa al menos un código de equipo válido que comience con MH.', 'error');
    return;
  }

  const patch = {};
  codes.forEach((eq) => {
    const prev = (eqConfig[eq] && typeof eqConfig[eq] === 'object') ? eqConfig[eq] : {};
    const areaReal = resolverAreaRealEquipo(eq, prev.areaReal || '', activosCriticosMap);
    const next = {
      ...prev,
      areaReal,
      cycleDays: days
    };
    if (note) next.note = note;
    patch[eq] = next;
  });

  window.MonconAudit?.log('ciclos', 'ajuste_masivo', `${codes.length} equipos`, `Ciclo ${days}D: ${codes.slice(0, 8).join(', ')}`);
  saveConfigPatch(patch);
  closeModal('batchModal');
  notifyUser(`Ciclo de ${days}D aplicado a ${codes.length} equipo(s).`);
}

async function resetAllCyclesTo30() {
  if (!canEdit()) {
    notifyUser('Tu perfil es de solo lectura.', 'error');
    return;
  }
  const ok = await window.MonconUI.confirm({
    title: 'Restablecer ciclos objetivo',
    message: 'Todos los equipos volverán al ciclo objetivo estándar de su Área Real (28D en proceso planta / 90D en líneas eléctricas).',
    confirmText: 'Restablecer',
    tone: 'danger',
    icon: 'fa-rotate-left'
  });
  if (!ok) return;

  window.MonconAudit?.log('ciclos', 'restablecer', NODE_CONFIG, 'Todos los equipos restablecidos al ciclo estándar de su área');
  const patch = {};
  Object.keys(eqConfig).forEach((eq) => {
    if (!isValidMhCode(eq)) return;
    const prev = eqConfig[eq] || {};
    const areaReal = resolverAreaRealEquipo(eq, prev.areaReal || '', activosCriticosMap);
    const defaultDays = Number(obtenerReglasArea(areaReal).cicloObjetivoDias) || DEFAULT_CYCLE_FALLBACK;
    patch[eq] = {
      ...prev,
      areaReal,
      cycleDays: defaultDays
    };
  });
  await saveConfigPatch(patch);
  closeModal('batchModal');
  notifyUser('Ciclos restablecidos al objetivo estándar por área.');
}

function openEqDetail(equipo) {
  const mh = String(equipo || '').trim().toUpperCase();
  const { combinedRecords } = getCombinedRecordsForIndex();
  const eqRows = combinedRecords
    .filter((r) => isMhRecord(r) && r.e === mh)
    .sort((a, b) => (b.fe || b.fp || '').localeCompare(a.fe || a.fp || '') || (b.s || '').localeCompare(a.s || ''));

  const info = getConsolidatedEquipments().find((x) => x.equipo === mh);
  const projection = info && info.projectedPms
    ? `${info.projectedPms} (${formatDateDisplay(info.projectedDateStr)})`
    : 'sin proyección';
  const areaLabel = info ? info.area : resolverAreaRealEquipo(mh, '', activosCriticosMap);

  document.getElementById('eqDetailTitle').textContent = `Historial Completo · ${mh} (${areaLabel})`;
  document.getElementById('eqDetailSub').textContent = `${eqRows.length} intervenciones registradas · Próxima medición probable: ${projection}`;
  const trackerBox = document.getElementById('eqDetailTracker');
  if (trackerBox) {
    const dias = (info && info.cycleDays) || DEFAULT_CYCLE_FALLBACK;
    const d = new Date();
    const hoyIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    trackerBox.innerHTML = trackerHtml(construirTrackerCiclos({ registros: eqRows, cicloDias: dias, n: 12, hoyIso }), { cicloDias: dias, equipo: mh })
      .replace('class="mp-tracker"', 'class="mp-tracker mp-tracker--grande"');
  }

  document.getElementById('eqDetailBody').innerHTML = eqRows.map((r) => `
    <tr>
      <td class="py-2 px-3 font-bold text-blue-700 mono">S${escapeHtml(r.s)}</td>
      <td class="py-2 px-3 mono text-slate-500">${r.fp ? escapeHtml(formatDateDisplay(r.fp)) : '—'}</td>
      <td class="py-2 px-3 mono text-slate-500">${escapeHtml(r.om)}</td>
      <td class="py-2 px-3 text-slate-700">${escapeHtml(r.ac)}</td>
      <td class="py-2 px-3">${r.r === 1 ? '<span class="text-emerald-700 font-bold">✓ Realizado</span>' : '<span class="text-rose-700 font-bold">✕ Pendiente</span>'}</td>
      <td class="py-2 px-3 mono text-slate-700">${r.fe ? escapeHtml(formatDateDisplay(r.fe)) : '—'}</td>
      <td class="py-2 px-3 text-slate-500 italic">${escapeHtml(r.m || '—')}</td>
    </tr>
  `).join('');

  document.getElementById('eqDetailModal').classList.remove('hidden');
}

// ============================================================================
// REPORTES: WHATSAPP, PDF CORPORATIVO (pdf-report.js) Y CSV
// ============================================================================

function openWhatsappModal() {
  const refStr = document.getElementById('refDateInput')?.value || todayISO();
  const { list: all, areasResumen } = getConsolidatedState();

  const medidosGlobal = all.filter((x) => x.estadoCicloActual === 'MEDIDO_EN_CICLO').length;

  const proximos = all.filter((x) => x.status === 'PROXIMO').sort((a, b) => a.diasRestantes - b.diasRestantes);
  const seguimientos = all.filter((x) => x.isSeguimiento).sort((a, b) => (a.diasRestantes ?? 999) - (b.diasRestantes ?? 999));
  const vencidosRec = all.filter((x) => x.status === 'VENCIDO' && x.diasRestantes >= -15).sort((a, b) => b.diasRestantes - a.diasRestantes);
  const standByList = all.filter((x) => x.isStandBy);

  // Texto armado en js/reportes-wa.js: un dato por línea, fechas dd-mm-aaaa y sin "undefined".
  const msg = textoCiclosWa({
    planta: (CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) || '',
    fechaCorte: refStr,
    total: all.length,
    medidos: medidosGlobal,
    areasResumen,
    seguimientos,
    proximos,
    vencidos: vencidosRec,
    standBy: standByList
  });

  document.getElementById('waText').value = msg;
  document.getElementById('waModal').classList.remove('hidden');
}

async function copyWhatsappText() {
  const ta = document.getElementById('waText');
  if (!ta) return;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(ta.value);
    } else {
      ta.select();
      document.execCommand('copy');
    }
    notifyUser('Resumen copiado al portapapeles.');
  } catch (e) {
    ta.select();
    document.execCommand('copy');
    notifyUser('Resumen copiado al portapapeles.');
  }
}

async function exportPdfReport() {
  const body = document.getElementById('consolidadoBody');
  // Si la tabla aún se está pintando por tandas, esperar a que termine (máx. 3 s).
  for (let i = 0; i < 30 && body && body.dataset.tandas === 'pendiente'; i++) await new Promise((r) => setTimeout(r, 100));
  const table = body.closest('table');
  const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.replace(/\s+/g, ' ').trim());
  const keep = headers.map((h, i) => (/acci/i.test(h) ? -1 : i)).filter((i) => i >= 0);
  const rows = Array.from(body.querySelectorAll('tr'))
    .map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.textContent.replace(/\s+/g, ' ').trim()))
    .filter((cells) => cells.length >= keep.length)
    .map((cells) => keep.map((i) => cells[i] || '—'));

  const now = new Date();
  // Formato común de reportes (js/formato-cl.js): dd-mm-aaaa y referencia aaaammdd.
  const stamp = fechaCL(now);
  const refFecha = fechaRef(now);
  const kpi = (id) => (document.getElementById(id) ? document.getElementById(id).textContent.trim() : '—');
  const filter = document.getElementById('statusFilter');
  const areaFilter = document.getElementById('areaFilter');

  const { areasResumen } = getConsolidatedState();
  const areaRowsPdf = areasResumen.map((ar) => [
    ar.area,
    ar.proceso,
    String(ar.total),
    String(ar.medidos),
    String(ar.pendientes),
    String(ar.noMedidos),
    `${ar.pctCumplimiento}%`
  ]);

  const identidad = CONFIG_PLANTA.identidad || {};
  const pref = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.cicloReporte) || 'CIC-';

  await generateCorporatePdf({
    title: 'Ciclos de medición y cumplimiento por área',
    subtitle: subtituloPdf('Consolidado de equipos y avance del ciclo vigente'),
    reference: `${pref}${refFecha}`,
    status: { text: 'CONSOLIDADO', tone: 'info' },
    meta: [
      { label: 'Fecha de emisión', value: stamp },
      { label: 'Área seleccionada', value: areaFilter && areaFilter.value !== 'ALL' ? areaFilter.value : 'Todas las áreas' },
      { label: 'Filtro de estado', value: filter ? filter.selectedOptions[0].text : 'Todos' },
      { label: 'Equipos en tabla', value: String(rows.length) }
    ],
    kpis: [
      { label: 'Equipos', value: kpi('kpiTotal'), sub: kpi('kpiRecordsSub'), tone: 'navy' },
      { label: 'Vencidos', value: kpi('kpiVencidos'), tone: 'critical' },
      { label: 'Próximos', value: kpi('kpiProximos'), tone: 'warning' },
      { label: 'Al día', value: kpi('kpiAlDia'), tone: 'normal' }
    ],
    sections: [
      {
        heading: 'Avance del ciclo vigente por área real',
        table: {
          headers: ['Área Real', 'Proceso', 'Total MH', 'Medidos', 'Pendientes', 'No Medidos', '% Cumpl.'],
          rows: areaRowsPdf
        }
      },
      { heading: 'Consolidado por equipo', table: { headers: keep.map((i) => headers[i]), rows } }
    ],
    fileName: nombreArchivoPdf('Ciclos', '', now)
  });
}

function exportConsolidatedCSV() {
  const all = getConsolidatedEquipments();
  const headers = [
    'Estado_Ciclo_Actual', 'Estado_Consolidado', 'Area_Real', 'Equipo', 'Critico',
    'Ultima_Medicion', 'Dias_Transcurridos', 'Ciclo_Objetivo_Dias', 'Dias_Restantes',
    'Proxima_Fecha', 'Proyeccion_PMS', 'Fecha_Proyectada', 'Nota_Seguimiento', 'Ultimo_Motivo'
  ];
  const rows = all.map((e) => [
    e.metaEstadoCiclo ? e.metaEstadoCiclo.etiqueta : e.estadoCicloActual,
    e.status,
    e.area,
    e.equipo,
    e.critico ? 'SI' : 'NO',
    e.effectiveLastDate ? formatDateDisplay(e.effectiveLastDate) : '',
    e.diasTranscurridos !== null ? e.diasTranscurridos : '',
    e.cycleDays,
    e.diasRestantes !== null ? e.diasRestantes : '',
    e.isStandBy ? 'STAND BY' : (e.nextDateStr !== '—' ? formatDateDisplay(e.nextDateStr) : e.nextDateStr),
    e.projectedPms || '',
    e.projectedDateStr !== '—' ? formatDateDisplay(e.projectedDateStr) : '',
    `"${(e.note || '').replace(/"/g, '""')}"`,
    `"${(e.motivoCiclo || e.lastMotivo || '').replace(/"/g, '""')}"`
  ]);

  const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Consolidado_Ciclos_MONCON_${document.getElementById('refDateInput')?.value || todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// PESTAÑAS, SELECTORES Y CIERRE DE MODALES
// ============================================================================

function getProyeccionPmsItems(allEquipments) {
  const list = Array.isArray(allEquipments) ? allEquipments : getConsolidatedEquipments();
  const targetPms = document.getElementById('proyeccionWeekSelect')?.value || '';
  const includeOverdue = document.getElementById('proyeccionIncludeOverdue')?.checked !== false;
  const areaVal = document.getElementById('areaFilter')?.value || 'ALL';
  const q = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();

  const items = [];
  list.forEach((item) => {
    if (item.isStandBy) return;
    if (areaVal !== 'ALL' && item.area !== areaVal) return;
    if (q && !`${item.equipo} ${item.area} ${item.note || ''} ${item.lastEjecAct || ''}`.toLowerCase().includes(q)) return;

    const exactMatch = item.projectedPms === targetPms;
    const isShortCycle = item.cycleDays < DEFAULT_CYCLE_FALLBACK;
    const isOverdue = item.status === 'VENCIDO';

    let motivo = null;
    let rank = 9;
    if (exactMatch && isShortCycle) {
      motivo = 'SEGUIMIENTO';
      rank = 1;
    } else if (exactMatch) {
      motivo = 'PROGRAMADO';
      rank = 2;
    } else if (includeOverdue && isOverdue) {
      motivo = 'ARRASTRE';
      rank = 3;
    }
    if (!motivo) return;
    items.push({ ...item, motivoProyeccion: motivo, proyRank: rank });
  });

  // Priorizar: 1° Seguimiento acortado, 2° Corresponde en PMS, 3° Arrastre (más vencidos y críticos primero)
  const maxCapRaw = Number(document.getElementById('proyeccionMaxInput')?.value);
  const maxCap = Number.isFinite(maxCapRaw) && maxCapRaw > 0 ? Math.floor(maxCapRaw) : 40;
  items.sort((a, b) =>
    a.proyRank - b.proyRank ||
    (b.isCritico ? 1 : 0) - (a.isCritico ? 1 : 0) ||
    (b.diasTranscurridos || 0) - (a.diasTranscurridos || 0) ||
    a.area.localeCompare(b.area) ||
    a.equipo.localeCompare(b.equipo)
  );
  items.forEach((it, idx) => {
    it.proyOrder = idx + 1;
    it.enCupo = idx < maxCap;
  });
  return { targetPms, maxCap, items };
}

function renderProyeccionPms(allEquipments) {
  const tbody = document.getElementById('proyeccionBody');
  const chipsEl = document.getElementById('proyeccionAreaChips');
  const summaryEl = document.getElementById('proyeccionSummary');
  if (!tbody) return;

  const { targetPms, maxCap, items } = getProyeccionPmsItems(allEquipments);
  const inQuota = items.filter((i) => i.enCupo);
  const backlog = items.length - inQuota.length;
  const cProg = inQuota.filter((i) => i.motivoProyeccion === 'PROGRAMADO').length;
  const cSeg = inQuota.filter((i) => i.motivoProyeccion === 'SEGUIMIENTO').length;
  const cArr = inQuota.filter((i) => i.motivoProyeccion === 'ARRASTRE').length;

  if (summaryEl) {
    summaryEl.textContent = `${inQuota.length} en programa ${targetPms} (máx. ${maxCap}: ${cSeg} seg. · ${cProg} ciclo · ${cArr} arrastre) · ${backlog} en backlog`;
  }

  if (chipsEl) {
    const byArea = new Map();
    inQuota.forEach((i) => byArea.set(i.area, (byArea.get(i.area) || 0) + 1));
    const areas = Array.from(byArea.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    chipsEl.innerHTML = areas.length
      ? areas.map(([a, cnt]) => `<span class="px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-bold mono">${escapeHtml(a)}: ${cnt}</span>`).join('')
      : '<span class="text-xs text-slate-400">Sin equipos proyectados para los filtros actuales.</span>';
  }

  if (!items.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-10 text-center text-slate-500">No hay equipos proyectados para <strong>${escapeHtml(targetPms)}</strong> con los filtros actuales.</td></tr>`;
    return;
  }

  tbody.innerHTML = items.map((item) => {
    const cupoBadge = item.enCupo
      ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold mono">#${item.proyOrder} EN PROGRAMA</span>`
      : `<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-semibold mono">#${item.proyOrder} BACKLOG</span>`;
    const rowCls = item.enCupo ? 'hover:bg-slate-50 transition' : 'bg-slate-50/60 text-slate-400 hover:bg-slate-100/60 transition';
    const motBadge = item.motivoProyeccion === 'SEGUIMIENTO'
      ? '<span class="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold">Seguimiento acortado</span>'
      : item.motivoProyeccion === 'PROGRAMADO'
        ? `<span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold">Corresponde ${escapeHtml(targetPms)}</span>`
        : '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold">Arrastre vencido</span>';

    return `
      <tr class="${rowCls}">
        <td class="py-2 px-2.5 whitespace-nowrap">${cupoBadge}</td>
        <td class="py-2 px-2.5 whitespace-nowrap">${motBadge}</td>
        <td class="py-2 px-2.5 whitespace-nowrap font-semibold text-slate-700 mono">${escapeHtml(item.area)}</td>
        <td class="py-2 px-2.5 whitespace-nowrap">
          <button onclick="openEqDetail(${jsArg(item.equipo)})" class="font-bold text-slate-900 hover:text-blue-600 mono underline decoration-slate-300 underline-offset-2">${escapeHtml(item.equipo)}</button>
        </td>
        <td class="py-2 px-2.5 whitespace-nowrap mono text-slate-600">${item.effectiveLastDate ? formatDateDisplay(item.effectiveLastDate) : 'Sin registro'}</td>
        <td class="py-2 px-2.5 text-center mono font-bold text-slate-700">${item.cycleDays} d</td>
        <td class="py-2 px-2.5 whitespace-nowrap mono text-slate-600">${item.projectedDateStr ? formatDateDisplay(item.projectedDateStr) : '—'}</td>
        <td class="py-2 px-2.5 whitespace-nowrap font-bold text-indigo-700 mono">${escapeHtml(item.projectedPms || '—')}</td>
        <td class="py-2 px-2.5 max-w-[220px] truncate text-slate-600" title="${escapeHtml(item.note || item.lastReason || '')}">${escapeHtml(item.note || item.lastReason || '—')}</td>
      </tr>
    `;
  }).join('');
}

function exportProyeccionPmsCsv() {
  const { targetPms, items } = getProyeccionPmsItems();
  if (!items.length) {
    toast('No hay equipos proyectados para exportar.', 'warning');
    return;
  }
  const headers = ['Ranking', 'Estado_Cupo', 'PMS_Objetivo', 'Motivo_Inclusion', 'Area', 'Equipo', 'Ultima_Medicion', 'Ciclo_Dias', 'Fecha_Proyectada', 'Proyeccion_PMS', 'Nota'];
  const csvRows = [headers.join(',')];
  items.forEach((i) => {
    const vals = [
      String(i.proyOrder),
      i.enCupo ? 'EN_PROGRAMA' : 'BACKLOG',
      targetPms,
      i.motivoProyeccion,
      i.area,
      i.equipo,
      i.effectiveLastDate ? formatDateDisplay(i.effectiveLastDate) : '',
      String(i.cycleDays),
      i.projectedDateStr ? formatDateDisplay(i.projectedDateStr) : '',
      i.projectedPms || '',
      (i.note || i.lastReason || '').replace(/"/g, '""')
    ];
    csvRows.push(vals.map((v) => `"${v}"`).join(','));
  });
  const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Proyeccion_${targetPms}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function switchTab(tab) {
  currentTab = tab;
  const vCons = document.getElementById('viewConsolidado');
  const vHist = document.getElementById('viewHistorial');
  const vProy = document.getElementById('viewProyeccion');
  const vSeg = document.getElementById('viewSeguimientos');
  const bCons = document.getElementById('tabConsolidadoBtn');
  const bHist = document.getElementById('tabHistorialBtn');
  const bProy = document.getElementById('tabProyeccionBtn');
  const bSeg = document.getElementById('tabSeguimientosBtn');

  const activeCls = 'px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white transition flex items-center gap-2';
  const idleCls = 'px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-500 hover:bg-slate-200 transition flex items-center gap-2';

  vCons?.classList.toggle('hidden', tab !== 'consolidado');
  vHist?.classList.toggle('hidden', tab !== 'historial');
  vProy?.classList.toggle('hidden', tab !== 'proyeccion');
  vSeg?.classList.toggle('hidden', tab !== 'seguimientos');
  if (bCons) bCons.className = tab === 'consolidado' ? activeCls : idleCls;
  if (bHist) bHist.className = tab === 'historial' ? activeCls : idleCls;
  if (bProy) bProy.className = tab === 'proyeccion' ? activeCls : idleCls;
  if (bSeg) bSeg.className = tab === 'seguimientos' ? activeCls : idleCls;

  if (tab === 'historial') renderHistorial();
  if (tab === 'proyeccion') renderProyeccionPms();
  if (tab === 'seguimientos' && seguimientosCtrl) seguimientosCtrl.refrescar();
}

function abrirVentanaSeguimientos(filtros = {}) {
  if (seguimientosCtrl && filtros && (filtros.filtroTipo !== undefined || filtros.busqueda !== undefined)) {
    seguimientosCtrl.aplicarFiltro(filtros);
  }
  switchTab('seguimientos');
  const vSeg = document.getElementById('viewSeguimientos');
  if (vSeg && typeof vSeg.scrollIntoView === 'function') {
    vSeg.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function setQuickStatus(status) {
  switchTab('consolidado');
  const sel = document.getElementById('statusFilter');
  if (sel) sel.value = status;
  renderAll();
}

function ensureSelectAreaOption(sel, areaCode) {
  if (!sel || !areaCode) return;
  if (!Array.from(sel.options).some((o) => o.value === areaCode)) {
    const opt = document.createElement('option');
    opt.value = areaCode;
    opt.textContent = areaCode;
    sel.appendChild(opt);
  }
}

function populateFilterDropdowns() {
  const { combinedRecords } = getCombinedRecordsForIndex();
  const catalogAreas = obtenerCatalogoAreas(activosCriticosMap, combinedRecords.map((r) => r.a));
  const areaCodes = catalogAreas.map((c) => c.codigo);

  const areaSel = document.getElementById('areaFilter');
  if (areaSel) {
    const currArea = areaSel.value;
    areaSel.innerHTML = '<option value="ALL">Todas las áreas</option>' +
      catalogAreas.map((c) => `<option value="${escapeHtml(c.codigo)}">${escapeHtml(c.codigo)} · ${escapeHtml(c.proceso)}</option>`).join('');
    if (areaCodes.includes(currArea)) areaSel.value = currArea;
  }

  const nmAreaSel = document.getElementById('nmArea');
  if (nmAreaSel) {
    const prevNm = nmAreaSel.value;
    nmAreaSel.innerHTML = '<option value="">Auto según activo…</option>' +
      catalogAreas.map((c) => `<option value="${escapeHtml(c.codigo)}">${escapeHtml(c.codigo)} · ${escapeHtml(c.proceso)}</option>`).join('');
    if (areaCodes.includes(prevNm)) nmAreaSel.value = prevNm;
  }

  const sems = Array.from(new Set(combinedRecords.map((r) => r.s).filter(Boolean))).sort((a, b) => b.localeCompare(a));
  const semSel = document.getElementById('semanaFilter');
  if (semSel) {
    const currSem = semSel.value;
    semSel.innerHTML = '<option value="ALL">Todas las semanas</option>' +
      sems.map((s) => `<option value="${escapeHtml(s)}">Semana ${escapeHtml(s)}</option>`).join('');
    if (sems.includes(currSem)) semSel.value = currSem;
  }

  const eqSet = new Set(combinedRecords.map((r) => r.e.trim().toUpperCase()).filter(Boolean));
  Object.keys(activosCriticosMap || {}).forEach((mh) => { if (isValidMhCode(mh)) eqSet.add(mh); });
  Object.keys(CONFIG_PLANTA.areaPorEquipo || {}).forEach((mh) => { if (isValidMhCode(mh)) eqSet.add(mh); });
  Object.values(dynamoxSensorsMap || {}).forEach((s) => {
    const tag = String((s && s.tagEquipo) || '').trim().toUpperCase();
    if (isValidMhCode(tag)) eqSet.add(tag);
  });

  const eqs = Array.from(eqSet).sort();
  const dl = document.getElementById('equiposDatalist');
  if (dl) {
    dl.innerHTML = eqs.map((e) => `<option value="${escapeHtml(e)}">`).join('');
  }
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
  if (['editModal', 'newMedModal', 'batchModal'].includes(id) && window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion(null);
  }
}

// Exponer funciones al ámbito global window para eventos inline en ciclos.html
Object.assign(window, {
  exportPdfReport,
  openWhatsappModal,
  exportConsolidatedCSV,
  exportProyeccionPmsCsv,
  resetToBaseHistory,
  setQuickStatus,
  filterByAreaCard,
  switchTab,
  abrirVentanaSeguimientos,
  openNewMedicionModal,
  openBatchCycleModal,
  quickUpdateCycle,
  markMeasuredToday,
  toggleStandBy,
  openEditModal,
  setModalDays,
  saveEquipmentConfig,
  saveNewMeasurement,
  applyBatchCycles,
  resetAllCyclesTo30,
  openEqDetail,
  copyWhatsappText,
  closeModal
});

// #11: hidratación rápida desde la copia local al cargar el módulo (antes esperaba
// moncon-auth-ready). Solo lee del dispositivo; la red sigue esperando la sesión.
function hidratarCiclosDesdeCopiaLocal() {
  leerInstantanea(CLAVE_KPIS_CICLOS).then((copia) => {
    if (copia && copia.valor) {
      kpisCiclosGuardados = { valores: copia.valor, ts: copia.ts };
      kpisCiclosUltimoJson = JSON.stringify(copia.valor);
      pintarKpisCiclosGuardados();
    }
  }).catch(() => {});
  leerRegistrosCache('ciclos').then((cachedMap) => {
    const vals = Object.values(cachedMap || {});
    if (vals.length && !ciclosLoadedSources.records) {
      records = normalizeRecordsAreas(vals);
      if (firebaseSyncStarted) {
        populateFilterDropdowns();
        scheduleRenderAll();
      }
    }
  }).catch(() => {});
  getUltimaActualizacion('ciclos').then((ts) => {
    if (ts > 0 && !ciclosLoadedSources.records) {
      const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
      setSyncBadgeState('syncing', `Caché local (actualizado hace ${mins} min)…`);
    }
  }).catch(() => {});
}
hidratarCiclosDesdeCopiaLocal();

// Arranque seguro respetando el ciclo de vida del DOM y de moncon-auth-ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindUiListeners);
} else {
  bindUiListeners();
}

if (window.MonconAuth && window.MonconAuth.user) {
  initFirebaseSync();
} else {
  document.addEventListener('moncon-auth-ready', initFirebaseSync, { once: true });
}
