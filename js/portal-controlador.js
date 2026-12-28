// ============================================================================
// portal-controlador.js — Controlador principal del Portal (index.html)
// Extraído del <script type="module"> en línea para habilitar Oxlint y caché.
// ============================================================================

import { db, ref, onValue, get, query, orderByChild, startAt, equalTo, limitToLast } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-28c';
import {
  construirIndiceCiclosPorEquipo,
  obtenerInfoSemanaPms,
  esCodigoMhValido
} from './ciclos-sync.js?v=2026-12-28c';
import {
  VENTANA_CICLOS,
  fechaDesdeVentanaCiclos,
  ultimosPorClave,
  ventanaHistorialOm,
  calcularEstadoCiclos,
  resumirKpisCiclos,
  aplicarVentanaRegistrosV2,
  ultimosDatosDesdeResumen
} from './ciclos-indice.js?v=2026-12-26ez';
import { SEMANAS_PMS_FUSIONADAS } from './semana-pms.js?v=2026-12-26a';
import { calcularKpisDynamox } from './dynamox-core.js?v=2026-12-28c';
import { cruzarCiclosSap } from './cruce-ciclos-sap.js?v=2026-12-26r31';
import { contarEquipos } from './equipos-maestro.js?v=2026-12-26r31';
import { guardarRegistrosCache, leerRegistrosCache, getUltimaActualizacion } from './cache-local.js?v=2026-12-22j';
import {
  leerConCache,
  escuchar,
  actualizarAhora,
  suscribirVentanaDelta,
  suscribirResumenEquipos,
  suscribirKpisPortal,
  consultaClavesMh,
  TTL_LECTURA,
  ESTADO_HALLAZGO_ACTIVO,
  fusionarHallazgos,
  unirHistorialOm
} from './rtdb-lectura.js?v=2026-12-28c';
import {
  agregadoHistorialValido,
  ultimoInformeDeMh,
  totalInformesPortal
} from './historial-contador-core.js?v=2026-12-26a';

function paintPortalKpisObject(k, suffixAge = '') {
  if (!k || typeof k !== 'object') return;
  const age = suffixAge ? ` · ${suffixAge}` : '';
  if (!state.loaded.activos && k.criticosActivos) {
    const valCrit = Number(k.criticosActivos.valor || 0);
    setText('kpiCriticosActivos', valCrit.toLocaleString('es-CL'));
    setText('triageCriticos', valCrit.toLocaleString('es-CL'));
    setText('kpiCriticosActivosSub', `${k.criticosActivos.enAlerta || 0} en alerta · ${k.criticosActivos.etiqueta || 'activos críticos'}${age}`);
  }
  if (!state.loaded.hallazgos && k.hallazgosActivos) {
    setText('kpiHallazgosActivos', Number(k.hallazgosActivos.valor || 0).toLocaleString('es-CL'));
    setText('kpiHallazgosActivosSub', `${k.hallazgosActivos.etiqueta || 'hallazgos activos'}${age}`);
  }
  // Solo se pinta el valor precalculado si viene con la misma regla que Ciclos (js/ciclos-indice.js);
  // los valores antiguos usaban equipos_resumen_v1 y no cuadraban con el módulo.
  if (!state.loaded.ciclos && k.equiposCiclo && k.equiposCiclo.regla === 'ciclos-indice' && k.equiposCiclo.valor > 0) {
    const valCiclo = Number(k.equiposCiclo.valor);
    const valFuera = Number(k.equiposCiclo.fueraCiclo || 0);
    setText('kpiEquiposCiclo', valCiclo.toLocaleString('es-CL'));
    setText('triageCiclos', valFuera.toLocaleString('es-CL'));
    setText('kpiEquiposCicloSub', `${valFuera} fuera de ciclo · universo Ciclos: ${valCiclo} equipos${age}`);
  }
  if (!state.loaded.dynamox && k.dynamox && Number.isFinite(Number(k.dynamox.sensores))) {
    setText('kpiDynamoxAlerta', Number(k.dynamox.sensores).toLocaleString('es-CL'));
    setText('kpiDynamoxAlertaSub', `${k.dynamox.sinGateway || 0} sin gateway · ${k.dynamox.criticos30d || 0} ≥ 30 d sin descarga · ${k.dynamox.equipos || 0} equipos MH${age}`);
  }
}

const btnMensual = document.getElementById('btnInformeMensual');
if (btnMensual) {
  btnMensual.addEventListener('click', async () => {
    try {
      const [{ construirResumenMensual }, { generateCorporatePdf, subtituloPdf }] = await Promise.all([
        import('./informe-mensual.js?v=2026-12-26r34'),
        import('./pdf-report.js?v=2026-12-28b')
      ]);
      const resumen = construirResumenMensual({
        activos: state.activosRaw || {},
        hallazgos: state.hallazgosRaw || {},
        ciclos: state.ciclosRecordsRaw || [],
        sap: state.sapRaw || {}
      });
      await generateCorporatePdf({
        title: 'Informe mensual ejecutivo de confiabilidad',
        subtitle: subtituloPdf(resumen.mes),
        kpis: [
          { label: 'Equipos monitoreados', value: String(resumen.totalEquipos || 0) },
          { label: 'Fallas evitadas', value: String(resumen.fallasEvitadas || 0) },
          { label: 'Hallazgos activos', value: String(resumen.hallazgosActivos || 0) }
        ],
        sections: [
          {
            heading: 'Top 10 equipos en riesgo',
            table: {
              headers: ['Equipo', 'Área', 'Índice de salud'],
              rows: (resumen.topRiesgo || []).map((e) => [e.mh, e.area || '—', `${e.indiceSalud ?? '—'}/100`])
            }
          }
        ]
      });
    } catch (err) {
      if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast(`Error generando informe mensual: ${err.message}`, { type: 'error' });
    }
  });
}

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const ALIAS_CRIT = CONFIG_PLANTA.aliasCriticidad || {};
const META_SAP_STORAGE_KEY = 'moncon_sap_meta_kpi_v1';

