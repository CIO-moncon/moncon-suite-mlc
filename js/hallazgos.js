

  // Aviso no bloqueante: el tono se deduce del mensaje (error o éxito).
  function notifyUser(message) {
    const text = String(message == null ? '' : message);
    const type = /error|no se pudo|solo se|debe|ingresa|pega |formato|por favor/i.test(text) ? 'error' : 'success';
    window.MonconUI.toast(text, { type });
  }
import { db, ref, onValue, set, update, get, query, orderByChild, equalTo } from './firebase-config.js';
import { cargarStorage } from './storage-diferido.js?v=2026-12-22a';
import { consultaClavesMh, leerConCache, escuchar, TTL_LECTURA, ESTADO_HALLAZGO_ACTIVO, fusionarHallazgos } from './rtdb-lectura.js?v=2027-01-02v1';
import { guardarInstantanea } from './cache-local.js?v=2026-12-22j';
import { generateCorporatePdf, generateHallazgosDeckPdf, generateHallazgosBoletinPdf } from './pdf-diferido.js?v=2027-01-01v1';
import { limpio, b, cerrar, plural, encabezadoWa } from './wa-texto.js?v=2027-01-01v1';
import { fechaCL } from './formato-cl.js?v=2026-12-28c';
import { textoHallazgosWa } from './reportes-wa.js?v=2027-01-01v3';
import { filtrarParaPdf, opcionesPdfHallazgos, prepararLaminasHallazgosVisual, prepararBoletinTremorHallazgos, rangoPeriodo, planFotos } from './hallazgos-pdf-core.js?v=2027-01-02v1';
import { cargarFotosPdf, fotoAJpegPdf, usarOriginalesLocalesPdf } from './pdf-fotos.js?v=2027-01-02v1';
import { ensureXLSX, ensureTesseract } from './vendor-loader.js?v=2026-12-30v1';
import { miniaturaCloudinary, visorCloudinary, subirACloudinary, cloudinaryConfigurado } from './cloudinary-core.js?v=2026-12-30v1';
import { esBase64, contieneBase64, sinBase64, miniaturaDe, adjuntoSubido, adjuntoPendiente, mimeDeDataUrl, fotosPendientes, parcheMigracion } from './fotos-rtdb-core.js?v=2027-01-02v2';
import { CONFIG_PLANTA, obtenerReglasArea } from './config-planta.js?v=2026-12-30v2';
import { abrirVisorFotos } from './visor-fotos.js?v=2026-12-30v1';
import { leerLibroExcel } from './libro-excel.js?v=2026-12-28c';
import { hashCortoDeterminista, textoResumenImportacion } from './import-incremental-core.js?v=2026-12-28c';
import { generarResumenMandante } from './pancha-especialistas.js?v=2026-12-30v2';
import { esHallazgoAbierto, esHallazgoResuelto } from './umbrales-norma.js?v=2026-12-26r31';
import { calcularPrioridadRiesgo } from './paradas-core.js?v=2027-01-01v4';
import { tarjetaHallazgoHtml as tarjetaHallazgoVista } from './hallazgos-vista.js?v=2027-01-01v1';
import { ordenarHallazgos, agruparHallazgos, pasaFiltroKpi, resumenKpis, FILTROS_KPI, leerVistaGuardada, escribirVistaEnUrl, normalizarModoOrden, normalizarAgrupacion, CLAVE_ORDEN, CLAVE_AGRUPAR, estadoVisible, ESTADO_META } from './hallazgos-orden.js?v=2026-12-31h3';
import { rutaSeguimientos, idHallazgo, parcheSoloAgrega, cerrarSeguimiento } from './seguimientos-core.js?v=2027-01-01av1';
import { parcheDesdeHallazgo, parcheCierreDesdeHallazgo, parcheFinSeguimientoDesdeHallazgo } from './seguimientos-integracion-core.js?v=2027-01-01bv1';
import { leerMhDeUrl, coincideMh } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarFiltroMh, montarIrA, limpiarMhDeLaUrl } from './enlaces-equipo.js?v=2027-01-01v2';
import { normalizarFrecuencia, normalizarFechasPlan, planDeHallazgo, proximoAlMarcar, siguienteControl, proximosControles, estadoControl, resumenSeguimiento, estadoFormulario, aplicarEstadoFormulario, isoValido, MAX_FECHAS_PLAN, cicloEstandarDias } from './hallazgos-seguimiento.js?v=2027-01-01v1';

// ============================================================================
// UTILIDADES DE FECHA Y VALIDACIÓN
// ============================================================================
function formatDateLocal(dt) {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function todayISO() {
  return formatDateLocal(new Date());
}

function addDaysISO(baseStr, days) {
  let base = baseStr ? new Date(baseStr + 'T00:00:00') : new Date();
  if (isNaN(base.getTime())) base = new Date();
  base.setDate(base.getDate() + (Number(days) || 0));
  return formatDateLocal(base);
}

function isValidMhCode(code) {
  return /^MH\d{3,6}[A-Z]?$/.test(String(code || '').trim().toUpperCase());
}

const ORIGEN_LABELS = {
  TERRENO: 'Terreno',
  PLATAFORMA: 'Plataforma análisis',
  SAP: 'Aviso SAP / OM',
  EXTERNO: 'Reporte externo'
};

// Frecuencia sugerida de seguimiento según severidad (editable en pantalla y persistida en el navegador).
const FREQ_STORAGE_KEY = 'moncon_hallazgos_freq_v1';
const FREQ_DEFAULT = { CRITICA: 3, ALTA: 7, MEDIA: 15 };
let FREQ_SUGERIDA = { ...FREQ_DEFAULT };

function loadFreqConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(FREQ_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      ['CRITICA', 'ALTA', 'MEDIA'].forEach(sev => {
        const val = parseInt(raw[sev], 10);
        if (Number.isFinite(val) && val >= 1 && val <= 365) FREQ_SUGERIDA[sev] = val;
      });
    }
  } catch (err) {
    console.warn('No se pudo leer la configuración de frecuencias:', err);
  }
}

function persistFreqConfig() {
  try {
    localStorage.setItem(FREQ_STORAGE_KEY, JSON.stringify(FREQ_SUGERIDA));
  } catch (err) {
    console.warn('No se pudo guardar la configuración de frecuencias:', err);
  }
}

function freqSugerida(severidad) {
  return FREQ_SUGERIDA[severidad] || FREQ_DEFAULT.ALTA;
}

function refreshFreqHints() {
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  set('freqHintCritica', FREQ_SUGERIDA.CRITICA);
  set('freqHintAlta', FREQ_SUGERIDA.ALTA);
  set('freqHintMedia', FREQ_SUGERIDA.MEDIA);
}

function openFreqConfigModal() {
  document.getElementById('cfgFreqCritica').value = FREQ_SUGERIDA.CRITICA;
  document.getElementById('cfgFreqAlta').value = FREQ_SUGERIDA.ALTA;
  document.getElementById('cfgFreqMedia').value = FREQ_SUGERIDA.MEDIA;
  document.getElementById('freqConfigModal').classList.remove('hidden');
}

function saveFreqConfigFromModal() {
  const read = (id, fallback) => {
    const val = parseInt(document.getElementById(id).value, 10);
    return Number.isFinite(val) ? Math.max(1, Math.min(365, val)) : fallback;
  };
  FREQ_SUGERIDA = {
    CRITICA: read('cfgFreqCritica', FREQ_DEFAULT.CRITICA),
    ALTA: read('cfgFreqAlta', FREQ_DEFAULT.ALTA),
    MEDIA: read('cfgFreqMedia', FREQ_DEFAULT.MEDIA)
  };
  persistFreqConfig();
  closeModal('freqConfigModal');
  refreshFreqHints();
  showToast(`Frecuencias actualizadas: Crítica ${FREQ_SUGERIDA.CRITICA}D · Alta ${FREQ_SUGERIDA.ALTA}D · Media ${FREQ_SUGERIDA.MEDIA}D.`);
}

function resetFreqConfig(closeAfter = false) {
  FREQ_SUGERIDA = { ...FREQ_DEFAULT };
  persistFreqConfig();
  document.getElementById('cfgFreqCritica').value = FREQ_SUGERIDA.CRITICA;
  document.getElementById('cfgFreqAlta').value = FREQ_SUGERIDA.ALTA;
  document.getElementById('cfgFreqMedia').value = FREQ_SUGERIDA.MEDIA;
  refreshFreqHints();
  if (closeAfter) closeModal('freqConfigModal');
  showToast('Frecuencias restauradas a los valores por defecto.');
}

loadFreqConfig();

function origenLabel(origen) {
  return ORIGEN_LABELS[origen] || ORIGEN_LABELS.TERRENO;
}

const ORIGEN_KEYS = ['TERRENO', 'PLATAFORMA', 'SAP', 'EXTERNO'];

function emptyOrigenCounts() {
  return { TERRENO: 0, PLATAFORMA: 0, SAP: 0, EXTERNO: 0 };
}

function originSummary(counts) {
  return ORIGEN_KEYS
    .filter(k => counts && counts[k])
    .map(k => `${origenLabel(k)} ${counts[k]}`)
    .join(' · ');
}

function getSeguimientos(f) {
  return Array.isArray(f && f.seguimientos) ? f.seguimientos.filter(s => s && s.nota) : [];
}

function lastFollowup(f) {
  const list = getSeguimientos(f);
  if (!list.length) return null;
  return list.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))[0];
}

function showToast(message, isError = false) {
  window.MonconUI.toast(message, { type: isError ? 'error' : 'success' });
}

// Diccionario de equipos de Mina Los Colorados para autocompletar Área
const EQ_AREA_MAP = {"MH3121":"AR61","MH3471":"AR82","MH3479":"AR82","MH2716":"AR53","MH2717":"AR53","MH27100A":"AR61","MH27100B":"AR61","MH3410":"AR53","MH3403":"AR53","MH2793":"AR61","MH2709":"AR52","MH3411":"AR53","MH3412":"AR53","MH3421":"AR53","MH3422":"AR53","MH3423":"AR53","MH3020":"AR84","MH3321":"AR82","MH3322":"AR82","MH3323":"AR82","MH3324":"AR82","MH3003":"AR54","MH2713":"AR52","MH2728":"AR54","MH3280":"AR61","MH2726":"AR54","MH2724":"AR54","MH27155":"AR54","MH2421":"AR82","MH27203":"AR82","MH27206":"AR82","MH27207":"AR82","MH27210":"AR82","MH27153":"AR54","MH3443":"AR61","MH3442":"AR61","MH3444":"AR61","MH3445":"AR61","MH3446":"AR61","MH3447":"AR61","MH27306":"AR84","MH3448":"AR61","MH3449":"AR61","MH3450":"AR61","MH3451":"AR61","MH27138":"AR54","MH27136":"AR54","MH27144":"AR54","MH27143":"AR54","MH2702":"AR50","MH3472":"AR82","MH3473":"AR82","MH3474":"AR82","MH3475":"AR82","MH3476":"AR82","MH3477":"AR82","MH3478":"AR82","MH3480":"AR82","MH27100":"AR61","MH27101":"AR61","MH3120":"AR61","MH3481":"AR82","MH3482":"AR82","MH3483":"AR82","MH3484":"AR82","MH3485":"AR82","MH3486":"AR82","MH27501":"AR84","MH27502":"AR84","MH27504":"AR84","MH27505":"AR84","MH3103":"AR52","MH2401":"AR51","MH2701":"AR51","MH2730":"AR54","MH2727":"AR54","MH2501":"AR52","MH2708":"AR52","MH2710":"AR52","MH2712":"AR52","MH2714":"AR52","MH27141":"AR54","MH2729":"AR54","MH2798":"AR61","AR52":"AR52","AR82":"AR82","MH2720":"AR52","MH2721":"AR52","MH27401":"AR55","MH27402":"AR55","MH27403":"AR55","MH27404":"AR55","MH27405":"AR55","MH27406":"AR55","MH27407":"AR55","MH27408":"AR55","MH3141":"AR55","MH3142":"AR55","MH2741":"AR55","MH3401":"AR53","MH3402":"AR53","MH3404":"AR53","MH3405":"AR53","MH3406":"AR53","MH3407":"AR53","MH3408":"AR53","MH3409":"AR53","MH3424":"AR53","MH27133":"AR54","MH27134":"AR54","MH27135":"AR54","MH2718A":"AR49","MH2718":"AR49","MH2718B":"AR49","MH2703":"AR52","MH2704":"AR52","MH2705":"AR52","MH2706":"AR52","MH2711":"AR52","MH27204":"AR52","MH27205":"AR52","MH3102":"AR52","MH27208":"AR82","MH27211":"AR82","MH27213":"AR82","MH27214":"AR82","MH27215":"AR82","MH27216":"AR82","MH27219":"AR82","MH27220":"AR82","MH3105":"AR82","MH27302":"AR84","MH27303":"AR84","MH27304":"AR84","MH27305":"AR84","MH2790":"AR61","MH2791":"AR61","MH27310":"AR84","MH3130":"AR84","MH27150":"AR61","MH27151":"AR61","MH2780":"AR61","MH2781":"AR61","MH2782":"AR61","MH2783":"AR61","MH2785":"AR61","MH2786":"AR61","MH2787":"AR61","MH2788":"AR61","MH2715":"AR52","MH3104":"AR82","MH4044":"AR82","MH4045":"AR82","MH2784":"AR61","MH2792":"AR61","MH2794":"AR61","MH2795":"AR61","MH2796":"AR61","MH2797":"AR61","MH2799":"AR61","MH3101":"AR51","MH3413":"AR53","MH3414":"AR53","MH3415":"AR53","MH3416":"AR53","MH3417":"AR53","MH3418":"AR53","MH3419":"AR53","MH3420":"AR53","MH3002":"AR54","MH27209":"AR82","MH27212":"AR82","MH2402":"AR52","MH2502":"AR82","MH8005C":"SSEE","MH8005D":"SSEE","MH8100":"SSEE","MH27503":"AR54","MH81100":"SSEE","MH8005B":"LINEA ELECTRICA","MH4004":"AR50","MH4043":"AR82","MH8001":"SSEE","MH8004B":"LITR","MH2723":"AR54","MH8005A":"LINEA ELECTRICA","MH4041":"AR82","MH3256":"AR61","MH3257":"AR61","MH3258":"AR61","MH3259":"AR61","MH3260":"AR61","MH3261":"AR61","MH3262":"AR61","MH3263":"AR61","MH3264":"AR61","MH3265":"AR61","MH3266":"AR61","MH3267":"AR61","MH3268":"AR61","MH3269":"AR61","MH3270":"AR61","MH3271":"AR61","MH3001":"AR54","MH27137":"AR54","MH27120":"AR61","MH27148":"AR61","MH27149":"AR61","MH3212":"AR53","MH3213":"AR53","MH3216":"AR53","MH3217":"AR53","MH3218":"AR53","MH3219":"AR53","MH3220":"AR53","MH3221":"AR53","MH3222":"AR53","MH3223":"AR53","MH3252":"AR61","MH3253":"AR61","MH3254":"AR61","MH3255":"AR61","MH4042":"AR82","MH3201":"AR50","MH3202":"AR50","MH3203":"AR50","MH3204":"AR50","MH3205":"AR50","MH4001":"AR51","MH4005":"AR52","MH27142":"AR54","MH4069":"AR49","M22402":"AR52","MH3287":"AR82","MH3288":"AR82","AR55":"AR55","AR84":"AR84","AR49":"AR49","AR53":"AR53","MH3290":"AR82","MH3293":"AR82","MH3294":"AR82","MH3295":"AR82","MH3296":"AR82","MH3297":"AR82","MH3291":"AR82","MH3292":"AR82","MH3207":"AR52","MH3208":"AR52","MH3209":"AR52","MH3210":"AR52","MH3289":"AR82","MH27147":"AR61"};

// Casos reales iniciales de ejemplo basados en tus reportes MONCON
const INITIAL_FINDINGS = [
  {
    id: 'H-1001',
    area: 'AR50',
    equipo: 'MH2702',
    componente: 'Polea cola / N6',
    tecnica: 'Ultrasonido / END',
    severidad: 'CRITICA',
    aviso: 'A1 15984133',
    fechaDeteccion: '2026-11-27',
    freqDias: 3,
    proximoSeg: '2026-12-03',
    descripcion: 'Movimiento anormal en polea de cola y fisura detectada por tintas penetrantes en zona N6.',
    accion: 'Monitoreo continuo y programación de cambio en próxima parada de planta.',
    foto: '',
    estado: 'ACTIVO',
    fechaResuelto: '',
    notaCierre: ''
  },
  {
    id: 'H-1002',
    area: 'AR82',
    equipo: 'MH3323',
    componente: 'Excitatriz lado motriz (LM)',
    tecnica: 'Termografía',
    severidad: 'ALTA',
    aviso: 'A1 15984115',
    fechaDeteccion: '2026-11-28',
    freqDias: 7,
    proximoSeg: '2026-12-05',
    descripcion: 'Alza térmica en excitatriz LM (98.5 °C vs 82.3 °C lado libre) y tendencia al alza en Dynamox.',
    accion: 'Control termográfico semanal y verificación de lubricación.',
    foto: '',
    estado: 'ACTIVO',
    fechaResuelto: '',
    notaCierre: ''
  },
  {
    id: 'H-1003',
    area: 'AR52',
    equipo: 'MH2706',
    componente: 'Reductor principal',
    tecnica: 'Termografía',
    severidad: 'CRITICA',
    aviso: 'A1 15984142',
    fechaDeteccion: '2026-11-27',
    freqDias: 7,
    proximoSeg: '2026-12-04',
    descripcion: 'Temperatura de carcasa de reductor sobre 100 °C en operación plena.',
    accion: 'Revisar nivel/estado de aceite y enfriamiento.',
    foto: '',
    estado: 'ACTIVO',
    fechaResuelto: '',
    notaCierre: ''
  },
  {
    id: 'H-1004',
    area: 'AR84',
    equipo: 'MH27306',
    componente: 'Estructura / conjunto motriz',
    tecnica: 'Vibraciones',
    severidad: 'ALTA',
    aviso: '',
    fechaDeteccion: '2026-11-27',
    freqDias: 7,
    proximoSeg: '2026-12-04',
    descripcion: 'Debilidad estructural en base y vibración global al alza en espectro.',
    accion: 'Inspección de pernos de anclaje y refuerzo estructural.',
    foto: '',
    estado: 'ACTIVO',
    fechaResuelto: '',
    notaCierre: ''
  }
];

const NODE_HALLAZGOS = 'moncon_hallazgos_v4';
const LEGACY_NODE_HALLAZGOS = 'moncon_hallazgos_v3';
const NODE_HALLAZGOS_META = 'moncon_hallazgos_meta_v4';
const NODE_CICLOS_CONFIG = 'moncon_ciclos_config_v3';
let findings = [];
let ciclosConfig = {};
let editingId = null;
let resolvingId = null;
let followupId = null;
let currentPhotoBase64 = '';
let currentMediaItems = [];
const MAX_FINDING_MEDIA = 6;
const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 45;

function requireEditMode(actionLabel = 'modificar hallazgos') {
  if (window.MonconUI && typeof window.MonconUI.isEditMode === 'function' && !window.MonconUI.isEditMode()) {
    window.MonconUI.toast(`Modo solo lectura activo. Activa "Modo edición" en la barra superior para ${actionLabel}.`, { type: 'warning' });
    return false;
  }
  return true;
}
let currentTab = 'activos';
let quickFilterMode = 'ALL';
// ?mh=: la vista llega filtrada por ese equipo (desde Ciclos, el Centro 360°,
// el «¿Por qué este puntaje?» o el menú «Ir a…»); «Quitar filtro» lo limpia de la URL.
let filtroMh = (() => { try { return leerMhDeUrl(window.location.search); } catch { return ''; } })();

// Orden y agrupación de las tarjetas (js/hallazgos-orden.js): la URL manda
// (?orden=, ?agrupar=), si no lo guardado en este navegador, si no «Prioridad».
let vistaHallazgos = (() => {
  try { return leerVistaGuardada(window.location.search, window.localStorage); } catch { return { orden: 'prioridad', agrupar: 'ninguno' }; }
})();

function guardarVistaHallazgos() {
  try {
    localStorage.setItem(CLAVE_ORDEN, vistaHallazgos.orden);
    localStorage.setItem(CLAVE_AGRUPAR, vistaHallazgos.agrupar);
  } catch { /* sin almacenamiento */ }
  try {
    const q = escribirVistaEnUrl(window.location.search, vistaHallazgos);
    if (q !== window.location.search) history.replaceState(history.state, '', window.location.pathname + q + window.location.hash);
  } catch { /* sin history */ }
}

function pintarControlesVista() {
  const sel = document.getElementById('sortFilter');
  if (sel && sel.value !== vistaHallazgos.orden) sel.value = vistaHallazgos.orden;
  document.querySelectorAll('[data-agrupar]').forEach((b) => {
    const activo = b.getAttribute('data-agrupar') === vistaHallazgos.agrupar;
    b.setAttribute('aria-pressed', activo ? 'true' : 'false');
    b.setAttribute('data-activo', activo ? '1' : '0');
  });
}

function cambiarOrdenHallazgos(valor) {
  vistaHallazgos = { ...vistaHallazgos, orden: normalizarModoOrden(valor) };
  guardarVistaHallazgos();
  pintarControlesVista();
  renderAll();
}

function cambiarAgrupacionHallazgos(valor) {
  vistaHallazgos = { ...vistaHallazgos, agrupar: normalizarAgrupacion(valor) };
  guardarVistaHallazgos();
  pintarControlesVista();
  renderAll();
}

const ANALYSIS_PERIOD_KEY = 'moncon_hallazgos_period_v1';
let analysisPeriod = 'ALL';

function loadAnalysisPeriod() {
  try {
    const raw = localStorage.getItem(ANALYSIS_PERIOD_KEY);
    if (['ALL', '12', '6', '3'].includes(raw)) analysisPeriod = raw;
  } catch (err) {
    console.warn('No se pudo leer el periodo de análisis:', err);
  }
}

function setAnalysisPeriod(value) {
  analysisPeriod = ['ALL', '12', '6', '3'].includes(String(value)) ? String(value) : 'ALL';
  try {
    localStorage.setItem(ANALYSIS_PERIOD_KEY, analysisPeriod);
  } catch (err) {
    console.warn('No se pudo guardar el periodo de análisis:', err);
  }
  const sel = document.getElementById('analysisPeriod');
  if (sel) sel.value = analysisPeriod;
  renderRankingTable();
}

function analysisStartDate() {
  if (analysisPeriod === 'ALL') return '';
  const refStr = (document.getElementById('todayRefInput') || {}).value || todayISO();
  const ref = new Date(refStr + 'T00:00:00');
  const base = isNaN(ref.getTime()) ? new Date() : ref;
  const start = new Date(base.getFullYear(), base.getMonth() - (Number(analysisPeriod) - 1), 1);
  return formatDateLocal(start);
}

function analysisFindings() {
  const start = analysisStartDate();
  if (!start) return findings;
  return findings.filter(f => String(f.fechaDeteccion || '') >= start);
}

function analysisMonthCount() {
  if (analysisPeriod !== 'ALL') return Number(analysisPeriod);
  const dates = findings
    .map(f => String(f.fechaDeteccion || ''))
    .filter(d => /^\d{4}-\d{2}/.test(d))
    .sort();
  if (!dates.length) return 12;

  const first = new Date(dates[0] + 'T00:00:00');
  const refStr = (document.getElementById('todayRefInput') || {}).value || todayISO();
  const ref = new Date(refStr + 'T00:00:00');
  if (isNaN(first.getTime()) || isNaN(ref.getTime())) return 12;

  const diff = (ref.getFullYear() - first.getFullYear()) * 12 + (ref.getMonth() - first.getMonth()) + 1;
  return Math.max(1, Math.min(24, diff));
}

