// ============================================================================
// CONTROL DE SENSORES DYNAMOX — MONCON Suite
// ----------------------------------------------------------------------------
// Flujo diario: exportar reporte Excel desde Dynamox (.xlsx / .xls / .csv) y
// cargarlo directo por drag & drop con SheetJS. Auto-detecta columnas (ES/EN),
// guarda el mapeo en localStorage para cargas automáticas futuras, aplica regla
// automática de Gateway (EN_LINEA / SIN_GATEWAY), hace Upsert en Firebase por
// idSensor preservando área/observaciones previas, y exporta Hoja de Ruta PDF.
// ============================================================================

import { db, ref, onValue, update, remove, get, query, orderByChild, equalTo, limitToLast } from './firebase-config.js';
import { ESTADO_HALLAZGO_ACTIVO, leerConCache, TTL_LECTURA, escuchar } from './rtdb-lectura.js?v=2026-12-30v2';
import { guardarInstantanea } from './cache-local.js?v=2026-12-22j';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2026-12-31v2';
import { fechaCL, fechaHoraCL, fechaRef, nombreArchivoPdf } from './formato-cl.js?v=2026-12-28c';
import { ensureXLSX, chartDisponible } from './vendor-loader.js?v=2026-12-30v1';
import { leerLibroExcel } from './libro-excel.js?v=2026-12-28c';
import { debounce } from './utils.js?v=2026-12-22f';
import { leerMhDeUrl, coincideMh } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarFiltroMh, montarIrA, limpiarMhDeLaUrl } from './enlaces-equipo.js?v=2027-01-01v2';

// ?mh=: la tabla de sensores llega filtrada por ese equipo (aviso «Filtrado por»,
// «Quitar filtro» y menú «Ir a…»); el TAG se compara con la misma normalización del MH.
let filtroMh = (() => { try { return leerMhDeUrl(location.search); } catch { return ''; } })();
import {
  parsearExcelEnWorker,
  verificarArchivoDuplicado,
  avisarFaseImport,
  prepararVistaPreviaIncremental,
  ejecutarImportacionIncremental,
  construirResumenEquipoPatch,
  textoResumenImportacion
} from './import-incremental.js?v=2026-12-30v2';
import { confirmarVistaPreviaIncremental } from './import-ui.js?v=2026-12-30v2';
import {
  formatDateLocal,
  isValidCalendarDate,
  parseFlexibleDate,
  calcDaysElapsed,
  classifySyncStatus,
  isEmptyGatewayValue,
  isOutOfServiceText,
  normalizeConexion,
  parseBattery,
  normalizeSensorRecord,
  resumirKpisDynamox,
  sanitizeSensorKey,
  parcheInventarioDynamox,
  extractTagAndName,
  construirFilasDynamoxDesdeExcel,
  construirLecturaDynamox,
  fechaHoraDescargaIso,
  esDeOtraPlanta,
  resolverUltimaActualizacionExcel
} from './dynamox-core.js?v=2027-01-01v1';

const COLLECTION_PATH = CONFIG_PLANTA.firebase.colecciones.sensoresDynamox;
const NODE_DYNAMOX_V2 = CONFIG_PLANTA.firebase.colecciones.dynamoxLecturasV2 || 'dynamox_lecturas_v2';
const NODE_DYNAMOX_HUELLAS_V2 = CONFIG_PLANTA.firebase.colecciones.dynamoxHuellasV2 || 'dynamox_huellas_v2';
const NODE_IMPORTACIONES = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.importaciones) || 'importaciones';
const HALLAZGOS_PATH = (CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';
const AREA_BY_EQUIPMENT = CONFIG_PLANTA.areaPorEquipo || {};
const PLANT_AREAS = Array.isArray(CONFIG_PLANTA.areas) ? CONFIG_PLANTA.areas : [];
const KEY_SANITIZE_RE = CONFIG_PLANTA.firebase.saneamientoId || /[.#$[\]/]/g;
const MAPPING_STORAGE_KEY = 'moncon_dynamox_excel_map_v1';

const CONEXION_META = {
  EN_LINEA: {
    label: 'En Línea',
    short: 'Con Gateway',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: 'fa-wifi'
  },
  SIN_GATEWAY: {
    label: 'Sin Gateway',
    short: 'Descarga manual',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    icon: 'fa-mobile-screen-button'
  },
  FUERA_DE_SERVICIO: {
    label: 'Fuera de Servicio',
    short: 'F/S',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
    icon: 'fa-power-off'
  }
};

// Definición de campos mapeables desde Excel Dynamox (español e inglés)
const MAPPING_FIELDS = [
  {
    key: 'idSensor',
    label: 'ID / Serie Sensor *',
    required: true,
    aliases: ['serial', 'serialnumber', 'serie', 'seriesensor', 'idsensor', 'dynalogger', 'dynaloggerserial', 'sensorserial', 'sensorid', 'codigosensor', 'mac', 'deviceid', 'sensor']
  },
  {
    key: 'tagEquipo',
    label: 'Asset / TAG equipo *',
    required: true,
    aliases: ['asset', 'assetname', 'assettag', 'tagequipo', 'tag', 'equipo', 'equipment', 'machine', 'machinetag', 'codigoequipo', 'activo', 'mh']
  },
  {
    key: 'puntoMedicion',
    label: 'Spot / punto medición',
    required: false,
    aliases: ['spot', 'spotname', 'point', 'pointname', 'puntomedicion', 'punto', 'posicion', 'component', 'componente', 'measuringpoint']
  },
  {
    key: 'gatewayAsociado',
    label: 'Gateway Asociado',
    required: false,
    aliases: ['gateway', 'gatewayname', 'gatewayid', 'lastgateway', 'ultimogateway', 'gatewayasociado', 'gw', 'antena']
  },
  {
    key: 'fechaUltimaDescarga',
    label: 'Last Sync / Últ. Descarga',
    required: false,
    aliases: ['lastsync', 'lastsynchronization', 'lastcollection', 'lastreading', 'lastcommunication', 'lastseen', 'ultimasincronizacion', 'ultimadescarga', 'ultimarecoleccion', 'fechaultimadescarga', 'fechadescarga', 'syncdate', 'sincronizacion']
  },
  {
    key: 'nivelBateria',
    label: 'Battery / batería (%)',
    required: false,
    aliases: ['battery', 'batterylevel', 'batterypercent', 'bateria', 'nivelbateria', 'bat', 'pila', 'carga', 'batterypercentage']
  },
  {
    key: 'nombreEquipo',
    label: 'Nombre / descripción equipo',
    required: false,
    aliases: ['assetdescription', 'equipmentname', 'machinename', 'nombreequipo', 'descripcionequipo', 'descripcion', 'description', 'nombre']
  },
  {
    key: 'area',
    label: 'Área planta (opcional)',
    required: false,
    aliases: ['area', 'areaplanta', 'plantarea', 'sector', 'hierarchy', 'jerarquia', 'location', 'ubicacion']
  },
  {
    key: 'subArea',
    label: 'Subárea (opcional)',
    required: false,
    aliases: ['subarea', 'subsector', 'system', 'sistema', 'line', 'linea']
  },
  {
    key: 'modeloSensor',
    label: 'Modelo sensor (opcional)',
    required: false,
    aliases: ['model', 'modelo', 'modelosensor', 'dynaloggermodel', 'sensortype', 'tiposensor', 'hardware', 'type']
  },
  {
    key: 'estadoConexion',
    label: 'Estado explícito (opcional)',
    required: false,
    aliases: ['estadoconexion', 'status', 'connectionstatus', 'connectivity', 'estado', 'conexion']
  },
  {
    key: 'observaciones',
    label: 'Observaciones (opcional)',
    required: false,
    aliases: ['observaciones', 'observacion', 'obs', 'notes', 'note', 'comments', 'comment', 'comentarios', 'notas']
  }
];

// Estado en memoria
let sensorsMap = {};
let sensorsList = [];
let gatewaysList = [];
let metaPack = null;
let historialImportacionesDynamox = [];
let importacionesConsultadas = false;
let activeFindingsByMh = {};
let chartAreaInst = null;
let chartBatInst = null;
let chartGwInst = null;
let quickLowBattery = false;
let quickSinGatewayMode = false;
let firebaseSubscribed = false;
let activeExcelImport = null; // { fileName, headers, dataRows, mapping }
let activePackImport = null; // { filesMeta, gateways, rows, stats, label }
const MH_TAG_RE = /^MH\d{3,6}[A-Z]?$/;

// ============================================================================
// UTILIDADES DE FECHA, TEXTO Y PERMISOS
// ============================================================================


function todayLocalISO() {
  return formatDateLocal(new Date());
}

function formatDateDisplay(isoStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoStr || ''))) return 'Sin fecha';
  const [y, m, d] = isoStr.split('-');
  return `${d}-${m}-${y.slice(-2)}`;
}









const sanitizeKey = sanitizeSensorKey;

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
    window.MonconAudit.log('dynamox', accion, entidad, detalle);
  }
}


// ============================================================================
// MAPEO GUARDADO EN LOCALSTORAGE + AUTO-DETECCIÓN SHEETJS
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
  try {
    localStorage.setItem(MAPPING_STORAGE_KEY, JSON.stringify(mapping));
  } catch (e) {}
  updateSavedMappingIndicator();
}

function clearSavedMapping() {
  try {
    localStorage.removeItem(MAPPING_STORAGE_KEY);
  } catch (e) {}
  updateSavedMappingIndicator();
  toast('Mapeo guardado eliminado. La próxima carga pedirá confirmar las columnas.', 'info');
}

function updateSavedMappingIndicator() {
  const saved = loadSavedMapping();
  const badge = document.getElementById('savedMappingBadge');
  const resetBtn = document.getElementById('btnResetMapping');
  const hasSaved = Boolean(saved && saved.idSensor);
  badge?.classList.toggle('hidden', !hasSaved);
  resetBtn?.classList.toggle('hidden', !hasSaved);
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

function seleccionarMejorHojaDynamox(workbook) {
  const names = (workbook && Array.isArray(workbook.SheetNames)) ? workbook.SheetNames : [];
  const allAliases = new Set([
    ...MAPPING_FIELDS.flatMap((f) => f.aliases),
    'spotid', 'gatewayid', 'batterylevel', 'lastcollectiondate', 'sensorized', 'sensormodel'
  ]);
  let bestName = '';
  let bestMatrix = [];
  let bestScore = -1;
  let fallbackName = '';
  let fallbackMatrix = [];

  for (const name of names) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const matrix = window.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
    const nonEmpty = matrix.filter((r) => Array.isArray(r) && r.some((c) => String(c == null ? '' : c).trim() !== ''));
    if (nonEmpty.length >= 2 && !fallbackName) {
      fallbackName = name;
      fallbackMatrix = matrix;
    }
    if (matrix.length < 2) continue;
    let sheetScore = 0;
    for (let i = 0; i < Math.min(matrix.length, 40); i++) {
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
    if (sheetScore > bestScore && nonEmpty.length >= 2) {
      bestScore = sheetScore;
      bestName = name;
      bestMatrix = matrix;
    }
  }
  if (bestScore > 0 && bestName) return { sheetName: bestName, matrix: bestMatrix };
  if (fallbackName) return { sheetName: fallbackName, matrix: fallbackMatrix };
  const first = names[0] || '';
  return { sheetName: first, matrix: first ? window.XLSX.utils.sheet_to_json(workbook.Sheets[first], { header: 1, raw: true, defval: '' }) : [] };
}

function autoDetectMapping(headers) {
  const mapping = {};
  const usedHeaders = new Set();

  MAPPING_FIELDS.forEach((field) => {
    // 1. Coincidencia exacta por alias normalizado
    let match = headers.find((h) => !usedHeaders.has(h) && field.aliases.includes(normalizeToken(h)));
    // 2. Coincidencia parcial segura
    if (!match) {
      match = headers.find((h) => {
        if (usedHeaders.has(h)) return false;
        const tok = normalizeToken(h);
        return field.aliases.some((al) => al.length >= 4 && (tok.includes(al) || al.includes(tok)));
      });
    }
    mapping[field.key] = match || '';
    if (match) usedHeaders.add(match);
  });

  return mapping;
}

function matchesSavedMapping(saved, headers) {
  if (!saved || !saved.idSensor) return false;
  const headerSet = new Set(headers);
  if (!headerSet.has(saved.idSensor)) return false;
  if (saved.tagEquipo && !headerSet.has(saved.tagEquipo)) return false;

  // Verificar que todas las columnas configuradas en el mapeo guardado existan en este Excel
  const configuredCols = Object.values(saved).filter(Boolean);
  return configuredCols.length >= 2 && configuredCols.every((col) => headerSet.has(col));
}

function buildUpsertRowsFromExcel(dataRows, headers, mapping) {
  // Lógica pura en dynamox-core.js (probada en tests/dynamox-llave-lecturas.test.mjs)
  const usuario = (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) || '';
  return construirFilasDynamoxDesdeExcel(dataRows, headers, mapping, { sensorsMap, usuario });
}

// ============================================================================
// IMPORTACIÓN PACK MULTI-CSV DYNAMOX (DETECCIÓN AUTOMÁTICA + CRUCE RELACIONAL)
// ============================================================================

const PACK_TYPE_META = {
  spot_sensorized: { label: 'Sensorización', icon: 'fa-microchip' },
  spot_battery: { label: 'Baterías', icon: 'fa-battery-half' },
  spot_gateways: { label: 'Enlace gateways', icon: 'fa-diagram-project' },
  spot_collection: { label: 'Colecta / jerarquía', icon: 'fa-clock-rotate-left' },
  gw_status: { label: 'Estado gateways', icon: 'fa-tower-broadcast' },
  gw_connectivity_dates: { label: 'Conectividad GW', icon: 'fa-signal' },
  gw_collection_dates: { label: 'Colecta GW', icon: 'fa-satellite-dish' }
};

function cleanHeaderToken(raw) {
  return String(raw == null ? '' : raw)
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
}

function detectDynamoxPackFileType(rawHeaders) {
  const cols = new Set(rawHeaders.map(cleanHeaderToken).filter(Boolean));
  if (cols.has('gatewayid') && cols.has('connectivity')) return 'gw_status';
  if (cols.has('gatewayid') && cols.has('last_days_connectivity')) return 'gw_connectivity_dates';
  if (cols.has('gatewayid') && cols.has('last_days_collection')) return 'gw_collection_dates';
  if (cols.has('spotid') && cols.has('sensorized')) return 'spot_sensorized';
  if (cols.has('spotid') && cols.has('batterylevel')) return 'spot_battery';
  if (cols.has('spotid') && (cols.has('lastcollectiondate') || cols.has('sensormodel') || cols.has('location'))) return 'spot_collection';
  if (cols.has('spotid') && (cols.has('gatewayid') || cols.has('gatewaydyid') || cols.has('gatewayname'))) return 'spot_gateways';
  return null;
}

function extractAreaFromLocation(locationStr) {
  const raw = String(locationStr || '').trim();
  if (!raw) return '';
  const norm = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const areaMatch = norm.match(/\bAREA\s*(\d{2})\b/);
  if (areaMatch) {
    const candidate = `AREA ${areaMatch[1]}`;
    const found = PLANT_AREAS.find((a) => a.codigo === candidate);
    return found ? found.codigo : candidate;
  }
  for (const a of PLANT_AREAS) {
    const aliases = [a.codigo, ...(Array.isArray(a.alias) ? a.alias : [])];
    if (aliases.some((al) => norm.includes(String(al).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()))) {
      return a.codigo;
    }
  }
  return '';
}

function parseTableObjectsFromMatrix(matrix) {
  if (!matrix || matrix.length < 2) return { headers: [], objects: [] };
  const rawHeaders = matrix[0].map((c) => String(c == null ? '' : c).replace(/^\uFEFF/, '').trim());
  const keys = rawHeaders.map(cleanHeaderToken);
  const objects = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || !row.some((v) => String(v == null ? '' : v).trim() !== '')) continue;
    const obj = {};
    keys.forEach((k, idx) => {
      if (k) obj[k] = row[idx] == null ? '' : String(row[idx]).trim();
    });
    objects.push(obj);
  }
  return { headers: rawHeaders, objects };
}

async function readFileAsMatrix(file) {
  await ensureXLSX();
  const buffer = await file.arrayBuffer();
  // En segundo plano (Web Worker): la página y la barra de Importar no se congelan.
  const workbook = await leerLibroExcel(buffer, {
    type: 'array',
    raw: true,
    cellStyles: false,
    cellFormula: false,
    cellHTML: false,
    cellNF: false
  });
  const { sheetName, matrix } = seleccionarMejorHojaDynamox(workbook);
  if (!sheetName) return [];
  return matrix;
}

