// ============================================================================
// CONTROL GESTIÓN SAP (PMS & KPI) — MONCON Suite
// ----------------------------------------------------------------------------
// Carga directa de reportes SAP (IW38/IW39 .xlsx/.csv) con SheetJS y mapeo
// guardado en localStorage, Upsert inteligente por numeroOrden preservando
// adjuntos/motivos/reprogramaciones, dashboard semanal de KPIs con Chart.js
// (Modo Sala/Terreno + Modo TV) y exportación de Informe Semanal SAP (PDF).
// ============================================================================

import { db, ref, onValue, update, remove, get, query, orderByChild, equalTo, startAt, limitToLast } from './firebase-config.js';
// #15: cada escucha se libera en pagehide (y se reabre si la página vuelve desde bfcache).
import { escuchar, suscribirVentanaDelta, TTL_LECTURA, leerConCache } from './rtdb-lectura.js?v=2027-01-01v1';
import { ultimosPorClave } from './ciclos-indice.js?v=2027-01-01v2';
import { CONFIG_PLANTA, normalizarAreaPlanta } from './config-planta.js?v=2026-12-30v2';
import { calcularSemanaPms, semanaPmsActiva, inicioSemanaPmsISO, SEMANAS_PMS_FUSIONADAS } from './semana-pms.js?v=2026-12-26a';
import { cruzarCiclosSap } from './cruce-ciclos-sap.js?v=2027-01-01v3';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2027-01-01v1';
import { textoControlSapWa } from './reportes-wa.js?v=2027-01-01v3';
import { planEnvioWa } from './wa-texto.js?v=2027-01-01v1';
import { ymdDe, hallazgosCreadosElDia, seguimientosHallazgosDelDia } from './bitacora-sap-core.js?v=2027-01-01av2';
import { fechaCL, fechaRef, pctCL, nombreArchivoPdf } from './formato-cl.js?v=2026-12-28c';
import { ensureXLSX, chartDisponible, ensureChart, graficoVisible } from './vendor-loader.js?v=2026-12-30v1';
import {
  parsearExcelEnWorker,
  verificarArchivoDuplicado,
  avisarFaseImport,
  llaveSap,
  prepararVistaPreviaIncremental,
  ejecutarImportacionIncremental,
  construirResumenEquipoPatch,
  textoResumenImportacion
} from './import-incremental.js?v=2026-12-30v2';
import { confirmarVistaPreviaIncremental } from './import-ui.js?v=2026-12-30v2';
import { pintarFilasPorTandas } from './filas-por-tandas.js?v=2026-12-22a';
import { debounce } from './utils.js?v=2026-12-22f';
import { camposExcelSap, construirPayloadSap } from './sap-upsert-core.js?v=2026-12-26ay';
import { serialExcelAPartes } from './fechas-excel.js?v=2026-12-26by';
import { enlaceCrearSeguimientoHtml, unirSeguimientosBitacora, resumenSemanaModulo } from './seguimientos-integracion-core.js?v=2027-01-01bv1';
import { listaSeguimientos, seguimientosModuloDelDia, rutaSeguimientos } from './seguimientos-core.js?v=2027-01-01av1';
import { leerMhDeUrl, leerParametro, coincideMh } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarFiltroMh, montarIrA, limpiarMhDeLaUrl } from './enlaces-equipo.js?v=2027-01-01v2';

// ?mh= (y ?om=): la tabla llega filtrada por ese equipo, con todas sus semanas
// (una OM vencida es de una semana pasada), y la OM del enlace resaltada.
let filtroMh = (() => { try { return leerMhDeUrl(location.search); } catch { return ''; } })();
let filtroOm = (() => { try { return filtroMh ? leerParametro(location.search, 'om') : ''; } catch { return ''; } })();
let omResaltadaVista = false;

const COLLECTION_PATH = CONFIG_PLANTA.firebase.colecciones.controlSap;
const NODE_SAP_V2 = CONFIG_PLANTA.firebase.colecciones.sapOrdenesV2 || 'sap_ordenes_v2';
const NODE_SAP_HUELLAS_V2 = CONFIG_PLANTA.firebase.colecciones.sapHuellasV2 || 'sap_huellas_v2';
const CICLOS_RECORDS_PATH = (CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.ciclosRecords) || 'moncon_ciclos_records_v3';
const CICLOS_RECORDS_V2_PATH = (CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.ciclosRegistrosV2) || 'ciclos_registros_v2';
const ACTIVOS_PATH = (CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.activosCriticos) || 'activos_criticos';
const HALLAZGOS_PATH = (CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';
let ciclosRecordsRaw = [];
let activosCriticosRaw = {};
let hallazgosRawList = [];
// Módulo Seguimientos (moncon_fichas_equipo_v1/seguimientos): se lee una vez al abrir la bitácora.
const RUTA_SEGUIMIENTOS = rutaSeguimientos(CONFIG_PLANTA.firebase.colecciones);
let seguimientosModuloList = null;
let activeSapMainTab = 'ordenes';
let lastCruceResult = null;
const AREA_BY_EQUIPMENT = CONFIG_PLANTA.areaPorEquipo || {};
const PLANT_AREAS = Array.isArray(CONFIG_PLANTA.areas) ? CONFIG_PLANTA.areas : [];
const KEY_SANITIZE_RE = CONFIG_PLANTA.firebase.saneamientoId || /[.#$[\]/]/g;
const MAPPING_STORAGE_KEY = 'moncon_sap_excel_map_v2';
const META_KPI_STORAGE_KEY = 'moncon_sap_meta_kpi_v1';
const RULES_STORAGE_KEY = 'moncon_sap_classification_rules_v1';

const DEFAULT_CLASSIFICATION_RULES = {
  pmsClasses: ['PM01', 'PM02', 'MP01', 'MP02'],
  emergClasses: ['PM03', 'ZEM', 'EMG'],
  emergPriorities: ['1', 'EMERGENCIA', 'URGENTE'],
  emergKeywords: ['EMG', 'EMERG', 'URGENTE', 'FALLA', 'DETENCION'],
  sameWeekBreak: true
};

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const DEVIATION_REASONS = [
  'Sin ventana operativa',
  'Falta repuesto',
  'Atención emergencia',
  'Falta personal',
  'Equipo detenido / F/S',
  'Bloqueo / Acceso restringido',
  'Condición climática / Seguridad',
  'Otro'
];

const TIPO_META = {
  PMS_PROGRAMADO: {
    label: 'PMS Programado',
    short: 'PMS',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-500/40'
  },
  EMERGENTE: {
    label: 'Emergente',
    short: 'EMERG',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-500/40'
  },
  CORRECTIVO: {
    label: 'Correctivo',
    short: 'CORR',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-500/40'
  }
};

const ESTADO_META = {
  PENDIENTE: {
    label: 'PENDIENTE',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-500/40',
    severity: 'crit'
  },
  NOTI: {
    label: 'NOTI',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-500/40',
    severity: 'warn'
  },
  REPROG: {
    label: 'REPROG',
    badgeClass: 'bg-rose-600 text-white border-rose-600 dark:bg-rose-600 dark:text-white dark:border-rose-500',
    severity: 'crit'
  },
  CTEC: {
    label: 'CTEC',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/40',
    severity: 'ok'
  }
};

// Campos mapeables desde Excel SAP (IW38/IW39 o planilla interna)
const MAPPING_FIELDS = [
  {
    key: 'numeroOrden',
    label: 'N° Orden SAP *',
    required: true,
    aliases: ['orden', 'order', 'numeroorden', 'norden', 'nroorden', 'om', 'workorder', 'aufnr', 'ordensap', 'idorden']
  },
  {
    key: 'numeroAviso',
    label: 'N° Aviso SAP',
    required: false,
    aliases: ['aviso', 'notification', 'numeroaviso', 'naviso', 'nroaviso', 'avisosap', 'qmnum']
  },
  {
    key: 'tagEquipo',
    label: 'TAG / Equipo *',
    required: true,
    aliases: ['equipo', 'tagequipo', 'tag', 'ubicaciontecnica', 'ubicacion', 'equipment', 'asset', 'equnr', 'tplnr', 'activo', 'mh']
  },
  {
    key: 'descripcionTrabajo',
    label: 'Texto breve / descripción',
    required: false,
    aliases: ['textobreve', 'descripcion', 'descripciontrabajo', 'shorttext', 'actividad', 'trabajo', 'operacion', 'ktext', 'description', 'denominaciondeobjetotecnico', 'denominaciondelaubicaciontecnica', 'textodemensaje']
  },
  {
    key: 'area',
    label: 'Área planta / grupo planif.',
    required: false,
    aliases: ['area', 'areaplanta', 'ubicaciontecnica', 'grupoplanif', 'grupoplanificador', 'puestotrabajo', 'sector', 'workcenter', 'ingrp']
  },
  {
    key: 'semanaPlanificada',
    label: 'Semana PMS (opcional)',
    required: false,
    aliases: ['semana', 'semanaplanificada', 'pms', 'semanapms']
  },
  {
    key: 'fechaProgramada',
    label: 'Fecha programada / ejecución',
    required: false,
    aliases: ['fechadeinicioextrema', 'fechainicextr', 'fechainicio', 'fechafinextrema', 'fechaprogramada', 'fechaejecucion', 'fechafinreal', 'basicstartdate', 'startdate', 'fecha', 'gstrp']
  },
  {
    key: 'fechaCreacion',
    label: 'Fecha creación / entrada SAP',
    required: false,
    aliases: ['fechacreacion', 'fechaentrada', 'creadoel', 'erdat', 'createdon', 'entrydate', 'fecharegistro']
  },
  {
    key: 'planMantenimiento',
    label: 'Plan mant. / hoja de ruta',
    required: false,
    aliases: ['planmantenimiento', 'planmantprev', 'planmant', 'maintenanceplan', 'warpl', 'hojaderuta', 'hojaruta', 'plnnr', 'tasklist']
  },
  {
    key: 'tipoOrden',
    label: 'Clase / tipo de orden',
    required: false,
    aliases: ['clasedeorden', 'claseorden', 'ordertype', 'tipoorden', 'tipo', 'auart', 'programada']
  },
  {
    key: 'prioridad',
    label: 'Prioridad SAP',
    required: false,
    aliases: ['prioridad', 'priority', 'priok', 'urgencia']
  },
  {
    key: 'estadoSAP',
    label: 'Status sistema / estado SAP',
    required: false,
    aliases: ['estadodesistema', 'statusdesistema', 'estadosistema', 'statussistema', 'stsistema', 'systemstatus', 'estadosap', 'estado', 'status', 'statususuario', 'userstatus', 'sttxt']
  },
  {
    key: 'tieneAdjunto',
    label: 'Adjunto técnico (opcional)',
    required: false,
    aliases: ['cantadj', 'cantidadadj', 'tieneadjunto', 'adjunto', 'informe', 'evidencia', 'attachment', 'respaldo']
  },
  {
    key: 'motivoDesviacion',
    label: 'Motivo desviación (opcional)',
    required: false,
    aliases: ['motivodesviacion', 'motivo', 'causa', 'desviacion', 'observaciones', 'comentario', 'razon']
  },
  {
    key: 'reprogramado',
    label: 'Reprogramado (opcional)',
    required: false,
    aliases: ['reprogramado', 'reprog', 'reprogramar']
  }
];

// Estado en memoria
let ordersMap = {};
let ordersList = [];
// De dónde se leyeron las órdenes: 'v2' (sap_ordenes_v2) o 'legacy' (moncon_control_sap_v1).
// Las ediciones manuales se guardan en el MISMO nodo que se está viendo.
let ordersFuente = 'v2';
function nodoOrdenes() {
  return ordersFuente === 'legacy' ? COLLECTION_PATH : NODE_SAP_V2;
}
let ciclosByOm = new Set();
let ciclosByWeekMh = new Set();
let ciclosLoaded = false;
let activeQuickPill = null; // 'REPROG' | 'SIN_ADJUNTO' | 'FALTA_CTEC' | 'EMERGENTE' | 'CICLO_PEND_SAP' | null
let activePeriodMode = 'week'; // 'week' | 'month' | 'range'
let metaKpi = loadSavedMetaKpi();
let classificationRules = loadClassificationRules();
let firebaseSubscribed = false;
let initialWeekApplied = false;
let pendingUploadedWeek = '';
let initialMonthApplied = false;
let activeExcelImport = null;
let adherenceChartInstance = null;
let deviationsChartInstance = null;
let consolidadoChartInstance = null;
let consolidadoGroupBy = 'semana'; // 'semana' | 'area'

// ============================================================================
// UTILIDADES DE SEMANA PMS, FECHAS, NORMALIZACIÓN Y PERMISOS
// ============================================================================

function pmsWeekInfo(date = new Date()) {
  const info = calcularSemanaPms(date);
  return { week: info.week, year: info.year };
}

function currentPmsCode(date = new Date()) {
  return semanaPmsActiva(date);
}

function formatDateLocal(dt) {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateCL(raw) {
  if (!raw) return '—';
  const dt = raw instanceof Date ? raw : parseFlexibleDate(raw);
  if (!dt) return String(raw);
  // Formato común de reportes (js/formato-cl.js): dd-mm-aaaa, antes dd/mm/aaaa.
  return fechaCL(dt, String(raw));
}

function pmsWeekStartDate(pmsCode) {
  const iso = inicioSemanaPmsISO(pmsCode);
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getOrderDateYMD(order) {
  if (order.fechaProgramada && /^\d{4}-\d{2}-\d{2}$/.test(order.fechaProgramada)) {
    return order.fechaProgramada;
  }
  const dt = pmsWeekStartDate(order.semanaPlanificada);
  return dt ? formatDateLocal(dt) : '';
}

function getOrderMonthKey(order) {
  const ymd = getOrderDateYMD(order);
  return ymd ? ymd.slice(0, 7) : '';
}

function formatMonthLabelES(ym) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || 'Todos los Meses';
  const idx = Number(m[2]) - 1;
  return `${MONTH_NAMES_ES[idx] || m[2]} ${m[1]}`;
}

function isValidCalendarDate(y, m, d) {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function parseFlexibleDate(raw) {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date && !isNaN(raw.getTime())) return raw;

  // Serial de Excel: día calculado en UTC (fechas-excel.js), sin depender de la zona.
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 30000 && raw < 70000) {
    const p = serialExcelAPartes(raw);
    return p ? new Date(p.y, p.mo - 1, p.d) : null;
  }

  const s = String(raw).trim();
  if (!s) return null;

  if (/^\d{5}([.,]\d+)?$/.test(s)) {
    const p = serialExcelAPartes(s);
    if (p) return new Date(p.y, p.mo - 1, p.d);
  }

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (isValidCalendarDate(y, mo, d)) return new Date(y, mo - 1, d);
  }

  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let first = Number(m[1]), second = Number(m[2]), y = Number(m[3]);
    if (y < 100) y += 2000;
    let d = first, mo = second;
    if (second > 12 && first <= 12) { mo = first; d = second; }
    if (isValidCalendarDate(y, mo, d)) return new Date(y, mo - 1, d);
  }

  return null;
}

// Semana 53 fusionada por la compañía en la 52, etc. (ver semana-pms.js)
function normalizeWeekCode(raw) {
  const code = normalizeWeekCodeBase(raw);
  return SEMANAS_PMS_FUSIONADAS[code] || code;
}

function normalizeWeekCodeBase(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  if (!s) return currentPmsCode();

  // PMS49-2026 o PMS49/2026
  let m = s.match(/PMS\s*(\d{1,2})\s*[-/]\s*(\d{4})/);
  if (m) return `PMS${String(Number(m[1])).padStart(2, '0')}-${m[2]}`;

  // 2026-S49 o 2026-W49
  m = s.match(/^(\d{4})\s*[-/]?\s*[SW](\d{1,2})$/);
  if (m) return `PMS${String(Number(m[2])).padStart(2, '0')}-${m[1]}`;

  // PMS49, SEM 49, S49, W49, o número puro 1..53
  m = s.match(/^(?:PMS|SEM(?:ANA)?|S|W)?\s*(\d{1,2})$/);
  if (m) {
    const num = Number(m[1]);
    if (num >= 1 && num <= 53) {
      return `PMS${String(num).padStart(2, '0')}-${new Date().getFullYear()}`;
    }
  }

  // Fecha o serial Excel -> convertir a semana calendario PMSss-aaaa
  const dt = parseFlexibleDate(raw);
  if (dt) return currentPmsCode(dt);

  return s;
}

function weekSortValue(pmsCode) {
  const m = String(pmsCode || '').match(/PMS(\d{2})-(\d{4})/);
  if (!m) return 0;
  return Number(m[2]) * 100 + Number(m[1]);
}

function normalizeTipoOrden(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!s) return 'PMS_PROGRAMADO';
  if (s === 'EMERGENTE' || /EMERG|URG|PM03|ZEM|IMPREV|NO\s*PROG/.test(s)) return 'EMERGENTE';
  if (s === 'CORRECTIVO' || /CORR|PM04|ZCO|FALLA/.test(s)) return 'CORRECTIVO';
  return 'PMS_PROGRAMADO';
}

function normalizeEstadoSAP(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!s) return 'PENDIENTE';
  // En SAP IW38 "Status sistema" suele venir como "LIB  NOTI CTEC NLIQ" -> prioridad CTEC > NOTI > PENDIENTE
  if (/\bCTEC\b|\bTECO\b|\bCLSD\b|CERR/.test(s)) return 'CTEC';
  // NOTP = notificado parcialmente en SAP en español; también cuenta como notificada.
  if (/\bNOTI\b|\bNOTP\b|\bCNF\b|\bPCNF\b|NOTIF|EJEC|REALIZ/.test(s)) return 'NOTI';
  return 'PENDIENTE';
}