loadAnalysisPeriod();

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('todayRefInput').value = todayISO();
  refreshFreqHints();

  function startFirebaseData() {
    loadFindings();
    loadCiclosConfig();
  }

  if (window.MonconAuth && window.MonconAuth.user) {
    startFirebaseData();
  } else {
    document.addEventListener('moncon-auth-ready', startFirebaseData, { once: true });
  }
  try {
    if (new URLSearchParams(location.search).get('tab') === 'seguridad') {
      switchMainTab('seguridad');
    }
  } catch (e) {}
  const periodSel = document.getElementById('analysisPeriod');
  if (periodSel) periodSel.value = analysisPeriod;
  populateDatalistAndFilters();
  renderAll();

  document.getElementById('todayRefInput').addEventListener('change', renderAll);
  document.getElementById('searchInput').addEventListener('input', debounce(renderAll, 200));
  document.getElementById('areaFilter').addEventListener('change', renderAll);
  document.getElementById('origenFilter').addEventListener('change', renderAll);
  document.getElementById('sevFilter').addEventListener('change', renderAll);
  document.getElementById('techFilter').addEventListener('change', renderAll);
  const sortEl = document.getElementById('sortFilter');
  if (sortEl) sortEl.addEventListener('change', () => cambiarOrdenHallazgos(sortEl.value));
  document.querySelectorAll('[data-agrupar]').forEach((b) => b.addEventListener('click', () => cambiarAgrupacionHallazgos(b.getAttribute('data-agrupar'))));
  pintarControlesVista();
  if (vistaHallazgos.orden !== 'prioridad' || vistaHallazgos.agrupar !== 'ninguno') guardarVistaHallazgos();
  document.getElementById('importFileInput').addEventListener('change', handleImportFile);
  enlazarTarjetasHallazgo();
  const chips = document.getElementById('filtrosActivos');
  if (chips) chips.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-quitar-filtro]') : null;
    if (b) quitarFiltro(b.getAttribute('data-quitar-filtro'));
  });
});

function loadCiclosConfig() {
  // #12: una sola lectura de las claves MH (sin _ruf_rul). Esta página actualiza su
  // copia local al escribir cycleDays (syncEquipoToCiclos), no necesita tiempo real.
  const qConfigMh = consultaClavesMh(NODE_CICLOS_CONFIG);
  get(qConfigMh).then((snapshot) => {
    ciclosConfig = { ...snapshot.val(), ...ciclosConfig };
  }).catch((err) => {
    console.error('Error leyendo configuración de ciclos:', err);
  });
}

// Estado último sincronizado por id (solo equipos MH), para escribir solo lo que cambió.
let syncedById = new Map();
let migrationRunning = false;

// Lectura liviana: los ACTIVOS en vivo (índice "estado") y el histórico desde una
// copia local de 6 h compartida con el Centro de operaciones. Así abrir la bitácora
// no baja el nodo completo en cada visita.
const CLAVE_HISTORICO_HALLAZGOS = 'rtdb_hallazgos_historico';
let hallazgosHistorico = null;
let hallazgosActivos = null;

function guardarHistoricoLocal() {
  if (hallazgosHistorico) guardarInstantanea(CLAVE_HISTORICO_HALLAZGOS, hallazgosHistorico).catch(() => {});
}

async function aplicarHallazgos() {
  if (hallazgosHistorico === null || hallazgosActivos === null) return;
  const list = fusionarHallazgos(hallazgosHistorico, hallazgosActivos);
  if (list.length) {
    // Solo se conservan equipos MH; el resto se descarta de la vista.
    findings = list.filter(f => f && isValidMhCode(f.equipo));
    syncedById = new Map(findings.map(f => [f.id, JSON.stringify(f)]));
  } else {
    if (await migrateLegacyFindings()) return;
    // Los datos de ejemplo solo se cargan de forma explícita con ?demo=1.
    const demo = new URLSearchParams(window.location.search).get('demo') === '1';
    findings = demo ? [...INITIAL_FINDINGS] : [];
    syncedById = new Map(findings.map(f => [f.id, JSON.stringify(f)]));
    if (demo) {
      const updates = {};
      INITIAL_FINDINGS.forEach(f => { updates[f.id] = f; });
      update(ref(db, NODE_HALLAZGOS), updates).catch(err => notifyUser('Error al cargar datos de ejemplo: ' + err.message));
    }
  }
  populateDatalistAndFilters();
  renderAll();
  abrirHallazgoDeUrl();
}

// ?id=<hallazgo>: la ficha técnica enlaza aquí el reporte de Terreno de donde vino una foto de placa.
let hallazgoUrlAbierto = false;
function abrirHallazgoDeUrl() {
  if (hallazgoUrlAbierto) return;
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id || !findings.some(f => f.id === id)) return;
  hallazgoUrlAbierto = true;
  openFindingDetail(id);
}

function loadFindings() {
  escuchar(() => onValue(query(ref(db, NODE_HALLAZGOS), orderByChild('estado'), equalTo(ESTADO_HALLAZGO_ACTIVO)), async (snapshot) => {
    const nuevos = snapshot.val() || {};
    // Un hallazgo que deja de estar activo (lo resolvió otra persona) se lee solo, por id.
    if (hallazgosActivos && hallazgosHistorico) {
      const salieron = Object.keys(hallazgosActivos).filter(id => !(id in nuevos));
      await Promise.all(salieron.map(id => get(ref(db, `${NODE_HALLAZGOS}/${id}`))
        .then(snap => {
          if (snap.exists()) hallazgosHistorico[id] = snap.val();
          else delete hallazgosHistorico[id];
        })
        .catch(() => {})));
      if (salieron.length) guardarHistoricoLocal();
    }
    hallazgosActivos = nuevos;
    aplicarHallazgos();
  }, (err) => {
    console.error('Error sincronizando hallazgos activos con Firebase:', err);
  }));
  leerConCache({
    clave: CLAVE_HISTORICO_HALLAZGOS,
    consulta: ref(db, NODE_HALLAZGOS),
    ttlMs: TTL_LECTURA.hallazgosHistorico,
    alRecibir: (val) => {
      hallazgosHistorico = { ...val };
      aplicarHallazgos();
    },
    alError: (err) => {
      console.error('Error leyendo el histórico de hallazgos:', err);
      if (hallazgosHistorico === null) { hallazgosHistorico = {}; aplicarHallazgos(); }
    }
  });
}

// Copia única de la bitácora legada (moncon_hallazgos_v3) a registros por id.
async function migrateLegacyFindings() {
  const role = window.MonconAuth && window.MonconAuth.role;
  if (role !== 'administrador' && role !== 'analista') return false;
  if (migrationRunning) return true;
  migrationRunning = true;
  try {
    const metaSnap = await get(ref(db, NODE_HALLAZGOS_META));
    if (metaSnap.val() && metaSnap.val().migrado) return false;

    const legacySnap = await get(ref(db, LEGACY_NODE_HALLAZGOS));
    const legacy = legacySnap.val();
    const list = legacy
      ? (Array.isArray(legacy) ? legacy : Object.values(legacy)).filter(f => f && isValidMhCode(f.equipo))
      : [];

    const updates = {};
    list.forEach((f, i) => {
      const id = f.id || `H-${Date.now()}-${i}`;
      updates[id] = { ...f, id };
    });
    if (Object.keys(updates).length) await update(ref(db, NODE_HALLAZGOS), updates);
    await set(ref(db, NODE_HALLAZGOS_META), { migrado: true, origen: LEGACY_NODE_HALLAZGOS, fecha: Date.now(), registros: list.length });

    if (list.length) window.MonconAudit?.log('hallazgos', 'migracion', LEGACY_NODE_HALLAZGOS, `${list.length} registros copiados a ${NODE_HALLAZGOS}`);
    return list.length > 0;
  } catch (err) {
    console.error('Error migrando hallazgos:', err);
    notifyUser('No se pudo migrar la bitácora: ' + err.message);
    return false;
  } finally {
    migrationRunning = false;
  }
}