function buildPackImportResult(parsedFiles) {
  const gatewaysById = new Map();
  const spotsById = new Map();
  const filesMeta = [];

  const ensureGw = (id) => {
    const gid = String(id || '').trim();
    if (!gid) return null;
    if (!gatewaysById.has(gid)) {
      gatewaysById.set(gid, {
        gatewayId: gid,
        gatewayDyid: '',
        gatewayName: '',
        connectivity: '',
        lastConnectivity: '',
        lastCollection: '',
        spotCount: 0
      });
    }
    return gatewaysById.get(gid);
  };

  const ensureSpot = (spotId) => {
    const sid = String(spotId || '').trim();
    if (!sid) return null;
    if (!spotsById.has(sid)) {
      spotsById.set(sid, {
        spotId: sid,
        spotDyid: '',
        spotName: '',
        assetName: '',
        location: '',
        subsetName: '',
        componentName: '',
        sensorModel: '',
        batteryRaw: '',
        hasBatteryField: false,
        lastCollectionDate: '',
        lastCollectionAgent: '',
        gatewayIds: [],
        gatewayNames: [],
        hasGatewayField: false,
        sensorized: null
      });
    }
    return spotsById.get(sid);
  };

  parsedFiles.forEach((pf) => {
    filesMeta.push({
      fileName: pf.fileName,
      type: pf.type,
      count: pf.objects.length
    });

    if (pf.type === 'gw_status') {
      pf.objects.forEach((r) => {
        const gw = ensureGw(r.gatewayid);
        if (!gw) return;
        if (r.gatewaydyid) gw.gatewayDyid = r.gatewaydyid;
        if (r.gatewayname) gw.gatewayName = r.gatewayname;
        if (r.connectivity) gw.connectivity = r.connectivity.toLowerCase();
      });
    } else if (pf.type === 'gw_connectivity_dates') {
      pf.objects.forEach((r) => {
        const gw = ensureGw(r.gatewayid);
        if (!gw) return;
        if (r.gatewaydyid) gw.gatewayDyid = r.gatewaydyid;
        if (r.gatewayname) gw.gatewayName = r.gatewayname;
        if (r.last_days_connectivity) gw.lastConnectivity = parseFlexibleDate(r.last_days_connectivity);
      });
    } else if (pf.type === 'gw_collection_dates') {
      pf.objects.forEach((r) => {
        const gw = ensureGw(r.gatewayid);
        if (!gw) return;
        if (r.gatewaydyid) gw.gatewayDyid = r.gatewaydyid;
        if (r.gatewayname) gw.gatewayName = r.gatewayname;
        if (r.last_days_collection) gw.lastCollection = parseFlexibleDate(r.last_days_collection);
      });
    } else if (pf.type === 'spot_sensorized') {
      pf.objects.forEach((r) => {
        const sp = ensureSpot(r.spotid);
        if (!sp) return;
        if (r.assetname) sp.assetName = r.assetname;
        if (r.spotdyid) sp.spotDyid = r.spotdyid;
        if (r.spotname) sp.spotName = r.spotname;
        sp.sensorized = /^true$/i.test(String(r.sensorized || ''));
      });
    } else if (pf.type === 'spot_battery') {
      pf.objects.forEach((r) => {
        const sp = ensureSpot(r.spotid);
        if (!sp) return;
        if (r.assetname) sp.assetName = r.assetname;
        if (r.spotdyid) sp.spotDyid = r.spotdyid;
        if (r.spotname) sp.spotName = r.spotname;
        sp.batteryRaw = r.batterylevel || '';
        sp.hasBatteryField = true;
      });
    } else if (pf.type === 'spot_gateways') {
      pf.objects.forEach((r) => {
        const sp = ensureSpot(r.spotid);
        if (!sp) return;
        if (r.assetname) sp.assetName = r.assetname;
        if (r.spotdyid) sp.spotDyid = r.spotdyid;
        if (r.spotname) sp.spotName = r.spotname;
        sp.hasGatewayField = true;
        const ids = String(r.gatewayid || '').split(';').map((s) => s.trim()).filter(Boolean);
        const names = String(r.gatewayname || '').split(';').map((s) => s.trim()).filter(Boolean);
        sp.gatewayIds = ids;
        sp.gatewayNames = names;
      });
    } else if (pf.type === 'spot_collection') {
      pf.objects.forEach((r) => {
        const sp = ensureSpot(r.spotid);
        if (!sp) return;
        if (r.machinename) sp.assetName = r.machinename;
        if (r.spotdyid) sp.spotDyid = r.spotdyid;
        if (r.spotname) sp.spotName = r.spotname;
        if (r.location) sp.location = r.location;
        if (r.subsetname) sp.subsetName = r.subsetname;
        if (r.componentname) sp.componentName = r.componentname;
        if (r.sensormodel) sp.sensorModel = r.sensormodel;
        if (r.lastcollectiondate) {
          sp.lastCollectionDate = parseFlexibleDate(r.lastcollectiondate);
          sp.lastCollectionDateHora = fechaHoraDescargaIso(r.lastcollectiondate);
        }
        if (r.lastcollectionagent) sp.lastCollectionAgent = r.lastcollectionagent;
        if (r.gatewayname && !sp.gatewayNames.length) {
          sp.gatewayNames = String(r.gatewayname).split(';').map((s) => s.trim()).filter(Boolean);
        }
      });
    }
  });

  // Contar cuántos spots sensorizados cuelgan de cada gateway
  spotsById.forEach((sp) => {
    if (sp.sensorized === false || !sp.spotDyid) return;
    sp.gatewayIds.forEach((gid) => {
      const gw = gatewaysById.get(gid);
      if (gw) gw.spotCount += 1;
    });
  });

  const rows = [];
  let skippedUnsensorized = 0;
  let skippedNonMh = 0;
  let skippedNoSerial = 0;
  let skippedOtraPlanta = 0;
  const gwIdsMlc = new Set();
  const gwNombresMlc = new Set();
  const dedup = new Map();
  const nowIso = new Date().toISOString();
  const userEmail = (window.MonconAuth && window.MonconAuth.email) || '';

  spotsById.forEach((sp) => {
    if (sp.sensorized === false) {
      skippedUnsensorized += 1;
      return;
    }
    const idSensor = String(sp.spotDyid || '').trim().toUpperCase();
    if (!idSensor) {
      skippedNoSerial += 1;
      return;
    }
    // Planta de Pellets (workspace Valle del Huasco): fuera.
    if (esDeOtraPlanta(sp.assetName, sp.location, sp.subsetName, sp.spotName, sp.gatewayNames)) {
      skippedOtraPlanta += 1;
      return;
    }
    const { tagEquipo, nombreEquipo } = extractTagAndName(sp.assetName, '');
    if (!MH_TAG_RE.test(tagEquipo)) {
      skippedNonMh += 1;
      return;
    }
    sp.gatewayIds.forEach((gid) => gwIdsMlc.add(gid));
    sp.gatewayNames.forEach((n) => gwNombresMlc.add(String(n).trim().toUpperCase()));

    const key = sanitizeKey(idSensor);
    const existing = sensorsMap[key] || null;

    // Determinar estado de conexión y gateway consolidado
    let estadoConexion = existing ? existing.estadoConexion : 'SIN_GATEWAY';
    let gatewayAsociado = existing ? existing.gatewayAsociado : 'N/A';
    let gwOfflineNote = '';

    if (sp.hasGatewayField) {
      if (sp.gatewayIds.length > 0 || sp.gatewayNames.length > 0) {
        const displayNames = sp.gatewayNames.length ? sp.gatewayNames : sp.gatewayIds;
        gatewayAsociado = displayNames.join(' / ');
        const knownGws = sp.gatewayIds.map((gid) => gatewaysById.get(gid)).filter(Boolean);
        const anyOnline = knownGws.length === 0 || knownGws.some((g) => g.connectivity !== 'offline');
        if (anyOnline) {
          estadoConexion = 'EN_LINEA';
        } else {
          estadoConexion = 'SIN_GATEWAY';
          gwOfflineNote = `[GW Offline: ${gatewayAsociado}]`;
        }
      } else {
        estadoConexion = 'SIN_GATEWAY';
        gatewayAsociado = 'N/A';
      }
    }

    // Fecha de última descarga: priorizar fecha del spot; si está en línea con gateway online y no trae fecha propia, usar última colecta (o conectividad) del gateway
    let fechaUltimaDescarga = sp.lastCollectionDate || (existing && existing.fechaUltimaDescarga) || '';
    if (!fechaUltimaDescarga && estadoConexion === 'EN_LINEA' && sp.gatewayIds.length) {
      const gwDates = sp.gatewayIds
        .map((gid) => {
          const gw = gatewaysById.get(gid);
          return (gw && (gw.lastCollection || gw.lastConnectivity)) || '';
        })
        .filter(Boolean)
        .sort();
      if (gwDates.length) fechaUltimaDescarga = gwDates[gwDates.length - 1];
    }

    const parsedBat = sp.hasBatteryField ? parseBattery(sp.batteryRaw) : null;
    const nivelBateria = parsedBat !== null ? parsedBat : (existing && existing.nivelBateria != null ? existing.nivelBateria : null);

    const areaFromLoc = extractAreaFromLocation(sp.location);
    const area = areaFromLoc || (existing && existing.area) || AREA_BY_EQUIPMENT[tagEquipo] || CONFIG_PLANTA.areaPorDefecto || 'PLANTA';
    const subArea = sp.subsetName || (existing && existing.subArea) || '';
    const modeloSensor = sp.sensorModel ? `DynaLogger ${sp.sensorModel}` : ((existing && existing.modeloSensor) || 'DynaLogger TcA+');
    const puntoMedicion = sp.componentName && sp.spotName
      ? `${sp.componentName} · ${sp.spotName}`
      : (sp.spotName || (existing && existing.puntoMedicion) || '');

    const prevObs = (existing && existing.observaciones) || '';
    let observaciones = prevObs;
    if (gwOfflineNote && !prevObs.includes(gwOfflineNote)) {
      observaciones = prevObs ? `${prevObs} · ${gwOfflineNote}` : gwOfflineNote;
    }

    dedup.set(key, {
      key,
      isUpdate: Boolean(existing),
      payload: {
        tagEquipo,
        nombreEquipo: nombreEquipo || (existing && existing.nombreEquipo) || '',
        area,
        subArea,
        idSensor,
        modeloSensor,
        puntoMedicion,
        estadoConexion,
        gatewayAsociado,
        fechaUltimaDescarga,
        fechaHoraDescarga: (sp.lastCollectionDate && sp.lastCollectionDateHora) || fechaUltimaDescarga,
        nivelBateria,
        observaciones,
        actualizadoEn: nowIso,
        actualizadoPor: userEmail
      }
    });
  });

  dedup.forEach((val) => rows.push(val));

  // Gateways: solo los que atienden sensores de MLC. Si el pack no trae el
  // enlace spot↔gateway, se omiten los que por nombre son de otra planta.
  const hayEnlace = Array.from(spotsById.values()).some((sp) => sp.hasGatewayField || sp.gatewayNames.length);
  const todosGw = Array.from(gatewaysById.values());
  const gatewaysMlc = todosGw.filter((g) => {
    if (esDeOtraPlanta(g.gatewayName, g.gatewayDyid)) return false;
    if (!hayEnlace) return true;
    return gwIdsMlc.has(g.gatewayId) || gwNombresMlc.has(String(g.gatewayName || '').trim().toUpperCase());
  });
  const skippedGateways = todosGw.length - gatewaysMlc.length;

  return {
    filesMeta,
    gateways: gatewaysMlc,
    rows,
    stats: {
      skippedUnsensorized,
      skippedNonMh,
      skippedNoSerial,
      skippedOtraPlanta,
      skippedGateways,
      unrecognized: parsedFiles.filter((p) => !p.type).length
    },
    label: `Pack Dynamox (${parsedFiles.length} archivos)`
  };
}

function openPackImportModal(pack) {
  activePackImport = pack;
  const recognized = pack.filesMeta.filter((f) => f.type);
  const unrecognized = pack.filesMeta.filter((f) => !f.type);

  setText(
    'packImportSubtitle',
    `${recognized.length} de ${pack.filesMeta.length} archivo(s) reconocidos automáticamente · Cruce por spotId y gatewayId`
  );

  const checklistEl = document.getElementById('packFilesChecklist');
  if (checklistEl) {
    const cards = recognized.map((f) => {
      const meta = PACK_TYPE_META[f.type] || { label: f.type, icon: 'fa-file-csv' };
      return `
        <div class="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px]">
          <div class="flex items-center justify-between gap-1 font-bold text-emerald-800">
            <span><i class="fa-solid ${meta.icon} mr-1.5"></i>${escapeHtml(meta.label)}</span>
            <span class="mono">${f.count}</span>
          </div>
          <p class="text-[10px] text-emerald-700/80 truncate mt-0.5" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</p>
        </div>
      `;
    });
    unrecognized.forEach((f) => {
      cards.push(`
        <div class="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px]">
          <div class="font-bold text-amber-800"><i class="fa-solid fa-circle-question mr-1"></i>No reconocido</div>
          <p class="text-[10px] text-amber-700 truncate mt-0.5" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</p>
        </div>
      `);
    });
    checklistEl.innerHTML = cards.join('');
  }

  // Resumen de gateways
  const gwBox = document.getElementById('packGatewaysBox');
  if (gwBox) {
    if (pack.gateways.length > 0) {
      gwBox.classList.remove('hidden');
      const online = pack.gateways.filter((g) => g.connectivity === 'online').length;
      const offlineList = pack.gateways.filter((g) => g.connectivity === 'offline');
      setText('packGatewaysSummary', `${pack.gateways.length} total · ${online} online · ${offlineList.length} offline`);
      const offEl = document.getElementById('packGatewaysOfflineList');
      if (offEl) {
        if (offlineList.length) {
          offEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation mr-1"></i>Gateways OFFLINE: ${offlineList.map((g) => `<span class="font-bold">${escapeHtml(g.gatewayName || g.gatewayDyid)}</span> (${g.spotCount} sensores)`).join(' · ')}`;
        } else {
          offEl.innerHTML = '<span class="text-emerald-700"><i class="fa-solid fa-circle-check mr-1"></i>Todos los gateways reportados están online.</span>';
        }
      }
    } else {
      gwBox.classList.add('hidden');
    }
  }

  const nuevos = pack.rows.filter((r) => !r.isUpdate).length;
  const updates = pack.rows.filter((r) => r.isUpdate).length;
  const enLinea = pack.rows.filter((r) => r.payload.estadoConexion === 'EN_LINEA').length;
  const sinGw = pack.rows.filter((r) => r.payload.estadoConexion === 'SIN_GATEWAY').length;
  setText(
    'packPreviewSummary',
    `${pack.rows.length} sensores válidos (${updates} actualizar · ${nuevos} nuevos · ${enLinea} En Línea · ${sinGw} Sin Gateway)`
  );

  const warnParts = [];
  if (pack.stats.skippedUnsensorized) warnParts.push(`${pack.stats.skippedUnsensorized} puntos sin sensor (sensorized=False)`);
  if (pack.stats.skippedOtraPlanta) warnParts.push(`${pack.stats.skippedOtraPlanta} de otra planta (Pellets) omitidos`);
  if (pack.stats.skippedNonMh) warnParts.push(`${pack.stats.skippedNonMh} no-MH omitidos`);
  if (pack.stats.skippedGateways) warnParts.push(`${pack.stats.skippedGateways} gateway(s) de otra planta omitidos`);
  if (pack.stats.skippedNoSerial) warnParts.push(`${pack.stats.skippedNoSerial} sin serie`);
  setText('packPreviewWarnings', warnParts.join(' · '));

  const confirmBtn = document.getElementById('btnConfirmPackImport');
  if (confirmBtn) confirmBtn.disabled = pack.rows.length === 0;

  const tbody = document.getElementById('packPreviewBody');
  if (tbody) {
    if (!pack.rows.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-6 text-center text-slate-500">No se encontraron sensores válidos para importar. Incluye al menos un CSV de spots (Batería, Enlace Gateways, Sensorización o Colecta).</td></tr>';
    } else {
      tbody.innerHTML = pack.rows.slice(0, 40).map((r) => {
        const p = r.payload;
        const upsertBadge = r.isUpdate
          ? '<span class="px-1.5 py-0.5 rounded-sm bg-sky-100 text-sky-700 font-bold">ACTUALIZAR</span>'
          : '<span class="px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 font-bold">NUEVO</span>';
        const conn = CONEXION_META[p.estadoConexion] || CONEXION_META.SIN_GATEWAY;
        return `
          <tr>
            <td class="py-1.5 px-2.5">${upsertBadge}</td>
            <td class="py-1.5 px-2.5 font-bold text-blue-700 mono">${escapeHtml(p.idSensor)}</td>
            <td class="py-1.5 px-2.5 font-bold mono">${escapeHtml(p.tagEquipo)}</td>
            <td class="py-1.5 px-2.5 mono">${escapeHtml(p.area)}</td>
            <td class="py-1.5 px-2.5">${escapeHtml(p.puntoMedicion || '—')}</td>
            <td class="py-1.5 px-2.5"><span class="px-1.5 py-0.5 rounded-sm border text-[10px] font-bold ${conn.badgeClass}">${escapeHtml(conn.label)}</span></td>
            <td class="py-1.5 px-2.5 mono">${escapeHtml(p.gatewayAsociado)}</td>
            <td class="py-1.5 px-2.5 mono">${escapeHtml(formatDateDisplay(p.fechaUltimaDescarga))}</td>
            <td class="py-1.5 px-2.5 mono">${p.nivelBateria !== null ? `${p.nivelBateria}%` : '—'}</td>
          </tr>
        `;
      }).join('');
    }
  }

  document.getElementById('packImportModal')?.classList.remove('hidden');
}

