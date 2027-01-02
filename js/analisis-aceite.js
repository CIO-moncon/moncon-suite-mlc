// ============================================================================
// Análisis de Aceite (Tribología y Tendencias) — MONCON Suite
// Lee el formato histórico multi-hoja de Excel (ej. A52-AH2705, A52-RE2705),
// calcula variaciones (▲ / ▼) por variable vs. muestra anterior válida,
// evalúa límites y genera diagnóstico automático de desgaste/contaminación.
// ============================================================================

import { leerMhDeUrl } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { montarIrA } from './enlaces-equipo.js?v=2027-01-01v2';
import { db, ref, onValue, set, get, update, query, orderByChild, equalTo } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { ensureXLSX, chartDisponible } from './vendor-loader.js?v=2026-12-30v1';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2026-12-31v2';
import { fechaCL, fechaRef, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import { analizarConPancha, getMensajeFalloTotal } from './pancha-router.js?v=2026-12-30v2';
import {
  calcularSha256Hex,
  verificarArchivoDuplicado,
  llaveAceite,
  normalizarFechaIso,
  prepararVistaPreviaIncremental,
  ejecutarImportacionIncremental,
  construirResumenEquipoPatch,
  textoResumenImportacion
} from './import-incremental.js?v=2026-12-30v2';
import { confirmarVistaPreviaIncremental } from './import-ui.js?v=2026-12-30v2';
import { leerConCache, TTL_LECTURA } from './rtdb-lectura.js?v=2026-12-30v2';
import { guardarInstantanea } from './cache-local.js?v=2026-12-22j';
import { parsearTextoInformeAceite } from './aceite-ocr.js?v=2026-12-18a';
import { leerTextoPdf, extraerValoresDeTexto } from './aceite-pdf.js?v=2026-12-30v1';
import { registrarArchivoSubido, abrirArchivosSubidos } from './archivos-subidos.js?v=2026-12-30v1';
import { iniciarProgreso } from './progreso-carga.js?v=2026-12-28c';
import { leerLibroExcel } from './libro-excel.js?v=2026-12-28c';
import { deepClone, stripUndefined } from './utils.js?v=2026-12-22f';
import {
  extraerMhDeNombreArchivo,
  normalizarFechaFlexible,
  fechaOrdenIso,
  buscarFilaFechaMuestraAceite,
  buscarTablaVerticalAceite,
  fusionarComponenteAceite
} from './import-actualizacion-core.js?v=2026-12-30v1';
import { extraerFechasMedicionesAceite, cortesReinicioIntervenciones } from './intervenciones-core.js?v=2026-12-30v3';
import { evaluarComponenteAceite, pistasCausa } from './aceite-tendencias-core.js?v=2026-12-31m2';
import { cambiosAceiteDesdeSap, textoCambioAceite } from './aceite-cambios-sap-core.js?v=2026-12-31m1';
import { textoRulRobusto } from './rul-robusto-core.js?v=2026-12-31m1';
import { crearControladorIntervenciones } from './intervenciones-ui.js?v=2026-12-30v2';
import { enlaceCrearSeguimientoHtml } from './seguimientos-integracion-core.js?v=2027-01-01bv1';
import {
  parseLectura,
  parseNum,
  resolverLimiteVariable,
  evaluarVariableTribologia,
  evaluarMuestraTribologia,
  formatearLimiteCorto,
  contextoLimiteParaVariable
} from './tribologia-core.js?v=2026-12-31v1';

window.MonconAceiteOcr = {
  parsear: parsearTextoInformeAceite,
  async previsualizarYConfirmar(textoRaw, onConfirm) {
    const parsed = parsearTextoInformeAceite(textoRaw);
    const resumen = `ISO 4406: ${parsed.iso4406 || 'N/D'} · Fe: ${parsed.fe ?? 'N/D'} ppm · H2O: ${parsed.aguaPct ?? 'N/D'}%`;
    const ok = window.MonconUI && typeof window.MonconUI.confirm === 'function'
      ? await window.MonconUI.confirm({ title: 'Confirmar lectura OCR de aceite', message: resumen })
      : true;
    if (ok && typeof onConfirm === 'function') await onConfirm(parsed);
    return { confirmed: ok, parsed };
  }
};

const COL = CONFIG_PLANTA.firebase.colecciones;
const NODE_OIL = COL.analisisAceite || 'moncon_analisis_aceite_v1';
const NODE_OIL_V2 = COL.aceiteMuestrasV2 || 'aceite_muestras_v2';
const NODE_OIL_HUELLAS_V2 = COL.aceiteHuellasV2 || 'aceite_huellas_v2';
const NODE_SAP_V2 = COL.sapOrdenesV2 || 'sap_ordenes_v2';
const MH_RE = CONFIG_PLANTA.firebase.reglaMh.expresion || /^MH\d{3,6}[A-Z]?$/;

// Los límites normativos (bandas de viscosidad ISO 3448, ISO 4406 log2, agua ppm/%,
// alerta ASTM D7720 75% y aditivos vs línea base) viven en js/tribologia-core.js.

// Cada grupo del informe con su ícono y un acento propio (tonos neutros/fríos:
// rojo, ámbar y verde quedan reservados para los estados ISA).
const GROUP_ICONS = {
  'desgaste': { icon: 'fa-gears', color: 'text-slate-700', acento: '#475569', nota: 'Metales de desgaste' },
  'contaminaci': { icon: 'fa-droplet', color: 'text-cyan-700', acento: '#0e7490', nota: 'Ingreso de polvo, agua o refrigerante' },
  'aditivos': { icon: 'fa-flask', color: 'text-indigo-600', acento: '#4f46e5', nota: 'Paquete de aditivos del lubricante' },
  'ferro': { icon: 'fa-magnet', color: 'text-zinc-700', acento: '#52525b', nota: 'Ferrocheck / partículas ferrosas' },
  'part': { icon: 'fa-braille', color: 'text-violet-600', acento: '#7c3aed', nota: 'Conteo y tipo de partículas' },
  'iso': { icon: 'fa-filter', color: 'text-sky-700', acento: '#0369a1', nota: 'Limpieza ISO 4406' },
  'viscosidad': { icon: 'fa-temperature-half', color: 'text-slate-600', acento: '#334155', nota: 'Viscosidad' }
};

// Encabezados de grupo del informe de laboratorio. Algunos Excel los traen sin
// "Límites / L. Base" en la fila y quedaban como una variable más, mezclando
// Partículas y Ferrocheck dentro de Aditivos.
const RE_ENCABEZADO_GRUPO = /^(desgaste(\s+ppm)?|contaminaci[oó]n(\s+ppm)?|aditivos(\s+ppm)?|part[ií]culas(\s*\(.*\))?|ferro\s*check.*|ferrocheck.*|ferrograf[ií]a.*|iso(\s+4406)?|viscosidad(\s*\(.*\))?|propiedades.*|f[ií]sico\s*-?\s*qu[ií]mico.*)$/i;

/**
 * Corrige los grupos de un componente: una "variable" cuyo nombre es un
 * encabezado de grupo y que no tiene valores en ninguna muestra pasa a ser el
 * inicio de un grupo nuevo (y deja de mostrarse como fila). No toca valores.
 */
function normalizarGruposComponente(comp) {
  if (!comp || !Array.isArray(comp.variables) || comp._gruposNormalizados) return comp;
  const samples = Array.isArray(comp.samples) ? comp.samples.filter(Boolean) : Object.values(comp.samples || {});
  const tieneValor = (key) => samples.some((sm) => {
    const v = sm && sm.values ? sm.values[key] : undefined;
    return v !== undefined && v !== null && String(v).trim() !== '' && String(v).trim() !== '\u00a0';
  });
  const out = [];
  let grupoForzado = '';
  let grupoOriginalForzado = '';
  comp.variables.forEach((v) => {
    if (!v) return;
    const nombre = String(v.name || '').trim();
    if (RE_ENCABEZADO_GRUPO.test(nombre) && !v.sublabel && !tieneValor(v.key)) {
      grupoForzado = nombre;
      grupoOriginalForzado = v.group;
      return;
    }
    // El grupo forzado dura mientras el Excel no abra otro grupo propio
    if (grupoForzado && v.group === grupoOriginalForzado) out.push({ ...v, group: grupoForzado });
    else { if (v.group !== grupoOriginalForzado) grupoForzado = ''; out.push(v); }
  });
  comp.variables = out.map((v) => ({ ...v, group: bloqueAceite(v) }));
  Object.defineProperty(comp, '_gruposNormalizados', { value: true, enumerable: false });
  return comp;
}

// Siete bloques fijos del informe, siempre en este orden (pedido del usuario 2026-12-21).
const BLOQUES_ACEITE = [
  'Desgaste PPM',
  'Contaminación PPM',
  'Aditivos PPM',
  'Partículas (p/ml)',
  'ISO 4406',
  'Viscosidad',
  'Ferrocheck'
];

/** Bloque fijo al que pertenece una variable, por su nombre (y, si no basta, por el grupo del Excel). */
function bloqueAceite(v) {
  const n = String((v && v.name) || '').trim();
  const g = String((v && v.group) || '').trim();
  const t = `${n} ${(v && v.sublabel) || ''}`;
  if (/ferro\s*-?\s*check|ferrograf|\bpq\b|pq\s*index/i.test(t) || /ferro/i.test(g)) return 'Ferrocheck';
  if (/desgaste\s+(por|severo)|no\s+met[aá]lico|desconocido|part[ií]cul|p\s*\/\s*ml/i.test(n)) return 'Partículas (p/ml)';
  if (/viscosidad|\bcst\b/i.test(t)) return 'Viscosidad';
  if (/^\s*>\s*\d+/.test(n) || /iso\s*4406|c[oó]digo\s*iso/i.test(t) || /^iso/i.test(g)) return 'ISO 4406';
  if (/\((fe|cr|pb|cu|sn|al|ni|ti|ag)\)|^(fierro|hierro|cromo|plomo|cobre|esta[ñn]o|aluminio|n[ií]quel|titanio|plata)\b/i.test(n)) return 'Desgaste PPM';
  if (/\((si|b|na|v|k)\)|^(silicio|boro|sodio|vanadio|potasio)\b|agua|water|glicol|holl[ií]n/i.test(n)) return 'Contaminación PPM';
  if (/\((mg|ca|ba|p|zn|mo|mn)\)|^(magnesio|calcio|bario|f[oó]sforo|zinc|molibdeno|manganeso)\b/i.test(n)) return 'Aditivos PPM';
  if (/desgaste/i.test(g)) return 'Desgaste PPM';
  if (/contaminaci/i.test(g)) return 'Contaminación PPM';
  if (/aditivo/i.test(g)) return 'Aditivos PPM';
  if (/part[ií]cul/i.test(g)) return 'Partículas (p/ml)';
  if (/viscosidad/i.test(g)) return 'Viscosidad';
  return g || 'General';
}

let activosMap = {};
let historicoAceite = null; // copia de moncon_analisis_aceite_v1 para abrir un equipo al instante
let currentMh = '';
let componentsMap = {}; // { compId: { id, sheetName, meta, variables, samples } }
let activeCompId = '';
let activeSampleIdx = -1;
let selectedExactIndices = new Set();
let trendChart = null;
let isEditMode = false;
let editSnapshot = null;
let intervencionesCtrl = null;

const $ = (id) => document.getElementById(id);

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

function normKey(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

const MONTH_MAP = {
  ene: 1, enero: 1, jan: 1, january: 1,
  feb: 2, febrero: 2, february: 2,
  mar: 3, marzo: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6, june: 6,
  jul: 7, julio: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  sep: 9, sept: 9, septiembre: 9, september: 9,
  oct: 10, octubre: 10, october: 10,
  nov: 11, noviembre: 11, november: 11,
  dic: 12, diciembre: 12, dec: 12, december: 12
};

function formatExcelCellValue(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return '';
    // Evitar ruido de punto flotante típico de Excel (ej. 14.200000000000001)
    const rounded = Math.round(raw * 10000) / 10000;
    return String(rounded);
  }
  return String(raw).trim();
}

function normalizeExcelDate(val) {
  const parseDateCode = window.XLSX && window.XLSX.SSF && typeof window.XLSX.SSF.parse_date_code === 'function'
    ? (s) => window.XLSX.SSF.parse_date_code(s)
    : null;
  return normalizarFechaFlexible(val, { parseDateCode });
}

function formatDisplayDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || 'Sin fecha';
  const [y, m, d] = ymd.split('-');
  return `${d}-${m}-${y.slice(-2)}`;
}

function getVarLimit(v, compOpt = null, sampleIdxOpt = null) {
  const comp = compOpt || componentsMap[activeCompId];
  const sIdx = typeof sampleIdxOpt === 'number' && sampleIdxOpt >= 0 ? sampleIdxOpt : activeSampleIdx;
  const ctx = comp && v && v.key ? contextoLimiteParaVariable(comp, sIdx >= 0 ? sIdx : 0, v.key) : {};
  return resolverLimiteVariable(v, ctx);
}

function evalVariable(v, rawVal, compOpt = null, sampleIdxOpt = null) {
  const comp = compOpt || componentsMap[activeCompId];
  const sIdx = typeof sampleIdxOpt === 'number' && sampleIdxOpt >= 0 ? sampleIdxOpt : activeSampleIdx;
  const ctx = comp && v && v.key ? contextoLimiteParaVariable(comp, sIdx >= 0 ? sIdx : 0, v.key) : {};
  return evaluarVariableTribologia(v, rawVal, ctx);
}

function getLatestSampleDate(comp) {
  if (!comp || !Array.isArray(comp.samples)) return '';
  let maxD = '';
  comp.samples.forEach((s) => {
    if (s && s.fecha && /^\d{4}-\d{2}-\d{2}$/.test(s.fecha) && s.fecha > maxD) {
      maxD = s.fecha;
    }
  });
  return maxD;
}

function subtractMonthsYmd(ymd, months) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1 - months, d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function populateExcelDateControls(comp) {
  const spanEl = $('oilExcelDateSpan');
  const fromSel = $('oilExcelFrom');
  const toSel = $('oilExcelTo');
  if (!comp || !Array.isArray(comp.samples) || !comp.samples.length) {
    if (spanEl) spanEl.textContent = 'Rango en Excel: —';
    if (fromSel) fromSel.innerHTML = '<option value="">Inicio</option>';
    if (toSel) toSel.innerHTML = '<option value="">Fin</option>';
    return;
  }

  const validDates = [];
  const seen = new Set();
  comp.samples.forEach((s) => {
    if (s && s.fecha && /^\d{4}-\d{2}-\d{2}$/.test(s.fecha) && !seen.has(s.fecha)) {
      seen.add(s.fecha);
      validDates.push(s.fecha);
    }
  });
  validDates.sort();

  if (spanEl) {
    spanEl.textContent = validDates.length
      ? `Excel: ${formatDisplayDate(validDates[0])} → ${formatDisplayDate(validDates[validDates.length - 1])} (${comp.samples.length} muestras)`
      : `Excel: ${comp.samples.length} muestras (sin fechas válidas)`;
  }

  if (fromSel && toSel) {
    const curFrom = ($('oilDateFrom') && $('oilDateFrom').value) || '';
    const curTo = ($('oilDateTo') && $('oilDateTo').value) || '';

    fromSel.innerHTML = '<option value="">Inicio</option>' + validDates
      .map((d) => `<option value="${d}">${formatDisplayDate(d)}</option>`)
      .join('');
    toSel.innerHTML = '<option value="">Fin</option>' + validDates
      .slice()
      .reverse()
      .map((d) => `<option value="${d}">${formatDisplayDate(d)}</option>`)
      .join('');

    fromSel.value = validDates.includes(curFrom) ? curFrom : '';
    toSel.value = validDates.includes(curTo) ? curTo : '';
  }
}

function renderExactDatesChips(comp) {
  const list = $('oilExactDatesList');
  if (!list || !comp || !Array.isArray(comp.samples)) return;
  list.innerHTML = '';

  // Mostrar de la más reciente a la más antigua para elegir rápido
  for (let i = comp.samples.length - 1; i >= 0; i--) {
    const s = comp.samples[i];
    const active = selectedExactIndices.has(i);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.sampleIdx = String(i);
    btn.className = active
      ? 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-600 text-white border border-blue-600 transition'
      : 'px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-blue-50 transition';
    btn.textContent = `${formatDisplayDate(s.fecha)}${s.muestraNro ? ` #${s.muestraNro}` : ''}`;
    btn.addEventListener('click', () => {
      if (selectedExactIndices.has(i)) {
        selectedExactIndices.delete(i);
      } else {
        selectedExactIndices.add(i);
      }
      activeSampleIdx = -1;
      refreshSelectors();
    });
    list.appendChild(btn);
  }
}

function applyWindowPreset(comp) {
  const preset = $('oilWindowPreset') ? $('oilWindowPreset').value : '6m';
  const latest = getLatestSampleDate(comp);

  const rangeBox = $('oilRangeControls');
  const exactBox = $('oilExactDatesBox');
  if (rangeBox) rangeBox.classList.toggle('hidden', preset === 'exact');
  if (exactBox) exactBox.classList.toggle('hidden', preset !== 'exact');

  if (preset === 'exact') {
    if (comp && Array.isArray(comp.samples) && comp.samples.length && selectedExactIndices.size === 0) {
      // Por defecto marcar las últimas 5 muestras al entrar a modo fechas exactas
      const start = Math.max(0, comp.samples.length - 5);
      for (let i = start; i < comp.samples.length; i++) selectedExactIndices.add(i);
    }
    populateExcelDateControls(comp);
    renderExactDatesChips(comp);
    return;
  }

  if (preset === 'custom') {
    populateExcelDateControls(comp);
    return;
  }

  if (preset === '2026') {
    if ($('oilDateFrom')) $('oilDateFrom').value = '2026-01-01';
    if ($('oilDateTo')) $('oilDateTo').value = '2026-12-31';
    populateExcelDateControls(comp);
    return;
  }

  if (!latest || preset === 'all') {
    if ($('oilDateFrom')) $('oilDateFrom').value = '';
    if ($('oilDateTo')) $('oilDateTo').value = '';
    populateExcelDateControls(comp);
    return;
  }

  const months = preset === '6m' ? 6 : (preset === '12m' ? 12 : 24);
  if ($('oilDateFrom')) $('oilDateFrom').value = subtractMonthsYmd(latest, months);
  if ($('oilDateTo')) $('oilDateTo').value = latest;
  populateExcelDateControls(comp);
}

function getFilteredSampleIndices(comp) {
  if (!comp || !Array.isArray(comp.samples) || !comp.samples.length) return [];
  const preset = $('oilWindowPreset') ? $('oilWindowPreset').value : '6m';

  if (preset === 'exact') {
    const exact = Array.from(selectedExactIndices)
      .filter((idx) => idx >= 0 && idx < comp.samples.length)
      .sort((a, b) => a - b);
    return exact.length ? exact : [comp.samples.length - 1];
  }

  const from = ($('oilDateFrom') && $('oilDateFrom').value) || '';
  const to = ($('oilDateTo') && $('oilDateTo').value) || '';

  const indices = [];
  comp.samples.forEach((s, idx) => {
    const f = s && s.fecha ? s.fecha : '';
    const isIso = /^\d{4}-\d{2}-\d{2}$/.test(f);
    if ((from || to) && !isIso) return;
    if (from && f < from) return;
    if (to && f > to) return;
    indices.push(idx);
  });

  // Si el rango quedó vacío (ej. componente sin muestras en últimos 6m), mostrar al menos la última muestra
  if (!indices.length) return [comp.samples.length - 1];
  return indices;
}