function saveFindings() {
  // Refuerzo: nunca guardar registros que no empiecen con MH.
  findings = findings.filter(f => f && isValidMhCode(f.equipo));
  findings.forEach(f => {
    if (!f.id) f.id = 'H-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    // Firebase no admite . # $ [ ] / en las claves.
    f.id = String(f.id).replace(/[.#$[\]/]/g, '-');
  });

  const updates = {};
  const escritos = {};
  const events = [];
  const nextIds = new Set();

  findings = findings.map(f => {
    nextIds.add(f.id);
    const prev = syncedById.get(f.id);
    if (prev === JSON.stringify(f)) return f;
    const prevObj = prev === undefined ? null : JSON.parse(prev);
    // Nunca Base64 en la RTDB: lo nuevo o cambiado pasa por la guardia (js/fotos-rtdb-core.js).
    const limpio = limpiarCambiosBase64(f, prevObj);
    if (prev === JSON.stringify(limpio)) return limpio;
    if (prevObj && contieneBase64(prevObj)) {
      // Registro antiguo que aún trae Base64 (antes de «Migrar»): solo los campos que
      // cambiaron, para no volver a escribir las fotos en Base64 que ya estaban.
      for (const k of new Set([...Object.keys(prevObj), ...Object.keys(limpio)])) {
        if (JSON.stringify(prevObj[k]) === JSON.stringify(limpio[k])) continue;
        updates[`${limpio.id}/${k}`] = limpio[k] === undefined ? null : limpio[k];
      }
    } else {
      updates[limpio.id] = limpio;
    }
    escritos[limpio.id] = limpio;
    events.push(prevObj === null
      ? { tipo: 'crear', nuevo: limpio }
      : { tipo: 'modificar', previo: prevObj, nuevo: limpio });
    return limpio;
  });

  syncedById.forEach((prevJson, id) => {
    if (nextIds.has(id)) return;
    updates[id] = null;
    escritos[id] = null;
    events.push({ tipo: 'eliminar', previo: JSON.parse(prevJson) });
  });

  if (!events.length) return;

  const nextMap = new Map(findings.map(f => [f.id, JSON.stringify(f)]));
  update(ref(db, NODE_HALLAZGOS), updates)
    .then(() => {
      syncedById = nextMap;
      // La copia local del histórico queda al día con lo que esta página escribió.
      if (hallazgosHistorico) {
        Object.entries(escritos).forEach(([id, val]) => {
          if (val === null) delete hallazgosHistorico[id];
          else hallazgosHistorico[id] = val;
        });
        guardarHistoricoLocal();
      }
      auditFindingEvents(events);
    })
    .catch(err => notifyUser('Error al sincronizar con Firebase: ' + err.message));
}

// Quita el Base64 de lo nuevo o cambiado (todo el registro si es nuevo). Lo que ya
// estaba igual en la base no se toca: lo limpia «Revisar fotos» (solo administrador).
function limpiarCambiosBase64(f, prevObj) {
  let quitadas = [];
  let out = f;
  for (const k of Object.keys(f)) {
    if (prevObj && JSON.stringify(prevObj[k]) === JSON.stringify(f[k])) continue;
    const r = sinBase64(f[k]);
    if (!r.quitadas.length) continue;
    if (out === f) out = { ...f };
    out[k] = r.valor;
    quitadas = quitadas.concat(r.quitadas.map((q) => (q ? `${k}/${q}` : k)));
  }
  if (quitadas.length) console.warn(`[hallazgos] ${f.id}: se quitaron ${quitadas.length} campo(s) en Base64 antes de escribir:`, quitadas.join(', '));
  return out;
}

function auditFindingEvents(events) {
  if (!window.MonconAudit) return;
  if (events.length > 25) {
    window.MonconAudit.log('hallazgos', 'lote', 'bitácora', `${events.length} cambios sincronizados en lote`);
    return;
  }
  events.forEach(ev => {
    const r = ev.nuevo || ev.previo;
    const entidad = `${r.id} · ${r.equipo || ''}`;
    let detalle = String(r.descripcion || '');
    if (ev.tipo === 'modificar' && estadoVisible(ev.previo) !== estadoVisible(ev.nuevo)) {
      detalle = `Estado ${ESTADO_META[estadoVisible(ev.previo)].etiqueta} → ${ESTADO_META[estadoVisible(ev.nuevo)].etiqueta}`;
    } else if (ev.tipo === 'modificar' && ev.previo.estado !== ev.nuevo.estado) {
      detalle = `Estado ${ev.previo.estado || '—'} → ${ev.nuevo.estado || '—'}`;
    }
    window.MonconAudit.log('hallazgos', ev.tipo, entidad, detalle);
  });
}

function populateDatalistAndFilters() {
  const eqKeys = Object.keys(EQ_AREA_MAP).filter(k => k.startsWith('MH')).sort();
  document.getElementById('eqList').innerHTML = eqKeys.map(eq => `<option value="${eq}">${EQ_AREA_MAP[eq]}</option>`).join('');

  const areas = Array.from(new Set([
    ...Object.values(EQ_AREA_MAP),
    ...findings.map(f => f.area)
  ].filter(Boolean))).sort();

  const areaSel = document.getElementById('areaFilter');
  const prev = areaSel.value;
  areaSel.innerHTML = '<option value="ALL">Todas las áreas</option>' + areas.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
  if (areas.includes(prev)) areaSel.value = prev;
}

function autoFillArea(val) {
  const eq = val.trim().toUpperCase();
  if (EQ_AREA_MAP[eq]) {
    document.getElementById('fArea').value = EQ_AREA_MAP[eq];
  }
}

// ============================================================================
// RENDERIZADO PRINCIPAL
// ============================================================================
function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}
function renderAll() {
  // Refuerzo final: la vista nunca muestra ni cuenta equipos que no sean MH.
  findings = findings.filter(f => f && isValidMhCode(f.equipo));
  const todayStr = document.getElementById('todayRefInput').value || todayISO();
  const activos = findings.filter((f) => esHallazgoAbierto(f));
  const resueltos = findings.filter((f) => esHallazgoResuelto(f));

  // KPI compactos (hallazgos-orden.js → resumenKpis); cada uno es un filtro rápido.
  const k = resumenKpis(findings, todayStr);
  const fijar = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  fijar('kpiActivos', k.abiertos);
  fijar('kpiCriticos', k.criticosAbiertos);
  fijar('kpiSeguimiento', k.enSeguimiento);
  fijar('kpiCerradosMes', k.cerradosMes);
  fijar('kpiEdadProm', k.edadPromedio == null ? '—' : `${k.edadPromedio} d`);

  document.getElementById('badgeActivosCount').textContent = activos.length;
  document.getElementById('badgeResueltosCount').textContent = resueltos.length;

  renderActivosCards(findings, todayStr);
  renderHistoricoTable(resueltos);
  renderRankingTable();
}

function applyCommonFilters(list) {
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  const area = document.getElementById('areaFilter').value;
  const origen = document.getElementById('origenFilter').value;
  const sev = document.getElementById('sevFilter').value;
  const tech = document.getElementById('techFilter').value;
  const todayStr = document.getElementById('todayRefInput').value || todayISO();

  return list.filter(f => {
    if (filtroMh && !coincideMh(f.equipo, filtroMh)) return false;
    if (area !== 'ALL' && f.area !== area) return false;
    if (origen !== 'ALL' && (f.origen || 'TERRENO') !== origen) return false;
    if (sev !== 'ALL' && f.severidad !== sev) return false;
    if (tech !== 'ALL' && f.tecnica !== tech) return false;


    if (q) {
      const segs = getSeguimientos(f).map(s => s.nota).join(' ');
      const hay = `${f.equipo} ${f.area} ${f.componente} ${f.descripcion} ${f.aviso} ${f.accion} ${f.notaCierre} ${origenLabel(f.origen || 'TERRENO')} ${segs}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// Chips de filtros activos (búsqueda, selects y KPI) con «Limpiar», más el conteo.
const CHIP_FILTRO = 'inline-flex min-h-11 items-center gap-1.5 rounded-md bg-gray-50 px-2.5 text-xs font-medium text-gray-900 ring-1 ring-inset ring-gray-500/30 hover:bg-gray-100 dark:bg-gray-400/10 dark:text-gray-300 dark:ring-gray-400/20 dark:hover:bg-gray-400/20 sm:min-h-8';
function filtrosActivosLista() {
  const lista = [];
  const q = (document.getElementById('searchInput') || {}).value || '';
  if (q.trim()) lista.push({ clave: 'searchInput', texto: `Búsqueda: «${q.trim()}»` });
  for (const [id, nombre] of [['areaFilter', 'Área'], ['origenFilter', 'Origen'], ['sevFilter', 'Criticidad'], ['techFilter', 'Técnica']]) {
    const el = document.getElementById(id);
    if (el && el.value && el.value !== 'ALL') {
      const opt = el.options[el.selectedIndex];
      lista.push({ clave: id, texto: `${nombre}: ${opt ? opt.textContent.trim() : el.value}` });
    }
  }
  if (quickFilterMode !== 'ALL' && quickFilterMode !== 'ABIERTOS' && FILTROS_KPI[quickFilterMode]) lista.push({ clave: 'kpi', texto: FILTROS_KPI[quickFilterMode] });
  return lista;
}

function pintarFiltrosActivos(visibles, total) {
  const cont = document.getElementById('filtrosActivos');
  const conteo = document.getElementById('conteoHallazgos');
  if (conteo) conteo.textContent = visibles === total ? `${total} hallazgo${total === 1 ? '' : 's'}` : `${visibles} de ${total}`;
  document.querySelectorAll('[data-kpi]').forEach((b) => {
    const f = b.getAttribute('data-kpi');
    const activo = f === 'ANTIGUOS'
      ? vistaHallazgos.orden === 'antiguos' && (quickFilterMode === 'ALL' || quickFilterMode === 'ABIERTOS')
      : f === quickFilterMode;
    b.setAttribute('aria-pressed', activo ? 'true' : 'false');
  });
  pintarFiltroEquipo(cont);
  if (!cont) return;
  const lista = filtrosActivosLista();
  cont.classList.toggle('hidden', !lista.length);
  cont.classList.toggle('flex', lista.length > 0);
  cont.innerHTML = lista.map((c) => `<button type="button" class="${CHIP_FILTRO}" data-quitar-filtro="${escapeHtml(c.clave)}" aria-label="Quitar filtro ${escapeHtml(c.texto)}">${escapeHtml(c.texto)}<i class="fa-solid fa-xmark text-gray-500 dark:text-gray-400" aria-hidden="true"></i></button>`).join('')
    + (lista.length ? `<button type="button" data-quitar-filtro="todos" class="inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-400/10 sm:min-h-8"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i>Limpiar</button>` : '');
}

// Aviso «Filtrado por MHxxxx» + menú «Ir a…» del equipo, sobre los chips de filtros.
function pintarFiltroEquipo(cont) {
  const host = cont || document.getElementById('activosGrid');
  if (!host) return;
  const aviso = montarFiltroMh(host, filtroMh, () => { filtroMh = ''; renderAll(); }, { id: 'hallFiltroMh', donde: 'antes' });
  montarIrA(aviso, filtroMh, { id: 'hallIrA', donde: 'despues', actual: 'hallazgos', clase: 'no-print' });
}

function quitarFiltro(clave) {
  const limpiar = (id) => { const el = document.getElementById(id); if (el) el.value = id === 'searchInput' ? '' : 'ALL'; };
  if (clave === 'todos') {
    ['searchInput', 'areaFilter', 'origenFilter', 'sevFilter', 'techFilter'].forEach(limpiar);
    quickFilterMode = 'ALL';
    if (filtroMh) { filtroMh = ''; limpiarMhDeLaUrl(); }
  } else if (clave === 'kpi') {
    quickFilterMode = 'ALL';
  } else {
    limpiar(clave);
  }
  renderAll();
}

function renderActivosCards(todos, todayStr) {
  // La vista de tarjetas muestra los abiertos; el filtro rápido (KPI) puede
  // pedir otro conjunto (p. ej. cerrados este mes). Orden y grupos: hallazgos-orden.js
  const base = todos.filter((f) => pasaFiltroKpi(f, quickFilterMode, todayStr));
  const filtered = applyCommonFilters(base);
  const grupos = agruparHallazgos(filtered, vistaHallazgos.agrupar, vistaHallazgos.orden);
  pintarFiltrosActivos(filtered.length, base.length);

  const grid = document.getElementById('activosGrid');
  if (filtered.length === 0) {
    const cerrados = quickFilterMode === 'CERRADOS_MES';
    grid.innerHTML = `
      <div class="col-span-full rounded-lg border border-gray-200 bg-white p-8 text-center shadow-xs dark:border-gray-800 dark:bg-[#090E1A] space-y-2">
        <i class="fa-solid fa-circle-check text-3xl text-emerald-700 dark:text-emerald-400" aria-hidden="true"></i>
        <p class="text-sm font-semibold text-gray-900 dark:text-gray-50">${cerrados ? 'No hay hallazgos cerrados este mes con estos filtros' : 'No hay condiciones activas con los filtros seleccionados'}</p>
        <p class="text-xs text-gray-600 dark:text-gray-400">Usa «Limpiar» para ver todo, «Nuevo hallazgo» para registrar uno o revisa el Histórico de resueltos.</p>
      </div>`;
    return;
  }

  const tarjetasHtml = (lista) => lista.map((f) => tarjetaHallazgoHtml(f, todayStr)).join('');
  if (vistaHallazgos.agrupar === 'ninguno') {
    grid.innerHTML = tarjetasHtml(grupos[0].items);
    return;
  }
  grid.innerHTML = grupos.map((g) => `
    <section class="col-span-full space-y-2" aria-label="${escapeHtml(g.titulo)}">
      <div role="heading" aria-level="3" class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b border-gray-200 pb-1.5 text-sm font-semibold text-gray-900 dark:border-gray-800 dark:text-gray-50">
        <span class="mono">${escapeHtml(g.titulo)}</span>
        <span class="text-xs font-normal text-gray-600 dark:text-gray-400">${g.total} hallazgo${g.total === 1 ? '' : 's'}${g.abiertos !== g.total ? ` · ${g.abiertos} abierto${g.abiertos === 1 ? '' : 's'}` : ''}${g.criticos ? ` · <span class="font-semibold text-red-700 dark:text-red-400">${g.criticos} crítico${g.criticos === 1 ? '' : 's'}</span>` : ''}</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">${tarjetasHtml(g.items)}</div>
    </section>`).join('');
}

function tarjetaHallazgoHtml(f, todayStr) {
  return tarjetaHallazgoVista(f, {
    hoy: todayStr,
    fotos: fotosDeHallazgo(f),
    miniatura: miniaturaCloudinary,
    totalEquipo: findings.filter((x) => x.equipo === f.equipo).length,
    // P1–P3: severidad × criticidad de proceso (paradas-core), como antes en la tarjeta
    prioridad: calcularPrioridadRiesgo(f.severidad, f.criticidadProceso || 'B')
  });
}

// Tarjetas: un solo manejador para toda la grilla (clic en la tarjeta = detalle;
// menú ⋮ con las acciones secundarias; Escape o clic afuera cierra el menú).
function cerrarMenusHallazgo(excepto = null) {
  document.querySelectorAll('#activosGrid [data-menu-toggle][aria-expanded="true"]').forEach((b) => {
    if (b === excepto) return;
    b.setAttribute('aria-expanded', 'false');
    const m = b.nextElementSibling;
    if (m) m.hidden = true;
  });
}

function accionTarjetaHallazgo(accion, f) {
  const id = f.id;
  switch (accion) {
    case 'detalle': return openFindingDetail(id);
    case 'fotos': return openPhotoViewer(id);
    case 'historial': return openEquipmentHistory(f.equipo);
    case 'mandante': return copiarResumenMandanteHallazgo(id);
    case 'seguimiento': return openFollowupModal(id);
    case 'posponer': return postponeFollowup(id);
    case 'editar': return openEditFindingModal(id);
    case 'resolver': return openResolveModal(id);
    case 'reabrir': return reopenFinding(id);
    default: return undefined;
  }
}

function enlazarTarjetasHallazgo() {
  const grid = document.getElementById('activosGrid');
  if (!grid || grid.dataset.enlazado === '1') return;
  grid.dataset.enlazado = '1';
  grid.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const art = t.closest('article[data-hallazgo-id]');
    if (!art) return;
    const f = findings.find((x) => String(x.id) === art.getAttribute('data-hallazgo-id'));
    if (!f) return;
    const toggle = t.closest('[data-menu-toggle]');
    if (toggle) {
      e.stopPropagation();
      const abrir = toggle.getAttribute('aria-expanded') !== 'true';
      cerrarMenusHallazgo(toggle);
      toggle.setAttribute('aria-expanded', abrir ? 'true' : 'false');
      const menu = toggle.nextElementSibling;
      if (menu) {
        menu.hidden = !abrir;
        if (abrir) { const primero = menu.querySelector('[role="menuitem"]'); if (primero) primero.focus(); }
      }
      return;
    }
    if (t.closest('a[href]')) return;
    if (t.closest('[role="menu"]') && !t.closest('[data-accion]')) return;
    const btn = t.closest('[data-accion]');
    cerrarMenusHallazgo();
    if (btn && btn.getAttribute('data-moncon-write') === '1' && !requireEditMode()) return;
    accionTarjetaHallazgo(btn ? btn.getAttribute('data-accion') : 'detalle', f);
  });
  grid.addEventListener('keydown', (e) => {
    const menu = e.target instanceof Element ? e.target.closest('[role="menu"]') : null;
    if (e.key === 'Escape') {
      const abierto = grid.querySelector('[data-menu-toggle][aria-expanded="true"]');
      cerrarMenusHallazgo();
      if (abierto) abierto.focus();
      return;
    }
    if (!menu || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const items = [...menu.querySelectorAll('[role="menuitem"]')].filter((el) => el.offsetParent !== null);
    const i = items.indexOf(document.activeElement);
    const sig = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    if (sig) sig.focus();
  });
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('#activosGrid [role="menu"], #activosGrid [data-menu-toggle]')) cerrarMenusHallazgo();
  });
}

function openFindingDetail(id) {
  const f = findings.find(x => x.id === id);
  if (!f) return;

  const freq = Math.max(1, Math.min(365, Number(f.freqDias) || 7));
  const totalHistEq = findings.filter(x => x.equipo === f.equipo).length;
  const sevBadge = f.severidad === 'CRITICA'
    ? '<span class="px-2 py-0.5 rounded-sm bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold">🔴 CRÍTICA</span>'
    : (f.severidad === 'ALTA'
      ? '<span class="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-700 border border-amber-300 text-[10px] font-bold">🟠 ALTA</span>'
      : '<span class="mp-chip mp-chip--caution text-[10px]">MEDIA</span>');
  // Estado visible: Abierto / En seguimiento (marcado a mano) / Cerrado
  const hoyDet = document.getElementById('todayRefInput').value || todayISO();
  const abiertoDet = esHallazgoAbierto(f);
  const seg = resumenSeguimiento(f, hoyDet);
  const ctrlDet = abiertoDet ? estadoControl(f.proximoSeg, hoyDet) : '';
  const estadoBadge = !abiertoDet
    ? '<span class="px-2 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold">CERRADO</span>'
    : (seg.activo
      ? `<span data-estado="seguimiento" class="px-2 py-0.5 rounded-sm bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold">EN SEGUIMIENTO · ${escapeHtml(seg.frecuenciaTexto)}</span>`
      : '<span data-estado="abierto" class="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-700 border border-amber-200 text-[10px] font-bold">ABIERTO</span>');

  const seguimientos = getSeguimientos(f).slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  const seguimientosHtml = seguimientos.length
    ? seguimientos.map(s => `
        <div class="border-l-2 border-sky-200 pl-2.5 py-0.5">
          <div class="text-[10px] font-bold text-slate-700 mono">${escapeHtml(s.fecha)}${s.proximo ? ` <span class="font-normal text-slate-400">· próx. ${escapeHtml(s.proximo)}</span>` : ''}</div>
          <div class="text-[11px] text-slate-600">${escapeHtml(s.nota)}</div>
        </div>
      `).join('')
    : '<p class="text-[11px] text-slate-500">Sin seguimientos registrados aún.</p>';

  const mediaAdjuntos = Array.isArray(f.adjuntos) ? f.adjuntos.filter((a) => a && (a.url || a.thumbUrl)) : [];
  let photoHtml = '';
  if (mediaAdjuntos.length) {
    photoHtml = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        ${mediaAdjuntos.map((a) => (
          a.tipo === 'video'
            ? `<div class="rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                 <video controls preload="metadata" ${a.thumbUrl ? `poster="${escapeHtml(a.thumbUrl)}"` : ''} class="w-full max-h-56 object-contain">
                   <source src="${escapeHtml(a.url)}" type="${escapeHtml(a.mimeType || 'video/mp4')}" />
                 </video>
               </div>`
            : `<button type="button" onclick="openPhotoViewer(${jsArg(f.id)}, ${jsArg(a.url || a.thumbUrl)})" class="block w-full" aria-label="Ver foto de ${escapeHtml(f.equipo)} en grande">
                 <img src="${escapeHtml(miniaturaCloudinary(a.url || a.thumbUrl))}" loading="lazy" decoding="async" class="w-full h-44 object-cover rounded-xl border border-slate-200 hover:opacity-95" alt="Evidencia ${escapeHtml(f.equipo)}" />
               </button>`
        )).join('')}
      </div>
    `;
  } else if (f.foto) {
    photoHtml = `<img src="${escapeHtml(miniaturaCloudinary(f.foto))}" loading="lazy" decoding="async" onclick="openPhotoViewer(${jsArg(f.id)})" class="w-full max-h-64 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-95" alt="Evidencia ${escapeHtml(f.equipo)}" />`;
  } else if (!fotosPendientes(f)) {
    photoHtml = `<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500"><i class="fa-solid fa-camera mr-1.5"></i>Sin fotos ni videos adjuntos</div>`;
  }
  if (fotosPendientes(f)) {
    photoHtml += `<p class="mt-2 rounded-xl border border-dashed border-amber-300 bg-amber-50 p-3 text-center text-xs text-amber-900" data-fotos-pendientes="${fotosPendientes(f)}"><i class="fa-solid fa-cloud-arrow-up mr-1.5"></i>${fotosPendientes(f)} foto(s) pendiente(s) de subir: están en el teléfono o navegador que las tomó y se suben solas al volver la conexión.</p>`;
  }

  const actions = abiertoDet
    ? `
      <button onclick="postponeFindingFromDetail(${jsArg(f.id)})" class="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-semibold"><i class="fa-solid fa-forward-step mr-1"></i>+${freq}d</button>
      <button onclick="followupFindingFromDetail(${jsArg(f.id)})" class="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-semibold"><i class="fa-solid fa-notes-medical mr-1"></i>Seguimiento</button>
      <button onclick="resolveFindingFromDetail(${jsArg(f.id)})" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"><i class="fa-solid fa-check mr-1"></i>Resolver</button>
    `
    : `
      <button onclick="reopenFindingFromDetail(${jsArg(f.id)})" class="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-semibold"><i class="fa-solid fa-rotate-left mr-1"></i>Reabrir</button>
    `;

  const fechaDetCL = fechaCL(f.fechaDeteccion, f.fechaDeteccion || '—');
  const proxSegCL = f.proximoSeg ? fechaCL(f.proximoSeg, f.proximoSeg) : '—';
  document.getElementById('findingDetailTitle').textContent = `${f.equipo} · ${f.area}`;
  document.getElementById('findingDetailSub').textContent = `${f.componente} · ${f.tecnica} · ${origenLabel(f.origen || 'TERRENO')} · Detectado ${fechaDetCL}`;

  document.getElementById('findingDetailBody').innerHTML = `
    <div class="flex flex-wrap items-center gap-2">
      ${sevBadge}
      ${estadoBadge}
      ${f.aviso ? `<span class="px-2 py-0.5 rounded-sm bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold mono">${escapeHtml(f.aviso)}</span>` : ''}
      ${f.syncCiclos !== false ? `<span class="px-2 py-0.5 rounded-sm bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-semibold"><i class="fa-solid fa-arrows-rotate mr-1"></i>Ciclos ${freq}D</span>` : ''}
    </div>

    ${photoHtml}

    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
      <div class="rounded-lg bg-sky-50 border border-sky-200 py-2">
        <div class="text-sm font-extrabold text-sky-700 mono">${escapeHtml(fechaDetCL)}</div>
        <div class="text-[9px] uppercase font-semibold text-sky-700/80">Detección</div>
      </div>
      <div data-control="${ctrlDet}" class="rounded-lg ${ctrlDet === 'vencido' ? 'bg-red-50 border-red-200' : 'bg-purple-50 border-purple-200'} border py-2">
        <div class="text-sm font-extrabold ${ctrlDet === 'vencido' ? 'text-red-700' : 'text-purple-700'} mono">${escapeHtml(proxSegCL)}</div>
        <div class="text-[9px] uppercase font-semibold ${ctrlDet === 'vencido' ? 'text-red-700' : 'text-purple-700/80'}">${ctrlDet === 'vencido' ? 'Control vencido' : 'Próximo control'}</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-sm font-extrabold text-slate-700 mono">cada ${freq} d</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Frecuencia</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-sm font-extrabold text-slate-700 mono">${totalHistEq}</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Registros equipo</div>
      </div>
    </div>

    <div>
      <h4 class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1">Título / componente</h4>
      <p class="text-xs font-bold text-slate-900 dark:text-slate-50 leading-relaxed">${escapeHtml([f.componente || 'General', f.modoFalla || f.tecnica].filter(Boolean).join(' · '))}</p>
    </div>

    <div>
      <h4 class="text-[10px] uppercase tracking-wider font-bold text-sky-800 dark:text-sky-300 mb-1">Análisis del hallazgo</h4>
      <p class="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">${escapeHtml(f.descripcion)}</p>
    </div>

    ${f.accion ? `<div><h4 class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1">Recomendación / acción técnica</h4><p class="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 leading-relaxed">${escapeHtml(f.accion)}</p></div>` : ''}

    ${f.estado === 'RESUELTO' && f.notaCierre ? `<div><h4 class="text-[10px] uppercase tracking-wider font-bold text-emerald-700 mb-1">Cierre (${escapeHtml(f.fechaResuelto || '')})</h4><p class="text-[11px] text-emerald-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 leading-relaxed">${escapeHtml(f.notaCierre)}</p></div>` : ''}

    ${(f.valorAntes || f.valorDespues || f.fallaEvitada !== undefined) ? `
      <div class="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
        <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500">Verificación As-Found → As-Left &amp; ROI</div>
        <div class="flex flex-wrap items-center gap-3 mono">
          <span>Antes: <strong>${escapeHtml(f.valorAntes || '—')}</strong></span>
          <span>→</span>
          <span>Después: <strong class="text-emerald-700">${escapeHtml(f.valorDespues || '—')}</strong></span>
          ${f.fallaEvitada ? `<span class="mp-chip mp-chip--ok text-[10px]">Falla evitada · ${Number(f.horasEvitadas || 0)} h</span>` : ''}
        </div>
      </div>
    ` : ''}

    ${seg.activo && seg.proximos.length ? `<div data-plan-seguimiento>
      <h4 class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1">Plan de seguimiento · ${escapeHtml(seg.frecuenciaTexto)}</h4>
      <p class="text-xs text-slate-700 dark:text-slate-300">Próximos controles: <span class="mono font-semibold">${seg.proximos.map((d) => escapeHtml(fechaCL(d, d))).join(' · ')}</span>${seg.fechas.length ? ` <span class="text-slate-500">(${seg.fechas.length} fecha${seg.fechas.length === 1 ? '' : 's'} puntual${seg.fechas.length === 1 ? '' : 'es'})</span>` : ''}</p>
    </div>` : ''}

    <div>
      <h4 class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1.5">Memoria de seguimiento (${seguimientos.length})</h4>
      <div class="space-y-2 max-h-48 overflow-y-auto pr-1">${seguimientosHtml}</div>
    </div>

    <div class="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
      <a href="./centro-operaciones.html?mh=${encodeURIComponent(f.equipo)}" class="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-semibold"><i class="fa-solid fa-satellite-dish mr-1"></i>Centro 360°</a>
      <button onclick="copiarResumenMandanteHallazgo(${jsArg(f.id)})" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"><i class="fa-regular fa-copy mr-1"></i>Resumen mandante</button>
      <button onclick="openEquipmentHistory(${jsArg(f.equipo)})" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"><i class="fa-solid fa-clock-rotate-left mr-1"></i>Historial equipo</button>
      <button onclick="editFindingFromDetail(${jsArg(f.id)})" data-roles="administrador,analista" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"><i class="fa-solid fa-pen mr-1"></i>Editar</button>
      <span data-roles="administrador,analista" class="contents">${actions}</span>
      <button onclick="closeModal('findingDetailModal')" class="px-3 py-1.5 rounded-lg text-xs bg-slate-100 text-slate-500">Cerrar</button>
    </div>
  `;

  document.getElementById('findingDetailModal').classList.remove('hidden');
}

function editFindingFromDetail(id) {
  closeModal('findingDetailModal');
  openEditFindingModal(id);
}

function followupFindingFromDetail(id) {
  closeModal('findingDetailModal');
  openFollowupModal(id);
}

function postponeFindingFromDetail(id) {
  closeModal('findingDetailModal');
  postponeFollowup(id);
}

function resolveFindingFromDetail(id) {
  closeModal('findingDetailModal');
  openResolveModal(id);
}

function reopenFindingFromDetail(id) {
  closeModal('findingDetailModal');
  reopenFinding(id);
}

function renderHistoricoTable(resueltos) {
  const filtered = applyCommonFilters(resueltos);
  filtered.sort((a, b) => (b.fechaResuelto || '').localeCompare(a.fechaResuelto || ''));

  const tbody = document.getElementById('historicoTableBody');
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="py-8 text-center text-slate-500">Aún no hay hallazgos marcados como resueltos en esta vista.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(f => `
    <tr class="hover:bg-slate-100 transition">
      <td class="py-2.5 px-3.5">
        ${f.foto
          ? `<img src="${escapeHtml(miniaturaCloudinary(f.foto))}" loading="lazy" decoding="async" onclick="openPhotoViewer(${jsArg(f.id)})" class="w-12 h-10 object-cover rounded-sm border border-slate-200 cursor-pointer hover:scale-110 transition" />`
          : '<span class="text-slate-500 text-[10px]">Sin foto</span>'}
      </td>
      <td class="py-2.5 px-3 font-semibold text-slate-500 mono">${escapeHtml(f.area)}</td>
      <td class="py-2.5 px-3">
        <button onclick="openEquipmentHistory(${jsArg(f.equipo)})" class="font-bold text-slate-900 hover:text-blue-600 mono underline decoration-slate-300">${escapeHtml(f.equipo)}</button>
      </td>
      <td class="py-2.5 px-3 text-amber-700 font-medium">${escapeHtml(f.componente)}</td>
      <td class="py-2.5 px-3 text-slate-500">${escapeHtml(f.tecnica)}</td>
      <td class="py-2.5 px-3 max-w-[240px] truncate text-slate-500" title="${escapeHtml(f.descripcion)}">${escapeHtml(f.descripcion)}</td>
      <td class="py-2.5 px-3 mono text-slate-500 whitespace-nowrap">${escapeHtml(f.fechaDeteccion)}</td>
      <td class="py-2.5 px-3 mono text-emerald-700 font-bold whitespace-nowrap">${escapeHtml(f.fechaResuelto)}</td>
      <td class="py-2.5 px-3 max-w-[240px] truncate text-emerald-200/90" title="${escapeHtml(f.notaCierre)}">${escapeHtml(f.notaCierre)}</td>
      <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-1" data-roles="administrador,analista">
        <button onclick="reopenFinding(${jsArg(f.id)})" title="Reabrir condición (volver a Activos)" class="px-2 py-1 rounded-sm bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px]">
          <i class="fa-solid fa-rotate-left"></i>
        </button>
        <button onclick="deleteFinding(${jsArg(f.id)})" title="Eliminar registro" class="px-2 py-1 rounded-sm bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px]">
          <i class="fa-solid fa-trash"></i>
        </button>
      </td>
    </tr>
  `).join('');
}

function buildEquipmentRanking(list = findings) {
  const map = new Map();
  for (const f of list) {
    if (!map.has(f.equipo)) {
      map.set(f.equipo, {
        equipo: f.equipo,
        area: f.area,
        total: 0,
        activos: 0,
        resueltos: 0,
        criticos: 0,
        criticosActivos: 0,
        ultimo: '',
        origenes: emptyOrigenCounts(),
        componentes: {},
        tecnicas: {}
      });
    }
    const item = map.get(f.equipo);
    item.total++;
    if (f.estado === 'ACTIVO') item.activos++;
    else item.resueltos++;
    if (f.severidad === 'CRITICA') {
      item.criticos++;
      if (f.estado === 'ACTIVO') item.criticosActivos++;
    }
    if (String(f.fechaDeteccion || '') > item.ultimo) item.ultimo = f.fechaDeteccion || '';
    item.origenes[f.origen || 'TERRENO']++;

    const comp = f.componente || 'General';
    item.componentes[comp] = (item.componentes[comp] || 0) + 1;
    item.tecnicas[f.tecnica] = (item.tecnicas[f.tecnica] || 0) + 1;
  }

  return Array.from(map.values())
    .map(item => ({
      ...item,
      tasaResolucion: item.total ? Math.round((item.resueltos / item.total) * 100) : 0
    }))
    .sort((a, b) => b.total - a.total || b.activos - a.activos);
}

function buildAreaSummary(list = findings) {
  const map = new Map();
  for (const f of list) {
    const area = f.area || 'SIN ÁREA';
    if (!map.has(area)) {
      map.set(area, {
        area,
        total: 0,
        activos: 0,
        resueltos: 0,
        criticos: 0,
        criticosActivos: 0,
        origenes: emptyOrigenCounts(),
        equipos: new Map(),
        componentes: new Map()
      });
    }
    const item = map.get(area);
    item.total++;
    if (f.estado === 'ACTIVO') item.activos++;
    else item.resueltos++;
    if (f.severidad === 'CRITICA') {
      item.criticos++;
      if (f.estado === 'ACTIVO') item.criticosActivos++;
    }
    item.origenes[f.origen || 'TERRENO']++;
    item.equipos.set(f.equipo, (item.equipos.get(f.equipo) || 0) + 1);
    const comp = f.componente || 'General';
    item.componentes.set(comp, (item.componentes.get(comp) || 0) + 1);
  }

  return Array.from(map.values()).map(item => {
    const topEq = Array.from(item.equipos.entries()).sort((a, b) => b[1] - a[1])[0] || ['—', 0];
    const topComp = Array.from(item.componentes.entries()).sort((a, b) => b[1] - a[1])[0] || ['—', 0];
    return {
      area: item.area,
      total: item.total,
      activos: item.activos,
      resueltos: item.resueltos,
      criticos: item.criticos,
      criticosActivos: item.criticosActivos,
      origenes: item.origenes,
      tasaResolucion: item.total ? Math.round((item.resueltos / item.total) * 100) : 0,
      equiposCount: item.equipos.size,
      topEquipo: topEq[0],
      topEquipoN: topEq[1],
      topComponente: topComp[0],
      topComponenteN: topComp[1]
    };
  }).sort((a, b) => b.total - a.total || b.activos - a.activos);
}

const MONTH_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function monthKey(dateStr) {
  const s = String(dateStr || '');
  return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : '';
}

function buildMonthlyTrend(months = 6, list = null) {
  const source = Array.isArray(list) ? list : findings;
  const refStr = (document.getElementById('todayRefInput') || {}).value || todayISO();
  const ref = new Date(refStr + 'T00:00:00');
  const base = isNaN(ref.getTime()) ? new Date() : ref;
  const buckets = [];

  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    buckets.push({
      key,
      label: MONTH_LABELS[d.getMonth()],
      year: d.getFullYear(),
      detectados: 0,
      resueltos: 0,
      activos: 0,
      criticos: 0
    });
  }

  const map = new Map(buckets.map(b => [b.key, b]));
  for (const f of source) {
    const detectBucket = map.get(monthKey(f.fechaDeteccion));
    if (detectBucket) {
      detectBucket.detectados++;
      if (f.estado === 'ACTIVO') detectBucket.activos++;
      if (f.severidad === 'CRITICA') detectBucket.criticos++;
    }
    if (f.estado === 'RESUELTO') {
      const resolveBucket = map.get(monthKey(f.fechaResuelto));
      if (resolveBucket) resolveBucket.resueltos++;
    }
  }

  return buckets;
}

function buildTechniqueSummary(list = findings) {
  const map = new Map();
  for (const f of list) {
    const tecnica = f.tecnica || 'Sin técnica';
    if (!map.has(tecnica)) {
      map.set(tecnica, { tecnica, total: 0, activos: 0, resueltos: 0, criticos: 0, equipos: new Set() });
    }
    const item = map.get(tecnica);
    item.total++;
    if (f.estado === 'ACTIVO') item.activos++;
    else item.resueltos++;
    if (f.severidad === 'CRITICA') item.criticos++;
    item.equipos.add(f.equipo);
  }

  return Array.from(map.values())
    .map(item => ({ ...item, equiposCount: item.equipos.size }))
    .sort((a, b) => b.total - a.total || b.activos - a.activos);
}

function trendChartMarkup(trend, barMaxPx = 96) {
  const maxVal = Math.max(1, ...trend.map(m => Math.max(m.detectados, m.resueltos)));
  return `
    <div class="overflow-x-auto pb-1" tabindex="0" role="region" aria-label="Tendencia mensual de hallazgos detectados y resueltos">
      <div class="flex items-end justify-between gap-2 min-w-max">
        ${trend.map(m => {
          const hD = Math.round((m.detectados / maxVal) * barMaxPx);
          const hR = Math.round((m.resueltos / maxVal) * barMaxPx);
          return `
            <div class="flex-1 min-w-[54px] shrink-0 flex flex-col items-center justify-end gap-1.5 px-1">
              <div class="flex items-end justify-center gap-1" style="height:${barMaxPx}px">
                <div class="w-2.5 sm:w-3 bg-sky-500 rounded-t" style="height:${hD}px" title="${m.detectados} detectados"></div>
                <div class="w-2.5 sm:w-3 bg-emerald-500 rounded-t" style="height:${hR}px" title="${m.resueltos} resueltos"></div>
              </div>
              <span class="block text-[10px] font-bold text-slate-600 mono whitespace-nowrap leading-none">${m.detectados} / ${m.resueltos}</span>
              <span class="block text-[10px] font-semibold text-slate-500 whitespace-nowrap leading-none">${escapeHtml(m.label)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderTrendAndTechnique() {
  const source = analysisFindings();
  const months = analysisMonthCount();
  const trend = buildMonthlyTrend(months, source);
  const subtitle = document.getElementById('trendSubtitle');
  if (subtitle) {
    subtitle.textContent = analysisPeriod === 'ALL'
      ? `Histórico completo (${months} mes${months === 1 ? '' : 'es'}) — detectados vs. resueltos.`
      : `Hallazgos detectados vs. resueltos en los últimos ${months} meses.`;
  }
  const chartEl = document.getElementById('trendChart');
  const summaryEl = document.getElementById('trendSummary');
  const techEl = document.getElementById('techniqueSummary');
  if (!chartEl || !summaryEl || !techEl) return;

  chartEl.innerHTML = trendChartMarkup(trend);

  const totalD = trend.reduce((acc, m) => acc + m.detectados, 0);
  const totalR = trend.reduce((acc, m) => acc + m.resueltos, 0);
  const balance = totalR - totalD;
  const balanceCls = balance >= 0 ? 'text-emerald-700' : 'text-rose-700';

  summaryEl.innerHTML = `
    <div class="rounded-lg bg-sky-50 border border-sky-200 py-2">
      <div class="text-lg font-extrabold text-sky-700 mono">${totalD}</div>
      <div class="text-[9px] uppercase font-semibold text-sky-700/80">Detectados (${months}M)</div>
    </div>
    <div class="rounded-lg bg-emerald-50 border border-emerald-200 py-2">
      <div class="text-lg font-extrabold text-emerald-700 mono">${totalR}</div>
      <div class="text-[9px] uppercase font-semibold text-emerald-700/80">Resueltos (${months}M)</div>
    </div>
    <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
      <div class="text-lg font-extrabold ${balanceCls} mono">${balance > 0 ? '+' : ''}${balance}</div>
      <div class="text-[9px] uppercase font-semibold text-slate-500">Balance cierre</div>
    </div>
  `;

  const techniques = buildTechniqueSummary(source);
  if (!techniques.length) {
    techEl.innerHTML = '<p class="text-xs text-slate-500 py-4 text-center">Sin hallazgos para analizar por técnica.</p>';
    return;
  }

  const maxTech = Math.max(1, ...techniques.map(t => t.total));
  techEl.innerHTML = techniques.map(t => `
    <div>
      <div class="flex items-center justify-between gap-2 text-[11px]">
        <span class="font-semibold text-slate-700">${escapeHtml(t.tecnica)}</span>
        <span class="mono text-slate-500">
          ${t.total} total · ${t.activos} activos${t.criticos ? ` · ${t.criticos} crít.` : ''}
        </span>
      </div>
      <div class="h-2 mt-1 rounded-full bg-slate-100 overflow-hidden">
        <div class="h-full rounded-full bg-sky-500" style="width:${Math.round((t.total / maxTech) * 100)}%"></div>
      </div>
    </div>
  `).join('');
}

function renderRankingTable() {
  renderTrendAndTechnique();
  const filtered = analysisFindings();
  const list = buildEquipmentRanking(filtered);

  document.getElementById('rankingTableBody').innerHTML = list.map((item, idx) => {
    const compSummary = Object.entries(item.componentes)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `<span class="inline-block px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700 mr-1 mb-1">${escapeHtml(k)} (${v})</span>`)
      .join('');

    const techSummary = Object.entries(item.tecnicas)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${escapeHtml(k)}: ${v}`)
      .join(' · ');

    const originSummaryText = originSummary(item.origenes);

    return `
      <tr class="hover:bg-slate-100">
        <td class="py-3 px-3 font-bold text-slate-500 mono">${idx + 1}</td>
        <td class="py-3 px-3 font-semibold text-slate-500 mono">${escapeHtml(item.area)}</td>
        <td class="py-3 px-3 font-extrabold text-slate-900 mono">${escapeHtml(item.equipo)}</td>
        <td class="py-3 px-3 text-center"><span class="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-700 font-bold mono">${item.total}</span></td>
        <td class="py-3 px-3 text-center"><span class="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-700 font-bold mono">${item.activos}</span></td>
        <td class="py-3 px-3 text-center"><span class="px-2 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 font-bold mono">${item.resueltos}</span></td>
        <td class="py-3 px-3">${compSummary}</td>
        <td class="py-3 px-3 text-slate-500">${techSummary}</td>
        <td class="py-3 px-3 text-slate-500 text-[11px]">${originSummaryText || '—'}</td>
        <td class="py-3 px-3 text-right">
          <button onclick="openEquipmentHistory(${jsArg(item.equipo)})" class="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-blue-700 font-semibold">
            Ver Historial
          </button>
        </td>
      </tr>
    `;
  }).join('');

  const areaGrid = document.getElementById('areaSummaryGrid');
  const areaList = buildAreaSummary(filtered);
  if (!areaList.length) {
    areaGrid.innerHTML = '<p class="col-span-full text-xs text-slate-500 py-4 text-center">Sin hallazgos registrados para el periodo seleccionado.</p>';
    return;
  }

  areaGrid.innerHTML = areaList.map(a => `
    <div onclick="openAreaDetail(${jsArg(a.area)})" class="rounded-xl border border-slate-200 bg-white p-3 space-y-2 cursor-pointer hover:border-sky-400 hover:shadow-md transition">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-extrabold text-slate-900 mono">${escapeHtml(a.area)}</span>
        <span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 text-[11px] font-bold mono">${a.total}</span>
      </div>
      <div class="flex items-center gap-2 text-[10px] font-semibold">
        <span class="px-1.5 py-0.5 rounded-sm bg-amber-50 text-amber-700 border border-amber-200">${a.activos} activos</span>
        <span class="px-1.5 py-0.5 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200">${a.resueltos} resueltos</span>
        ${a.criticosActivos ? `<span class="px-1.5 py-0.5 rounded-sm bg-rose-50 text-rose-700 border border-rose-200">${a.criticosActivos} crít.</span>` : ''}
      </div>
      <div class="flex items-center gap-1.5">
        <div class="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
          <div class="h-full rounded-full bg-emerald-500" style="width:${a.tasaResolucion}%"></div>
        </div>
        <span class="text-[9px] mono text-slate-500">${a.tasaResolucion}%</span>
      </div>
      <div class="flex items-center justify-between text-[10px] text-slate-500">
        <span>${a.equiposCount} equipo(s)</span>
        <span class="text-sky-700 font-semibold">Ver detalle <i class="fa-solid fa-arrow-right text-[9px]"></i></span>
      </div>
    </div>
  `).join('');
}

function openAreaDetail(area) {
  const areaKey = area || 'SIN ÁREA';
  const list = analysisFindings().filter(f => (f.area || 'SIN ÁREA') === areaKey);
  const summary = buildAreaSummary(list)[0];
  if (!summary) return;

  const months = analysisMonthCount();
  const periodLabel = analysisPeriod === 'ALL'
    ? `Histórico (${months} mes${months === 1 ? '' : 'es'})`
    : `Últimos ${months} meses`;
  const trend = buildMonthlyTrend(months, list);
  const equipos = buildEquipmentRanking(list);

  const compMap = new Map();
  list.forEach(f => {
    const key = f.componente || 'General';
    if (!compMap.has(key)) compMap.set(key, { total: 0, activos: 0 });
    const item = compMap.get(key);
    item.total++;
    if (f.estado === 'ACTIVO') item.activos++;
  });
  const componentes = Array.from(compMap.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 8);

  const originChips = ORIGEN_KEYS
    .filter(k => summary.origenes[k])
    .map(k => `<span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">${escapeHtml(origenLabel(k))} · ${summary.origenes[k]}</span>`)
    .join('') || '<span class="text-[10px] text-slate-400">Sin datos de origen</span>';

  const componentChips = componentes
    .map(([name, data]) => `<span class="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[10px] font-semibold text-sky-700">${escapeHtml(name)} · ${data.total}${data.activos ? ` (${data.activos} act.)` : ''}</span>`)
    .join('') || '<span class="text-[10px] text-slate-400">Sin componentes</span>';

  const equipmentRows = equipos.map(e => {
    const mainComp = Object.entries(e.componentes).sort((a, b) => b[1] - a[1])[0] || ['—', 0];
    return `
      <tr class="hover:bg-slate-50">
        <td class="py-2 px-2.5">
          <button onclick="openEquipmentHistory(${jsArg(e.equipo)})" class="font-bold text-slate-900 mono hover:text-blue-600">${escapeHtml(e.equipo)}</button>
        </td>
        <td class="py-2 px-2.5 text-center mono font-bold text-slate-700">${e.total}</td>
        <td class="py-2 px-2.5 text-center mono text-amber-700">${e.activos}</td>
        <td class="py-2 px-2.5 text-center mono text-emerald-700">${e.resueltos}</td>
        <td class="py-2 px-2.5 text-center mono text-rose-700">${e.criticosActivos}</td>
        <td class="py-2 px-2.5 text-slate-600">${escapeHtml(mainComp[0])} <span class="text-slate-400">(${mainComp[1]})</span></td>
        <td class="py-2 px-2.5 text-right">
          <button onclick="openEquipmentHistory(${jsArg(e.equipo)})" class="px-2 py-0.5 rounded-sm bg-slate-100 hover:bg-slate-200 text-blue-700 text-[10px] font-semibold">Historial</button>
        </td>
      </tr>
    `;
  }).join('');

  const findingRows = list
    .slice()
    .sort((a, b) => (b.fechaDeteccion || '').localeCompare(a.fechaDeteccion || ''))
    .map(f => {
      const estadoBadge = f.estado === 'ACTIVO'
        ? '<span class="px-1.5 py-0.5 rounded-sm bg-amber-100 text-amber-700 text-[9px] font-bold">ACTIVO</span>'
        : '<span class="px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 text-[9px] font-bold">RESUELTO</span>';
      const sevIcon = f.severidad === 'CRITICA' ? '🔴' : (f.severidad === 'ALTA' ? '🟠' : '🟡');
      return `
        <div class="border border-slate-200 rounded-lg p-2.5 space-y-1 bg-white">
          <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span class="font-bold text-slate-900 mono">${escapeHtml(f.equipo)}</span>
            <div class="flex items-center gap-1.5">
              <span class="text-slate-500">${sevIcon}</span>
              ${estadoBadge}
              <span class="text-[10px] text-slate-500 mono">${escapeHtml(f.fechaDeteccion)}</span>
            </div>
          </div>
          <div class="text-[11px] text-slate-700"><strong>${escapeHtml(f.componente)}</strong> · ${escapeHtml(f.tecnica)}</div>
          <p class="text-[11px] text-slate-500 leading-relaxed">${escapeHtml(f.descripcion)}</p>
          <div class="text-[10px] text-slate-400">Origen: ${escapeHtml(origenLabel(f.origen || 'TERRENO'))}${f.aviso ? ` · ${escapeHtml(f.aviso)}` : ''}</div>
        </div>
      `;
    }).join('') || '<p class="text-xs text-slate-500 text-center py-3">Sin hallazgos en el periodo.</p>';

  document.getElementById('areaDetailTitle').textContent = `Área ${areaKey}`;
  document.getElementById('areaDetailSub').textContent = `${summary.total} hallazgo(s) · ${summary.activos} activos · ${summary.resueltos} resueltos · ${periodLabel}`;

  document.getElementById('areaDetailBody').innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 text-center">
      <div class="rounded-lg bg-sky-50 border border-sky-200 py-2">
        <div class="text-lg font-extrabold text-sky-700 mono">${summary.total}</div>
        <div class="text-[9px] uppercase font-semibold text-sky-700/80">Total</div>
      </div>
      <div class="rounded-lg bg-amber-50 border border-amber-200 py-2">
        <div class="text-lg font-extrabold text-amber-700 mono">${summary.activos}</div>
        <div class="text-[9px] uppercase font-semibold text-amber-700/80">Activos</div>
      </div>
      <div class="rounded-lg bg-emerald-50 border border-emerald-200 py-2">
        <div class="text-lg font-extrabold text-emerald-700 mono">${summary.resueltos}</div>
        <div class="text-[9px] uppercase font-semibold text-emerald-700/80">Resueltos</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-lg font-extrabold text-slate-700 mono">${summary.tasaResolucion}%</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Resolución</div>
      </div>
      <div class="rounded-lg bg-rose-50 border border-rose-200 py-2">
        <div class="text-lg font-extrabold text-rose-700 mono">${summary.criticosActivos}</div>
        <div class="text-[9px] uppercase font-semibold text-rose-700/80">Crít. activos</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-lg font-extrabold text-slate-700 mono">${summary.equiposCount}</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Equipos</div>
      </div>
    </div>

    <div>
      <div class="flex items-center justify-between text-[10px] font-semibold text-slate-500 mb-1">
        <span>Resolución del área</span>
        <span class="mono text-slate-700">${summary.tasaResolucion}%</span>
      </div>
      <div class="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
        <div class="h-full rounded-full bg-emerald-500" style="width:${summary.tasaResolucion}%"></div>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div class="rounded-xl border border-slate-200 p-3">
        <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-2">Tendencia ${months}M</div>
        ${trendChartMarkup(trend, 90)}
      </div>
      <div class="rounded-xl border border-slate-200 p-3 space-y-3">
        <div>
          <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1.5">Origen</div>
          <div class="flex flex-wrap gap-1.5">${originChips}</div>
        </div>
        <div>
          <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1.5">Componentes recurrentes</div>
          <div class="flex flex-wrap gap-1.5">${componentChips}</div>
        </div>
        <div class="text-[11px] text-slate-600 border-t border-slate-200 pt-2 space-y-1">
          <div><strong>Equipo con más fallas:</strong> <span class="mono font-bold text-slate-900">${escapeHtml(summary.topEquipo)}</span> <span class="text-slate-400">(${summary.topEquipoN})</span></div>
          <div><strong>Componente más recurrente:</strong> ${escapeHtml(summary.topComponente)} <span class="text-slate-400">(${summary.topComponenteN})</span></div>
          <div><strong>Críticos históricos:</strong> ${summary.criticos}</div>
        </div>
      </div>
    </div>

    <div>
      <h4 class="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">Equipos del área</h4>
      <div class="overflow-x-auto border border-slate-200 rounded-xl">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th class="py-2 px-2.5">Equipo</th>
              <th class="py-2 px-2.5 text-center">Total</th>
              <th class="py-2 px-2.5 text-center">Activos</th>
              <th class="py-2 px-2.5 text-center">Resueltos</th>
              <th class="py-2 px-2.5 text-center">Crít. act.</th>
              <th class="py-2 px-2.5">Componente principal</th>
              <th class="py-2 px-2.5 text-right">Acción</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">${equipmentRows || '<tr><td colspan="7" class="py-3 text-center text-slate-500">Sin equipos.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    <div>
      <h4 class="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">Hallazgos del área</h4>
      <div class="space-y-1.5 max-h-72 overflow-y-auto pr-1">${findingRows}</div>
    </div>
  `;

  document.getElementById('areaDetailModal').classList.remove('hidden');
}

// ============================================================================
// CREAR, EDITAR Y RESOLVER HALLAZGOS
// ============================================================================
function openNewFindingModal() {
  if (!requireEditMode('crear un nuevo hallazgo')) return;
  editingId = null;
  currentPhotoBase64 = '';
  currentMediaItems = [];
  const todayStr = document.getElementById('todayRefInput').value || todayISO();

  document.getElementById('findingModalTitle').innerHTML = '<i class="fa-solid fa-camera text-blue-700"></i><span>Registrar nuevo hallazgo</span>';
  document.getElementById('fEquipo').value = '';
  document.getElementById('fArea').value = '';
  document.getElementById('fComponente').value = '';
  document.getElementById('fTecnica').value = 'Vibraciones';
  document.getElementById('fOrigen').value = 'TERRENO';
  document.getElementById('fSyncCiclos').checked = true;
  document.getElementById('fSeveridad').value = 'ALTA';
  document.getElementById('fAviso').value = '';
  document.getElementById('fFechaDeteccion').value = todayStr;
  document.getElementById('fFreqDias').value = freqSugerida('ALTA');
  cargarPlanEnFormulario(null, todayStr);
  recalcNextFollowup();
  document.getElementById('fDescripcion').value = '';
  document.getElementById('fAccion').value = '';
  if (document.getElementById('fModoFalla')) document.getElementById('fModoFalla').value = '';
  if (document.getElementById('fCriticidadProceso')) document.getElementById('fCriticidadProceso').value = 'B';
  if (document.getElementById('fVentanaParada')) document.getElementById('fVentanaParada').value = '';
  if (document.getElementById('fCondicionOp')) document.getElementById('fCondicionOp').value = 'PLENA_CARGA';
  if (document.getElementById('fValorAntes')) document.getElementById('fValorAntes').value = '';
  clearCurrentPhoto();

  document.getElementById('findingModal').classList.remove('hidden');
}

function openEditFindingModal(id) {
  if (!requireEditMode('editar hallazgos')) return;
  const item = findings.find(f => f.id === id);
  if (!item) return;
  if (window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion(`${item.id} (${item.equipo})`);
  }
  editingId = id;
  currentPhotoBase64 = item.foto || '';
  currentMediaItems = Array.isArray(item.adjuntos)
    ? item.adjuntos.map((a, idx) => ({
        id: a.id || `existing_${idx}_${Date.now()}`,
        tipo: a.tipo === 'video' ? 'video' : 'image',
        previo: a,
        existingUrl: a.url || '',
        thumbDataUrl: a.thumbUrl || (a.tipo !== 'video' ? a.url : ''),
        previewUrl: a.thumbUrl || a.url || '',
        mimeType: a.mimeType || (a.tipo === 'video' ? 'video/mp4' : 'image/jpeg'),
        sizeBytes: a.sizeBytes || 0,
        name: a.name || (a.tipo === 'video' ? 'Video' : 'Foto')
      }))
    : (item.foto ? [{
        id: `legacy_${Date.now()}`,
        tipo: 'image',
        existingUrl: item.foto,
        thumbDataUrl: item.foto,
        previewUrl: item.foto,
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        name: 'Foto actual'
      }] : []);

  document.getElementById('findingModalTitle').innerHTML = `<i class="fa-solid fa-pen text-blue-700"></i><span>Editar Hallazgo · ${escapeHtml(item.equipo)}</span>`;
  document.getElementById('fEquipo').value = item.equipo;
  document.getElementById('fArea').value = item.area;
  document.getElementById('fComponente').value = item.componente;
  document.getElementById('fTecnica').value = item.tecnica;
  document.getElementById('fOrigen').value = item.origen || 'TERRENO';
  document.getElementById('fSyncCiclos').checked = item.syncCiclos !== false;
  document.getElementById('fSeveridad').value = item.severidad;
  document.getElementById('fAviso').value = item.aviso || '';
  document.getElementById('fFechaDeteccion').value = item.fechaDeteccion;
  document.getElementById('fFreqDias').value = item.freqDias || 7;
  document.getElementById('fProximoSeg').value = item.proximoSeg || '';
  cargarPlanEnFormulario(item, document.getElementById('todayRefInput').value || todayISO());
  document.getElementById('fDescripcion').value = item.descripcion;
  document.getElementById('fAccion').value = item.accion || '';
  if (document.getElementById('fModoFalla')) document.getElementById('fModoFalla').value = item.modoFalla || '';
  if (document.getElementById('fCriticidadProceso')) document.getElementById('fCriticidadProceso').value = item.criticidadProceso || 'B';
  if (document.getElementById('fVentanaParada')) document.getElementById('fVentanaParada').value = item.ventanaParada || '';
  if (document.getElementById('fCondicionOp')) document.getElementById('fCondicionOp').value = item.condicionOp || 'PLENA_CARGA';
  if (document.getElementById('fValorAntes')) document.getElementById('fValorAntes').value = item.valorAntes || '';

  renderMediaPreviewList();

  document.getElementById('findingModal').classList.remove('hidden');
}

function setFollowFreq(days) {
  document.getElementById('fFreqDias').value = days;
  recalcNextFollowup();
}

function applySeveritySuggestion() {
  const sev = document.getElementById('fSeveridad').value;
  document.getElementById('fFreqDias').value = freqSugerida(sev);
  recalcNextFollowup();
}

// ---------------------------------------------------------------------------
// Estado del hallazgo y plan de control (formulario, src/paginas/hallazgos-secciones.tsx
// › PlanControl). «En seguimiento» se marca a mano; el cálculo vive en
// js/hallazgos-seguimiento.js.
// ---------------------------------------------------------------------------
let planFechasForm = [];

function estadoHallazgoForm() {
  const v = (document.getElementById('fEstadoHallazgo') || {}).value;
  return v === 'seguimiento' || v === 'cerrado' ? v : 'abierto';
}

function frecuenciaForm() {
  return normalizarFrecuencia(document.getElementById('fFreqDias').value);
}

function planForm() {
  return {
    frecuencia: frecuenciaForm(),
    inicio: isoValido((document.getElementById('fSegInicio') || {}).value),
    fechas: normalizarFechasPlan(planFechasForm)
  };
}

function cargarPlanEnFormulario(item, hoy) {
  const plan = item ? planDeHallazgo(item) : { inicio: '', fechas: [] };
  planFechasForm = plan.fechas.slice();
  const ini = document.getElementById('fSegInicio');
  if (ini) ini.value = plan.inicio || '';
  const nueva = document.getElementById('fSegFechaNueva');
  if (nueva) nueva.value = '';
  const fc = document.getElementById('fFechaCierre');
  if (fc) fc.value = (item && isoValido(item.fechaResuelto)) || hoy;
  const nc = document.getElementById('fNotaCierre');
  if (nc) nc.value = (item && item.notaCierre) || '';
  setEstadoHallazgo(estadoFormulario(item), { sinRecalcular: true });
}

function setEstadoHallazgo(estado, op = {}) {
  const e = estado === 'seguimiento' || estado === 'cerrado' ? estado : 'abierto';
  const input = document.getElementById('fEstadoHallazgo');
  if (!input) return;
  const previo = input.value;
  input.value = e;
  const caja = document.getElementById('fPlanControl');
  if (caja) caja.setAttribute('data-estado', e);
  document.querySelectorAll('[data-estado-hallazgo]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-estado-hallazgo') === e)));
  const mostrar = (id, si) => { const el = document.getElementById(id); if (el) el.classList.toggle('hidden', !si); };
  mostrar('fPlanSeguimiento', e === 'seguimiento');
  mostrar('fPlanCierre', e === 'cerrado');
  mostrar('fPlanProximo', e !== 'cerrado');
  mostrar('fPlanFrecuencia', e !== 'cerrado');
  const ayuda = document.getElementById('fEstadoAyuda');
  if (ayuda) {
    ayuda.textContent = e === 'seguimiento'
      ? 'En seguimiento: elige cada cuántos días se controla y, si quieres, el primer control o fechas puntuales.'
      : (e === 'cerrado'
        ? 'Cerrado: el hallazgo pasa al histórico de resueltos con la fecha y nota de cierre.'
        : 'Abierto: se controla con la frecuencia de Ciclos. Marca «En seguimiento» para fijar los días de control.');
  }
  // Al marcar o desmarcar «En seguimiento» el próximo control se recalcula con el plan
  if (!op.sinRecalcular && previo !== e) recalcNextFollowup();
  else renderPlanResumen();
}

function agregarFechaPlan() {
  const el = document.getElementById('fSegFechaNueva');
  const d = isoValido(el && el.value);
  if (!d) { notifyUser('Elige una fecha para agregar al plan.'); return; }
  if (planFechasForm.length >= MAX_FECHAS_PLAN) { notifyUser(`Máximo ${MAX_FECHAS_PLAN} fechas puntuales por hallazgo.`); return; }
  planFechasForm = normalizarFechasPlan([...planFechasForm, d]);
  el.value = '';
  recalcNextFollowup();
}

function quitarFechaPlan(d) {
  planFechasForm = planFechasForm.filter((x) => x !== d);
  recalcNextFollowup();
}

function recalcNextFollowup() {
  const hoy = document.getElementById('todayRefInput').value || todayISO();
  const days = frecuenciaForm();
  const prox = document.getElementById('fProximoSeg');
  if (estadoHallazgoForm() === 'seguimiento') {
    prox.value = proximoAlMarcar(planForm(), hoy);
  } else {
    const baseStr = document.getElementById('fFechaDeteccion').value || hoy;
    prox.value = addDaysISO(baseStr, days);
  }
  renderPlanResumen();
}

function renderPlanResumen() {
  const caja = document.getElementById('fPlanResumen');
  if (!caja) return;
  const hoy = document.getElementById('todayRefInput').value || todayISO();
  const freq = frecuenciaForm();
  const estado = estadoHallazgoForm();
  document.querySelectorAll('[data-freq-rapida]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-freq-rapida')) === freq)));
  const lista = document.getElementById('fSegFechasLista');
  if (lista) {
    lista.innerHTML = planFechasForm.map((d) => `<li><button type="button" data-quitar-fecha="${escapeHtml(d)}" aria-label="Quitar ${escapeHtml(fechaCL(d, d))}" class="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-white px-2.5 text-xs font-medium text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-100 dark:bg-gray-950 dark:text-gray-50 dark:ring-gray-700 dark:hover:bg-gray-900 sm:min-h-8"><span class="mono">${escapeHtml(fechaCL(d, d))}</span><i class="fa-solid fa-xmark text-gray-500 dark:text-gray-400" aria-hidden="true"></i></button></li>`).join('');
    lista.querySelectorAll('[data-quitar-fecha]').forEach((b) => { b.onclick = () => quitarFechaPlan(b.getAttribute('data-quitar-fecha')); });
  }
  const proximo = isoValido(document.getElementById('fProximoSeg').value);
  if (estado === 'cerrado' || !proximo) { caja.innerHTML = ''; return; }
  const ctrl = estadoControl(proximo, hoy);
  const tono = ctrl === 'vencido' ? 'text-red-700 dark:text-red-400' : (ctrl === 'hoy' ? 'text-amber-800 dark:text-amber-400' : 'text-gray-900 dark:text-gray-50');
  const etq = ctrl === 'vencido' ? 'Control vencido' : (ctrl === 'hoy' ? 'Control hoy' : 'Próximo control');
  if (estado !== 'seguimiento') {
    caja.innerHTML = `<p class="pt-1 sm:pt-6"><span class="font-medium ${tono}" data-control="${ctrl}">${etq}: <span class="mono">${escapeHtml(fechaCL(proximo, proximo))}</span></span> · cada ${freq} d</p>`;
    return;
  }
  const proximos = proximosControles(planForm(), proximo, 3);
  caja.innerHTML = `
    <p class="font-medium ${tono}" data-control="${ctrl}">${etq}: <span class="mono">${escapeHtml(fechaCL(proximo, proximo))}</span></p>
    <p class="mt-1 text-gray-600 dark:text-gray-400">Próximos 3 controles (cada ${freq} d):</p>
    <ol id="fPlanProximos" class="mt-0.5 flex flex-wrap gap-1.5">${proximos.map((d) => `<li class="mono rounded-md bg-white px-2 py-1 font-medium text-gray-900 ring-1 ring-inset ring-gray-200 dark:bg-gray-950 dark:text-gray-50 dark:ring-gray-800">${escapeHtml(fechaCL(d, d))}</li>`).join('')}</ol>`;
}

function formatMediaBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function compressImageToMediumQuality(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      // Redimensionar a máx 960px y comprimir agresivamente para no saturar Storage ni RTDB
      const maxSide = 960;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let quality = 0.62;
      let dataUrl = canvas.toDataURL('image/jpeg', quality);
      while (dataUrl.length > 140000 && quality > 0.42) {
        quality -= 0.06;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }

      // Miniatura liviana (320px) para portada/tarjeta
      const thumbScale = Math.min(1, 320 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = Math.max(1, Math.round(img.naturalWidth * thumbScale));
      thumbCanvas.height = Math.max(1, Math.round(img.naturalHeight * thumbScale));
      thumbCanvas.getContext('2d').drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.58);

      canvas.toBlob((blob) => {
        resolve({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tipo: 'image',
          blob: blob || null,
          dataUrl,
          thumbDataUrl,
          previewUrl: thumbDataUrl,
          mimeType: 'image/jpeg',
          sizeBytes: blob ? blob.size : Math.round(dataUrl.length * 0.75),
          name: file.name || 'foto.jpg'
        });
      }, 'image/jpeg', quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`No se pudo leer la imagen ${file.name}`));
    };
    img.src = url;
  });
}

function processVideoWithPoster(file) {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_VIDEO_BYTES) {
      reject(new Error(`El video "${file.name}" pesa ${formatMediaBytes(file.size)} y supera el máximo de 15 MB para no saturar el sistema.`));
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > MAX_VIDEO_SECONDS) {
        URL.revokeObjectURL(url);
        reject(new Error(`El video "${file.name}" dura ${Math.round(video.duration)} s (máximo ${MAX_VIDEO_SECONDS} s).`));
        return;
      }
      video.currentTime = Math.min(0.4, Math.max(0, (video.duration || 0) * 0.1));
    };
    video.onseeked = () => {
      let thumbDataUrl = '';
      try {
        const w = video.videoWidth || 320;
        const h = video.videoHeight || 180;
        const scale = Math.min(1, 320 / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        thumbDataUrl = c.toDataURL('image/jpeg', 0.58);
      } catch (_) {}
      URL.revokeObjectURL(url);
      resolve({
        id: `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tipo: 'video',
        blob: file,
        thumbDataUrl,
        previewUrl: thumbDataUrl,
        mimeType: file.type || 'video/mp4',
        sizeBytes: file.size,
        name: file.name || 'video.mp4'
      });
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Formato de video no compatible (${file.name}).`));
    };
    video.src = url;
  });
}

function renderMediaPreviewList() {
  const box = document.getElementById('fPhotoPreviewBox');
  const listEl = document.getElementById('fMediaPreviewList');
  const countEl = document.getElementById('fMediaCountLabel');
  if (countEl) {
    countEl.textContent = `${currentMediaItems.length} / ${MAX_FINDING_MEDIA} archivos · Fotos comprimidas automáticamente (máx. 960 px) · Videos máx. 15 MB / ${MAX_VIDEO_SECONDS} s.`;
  }
  if (!box || !listEl) return;

  if (!currentMediaItems.length) {
    box.classList.add('hidden');
    listEl.innerHTML = '';
    currentPhotoBase64 = '';
    return;
  }

  box.classList.remove('hidden');
  const firstCover = currentMediaItems.find((m) => m.thumbDataUrl || m.dataUrl || m.existingUrl);
  currentPhotoBase64 = firstCover ? (firstCover.thumbDataUrl || firstCover.dataUrl || firstCover.existingUrl) : '';

  listEl.innerHTML = currentMediaItems.map((m, idx) => `
    <div class="relative rounded-lg overflow-hidden border border-slate-300 bg-slate-900/90 h-24">
      ${m.previewUrl
        ? `<img src="${escapeHtml(m.previewUrl)}" alt="Evidencia ${idx + 1}" class="w-full h-full object-cover" />`
        : '<div class="w-full h-full flex items-center justify-center text-slate-300 text-xs"><i class="fa-solid fa-film text-lg"></i></div>'}
      <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-sm bg-slate-950/80 text-white text-[9px] font-bold mono">
        ${m.tipo === 'video' ? 'VIDEO' : 'FOTO'}${m.sizeBytes ? ` · ${formatMediaBytes(m.sizeBytes)}` : ''}
      </span>
      <button type="button" onclick="removeMediaItem(${idx})" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm" title="Quitar archivo">×</button>
    </div>
  `).join('');
}

function removeMediaItem(index) {
  currentMediaItems.splice(index, 1);
  renderMediaPreviewList();
}

async function handlePhotoSelected(event) {
  const files = Array.from((event.target && event.target.files) || []);
  if (!files.length) return;

  for (const file of files) {
    if (currentMediaItems.length >= MAX_FINDING_MEDIA) {
      notifyUser(`Máximo ${MAX_FINDING_MEDIA} archivos (fotos/videos) por hallazgo para no saturar.`);
      break;
    }
    try {
      if (file.type && file.type.startsWith('video/')) {
        const vid = await processVideoWithPoster(file);
        currentMediaItems.push(vid);
      } else if (file.type && file.type.startsWith('image/')) {
        const img = await compressImageToMediumQuality(file);
        currentMediaItems.push(img);
      } else {
        notifyUser(`Tipo de archivo no soportado: ${file.name}`);
      }
    } catch (err) {
      notifyUser(err.message || `Error procesando ${file.name}`);
    }
  }
  event.target.value = '';
  renderMediaPreviewList();
}

function clearCurrentPhoto() {
  currentPhotoBase64 = '';
  currentMediaItems = [];
  const inp = document.getElementById('fPhotoInput');
  if (inp) inp.value = '';
  renderMediaPreviewList();
}

// Hallazgo creado o editado en la web: el original va a Cloudinary si está configurado
// (misma cuenta y preset que Terreno); si no o si falla, a Firebase Storage; si tampoco,
// el archivo queda en este navegador (IndexedDB) y se sube al volver la conexión: nunca Base64 en la RTDB.
const TIEMPO_MAX_STORAGE_MS = 15000;

function cloudinaryHallazgos() {
  return { carpeta: 'cpf_terreno_hallazgos', ...((CONFIG_PLANTA.terreno || {}).cloudinary) };
}

async function subirStorageHallazgo(m, equipo, findingId) {
  const ext = m.tipo === 'video' ? ((m.name && m.name.split('.').pop()) || 'mp4') : 'jpg';
  const path = `hallazgos_media/${equipo}/${findingId}/${m.id}.${ext}`;
  const { storage, storageRef, uploadBytesResumable, getDownloadURL } = await cargarStorage();
  const sRef = storageRef(storage, path);
  await Promise.race([
    new Promise((resolve, reject) => {
      const task = uploadBytesResumable(sRef, m.blob, { contentType: m.mimeType });
      task.on('state_changed', null, reject, resolve);
    }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('Storage no responde')), TIEMPO_MAX_STORAGE_MS))
  ]);
  return getDownloadURL(sRef);
}

// Sube un archivo: Cloudinary (preset sin firma) y, si no, Storage. Devuelve la URL o lanza.
async function subirArchivoHallazgo(m, equipo, findingId) {
  const cld = cloudinaryHallazgos();
  if (cloudinaryConfigurado(cld)) {
    try {
      const ext = m.tipo === 'video' ? ((m.name && m.name.split('.').pop()) || 'mp4') : 'jpg';
      return await subirACloudinary(m.blob, `${m.id}.${ext}`, m.tipo === 'video' ? 'video' : 'image', { cfg: cld });
    } catch (cldErr) {
      console.warn('Cloudinary no disponible, se intenta Storage:', cldErr && cldErr.message);
    }
  }
  return subirStorageHallazgo(m, equipo, findingId);
}

async function uploadPendingMediaToStorage(equipo, findingId) {
  const adjuntos = [];
  const pendientes = [];
  for (const m0 of currentMediaItems) {
    let m = m0;
    const previo = m.previo && typeof m.previo === 'object' ? m.previo : null;
    // Adjunto que ya estaba guardado con URL remota: queda igual (miniatura por URL de Cloudinary)
    if (previo && /^https:\/\//i.test(String(previo.url || ''))) {
      adjuntos.push({ ...previo, thumbUrl: esBase64(previo.thumbUrl) || !previo.thumbUrl ? miniaturaDe(previo.url, previo.tipo) : previo.thumbUrl });
      continue;
    }
    // Pendiente de subir desde el dispositivo que la tomó: se conserva tal cual (sin URL ni Base64)
    if (previo && previo.pendiente === true && !previo.url) {
      adjuntos.push(previo);
      continue;
    }
    // Foto antigua en Base64 (o foto nueva sin blob): se sube ahora, nunca vuelve como Base64
    const base64 = esBase64(m.existingUrl) ? m.existingUrl : (!m.blob && esBase64(m.dataUrl) ? m.dataUrl : '');
    if (!m.blob && base64) {
      try { m = { ...m, blob: await (await fetch(base64)).blob(), mimeType: mimeDeDataUrl(base64) || m.mimeType || 'image/jpeg' }; } catch { m = { ...m, blob: null }; }
    } else if (!m.blob && m.existingUrl) {
      adjuntos.push({ id: m.id, tipo: m.tipo, url: m.existingUrl, thumbUrl: miniaturaDe(m.existingUrl, m.tipo), mimeType: m.mimeType, sizeBytes: m.sizeBytes || 0, name: m.name || '' });
      continue;
    }
    if (!m.blob) continue;
    try {
      const url = await subirArchivoHallazgo(m, equipo, findingId);
      // miniatura por transformación de Cloudinary (w_400 / portada del video), no dataURL
      adjuntos.push(adjuntoSubido(m, url));
    } catch (err) {
      console.warn('Archivo sin subir; queda en este navegador hasta que vuelva la conexión:', err);
      pendientes.push(m);
      adjuntos.push(adjuntoPendiente(m));
    }
  }
  if (pendientes.length) {
    const guardadas = await guardarPendientesWeb(findingId, pendientes).catch((e) => { console.warn('No se pudo guardar la cola local de fotos:', e); return 0; });
    notifyUser(guardadas
      ? `${pendientes.length} archivo(s) no se pudieron subir a la nube: quedaron en este navegador y se suben solos al volver la conexión.`
      : `No se pudo subir ni guardar ${pendientes.length} archivo(s); el hallazgo se guarda sin esas fotos.`, 'warning');
  }
  return adjuntos;
}

// Cola local (IndexedDB moncon_terreno_v1, la misma de Terreno) para fotos de la web
// que no se pudieron subir: subirOriginalesPendientes las sube y parcha solo la URL.
const CLAVE_PENDIENTES_WEB = 'moncon_fotos_pendientes_web_v1';
async function guardarPendientesWeb(findingId, items) {
  const tdb = await import('./terreno-db.js?v=2026-12-30v1');
  const repId = `WEB-${findingId}`;
  const media = items.map((m) => ({ id: m.id, tipo: m.tipo, etiqueta: '', mimeType: m.mimeType || 'image/jpeg', fileName: `${m.id}.${m.tipo === 'video' ? 'mp4' : 'jpg'}`, sizeBytes: m.sizeBytes || (m.blob && m.blob.size) || 0, blob: m.blob }));
  const previos = await tdb.getMediaByReport(repId).catch(() => []);
  await tdb.saveReportWithMedia({ id: repId, status: 'sent', origen: 'web_hallazgos', createdAt: Date.now(), equipo: '', originalesLocales: 0 }, [...previos, ...media]);
  const ids = [...(previos || []).map((x) => x.id), ...media.map((x) => x.id)];
  const n = await tdb.conservarMediaLocal(repId, ids, { nodo: NODE_HALLAZGOS, registroId: findingId });
  const rep = await tdb.getReport(repId);
  await tdb.updateReport({ ...rep, originalesLocales: n });
  try { localStorage.setItem(CLAVE_PENDIENTES_WEB, String(Date.now())); } catch { /* sin localStorage */ }
  return n;
}

async function subirPendientesWeb() {
  let hay = false;
  try { hay = Boolean(localStorage.getItem(CLAVE_PENDIENTES_WEB)); } catch { hay = false; }
  if (!hay || !navigator.onLine) return 0;
  const sync = await import('./terreno-sync.js?v=2027-01-02v2');
  const n = await sync.subirOriginalesPendientes();
  const tdb = await import('./terreno-db.js?v=2026-12-30v1');
  const quedan = (await tdb.listReports()).some((r) => r.status === 'sent' && Number(r.originalesLocales) > 0 && String(r.id).startsWith('WEB-'));
  if (!quedan) { try { localStorage.removeItem(CLAVE_PENDIENTES_WEB); } catch { /* sin localStorage */ } }
  if (n) notifyUser(`${n} foto(s) pendiente(s) subida(s) a la nube.`, 'success');
  return n;
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { subirPendientesWeb().catch(() => {}); });
  setTimeout(() => { subirPendientesWeb().catch(() => {}); }, 4000);
}

async function saveFinding() {
  if (!requireEditMode('guardar hallazgos')) return;
  const equipo = document.getElementById('fEquipo').value.trim().toUpperCase();
  const area = document.getElementById('fArea').value.trim().toUpperCase() || 'PLANTA';
  const componente = document.getElementById('fComponente').value.trim() || 'General';
  const tecnica = document.getElementById('fTecnica').value;
  const origen = document.getElementById('fOrigen').value || 'TERRENO';
  const syncCiclos = document.getElementById('fSyncCiclos').checked;
  const severidad = document.getElementById('fSeveridad').value;
  const aviso = document.getElementById('fAviso').value.trim();
  const fechaDeteccion = document.getElementById('fFechaDeteccion').value || todayISO();
  const freqDias = Math.max(1, Math.min(365, parseInt(document.getElementById('fFreqDias').value, 10) || 7));
  const proximoSeg = document.getElementById('fProximoSeg').value || addDaysISO(fechaDeteccion, freqDias);
  // Estado elegido a mano (Abierto / En seguimiento / Cerrado) y su plan
  const hoyForm = document.getElementById('todayRefInput').value || todayISO();
  const selEstado = {
    estado: estadoHallazgoForm(),
    ...planForm(),
    proximo: proximoSeg,
    fechaCierre: (document.getElementById('fFechaCierre') || {}).value || '',
    notaCierre: (document.getElementById('fNotaCierre') || {}).value || ''
  };
  const descripcion = document.getElementById('fDescripcion').value.trim();
  const accion = document.getElementById('fAccion').value.trim();
  const modoFalla = document.getElementById('fModoFalla')?.value || '';
  const criticidadProceso = document.getElementById('fCriticidadProceso')?.value || 'B';
  const ventanaParada = document.getElementById('fVentanaParada')?.value.trim() || '';
  const condicionOp = document.getElementById('fCondicionOp')?.value || 'PLENA_CARGA';
  const valorAntes = document.getElementById('fValorAntes')?.value.trim() || '';

  if (!isValidMhCode(equipo)) {
    notifyUser('El Código de Equipo debe tener el formato MH + números (ej. MH2702, MH27100A).');
    return;
  }
  if (!descripcion) {
    notifyUser('Por favor ingresa la descripción del hallazgo.');
    return;
  }
  if (selEstado.estado === 'cerrado' && !isoValido(selEstado.fechaCierre)) {
    notifyUser('Indica la fecha de cierre del hallazgo.');
    return;
  }

  const targetId = editingId || ('H-' + Date.now());
  const adjuntos = currentMediaItems.length
    ? await uploadPendingMediaToStorage(equipo, targetId)
    : [];
  // Portada = miniatura remota (Cloudinary w_400); nunca dataURL (Base64 fuera de la RTDB)
  const conUrl = adjuntos.find((a) => a && /^https:\/\//i.test(String(a.thumbUrl || a.url || '')));
  const rawCover = conUrl ? (conUrl.thumbUrl || conUrl.url) : (adjuntos.length ? '' : (currentPhotoBase64 || ''));
  const coverPhoto = /^https:\/\//i.test(rawCover) ? rawCover : '';

  let equiposAfectados = [equipo];
  let equipoAnterior = '';
  let estadoAnterior = '';

  if (editingId) {
    const idx = findings.findIndex(f => f.id === editingId);
    if (idx !== -1) {
      const oldEquipo = findings[idx].equipo;
      equipoAnterior = oldEquipo;
      estadoAnterior = estadoVisible(findings[idx]);
      findings[idx] = aplicarEstadoFormulario({
        ...findings[idx],
        equipo, area, componente, tecnica, origen, syncCiclos, severidad, aviso,
        fechaDeteccion, freqDias, proximoSeg, descripcion, accion,
        modoFalla, criticidadProceso, ventanaParada, condicionOp, valorAntes,
        foto: coverPhoto,
        adjuntos
      }, selEstado, hoyForm);
      equiposAfectados = [oldEquipo, equipo];
    }
  } else {
    findings.unshift(aplicarEstadoFormulario({
      id: targetId,
      equipo, area, componente, tecnica, origen, syncCiclos, severidad, aviso,
      fechaDeteccion, freqDias, proximoSeg, descripcion, accion,
      modoFalla, criticidadProceso, ventanaParada, condicionOp, valorAntes,
      foto: coverPhoto,
      adjuntos,
      estado: 'ACTIVO',
      fechaResuelto: '',
      notaCierre: '',
      seguimientos: []
    }, selEstado, hoyForm));
  }

  saveFindings();
  populateDatalistAndFilters();
  closeModal('findingModal');
  renderAll();
  await syncEquiposToCiclos(equiposAfectados);
  const guardado = findings.find(f => f.id === targetId);
  // Módulo Seguimientos (D2): en seguimiento crea/actualiza HAL_<id>; al cerrar pregunta.
  if (guardado && estadoVisible(guardado) === 'seguimiento') await sincronizarSeguimientoModulo(guardado, equipoAnterior);
  else if (guardado && estadoVisible(guardado) === 'cerrado' && estadoAnterior !== 'cerrado') await preguntarCierreSeguimiento(guardado);
  // De «En seguimiento» a «Abierto» sin cerrar: misma pregunta que al cerrar.
  else if (guardado && estadoVisible(guardado) === 'abierto' && estadoAnterior === 'seguimiento') await preguntarCierreSeguimiento(guardado, 'abierto');
  const prefijo = guardado && estadoVisible(guardado) === 'seguimiento'
    ? `Hallazgo en seguimiento cada ${guardado.freqDias} d (próximo control ${fechaCL(guardado.proximoSeg, guardado.proximoSeg)}).`
    : (guardado && estadoVisible(guardado) === 'cerrado' ? 'Hallazgo cerrado.' : 'Hallazgo guardado.');
  showToast(syncCiclos
    ? `${prefijo} ${equipo} sincronizado con Control de Ciclos cada ${freqDias} días.`
    : `${prefijo} Sin seguimiento automático en Ciclos.`);
}

function openFollowupModal(id) {
  const item = findings.find(f => f.id === id);
  if (!item) return;
  followupId = id;
  const todayStr = document.getElementById('todayRefInput').value || todayISO();
  const freq = Math.max(1, Math.min(365, Number(item.freqDias) || 7));
  document.getElementById('followupSubtitle').textContent = `${item.equipo} (${item.area}) · ${item.componente} · ${estadoVisible(item) === 'seguimiento' ? 'en seguimiento ' : ''}cada ${freq} d · ${getSeguimientos(item).length} seguimiento(s) previos`;
  document.getElementById('fuFecha').value = todayStr;
  // El próximo control avanza según el plan: fecha puntual pendiente o fecha + frecuencia
  document.getElementById('fuProxima').value = siguienteControl(planDeHallazgo(item), todayStr);
  document.getElementById('fuNota').value = '';
  document.getElementById('followupModal').classList.remove('hidden');
}

function recalcFollowupNext() {
  const item = findings.find(f => f.id === followupId);
  const base = document.getElementById('fuFecha').value || todayISO();
  document.getElementById('fuProxima').value = siguienteControl(planDeHallazgo(item), base);
}

async function saveFollowup() {
  if (!followupId) return;
  const item = findings.find(f => f.id === followupId);
  if (!item) return;
  const fecha = document.getElementById('fuFecha').value || todayISO();
  const nota = document.getElementById('fuNota').value.trim();
  if (!nota) {
    notifyUser('Ingresa la observación del seguimiento para guardarla en la memoria del hallazgo.');
    return;
  }
  const proximo = document.getElementById('fuProxima').value || siguienteControl(planDeHallazgo(item), fecha);

  item.seguimientos = [...getSeguimientos(item), { fecha, nota, proximo }];
  item.proximoSeg = proximo;

  saveFindings();
  closeModal('followupModal');
  renderAll();
  await syncEquiposToCiclos([item.equipo]);
  await sincronizarSeguimientoModulo(item);
  showToast(`Seguimiento guardado para ${item.equipo}. Próximo control: ${fechaCL(proximo, proximo)}.`);
}

async function postponeFollowup(id) {
  const idx = findings.findIndex(f => f.id === id);
  if (idx === -1) return;
  const item = findings[idx];
  const todayStr = document.getElementById('todayRefInput').value || todayISO();
  const proximo = siguienteControl(planDeHallazgo(item), todayStr);
  item.proximoSeg = proximo;
  item.seguimientos = [...getSeguimientos(item), {
    fecha: todayStr,
    nota: 'Control realizado sin observaciones nuevas; se reprograma el seguimiento.',
    proximo,
    auto: true
  }];
  saveFindings();
  renderAll();
  await syncEquiposToCiclos([item.equipo]);
  await sincronizarSeguimientoModulo(item);
  showToast(`Seguimiento reprogramado: ${item.equipo} → ${fechaCL(proximo, proximo)}.`);
}

// ---------------------------------------------------------------------------
// Módulo «Seguimientos» (D2, un solo sentido): un hallazgo «En seguimiento» crea
// o actualiza moncon_fichas_equipo_v1/seguimientos/{MH}/HAL_<id> (misma llave
// que la migración). Al cerrar el hallazgo se PREGUNTA si cerrar también el
// seguimiento, porque puede seguir por otra razón. El módulo nunca escribe aquí.
// ---------------------------------------------------------------------------
const RUTA_SEGUIMIENTOS = rutaSeguimientos(CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones);
function ctxSeguimientoModulo() {
  const perfil = window.MonconAuth && window.MonconAuth.profile;
  return { hoy: todayISO(), por: (perfil && (perfil.nombre || perfil.email)) || '', ahora: Date.now() };
}
async function leerSeguimientoHallazgo(mh, hallazgoId) {
  if (!isValidMhCode(mh) || !hallazgoId) return null;
  const snap = await get(ref(db, `${RUTA_SEGUIMIENTOS}/${mh}/${idHallazgo(hallazgoId)}`));
  return snap.exists() ? { ...snap.val(), mh, id: idHallazgo(hallazgoId) } : null;
}
async function escribirSeguimientoModulo(seg, parche, accion, mh, detalle) {
  const problemas = parcheSoloAgrega(seg ? { [seg.mh]: { [seg.id]: seg } } : {}, parche);
  if (problemas.length) throw new Error(problemas[0]);
  await update(ref(db, RUTA_SEGUIMIENTOS), parche);
  try { window.MonconAudit?.log('seguimientos', accion, mh, detalle); } catch (_) { /* sin auditoría */ }
}
async function sincronizarSeguimientoModulo(item, equipoAnterior = '') {
  if (!item || estadoVisible(item) !== 'seguimiento' || !isValidMhCode(item.equipo)) return;
  try {
    const actual = await leerSeguimientoHallazgo(item.equipo, item.id);
    const { parche, accion } = parcheDesdeHallazgo(item, actual, ctxSeguimientoModulo());
    if (accion !== 'nada') await escribirSeguimientoModulo(actual, parche, `hallazgo_${accion}`, item.equipo, `Hallazgo ${item.id} · cada ${item.freqDias} d`);
    const antes = String(equipoAnterior || '').trim().toUpperCase();
    if (antes && antes !== item.equipo) {
      const viejo = await leerSeguimientoHallazgo(antes, item.id);
      if (viejo && viejo.estado !== 'CERRADO') {
        const c = cerrarSeguimiento(viejo, { resultado: 'REEMPLAZADO', motivo: `El hallazgo pasó al equipo ${item.equipo}` }, ctxSeguimientoModulo());
        if (!c.errores.length) await escribirSeguimientoModulo(viejo, c.parche, 'hallazgo_movido', antes, `Hallazgo ${item.id} → ${item.equipo}`);
      }
    }
  } catch (err) {
    console.warn('No se pudo actualizar el módulo Seguimientos:', err);
    showToast(`Hallazgo guardado, pero no se pudo actualizar el módulo Seguimientos: ${err.message}`, true);
  }
}
async function preguntarCierreSeguimiento(item, modo = 'cerrado') {
  if (!item || !isValidMhCode(item.equipo)) return;
  let seg = null;
  try { seg = await leerSeguimientoHallazgo(item.equipo, item.id); } catch (err) { console.warn('No se pudo leer el seguimiento del hallazgo:', err); return; }
  if (!seg || seg.estado === 'CERRADO') return;
  const texto = await window.MonconUI.prompt({
    title: '¿Cerrar también el seguimiento?',
    message: modo === 'abierto'
      ? `El hallazgo de ${item.equipo} dejó de estar «En seguimiento» (vuelve a «Abierto») y tiene abierto el seguimiento «${seg.titulo || 'del hallazgo'}» en el módulo Seguimientos. Puede seguir abierto por otra razón.\nSi lo cierras queda como «Resuelto» con este motivo:`
      : `${item.equipo} tiene abierto el seguimiento «${seg.titulo || 'del hallazgo'}» en el módulo Seguimientos. Puede seguir abierto por otra razón.\nSi lo cierras queda como «Resuelto» con este motivo:`,
    defaultValue: modo === 'abierto' ? '' : (item.notaCierre || ''),
    confirmText: 'Cerrar seguimiento',
    cancelText: 'Dejarlo abierto'
  });
  if (texto === null || texto === undefined) return;
  const { parche, errores } = modo === 'abierto'
    ? parcheFinSeguimientoDesdeHallazgo(seg, String(texto).trim(), ctxSeguimientoModulo())
    : parcheCierreDesdeHallazgo(seg, { ...item, notaCierre: String(texto).trim() || item.notaCierre }, ctxSeguimientoModulo());
  if (errores.length) { showToast(errores[0], true); return; }
  try {
    await escribirSeguimientoModulo(seg, parche, modo === 'abierto' ? 'hallazgo_sin_seguimiento' : 'hallazgo_cerrado', item.equipo, `Hallazgo ${item.id}`);
    showToast(`Seguimiento de ${item.equipo} cerrado como «Resuelto».`);
  } catch (err) {
    showToast(`No se pudo cerrar el seguimiento: ${err.message}`, true);
  }
}
async function sincronizarSeguimientosImportados(items) {
  for (const it of (items || [])) {
    if (it && estadoVisible(it) === 'seguimiento') await sincronizarSeguimientoModulo(it);
  }
}

async function syncEquiposToCiclos(equipos) {
  const unique = [...new Set((equipos || []).filter(Boolean).map(e => String(e).trim().toUpperCase()))];
  for (const eq of unique) {
    if (!isValidMhCode(eq)) continue;
    try {
      await syncEquipoToCiclos(eq);
    } catch (err) {
      console.error('Error sincronizando con control de ciclos:', eq, err);
      showToast(`No se pudo sincronizar ${eq} con Control de Ciclos: ${err.message}`, true);
    }
  }
}

async function syncEquipoToCiclos(equipo) {
  const active = findings.filter(f =>
    f.equipo === equipo &&
    f.estado === 'ACTIVO' &&
    f.syncCiclos !== false
  );

  const cfg = ciclosConfig[equipo] || {};

  if (active.length) {
    const sevOrder = { CRITICA: 0, ALTA: 1, MEDIA: 2 };
    const primary = active.slice().sort((a, b) =>
      (sevOrder[a.severidad] ?? 3) - (sevOrder[b.severidad] ?? 3) ||
      (Number(a.freqDias) || 7) - (Number(b.freqDias) || 7) ||
      String(b.fechaDeteccion || '').localeCompare(String(a.fechaDeteccion || ''))
    )[0];

    const freq = Math.min(...active.map(f => Math.max(1, Math.min(365, Number(f.freqDias) || 7))));
    const last = lastFollowup(primary);
    const detail = last ? last.nota : primary.descripcion;
    const prefix = active.length > 1 ? `[${active.length} hallazgos] ` : '';
    const note = `${prefix}${primary.componente}: ${detail || 'Seguimiento de hallazgo'}`.slice(0, 180);

    const payload = {
      cycleDays: freq,
      note,
      findingId: primary.id,
      findingSince: primary.fechaDeteccion || '',
      findingCount: active.length
    };

    await update(ref(db, `${NODE_CICLOS_CONFIG}/${equipo}`), payload);
    ciclosConfig[equipo] = { ...ciclosConfig[equipo], ...payload };
    return;
  }

  // Sin hallazgos activos: si el seguimiento fue creado por Hallazgos, vuelve al
  // ciclo estándar del área (28 d; antes quedaba en 30 y seguía «en seguimiento»).
  if (cfg.findingId) {
    const areaEq = (findings.find(f => f.equipo === equipo) || {}).area || cfg.areaReal || '';
    const payload = {
      cycleDays: cicloEstandarDias(obtenerReglasArea(areaEq), CONFIG_PLANTA.operativo),
      note: '',
      findingId: null,
      findingSince: null,
      findingCount: null
    };
    await update(ref(db, `${NODE_CICLOS_CONFIG}/${equipo}`), payload);
    ciclosConfig[equipo] = { ...ciclosConfig[equipo], ...payload };
  }
}

function openResolveModal(id) {
  const item = findings.find(f => f.id === id);
  if (!item) return;
  resolvingId = id;
  document.getElementById('resolveSubtitle').textContent = `Equipo ${item.equipo} (${item.area}) · ${item.componente}: "${item.descripcion}"`;
  document.getElementById('rFechaSolucion').value = document.getElementById('todayRefInput').value || todayISO();
  document.getElementById('rNotaCierre').value = '';
  if (document.getElementById('rValorAntes')) document.getElementById('rValorAntes').value = item.valorAntes || '';
  if (document.getElementById('rValorDespues')) document.getElementById('rValorDespues').value = '';
  if (document.getElementById('rResultadoDiag')) document.getElementById('rResultadoDiag').value = 'confirmada';
  if (document.getElementById('rFallaEvitada')) document.getElementById('rFallaEvitada').checked = item.severidad !== 'MEDIA';
  if (document.getElementById('rHorasEvitadas')) {
    document.getElementById('rHorasEvitadas').value = item.severidad === 'CRITICA' ? 8 : (item.severidad === 'ALTA' ? 4 : 2);
  }
  document.getElementById('resolveModal').classList.remove('hidden');
}

async function confirmResolveFinding() {
  if (!resolvingId) return;
  const fechaSol = document.getElementById('rFechaSolucion').value || todayISO();
  const nota = document.getElementById('rNotaCierre').value.trim() || 'Condición normalizada y verificada en terreno.';
  const valorAntes = document.getElementById('rValorAntes')?.value.trim() || '';
  const valorDespues = document.getElementById('rValorDespues')?.value.trim() || '';
  const resultadoIntervencion = document.getElementById('rResultadoDiag')?.value || 'confirmada';
  const fallaEvitada = Boolean(document.getElementById('rFallaEvitada')?.checked);
  const horasEvitadas = Math.max(0, Number(document.getElementById('rHorasEvitadas')?.value || 0));

  const idx = findings.findIndex(f => f.id === resolvingId);
  const equipo = idx !== -1 ? findings[idx].equipo : '';
  if (idx !== -1) {
    findings[idx].estado = 'RESUELTO';
    // Cerrar termina el seguimiento marcado a mano (al reabrir vuelve como Abierto)
    delete findings[idx].enSeguimiento;
    delete findings[idx].seguimientoInicio;
    delete findings[idx].seguimientoFechas;
    findings[idx].fechaResuelto = fechaSol;
    findings[idx].notaCierre = nota;
    if (valorAntes) findings[idx].valorAntes = valorAntes;
    findings[idx].valorDespues = valorDespues;
    findings[idx].resultadoIntervencion = resultadoIntervencion;
    findings[idx].fallaEvitada = fallaEvitada;
    findings[idx].horasEvitadas = horasEvitadas;
  }

  saveFindings();
  closeModal('resolveModal');
  renderAll();
  await syncEquiposToCiclos([equipo]);
  showToast(`${equipo} resuelto y enviado al histórico. Seguimiento de Ciclos actualizado.`);
  if (idx !== -1) await preguntarCierreSeguimiento(findings[idx]);
}

async function reopenFinding(id) {
  const ok = await window.MonconUI.confirm({
    title: 'Reabrir condición',
    message: 'La condición volverá a la lista de Hallazgos Activos y su equipo regresará al seguimiento de Ciclos.',
    confirmText: 'Reabrir',
    icon: 'fa-rotate-left'
  });
  if (!ok) return;
  const idx = findings.findIndex(f => f.id === id);
  const equipo = idx !== -1 ? findings[idx].equipo : '';
  if (idx !== -1) {
    findings[idx].estado = 'ACTIVO';
    findings[idx].fechaResuelto = '';
    findings[idx].notaCierre = '';
  }
  saveFindings();
  renderAll();
  await syncEquiposToCiclos([equipo]);
  showToast(`Hallazgo reabierto. ${equipo} vuelve al seguimiento activo de Ciclos.`);
}

async function deleteFinding(id) {
  const ok = await window.MonconUI.confirm({
    title: 'Eliminar del historial',
    message: 'El registro se eliminará de forma permanente del historial. Esta acción no se puede deshacer.',
    confirmText: 'Eliminar',
    tone: 'danger'
  });
  if (!ok) return;
  const item = findings.find(f => f.id === id);
  const equipo = item ? item.equipo : '';
  findings = findings.filter(f => f.id !== id);
  saveFindings();
  renderAll();
  await syncEquiposToCiclos([equipo]);
}

// Fotos del hallazgo para el visor con zoom: todas las imágenes adjuntas o, si no
// hay, la foto principal.
export function fotosDeHallazgo(item) {
  if (!item) return [];
  const pie = [item.equipo, item.componente, item.fechaDeteccion].filter(Boolean).join(' · ');
  const adj = Array.isArray(item.adjuntos)
    ? item.adjuntos.filter((a) => a && a.tipo !== 'video' && (a.url || a.thumbUrl)).map((a) => ({ src: a.url || a.thumbUrl, alt: `Evidencia ${item.equipo || ''}`.trim(), caption: pie, ...(a.originalLocal === true && a.id ? { localId: a.id } : {}) }))
    : [];
  if (adj.length) return adj;
  return item.foto ? [{ src: item.foto, alt: `Evidencia ${item.equipo || ''}`.trim(), caption: pie }] : [];
}

async function openPhotoViewer(id, srcInicial) {
  const item = findings.find(f => f.id === id);
  if (!item) return;
  const fotos = fotosDeHallazgo(item);
  const inicio = Math.max(0, fotos.findIndex((f) => f.src === srcInicial));
  // Adjuntos de Terreno en Plan Spark: el original, si quedó en este teléfono; si no, la miniatura
  if (fotos.some((f) => f.localId)) {
    try {
      const { srcCompleto } = await import('./terreno-originales.js?v=2027-01-02v1');
      for (const f of fotos) if (f.localId) f.src = await srcCompleto({ id: f.localId, originalLocal: true, url: f.src });
    } catch {
      // sin IndexedDB: queda la miniatura
    }
  }
  // Originales en Cloudinary: el visor pide 1600 px (q_auto), no el archivo completo
  for (const f of fotos) f.src = visorCloudinary(f.src);
  if (await abrirVisorFotos(fotos, inicio)) return;
  if (!item.foto) return;
  document.getElementById('pvTitle').textContent = `${item.equipo} (${item.area}) · ${item.componente} · ${item.fechaDeteccion}`;
  document.getElementById('pvImg').src = visorCloudinary(item.foto);
  document.getElementById('pvDesc').textContent = item.descripcion;
  document.getElementById('photoViewerModal').classList.remove('hidden');
}

function openEquipmentHistory(equipo) {
  const eqItems = findings.filter(f => f.equipo === equipo).sort((a, b) => (b.fechaDeteccion || '').localeCompare(a.fechaDeteccion || ''));
  document.getElementById('eqHistTitle').textContent = `Historial Completo de Hallazgos · ${equipo}`;
  document.getElementById('eqHistSub').textContent = `${eqItems.length} eventos registrados (${eqItems.filter(x => x.estado === 'ACTIVO').length} activos, ${eqItems.filter(x => x.estado === 'RESUELTO').length} resueltos)`;

  document.getElementById('eqHistList').innerHTML = eqItems.map(f => `
    <div class="bg-white/90 border ${f.estado === 'ACTIVO' ? 'border-amber-300' : 'border-emerald-200'} rounded-xl p-3.5 flex gap-3.5 items-start">
      ${f.foto ? `<img src="${escapeHtml(miniaturaCloudinary(f.foto))}" loading="lazy" decoding="async" onclick="openPhotoViewer(${jsArg(f.id)})" class="w-20 h-20 object-cover rounded-lg border border-slate-200 cursor-pointer shrink-0" />` : ''}
      <div class="flex-1 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-xs text-amber-700">${escapeHtml(f.componente)} · ${escapeHtml(f.tecnica)}</span>
          ${f.estado === 'ACTIVO'
            ? '<span class="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-700 text-[10px] font-bold">ACTIVO</span>'
            : `<span class="px-2 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 text-[10px] font-bold">RESUELTO (${escapeHtml(f.fechaResuelto)})</span>`}
        </div>
        <p class="text-xs text-slate-700">${escapeHtml(f.descripcion)}</p>
        ${f.notaCierre ? `<p class="text-[11px] text-emerald-700"><strong>Solución:</strong> ${escapeHtml(f.notaCierre)}</p>` : ''}
        ${getSeguimientos(f).length ? `
          <div class="mt-1 border-l-2 border-sky-200 pl-2.5 space-y-1">
            <div class="text-[10px] uppercase tracking-wider text-sky-700 font-bold">Memoria de seguimiento</div>
            ${getSeguimientos(f).slice().sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || ''))).map(s => `
              <div class="text-[10px] text-slate-600">
                <span class="font-bold text-slate-700 mono">${escapeHtml(s.fecha)}</span>
                <span class="mx-1">·</span>${escapeHtml(s.nota)}
                ${s.proximo ? `<span class="text-slate-400">(próx. ${escapeHtml(s.proximo)})</span>` : ''}
              </div>
            `).join('')}
          </div>
        ` : ''}
        <div class="text-[10px] text-slate-500 mono">Detectado: ${escapeHtml(f.fechaDeteccion)} · Origen: ${escapeHtml(origenLabel(f.origen || 'TERRENO'))} ${f.aviso ? `· ${escapeHtml(f.aviso)}` : ''}</div>
      </div>
    </div>
  `).join('');

  document.getElementById('eqHistModal').classList.remove('hidden');
}

// ============================================================================
// IMPORTACIÓN Y EXPORTACIÓN (EXCEL .XLSX + RESPALDO JSON)
// ============================================================================
async function downloadExcelTemplate() {
  try {
    await ensureXLSX();
  } catch {
    notifyUser('No se pudo cargar la librería Excel. Revisa la conexión a Internet.');
    return;
  }
  const hoy = todayISO();
  const en7 = addDaysISO(hoy, 7);
  const detResuelto = addDaysISO(hoy, -13);
  const proxResuelto = addDaysISO(hoy, -6);
  const fecResuelto = addDaysISO(hoy, -2);
  const wsData = [
    ['Area', 'Equipo', 'Componente', 'Tecnica', 'Origen', 'Severidad', 'Aviso_SAP', 'Fecha_Deteccion', 'Frecuencia_Dias', 'Proximo_Seguimiento', 'Descripcion', 'Accion_Recomendada', 'Estado', 'Fecha_Resuelto', 'Nota_Cierre'],
    ['AR52', 'MH2709', 'Polea Motriz P1', 'Termografía', 'TERRENO', 'ALTA', 'A1 15984200', hoy, 7, en7, 'Temperatura 68 °C en descanso lado libre', 'Verificar lubricación y controlar en 7 días', 'ACTIVO', '', ''],
    ['AR61', 'MH2783', 'Polea Deflectora P4', 'Ultrasonido / END', 'PLATAFORMA', 'CRITICA', 'A1 15984205', detResuelto, 7, proxResuelto, 'Fisura en soldadura de disco', 'Cambio de polea ejecutado en parada', 'RESUELTO', fecResuelto, 'Polea reemplazada, sin indicaciones END']
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Hallazgos_MONCON');
  XLSX.writeFile(wb, 'Formato_Carga_Hallazgos_MONCON.xlsx');
}

function normalizeFinding(raw) {
  const pick = (...keys) => {
    for (const key of keys) {
      if (raw && raw[key] !== undefined && raw[key] !== null && raw[key] !== '') return raw[key];
    }
    return '';
  };

  const equipo = String(pick('equipo', 'Equipo') || '').trim().toUpperCase();
  const sevRaw = String(pick('severidad', 'Severidad') || 'ALTA')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const severidad = ['CRITICA', 'ALTA', 'MEDIA'].includes(sevRaw) ? sevRaw : 'ALTA';

  const fechaDeteccion = fmtDateVal(pick('fechaDeteccion', 'Fecha_Deteccion', 'fecha_deteccion')) || todayISO();
  const freqRaw = parseInt(pick('freqDias', 'Frecuencia_Dias', 'frecuencia_dias'), 10);
  const freqDias = Math.max(1, Math.min(365, freqRaw || freqSugerida(severidad)));
  const proximoSeg = fmtDateVal(pick('proximoSeg', 'Proximo_Seguimiento', 'proximo_seguimiento')) || addDaysISO(fechaDeteccion, freqDias);

  const estadoRaw = String(pick('estado', 'Estado') || 'ACTIVO').trim().toUpperCase();
  const estado = estadoRaw === 'RESUELTO' ? 'RESUELTO' : 'ACTIVO';
  // «En seguimiento» marcado a mano (Excel: Estado EN_SEGUIMIENTO / En seguimiento)
  const enSeguimiento = estado === 'ACTIVO' && (raw.enSeguimiento === true || /^EN[_ ]?SEGUIMIENTO$|^SEGUIMIENTO$/.test(estadoRaw.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
  const seguimientoFechas = normalizarFechasPlan(raw.seguimientoFechas);
  const seguimientoInicio = isoValido(raw.seguimientoInicio);

  const fotoRaw = String(pick('foto', 'Foto') || '').trim();
  const foto = (/^data:image\/(jpeg|png|webp);base64,/i.test(fotoRaw) || /^https?:\/\//i.test(fotoRaw)) ? fotoRaw : '';

  const origenRaw = String(pick('origen', 'Origen') || 'TERRENO')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  let origen = 'TERRENO';
  if (origenRaw.startsWith('PLATAFORMA') || origenRaw.includes('ANALISIS')) origen = 'PLATAFORMA';
  else if (origenRaw.startsWith('SAP') || origenRaw.includes('AVISO')) origen = 'SAP';
  else if (origenRaw.startsWith('EXTERNO') || origenRaw.includes('REPORTE')) origen = 'EXTERNO';

  const seguimientosRaw = Array.isArray(raw.seguimientos) ? raw.seguimientos : [];
  const seguimientos = seguimientosRaw
    .filter(s => s && typeof s === 'object' && String(s.nota || '').trim())
    .map(s => ({
      fecha: fmtDateVal(s.fecha) || todayISO(),
      nota: String(s.nota || '').trim(),
      proximo: fmtDateVal(s.proximo),
      auto: !!s.auto
    }));

  return {
    id: String(pick('id', 'ID') || '').trim(),
    area: String(pick('area', 'Area') || EQ_AREA_MAP[equipo] || 'PLANTA').trim().toUpperCase(),
    equipo,
    componente: String(pick('componente', 'Componente') || 'General').trim(),
    tecnica: String(pick('tecnica', 'Tecnica', 'Técnica') || 'Inspección Visual / Mecánica').trim(),
    origen,
    syncCiclos: raw.syncCiclos !== false,
    seguimientos,
    severidad,
    aviso: String(pick('aviso', 'Aviso_SAP', 'aviso_sap') || '').trim(),
    fechaDeteccion,
    freqDias,
    proximoSeg,
    descripcion: String(pick('descripcion', 'Descripcion') || '').trim(),
    accion: String(pick('accion', 'Accion_Recomendada', 'accion_recomendada') || '').trim(),
    foto,
    estado,
    ...(enSeguimiento ? { enSeguimiento: true } : {}),
    ...(enSeguimiento && seguimientoInicio ? { seguimientoInicio } : {}),
    ...(enSeguimiento && seguimientoFechas.length ? { seguimientoFechas } : {}),
    fechaResuelto: fmtDateVal(pick('fechaResuelto', 'Fecha_Resuelto', 'fecha_resuelto')),
    notaCierre: String(pick('notaCierre', 'Nota_Cierre', 'nota_cierre') || '').trim()
  };
}

// Respaldo JSON con fotos en Base64: se suben a Cloudinary antes de escribir y el
// registro guarda la secure_url (miniatura w_400 en foto). Lo que no suba lo quita
// la guardia de saveFindings: nunca Base64 en la RTDB.
async function subirBase64Importados(items) {
  const conB64 = items.filter((f) => contieneBase64(f));
  if (!conB64.length) return 0;
  const cld = cloudinaryHallazgos();
  let fallidas = 0;
  if (cloudinaryConfigurado(cld) && navigator.onLine) {
    const cache = {};
    const subir = async (dataUrl, nombre, tipo) => subirACloudinary(await (await fetch(dataUrl)).blob(), nombre, tipo, { cfg: cld });
    for (const f of conB64) {
      const r = await parcheMigracion(f, { subir, cache, id: f.id });
      for (const [ruta, val] of Object.entries(r.parche)) {
        const partes = ruta.split('/'); let o = f;
        for (const k of partes.slice(0, -1)) o = o[k];
        o[partes[partes.length - 1]] = val;
      }
      fallidas += r.errores.length;
    }
  } else {
    fallidas = conB64.reduce((a, f) => a + (contieneBase64(f) ? 1 : 0), 0);
  }
  if (fallidas) notifyUser(`${fallidas} foto(s) en Base64 del respaldo no se pudieron subir a la nube y no se importaron (la base guarda solo URLs).`, 'warning');
  return fallidas;
}

function avisarFaseHallazgos(fase, datos = {}) {
  try { window.dispatchEvent(new CustomEvent('moncon-import-fase', { detail: { fase, ...datos } })); } catch { /* nada */ }
}

function handleImportFile(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (file.name.endsWith('.json')) {
    const reader = new FileReader();
    reader.onload = async function(e) {
      try {
        const imported = JSON.parse(e.target.result);
        const arr = Array.isArray(imported)
          ? imported
          : (imported && Array.isArray(imported.findings) ? imported.findings : null);

        if (!arr) {
          const msg = 'El JSON debe contener un arreglo de hallazgos (o { "findings": [...] }).';
          notifyUser(msg);
          avisarFaseHallazgos('error', { texto: msg });
          return;
        }

        const existingIds = new Set(findings.map(f => f.id));
        const affected = new Set();
        const nuevosJson = [];
        let added = 0;
        let skipped = 0;

        arr.forEach((raw, idx) => {
          if (!raw || typeof raw !== 'object') { skipped++; return; }
          const item = normalizeFinding(raw);
          if (!isValidMhCode(item.equipo) || !item.descripcion) { skipped++; return; }
          if (!item.id) item.id = 'H-IMP-' + Date.now() + '-' + idx;
          if (existingIds.has(item.id)) { skipped++; return; }
          existingIds.add(item.id);
          findings.push(item);
          nuevosJson.push(item);
          affected.add(item.equipo);
          added++;
        });

        await subirBase64Importados(nuevosJson);
        saveFindings();
        populateDatalistAndFilters();
        renderAll();
        await syncEquiposToCiclos([...affected]);
        await sincronizarSeguimientosImportados(findings.filter(f => affected.has(f.equipo)));
        notifyUser(`Respaldo JSON importado: ${added} nuevos, ${skipped} omitidos (sin MH, sin descripción o duplicados).`);
        avisarFaseHallazgos('guardado', {
          resumen: { leidos: arr.length, nuevos: added, actualizados: 0, yaEstaban: skipped, sinCambios: added === 0, equipos: [...affected] }
        });
      } catch (err) {
        const msg = 'Error al leer JSON: ' + err.message;
        notifyUser(msg);
        avisarFaseHallazgos('error', { texto: msg });
      }
    };
    reader.readAsText(file);
  } else {
    const reader = new FileReader();
    reader.onload = async function(e) {
      try {
        const data = new Uint8Array(e.target.result);
        avisarFaseHallazgos('paso', { texto: `Leyendo hallazgos de «${file.name}»…`, fraccion: 0.35 });
        await ensureXLSX();
        const wb = await leerLibroExcel(e.target.result, { type: 'array', cellDates: true });
        const normHdr = (v) => String(v == null ? '' : v)
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .toLowerCase().replace(/[^a-z0-9]/g, '');
        const H_ALIAS = {
          equipo: ['equipo', 'tagequipo', 'tag', 'mh', 'codigoequipo'],
          descripcion: ['descripcion', 'hallazgo', 'detalle', 'observacion', 'observaciones', 'sintoma'],
          area: ['area', 'sector', 'subarea'],
          componente: ['componente', 'punto', 'puntomedicion', 'elemento'],
          tecnica: ['tecnica', 'especialidad', 'metodo'],
          origen: ['origen', 'fuente'],
          severidad: ['severidad', 'criticidad', 'prioridad'],
          aviso: ['avisosap', 'aviso', 'nroaviso', 'naviso', 'orden'],
          fechaDeteccion: ['fechadeteccion', 'fecha', 'fechahallazgo', 'fechamedicion'],
          freqDias: ['frecuenciadias', 'frecuencia', 'diasciclo'],
          proximoSeg: ['proximoseguimiento', 'fechaseguimiento', 'proxseg'],
          accion: ['accionrecomendada', 'accion', 'recomendacion', 'accioncorrectiva'],
          estado: ['estado', 'estatus', 'condicion'],
          fechaResuelto: ['fecharesuelto', 'fechacierre', 'fecharesolucion'],
          notaCierre: ['notacierre', 'observacioncierre', 'comentario']
        };
        const allHAlias = new Set(Object.values(H_ALIAS).flat());

        // Elegir la hoja con más encabezados de hallazgos (o la primera con >=2 filas no vacías)
        let bestMatrix = [];
        let bestHeaderIdx = 0;
        let bestScore = -1;
        let fallbackMatrix = [];
        for (const sName of wb.SheetNames || []) {
          const wsTry = wb.Sheets[sName];
          if (!wsTry) continue;
          const m = XLSX.utils.sheet_to_json(wsTry, { header: 1, defval: '' });
          const nonEmpty = m.filter((row) => Array.isArray(row) && row.some((c) => String(c == null ? '' : c).trim() !== ''));
          if (nonEmpty.length >= 2 && !fallbackMatrix.length) fallbackMatrix = m;
          for (let i = 0; i < Math.min(m.length, 25); i++) {
            const row = Array.isArray(m[i]) ? m[i] : [];
            const toks = row.map(normHdr).filter(Boolean);
            const score = toks.reduce((acc, t) => acc + (allHAlias.has(t) ? 1 : 0), 0);
            if (score > bestScore && nonEmpty.length >= 2) {
              bestScore = score;
              bestHeaderIdx = i;
              bestMatrix = m;
            }
          }
        }
        const matrix = bestMatrix.length ? bestMatrix : fallbackMatrix;
        if (!matrix.length || matrix.length < 2) {
          const msg = 'No se encontraron filas con datos en el archivo Excel de hallazgos.';
          notifyUser(msg, 'warning');
          avisarFaseHallazgos('error', { texto: msg });
          return;
        }
        const headerToks = (matrix[bestHeaderIdx] || []).map(normHdr);
        const colIdx = {};
        Object.entries(H_ALIAS).forEach(([k, aliases]) => {
          for (const a of aliases) {
            const idx = headerToks.indexOf(a);
            if (idx !== -1) { colIdx[k] = idx; break; }
          }
        });
        const getVal = (row, k) => (colIdx[k] !== undefined && row[colIdx[k]] != null ? row[colIdx[k]] : '');

        const affected = new Set();
        let added = 0;
        let skipped = 0;
        let yaExistian = 0;
        // Regla de Excel históricos: solo se agregan hallazgos que no existen
        // (llave equipo + fecha de detección + descripción); nunca se sobrescribe uno existente.
        const existingKeys = new Set(findings.map(f => `${f.equipo}|${f.fechaDeteccion}|${f.descripcion}`));
        const existingIds = new Set(findings.map(f => f.id));
        for (let rIdx = bestHeaderIdx + 1; rIdx < matrix.length; rIdx++) {
          const r = matrix[rIdx];
          if (!Array.isArray(r) || r.every((c) => String(c == null ? '' : c).trim() === '')) continue;
          const eqRaw = String(getVal(r, 'equipo')).trim().toUpperCase();
          const eqMatch = eqRaw.match(/\bMH[\s-]*(\d{3,6}[A-Z]?)\b/);
          const eq = eqMatch ? `MH${eqMatch[1]}` : eqRaw;
          const desc = String(getVal(r, 'descripcion')).trim();
          if (!isValidMhCode(eq) || !desc) { skipped++; continue; }

          const item = normalizeFinding({
            equipo: eq,
            area: getVal(r, 'area'),
            componente: getVal(r, 'componente'),
            tecnica: getVal(r, 'tecnica'),
            origen: getVal(r, 'origen'),
            severidad: getVal(r, 'severidad'),
            aviso: getVal(r, 'aviso'),
            fechaDeteccion: getVal(r, 'fechaDeteccion'),
            freqDias: getVal(r, 'freqDias'),
            proximoSeg: getVal(r, 'proximoSeg'),
            descripcion: desc,
            accion: getVal(r, 'accion'),
            estado: getVal(r, 'estado'),
            fechaResuelto: getVal(r, 'fechaResuelto'),
            notaCierre: getVal(r, 'notaCierre')
          });

          const key = `${item.equipo}|${item.fechaDeteccion}|${item.descripcion}`;
          // ID determinista: reimportar el mismo Excel genera el mismo ID y no duplica.
          item.id = `H-XLS-${item.equipo}-${String(item.fechaDeteccion || 'SIN-FECHA').replace(/[.#$[\]/]/g, '-')}-${hashCortoDeterminista(key)}`;
          if (existingKeys.has(key) || existingIds.has(item.id)) { yaExistian++; continue; }
          existingKeys.add(key);
          existingIds.add(item.id);
          findings.unshift(item);
          affected.add(item.equipo);
          added++;
        }

        if (added === 0 && yaExistian === 0 && skipped > 0) {
          const msg = `No se encontraron filas válidas en "${file.name}" (${skipped} omitidas: revisa que existan columnas Equipo MH y Descripción).`;
          notifyUser(msg, 'warning');
          avisarFaseHallazgos('error', { texto: msg });
          return;
        }
        saveFindings();
        populateDatalistAndFilters();
        renderAll();
        await syncEquiposToCiclos([...affected]);
        await sincronizarSeguimientosImportados(findings.filter(f => affected.has(f.equipo)));
        notifyUser(`Excel importado: ${textoResumenImportacion({ nuevas: added, yaExistian })}${skipped ? `, ${skipped} filas inválidas (sin MH o sin descripción)` : ''}.`);
        avisarFaseHallazgos('guardado', {
          resumen: {
            leidos: added + yaExistian,
            nuevos: added,
            actualizados: 0,
            yaEstaban: yaExistian,
            sinCambios: added === 0,
            equipos: [...affected]
          }
        });
      } catch (err) {
        const msg = 'Error al leer Excel: ' + err.message;
        notifyUser(msg);
        avisarFaseHallazgos('error', { texto: msg });
      }
    };
    reader.readAsArrayBuffer(file);
  }
  event.target.value = '';
}