async function handleSelectedFiles(fileList) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (!files.length) return;
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura. No puedes importar reportes.', 'warning');
    return;
  }
  try {
    await ensureXLSX();
  } catch {
    toast('La librería SheetJS (XLSX) no se cargó. Revisa tu conexión a Internet.', 'error');
    return;
  }

  // Las filas se completan con lo guardado (batería, subárea, gateway): se lee el
  // inventario recién, no la copia local, que puede estar vencida o vacía.
  await refrescarInventarioParaImportar();

  // Si es 1 solo archivo, probar si es un CSV nativo de Dynamox; si no, usar el flujo Excel clásico
  if (files.length === 1) {
    try {
      const matrix = await readFileAsMatrix(files[0]);
      const { headers, objects } = parseTableObjectsFromMatrix(matrix);
      const detectedType = detectDynamoxPackFileType(headers);
      if (detectedType) {
        const pack = buildPackImportResult([{ fileName: files[0].name, type: detectedType, objects }]);
        openPackImportModal(pack);
        return;
      }
    } catch (e) {
      // fallback al flujo Excel clásico
    }
    await handleExcelFile(files[0]);
    return;
  }

  // Múltiples archivos: procesar secuencialmente para no saturar memoria con Excels masivos
  try {
    const parsedFiles = [];
    for (const f of files) {
      const matrix = await readFileAsMatrix(f);
      const { headers, objects } = parseTableObjectsFromMatrix(matrix);
      const type = detectDynamoxPackFileType(headers);
      parsedFiles.push({ fileName: f.name, type, objects });
      await new Promise((r) => setTimeout(r, 0));
    }
    const pack = buildPackImportResult(parsedFiles);
    openPackImportModal(pack);
  } catch (err) {
    console.error('Error procesando pack Dynamox:', err);
    toast('No se pudieron leer los archivos seleccionados. Verifica que sean CSV o Excel válidos.', 'error');
  }
}

async function refrescarInventarioParaImportar() {
  try {
    const snap = await get(ref(db, COLLECTION_PATH));
    const raw = snap.val();
    if (raw && typeof raw === 'object') sensorsMap = raw;
  } catch (err) {
    console.warn('No se pudo leer el inventario Dynamox antes de importar; se usa la copia local.', err);
  }
}

async function handleExcelFile(file) {
  if (!file) return;
  if (!canEdit()) {
    const msg = 'Tu perfil es de solo lectura. No puedes importar reportes.';
    toast(msg, 'warning');
    avisarFaseImport('error', { texto: msg });
    return;
  }
  try {
    await ensureXLSX();
  } catch {
    const msg = 'La librería SheetJS (XLSX) no se cargó. Revisa tu conexión a Internet.';
    toast(msg, 'error');
    avisarFaseImport('error', { texto: msg });
    return;
  }

  try {
    avisarFaseImport('paso', { texto: `Leyendo hojas de «${file.name}»…`, fraccion: 0.25 });
    const buffer = await file.arrayBuffer();
    const workbook = await leerLibroExcel(buffer, { type: 'array' });
    const { sheetName, matrix } = seleccionarMejorHojaDynamox(workbook);
    if (!sheetName) {
      const msg = 'El archivo no contiene hojas válidas.';
      toast(msg, 'error');
      avisarFaseImport('error', { texto: msg });
      return;
    }
    if (!matrix || matrix.length < 2) {
      const totalHojas = (workbook.SheetNames || []).length;
      const msg = `No se encontraron filas con datos en el archivo (${totalHojas} hoja${totalHojas === 1 ? '' : 's'} revisada${totalHojas === 1 ? '' : 's'}).`;
      toast(msg, 'warning');
      avisarFaseImport('error', { texto: msg });
      return;
    }

    const headerRowIdx = findHeaderRowIndex(matrix);
    const rawHeaders = matrix[headerRowIdx];
    const seen = new Map();
    const headers = rawHeaders.map((cell, idx) => {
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
        await commitExcelUpsert(rows, file.name, skipped, true);
        return;
      }
    }

    // Primera carga o encabezados distintos: abrir confirmación rápida de mapeo
    const detected = autoDetectMapping(headers);
    activeExcelImport = {
      fileName: file.name,
      headers,
      dataRows,
      mapping: detected
    };
    openMappingModal();
  } catch (err) {
    console.error('Error leyendo Excel Dynamox:', err);
    const msg = 'No se pudo leer el archivo. Asegúrate de que sea un .xlsx, .xls o .csv válido.';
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
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="map_${field.key}">
            ${escapeHtml(field.label)}
          </label>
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
  const { rows, skipped, omitidosOtraPlanta } = buildUpsertRowsFromExcel(dataRows, headers, mapping);

  const nuevos = rows.filter((r) => !r.isUpdate).length;
  const updates = rows.filter((r) => r.isUpdate).length;
  const enLinea = rows.filter((r) => r.payload.estadoConexion === 'EN_LINEA').length;
  const sinGw = rows.filter((r) => r.payload.estadoConexion === 'SIN_GATEWAY').length;

  setText('mappingPreviewSummary', `${rows.length} sensores válidos (${updates} actualizar · ${nuevos} nuevos · ${enLinea} En Línea · ${sinGw} Sin Gateway)`);
  setText('mappingPreviewWarnings', [
    skipped ? `${skipped} fila(s) omitidas por faltar Serie o TAG` : '',
    omitidosOtraPlanta ? `${omitidosOtraPlanta} fila(s) de otra planta (Pellets o sin TAG MH) omitidas` : ''
  ].filter(Boolean).join(' · '));

  const confirmBtn = document.getElementById('btnConfirmImport');
  if (confirmBtn) confirmBtn.disabled = rows.length === 0;

  const tbody = document.getElementById('mappingPreviewBody');
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="9" class="py-6 text-center text-slate-500">Asigna al menos las columnas de <strong>ID / serie sensor</strong> y <strong>Asset / TAG equipo</strong> para previsualizar.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.slice(0, 40).map((r) => {
    const p = r.payload;
    const upsertBadge = r.isUpdate
      ? '<span class="px-1.5 py-0.5 rounded-sm bg-sky-100 text-sky-700 font-bold">ACTUALIZAR</span>'
      : '<span class="px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-700 font-bold">NUEVO</span>';
    const conn = CONEXION_META[p.estadoConexion] || CONEXION_META.SIN_GATEWAY;

    return `
      <tr>
        <td class="py-1.5 px-2.5">${upsertBadge}</td>
        <td class="py-1.5 px-2.5 font-bold text-blue-700 mono">${escapeHtml(p.idSensor)}</td>
        <td class="py-1.5 px-2.5 font-bold mono">${escapeHtml(p.tagEquipo)}</td>
        <td class="py-1.5 px-2.5 mono">${escapeHtml(p.area)}</td>
        <td class="py-1.5 px-2.5">${escapeHtml(p.puntoMedicion || '—')}</td>
        <td class="py-1.5 px-2.5"><span class="px-1.5 py-0.5 rounded-sm border text-[10px] font-bold ${conn.badgeClass}">${escapeHtml(conn.label)}</span></td>
        <td class="py-1.5 px-2.5 mono">${escapeHtml(p.gatewayAsociado)}</td>
        <td class="py-1.5 px-2.5 mono">${escapeHtml(formatDateDisplay(p.fechaUltimaDescarga))}</td>
        <td class="py-1.5 px-2.5 mono">${p.nivelBateria !== null ? `${p.nivelBateria}%` : '—'}</td>
      </tr>
    `;
  }).join('');
}

async function commitExcelUpsert(rows, fileName, skipped = 0, isAutomatic = false, gateways = null, packStats = null, archivoSha256 = '') {
  try {
    // Llave determinista por lectura: sensor + tagEquipo + fecha/hora de descarga
    // + tipo de dato (dynamox-core.js). La llave antigua usaba campos que este
    // Excel no trae y todas las filas caían en `_ESTADO`, pisándose entre sí.
    const items = rows
      .map((r) => construirLecturaDynamox(r.payload || {}))
      .filter((item) => item.llave);

    const diff = await prepararVistaPreviaIncremental(items, NODE_DYNAMOX_HUELLAS_V2, NODE_DYNAMOX_V2);
    const confirmar = await confirmarVistaPreviaIncremental({
      moduloLabel: 'Sensores Dynamox',
      fileName,
      diff
    });
    if (!confirmar && (diff.nuevas.length + diff.modificadas.length) > 0) {
      return;
    }

    // Inventario (batería, gateway, conexión, última descarga): solo lo que cambió.
    // Se compara contra la base recién leída, no contra la copia local.
    const invSnap = await get(ref(db, COLLECTION_PATH));
    const usuarioImport = (window.MonconAuth && (window.MonconAuth.email || (window.MonconAuth.profile && window.MonconAuth.profile.nombre))) || '';
    const inv = parcheInventarioDynamox(rows, invSnap.val() || {}, {
      gateways: Array.isArray(gateways) ? gateways : [],
      packStats,
      fileName,
      usuario: usuarioImport,
      llaveGateway: sanitizeKey
    });
    if (Object.keys(inv.parche).length) {
      await update(ref(db, COLLECTION_PATH), inv.parche);
    }
    const textoInv = `Inventario: ${inv.nuevos} nuevos, ${inv.conCambios} con cambios, ${inv.sinCambios} sin cambios`;
    if ((diff.nuevas.length + diff.modificadas.length) === 0) {
      logAudit('importar_inventario', fileName, textoInv);
      cargarSensoresDynamox(true);
      toast(`Sin lecturas nuevas ni cambios. ${textoInv}.`, 'success');
      avisarFaseImport('guardado', {
        resumen: {
          leidos: items.length,
          nuevos: inv.nuevos || 0,
          actualizados: inv.conCambios || 0,
          yaEstaban: items.length,
          sinCambios: !(inv.nuevos || inv.conCambios),
          texto: `Sin lecturas nuevas ni cambios. ${textoInv}.`
        }
      });
      return;
    }

    const resumenPorEquipo = {};
    [...diff.nuevas, ...diff.modificadas].forEach((item) => {
      const p = item.registro || {};
      const mh = String(p.equipo || p.mh || '').trim().toUpperCase();
      if (!mh) return;
      const fechaIso = (p.fechaIso || '').slice(0, 10);
      const prev = resumenPorEquipo[mh];
      if (!prev || (fechaIso && fechaIso > (prev.ultimaMedicion || ''))) {
        resumenPorEquipo[mh] = construirResumenEquipoPatch(mh, fechaIso ? { ultimaMedicion: fechaIso } : {}, prev || {});
      }
    });

    const res = await ejecutarImportacionIncremental({
      modulo: 'dynamox',
      nodoRegistros: NODE_DYNAMOX_V2,
      nodoHuellas: NODE_DYNAMOX_HUELLAS_V2,
      fileName,
      archivoSha256,
      diff,
      resumenPorEquipo
    });

    logAudit(
      'importar_excel_incremental',
      fileName,
      `${textoResumenImportacion({ nuevas: res.escritas || 0, modificadas: res.actualizadas || 0, yaExistian: diff.yaExistian.length + (res.yaExistian || 0) })} (${res.lotes || 0} lotes, ${skipped} filas inválidas)`
    );
    cargarSensoresDynamox(true);
    cargarUltimaImportacionDynamox().catch(() => {});
    const prefix = isAutomatic ? 'Carga automática completada' : 'Reporte Dynamox importado';
    toast(`${prefix}: ${textoResumenImportacion({ nuevas: res.escritas || 0, modificadas: res.actualizadas || 0, yaExistian: diff.yaExistian.length + (res.yaExistian || 0) })}. ${textoInv}.`, 'success');
  } catch (err) {
    console.error('Error ejecutando Upsert incremental en Firebase:', err);
    const detail = (err && (err.code || err.message)) ? ` (${err.code || err.message})` : '';
    const msg = `No se pudo guardar el reporte en Firebase${detail}. Revisa tus permisos o las reglas publicadas.`;
    toast(msg, 'error');
    avisarFaseImport('error', { texto: msg });
  }
}

async function downloadSampleDynamoxExcel() {
  try {
    await ensureXLSX();
  } catch {
    toast('SheetJS no está disponible para generar el archivo de ejemplo.', 'error');
    return;
  }

  const daysAgoIso = (n) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - n);
    return formatDateLocal(dt);
  };

  const sampleData = [
    {
      'Asset': 'MH2702 - correa transportadora 2702',
      'Spot': 'Motor lado acoplo',
      'Serial': 'DYN-50A101',
      'Model': 'DynaLogger TcA+',
      'Gateway': 'GW-AR50-SALA01',
      'Last Sync': daysAgoIso(1),
      'Battery (%)': 92,
      'Area': 'AR50'
    },
    {
      'Asset': 'MH2702 - correa transportadora 2702',
      'Spot': 'Reductor eje alta',
      'Serial': 'DYN-50A102',
      'Model': 'DynaLogger HF+',
      'Gateway': 'GW-AR50-SALA01',
      'Last Sync': daysAgoIso(3),
      'Battery (%)': 84,
      'Area': 'AR50'
    },
    {
      'Asset': 'MH2501 - HPGR Chancado terciario',
      'Spot': 'Descanso rodillo fijo',
      'Serial': 'DYN-52B204',
      'Model': 'DynaLogger HF+',
      'Gateway': '',
      'Last Sync': daysAgoIso(22),
      'Battery (%)': 16,
      'Area': 'AR52'
    },
    {
      'Asset': 'MH3471 - tambor magnético 3471',
      'Spot': 'Descanso lado motriz',
      'Serial': 'DYN-82C309',
      'Model': 'DynaLogger TcA+',
      'Gateway': '',
      'Last Sync': daysAgoIso(12),
      'Battery (%)': 58,
      'Area': 'AR82'
    },
    {
      'Asset': 'MH2401 - chancador primario',
      'Spot': 'Piñón excéntrica',
      'Serial': 'DYN-51D415',
      'Model': 'DynaLogger TcA+',
      'Gateway': 'GW-AR51-CHANC1',
      'Last Sync': daysAgoIso(0),
      'Battery (%)': 77,
      'Area': 'AR51'
    },
    {
      'Asset': 'MH27153 - correa 27153',
      'Spot': 'Polea cola lado derecho',
      'Serial': 'DYN-54E520',
      'Model': 'DynaLogger TcA+',
      'Gateway': '',
      'Last Sync': daysAgoIso(19),
      'Battery (%)': 14,
      'Area': 'AR54'
    }
  ];

  const ws = window.XLSX.utils.json_to_sheet(sampleData);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Dynamox_Sensors');
  window.XLSX.writeFile(wb, `Ejemplo_Reporte_Dynamox_${todayLocalISO()}.xlsx`);
  toast('Excel de ejemplo descargado. Arrástralo a la zona de carga para probar el flujo.', 'info');
}

// ============================================================================
// POBLADO DE CATÁLOGOS Y SELECTORES
// ============================================================================

function populateStaticSelectors() {
  const plantaBadge = document.getElementById('plantaBadge');
  if (plantaBadge && CONFIG_PLANTA.identidad && CONFIG_PLANTA.identidad.planta) {
    plantaBadge.textContent = CONFIG_PLANTA.identidad.planta;
  }

  const eqDatalist = document.getElementById('equiposDatalist');
  if (eqDatalist) {
    const tags = Object.keys(AREA_BY_EQUIPMENT).sort();
    eqDatalist.innerHTML = tags.map((t) => `<option value="${escapeHtml(t)}"></option>`).join('');
  }

  populateAreaSelectors();
  updateSavedMappingIndicator();
}

function populateAreaSelectors() {
  const baseCodes = PLANT_AREAS.map((a) => a.codigo);
  const dataCodes = sensorsList.map((s) => s.area).filter(Boolean);
  const allCodes = Array.from(new Set([...baseCodes, ...dataCodes])).sort();
  const labelMap = new Map(PLANT_AREAS.map((a) => [a.codigo, a.etiqueta || a.codigo]));

  const areaFilter = document.getElementById('areaFilter');
  if (areaFilter) {
    const prev = areaFilter.value || 'ALL';
    areaFilter.innerHTML = '<option value="ALL">Todas las áreas</option>' +
      allCodes.map((code) => `<option value="${escapeHtml(code)}">${escapeHtml(labelMap.get(code) || code)}</option>`).join('');
    if (prev === 'ALL' || allCodes.includes(prev)) areaFilter.value = prev;
  }

  const fArea = document.getElementById('fArea');
  if (fArea) {
    const prev = fArea.value || '';
    fArea.innerHTML = '<option value="">Seleccionar área…</option>' +
      allCodes.map((code) => `<option value="${escapeHtml(code)}">${escapeHtml(labelMap.get(code) || code)}</option>`).join('');
    if (prev && allCodes.includes(prev)) fArea.value = prev;
  }
}