const dot = document.getElementById('syncDot');
const txt = document.getElementById('syncText');
const syncBadge = document.getElementById('syncBadge');
if (txt && syncBadge) {
  const syncTitle = () => {
    const msg = (txt.textContent || '').trim() || 'Estado de conexión Firebase RTDB';
    syncBadge.title = msg;
    syncBadge.setAttribute('aria-label', msg);
  };
  syncTitle();
  new MutationObserver(syncTitle).observe(txt, { childList: true, characterData: true, subtree: true });
}
const errors = new Set();

// Estado vivo compartido entre listeners de Firebase
const state = {
  activosRaw: {},
  historialRaw: {},
  historialVentanaRaw: {},
  // kpis_portal_v1/historial_informes: { v, total, actualizadoEn, ultimoPorMh }
  // null = aún sin respuesta de la red; false = la red no trae un nodo válido.
  historialAgregado: null,
  hallazgosRaw: {},
  ciclosRecordsRaw: [],
  ciclosConfigRaw: {},
  dynamoxRaw: {},
  sapRaw: {},
  sapFuente: 'v2',
  loaded: {
    activos: false,
    historial: false,
    hallazgos: false,
    ciclos: false,
    config: false,
    dynamox: false,
    sap: false
  }
};

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(val);
}

// Estado de carga de las tarjetas KPI: el elemento queda vacío y el CSS
// ([data-skel]:empty) dibuja un esqueleto con brillo suave; al llegar el
// valor aparece con un fundido corto. Solo presentación: no toca los datos.
function marcarCargando(...ids) {
  ids.forEach((id) => setText(id, ''));
}

(function vigilarCargaKpi() {
  const grids = Array.from(document.querySelectorAll('.kpi-grid'));
  const estado = document.getElementById('portalKpiEstado');
  if (!grids.length) return;
  let pendiente = 0;
  const actualizar = () => {
    pendiente = 0;
    let cargando = 0;
    grids.forEach((g) => {
      const n = g.querySelectorAll('[data-skel]:empty').length;
      g.setAttribute('aria-busy', n > 0 ? 'true' : 'false');
      cargando += n;
    });
    if (estado) {
      const msg = cargando > 0 ? 'Cargando indicadores…' : 'Indicadores actualizados';
      if (estado.textContent !== msg) estado.textContent = msg;
    }
  };
  const obs = new MutationObserver(() => {
    if (!pendiente) pendiente = requestAnimationFrame(actualizar);
  });
  grids.forEach((g) => obs.observe(g, { childList: true, characterData: true, subtree: true }));
  actualizar();
})();

function loadMetaSapKpi() {
  try {
    const val = Number(localStorage.getItem(META_SAP_STORAGE_KEY));
    if (Number.isFinite(val) && val >= 50 && val <= 100) return Math.round(val);
  } catch (e) {}
  return 90;
}

function formatNow() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yy} ${hh}:${mi}`;
}

function formatDateLong() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

document.getElementById('portalActualizarAhora')?.addEventListener('click', () => actualizarAhora());

function setSyncBadgeState(estado, etiqueta, tooltip) {
  const badge = document.getElementById('syncBadge');
  if (estado === 'ok') {
    if (badge) {
      badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap bg-emerald-500/15 text-emerald-200 border border-emerald-400/35 cursor-help';
      badge.title = tooltip || 'Sincronizado en vivo · Firebase RTDB';
      badge.setAttribute('aria-label', badge.title);
    }
    dot.className = 'fa-solid fa-circle-check text-emerald-400 text-[11px]';
    txt.textContent = etiqueta || 'Conectado';
    txt.className = 'text-emerald-200';
  } else {
    if (badge) {
      badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap bg-rose-500/15 text-rose-200 border border-rose-400/35 cursor-help';
      badge.title = tooltip || 'Desconectado de Firebase RTDB';
      badge.setAttribute('aria-label', badge.title);
    }
    dot.className = 'fa-solid fa-circle-exclamation text-rose-400 text-[11px]';
    txt.textContent = etiqueta || 'Desconectado';
    txt.className = 'text-rose-200';
  }
}

window.addEventListener('offline', () => {
  setSyncBadgeState('error', 'Desconectado', 'Sin conexión a internet');
});
window.addEventListener('online', () => {
  if (errors.size === 0) setSyncBadgeState('ok', 'Conectado', 'Sincronizado en vivo · Firebase RTDB');
});

function markOk(node) {
  if (node) errors.delete(node);
  if (errors.size > 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setSyncBadgeState('error', 'Desconectado', 'Sin conexión a internet');
    return;
  }
  setSyncBadgeState('ok', 'Conectado', 'Sincronizado en vivo · Firebase RTDB');
  const upd = document.getElementById('systemUpdated');
  if (upd) upd.textContent = formatNow();
  const st = document.getElementById('systemStatus');
  if (st) {
    st.className = 'inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700';
    st.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Operativo';
  }
}

function markError(node, err) {
  errors.add(node);
  console.error('Error Firebase en ' + node + ':', err);
  const denied = /permission|denied/i.test(String(err && (err.code || err.message) || ''));
  const tip = denied
    ? `Sin permiso de lectura en ${node}. Publica firebase-rules.json en Realtime Database → Rules.`
    : `Error al conectar con ${node}. Revisa tu conexión a internet.`;
  setSyncBadgeState('error', denied ? 'Sin permisos' : 'Desconectado', tip);
  txt.title = tip;
  const st = document.getElementById('systemStatus');
  if (st) {
    st.className = 'inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700';
    st.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span> ${denied ? 'Reglas pendientes' : 'Con error'}`;
  }
}

// -------------------------------------------------------------------------
// Normalizadores idénticos a mapa-planta.js, dynamox.js y control-sap.js
// -------------------------------------------------------------------------