// Una orden notificada (NOTI) o con cierre técnico (CTEC) ya está ejecutada:
// una marca REPROG antigua no la vuelve a dejar como pendiente.
function esEjecutada(o) {
  return Boolean(o) && (o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC');
}
function reprogVigente(o) {
  return Boolean(o && o.reprogramado) && !esEjecutada(o);
}
// Estado que se muestra: REPROG si está reprogramada y aún no se ejecuta.
function estadoVisible(o) {
  return reprogVigente(o) ? 'REPROG' : ((o && o.estadoSAP) || 'PENDIENTE');
}
function esPendienteOReprog(o) {
  return Boolean(o) && (o.estadoSAP === 'PENDIENTE' || reprogVigente(o));
}

function parseYesNo(raw) {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw > 0;
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (/^\d+$/.test(s)) return Number(s) > 0;
  return s === 'SI' || s === 'YES' || s === 'TRUE' || s === 'OK' || s === 'X';
}

function extractTag(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  const mh = s.match(/\b(MH\d{3,6}[A-Z]?)\b/);
  return mh ? mh[1] : s;
}

function extractArea(rawArea, tagEquipo) {
  const s = String(rawArea == null ? '' : rawArea).trim().toUpperCase();
  // Extraer ARxx desde Ubicación técnica SAP (ej. MH01-PLTA-PRODU-AR54-MH2726)
  const arMatch = s.match(/(?:^|[-_\s])(AR\d{2})(?:$|[-_\s])/);
  const candidate = arMatch ? arMatch[1] : s;
  return normalizarAreaPlanta(candidate, tagEquipo) || CONFIG_PLANTA.areaPorDefecto || 'PLANTA';
}

function sanitizeKey(orderNum) {
  return String(orderNum || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(KEY_SANITIZE_RE, '-');
}

function normalizeToken(text) {
  return String(text == null ? '' : text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function canEdit() {
  const role = window.MonconAuth && window.MonconAuth.role;
  return role === 'administrador' || role === 'analista';
}

function toast(message, type = 'info') {
  if (window.MonconUI && typeof window.MonconUI.toast === 'function') {
    window.MonconUI.toast(message, { type });
  } else {
    console.log(`[${type}] ${message}`);
  }
}

async function confirmAction(options) {
  if (window.MonconUI && typeof window.MonconUI.confirm === 'function') {
    return window.MonconUI.confirm(options);
  }
  return window.confirm(options.message || options.title || '¿Confirmar?');
}

function logAudit(accion, entidad, detalle) {
  if (window.MonconAudit && typeof window.MonconAudit.log === 'function') {
    window.MonconAudit.log('control-sap', accion, entidad, detalle);
  }
}

function loadSavedMetaKpi() {
  try {
    const val = Number(localStorage.getItem(META_KPI_STORAGE_KEY));
    if (Number.isFinite(val) && val >= 50 && val <= 100) return Math.round(val);
  } catch (e) {}
  return 90;
}

function saveMetaKpi(val) {
  metaKpi = Math.max(50, Math.min(100, Math.round(Number(val) || 90)));
  try { localStorage.setItem(META_KPI_STORAGE_KEY, String(metaKpi)); } catch (e) {}
}

function normalizeCodeList(raw, fallback) {
  if (Array.isArray(raw)) {
    const clean = raw.map((x) => normalizeUpperPlain(x)).filter(Boolean);
    return clean.length ? clean : [...fallback];
  }
  const s = String(raw == null ? '' : raw);
  const parts = s.split(/[,;\n]+/).map((x) => normalizeUpperPlain(x)).filter(Boolean);
  return parts.length ? parts : [...fallback];
}

function normalizeUpperPlain(raw) {
  return String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

function loadClassificationRules() {
  try {
    const raw = localStorage.getItem(RULES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CLASSIFICATION_RULES };
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return { ...DEFAULT_CLASSIFICATION_RULES };
    return {
      pmsClasses: normalizeCodeList(p.pmsClasses, DEFAULT_CLASSIFICATION_RULES.pmsClasses),
      emergClasses: normalizeCodeList(p.emergClasses, DEFAULT_CLASSIFICATION_RULES.emergClasses),
      emergPriorities: normalizeCodeList(p.emergPriorities, DEFAULT_CLASSIFICATION_RULES.emergPriorities),
      emergKeywords: normalizeCodeList(p.emergKeywords, DEFAULT_CLASSIFICATION_RULES.emergKeywords),
      sameWeekBreak: typeof p.sameWeekBreak === 'boolean' ? p.sameWeekBreak : true
    };
  } catch (e) {
    return { ...DEFAULT_CLASSIFICATION_RULES };
  }
}

function saveClassificationRules(rules) {
  classificationRules = {
    pmsClasses: normalizeCodeList(rules.pmsClasses, DEFAULT_CLASSIFICATION_RULES.pmsClasses),
    emergClasses: normalizeCodeList(rules.emergClasses, DEFAULT_CLASSIFICATION_RULES.emergClasses),
    emergPriorities: normalizeCodeList(rules.emergPriorities, DEFAULT_CLASSIFICATION_RULES.emergPriorities),
    emergKeywords: normalizeCodeList(rules.emergKeywords, DEFAULT_CLASSIFICATION_RULES.emergKeywords),
    sameWeekBreak: Boolean(rules.sameWeekBreak)
  };
  try { localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(classificationRules)); } catch (e) {}
  syncRulesFormUI();
}

function syncRulesFormUI() {
  const r = classificationRules;
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setVal('rulePmsClasses', r.pmsClasses.join(', '));
  setVal('ruleEmergClasses', r.emergClasses.join(', '));
  setVal('ruleEmergPriorities', r.emergPriorities.join(', '));
  setVal('ruleEmergKeywords', r.emergKeywords.join(', '));
  const chk = document.getElementById('ruleSameWeekBreak');
  if (chk) chk.checked = Boolean(r.sameWeekBreak);
}

/**
 * Motor de Auto-Clasificación SAP (PMS_PROGRAMADO vs EMERGENTE)
 */
function autoClassifySapOrder({ numeroOrden, claseOrden, planMantenimiento, prioridad, descripcionTrabajo, fechaCreacion, semanaPlanificada }) {
  const rules = classificationRules || DEFAULT_CLASSIFICATION_RULES;
  const omClean = String(numeroOrden == null ? '' : numeroOrden).trim().replace(/^0+(?=\d)/, '');

  // 0. Regla directa por prefijo de N° Orden SAP (OM): 2* -> Emergente, 3* -> Programada
  if (omClean.startsWith('2')) {
    return { tipoOrden: 'EMERGENTE', motivoAuto: 'Prefijo OM 2* (emergente)' };
  }
  if (omClean.startsWith('3')) {
    return { tipoOrden: 'PMS_PROGRAMADO', motivoAuto: 'Prefijo OM 3* (programada)' };
  }

  const clase = normalizeUpperPlain(claseOrden);
  const plan = String(planMantenimiento == null ? '' : planMantenimiento).trim();
  const prio = normalizeUpperPlain(prioridad);
  const texto = normalizeUpperPlain(descripcionTrabajo);

  // 1. Prioridad explícita de emergencia (ej. 1 / Emergencia / Urgente)
  if (prio) {
    const prioMatch = rules.emergPriorities.some((ep) => {
      if (!ep) return false;
      if (ep.length === 1) return prio === ep || new RegExp(`^${ep}(?:\\b|\\s|-|:)`).test(prio);
      return prio === ep || prio.includes(ep);
    });
    if (prioMatch) return { tipoOrden: 'EMERGENTE', motivoAuto: `Prioridad (${prioridad})` };
  }

  // 2. Palabras clave en Texto Breve (EMG, EMERG, URGENTE, FALLA, DETENCION)
  if (texto) {
    const kwMatch = rules.emergKeywords.find((kw) => kw && texto.includes(kw));
    if (kwMatch) return { tipoOrden: 'EMERGENTE', motivoAuto: `Texto clave (${kwMatch})` };
  }

  // 3. Plan de Mantenimiento / Hoja de Ruta asignado -> PMS_PROGRAMADO
  if (plan) {
    return { tipoOrden: 'PMS_PROGRAMADO', motivoAuto: `Plan/Hoja Ruta (${plan})` };
  }

  // 4. Clase de Orden Emergente configurada
  if (clase && (clase === 'EMERGENTE' || rules.emergClasses.includes(clase) || /EMERG|URG|IMPREV|NO\s*PROG/.test(clase))) {
    return { tipoOrden: 'EMERGENTE', motivoAuto: `Clase orden (${clase})` };
  }

  // 5. Clase de Orden Preventiva/Predictiva configurada (ej. PM02, MP01)
  if (clase && (clase === 'PMS_PROGRAMADO' || rules.pmsClasses.includes(clase))) {
    return { tipoOrden: 'PMS_PROGRAMADO', motivoAuto: `Clase preventiva (${clase})` };
  }

  // 6. Quiebre de programa: SIN Plan de Mantenimiento + Fecha de Creación en la misma semana operativa
  if (rules.sameWeekBreak && !plan && fechaCreacion && semanaPlanificada) {
    const dtCreacion = parseFlexibleDate(fechaCreacion);
    if (dtCreacion && currentPmsCode(dtCreacion) === semanaPlanificada) {
      return { tipoOrden: 'EMERGENTE', motivoAuto: 'Quiebre de programa (creada misma semana)' };
    }
  }

  // 7. Correctivo explícito
  if (clase && (clase === 'CORRECTIVO' || /CORR|PM04|ZCO/.test(clase))) {
    return { tipoOrden: 'CORRECTIVO', motivoAuto: `Clase correctiva (${clase})` };
  }

  return { tipoOrden: 'PMS_PROGRAMADO', motivoAuto: 'Por defecto (PMS)' };
}

function normalizeOrderRecord(key, raw) {
  const numeroOrden = String((raw && raw.numeroOrden) || key || '').trim().toUpperCase();
  const tagEquipo = extractTag(raw && raw.tagEquipo);
  const area = extractArea(raw && raw.area, tagEquipo);
  const semanaPlanificada = normalizeWeekCode(raw && raw.semanaPlanificada);
  const tipoOrden = normalizeTipoOrden(raw && raw.tipoOrden);
  const estadoSAP = normalizeEstadoSAP(raw && raw.estadoSAP);

  const rawFechaProg = raw && raw.fechaProgramada ? parseFlexibleDate(raw.fechaProgramada) : null;
  const fechaProgramada = rawFechaProg ? formatDateLocal(rawFechaProg) : '';
  const rawFechaCreac = raw && raw.fechaCreacion ? parseFlexibleDate(raw.fechaCreacion) : null;
  const fechaCreacion = rawFechaCreac ? formatDateLocal(rawFechaCreac) : '';

  return {
    key,
    numeroOrden,
    numeroAviso: String((raw && raw.numeroAviso) || '').trim().toUpperCase(),
    tagEquipo,
    descripcionTrabajo: String((raw && raw.descripcionTrabajo) || '').trim(),
    area,
    semanaPlanificada,
    fechaProgramada,
    fechaCreacion,
    planMantenimiento: String((raw && raw.planMantenimiento) || '').trim().toUpperCase(),
    claseOrden: String((raw && raw.claseOrden) || '').trim().toUpperCase(),
    prioridad: String((raw && raw.prioridad) || '').trim(),
    clasificacionAuto: String((raw && raw.clasificacionAuto) || '').trim(),
    tipoManual: Boolean(raw && raw.tipoManual),
    tipoOrden,
    estadoSAP,
    tieneAdjunto: Boolean(raw && raw.tieneAdjunto),
    motivoDesviacion: String((raw && raw.motivoDesviacion) || '').trim(),
    reprogramado: Boolean(raw && raw.reprogramado)
  };
}

// ============================================================================
// CARGA DIRECTA EXCEL SAP (SHEETJS) + MAPEO GUARDADO + UPSERT INTELIGENTE
// ============================================================================

function loadSavedMapping() {
  try {
    const raw = localStorage.getItem(MAPPING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

function saveMappingToStorage(mapping) {
  try { localStorage.setItem(MAPPING_STORAGE_KEY, JSON.stringify(mapping)); } catch (e) {}
  updateSavedMappingIndicator();
}

function clearSavedMapping() {
  try { localStorage.removeItem(MAPPING_STORAGE_KEY); } catch (e) {}
  updateSavedMappingIndicator();
  toast('Mapeo SAP eliminado. La próxima carga abrirá la confirmación de columnas.', 'info');
}

function updateSavedMappingIndicator() {
  const saved = loadSavedMapping();
  const hasSaved = Boolean(saved && saved.numeroOrden);
  document.getElementById('savedMappingBadge')?.classList.toggle('hidden', !hasSaved);
  document.getElementById('btnResetMapping')?.classList.toggle('hidden', !hasSaved);
}

function findHeaderRowIndex(matrix) {
  let bestIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(matrix.length, 40);
  const allAliases = new Set(MAPPING_FIELDS.flatMap((f) => f.aliases));

  for (let i = 0; i < maxScan; i++) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const nonEmpty = row.filter((c) => String(c == null ? '' : c).trim() !== '');
    if (nonEmpty.length < 2) continue;

    let score = 0;
    nonEmpty.forEach((cell) => {
      const tok = normalizeToken(cell);
      if (allAliases.has(tok)) score += 3;
      else if (Array.from(allAliases).some((al) => al.length >= 4 && tok.includes(al))) score += 1;
    });

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function seleccionarMejorHojaSap(parsed) {
  const names = (parsed && Array.isArray(parsed.sheetNames)) ? parsed.sheetNames : [];
  const sheets = (parsed && parsed.sheets) || {};
  const allAliases = new Set(MAPPING_FIELDS.flatMap((f) => f.aliases));
  let bestName = '';
  let bestMatrix = [];
  let bestScore = -1;
  let fallbackName = '';
  let fallbackMatrix = [];

  for (const name of names) {
    const matrix = Array.isArray(sheets[name]) ? sheets[name] : [];
    const nonEmptyRows = matrix.filter((r) => Array.isArray(r) && r.some((c) => String(c == null ? '' : c).trim() !== ''));
    if (nonEmptyRows.length >= 2 && !fallbackName) {
      fallbackName = name;
      fallbackMatrix = matrix;
    }
    if (matrix.length < 2) continue;
    let sheetScore = 0;
    const scan = Math.min(matrix.length, 40);
    for (let i = 0; i < scan; i++) {
      const row = Array.isArray(matrix[i]) ? matrix[i] : [];
      let rowScore = 0;
      row.forEach((cell) => {
        const tok = normalizeToken(cell);
        if (!tok) return;
        if (allAliases.has(tok)) rowScore += 3;
        else if (Array.from(allAliases).some((al) => al.length >= 4 && tok.includes(al))) rowScore += 1;
      });
      if (rowScore > sheetScore) sheetScore = rowScore;
    }
    if (sheetScore > bestScore && nonEmptyRows.length >= 2) {
      bestScore = sheetScore;
      bestName = name;
      bestMatrix = matrix;
    }
  }
  if (bestScore > 0 && bestName) return { sheetName: bestName, matrix: bestMatrix };
  return { sheetName: fallbackName || names[0] || '', matrix: fallbackMatrix.length ? fallbackMatrix : (sheets[names[0]] || []) };
}

function autoDetectMapping(headers) {
  const mapping = {};
  const used = new Set();

  MAPPING_FIELDS.forEach((field) => {
    // Coincidencia exacta respetando el orden de los alias (p. ej. "Status sistema" antes que "Status usuario").
    let match = '';
    for (const al of field.aliases) {
      match = headers.find((h) => !used.has(h) && normalizeToken(h) === al);
      if (match) break;
    }
    if (!match) {
      match = headers.find((h) => {
        if (used.has(h)) return false;
        const tok = normalizeToken(h);
        return field.aliases.some((al) => al.length >= 4 && (tok.includes(al) || al.includes(tok)));
      });
    }
    mapping[field.key] = match || '';
    if (match) used.add(match);
  });

  return mapping;
}

function matchesSavedMapping(saved, headers) {
  if (!saved || !saved.numeroOrden) return false;
  const setH = new Set(headers);
  if (!setH.has(saved.numeroOrden)) return false;
  const cols = Object.values(saved).filter(Boolean);
  return cols.length >= 2 && cols.every((c) => setH.has(c));
}

// Funciones de negocio que usa sap-upsert-core.js (puro) para armar cada orden.
function depsUpsertSap() {
  return {
    parseFlexibleDate,
    formatDateLocal,
    normalizeWeekCode,
    normalizeEstadoSAP,
    parseYesNo,
    extractTag,
    currentPmsCode,
    autoClassifySapOrder,
    extractArea,
    pmsWeekStartDate,
    ahora: Date.now(),
    userName: (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) || ''
  };
}

function buildUpsertRowsFromExcel(dataRows, headers, mapping) {
  const colIndex = new Map(headers.map((h, i) => [h, i]));
  const deps = depsUpsertSap();

  const rows = [];
  let skipped = 0;

  // En sap_ordenes_v2 la llave es OM_operación: se busca también por N° de orden.
  // ordersMap es solo la ventana de la pantalla: sirve para completar una orden NUEVA;
  // las existentes se comparan contra la base al importar (cambiosContra).
  const ordenesPorNumero = new Map();
  Object.values(ordersMap || {}).forEach((o) => {
    const n = o && typeof o === 'object' ? String(o.numeroOrden || '').trim().toUpperCase() : '';
    if (n && !ordenesPorNumero.has(n)) ordenesPorNumero.set(n, o);
  });

  dataRows.forEach((row) => {
    if (!Array.isArray(row) || row.every((c) => String(c == null ? '' : c).trim() === '')) return;
    const getCell = (fieldKey) => {
      const colName = mapping[fieldKey];
      if (!colName) return '';
      const idx = colIndex.get(colName);
      return idx !== undefined && idx < row.length ? row[idx] : '';
    };

    const excel = camposExcelSap(getCell, deps);
    const numeroOrden = excel.numeroOrden;
    const key = sanitizeKey(numeroOrden);
    if (!numeroOrden || !key) {
      skipped += 1;
      return;
    }

    const existing = ordersMap[key] && typeof ordersMap[key] === 'object' ? ordersMap[key] : (ordenesPorNumero.get(numeroOrden) || null);
    if (!excel.tagEquipo && !(existing && existing.tagEquipo)) {
      skipped += 1;
      return;
    }

    rows.push({
      key,
      isUpdate: Boolean(existing),
      excel,
      payload: construirPayloadSap(excel, existing, deps)
    });
  });

  return { rows, skipped };
}

async function handleExcelFile(file) {
  if (!file) return;
  if (!canEdit()) {
    const msg = 'Tu perfil es de solo lectura. No puedes importar reportes SAP.';
    toast(msg, 'warning');
    avisarFaseImport('error', { texto: msg });
    return;
  }

  try {
    const parsed = await parsearExcelEnWorker(file, { cellDates: false, raw: true });
    const duplicado = await verificarArchivoDuplicado(parsed.archivoSha256, 'sap');
    if (duplicado) {
      const msg = `El archivo "${file.name}" ya fue importado anteriormente (SHA-256 idéntico). No se procesó.`;
      toast(msg, 'info');
      avisarFaseImport('duplicado', { texto: `El archivo "${file.name}" ya fue importado anteriormente (sin cambios).` });
      return;
    }

    const { sheetName, matrix } = seleccionarMejorHojaSap(parsed);
    if (!sheetName) {
      const msg = 'El archivo no contiene hojas válidas.';
      toast(msg, 'error');
      avisarFaseImport('error', { texto: msg });
      return;
    }

    if (!matrix || matrix.length < 2) {
      const totalHojas = (parsed.sheetNames || []).length;
      const msg = `No se encontraron filas con datos en el archivo (${totalHojas} hoja${totalHojas === 1 ? '' : 's'} revisada${totalHojas === 1 ? '' : 's'}).`;
      toast(msg, 'warning');
      avisarFaseImport('error', { texto: msg });
      return;
    }

    const headerRowIdx = findHeaderRowIndex(matrix);
    const seen = new Map();
    const headers = matrix[headerRowIdx].map((cell, idx) => {
      const base = String(cell == null ? '' : cell).trim() || `Columna ${idx + 1}`;
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      return count === 0 ? base : `${base} (${count + 1})`;
    });
    const dataRows = matrix.slice(headerRowIdx + 1);

    const saved = loadSavedMapping();
    if (matchesSavedMapping(saved, headers)) {
      const { rows, skipped } = buildUpsertRowsFromExcel(dataRows, headers, saved);
      if (rows.length > 0) {
        await commitExcelUpsert(rows, file.name, skipped, true, parsed.archivoSha256);
        return;
      }
    }

    activeExcelImport = {
      fileName: file.name,
      archivoSha256: parsed.archivoSha256,
      headers,
      dataRows,
      mapping: autoDetectMapping(headers)
    };
    openMappingModal();
  } catch (err) {
    console.error('Error leyendo Excel SAP:', err);
    const msg = 'No se pudo leer el archivo. Verifica que sea .xlsx, .xls o .csv válido.';
    toast(msg, 'error');
    avisarFaseImport('error', { texto: msg });
  }
}

function openMappingModal() {
  if (!activeExcelImport) return;
  const { fileName, headers, mapping } = activeExcelImport;

  setText('mappingFileInfo', `Archivo: ${fileName} · ${activeExcelImport.dataRows.length} filas detectadas`);

  const grid = document.getElementById('mappingFieldsGrid');
  if (grid) {
    grid.innerHTML = MAPPING_FIELDS.map((field) => {
      const options = ['<option value="">— No asignar —</option>']
        .concat(headers.map((h) => `<option value="${escapeHtml(h)}" ${mapping[field.key] === h ? 'selected' : ''}>${escapeHtml(h)}</option>`))
        .join('');
      return `
        <div>
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="map_${field.key}">${escapeHtml(field.label)}</label>
          <select id="map_${field.key}" data-map-field="${field.key}" class="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-hidden focus:border-blue-500">
            ${options}
          </select>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('select[data-map-field]').forEach((sel) => {
      sel.addEventListener('change', () => {
        activeExcelImport.mapping[sel.dataset.mapField] = sel.value;
        renderMappingPreview();
      });
    });
  }

  renderMappingPreview();
  document.getElementById('mappingModal')?.classList.remove('hidden');
}

function renderMappingPreview() {
  if (!activeExcelImport) return;
  const { dataRows, headers, mapping } = activeExcelImport;
  const { rows, skipped } = buildUpsertRowsFromExcel(dataRows, headers, mapping);

  const nuevos = rows.filter((r) => !r.isUpdate).length;
  const updates = rows.filter((r) => r.isUpdate).length;

  setText('mappingPreviewSummary', `${rows.length} órdenes válidas (${updates} actualizar · ${nuevos} nuevas)`);
  setText('mappingPreviewWarnings', skipped ? `${skipped} fila(s) omitidas por faltar Orden o TAG` : '');

  const confirmBtn = document.getElementById('btnConfirmImport');
  if (confirmBtn) confirmBtn.disabled = rows.length === 0;

  const tbody = document.getElementById('mappingPreviewBody');
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="py-6 text-center text-slate-500">Asigna al menos <strong>N° Orden SAP</strong> y <strong>TAG / Equipo</strong> para previsualizar.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.slice(0, 40).map((r) => {
    const p = r.payload;
    const upsertBadge = r.isUpdate
      ? '<span class="px-1.5 py-0.5 rounded-sm bg-sky-100 text-sky-700 font-bold">ACTUALIZAR</span>'
      : '<span class="px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 font-bold">NUEVA</span>';
    const est = ESTADO_META[p.estadoSAP] || ESTADO_META.PENDIENTE;
    const tipo = TIPO_META[p.tipoOrden] || TIPO_META.PMS_PROGRAMADO;

    return `
      <tr>
        <td class="py-1.5 px-2.5">${upsertBadge}</td>
        <td class="py-1.5 px-2.5 font-bold text-blue-700 mono">${escapeHtml(p.numeroOrden)}</td>
        <td class="py-1.5 px-2.5 mono">${escapeHtml(p.semanaPlanificada)}</td>
        <td class="py-1.5 px-2.5 font-bold mono">${escapeHtml(p.tagEquipo)}</td>
        <td class="py-1.5 px-2.5 mono">${escapeHtml(p.area)}</td>
        <td class="py-1.5 px-2.5"><span class="px-1.5 py-0.5 rounded-sm border text-[10px] font-bold ${tipo.badgeClass}">${escapeHtml(tipo.short)}</span></td>
        <td class="py-1.5 px-2.5"><span class="px-1.5 py-0.5 rounded-sm border text-[10px] font-bold ${est.badgeClass}">${escapeHtml(est.label)}</span></td>
        <td class="py-1.5 px-2.5 max-w-[200px] truncate">${escapeHtml(p.descripcionTrabajo || '—')}</td>
      </tr>
    `;
  }).join('');
}

async function commitExcelUpsert(rows, fileName, skipped = 0, isAutomatic = false, archivoSha256 = '') {
  try {
    const deps = depsUpsertSap();
    const items = rows.map((r) => ({
      llave: llaveSap(r.payload),
      registro: r.payload,
      // Orden existente: se compara solo lo que trae el Excel, derivado contra la orden
      // guardada en la base (no contra la ventana de 600 de la pantalla).
      ...(r.excel ? { cambiosContra: (actual) => construirPayloadSap(r.excel, actual, deps) } : {})
    }));
    const diff = await prepararVistaPreviaIncremental(items, NODE_SAP_HUELLAS_V2, NODE_SAP_V2);
    const confirmar = await confirmarVistaPreviaIncremental({
      moduloLabel: 'Control Gestión SAP',
      fileName,
      diff
    });
    if (!confirmar || (diff.nuevas.length + diff.modificadas.length) === 0) {
      return;
    }

    // Excel históricos: llaves nuevas completas; en las existentes solo los campos que cambiaron
    // (por ejemplo, estadoSAP de LIB a CTEC).
    const resumenPorEquipo = {};
    [...diff.nuevas, ...diff.modificadas].forEach((item) => {
      const p = item.registro || {};
      const mh = String(p.tagEquipo || '').trim().toUpperCase();
      if (!mh) return;
      resumenPorEquipo[mh] = construirResumenEquipoPatch(mh, {
        ultimaOm: p.numeroOrden || undefined,
        estadoSap: p.estadoSAP || undefined
      }, resumenPorEquipo[mh] || {});
    });

    const uploadedWeeks = Array.from(new Set(rows.map((r) => r.payload && r.payload.semanaPlanificada).filter(Boolean)))
      .sort((a, b) => weekSortValue(b) - weekSortValue(a));
    if (uploadedWeeks.length > 0) {
      pendingUploadedWeek = uploadedWeeks[0];
    }

    const res = await ejecutarImportacionIncremental({
      modulo: 'sap',
      nodoRegistros: NODE_SAP_V2,
      nodoHuellas: NODE_SAP_HUELLAS_V2,
      fileName,
      archivoSha256: archivoSha256 || (activeExcelImport && activeExcelImport.archivoSha256) || '',
      diff,
      resumenPorEquipo
    });

    // Primera importación a sap_ordenes_v2: la vista deja de leer el nodo antiguo, así que
    // se copian también sus órdenes (las que no vienen en este Excel). El nodo antiguo no se toca.
    let copiadasLegado = 0;
    if (ordersFuente === 'legacy' && (res.escritas || 0) > 0) {
      copiadasLegado = await copiarLegadoAV2(new Set(items.map((i) => i.llave)));
    }

    const resumenTxt = textoResumenImportacion({ nuevas: res.escritas || 0, modificadas: res.actualizadas || 0, yaExistian: diff.yaExistian.length + (res.yaExistian || 0) });
    if (copiadasLegado > 0) {
      logAudit('copiar_sap_legado_v2', COLLECTION_PATH, `${copiadasLegado} órdenes antiguas copiadas a ${NODE_SAP_V2}`);
    }
    logAudit('importar_sap_incremental', fileName, `${resumenTxt} (${res.lotes || 0} lotes, ${skipped} filas inválidas)`);
    const prefix = isAutomatic ? 'Carga automática SAP completada' : 'Reporte SAP importado';
    toast(`${prefix}: ${resumenTxt}${copiadasLegado ? ` · ${copiadasLegado} órdenes antiguas incorporadas` : ''}.`, 'success');
  } catch (err) {
    console.error('Error en upsert SAP incremental:', err);
    toast('No se pudo guardar el reporte SAP en Firebase. Revisa las reglas publicadas.', 'error');
  }
}

/**
 * Copia a sap_ordenes_v2 las órdenes del nodo antiguo que no vienen en la importación,
 * con la llave de la importación (OM_operación). No borra ni modifica el nodo antiguo,
 * y nunca pisa una orden que ya exista en v2.
 */
async function copiarLegadoAV2(llavesImportadas) {
  try {
    const snap = await get(ref(db, COLLECTION_PATH));
    const legado = (snap && snap.val()) || {};
    const ahora = Date.now();
    const candidatas = {};
    Object.entries(legado).forEach(([k, o]) => {
      if (!o || typeof o !== 'object' || !o.numeroOrden) return;
      const llave = llaveSap(o);
      if (!llave || llavesImportadas.has(llave)) return;
      candidatas[llave] = { ...o, llave, actualizadoEn: ahora, migradoDesde: `${COLLECTION_PATH}/${k}` };
    });
    const llaves = Object.keys(candidatas);
    let copiadas = 0;
    for (let i = 0; i < llaves.length; i += 200) {
      const tramo = llaves.slice(i, i + 200);
      const existen = await Promise.all(tramo.map((l) => get(ref(db, `${NODE_SAP_V2}/${l}`)).then((s) => s.exists()).catch(() => true)));
      const patch = {};
      tramo.forEach((l, j) => { if (!existen[j]) patch[`${NODE_SAP_V2}/${l}`] = candidatas[l]; });
      if (Object.keys(patch).length) {
        await update(ref(db), patch);
        copiadas += Object.keys(patch).length;
      }
    }
    return copiadas;
  } catch (err) {
    console.error('No se pudieron copiar las órdenes antiguas a sap_ordenes_v2:', err);
    toast('El reporte se importó, pero no se pudieron copiar las órdenes antiguas. Avisa al administrador.', 'warning');
    return 0;
  }
}

async function downloadSampleSapExcel() {
  try {
    await ensureXLSX();
  } catch {
    toast('SheetJS no está disponible para generar el Excel de ejemplo.', 'error');
    return;
  }

  const sampleData = [
    // Semana PMS47-2026 (Noviembre 2026)
    { 'Orden': '31710101', 'Aviso': '11068101', 'Ubicación técnica': 'MH2401', 'Texto breve': 'MON.ANALIS.VIB/TERMOGR.CHANC.1° EF_30D', 'Grupo planif.': 'AR51', 'Semana': 'PMS47-2026', 'Fecha inicio extr.': '2026-11-20', 'Fecha entrada': '2026-11-05', 'Plan mant.prev.': 'MP-2401-30D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31710102', 'Aviso': '11068102', 'Ubicación técnica': 'MH2701', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR51', 'Semana': 'PMS47-2026', 'Fecha inicio extr.': '2026-11-21', 'Fecha entrada': '2026-11-05', 'Plan mant.prev.': 'MP-2701-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31710103', 'Aviso': '11068103', 'Ubicación técnica': 'MH3471', 'Texto breve': 'MONCON VIB Y TERMG TAMBOR MAG EF_28D', 'Grupo planif.': 'AR82', 'Semana': 'PMS47-2026', 'Fecha inicio extr.': '2026-11-22', 'Fecha entrada': '2026-11-06', 'Plan mant.prev.': 'MP-3471-28D', 'Clase de orden': 'MP01', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31710104', 'Aviso': '11068104', 'Ubicación técnica': 'MH2501', 'Texto breve': 'MON.ANALIS.VIBR/TERMOGRAF.HPGR EF_28D', 'Grupo planif.': 'AR52', 'Semana': 'PMS47-2026', 'Fecha inicio extr.': '2026-11-24', 'Fecha entrada': '2026-11-06', 'Plan mant.prev.': 'MP-2501-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB', 'Adjunto': 'NO', 'Motivo': 'Sin ventana operativa' },

    // Semana PMS48-2026 (Fin Noviembre / Inicio Diciembre 2026)
    { 'Orden': '31720201', 'Aviso': '11069201', 'Ubicación técnica': 'MH2702', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR50', 'Semana': 'PMS48-2026', 'Fecha inicio extr.': '2026-11-26', 'Fecha entrada': '2026-11-10', 'Plan mant.prev.': 'MP-2702-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31720202', 'Aviso': '11069202', 'Ubicación técnica': 'MH27203', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR82', 'Semana': 'PMS48-2026', 'Fecha inicio extr.': '2026-11-27', 'Fecha entrada': '2026-11-10', 'Plan mant.prev.': 'MP-27203-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31720203', 'Aviso': '11069203', 'Ubicación técnica': 'MH27153', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR54', 'Semana': 'PMS48-2026', 'Fecha inicio extr.': '2026-11-28', 'Fecha entrada': '2026-11-11', 'Plan mant.prev.': 'MP-27153-28D', 'Clase de orden': 'MP01', 'Prioridad': '3', 'Status sistema': 'LIB NOTI', 'Adjunto': 'NO', 'Motivo': '' },
    { 'Orden': '31720204', 'Aviso': '11069204', 'Ubicación técnica': 'MH3443', 'Texto breve': 'MONCON VIB Y TERMG TAMBOR MAG EF_28D', 'Grupo planif.': 'AR61', 'Semana': 'PMS48-2026', 'Fecha inicio extr.': '2026-11-29', 'Fecha entrada': '2026-11-11', 'Plan mant.prev.': 'MP-3443-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31720205', 'Aviso': '11069205', 'Ubicación técnica': 'MH3450', 'Texto breve': 'MONCON VIB Y TERMG TAMBOR MAG EF_28D', 'Grupo planif.': 'AR61', 'Semana': 'PMS48-2026', 'Fecha inicio extr.': '2026-12-01', 'Fecha entrada': '2026-11-11', 'Plan mant.prev.': 'MP-3450-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB', 'Adjunto': 'NO', 'Motivo': 'Falta repuesto' },

    // Semana PMS49-2026 (Diciembre 2026: 6 PMS + 2 Emergentes auto-clasificados)
    { 'Orden': '31730301', 'Aviso': '11070301', 'Ubicación técnica': 'MH3471', 'Texto breve': 'MONCON VIB Y TERMG TAMBOR MAG EF_28D', 'Grupo planif.': 'AR82', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-03', 'Fecha entrada': '2026-11-18', 'Plan mant.prev.': 'MP-3471-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31730302', 'Aviso': '11070302', 'Ubicación técnica': 'MH2716', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR53', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-04', 'Fecha entrada': '2026-11-18', 'Plan mant.prev.': 'MP-2716-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI', 'Adjunto': 'NO', 'Motivo': '' },
    { 'Orden': '31730303', 'Aviso': '11070303', 'Ubicación técnica': 'MH2717', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR53', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-04', 'Fecha entrada': '2026-11-18', 'Plan mant.prev.': 'MP-2717-28D', 'Clase de orden': 'MP01', 'Prioridad': '3', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31730304', 'Aviso': '11070304', 'Ubicación técnica': 'MH2709', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR52', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-05', 'Fecha entrada': '2026-11-19', 'Plan mant.prev.': 'MP-2709-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB NOTI', 'Adjunto': 'SI', 'Motivo': '' },
    { 'Orden': '31730305', 'Aviso': '11070305', 'Ubicación técnica': 'MH3121', 'Texto breve': 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D', 'Grupo planif.': 'AR61', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-06', 'Fecha entrada': '2026-11-19', 'Plan mant.prev.': 'MP-3121-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB', 'Adjunto': 'NO', 'Motivo': 'Sin ventana operativa' },
    { 'Orden': '31730306', 'Aviso': '11070306', 'Ubicación técnica': 'MH3411', 'Texto breve': 'MONCON VIB Y TERMG TAMBOR MAG EF_28D', 'Grupo planif.': 'AR53', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-06', 'Fecha entrada': '2026-11-19', 'Plan mant.prev.': 'MP-3411-28D', 'Clase de orden': 'PM02', 'Prioridad': '3', 'Status sistema': 'LIB', 'Adjunto': 'NO', 'Motivo': 'Atención emergencia' },
    { 'Orden': '20259901', 'Aviso': '11070901', 'Ubicación técnica': 'MH2702', 'Texto breve': 'EMG Revisión vibración polea cola MH2702', 'Grupo planif.': 'AR50', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-05', 'Fecha entrada': '2026-12-05', 'Plan mant.prev.': '', 'Clase de orden': 'PM03', 'Prioridad': '1', 'Status sistema': 'LIB NOTI', 'Adjunto': 'NO', 'Motivo': '' },
    { 'Orden': '20259902', 'Aviso': '11070902', 'Ubicación técnica': 'MH3003', 'Texto breve': 'Inspección URGENTE reductor por falla alarma COP', 'Grupo planif.': 'AR54', 'Semana': 'PMS49-2026', 'Fecha inicio extr.': '2026-12-06', 'Fecha entrada': '2026-12-06', 'Plan mant.prev.': '', 'Clase de orden': '', 'Prioridad': 'Emergencia', 'Status sistema': 'LIB NOTI CTEC', 'Adjunto': 'SI', 'Motivo': '' }
  ];

  const ws = window.XLSX.utils.json_to_sheet(sampleData);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'IW38_Export');
  window.XLSX.writeFile(wb, `Ejemplo_Reporte_SAP_IW38_${formatDateLocal(new Date())}.xlsx`);
  toast('Excel SAP de ejemplo descargado. Arrástralo a la zona de carga para probar el dashboard.', 'info');
}

// ============================================================================
// POBLADO DE SELECTORES Y CONTEXTO
// ============================================================================

function populateStaticSelectors() {
  const plantaBadge = document.getElementById('plantaBadge');
  if (plantaBadge && CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) {
    plantaBadge.textContent = CONFIG_PLANTA.identidad.planta;
  }

  const metaInput = document.getElementById('metaKpiInput');
  if (metaInput) metaInput.value = String(metaKpi);

  const eqDatalist = document.getElementById('equiposDatalist');
  if (eqDatalist) {
    eqDatalist.innerHTML = Object.keys(AREA_BY_EQUIPMENT).sort()
      .map((t) => `<option value="${escapeHtml(t)}"></option>`).join('');
  }

  const motivoSel = document.getElementById('fMotivoDesviacion');
  if (motivoSel) {
    motivoSel.innerHTML = '<option value="">— Sin desviación —</option>' +
      DEVIATION_REASONS.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
  }

  const closeDefaultSel = document.getElementById('closeWeekDefaultReason');
  if (closeDefaultSel) {
    closeDefaultSel.innerHTML = DEVIATION_REASONS
      .map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
  }

  // Inicializar rango de fechas por defecto (últimos 30 días locales)
  const fromEl = document.getElementById('dateFromFilter');
  const toEl = document.getElementById('dateToFilter');
  if (fromEl && toEl && !fromEl.value && !toEl.value) {
    const today = new Date();
    const fromDt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30);
    fromEl.value = formatDateLocal(fromDt);
    toEl.value = formatDateLocal(today);
  }

  syncRulesFormUI();
  populateDynamicSelectors();
  updateSavedMappingIndicator();
}

function populateDynamicSelectors() {
  // Áreas
  const baseCodes = PLANT_AREAS.map((a) => a.codigo);
  const dataCodes = ordersList.map((o) => o.area).filter(Boolean);
  const allAreas = Array.from(new Set([...baseCodes, ...dataCodes])).sort();
  const labelMap = new Map(PLANT_AREAS.map((a) => [a.codigo, a.etiqueta || a.codigo]));

  const areaFilter = document.getElementById('areaFilter');
  if (areaFilter) {
    const prev = areaFilter.value || 'ALL';
    areaFilter.innerHTML = '<option value="ALL">Todas las áreas</option>' +
      allAreas.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(labelMap.get(c) || c)}</option>`).join('');
    if (prev === 'ALL' || allAreas.includes(prev)) areaFilter.value = prev;
  }

  const fArea = document.getElementById('fArea');
  if (fArea) {
    const prev = fArea.value || '';
    fArea.innerHTML = '<option value="">Seleccionar área…</option>' +
      allAreas.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(labelMap.get(c) || c)}</option>`).join('');
    if (prev && allAreas.includes(prev)) fArea.value = prev;
  }

  // Semanas operativas ordenadas de la más reciente a la más antigua
  const weeks = Array.from(new Set(ordersList.map((o) => o.semanaPlanificada).filter(Boolean)))
    .sort((a, b) => weekSortValue(b) - weekSortValue(a) || b.localeCompare(a));

  const weekFilter = document.getElementById('weekFilter');
  if (weekFilter) {
    const prev = weekFilter.value || 'ALL';
    weekFilter.innerHTML = '<option value="ALL">Todas las semanas</option>' +
      weeks.map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');

    if (pendingUploadedWeek && weeks.includes(pendingUploadedWeek)) {
      weekFilter.value = pendingUploadedWeek;
      pendingUploadedWeek = '';
      initialWeekApplied = true;
    } else if (!initialWeekApplied && weeks.length > 0) {
      weekFilter.value = weeks[0]; // Selecciona automáticamente la semana más reciente al entrar
      initialWeekApplied = true;
    } else if (prev === 'ALL' || weeks.includes(prev)) {
      weekFilter.value = prev;
    }
  }

  // Meses calendario disponibles (ordenados del más reciente al más antiguo)
  const months = Array.from(new Set(ordersList.map((o) => getOrderMonthKey(o)).filter(Boolean)))
    .sort((a, b) => b.localeCompare(a));

  const monthFilter = document.getElementById('monthFilter');
  if (monthFilter) {
    const prev = monthFilter.value || 'ALL';
    monthFilter.innerHTML = '<option value="ALL">Todos los meses</option>' +
      months.map((ym) => `<option value="${escapeHtml(ym)}">${escapeHtml(formatMonthLabelES(ym))}</option>`).join('');

    if (!initialMonthApplied && months.length > 0) {
      monthFilter.value = months[0];
      initialMonthApplied = true;
    } else if (prev === 'ALL' || months.includes(prev)) {
      monthFilter.value = prev;
    }
  }
}

// ============================================================================
// CÁLCULO DE KPIs, SELECTOR TRIPLE DE PERÍODO Y GRÁFICOS (CHART.JS)
// ============================================================================

function setPeriodMode(mode) {
  if (!['week', 'month', 'range'].includes(mode)) return;
  activePeriodMode = mode;

  document.getElementById('periodWeekWrap')?.classList.toggle('hidden', mode !== 'week');
  document.getElementById('periodMonthWrap')?.classList.toggle('hidden', mode !== 'month');
  document.getElementById('periodRangeWrap')?.classList.toggle('hidden', mode !== 'range');

  document.querySelectorAll('.period-mode-btn').forEach((btn) => {
    const isActive = btn.dataset.periodMode === mode;
    btn.classList.toggle('bg-blue-600', isActive);
    btn.classList.toggle('text-white', isActive);
    btn.classList.toggle('shadow-xs', isActive);
    btn.classList.toggle('text-slate-600', !isActive);
  });

  updateKpiCards();
  renderCharts();
  renderTable();
}

function getActivePeriodInfo() {
  if (activePeriodMode === 'week') {
    const weekVal = document.getElementById('weekFilter')?.value || 'ALL';
    if (weekVal === 'ALL') {
      return { mode: 'week', label: 'Todas las semanas (histórico)', shortLabel: 'Histórico completo', fileTag: 'Historico' };
    }
    return { mode: 'week', value: weekVal, label: `Semana Operativa ${weekVal}`, shortLabel: `Semana: ${weekVal}`, fileTag: weekVal };
  }

  if (activePeriodMode === 'month') {
    const monthVal = document.getElementById('monthFilter')?.value || 'ALL';
    if (monthVal === 'ALL') {
      return { mode: 'month', label: 'Todos los meses (histórico)', shortLabel: 'Todos los Meses', fileTag: 'TodosMeses' };
    }
    const labelEs = formatMonthLabelES(monthVal);
    return { mode: 'month', value: monthVal, label: `Mes ${labelEs}`, shortLabel: labelEs, fileTag: monthVal };
  }

  const fromVal = document.getElementById('dateFromFilter')?.value || '';
  const toVal = document.getElementById('dateToFilter')?.value || '';
  const fromCl = fromVal ? formatDateCL(fromVal) : 'Inicio';
  const toCl = toVal ? formatDateCL(toVal) : 'Hoy';
  const label = `Período ${fromCl} al ${toCl}`;
  const fileTag = `${fromVal || 'inicio'}_a_${toVal || 'hoy'}`;
  return { mode: 'range', from: fromVal, to: toVal, label, shortLabel: `${fromCl} al ${toCl}`, fileTag };
}

function getPeriodOrders() {
  const area = document.getElementById('areaFilter')?.value || 'ALL';
  const weekVal = document.getElementById('weekFilter')?.value || 'ALL';
  const monthVal = document.getElementById('monthFilter')?.value || 'ALL';
  const fromVal = document.getElementById('dateFromFilter')?.value || '';
  const toVal = document.getElementById('dateToFilter')?.value || '';

  return ordersList.filter((o) => {
    if (area !== 'ALL' && o.area !== area) return false;

    if (activePeriodMode === 'week') {
      if (weekVal !== 'ALL' && o.semanaPlanificada !== weekVal) return false;
    } else if (activePeriodMode === 'month') {
      if (monthVal !== 'ALL' && getOrderMonthKey(o) !== monthVal) return false;
    } else if (activePeriodMode === 'range') {
      const ymd = getOrderDateYMD(o);
      if (!ymd) return false;
      if (fromVal && ymd < fromVal) return false;
      if (toVal && ymd > toVal) return false;
    }
    return true;
  });
}

// Orden único de pantalla, CSV y PDF: por fecha, de la más antigua a la más reciente
// (sin fecha al final), luego semana, prioridad (Pendientes/Reprog -> NOTI -> CTEC), área y TAG.
function prioridadOrden(o) {
  if (esPendienteOReprog(o)) return 0;
  if (o.estadoSAP === 'NOTI' && !o.tieneAdjunto) return 1;
  if (o.estadoSAP === 'NOTI') return 2;
  if (o.estadoSAP === 'CTEC' && !o.tieneAdjunto) return 3;
  return 4;
}

function ordenarComoPantalla(orders) {
  return [...orders].sort((a, b) => {
    const ymdA = getOrderDateYMD(a);
    const ymdB = getOrderDateYMD(b);
    return (
      (ymdA ? 0 : 1) - (ymdB ? 0 : 1) ||
      String(ymdA || '').localeCompare(String(ymdB || '')) ||
      weekSortValue(a.semanaPlanificada) - weekSortValue(b.semanaPlanificada) ||
      prioridadOrden(a) - prioridadOrden(b) ||
      String(a.area || '').localeCompare(String(b.area || '')) ||
      String(a.tagEquipo || '').localeCompare(String(b.tagEquipo || '')) ||
      String(a.numeroOrden || '').localeCompare(String(b.numeroOrden || ''))
    );
  });
}

function getFilteredOrders() {
  const period = filtroMh ? ordersList.filter((o) => coincideMh(o.tagEquipo, filtroMh)) : getPeriodOrders();
  const search = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const tipo = document.getElementById('tipoFilter')?.value || 'ALL';
  const estado = document.getElementById('estadoFilter')?.value || 'ALL';
  const adjunto = document.getElementById('adjuntoFilter')?.value || 'ALL';

  const list = period.filter((o) => {
    if (tipo !== 'ALL' && o.tipoOrden !== tipo) return false;
    if (estado !== 'ALL' && estadoVisible(o) !== estado) return false;
    if (adjunto === 'CON' && !o.tieneAdjunto) return false;
    if (adjunto === 'SIN' && o.tieneAdjunto) return false;

    if (activeQuickPill === 'RESTANTES' && (reprogVigente(o) || o.tipoOrden !== 'PMS_PROGRAMADO' || o.estadoSAP !== 'PENDIENTE')) return false;
    if (activeQuickPill === 'REPROG' && !reprogVigente(o)) return false;
    if (activeQuickPill === 'SIN_ADJUNTO' && !((o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC') && !o.tieneAdjunto)) return false;
    if (activeQuickPill === 'FALTA_CTEC' && o.estadoSAP !== 'NOTI') return false;
    if (activeQuickPill === 'EMERGENTE' && o.tipoOrden !== 'EMERGENTE') return false;
    if (activeQuickPill === 'CICLO_PEND_SAP' && getCicloCrossStatus(o) !== 'MEDIDO_FALTA_SAP') return false;

    if (search) {
      const hay = [
        o.numeroOrden, o.numeroAviso, o.tagEquipo, o.area,
        o.descripcionTrabajo, o.semanaPlanificada, o.motivoDesviacion
      ].join(' ').toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return ordenarComoPantalla(list);
}

function computeKpis(periodOrders) {
  const pmsAll = periodOrders.filter((o) => o.tipoOrden === 'PMS_PROGRAMADO');
  const pmsExec = pmsAll.filter((o) => o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC');
  const adherenciaPct = pmsAll.length > 0 ? Math.round((pmsExec.length / pmsAll.length) * 1000) / 10 : 0;

  const notifiedAll = periodOrders.filter((o) => o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC');
  const withAttachment = notifiedAll.filter((o) => o.tieneAdjunto);
  const withoutAttachment = notifiedAll.filter((o) => !o.tieneAdjunto);
  const adjuntosPct = notifiedAll.length > 0 ? Math.round((withAttachment.length / notifiedAll.length) * 1000) / 10 : 0;

  const ctecAll = periodOrders.filter((o) => o.estadoSAP === 'CTEC');
  const notiPendingCtec = periodOrders.filter((o) => o.estadoSAP === 'NOTI');

  const emergentesAll = periodOrders.filter((o) => o.tipoOrden === 'EMERGENTE');
  const emergentesExec = emergentesAll.filter((o) => o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC');

  const consolidadoExec = pmsExec.length + emergentesExec.length;
  const consolidadoPct = pmsAll.length > 0 ? Math.round((consolidadoExec / pmsAll.length) * 1000) / 10 : null;
  const quiebrePct = consolidadoExec > 0 ? Math.round((emergentesExec.length / consolidadoExec) * 1000) / 10 : 0;

  const markedReprog = periodOrders.filter((o) => reprogVigente(o));
  const pendingUnmarked = periodOrders.filter((o) => !reprogVigente(o) && o.tipoOrden === 'PMS_PROGRAMADO' && o.estadoSAP === 'PENDIENTE');

  return {
    pmsTotal: pmsAll.length,
    pmsExec: pmsExec.length,
    adherenciaPct,
    consolidadoExec,
    consolidadoPct,
    quiebrePct,
    notifiedTotal: notifiedAll.length,
    withAttachment: withAttachment.length,
    withoutAttachment: withoutAttachment.length,
    adjuntosPct,
    ctecTotal: ctecAll.length,
    notiPendingCtec: notiPendingCtec.length,
    emergentesTotal: emergentesAll.length,
    emergentesExec: emergentesExec.length,
    reprogTotal: markedReprog.length,
    markedReprog: markedReprog.length,
    pendingUnmarked: pendingUnmarked.length
  };
}

function updateKpiCards() {
  const period = getPeriodOrders();
  const k = computeKpis(period);
  const pInfo = getActivePeriodInfo();
  setText('activeWeekBadge', pInfo.shortLabel);
  setText('activePeriodSummary', pInfo.label);

  // Semáforo de Adherencia vs Meta KPI
  const card = document.getElementById('kpiCardAdherencia');
  const valEl = document.getElementById('kpiAdherencia');
  const iconEl = document.getElementById('kpiAdherenciaIcon');
  const meetsMeta = k.pmsTotal > 0 && k.adherenciaPct >= metaKpi;
  const nearMeta = k.pmsTotal > 0 && k.adherenciaPct >= (metaKpi - 10) && k.adherenciaPct < metaKpi;

  if (card && valEl && iconEl) {
    card.classList.remove('border-l-emerald-500', 'border-l-amber-500', 'border-l-rose-500', 'border-l-slate-400');
    valEl.classList.remove('text-emerald-700', 'text-amber-700', 'text-rose-700', 'text-slate-700');
    iconEl.classList.remove('text-emerald-600', 'text-amber-600', 'text-rose-600', 'text-slate-500');

    if (k.pmsTotal === 0) {
      card.classList.add('border-l-slate-400');
      valEl.classList.add('text-slate-700');
      iconEl.classList.add('text-slate-500');
    } else if (meetsMeta) {
      card.classList.add('border-l-emerald-500');
      valEl.classList.add('text-emerald-700');
      iconEl.classList.add('text-emerald-600');
    } else if (nearMeta) {
      card.classList.add('border-l-amber-500');
      valEl.classList.add('text-amber-700');
      iconEl.classList.add('text-amber-600');
    } else {
      card.classList.add('border-l-rose-500');
      valEl.classList.add('text-rose-700');
      iconEl.classList.add('text-rose-600');
    }
  }

  setText('kpiAdherencia', k.pmsTotal > 0 ? `${k.adherenciaPct.toFixed(1)}%` : '—');
  setText('kpiAdherenciaSub', `${k.pmsExec} / ${k.pmsTotal} PMS ejecutados · Meta ${metaKpi}%`);

  setText('kpiConsolidado', k.consolidadoPct !== null ? `${k.consolidadoPct.toFixed(1)}%` : (k.consolidadoExec > 0 ? `${k.consolidadoExec} OM` : '—'));
  setText('kpiConsolidadoSub', `${k.pmsExec} Prog. + ${k.emergentesExec} Emerg. vs ${k.pmsTotal} prog.${k.consolidadoExec > 0 ? ` (${k.quiebrePct.toFixed(0)}% quiebre)` : ''}`);

  setText('kpiAdjuntos', k.notifiedTotal > 0 ? `${k.adjuntosPct.toFixed(1)}%` : '—');
  setText('kpiAdjuntosSub', `${k.withAttachment} con informe · ${k.withoutAttachment} sin adjunto`);

  setText('kpiCtec', k.ctecTotal);
  setText('kpiCtecSub', `${k.notiPendingCtec} NOTI pendientes de cierre CTEC`);

  setText('kpiEmergentes', k.emergentesTotal);
  setText('kpiEmergentesSub', `${k.emergentesExec} atendidas · ${k.emergentesTotal - k.emergentesExec} pendientes`);

  const subRestantes = k.pendingUnmarked > 0
    ? `${k.pendingUnmarked} de ${k.pmsTotal} PMS por ejecutar`
    : 'Programa PMS al día';
  setText('kpiRestantes', k.pendingUnmarked);
  setText('kpiRestantesSub', subRestantes);
  const restantesCard = document.getElementById('kpiCardRestantes');
  const restantesVal = document.getElementById('kpiRestantes');
  if (restantesCard) {
    restantesCard.classList.remove('border-l-slate-500', 'border-l-emerald-500');
    restantesCard.classList.add(k.pendingUnmarked > 0 ? 'border-l-slate-500' : 'border-l-emerald-500');
    const restantesHead = restantesCard.firstElementChild;
    if (restantesHead) {
      restantesHead.classList.remove('text-slate-700', 'dark:text-slate-300', 'text-emerald-700', 'dark:text-emerald-400');
      restantesHead.classList.add(...(k.pendingUnmarked > 0 ? ['text-slate-700', 'dark:text-slate-300'] : ['text-emerald-700', 'dark:text-emerald-400']));
    }
  }
  if (restantesVal) {
    restantesVal.classList.remove('text-slate-700', 'dark:text-slate-200', 'text-emerald-700', 'dark:text-emerald-400');
    restantesVal.classList.add(...(k.pendingUnmarked > 0 ? ['text-slate-700', 'dark:text-slate-200'] : ['text-emerald-700', 'dark:text-emerald-400']));
  }

  const subReprog = k.reprogTotal > 0
    ? `${k.reprogTotal} marcadas REPROG`
    : 'Sin órdenes reprogramadas';
  setText('kpiReprog', k.reprogTotal);
  setText('kpiReprogSub', subReprog);
  const reprogCard = document.getElementById('kpiCardReprog');
  const reprogVal = document.getElementById('kpiReprog');
  if (reprogCard) {
    reprogCard.classList.remove('border-l-rose-500', 'border-l-emerald-500');
    reprogCard.classList.add(k.reprogTotal > 0 ? 'border-l-rose-500' : 'border-l-emerald-500');
    const reprogHead = reprogCard.firstElementChild;
    if (reprogHead) {
      reprogHead.classList.remove('text-rose-700', 'dark:text-rose-400', 'text-emerald-700', 'dark:text-emerald-400');
      reprogHead.classList.add(...(k.reprogTotal > 0 ? ['text-rose-700', 'dark:text-rose-400'] : ['text-emerald-700', 'dark:text-emerald-400']));
    }
  }
  if (reprogVal) {
    reprogVal.classList.remove('text-rose-700', 'dark:text-rose-400', 'text-emerald-700', 'dark:text-emerald-400');
    reprogVal.classList.add(...(k.reprogTotal > 0 ? ['text-rose-700', 'dark:text-rose-400'] : ['text-emerald-700', 'dark:text-emerald-400']));
  }

  setText('periodCount', period.length);
  setText('totalGlobalCount', ordersList.length);
}

function uiScale() {
  return document.documentElement.classList.contains('tv-mode') ? 1.5 : 1;
}

function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function renderCharts() {
  // Bajo el pliegue: se dibujan (y se descarga Chart.js) al acercarse a la pantalla.
  const lienzos = ['adherenceChart', 'deviationsChart', 'consolidadoChart'].map((id) => document.getElementById(id));
  if (!graficoVisible('sap-graficos', lienzos, () => renderCharts())) return;
  if (!chartDisponible('sap-graficos', () => renderCharts())) return;
  const dark = isDarkTheme();
  const scale = uiScale();
  const textColor = dark ? '#E2E8F0' : '#334155';
  const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.22)';
  const dpr = Math.max(2, window.devicePixelRatio || 1);

  renderAdherenceChart(textColor, gridColor, scale, dpr);
  renderDeviationsChart(textColor, gridColor, scale, dpr);
  renderConsolidadoChart(textColor, gridColor, scale, dpr);
}

function buildConsolidadoChartConfig(sourceOrders, { textColor, gridColor, scale, dpr, animation = true, dark = isDarkTheme(), groupBy = consolidadoGroupBy }) {
  const buckets = new Map();
  sourceOrders.forEach((o) => {
    const key = groupBy === 'area' ? (o.area || 'SIN ÁREA') : (o.semanaPlanificada || 'SIN SEM');
    if (!buckets.has(key)) buckets.set(key, { prog: 0, progExec: 0, emergExec: 0 });
    const b = buckets.get(key);
    const isExec = o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC';
    if (o.tipoOrden === 'PMS_PROGRAMADO') {
      b.prog += 1;
      if (isExec) b.progExec += 1;
    } else if (o.tipoOrden === 'EMERGENTE' && isExec) {
      b.emergExec += 1;
    }
  });

  let keys = Array.from(buckets.keys());
  if (groupBy === 'semana') {
    keys = keys.sort((a, b) => weekSortValue(a) - weekSortValue(b) || a.localeCompare(b)).slice(-8);
  } else {
    keys = keys.sort((a, b) => ((buckets.get(b).prog + buckets.get(b).emergExec) - (buckets.get(a).prog + buckets.get(a).emergExec)));
  }

  const labels = keys.length ? keys : ['Sin datos'];
  const progArr = keys.length ? keys.map((k) => buckets.get(k).prog) : [0];
  const progExecArr = keys.length ? keys.map((k) => buckets.get(k).progExec) : [0];
  const emergExecArr = keys.length ? keys.map((k) => buckets.get(k).emergExec) : [0];

  const totProg = progArr.reduce((a, b) => a + b, 0);
  const totExec = progExecArr.reduce((a, b) => a + b, 0) + emergExecArr.reduce((a, b) => a + b, 0);
  const pctBadge = totProg > 0 ? `${((totExec / totProg) * 100).toFixed(1)}% vs prog.` : `${totExec} ejecutadas`;
  const pctBadgeCL = totProg > 0 ? `${pctCL((totExec / totProg) * 100)} vs prog.` : `${totExec} ejecutadas`;

  return {
    totProg,
    totExec,
    pctBadge,
    pctBadgeCL,
    config: {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'bar',
            label: 'Realizado programa (OM 3*)',
            data: progExecArr,
            backgroundColor: dark ? '#a8a49e' : '#4a4744',
            borderRadius: 4,
            stack: 'ejecutado',
            order: 2
          },
          {
            type: 'bar',
            label: 'Emergentes realizadas (OM 2*)',
            data: emergExecArr,
            backgroundColor: dark ? '#fb923c' : '#f59e0b',
            borderRadius: 4,
            stack: 'ejecutado',
            order: 2
          },
          {
            type: 'line',
            label: 'Total programado (OM 3*)',
            data: progArr,
            borderColor: dark ? '#e5e7eb' : '#0f172a',
            backgroundColor: dark ? '#e5e7eb' : '#0f172a',
            borderWidth: 2.2 * scale,
            borderDash: [6, 4],
            pointRadius: 4 * scale,
            pointHoverRadius: 6 * scale,
            tension: 0.15,
            fill: false,
            order: 1
          }
        ]
      },
      options: {
        responsive: animation,
        maintainAspectRatio: false,
        animation,
        devicePixelRatio: dpr,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            labels: { color: textColor, font: { size: 11 * scale, weight: '600' }, boxWidth: 12 * scale }
          },
          tooltip: {
            callbacks: {
              afterBody(items) {
                if (!items || !items.length) return '';
                const i = items[0].dataIndex;
                const p = progArr[i] || 0;
                const pe = progExecArr[i] || 0;
                const ee = emergExecArr[i] || 0;
                const tot = pe + ee;
                const adh = p > 0 ? `${((pe / p) * 100).toFixed(1)}%` : '—';
                const cap = p > 0 ? `${((tot / p) * 100).toFixed(1)}%` : '—';
                const brecha = pe - p;
                return [
                  `────────────────────`,
                  `Consolidado (Prog+Emerg): ${tot} OM (${cap} vs prog.)`,
                  `Adherencia pura programa: ${adh} (brecha ${brecha})`
                ];
              }
            }
          }
        },
        scales: {
          x: {
            stacked: true,
            ticks: { color: textColor, font: { size: 11 * scale } },
            grid: { display: false }
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { color: textColor, precision: 0, font: { size: 11 * scale } },
            grid: { color: gridColor }
          }
        }
      }
    }
  };
}

function renderConsolidadoChart(textColor, gridColor, scale, dpr) {
  const canvas = document.getElementById('consolidadoChart');
  if (!canvas || !window.Chart) return;

  const areaVal = document.getElementById('areaFilter')?.value || 'ALL';
  const source = consolidadoGroupBy === 'area'
    ? getPeriodOrders()
    : (areaVal === 'ALL' ? ordersList : ordersList.filter((o) => o.area === areaVal));

  const { totProg, totExec, pctBadge, config } = buildConsolidadoChartConfig(source, {
    textColor,
    gridColor,
    scale,
    dpr,
    animation: true,
    dark: isDarkTheme(),
    groupBy: consolidadoGroupBy
  });
  setText('consolidadoSummaryBadge', `${totExec} / ${totProg} OM (${pctBadge})`);

  if (consolidadoChartInstance) consolidadoChartInstance.destroy();
  consolidadoChartInstance = new window.Chart(canvas, config);
}

function buildAdherenceSeries(sourceOrders, limit = 12) {
  const byWeek = new Map();
  sourceOrders.forEach((o) => {
    if (o.tipoOrden !== 'PMS_PROGRAMADO') return;
    const w = o.semanaPlanificada;
    if (!byWeek.has(w)) byWeek.set(w, { total: 0, exec: 0 });
    const entry = byWeek.get(w);
    entry.total += 1;
    if (o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC') entry.exec += 1;
  });

  let sortedWeeks = Array.from(byWeek.keys())
    .sort((a, b) => weekSortValue(a) - weekSortValue(b) || a.localeCompare(b));
  if (limit > 0 && sortedWeeks.length > limit) {
    sortedWeeks = sortedWeeks.slice(-limit);
  }

  const labels = sortedWeeks.length ? sortedWeeks : ['Sin datos'];
  const values = sortedWeeks.length
    ? sortedWeeks.map((w) => {
        const e = byWeek.get(w);
        return e.total ? Math.round((e.exec / e.total) * 1000) / 10 : 0;
      })
    : [0];
  return { sortedWeeks, labels, values };
}

function buildAdherenceChartConfig(sourceOrders, { textColor, gridColor, scale, dpr, animation = true, limit = 12, dark = isDarkTheme() }) {
  const { sortedWeeks, labels, values } = buildAdherenceSeries(sourceOrders, limit);
  const metaSeries = labels.map(() => metaKpi);
  const pointColors = values.map((v) => (v >= metaKpi ? '#10B981' : v >= metaKpi - 10 ? '#F59E0B' : '#EF4444'));

  return {
    weekCount: sortedWeeks.length,
    config: {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: '% Adherencia PMS',
            data: values,
            borderColor: dark ? '#a8a49e' : '#4a4744',
            backgroundColor: dark ? 'rgba(168, 164, 158, 0.16)' : 'rgba(74, 71, 68, 0.12)',
            borderWidth: 2.5 * scale,
            pointRadius: 5 * scale,
            pointHoverRadius: 7 * scale,
            pointBackgroundColor: pointColors,
            pointBorderColor: '#FFFFFF',
            pointBorderWidth: 1.5,
            fill: true,
            tension: 0.25
          },
          {
            label: `Meta KPI (${metaKpi}%)`,
            data: metaSeries,
            borderColor: '#10B981',
            borderWidth: 2 * scale,
            borderDash: [6, 5],
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: animation,
        maintainAspectRatio: false,
        animation,
        devicePixelRatio: dpr,
        plugins: {
          legend: {
            position: 'top',
            labels: { color: textColor, font: { size: 11 * scale, weight: '600' }, usePointStyle: true }
          },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y}%`
            }
          }
        },
        scales: {
          x: {
            ticks: { color: textColor, font: { size: 10.5 * scale, weight: '600' } },
            grid: { color: gridColor }
          },
          y: {
            min: 0,
            max: 105,
            ticks: {
              color: textColor,
              font: { size: 10.5 * scale },
              callback: (v) => `${v}%`
            },
            grid: { color: gridColor }
          }
        }
      }
    }
  };
}

function buildParetoChartConfig(periodOrders, { textColor, gridColor, scale, dpr, animation = true, dark = isDarkTheme() }) {
  const deviated = periodOrders.filter((o) => o.motivoDesviacion || esPendienteOReprog(o));
  const counts = new Map();

  deviated.forEach((o) => {
    const reason = o.motivoDesviacion || 'Sin motivo asignado';
    counts.set(reason, (counts.get(reason) || 0) + 1);
  });

  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  const totalCases = deviated.length;
  const labels = sorted.length ? sorted.map(([r]) => r) : ['Sin desviaciones'];
  const values = sorted.length ? sorted.map(([, c]) => c) : [0];

  let running = 0;
  const cumulativePct = sorted.length
    ? values.map((v) => {
        running += v;
        return totalCases > 0 ? Math.round((running / totalCases) * 1000) / 10 : 0;
      })
    : [0];

  const palette = ['#E11D48', '#F59E0B', '#0284C7', '#8B5CF6', '#EC4899', '#14B8A6', '#64748B'];
  const colors = labels.map((_, i) => (sorted.length ? palette[i % palette.length] : '#CBD5E1'));

  return {
    caseCount: totalCases,
    sorted,
    config: {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'bar',
            label: 'Órdenes',
            data: values,
            backgroundColor: colors,
            borderRadius: 6,
            maxBarThickness: 32,
            yAxisID: 'y'
          },
          {
            type: 'line',
            label: '% Acumulado (pareto)',
            data: cumulativePct,
            borderColor: dark ? '#d6d2cc' : '#4a4744',
            backgroundColor: dark ? '#d6d2cc' : '#4a4744',
            borderWidth: 2 * scale,
            pointRadius: 3.5 * scale,
            pointBackgroundColor: '#FFFFFF',
            pointBorderColor: dark ? '#d6d2cc' : '#4a4744',
            pointBorderWidth: 1.5,
            tension: 0.2,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: animation,
        maintainAspectRatio: false,
        animation,
        devicePixelRatio: dpr,
        plugins: {
          legend: {
            position: 'top',
            labels: { color: textColor, font: { size: 10.5 * scale, weight: '600' }, usePointStyle: true }
          },
          tooltip: {
            callbacks: {
              label: (ctx) => ctx.dataset.yAxisID === 'y1'
                ? `${ctx.dataset.label}: ${ctx.parsed.y}%`
                : `${ctx.dataset.label}: ${ctx.parsed.y} orden(es)`
            }
          }
        },
        scales: {
          x: {
            ticks: { color: textColor, font: { size: 9.5 * scale, weight: '600' } },
            grid: { display: false }
          },
          y: {
            beginAtZero: true,
            position: 'left',
            ticks: { color: textColor, stepSize: 1, precision: 0, font: { size: 10 * scale } },
            grid: { color: gridColor }
          },
          y1: {
            beginAtZero: true,
            max: 100,
            position: 'right',
            ticks: { color: textColor, font: { size: 10 * scale }, callback: (v) => `${v}%` },
            grid: { drawOnChartArea: false }
          }
        }
      }
    }
  };
}

function renderAdherenceChart(textColor, gridColor, scale, dpr) {
  const canvas = document.getElementById('adherenceChart');
  if (!canvas) return;

  const area = document.getElementById('areaFilter')?.value || 'ALL';
  const sourceOrders = activePeriodMode === 'week'
    ? ordersList.filter((o) => area === 'ALL' || o.area === area)
    : getPeriodOrders();

  const { weekCount, config } = buildAdherenceChartConfig(sourceOrders, {
    textColor,
    gridColor,
    scale,
    dpr,
    animation: true,
    limit: activePeriodMode === 'week' ? 10 : 0
  });
  setText('trendWeeksCount', `${weekCount} semana${weekCount === 1 ? '' : 's'}`);

  if (adherenceChartInstance) adherenceChartInstance.destroy();
  adherenceChartInstance = new window.Chart(canvas, config);
}

function renderDeviationsChart(textColor, gridColor, scale, dpr) {
  const canvas = document.getElementById('deviationsChart');
  if (!canvas) return;

  const period = getPeriodOrders();
  const { caseCount, config } = buildParetoChartConfig(period, {
    textColor,
    gridColor,
    scale,
    dpr,
    animation: true
  });
  setText('deviationsCount', `${caseCount} caso${caseCount === 1 ? '' : 's'}`);

  if (deviationsChartInstance) deviationsChartInstance.destroy();
  deviationsChartInstance = new window.Chart(canvas, config);
}

// ============================================================================
// RENDERIZADO DE TABLA OPERATIVA Y CONTROLES RÁPIDOS EN FILA
// ============================================================================

function getCicloCrossStatus(order) {
  if (!ciclosLoaded) return 'NONE';
  const omKey = String(order.numeroOrden || '').trim().toUpperCase().replace(/^0+/, '');
  const mhKey = String(order.tagEquipo || '').trim().toUpperCase();
  const wkKey = String(order.semanaPlanificada || '').trim().toUpperCase();
  const inCiclos = (omKey && ciclosByOm.has(omKey)) || (wkKey && mhKey && ciclosByWeekMh.has(`${wkKey}|${mhKey}`));
  if (inCiclos && order.estadoSAP !== 'CTEC') return 'MEDIDO_FALTA_SAP';
  if (inCiclos && order.estadoSAP === 'CTEC') return 'OK';
  if (!inCiclos && order.estadoSAP === 'CTEC') return 'CTEC_SIN_CICLO';
  return 'NONE';
}

function updateQuickPillsUI() {
  document.getElementById('pillRestantesBtn')?.classList.toggle('is-active', activeQuickPill === 'RESTANTES');
  document.getElementById('pillReprogBtn')?.classList.toggle('is-active', activeQuickPill === 'REPROG');
  document.getElementById('pillSinAdjuntoBtn')?.classList.toggle('is-active', activeQuickPill === 'SIN_ADJUNTO');
  document.getElementById('pillFaltaCtecBtn')?.classList.toggle('is-active', activeQuickPill === 'FALTA_CTEC');
  document.getElementById('pillEmergentesBtn')?.classList.toggle('is-active', activeQuickPill === 'EMERGENTE');
  document.getElementById('pillCicloPendSapBtn')?.classList.toggle('is-active', activeQuickPill === 'CICLO_PEND_SAP');
}

function renderTable() {
  const tbody = document.getElementById('sapTableBody');
  if (!tbody) return;

  const filtered = getFilteredOrders();
  setText('visibleCount', filtered.length);
  updateQuickPillsUI();
  pintarFiltroEquipoSap();

  const editable = canEdit();

  if (!filtered.length) {
    const emptyMsg = ordersList.length === 0
      ? 'No hay órdenes SAP cargadas todavía. Arrastra un <strong>Reporte Excel SAP (IW38/IW39)</strong> arriba o usa <strong>Descargar Excel ejemplo SAP</strong> para probar.'
      : 'No se encontraron órdenes SAP que coincidan con los filtros actuales.';
    tbody.innerHTML = `
      <tr>
        <td colspan="${editable ? 10 : 9}" class="py-12 px-4 text-center text-slate-500">
          <i class="fa-solid fa-clipboard-list text-slate-300 text-2xl block mb-2"></i>
          <p class="text-xs">${emptyMsg}</p>
        </td>
      </tr>
    `;
    return;
  }

  pintarFilasPorTandas(tbody, filtered, (o) => {
    const tipo = TIPO_META[o.tipoOrden] || TIPO_META.PMS_PROGRAMADO;
    const estVis = estadoVisible(o);
    const est = ESTADO_META[estVis] || ESTADO_META.PENDIENTE;
    const isNotified = o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC';

    const estadoControl = editable
      ? `<select data-inline-action="estado" data-key="${escapeHtml(o.key)}" class="rounded-md border px-2 py-1 text-[11px] font-bold mono cursor-pointer focus:outline-hidden ${est.badgeClass}">
           <option value="PENDIENTE" ${estVis === 'PENDIENTE' ? 'selected' : ''}>PENDIENTE</option>
           <option value="REPROG" ${estVis === 'REPROG' ? 'selected' : ''}>REPROG</option>
           <option value="NOTI" ${estVis === 'NOTI' ? 'selected' : ''}>NOTI</option>
           <option value="CTEC" ${estVis === 'CTEC' ? 'selected' : ''}>CTEC</option>
         </select>`
      : `<span class="inline-flex px-2 py-0.5 rounded-md border text-[11px] font-bold mono ${est.badgeClass}">${escapeHtml(est.label)}</span>`;

    const adjBtnClass = o.tieneAdjunto
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/40 dark:hover:bg-emerald-900/50'
      : (isNotified
        ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-500/40 dark:hover:bg-rose-900/50'
        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-700');
    const adjLabel = o.tieneAdjunto ? 'Adjunto OK' : (isNotified ? 'Sin Adjunto' : 'Sin Adjunto');
    const adjIcon = o.tieneAdjunto ? 'fa-paperclip' : (isNotified ? 'fa-triangle-exclamation' : 'fa-minus');

    const adjControl = editable
      ? `<button type="button" data-action="toggle-adjunto" data-key="${escapeHtml(o.key)}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-bold transition ${adjBtnClass}" title="Clic para marcar o desmarcar informe técnico adjunto">
           <i class="fa-solid ${adjIcon} text-[10px]"></i><span>${adjLabel}</span>
         </button>`
      : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${adjBtnClass}"><i class="fa-solid ${adjIcon} text-[10px]"></i>${adjLabel}</span>`;

    const reasonOptions = ['<option value="">— Sin motivo —</option>']
      .concat(DEVIATION_REASONS.map((r) => `<option value="${escapeHtml(r)}" ${o.motivoDesviacion === r ? 'selected' : ''}>${escapeHtml(r)}</option>`));
    if (o.motivoDesviacion && !DEVIATION_REASONS.includes(o.motivoDesviacion)) {
      reasonOptions.push(`<option value="${escapeHtml(o.motivoDesviacion)}" selected>${escapeHtml(o.motivoDesviacion)}</option>`);
    }

    const motivoControl = editable
      ? `<select data-inline-action="motivo" data-key="${escapeHtml(o.key)}" class="max-w-[175px] w-full bg-white border border-slate-200 rounded-md px-2 py-1 text-[11px] text-slate-800 focus:outline-hidden focus:border-blue-500">
           ${reasonOptions.join('')}
         </select>`
      : `<span class="text-[11px] text-slate-600">${escapeHtml(o.motivoDesviacion || '—')}</span>`;

    const reprogClass = reprogVigente(o)
      ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-500'
      : 'bg-slate-100 text-slate-600 border-slate-200 hover:border-rose-300 hover:text-rose-700 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:border-rose-500/50 dark:hover:text-rose-300';

    const reprogControl = editable
      ? `<button type="button" data-action="toggle-reprog" data-key="${escapeHtml(o.key)}" class="inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold transition ${reprogClass}" title="Enviar o quitar de Bandeja de Reprogramación">
           <i class="fa-solid fa-rotate-right text-[10px]"></i><span>${reprogVigente(o) ? 'REPROG' : 'No'}</span>
         </button>`
      : (reprogVigente(o) ? '<span class="px-2 py-0.5 rounded-sm bg-rose-100 text-rose-700 font-bold text-[10px]">REPROG</span>' : '<span class="text-slate-400">—</span>');

    const actionsCell = editable ? `
      <td class="py-2.5 px-3 text-right whitespace-nowrap">
        <div class="inline-flex items-center gap-1">
          ${o.tipoOrden === 'EMERGENTE' ? `<button type="button" data-action="registrar-puntos" data-key="${escapeHtml(o.key)}" class="p-1.5 rounded-lg text-amber-700 hover:text-amber-800 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40 transition" title="Registrar puntos medidos de esta emergente (historial y seguimiento; no cierra el ciclo)" aria-label="Registrar puntos medidos de la emergente ${escapeHtml(o.numeroOrden || '')}">
            <i class="fa-solid fa-bolt"></i>
          </button>${enlaceCrearSeguimientoHtml({ mh: o.tagEquipo, origen: 'emergente', om: o.numeroOrden, detalle: `OM emergente ${o.numeroOrden || ''}${o.descripcionTrabajo ? ` · ${o.descripcionTrabajo}` : ''}`, motivo: o.descripcionTrabajo || '' }, { compacto: true })}` : ''}
          <button type="button" data-action="edit" data-key="${escapeHtml(o.key)}" class="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition" title="Editar orden completa">
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
          <button type="button" data-action="delete" data-key="${escapeHtml(o.key)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition" title="Eliminar orden">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      </td>
    ` : '';

    const tipoTooltip = o.clasificacionAuto
      ? `Clic para reclasificar entre PMS y Emergente · Regla: ${o.clasificacionAuto}`
      : 'Clic para reclasificar manualmente entre PMS y Emergente';

    const tipoControl = editable
      ? `<button type="button" data-action="toggle-tipo" data-key="${escapeHtml(o.key)}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold transition hover:opacity-85 ${tipo.badgeClass}" title="${escapeHtml(tipoTooltip)}">
           <span>${escapeHtml(tipo.label)}</span>
           <i class="fa-solid fa-repeat text-[9px] opacity-70"></i>
         </button>`
      : `<span class="inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold ${tipo.badgeClass}" title="${escapeHtml(o.clasificacionAuto || '')}">${escapeHtml(tipo.label)}</span>`;

    const orderYmd = getOrderDateYMD(o);
    const orderDateCl = formatDateCL(orderYmd);
    const orderDayName = (() => {
      if (!orderYmd || !/^\d{4}-\d{2}-\d{2}$/.test(orderYmd)) return '';
      const [y, m, d] = orderYmd.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      if (Number.isNaN(dt.getTime())) return '';
      return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][dt.getDay()] || '';
    })();
    const cicloSt = getCicloCrossStatus(o);
    const cicloBadge = cicloSt === 'MEDIDO_FALTA_SAP'
      ? '<div class="mt-0.5"><span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-violet-100 text-violet-800 border border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-500/40 text-[9px] font-bold" title="Equipo/OM ya registrado en Ciclos, falta cierre CTEC en SAP">⚠ En ciclos · falta CTEC</span></div>'
      : cicloSt === 'OK'
        ? '<div class="mt-0.5"><span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/40 text-[9px] font-bold" title="Cruce verificado: registrado en Ciclos y CTEC en SAP">✓ En Ciclos</span></div>'
        : cicloSt === 'CTEC_SIN_CICLO'
          ? '<div class="mt-0.5"><span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-slate-100 text-slate-600 border border-slate-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 text-[9px] font-semibold" title="Cerrado en SAP pero sin registro coincidente en Ciclos">Sin registro ciclos</span></div>'
          : '';

    return `
      <tr class="hover:bg-slate-50 transition${filtroOm && String(o.numeroOrden) === filtroOm ? ' bg-amber-50 dark:bg-amber-500/10' : ''}" data-severity="${est.severity}" data-om="${escapeHtml(o.numeroOrden)}"${filtroOm && String(o.numeroOrden) === filtroOm ? ' aria-current="true"' : ''}>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <div class="font-bold text-slate-800 mono">${escapeHtml(o.semanaPlanificada)}</div>
          <div class="text-[10px] text-slate-500 mono">${orderDayName ? `<span class="font-bold text-blue-700">${orderDayName}</span> · ` : ''}${escapeHtml(orderDateCl)}</div>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <div class="font-extrabold text-blue-700 mono">${escapeHtml(o.numeroOrden)}</div>
          ${o.numeroAviso ? `<div class="text-[11px] text-slate-500 mono">Aviso: ${escapeHtml(o.numeroAviso)}</div>` : ''}
          ${cicloBadge}
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <div class="font-extrabold text-slate-900 mono">${escapeHtml(o.tagEquipo)}</div>
          <div class="text-[11px] text-slate-500 mono">${escapeHtml(o.area)}</div>
        </td>
        <td class="py-2.5 px-3">
          <div class="font-medium text-slate-800 max-w-[260px] truncate" title="${escapeHtml(o.descripcionTrabajo)}">${escapeHtml(o.descripcionTrabajo || '—')}</div>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">${tipoControl}</td>
        <td class="py-2.5 px-3 text-center whitespace-nowrap">${estadoControl}</td>
        <td class="py-2.5 px-3 text-center whitespace-nowrap">${adjControl}</td>
        <td class="py-2.5 px-3">${motivoControl}</td>
        <td class="py-2.5 px-3 text-center whitespace-nowrap">${reprogControl}</td>
        ${actionsCell}
      </tr>
    `;
  });
}

function renderAll() {
  populateDynamicSelectors();
  updateKpiCards();
  renderCharts();
  renderTable();
  renderCruceCiclosSap();
}

function getCruceTargetWeek() {
  const wk = document.getElementById('weekFilter')?.value;
  if (wk && wk !== 'ALL') return wk;
  return currentPmsCode();
}

function switchSapMainTab(tabName) {
  activeSapMainTab = tabName === 'cruce' ? 'cruce' : 'ordenes';
  const btnOrd = document.getElementById('tabBtnSapOrdenes');
  const btnCruce = document.getElementById('tabBtnCruceCiclosSap');
  const panelOrd = document.getElementById('panelSapOrdenes');
  const panelCruce = document.getElementById('panelCruceCiclosSap');

  const activeCls = 'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-sky-700 text-white shadow-xs transition';
  const inactiveCls = 'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700 dark:hover:bg-gray-700 transition';

  if (btnOrd) btnOrd.className = activeSapMainTab === 'ordenes' ? activeCls : inactiveCls;
  if (btnCruce) btnCruce.className = activeSapMainTab === 'cruce' ? activeCls : inactiveCls;
  if (panelOrd) panelOrd.classList.toggle('hidden', activeSapMainTab !== 'ordenes');
  if (panelCruce) panelCruce.classList.toggle('hidden', activeSapMainTab !== 'cruce');
  if (activeSapMainTab === 'cruce') renderCruceCiclosSap();
}

function renderCruceCiclosSap() {
  const tbody = document.getElementById('cruceTableBody');
  if (!tbody) return;

  const targetWeek = getCruceTargetWeek();
  const result = cruzarCiclosSap(ciclosRecordsRaw, ordersList, targetWeek, {
    activosCriticos: activosCriticosRaw,
    cicloDiasDefecto: 28
  });
  lastCruceResult = result;

  setText('cruceHeaderWeek', result.semana);
  setText('cruceTabCountBadge', String(result.conteos.total));
  setText('cruceCntTotal', String(result.conteos.total));
  setText('cruceCntOk', String(result.conteos.OK));
  setText('cruceCntFaltaNoti', String(result.conteos.FALTA_NOTI));
  setText('cruceCntFaltaCtec', String(result.conteos.FALTA_CTEC_ANEXO));
  setText('cruceCntRevisar', String(result.conteos.REVISAR_RESPALDO));
  setText('cruceCntNoMedido', String(result.conteos.NO_MEDIDO));
  setText('cruceCntFuera28', String(result.conteos.fuera28d));

  // Poblar filtro de áreas preservando selección actual
  const areaSel = document.getElementById('cruceAreaFilter');
  if (areaSel) {
    const prev = areaSel.value || 'ALL';
    const areas = Array.from(new Set(result.items.map((i) => i.area).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    areaSel.innerHTML = '<option value="ALL">Área: todas</option>' + areas.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
    areaSel.value = areas.includes(prev) ? prev : 'ALL';
  }

  const q = String(document.getElementById('cruceSearchInput')?.value || '').trim().toLowerCase();
  const estFilter = document.getElementById('cruceEstadoFilter')?.value || 'ALL';
  const areaFilter = document.getElementById('cruceAreaFilter')?.value || 'ALL';

  const rows = result.items.filter((item) => {
    if (estFilter !== 'ALL' && item.estadoCruce !== estFilter) return false;
    if (areaFilter !== 'ALL' && item.area !== areaFilter) return false;
    if (q) {
      const hay = `${item.mh} ${item.area} ${item.omsCiclo.join(' ')} ${item.omsSap.join(' ')} ${item.observacionPlanilla} ${item.detalleEstado}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="py-10 text-center text-slate-500">No hay equipos para cruzar en <strong>${escapeHtml(result.semana)}</strong> con los filtros actuales.</td></tr>`;
    return;
  }

  const badgeByEstado = {
    OK: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/40',
    FALTA_NOTI: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-500/40',
    FALTA_CTEC_ANEXO: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-500/40',
    REVISAR_RESPALDO: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-500/40',
    NO_MEDIDO: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700'
  };

  tbody.innerHTML = rows.map((item) => {
    const estCls = badgeByEstado[item.estadoCruce] || 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700';
    const cicloBadge = item.estadoCiclo === 'DENTRO_28D'
      ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/40">Dentro 28 d</span>`
      : (item.estadoCiclo === 'FUERA_28D'
        ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-500/40">Fuera 28 d</span>`
        : `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700">Sin medición</span>`);
    const diasTxt = item.diasDesdeUltimaMedicion !== null
      ? `${item.ultimaMedicionISO} (${item.diasDesdeUltimaMedicion} d)`
      : '—';
    const omsTxt = [
      item.omsCiclo.length ? `Ciclos: ${item.omsCiclo.join(', ')}` : '',
      item.omsSap.length ? `SAP: ${item.omsSap.join(', ')}` : ''
    ].filter(Boolean).join(' · ') || '—';
    const sapTxt = item.tieneOrdenSap
      ? `${item.estadoSapDominante}${item.tieneAdjunto ? ' · Adj OK' : ' · Sin adj.'}`
      : 'Sin OM SAP';
    const obsTxt = [
      item.observacionPlanilla ? escapeHtml(item.observacionPlanilla) : '',
      item.tieneReprog ? '<span class="inline-flex items-center px-1.5 py-0.5 rounded-sm text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">REPROG SAP</span>' : ''
    ].filter(Boolean).join(' ') || '<span class="text-slate-400">—</span>';

    return `
      <tr class="hover:bg-slate-50">
        <td class="py-2 px-3 font-extrabold text-slate-900 mono whitespace-nowrap">${escapeHtml(item.mh)}</td>
        <td class="py-2 px-3 text-slate-700 whitespace-nowrap">${escapeHtml(item.area)}</td>
        <td class="py-2 px-3 whitespace-nowrap">
          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${estCls}" title="${escapeHtml(item.detalleEstado)}">${escapeHtml(item.etiquetaEstado)}</span>
        </td>
        <td class="py-2 px-3 text-center whitespace-nowrap">${cicloBadge}</td>
        <td class="py-2 px-3 text-center mono text-[11px] text-slate-700 whitespace-nowrap">${escapeHtml(diasTxt)}</td>
        <td class="py-2 px-3 mono text-[11px] text-slate-700">${escapeHtml(omsTxt)}</td>
        <td class="py-2 px-3 text-center text-[11px] font-semibold text-slate-700 whitespace-nowrap">${escapeHtml(sapTxt)}</td>
        <td class="py-2 px-3 text-[11px] text-slate-700">${obsTxt}</td>
      </tr>
    `;
  }).join('');
}

async function exportCruceCiclosSapExcel() {
  if (!lastCruceResult || !lastCruceResult.items.length) {
    toast('No hay datos de cruce para exportar en la semana seleccionada.', 'warning');
    return;
  }
  try {
    const XLSX = await ensureXLSX();
    const rows = lastCruceResult.items.map((i) => ({
      Semana: i.semana,
      Equipo_MH: i.mh,
      Area: i.area,
      Estado_Cruce: i.etiquetaEstado,
      Detalle: i.detalleEstado,
      Ciclo_28d: i.estadoCiclo === 'DENTRO_28D' ? 'Dentro 28 días' : (i.estadoCiclo === 'FUERA_28D' ? 'Fuera 28 días' : 'Sin medición'),
      Ultima_Medicion_Planilla: i.ultimaMedicionISO || '',
      Dias_Desde_Ultima: i.diasDesdeUltimaMedicion ?? '',
      OMs_Ciclos: i.omsCiclo.join(', '),
      OMs_SAP: i.omsSap.join(', '),
      Estado_SAP: i.estadoSapDominante,
      Adjunto_SAP: i.tieneAdjunto ? 'SI' : 'NO',
      Reprog_SAP: i.tieneReprog ? 'SI' : 'NO',
      Observacion_Planilla: i.observacionPlanilla || ''
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Cruce_Ciclos_SAP');
    XLSX.writeFile(wb, `Cruce_Ciclos_SAP_${lastCruceResult.semana}.xlsx`);
    toast(`Exportado Cruce_Ciclos_SAP_${lastCruceResult.semana}.xlsx`, 'success');
  } catch (err) {
    toast(`Error exportando Excel de cruce: ${err.message}`, 'error');
  }
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(val);
}

// ============================================================================
// FIREBASE: SUSCRIPCIÓN Y ACTUALIZACIONES RÁPIDAS
// ============================================================================

function subscribeToFirebase() {
  if (firebaseSubscribed) return;
  firebaseSubscribed = true;

  const badge = document.getElementById('syncStatusBadge');
  // Prioridad 3 (ancho de banda): ventana acotada para Control SAP v2
  const qSapVentana = query(ref(db, NODE_SAP_V2), limitToLast(600));
  // Copia local compartida + sólo órdenes cambiadas (actualizadoEn); ventana completa cada 6 h.
  suscribirVentanaDelta({
    clave: 'rtdb_sap_ventana_v3',
    ruta: NODE_SAP_V2,
    consultaCompleta: qSapVentana,
    ventana: (m) => ultimosPorClave(m, 600),
    ttlCompletoMs: TTL_LECTURA.sapVentanaCompleta,
    alRecibir: async (rawRed) => {
    let raw = rawRed;
    ordersFuente = 'v2';
    if (!raw || Object.keys(raw).length === 0) {
      const legacySnap = await get(ref(db, COLLECTION_PATH)).catch(() => null);
      raw = (legacySnap && legacySnap.val()) || {};
      ordersFuente = 'legacy';
    }
    ordersMap = raw;
    ordersList = Object.entries(raw)
      .filter(([, val]) => val && typeof val === 'object')
      .map(([key, val]) => normalizeOrderRecord(key, val));

    if (badge) {
      badge.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-600"></i><span>Sincronizado con Firebase</span>';
    }
    renderAll();
    },
    alError: (err) => {
    console.error('Error leyendo control SAP:', err);
    if (badge) {
      badge.innerHTML = '<i class="fa-solid fa-triangle-exclamation text-rose-600"></i><span>Error de permisos o conexión Firebase</span>';
    }
    toast('No se pudo leer el nodo de Control SAP. Publica las reglas de moncon_control_sap_v1 en Firebase Console.', 'error');
    }
  });

  // Cruce de solo lectura contra registros de Ciclos (ventana acotada v2 incremental):
  // copia local + solo filas con actualizadoEn nuevo (índice publicado), en vez de bajar
  // las 800 filas en cada apertura.
  const qCiclosCruce = query(ref(db, CICLOS_RECORDS_V2_PATH), limitToLast(800));
  suscribirVentanaDelta({
    clave: 'rtdb_ciclos_cruce_sap_v1',
    ruta: CICLOS_RECORDS_V2_PATH,
    consultaCompleta: qCiclosCruce,
    ventana: (m) => ultimosPorClave(m, 800),
    ttlCompletoMs: TTL_LECTURA.ciclosVentanaCompleta,
    alError: () => {},
    alRecibir: async (valC) => {
    let rawC = valC;
    if (!rawC || Object.keys(rawC).length === 0) {
      const legacy = await get(ref(db, CICLOS_RECORDS_PATH)).catch(() => null);
      rawC = (legacy && legacy.val()) || {};
    }
    const omSet = new Set();
    const wkMhSet = new Set();
    const items = Array.isArray(rawC) ? rawC : Object.values(rawC);
    ciclosRecordsRaw = items;
    items.forEach((rec) => {
      if (!rec || typeof rec !== 'object') return;
      const om = String(rec.om || rec.orden || rec.numeroOrden || '').trim().toUpperCase().replace(/^0+/, '');
      if (om) omSet.add(om);
      const mh = extractTag(rec.e || rec.equipo || rec.tag || rec.tagEquipo || '');
      const wk = normalizeWeekCode(rec.s || rec.semana || rec.pms || '');
      if (wk && mh) wkMhSet.add(`${wk}|${mh}`);
    });
    ciclosByOm = omSet;
    ciclosByWeekMh = wkMhSet;
    ciclosLoaded = true;
    if (ordersList.length) renderTable();
    renderCruceCiclosSap();
    }
  });

  // Catálogo de equipos: copia local de 6 h compartida con Ciclos y Centro 360°.
  leerConCache({
    clave: 'rtdb_activos_criticos',
    consulta: ref(db, ACTIVOS_PATH),
    ttlMs: TTL_LECTURA.activosCriticos,
    alRecibir: (val) => {
      activosCriticosRaw = val || {};
      renderCruceCiclosSap();
    }
  });

}

// Hallazgos (moncon_hallazgos_v4, últimos 300) para el cruce diario del Reporte WhatsApp:
// la escucha se abre recién al abrir el reporte (antes bajaba en cada apertura de la página).
let esperaHallazgosVentana = null;
function asegurarHallazgosVentana() {
  if (esperaHallazgosVentana) return esperaHallazgosVentana;
  esperaHallazgosVentana = new Promise((listo) => {
    const qHallazgosVentana = query(ref(db, HALLAZGOS_PATH), limitToLast(300));
    const tope = setTimeout(listo, 8000);
    escuchar(() => onValue(qHallazgosVentana, (snap) => {
      const rawH = snap.val() || {};
      hallazgosRawList = Array.isArray(rawH) ? rawH : Object.values(rawH);
      clearTimeout(tope); listo();
      const modal = document.getElementById('whatsappModal');
      if (modal && !modal.classList.contains('hidden')) updateWhatsappPreview();
    }, (err) => {
      console.warn('Error leyendo hallazgos en Control SAP:', err);
      clearTimeout(tope); listo();
    }));
  });
  return esperaHallazgosVentana;
}

async function patchOrderField(key, patch, auditAction, auditDetail) {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }
  const order = ordersList.find((o) => o.key === key);
  if (!order) return;

  try {
    const extraDates = {};
    if (patch && patch.estadoSAP === 'CTEC') {
      extraDates.fechaCierre = formatDateLocal(new Date());
    } else if (patch && patch.estadoSAP === 'NOTI') {
      extraDates.fechaNotificacion = formatDateLocal(new Date());
    }
    if (patch && (patch.estadoSAP === 'NOTI' || patch.estadoSAP === 'CTEC') && order.reprogramado) {
      extraDates.reprogramado = false;
    }
    const ahora = Date.now();
    await update(ref(db, `${nodoOrdenes()}/${key}`), {
      ...patch,
      ...extraDates,
      updatedAt: ahora,
      actualizadoEn: ahora,
      updatedBy: (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) || ''
    });
    logAudit(auditAction, `${order.numeroOrden} · ${order.tagEquipo}`, auditDetail);
  } catch (err) {
    console.error('Error actualizando orden SAP:', err);
    toast('No se pudo actualizar la orden en Firebase.', 'error');
  }
}

async function deleteOrder(key) {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }
  const order = ordersList.find((o) => o.key === key);
  if (!order) return;

  const ok = await confirmAction({
    title: `¿Eliminar orden ${order.numeroOrden}?`,
    message: `Se quitará la orden ${order.numeroOrden} (${order.tagEquipo} · ${order.semanaPlanificada}) del registro de Control SAP.`,
    confirmText: 'Eliminar orden',
    cancelText: 'Cancelar',
    tone: 'danger'
  });
  if (!ok) return;

  try {
    if (ordersFuente === 'legacy') {
      await remove(ref(db, `${COLLECTION_PATH}/${key}`));
    } else {
      // v2: se borra también su huella, así una importación futura la vuelve a crear.
      await update(ref(db), { [`${NODE_SAP_V2}/${key}`]: null, [`${NODE_SAP_HUELLAS_V2}/${key}`]: null });
    }
    logAudit('eliminar', `${order.numeroOrden} · ${order.tagEquipo}`, `Semana ${order.semanaPlanificada}`);
    toast(`Orden ${order.numeroOrden} eliminada.`, 'success');
  } catch (err) {
    console.error('Error eliminando orden SAP:', err);
    toast('No se pudo eliminar la orden en Firebase.', 'error');
  }
}

// ============================================================================
// MODAL AGREGAR / EDITAR ORDEN
// ============================================================================

function openOrderModal(key = null) {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }
  const form = document.getElementById('orderForm');
  const title = document.getElementById('orderModalTitle');
  form.reset();

  if (key) {
    const o = ordersList.find((item) => item.key === key);
    if (!o) return;
    if (window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
      window.MonconUI.marcarEdicion(`OM ${o.numeroOrden}`);
    }
    title.textContent = `Editar Orden SAP · ${o.numeroOrden}`;
    document.getElementById('fOrderKey').value = o.key;
    document.getElementById('fNumeroOrden').value = o.numeroOrden;
    document.getElementById('fNumeroAviso').value = o.numeroAviso;
    document.getElementById('fSemanaPlanificada').value = o.semanaPlanificada;
    document.getElementById('fFechaProgramada').value = getOrderDateYMD(o);
    document.getElementById('fTagEquipo').value = o.tagEquipo;
    ensureAreaOption(o.area);
    document.getElementById('fArea').value = o.area;
    document.getElementById('fTipoOrden').value = o.tipoOrden;
    document.getElementById('fDescripcionTrabajo').value = o.descripcionTrabajo;
    document.getElementById('fEstadoSAP').value = o.estadoSAP;
    ensureMotivoOption(o.motivoDesviacion);
    document.getElementById('fMotivoDesviacion').value = o.motivoDesviacion;
    document.getElementById('fTieneAdjunto').checked = o.tieneAdjunto;
    document.getElementById('fReprogramado').checked = o.reprogramado;
  } else {
    title.textContent = 'Nueva Orden / PMS';
    document.getElementById('fOrderKey').value = '';
    const activeWeek = document.getElementById('weekFilter')?.value;
    document.getElementById('fSemanaPlanificada').value = activeWeek && activeWeek !== 'ALL' ? activeWeek : currentPmsCode();
    document.getElementById('fFechaProgramada').value = formatDateLocal(new Date());
    document.getElementById('fTipoOrden').value = 'PMS_PROGRAMADO';
    document.getElementById('fEstadoSAP').value = 'PENDIENTE';
  }

  document.getElementById('orderModal').classList.remove('hidden');
  document.getElementById('fNumeroOrden').focus();
}

function ensureAreaOption(areaCode) {
  const sel = document.getElementById('fArea');
  if (!sel || !areaCode) return;
  if (!Array.from(sel.options).some((opt) => opt.value === areaCode)) {
    const opt = document.createElement('option');
    opt.value = areaCode;
    opt.textContent = areaCode;
    sel.appendChild(opt);
  }
}

function ensureMotivoOption(motivo) {
  const sel = document.getElementById('fMotivoDesviacion');
  if (!sel || !motivo) return;
  if (!Array.from(sel.options).some((opt) => opt.value === motivo)) {
    const opt = document.createElement('option');
    opt.value = motivo;
    opt.textContent = motivo;
    sel.appendChild(opt);
  }
}

async function handleOrderFormSubmit(event) {
  event.preventDefault();
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }

  const oldKey = document.getElementById('fOrderKey').value.trim();
  const numeroOrden = document.getElementById('fNumeroOrden').value.trim().toUpperCase();
  const numeroAviso = document.getElementById('fNumeroAviso').value.trim().toUpperCase();
  const rawFechaProg = document.getElementById('fFechaProgramada')?.value.trim() || '';
  const parsedFechaProg = rawFechaProg ? parseFlexibleDate(rawFechaProg) : null;
  const semanaPlanificada = normalizeWeekCode(document.getElementById('fSemanaPlanificada').value);
  const fechaProgramada = parsedFechaProg
    ? formatDateLocal(parsedFechaProg)
    : (pmsWeekStartDate(semanaPlanificada) ? formatDateLocal(pmsWeekStartDate(semanaPlanificada)) : '');
  const tagEquipo = extractTag(document.getElementById('fTagEquipo').value);
  const area = extractArea(document.getElementById('fArea').value, tagEquipo);
  const tipoOrden = normalizeTipoOrden(document.getElementById('fTipoOrden').value);
  const descripcionTrabajo = document.getElementById('fDescripcionTrabajo').value.trim();
  const estadoSAP = normalizeEstadoSAP(document.getElementById('fEstadoSAP').value);
  const motivoDesviacion = document.getElementById('fMotivoDesviacion').value.trim();
  const tieneAdjunto = document.getElementById('fTieneAdjunto').checked;
  const reprogramado = document.getElementById('fReprogramado').checked;

  if (!numeroOrden || !tagEquipo || !descripcionTrabajo) {
    toast('Completa N° orden SAP, TAG equipo y descripción del trabajo.', 'error');
    return;
  }

  const esV2 = ordersFuente !== 'legacy';
  const previo = oldKey ? ordersMap[oldKey] : null;
  // v2: misma llave que la importación (OM_operación); si la OM no cambió, se conserva la llave.
  const newKey = !esV2
    ? sanitizeKey(numeroOrden)
    : (oldKey && previo && String(previo.numeroOrden || '').trim().toUpperCase() === numeroOrden
      ? oldKey
      : llaveSap({ numeroOrden, operacion: previo && previo.operacion }));
  const existing = oldKey ? ordersMap[oldKey] : ordersMap[newKey];
  const payload = {
    ...(existing && typeof existing === 'object' ? existing : {}),
    numeroOrden,
    numeroAviso,
    tagEquipo,
    descripcionTrabajo,
    area,
    semanaPlanificada,
    fechaProgramada,
    tipoOrden,
    tipoManual: true,
    estadoSAP,
    tieneAdjunto,
    motivoDesviacion,
    reprogramado,
    updatedAt: Date.now(),
    actualizadoEn: Date.now(),
    updatedBy: (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) || ''
  };

  try {
    const nodo = nodoOrdenes();
    const batch = { [`${nodo}/${newKey}`]: payload };
    if (oldKey && oldKey !== newKey) {
      batch[`${nodo}/${oldKey}`] = null;
      if (esV2) batch[`${NODE_SAP_HUELLAS_V2}/${oldKey}`] = null;
    }
    await update(ref(db), batch);
    logAudit(oldKey ? 'editar' : 'crear', `${numeroOrden} · ${tagEquipo}`, `${semanaPlanificada} · ${estadoSAP} · Adjunto:${tieneAdjunto ? 'SI' : 'NO'}`);
    closeModal('orderModal');
    toast(oldKey ? `Orden ${numeroOrden} actualizada.` : `Orden ${numeroOrden} creada.`, 'success');
  } catch (err) {
    console.error('Error guardando orden SAP:', err);
    toast('No se pudo guardar la orden en Firebase.', 'error');
  }
}

// ============================================================================
// CIERRE SEMANAL / PASAR PENDIENTES A REPROGRAMACIÓN
// ============================================================================

function openCloseWeekModal() {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura. No puedes cerrar el período.', 'warning');
    return;
  }

  const period = getPeriodOrders();
  const pInfo = getActivePeriodInfo();
  const pendingPms = period.filter((o) =>
    o.tipoOrden === 'PMS_PROGRAMADO' && o.estadoSAP !== 'NOTI' && o.estadoSAP !== 'CTEC'
  );

  if (!pendingPms.length) {
    toast(`No hay órdenes PMS pendientes (!= NOTI y != CTEC) en ${pInfo.label}.`, 'info');
    return;
  }

  setText('closeWeekSubtitle', `${pInfo.label} · ${pendingPms.length} orden(es) PMS no ejecutadas detectadas`);

  const defaultReason = document.getElementById('closeWeekDefaultReason')?.value || DEVIATION_REASONS[0];
  const tbody = document.getElementById('closeWeekTableBody');
  if (tbody) {
    tbody.innerHTML = pendingPms.map((o) => {
      const currentReason = o.motivoDesviacion || defaultReason;
      const reasonOptions = DEVIATION_REASONS.map((r) =>
        `<option value="${escapeHtml(r)}" ${currentReason === r ? 'selected' : ''}>${escapeHtml(r)}</option>`
      );
      if (currentReason && !DEVIATION_REASONS.includes(currentReason)) {
        reasonOptions.push(`<option value="${escapeHtml(currentReason)}" selected>${escapeHtml(currentReason)}</option>`);
      }

      return `
        <tr data-close-row="${escapeHtml(o.key)}">
          <td class="py-2 px-2.5 text-center">
            <input type="checkbox" class="close-week-check rounded-sm border-slate-300 text-rose-600" data-key="${escapeHtml(o.key)}" checked />
          </td>
          <td class="py-2 px-2.5 font-bold text-blue-700 mono whitespace-nowrap">${escapeHtml(o.numeroOrden)}</td>
          <td class="py-2 px-2.5 mono whitespace-nowrap">${escapeHtml(o.semanaPlanificada)}</td>
          <td class="py-2 px-2.5 whitespace-nowrap">
            <span class="font-bold mono text-slate-900">${escapeHtml(o.tagEquipo)}</span>
            <span class="text-slate-500 mono ml-1">(${escapeHtml(o.area)})</span>
          </td>
          <td class="py-2 px-2.5 max-w-[220px] truncate" title="${escapeHtml(o.descripcionTrabajo)}">${escapeHtml(o.descripcionTrabajo || '—')}</td>
          <td class="py-2 px-2.5">
            <select class="close-week-reason w-full bg-white border border-slate-200 rounded-md px-2 py-1 text-[11px] text-slate-800 focus:outline-hidden focus:border-rose-500" data-key="${escapeHtml(o.key)}">
              ${reasonOptions.join('')}
            </select>
          </td>
        </tr>
      `;
    }).join('');
  }

  const selectAll = document.getElementById('closeWeekSelectAll');
  if (selectAll) selectAll.checked = true;
  updateCloseWeekCounter();
  document.getElementById('closeWeekModal')?.classList.remove('hidden');
}

function updateCloseWeekCounter() {
  const checks = Array.from(document.querySelectorAll('#closeWeekTableBody .close-week-check'));
  const selected = checks.filter((c) => c.checked).length;
  setText('closeWeekCounter', `${selected} de ${checks.length} orden(es) seleccionadas para pasar a REPROG`);
  const btn = document.getElementById('btnConfirmCloseWeek');
  if (btn) btn.disabled = selected === 0;
}

async function confirmCloseWeek() {
  if (!canEdit()) return;
  const rows = Array.from(document.querySelectorAll('#closeWeekTableBody tr[data-close-row]'));
  const selectedItems = [];

  rows.forEach((tr) => {
    const chk = tr.querySelector('.close-week-check');
    const sel = tr.querySelector('.close-week-reason');
    if (chk && chk.checked) {
      selectedItems.push({
        key: chk.dataset.key,
        motivoDesviacion: (sel && sel.value) ? sel.value.trim() : DEVIATION_REASONS[0]
      });
    }
  });

  if (!selectedItems.length) {
    toast('Selecciona al menos una orden PMS para marcar como REPROG.', 'warning');
    return;
  }

  const pInfo = getActivePeriodInfo();
  if (window.MonconUI && typeof window.MonconUI.confirm === 'function') {
    const okClose = await window.MonconUI.confirm({
      title: `Confirmar cierre semanal (${pInfo.label})`,
      message: `Se marcarán como REPROG ${selectedItems.length} orden(es) PMS pendiente(s) en Firebase. ¿Deseas aplicar este cierre?`,
      confirmText: `Cerrar (${selectedItems.length})`,
      tone: 'warning',
      icon: 'fa-calendar-check'
    });
    if (!okClose) return;
  }
  const userName = (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) || '';
  const nowTs = Date.now();
  const batch = {};

  selectedItems.forEach(({ key, motivoDesviacion }) => {
    batch[`${key}/reprogramado`] = true;
    batch[`${key}/motivoDesviacion`] = motivoDesviacion;
    batch[`${key}/cerradoEnPeriodo`] = pInfo.label;
    batch[`${key}/updatedAt`] = nowTs;
    batch[`${key}/actualizadoEn`] = nowTs;
    batch[`${key}/updatedBy`] = userName;
  });

  try {
    const uploadedWeeks = Array.from(new Set(rows.map((r) => r.payload && r.payload.semanaPlanificada).filter(Boolean)))
      .sort((a, b) => weekSortValue(b) - weekSortValue(a));
    if (uploadedWeeks.length > 0) {
      pendingUploadedWeek = uploadedWeeks[0];
    }
    await update(ref(db, nodoOrdenes()), batch);
    logAudit('cierre_semanal', pInfo.label, `${selectedItems.length} PMS pendientes pasadas a REPROG`);
    closeModal('closeWeekModal');
    toast(`Cierre aplicado: ${selectedItems.length} orden(es) PMS marcadas como REPROG.`, 'success');
  } catch (err) {
    console.error('Error en cierre semanal SAP:', err);
    toast('No se pudo guardar el cierre semanal en Firebase.', 'error');
  }
}

// ============================================================================
// EXPORTACIÓN: DOBLE PDF EJECUTIVO (pdf-report.js) Y CSV
// ============================================================================

function getPdfStamp() {
  const now = new Date();
  // dd-mm-aaaa para mostrar y aaaammdd para la referencia (formato común de reportes).
  return { stamp: fechaCL(now), ref: fechaRef(now) };
}

function getStatusPillForKpis(k) {
  if (k.pmsTotal === 0) return { text: 'SIN PMS PROGRAMADOS', tone: 'info' };
  if (k.adherenciaPct < metaKpi - 10) return { text: `BAJO META (${pctCL(k.adherenciaPct)})`, tone: 'critical' };
  if (k.adherenciaPct < metaKpi) return { text: `ALERTA ADHERENCIA (${pctCL(k.adherenciaPct)})`, tone: 'warning' };
  return { text: `META CUMPLIDA (${pctCL(k.adherenciaPct)})`, tone: 'normal' };
}

// BOTÓN 1: PDF OPERATIVO (PMS & REPROGRAMACIÓN)
async function exportOperationalSapPdf() {
  const period = getPeriodOrders();
  const filtered = getFilteredOrders();
  if (!period.length) {
    toast('No hay órdenes SAP en el período seleccionado para generar el PDF Operativo.', 'warning');
    return;
  }

  const k = computeKpis(period);
  const pdfStamp = getPdfStamp();
  const pInfo = getActivePeriodInfo();
  const areaSel = document.getElementById('areaFilter');
  const areaText = areaSel && areaSel.value !== 'ALL' ? areaSel.selectedOptions[0].text : 'Todas las áreas';
  const statusPill = getStatusPillForKpis(k);

  const sections = [];

  // Sección 1: Tabla exclusiva de PMS Pendientes para Reprogramación (REPROG)
  const reprogList = filtered.filter((o) =>
    reprogVigente(o) || (o.tipoOrden === 'PMS_PROGRAMADO' && o.estadoSAP !== 'NOTI' && o.estadoSAP !== 'CTEC')
  );
  if (reprogList.length > 0) {
    const reprogRows = reprogList.map((o) => [
      o.numeroOrden,
      o.semanaPlanificada,
      formatDateCL(getOrderDateYMD(o)),
      `${o.tagEquipo} (${o.area})`,
      o.descripcionTrabajo || '—',
      o.motivoDesviacion || 'Sin motivo asignado',
      estadoVisible(o)
    ]);
    const reprogHighlight = {};
    reprogList.forEach((_, idx) => { reprogHighlight[idx] = 'critical'; });

    sections.push({
      heading: `PMS Pendientes para Reprogramación (${reprogList.length} órdenes)`,
      note: 'Listado exclusivo de órdenes PMS no ejecutadas o marcadas REPROG con su motivo de desviación.',
      table: {
        headers: ['Orden SAP', 'Semana', 'Fecha', 'Equipo / Área', 'Descripción del Trabajo', 'Motivo Desviación', 'Marca'],
        widths: [1.15, 1.05, 1.0, 1.35, 2.3, 1.75, 0.85],
        rows: reprogRows,
        highlight: reprogHighlight
      }
    });
  } else {
    sections.push({
      heading: 'PMS pendientes para reprogramación',
      tone: 'normal',
      paragraphs: ['No se registran órdenes PMS pendientes ni marcadas para reprogramación en el período seleccionado.']
    });
  }

  // Sección 2: Listado de Órdenes Emergentes del período
  const emergList = filtered.filter((o) => o.tipoOrden === 'EMERGENTE');
  if (emergList.length > 0) {
    const emergHighlight = {};
    const emergRows = emergList.map((o, idx) => {
      emergHighlight[idx] = o.estadoSAP === 'PENDIENTE' ? 'critical' : 'warning';
      return [
        o.numeroOrden,
        o.semanaPlanificada,
        formatDateCL(getOrderDateYMD(o)),
        `${o.tagEquipo} (${o.area})`,
        o.descripcionTrabajo || '—',
        estadoVisible(o),
        o.tieneAdjunto ? 'OK' : 'FALTA'
      ];
    });

    sections.push({
      heading: `Órdenes Emergentes del Período (${emergList.length})`,
      note: 'Trabajos no programados (quiebre de programa, prioridad crítica o emergencia operacional).',
      table: {
        headers: ['Orden SAP', 'Semana', 'Fecha', 'Equipo / Área', 'Descripción', 'Estado', 'Adjunto'],
        widths: [1.15, 1.05, 1.0, 1.35, 2.7, 0.85, 0.8],
        rows: emergRows,
        highlight: emergHighlight
      }
    });
  } else {
    sections.push({
      heading: 'Órdenes emergentes del período',
      tone: 'info',
      paragraphs: ['No se registraron órdenes emergentes en el período seleccionado.']
    });
  }

  // Sección 3: Control de Adjuntos Técnicos (NOTI sin adjunto) y Cierres CTEC
  const missingAdj = filtered.filter((o) => (o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC') && !o.tieneAdjunto);
  const notiNoCtec = filtered.filter((o) => o.estadoSAP === 'NOTI');
  sections.push({
    heading: 'Cumplimiento de adjuntos técnicos y cierres CTEC',
    tone: (missingAdj.length > 0 || notiNoCtec.length > 0) ? 'warning' : 'normal',
    paragraphs: [
      { text: `Cumplimiento de Adjuntos Técnicos (NOTI + CTEC): ${pctCL(k.adjuntosPct)} (${k.withAttachment} con informe adjunto vs. ${k.withoutAttachment} sin adjunto sobre ${k.notifiedTotal} órdenes ejecutadas).`, bold: true },
      `Cierres Técnicos (CTEC): ${k.ctecTotal} órdenes cerradas técnicamente y ${k.notiPendingCtec} órdenes en estado NOTI pendientes de cierre CTEC.`
    ]
  });

  // Sección 4: Detalle Operativo de Órdenes SAP en vista (igual a la pantalla)
  sections.push({
    heading: `Detalle Operativo de Órdenes SAP (${filtered.length} en vista)`,
    table: tablaDetalleComoPantalla(filtered)
  });

  const prefix = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.sap) || 'SAP-';
  const identidad = CONFIG_PLANTA.identidad || {};

  try {
    await generateCorporatePdf({
      title: 'Informe operativo SAP · PMS y reprogramación',
      subtitle: subtituloPdf(pInfo.label),
      reference: `${prefix}OP-${pdfStamp.ref}`,
      status: statusPill,
      meta: [
        { label: 'Período evaluado', value: pInfo.label },
        { label: 'Área planta', value: areaText },
        { label: 'Meta adherencia', value: `${metaKpi}%` }
      ],
      kpis: [
        {
          label: 'Adherencia PMS',
          value: k.pmsTotal > 0 ? `${pctCL(k.adherenciaPct)}` : '—',
          sub: `${k.pmsExec}/${k.pmsTotal} ejecutadas · Meta ${metaKpi}%`,
          tone: k.adherenciaPct >= metaKpi ? 'normal' : (k.adherenciaPct >= metaKpi - 10 ? 'warning' : 'critical')
        },
        {
          label: 'Consolidado vs prog.',
          value: k.consolidadoPct !== null ? `${pctCL(k.consolidadoPct)}` : `${k.consolidadoExec} OM`,
          sub: `${k.pmsExec} Prog. + ${k.emergentesExec} Emerg. (${pctCL(k.quiebrePct, 0)} quiebre)`,
          tone: k.consolidadoPct !== null && k.consolidadoPct >= metaKpi ? 'normal' : 'info'
        },
        {
          label: 'Adjuntos técnicos',
          value: k.notifiedTotal > 0 ? `${pctCL(k.adjuntosPct)}` : '—',
          sub: `${k.withAttachment} con adj. · ${k.withoutAttachment} sin adj.`,
          tone: k.withoutAttachment === 0 ? 'normal' : 'warning'
        },
        {
          label: 'Cierres CTEC',
          value: String(k.ctecTotal),
          sub: `${k.notiPendingCtec} NOTI sin CTEC`,
          tone: k.notiPendingCtec > 0 ? 'info' : 'normal'
        },
        {
          label: 'Emerg. / reprog.',
          value: `${k.emergentesTotal} / ${k.reprogTotal}`,
          sub: 'Emergentes / bandeja reprog',
          tone: k.reprogTotal > 0 ? 'critical' : 'navy'
        }
      ],
      sections,
      fileName: nombreArchivoPdf('SAP-Operativo', pInfo.fileTag)
    });
  } catch (err) {
    console.error('Error generando PDF operativo SAP:', err);
    toast('No se pudo generar el PDF Operativo SAP.', 'error');
  }
}

// Tabla de detalle para PDF con las mismas columnas y contenido que la tabla en pantalla.
function diaSemanaCorto(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return '';
  return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][dt.getDay()] || '';
}

function textoCicloPdf(o) {
  const st = getCicloCrossStatus(o);
  if (st === 'MEDIDO_FALTA_SAP') return 'En ciclos · falta CTEC';
  if (st === 'OK') return 'En Ciclos';
  if (st === 'CTEC_SIN_CICLO') return 'Sin registro ciclos';
  return '';
}

function tablaDetalleComoPantalla(orders) {
  const highlight = {};
  const rows = orders.map((o, idx) => {
    if (esPendienteOReprog(o)) highlight[idx] = 'critical';
    else if (o.estadoSAP === 'NOTI' && !o.tieneAdjunto) highlight[idx] = 'warning';
    const ymd = getOrderDateYMD(o);
    const dia = diaSemanaCorto(ymd);
    const isNotified = o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC';
    const orden = [o.numeroOrden, o.numeroAviso ? `Aviso: ${o.numeroAviso}` : '', textoCicloPdf(o)].filter(Boolean).join('\n');
    return [
      [o.semanaPlanificada || '—', `${dia ? `${dia} · ` : ''}${formatDateCL(ymd)}`].join('\n'),
      orden,
      [o.tagEquipo || '—', o.area || ''].filter(Boolean).join('\n'),
      o.descripcionTrabajo || '—',
      (TIPO_META[o.tipoOrden] || TIPO_META.PMS_PROGRAMADO).short || 'PMS',
      estadoVisible(o),
      o.tieneAdjunto ? 'OK' : (isNotified ? 'Falta' : '—'),
      o.motivoDesviacion || '—',
      reprogVigente(o) ? 'REPROG' : '—'
    ];
  });
  return {
    headers: ['Semana', 'Orden / aviso', 'Área / Equipo', 'Descripción del Trabajo', 'Tipo', 'Estado SAP', 'Adjunto', 'Motivo', 'Reprog.'],
    widths: [21, 21, 26, 31, 11, 17, 17, 18, 16],
    rows,
    highlight
  };
}

async function renderChartConfigToPdfImage(config, widthPx, heightPx) {
  if (!config) return null;
  if (!window.Chart) {
    // chartDisponible() devuelve un booleano (no una promesa): se espera la carga real.
    const ok = await ensureChart().then(() => true).catch(() => false);
    if (!ok || !window.Chart) return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const pdfConfig = {
    ...config,
    options: {
      ...config.options,
      responsive: false,
      maintainAspectRatio: false,
      animation: false,
      devicePixelRatio: 1
    },
    plugins: [
      {
        id: 'monconPdfWhiteBg',
        beforeDraw(chart) {
          const { ctx, width, height } = chart;
          ctx.save();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      },
      ...((config.plugins) || [])
    ]
  };
  let chart = null;
  try {
    chart = new window.Chart(canvas, pdfConfig);
    chart.update('none');
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: widthPx,
      height: heightPx
    };
  } catch (err) {
    console.warn('[control-sap] No se pudo renderizar gráfico para PDF:', err);
    return null;
  } finally {
    if (chart) {
      try { chart.destroy(); } catch (_) { /* nada */ }
    }
  }
}

// BOTÓN 2: PDF RESUMEN EJECUTIVO (CIERRE DE PERÍODO / ESTADÍSTICAS)
async function exportExecutiveSapPdf() {
  const period = ordenarComoPantalla(getPeriodOrders());
  if (!period.length) {
    toast('No hay órdenes SAP en el período seleccionado para generar el PDF Resumen Ejecutivo.', 'warning');
    return;
  }

  const k = computeKpis(period);
  const pdfStamp = getPdfStamp();
  const pInfo = getActivePeriodInfo();
  const areaSel = document.getElementById('areaFilter');
  const areaVal = areaSel ? areaSel.value : 'ALL';
  const areaText = areaSel && areaVal !== 'ALL' ? areaSel.selectedOptions[0].text : 'Todas las áreas';
  const statusPill = getStatusPillForKpis(k);

  // Agrupación semana a semana dentro del período seleccionado
  const weekMap = new Map();
  period.forEach((o) => {
    const w = o.semanaPlanificada || 'SIN-SEM';
    if (!weekMap.has(w)) {
      weekMap.set(w, {
        pmsTotal: 0, pmsExec: 0, notified: 0, adjOk: 0, ctec: 0, emerg: 0, reprog: 0
      });
    }
    const row = weekMap.get(w);
    const isExec = o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC';
    if (o.tipoOrden === 'PMS_PROGRAMADO') {
      row.pmsTotal += 1;
      if (isExec) row.pmsExec += 1;
    }
    if (isExec) {
      row.notified += 1;
      if (o.tieneAdjunto) row.adjOk += 1;
    }
    if (o.estadoSAP === 'CTEC') row.ctec += 1;
    if (o.tipoOrden === 'EMERGENTE') row.emerg += 1;
    if (reprogVigente(o)) row.reprog += 1;
  });

  const sortedWeeks = Array.from(weekMap.keys())
    .sort((a, b) => weekSortValue(a) - weekSortValue(b) || a.localeCompare(b));

  const weeklyHighlight = {};
  const weeklyRows = sortedWeeks.map((w, idx) => {
    const d = weekMap.get(w);
    const adh = d.pmsTotal > 0 ? Math.round((d.pmsExec / d.pmsTotal) * 1000) / 10 : 0;
    const adjPct = d.notified > 0 ? Math.round((d.adjOk / d.notified) * 1000) / 10 : 0;
    if (d.pmsTotal > 0) {
      if (adh < metaKpi - 10) weeklyHighlight[idx] = 'critical';
      else if (adh < metaKpi) weeklyHighlight[idx] = 'warning';
      else weeklyHighlight[idx] = 'normal';
    }
    return [
      w,
      String(d.pmsTotal),
      String(d.pmsExec),
      d.pmsTotal > 0 ? `${pctCL(adh)}` : '—',
      d.notified > 0 ? `${d.adjOk}/${d.notified} (${pctCL(adjPct, 0)})` : '—',
      String(d.ctec),
      String(d.emerg),
      String(d.reprog)
    ];
  });

  // Fila total consolidada
  weeklyRows.push([
    'TOTAL PERÍODO',
    String(k.pmsTotal),
    String(k.pmsExec),
    k.pmsTotal > 0 ? `${pctCL(k.adherenciaPct)}` : '—',
    k.notifiedTotal > 0 ? `${k.withAttachment}/${k.notifiedTotal} (${pctCL(k.adjuntosPct, 0)})` : '—',
    String(k.ctecTotal),
    String(k.emergentesTotal),
    String(k.reprogTotal)
  ]);
  weeklyHighlight[weeklyRows.length - 1] = 'info';

  // Renderizado en modo claro de los 3 gráficos del dashboard (fondo blanco siempre)
  const pdfChartOpts = { textColor: '#0F172A', gridColor: '#E2E8F0', scale: 1, dpr: 1, animation: false, dark: false };
  const adhSource = activePeriodMode === 'week'
    ? ordersList.filter((o) => areaVal === 'ALL' || o.area === areaVal)
    : period;
  const adhRes = buildAdherenceChartConfig(adhSource, {
    ...pdfChartOpts,
    limit: activePeriodMode === 'week' ? 10 : 0
  });
  const paretoRes = buildParetoChartConfig(period, pdfChartOpts);
  const consSource = consolidadoGroupBy === 'area'
    ? period
    : (areaVal === 'ALL' ? ordersList : ordersList.filter((o) => o.area === areaVal));
  const consRes = buildConsolidadoChartConfig(consSource, {
    ...pdfChartOpts,
    groupBy: consolidadoGroupBy
  });

  const [imgAdh, imgPareto, imgCons] = await Promise.all([
    renderChartConfigToPdfImage(adhRes.config, 660, 360),
    renderChartConfigToPdfImage(paretoRes.config, 660, 360),
    renderChartConfigToPdfImage(consRes.config, 1200, 380)
  ]);

  // Contenido del informe consolidado: KPIs (6 tarjetas), gráficos del dashboard,
  // comparativa semana a semana y detalle por OM tal cual se ven en pantalla.
  const sections = [];

  const galleryItems = [];
  if (imgAdh) {
    galleryItems.push({
      dataUrl: imgAdh.dataUrl,
      caption: `Tendencia semanal · % adherencia vs. meta (${adhRes.weekCount} semana${adhRes.weekCount === 1 ? '' : 's'})`,
      tone: k.adherenciaPct >= metaKpi ? 'normal' : (k.adherenciaPct >= metaKpi - 10 ? 'warning' : 'critical')
    });
  }
  if (imgPareto) {
    galleryItems.push({
      dataUrl: imgPareto.dataUrl,
      caption: `Pareto de causas de desviación / reprogramación (${paretoRes.caseCount} caso${paretoRes.caseCount === 1 ? '' : 's'})`,
      tone: paretoRes.caseCount > 0 ? 'critical' : 'normal'
    });
  }
  if (galleryItems.length) {
    sections.push({
      heading: 'Tendencia semanal y Pareto de desviaciones',
      gallery: {
        columns: 2,
        ratio: 0.545,
        items: galleryItems
      }
    });
  }

  if (imgCons) {
    sections.push({
      heading: 'Consolidado de ejecución · realizado programa (OM 3*) + emergentes (OM 2*) vs. programado',
      image: {
        ...imgCons,
        caption: `${consRes.totExec} / ${consRes.totProg} OM (${consRes.pctBadgeCL}) · Agrupado ${consolidadoGroupBy === 'area' ? 'por área' : 'por semana'}`
      }
    });
  }

  sections.push({
    heading: `Comparativa Semana a Semana (${sortedWeeks.length} semana${sortedWeeks.length === 1 ? '' : 's'})`,
    note: 'Evolución semanal de adherencia PMS, cumplimiento de adjuntos técnicos, cierres CTEC, emergentes y reprogramaciones.',
    table: {
      headers: ['Semana', 'PMS Prog.', 'PMS Ejec.', '% Adher.', 'Adjuntos OK', 'CTEC', 'Emerg.', 'Reprog.'],
      widths: [1.35, 0.9, 0.9, 0.95, 1.5, 0.75, 0.8, 0.85],
      rows: weeklyRows,
      highlight: weeklyHighlight
    }
  });

  const enPantalla = getFilteredOrders();
  sections.push({
    heading: `Órdenes del período (${enPantalla.length} en vista)`,
    note: 'Mismas órdenes, columnas y orden que la tabla de Control SAP en pantalla.',
    table: tablaDetalleComoPantalla(enPantalla)
  });

  const prefix = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.sap) || 'SAP-';
  const emergPend = Math.max(0, k.emergentesTotal - k.emergentesExec);
  const subReprogPdf = k.reprogTotal > 0
    ? `${k.reprogTotal} marcadas REPROG`
    : 'Sin órdenes reprogramadas';

  try {
    await generateCorporatePdf({
      title: `Informe consolidado de gestión SAP · al ${pdfStamp.stamp}`,
      subtitle: subtituloPdf(pInfo.label),
      reference: `${prefix}CON-${pdfStamp.ref}`,
      status: statusPill,
      meta: [
        { label: 'Período consolidado', value: pInfo.label },
        { label: 'Área planta', value: areaText },
        { label: 'Meta KPI adherencia', value: `${metaKpi}%` }
      ],
      kpis: [
        {
          label: '% Adherencia programa',
          value: k.pmsTotal > 0 ? `${pctCL(k.adherenciaPct)}` : '—',
          sub: `${k.pmsExec} / ${k.pmsTotal} PMS ejecutados · Meta ${metaKpi}%`,
          tone: k.adherenciaPct >= metaKpi ? 'normal' : (k.adherenciaPct >= metaKpi - 10 ? 'warning' : 'critical')
        },
        {
          label: 'Consolidado vs prog.',
          value: k.consolidadoPct !== null ? `${pctCL(k.consolidadoPct)}` : `${k.consolidadoExec} OM`,
          sub: `${k.pmsExec} Prog. + ${k.emergentesExec} Emerg. vs ${k.pmsTotal} prog. (${pctCL(k.quiebrePct, 0)} quiebre)`,
          tone: k.consolidadoPct !== null && k.consolidadoPct >= metaKpi ? 'normal' : 'info'
        },
        {
          label: 'Adjuntos técnicos',
          value: k.notifiedTotal > 0 ? `${pctCL(k.adjuntosPct)}` : '—',
          sub: `${k.withAttachment} con informe · ${k.withoutAttachment} sin adjunto`,
          tone: k.withoutAttachment === 0 ? 'normal' : 'info'
        },
        {
          label: 'Cerrados (CTEC)',
          value: String(k.ctecTotal),
          sub: `${k.notiPendingCtec} NOTI pendientes de cierre CTEC`,
          tone: k.notiPendingCtec > 0 ? 'info' : 'normal'
        },
        {
          label: 'Órdenes emergentes',
          value: String(k.emergentesTotal),
          sub: `${k.emergentesExec} atendidas · ${emergPend} pendientes`,
          tone: emergPend > 0 ? 'warning' : 'info'
        },
        {
          label: 'Órdenes restantes',
          value: String(k.pendingUnmarked),
          sub: k.pendingUnmarked > 0 ? `${k.pendingUnmarked} de ${k.pmsTotal} PMS por ejecutar` : 'Programa PMS al día',
          tone: k.pendingUnmarked > 0 ? 'info' : 'normal'
        },
        {
          label: 'Bandeja REPROG',
          value: String(k.reprogTotal),
          sub: subReprogPdf,
          tone: k.reprogTotal > 0 ? 'critical' : 'normal'
        }
      ],
      sections,
      fileName: nombreArchivoPdf('SAP-Consolidado', pInfo.fileTag)
    });
  } catch (err) {
    console.error('Error generando PDF resumen ejecutivo SAP:', err);
    toast('No se pudo generar el PDF resumen ejecutivo SAP.', 'error');
  }
}

function exportFilteredCsv() {
  const filtered = getFilteredOrders();
  if (!filtered.length) {
    toast('No hay órdenes visibles para exportar a CSV.', 'warning');
    return;
  }

  const headers = [
    'numeroOrden', 'numeroAviso', 'semanaPlanificada', 'fechaProgramada', 'area', 'tagEquipo',
    'descripcionTrabajo', 'tipoOrden', 'claseOrden', 'planMantenimiento', 'prioridad',
    'estadoSAP', 'tieneAdjunto', 'motivoDesviacion', 'reprogramado'
  ];
  const cell = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const lines = [
    headers.join(';'),
    ...filtered.map((o) => [
      o.numeroOrden, o.numeroAviso, o.semanaPlanificada, getOrderDateYMD(o), o.area, o.tagEquipo,
      o.descripcionTrabajo, o.tipoOrden, o.claseOrden, o.planMantenimiento, o.prioridad,
      o.estadoSAP, o.tieneAdjunto ? 'SI' : 'NO', o.motivoDesviacion, o.reprogramado ? 'SI' : 'NO'
    ].map(cell).join(';'))
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Control_SAP_${formatDateLocal(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// CONTROLES, EVENTOS Y ARRANQUE
// ============================================================================

// Aviso «Filtrado por MHxxxx · todas las semanas» y menú «Ir a…» sobre los filtros de la tabla.
function pintarFiltroEquipoSap() {
  const buscador = document.getElementById('searchInput');
  const host = buscador ? (buscador.closest('.grid') || buscador.parentElement) : null;
  const aviso = montarFiltroMh(host, filtroMh, quitarFiltroEquipoSap, { id: 'sapFiltroMh', donde: 'antes', detalle: 'todas las semanas', clase: 'no-print mb-3 flex flex-wrap items-start gap-2' });
  montarIrA(aviso, filtroMh, { id: 'sapIrA', donde: 'dentro', actual: 'sap', excluir: [], clase: 'no-print' });
  if (filtroOm && !omResaltadaVista) {
    const fila = document.querySelector(`#sapTableBody tr[data-om="${CSS.escape(filtroOm)}"]`);
    if (fila) { omResaltadaVista = true; try { fila.scrollIntoView({ block: 'center' }); } catch { /* sin scroll */ } }
  }
}

function quitarFiltroEquipoSap() {
  filtroMh = '';
  filtroOm = '';
  renderTable();
}

function clearFilters() {
  activeQuickPill = null;
  if (filtroMh) { filtroMh = ''; filtroOm = ''; limpiarMhDeLaUrl(); }
  ['searchInput'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
  ['tipoFilter', 'estadoFilter', 'adjuntoFilter'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = 'ALL'; });
  renderTable();
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
  if (id === 'orderModal' && window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion(null);
  }
}

function toggleQuickPill(code) {
  activeQuickPill = activeQuickPill === code ? null : code;
  renderTable();
}

function bindEvents() {
  const fileInput = document.getElementById('sapFileInput');
  fileInput?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) handleExcelFile(file);
  });

  // Zona Drag & Drop
  const dropzone = document.getElementById('sapDropzone');
  if (dropzone) {
    dropzone.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      fileInput?.click();
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('is-dragover');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleExcelFile(file);
    });
  }

  document.getElementById('btnConsolidadoPorSemana')?.addEventListener('click', () => {
    consolidadoGroupBy = 'semana';
    document.getElementById('btnConsolidadoPorSemana')?.classList.add('mp-btn--primary');
    document.getElementById('btnConsolidadoPorArea')?.classList.remove('mp-btn--primary');
    renderCharts();
  });
  document.getElementById('btnConsolidadoPorArea')?.addEventListener('click', () => {
    consolidadoGroupBy = 'area';
    document.getElementById('btnConsolidadoPorArea')?.classList.add('mp-btn--primary');
    document.getElementById('btnConsolidadoPorSemana')?.classList.remove('mp-btn--primary');
    renderCharts();
  });

  document.getElementById('tabBtnSapOrdenes')?.addEventListener('click', () => switchSapMainTab('ordenes'));
  document.getElementById('tabBtnCruceCiclosSap')?.addEventListener('click', () => switchSapMainTab('cruce'));
  document.getElementById('cruceSearchInput')?.addEventListener('input', debounce(() => renderCruceCiclosSap(), 160));
  document.getElementById('cruceEstadoFilter')?.addEventListener('change', () => renderCruceCiclosSap());
  document.getElementById('cruceAreaFilter')?.addEventListener('change', () => renderCruceCiclosSap());
  document.getElementById('btnExportCruceExcel')?.addEventListener('click', () => exportCruceCiclosSapExcel());

  document.getElementById('btnDownloadSampleXlsx')?.addEventListener('click', (e) => {
    e.stopPropagation();
    downloadSampleSapExcel();
  });
  document.getElementById('btnResetMapping')?.addEventListener('click', (e) => {
    e.stopPropagation();
    clearSavedMapping();
  });
  document.getElementById('btnToggleRulesPanel')?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('classificationRulesPanel')?.classList.toggle('hidden');
  });
  document.getElementById('btnSaveRules')?.addEventListener('click', () => {
    saveClassificationRules({
      pmsClasses: document.getElementById('rulePmsClasses')?.value || '',
      emergClasses: document.getElementById('ruleEmergClasses')?.value || '',
      emergPriorities: document.getElementById('ruleEmergPriorities')?.value || '',
      emergKeywords: document.getElementById('ruleEmergKeywords')?.value || '',
      sameWeekBreak: Boolean(document.getElementById('ruleSameWeekBreak')?.checked)
    });
    toast('Reglas de clasificación SAP guardadas en este navegador.', 'success');
  });
  document.getElementById('btnResetRules')?.addEventListener('click', () => {
    saveClassificationRules({ ...DEFAULT_CLASSIFICATION_RULES });
    toast('Reglas de clasificación SAP restablecidas a valores por defecto.', 'info');
  });

  document.getElementById('btnConfirmImport')?.addEventListener('click', async () => {
    if (!activeExcelImport) return;
    const { dataRows, headers, mapping, fileName } = activeExcelImport;
    const { rows, skipped } = buildUpsertRowsFromExcel(dataRows, headers, mapping);
    if (!rows.length) {
      toast('No hay órdenes válidas para importar con el mapeo actual.', 'warning');
      return;
    }
    const remember = document.getElementById('rememberMappingCheck')?.checked;
    if (remember) saveMappingToStorage(mapping);
    closeModal('mappingModal');
    await commitExcelUpsert(rows, fileName, skipped, false);
    activeExcelImport = null;
  });

  // Selector triple de período (Semana / Mes / Rango de Fechas)
  document.querySelectorAll('.period-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setPeriodMode(btn.dataset.periodMode));
  });

  // Controles de contexto (Semana, Mes, Rango, Área, Meta KPI)
  ['weekFilter', 'monthFilter', 'dateFromFilter', 'dateToFilter', 'areaFilter'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => {
      updateKpiCards();
      renderCharts();
      renderTable();
    });
  });
  document.getElementById('metaKpiInput')?.addEventListener('change', (e) => {
    saveMetaKpi(e.target.value);
    e.target.value = String(metaKpi);
    updateKpiCards();
    renderCharts();
  });

  // Cierre semanal / pasar pendientes a reprogramación
  document.getElementById('btnCerrarSemana')?.addEventListener('click', openCloseWeekModal);
  document.getElementById('btnApplyDefaultReason')?.addEventListener('click', () => {
    const val = document.getElementById('closeWeekDefaultReason')?.value || DEVIATION_REASONS[0];
    document.querySelectorAll('#closeWeekTableBody .close-week-reason').forEach((sel) => { sel.value = val; });
  });
  document.getElementById('closeWeekSelectAll')?.addEventListener('change', (e) => {
    const checked = Boolean(e.target.checked);
    document.querySelectorAll('#closeWeekTableBody .close-week-check').forEach((c) => { c.checked = checked; });
    updateCloseWeekCounter();
  });
  document.getElementById('closeWeekTableBody')?.addEventListener('change', (e) => {
    if (e.target.classList.contains('close-week-check')) updateCloseWeekCounter();
  });
  document.getElementById('btnConfirmCloseWeek')?.addEventListener('click', confirmCloseWeek);

  // Botones header