// ============================================================================
// FILTRADO, ORDENAMIENTO Y RENDERIZADO
// ============================================================================

function getFilteredSensors() {
  const search = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const area = document.getElementById('areaFilter')?.value || 'ALL';
  const gatewayVal = document.getElementById('gatewayFilter')?.value || 'ALL';
  const conexion = document.getElementById('conexionFilter')?.value || 'ALL';
  const syncCode = document.getElementById('syncFilter')?.value || 'ALL';
  const sortBy = document.getElementById('sortFilter')?.value || 'ATRASO_DESC';

  const filtered = sensorsList.filter((s) => {
    if (filtroMh && !coincideMh(s.tagEquipo, filtroMh)) return false;
    if (area !== 'ALL' && s.area !== area) return false;
    if (gatewayVal !== 'ALL') {
      if (gatewayVal === '__NONE__') {
        if (s.gatewayAsociado && s.gatewayAsociado !== 'N/A') return false;
      } else if (!String(s.gatewayAsociado || '').includes(gatewayVal)) {
        return false;
      }
    }
    if (conexion !== 'ALL' && s.estadoConexion !== conexion) return false;
    if (syncCode !== 'ALL' && s.sync.code !== syncCode) return false;
    if (quickLowBattery && s.nivelBateria !== null && s.nivelBateria > 50) return false;

    if (search) {
      const hay = [
        s.tagEquipo,
        s.nombreEquipo,
        s.area,
        s.subArea,
        s.idSensor,
        s.modeloSensor,
        s.puntoMedicion,
        s.gatewayAsociado,
        s.observaciones
      ].join(' ').toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const daysRank = (s) => (s.diasTranscurridos === null ? 999999 : s.diasTranscurridos);
  const batRank = (s) => (s.nivelBateria === null ? 999 : s.nivelBateria);

  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'ATRASO_ASC':
        return daysRank(a) - daysRank(b) || a.tagEquipo.localeCompare(b.tagEquipo);
      case 'BATERIA_ASC':
        return batRank(a) - batRank(b) || daysRank(b) - daysRank(a);
      case 'TAG_ASC':
        return a.tagEquipo.localeCompare(b.tagEquipo) || a.puntoMedicion.localeCompare(b.puntoMedicion);
      case 'AREA_ASC':
        return a.area.localeCompare(b.area) || a.tagEquipo.localeCompare(b.tagEquipo);
      case 'ATRASO_DESC':
      default:
        return daysRank(b) - daysRank(a) || a.area.localeCompare(b.area) || a.tagEquipo.localeCompare(b.tagEquipo);
    }
  });

  return filtered;
}

function updateKpis() {
  // Mismos conteos que muestra el portal (js/dynamox-core.js → resumirKpisDynamox)
  const {
    total,
    equipos: uniqueTags,
    enLinea,
    sinGateway,
    criticos,
    lowBattery,
    sinGwCriticos
  } = resumirKpisDynamox(sensorsList);
  const alDia = sensorsList.filter((s) => s.sync.code === 'VERDE').length;
  const atencion = sensorsList.filter((s) => s.sync.code === 'AMBAR').length;
  const batBaja = sensorsList.filter((s) => s.nivelBateria !== null && s.nivelBateria <= 50).length;
  const batSinEstado = sensorsList.filter((s) => s.nivelBateria === null).length;
  const batSanas = total - lowBattery;

  setText('kpiTotal', total);
  setText('kpiTotalSub', `${uniqueTags} equipos monitoreados · ${lowBattery} bat. ≤ 50% / sin estado`);
  setText('kpiEnLinea', enLinea);
  setText('kpiEnLineaSub', total ? `${Math.round((enLinea / total) * 100)}% con telemetría vía Gateway` : 'Sincronización automática vía Gateway');
  setText('kpiSinGateway', sinGateway);
  setText('kpiSinGatewaySub', `${sinGwCriticos} de ellos con ≥ 30 días sin descarga`);
  setText('kpiCriticos', criticos);
  setText('kpiCriticosSub', '≥ 30 días sin sincronizar o sin fecha');
  setText('totalCount', total);

  // 5. Avance de planta: cruce equipos MH con Dynamox vs catálogo de equipos de ciclos (CONFIG_PLANTA.areaPorEquipo)
  const ciclosMhSet = new Set(Object.keys(AREA_BY_EQUIPMENT).filter((k) => MH_TAG_RE.test(k)));
  const sensorizedMhSet = new Set(sensorsList.map((s) => s.tagEquipo).filter((t) => MH_TAG_RE.test(t)));
  const ciclosTotal = ciclosMhSet.size;
  let ciclosConDynamox = 0;
  sensorizedMhSet.forEach((mh) => {
    if (ciclosMhSet.has(mh)) ciclosConDynamox += 1;
  });
  const baseTotal = ciclosTotal || sensorizedMhSet.size;
  const coveredCount = ciclosTotal ? ciclosConDynamox : sensorizedMhSet.size;
  setText('kpiAvance', baseTotal ? `${Math.round((coveredCount / baseTotal) * 100)}%` : '—');
  setText(
    'kpiAvanceSub',
    ciclosTotal
      ? `${ciclosConDynamox} de ${ciclosTotal} MH en ciclos con Dynamox (aprox.)`
      : `${sensorizedMhSet.size} equipos MH sensorizados`
  );

  // 6. Cobertura por Equipo MH (100% en línea vs con puntos manuales)
  const byMh = new Map();
  sensorsList.forEach((s) => {
    if (!s.tagEquipo) return;
    if (!byMh.has(s.tagEquipo)) byMh.set(s.tagEquipo, { total: 0, online: 0 });
    const st = byMh.get(s.tagEquipo);
    st.total += 1;
    if (s.estadoConexion === 'EN_LINEA') st.online += 1;
  });
  const totalMhs = byMh.size;
  let fullOnlineMhs = 0;
  byMh.forEach((st) => {
    if (st.total > 0 && st.online === st.total) fullOnlineMhs += 1;
  });
  const partialOrManualMhs = totalMhs - fullOnlineMhs;
  setText('kpiEquiposCobertura', totalMhs ? `${fullOnlineMhs} / ${totalMhs}` : '—');
  setText('kpiEquiposCoberturaSub', totalMhs ? `${Math.round((fullOnlineMhs / totalMhs) * 100)}% 100% en línea · ${partialOrManualMhs} con manuales` : 'Equipos 100% en línea vs. con manuales');

  // 7. Salud de Baterías
  setText('kpiBaterias', total ? `${Math.round((batSanas / total) * 100)}%` : '—');
  setText('kpiBateriasSub', `${batBaja} recambio (≤50%) · ${batSinEstado} sin estado`);

  // 8. Cumplimiento de Colecta
  setText('kpiCumplimiento', total ? `${Math.round((alDia / total) * 100)}%` : '—');
  setText('kpiCumplimientoSub', `${alDia} al día (0–7d) · ${atencion} atención (8–15d)`);
}

function updateQuickPillsState() {
  const conexionVal = document.getElementById('conexionFilter')?.value || 'ALL';
  const sortVal = document.getElementById('sortFilter')?.value || 'ATRASO_DESC';
  const syncVal = document.getElementById('syncFilter')?.value || 'ALL';

  const isSinGwActive = quickSinGatewayMode && conexionVal === 'SIN_GATEWAY' && sortVal === 'ATRASO_DESC';
  document.getElementById('quickSinGatewayBtn')?.classList.toggle('is-active', isSinGwActive);
  document.getElementById('quickLowBatteryBtn')?.classList.toggle('is-active', quickLowBattery);
  document.getElementById('quickCriticosBtn')?.classList.toggle('is-active', syncVal === 'ROJO');
}

function renderBatteryCell(level) {
  if (level === null) {
    return '<span class="text-slate-400 mono">—</span>';
  }
  let toneText = 'text-emerald-700';
  let barClass = 'bg-emerald-500';
  let alertIcon = '';
  if (level < 20) {
    toneText = 'text-rose-700 font-extrabold';
    barClass = 'bg-rose-500';
    alertIcon = '<i class="fa-solid fa-triangle-exclamation text-[10px] mr-1" title="Batería crítica (< 20%)"></i>';
  } else if (level <= 40) {
    toneText = 'text-amber-700 font-bold';
    barClass = 'bg-amber-500';
  }

  return `
    <div class="inline-flex flex-col items-center gap-1 min-w-[66px]">
      <span class="mono text-xs ${toneText}">${alertIcon}${level}%</span>
      <div class="w-14 h-1.5 rounded-full bg-slate-200 overflow-hidden">
        <div class="h-full ${barClass}" style="width: ${level}%"></div>
      </div>
    </div>
  `;
}

const DYNAMOX_PAGE_SIZE = 50;
let dynamoxCurrentPage = 1;
const selectedSensorKeys = new Set();

function hasActiveFilters() {
  const search = (document.getElementById('searchInput')?.value || '').trim();
  const area = document.getElementById('areaFilter')?.value || 'ALL';
  const gw = document.getElementById('gatewayFilter')?.value || 'ALL';
  const conn = document.getElementById('conexionFilter')?.value || 'ALL';
  const sync = document.getElementById('syncFilter')?.value || 'ALL';
  return Boolean(filtroMh || search || area !== 'ALL' || gw !== 'ALL' || conn !== 'ALL' || sync !== 'ALL' || quickLowBattery);
}

function updateBulkDeleteButtons(filtered, editable) {
  const selBtn = document.getElementById('btnDeleteSelected');
  const selLbl = document.getElementById('btnDeleteSelectedLabel');
  const filBtn = document.getElementById('btnDeleteFiltered');
  const filLbl = document.getElementById('btnDeleteFilteredLabel');

  const validKeys = new Set(sensorsList.map((s) => s.key));
  for (const k of Array.from(selectedSensorKeys)) {
    if (!validKeys.has(k)) selectedSensorKeys.delete(k);
  }

  if (selBtn) {
    const showSel = editable && selectedSensorKeys.size > 0;
    selBtn.classList.toggle('hidden', !showSel);
    if (selLbl) selLbl.textContent = `Eliminar seleccionados (${selectedSensorKeys.size})`;
  }
  if (filBtn) {
    const showFil = editable && filtered.length > 0;
    filBtn.classList.toggle('hidden', !showFil);
    if (filLbl) {
      filLbl.textContent = hasActiveFilters()
        ? `Eliminar filtrados (${filtered.length})`
        : `Vaciar inventario (${filtered.length})`;
    }
  }
}

function ensureDynamoxPaginationBar(tbody, totalRows, totalPages) {
  const tableWrap = tbody.closest('.mp-table-wrap') || tbody.closest('table')?.parentElement;
  if (!tableWrap) return;
  let bar = document.getElementById('dynamoxPaginationBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'dynamoxPaginationBar';
    bar.className = 'flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-[var(--mp-border)] bg-[var(--mp-surface-2)] text-xs';
    tableWrap.insertAdjacentElement('afterend', bar);
  }
  if (totalRows <= DYNAMOX_PAGE_SIZE) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const start = (dynamoxCurrentPage - 1) * DYNAMOX_PAGE_SIZE + 1;
  const end = Math.min(totalRows, dynamoxCurrentPage * DYNAMOX_PAGE_SIZE);
  bar.innerHTML = `
    <span class="text-[var(--mp-text-muted)] mono">Mostrando <strong>${start}–${end}</strong> de <strong>${totalRows}</strong> sensores Dynamox (página ${dynamoxCurrentPage} de ${totalPages})</span>
    <div class="inline-flex items-center gap-1.5">
      <button type="button" id="dynPrevPage" class="mp-btn py-1 px-2.5 text-xs" ${dynamoxCurrentPage <= 1 ? 'disabled' : ''}>← Anterior</button>
      <button type="button" id="dynNextPage" class="mp-btn py-1 px-2.5 text-xs" ${dynamoxCurrentPage >= totalPages ? 'disabled' : ''}>Siguiente →</button>
    </div>
  `;
  bar.querySelector('#dynPrevPage')?.addEventListener('click', () => {
    if (dynamoxCurrentPage > 1) { dynamoxCurrentPage -= 1; renderTable(); }
  });
  bar.querySelector('#dynNextPage')?.addEventListener('click', () => {
    if (dynamoxCurrentPage < totalPages) { dynamoxCurrentPage += 1; renderTable(); }
  });
}

function renderTable() {
  const tbody = document.getElementById('sensorsTableBody');
  if (!tbody) return;

  const filtered = getFilteredSensors();
  setText('visibleCount', filtered.length);
  updateQuickPillsState();
  pintarFiltroEquipoDynamox();

  const editable = canEdit();
  updateBulkDeleteButtons(filtered, editable);

  if (!filtered.length) {
    ensureDynamoxPaginationBar(tbody, 0, 1);
    const chkAll = document.getElementById('chkSelectAllSensors');
    if (chkAll) { chkAll.checked = false; chkAll.indeterminate = false; }
    const emptyMsg = sensorsList.length === 0
      ? 'No hay sensores Dynamox registrados todavía.'
      : 'No se encontraron sensores que coincidan con los filtros seleccionados.';
    tbody.innerHTML = `
      <tr>
        <td colspan="${editable ? 11 : 9}" class="py-12 px-4 text-center text-slate-500">
          <i class="fa-solid fa-tower-broadcast text-slate-300 text-2xl block mb-2"></i>
          <p class="text-xs">${emptyMsg}</p>
        </td>
      </tr>
    `;
    return;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / DYNAMOX_PAGE_SIZE));
  if (dynamoxCurrentPage > totalPages) dynamoxCurrentPage = totalPages;
  const pageSlice = filtered.slice((dynamoxCurrentPage - 1) * DYNAMOX_PAGE_SIZE, dynamoxCurrentPage * DYNAMOX_PAGE_SIZE);
  ensureDynamoxPaginationBar(tbody, filtered.length, totalPages);

  const chkAll = document.getElementById('chkSelectAllSensors');
  if (chkAll) {
    const checkedOnPage = pageSlice.filter((s) => selectedSensorKeys.has(s.key)).length;
    chkAll.checked = pageSlice.length > 0 && checkedOnPage === pageSlice.length;
    chkAll.indeterminate = checkedOnPage > 0 && checkedOnPage < pageSlice.length;
  }

  tbody.innerHTML = pageSlice.map((s) => {
    const conn = CONEXION_META[s.estadoConexion] || CONEXION_META.SIN_GATEWAY;
    const daysText = s.diasTranscurridos === null ? 'Sin registro' : `${s.diasTranscurridos} día${s.diasTranscurridos === 1 ? '' : 's'}`;
    const gwLine = s.estadoConexion === 'EN_LINEA'
      ? `<div class="text-[11px] text-slate-500 mono mt-0.5 truncate max-w-[165px]" title="${escapeHtml(s.gatewayAsociado)}"><i class="fa-solid fa-wifi text-[10px] mr-1 text-emerald-600"></i>${escapeHtml(s.gatewayAsociado)}</div>`
      : `<div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(s.gatewayAsociado || 'N/A')}</div>`;

    const checkCell = editable ? `
      <td class="py-2.5 pl-3 pr-1 w-8">
        <input type="checkbox" data-select-key="${escapeHtml(s.key)}" ${selectedSensorKeys.has(s.key) ? 'checked' : ''} aria-label="Seleccionar ${escapeHtml(s.tagEquipo)} ${escapeHtml(s.idSensor)}" class="rounded-sm border-slate-300 cursor-pointer" />
      </td>
    ` : '';

    const actionsCell = editable ? `
      <td class="py-2.5 px-3 text-right whitespace-nowrap">
        <div class="inline-flex items-center gap-1.5">
          <button type="button" data-action="download-today" data-key="${escapeHtml(s.key)}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition inline-flex items-center gap-1 shadow-xs" title="Registrar descarga hoy (${todayLocalISO()})">
            <i class="fa-solid fa-check-double"></i>
            <span class="hidden xl:inline">Descargar Hoy</span>
            <span class="xl:hidden">Hoy</span>
          </button>
          <button type="button" data-action="edit" data-key="${escapeHtml(s.key)}" class="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition" title="Editar sensor">
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
          <button type="button" data-action="delete" data-key="${escapeHtml(s.key)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition" title="Eliminar sensor">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      </td>
    ` : '';

    return `
      <tr class="hover:bg-slate-50 transition" data-severity="${s.sync.severity}">
        ${checkCell}
        <td class="py-2.5 px-3.5 whitespace-nowrap">
          <span class="${s.sync.chipClass}">
            <span class="${s.sync.dotClass}"></span>
            ${escapeHtml(s.sync.label)}
          </span>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <div class="font-bold text-slate-900 mono">${escapeHtml(s.area)}</div>
          ${s.subArea ? `<div class="text-[11px] text-slate-500 truncate max-w-[140px]" title="${escapeHtml(s.subArea)}">${escapeHtml(s.subArea)}</div>` : ''}
        </td>
        <td class="py-2.5 px-3">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-extrabold text-slate-900 mono">${escapeHtml(s.tagEquipo)}</span>
            <a href="./mapa-planta.html?mh=${encodeURIComponent(s.tagEquipo)}" class="text-sky-600 hover:text-sky-800 text-[11px]" title="Ver ${escapeHtml(s.tagEquipo)} en Mapa de Planta">
              <i class="fa-solid fa-map-location-dot"></i>
            </a>
            ${activeFindingsByMh[s.tagEquipo] ? `<a href="./hallazgos.html" class="px-1.5 py-0.5 rounded-sm bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold hover:bg-rose-200 transition" title="${activeFindingsByMh[s.tagEquipo]} hallazgo(s) activo(s) en ${escapeHtml(s.tagEquipo)}"><i class="fa-solid fa-triangle-exclamation mr-0.5"></i>${activeFindingsByMh[s.tagEquipo]}</a>` : ''}
          </div>
          <div class="text-[11px] text-slate-500 truncate max-w-[200px]" title="${escapeHtml(s.nombreEquipo)}">${escapeHtml(s.nombreEquipo || '—')}</div>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <div class="font-bold text-blue-700 mono">${escapeHtml(s.idSensor)}</div>
          <div class="text-[11px] text-slate-500">${escapeHtml(s.modeloSensor)}</div>
        </td>
        <td class="py-2.5 px-3">
          <div class="font-medium text-slate-800 max-w-[180px] truncate" title="${escapeHtml(s.puntoMedicion)}">${escapeHtml(s.puntoMedicion || '—')}</div>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-bold ${conn.badgeClass}">
            <i class="fa-solid ${conn.icon} text-[10px]"></i>
            ${escapeHtml(conn.label)}
          </span>
          ${gwLine}
        </td>
        <td class="py-2.5 px-3 text-center whitespace-nowrap">
          <div class="font-semibold text-slate-900 mono">${escapeHtml(formatDateDisplay(s.fechaUltimaDescarga))}</div>
          <div class="text-[11px] text-slate-500">${escapeHtml(daysText)}</div>
          ${s.diasTranscurridos !== null ? `<div class="mp-days-bar mt-1" title="${escapeHtml(daysText)} desde última descarga (escala de 28 días)"><div class="mp-days-bar__fill" style="width:${Math.min(100, Math.round((Math.max(0, s.diasTranscurridos) / 28) * 100))}%"></div></div>` : ''}
        </td>
        <td class="py-2.5 px-3 text-center whitespace-nowrap">
          ${renderBatteryCell(s.nivelBateria)}
        </td>
        <td class="py-2.5 px-3">
          <div class="text-[11px] text-slate-600 max-w-[210px] truncate" title="${escapeHtml(s.observaciones)}">${escapeHtml(s.observaciones || '—')}</div>
        </td>
        ${actionsCell}
      </tr>
    `;
  }).join('');
}