function normalizeCriticidadToken(raw) {
  if (raw === null || raw === undefined) return null;
  const clean = String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[\s/-]+/g, '_');

  if (!clean) return null;
  if (clean === 'CRITICO' || clean === 'CRITICA' || clean === 'ROJO' || clean === 'ALARMA' || clean === 'EMERGENCIA' || clean === 'D' || clean === 'ZONA_D') return 'CRITICO';
  if (clean === 'ALERTA' || clean === 'AMBAR' || clean === 'AMARILLO' || clean === 'ADVERTENCIA' || clean === 'ALTA' || clean === 'MEDIA' || clean === 'C' || clean === 'ZONA_C') return 'ALERTA';
  if (clean === 'NORMAL' || clean === 'VERDE' || clean === 'OK' || clean === 'BUENO' || clean === 'OPTIMO' || clean === 'A' || clean === 'B') return 'NORMAL';
  if (clean === 'DETENIDO' || clean === 'SIN_DATOS' || clean === 'SIN_DATO' || clean === 'NO_MEDIDO' || clean === 'FUERA_DE_SERVICIO' || clean === 'FUERA_DE_LINEA' || clean === 'STAND_BY' || clean === 'GRIS') return 'DETENIDO';

  const alias = ALIAS_CRIT[clean];
  return alias || null;
}

const CRIT_ORDER = { CRITICO: 0, ALERTA: 1, NORMAL: 2, DETENIDO: 3 };

function resolveAssetCriticality(mh, raw) {
  const directCandidates = [
    raw && raw.criticidad,
    raw && raw.criticidadActual,
    raw && raw.criticidadGlobal,
    raw && raw.estado,
    raw && raw.status,
    raw && raw.nivelCriticidad
  ];
  for (const cand of directCandidates) {
    const norm = normalizeCriticidadToken(cand);
    if (norm) return norm;
  }

  const compsRaw = raw && raw.componentes
    ? (Array.isArray(raw.componentes) ? raw.componentes : Object.values(raw.componentes))
    : [];
  let worstComp = null;
  compsRaw.filter(Boolean).forEach((c) => {
    const norm = normalizeCriticidadToken(c.criticidad || c.estado);
    if (norm && (!worstComp || CRIT_ORDER[norm] < CRIT_ORDER[worstComp])) {
      worstComp = norm;
    }
  });
  if (worstComp) return worstComp;

  // Último informe del equipo: ventana en vivo + resumen por equipo de
  // kpis_portal_v1/historial_informes (o historial completo si el nodo no es válido).
  const ultimoInforme = ultimoInformeDeMh(mh, {
    informes: state.historialRaw,
    agregado: agregadoHistorialValido(state.historialAgregado) ? state.historialAgregado : null
  });
  if (ultimoInforme) {
    const fromHist = normalizeCriticidadToken(ultimoInforme.criticidadGlobal);
    if (fromHist) return fromHist;
  }

  const activeFindings = Object.values(state.hallazgosRaw || {}).filter((h) => {
    if (!h) return false;
    const eq = String(h.equipo || '').trim().toUpperCase();
    if (eq !== mh) return false;
    const st = String(h.estado || '').trim().toUpperCase();
    return st !== 'RESUELTO' && st !== 'CERRADO';
  });
  if (activeFindings.length) {
    let worstFinding = null;
    activeFindings.forEach((f) => {
      const norm = normalizeCriticidadToken(f.severidad || f.criticidad);
      if (norm && (!worstFinding || CRIT_ORDER[norm] < CRIT_ORDER[worstFinding])) {
        worstFinding = norm;
      }
    });
    if (worstFinding) return worstFinding;
  }

  return 'DETENIDO';
}