function getOrderClosureDateYMD(o) {
  if (!o) return '';
  if (o.fechaCierre && /^\d{4}-\d{2}-\d{2}$/.test(String(o.fechaCierre))) {
    return String(o.fechaCierre);
  }
  if (o.updatedAt) {
    const dt = new Date(o.updatedAt);
    if (!Number.isNaN(dt.getTime())) return formatDateLocal(dt);
  }
  return getOrderDateYMD(o);
}

// Compromiso de regularización para los pendientes: opcional y editable en la
// ventana de WhatsApp (antes iba siempre fijo: "mañana se subirá… sin falta").
const WA_COMPROMISO_KEY = 'moncon_sap_wa_compromiso_v1';
const WA_COMPROMISO_DEFECTO = 'Lo pendiente se regulariza en la próxima jornada.';
function compromisoWhatsapp() {
  const chk = document.getElementById('waCompromisoChk');
  const txt = document.getElementById('waCompromisoTxt');
  if (!chk || !chk.checked) return '';
  return (txt && txt.value.trim()) || WA_COMPROMISO_DEFECTO;
}

// Seguimientos realizados el día (bitácora): controles de la memoria de los
// hallazgos + controles y cambios del módulo Seguimientos, sin repetir el mismo
// hallazgo (el eco de Hallazgos en el módulo no sale dos veces).
function seguimientosDelDiaBitacora(ymd) {
  const deHallazgos = seguimientosHallazgosDelDia(hallazgosRawList || [], ymd);
  if (!seguimientosModuloList) return deHallazgos;
  const creados = hallazgosCreadosElDia(hallazgosRawList || [], ymd).map((h) => h.id).filter(Boolean);
  return unirSeguimientosBitacora(deHallazgos, seguimientosModuloDelDia(seguimientosModuloList, ymd), creados);
}