function uiScale() {
  return document.documentElement.classList.contains('tv-mode') ? 1.5 : 1;
}

function populateGatewaySelector() {
  const sel = document.getElementById('gatewayFilter');
  if (!sel) return;
  const current = sel.value || 'ALL';
  const gwSet = new Set();
  sensorsList.forEach((s) => {
    if (s.gatewayAsociado && s.gatewayAsociado !== 'N/A') {
      String(s.gatewayAsociado).split('/').map((x) => x.trim()).filter(Boolean).forEach((g) => gwSet.add(g));
    }
  });
  gatewaysList.forEach((g) => {
    if (g.gatewayName) gwSet.add(g.gatewayName);
  });
  const sorted = Array.from(gwSet).sort((a, b) => a.localeCompare(b));
  sel.innerHTML = [
    '<option value="ALL">Todos los gateways</option>',
    '<option value="__NONE__">Sin Gateway (N/A)</option>',
    ...sorted.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`)
  ].join('');
  if (Array.from(sel.options).some((o) => o.value === current)) {
    sel.value = current;
  }
}

// Editar un gateway: nombre y conectividad. El nombre nuevo también se cambia
// en los sensores que lo tenían asociado, para que el conteo siga cuadrando.
function editarGateway(g) {
  document.getElementById('gwEditModal')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'gwEditModal';
  wrap.className = 'fixed inset-0 z-[10060] flex items-center justify-center bg-gray-950/60 backdrop-blur-xs p-4';
  wrap.innerHTML = `
    <div role="dialog" aria-modal="true" aria-labelledby="gwEditTitulo" class="tr-legado w-full max-w-sm rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50 shadow-2xl p-4 space-y-3">
      <h3 id="gwEditTitulo" class="text-sm font-semibold">Editar gateway</h3>
      <label class="block text-xs font-medium text-gray-700 dark:text-gray-300">Nombre
        <input id="gwEditNombre" type="text" maxlength="80" class="mt-1 w-full rounded-md border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50 px-3 py-2 text-sm" />
      </label>
      <label class="block text-xs font-medium text-gray-700 dark:text-gray-300">Conectividad
        <select id="gwEditConect" class="mt-1 w-full rounded-md border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50 px-3 py-2 text-sm">
          <option value="online">Online</option>
          <option value="offline">Offline</option>
        </select>
      </label>
      <p class="text-[11px] text-gray-600 dark:text-gray-400">${g.count} sensor(es) asociados. Una nueva carga del Pack Dynamox puede volver a poner el nombre de Dynamox.</p>
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" data-gw-cancelar class="px-3 py-2 rounded-md border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-900/60 text-gray-700 dark:text-gray-300 text-xs font-semibold">Cancelar</button>
        <button type="button" data-gw-guardar class="px-3 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">Guardar</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  const inp = wrap.querySelector('#gwEditNombre');
  const sel = wrap.querySelector('#gwEditConect');
  inp.value = g.name;
  sel.value = g.connectivity === 'offline' ? 'offline' : 'online';
  const cerrar = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target === wrap) cerrar(); });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
  wrap.querySelector('[data-gw-cancelar]').addEventListener('click', cerrar);
  wrap.querySelector('[data-gw-guardar]').addEventListener('click', async () => {
    const nuevo = String(inp.value || '').replace(/\s+/g, ' ').trim();
    const conect = sel.value;
    if (!nuevo) { toast('El nombre no puede quedar vacío.', 'warning'); return; }
    if (nuevo.includes('/')) { toast('El nombre no puede llevar "/".', 'warning'); return; }
    const viejoNorm = g.name.trim().toUpperCase();
    const patch = {};
    let tocados = 0;
    gatewaysList.forEach((x) => {
      const n = String(x.gatewayName || '').trim().toUpperCase();
      const d = String(x.gatewayDyid || '').trim().toUpperCase();
      if ((n === viejoNorm || d === viejoNorm) && x._gwKey) {
        patch[`_gateways/${x._gwKey}/gatewayName`] = nuevo;
        patch[`_gateways/${x._gwKey}/connectivity`] = conect;
        tocados += 1;
      }
    });
    if (!tocados) {
      patch[`_gateways/${sanitizeKey(nuevo)}`] = { gatewayId: '', gatewayDyid: '', gatewayName: nuevo, connectivity: conect, lastConnectivity: '', lastCollection: '', spotCount: g.count };
    }
    let sensoresCambiados = 0;
    if (nuevo !== g.name) {
      sensorsList.forEach((s) => {
        const partes = String(s.gatewayAsociado || '').split('/').map((x) => x.trim()).filter(Boolean);
        if (!partes.some((p) => p.toUpperCase() === viejoNorm)) return;
        patch[`${s.key}/gatewayAsociado`] = partes.map((p) => (p.toUpperCase() === viejoNorm ? nuevo : p)).join(' / ');
        patch[`${s.key}/updatedAt`] = Date.now();
        sensoresCambiados += 1;
      });
    }
    try {
      await update(ref(db, COLLECTION_PATH), patch);
      cerrar();
      const filtro = document.getElementById('gatewayFilter');
      if (filtro && filtro.value === g.name) filtro.value = 'ALL';
      cargarSensoresDynamox(true);
      logAudit('editar_gateway', g.name, `→ ${nuevo} · ${conect} · ${sensoresCambiados} sensores`);
      toast(`Gateway actualizado${sensoresCambiados ? ` (${sensoresCambiados} sensores)` : ''}.`, 'success');
    } catch (err) {
      console.error('Error editando gateway:', err);
      toast('No se pudo guardar el gateway en Firebase.', 'error');
    }
  });
  setTimeout(() => inp.focus(), 30);
}

function renderGatewaysPanel() {
  const section = document.getElementById('gatewaysStatusSection');
  const grid = document.getElementById('gatewaysCardsGrid');
  if (!section || !grid) return;

  // Combinar gateways guardados con conteo real de sensores en sensorsList
  const gwMap = new Map();
  gatewaysList.forEach((g) => {
    const name = (g.gatewayName || g.gatewayDyid || '').trim();
    if (!name) return;
    gwMap.set(name, {
      name,
      dyid: g.gatewayDyid || '',
      connectivity: g.connectivity || 'online',
      lastCollection: g.lastCollection || g.lastConnectivity || '',
      count: 0
    });
  });

  sensorsList.forEach((s) => {
    if (!s.gatewayAsociado || s.gatewayAsociado === 'N/A') return;
    String(s.gatewayAsociado).split('/').map((x) => x.trim()).filter(Boolean).forEach((name) => {
      if (!gwMap.has(name)) {
        gwMap.set(name, { name, dyid: '', connectivity: 'online', lastCollection: '', count: 0 });
      }
      gwMap.get(name).count += 1;
    });
  });

  const list = Array.from(gwMap.values()).sort((a, b) => {
    const aOff = a.connectivity === 'offline' ? 0 : 1;
    const bOff = b.connectivity === 'offline' ? 0 : 1;
    return aOff - bOff || b.count - a.count || a.name.localeCompare(b.name);
  });

  setText('gatewaysPanelBadge', `${list.length} GW`);
  if (!list.length) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  const onlineCount = list.filter((g) => g.connectivity !== 'offline').length;
  const offlineCount = list.length - onlineCount;
  setText('gatewaysOnlineSummary', `${onlineCount} online · ${offlineCount} offline`);

  const editableGw = canEdit();
  grid.innerHTML = list.map((g) => {
    const isOff = g.connectivity === 'offline';
    const cardCls = isOff
      ? 'border-rose-300 bg-rose-50/80 hover:border-rose-400 dark:border-rose-500/40 dark:bg-rose-950/35 dark:hover:border-rose-400/70'
      : 'border-slate-200 bg-white hover:border-blue-400 dark:border-gray-800 dark:bg-gray-900/60 dark:hover:border-blue-400/70';
    const dotCls = isOff ? 'bg-rose-500' : 'bg-emerald-500';
    const statusTxt = isOff ? 'OFFLINE' : 'ONLINE';
    const statusCls = isOff ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300';
    const metaCls = isOff ? 'text-slate-600 dark:text-rose-200/80' : 'text-slate-500 dark:text-gray-300';
    return `
      <div class="relative group rounded-lg border transition ${cardCls}">
        <button type="button" data-gw-filter="${escapeHtml(g.name)}" class="w-full text-left px-3 py-2">
          <div class="flex items-center justify-between gap-1.5 ${editableGw ? 'pr-14' : ''}">
            <span class="inline-flex items-center gap-1.5 text-[10px] font-extrabold ${statusCls}">
              <span class="w-2 h-2 rounded-full ${dotCls}"></span>${statusTxt}
            </span>
            <span class="text-[11px] font-extrabold text-slate-800 dark:text-gray-100 mono">${g.count} sens.</span>
          </div>
          <div class="text-[11px] font-bold text-slate-900 dark:text-gray-50 truncate mt-0.5" title="${escapeHtml(g.name)}">${escapeHtml(g.name)}</div>
          <div class="text-[10px] ${metaCls} mono truncate">${escapeHtml(g.lastCollection ? `Últ: ${formatDateDisplay(g.lastCollection)}` : (g.dyid || '—'))}</div>
        </button>
        ${editableGw ? `<div class="absolute top-1 right-1 flex gap-0.5">
          <button type="button" data-gw-edit="${escapeHtml(g.name)}" class="w-7 h-7 rounded-sm text-slate-600 dark:text-gray-300 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/60 flex items-center justify-center text-[11px] transition" title="Editar gateway ${escapeHtml(g.name)}" aria-label="Editar gateway ${escapeHtml(g.name)}"><i class="fa-solid fa-pen"></i></button>
          <button type="button" data-gw-delete="${escapeHtml(g.name)}" class="w-7 h-7 rounded-sm text-slate-600 dark:text-gray-300 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 flex items-center justify-center text-[12px] transition" title="Eliminar gateway ${escapeHtml(g.name)}" aria-label="Eliminar gateway ${escapeHtml(g.name)}"><i class="fa-solid fa-xmark"></i></button>
        </div>` : ''}
      </div>
    `;
  }).join('');

  grid.querySelectorAll('button[data-gw-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sel = document.getElementById('gatewayFilter');
      if (!sel) return;
      const val = btn.dataset.gwFilter;
      sel.value = sel.value === val ? 'ALL' : val;
      renderTable();
    });
  });

  grid.querySelectorAll('button[data-gw-edit]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = list.find((x) => x.name === btn.dataset.gwEdit);
      if (g && canEdit()) editarGateway(g);
    });
  });

  grid.querySelectorAll('button[data-gw-delete]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const gwName = btn.dataset.gwDelete;
      if (!gwName || !canEdit()) return;
      const targetNorm = gwName.trim().toUpperCase();
      const sensorsAfectados = sensorsList.filter((s) => {
        const g = String(s.gatewayAsociado || '').trim();
        if (!g || g === 'N/A') return false;
        return g.split('/').map((x) => x.trim().toUpperCase()).includes(targetNorm);
      });
      const ok = await confirmAction({
        title: `¿Eliminar gateway ${gwName}?`,
        message: sensorsAfectados.length
          ? `Se eliminará de _gateways y se desvinculará de ${sensorsAfectados.length} sensor(es) asociados (quedarán como Sin Gateway).`
          : 'Se eliminará este gateway del registro _gateways en Firebase.',
        confirmText: 'Eliminar gateway',
        cancelText: 'Cancelar',
        tone: 'danger'
      });
      if (!ok) return;
      // Gateways de otra planta (p. ej. Pellets): permitir borrar también sus sensores.
      let borrarSensores = false;
      if (sensorsAfectados.length) {
        borrarSensores = await confirmAction({
          title: `¿Eliminar también sus ${sensorsAfectados.length} sensor(es)?`,
          message: 'Elige "Eliminar sensores también" si este gateway y sus sensores no son de MLC (por ejemplo, Planta de Pellets). Con "Solo desvincular" los sensores quedan en el inventario como Sin Gateway.',
          confirmText: 'Eliminar sensores también',
          cancelText: 'Solo desvincular',
          tone: 'danger'
        });
      }
      try {
        const patch = {};
        const gwKeys = new Set([sanitizeKey(gwName)]);
        gatewaysList.forEach((g) => {
          const n = String(g.gatewayName || '').trim().toUpperCase();
          const d = String(g.gatewayDyid || '').trim().toUpperCase();
          if ((n === targetNorm || d === targetNorm) && g._gwKey) {
            gwKeys.add(g._gwKey);
          }
        });
        gwKeys.forEach((k) => {
          if (k) patch[`_gateways/${k}`] = null;
        });
        sensorsAfectados.forEach((s) => {
          if (borrarSensores) {
            patch[s.key] = null;
            selectedSensorKeys.delete(s.key);
            return;
          }
          const restantes = String(s.gatewayAsociado || '')
            .split('/')
            .map((x) => x.trim())
            .filter((x) => x && x.toUpperCase() !== targetNorm);
          if (restantes.length) {
            patch[`${s.key}/gatewayAsociado`] = restantes.join(' / ');
          } else {
            patch[`${s.key}/gatewayAsociado`] = 'N/A';
            if (s.estadoConexion === 'EN_LINEA') {
              patch[`${s.key}/estadoConexion`] = 'SIN_GATEWAY';
            }
          }
          patch[`${s.key}/updatedAt`] = Date.now();
        });
        await update(ref(db, COLLECTION_PATH), patch);
        const sel = document.getElementById('gatewayFilter');
        if (sel && sel.value === gwName) sel.value = 'ALL';
        cargarSensoresDynamox(true);
        logAudit('eliminar_gateway', gwName, borrarSensores
          ? `Gateway y ${sensorsAfectados.length} sensores eliminados`
          : `Gateway eliminado (${sensorsAfectados.length} sensores desvinculados)`);
        toast(borrarSensores
          ? `Gateway ${gwName} y ${sensorsAfectados.length} sensor(es) eliminados.`
          : `Gateway ${gwName} eliminado.`, 'success');
      } catch (err) {
        console.error('Error eliminando gateway:', err);
        toast('No se pudo eliminar el gateway en Firebase.', 'error');
      }
    });
  });

  renderGatewaysLoadChart(list);
}