function fmtDateVal(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val)) {
    return formatDateLocal(val);
  }
  if (typeof val === 'number' && isFinite(val)) {
    const dt = new Date(1899, 11, 30);
    dt.setDate(dt.getDate() + Math.floor(val));
    return formatDateLocal(dt);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    let dd = a;
    let mm = b;
    if (a > 12) { dd = a; mm = b; }
    else if (b > 12) { dd = b; mm = a; }
    const yyyy = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }
  return '';
}

// ---------------------------------------------------------------------------
// PDF de hallazgos: primero se elige qué entra (período por fecha de detección,
// estado, severidad y casilla por hallazgo) y después se arma con la misma
// estructura corporativa de los demás módulos (hallazgos-pdf-core.js).
// ---------------------------------------------------------------------------
const pdfSel = { excluidos: new Set(), enlazado: false, visibles: [] };
const SEV_TXT_PDF = { CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Media' };

function leerSeleccionPdf() {
  const periodo = (document.querySelector('input[name="pdfSelPeriodo"]:checked') || {}).value || 'todos';
  const formato = (document.querySelector('input[name="pdfSelFormato"]:checked') || {}).value || 'boletin';
  const respEl = document.getElementById('pdfSelResponsable');
  const agruparEl = document.getElementById('pdfSelAgrupar');
  return {
    formato,
    agruparPor: agruparEl ? agruparEl.value : 'severidad',
    // el PDF sale en el mismo orden que las tarjetas (selector «Orden»)
    orden: vistaHallazgos.orden,
    responsable: respEl ? respEl.value.trim() : '',
    periodo,
    fecha: document.getElementById('pdfSelFecha').value,
    desde: document.getElementById('pdfSelDesde').value,
    hasta: document.getElementById('pdfSelHasta').value,
    estado: document.getElementById('pdfSelEstado').value,
    // Con la vista filtrada por equipo (?mh=), el PDF sale solo de ese equipo y lo dice.
    mh: filtroMh,
    severidades: Array.from(document.querySelectorAll('input[name="pdfSelSev"]:checked')).map((el) => el.value)
  };
}

function pintarListaPdf() {
  const sel = leerSeleccionPdf();
  const respBox = document.getElementById('pdfSelRespBox');
  if (respBox) respBox.classList.toggle('hidden', sel.formato === 'corporativo');
  const fechaBox = document.getElementById('pdfSelFechaBox');
  const rangoBox = document.getElementById('pdfSelRangoBox');
  fechaBox.classList.toggle('hidden', !(sel.periodo === 'dia' || sel.periodo === 'semana'));
  rangoBox.classList.toggle('hidden', sel.periodo !== 'rango');
  document.getElementById('pdfSelFechaLabel').textContent = sel.periodo === 'semana' ? 'Cualquier día de la semana' : 'Día';
  const r = sel.periodo === 'semana' ? rangoPeriodo(sel) : null;
  document.getElementById('pdfSelSemanaTxt').textContent = r ? r.texto : '';

  const lista = filtrarParaPdf(findings.filter((f) => f && isValidMhCode(f.equipo)), sel);
  pdfSel.visibles = lista;
  const ul = document.getElementById('pdfSelLista');
  if (!lista.length) {
    ul.innerHTML = '<li class="px-3 py-4 text-center text-slate-500">No hay hallazgos con esta selección.</li>';
  } else {
    ul.innerHTML = lista.map((f) => {
      const id = String(f.id);
      const marcado = !pdfSel.excluidos.has(id);
      const cerrado = esHallazgoResuelto(f);
      const sevCls = f.severidad === 'CRITICA' ? 'text-rose-700' : (f.severidad === 'ALTA' ? 'text-amber-700' : 'text-sky-700');
      return `<li class="px-3 py-2"><label class="flex items-start gap-2 cursor-pointer">
        <input type="checkbox" class="mt-0.5" data-pdf-id="${escapeHtml(id)}" ${marcado ? 'checked' : ''} />
        <span class="min-w-0"><span class="font-semibold text-slate-900 mono">${escapeHtml(f.equipo)}</span>
        <span class="text-slate-500"> · ${escapeHtml(f.area || '—')} · </span><span class="font-semibold ${sevCls}">${escapeHtml(SEV_TXT_PDF[f.severidad] || f.severidad || '—')}</span>
        <span class="text-slate-500 mono"> · ${escapeHtml(f.fechaDeteccion || 's/f')}${cerrado ? ' · resuelto' : ''}</span>
        <span class="block text-slate-600 truncate">${escapeHtml(f.componente || '')}${f.componente && f.descripcion ? ': ' : ''}${escapeHtml(f.descripcion || '')}</span></span>
      </label></li>`;
    }).join('');
  }
  actualizarConteoPdf();
}

function actualizarConteoPdf() {
  const n = pdfSel.visibles.filter((f) => !pdfSel.excluidos.has(String(f.id))).length;
  document.getElementById('pdfSelConteo').textContent = `${n} de ${pdfSel.visibles.length} hallazgo(s) en el PDF${filtroMh ? ` · solo ${filtroMh}` : ''}`;
  const elegidos = pdfSel.visibles.filter((f) => !pdfSel.excluidos.has(String(f.id)));
  const plan = planFotos(elegidos);
  const txtFotos = document.getElementById('pdfSelFotosTxt');
  if (txtFotos) {
    txtFotos.textContent = plan.items.length
      ? `${plan.items.length} foto(s) de ${plan.conFoto} hallazgo(s), ${plan.columnas} por fila`
      : 'Ninguno de los elegidos tiene foto';
  }
  const btn = document.getElementById('pdfSelGenerar');
  btn.disabled = n === 0;
  btn.textContent = n ? `Generar PDF (${n})` : 'Generar PDF';
}

function enlazarSeleccionPdf() {
  if (pdfSel.enlazado) return;
  pdfSel.enlazado = true;
  const modal = document.getElementById('pdfSelModal');
  modal.addEventListener('change', (e) => {
    const el = e.target;
    if (el && el.id === 'pdfSelAgrupar') pdfSel.agruparElegido = true;
    if (el && el.dataset && el.dataset.pdfId !== undefined) {
      if (el.checked) pdfSel.excluidos.delete(el.dataset.pdfId);
      else pdfSel.excluidos.add(el.dataset.pdfId);
      actualizarConteoPdf();
      return;
    }
    pintarListaPdf();
  });
  document.getElementById('pdfSelTodos').addEventListener('click', () => {
    pdfSel.visibles.forEach((f) => pdfSel.excluidos.delete(String(f.id)));
    pintarListaPdf();
  });
  document.getElementById('pdfSelNinguno').addEventListener('click', () => {
    pdfSel.visibles.forEach((f) => pdfSel.excluidos.add(String(f.id)));
    pintarListaPdf();
  });
  document.getElementById('pdfSelGenerar').addEventListener('click', generarPdfSeleccion);
}

function exportPdfReport() {
  enlazarSeleccionPdf();
  // Agrupación del PDF = la de la pantalla (Área / Equipo); sin agrupar → por criticidad,
  // que leída de corrido es el mismo orden «Prioridad».
  const agruparEl = document.getElementById('pdfSelAgrupar');
  if (agruparEl && !pdfSel.agruparElegido) agruparEl.value = vistaHallazgos.agrupar === 'ninguno' ? 'severidad' : vistaHallazgos.agrupar;
  const hoy = document.getElementById('todayRefInput').value || todayISO();
  const fecha = document.getElementById('pdfSelFecha');
  if (!fecha.value) fecha.value = hoy;
  const respEl = document.getElementById('pdfSelResponsable');
  if (respEl && !respEl.value) {
    const perfil = window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre;
    const eqDefault = window.CONFIG_PLANTA && window.CONFIG_PLANTA.identidad && window.CONFIG_PLANTA.identidad.equipo;
    respEl.value = perfil || eqDefault || '';
  }
  pintarListaPdf();
  document.getElementById('pdfSelModal').classList.remove('hidden');
}

async function generarPdfSeleccion() {
  const sel = leerSeleccionPdf();
  const elegidos = pdfSel.visibles.filter((f) => !pdfSel.excluidos.has(String(f.id)));
  if (!elegidos.length) return;
  const btn = document.getElementById('pdfSelGenerar');
  btn.disabled = true;
  try {
    const hoy = document.getElementById('todayRefInput').value || todayISO();
    const conFotos = document.getElementById('pdfSelFotos');

    if (sel.formato === 'boletin') {
      const identidad = (window.CONFIG_PLANTA && window.CONFIG_PLANTA.identidad) || {};
      const ubi = (window.CONFIG_PLANTA && window.CONFIG_PLANTA.ubicacion) || {};
      const ubicacionTxt = [ubi.zona || ubi.region || 'Valle de Huasco', identidad.unidad || 'CMP'].filter(Boolean).join(' | ');
      const boletin = prepararBoletinTremorHallazgos(elegidos, {
        hoy,
        sel,
        agruparPor: sel.agruparPor,
        responsable: sel.responsable || identidad.equipo || 'Equipo Monitoreo de Condiciones',
        organizacion: identidad.organizacion || 'CPF Ingeniería Ltda',
        planta: identidad.planta || identidad.faena || 'Mina Los Colorados',
        ubicacion: ubicacionTxt
      });
      if (conFotos && conFotos.checked) {
        const tarjetasConFoto = boletin.fichas.filter((t) => t.fotoUrl);
        await usarOriginalesLocalesPdf(tarjetasConFoto, 'fotoUrl', 'fotoLocalId');
        if (tarjetasConFoto.length) {
          btn.textContent = `Cargando ${tarjetasConFoto.length} foto(s)…`;
          const unicas = Array.from(new Set(tarjetasConFoto.map((t) => t.fotoUrl)));
          const mapa = new Map();
          let i = 0;
          const worker = async () => {
            while (i < unicas.length) {
              const url = unicas[i++];
              try {
                // Proporción de la foto en Boletín A4 (45 × 32 mm ≈ 0.71)
                mapa.set(url, await fotoAJpegPdf(url, 680, 0.71));
              } catch (err) {
                console.warn('Foto para boletín PDF:', err);
              }
            }
          };
          await Promise.all([worker(), worker(), worker(), worker()]);
          tarjetasConFoto.forEach((t) => { t.fotoDataUrl = mapa.get(t.fotoUrl) || null; });
        }
      }
      closeModal('pdfSelModal');
      await generateHallazgosBoletinPdf(boletin);
      return;
    }

    if (sel.formato === 'visual') {
      const identidad = (window.CONFIG_PLANTA && window.CONFIG_PLANTA.identidad) || {};
      const ubi = (window.CONFIG_PLANTA && window.CONFIG_PLANTA.ubicacion) || {};
      const ubicacionTxt = [ubi.zona || ubi.region || 'Valle de Huasco', identidad.unidad || 'CMP'].filter(Boolean).join(' | ');
      const deck = prepararLaminasHallazgosVisual(elegidos, {
        hoy,
        sel,
        porLamina: 4,
        agruparPor: sel.agruparPor,
        responsable: sel.responsable || identidad.equipo || 'Equipo Monitoreo de Condiciones',
        organizacion: identidad.organizacion || 'CPF Ingeniería Ltda',
        planta: identidad.planta || identidad.faena || 'Mina Los Colorados',
        ubicacion: ubicacionTxt
      });
      if (conFotos && conFotos.checked) {
        const tarjetasConFoto = deck.laminas.flatMap((l) => l.tarjetas).filter((t) => t.fotoUrl);
        await usarOriginalesLocalesPdf(tarjetasConFoto, 'fotoUrl', 'fotoLocalId');
        if (tarjetasConFoto.length) {
          btn.textContent = `Cargando ${tarjetasConFoto.length} foto(s)…`;
          const unicas = Array.from(new Set(tarjetasConFoto.map((t) => t.fotoUrl)));
          const mapa = new Map();
          let i = 0;
          const worker = async () => {
            while (i < unicas.length) {
              const url = unicas[i++];
              try {
                // Proporción de la foto en lámina 2×2 Tremor (52 × 38 mm ≈ 0.73)
                mapa.set(url, await fotoAJpegPdf(url, 720, 0.73));
              } catch (err) {
                console.warn('Foto para presentación PDF:', err);
              }
            }
          };
          await Promise.all([worker(), worker(), worker(), worker()]);
          tarjetasConFoto.forEach((t) => { t.fotoDataUrl = mapa.get(t.fotoUrl) || null; });
        }
      }
      closeModal('pdfSelModal');
      await generateHallazgosDeckPdf(deck);
      return;
    }

    const opciones = opcionesPdfHallazgos(elegidos, {
      hoy,
      sel,
      etiquetaOrigen: (f) => origenLabel(f.origen || 'TERRENO')
    });
    if (conFotos && conFotos.checked) {
      const plan = planFotos(elegidos);
      if (plan.items.length) {
        btn.textContent = `Cargando ${plan.items.length} foto(s)…`;
        const anchoPx = plan.columnas >= 4 ? 420 : (plan.columnas === 3 ? 560 : 820);
        await usarOriginalesLocalesPdf(plan.items, 'fuente', 'localId');
        const listas = await cargarFotosPdf(plan.items, anchoPx);
        const fallidas = listas.filter((it) => !it.dataUrl).length;
        const notas = [];
        if (plan.recortadas) notas.push(`Se muestran las primeras ${plan.items.length} fotos para que el archivo no pese demasiado.`);
        if (fallidas) notas.push(`${fallidas} foto(s) no se pudieron descargar (sin señal o archivo borrado).`);
        if (plan.porHallazgo === 1 && plan.conFoto > 1) notas.push('Con muchos hallazgos va una foto por cada uno; el resto queda en la página.');
        opciones.sections.push({
          heading: `Evidencia fotográfica (${plan.conFoto} hallazgo${plan.conFoto === 1 ? '' : 's'} con foto)`,
          gallery: { columns: plan.columnas, ratio: 0.75, items: listas, note: notas.join(' ') }
        });
      }
    }
    closeModal('pdfSelModal');
    await generateCorporatePdf(opciones);
  } catch (err) {
    console.error('PDF de hallazgos:', err);
    notifyUser('No se pudo generar el PDF: ' + (err && err.message ? err.message : err));
  } finally {
    actualizarConteoPdf();
  }
}
window.exportPdfReport = exportPdfReport;

async function exportAmenazasPptx() {
  try {
    const { descargarPptxAmenazas } = await import('./amenazas-pptx.js?v=2027-01-01v9');
    const hoy = (document.getElementById('todayRefInput') && document.getElementById('todayRefInput').value) || todayISO();
    const { fileName } = await descargarPptxAmenazas({ hallazgos: findings, fechaCorte: hoy });
    notifyUser(`Presentación PowerPoint generada: ${fileName}`);
  } catch (err) {
    console.error('PPTX de amenazas:', err);
    notifyUser('No se pudo generar el PowerPoint: ' + (err && err.message ? err.message : err));
  }
}
window.exportAmenazasPptx = exportAmenazasPptx;

async function exportHistoryExcel() {
  try {
    await ensureXLSX();
  } catch {
    notifyUser('No se pudo cargar la librería Excel. Revisa la conexión a Internet.');
    return;
  }
  const filtered = analysisFindings();
  const rows = filtered.map(f => {
    const last = lastFollowup(f);
    return {
      Area: f.area,
      Equipo: f.equipo,
      Componente: f.componente,
      Tecnica: f.tecnica,
      Origen: origenLabel(f.origen || 'TERRENO'),
      Severidad: f.severidad,
      Aviso_SAP: f.aviso,
      Fecha_Deteccion: f.fechaDeteccion,
      Frecuencia_Dias: f.freqDias,
      Proximo_Seguimiento: f.proximoSeg,
      Descripcion: f.descripcion,
      Accion_Recomendada: f.accion,
      Estado: estadoVisible(f) === 'seguimiento' ? 'EN_SEGUIMIENTO' : f.estado,
      Fecha_Resuelto: f.fechaResuelto,
      Nota_Cierre: f.notaCierre,
      N_Seguimientos: getSeguimientos(f).length,
      Ultimo_Seguimiento: last ? `${last.fecha}: ${last.nota}` : ''
    };
  });

  const areaRows = buildAreaSummary(filtered).map(a => ({
    Area: a.area,
    Total_Hallazgos: a.total,
    Activos: a.activos,
    Resueltos: a.resueltos,
    Tasa_Resolucion_pct: a.tasaResolucion,
    Criticos_Historicos: a.criticos,
    Criticos_Activos: a.criticosActivos,
    Origen_Terreno: a.origenes.TERRENO,
    Origen_Plataforma: a.origenes.PLATAFORMA,
    Origen_SAP: a.origenes.SAP,
    Origen_Externo: a.origenes.EXTERNO,
    Equipos_Afectados: a.equiposCount,
    Equipo_Mas_Fallas: a.topEquipo,
    Fallas_Equipo: a.topEquipoN,
    Componente_Mas_Recurrente: a.topComponente,
    Fallas_Componente: a.topComponenteN
  }));

  const equipmentRows = buildEquipmentRanking(filtered).map(e => {
    const mainComp = Object.entries(e.componentes).sort((a, b) => b[1] - a[1])[0] || ['—', 0];
    const mainTech = Object.entries(e.tecnicas).sort((a, b) => b[1] - a[1])[0] || ['—', 0];
    return {
      Area: e.area,
      Equipo: e.equipo,
      Total_Hallazgos: e.total,
      Activos: e.activos,
      Resueltos: e.resueltos,
      Tasa_Resolucion_pct: e.tasaResolucion,
      Criticos_Historicos: e.criticos,
      Criticos_Activos: e.criticosActivos,
      Origen_Terreno: e.origenes.TERRENO,
      Origen_Plataforma: e.origenes.PLATAFORMA,
      Origen_SAP: e.origenes.SAP,
      Origen_Externo: e.origenes.EXTERNO,
      Componente_Principal: mainComp[0],
      Fallas_Componente: mainComp[1],
      Tecnica_Principal: mainTech[0],
      Fallas_Tecnica: mainTech[1],
      Ultimo_Hallazgo: e.ultimo
    };
  });

  const trendRows = buildMonthlyTrend(analysisMonthCount(), filtered).map(m => ({
    Mes: m.key,
    Etiqueta: m.label,
    Detectados: m.detectados,
    Resueltos: m.resueltos,
    Activos: m.activos,
    Criticos: m.criticos,
    Balance: m.resueltos - m.detectados
  }));

  const techniqueRows = buildTechniqueSummary(filtered).map(t => ({
    Tecnica: t.tecnica,
    Total_Hallazgos: t.total,
    Activos: t.activos,
    Resueltos: t.resueltos,
    Criticos: t.criticos,
    Equipos_Afectados: t.equiposCount
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Bitacora_Hallazgos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(areaRows), 'Resumen_Area');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(equipmentRows), 'Resumen_Equipo');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(trendRows), 'Tendencia_Mensual');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(techniqueRows), 'Resumen_Tecnica');
  XLSX.writeFile(wb, `Analisis_Hallazgos_MONCON_${document.getElementById('todayRefInput').value}.xlsx`);
}