function buildWhatsappDailyMessage(dateYmd) {
  const ymd = dateYmd || formatDateLocal(new Date());
  const pms = currentPmsCode(new Date(ymd + 'T00:00:00'));
  const period = getPeriodOrders();
  const k = computeKpis(period);

  // Órdenes de la jornada: programadas hoy O cerradas/notificadas hoy (aunque fueran programadas antes)
  const dayOrders = ordersList
    .filter((o) => {
      if (getOrderDateYMD(o) === ymd) return true;
      if (o.estadoSAP === 'CTEC' && getOrderClosureDateYMD(o) === ymd) return true;
      if (o.estadoSAP === 'NOTI') {
        const fNoti = (o.fechaNotificacion && /^\d{4}-\d{2}-\d{2}$/.test(String(o.fechaNotificacion)))
          ? String(o.fechaNotificacion)
          : (o.updatedAt ? formatDateLocal(new Date(o.updatedAt)) : '');
        if (fNoti === ymd) return true;
      }
      return false;
    })
    .sort((a, b) => (a.area || '').localeCompare(b.area || '', 'es') || (a.tagEquipo || '').localeCompare(b.tagEquipo || ''));

  // Grupo 1: Cumplen con notificación (NOTI/CTEC) y anexo adjunto OK
  const completas = dayOrders.filter((o) => (o.estadoSAP === 'CTEC' || o.estadoSAP === 'NOTI') && o.tieneAdjunto);

  // Grupo 2: Pendientes de notificación y/o carga de anexo
  const pendientes = dayOrders.filter((o) => !((o.estadoSAP === 'CTEC' || o.estadoSAP === 'NOTI') && o.tieneAdjunto));

  const getHallazgoDates = (h) => {
    if (!h || typeof h !== 'object') return [];
    const dates = new Set();
    [h.fechaDeteccion, h.fecha, h.creadoEn, h.createdAt, h.updatedAt, h.timestamp].forEach((v) => {
      const d = ymdDe(v);
      if (d) dates.add(d);
    });
    const segs = Array.isArray(h.seguimientos) ? h.seguimientos : Object.values(h.seguimientos || {});
    segs.forEach((s) => {
      if (!s || typeof s !== 'object') return;
      const d = ymdDe(s.fecha || s.createdAt || s.creadoEn);
      if (d) dates.add(d);
    });
    return Array.from(dates);
  };

  const hallScope = document.getElementById('waHallazgosScope')?.value || 'DAY';
  const porAreaEquipo = (a, b) => String(a.area || '').localeCompare(String(b.area || ''), 'es') || String(a.equipo || '').localeCompare(String(b.equipo || ''));

  // Hallazgos: del día = creados ese día (los que solo tuvieron un control ese
  // día salen en «Seguimientos realizados», sin repetirse).
  let dayHallazgos;
  if (hallScope === 'DAY') {
    dayHallazgos = hallazgosCreadosElDia(hallazgosRawList || [], ymd);
  } else {
    dayHallazgos = (hallazgosRawList || []).filter((h) => {
      if (!h || typeof h !== 'object') return false;
      const st = String(h.estado || h.condicion || 'ACTIVO').toUpperCase();
      if (hallScope === 'ACTIVE') return st !== 'RESUELTO' && st !== 'CERRADO' && st !== 'DESCARTADO';
      return getHallazgoDates(h).some((d) => currentPmsCode(new Date(`${d}T00:00:00`)) === pms);
    });
  }
  dayHallazgos = dayHallazgos.slice().sort(porAreaEquipo);

  // Bitácora: seguimientos realizados ese día (siempre el día del reporte).
  const daySeguimientos = seguimientosDelDiaBitacora(ymd);

  // Texto armado en js/reportes-wa.js: bitácora con todo el texto completo, un
  // bloque por equipo y un campo por línea; el compromiso es opcional.
  const text = textoControlSapWa({
    planta: (CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) || '',
    fecha: ymd,
    semana: pms,
    ordenes: dayOrders,
    hallazgos: dayHallazgos,
    alcanceHallazgos: hallScope,
    seguimientos: daySeguimientos,
    resumenSemanaSeg: seguimientosModuloList ? resumenSemanaModulo(seguimientosModuloList, pms, ordersList) : null,
    kpis: k,
    compromiso: compromisoWhatsapp()
  });

  return {
    text,
    count: completas.length,
    pendientesCount: pendientes.length,
    hallazgosCount: dayHallazgos.length,
    seguimientosCount: daySeguimientos.length,
    totalDay: dayOrders.length
  };
}