function renderGatewaysLoadChart(gwList) {
  const canvas = document.getElementById('chartGatewaysLoad');
  if (!canvas) return;
  if (!chartDisponible('dynamox-gateways', () => renderGatewaysLoadChart(gwList))) return;
  if (chartGwInst) {
    chartGwInst.destroy();
    chartGwInst = null;
  }
  const top = gwList.slice(0, 8);
  const scale = uiScale();
  const cs = getComputedStyle(document.documentElement);
  const cssVar = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  const cAccent = cssVar('--mp-accent', '#06b6d4');
  const cCrit = cssVar('--status-crit', '#ef4444');
  const cMuted = cssVar('--mp-text-muted', '#94a3b8');
  const cGrid = cssVar('--mp-border', 'rgba(255, 255, 255, 0.08)');
  chartGwInst = new window.Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: top.map((g) => g.name.replace(/^\[MLC\]\s*/i, '').slice(0, 22)),
      datasets: [{
        label: 'Sensores',
        data: top.map((g) => g.count),
        backgroundColor: top.map((g) => (g.connectivity === 'offline' ? cCrit : cAccent)),
        borderRadius: 4
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      devicePixelRatio: Math.max(2, window.devicePixelRatio || 1),
      plugins: { legend: { display: false } },
      scales: {
        x: { beginAtZero: true, ticks: { color: cMuted, font: { size: 10 * scale }, precision: 0 }, grid: { color: cGrid } },
        y: { ticks: { color: cMuted, font: { size: 10 * scale } }, grid: { color: cGrid } }
      }
    }
  });
}

function renderCharts() {
  if (!chartDisponible('dynamox-graficos', () => renderCharts())) return;
  const scale = uiScale();

  // 1. Cobertura por Área
  const areaCanvas = document.getElementById('chartAreaCoverage');
  if (areaCanvas) {
    if (chartAreaInst) {
      chartAreaInst.destroy();
      chartAreaInst = null;
    }
    const byArea = new Map();
    sensorsList.forEach((s) => {
      const a = s.area || 'PLANTA';
      if (!byArea.has(a)) byArea.set(a, { online: 0, manual: 0 });
      if (s.estadoConexion === 'EN_LINEA') byArea.get(a).online += 1;
      else byArea.get(a).manual += 1;
    });
    const areas = Array.from(byArea.entries())
      .sort((a, b) => (b[1].online + b[1].manual) - (a[1].online + a[1].manual))
      .slice(0, 8);

    const cs = getComputedStyle(document.documentElement);
    const cssVar = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    const cOk = cssVar('--status-ok', '#10b981');
    const cWarn = cssVar('--status-warn', '#f59e0b');
    const cMuted = cssVar('--mp-text-muted', '#94a3b8');
    const cGrid = cssVar('--mp-border', 'rgba(255, 255, 255, 0.08)');

    chartAreaInst = new window.Chart(areaCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: areas.map(([a]) => a),
        datasets: [
          { label: 'En Línea', data: areas.map(([, v]) => v.online), backgroundColor: cOk, borderRadius: 3 },
          { label: 'Manual', data: areas.map(([, v]) => v.manual), backgroundColor: cWarn, borderRadius: 3 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: Math.max(2, window.devicePixelRatio || 1),
        plugins: { legend: { position: 'bottom', labels: { color: cMuted, boxWidth: 10, font: { size: 10 * scale } } } },
        scales: {
          x: { stacked: true, ticks: { color: cMuted, font: { size: 10 * scale } }, grid: { color: cGrid } },
          y: { stacked: true, beginAtZero: true, ticks: { color: cMuted, font: { size: 10 * scale }, precision: 0 }, grid: { color: cGrid } }
        }
      }
    });
  }

  // 2. Salud de Batería
  const batCanvas = document.getElementById('chartBatteryHealth');
  if (batCanvas) {
    if (chartBatInst) {
      chartBatInst.destroy();
      chartBatInst = null;
    }
    const buckets = { '91-100%': 0, '71-90%': 0, '51-70%': 0, '≤ 50%': 0, 'Sin estado': 0 };
    sensorsList.forEach((s) => {
      if (s.nivelBateria === null) buckets['Sin estado'] += 1;
      else if (s.nivelBateria >= 91) buckets['91-100%'] += 1;
      else if (s.nivelBateria >= 71) buckets['71-90%'] += 1;
      else if (s.nivelBateria >= 51) buckets['51-70%'] += 1;
      else buckets['≤ 50%'] += 1;
    });

    const cs = getComputedStyle(document.documentElement);
    const cssVar = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    const cOk = cssVar('--status-ok', '#10b981');
    const cAccent = cssVar('--mp-accent', '#06b6d4');
    const cWarn = cssVar('--status-warn', '#f59e0b');
    const cCrit = cssVar('--status-crit', '#ef4444');
    const cNeutral = cssVar('--status-neutral', '#64748b');
    const cMuted = cssVar('--mp-text-muted', '#94a3b8');
    const cSurface = cssVar('--mp-surface', '#111827');

    chartBatInst = new window.Chart(batCanvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: Object.keys(buckets),
        datasets: [{
          data: Object.values(buckets),
          backgroundColor: [cOk, cAccent, cWarn, cCrit, cNeutral],
          borderColor: cSurface,
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: Math.max(2, window.devicePixelRatio || 1),
        cutout: '58%',
        plugins: {
          legend: { position: 'right', labels: { color: cMuted, boxWidth: 10, font: { size: 10 * scale } } }
        }
      }
    });
  }
}

function updateLastPackBadge() {
  const el = document.getElementById('lastPackBadge');
  const headerEl = document.getElementById('ultimaActualizacionExcelBadge');
  const info = resolverUltimaActualizacionExcel({
    metaPack,
    importaciones: historialImportacionesDynamox,
    sensores: sensorsList
  });

  const tooltipPartes = [];
  if (info && info.archivoNombre) tooltipPartes.push(`Archivo: ${info.archivoNombre}`);
  if (info && info.usuario) tooltipPartes.push(`Por: ${info.usuario}`);
  if (info && info.ultimaDescargaIso) tooltipPartes.push(`Última descarga en datos: ${fechaCL(info.ultimaDescargaIso)}`);
  const tooltip = tooltipPartes.length
    ? `Última actualización mediante Excel importado · ${tooltipPartes.join(' · ')}`
    : 'Última actualización mediante Excel importado';

  if (info && info.timestamp) {
    const texto = fechaHoraCL(info.timestamp);
    if (headerEl) {
      headerEl.innerHTML = `<i class="fa-regular fa-clock text-blue-700 dark:text-blue-400" aria-hidden="true"></i><span>Últ. act. Excel: ${escapeHtml(texto)}</span>`;
      headerEl.title = tooltip;
      headerEl.classList.remove('hidden');
    }
    if (el) {
      el.innerHTML = `<i class="fa-regular fa-clock text-blue-600 dark:text-blue-400 mr-1" aria-hidden="true"></i>Últ. Excel: ${escapeHtml(texto)}`;
      el.title = tooltip;
      el.classList.remove('hidden');
    }
    return;
  }

  if (info && info.ultimaDescargaIso) {
    const texto = fechaCL(info.ultimaDescargaIso);
    if (headerEl) {
      headerEl.innerHTML = `<i class="fa-regular fa-clock text-blue-700 dark:text-blue-400" aria-hidden="true"></i><span>Últ. dato Excel: ${escapeHtml(texto)}</span>`;
      headerEl.title = tooltip;
      headerEl.classList.remove('hidden');
    }
    if (el) {
      el.innerHTML = `<i class="fa-regular fa-clock text-blue-600 dark:text-blue-400 mr-1" aria-hidden="true"></i>Últ. dato: ${escapeHtml(texto)}`;
      el.title = tooltip;
      el.classList.remove('hidden');
    }
    return;
  }

  if (headerEl) {
    if (importacionesConsultadas) {
      headerEl.innerHTML = `<i class="fa-regular fa-clock text-blue-700 dark:text-blue-400" aria-hidden="true"></i><span>Últ. act. Excel: Sin registro</span>`;
      headerEl.title = 'No se encontraron importaciones de Excel registradas para Dynamox';
      headerEl.classList.remove('hidden');
    } else {
      headerEl.classList.add('hidden');
    }
  }
  if (el) {
    el.classList.add('hidden');
  }
}

async function cargarUltimaImportacionDynamox() {
  try {
    const q = query(ref(db, NODE_IMPORTACIONES), orderByChild('modulo'), equalTo('dynamox'), limitToLast(15));
    const snap = await get(q);
    historialImportacionesDynamox = snap.exists() ? Object.values(snap.val() || {}) : [];
  } catch (err) {
    console.warn('No se pudo leer el historial de importaciones Dynamox:', err);
  } finally {
    importacionesConsultadas = true;
    updateLastPackBadge();
  }
}