function parseFlexibleIsoDate(raw) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 30000 && raw < 70000) {
    const epoch = new Date(1899, 11, 30);
    epoch.setDate(epoch.getDate() + Math.floor(raw));
    return `${epoch.getFullYear()}-${String(epoch.getMonth() + 1).padStart(2, '0')}-${String(epoch.getDate()).padStart(2, '0')}`;
  }
  const s = String(raw).trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    return `${m[1]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let first = Number(m[1]);
    let second = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    let d = first;
    let mo = second;
    if (second > 12 && first <= 12) { mo = first; d = second; }
    return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return '';
}



// Semana 53 fusionada por la compañía en la 52 (ver js/semana-pms.js)
function normalizeSapWeek(raw) {
  const code = normalizeSapWeekBase(raw);
  return SEMANAS_PMS_FUSIONADAS[code] || code;
}

function normalizeSapWeekBase(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  if (!s) return obtenerInfoSemanaPms(new Date()).code;
  let m = s.match(/PMS\s*(\d{1,2})\s*[-/]\s*(\d{4})/);
  if (m) return `PMS${String(Number(m[1])).padStart(2, '0')}-${m[2]}`;
  m = s.match(/^(\d{4})\s*[-/]?\s*[SW](\d{1,2})$/);
  if (m) return `PMS${String(Number(m[2])).padStart(2, '0')}-${m[1]}`;
  m = s.match(/^(?:PMS|SEM(?:ANA)?|S|W)?\s*(\d{1,2})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 53) {
    return `PMS${String(Number(m[1])).padStart(2, '0')}-${new Date().getFullYear()}`;
  }
  const iso = parseFlexibleIsoDate(raw);
  return iso ? obtenerInfoSemanaPms(iso).code : s;
}

function weekSortValue(pmsCode) {
  const m = String(pmsCode || '').match(/PMS(\d{2})-(\d{4})/);
  return m ? Number(m[2]) * 100 + Number(m[1]) : 0;
}

function normalizeSapTipo(raw) {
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

function normalizeSapEstado(raw) {
  const s = String(raw == null ? '' : raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!s) return 'PENDIENTE';
  if (/\bCTEC\b|\bTECO\b|\bCLSD\b|CERR/.test(s)) return 'CTEC';
  if (/\bNOTI\b|\bCNF\b|\bPCNF\b|NOTIF|EJEC|REALIZ/.test(s)) return 'NOTI';
  return 'PENDIENTE';
}

// -------------------------------------------------------------------------
// Renderizado reactivo de las 8 tarjetas KPI Ejecutivas
// -------------------------------------------------------------------------

const pendingKpiRenders = new Set();
let kpiRenderFrame = 0;
function scheduleKpiRender(...renderers) {
  renderers.forEach((fn) => pendingKpiRenders.add(fn));
  if (kpiRenderFrame) return;
  kpiRenderFrame = requestAnimationFrame(() => {
    kpiRenderFrame = 0;
    const run = Array.from(pendingKpiRenders);
    pendingKpiRenders.clear();
    run.forEach((fn) => fn());
    publicarDatosHeatmap();
  });
}

// El Mapa de Calor (js/portal-heatmap.js) reutiliza lo que ya bajó startSync:
// activos (área por equipo), hallazgos, informes y registros de ciclos.
let datosHeatmapPublicados = [];
function publicarDatosHeatmap() {
  if (!(state.loaded.activos || state.loaded.ciclos || state.loaded.hallazgos)) return;
  const refs = [state.activosRaw, state.hallazgosRaw, state.historialRaw, state.ciclosRecordsRaw];
  if (refs.every((r, i) => r === datosHeatmapPublicados[i])) return;
  datosHeatmapPublicados = refs;
  const detail = {
    activos: state.activosRaw || {},
    hallazgos: state.hallazgosRaw || {},
    informes: state.historialRaw || {},
    ciclos: state.ciclosRecordsRaw || []
  };
  window.__monconPortalDatos = detail;
  document.dispatchEvent(new CustomEvent('moncon-portal-datos', { detail }));
}

function renderPlantHealthKpis() {
  // 1. Críticos Activos: esperar activos_criticos + hallazgos + historial antes de mostrar número o color
  const critCard = document.getElementById('kpiCriticosCard');
  if (!state.loaded.activos || !state.loaded.hallazgos) {
    marcarCargando('kpiCriticosActivos', 'kpiCriticosActivosSub');
    if (critCard) critCard.classList.remove('kpi-exec-card--crit');
  } else {
    const activosCountInfo = contarEquipos({ activosCriticos: state.activosRaw }, { universo: 'activos_criticos' });
    const activosEntries = Object.entries(state.activosRaw || {})
      .filter(([k, v]) => v && typeof v === 'object' && esCodigoMhValido(k));

    let criticosCount = 0;
    let alertaCount = 0;
    activosEntries.forEach(([rawKey, val]) => {
      const mh = String(rawKey).trim().toUpperCase();
      const crit = resolveAssetCriticality(mh, val);
      if (crit === 'CRITICO') criticosCount += 1;
      else if (crit === 'ALERTA') alertaCount += 1;
    });

    const hallazgosList = state.hallazgosRaw
      ? (Array.isArray(state.hallazgosRaw) ? state.hallazgosRaw : Object.values(state.hallazgosRaw))
      : [];
    const hallazgosMh = hallazgosList.filter((x) => x && esCodigoMhValido(x.equipo));
    const hallazgosActivos = hallazgosMh.filter((x) => String(x.estado || '').toUpperCase() === 'ACTIVO');
    const hallazgosCrit = hallazgosActivos.filter((x) => String(x.severidad || '').toUpperCase() === 'CRITICA');

    if (activosEntries.length === 0 && hallazgosCrit.length > 0) {
      criticosCount = new Set(hallazgosCrit.map((h) => String(h.equipo).trim().toUpperCase())).size;
    }

    if (critCard) critCard.classList.toggle('kpi-exec-card--crit', criticosCount > 0);
    setText('kpiCriticosActivos', criticosCount.toLocaleString('es-CL'));
    setText('triageCriticos', criticosCount.toLocaleString('es-CL'));
    setText(
      'kpiCriticosActivosSub',
      activosEntries.length > 0
        ? `${alertaCount} en alerta · ${activosCountInfo.textoKpi}`
        : (hallazgosCrit.length > 0 ? `${hallazgosCrit.length} hallazgo(s) crítico(s) en terreno` : 'Sin equipos en estado crítico')
    );
  }

  // 2. Hallazgos Activos (hallazgos.html — mismo universo que equipos-maestro.js)
  if (!state.loaded.hallazgos) {
    marcarCargando('kpiHallazgosActivos', 'kpiHallazgosActivosSub');
  } else {
    const hallRegs = contarEquipos({ hallazgos: state.hallazgosRaw }, { universo: 'hallazgos_activos_registros' });
    const hallazgosList = state.hallazgosRaw
      ? (Array.isArray(state.hallazgosRaw) ? state.hallazgosRaw : Object.values(state.hallazgosRaw))
      : [];
    const hallazgosCrit = hallazgosList.filter((x) => {
      if (!x || !esCodigoMhValido(x.equipo)) return false;
      const st = String(x.estado || x.condicion || 'ACTIVO').toUpperCase();
      if (st === 'RESUELTO' || st === 'CERRADO' || st === 'MITIGADO' || st === 'DESCARTADO') return false;
      return String(x.severidad || '').toUpperCase() === 'CRITICA';
    });

    setText('kpiHallazgosActivos', hallRegs.total.toLocaleString('es-CL'));
    setText(
      'kpiHallazgosActivosSub',
      hallazgosCrit.length > 0
        ? `${hallazgosCrit.length} severidad crítica · ${hallRegs.equiposUnicos} equipos con hallazgo activo`
        : `${hallRegs.equiposUnicos} equipos con hallazgo activo · Pendientes cierre`
    );
  }

  // 3. Equipos MH / Avance Ciclo — MISMO cálculo que ciclos.html (js/ciclos-indice.js)
  const ciclosListo = state.loaded.ciclos && state.loaded.config && state.loaded.activos
    && state.loaded.historial && state.loaded.dynamox;
  if (!ciclosListo) {
    marcarCargando('kpiEquiposCiclo', 'kpiEquiposCicloSub');
  } else {
    const estadoCiclos = calcularEstadoCiclos({
      activosRaw: state.activosRaw,
      registrosRaw: state.ciclosRecordsRaw,
      configRaw: state.ciclosConfigRaw,
      // Ciclos escucha los últimos 400 de historial_informes por fechaInspeccion y limitToLast(600) de sap_ordenes_v2
      historialRaw: ventanaHistorialOm(state.historialRaw),
      dynamoxRaw: state.dynamoxRaw,
      sapRaw: state.sapFuente === 'v2' ? ultimosPorClave(state.sapRaw, VENTANA_CICLOS.limiteSap) : state.sapRaw,
      // Mismo Stand By por antigüedad que Ciclos (último dato en equipos_resumen_v1)
      ultimosDatosPorMh: state.ultimosDatosPorMh || {}
    });
    const kc = resumirKpisCiclos(estadoCiclos.list);
    const pmsActual = obtenerInfoSemanaPms(new Date()).code;
    const cruceRes = cruzarCiclosSap(state.ciclosRecordsRaw, state.sapRaw, pmsActual, {
      activosCriticos: state.activosRaw,
      configCiclos: state.ciclosConfigRaw,
      cicloDiasDefecto: 28
    });
    const sapOkSuffix = cruceRes.conteos.total > 0
      ? ` · SAP ${pmsActual}: ${cruceRes.conteos.OK}/${cruceRes.conteos.total} OK`
      : '';
    if (kc.total > 0) {
      setText('kpiEquiposCiclo', kc.total.toLocaleString('es-CL'));
      setText('triageCiclos', kc.fueraDeCiclo.toLocaleString('es-CL'));
      const subCiclo = `${kc.fueraDeCiclo} fuera de ciclo · ${kc.sinMedicion} sin medición · universo Ciclos: ${kc.total} equipos${sapOkSuffix}`;
      setText('kpiEquiposCicloSub', subCiclo);
      const subEl = document.getElementById('kpiEquiposCicloSub');
      if (subEl) subEl.title = `${subCiclo}. Universo: activos críticos + registros de ciclo de los últimos ${VENTANA_CICLOS.dias} días + configuración de ciclos + equipos con sensor Dynamox (igual que Control de Ciclos). Fuera de ciclo = tarjeta "Ciclo vencido" de Ciclos.`;
    } else {
      setText('kpiEquiposCiclo', '—');
      setText('kpiEquiposCicloSub', 'Sin registros de ciclo');
    }
  }
}

function renderDynamoxKpi() {
  if (!state.loaded.dynamox) {
    marcarCargando('kpiDynamoxAlerta', 'kpiDynamoxAlertaSub');
    return;
  }
  // MISMO cálculo que sensores-dynamox.html (js/dynamox-core.js): sensores con tagEquipo MH
  const kd = calcularKpisDynamox(state.dynamoxRaw || {});
  setText('kpiDynamoxAlerta', kd.total.toLocaleString('es-CL'));
  const subDyn = kd.total > 0
    ? `${kd.sinGateway} sin gateway · ${kd.criticos} ≥ 30 d sin descarga · ${kd.equipos} equipos MH`
    : 'Sin sensores cargados en Dynamox';
  setText('kpiDynamoxAlertaSub', subDyn);
  const subEl = document.getElementById('kpiDynamoxAlertaSub');
  if (subEl) subEl.title = `${subDyn}. Universo: sensores con tag MH del módulo Dynamox (igual que su tarjeta Total sensores).`;
}

function renderSapAndOmKpis() {
  if (!state.loaded.sap) {
    marcarCargando('kpiSapAdherencia', 'kpiSapSinAdjunto', 'kpiSapSinCtec', 'kpiSapAdherenciaSub');
    if (!state.loaded.historial) {
      marcarCargando('kpiOmMes', 'kpiOmMesSub');
    }
    return;
  }
  const raw = state.sapRaw || {};
  const orders = Object.entries(raw)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([k, v]) => ({
      numeroOrden: String(v.numeroOrden || k).trim().toUpperCase(),
      semanaPlanificada: normalizeSapWeek(v.semanaPlanificada || v.fechaProgramada),
      tipoOrden: normalizeSapTipo(v.tipoOrden),
      estadoSAP: normalizeSapEstado(v.estadoSAP),
      tieneAdjunto: Boolean(v.tieneAdjunto),
      reprogramado: Boolean(v.reprogramado)
    }));

  const currentPms = obtenerInfoSemanaPms(new Date()).code;
  const metaKpi = loadMetaSapKpi();

  // Determinar semana activa: si existe la semana calendario actual en RTDB se usa;
  // de lo contrario se usa la semana cargada más reciente (mismo criterio de control-sap.js).
  const availableWeeks = Array.from(new Set(orders.map((o) => o.semanaPlanificada).filter(Boolean)))
    .sort((a, b) => weekSortValue(b) - weekSortValue(a) || b.localeCompare(a));

  const targetWeek = availableWeeks.includes(currentPms)
    ? currentPms
    : (availableWeeks[0] || currentPms);

  const weekOrders = orders.filter((o) => o.semanaPlanificada === targetWeek);

  setText(
    'sapKpiPeriodLabel',
    orders.length > 0
      ? (targetWeek === currentPms
          ? `Semana activa: ${currentPms} (en curso)`
          : `Semana activa: ${currentPms} · Última carga SAP: ${targetWeek}`)
      : `Semana activa: ${currentPms}`
  );

  // 5. Adherencia PMS Semanal
  const pmsAll = weekOrders.filter((o) => o.tipoOrden === 'PMS_PROGRAMADO');
  const pmsExec = pmsAll.filter((o) => o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC');
  const adherenciaPct = pmsAll.length > 0 ? Math.round((pmsExec.length / pmsAll.length) * 1000) / 10 : null;

  const adhEl = document.getElementById('kpiSapAdherencia');
  const adhIcon = document.getElementById('kpiSapAdherenciaIcon');
  if (adhEl) {
    adhEl.textContent = adherenciaPct !== null ? `${adherenciaPct.toFixed(1)}%` : '—';
    adhEl.className = 'mt-2 text-2xl sm:text-[1.7rem] font-extrabold tabular-nums mp-tabular ' + (
      adherenciaPct === null
        ? 'text-white'
        : adherenciaPct >= metaKpi
          ? 'text-emerald-300'
          : adherenciaPct >= metaKpi - 10
            ? 'text-amber-300'
            : 'text-rose-300'
    );
  }
  if (adhIcon) {
    adhIcon.className = 'fa-solid fa-bullseye ' + (
      adherenciaPct === null || adherenciaPct >= metaKpi
        ? 'text-emerald-300'
        : adherenciaPct >= metaKpi - 10
          ? 'text-amber-300'
          : 'text-rose-300'
    );
  }
  setText(
    'kpiSapAdherenciaSub',
    pmsAll.length > 0
      ? `${pmsExec.length}/${pmsAll.length} PMS ejecutados · Meta ${metaKpi}%`
      : `0/0 PMS en ${targetWeek} · Meta ${metaKpi}%`
  );

  // 6. Notificados SIN Adjunto (cruzando semana activa y respaldo global NOTI sin informe)
  const notiSinAdjWeek = weekOrders.filter((o) => o.estadoSAP === 'NOTI' && !o.tieneAdjunto).length;
  const notiSinAdjGlobal = orders.filter((o) => o.estadoSAP === 'NOTI' && !o.tieneAdjunto).length;
  const informesCount = totalInformesPortal({ agregado: state.historialAgregado, informes: state.historialRaw });
  const sinAdjDisplay = notiSinAdjWeek > 0 ? notiSinAdjWeek : notiSinAdjGlobal;

  setText('kpiSapSinAdjunto', sinAdjDisplay.toLocaleString('es-CL'));
  setText('triageSap', sinAdjDisplay.toLocaleString('es-CL'));
  setText(
    'kpiSapSinAdjuntoSub',
    notiSinAdjWeek !== notiSinAdjGlobal
      ? `${notiSinAdjWeek} en ${targetWeek} · ${notiSinAdjGlobal} global (${informesCount} inf. OM)`
      : `${informesCount} informe(s) emitidos en historial OM`
  );

  // 7. Para Reprogramar (REPROG) en la semana activa
  const reprogList = weekOrders.filter((o) => o.reprogramado || (o.tipoOrden === 'PMS_PROGRAMADO' && o.estadoSAP === 'PENDIENTE'));
  const markedReprog = weekOrders.filter((o) => o.reprogramado).length;

  setText('kpiSapReprog', reprogList.length.toLocaleString('es-CL'));
  setText(
    'kpiSapReprogSub',
    reprogList.length > 0
      ? `${markedReprog} marcadas REPROG · ${Math.max(0, reprogList.length - markedReprog)} PMS pend.`
      : `Sin órdenes pendientes en ${targetWeek}`
  );

  // 8. Emergentes Semana (órdenes emergentes atendidas en la semana actual)
  const emergAll = weekOrders.filter((o) => o.tipoOrden === 'EMERGENTE');
  const emergAtendidas = emergAll.filter((o) => o.estadoSAP === 'NOTI' || o.estadoSAP === 'CTEC');

  setText('kpiSapEmergentes', emergAtendidas.length.toLocaleString('es-CL'));
  setText(
    'kpiSapEmergentesSub',
    emergAll.length > 0
      ? `${emergAtendidas.length} atendidas de ${emergAll.length} emergentes (${targetWeek})`
      : `Sin emergentes registradas en ${targetWeek}`
  );
}

function renderWelcome(detail) {
  const profile = (detail && detail.profile) || (window.MonconAuth && window.MonconAuth.profile) || {};
  const role = (detail && detail.role) || (window.MonconAuth && window.MonconAuth.role) || '';
  const labels = { administrador: 'Administrador', analista: 'Analista', usuario: 'Usuario' };
  const authUser = (detail && detail.user) || (window.MonconAuth && window.MonconAuth.user) || {};
  // Saludo con el primer nombre del usuario con sesión (solo lectura de Firebase Auth):
  // displayName → parte local del correo capitalizada → «Bienvenido» sin nombre.
  const capitalizar = (t) => String(t || '').toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, sp, c) => sp + c.toUpperCase());
  const displayName = String(authUser.displayName || '').trim();
  const email = String(authUser.email || profile.email || '').trim();
  let prettyName = displayName ? capitalizar(displayName.split(/\s+/)[0]) : '';
  if (!prettyName && email.includes('@')) {
    prettyName = capitalizar(email.split('@')[0].replace(/[._+-]+/g, ' ').trim());
  }
  const pmsNow = obtenerInfoSemanaPms(new Date()).code;

  setText('welcomeGreeting', prettyName ? 'Bienvenido,' : 'Bienvenido');
  setText('welcomeName', prettyName);
  setText('welcomeDate', formatDateLong());
  setText('systemRole', labels[role] || '—');
  setText('moduleCountBadge', role === 'administrador' ? '11 módulos' : '10 módulos');

  const weekBadge = document.getElementById('welcomeWeekBadge');
  if (weekBadge) {
    weekBadge.innerHTML = `<i class="fa-solid fa-calendar-week text-[10px]"></i> ${pmsNow}`;
  }

  const roleChip = document.getElementById('welcomeRole');
  if (roleChip) {
    const styles = {
      administrador: 'bg-sky-400/15 text-sky-200 border-sky-400/30',
      analista: 'bg-purple-400/15 text-purple-200 border-purple-400/30',
      usuario: 'bg-emerald-400/15 text-emerald-200 border-emerald-400/30'
    };
    roleChip.className = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${styles[role] || 'bg-white/5 text-blue-100/70 border-white/10'}`;
    roleChip.innerHTML = `<i class="fa-solid fa-user-shield text-[10px]"></i> ${labels[role] || 'Sin rol'}`;
  }
}