function findPrevValidValue(comp, sampleIdx, varKey) {
  if (!comp || !Array.isArray(comp.samples)) return { val: null, fecha: '', belowDetection: false };
  const cur = comp.samples[sampleIdx];
  if (cur && cur.esLineaBase) return { val: null, fecha: '', belowDetection: false };

  const preset = $('oilWindowPreset') ? $('oilWindowPreset').value : '6m';
  if (preset === 'exact') {
    const filtered = getFilteredSampleIndices(comp);
    const pos = filtered.indexOf(sampleIdx);
    for (let k = pos - 1; k >= 0; k--) {
      const s = comp.samples[filtered[k]];
      const v = s && s.values ? s.values[varKey] : null;
      const lec = parseLectura(v);
      if (lec.value !== null) {
        return { val: lec.value, fecha: s.fecha || '', belowDetection: lec.belowDetection };
      }
      if (s && s.esLineaBase) break;
    }
    return { val: null, fecha: '', belowDetection: false };
  }

  const from = ($('oilDateFrom') && $('oilDateFrom').value) || '';
  for (let i = sampleIdx - 1; i >= 0; i--) {
    const s = comp.samples[i];
    if (from && s && s.fecha && s.fecha < from) break;
    const v = s && s.values ? s.values[varKey] : null;
    const lec = parseLectura(v);
    if (lec.value !== null) {
      return { val: lec.value, fecha: s.fecha || '', belowDetection: lec.belowDetection };
    }
    if (s && s.esLineaBase) break;
  }
  return { val: null, fecha: '', belowDetection: false };
}

function deltaBadge(curRaw, prevObj, v = null, ev = null, lim = null) {
  const lec = parseLectura(curRaw);
  const c = lec.value;
  const p = prevObj ? prevObj.val : null;
  if (c === null || p === null) return '<span class="text-slate-400 text-xs">—</span>';
  if ((lec.belowDetection && prevObj.belowDetection) || (prevObj.belowDetection && c <= p)) {
    return `<span class="text-slate-400 text-xs" title="Bajo límite de detección (${escapeHtml(prevObj.fecha)})">▬ &lt;LD</span>`;
  }
  const diff = Math.round((c - p) * 100) / 100;
  if (diff === 0) return `<span class="text-slate-400 text-xs" title="Igual a ${p} (${prevObj.fecha})">▬ 0</span>`;
  const pct = p !== 0 ? Math.round(((c - p) / Math.abs(p)) * 100) : null;
  const pctStr = pct !== null ? ` (${pct > 0 ? '+' : ''}${pct}%)` : '';
  const sign = diff > 0 ? '+' : '';
  const arrow = diff > 0 ? '▲' : '▼';
  const titleTxt = `${diff > 0 ? 'Subió' : 'Bajó'} desde ${p} (${escapeHtml(prevObj.fecha)})`;
  const neutralCls = 'text-slate-500 dark:text-slate-400 font-medium';
  const warnCls = 'text-amber-600 dark:text-amber-400 font-semibold';
  const critCls = 'text-rose-600 dark:text-rose-400 font-bold';
  const okCls = 'text-emerald-600 dark:text-emerald-400 font-semibold';

  const esAditivo = Boolean((ev && ev.categoria === 'aditivos') || (v && /aditivo/i.test(v.group || '')));
  const esViscosidad = Boolean((ev && ev.categoria === 'viscosidad') || (v && /viscos/i.test(`${v.group || ''} ${v.name || ''}`)));
  const enAlerta = Boolean(ev && ev.level >= 2);
  let cls = neutralCls;

  if (esAditivo) {
    if (Math.max(Math.abs(c), Math.abs(p)) < 20) cls = neutralCls;
    else if (enAlerta) cls = critCls;
    else if (pct !== null && Math.abs(pct) >= 40) cls = warnCls;
    else cls = neutralCls;
  } else if (esViscosidad) {
    if (enAlerta || (pct !== null && Math.abs(pct) >= 15)) cls = critCls;
    else if (pct !== null && Math.abs(pct) >= 8) cls = warnCls;
    else cls = neutralCls;
  } else if (diff > 0) {
    const critNum = lim && typeof lim.crit === 'number' && lim.crit > 0 ? lim.crit : null;
    if (!enAlerta && critNum !== null && c < critNum * 0.4 && diff < critNum * 0.25) cls = neutralCls;
    else if (!enAlerta && critNum === null && (diff < 10 || c < 20)) cls = neutralCls;
    else if (enAlerta || (pct !== null && pct >= 35 && critNum !== null && c >= critNum * 0.5)) cls = critCls;
    else cls = warnCls;
  } else {
    cls = (Math.abs(diff) < 2 && c < 10) ? neutralCls : okCls;
  }

  return `<span class="${cls} text-xs" title="${titleTxt}">${arrow} ${sign}${diff}${pctStr}</span>`;
}

// ============================================================================
// Parser del Excel Histórico de Análisis de Aceite (Multi-hoja horizontal)
// ============================================================================
function extraerMhCandidatosAceite(meta, sheetName) {
  let mh = '';
  const mhCandidatos = [];
  const candidates = [meta.tagComponente, sheetName, meta.idMuestra, meta.idComponente];
  for (const cand of candidates) {
    const s = String(cand || '').toUpperCase();
    const mMh = s.match(/MH\d{3,6}[A-Z]?/);
    // "RE2704" / "AH2705" / "SH2402" / "SL2402" / "RF2501": el número pegado a las letras del componente también cuenta
    const mNum = s.match(/\b(\d{4,6})\b/) || s.match(/(?:^|[^0-9])(?:RE|AH|MO|CO|RD|BO|SH|SL|RF|CE|CH|TR|HP)(\d{4,6})\b/);
    const c = mMh ? mMh[0] : (mNum ? `MH${mNum[1]}` : '');
    if (c) { mhCandidatos.push(c); if (!mh) mh = c; }
  }
  return { mh, mhCandidatos: Array.from(new Set(mhCandidatos)) };
}