function renderGapModalList() {
  const body = document.getElementById('gapModalBody');
  if (!body) return;
  const q = (document.getElementById('gapSearchInput')?.value || '').trim().toUpperCase();
  const sensorizedMhSet = new Set(sensorsList.map((s) => s.tagEquipo).filter((t) => MH_TAG_RE.test(t)));

  const byArea = new Map();
  let totalMissing = 0;
  Object.entries(AREA_BY_EQUIPMENT).forEach(([mh, area]) => {
    if (!MH_TAG_RE.test(mh)) return;
    if (sensorizedMhSet.has(mh)) return;
    if (q && !mh.includes(q) && !String(area).toUpperCase().includes(q)) return;
    if (!byArea.has(area)) byArea.set(area, []);
    byArea.get(area).push(mh);
    totalMissing += 1;
  });

  setText('gapModalSubtitle', `${totalMissing} equipo(s) MH del catálogo de ciclos sin sensores Dynamox instalados`);

  if (!totalMissing) {
    body.innerHTML = '<p class="text-xs text-slate-500 py-6 text-center">No hay equipos pendientes para el filtro ingresado.</p>';
    return;
  }

  const areas = Array.from(byArea.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  body.innerHTML = areas.map(([area, mhs]) => {
    mhs.sort();
    const pills = mhs.map((mh) => `
      <a href="./mapa-planta.html?mh=${encodeURIComponent(mh)}" class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-indigo-400 text-[11px] font-bold text-slate-700 mono transition" title="Ver ${escapeHtml(mh)} en Mapa de Planta">
        <span>${escapeHtml(mh)}</span>
        <i class="fa-solid fa-map-location-dot text-[9px] text-sky-600"></i>
      </a>
    `).join('');
    return `
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-extrabold text-slate-800 mono">${escapeHtml(area)}</span>
          <span class="text-[11px] font-bold text-indigo-700 mono">${mhs.length} equipos sin Dynamox</span>
        </div>
        <div class="flex flex-wrap gap-1.5">${pills}</div>
      </div>
    `;
  }).join('');
}

function openGapModal() {
  const input = document.getElementById('gapSearchInput');
  if (input) input.value = '';
  renderGapModalList();
  document.getElementById('gapModal')?.classList.remove('hidden');
}

function renderAll() {
  populateAreaSelectors();
  populateGatewaySelector();
  updateKpis();
  updateLastPackBadge();
  renderCharts();
  renderGatewaysPanel();
  renderTable();
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(val);
}

// ============================================================================
// FIREBASE: SUSCRIPCIÓN Y ACCIONES INDIVIDUALES
// ============================================================================

const CLAVE_SENSORES_DYNAMOX = 'rtdb_sensores_dynamox';
let aplicarSensoresDynamox = () => {};
let errorSensoresDynamox = () => {};

async function cargarSensoresDynamox(forzar) {
  const badge = document.getElementById('syncStatusBadge');
  const conBadge = (raw) => {
    aplicarSensoresDynamox(raw || {});
    if (badge) badge.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-600"></i><span>Sincronizado con Firebase</span>';
  };
  if (!forzar) {
    return leerConCache({
      clave: CLAVE_SENSORES_DYNAMOX,
      consulta: ref(db, COLLECTION_PATH),
      ttlMs: TTL_LECTURA.sensoresDynamox,
      alRecibir: (val) => conBadge(val),
      alError: (err) => errorSensoresDynamox(err)
    });
  }
  try {
    const snap = await get(ref(db, COLLECTION_PATH));
    const raw = snap.val() || {};
    conBadge(raw);
    guardarInstantanea(CLAVE_SENSORES_DYNAMOX, raw).catch(() => {});
  } catch (err) {
    errorSensoresDynamox(err);
  }
}

function subscribeToFirebase() {
  if (firebaseSubscribed) return;
  firebaseSubscribed = true;

  const badge = document.getElementById('syncStatusBadge');
  aplicarSensoresDynamox = (raw) => {
    sensorsMap = raw;
    gatewaysList = raw._gateways && typeof raw._gateways === 'object'
      ? Object.entries(raw._gateways)
        .filter(([, g]) => g && typeof g === 'object')
        .map(([k, g]) => ({ ...g, _gwKey: k }))
      : [];
    metaPack = raw._meta_pack && typeof raw._meta_pack === 'object' ? raw._meta_pack : null;
    sensorsList = Object.entries(raw)
      .filter(([key, val]) => !key.startsWith('_') && val && typeof val === 'object')
      .map(([key, val]) => normalizeSensorRecord(key, val));

    if (badge) {
      badge.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-600"></i><span>Sincronizado con Firebase</span>';
    }
    renderAll();
  };
  errorSensoresDynamox = (error) => {
    console.error('Error leyendo sensores Dynamox:', error);
    const errDetail = (error && (error.code || error.message)) ? ` (${error.code || error.message})` : '';
    if (badge) {
      badge.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-rose-600"></i><span>Error Firebase${escapeHtml(errDetail)}</span>`;
    }
    const tbody = document.getElementById('sensorsTableBody');
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="10" class="py-10 px-4 text-center text-rose-700">
            <i class="fa-solid fa-triangle-exclamation mr-2"></i>
            <strong>No se pudo cargar el inventario desde Firebase${escapeHtml(errDetail)}.</strong>
            <div class="text-[11px] text-slate-500 mt-1">Verifica tu conexión o que las reglas de <code class="mono">moncon_sensores_dynamox_v1</code> en <code class="mono">firebase-rules.json</code> estén publicadas en Firebase console.</div>
          </td>
        </tr>
      `;
    }
    toast('No se pudo leer el nodo de sensores Dynamox. Verifica las reglas publicadas en Firebase Console.', 'error');
  };
  // Inventario con copia local de 15 min compartida con Ciclos (antes: onValue al nodo
  // completo en cada visita). Tras cada escritura de esta página se vuelve a leer.
  cargarSensoresDynamox(false);
  cargarUltimaImportacionDynamox().catch(() => {});

  // Suscripción de solo lectura a hallazgos activos para cruce por MH.
  // #12: solo estado == ACTIVO (índice "estado" ya publicado), no el nodo completo.
  escuchar(() => onValue(query(ref(db, HALLAZGOS_PATH), orderByChild('estado'), equalTo(ESTADO_HALLAZGO_ACTIVO)), (snap) => {
    const rawH = snap.val() || {};
    const counts = {};
    Object.values(rawH).forEach((h) => {
      if (!h || typeof h !== 'object') return;
      const estado = String(h.estado || h.status || '').trim().toUpperCase();
      if (estado === 'CERRADO' || estado === 'RESUELTO' || estado === 'COMPLETADO' || estado === 'ELIMINADO') return;
      const mh = String(h.equipo || '').trim().toUpperCase();
      if (!MH_TAG_RE.test(mh)) return;
      counts[mh] = (counts[mh] || 0) + 1;
    });
    activeFindingsByMh = counts;
    if (sensorsList.length) renderTable();
  }, () => {}));
}

async function markDownloadedToday(key) {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }
  const sensor = sensorsList.find((s) => s.key === key);
  if (!sensor) return;

  const today = todayLocalISO();
  try {
    await update(ref(db, `${COLLECTION_PATH}/${key}`), {
      fechaUltimaDescarga: today,
      updatedAt: Date.now(),
      updatedBy: (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) || ''
    });
    cargarSensoresDynamox(true);
    logAudit('descarga_hoy', `${sensor.tagEquipo} · ${sensor.idSensor}`, `Fecha última descarga actualizada a ${formatDateDisplay(today)}`);
    toast(`Descarga registrada hoy (${formatDateDisplay(today)}) para ${sensor.tagEquipo} · ${sensor.idSensor}.`, 'success');
  } catch (err) {
    console.error('Error registrando descarga hoy:', err);
    toast('No se pudo actualizar la fecha de descarga en Firebase.', 'error');
  }
}

async function deleteSensor(key) {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }
  const sensor = sensorsList.find((s) => s.key === key);
  if (!sensor) return;

  const ok = await confirmAction({
    title: `¿Eliminar sensor ${sensor.idSensor}?`,
    message: `Se quitará el registro del equipo ${sensor.tagEquipo} (${sensor.puntoMedicion || 'sin punto'}) del inventario Dynamox.`,
    confirmText: 'Eliminar sensor',
    cancelText: 'Cancelar',
    tone: 'danger'
  });
  if (!ok) return;

  try {
    await remove(ref(db, `${COLLECTION_PATH}/${key}`));
    cargarSensoresDynamox(true);
    logAudit('eliminar', `${sensor.tagEquipo} · ${sensor.idSensor}`, `Eliminado de área ${sensor.area}`);
    toast(`Sensor ${sensor.idSensor} eliminado.`, 'success');
  } catch (err) {
    console.error('Error eliminando sensor:', err);
    toast('No se pudo eliminar el sensor en Firebase.', 'error');
  }
}

async function deleteSensorsBatch(keys, motivoLabel, vaciarTodo = false) {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }
  const uniqueKeys = Array.from(new Set(keys)).filter(Boolean);
  if (!uniqueKeys.length) return;

  const ok = await confirmAction({
    title: vaciarTodo ? `¿Vaciar inventario (${uniqueKeys.length} sensores)?` : `¿Eliminar ${uniqueKeys.length} sensores?`,
    message: vaciarTodo
      ? 'Se eliminarán todos los sensores y gateways registrados en el inventario Dynamox de esta vista.'
      : `Se eliminarán ${uniqueKeys.length} registros (${motivoLabel}) del inventario Dynamox en Firebase.`,
    confirmText: `Eliminar ${uniqueKeys.length}`,
    cancelText: 'Cancelar',
    tone: 'danger'
  });
  if (!ok) return;

  try {
    const CHUNK = 400;
    for (let i = 0; i < uniqueKeys.length; i += CHUNK) {
      const patch = {};
      uniqueKeys.slice(i, i + CHUNK).forEach((k) => { patch[k] = null; });
      if (vaciarTodo && i === 0) {
        patch._gateways = null;
        patch._meta_pack = null;
      }
      await update(ref(db, COLLECTION_PATH), patch);
    }
    uniqueKeys.forEach((k) => selectedSensorKeys.delete(k));
    cargarSensoresDynamox(true);
    logAudit('eliminar_lote', `${uniqueKeys.length} sensores`, motivoLabel);
    toast(`${uniqueKeys.length} sensores eliminados correctamente.`, 'success');
  } catch (err) {
    console.error('Error eliminando sensores en lote:', err);
    toast('No se pudieron eliminar los sensores en Firebase.', 'error');
  }
}

function openSensorModal(key = null) {
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }
  const form = document.getElementById('sensorForm');
  const title = document.getElementById('sensorModalTitle');
  form.reset();

  if (key) {
    const s = sensorsList.find((item) => item.key === key);
    if (!s) return;
    if (window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
      window.MonconUI.marcarEdicion(s.idSensor);
    }
    title.textContent = `Editar Sensor · ${s.idSensor}`;
    document.getElementById('fRecordKey').value = s.key;
    document.getElementById('fTagEquipo').value = s.tagEquipo;
    document.getElementById('fNombreEquipo').value = s.nombreEquipo;
    ensureAreaOption(s.area);
    document.getElementById('fArea').value = s.area;
    document.getElementById('fSubArea').value = s.subArea;
    document.getElementById('fIdSensor').value = s.idSensor;
    document.getElementById('fModeloSensor').value = s.modeloSensor;
    document.getElementById('fPuntoMedicion').value = s.puntoMedicion;
    document.getElementById('fEstadoConexion').value = s.estadoConexion;
    document.getElementById('fGatewayAsociado').value = s.gatewayAsociado;
    document.getElementById('fFechaUltimaDescarga').value = s.fechaUltimaDescarga;
    document.getElementById('fNivelBateria').value = s.nivelBateria !== null ? String(s.nivelBateria) : '';
    document.getElementById('fObservaciones').value = s.observaciones;
  } else {
    title.textContent = 'Nuevo Sensor Dynamox';
    document.getElementById('fRecordKey').value = '';
    document.getElementById('fModeloSensor').value = 'DynaLogger TcA+';
    document.getElementById('fEstadoConexion').value = 'SIN_GATEWAY';
    document.getElementById('fGatewayAsociado').value = 'N/A';
    document.getElementById('fFechaUltimaDescarga').value = todayLocalISO();
    document.getElementById('fNivelBateria').value = '100';
  }

  document.getElementById('sensorModal').classList.remove('hidden');
  document.getElementById('fTagEquipo').focus();
}

function ensureAreaOption(areaCode) {
  const sel = document.getElementById('fArea');
  if (!sel || !areaCode) return;
  const exists = Array.from(sel.options).some((opt) => opt.value === areaCode);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = areaCode;
    opt.textContent = areaCode;
    sel.appendChild(opt);
  }
}

async function handleSensorFormSubmit(event) {
  event.preventDefault();
  if (!canEdit()) {
    toast('Tu perfil es de solo lectura.', 'warning');
    return;
  }

  const oldKey = document.getElementById('fRecordKey').value.trim();
  const tagEquipo = document.getElementById('fTagEquipo').value.trim().toUpperCase();
  const nombreEquipo = document.getElementById('fNombreEquipo').value.trim();
  const area = document.getElementById('fArea').value.trim().toUpperCase();
  const subArea = document.getElementById('fSubArea').value.trim();
  const idSensor = document.getElementById('fIdSensor').value.trim().toUpperCase();
  const modeloSensor = document.getElementById('fModeloSensor').value.trim() || 'DynaLogger TcA+';
  const puntoMedicion = document.getElementById('fPuntoMedicion').value.trim();
  const estadoConexion = normalizeConexion(document.getElementById('fEstadoConexion').value);
  let gatewayAsociado = document.getElementById('fGatewayAsociado').value.trim();
  const fechaUltimaDescarga = parseFlexibleDate(document.getElementById('fFechaUltimaDescarga').value);
  const nivelBateria = parseBattery(document.getElementById('fNivelBateria').value);
  const observaciones = document.getElementById('fObservaciones').value.trim();

  if (!tagEquipo || !idSensor || !area || !puntoMedicion) {
    toast('Completa los campos obligatorios: TAG equipo, área, ID sensor y punto de medición.', 'error');
    return;
  }

  if (estadoConexion === 'SIN_GATEWAY' || isEmptyGatewayValue(gatewayAsociado)) {
    gatewayAsociado = 'N/A';
  }

  const newKey = sanitizeKey(idSensor);
  if (!newKey) {
    toast('El ID / serie del sensor no es válido.', 'error');
    return;
  }

  const payload = {
    tagEquipo,
    nombreEquipo,
    area,
    subArea,
    idSensor,
    modeloSensor,
    puntoMedicion,
    estadoConexion,
    gatewayAsociado,
    fechaUltimaDescarga,
    nivelBateria,
    observaciones,
    updatedAt: Date.now(),
    updatedBy: (window.MonconAuth && window.MonconAuth.profile && window.MonconAuth.profile.nombre) || ''
  };

  try {
    const batch = { [newKey]: payload };
    if (oldKey && oldKey !== newKey) {
      batch[oldKey] = null;
    }
    await update(ref(db, COLLECTION_PATH), batch);
    cargarSensoresDynamox(true);
    logAudit(oldKey ? 'editar' : 'crear', `${tagEquipo} · ${idSensor}`, `${area} · ${estadoConexion} · Bat: ${nivelBateria ?? '—'}%`);
    closeModal('sensorModal');
    toast(oldKey ? `Sensor ${idSensor} actualizado.` : `Sensor ${idSensor} agregado al inventario.`, 'success');
  } catch (err) {
    console.error('Error guardando sensor:', err);
    toast('No se pudo guardar el sensor en Firebase. Revisa los permisos.', 'error');
  }
}

// ============================================================================
// EXPORTACIÓN: HOJA DE RUTA PDF (js/pdf-report.js) Y CSV
// ============================================================================

async function exportInformeTecnicoPdf() {
  if (!sensorsList.length) {
    toast('No hay sensores cargados para generar el Informe Técnico.', 'warning');
    return;
  }

  const total = sensorsList.length;
  const uniqueTags = new Set(sensorsList.map((s) => s.tagEquipo).filter(Boolean)).size;
  const enLinea = sensorsList.filter((s) => s.estadoConexion === 'EN_LINEA').length;
  const sinGw = sensorsList.filter((s) => s.estadoConexion === 'SIN_GATEWAY').length;
  const alDia = sensorsList.filter((s) => s.sync.code === 'VERDE').length;
  const criticos = sensorsList.filter((s) => s.sync.code === 'ROJO').length;
  const batAlerta = sensorsList.filter((s) => s.nivelBateria === null || s.nivelBateria <= 50);
  const ciclosMhSet = new Set(Object.keys(AREA_BY_EQUIPMENT).filter((k) => MH_TAG_RE.test(k)));
  const sensorizedMhSet = new Set(sensorsList.map((s) => s.tagEquipo).filter((t) => MH_TAG_RE.test(t)));
  let ciclosConDynamox = 0;
  sensorizedMhSet.forEach((mh) => {
    if (ciclosMhSet.has(mh)) ciclosConDynamox += 1;
  });
  const ciclosTotal = ciclosMhSet.size;
  const avancePct = ciclosTotal ? Math.round((ciclosConDynamox / ciclosTotal) * 100) : 0;
  const gwTotal = gatewaysList.length;
  const gwOnline = gatewaysList.filter((g) => g.connectivity !== 'offline').length;
  const gwOffline = gwTotal - gwOnline;

  const now = new Date();
  // Formato común de reportes (js/formato-cl.js): dd-mm-aaaa y referencia aaaammdd.
  const stamp = fechaCL(now);
  const refFecha = fechaRef(now);
  const identidad = CONFIG_PLANTA.identidad || {};

  // Tabla 1: Resumen por Área
  const byArea = new Map();
  sensorsList.forEach((s) => {
    const a = s.area || 'PLANTA';
    if (!byArea.has(a)) byArea.set(a, { tags: new Set(), total: 0, online: 0, manual: 0, crit: 0, bat: 0 });
    const row = byArea.get(a);
    row.tags.add(s.tagEquipo);
    row.total += 1;
    if (s.estadoConexion === 'EN_LINEA') row.online += 1;
    else row.manual += 1;
    if (s.sync.code === 'ROJO') row.crit += 1;
    if (s.nivelBateria === null || s.nivelBateria <= 50) row.bat += 1;
  });
  const areaSorted = Array.from(byArea.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const areaRows = areaSorted.map(([a, v]) => [
    a,
    String(v.tags.size),
    String(v.total),
    `${v.online} (${Math.round((v.online / v.total) * 100)}%)`,
    String(v.manual),
    String(v.crit),
    String(v.bat)
  ]);

  // Tabla 2: Red de Gateways
  const gwRows = gatewaysList
    .slice()
    .sort((a, b) => ((a.connectivity === 'offline' ? 0 : 1) - (b.connectivity === 'offline' ? 0 : 1)) || (b.spotCount || 0) - (a.spotCount || 0))
    .map((g) => [
      g.gatewayName || g.gatewayDyid || '—',
      g.gatewayDyid || '—',
      g.connectivity === 'offline' ? 'OFFLINE' : 'ONLINE',
      fechaCL(g.lastCollection || g.lastConnectivity || ''),
      String(g.spotCount || 0)
    ]);
  const gwHighlight = gatewaysList
    .slice()
    .sort((a, b) => ((a.connectivity === 'offline' ? 0 : 1) - (b.connectivity === 'offline' ? 0 : 1)) || (b.spotCount || 0) - (a.spotCount || 0))
    .map((g) => (g.connectivity === 'offline' ? 'critical' : null));

  // Tabla 3: Sensores con batería ≤ 50% o sin estado
  const batRows = batAlerta.slice(0, 60).map((s) => [
    s.area,
    s.tagEquipo,
    s.idSensor,
    s.puntoMedicion || '—',
    s.nivelBateria !== null ? `${s.nivelBateria}%` : 'Sin estado',
    s.estadoConexion === 'EN_LINEA' ? s.gatewayAsociado : 'Manual',
    fechaCL(s.fechaUltimaDescarga)
  ]);

  const sections = [
    {
      heading: '1. Resumen Consolidado de Cobertura por Área',
      note: 'Distribución de sensores instalados, telemetría automática (En Línea), descarga manual, atrasos > 15 días y alertas de batería.',
      table: {
        headers: ['Área', 'Equipos MH', 'Sensores', 'En Línea (%)', 'Manual', 'Atraso >15d', 'Bat. ≤50%/S.E.'],
        rows: areaRows
      }
    }
  ];

  // Incrustar gráficos actuales de Chart.js en el PDF
  const captureChart = (canvasId, caption) => {
    const c = document.getElementById(canvasId);
    if (!c || !c.width || !c.height) return null;
    try {
      return { dataUrl: c.toDataURL('image/png', 1.0), width: c.width, height: c.height, caption };
    } catch (e) {
      return null;
    }
  };
  const imgArea = captureChart('chartAreaCoverage', 'Cobertura de sensores Dynamox por Área (En Línea vs. Descarga Manual).');
  const imgBat = captureChart('chartBatteryHealth', 'Distribución del nivel de batería en la flota instalada.');
  const imgGw = captureChart('chartGatewaysLoad', 'Carga de sensores y estado operativo por Gateway MLC.');
  if (imgArea) sections.push({ heading: 'Gráfico · cobertura por área', image: imgArea });
  if (imgBat) sections.push({ heading: 'Gráfico · salud de batería', image: imgBat });
  if (imgGw) sections.push({ heading: 'Gráfico · carga y estado de gateways', image: imgGw });

  if (gwRows.length) {
    sections.push({
      heading: '2. Estado de la Red de Gateways MLC',
      note: 'Gateways ordenados priorizando equipos OFFLINE para gestión inmediata de conectividad.',
      table: {
        headers: ['Gateway', 'Código DyG', 'Estado', 'Últ. Colecta', 'Sensores'],
        rows: gwRows,
        highlight: gwHighlight
      }
    });
  }

  if (batRows.length) {
    sections.push({
      heading: '3. Plan de Acción · Baterías ≤ 50% o Sin Estado',
      note: 'Sensores prioritarios para revisión en terreno o recambio preventivo de batería.',
      table: {
        headers: ['Área', 'TAG', 'ID Sensor', 'Punto', 'Batería', 'Conexión', 'Últ. Desc.'],
        rows: batRows
      }
    });
  }

  try {
    await generateCorporatePdf({
      title: 'Informe técnico · estado de sensorización Dynamox',
      subtitle: subtituloPdf('Telemetría, gateways y salud de flota'),
      reference: `INF-DYN-${refFecha}`,
      status: gwOffline > 0 || criticos > 0 ? { text: 'CON OBSERVACIONES', tone: 'warning' } : { text: 'OPERACIÓN NORMAL', tone: 'normal' },
      meta: [
        { label: 'Fecha de emisión', value: stamp },
        { label: 'Equipos MH monitoreados', value: String(uniqueTags) },
        ...(() => {
          const infoAct = resolverUltimaActualizacionExcel({
            metaPack,
            importaciones: historialImportacionesDynamox,
            sensores: sensorsList
          });
          return infoAct && infoAct.timestamp
            ? [{ label: 'Últ. actualización Excel', value: fechaHoraCL(infoAct.timestamp) }]
            : [];
        })(),
        { label: 'Avance planta (vs. ciclos)', value: ciclosTotal ? `${avancePct}% aprox. (${ciclosConDynamox} de ${ciclosTotal} equipos MH en ciclos con Dynamox)` : `${uniqueTags} equipos MH`, wide: true }
      ],
      kpis: [
        { label: 'Sensores instalados', value: String(total), sub: `${uniqueTags} equipos MH`, tone: 'navy' },
        { label: 'Telemetría automática', value: `${Math.round((enLinea / total) * 100)}%`, sub: `${enLinea} En Línea · ${sinGw} Manual`, tone: 'normal' },
        { label: 'Red de Gateways', value: gwTotal ? `${gwOnline}/${gwTotal}` : 'N/A', sub: `${gwOffline} offline`, tone: gwOffline > 0 ? 'critical' : 'normal' },
        { label: 'Cumplimiento (0–7d)', value: `${Math.round((alDia / total) * 100)}%`, sub: `${criticos} atrasados >15d`, tone: criticos > 0 ? 'warning' : 'normal' }
      ],
      sections,
      fileName: nombreArchivoPdf('Dynamox-Informe-Tecnico', '', now)
    });
    logAudit('exportar_informe_pdf', `Informe_Tecnico_Dynamox_${stamp}.pdf`, `${total} sensores · ${gwOnline}/${gwTotal} GW online`);
  } catch (err) {
    console.error('Error generando informe técnico PDF:', err);
    toast('No se pudo generar el informe técnico PDF.', 'error');
  }
}

async function exportRoutePdf() {
  const filtered = getFilteredSensors();
  if (!filtered.length) {
    toast('No hay sensores visibles en la tabla para exportar.', 'warning');
    return;
  }

  const now = new Date();
  // Formato común de reportes (js/formato-cl.js): dd-mm-aaaa y referencia aaaammdd.
  const stamp = fechaCL(now);
  const refFecha = fechaRef(now);

  const areaSel = document.getElementById('areaFilter');
  const connSel = document.getElementById('conexionFilter');
  const syncSel = document.getElementById('syncFilter');
  const searchVal = (document.getElementById('searchInput')?.value || '').trim();

  const filterParts = [];
  if (areaSel && areaSel.value !== 'ALL') filterParts.push(`Área: ${areaSel.selectedOptions[0].text}`);
  if (connSel && connSel.value !== 'ALL') filterParts.push(`Estado: ${connSel.selectedOptions[0].text}`);
  if (syncSel && syncSel.value !== 'ALL') filterParts.push(`Semáforo: ${syncSel.selectedOptions[0].text}`);
  if (quickLowBattery) filterParts.push('Batería < 20%');
  if (filtroMh) filterParts.push(`Equipo: ${filtroMh}`);
  if (searchVal) filterParts.push(`Búsqueda: "${searchVal}"`);
  const filterSummary = filterParts.length ? filterParts.join(' · ') : 'Inventario completo (sin filtros)';

  const countManual = filtered.filter((s) => s.estadoConexion === 'SIN_GATEWAY').length;
  const countCrit = filtered.filter((s) => s.sync.code === 'ROJO').length;
  const countLowBat = filtered.filter((s) => s.nivelBateria !== null && s.nivelBateria < 20).length;

  let statusPill = { text: 'RUTA AL DÍA', tone: 'normal' };
  if (countCrit > 0) statusPill = { text: `${countCrit} CRÍTICOS > 15D`, tone: 'critical' };
  else if (countManual > 0 || countLowBat > 0) statusPill = { text: 'ATENCIÓN TERRENO', tone: 'warning' };

  const headers = ['TAG / Equipo', 'Área', 'Sensor / Modelo', 'Punto Medición', 'Conexión / GW', 'Últ. Desc.', 'Días', 'Bat.', 'Observaciones'];
  const widths = [2.2, 1.1, 1.8, 1.7, 1.7, 1.15, 0.75, 0.75, 2.0];
  const highlight = {};

  const rows = filtered.map((s, idx) => {
    if (s.sync.code === 'ROJO') highlight[idx] = 'critical';
    else if (s.sync.code === 'AMBAR') highlight[idx] = 'warning';

    const connLabel = (CONEXION_META[s.estadoConexion] || {}).label || s.estadoConexion;
    const gwInfo = s.estadoConexion === 'EN_LINEA' ? `${connLabel} (${s.gatewayAsociado})` : connLabel;
    const dias = s.diasTranscurridos === null ? 'S/F' : `${s.diasTranscurridos}d`;
    const bat = s.nivelBateria !== null ? `${s.nivelBateria}%` : '—';
    const equipoCell = s.nombreEquipo ? `${s.tagEquipo} - ${s.nombreEquipo}` : s.tagEquipo;
    const areaCell = s.subArea ? `${s.area} / ${s.subArea}` : s.area;
    const sensorCell = `${s.idSensor} (${s.modeloSensor})`;

    return [
      equipoCell,
      areaCell,
      sensorCell,
      s.puntoMedicion || '—',
      gwInfo,
      fechaCL(s.fechaUltimaDescarga),
      dias,
      bat,
      s.observaciones || '—'
    ];
  });

  const prefix = (CONFIG_PLANTA.operativo && CONFIG_PLANTA.operativo.prefijos && CONFIG_PLANTA.operativo.prefijos.dynamox) || 'DYN-';
  const identidad = CONFIG_PLANTA.identidad || {};

  try {
    await generateCorporatePdf({
      title: 'Hoja de ruta · sensores Dynamox',
      subtitle: subtituloPdf('Control de descargas y gateways'),
      reference: `${prefix}${refFecha}`,
      status: statusPill,
      meta: [
        { label: 'Fecha de emisión', value: stamp },
        { label: 'Sensores en ruta', value: String(filtered.length) },
        { label: 'Filtros aplicados', value: filterSummary, wide: true }
      ],
      kpis: [
        { label: 'En hoja de ruta', value: String(filtered.length), sub: 'Sensores filtrados', tone: 'navy' },
        { label: 'Sin Gateway', value: String(countManual), sub: 'Descarga manual app', tone: 'warning' },
        { label: 'Desactualizados', value: String(countCrit), sub: '> 15 días o sin fecha', tone: 'critical' },
        { label: 'Batería < 20%', value: String(countLowBat), sub: 'Cambio prioritario', tone: countLowBat > 0 ? 'critical' : 'normal' }
      ],
      sections: [
        {
          heading: 'Detalle de sensores para inspección / descarga',
          note: 'Semáforo de sincronización: Verde (0-7 días), Ámbar (8-15 días, fila destacada), Rojo (> 15 días o sin fecha, fila crítica).',
          table: { headers, rows, widths, highlight }
        }
      ],
      fileName: nombreArchivoPdf('Dynamox-Hoja-Ruta', '', now)
    });
  } catch (err) {
    console.error('Error generando PDF Dynamox:', err);
    toast('No se pudo generar la hoja de ruta PDF.', 'error');
  }
}

function exportFilteredCsv() {
  const filtered = getFilteredSensors();
  if (!filtered.length) {
    toast('No hay sensores visibles para exportar a CSV.', 'warning');
    return;
  }

  const headers = [
    'tagEquipo', 'nombreEquipo', 'area', 'subArea', 'idSensor', 'modeloSensor',
    'puntoMedicion', 'estadoConexion', 'gatewayAsociado', 'fechaUltimaDescarga',
    'diasTranscurridos', 'semaforo', 'nivelBateria', 'observaciones'
  ];

  const csvCell = (val) => `"${String(val == null ? '' : val).replace(/"/g, '""')}"`;
  const lines = [
    headers.join(';'),
    ...filtered.map((s) => [
      s.tagEquipo,
      s.nombreEquipo,
      s.area,
      s.subArea,
      s.idSensor,
      s.modeloSensor,
      s.puntoMedicion,
      s.estadoConexion,
      s.gatewayAsociado,
      formatDateDisplay(s.fechaUltimaDescarga),
      s.diasTranscurridos !== null ? s.diasTranscurridos : '',
      s.sync.code,
      s.nivelBateria !== null ? s.nivelBateria : '',
      s.observaciones
    ].map(csvCell).join(';'))
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Sensores_Dynamox_${todayLocalISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// CONTROLES, DRAG & DROP Y EVENTOS
// ============================================================================

// Aviso «Filtrado por MHxxxx» y menú «Ir a…» sobre los filtros de la tabla.
function pintarFiltroEquipoDynamox() {
  const buscador = document.getElementById('searchInput');
  const host = buscador ? (buscador.closest('.grid') || buscador.parentElement) : null;
  const aviso = montarFiltroMh(host, filtroMh, () => { filtroMh = ''; dynamoxCurrentPage = 1; renderTable(); }, { id: 'dxFiltroMh', donde: 'antes', clase: 'no-print mb-3 flex flex-wrap items-start gap-2' });
  montarIrA(aviso, filtroMh, { id: 'dxIrA', donde: 'dentro', actual: 'dynamox', clase: 'no-print' });
}

function clearAllFilters() {
  quickLowBattery = false;
  if (filtroMh) { filtroMh = ''; limpiarMhDeLaUrl(); }
  quickSinGatewayMode = false;
  const search = document.getElementById('searchInput');
  const area = document.getElementById('areaFilter');
  const gateway = document.getElementById('gatewayFilter');
  const conn = document.getElementById('conexionFilter');
  const sync = document.getElementById('syncFilter');
  const sort = document.getElementById('sortFilter');
  if (search) search.value = '';
  if (area) area.value = 'ALL';
  if (gateway) gateway.value = 'ALL';
  if (conn) conn.value = 'ALL';
  if (sync) sync.value = 'ALL';
  if (sort) sort.value = 'ATRASO_DESC';
  renderTable();
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
  if (id === 'sensorModal' && window.MonconUI && typeof window.MonconUI.marcarEdicion === 'function') {
    window.MonconUI.marcarEdicion(null);
  }
}

function bindEvents() {
  const fileInput = document.getElementById('dynamoxFileInput');
  fileInput?.addEventListener('change', (e) => {
    const files = e.target.files;
    if (files && files.length) handleSelectedFiles(files);
    e.target.value = '';
  });

  // Zona Drag & Drop
  const dropzone = document.getElementById('dynamoxDropzone');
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
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) handleSelectedFiles(files);
    });
  }

  document.getElementById('btnConfirmPackImport')?.addEventListener('click', async () => {
    if (!activePackImport || !activePackImport.rows.length) return;
    const { rows, label, stats, gateways } = activePackImport;
    const skippedTotal = (stats.skippedUnsensorized || 0) + (stats.skippedNonMh || 0) + (stats.skippedNoSerial || 0) + (stats.skippedOtraPlanta || 0);
    closeModal('packImportModal');
    await commitExcelUpsert(rows, label, skippedTotal, false, gateways, stats);
    activePackImport = null;
  });

  document.getElementById('btnDownloadSampleXlsx')?.addEventListener('click', (e) => {
    e.stopPropagation();
    downloadSampleDynamoxExcel();
  });
  document.getElementById('btnResetMapping')?.addEventListener('click', (e) => {
    e.stopPropagation();
    clearSavedMapping();
  });

  document.getElementById('btnConfirmImport')?.addEventListener('click', async () => {
    if (!activeExcelImport) return;
    const { dataRows, headers, mapping, fileName } = activeExcelImport;
    const { rows, skipped } = buildUpsertRowsFromExcel(dataRows, headers, mapping);
    if (!rows.length) {
      toast('No hay filas válidas para importar con el mapeo actual.', 'warning');
      return;
    }
    const remember = document.getElementById('rememberMappingCheck')?.checked;
    if (remember) saveMappingToStorage(mapping);
    closeModal('mappingModal');
    await commitExcelUpsert(rows, fileName, skipped, false);
    activeExcelImport = null;
  });

  document.getElementById('btnNuevoSensor')?.addEventListener('click', () => openSensorModal(null));
  document.getElementById('btnExportInformeTecnicoPdf')?.addEventListener('click', exportInformeTecnicoPdf);
  document.getElementById('btnExportPdf')?.addEventListener('click', exportRoutePdf);
  document.getElementById('btnExportCsv')?.addEventListener('click', exportFilteredCsv);

  // Filtros en vivo
  ['searchInput', 'areaFilter', 'gatewayFilter', 'conexionFilter', 'syncFilter', 'sortFilter'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const evt = id === 'searchInput' ? 'input' : 'change';
    el.addEventListener(evt, () => {
      if (id === 'conexionFilter' && el.value !== 'SIN_GATEWAY') {
        quickSinGatewayMode = false;
      }
      renderTable();
    });
  });

  // Botones de filtro rápido
  document.getElementById('quickSinGatewayBtn')?.addEventListener('click', () => {
    quickSinGatewayMode = !quickSinGatewayMode;
    const conn = document.getElementById('conexionFilter');
    const sort = document.getElementById('sortFilter');
    if (quickSinGatewayMode) {
      if (conn) conn.value = 'SIN_GATEWAY';
      if (sort) sort.value = 'ATRASO_DESC';
    } else {
      if (conn) conn.value = 'ALL';
    }
    renderTable();
  });

  document.getElementById('quickLowBatteryBtn')?.addEventListener('click', () => {
    quickLowBattery = !quickLowBattery;
    renderTable();
  });

  document.getElementById('quickCriticosBtn')?.addEventListener('click', () => {
    const sync = document.getElementById('syncFilter');
    const sort = document.getElementById('sortFilter');
    if (!sync) return;
    if (sync.value === 'ROJO') {
      sync.value = 'ALL';
    } else {
      sync.value = 'ROJO';
      if (sort) sort.value = 'ATRASO_DESC';
    }
    renderTable();
  });

  document.getElementById('clearFiltersBtn')?.addEventListener('click', clearAllFilters);

  // Tarjetas KPI clicables
  const bindKpiCard = (id, handler) => {
    const card = document.getElementById(id);
    if (!card) return;
    card.addEventListener('click', handler);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handler();
      }
    });
  };

  bindKpiCard('kpiCardTotal', clearAllFilters);
  bindKpiCard('kpiCardEnLinea', () => {
    quickSinGatewayMode = false;
    document.getElementById('conexionFilter').value = 'EN_LINEA';
    document.getElementById('syncFilter').value = 'ALL';
    renderTable();
  });
  bindKpiCard('kpiCardSinGateway', () => {
    quickSinGatewayMode = true;
    document.getElementById('conexionFilter').value = 'SIN_GATEWAY';
    document.getElementById('sortFilter').value = 'ATRASO_DESC';
    renderTable();
  });
  bindKpiCard('kpiCardCriticos', () => {
    document.getElementById('syncFilter').value = 'ROJO';
    document.getElementById('sortFilter').value = 'ATRASO_DESC';
    renderTable();
  });
  bindKpiCard('kpiCardBaterias', () => {
    quickLowBattery = !quickLowBattery;
    if (quickLowBattery) {
      document.getElementById('sortFilter').value = 'BATERIA_ASC';
    }
    renderTable();
  });
  bindKpiCard('kpiCardAvance', openGapModal);
  document.getElementById('gapSearchInput')?.addEventListener('input', debounce(renderGapModalList, 160));

  // Delegación de acciones de fila y selección múltiple
  document.getElementById('sensorsTableBody')?.addEventListener('change', (event) => {
    const chk = event.target.closest('input[data-select-key]');
    if (!chk) return;
    const key = chk.getAttribute('data-select-key');
    if (!key) return;
    if (chk.checked) selectedSensorKeys.add(key);
    else selectedSensorKeys.delete(key);
    const filtered = getFilteredSensors();
    updateBulkDeleteButtons(filtered, canEdit());
    const chkAll = document.getElementById('chkSelectAllSensors');
    if (chkAll) {
      const pageKeys = Array.from(document.querySelectorAll('#sensorsTableBody input[data-select-key]')).map((el) => el.getAttribute('data-select-key'));
      const checkedCount = pageKeys.filter((k) => selectedSensorKeys.has(k)).length;
      chkAll.checked = pageKeys.length > 0 && checkedCount === pageKeys.length;
      chkAll.indeterminate = checkedCount > 0 && checkedCount < pageKeys.length;
    }
  });

  document.getElementById('chkSelectAllSensors')?.addEventListener('change', (event) => {
    const checked = Boolean(event.target.checked);
    document.querySelectorAll('#sensorsTableBody input[data-select-key]').forEach((chk) => {
      const key = chk.getAttribute('data-select-key');
      if (!key) return;
      chk.checked = checked;
      if (checked) selectedSensorKeys.add(key);
      else selectedSensorKeys.delete(key);
    });
    updateBulkDeleteButtons(getFilteredSensors(), canEdit());
  });

  document.getElementById('btnDeleteSelected')?.addEventListener('click', () => {
    deleteSensorsBatch(Array.from(selectedSensorKeys), 'selección manual', false);
  });

  document.getElementById('btnDeleteFiltered')?.addEventListener('click', () => {
    const filtered = getFilteredSensors();
    const vaciarTodo = !hasActiveFilters() && filtered.length === sensorsList.length;
    deleteSensorsBatch(
      filtered.map((s) => s.key),
      vaciarTodo ? 'vaciar inventario completo' : 'filtros activos',
      vaciarTodo
    );
  });

  document.getElementById('sensorsTableBody')?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const { action, key } = btn.dataset;
    if (action === 'download-today') markDownloadedToday(key);
    else if (action === 'edit') openSensorModal(key);
    else if (action === 'delete') deleteSensor(key);
  });

  // Formulario modal sensor
  document.getElementById('sensorForm')?.addEventListener('submit', handleSensorFormSubmit);
  document.getElementById('btnSetDateToday')?.addEventListener('click', () => {
    document.getElementById('fFechaUltimaDescarga').value = todayLocalISO();
  });

  // Autocompletado de área al ingresar TAG MH conocido
  document.getElementById('fTagEquipo')?.addEventListener('change', (e) => {
    const tag = e.target.value.trim().toUpperCase();
    const mappedArea = AREA_BY_EQUIPMENT[tag];
    if (mappedArea) {
      ensureAreaOption(mappedArea);
      const areaSel = document.getElementById('fArea');
      if (areaSel && !areaSel.value) areaSel.value = mappedArea;
    }
  });

  // Ajuste automático de gateway al cambiar estado de conexión
  document.getElementById('fEstadoConexion')?.addEventListener('change', (e) => {
    const gwInput = document.getElementById('fGatewayAsociado');
    if (!gwInput) return;
    if (e.target.value === 'SIN_GATEWAY') {
      gwInput.value = 'N/A';
    } else if (e.target.value === 'EN_LINEA' && isEmptyGatewayValue(gwInput.value)) {
      gwInput.value = '';
    }
  });

  // Cerrar modales con botón, backdrop o Escape
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  ['sensorModal', 'mappingModal', 'packImportModal', 'gapModal'].forEach((id) => {
    const modal = document.getElementById(id);
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(id);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal('sensorModal');
      closeModal('mappingModal');
      closeModal('packImportModal');
      closeModal('gapModal');
    }
  });
}

// ============================================================================
// ARRANQUE SEGURO (espera moncon-auth-ready según AGENTS.md)
// ============================================================================

populateStaticSelectors();
bindEvents();

if (window.MonconAuth && window.MonconAuth.user) {
  subscribeToFirebase();
} else {
  document.addEventListener('moncon-auth-ready', () => {
    subscribeToFirebase();
  }, { once: true });
}