function startSync() {
  const nodeKpisPortal = COL.kpisPortal || 'kpis_portal_v1';
  const nodeActivos = COL.activosCriticos || 'activos_criticos';
  const nodeHistorial = COL.historialInformes || 'historial_informes';
  const nodeHallazgos = COL.hallazgos || 'moncon_hallazgos_v4';
  const nodeCiclosRec = COL.ciclosRegistrosV2 || 'ciclos_registros_v2';
  const nodeCiclosRecLegacy = COL.ciclosRecords || 'moncon_ciclos_records_v3';
  const nodeCiclosCfg = COL.ciclosConfig || 'moncon_ciclos_config_v3';
  const nodeDynamox = COL.sensoresDynamox || 'moncon_sensores_dynamox_v1';
  const nodeControlSap = COL.sapOrdenesV2 || 'sap_ordenes_v2';
  const nodeControlSapLegacy = COL.controlSap || 'moncon_control_sap_v1';
  const nodeUsuarios = COL.usuarios || 'usuarios';

  // #11: la copia local de KPI ya se pintó al cargar el módulo (pintarKpisPortalGuardados).

  let kpisResumenOk = false;
  let detalleIniciado = false;
  let respaldoHistorialIniciado = false;
  let historialHistorico = {};

  const refrescarHistorial = () => {
    const usarAgregado = agregadoHistorialValido(state.historialAgregado);
    state.historialRaw = unirHistorialOm(usarAgregado ? {} : historialHistorico, state.historialVentanaRaw, {
      campo: VENTANA_CICLOS.campoOrdenHistorialOm,
      limite: VENTANA_CICLOS.limiteHistorialOm
    });
    scheduleKpiRender(renderPlantHealthKpis, renderSapAndOmKpis);
  };
  const respaldoHistorialCompleto = () => {
    if (respaldoHistorialIniciado) return;
    if (!detalleIniciado) return;
    respaldoHistorialIniciado = true;
    leerConCache({
      clave: 'rtdb_historial_informes',
      consulta: ref(db, nodeHistorial),
      ttlMs: TTL_LECTURA.historialCompleto,
      alRecibir: (val) => {
        historialHistorico = val || {};
        refrescarHistorial();
      }
    });
  };

  // FASE 1 INMEDIATA (2 lecturas livianas): kpis_portal_v1 + ventana SAP.
  suscribirKpisPortal((k) => {
    const agregado = k && typeof k === 'object' ? k.historial_informes : null;
    if (agregadoHistorialValido(agregado)) {
      state.historialAgregado = agregado;
      if (detalleIniciado) refrescarHistorial();
    } else {
      state.historialAgregado = false;
      if (detalleIniciado) {
        respaldoHistorialCompleto();
        refrescarHistorial();
      }
    }
    if (!k || typeof k !== 'object') return;
    if (k.criticosActivos || k.hallazgosActivos || (k.equiposCiclo && k.equiposCiclo.regla === 'ciclos-indice')) {
      kpisResumenOk = true;
      markOk(nodeKpisPortal);
    }
    paintPortalKpisObject(k);
    guardarRegistrosCache('portal_kpis', { kpis: k }).catch(() => {});
  }, () => {
    state.historialAgregado = false;
    cargarDetalleOperativo();
  });

  // Misma ventana que Control SAP y Ciclos: últimas 600 órdenes de sap_ordenes_v2 (primero caché local).
  suscribirVentanaDelta({
    clave: 'rtdb_sap_ventana_v3',
    ruta: nodeControlSap,
    consultaCompleta: query(ref(db, nodeControlSap), limitToLast(VENTANA_CICLOS.limiteSap)),
    ventana: (m) => ultimosPorClave(m, VENTANA_CICLOS.limiteSap),
    ttlCompletoMs: TTL_LECTURA.sapVentanaCompleta,
    alRecibir: async (valRed, info) => {
      if (info && info.fuente !== 'cache') markOk(nodeControlSap);
      let val = valRed;
      state.sapFuente = 'v2';
      if (!val || Object.keys(val).length === 0) {
        const legacy = await get(ref(db, nodeControlSapLegacy)).catch(() => null);
        val = (legacy && legacy.val()) || {};
        state.sapFuente = 'legacy';
      }
      state.sapRaw = val;
      state.loaded.sap = true;
      scheduleKpiRender(renderSapAndOmKpis, renderPlantHealthKpis);
    },
    alError: (err) => markError(nodeControlSap, err)
  });

  // FASE 2 DIFERIDA: las lecturas pesadas (catálogos, hallazgos, ciclos, dynamox, usuarios)
  // solo se ejecutan al abrir #portalDetalleOperativo, en Modo TV, o como respaldo si kpis_portal_v1 falta.
  function cargarDetalleOperativo() {
    if (detalleIniciado) return;
    detalleIniciado = true;

    if (state.historialAgregado === false) {
      respaldoHistorialCompleto();
    }

    // activos_criticos: catálogo casi fijo, copia local compartida (6 h).
    leerConCache({
      clave: 'rtdb_activos_criticos',
      consulta: ref(db, nodeActivos),
      ttlMs: TTL_LECTURA.activosCriticos,
      alRecibir: (val, info) => {
        if (info && info.fuente === 'red') markOk(nodeActivos);
        state.activosRaw = val || {};
        state.loaded.activos = true;
        scheduleKpiRender(renderPlantHealthKpis);
      },
      alError: (err) => markError(nodeActivos, err)
    });

    // historial_informes ventana de 400 (copia local 10 min).
    const qHistorialVentana = query(
      ref(db, nodeHistorial),
      orderByChild(VENTANA_CICLOS.campoOrdenHistorialOm),
      limitToLast(VENTANA_CICLOS.limiteHistorialOm)
    );
    leerConCache({
      clave: 'portal_historial_ventana',
      consulta: qHistorialVentana,
      ttlMs: TTL_LECTURA.portalVentanas,
      alRecibir: (val, info) => {
        if (info && info.fuente === 'red') markOk(nodeHistorial);
        state.historialVentanaRaw = val || {};
        state.loaded.historial = true;
        refrescarHistorial();
      },
      alError: (err) => markError(nodeHistorial, err)
    });

    // Hallazgos: ACTIVOS en vivo (índice "estado") + histórico en caché local (6 h).
    let hallazgosHistorico = {};
    let hallazgosActivosVivo = {};
    const refrescarHallazgos = () => {
      const lista = fusionarHallazgos(hallazgosHistorico, hallazgosActivosVivo);
      state.hallazgosRaw = Object.fromEntries(lista.map((h, i) => [String(h.id || `h${i}`), h]));
      scheduleKpiRender(renderPlantHealthKpis);
      try {
        const allH = Object.values(state.hallazgosRaw || {}).filter((h) => h && typeof h === 'object');
        const totalH = allH.length;
        const activosH = allH.filter((h) => {
          const st = String(h.estado || h.condicion || 'ACTIVO').toUpperCase();
          return st !== 'RESUELTO' && st !== 'CERRADO';
        }).length;
        const resueltosH = Math.max(0, totalH - activosH);
        const sumEl = document.getElementById('welcomeSummaryHallazgos');
        if (sumEl) {
          sumEl.innerHTML = `<i class="fa-solid fa-clipboard-check text-amber-300 mr-1.5"></i>Resumen de hallazgos: <strong class="text-white">${totalH} encontrados</strong> en total (<strong class="text-amber-200">${activosH} activos</strong> en seguimiento · ${resueltosH} cerrados).`;
        }
      } catch (e) {}
    };
    escuchar(() => onValue(query(ref(db, nodeHallazgos), orderByChild('estado'), equalTo(ESTADO_HALLAZGO_ACTIVO)), (snap) => {
      markOk(nodeHallazgos);
      hallazgosActivosVivo = snap.val() || {};
      state.loaded.hallazgos = true;
      refrescarHallazgos();
    }, (err) => markError(nodeHallazgos, err)));
    leerConCache({
      clave: 'rtdb_hallazgos_historico',
      consulta: ref(db, nodeHallazgos),
      ttlMs: TTL_LECTURA.hallazgosHistorico,
      alRecibir: (val) => {
        hallazgosHistorico = val || {};
        refrescarHallazgos();
      }
    });

    // Misma consulta que ciclos.html: ventana de 90 días por fechaIso, máximo 800 registros.
    const qCiclosVentana = query(
      ref(db, nodeCiclosRec),
      orderByChild('fechaIso'),
      startAt(fechaDesdeVentanaCiclos()),
      limitToLast(VENTANA_CICLOS.limiteRegistros)
    );
    suscribirVentanaDelta({
      clave: 'rtdb_ciclos_ventana_v3',
      ruta: nodeCiclosRec,
      consultaCompleta: qCiclosVentana,
      ventana: (m) => aplicarVentanaRegistrosV2(m),
      ttlCompletoMs: TTL_LECTURA.ciclosVentanaCompleta,
      alRecibir: async (valRed, info) => {
        if (info && info.fuente !== 'cache') markOk(nodeCiclosRec);
        let val = valRed;
        if (!val || Object.keys(val).length === 0) {
          const legacy = await get(ref(db, nodeCiclosRecLegacy)).catch(() => null);
          val = legacy && legacy.val();
        }
        state.ciclosRecordsRaw = val ? (Array.isArray(val) ? val : Object.values(val)) : [];
        state.loaded.ciclos = true;
        scheduleKpiRender(renderPlantHealthKpis);
      },
      alError: (err) => markError(nodeCiclosRec, err)
    });

    // Último dato por equipo para el Stand By por antigüedad.
    suscribirResumenEquipos((val) => {
      state.ultimosDatosPorMh = ultimosDatosDesdeResumen(val);
      scheduleKpiRender(renderPlantHealthKpis);
    });

    // Solo claves MH (igual que Ciclos).
    leerConCache({
      clave: 'portal_ciclos_config_mh',
      consulta: consultaClavesMh(nodeCiclosCfg),
      ttlMs: TTL_LECTURA.portalVentanas,
      alRecibir: (val, info) => {
        if (info && info.fuente === 'red') markOk(nodeCiclosCfg);
        state.ciclosConfigRaw = val || {};
        state.loaded.config = true;
        scheduleKpiRender(renderPlantHealthKpis);
      },
      alError: (err) => {
        state.loaded.config = true;
        markError(nodeCiclosCfg, err);
      }
    });

    // Inventario Dynamox: copia local compartida (15 min).
    leerConCache({
      clave: 'rtdb_sensores_dynamox',
      consulta: ref(db, nodeDynamox),
      ttlMs: TTL_LECTURA.sensoresDynamox,
      alRecibir: (val, info) => {
        if (info && info.fuente === 'red') markOk(nodeDynamox);
        state.dynamoxRaw = val || {};
        state.loaded.dynamox = true;
        scheduleKpiRender(renderDynamoxKpi, renderPlantHealthKpis);
      },
      alError: (err) => markError(nodeDynamox, err)
    });

    if (window.MonconAuth && window.MonconAuth.role === 'administrador') {
      escuchar(() => onValue(ref(db, nodeUsuarios), (snap) => {
        const list = snap.val() || {};
        const count = Object.keys(list).length;
        setText('statUsuariosTotal', count);
        setText('statUsuariosLabel', count === 1 ? 'registrado' : 'registrados');
      }, (err) => markError(nodeUsuarios, err)));
    }
  }

  const detalleEl = document.getElementById('portalDetalleOperativo');
  const esTv = document.documentElement.classList.contains('tv-mode');
  if (detalleEl) {
    if (detalleEl.open || esTv) {
      detalleEl.open = true;
      cargarDetalleOperativo();
    } else {
      detalleEl.addEventListener('toggle', () => {
        if (detalleEl.open) cargarDetalleOperativo();
      });
    }
  }
  // Respaldo automático: si en 1.5 s kpis_portal_v1 no entregó datos válidos, cargar el detalle para no dejar guiones "—".
  setTimeout(() => {
    if (!kpisResumenOk) cargarDetalleOperativo();
  }, 1500);
}