function updateWhatsappPreview() {
  const input = document.getElementById('waDateInput');
  const ymd = (input && input.value) || formatDateLocal(new Date());
  const { text, count, pendientesCount, hallazgosCount, seguimientosCount, totalDay } = buildWhatsappDailyMessage(ymd);
  const ta = document.getElementById('waPreviewText');
  if (ta) ta.value = text;
  const badge = document.getElementById('waCountBadge');
  if (badge) {
    badge.textContent = `${totalDay} OM del día (${count} OK · ${pendientesCount} pend.) · ${hallazgosCount} ${hallazgosCount === 1 ? 'hallazgo' : 'hallazgos'} · ${seguimientosCount} ${seguimientosCount === 1 ? 'seguimiento' : 'seguimientos'}`;
  }
}

async function openWhatsappModal() {
  const input = document.getElementById('waDateInput');
  if (input && !input.value) input.value = formatDateLocal(new Date());
  await asegurarHallazgosVentana();
  if (!hallazgosRawList.length) {
    try {
      const refH = ref(db, HALLAZGOS_PATH);
      const baseMs = Date.parse(`${input && input.value ? input.value : formatDateLocal(new Date())}T12:00:00Z`) || Date.now();
      const desdeYmd = formatDateLocal(new Date(baseMs - 35 * 86400000));
      const [sActivos, sRecientes] = await Promise.all([
        get(query(refH, orderByChild('estado'), equalTo('ACTIVO'))),
        get(query(refH, orderByChild('fechaDeteccion'), startAt(desdeYmd)))
      ]);
      const mapa = Object.assign({}, sRecientes.val() || {}, sActivos.val() || {});
      hallazgosRawList = Object.values(mapa);
    } catch (err) {
      console.warn('No se pudo precargar hallazgos para WhatsApp:', err);
    }
  }
  if (!seguimientosModuloList) {
    try {
      seguimientosModuloList = listaSeguimientos((await get(ref(db, RUTA_SEGUIMIENTOS))).val() || {});
    } catch (err) {
      console.warn('No se pudo leer el módulo Seguimientos para la bitácora:', err);
    }
  }
  updateWhatsappPreview();
  document.getElementById('whatsappModal')?.classList.remove('hidden');
}

  document.getElementById('btnNuevaOrden')?.addEventListener('click', () => openOrderModal(null));
  document.getElementById('btnWhatsappReport')?.addEventListener('click', openWhatsappModal);
  document.getElementById('waDateInput')?.addEventListener('change', updateWhatsappPreview);
  document.getElementById('waHallazgosScope')?.addEventListener('change', updateWhatsappPreview);
  // Compromiso opcional para los pendientes: casilla + texto editable, recordados en este equipo.
  (() => {
    const chk = document.getElementById('waCompromisoChk');
    const txt = document.getElementById('waCompromisoTxt');
    if (!chk || !txt) return;
    let guardado = {};
    try { guardado = JSON.parse(localStorage.getItem(WA_COMPROMISO_KEY) || '{}') || {}; } catch (_) {}
    chk.checked = !!guardado.activo;
    txt.value = guardado.texto || WA_COMPROMISO_DEFECTO;
    txt.classList.toggle('hidden', !chk.checked);
    const guardar = () => {
      txt.classList.toggle('hidden', !chk.checked);
      try { localStorage.setItem(WA_COMPROMISO_KEY, JSON.stringify({ activo: chk.checked, texto: txt.value.trim() })); } catch (_) {}
      updateWhatsappPreview();
    };
    chk.addEventListener('change', guardar);
    txt.addEventListener('input', guardar);
  })();
  document.getElementById('btnCopyWhatsapp')?.addEventListener('click', async () => {
    const ta = document.getElementById('waPreviewText');
    const txt = (ta && ta.value) || '';
    if (!txt) return;
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(txt);
        copied = true;
      }
    } catch (_) {}
    if (!copied && ta) {
      try {
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, txt.length);
        copied = document.execCommand('copy');
      } catch (_) {}
    }
    if (copied) {
      const btn = document.getElementById('btnCopyWhatsapp');
      if (btn) {
        const prevHtml = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-check"></i><span>¡Copiado!</span>';
        setTimeout(() => { btn.innerHTML = prevHtml; }, 2000);
      }
      toast('Reporte WhatsApp copiado al portapapeles.', 'success');
    } else {
      toast('No se pudo copiar automáticamente; selecciona el texto y presiona Ctrl+C.', 'warning');
    }
  });
  document.getElementById('btnOpenWhatsappWeb')?.addEventListener('click', async () => {
    const txt = document.getElementById('waPreviewText')?.value || '';
    if (!txt) return;
    // El texto sale completo: en el teléfono, compartir del sistema (sin límite);
    // en el computador, wa.me solo si el enlace cabe (WA_URL_MAX); si no, se copia
    // todo al portapapeles y se abre WhatsApp vacío para pegarlo.
    const plan = planEnvioWa(txt, { puedeCompartir: !!navigator.share, movil: /Android|iPhone|iPad/i.test(navigator.userAgent || '') });
    if (plan.modo === 'compartir') {
      navigator.share({ text: txt }).catch(() => {});
      return;
    }
    if (plan.modo === 'copiar') {
      let copiado = false;
      try { await navigator.clipboard.writeText(txt); copiado = true; } catch { /* sin portapapeles */ }
      toast(copiado
        ? 'Bitácora larga: se copió completa. Pégala en el chat de WhatsApp que se abre (el enlace directo la cortaría).'
        : 'Bitácora larga: usa «Copiar texto» y pégala en WhatsApp (el enlace directo la cortaría).', copiado ? 'success' : 'warning');
    }
    window.open(plan.url, '_blank', 'noopener');
  });
  document.getElementById('btnExportPdfConsolidado')?.addEventListener('click', exportExecutiveSapPdf);
  document.getElementById('btnExportCsv')?.addEventListener('click', exportFilteredCsv);

  // Filtros píldora y barra secundaria
  document.getElementById('pillRestantesBtn')?.addEventListener('click', () => toggleQuickPill('RESTANTES'));
  document.getElementById('pillReprogBtn')?.addEventListener('click', () => toggleQuickPill('REPROG'));
  document.getElementById('pillSinAdjuntoBtn')?.addEventListener('click', () => toggleQuickPill('SIN_ADJUNTO'));
  document.getElementById('pillFaltaCtecBtn')?.addEventListener('click', () => toggleQuickPill('FALTA_CTEC'));
  document.getElementById('pillEmergentesBtn')?.addEventListener('click', () => toggleQuickPill('EMERGENTE'));
  document.getElementById('pillCicloPendSapBtn')?.addEventListener('click', () => toggleQuickPill('CICLO_PEND_SAP'));
  document.getElementById('clearFiltersBtn')?.addEventListener('click', clearFilters);

  // KPIs clicables
  const bindKpi = (id, pill) => {
    const el = document.getElementById(id);
    if (!el) return;
    const fn = () => { activeQuickPill = pill; renderTable(); };
    el.addEventListener('click', fn);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
  };
  bindKpi('kpiCardAdjuntos', 'SIN_ADJUNTO');
  bindKpi('kpiCardCtec', 'FALTA_CTEC');
  bindKpi('kpiCardEmergentes', 'EMERGENTE');
  bindKpi('kpiCardRestantes', 'RESTANTES');
  bindKpi('kpiCardReprog', 'REPROG');

  ['searchInput', 'tipoFilter', 'estadoFilter', 'adjuntoFilter'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(id === 'searchInput' ? 'input' : 'change', renderTable);
  });

  // Delegación de acciones rápidas en tabla
  const tbody = document.getElementById('sapTableBody');
  tbody?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const { action, key } = btn.dataset;
    const order = ordersList.find((o) => o.key === key);
    if (!order) return;

    if (action === 'toggle-tipo') {
      const nextTipo = order.tipoOrden === 'EMERGENTE' ? 'PMS_PROGRAMADO' : 'EMERGENTE';
      patchOrderField(
        key,
        { tipoOrden: nextTipo, tipoManual: true, clasificacionAuto: 'Reclasificado manual' },
        'reclasificar_tipo',
        `Tipo cambiado a ${nextTipo}`
      );
    } else if (action === 'toggle-adjunto') {
      const next = !order.tieneAdjunto;
      patchOrderField(key, { tieneAdjunto: next }, 'adjunto', `Adjunto KPI: ${next ? 'OK' : 'Falta'}`);
    } else if (action === 'toggle-reprog') {
      const next = !order.reprogramado;
      patchOrderField(key, { reprogramado: next }, 'reprogramacion', `Reprogramado: ${next ? 'SI' : 'NO'}`);
    } else if (action === 'registrar-puntos') {
      // Emergente: qué puntos se midieron y si necesitan seguimiento (historial, no cierra el ciclo)
      import('./emergente-registro.js?v=2027-01-01v3')
        .then((m) => m.abrirRegistroEmergente({
          mh: order.tagEquipo,
          om: order.numeroOrden,
          fecha: getOrderDateYMD(order) || undefined,
          area: order.area || '',
          activosMap: activosCriticosRaw
        }))
        .catch((err) => toast('No se pudo abrir el registro de emergente: ' + err.message, 'error'));
    } else if (action === 'edit') {
      openOrderModal(key);
    } else if (action === 'delete') {
      deleteOrder(key);
    }
  });

  tbody?.addEventListener('change', (event) => {
    const sel = event.target.closest('select[data-inline-action]');
    if (!sel) return;
    const { inlineAction, key } = sel.dataset;
    if (inlineAction === 'estado') {
      if (sel.value === 'REPROG') {
        patchOrderField(key, { estadoSAP: 'PENDIENTE', reprogramado: true }, 'estado_sap', 'Estado cambiado a REPROG');
      } else {
        const estadoSAP = normalizeEstadoSAP(sel.value);
        // Pasar a PENDIENTE a mano la saca de reprogramación; NOTI/CTEC la limpia en patchOrderField.
        const patch = estadoSAP === 'PENDIENTE' ? { estadoSAP, reprogramado: false } : { estadoSAP };
        patchOrderField(key, patch, 'estado_sap', `Estado SAP cambiado a ${estadoSAP}`);
      }
    } else if (inlineAction === 'motivo') {
      const motivoDesviacion = sel.value.trim();
      patchOrderField(key, { motivoDesviacion }, 'motivo_desviacion', motivoDesviacion || 'Sin motivo');
    }
  });

  // Formulario modal orden
  document.getElementById('orderForm')?.addEventListener('submit', handleOrderFormSubmit);
  document.getElementById('fTagEquipo')?.addEventListener('change', (e) => {
    const tag = extractTag(e.target.value);
    const mappedArea = AREA_BY_EQUIPMENT[tag];
    if (mappedArea) {
      ensureAreaOption(mappedArea);
      const areaSel = document.getElementById('fArea');
      if (areaSel && !areaSel.value) areaSel.value = mappedArea;
    }
  });

  // Cerrar modales
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  ['orderModal', 'mappingModal', 'closeWeekModal', 'whatsappModal'].forEach((id) => {
    const modal = document.getElementById(id);
    modal?.addEventListener('click', (e) => { if (e.target === modal) closeModal(id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal('orderModal');
      closeModal('mappingModal');
      closeModal('closeWeekModal');
      closeModal('whatsappModal');
    }
  });

  // Re-renderizar gráficos si el usuario alterna Modo Terreno / Modo Sala
  document.addEventListener('moncon-theme-change', () => {
    renderCharts();
  });
}

// Arranque seguro esperando moncon-auth-ready
populateStaticSelectors();
bindEvents();

if (window.MonconAuth && window.MonconAuth.user) {
  subscribeToFirebase();
} else {
  document.addEventListener('moncon-auth-ready', () => {
    subscribeToFirebase();
  }, { once: true });
}
