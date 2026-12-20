// ============================================================================
// js/kpi-tendencia-portal.js — Minitendencia + cambio bajo cada KPI del portal.
// Observa el valor que ya pinta index.html, guarda una instantánea diaria en
// localStorage (nunca en la RTDB) y muestra la tendencia solo con ≥ 2 días.
// ============================================================================
import {
  CLAVE_INSTANTANEAS_KPI,
  fechaLocalIso,
  parsearValorKpi,
  registrarInstantanea,
  serieKpi,
  calcularDelta,
  formatearDelta,
  tonoDelta,
  rutaSparkline
} from './kpi-tendencia.js?v=2026-12-20a';

// Sentido de cada KPI: solo se colorea el cambio cuando es inequívoco.
const KPIS = [
  ['kpiCriticosActivos', 'menos-es-mejor'],
  ['kpiHallazgosActivos', 'menos-es-mejor'],
  ['kpiEquiposCiclo', 'neutro'],
  ['kpiDynamoxAlerta', 'neutro'],
  ['kpiSapAdherencia', 'mas-es-mejor'],
  ['kpiSapSinAdjunto', 'menos-es-mejor'],
  ['kpiSapReprog', 'menos-es-mejor'],
  ['kpiSapEmergentes', 'neutro']
];

function leerHist() {
  try {
    const h = JSON.parse(localStorage.getItem(CLAVE_INSTANTANEAS_KPI) || '{}');
    return h && typeof h === 'object' ? h : {};
  } catch (_) {
    return {};
  }
}

function guardarHist(h) {
  try { localStorage.setItem(CLAVE_INSTANTANEAS_KPI, JSON.stringify(h)); } catch (_) {}
}

function pintar(id, sentido, hist) {
  const valorEl = document.getElementById(id);
  if (!valorEl) return;
  const serie = serieKpi(hist, id);
  let box = document.getElementById(`tendencia-${id}`);
  const d = calcularDelta(serie);
  if (!d) {
    if (box) box.hidden = true;
    return;
  }
  if (!box) {
    box = document.createElement('div');
    box.id = `tendencia-${id}`;
    box.className = 'mp-kpi-tend';
    const ancla = document.getElementById(`${id}Sub`) || valorEl;
    ancla.insertAdjacentElement('afterend', box);
  }
  const tono = tonoDelta(d.delta, sentido);
  const texto = `${formatearDelta(d.delta)} ${d.etiqueta}`;
  const ruta = rutaSparkline(serie.map((p) => p[1]));
  box.hidden = false;
  box.title = `Últimos ${serie.length} días: ${serie.map((p) => `${p[0].slice(5)} ${p[1].toLocaleString('es-CL')}`).join(' · ')}`;
  box.innerHTML = `<svg class="mp-kpi-tend__spark" viewBox="0 0 64 16" width="64" height="16" aria-hidden="true" focusable="false"><path d="${ruta}" /></svg><span class="mp-kpi-tend__delta mp-kpi-tend__delta--${tono}">${texto}</span>`;
}

function montar() {
  let hist = leerHist();
  const pendientes = new Set();
  let timer = 0;
  const registrar = () => {
    timer = 0;
    const hoy = fechaLocalIso();
    pendientes.forEach((id) => {
      const el = document.getElementById(id);
      const v = el ? parsearValorKpi(el.textContent) : null;
      if (v != null) hist = registrarInstantanea(hist, id, hoy, v);
    });
    pendientes.clear();
    guardarHist(hist);
    KPIS.forEach(([id, sentido]) => pintar(id, sentido, hist));
  };
  KPIS.forEach(([id, sentido]) => {
    const el = document.getElementById(id);
    if (!el) return;
    pintar(id, sentido, hist);
    new MutationObserver(() => {
      pendientes.add(id);
      if (!timer) timer = setTimeout(registrar, 1500);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar, { once: true });
else montar();