function exportBackupJSON() {
  const blob = new Blob([JSON.stringify(findings, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_Hallazgos_ConFotos_${document.getElementById('todayRefInput').value}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function plantaWa() {
  return (window.CONFIG_PLANTA && window.CONFIG_PLANTA.identidad && window.CONFIG_PLANTA.identidad.planta) || '';
}

function mostrarWa(titulo, texto) {
  document.getElementById('waModalTitle').textContent = titulo;
  document.getElementById('waText').value = texto;
  document.getElementById('waModal').classList.remove('hidden');
}

function openWhatsappReport() {
  const todayStr = document.getElementById('todayRefInput').value || todayISO();
  // Texto armado en js/reportes-wa.js: ordenado por severidad, fechas dd-mm-aaaa,
  // seguimientos vencidos marcados y el mismo criterio de "activo" que el PDF.
  mostrarWa('Reporte de Hallazgos Activos para WhatsApp', textoHallazgosWa({ planta: plantaWa(), hoy: todayStr, hallazgos: findings }));
}

function openAnalysisWhatsappReport() {
  const todayStr = document.getElementById('todayRefInput').value || todayISO();
  const filtered = analysisFindings();
  const areas = buildAreaSummary(filtered);
  const equipos = buildEquipmentRanking(filtered).slice(0, 10);
  const total = filtered.length;
  const activos = filtered.filter(f => f.estado === 'ACTIVO');
  const resueltos = filtered.filter(f => f.estado === 'RESUELTO');
  const criticosActivos = activos.filter(f => f.severidad === 'CRITICA');
  const tasa = total ? Math.round((resueltos.length / total) * 100) : 0;
  const globalOrigenes = emptyOrigenCounts();
  filtered.forEach(f => { globalOrigenes[f.origen || 'TERRENO']++; });
  const periodLabel = analysisPeriod === 'ALL' ? 'histórico completo' : `últimos ${analysisPeriod} meses`;
  const S = '   ';

  const L = [
    ...encabezadoWa('Reincidencia de fallas', plantaWa(), `${fechaCL(todayStr)} · Período: ${periodLabel}`),
    `📊 ${plural(total, 'hallazgo')} · ${plural(activos.length, 'activo')} · ${plural(resueltos.length, 'resuelto')} (${tasa}%)`,
    `🔴 Críticos activos: ${criticosActivos.length}`,
    `🧭 Origen: ${limpio(originSummary(globalOrigenes))}`,
    '',
    '*Resumen por área* (por volumen)'
  ];
  areas.slice(0, 8).forEach(a => {
    L.push(`📍 ${b(a.area, '*Sin área*')} · ${a.total} total · ${a.activos} activos · ${a.tasaResolucion}% resuelto`);
    L.push(`${S}Más fallas: ${limpio(a.topEquipo)} (${a.topEquipoN})`);
    L.push(`${S}Componente recurrente: ${limpio(a.topComponente)} (${a.topComponenteN})`);
    if (a.origenes.PLATAFORMA || a.origenes.SAP || a.origenes.EXTERNO) L.push(`${S}Origen: ${limpio(originSummary(a.origenes))}`);
    if (a.criticosActivos) L.push(`${S}⚠️ ${plural(a.criticosActivos, 'crítico activo', 'críticos activos')} por atender`);
  });

  L.push('', '*Equipos con más hallazgos*');
  equipos.forEach((e, i) => {
    const mainComp = Object.entries(e.componentes).sort((x, y) => y[1] - x[1])[0] || ['—', 0];
    L.push(`${i + 1}. ${b(e.equipo)} · ${limpio(e.area, 'Sin área')}`);
    L.push(`${S}${e.total} total · ${e.activos} activos · ${e.criticosActivos} críticos · ${e.tasaResolucion}% resuelto`);
    L.push(`${S}Componente principal: ${limpio(mainComp[0])} (${mainComp[1]})`);
  });

  if (criticosActivos.length) {
    L.push('', '*Prioridad inmediata (críticos activos)*');
    criticosActivos
      .slice()
      .sort((x, y) => String(x.proximoSeg || '').localeCompare(String(y.proximoSeg || '')))
      .slice(0, 5)
      .forEach(f => {
        const titCrit = [limpio(f.componente, ''), limpio(f.modoFalla || f.tecnica, '')].filter(Boolean).join(' · ') || 'sin componente';
        L.push(`🔴 ${b(f.equipo)} · ${limpio(f.area, 'Sin área')}`);
        L.push(`${S}Título: ${titCrit}`);
        if (limpio(f.aviso, '')) L.push(`${S}Aviso SAP: ${limpio(f.aviso)}`);
      });
  }

  const trend = buildMonthlyTrend(analysisMonthCount(), filtered);
  const techniques = buildTechniqueSummary(filtered);

  // El título dice el período que realmente se grafica (antes decía siempre 6 meses).
  L.push('', `*Tendencia (${trend.length} ${trend.length === 1 ? 'mes' : 'meses'})* · detectados/resueltos`);
  trend.forEach(m => L.push(`• ${limpio(m.label)}: ${m.detectados}/${m.resueltos}`));

  if (techniques.length) {
    L.push('', '*Fallas por técnica*');
    techniques.slice(0, 4).forEach(t => {
      L.push(`• ${limpio(t.tecnica)}: ${t.total} total · ${t.activos} activos${t.criticos ? ` · ${t.criticos} crít.` : ''}`);
    });
  }

  L.push('', '_Generado desde la bitácora de Hallazgos MONCON._');
  mostrarWa('Informe de reincidencia para WhatsApp', cerrar(L));
}

async function copyWaText() {
  const ta = document.getElementById('waText');
  const txt = (ta && ta.value) || '';
  if (!txt) return;
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); ok = true; }
  } catch (_) {}
  if (!ok) {
    try { ta.select(); ok = document.execCommand('copy'); } catch (_) {}
  }
  notifyUser(ok ? 'Reporte copiado para WhatsApp.' : 'No se pudo copiar: selecciona el texto y cópialo a mano.');
}

// ============================================================================
// NAVEGACIÓN TABS
// ============================================================================
function switchMainTab(tab) {
  currentTab = tab;
  document.getElementById('viewActivos').classList.toggle('hidden', tab !== 'activos');
  document.getElementById('viewHistorico').classList.toggle('hidden', tab !== 'historico');
  document.getElementById('viewRanking').classList.toggle('hidden', tab !== 'ranking');
  const viewSeg = document.getElementById('viewSeguridad');
  if (viewSeg) viewSeg.classList.toggle('hidden', tab !== 'seguridad');
  document.getElementById('filtersBar').classList.toggle('hidden', tab === 'ranking' || tab === 'seguridad');
  // Orden, agrupación y conteo solo aplican a las tarjetas
  const vistaCtl = document.getElementById('vistaControles');
  if (vistaCtl) vistaCtl.classList.toggle('hidden', tab !== 'activos');

  // Pestañas estilo Tremor (src/paginas/hallazgos-secciones.tsx): la activa va con aria-pressed
  [['tabActivosBtn', 'activos'], ['tabHistoricoBtn', 'historico'], ['tabRankingBtn', 'ranking'], ['tabSeguridadBtn', 'seguridad']].forEach(([id, t]) => {
    const b = document.getElementById(id);
    if (b) b.setAttribute('aria-pressed', tab === t ? 'true' : 'false');
  });
}

function filterByQuick(mode) {
  switchMainTab('activos');
  if (mode === 'ANTIGUOS') {
    // «Edad promedio»: abiertos, del más antiguo al más nuevo (otra vez = Prioridad)
    const yaEsta = vistaHallazgos.orden === 'antiguos' && (quickFilterMode === 'ALL' || quickFilterMode === 'ABIERTOS');
    quickFilterMode = 'ALL';
    cambiarOrdenHallazgos(yaEsta ? 'prioridad' : 'antiguos');
    return;
  }
  if (mode === 'ACTIVOS') mode = 'ABIERTOS';
  quickFilterMode = (quickFilterMode === mode) ? 'ALL' : mode;
  renderAll();
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  if (id === 'findingModal' && window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion(null);
  }
}


function openGerenciaModal() {
  document.getElementById('ocrTextResult').value = '';
  document.getElementById('gerenciaReportOutput').value = 'Sube un pantallazo o escribe notas para generar la minuta formal...';
  document.getElementById('gerenciaModal').classList.remove('hidden');
}

function esModoDebugOcr() {
  try {
    return new URLSearchParams(location.search).get('debug') === '1' || localStorage.getItem('moncon_debug') === '1';
  } catch {
    return false;
  }
}

async function processWhatsappScreenshot(event) {
  const file = event.target.files[0];
  if (!file) return;

  const loading = document.getElementById('ocrLoading');
  loading.classList.remove('hidden');

  try {
    await ensureTesseract();
    // El progreso de Tesseract (decenas de líneas por imagen) solo va a la consola en modo
    // debug: ?debug=1 en la URL o localStorage moncon_debug = '1'.
    const opcionesOcr = esModoDebugOcr() ? { logger: (m) => console.debug('[OCR]', m) } : {};
    const result = await Tesseract.recognize(file, 'spa', opcionesOcr);
    
    loading.classList.add('hidden');
    const text = result.data.text || '';
    document.getElementById('ocrTextResult').value = text;
    generateGerenciaReportFromText();
  } catch (err) {
    loading.classList.add('hidden');
    notifyUser('Error al procesar la imagen con OCR: ' + err.message);
  }
  event.target.value = '';
}

function generateGerenciaReportFromText() {
  const rawText = document.getElementById('ocrTextResult').value.trim();
  const todayStr = document.getElementById('todayRefInput').value || todayISO();

  // Buscar menciones de equipos (MH seguido de dígitos, o AR seguido de números)
  const eqMatches = rawText.match(/MH\d+[A-Z]?|AR\d+/gi) || [];
  const uniqueEqs = Array.from(new Set(eqMatches));

  let report = `📋 *MINUTA EJECUTIVA DE MANTENIMIENTO PREDICTIVO (MONCON)*
`;
  report += `📍 *Instalación:* Mina Los Colorados (CPF Ingeniería / CMP)
`;
  report += `📅 *Fecha:* ${todayStr}
`;
  report += `👤 *Emisor:* Supervisión de Vibraciones y Termografía
`;
  report += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

`;

  report += `📌 *RESUMEN DE REQUERIMIENTOS Y HALLAZGOS EN TERRENO:*
`;
  if (rawText) {
    // Dividir en líneas y armar viñetas limpias
    const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    lines.forEach(l => {
      if (l.length > 3) {
        report += `• ${l}
`;
      }
    });
  } else {
    report += `• Sin observaciones ingresadas.
`;
  }

  if (uniqueEqs.length > 0) {
    report += `
⚙️ *ACTIVOS IDENTIFICADOS EN EL REPORTE:* ${uniqueEqs.join(', ')}
`;
  }

  report += `
🛠️ *ACCIONES Y SOLICITUDES A JEFATURA:*
`;
  report += `1. Coordinación de intervención en próxima ventana operacional.
`;
  report += `2. Seguimiento de parámetros críticos mediante plataforma VibeMetrics Pro.

`;
  report += `_Atentamente,
Equipo Predictivo Planta_`;

  document.getElementById('gerenciaReportOutput').value = report;
}

function copyGerenciaReport() {
  const ta = document.getElementById('gerenciaReportOutput');
  ta.select();
  document.execCommand('copy');
  notifyUser('Minuta gerencial copiada al portapapeles.');
}

function downloadGerenciaTxt() {
  const text = document.getElementById('gerenciaReportOutput').value;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Minuta_Gerencia_MONCON_${document.getElementById('todayRefInput').value}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}


function parseWhatsappMessage() {
  const text = document.getElementById('waQuickParse').value.trim();
  if (!text) {
    notifyUser('Pega el mensaje de WhatsApp primero.');
    return;
  }

  // 1. Detectar equipo (ej: 27133, 27203, MH27133, etc.)
  const eqMatch = text.match(/(?:MH)?(\d{4,5}[A-Z]?)/i);
  if (eqMatch) {
    let rawNum = eqMatch[1].toUpperCase();
    let fullEq = rawNum.startsWith('MH') ? rawNum : 'MH' + rawNum;
    // Verificar si existe en el mapa o autocompletar
    document.getElementById('fEquipo').value = fullEq;
    autoFillArea(fullEq);
  }

  // 2. Detectar técnica (Termografía, Vibraciones, etc.)
  const lower = text.toLowerCase();
  let tecnica = 'Inspección Visual / Mecánica';
  if (lower.includes('temperatura') || lower.includes('grados') || lower.includes('°c') || lower.includes('termog') || lower.includes('alza térmica')) {
    tecnica = 'Termografía';
  } else if (lower.includes('vibracion') || lower.includes('envolvente') || lower.includes('ge') || lower.includes('espectro') || lower.includes('armonicos') || lower.includes('rms')) {
    tecnica = 'Vibraciones';
  } else if (lower.includes('ultrasond') || lower.includes('tintas') || lower.includes('fisura') || lower.includes('end')) {
    tecnica = 'Ultrasonido / END';
  } else if (lower.includes('fuga') || lower.includes('aceite') || lower.includes('lubric')) {
    tecnica = 'Lubricación / Fugas';
  }
  document.getElementById('fTecnica').value = tecnica;

  // 3. Detectar severidad (Crítica, Alta, Media)
  let severidad = 'ALTA';
  if (lower.includes('inmediata') || lower.includes('urgente') || lower.includes('critica') || lower.includes('sobre 9') || lower.includes('golpe fuerte') || lower.includes('detencion')) {
    severidad = 'CRITICA';
  } else if (lower.includes('alarma') || lower.includes('atencion') || lower.includes('alza')) {
    severidad = 'ALTA';
  } else {
    severidad = 'MEDIA';
  }
  document.getElementById('fSeveridad').value = severidad;

  // 4. Extraer componente (intentar tomar las primeras palabras tras el número de equipo)
  let compText = text.replace(/(?:MH)?\d{4,5}[A-Z]?/i, '').trim();
  // Limpiar palabras de relleno iniciales
  compText = compText.replace(/^(polea|descanso|motor|reductor|jaula|caja|eje)[\s,]+/i, '$1 ');
  const compWords = compText.split(/[,.]/)[0].trim();
  if (compWords) {
    document.getElementById('fComponente').value = compWords.slice(0, 45);
  }

  // 5. Asignar descripción completa
  document.getElementById('fDescripcion').value = text;

  // 6. Asignar acción recomendada si viene en el texto
  if (lower.includes('se recomienda') || lower.includes('cambio de')) {
    const recIndex = text.toLowerCase().indexOf('se recomienda');
    if (recIndex !== -1) {
      document.getElementById('fAccion').value = text.slice(recIndex);
    }
  }

  notifyUser('¡Mensaje de WhatsApp analizado y campos autocompletados con éxito!');
}

function jsArg(value) {
  return escapeHtml(JSON.stringify(String(value == null ? '' : value)));
}
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function copiarResumenMandanteHallazgo(id) {
  const f = findings.find(x => x.id === id);
  if (!f) return;
  const texto = generarResumenMandante(f.equipo, {
    especialista: /aceite|lubric/i.test(f.tecnica || '') ? 'lubricantes' : (/termo/i.test(f.tecnica || '') ? 'termografia' : 'vibraciones'),
    severidadSugerida: f.severidad === 'CRITICA' ? 'CRITICO' : (f.severidad === 'ALTA' ? 'ALERTA' : 'NORMAL'),
    confianzaPct: f.pancha && f.pancha.confianzaPct ? f.pancha.confianzaPct : (f.valorAntes ? 85 : 70),
    causasProbables: [f.descripcion || f.modoFalla || 'Condición detectada en monitoreo'],
    recomendacion: f.accion || 'Mantener seguimiento y ejecutar intervención en ventana planificada.',
    resumenMandante: f.pancha && f.pancha.resumenMandante ? f.pancha.resumenMandante : undefined
  });
  try {
    await navigator.clipboard.writeText(texto);
    showToast('Resumen ejecutivo para mandante copiado.');
  } catch (_) {
    notifyUser('No se pudo copiar automáticamente al portapapeles.');
  }
}

// «Revisar fotos» (solo administrador): se carga recién al presionar el botón
function abrirRevisionFotos() {
  return import('./hallazgos-fotos-migracion.js?v=2027-01-02v2')
    .then((m) => m.abrirRevisionFotos())
    .catch((e) => notifyUser(`No se pudo abrir «Revisar fotos»: ${e && e.message ? e.message : e}`));
}

Object.assign(window, {
  abrirRevisionFotos,
  copiarResumenMandanteHallazgo,
  removeMediaItem,
  openNewFindingModal,
  downloadExcelTemplate,
  openGerenciaModal,
  openWhatsappReport,
  openAnalysisWhatsappReport,
  exportBackupJSON,
  filterByQuick,
  switchMainTab,
  exportHistoryExcel,
  closeModal,
  processWhatsappScreenshot,
  generateGerenciaReportFromText,
  copyGerenciaReport,
  downloadGerenciaTxt,
  parseWhatsappMessage,
  autoFillArea,
  setFollowFreq,
  recalcNextFollowup,
  setEstadoHallazgo,
  agregarFechaPlan,
  renderPlanResumen,
  applySeveritySuggestion,
  setAnalysisPeriod,
  openFreqConfigModal,
  saveFreqConfigFromModal,
  resetFreqConfig,
  handlePhotoSelected,
  clearCurrentPhoto,
  saveFinding,
  openEditFindingModal,
  openFollowupModal,
  recalcFollowupNext,
  saveFollowup,
  postponeFollowup,
  openResolveModal,
  confirmResolveFinding,
  reopenFinding,
  deleteFinding,
  openPhotoViewer,
  openEquipmentHistory,
  openAreaDetail,
  openFindingDetail,
  editFindingFromDetail,
  followupFindingFromDetail,
  postponeFindingFromDetail,
  resolveFindingFromDetail,
  reopenFindingFromDetail,
  copyWaText
});