function parseOilSheet(ws, sheetName, diagOut = null) {
  const grid = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
  // Ubicar la fila REAL de FECHA MUESTRA (MUESTRA|MUESTREO|TOMA), evitando la celda fija E8 del encabezado superior CAP
  const ubicacionFecha = buscarFilaFechaMuestraAceite(grid, normalizeExcelDate);
  let gridBase = grid;
  let gridFmt = null;
  let ubicacionFinal = ubicacionFecha;

  if (!grid.length || !ubicacionFinal || ubicacionFinal.sampleCols.length <= 1) {
    gridFmt = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
    if (!grid.length && gridFmt.length) gridBase = gridFmt;
    if (!gridBase.length) {
      if (Array.isArray(diagOut)) diagOut.push(`${sheetName}: hoja vacía`);
      return null;
    }
    const reintento = buscarFilaFechaMuestraAceite(gridBase, normalizeExcelDate, { gridFmt });
    if (reintento && (!ubicacionFinal || reintento.sampleCols.length > ubicacionFinal.sampleCols.length)) {
      ubicacionFinal = reintento;
    }
  }

  const meta = {
    empresa: '',
    area: '',
    tagEquipo: '',
    idComponente: '',
    tagComponente: '',
    idMuestra: '',
    litros: '',
    lubricante: ''
  };

  // Extraer metadatos de las primeras 18 filas y hasta 20 columnas
  for (let r = 0; r < Math.min(18, gridBase.length); r++) {
    const row = gridBase[r] || [];
    for (let c = 0; c < Math.min(20, row.length); c++) {
      const cell = String(row[c] ?? '').trim();
      if (!cell) continue;
      const nextVal = () => {
        for (let k = c + 1; k <= c + 3; k++) {
          const v = String(row[k] ?? '').trim();
          if (v) return v;
        }
        return '';
      };
      if (/^EMPRESA\s*-\s*FAENA/i.test(cell)) meta.empresa = nextVal();
      else if (/^IDENTIFICACI[OÓ]N\s+AREA/i.test(cell)) meta.area = nextVal();
      else if (/^TAG\s+EQUIPO/i.test(cell)) meta.tagEquipo = nextVal();
      else if (/^ID\s+COMPONENTE/i.test(cell)) meta.idComponente = nextVal();
      else if (/^TAG\s+COMPONENTE/i.test(cell)) meta.tagComponente = nextVal();
      else if (/^IDENTIFICACI[OÓ]N\s+MUESTRA/i.test(cell)) meta.idMuestra = nextVal();
      else if (/^LITROS\s+DE\s+ACEITE/i.test(cell)) meta.litros = nextVal();
      else if (/^ID\s+DEL\s+LUBRICANTE/i.test(cell)) meta.lubricante = nextVal();
    }
  }

  if (!ubicacionFinal) {
    // Respaldo para hojas en orientación vertical (una muestra por fila)
    const tablaVert = buscarTablaVerticalAceite(gridBase, normalizeExcelDate, { gridFmt });
    if (!tablaVert) {
      if (Array.isArray(diagOut)) diagOut.push(`${sheetName}: sin fila de fechas`);
      return null;
    }
    const varsVert = tablaVert.varCols.map((vc, i) => ({
      key: `v${i}`,
      group: 'General',
      name: vc.name,
      sublabel: '',
      limit: '',
      base: '',
      colIdx: vc.colIdx
    }));
    const samplesVert = tablaVert.sampleRows.map((sr, idx) => {
      const row = gridBase[sr.rowIdx] || [];
      const values = {};
      varsVert.forEach((v) => {
        values[v.key] = formatExcelCellValue(row[v.colIdx]);
      });
      return {
        _origIdx: idx,
        id: `S-${idx}-${sr.fecha || 'NA'}`,
        fecha: sr.fecha,
        fechaRaw: sr.fechaRaw,
        muestraNro: '',
        horasAceite: '',
        horasComp: '',
        horasEquipo: '',
        avisoSap: '',
        condicion: '',
        values
      };
    });
    samplesVert.sort((a, b) => {
      const aIso = /^\d{4}-\d{2}-\d{2}$/.test(a.fecha);
      const bIso = /^\d{4}-\d{2}-\d{2}$/.test(b.fecha);
      if (aIso && bIso && a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
      if (aIso && !bIso) return -1;
      if (!aIso && bIso) return 1;
      return a._origIdx - b._origIdx;
    });
    samplesVert.forEach((s) => { delete s._origIdx; });
    const { mh, mhCandidatos } = extraerMhCandidatosAceite(meta, sheetName);
    const cleanCompId = String(meta.idMuestra || sheetName || 'COMP').replace(/[.#$[\]/]/g, '-');
    return {
      id: cleanCompId,
      mh,
      mhCandidatos,
      sheetName,
      label: `${meta.idMuestra || sheetName} — ${meta.idComponente || 'Componente'}`,
      meta,
      variables: varsVert.map(({ key, group, name, sublabel, limit, base }) => ({ key, group, name, sublabel, limit, base })),
      samples: samplesVert,
      updatedAt: Date.now()
    };
  }

  const { fechaRowIdx, labelColIdx, sampleCols } = ubicacionFinal;

  // Buscar filas de cabecera de muestra (Muestra N°, Horas/Horómetro, Aviso SAP, Condición)
  const metaRows = {};
  for (let r = fechaRowIdx + 1; r < Math.min(fechaRowIdx + 10, gridBase.length); r++) {
    const a = String((gridBase[r] && gridBase[r][labelColIdx]) ?? '').trim().toUpperCase();
    if (/MUESTRA\s*N|N[ª°]\s*(DE\s+)?MUESTRA/i.test(a)) metaRows.muestraNro = r;
    else if (/HORAS\s+(DEL\s+)?ACEITE/i.test(a)) metaRows.horasAceite = r;
    else if (/(?:HORAS|HOR[OÓ]METRO)\s+(?:DEL\s+)?COMPONENTE/i.test(a)) metaRows.horasComp = r;
    else if (/(?:HORAS|HOR[OÓ]METRO)\s+(?:DEL\s+)?EQUIPO/i.test(a)) metaRows.horasEquipo = r;
    else if (/AVISO\s+SAP/i.test(a)) metaRows.avisoSap = r;
    else if (/CONDICI[OÓ]N/i.test(a)) metaRows.condicion = r;
  }

  // Recorrer filas de variables (desde fechaRowIdx + 1 hasta el final)
  // Soporta celdas combinadas verticalmente donde colA viene vacía pero colB trae el sub-rango (ej. partículas 6-14, >100, ISO)
  const variables = [];
  let currentGroup = 'General';
  let lastVarName = '';
  let limitColIdx = labelColIdx + 1;
  let baseColIdx = labelColIdx + 2;
  const firstSampleCol = sampleCols[0].colIdx;

  for (let r = fechaRowIdx + 1; r < gridBase.length; r++) {
    const row = gridBase[r] || [];
    const colA = String(row[labelColIdx] ?? '').trim();

    // Detectar cabecera de grupo buscando "Límites" o "L. Base" entre labelColIdx+1 y firstSampleCol-1
    let foundLimitCol = -1;
    let foundBaseCol = -1;
    for (let c = labelColIdx + 1; c < firstSampleCol; c++) {
      const txt = String(row[c] ?? '').trim();
      if (/^l[ií]mites?$/i.test(txt)) foundLimitCol = c;
      else if (/^l\.?\s*base$/i.test(txt)) foundBaseCol = c;
    }
    if (colA && (foundLimitCol >= 0 || foundBaseCol >= 0)) {
      currentGroup = colA;
      lastVarName = '';
      if (foundLimitCol >= 0) limitColIdx = foundLimitCol;
      if (foundBaseCol >= 0) baseColIdx = foundBaseCol;
      continue;
    }

    const colB = formatExcelCellValue(row[limitColIdx]);
    const colC = baseColIdx < firstSampleCol ? formatExcelCellValue(row[baseColIdx]) : '';
    const hasAnySampleData = sampleCols.some((sc) => {
      const val = row[sc.colIdx];
      return val !== '' && val !== null && val !== undefined;
    });

    if (!colA && !colB) {
      // Caso real (ej. A54-SL2728 fila 70): valor de viscosidad sin etiqueta en columna A
      if (hasAnySampleData && /viscosidad/i.test(`${currentGroup} ${lastVarName}`)) {
        const key = `v${variables.length}`;
        variables.push({
          key,
          group: currentGroup,
          name: /viscosidad/i.test(lastVarName) ? lastVarName : 'Viscosidad (cSt) @100°C',
          sublabel: '',
          limit: '',
          base: colC,
          rowIdx: r
        });
      }
      continue;
    }
    if (colA && /^(MUESTRA\s*N|N[ª°]\s*(DE\s+)?MUESTRA|HORAS\s+(DEL\s+)?|HOR[OÓ]METRO|N[ª°]\s+DE\s+AVISO|AVISO\s+SAP|CONDICI[OÓ]N\s+DEL)/i.test(colA)) continue;

    // Si colA está vacía (celda combinada), verificar si la fila tiene datos en las columnas de muestra
    if (!colA && colB && !hasAnySampleData) continue;

    const varName = colA || lastVarName || currentGroup;
    if (colA) lastVarName = colA;

    // Es una variable de análisis
    const isParticleRange = !colA || /\d+\s*-\s*\d+|>\s*\d+/i.test(colB);
    const key = `v${variables.length}`;
    variables.push({
      key,
      group: currentGroup,
      name: varName,
      sublabel: isParticleRange ? colB : '',
      limit: isParticleRange ? '' : colB,
      base: colC,
      rowIdx: r
    });
  }

  if (!variables.length) {
    if (Array.isArray(diagOut)) diagOut.push(`${sheetName}: sin variables`);
    return null;
  }

  // Construir array de muestras y ordenar cronológicamente
  const samples = sampleCols.map((sc, idx) => {
    const getMeta = (rIdx) => (rIdx !== undefined && gridBase[rIdx] ? formatExcelCellValue(gridBase[rIdx][sc.colIdx]) : '');
    const values = {};
    variables.forEach((v) => {
      const raw = gridBase[v.rowIdx] ? gridBase[v.rowIdx][sc.colIdx] : '';
      values[v.key] = formatExcelCellValue(raw);
    });
    return {
      _origIdx: idx,
      id: `S-${idx}-${sc.fecha || 'NA'}`,
      fecha: sc.fecha,
      fechaRaw: sc.fechaRaw,
      muestraNro: getMeta(metaRows.muestraNro),
      horasAceite: getMeta(metaRows.horasAceite),
      horasComp: getMeta(metaRows.horasComp),
      horasEquipo: getMeta(metaRows.horasEquipo),
      avisoSap: getMeta(metaRows.avisoSap),
      condicion: getMeta(metaRows.condicion),
      values
    };
  });

  samples.sort((a, b) => {
    const aIso = /^\d{4}-\d{2}-\d{2}$/.test(a.fecha);
    const bIso = /^\d{4}-\d{2}-\d{2}$/.test(b.fecha);
    if (aIso && bIso && a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    if (aIso && !bIso) return -1;
    if (!aIso && bIso) return 1;
    return a._origIdx - b._origIdx;
  });
  samples.forEach((s) => { delete s._origIdx; });

  // Extraer MH del TAG componente, nombre de hoja o ID muestra
  const { mh, mhCandidatos } = extraerMhCandidatosAceite(meta, sheetName);

  const cleanCompId = String(meta.idMuestra || sheetName || 'COMP').replace(/[.#$[\]/]/g, '-');
  return {
    id: cleanCompId,
    mh,
    mhCandidatos,
    sheetName,
    label: `${meta.idMuestra || sheetName} — ${meta.idComponente || 'Componente'}`,
    meta,
    variables: variables.map(({ key, group, name, sublabel, limit, base }) => ({ key, group, name, sublabel, limit, base })),
    samples,
    updatedAt: Date.now()
  };
}

// ============================================================================
// Diagnóstico Automático Tribología (motor determinista en js/tribologia-core.js)
// ============================================================================
function buildTribologyReport(comp, sampleIdx) {
  return evaluarMuestraTribologia(comp, sampleIdx, {
    componentLabel: etiquetaComponente(comp, currentMh) || activeCompId
  });
}

function renderDiagnosis(comp, sampleIdx, forceRegen = false) {
  const banner = $('oilVerdictBanner');
  const title = $('oilVerdictTitle');
  const sub = $('oilVerdictSub');
  const badge = $('oilVerdictBadge');
  const fBox = $('oilFindingsBox');
  const fList = $('oilFindingsList');
  const modeSel = $('oilDiagMode');
  const tipoAvisoSel = $('oilTipoAviso');
  const analysisEl = $('oilDiagAnalysis');
  const recEl = $('oilDiagRecommendation');
  const panchaStatusEl = $('oilDiagPanchaStatus');

  if (!comp || sampleIdx < 0 || !comp.samples[sampleIdx]) {
    if (fBox) fBox.classList.add('hidden');
    if (analysisEl) analysisEl.value = '';
    if (recEl) recEl.value = '';
    if (panchaStatusEl) panchaStatusEl.classList.add('hidden');
    return;
  }

  const sample = comp.samples[sampleIdx];
  const rep = buildTribologyReport(comp, sampleIdx);

  const mode = sample.diagOverride || 'auto';
  if (modeSel) modeSel.value = mode;
  const tipoAviso = sample.tipoAviso || 'auto';
  if (tipoAvisoSel) tipoAvisoSel.value = tipoAviso;

  const effectiveState = mode === 'auto' ? rep.autoState : mode;
  const defaultAviso = mode === 'auto'
    ? rep.tipoAvisoSugerido
    : (effectiveState === 'critico' ? 'AVISO A2' : (effectiveState === 'alerta' ? 'AVISO A1' : 'SIN AVISO'));
  const effectiveAviso = tipoAviso === 'auto' ? defaultAviso : tipoAviso;

  if (effectiveState === 'critico') {
    banner.className = 'rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/35 p-3.5 flex flex-wrap items-center justify-between gap-3';
    title.className = 'text-base font-extrabold text-rose-900 dark:text-rose-200 mt-0.5';
    title.textContent = `CONDICIÓN CRÍTICA — ${etiquetaComponente(comp, currentMh)}`;
    sub.className = 'text-xs text-rose-800 dark:text-rose-300 mt-0.5';
    sub.textContent = mode === 'auto'
      ? rep.subtitulo
      : 'Condición ajustada manualmente por el analista.';
    badge.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-rose-600 text-white';
    badge.textContent = `CRÍTICO · ${effectiveAviso}`;
  } else if (effectiveState === 'alerta') {
    banner.className = 'rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 p-3.5 flex flex-wrap items-center justify-between gap-3';
    title.className = 'text-base font-extrabold text-amber-900 dark:text-amber-200 mt-0.5';
    title.textContent = `SEGUIMIENTO / ALERTA — ${etiquetaComponente(comp, currentMh)}`;
    sub.className = 'text-xs text-amber-800 dark:text-amber-300 mt-0.5';
    sub.textContent = mode === 'auto'
      ? rep.subtitulo
      : 'Condición ajustada manualmente por el analista.';
    badge.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-amber-500 text-slate-950';
    badge.textContent = `SEGUIMIENTO · ${effectiveAviso}`;
  } else {
    banner.className = 'rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/35 p-3.5 flex flex-wrap items-center justify-between gap-3';
    title.className = 'text-base font-extrabold text-emerald-900 dark:text-emerald-200 mt-0.5';
    title.textContent = `CONDICIÓN NORMAL — ${etiquetaComponente(comp, currentMh)}`;
    sub.className = 'text-xs text-emerald-800 dark:text-emerald-300 mt-0.5';
    sub.textContent = mode === 'auto'
      ? rep.subtitulo
      : 'Condición ajustada manualmente por el analista.';
    badge.className = 'px-3 py-1.5 rounded-full text-xs font-extrabold bg-emerald-600 text-white';
    badge.textContent = effectiveAviso === 'SIN AVISO' ? 'NORMAL' : `NORMAL · ${effectiveAviso}`;
  }

  if (rep.findings.length) {
    fList.innerHTML = rep.findings.slice(0, 12).map((f) => `<li>${f}</li>`).join('');
    fBox.classList.remove('hidden');
  } else {
    fBox.classList.add('hidden');
  }

  if (analysisEl) {
    analysisEl.value = (!forceRegen && sample.diagAnalysis) ? sample.diagAnalysis : rep.analysisText;
  }
  if (recEl) {
    recEl.value = (!forceRegen && sample.diagRecommendation) ? sample.diagRecommendation : rep.recommendationText;
  }
  if (panchaStatusEl) panchaStatusEl.classList.add('hidden');
}

// ============================================================================
// Renderizado de Tablas por Grupo (Desgaste, Contaminación, Aditivos, etc.)
// ============================================================================
function getLast4SamplesWindow(comp, targetIdx) {
  if (!comp || !Array.isArray(comp.samples) || !comp.samples.length) return [];
  const safeTarget = (targetIdx >= 0 && targetIdx < comp.samples.length) ? targetIdx : (comp.samples.length - 1);
  const preset = $('oilWindowPreset') ? $('oilWindowPreset').value : '6m';
  let indices = [];

  if (preset === 'exact') {
    const exact = Array.from(selectedExactIndices)
      .filter((idx) => idx >= 0 && idx < comp.samples.length)
      .sort((a, b) => a - b);
    indices = exact.length ? exact.slice(-4) : [safeTarget];
  } else {
    // Siempre tomar las últimas 4 muestras reales del historial del componente hasta targetIdx
    const start = Math.max(0, safeTarget - 3);
    for (let i = start; i <= safeTarget; i++) indices.push(i);
  }

  return indices.map((idx, posInWin) => ({
    idx,
    sample: comp.samples[idx],
    isActual: posInWin === indices.length - 1
  })).filter((x) => Boolean(x.sample));
}

// Bloques plegables de la ficha (se recuerda lo que el usuario abrió o cerró mientras navega).
const oilBloquesAbiertos = {};
function oilBloqueAbierto(nombre, porDefecto) {
  return Object.prototype.hasOwnProperty.call(oilBloquesAbiertos, nombre) ? oilBloquesAbiertos[nombre] : porDefecto;
}
function oilSoloFueraDeNormal() {
  try { return localStorage.getItem('moncon_oil_solo_fuera') === '1'; } catch { return false; }
}

function renderVariableTables() {
  const container = $('oilGroupsContainer');
  const comp = componentsMap[activeCompId];
  if (!container || !comp || activeSampleIdx < 0) return;

  const sample = comp.samples[activeSampleIdx];
  const last4 = getLast4SamplesWindow(comp, activeSampleIdx);
  container.innerHTML = '';

  // Tarjeta superior: Datos · Últimas 4 Muestras (mismo formato del PDF oficial)
  if (last4.length) {
    const datosSec = document.createElement('details');
    datosSec.className = 'oil-datos bg-white dark:bg-[#090E1A] border border-slate-200 dark:border-gray-800 rounded-xl shadow-xs';
    datosSec.dataset.oilBloque = '__datos__';
    datosSec.open = oilBloqueAbierto('__datos__', true);
    const metaRows = [
      { label: 'Datos · N° de muestra', fn: (s) => s.muestraNro || '—' },
      { label: 'Datos · fecha muestreo', fn: (s) => s.fecha ? formatDisplayDate(s.fecha) : '—' },
      { label: 'Datos · horas equipo', fn: (s) => s.horasEquipo || 'SINREG' },
      { label: 'Datos · horas comp.', fn: (s) => s.horasComp || 'SINREG' },
      { label: 'Datos · horas aceite', fn: (s) => s.horasAceite || 'SINREG' },
      { label: 'Datos · N° aviso SAP', fn: (s) => s.avisoSap || '—' }
    ];
    datosSec.innerHTML = `
      <summary class="oil-grupo__cabecera oil-plegable flex items-center justify-between gap-4 cursor-pointer select-none">
        <div class="oil-grupo__titulo flex items-start gap-3 min-w-0">
          <span class="oil-grupo__icono"><i class="fa-solid fa-table-columns text-sky-600 dark:text-sky-400"></i></span>
          <div class="min-w-0">
            <h2 class="text-sm font-bold text-slate-900 dark:text-gray-50 leading-snug">Datos de las últimas ${last4.length} muestras</h2>
            <p class="oil-grupo__nota">N° de muestra, fechas, horas acumuladas y aviso SAP</p>
          </div>
        </div>
        <span class="flex items-center gap-2 text-xs text-slate-500 dark:text-gray-400 font-semibold whitespace-nowrap shrink-0">
          ${last4.length} muestra${last4.length === 1 ? '' : 's'}
          <i class="fa-solid fa-chevron-down oil-chevron ml-0.5"></i>
        </span>
      </summary>
      <div class="oil-grupo__cuerpo overflow-x-auto tr-desplazable" tabindex="0" role="region" aria-label="Datos de las muestras (desliza para ver todas las columnas)">
        <table class="oil-tabla w-full text-xs text-left border-collapse" data-no-auto-paginate="true">
          <thead>
            <tr class="border-b border-slate-200 dark:border-gray-800 text-xs font-semibold text-slate-600 dark:text-gray-300 bg-slate-50 dark:bg-gray-900/50">
              <th class="py-2.5 px-3">Parámetro</th>
              ${last4.map((w) => `<th class="py-2.5 px-3 text-center whitespace-nowrap ${w.isActual ? 'text-blue-700 dark:text-blue-400' : ''}">${w.isActual ? 'ACTUAL' : 'ANT.'}<div class="mt-0.5 text-[11px] font-medium mono">${escapeHtml(w.sample.fecha ? formatDisplayDate(w.sample.fecha) : '—')}</div></th>`).join('')}
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-gray-800">
            ${metaRows.map((mr) => `
              <tr class="hover:bg-slate-50/80 dark:hover:bg-gray-900/40">
                <td class="oil-celda py-2 px-3 font-medium text-slate-700 dark:text-gray-300">${mr.label.replace('Datos · ', '')}</td>
                ${last4.map((w) => `<td class="oil-celda py-2 px-3 text-center mono text-xs ${w.isActual ? 'font-bold text-slate-900 dark:text-gray-50' : 'text-slate-600 dark:text-gray-400'}">${escapeHtml(mr.fn(w.sample))}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    container.appendChild(datosSec);
  }

  // Agrupar en los 7 bloques fijos (Desgaste, Contaminación, Aditivos, Partículas,
  // ISO 4406, Viscosidad, Ferrocheck), en ese orden; dentro de cada bloque, orden del Excel.
  normalizarGruposComponente(comp);
  const groups = [];
  const groupMap = {};
  comp.variables.forEach((v) => {
    if (!groupMap[v.group]) {
      groupMap[v.group] = { name: v.group, vars: [] };
      groups.push(groupMap[v.group]);
    }
    groupMap[v.group].vars.push(v);
  });
  const ordenBloque = (nombre) => { const i = BLOQUES_ACEITE.indexOf(nombre); return i < 0 ? BLOQUES_ACEITE.length : i; };
  groups.sort((a, b) => ordenBloque(a.name) - ordenBloque(b.name));

  // Barra compacta: ver todo o solo lo que está fuera de lo normal; abrir/cerrar todos.
  const soloFuera = oilSoloFueraDeNormal();
  const nivelDe = (v) => evalVariable(v, sample.values[v.key] ?? '').level;
  const fueraTotal = comp.variables.filter((v) => nivelDe(v) >= 2).length;
  const barra = document.createElement('div');
  barra.className = 'oil-barra-compacta flex flex-wrap items-center gap-2 text-xs py-1';
  barra.innerHTML = `
    <button type="button" data-oil-ver="todas" class="px-3 py-1.5 rounded-full border font-semibold ${soloFuera ? 'border-slate-300 dark:border-gray-700 text-slate-600 dark:text-gray-300' : 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'}">Todas (${comp.variables.length})</button>
    <button type="button" data-oil-ver="fuera" class="px-3 py-1.5 rounded-full border font-semibold ${soloFuera ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300' : 'border-slate-300 dark:border-gray-700 text-slate-600 dark:text-gray-300'}">Solo fuera de normal (${fueraTotal})</button>
    <span class="flex-1"></span>
    <button type="button" data-oil-plegar="abrir" class="px-2.5 py-1 font-semibold text-slate-600 dark:text-gray-300 hover:underline">Abrir todo</button>
    <button type="button" data-oil-plegar="cerrar" class="px-2.5 py-1 font-semibold text-slate-600 dark:text-gray-300 hover:underline">Cerrar todo</button>`;
  container.appendChild(barra);
  barra.querySelectorAll('[data-oil-ver]').forEach((b) => b.addEventListener('click', () => {
    try { localStorage.setItem('moncon_oil_solo_fuera', b.dataset.oilVer === 'fuera' ? '1' : '0'); } catch { /* nada */ }
    renderVariableTables();
  }));
  barra.querySelectorAll('[data-oil-plegar]').forEach((b) => b.addEventListener('click', () => {
    const abrir = b.dataset.oilPlegar === 'abrir';
    container.querySelectorAll('details[data-oil-bloque]').forEach((d) => { d.open = abrir; oilBloquesAbiertos[d.dataset.oilBloque] = abrir; });
  }));

  let ocultas = 0;
  groups.forEach((grp) => {
    const varsVisibles = soloFuera ? grp.vars.filter((v) => nivelDe(v) >= 2) : grp.vars;
    ocultas += grp.vars.length - varsVisibles.length;
    if (!varsVisibles.length) return;
    const alertas = grp.vars.filter((v) => nivelDe(v) === 2).length;
    const criticas = grp.vars.filter((v) => nivelDe(v) >= 3).length;
    const iconEntry = Object.entries(GROUP_ICONS).find(([k]) => grp.name.toLowerCase().includes(k));
    const iconCls = iconEntry ? `${iconEntry[1].icon} ${iconEntry[1].color}` : 'fa-table text-slate-600';

    const sec = document.createElement('details');
    sec.className = 'oil-grupo bg-white dark:bg-[#090E1A] border border-slate-200 dark:border-gray-800 rounded-xl shadow-xs';
    sec.dataset.oilBloque = grp.name;
    sec.open = soloFuera || oilBloqueAbierto(grp.name, true);
    sec.style.setProperty('--oil-acento', (iconEntry && iconEntry[1].acento) || '#64748b');
    sec.setAttribute('aria-label', grp.name);

    const rowsHtml = varsVisibles.map((v) => {
      const curRaw = sample.values[v.key] ?? '';
      const prev = findPrevValidValue(comp, activeSampleIdx, v.key);
      const ev = evalVariable(v, curRaw, comp, activeSampleIdx);
      const lim = getVarLimit(v, comp, activeSampleIdx);
      const limText = v.limit && lim && lim.mode !== 'band' && lim.unit !== 'ppm' && lim.mode !== 'iso_channel' && lim.mode !== 'iso_code'
        ? v.limit
        : (lim ? formatearLimiteCorto(lim) : (v.limit || '—'));

      const sampleCells = last4.map((w) => {
        const val = (w.sample.values && w.sample.values[v.key]) ?? '';
        if (w.isActual) {
          const campo = `<input data-vkey="${escapeHtml(v.key)}" value="${escapeHtml(val)}" placeholder="—" aria-label="${escapeHtml(v.name)} actual"${isEditMode ? '' : ' readonly'} class="val-input oil-actual" />`;
          const tdEditCls = isEditMode ? ' ring-1 ring-inset ring-blue-400/70 bg-blue-50/40 dark:bg-blue-950/30' : '';
          return `<td class="oil-celda oil-celda-actual${tdEditCls} py-2.5 px-3 text-center text-slate-700 dark:text-gray-200 text-xs mono">${ev.level >= 2 ? `<span class="oil-marca ${ev.cls}" title="${escapeHtml(ev.state)}">${campo}</span>` : campo}</td>`;
        }
        const evAnt = evalVariable(v, val);
        const marca = evAnt.level >= 2 ? `<span class="oil-marca ${evAnt.cls}" title="${escapeHtml(evAnt.state)}">` : '';
        const texto = val !== '' && val !== null && val !== undefined ? escapeHtml(String(val)) : '—';
        return `<td class="oil-celda py-2.5 px-3 text-center text-slate-600 dark:text-gray-400 text-xs mono">${marca ? `${marca}${texto}</span>` : texto}</td>`;
      }).join('');

      return `
        <tr class="hover:bg-slate-50/80 dark:hover:bg-gray-900/40">
          <td class="oil-celda py-2.5 px-3 font-medium text-slate-800 dark:text-gray-100 text-xs">
            ${escapeHtml(v.name)}
            ${v.sublabel ? `<span class="ml-1.5 px-1.5 py-0.5 rounded-sm bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300 text-[11px] font-semibold">${escapeHtml(v.sublabel)}</span>` : ''}
          </td>
          ${sampleCells}
          <td class="oil-celda py-2.5 px-3 text-center text-slate-500 dark:text-gray-400 text-xs mono whitespace-nowrap">${escapeHtml(limText)}</td>
          <td class="oil-celda py-2.5 px-3 text-center whitespace-nowrap">${deltaBadge(curRaw, prev, v, ev, lim)}</td>
          <td class="oil-celda py-2.5 px-3 text-center whitespace-nowrap">
            <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold leading-5 border ${ev.cls || 'border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 bg-slate-50 dark:bg-gray-900'}">${ev.state}</span>
          </td>
        </tr>
      `;
    }).join('');

    sec.innerHTML = `
      <summary class="oil-grupo__cabecera oil-plegable flex items-center justify-between gap-4 cursor-pointer select-none">
        <div class="oil-grupo__titulo flex items-start gap-3 min-w-0">
          <span class="oil-grupo__icono"><i class="fa-solid ${iconCls}"></i></span>
          <div class="min-w-0">
            <h2 class="text-sm font-bold text-slate-900 dark:text-gray-50 uppercase tracking-wide leading-snug">${escapeHtml(grp.name)}</h2>
            ${iconEntry && iconEntry[1].nota ? `<p class="oil-grupo__nota">${escapeHtml(iconEntry[1].nota)}</p>` : ''}
          </div>
        </div>
        <span class="flex items-center gap-2 text-xs text-slate-500 dark:text-gray-400 font-semibold whitespace-nowrap shrink-0">
          ${criticas ? `<span class="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold sev-critico">${criticas} crítico${criticas === 1 ? '' : 's'}</span>` : ''}
          ${alertas ? `<span class="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold sev-alerta">${alertas} alerta${alertas === 1 ? '' : 's'}</span>` : ''}
          ${!criticas && !alertas ? `<span class="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold sev-normal">normal</span>` : ''}
          <span>${grp.vars.length} var.</span>
          <i class="fa-solid fa-chevron-down oil-chevron ml-0.5"></i>
        </span>
      </summary>
      <div class="oil-grupo__cuerpo overflow-x-auto tr-desplazable" tabindex="0" role="region" aria-label="${escapeHtml(grp.name)} (desliza para ver todas las columnas)">
        <table class="oil-tabla w-full text-xs text-left border-collapse" data-no-auto-paginate="true">
          <thead>
            <tr class="border-b border-slate-200 dark:border-gray-800 text-xs font-semibold text-slate-600 dark:text-gray-300 bg-slate-50 dark:bg-gray-900/50">
              <th class="py-2.5 px-3">Parámetro</th>
              ${last4.map((w) => `<th class="py-2.5 px-3 text-center whitespace-nowrap ${w.isActual ? 'text-blue-700 dark:text-blue-400' : ''}">${w.isActual ? 'ACTUAL' : 'ANT.'}<div class="mt-0.5 text-[11px] font-medium mono">${escapeHtml(w.sample.fecha ? formatDisplayDate(w.sample.fecha) : '—')}</div></th>`).join('')}
              <th class="py-2.5 px-3 text-center whitespace-nowrap">Lím. Alerta/Crít.</th>
              <th class="py-2.5 px-3 text-center whitespace-nowrap">Var.</th>
              <th class="py-2.5 px-3 text-center whitespace-nowrap">Estado</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 dark:divide-gray-800">${rowsHtml}</tbody>
        </table>
      </div>
    `;
    container.appendChild(sec);
  });

  if (soloFuera) {
    const nota = document.createElement('p');
    nota.className = 'text-[11px] text-slate-500 px-1';
    nota.textContent = fueraTotal
      ? `${ocultas} variable${ocultas === 1 ? '' : 's'} en rango normal oculta${ocultas === 1 ? '' : 's'}.`
      : 'Todas las variables están en rango normal.';
    container.appendChild(nota);
  }
  container.querySelectorAll('details[data-oil-bloque]').forEach((d) => {
    d.addEventListener('toggle', () => { oilBloquesAbiertos[d.dataset.oilBloque] = d.open; });
  });

  container.querySelectorAll('input[data-vkey]').forEach((inp) => {
    inp.addEventListener('change', () => {
      sample.values[inp.dataset.vkey] = inp.value.trim();
      renderVariableTables();
      renderDiagnosis(comp, activeSampleIdx);
      renderChart();
    });
  });
}

// ============================================================================
// Gráfico de Tendencia Histórica
// ============================================================================
function populateChartSelector(comp) {
  const sel = $('oilChartVar');
  if (!sel || !comp) return;
  const prev = sel.value;
  sel.innerHTML = '';

  const autoOpt = document.createElement('option');
  autoOpt.value = '__changed__';
  autoOpt.textContent = '★ Variables con cambios vs. muestra anterior (multi-línea)';
  sel.appendChild(autoOpt);

  comp.variables.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.key;
    opt.textContent = v.sublabel ? `${v.group} — ${v.name} (${v.sublabel})` : `${v.group} — ${v.name}`;
    sel.appendChild(opt);
  });
  if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
    sel.value = prev;
  } else {
    sel.value = '__changed__';
  }
}

const EVENT_TYPES = {
  cambio_aceite: { label: 'Cambio de Aceite', tag: 'ACEITE', cls: 'bg-amber-50 border-amber-300 text-amber-900', icon: 'fa-oil-can text-amber-600' },
  cambio_reductor: { label: 'Cambio de reductor', tag: 'REDUCTOR', cls: 'bg-rose-50 border-rose-300 text-rose-900', icon: 'fa-gears text-rose-600' },
  filtracion: { label: 'Filtración / Diálisis', tag: 'FILTRACIÓN', cls: 'bg-sky-50 border-sky-300 text-sky-900', icon: 'fa-filter text-sky-600' }
};

// Motores de análisis (2026-12-31): cambios de aceite detectados, ciclo vigente,
// modo y RUL del ciclo (aceite-tendencias-core.js). Solo muestra: no guarda nada.
let motoresAceiteCache = { comp: null, firma: '', res: null };

// Cambios de aceite registrados en Control SAP (OM NOTI/CTEC cuyo texto dice «cambio
// de aceite»): se leen una vez por equipo, solo lectura (aceite-cambios-sap-core.js).
/** @type {Map<string, Array<any>|'cargando'>} */
const cambiosSapPorMh = new Map();
function cambiosSapDelEquipo(mh) {
  if (!mh) return [];
  const v = cambiosSapPorMh.get(mh);
  if (v === undefined) { cargarCambiosSap(mh); return []; }
  return Array.isArray(v) ? v : [];
}
async function cargarCambiosSap(mh) {
  if (!mh || cambiosSapPorMh.has(mh)) return;
  cambiosSapPorMh.set(mh, 'cargando');
  let lista = [];
  try {
    const snap = await get(query(ref(db, NODE_SAP_V2), orderByChild('tagEquipo'), equalTo(mh)));
    lista = cambiosAceiteDesdeSap(snap.exists() ? snap.val() : {}, { mh });
  } catch (_) { lista = []; }
  cambiosSapPorMh.set(mh, lista);
  if (lista.length && currentMh === mh && componentsMap[activeCompId]) {
    motoresAceiteCache = { comp: null, firma: '', res: null };
    renderComponentEvents(componentsMap[activeCompId]);
  }
}

function evaluarMotoresAceite(comp) {
  if (!comp) return null;
  const listaInt = intervencionesCtrl && currentMh
    ? (intervencionesCtrl.obtenerIntervencionesEquipo(currentMh).items || []).map((x) => x.intervencion)
    : [];
  const cambiosSap = cambiosSapDelEquipo(currentMh);
  const nComponentes = Math.max(1, Object.keys(componentsMap || {}).length);
  const firma = `${(comp.samples || []).length}|${(comp.eventos || []).length}|${listaInt.length}|${cambiosSap.length}|${nComponentes}|${(comp.meta && comp.meta.lubricante) || ''}|${(comp.samples || []).map((x) => (x && x.esLineaBase ? 1 : 0)).join('')}`;
  if (motoresAceiteCache.comp === comp && motoresAceiteCache.firma === firma) return motoresAceiteCache.res;
  let res = null;
  try { res = evaluarComponenteAceite(comp, { intervenciones: listaInt, cambiosSap, nComponentes }); } catch (e) { console.warn('Motor de aceite:', e); }
  motoresAceiteCache = { comp, firma, res };
  return res;
}

function renderMotoresAceite(comp) {
  const box = $('oilMotoresBox');
  if (!box) return;
  const ev = evaluarMotoresAceite(comp);
  const hay = Boolean(ev && ev.muestras >= 2);
  box.classList.toggle('hidden', !hay);
  if (!hay) return;
  const fcl = (iso) => formatDisplayDate(iso) || iso;
  const est = $('oilMotoresEstado');
  if (est) {
    const cls = { CRITICO: 'mp-chip--crit', ALERTA: 'mp-chip--warn', PRECAUCION: 'mp-chip--caution', NORMAL: 'mp-chip--ok' }[ev.nivel] || 'mp-chip--nodata';
    const modo = { desgaste: 'desgaste', contaminacion: 'contaminación', degradacion: 'degradación', mixto: 'mixto' }[ev.modo] || '';
    est.className = `mp-chip ${cls} text-xs`;
    est.textContent = `${{ CRITICO: 'Crítico', ALERTA: 'Alerta', PRECAUCION: 'Precaución', NORMAL: 'Normal' }[ev.nivel] || 'Sin dato'}${modo ? ` · ${modo}` : ''}`;
  }
  const chips = $('oilMotoresChips');
  if (chips) {
    chips.replaceChildren();
    const chip = (tono, texto, titulo = '') => {
      const el = document.createElement('span');
      el.className = `mp-chip mp-chip--${tono} text-xs`;
      el.textContent = texto;
      if (titulo) el.title = titulo;
      chips.appendChild(el);
    };
    const ult = ev.ultimoCambio;
    if (ult && ult.origen === 'detectado') chip('info', `${textoCambioAceite(ult)} · ${fcl(ult.fecha)} · confianza ${Math.round(ult.confianza * 100)} %`, `${ult.evidencias.join('; ')}. Sin OM de cambio de aceite en Control SAP a ±7 días; si es correcto, regístralo arriba para dejarlo confirmado.`);
    else if (ult && ult.fuente === 'sap') chip('ok', `${textoCambioAceite(ult)} · ${fcl(ult.fecha)}`, `${ult.evidencias.join('; ')}. ${ult.quimica ? 'La química también muestra el cambio.' : 'La química no lo muestra con claridad.'}`);
    const nom = ev.nominalViscosidad;
    if (nom && nom.valor) {
      const banda = nom.temp === 100 ? ' a 100 °C' : '';
      if (nom.fuente === 'informe') chip('neutral', nom.grado && nom.grado.tipo === 'sae' ? `${nom.grado.etiqueta} (del informe) · banda${banda}` : `${nom.grado ? nom.grado.etiqueta : `VG ${nom.valor}`} (del informe)`, `Viscosidad nominal ${String(nom.valor).replace('.', ',')} cSt${banda} desde el lubricante «${(nom.grado && nom.grado.texto) || ''}»: alerta ±10 %, crítico ±15 %.`);
      else chip('neutral', 'Nominal estimado por historial', `${nom.origen}. Sin grado ISO VG en el nombre del lubricante del informe; alerta ±10 %, crítico ±15 %.`);
    }
    if (ev.cicloVigente) chip('neutral', `Ciclo de aceite ${ev.cicloVigente.n} desde ${fcl(ev.cicloVigente.desde)} · ${ev.cicloVigente.muestras} muestra${ev.cicloVigente.muestras === 1 ? '' : 's'}`);
    ev.cambios.filter((c) => c.tipo === 'relleno' && (!ult || c.fecha > ult.fecha)).slice(-1).forEach((c) => chip('caution', `Relleno probable · ${fcl(c.fecha)}`, c.evidencias.join('; ')));
    ev.cambios.filter((c) => c.tipo === 'filtracion').slice(-1).forEach((c) => chip('neutral', `Filtración ${c.origen === 'registro' ? 'registrada' : 'probable'} · ${fcl(c.fecha)}`, c.evidencias.join('; ')));
    if (ev.rul) {
      const r = ev.rul.rul;
      const lim = String(r.umbral).replace('.', ',');
      const tono = r.estado === 'superado' ? 'crit' : (r.estado === 'ok' ? (r.p10 !== null && r.p10 <= 15 ? 'warn' : 'info') : 'neutral');
      chip(tono, `${ev.rul.nombre} → ${lim}: ${textoRulRobusto(r)}`, r.motivo);
    }
    ev.avisos.forEach((a) => chip('caution', 'Revisar compartimentos mezclados', a));
  }
  const ul = $('oilMotoresRazones');
  if (ul) {
    ul.replaceChildren();
    [...ev.razones.slice(0, 4), ...pistasCausa(ev).slice(0, 2)].forEach((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      ul.appendChild(li);
    });
  }
}

function renderComponentEvents(comp) {
  renderMotoresAceite(comp);
  const list = $('oilEventsList');
  const countEl = $('oilEventsCount');
  if (!list) return;
  if (!comp) {
    list.innerHTML = '<span>Sin eventos registrados para este componente.</span>';
    if (countEl) countEl.textContent = '0 eventos';
    return;
  }
  const eventos = Array.isArray(comp.eventos) ? comp.eventos.slice().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')) : [];
  if (countEl) countEl.textContent = `${eventos.length} evento(s)`;
  if (!eventos.length) {
    list.innerHTML = '<span>Sin eventos registrados para este componente.</span>';
    return;
  }

  list.innerHTML = '';
  eventos.forEach((ev) => {
    const meta = EVENT_TYPES[ev.tipo] || EVENT_TYPES.cambio_aceite;
    const chip = document.createElement('div');
    chip.className = `inline-flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] ${meta.cls}`;
    chip.innerHTML = `
      <i class="fa-solid ${meta.icon}"></i>
      <span class="font-extrabold">${escapeHtml(meta.label)}</span>
      <span class="font-mono font-bold">${escapeHtml(formatDisplayDate(ev.fecha))}</span>
      ${ev.nota ? `<span class="opacity-80">· ${escapeHtml(ev.nota)}</span>` : ''}
      <button type="button" data-ev-graph="${escapeHtml(ev.fecha)}" class="ml-1 px-1.5 py-0.5 rounded-sm bg-white/80 hover:bg-white text-blue-700 font-bold text-[10px] border border-blue-200 transition" title="Graficar tendencia desde esta fecha">
        <i class="fa-solid fa-chart-line mr-0.5"></i>Graficar desde aquí
      </button>
      <button type="button" data-ev-del="${escapeHtml(ev.id)}" data-roles="administrador,analista" class="px-1 text-slate-400 hover:text-rose-600 font-bold" title="Eliminar evento">×</button>
    `;
    list.appendChild(chip);
  });

  list.querySelectorAll('button[data-ev-graph]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if ($('oilChartFrom')) $('oilChartFrom').value = btn.dataset.evGraph || '';
      if ($('oilChartTo')) $('oilChartTo').value = '';
      renderChart();
      notify(`Gráfico filtrado desde ${formatDisplayDate(btn.dataset.evGraph)}.`, 'info');
    });
  });

  list.querySelectorAll('button[data-ev-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.evDel;
      comp.eventos = (comp.eventos || []).filter((e) => e.id !== id);
      renderComponentEvents(comp);
      renderChart();
      notify('Evento eliminado. Recuerda presionar Guardar para persistir en Firebase.', 'info');
    });
  });
}

const CHART_PALETTE = [
  '#ef4444', // rojo (ej. Fe)
  '#06b6d4', // cyan
  '#f59e0b', // ámbar
  '#10b981', // esmeralda
  '#8b5cf6', // violeta
  '#ec4899', // rosa
  '#3b82f6', // azul
  '#f97316'  // naranjo
];

function renderChart() {
  const canvas = $('oilTrendChart');
  const comp = componentsMap[activeCompId];
  if (!canvas || !comp) return;
  if (!chartDisponible('aceite-tendencia', () => renderChart())) return;

  const vKey = $('oilChartVar').value || '__changed__';
  const chartFrom = ($('oilChartFrom') && $('oilChartFrom').value) || '';
  const chartTo = ($('oilChartTo') && $('oilChartTo').value) || '';
  const rangeLimit = Number($('oilChartRange').value || 0);

  let slice = [];
  if (chartFrom || chartTo) {
    const ranged = comp.samples.filter((s) => {
      const f = s && s.fecha ? s.fecha : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
      if (chartFrom && f < chartFrom) return false;
      if (chartTo && f > chartTo) return false;
      return true;
    });
    slice = rangeLimit > 0 ? ranged.slice(-rangeLimit) : ranged;
  } else {
    const filteredIndices = getFilteredSampleIndices(comp);
    slice = filteredIndices.map((idx) => comp.samples[idx]);
    const listaInt = intervencionesCtrl && currentMh
      ? (intervencionesCtrl.obtenerIntervencionesEquipo(currentMh).items || []).map((x) => x.intervencion)
      : [];
    const corteOil = cortesReinicioIntervenciones(listaInt, {
      oilComponents: { [activeCompId]: comp },
      componente: comp.sheetName || comp.id || activeCompId
    }).aceite;
    if (corteOil && corteOil.fecha) {
      const post = slice.filter((s) => s && s.fecha && s.fecha >= corteOil.fecha);
      if (post.length) slice = post;
    }
    if (rangeLimit > 0) slice = slice.slice(-rangeLimit);
  }

  const eventos = Array.isArray(comp.eventos) ? comp.eventos : [];
  // Cambios de aceite detectados (sin registrar) también se marcan en el eje: [CAMBIO*].
  const evMot = evaluarMotoresAceite(comp);
  const fechasCambioDet = new Set(evMot ? evMot.cambios.filter((c) => c.tipo === 'cambio' && c.origen === 'detectado').map((c) => c.fecha) : []);
  // Cambios confirmados por una OM de Control SAP: [CAMBIO OM].
  const fechasCambioSap = new Set(evMot ? evMot.cambios.filter((c) => c.tipo === 'cambio' && c.fuente === 'sap').map((c) => c.fecha) : []);
  const labels = slice.map((s, idx) => {
    const prevDate = idx > 0 ? (slice[idx - 1].fecha || '') : '';
    const curDate = s.fecha || '';
    const hitEvents = eventos.filter((ev) => ev.fecha && curDate && ev.fecha <= curDate && (!prevDate || ev.fecha > prevDate));
    const evPrefix = hitEvents.length
      ? `[${hitEvents.map((e) => (EVENT_TYPES[e.tipo] ? EVENT_TYPES[e.tipo].tag : 'EVENTO')).join('+')}] `
      : '';
    return `${evPrefix}${fechasCambioDet.has(s.fecha) ? '[CAMBIO*] ' : ''}${fechasCambioSap.has(s.fecha) ? '[CAMBIO OM] ' : ''}${s.esLineaBase ? '[BASE] ' : ''}${formatDisplayDate(s.fecha) || s.muestraNro || '—'}`;
  });

  const cs = getComputedStyle(document.documentElement);
  const cssVar = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  const cAccent = cssVar('--mp-accent', '#06b6d4');
  const cAccentBg = cssVar('--mp-accent-bg', 'rgba(6, 182, 212, 0.14)');
  const cCrit = cssVar('--status-crit', '#ef4444');
  const cMuted = cssVar('--mp-text-muted', '#94a3b8');
  const cGrid = cssVar('--mp-border', 'rgba(255, 255, 255, 0.08)');

  const datasets = [];

  if (vKey === '__changed__') {
    const sample = comp.samples[activeSampleIdx] || slice[slice.length - 1];
    const changed = [];
    if (sample) {
      comp.variables.forEach((v) => {
        const cur = parseNum(sample.values && sample.values[v.key]);
        const prev = findPrevValidValue(comp, activeSampleIdx, v.key);
        if (cur !== null && prev.val !== null && cur !== prev.val) {
          const absDiff = Math.abs(cur - prev.val);
          const pctDiff = prev.val !== 0 ? Math.abs((cur - prev.val) / prev.val) : absDiff;
          // Priorizar desgaste y contaminación por sobre aditivos
          const priority = /desgaste|contaminaci|ferrocheck/i.test(`${v.group} ${v.name}`) ? 2 : (/aditivos/i.test(v.group) ? 0.5 : 1);
          changed.push({ v, diff: Math.round((cur - prev.val) * 100) / 100, score: (absDiff + pctDiff * 10) * priority });
        }
      });
    }
    changed.sort((a, b) => b.score - a.score);
    let selectedVars = changed.slice(0, 6).map((x) => ({ v: x.v, diff: x.diff }));

    // Respaldo si no hubo cambios vs. muestra anterior: graficar primeras 3 variables clave (ej. Fe, Si, Cu)
    if (!selectedVars.length) {
      selectedVars = comp.variables
        .filter((v) => /fierro|silicio|aluminio|cobre/i.test(v.name))
        .slice(0, 4)
        .map((v) => ({ v, diff: 0 }));
    }

    selectedVars.forEach((item, idx) => {
      const color = CHART_PALETTE[idx % CHART_PALETTE.length];
      const baseName = item.v.sublabel ? `${item.v.name} (${item.v.sublabel})` : item.v.name;
      const diffTxt = item.diff > 0 ? ` (▲+${item.diff})` : item.diff < 0 ? ` (▼${item.diff})` : '';
      datasets.push({
        label: `${baseName}${diffTxt}`,
        data: slice.map((s) => parseNum(s.values[item.v.key])),
        borderColor: color,
        backgroundColor: 'transparent',
        tension: 0.25,
        fill: false,
        spanGaps: true,
        pointRadius: 3.5,
        borderWidth: 2
      });
    });
  } else {
    const v = comp.variables.find((x) => x.key === vKey);
    if (!v) return;
    const values = slice.map((s) => parseNum(s.values[v.key]));
    const lim = getVarLimit(v);
    datasets.push({
      label: v.sublabel ? `${v.name} (${v.sublabel})` : v.name,
      data: values,
      borderColor: cAccent,
      backgroundColor: cAccentBg,
      tension: 0.25,
      fill: true,
      spanGaps: true,
      pointRadius: 3.5
    });
    if (lim) {
      datasets.push({
        label: `Límite Crítico (${lim.crit})`,
        data: labels.map(() => lim.crit),
        borderColor: cCrit,
        borderDash: [6, 4],
        pointRadius: 0,
        borderWidth: 1.5
      });
    }
  }

  if (trendChart) trendChart.destroy();
  trendChart = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      devicePixelRatio: Math.max(2, window.devicePixelRatio || 1),
      plugins: { legend: { labels: { color: cMuted, font: { size: 11 } } } },
      scales: {
        x: { ticks: { color: cMuted, font: { size: 10 }, maxRotation: 45 }, grid: { color: cGrid } },
        y: { beginAtZero: true, ticks: { color: cMuted, font: { size: 10 } }, grid: { color: cGrid } }
      }
    }
  });
}

// ============================================================================
// Gestión de Componente / Muestra activa y Firebase
// ============================================================================
function setEditMode(enabled, { takeSnapshot = false, focusFirst = false, skipRender = false } = {}) {
  const comp = componentsMap[activeCompId];
  const sample = comp && Array.isArray(comp.samples) ? comp.samples[activeSampleIdx] : null;
  const hasSample = Boolean(sample);
  const next = Boolean(enabled && hasSample);
  if (next && takeSnapshot && sample) {
    editSnapshot = { compId: activeCompId, sampleIdx: activeSampleIdx, sample: deepClone(sample) };
  }
  isEditMode = next;

  const editBar = $('oilEditBar');
  if (editBar) editBar.classList.toggle('hidden', !isEditMode);

  const btnEdit = $('oilBtnEdit');
  if (btnEdit) {
    btnEdit.disabled = !hasSample;
    btnEdit.setAttribute('aria-pressed', String(isEditMode));
    btnEdit.classList.toggle('ring-2', isEditMode);
    btnEdit.classList.toggle('ring-blue-500', isEditMode);
    const lbl = btnEdit.querySelector('span');
    if (lbl) lbl.textContent = isEditMode ? 'Editando...' : 'Editar';
  }

  ['oilFecha', 'oilMuestraNro', 'oilHorasAceite', 'oilHorasComp', 'oilAvisoSap', 'oilCondicion', 'oilDiagAnalysis', 'oilDiagRecommendation'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.readOnly = !isEditMode;
    el.classList.toggle('ring-1', isEditMode);
    el.classList.toggle('ring-blue-400/60', isEditMode);
  });
  const baseChk = $('oilBaselineCheck');
  if (baseChk) baseChk.disabled = !isEditMode;

  if (!skipRender && comp && sample) {
    renderVariableTables();
  }
  if (isEditMode && focusFirst) {
    setTimeout(() => {
      const firstInp = document.querySelector('#oilGroupsContainer input.oil-actual:not([readonly])');
      if (firstInp && typeof firstInp.focus === 'function') firstInp.focus();
    }, 30);
  }
}

function loadActiveSample({ editMode = false } = {}) {
  const comp = componentsMap[activeCompId];
  if (!comp) return;
  const s = comp.samples[activeSampleIdx];
  if (!s) return;

  $('oilMetaLub').textContent = comp.meta.lubricante || '—';
  $('oilMetaLitros').textContent = comp.meta.litros || '—';
  $('oilMetaArea').textContent = comp.meta.area || '—';
  $('oilMetaTagEq').textContent = comp.meta.tagEquipo || '—';

  $('oilFecha').value = s.fecha || '';
  $('oilMuestraNro').value = s.muestraNro || '';
  $('oilHorasAceite').value = s.horasAceite || '';
  $('oilHorasComp').value = s.horasComp || '';
  $('oilAvisoSap').value = s.avisoSap || '';
  $('oilCondicion').value = s.condicion || '';
  if ($('oilBaselineCheck')) $('oilBaselineCheck').checked = Boolean(s.esLineaBase);

  editSnapshot = editMode ? { compId: activeCompId, sampleIdx: activeSampleIdx, sample: deepClone(s) } : null;
  setEditMode(editMode, { takeSnapshot: false, focusFirst: editMode, skipRender: true });

  renderDiagnosis(comp, activeSampleIdx);
  renderVariableTables();
  renderComponentEvents(comp);
  populateChartSelector(comp);
  renderChart();
}

function pickBestComponentId(compsObj) {
  const ids = Object.keys(compsObj || {});
  if (!ids.length) return '';
  let bestId = ids[0];
  let bestDate = getLatestSampleDate(compsObj[bestId]);
  ids.forEach((id) => {
    const d = getLatestSampleDate(compsObj[id]);
    if (d && (!bestDate || d > bestDate)) {
      bestDate = d;
      bestId = id;
    }
  });
  return bestId;
}

function refreshSelectors() {
  Object.values(componentsMap || {}).forEach(normalizarGruposComponente);
  const compSel = $('oilCompSelect');
  compSel.innerHTML = '';
  const ids = Object.keys(componentsMap);
  if (!ids.length) {
    compSel.innerHTML = '<option value="">Sin componentes cargados</option>';
    $('oilSampleSelect').innerHTML = '<option value="">Sin muestras</option>';
    return;
  }
  ids.forEach((id) => {
    const opt = document.createElement('option');
    opt.value = id;
    const latestD = getLatestSampleDate(componentsMap[id]);
    const latestTxt = latestD ? ` · últ. ${formatDisplayDate(latestD)}` : '';
    opt.textContent = `${etiquetaComponente(componentsMap[id], currentMh)} (${componentsMap[id].samples.length} muestras${latestTxt})`;
    compSel.appendChild(opt);
  });
  if (!activeCompId || !componentsMap[activeCompId]) activeCompId = pickBestComponentId(componentsMap);
  compSel.value = activeCompId;

  // Renderizar pestañas tipo hojas de Excel para cambiar de componente con 1 clic
  const tabsBar = $('oilComponentTabs');
  if (tabsBar) {
    if (ids.length) {
      tabsBar.classList.remove('hidden');
      tabsBar.innerHTML = '';
      ids.forEach((id) => {
        const c = componentsMap[id];
        const isActive = id === activeCompId;
        const latestD = getLatestSampleDate(c);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = isActive
          ? 'px-3.5 py-2 rounded-t-xl text-xs font-extrabold bg-white text-blue-700 border border-b-0 border-blue-300 flex items-center gap-2 transition'
          : 'px-3 py-1.5 rounded-t-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 flex items-center gap-2 transition';
        btn.innerHTML = `
          <i class="fa-solid fa-file-excel ${isActive ? 'text-emerald-600' : 'text-slate-400'}"></i>
          <span>${escapeHtml(c.sheetName || c.id)}</span>
          <span class="px-1.5 py-0.5 rounded-full text-[10px] ${isActive ? 'bg-blue-50 text-blue-700' : 'bg-white/70 text-slate-500'}">${c.samples.length}${latestD ? ` · ${formatDisplayDate(latestD)}` : ''}</span>
        `;
        btn.addEventListener('click', () => {
          if (activeCompId === id) return;
          activeCompId = id;
          activeSampleIdx = -1;
          selectedExactIndices.clear();
          refreshSelectors();
        });
        tabsBar.appendChild(btn);
      });
    } else {
      tabsBar.classList.add('hidden');
      tabsBar.innerHTML = '';
    }
  }

  const comp = componentsMap[activeCompId];
  applyWindowPreset(comp);
  const filteredIndices = getFilteredSampleIndices(comp);
  if ($('oilWindowCount')) {
    $('oilWindowCount').textContent = `${filteredIndices.length} de ${comp.samples.length} muestras`;
  }

  const sampleSel = $('oilSampleSelect');
  sampleSel.innerHTML = '';
  // Mostrar de la más reciente a la más antigua dentro de la ventana seleccionada
  for (let k = filteredIndices.length - 1; k >= 0; k--) {
    const i = filteredIndices[k];
    const s = comp.samples[i];
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `${s.fecha || 'Sin fecha'} · Muestra #${s.muestraNro || '—'}${s.avisoSap ? ' · SAP ' + s.avisoSap : ''}`;
    sampleSel.appendChild(opt);
  }
  if (!filteredIndices.includes(activeSampleIdx)) {
    activeSampleIdx = filteredIndices[filteredIndices.length - 1];
  }
  sampleSel.value = String(activeSampleIdx);
  loadActiveSample();
}

async function selectEquipo(mh) {
  let clean = String(mh || '').replace(/\s+/g, '').toUpperCase();
  if (/^\d{3,6}[A-Z]?$/.test(clean)) clean = `MH${clean}`; // "2401" → MH2401
  if (!MH_RE.test(clean)) {
    notify('Escribe el equipo como MH2401 o solo el número (2401).', 'warning');
    return;
  }
  currentMh = clean;
  $('oilEquipoInput').value = clean;
  $('oilEquipoSuggest').classList.add('hidden');
  // Menú «Ir a…»: el mismo equipo en los demás módulos y «Salud del activo» (Centro 360°).
  montarIrA($('oilEquipoInput').parentElement, clean, { id: 'oilIrA', donde: 'despues', actual: 'aceite', clase: 'no-print' });

  // Primero lo que ya hay en la copia local (instantáneo); luego se confirma con Firebase.
  const local = historicoAceite && historicoAceite[clean];
  if (local && typeof local === 'object') {
    componentsMap = deepClone(local);
    activeCompId = '';
    activeSampleIdx = -1;
    selectedExactIndices.clear();
    refreshSelectors();
  } else {
    // Sin copia local: limpiar al tiro para no dejar a la vista los componentes del equipo anterior
    // (antes, al pasar de MH2704 a MH27204 seguía viéndose RE2704 mientras llegaba Firebase).
    componentsMap = {};
    activeCompId = '';
    activeSampleIdx = -1;
    selectedExactIndices.clear();
    refreshSelectors();
  }
  try {
    const snap = await get(ref(db, `${NODE_OIL}/${clean}`));
    if (currentMh !== clean) return; // el usuario ya cambió de equipo
    const fresco = snap.val() || {};
    if (local && JSON.stringify(fresco) === JSON.stringify(local)) return;
    componentsMap = fresco;
    if (historicoAceite && typeof historicoAceite === 'object') {
      historicoAceite[clean] = fresco;
      guardarInstantanea('rtdb_aceite_historico_v1', historicoAceite).catch(() => {});
      if (window.__monconProcesarHistoricoAceite) window.__monconProcesarHistoricoAceite(historicoAceite);
    }
  } catch (e) {
    if (!local) componentsMap = {};
    else return;
  }
  activeCompId = '';
  activeSampleIdx = -1;
  selectedExactIndices.clear();
  setEditMode(false, { skipRender: true });
  refreshSelectors();
  if (intervencionesCtrl) {
    intervencionesCtrl.refrescarFechas(clean, { fechasAceite: extraerFechasMedicionesAceite(componentsMap) });
    intervencionesCtrl.setMh(clean);
  }

  // Aviso si lo guardado bajo este equipo dice otra área (ej. muestras del MH2704 área 52 guardadas en MH27204 área 82)
  const areaEquipo = digitosArea(activosMap[clean] && activosMap[clean].area);
  if (areaEquipo) {
    const ajenos = Object.values(componentsMap || {}).filter((c) => c && c.meta && digitosArea(c.meta.area) && digitosArea(c.meta.area) !== areaEquipo);
    if (ajenos.length) {
      notify(`Ojo: ${ajenos.map((c) => c.id).join(', ')} dice área ${digitosArea(ajenos[0].meta.area)}, pero ${clean} es del área ${areaEquipo}. Puede ser de otro equipo.`, 'warning');
    }
  }

  if (!Object.keys(componentsMap).length) {
    let enV2 = 0;
    try {
      const s2 = await get(query(ref(db, NODE_OIL_V2), orderByChild('mh'), equalTo(clean)));
      enV2 = s2.exists() ? Object.keys(s2.val() || {}).length : 0;
    } catch (_) { enV2 = 0; }
    notify(enV2
      ? `${clean} tiene ${enV2} muestras de una importación anterior, pero sin su ficha. Vuelve a subir su Excel en Importar y quedará consultable (no se duplica nada).`
      : `${clean} no tiene análisis de aceite cargados todavía.`, enV2 ? 'warning' : 'info');
  }
}

async function saveCurrentComponent() {
  const inputMh = ($('oilEquipoInput') && $('oilEquipoInput').value || '').trim().toUpperCase();
  if ((!currentMh || !MH_RE.test(currentMh)) && MH_RE.test(inputMh)) {
    currentMh = inputMh;
  }
  const comp = componentsMap[activeCompId];
  if (!currentMh || !MH_RE.test(currentMh) || !comp) {
    notify('Selecciona o escribe un equipo MH válido (ej. MH2705) y un componente primero.', 'warning');
    return;
  }
  const s = comp.samples[activeSampleIdx];
  if (s) {
    s.fecha = $('oilFecha').value || '';
    s.muestraNro = $('oilMuestraNro').value.trim();
    s.horasAceite = $('oilHorasAceite').value.trim();
    s.horasComp = $('oilHorasComp').value.trim();
    s.avisoSap = $('oilAvisoSap').value.trim();
    s.condicion = $('oilCondicion').value.trim();
    s.esLineaBase = Boolean($('oilBaselineCheck') && $('oilBaselineCheck').checked);
    s.diagOverride = $('oilDiagMode') ? $('oilDiagMode').value : 'auto';
    s.tipoAviso = $('oilTipoAviso') ? $('oilTipoAviso').value : 'auto';
    s.diagAnalysis = $('oilDiagAnalysis') ? $('oilDiagAnalysis').value.trim() : '';
    s.diagRecommendation = $('oilDiagRecommendation') ? $('oilDiagRecommendation').value.trim() : '';
  }
  comp.updatedAt = Date.now();
  const cleanPayload = stripUndefined(comp);

  const btn = $('oilBtnSave');
  if (btn) btn.disabled = true;
  try {
    await set(ref(db, `${NODE_OIL}/${currentMh}/${comp.id}`), cleanPayload);
    if (window.MonconAudit && window.MonconAudit.log) {
      window.MonconAudit.log('analisis_aceite', 'guardar_muestra', currentMh, `${comp.id} · ${s ? s.fecha : ''}`);
    }
    notify(`Análisis de aceite de ${currentMh} (${comp.id}) guardado en Firebase.`, 'success');
    editSnapshot = null;
    setEditMode(false, { skipRender: true });
    renderVariableTables();
    if (intervencionesCtrl) {
      intervencionesCtrl.refrescarFechas(currentMh, { fechasAceite: extraerFechasMedicionesAceite(componentsMap) });
    }
    if (window.__monconRefrescarHistoricoAceite) window.__monconRefrescarHistoricoAceite();
  } catch (err) {
    console.error('Error guardando análisis de aceite:', err);
    const msg = err && err.code === 'PERMISSION_DENIED'
      ? 'Firebase rechazó guardar por permisos. Verifica tu rol o publica firebase-rules.json.'
      : `No se pudo guardar en Firebase: ${(err && err.message) || 'error desconocido'}`;
    notify(msg, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ----------------------------------------------------------------------------
// Carga masiva: varios Excel históricos (uno por equipo/componente) en una sola
// vista previa, una sola confirmación y un solo Deshacer. Misma lectura de hojas
// (parseOilSheet), mismas llaves y misma regla: nuevas completas, existentes
// solo campos cambiados.
// ----------------------------------------------------------------------------
/**
 * Nombre a mostrar de un componente. El laboratorio a veces pone en el ID de muestra
 * un número que no es el del equipo (ej. "RE2704" en el Excel del MH27204). Se muestra
 * con el número del equipo; el ID original del Excel no se toca en la base.
 */
function etiquetaComponente(comp, mh) {
  const base = String((comp && (comp.label || comp.id)) || '');
  const num = String(mh || '').toUpperCase().replace(/^MH/, '').replace(/[A-Z]$/, '');
  if (!num) return base;
  const m = base.match(/^([A-Z]{1,4})(\d{4,6})\b/i);
  if (!m || m[2] === num) return base;
  return `${m[1]}${num}${base.slice(m[0].length)}`;
}

function esAnioOFechaAceite(numStr) {
  const s = String(numStr || '');
  if (/^(?:201\d|202\d|203\d)$/.test(s)) return true;
  if (/^(?:201\d|202\d|203\d)(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])?$/.test(s)) return true;
  return false;
}

function mhDeNombreArchivoAceite(nombre) {
  return extraerMhDeNombreArchivo(nombre, { minDigitos: 4 });
}

const digitosArea = (txt) => { const m = String(txt || '').match(/(\d{2,3})/); return m ? m[1] : ''; };

/**
 * Equipo (MH) de un Excel de aceite. Hay equipos parecidos en distintas áreas
 * (MH2704 en área 52 y MH27204 en área 82), así que si el nombre del archivo,
 * el TAG, la hoja y el ID de muestra no dicen lo mismo, gana el que calza con
 * el área del informe (IDENTIFICACIÓN AREA) según el catálogo de equipos;
 * si no se puede decidir, el nombre del archivo.
 */
function mhDeArchivoAceite(nombre, imported) {
  const delArchivo = mhDeNombreArchivoAceite(nombre);
  const internos = [];
  (imported || []).forEach((c) => {
    (Array.isArray(c.mhCandidatos) ? c.mhCandidatos : [c.mh]).forEach((m) => { if (m && MH_RE.test(m)) internos.push(m); });
  });
  const distintos = Array.from(new Set([delArchivo, ...internos].filter(Boolean)));
  if (distintos.length <= 1) return distintos[0] || '';
  const areaInforme = digitosArea((imported || []).map((c) => c.meta && c.meta.area).find(Boolean));
  if (areaInforme) {
    const calzan = distintos.filter((m) => activosMap[m] && digitosArea(activosMap[m].area) === areaInforme);
    if (calzan.length === 1) return calzan[0];
  }
  if (delArchivo) return delArchivo;
  const votos = {};
  internos.forEach((m) => { votos[m] = (votos[m] || 0) + 1; });
  return Object.entries(votos).sort((a, b) => b[1] - a[1])[0][0];
}

function itemsAceiteDeEquipo(mh, imported) {
  const items = [];
  let ultimaFechaIso = '';
  (imported || []).forEach((c) => {
    (c.samples || []).forEach((s) => {
      const fechaIso = normalizarFechaIso(s.fechaIso || s.fecha || '').slice(0, 10);
      if (fechaIso && fechaIso > ultimaFechaIso) ultimaFechaIso = fechaIso;
      const registro = {
        mh,
        compId: c.id,
        compNombre: c.nombre || c.id,
        idMuestra: s.idMuestra || s.sampleId || s.nroMuestra || '',
        fechaIso,
        muestra: s
      };
      items.push({ llave: llaveAceite(registro), registro });
    });
  });
  return { items, ultimaFechaIso };
}

/**
 * Guarda la ficha del componente (nombres, grupos y límites de cada variable +
 * muestras) en el nodo que lee el selector de equipo. Sin esto, lo importado
 * quedaba solo en aceite_muestras_v2 (sin nombres de variables) y al escribir
 * el equipo no aparecía nada. Nunca borra: si el componente ya existe, solo
 * agrega las muestras que no estaban (misma fecha + N° de muestra).
 */
async function guardarFichaComponentes(mh, imported) {
  let escritos = 0;
  let totalNuevas = 0;
  let totalActualizadas = 0;
  const creados = []; // rutas de componentes que este archivo creó (para "Archivos subidos")
  // Fusión incremental delegada a fusionarComponenteAceite (reemplaza const remapNuevo = {} manual)
  for (const c of imported || []) {
    if (!c || !c.id) continue;
    const ruta = `${NODE_OIL}/${mh}/${c.id}`;
    const snap = await get(ref(db, ruta)).catch(() => null);
    const actual = snap && snap.exists() ? snap.val() : null;
    const res = fusionarComponenteAceite(actual, c);
    if (!res.cambio) continue;
    if (res.esNuevo || !actual || !actual.variables) {
      await set(ref(db, ruta), stripUndefined({ ...res.componente, updatedAt: Date.now() }));
      if (res.esNuevo) creados.push(ruta);
    } else {
      await update(ref(db, ruta), stripUndefined({
        meta: res.componente.meta,
        variables: res.componente.variables,
        samples: res.componente.samples,
        label: res.componente.label,
        sheetName: res.componente.sheetName,
        updatedAt: Date.now()
      }));
    }
    totalNuevas += res.nuevas;
    totalActualizadas += res.actualizadas;
    escritos++;
  }
  guardarFichaComponentes.ultimosCreados = creados;
  guardarFichaComponentes.ultimoResumen = { nuevas: totalNuevas, actualizadas: totalActualizadas };
  return escritos;
}

async function fichaEstaAlDia(mh, imported) {
  const snap = await get(ref(db, `${NODE_OIL}/${mh}`)).catch(() => null);
  if (!snap || !snap.exists()) return false;
  const actualMh = snap.val() || {};
  for (const c of imported || []) {
    if (!c || !c.id) continue;
    const res = fusionarComponenteAceite(actualMh[c.id] || null, c);
    if (res.cambio) return false;
  }
  return true;
}

async function importarLoteAceite(files) {
  try {
    await ensureXLSX();
  } catch {
    notify('Librería Excel (SheetJS) aún no cargó. Recarga la página.', 'error');
    return;
  }
  const omitidos = [];
  const leidos = [];
  const prog = iniciarProgreso(files.length > 1 ? `Cargando ${files.length} Excel de aceite` : 'Cargando Excel de aceite');
  let nArchivo = 0;
  for (const file of files) {
    nArchivo++;
    prog.paso(`Leyendo ${file.name} (${nArchivo} de ${files.length})…`, (nArchivo - 1) / files.length * 0.6);
    try {
      const buf = await file.arrayBuffer();
      const archivoSha256 = await calcularSha256Hex(buf);
      const duplicado = await verificarArchivoDuplicado(archivoSha256, 'aceite');
      const wb = await leerLibroExcel(buf, { cellDates: false });
      const diagHojas = [];
      let imported = [];
      wb.SheetNames.forEach((name) => {
        const parsed = parseOilSheet(wb.Sheets[name], name, diagHojas);
        if (parsed) imported.push(parsed);
      });
      // Descartar hojas auxiliares de gráficos/resumen cuando el libro trae fichas de componentes reales
      const RE_HOJA_AUX = /^(hoja\s*\d+|sheet\s*\d+|gr[aá]ficos?(\s+de)?(\s+tendencias?)?|tendencias?|resumen)$/i;
      const tieneFichaReal = imported.some((c) => {
        const m = c.meta || {};
        return Boolean(m.idMuestra || m.empresa || m.idComponente) || !RE_HOJA_AUX.test(String(c.sheetName || '').trim());
      });
      if (tieneFichaReal) {
        imported = imported.filter((c) => {
          const m = c.meta || {};
          return Boolean(m.idMuestra || m.empresa || m.idComponente) || !RE_HOJA_AUX.test(String(c.sheetName || '').trim());
        });
      }
      if (!imported.length) {
        console.warn('[aceite] Sin hojas reconocidas en', file.name, diagHojas);
        omitidos.push(`${file.name} (sin hojas de aceite${diagHojas.length ? ` — ${diagHojas.length} hoja(s) revisada(s)` : ''})`);
        continue;
      }
      const mh = mhDeArchivoAceite(file.name, imported);
      if (!mh) { omitidos.push(`${file.name} (sin código MH)`); continue; }
      // Ya importado: solo se omite si la ficha guardada también está completa y al día.
      if (duplicado && await fichaEstaAlDia(mh, imported)) { omitidos.push(`${file.name} (ya importado)`); continue; }
      leidos.push({ file, mh, imported, archivoSha256 });
    } catch (err) {
      console.warn('No se pudo leer', file && file.name, err);
      omitidos.push(`${file.name} (no se pudo leer)`);
    }
  }
  if (!leidos.length) {
    const todosYaImportados = omitidos.length > 0 && omitidos.every((o) => o.endsWith('(ya importado)'));
    if (todosYaImportados) {
      prog.terminar({ leidos: 0, nuevos: 0, texto: 'Archivo(s) ya importado(s) previamente (sin cambios).' });
      notify(`Aceite al día: ${omitidos.join(' · ')}`, 'info');
    } else {
      prog.error(`No se importó ningún archivo. ${omitidos.join(' · ')}`);
      notify(`No se importó ningún archivo. ${omitidos.join(' · ')}`, 'warning');
    }
    return;
  }

  const items = [];
  const resumenPorEquipo = {};
  leidos.forEach(({ mh, imported }) => {
    const r = itemsAceiteDeEquipo(mh, imported);
    items.push(...r.items);
    if (r.ultimaFechaIso) {
      const prev = resumenPorEquipo[mh];
      const prevFecha = prev && prev.ultimaMedicion ? String(prev.ultimaMedicion) : '';
      if (!prev || r.ultimaFechaIso > prevFecha) {
        resumenPorEquipo[mh] = construirResumenEquipoPatch(mh, { ultimaMedicion: r.ultimaFechaIso });
      }
    }
  });
  const equipos = Array.from(new Set(leidos.map((l) => l.mh))).sort();
  const etiquetaLote = leidos.length === 1
    ? leidos[0].file.name
    : `${leidos.length} archivos · ${equipos.length} equipos (${equipos.slice(0, 6).join(', ')}${equipos.length > 6 ? '…' : ''})`;

  // Mostrar en pantalla el último equipo leído
  const ultimo = leidos[leidos.length - 1];
  componentsMap = {};
  ultimo.imported.forEach((c) => { componentsMap[c.id] = c; });
  currentMh = ultimo.mh;
  $('oilEquipoInput').value = currentMh;
  activeCompId = pickBestComponentId(componentsMap);
  activeSampleIdx = -1;
  selectedExactIndices.clear();
  refreshSelectors();

  try {
    prog.paso(`Comparando ${items.length.toLocaleString('es-CL')} muestras con la base…`, 0.7);
    const diff = await prepararVistaPreviaIncremental(items, NODE_OIL_HUELLAS_V2, NODE_OIL_V2);
    prog.paso('Revisa la vista previa para guardar…', 0.8);
    const confirmar = await confirmarVistaPreviaIncremental({
      moduloLabel: leidos.length > 1 ? 'Análisis de Aceite (carga masiva)' : 'Análisis de Aceite',
      fileName: etiquetaLote,
      diff
    });
    const guardarUltimoImport = () => {
      try {
        localStorage.setItem('moncon_ultimo_import_aceite', JSON.stringify({ mh: ultimo.mh, equipos, ts: Date.now() }));
      } catch { /* sin storage */ }
    };
    const sinCambiosV2 = (diff.nuevas.length + diff.modificadas.length) === 0;
    if (!confirmar && !sinCambiosV2) { prog.cancelado(); return; }
    prog.paso('Guardando en la base…', 0.85);
    let fichaNuevas = 0;
    let fichaActualizadas = 0;
    for (const l of leidos) {
      await guardarFichaComponentes(l.mh, l.imported);
      l.fichasCreadas = guardarFichaComponentes.ultimosCreados || [];
      const rf = guardarFichaComponentes.ultimoResumen || { nuevas: 0, actualizadas: 0 };
      fichaNuevas += Number(rf.nuevas || 0);
      fichaActualizadas += Number(rf.actualizadas || 0);
    }
    const esEmbebidoImport = window.parent !== window && /[?&]embebido=1\b/.test(String(location.search || ''));
    // Anotar cada Excel en "Archivos subidos" con lo que creó (componentes nuevos y muestras nuevas)
    const anotarArchivos = async () => {
      const llavesNuevas = new Set((diff.nuevas || []).map((n) => n && n.llave).filter(Boolean));
      for (const l of leidos) {
        const llaves = itemsAceiteDeEquipo(l.mh, l.imported).items.map((it) => it.llave).filter((k) => llavesNuevas.has(k));
        const rutas = [...(l.fichasCreadas || []), ...llaves.flatMap((k) => [`${NODE_OIL_V2}/${k}`, `${NODE_OIL_HUELLAS_V2}/${k}`])];
        const comps = l.imported.map((c) => c.id).join(', ');
        await registrarArchivoSubido({
          modulo: 'aceite', archivoNombre: l.file.name, archivoSha256: l.archivoSha256, mh: l.mh, rutas,
          resumen: `${comps} · ${llaves.length} muestra(s) nueva(s)`
        }).catch((e) => console.warn('No se pudo anotar el archivo subido', l.file.name, e));
      }
    };
    if (sinCambiosV2) {
      await anotarArchivos();
      if (window.__monconRefrescarHistoricoAceite) await window.__monconRefrescarHistoricoAceite();
      guardarUltimoImport();
      if (!esEmbebidoImport) await selectEquipo(ultimo.mh);
      const yaEstabanFinal = Math.max(0, diff.yaExistian.length - fichaNuevas - fichaActualizadas);
      prog.terminar({ leidos: items.length, nuevos: fichaNuevas, actualizados: fichaActualizadas, yaEstaban: yaEstabanFinal, unidad: 'muestras', equipos });
      const msgFicha = (fichaNuevas || fichaActualizadas)
        ? `Aceite ${equipos.join(', ')} actualizado: ${textoResumenImportacion({ nuevas: fichaNuevas, modificadas: fichaActualizadas, yaExistian: yaEstabanFinal })}.`
        : `Aceite: ${equipos.join(', ')} listo para consultar (sin muestras nuevas).`;
      notify(`${msgFicha}${omitidos.length ? ` Omitidos: ${omitidos.join(' · ')}` : ''}`, 'success');
      return;
    }
    const res = await ejecutarImportacionIncremental({
      modulo: 'aceite',
      nodoRegistros: NODE_OIL_V2,
      nodoHuellas: NODE_OIL_HUELLAS_V2,
      fileName: etiquetaLote,
      archivoSha256: leidos.length === 1 ? leidos[0].archivoSha256 : '',
      diff,
      resumenPorEquipo: Object.keys(resumenPorEquipo).length ? resumenPorEquipo : null
    });
    await anotarArchivos();
    if (window.__monconRefrescarHistoricoAceite) await window.__monconRefrescarHistoricoAceite();
    guardarUltimoImport();
    if (!esEmbebidoImport) await selectEquipo(ultimo.mh);
    const totalNuevasRes = Math.max(Number(res.escritas || 0), fichaNuevas);
    const totalActRes = Math.max(Number(res.actualizadas || 0), fichaActualizadas);
    prog.terminar({
      leidos: items.length,
      nuevos: totalNuevasRes,
      actualizados: totalActRes,
      yaEstaban: diff.yaExistian.length + (res.yaExistian || 0),
      unidad: 'muestras',
      equipos,
      extra: omitidos.length ? `Omitidos: ${omitidos.join(' · ')}` : ''
    });
    const txt = textoResumenImportacion({ nuevas: totalNuevasRes, modificadas: totalActRes, yaExistian: diff.yaExistian.length + (res.yaExistian || 0) });
    notify(`Carga masiva de aceite (${equipos.length} equipos): ${txt}.${omitidos.length ? ` Omitidos: ${omitidos.join(' · ')}` : ''}`, 'success');
  } catch (err) {
    console.error('Error en carga masiva de aceite:', err);
    prog.error('Firebase rechazó guardar. Revisa permisos o conexión.');
    notify('Los archivos se leyeron, pero Firebase rechazó guardar. Revisa permisos o conexión.', 'warning');
  }
}

/**
 * Lee el PDF del laboratorio, muestra lo encontrado y, si el usuario acepta,
 * crea una muestra nueva en el componente activo con esos valores. No graba:
 * queda para revisar en pantalla y guardar con "Guardar".
 */
async function leerPdfLaboratorio(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const comp = componentsMap[activeCompId];
  if (!comp || !Array.isArray(comp.variables) || !comp.variables.length) {
    notify('Primero elige el equipo y el componente al que corresponde el informe (sus variables guían la lectura).', 'warning');
    return;
  }
  try {
    notify(`Leyendo ${file.name}…`, 'info');
    const { texto, ocr } = await leerTextoPdf(file, { alAvanzar: (m) => notify(m, 'info') });
    const { valores, meta, encontrados } = extraerValoresDeTexto(texto, comp.variables);
    if (!encontrados) {
      notify('No encontré resultados reconocibles en ese PDF. Ingrésalos a mano con "Nueva muestra".', 'warning');
      return;
    }
    const lineas = comp.variables
      .filter((v) => valores[v.key] !== undefined)
      .map((v) => `${v.name}${v.sublabel ? ` ${v.sublabel}` : ''}: ${valores[v.key]}`);
    const cabecera = [
      `Fecha: ${meta.fecha || 'no encontrada (queda hoy)'}`,
      meta.muestraNro ? `N° muestra: ${meta.muestraNro}` : '',
      meta.horasAceite ? `Horas aceite: ${meta.horasAceite}` : '',
      ocr ? 'PDF escaneado: leído con OCR, revisa con más cuidado.' : ''
    ].filter(Boolean).join('\n');
    const ok = window.MonconUI && typeof window.MonconUI.confirm === 'function'
      ? await window.MonconUI.confirm({
        title: `Leí ${encontrados} de ${comp.variables.length} variables`,
        message: `${cabecera}\n\n${lineas.join('\n')}\n\nSe creará una muestra nueva con estos valores. Revísala y presiona Guardar para grabarla.`,
        confirmText: 'Crear muestra',
        cancelText: 'Cancelar'
      })
      : true;
    if (!ok) return;
    const hoy = new Date();
    const fecha = meta.fecha || `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    const vals = {};
    comp.variables.forEach((v) => { vals[v.key] = valores[v.key] !== undefined ? String(valores[v.key]) : ''; });
    comp.samples.push({
      id: `S-${Date.now()}`,
      fecha,
      muestraNro: meta.muestraNro || '',
      horasAceite: meta.horasAceite || '',
      horasComp: meta.horasComp || '',
      horasEquipo: '',
      avisoSap: '',
      condicion: '',
      origen: 'pdf_laboratorio',
      values: vals
    });
    activeSampleIdx = comp.samples.length - 1;
    refreshSelectors();
    setEditMode(true, { takeSnapshot: true, focusFirst: true });
    notify(`Muestra del ${fecha} creada desde el PDF en modo edición. Revisa los valores y presiona Guardar.`, 'success');
  } catch (err) {
    notify(`No se pudo leer el PDF: ${err.message || err}`, 'error');
  }
}

async function handleExcelImport(e) {
  const lista = Array.from((e.target.files) || []);
  e.target.value = '';
  if (!lista.length) return;
  // Uno o varios archivos: mismo camino (vista previa, Deshacer y ficha del equipo).
  await importarLoteAceite(lista);
}

function initModule() {
  setEditMode(false, { skipRender: true });

  intervencionesCtrl = crearControladorIntervenciones({
    bannerEl: $('oilEmergenteBanner'),
    panelEl: $('oilIntervencionesWrap'),
    tecnicaPagina: 'aceite',
    getMhActual: () => currentMh,
    getComponenteSugerido: () => {
      const comp = componentsMap[activeCompId];
      return comp ? (etiquetaComponente(comp, currentMh) || comp.id || '') : '';
    },
    onSelectMh: (mh) => selectEquipo(mh),
    onGraficarDesde: (fecha) => {
      if ($('oilChartFrom')) $('oilChartFrom').value = fecha;
      if ($('oilChartTo')) $('oilChartTo').value = '';
      renderChart();
    },
    onIntervencionGuardada: (reg) => {
      const comp = componentsMap[activeCompId];
      if (!comp || !reg) return;
      const tipoCompat = reg.tipo === 'cambio_aceite' || reg.tipo === 'filtracion'
        ? reg.tipo
        : (reg.tipo === 'cambio_componente' ? 'cambio_reductor' : '');
      if (!tipoCompat) return;
      if (!Array.isArray(comp.eventos)) comp.eventos = [];
      if (!comp.eventos.some((e) => e && e.id === reg.id)) {
        comp.eventos.push({ id: reg.id, fecha: reg.fecha, tipo: tipoCompat, nota: reg.nota || reg.componente || '' });
        renderComponentEvents(comp);
        renderChart();
      }
    },
    getFechasLocales: (mh) => {
      if (mh === currentMh) return { fechasAceite: extraerFechasMedicionesAceite(componentsMap) };
      if (historicoAceite && historicoAceite[mh]) return { fechasAceite: extraerFechasMedicionesAceite(historicoAceite[mh]) };
      return {};
    }
  });

  // Catálogo de equipos: copia local compartida con el resto de MONCON (6 h).
  leerConCache({
    clave: 'rtdb_activos_criticos',
    consulta: ref(db, COL.activosCriticos || 'activos_criticos'),
    ttlMs: TTL_LECTURA.activosCriticos,
    alRecibir: (val) => { activosMap = val || {}; }
  });

  // Al escribir un equipo completo (ej. 2401 o MH2401) se abre solo, sin Enter.
  let timerAutoEquipo = null;
  $('oilEquipoInput').addEventListener('input', () => {
    clearTimeout(timerAutoEquipo);
    const crudo = ($('oilEquipoInput').value || '').replace(/\s+/g, '').toUpperCase();
    const candidato = /^\d{3,6}[A-Z]?$/.test(crudo) ? `MH${crudo}` : crudo;
    if (MH_RE.test(candidato) && candidato !== currentMh) {
      const conocido = Boolean(activosMap[candidato] || (historicoAceite && historicoAceite[candidato]));
      const otrosQueEmpiezan = Object.keys(activosMap).some((k) => k !== candidato && k.startsWith(candidato));
      if (conocido && !otrosQueEmpiezan) {
        timerAutoEquipo = setTimeout(() => selectEquipo(candidato), 250);
      } else if (conocido || /^MH\d{4,6}[A-Z]?$/.test(candidato)) {
        timerAutoEquipo = setTimeout(() => selectEquipo(candidato), 900);
      }
    }
    const q = crudo;
    const box = $('oilEquipoSuggest');
    if (q.length < 2) { box.classList.add('hidden'); return; }
    const matches = Object.keys(activosMap)
      .filter((mh) => MH_RE.test(mh) && `${mh} ${(activosMap[mh] && activosMap[mh].descripcion) || ''}`.toUpperCase().includes(q))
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
      btn.addEventListener('click', () => selectEquipo(mh));
      box.appendChild(btn);
    });
    box.classList.remove('hidden');
  });

  $('oilEquipoInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      selectEquipo($('oilEquipoInput').value);
    }
  });

  $('oilCompSelect').addEventListener('change', () => {
    activeCompId = $('oilCompSelect').value;
    activeSampleIdx = -1;
    selectedExactIndices.clear();
    refreshSelectors();
  });

  $('oilSampleSelect').addEventListener('change', () => {
    activeSampleIdx = Number($('oilSampleSelect').value);
    loadActiveSample();
  });

  $('oilPdfLabFile')?.addEventListener('change', leerPdfLaboratorio);

  $('oilBtnNewSample').addEventListener('click', () => {
    const comp = componentsMap[activeCompId];
    if (!comp) { notify('Carga un Excel o selecciona un componente primero.', 'warning'); return; }
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const blankVals = {};
    comp.variables.forEach((v) => { blankVals[v.key] = ''; });
    comp.samples.push({
      id: `S-${Date.now()}`,
      fecha: iso,
      muestraNro: '',
      horasAceite: '',
      horasComp: '',
      horasEquipo: '',
      avisoSap: '',
      condicion: '',
      values: blankVals
    });
    activeSampleIdx = comp.samples.length - 1;
    refreshSelectors();
    setEditMode(true, { takeSnapshot: true, focusFirst: true });
    notify('Nueva muestra creada en modo edición. Ingresa los resultados del laboratorio y guarda.', 'info');
  });

  if ($('oilBtnEdit')) {
    $('oilBtnEdit').addEventListener('click', () => {
      const comp = componentsMap[activeCompId];
      if (!comp || activeSampleIdx < 0 || !comp.samples[activeSampleIdx]) {
        notify('Selecciona un equipo, componente y muestra primero.', 'warning');
        return;
      }
      if (isEditMode) return;
      setEditMode(true, { takeSnapshot: true, focusFirst: true });
      notify('Modo edición activo. Corrige errores de tipeo y presiona Guardar cambios.', 'info');
    });
  }
  if ($('oilBtnEditCancel')) {
    $('oilBtnEditCancel').addEventListener('click', () => {
      if (editSnapshot && componentsMap[editSnapshot.compId] && Array.isArray(componentsMap[editSnapshot.compId].samples)) {
        componentsMap[editSnapshot.compId].samples[editSnapshot.sampleIdx] = deepClone(editSnapshot.sample);
        activeCompId = editSnapshot.compId;
        activeSampleIdx = editSnapshot.sampleIdx;
        loadActiveSample({ editMode: false });
      } else {
        setEditMode(false);
      }
      editSnapshot = null;
      notify('Cambios descartados.', 'info');
    });
  }
  if ($('oilBtnEditSave')) {
    $('oilBtnEditSave').addEventListener('click', saveCurrentComponent);
  }

  $('oilImportFile').addEventListener('change', handleExcelImport);
  $('oilBtnSave').addEventListener('click', saveCurrentComponent);
  $('oilChartVar').addEventListener('change', renderChart);
  $('oilChartRange').addEventListener('change', renderChart);
  if ($('oilChartFrom')) $('oilChartFrom').addEventListener('change', renderChart);
  if ($('oilChartTo')) $('oilChartTo').addEventListener('change', renderChart);
  if ($('oilChartClearRange')) {
    $('oilChartClearRange').addEventListener('click', () => {
      if ($('oilChartFrom')) $('oilChartFrom').value = '';
      if ($('oilChartTo')) $('oilChartTo').value = '';
      renderChart();
    });
  }
  if ($('oilEventAddBtn')) {
    $('oilEventAddBtn').addEventListener('click', () => {
      const comp = componentsMap[activeCompId];
      if (!comp) { notify('Selecciona un equipo y componente primero.', 'warning'); return; }
      const fecha = ($('oilEventDate') && $('oilEventDate').value) || '';
      const tipo = ($('oilEventType') && $('oilEventType').value) || 'cambio_aceite';
      const nota = ($('oilEventNote') && $('oilEventNote').value.trim()) || '';
      if (!fecha) { notify('Indica la fecha del evento.', 'warning'); return; }
      if (!Array.isArray(comp.eventos)) comp.eventos = [];
      comp.eventos.push({ id: `EV-${Date.now()}`, fecha, tipo, nota });
      if ($('oilEventNote')) $('oilEventNote').value = '';
      renderComponentEvents(comp);
      renderChart();
      notify('Intervención registrada. Presiona Guardar para persistir en Firebase.', 'success');
    });
  }
async function exportOilPdf() {
  const comp = componentsMap[activeCompId];
  if (!comp || activeSampleIdx < 0 || !comp.samples[activeSampleIdx]) {
    notify('Selecciona un equipo, componente y muestra antes de generar el PDF.', 'warning');
    return;
  }

  const s = comp.samples[activeSampleIdx];
  const now = new Date();
  // Formato común de reportes (js/formato-cl.js): dd-mm-aaaa y referencia aaaammdd.
  const stamp = fechaCL(now);
  const refFecha = fechaRef(now);
  const identidad = CONFIG_PLANTA.identidad || {};

  let critCount = 0;
  let warnCount = 0;
  const rows = [];
  const last4 = getLast4SamplesWindow(comp, activeSampleIdx);

  const metaPdfRows = [
    ['Datos · N° de muestra', ...last4.map((w) => w.sample.muestraNro || '-'), '-', '-'],
    ['Datos · Fecha muestreo', ...last4.map((w) => w.sample.fecha || '-'), '-', '-'],
    ['Datos · Horas equipo', ...last4.map((w) => w.sample.horasEquipo || 'SINREG'), '-', '-'],
    ['Datos · Horas comp.', ...last4.map((w) => w.sample.horasComp || 'SINREG'), '-', '-'],
    ['Datos · Horas aceite', ...last4.map((w) => w.sample.horasAceite || 'SINREG'), '-', '-'],
    ['Datos · N° Aviso SAP', ...last4.map((w) => w.sample.avisoSap || '-'), '-', '-']
  ];
  metaPdfRows.forEach((r) => rows.push(r));

  // Mismos 7 bloques que en pantalla, en el mismo orden: una tabla por bloque.
  normalizarGruposComponente(comp);
  const bloquesPdf = [];
  const bloquePorNombre = {};
  comp.variables.forEach((v) => {
    const nombre = v.group || 'General';
    if (!bloquePorNombre[nombre]) {
      bloquePorNombre[nombre] = { nombre, rows: [], highlight: {} };
      bloquesPdf.push(bloquePorNombre[nombre]);
    }
  });
  const ordenBloquePdf = (n) => { const i = BLOQUES_ACEITE.indexOf(n); return i < 0 ? BLOQUES_ACEITE.length : i; };
  bloquesPdf.sort((a, b) => ordenBloquePdf(a.nombre) - ordenBloquePdf(b.nombre));

  comp.variables.forEach((v) => {
    const blq = bloquePorNombre[v.group || 'General'];
    const raw = s.values && s.values[v.key];
    const lim = getVarLimit(v, comp, activeSampleIdx);
    const ev = evalVariable(v, raw, comp, activeSampleIdx);
    if (ev.level === 3) critCount++;
    else if (ev.level === 2) warnCount++;

    const stateLabel = ev.level === 3 ? 'CRÍTICO' : ev.level === 2 ? 'ALERTA' : ev.level === 1 ? 'NORMAL' : 'S/D';
    if (ev.level === 3) blq.highlight[blq.rows.length] = 'critical';
    else if (ev.level === 2) blq.highlight[blq.rows.length] = 'warning';

    const varLabel = v.sublabel ? `${String(v.name).trim()} (${v.sublabel})` : String(v.name).trim();
    const limText = lim ? formatearLimiteCorto(lim) : (v.limit || '-');
    const vals4 = last4.map((w) => {
      const val = w.sample.values && w.sample.values[v.key];
      return val !== undefined && val !== null && String(val).trim() !== '' ? String(val).trim() : '-';
    });
    // Variable sin dato en ninguna de las muestras mostradas: no ocupa espacio en el PDF.
    if (vals4.every((x) => x === '-')) {
      delete blq.highlight[blq.rows.length];
      return;
    }
    blq.rows.push([varLabel, ...vals4, limText, stateLabel]);
  });

  // Fuente única de verdad: mismo veredicto que en pantalla (evaluarMuestraTribologia).
  const repPdf = buildTribologyReport(comp, activeSampleIdx);
  const mode = s.diagOverride || ($('oilDiagMode') ? $('oilDiagMode').value : 'auto');
  const effState = mode === 'auto' ? repPdf.autoState : mode;
  const tipoAviso = s.tipoAviso || ($('oilTipoAviso') ? $('oilTipoAviso').value : 'auto');
  const defAviso = mode === 'auto'
    ? repPdf.tipoAvisoSugerido
    : (effState === 'critico' ? 'AVISO A2' : effState === 'alerta' ? 'AVISO A1' : 'SIN AVISO');
  const effAviso = tipoAviso === 'auto' ? defAviso : tipoAviso;
  const statusTone = effState === 'critico' ? 'critical' : effState === 'alerta' ? 'warning' : 'normal';
  const statusText = effState === 'critico' ? `CRÍTICO · ${effAviso}` : effState === 'alerta' ? `SEGUIMIENTO · ${effAviso}` : (effAviso === 'SIN AVISO' ? 'NORMAL' : `NORMAL · ${effAviso}`);

  const analysisText = $('oilDiagAnalysis') ? $('oilDiagAnalysis').value.trim() : '';
  const recommendationText = $('oilDiagRecommendation') ? $('oilDiagRecommendation').value.trim() : '';

  const sections = [
    {
      heading: 'Diagnóstico tribológico y análisis técnico',
      tone: statusTone,
      paragraphs: [
        $('oilVerdictTitle') ? $('oilVerdictTitle').textContent.trim() : statusText,
        analysisText || ($('oilVerdictSub') ? $('oilVerdictSub').textContent.trim() : '')
      ].filter(Boolean)
    },
    ...(recommendationText ? [{
      heading: 'Recomendación',
      tone: statusTone,
      paragraphs: recommendationText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    }] : []),
    ...(Array.isArray(comp.eventos) && comp.eventos.length ? [{
      // Línea cronológica: de la intervención más antigua a la más reciente.
      heading: 'Historial de intervenciones (cambios de aceite / reductor)',
      timeline: {
        items: comp.eventos
          .slice()
          .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'))
          .map((ev) => ({
            fecha: ev.fecha ? formatDisplayDate(ev.fecha) : 's/f',
            titulo: (EVENT_TYPES[ev.tipo] && EVENT_TYPES[ev.tipo].label) || ev.tipo || 'Intervención',
            detalle: ev.nota || '',
            tone: ev.tipo === 'cambio_reductor' ? 'critical' : ev.tipo === 'cambio_aceite' ? 'warning' : 'info'
          }))
      }
    }] : []),
    // Datos de la muestra y los 7 bloques en una sola tabla con subtítulos,
    // para que el informe del equipo ocupe lo menos posible (idealmente una hoja).
    (() => {
      const filas = [{ grupo: 'Datos de la muestra' }, ...rows.map((r) => [String(r[0]).replace(/^Datos · /, ''), ...r.slice(1)])];
      const resaltado = {};
      let n = rows.length;
      bloquesPdf.filter((b) => b.rows.length).forEach((b) => {
        filas.push({ grupo: b.nombre });
        b.rows.forEach((r, i) => {
          if (b.highlight[i]) resaltado[n] = b.highlight[i];
          filas.push(r);
          n += 1;
        });
      });
      return {
        heading: `Resultados de laboratorio · últimas ${last4.length} muestras`,
        table: {
          headers: [
            'PARÁMETRO',
            ...last4.map((w) => `${w.isActual ? 'ACTUAL' : 'ANT.'} (${w.sample.fecha || '-'})`),
            'LÍM. ALERTA/CRÍT.',
            'ESTADO'
          ],
          rows: filas,
          widths: [2.6, ...last4.map(() => 0.95), 1.05, 1.05],
          highlight: resaltado
        }
      };
    })()
  ];

  if (trendChart && trendChart.canvas) {
    const rawVarName = $('oilChartVar') && $('oilChartVar').selectedOptions[0] ? $('oilChartVar').selectedOptions[0].textContent : 'Variable';
    const varName = String(rawVarName || '').replace(/^[^\p{L}\p{N}]+/u, '').trim() || 'Tendencia histórica';
    sections.push({
      heading: 'Tendencia histórica',
      image: {
        dataUrl: trendChart.canvas.toDataURL('image/png'),
        width: trendChart.canvas.width,
        height: trendChart.canvas.height,
        caption: `Evolución histórica: ${varName}`
      }
    });
  }

  try {
    await generateCorporatePdf({
      unaHoja: true,
      title: `Análisis de aceite · ${currentMh || comp.meta.tagEquipo || 'Equipo'}`,
      subtitle: subtituloPdf(etiquetaComponente(comp, currentMh) || activeCompId),
      fileName: nombreArchivoPdf('Aceite', [currentMh || 'MH', comp.id || activeCompId], s.fecha || now),
      reference: referenciaPdf('OIL', now, currentMh || 'MH'),
      status: { text: statusText, tone: statusTone },
      meta: [
        { label: 'Equipo (MH)', value: currentMh || comp.meta.tagEquipo || '—' },
        { label: 'Componente', value: etiquetaComponente(comp, currentMh) || activeCompId },
        { label: 'Fecha Muestra', value: s.fecha || '—' },
        { label: 'N° Muestra', value: s.muestraNro || '—' },
        { label: 'Lubricante / litros', value: `${comp.meta.lubricante || '—'} · ${comp.meta.litros || '—'}` },
        { label: 'Aviso SAP / condición', value: `${s.avisoSap || '—'} · ${s.condicion || '—'}` }
      ],
      kpis: [
        { label: 'Variables críticas', value: String(critCount), tone: critCount > 0 ? 'critical' : 'normal' },
        { label: 'Variables en alerta', value: String(warnCount), tone: warnCount > 0 ? 'warning' : 'normal' },
        { label: 'Horas aceite', value: s.horasAceite ? `${s.horasAceite} h` : '—', tone: 'info' },
        { label: 'Horas componente', value: s.horasComp ? `${s.horasComp} h` : '—', tone: 'navy' }
      ],
      sections
    });
  } catch (err) {
    console.error('Error generando PDF de análisis de aceite:', err);
    notify('No se pudo generar el PDF de análisis de aceite.', 'error');
  }
}

  $('oilBtnPdf').addEventListener('click', exportOilPdf);

  $('oilWindowPreset').addEventListener('change', () => {
    activeSampleIdx = -1;
    refreshSelectors();
  });
  $('oilExcelFrom').addEventListener('change', () => {
    $('oilDateFrom').value = $('oilExcelFrom').value || '';
    $('oilWindowPreset').value = 'custom';
    activeSampleIdx = -1;
    refreshSelectors();
  });
  $('oilExcelTo').addEventListener('change', () => {
    $('oilDateTo').value = $('oilExcelTo').value || '';
    $('oilWindowPreset').value = 'custom';
    activeSampleIdx = -1;
    refreshSelectors();
  });
  $('oilDateFrom').addEventListener('change', () => {
    $('oilWindowPreset').value = 'custom';
    activeSampleIdx = -1;
    refreshSelectors();
  });
  $('oilDateTo').addEventListener('change', () => {
    $('oilWindowPreset').value = 'custom';
    activeSampleIdx = -1;
    refreshSelectors();
  });
  $('oilExactLast5').addEventListener('click', () => {
    const comp = componentsMap[activeCompId];
    if (!comp || !Array.isArray(comp.samples)) return;
    selectedExactIndices.clear();
    const start = Math.max(0, comp.samples.length - 5);
    for (let i = start; i < comp.samples.length; i++) selectedExactIndices.add(i);
    activeSampleIdx = -1;
    refreshSelectors();
  });
  $('oilExactAll').addEventListener('click', () => {
    const comp = componentsMap[activeCompId];
    if (!comp || !Array.isArray(comp.samples)) return;
    selectedExactIndices.clear();
    for (let i = 0; i < comp.samples.length; i++) selectedExactIndices.add(i);
    activeSampleIdx = -1;
    refreshSelectors();
  });
  $('oilExactClear').addEventListener('click', () => {
    selectedExactIndices.clear();
    activeSampleIdx = -1;
    refreshSelectors();
  });

  if ($('oilDiagMode')) {
    $('oilDiagMode').addEventListener('change', () => {
      const comp = componentsMap[activeCompId];
      if (!comp || activeSampleIdx < 0 || !comp.samples[activeSampleIdx]) return;
      comp.samples[activeSampleIdx].diagOverride = $('oilDiagMode').value;
      renderDiagnosis(comp, activeSampleIdx, false);
    });
  }
  if ($('oilTipoAviso')) {
    $('oilTipoAviso').addEventListener('change', () => {
      const comp = componentsMap[activeCompId];
      if (!comp || activeSampleIdx < 0 || !comp.samples[activeSampleIdx]) return;
      comp.samples[activeSampleIdx].tipoAviso = $('oilTipoAviso').value;
      renderDiagnosis(comp, activeSampleIdx, false);
    });
  }
  if ($('oilDiagRegen')) {
    $('oilDiagRegen').addEventListener('click', () => {
      const comp = componentsMap[activeCompId];
      if (!comp || activeSampleIdx < 0 || !comp.samples[activeSampleIdx]) return;
      comp.samples[activeSampleIdx].diagAnalysis = '';
      comp.samples[activeSampleIdx].diagRecommendation = '';
      renderDiagnosis(comp, activeSampleIdx, true);
      notify('Análisis técnico y recomendación regenerados desde los datos.', 'info');
    });
  }
  if ($('oilDiagAnalysis')) {
    $('oilDiagAnalysis').addEventListener('input', () => {
      const comp = componentsMap[activeCompId];
      if (comp && activeSampleIdx >= 0 && comp.samples[activeSampleIdx]) {
        comp.samples[activeSampleIdx].diagAnalysis = $('oilDiagAnalysis').value;
      }
    });
  }
  if ($('oilDiagRecommendation')) {
    $('oilDiagRecommendation').addEventListener('input', () => {
      const comp = componentsMap[activeCompId];
      if (comp && activeSampleIdx >= 0 && comp.samples[activeSampleIdx]) {
        comp.samples[activeSampleIdx].diagRecommendation = $('oilDiagRecommendation').value;
      }
    });
  }

  // ==========================================================================
  // PDF Consolidado Multi-Equipo (elegir equipos o los subidos hoy)
  // ==========================================================================
  let batchItems = [];
  const batchSelected = new Set();

  function isSameLocalDay(ts) {
    if (!ts) return false;
    const d = new Date(ts);
    const now = new Date();
    return d.getFullYear() === now.getFullYear()
      && d.getMonth() === now.getMonth()
      && d.getDate() === now.getDate();
  }

  function updateBatchCount() {
    if ($('oilBatchSelCount')) {
      $('oilBatchSelCount').textContent = `${batchSelected.size} seleccionado(s)`;
    }
  }

  function renderBatchList() {
    const box = $('oilBatchList');
    if (!box) return;
    if (!batchItems.length) {
      box.innerHTML = '<div class="p-3 text-center text-slate-400">No hay análisis de aceite guardados en Firebase.</div>';
      updateBatchCount();
      return;
    }
    box.innerHTML = '';
    batchItems.forEach((item) => {
      const row = document.createElement('label');
      row.className = 'flex items-center justify-between gap-2 px-2.5 py-2 hover:bg-white cursor-pointer rounded-lg';
      const checked = batchSelected.has(item.uid);
      const todayBadge = item.isToday ? '<span class="px-1.5 py-0.5 rounded-sm bg-blue-100 text-blue-700 text-[9px] font-extrabold">HOY</span>' : '';
      const stateCls = item.state === 'critico'
        ? 'bg-rose-100 text-rose-700'
        : item.state === 'alerta'
          ? 'bg-amber-100 text-amber-800'
          : 'bg-emerald-100 text-emerald-700';
      row.innerHTML = `
        <div class="flex items-center gap-2 min-w-0">
          <input type="checkbox" data-batch-uid="${escapeHtml(item.uid)}" ${checked ? 'checked' : ''} class="rounded-sm border-slate-300 text-emerald-600" />
          <div class="min-w-0">
            <div class="font-bold text-slate-800 truncate">${escapeHtml(item.mh)} · ${escapeHtml(etiquetaComponente(item.comp, item.mh) || item.compId)} ${todayBadge}</div>
            <div class="text-[10px] text-slate-500">Últ. muestra: ${escapeHtml(formatDisplayDate(item.sample.fecha))}${item.sample.muestraNro ? ` (#${escapeHtml(item.sample.muestraNro)})` : ''}</div>
          </div>
        </div>
        <span class="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${stateCls}">${item.stateLabel}</span>
      `;
      box.appendChild(row);
    });

    box.querySelectorAll('input[data-batch-uid]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) batchSelected.add(cb.dataset.batchUid);
        else batchSelected.delete(cb.dataset.batchUid);
        updateBatchCount();
      });
    });
    updateBatchCount();
  }

  async function openBatchPdfModal() {
    const modal = $('oilBatchPdfModal');
    const box = $('oilBatchList');
    if (!modal || !box) return;
    modal.classList.remove('hidden');
    box.innerHTML = '<div class="p-3 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Cargando equipos desde Firebase...</div>';

    try {
      const snap = await get(ref(db, NODE_OIL));
      const allData = snap.val() || {};
      batchItems = [];
      batchSelected.clear();

      Object.entries(allData).forEach(([mh, comps]) => {
        if (!MH_RE.test(mh) || !comps || typeof comps !== 'object') return;
        Object.entries(comps).forEach(([compId, comp]) => {
          if (!comp || !Array.isArray(comp.samples) || !comp.samples.length) return;
          normalizarGruposComponente(comp);
          // Tomar la muestra más reciente y filtrar solo componentes con muestras 2026
          let lastIdx = -1;
          let maxDate = '';
          comp.samples.forEach((s, i) => {
            const f = s && s.fecha ? String(s.fecha) : '';
            if (/^\d{4}-\d{2}-\d{2}$/.test(f) && f >= maxDate) {
              maxDate = f;
              lastIdx = i;
            }
          });
          if (lastIdx < 0) lastIdx = comp.samples.length - 1;

          const sample = comp.samples[lastIdx];
          const rep = buildTribologyReport(comp, lastIdx);
          const mode = sample.diagOverride || 'auto';
          const state = mode === 'auto' ? rep.autoState : mode;
          const stateLabel = state === 'critico' ? 'CRÍTICO · A2' : state === 'alerta' ? 'SEGUIMIENTO · A1' : 'NORMAL';
          const isToday = isSameLocalDay(comp.updatedAt);
          const uid = `${mh}::${compId}`;
          batchItems.push({ uid, mh, compId, comp, sample, lastIdx, rep, state, stateLabel, isToday, maxDate, updatedAt: comp.updatedAt || 0 });
        });
      });

      batchItems.sort((a, b) => (b.maxDate || '').localeCompare(a.maxDate || '') || ((b.updatedAt || 0) - (a.updatedAt || 0)));
      // Pre-seleccionar los subidos hoy; si no hay de hoy, el equipo actual
      const todayItems = batchItems.filter((x) => x.isToday);
      if (todayItems.length) {
        todayItems.forEach((x) => batchSelected.add(x.uid));
      } else if (currentMh && activeCompId) {
        const curUid = `${currentMh}::${activeCompId}`;
        if (batchItems.some((x) => x.uid === curUid)) batchSelected.add(curUid);
      }
      renderBatchList();
    } catch (err) {
      console.error('Error cargando lista multi-equipo:', err);
      box.innerHTML = '<div class="p-3 text-center text-rose-600">No se pudo leer la lista de equipos desde Firebase.</div>';
    }
  }

  async function generateBatchOilPdf() {
    const chosen = batchItems.filter((x) => batchSelected.has(x.uid));
    if (!chosen.length) {
      notify('Selecciona al menos un equipo para generar el PDF consolidado.', 'warning');
      return;
    }

    const now = new Date();
    // Formato común de reportes (js/formato-cl.js): dd-mm-aaaa y referencia aaaammdd.
    const stamp = fechaCL(now);
    const refFecha = fechaRef(now);
    const identidad = CONFIG_PLANTA.identidad || {};

    let critTotal = 0;
    let warnTotal = 0;
    let normTotal = 0;
    const summaryRows = [];
    const summaryHighlight = {};

    const findVarVal = (comp, sample, regex) => {
      const v = (comp.variables || []).find((x) => regex.test(String(x.name || '')));
      if (!v) return '—';
      const raw = sample.values && sample.values[v.key];
      return raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw).trim() : '—';
    };

    const detailSections = [];
    chosen.forEach((item, idx) => {
      if (item.state === 'critico') { critTotal++; summaryHighlight[idx] = 'critical'; }
      else if (item.state === 'alerta') { warnTotal++; summaryHighlight[idx] = 'warning'; }
      else { normTotal++; }

      const feVal = findVarVal(item.comp, item.sample, /fierro|\(fe\)/i);
      const siVal = findVarVal(item.comp, item.sample, /silicio|\(si\)/i);
      const iso6 = findVarVal(item.comp, item.sample, /^>\s*6$/);
      const iso14 = findVarVal(item.comp, item.sample, /^>\s*14$/);
      const isoTxt = (iso6 !== '—' || iso14 !== '—') ? `${iso6}/${iso14}` : '—';

      summaryRows.push([
        item.mh,
        etiquetaComponente(item.comp, item.mh) || item.compId,
        formatDisplayDate(item.sample.fecha),
        feVal,
        siVal,
        isoTxt,
        item.stateLabel
      ]);

      const analysisTxt = item.sample.diagAnalysis || item.rep.analysisText;
      const recTxt = item.sample.diagRecommendation || item.rep.recommendationText;
      detailSections.push({
        heading: `${item.mh} — ${etiquetaComponente(item.comp, item.mh) || item.compId} (${formatDisplayDate(item.sample.fecha)} · ${item.stateLabel})`,
        tone: item.state === 'critico' ? 'critical' : item.state === 'alerta' ? 'warning' : 'normal',
        paragraphs: [
          `Análisis Técnico: ${analysisTxt}`,
          ...recTxt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => (i === 0 ? `Recomendación: ${l}` : l))
        ]
      });
    });

    const overallTone = critTotal > 0 ? 'critical' : warnTotal > 0 ? 'warning' : 'normal';
    const overallStatus = critTotal > 0 ? `${critTotal} CRÍTICO(S)` : warnTotal > 0 ? `${warnTotal} EN SEGUIMIENTO` : 'TODOS NORMALES';

    try {
      await generateCorporatePdf({
        title: `Informe consolidado de análisis de aceite (${chosen.length} ${chosen.length === 1 ? 'equipo' : 'equipos'})`,
        subtitle: subtituloPdf(`Fecha ${stamp}`),
        fileName: nombreArchivoPdf('Aceite-Consolidado', `${chosen.length}eq`, now),
        reference: referenciaPdf('OIL-LOTE', now),
        status: { text: overallStatus, tone: overallTone },
        meta: [
          { label: 'Fecha emisión', value: stamp },
          { label: 'Equipos incluidos', value: chosen.map((x) => x.mh).filter((v, i, a) => a.indexOf(v) === i).join(', ') }
        ],
        kpis: [
          { label: 'Componentes', value: String(chosen.length), tone: 'navy' },
          { label: 'Críticos (A2)', value: String(critTotal), tone: critTotal > 0 ? 'critical' : 'normal' },
          { label: 'Seguimiento (A1)', value: String(warnTotal), tone: warnTotal > 0 ? 'warning' : 'normal' },
          { label: 'Normales', value: String(normTotal), tone: 'normal' }
        ],
        sections: [
          {
            heading: 'Resumen ejecutivo de equipos evaluados',
            table: {
              headers: ['Equipo', 'Componente', 'Fecha', 'Fe (ppm)', 'Si (ppm)', 'ISO 6/14', 'Estado'],
              rows: summaryRows,
              widths: [0.9, 2.2, 0.9, 0.8, 0.8, 0.9, 1.1],
              highlight: summaryHighlight
            }
          },
          ...detailSections
        ]
      });
      $('oilBatchPdfModal').classList.add('hidden');
    } catch (err) {
      console.error('Error generando PDF consolidado:', err);
      notify('No se pudo generar el PDF consolidado.', 'error');
    }
  }

  if ($('oilBtnBatchPdf')) $('oilBtnBatchPdf').addEventListener('click', openBatchPdfModal);
  if ($('oilBtnArchivos')) $('oilBtnArchivos').addEventListener('click', () => abrirArchivosSubidos('aceite', {
    onCambio: () => {
      if (window.__monconRefrescarHistoricoAceite) window.__monconRefrescarHistoricoAceite();
      if (currentMh) { if (historicoAceite) delete historicoAceite[currentMh]; selectEquipo(currentMh); }
    }
  }));
  if ($('oilBatchClose')) $('oilBatchClose').addEventListener('click', () => $('oilBatchPdfModal').classList.add('hidden'));
  if ($('oilBatchCancel')) $('oilBatchCancel').addEventListener('click', () => $('oilBatchPdfModal').classList.add('hidden'));
  if ($('oilBatchTodayBtn')) {
    $('oilBatchTodayBtn').addEventListener('click', () => {
      batchSelected.clear();
      batchItems.filter((x) => x.isToday).forEach((x) => batchSelected.add(x.uid));
      renderBatchList();
    });
  }
  if ($('oilBatchAllBtn')) {
    $('oilBatchAllBtn').addEventListener('click', () => {
      batchItems.forEach((x) => batchSelected.add(x.uid));
      renderBatchList();
    });
  }
  if ($('oilBatchNoneBtn')) {
    $('oilBatchNoneBtn').addEventListener('click', () => {
      batchSelected.clear();
      renderBatchList();
    });
  }
  if ($('oilBatchGenerate')) $('oilBatchGenerate').addEventListener('click', generateBatchOilPdf);

  // ==========================================================================
  // Panel Histórico de Análisis Subidos (Control de Avisos y Seguimiento)
  // ==========================================================================
  let histBoardItems = [];
  let histBoardFilter = 'all';

  function renderHistoryBoard() {
    const tbody = $('oilHistTableBody');
    const lblCount = $('oilHistCountLabel');
    if (!tbody) return;

    const critN = histBoardItems.filter((x) => x.state === 'critico').length;
    const warnN = histBoardItems.filter((x) => x.state === 'alerta').length;
    const normN = histBoardItems.filter((x) => x.state === 'normal').length;
    if ($('oilHistBadgeCrit')) $('oilHistBadgeCrit').textContent = `${critN} Aviso A2`;
    if ($('oilHistBadgeWarn')) $('oilHistBadgeWarn').textContent = `${warnN} Seguimiento A1`;
    if ($('oilHistBadgeNorm')) $('oilHistBadgeNorm').textContent = `${normN} Normal`;

    const filtered = histBoardItems.filter((x) => {
      if (histBoardFilter === 'all') return true;
      if (histBoardFilter === 'today') return x.isToday;
      return x.state === histBoardFilter;
    });

    if (lblCount) lblCount.textContent = `Mostrando ${filtered.length} de ${histBoardItems.length} componente(s)`;

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-4 text-center text-slate-400">Sin análisis en este filtro.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map((item) => {
      const actionBadge = item.state === 'critico'
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-700 border border-rose-200">Requiere aviso a2</span>'
        : item.state === 'alerta'
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">Seguimiento · a1</span>'
          : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">NORMAL</span>';
      const todayTag = item.isToday ? ' <span class="px-1 py-0.5 rounded-sm bg-blue-100 text-blue-700 text-[9px] font-extrabold">HOY</span>' : '';
      return `
        <tr class="hover:bg-slate-50/90">
          <td class="py-2 px-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">${escapeHtml(item.mh)}${todayTag}</td>
          <td class="py-2 px-2.5 text-slate-700 font-semibold">${escapeHtml(etiquetaComponente(item.comp, item.mh) || item.compId)}</td>
          <td class="py-2 px-2 text-center text-slate-600 whitespace-nowrap">${escapeHtml(formatDisplayDate(item.sample.fecha))}</td>
          <td class="py-2 px-2 text-center font-mono text-[11px] text-slate-700 whitespace-nowrap">Fe:${escapeHtml(item.fe)} · Si:${escapeHtml(item.si)} · ISO:${escapeHtml(item.iso)}</td>
          <td class="py-2 px-2 text-center whitespace-nowrap">${actionBadge}</td>
          <td class="py-2 px-2 text-center font-mono text-[11px] text-slate-600">${escapeHtml(item.sample.avisoSap || '—')}</td>
          <td class="py-2 px-2 text-right"><div class="inline-flex items-center justify-end gap-1.5">
            ${item.state === 'critico' || item.state === 'alerta' ? enlaceCrearSeguimientoHtml({
    mh: item.mh,
    origen: 'aceite',
    titulo: `Aceite ${etiquetaComponente(item.comp, item.mh) || item.compId}`,
    detalle: `${item.state === 'critico' ? 'A2' : 'A1'} · Fe:${item.fe} · Si:${item.si} · ISO:${item.iso} · muestra ${formatDisplayDate(item.sample.fecha)}`,
    puntos: [etiquetaComponente(item.comp, item.mh) || item.compId],
    muestraId: item.sample.id || '',
    om: item.sample.avisoSap || '',
    frecuencia: item.state === 'critico' ? 3 : 7
  }, { compacto: true }) : ''}
            <button type="button" data-open-mh="${escapeHtml(item.mh)}" data-open-comp="${escapeHtml(item.compId)}"
              class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition">
              Abrir
            </button>
          </div></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('button[data-open-mh]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mh = btn.dataset.openMh;
        const cid = btn.dataset.openComp;
        await selectEquipo(mh);
        if (cid && componentsMap[cid]) {
          activeCompId = cid;
          activeSampleIdx = -1;
          selectedExactIndices.clear();
          refreshSelectors();
        }
        notify(`Cargado ${mh} (${cid}).`, 'info');
      });
    });
  }

  if ($('oilHistFilters')) {
    $('oilHistFilters').querySelectorAll('button[data-hfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        histBoardFilter = btn.dataset.hfilter || 'all';
        $('oilHistFilters').querySelectorAll('button[data-hfilter]').forEach((b) => {
          b.classList.toggle('ring-2', b === btn);
          b.classList.toggle('ring-blue-500', b === btn);
        });
        renderHistoryBoard();
      });
    });
  }

  // Histórico completo: copia local (15 min) en vez de escucha en vivo de todo el nodo,
  // que era lo que demoraba la página y la apertura del equipo. Se relee al guardar/importar.
  const procesarHistorico = (allData) => {
    historicoAceite = allData;

    const list = [];
    const findVal = (comp, sample, re) => {
      const v = (comp.variables || []).find((x) => re.test(String(x.name || '')));
      if (!v) return '—';
      const raw = sample.values && sample.values[v.key];
      return raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw).trim() : '—';
    };

    Object.entries(allData).forEach(([mh, comps]) => {
      if (!MH_RE.test(mh) || !comps || typeof comps !== 'object') return;
      Object.entries(comps).forEach(([compId, comp]) => {
        if (!comp || !Array.isArray(comp.samples) || !comp.samples.length) return;
        // Tomar la muestra con fecha más reciente y excluir componentes sin muestras 2026
        let lastIdx = -1;
        let maxDate = '';
        comp.samples.forEach((s, i) => {
          const f = s && s.fecha ? String(s.fecha) : '';
          if (/^\d{4}-\d{2}-\d{2}$/.test(f) && f >= maxDate) {
            maxDate = f;
            lastIdx = i;
          }
        });
        if (lastIdx < 0) lastIdx = comp.samples.length - 1;

        const sample = comp.samples[lastIdx];
        const rep = buildTribologyReport(comp, lastIdx);
        const mode = sample.diagOverride || 'auto';
        const state = mode === 'auto' ? rep.autoState : mode;
        const priority = state === 'critico' ? 3 : state === 'alerta' ? 2 : 1;
        const iso6 = findVal(comp, sample, /^>\s*6$/);
        const iso14 = findVal(comp, sample, /^>\s*14$/);
        list.push({
          mh,
          compId,
          comp,
          sample,
          state,
          priority,
          maxDate,
          isToday: isSameLocalDay(comp.updatedAt),
          updatedAt: comp.updatedAt || 0,
          fe: findVal(comp, sample, /fierro|\(fe\)/i),
          si: findVal(comp, sample, /silicio|\(si\)/i),
          iso: (iso6 !== '—' || iso14 !== '—') ? `${iso6}/${iso14}` : '—'
        });
      });
    });

    list.sort((a, b) => (b.priority - a.priority) || (b.maxDate || '').localeCompare(a.maxDate || ''));
    histBoardItems = list;
    renderHistoryBoard();
  };
  window.__monconProcesarHistoricoAceite = procesarHistorico;
  window.__monconRefrescarHistoricoAceite = async () => {
    try {
      const snap = await get(ref(db, NODE_OIL));
      const fresh = snap.val() || {};
      await guardarInstantanea('rtdb_aceite_historico_v1', fresh);
      procesarHistorico(fresh);
    } catch { /* sin red */ }
  };
  leerConCache({
    clave: 'rtdb_aceite_historico_v1',
    consulta: ref(db, NODE_OIL),
    ttlMs: 15 * 60 * 1000,
    alRecibir: (val) => procesarHistorico(val || {})
  });

  // Abrir equipo automáticamente si viene ?mh= en la URL o se acaba de importar (< 30 min)
  const esEmbebido = window.parent !== window && /[?&]embebido=1\b/.test(String(location.search || ''));
  if (!esEmbebido) {
    let mhAuto = '';
    try { mhAuto = leerMhDeUrl(location.search); } catch { /* nada */ }
    if (!mhAuto) {
      try {
        const ult = JSON.parse(localStorage.getItem('moncon_ultimo_import_aceite') || 'null');
        if (ult && ult.mh && (Date.now() - Number(ult.ts || 0)) < 30 * 60 * 1000) mhAuto = String(ult.mh).trim().toUpperCase();
      } catch { /* nada */ }
    }
    if (mhAuto && MH_RE.test(mhAuto)) selectEquipo(mhAuto);
  }
}

const panchaAutoCache = new Map();
let panchaAutoSeq = 0;

async function runPanchaForActiveOilSample(comp, sampleIdx, { force = false } = {}) {
  const mh = String(currentMh || ($('oilEquipoInput') && $('oilEquipoInput').value) || '').trim().toUpperCase();
  const sample = comp && Array.isArray(comp.samples) ? comp.samples[sampleIdx] : null;
  const analysisEl = $('oilDiagAnalysis');
  const recEl = $('oilDiagRecommendation');
  const statusEl = $('oilDiagPanchaStatus');
  const btn = $('oilDiagPanchaBtn');
  if (!mh || !comp || !sample) return;

  const rep = buildTribologyReport(comp, sampleIdx);
  const formatearSalidaPancha = (d) => [
    `VEREDICTO NORMATIVO (fijo): ${rep.autoState.toUpperCase()} — ${rep.tipoAvisoSugerido}. ${rep.reglaAplicada}`,
    d.causasProbables && d.causasProbables.length ? `Hipótesis y causas complementarias (PanchItA):\n- ${d.causasProbables.join('\n- ')}` : '',
    d.puntosVerificar && d.puntosVerificar.length ? `Checklist de terreno:\n- ${d.puntosVerificar.join('\n- ')}` : '',
    d.datosFaltantes && d.datosFaltantes.length ? `Datos recomendados para confirmar:\n- ${d.datosFaltantes.join('\n- ')}` : ''
  ].filter(Boolean).join('\n\n');

  const cacheKey = `${mh}::${comp.id || ''}::${sample.fecha || sampleIdx}::${rep.autoState}::${rep.critCount}`;
  if (!force && panchaAutoCache.has(cacheKey)) {
    const cached = panchaAutoCache.get(cacheKey);
    if (cached && cached.ok && cached.data) {
      if (statusEl) statusEl.classList.add('hidden');
      if (analysisEl) analysisEl.value = formatearSalidaPancha(cached.data);
      if (recEl && cached.data.recomendacion) recEl.value = cached.data.recomendacion;
    }
    return;
  }

  const mySeq = ++panchaAutoSeq;
  const compLabel = etiquetaComponente(comp, currentMh) || comp.nombre || comp.id || '';
  const namedValues = {};
  if (Array.isArray(comp.variables)) {
    comp.variables.forEach((v) => {
      if (!v || !v.key) return;
      const val = sample.values ? sample.values[v.key] : '';
      if (val === '' || val === null || val === undefined) return;
      const ev = evalVariable(v, val, comp, sampleIdx);
      const prev = findPrevValidValue(comp, sampleIdx, v.key);
      const label = v.sublabel ? `${v.name} (${v.sublabel})` : (v.name || v.key);
      namedValues[label] = {
        valor: val,
        estado: ev.state,
        limite: ev.limit ? ev.limit.texto : '—',
        anterior: prev.val
      };
    });
  }
  const rawSample = JSON.stringify({
    fecha: sample.fecha || '',
    lubricante: (comp.meta && comp.meta.lubricante) || '',
    valores: namedValues
  }).slice(0, 3200);

  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.textContent = 'PanchItA complementando análisis normativo...';
    statusEl.classList.remove('hidden');
  }

  try {
    const res = await analizarConPancha(
      {
        equipo: mh,
        componente: compLabel,
        tecnica: 'Lubricación / análisis de aceite',
        hechosNormativos: rep.hechosNormativos,
        descripcion: [
          `Complementa el diagnóstico tribológico determinista para ${mh}${compLabel ? ` — ${compLabel}` : ''} (muestra ${sample.fecha || ''}).`,
          `Veredicto normativo FIJO: ${rep.autoState.toUpperCase()} — ${rep.tipoAvisoSugerido}. ${rep.reglaAplicada}`,
          rep.findingsPlain.length ? `Hallazgos exactos:\n${rep.findingsPlain.slice(0, 10).join('\n')}` : ''
        ].filter(Boolean).join('\n\n'),
        mediciones: rawSample ? { muestra_activa: rawSample } : null
      },
      { especialista: 'lubricantes' }
    );

    if (mySeq !== panchaAutoSeq) return;

    if (!res || !res.ok || !res.data) {
      if (statusEl) {
        statusEl.textContent = getMensajeFalloTotal();
        statusEl.classList.remove('hidden');
      }
      return;
    }

    panchaAutoCache.set(cacheKey, res);
    if (statusEl) statusEl.classList.add('hidden');

    const d = res.data;
    if (analysisEl) {
      analysisEl.value = formatearSalidaPancha(d);
      analysisEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (recEl && d.recomendacion) {
      recEl.value = d.recomendacion;
      recEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
  } catch (e) {
    if (mySeq === panchaAutoSeq && statusEl) {
      statusEl.textContent = getMensajeFalloTotal();
      statusEl.classList.remove('hidden');
    }
  } finally {
    if (mySeq === panchaAutoSeq && btn) btn.disabled = false;
  }
}

function bindPanchaAceite() {
  const btn = $('oilDiagPanchaBtn');
  if (!btn || btn.dataset.panchaBound) return;
  btn.dataset.panchaBound = '1';

  btn.addEventListener('click', () => {
    const comp = componentsMap[activeCompId];
    if (!comp || activeSampleIdx < 0) return;
    runPanchaForActiveOilSample(comp, activeSampleIdx, { force: true });
  });
}

if (window.MonconAuth && window.MonconAuth.user) {
  initModule();
  bindPanchaAceite();
} else {
  document.addEventListener('moncon-auth-ready', () => {
    initModule();
    bindPanchaAceite();
  }, { once: true });
}