// #11: KPI guardados en el dispositivo, pintados al cargar el módulo (antes se
// esperaba moncon-auth-ready). Solo lee IndexedDB; la red sigue esperando la sesión.
function pintarKpisPortalGuardados() {
  Promise.all([leerRegistrosCache('portal_kpis'), getUltimaActualizacion('portal_kpis')]).then(([cached, ts]) => {
    if (cached && cached.kpis) {
      // Copia local del nodo chico del historial (total + último por equipo) mientras llega la red.
      if (state.historialAgregado === null && agregadoHistorialValido(cached.kpis.historial_informes)) {
        state.historialAgregado = cached.kpis.historial_informes;
      }
      const mins = ts > 0 ? Math.max(0, Math.round((Date.now() - ts) / 60000)) : 0;
      paintPortalKpisObject(cached.kpis, ts > 0 ? `Actualizado hace ${mins} min` : '');
    }
  }).catch(() => {});
}
pintarKpisPortalGuardados();

let syncStarted = false;
function boot(detail) {
  renderWelcome(detail);
  if (!syncStarted) {
    syncStarted = true;
    startSync();
  }
}

if (window.MonconAuth && window.MonconAuth.user) {
  boot();
} else {
  document.addEventListener('moncon-auth-ready', (event) => {
    boot(event.detail);
  }, { once: true });
}
