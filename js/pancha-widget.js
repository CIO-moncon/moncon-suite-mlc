// ============================================================================
// Pancha — Icono Flotante y Panel Rápido de Diagnóstico CPF
// - Se adapta a los temas claro/oscuro de css/theme.css (--mp-* / --status-*).
// - Autocompletado inteligente de equipos MH (ej. "09" -> "MH2709").
// - Extrae automáticamente el historial real del equipo desde Firebase
//   (activos_criticos, hallazgos, mediciones TAG y análisis de aceite).
// - Las notas del analista son 100% opcionales (solo complemento).
// - Detecta automáticamente el equipo en análisis y ofrece ayuda al instante.
// ============================================================================

import { db, ref, get } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-18b';
import { analizarConPancha, llamarHerramientaMcp, getMensajeFalloTotal } from './pancha-router.js?v=2026-12-18b';
import { generarBorradorSapOm, registrarFeedbackPancha } from './pancha-especialistas.js?v=2026-12-17o';

const FAB_ID = 'panchaFloatingRoot';
const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const MH_REGEX = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.reglaMh && CONFIG_PLANTA.firebase.reglaMh.expresion) || /^MH\d{3,6}[A-Z]?$/;
const MH_FIND_REGEX = /\b(MH\d{3,6}[A-Z]?)\b/i;

let activeSpecialist = detectarEspecialistaPorPagina();
let isBusy = false;
let mhCatalog = [];
let catalogLoaded = false;
let catalogLoading = false;
let currentDetectedMh = '';
const dismissedPrompts = new Set();

const PANCHA_AVATAR_SVG = `
<svg viewBox="0 0 64 64" class="w-7 h-7 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <!-- Antena -->
  <line x1="32" y1="6" x2="32" y2="14" stroke="var(--mp-accent)" stroke-width="3" stroke-linecap="round"/>
  <circle cx="32" cy="5" r="3.2" fill="#EC4899"/>
  <!-- Moños laterales (niña robot) -->
  <circle cx="11" cy="27" r="7" fill="var(--mp-accent)" stroke="var(--mp-surface)" stroke-width="2"/>
  <circle cx="53" cy="27" r="7" fill="var(--mp-accent)" stroke="var(--mp-surface)" stroke-width="2"/>
  <!-- Lazo superior -->
  <path d="M24 14L32 18L40 14L38 20L32 18L26 20L24 14Z" fill="#EC4899"/>
  <!-- Cabeza -->
  <rect x="14" y="16" width="36" height="32" rx="12" fill="var(--mp-surface)" stroke="var(--mp-accent)" stroke-width="2.5"/>
  <!-- Visor facial -->
  <rect x="19" y="22" width="26" height="19" rx="7" fill="var(--mp-surface-2)"/>
  <!-- Ojos brillantes con pestañas -->
  <circle cx="26.5" cy="30.5" r="3" fill="var(--mp-accent)"/>
  <circle cx="37.5" cy="30.5" r="3" fill="var(--mp-accent)"/>
  <path d="M22.5 27.5L24.5 28.8M39.5 28.8L41.5 27.5" stroke="var(--mp-accent)" stroke-width="1.6" stroke-linecap="round"/>
  <!-- Mejillas y sonrisa -->
  <circle cx="22.5" cy="35" r="1.8" fill="#EC4899" fill-opacity="0.7"/>
  <circle cx="41.5" cy="35" r="1.8" fill="#EC4899" fill-opacity="0.7"/>
  <path d="M28 36.2C29.5 38 34.5 38 36 36.2" stroke="var(--mp-text)" stroke-width="2" stroke-linecap="round"/>
  <!-- Cuello / hombros -->
  <path d="M23 50C23 47.5 27 46 32 46C37 46 41 47.5 41 50V55H23V50Z" fill="var(--mp-accent)" stroke="var(--mp-accent-border)" stroke-width="2"/>
</svg>
`;

function detectarEspecialistaPorPagina() {
  const path = (typeof window !== 'undefined' && window.location && window.location.pathname) || '';
  if (/analisis-aceite/i.test(path)) return 'lubricantes';
  return 'vibraciones';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function ensureMhCatalogLoaded() {
  if (catalogLoaded || catalogLoading) return mhCatalog;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return mhCatalog;
  catalogLoading = true;
  try {
    // Prioridad 4 (ancho de banda): caché de sesión por 60 min para no re-descargar activos_criticos en cada página
    try {
      const cachedRaw = sessionStorage.getItem('moncon_mh_catalog_v1');
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Array.isArray(cached.items) && (Date.now() - Number(cached.ts || 0)) < 60 * 60 * 1000) {
          mhCatalog = cached.items;
          catalogLoaded = true;
          return mhCatalog;
        }
      }
    } catch (e) {}

    const snap = await get(ref(db, 'activos_criticos'));
    if (snap && snap.exists()) {
      const raw = snap.val() || {};
      mhCatalog = Object.entries(raw)
        .filter(([k]) => MH_REGEX.test(String(k || '').toUpperCase()))
        .map(([k, v]) => {
          const code = String(k).toUpperCase();
          const obj = v && typeof v === 'object' ? v : {};
          return {
            codigo: code,
            area: String(obj.area || obj.areaReal || '').trim(),
            nombre: String(obj.nombre || obj.descripcion || obj.equipo || obj.tipo || '').trim()
          };
        })
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
      catalogLoaded = true;
      try {
        sessionStorage.setItem('moncon_mh_catalog_v1', JSON.stringify({ ts: Date.now(), items: mhCatalog }));
      } catch (e) {}
    }
  } catch (e) {
    // Silencioso si no hay red o permisos
  } finally {
    catalogLoading = false;
  }
  return mhCatalog;
}

function buscarEquiposMh(query) {
  const q = String(query || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!q || !mhCatalog.length) return [];

  const exact = [];
  const endsWith = [];
  const contains = [];

  for (const item of mhCatalog) {
    const code = item.codigo;
    const digits = code.replace(/^MH/, '');
    if (code === q || digits === q) {
      exact.push(item);
    } else if (code.endsWith(q) || digits.endsWith(q)) {
      endsWith.push(item);
    } else if (code.includes(q) || item.nombre.toUpperCase().includes(q) || item.area.toUpperCase().includes(q)) {
      contains.push(item);
    }
  }

  return [...exact, ...endsWith, ...contains].slice(0, 7);
}

function resumirAceiteEquipo(rawAceite) {
  if (!rawAceite || typeof rawAceite !== 'object') return null;
  const comps = Object.values(rawAceite).filter((c) => c && typeof c === 'object');
  if (!comps.length) return null;

  return comps.slice(0, 4).map((c) => {
    const varNameMap = {};
    if (Array.isArray(c.variables)) {
      c.variables.forEach((v) => {
        if (!v || !v.key) return;
        const lbl = v.sublabel ? `${v.name} (${v.sublabel})` : (v.name || v.key);
        varNameMap[v.key] = String(lbl).trim();
      });
    }

    const samples = Array.isArray(c.samples)
      ? c.samples.filter(Boolean).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))
      : [];
    const ultimas = samples.slice(0, 2).map((s) => {
      const vals = {};
      if (s.values && typeof s.values === 'object') {
        Object.entries(s.values).forEach(([k, v]) => {
          if (v !== '' && v !== null && v !== undefined) {
            vals[varNameMap[k] || k] = v;
          }
        });
      }
      return {
        fecha: s.fecha || '',
        muestra: s.muestraNro || '',
        condicion: s.diagOverride || '',
        valores: vals
      };
    });
    return {
      componente: c.label || c.idComponente || c.id || '',
      ultimas_muestras: ultimas
    };
  });
}

/**
 * Extrae el contexto completo del equipo MH vía herramientas MCP del Worker
 * (/api/pancha/mcp tools/call), sin truncado manual ni descargas de nodos enteros.
 */
async function cargarContextoEquipoFirebase(mhCode) {
  const mh = String(mhCode || '').trim().toUpperCase();
  const resumen = {
    equipo: mh,
    area: '',
    tipoEquipo: '',
    criticidad: '',
    condicion: '',
    descripcionHistorial: '',
    mediciones: {},
    citasMcp: []
  };

  if (!MH_REGEX.test(mh)) return resumen;

  const [eqRes, histRes, hallRes, aceiteRes, dynRes, sapRes] = await Promise.all([
    llamarHerramientaMcp('leerEquipo', { mh }).catch(() => null),
    llamarHerramientaMcp('historialMediciones', { mh, limite: 12 }).catch(() => null),
    llamarHerramientaMcp('listarHallazgos', { mh }).catch(() => null),
    llamarHerramientaMcp('muestraAceite', { mh }).catch(() => null),
    llamarHerramientaMcp('estadoDynamox', { mh }).catch(() => null),
    llamarHerramientaMcp('cruceSapEquipo', { mh }).catch(() => null)
  ]);

  const partes = [];

  if (eqRes && eqRes.ok && eqRes.data) {
    const a = eqRes.data;
    resumen.area = String(a.area || a.areaReal || '').trim();
    resumen.tipoEquipo = String(a.nombre || a.descripcion || a.tipo || '').trim();
    resumen.criticidad = String(a.criticidad || a.estado || '').trim();
    partes.push(`Ficha activo: ${resumen.tipoEquipo || mh} (${resumen.area || 'sin área'}, estado: ${resumen.criticidad || 'N/D'}).`);
  }

  if (hallRes && hallRes.ok && Array.isArray(hallRes.data) && hallRes.data.length) {
    const delEquipo = hallRes.data
      .slice()
      .sort((a, b) => (Number(b.creadoEn || b.sincronizadoEn || 0) - Number(a.creadoEn || a.sincronizadoEn || 0)))
      .slice(0, 6);
    resumen.mediciones.hallazgos_recientes = delEquipo.map((h) => ({
      fecha: h.fecha || '',
      tecnica: h.tecnica || '',
      criticidad: h.criticidad || '',
      estado: h.estado || 'ACTIVO',
      componente: h.componente || '',
      descripcion: String(h.descripcion || h.sintoma || '')
    }));
    partes.push(`Hallazgos (${hallRes.data.length}): ${delEquipo.map((h) => `[${h.fecha || ''} ${h.criticidad || ''}] ${h.descripcion || h.sintoma || ''}`).join(' | ')}.`);
  }

  if (histRes && histRes.ok && histRes.data) {
    resumen.mediciones.ciclos_y_vibraciones = histRes.data.resumenNumerico || histRes.data;
    const rn = histRes.data.resumenNumerico;
    if (rn && (rn.totalRegistrosCiclo > 0 || Object.keys(rn.porPunto || {}).length > 0)) {
      resumen.mediciones.vibraciones_recientes = rn;
      partes.push(`Ciclos v2: ${rn.totalMedidos}/${rn.totalRegistrosCiclo} medidos (último: ${rn.ultimaFechaCiclo || 'N/D'}, ${rn.ultimoEstado}).`);
    }
  }

  if (dynRes && dynRes.ok && dynRes.data && dynRes.data.totalSensores > 0) {
    resumen.mediciones.dynamox = dynRes.data;
    partes.push(`Sensores Dynamox: ${dynRes.data.totalSensores}.`);
  }

  if (sapRes && sapRes.ok && sapRes.data) {
    resumen.mediciones.cruce_sap = sapRes.data;
  }

  if (aceiteRes && aceiteRes.ok && aceiteRes.data) {
    const resumenAceite = resumirAceiteEquipo(aceiteRes.data);
    resumen.mediciones.analisis_aceite = resumenAceite || aceiteRes.data;
    if (Array.isArray(resumenAceite) && resumenAceite.length) {
      partes.push(`Análisis de aceite: ${resumenAceite.map((c) => c.componente).join(', ')}.`);
    }
  }

  [eqRes, histRes, hallRes, aceiteRes, dynRes, sapRes].forEach((r) => {
    if (r && Array.isArray(r.citas)) resumen.citasMcp.push(...r.citas);
  });

  resumen.descripcionHistorial = partes.join(' ');
  return resumen;
}

function renderResult(box, res, equipoCode = '') {
  if (!box) return;
  if (!res || !res.ok || !res.data) {
    box.innerHTML = `<div class="rounded-xl bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] p-3 text-xs text-[var(--status-warn)] font-semibold">${escapeHtml(getMensajeFalloTotal())}</div>`;
    return;
  }

  const d = res.data;
  const sev = String(d.severidadSugerida || 'ALERTA').toUpperCase();
  const sevCls = sev === 'CRITICO' || sev === 'DETENIDO'
    ? 'bg-[var(--status-crit-bg)] text-[var(--status-crit)] border-[var(--status-crit-border)]'
    : (sev === 'NORMAL'
        ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
        : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]');

  const causas = Array.isArray(d.causasProbables) ? d.causasProbables : [];
  const puntos = Array.isArray(d.puntosVerificar) ? d.puntosVerificar : [];

  box.innerHTML = `
    <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2.5 text-xs text-[var(--mp-text)]">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="px-2 py-0.5 rounded-md border font-bold ${sevCls}">Severidad: ${escapeHtml(sev)}</span>
        <span class="px-2 py-0.5 rounded-md bg-[var(--mp-surface)] border border-[var(--mp-border)] text-[var(--mp-text-muted)] font-semibold">${escapeHtml(d.especialistaNombre || '')}</span>
      </div>
      ${causas.length ? `
        <div>
          <div class="font-bold text-[var(--mp-text)] mb-1">Causas probables</div>
          <ul class="list-disc pl-4 space-y-0.5 text-[var(--mp-text-muted)]">
            ${causas.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}
          </ul>
        </div>` : ''}
      ${puntos.length ? `
        <div>
          <div class="font-bold text-[var(--mp-text)] mb-1">Puntos a verificar</div>
          <ul class="list-disc pl-4 space-y-0.5 text-[var(--mp-text-muted)]">
            ${puntos.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}
          </ul>
        </div>` : ''}
      ${d.recomendacion ? `
        <div class="rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] p-2.5 text-[var(--mp-text)]">
          <span class="font-bold text-[var(--mp-accent)]">Recomendación: </span>${escapeHtml(d.recomendacion)}
        </div>` : ''}
      <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-[var(--mp-border-soft)]">
        <button type="button" data-pancha-copy-sap="1" class="px-2 py-1 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] hover:border-[var(--mp-accent-border)] text-[11px] font-bold text-[var(--mp-text)]">
          <i class="fa-solid fa-copy mr-1 text-[var(--mp-accent)]"></i>Borrador SAP/OM
        </button>
        <div class="flex items-center gap-1">
          <button type="button" data-pancha-fb="util" class="px-2 py-1 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] text-[11px] font-semibold">👍 Útil</button>
          <button type="button" data-pancha-fb="ajustar" class="px-2 py-1 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] text-[11px] font-semibold">✏️ Ajustar</button>
        </div>
      </div>
    </div>
  `;

  const copyBtn = box.querySelector('[data-pancha-copy-sap]');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const text = generarBorradorSapOm(equipoCode || 'EQUIPO', d);
      try {
        await navigator.clipboard.writeText(text);
        if (window.MonconUI && window.MonconUI.toast) window.MonconUI.toast('Borrador SAP / Informe OM copiado.', 'success');
      } catch (e) {}
    });
  }
  box.querySelectorAll('[data-pancha-fb]').forEach((b) => {
    b.addEventListener('click', () => {
      const voto = b.getAttribute('data-pancha-fb');
      registrarFeedbackPancha(equipoCode || 'GENERAL', d.especialista, voto);
      if (window.MonconUI && window.MonconUI.toast) {
        window.MonconUI.toast(voto === 'util' ? 'Gracias, feedback registrado.' : 'Feedback registrado para ajustar criterio.', 'info');
      }
    });
  });
  const fbRow = box.querySelector('[data-pancha-fb]') && box.querySelector('[data-pancha-fb]').parentElement;
  if (fbRow && !fbRow.querySelector('[data-pancha-terreno]')) {
    const span = document.createElement('span');
    span.className = 'inline-flex items-center gap-1 ml-2 text-[10px] text-[var(--mp-text-muted)]';
    span.innerHTML = '<span>¿Confirmado en terreno?</span>'
      + '<button type="button" data-pancha-terreno="si" class="px-1.5 py-0.5 rounded border border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10">Sí</button>'
      + '<button type="button" data-pancha-terreno="no" class="px-1.5 py-0.5 rounded border border-rose-500/40 text-rose-600 hover:bg-rose-500/10">No</button>';
    fbRow.appendChild(span);
    span.querySelectorAll('[data-pancha-terreno]').forEach((tb) => {
      tb.addEventListener('click', () => {
        const conf = tb.getAttribute('data-pancha-terreno') === 'si';
        registrarFeedbackPancha(equipoCode || 'GENERAL', d.especialista, conf ? 'confirmado_terreno' : 'no_confirmado_terreno');
        if (window.MonconUI && window.MonconUI.toast) {
          window.MonconUI.toast(conf ? 'Confirmación en terreno registrada.' : 'Descarte en terreno registrado.', 'info');
        }
      });
    });
  }
}

export function mountPanchaFloatingWidget() {
  if (typeof document === 'undefined' || !document.body) return;
  if (document.getElementById(FAB_ID)) return;
  if (document.documentElement.classList.contains('tv-mode')) return;

  const root = document.createElement('div');
  root.id = FAB_ID;
  root.className = 'fixed bottom-4 right-5 z-50 flex flex-col items-end gap-2.5 print:hidden';

  root.innerHTML = `
    <div id="panchaAutoPrompt" class="hidden max-w-[19rem] rounded-2xl bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] text-[var(--mp-text)] shadow-xl p-3 space-y-2">
      <div class="flex items-start gap-2">
        <span class="shrink-0 mt-0.5">${PANCHA_AVATAR_SVG}</span>
        <p id="panchaAutoPromptText" class="text-xs leading-snug text-[var(--mp-text)]"></p>
      </div>
      <div class="flex items-center justify-end gap-1.5">
        <button id="panchaAutoDismiss" type="button" class="px-2.5 py-1 rounded-lg bg-[var(--mp-surface-2)] border border-[var(--mp-border)] text-[11px] font-semibold text-[var(--mp-text-muted)] hover:text-[var(--mp-text)]">Ahora no</button>
        <button id="panchaAutoAccept" type="button" class="px-2.5 py-1 rounded-lg bg-[var(--mp-accent)] text-white text-[11px] font-bold hover:opacity-90">Sí, analizar</button>
      </div>
    </div>

    <div id="panchaPanel" class="hidden w-[22rem] max-w-[calc(100vw-2.5rem)] rounded-2xl bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] text-[var(--mp-text)] shadow-2xl overflow-hidden">
      <div class="flex items-center justify-between gap-2 px-4 py-3 bg-[var(--mp-surface-2)] border-b border-[var(--mp-border)]">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-9 h-9 rounded-xl bg-[var(--mp-accent-bg)] border border-[var(--mp-accent-border)] flex items-center justify-center shrink-0">
            ${PANCHA_AVATAR_SVG}
          </span>
          <div class="min-w-0">
            <div class="text-sm font-bold text-[var(--mp-text)] leading-tight truncate">Panch<span class="panchita-ia">I</span>t<span class="panchita-ia">A</span></div>
            <div class="text-[11px] text-[var(--mp-accent-text)] leading-tight truncate font-medium">Asistente de Diagnóstico CPF</div>
          </div>
        </div>
        <button id="panchaCloseBtn" type="button" class="w-7 h-7 rounded-lg bg-[var(--mp-surface)] hover:bg-[var(--mp-accent-bg)] border border-[var(--mp-border)] text-[var(--mp-text-muted)] flex items-center justify-center transition" title="Cerrar">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <div class="p-3.5 space-y-3 max-h-[72vh] overflow-y-auto">
        <form id="panchaQuickForm" class="space-y-2.5">
          <div class="relative">
            <input id="panchaMhInput" type="text" autocomplete="off" placeholder="Buscar equipo (ej. 09 → MH2709)" class="w-full rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-none px-3 py-2 text-xs text-[var(--mp-text)] placeholder-[var(--mp-text-muted)]" />
            <div id="panchaMhSuggestions" class="hidden absolute left-0 right-0 top-full mt-1 z-20 rounded-xl bg-[var(--mp-surface)] border border-[var(--mp-accent-border)] shadow-xl overflow-hidden max-h-44 overflow-y-auto"></div>
          </div>
          <textarea id="panchaDescInput" rows="2" placeholder="Complemento opcional (si quieres agregar una nota extra)..." class="w-full rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-none px-3 py-2 text-xs text-[var(--mp-text)] placeholder-[var(--mp-text-muted)] resize-none"></textarea>
          <button id="panchaSubmitBtn" type="submit" class="w-full py-2.5 px-3 rounded-xl bg-[var(--mp-accent)] hover:opacity-90 text-white text-xs font-bold transition flex items-center justify-center gap-2">
            <i class="fa-solid fa-wand-magic-sparkles"></i>
            <span>Analizar equipo con Panch<span class="panchita-ia">I</span>t<span class="panchita-ia">A</span></span>
          </button>
        </form>

        <div id="panchaResultBox"></div>
      </div>
    </div>

    <button id="panchaFabBtn" type="button" class="group flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--mp-surface)] hover:bg-[var(--mp-surface-2)] text-[var(--mp-text)] font-bold text-xs shadow-xl border-2 border-[var(--mp-accent)] transition-all" title="Abrir PanchItA · Asistente de Diagnóstico CPF" aria-label="Abrir PanchItA">
      ${PANCHA_AVATAR_SVG}
      <span class="pr-1">Panch<span class="panchita-ia">I</span>t<span class="panchita-ia">A</span></span>
    </button>
  `;

  document.body.appendChild(root);

  const panel = document.getElementById('panchaPanel');
  const fabBtn = document.getElementById('panchaFabBtn');
  const closeBtn = document.getElementById('panchaCloseBtn');
  const form = document.getElementById('panchaQuickForm');
  const mhInput = document.getElementById('panchaMhInput');
  const mhSuggestions = document.getElementById('panchaMhSuggestions');
  const descInput = document.getElementById('panchaDescInput');
  const submitBtn = document.getElementById('panchaSubmitBtn');
  const resultBox = document.getElementById('panchaResultBox');
  const autoPrompt = document.getElementById('panchaAutoPrompt');
  const autoPromptText = document.getElementById('panchaAutoPromptText');
  const autoAccept = document.getElementById('panchaAutoAccept');
  const autoDismiss = document.getElementById('panchaAutoDismiss');

  function hideSuggestions() {
    mhSuggestions.classList.add('hidden');
    mhSuggestions.innerHTML = '';
  }

  async function lanzarAnalisisConEnfoque(rawMh, notaExtra, ctx, enfoque = '') {
    isBusy = true;
    submitBtn.disabled = true;
    resultBox.innerHTML = `<div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 text-xs text-[var(--mp-accent)] font-medium"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Consultando asistente...</div>`;

    try {
      const descripcionCombinada = [
        ctx && ctx.descripcionHistorial ? ctx.descripcionHistorial : '',
        notaExtra ? `Complemento del analista: ${notaExtra}` : ''
      ].filter(Boolean).join('\n') || `Análisis predictivo solicitado para ${rawMh}.`;

      const tecnicaLabel = enfoque === 'lubricantes'
        ? 'Lubricación / Análisis de Aceite'
        : (enfoque === 'termografia'
            ? 'Termografía / Eléctrico'
            : (enfoque === 'vibraciones' ? 'Vibraciones' : 'Diagnóstico Predictivo Integral'));

      const res = await analizarConPancha(
        {
          equipo: rawMh || (ctx && ctx.equipo) || '',
          area: (ctx && ctx.area) || '',
          tipoEquipo: (ctx && ctx.tipoEquipo) || '',
          criticidad: (ctx && ctx.criticidad) || '',
          tecnica: tecnicaLabel,
          descripcion: descripcionCombinada,
          mediciones: (ctx && ctx.mediciones) || null
        },
        enfoque ? { especialista: enfoque } : {}
      );
      renderResult(resultBox, res, rawMh || (ctx && ctx.equipo) || '');
    } catch (e) {
      renderResult(resultBox, { ok: false, userMessage: getMensajeFalloTotal() });
    } finally {
      isBusy = false;
      submitBtn.disabled = false;
    }
  }

  async function ejecutarAnalisis(enfoqueForzado = '') {
    if (isBusy) return;
    const rawMh = (mhInput.value || '').trim().toUpperCase();
    const notaExtra = (descInput.value || '').trim();

    if (!rawMh && !notaExtra) {
      resultBox.innerHTML = `<div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 text-xs text-[var(--mp-text-muted)]">Selecciona un equipo MH para analizar su historial o agrega una nota opcional.</div>`;
      mhInput.focus();
      return;
    }

    isBusy = true;
    submitBtn.disabled = true;
    hideSuggestions();
    resultBox.innerHTML = `<div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 text-xs text-[var(--mp-accent)] font-medium"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Revisando datos disponibles del equipo...</div>`;

    try {
      const ctx = MH_REGEX.test(rawMh) ? await cargarContextoEquipoFirebase(rawMh) : null;
      const tieneVib = Boolean(ctx && ctx.mediciones && ctx.mediciones.vibraciones_recientes);
      const tieneAceite = Boolean(ctx && ctx.mediciones && ctx.mediciones.analisis_aceite);
      const esAreaElectrica = Boolean(ctx && /\b(SSEE|LITR|LIDB|SEPT|LINEA ELECTRICA)\b/i.test(ctx.area || ''));

      // Si hay datos de Vibraciones Y de Aceite y el analista aún no eligió enfoque, Pancha pregunta
      if (!enfoqueForzado && tieneVib && tieneAceite) {
        isBusy = false;
        submitBtn.disabled = false;
        resultBox.innerHTML = `
          <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-accent-border)] p-3 space-y-2.5 text-xs text-[var(--mp-text)]">
            <p class="leading-snug">Encontré historial de <strong>Vibraciones</strong> y <strong>Aceite</strong> para <strong>${escapeHtml(rawMh)}</strong>. ¿En qué prefieres que me enfoque?</p>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" data-pancha-focus="vibraciones" class="px-2.5 py-1.5 rounded-lg bg-[var(--mp-accent)] text-white text-[11px] font-bold hover:opacity-90">Vibraciones</button>
              <button type="button" data-pancha-focus="lubricantes" class="px-2.5 py-1.5 rounded-lg bg-[var(--mp-accent)] text-white text-[11px] font-bold hover:opacity-90">Aceite</button>
              <button type="button" data-pancha-focus="auto" class="px-2.5 py-1.5 rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] text-[var(--mp-text)] text-[11px] font-bold hover:border-[var(--mp-accent-border)]">Revisar todo</button>
            </div>
          </div>
        `;
        resultBox.querySelectorAll('[data-pancha-focus]').forEach((b) => {
          b.addEventListener('click', () => {
            const pick = b.getAttribute('data-pancha-focus');
            lanzarAnalisisConEnfoque(rawMh, notaExtra, ctx, pick === 'auto' ? '' : pick);
          });
        });
        return;
      }

      // Selección automática según los datos reales encontrados
      let enfoqueAuto = enfoqueForzado;
      if (!enfoqueAuto) {
        if (tieneAceite && !tieneVib) enfoqueAuto = 'lubricantes';
        else if (tieneVib && !tieneAceite) enfoqueAuto = 'vibraciones';
        else if (esAreaElectrica) enfoqueAuto = 'termografia';
      }

      await lanzarAnalisisConEnfoque(rawMh, notaExtra, ctx, enfoqueAuto);
    } catch (e) {
      isBusy = false;
      submitBtn.disabled = false;
      renderResult(resultBox, { ok: false, userMessage: getMensajeFalloTotal() });
    }
  }

  async function updateSuggestions() {
    const val = (mhInput.value || '').trim();
    if (!val) {
      hideSuggestions();
      return;
    }
    await ensureMhCatalogLoaded();
    const matches = buscarEquiposMh(val);
    if (!matches.length) {
      hideSuggestions();
      return;
    }
    mhSuggestions.innerHTML = matches.map((m) => `
      <button type="button" data-mh-pick="${escapeHtml(m.codigo)}" class="w-full text-left px-3 py-2 text-xs hover:bg-[var(--mp-accent-bg)] border-b last:border-b-0 border-[var(--mp-border-soft)] flex items-center justify-between gap-2">
        <span class="font-bold text-[var(--mp-accent)]">${escapeHtml(m.codigo)}</span>
        <span class="text-[11px] text-[var(--mp-text-muted)] truncate">${escapeHtml([m.area, m.nombre].filter(Boolean).join(' · '))}</span>
      </button>
    `).join('');
    mhSuggestions.classList.remove('hidden');

    mhSuggestions.querySelectorAll('[data-mh-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mhInput.value = btn.getAttribute('data-mh-pick') || '';
        hideSuggestions();
      });
    });
  }

function paginaTieneIaIntegrada() {
  const path = (typeof window !== 'undefined' && window.location && window.location.pathname) || '';
  return /analisis-aceite|mediciones-tag|centro-operaciones|espectros-ia/i.test(path);
}

  function ofrecerAnalisisEquipo(mhCode) {
    const clean = String(mhCode || '').trim().toUpperCase();
    if (!MH_REGEX.test(clean)) return;
    currentDetectedMh = clean;

    if (!panel.classList.contains('hidden')) {
      if (!mhInput.value.trim()) mhInput.value = clean;
      return;
    }

    const storageKey = `moncon_pancha_prompted_${clean}`;
    let alreadyShown = false;
    try { alreadyShown = sessionStorage.getItem(storageKey) === '1'; } catch (e) {}

    if (paginaTieneIaIntegrada() || dismissedPrompts.has(clean) || alreadyShown) return;

    // Mostrar una sola vez por equipo en la sesión (evita repetirse al cerrar modales)
    dismissedPrompts.add(clean);
    try { sessionStorage.setItem(storageKey, '1'); } catch (e) {}

    autoPromptText.innerHTML = `Veo que estás analizando <strong>${escapeHtml(clean)}</strong>. ¿Necesitas ayuda con el análisis?`;
    autoPrompt.classList.remove('hidden');
  }

  function detectarEquipoEnPagina() {
    // 1) Parámetro URL (?mh=MH2709 o ?equipo=MH2709)
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('mh') || params.get('equipo');
      if (fromUrl && MH_REGEX.test(fromUrl.trim().toUpperCase())) {
        ofrecerAnalisisEquipo(fromUrl);
        return;
      }
    } catch (e) {}

    // 2) Selectores o inputs de equipo MH ya seleccionados en el módulo actual
    const candidates = document.querySelectorAll('select, input[type="text"], input[type="search"]');
    for (const el of candidates) {
      if (el.id === 'panchaMhInput') continue;
      const val = String(el.value || '').trim().toUpperCase();
      if (MH_REGEX.test(val)) {
        ofrecerAnalisisEquipo(val);
        return;
      }
    }

    // 3) Encabezados o títulos activos de vista de detalle de equipo (ej. Centro 360°, Aceite, TAG)
    const headings = document.querySelectorAll('h1, h2, h3, [data-active-mh]');
    for (const h of headings) {
      if (root.contains(h)) continue;
      const m = String(h.textContent || '').toUpperCase().match(MH_FIND_REGEX);
      if (m && m[1]) {
        ofrecerAnalisisEquipo(m[1]);
        return;
      }
    }
  }

  mhInput.addEventListener('focus', () => {
    ensureMhCatalogLoaded().then(updateSuggestions);
  });
  mhInput.addEventListener('input', updateSuggestions);
  document.addEventListener('click', (ev) => {
    if (!root.contains(ev.target)) hideSuggestions();
  });

  fabBtn.addEventListener('click', () => {
    autoPrompt.classList.add('hidden');
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
      ensureMhCatalogLoaded();
      if (!mhInput.value.trim() && currentDetectedMh) {
        mhInput.value = currentDetectedMh;
      }
      mhInput.focus();
    }
  });

  closeBtn.addEventListener('click', () => {
    panel.classList.add('hidden');
    hideSuggestions();
  });

  autoDismiss.addEventListener('click', () => {
    if (currentDetectedMh) dismissedPrompts.add(currentDetectedMh);
    autoPrompt.classList.add('hidden');
  });

  autoAccept.addEventListener('click', () => {
    autoPrompt.classList.add('hidden');
    panel.classList.remove('hidden');
    if (currentDetectedMh) {
      mhInput.value = currentDetectedMh;
      ejecutarAnalisis();
    }
  });

  // Escuchar cambios de equipo MH en selects/inputs de cualquier módulo
  document.addEventListener('change', (ev) => {
    const target = ev.target;
    if (!target || target.id === 'panchaMhInput') return;
    const match = String(target.value || '').toUpperCase().match(MH_FIND_REGEX);
    if (match && match[1]) ofrecerAnalisisEquipo(match[1]);
  }, true);

  // Evento opcional para módulos que quieran notificar explícitamente el equipo activo
  document.addEventListener('moncon-equipo-activo', (ev) => {
    const mh = ev && ev.detail && (ev.detail.equipo || ev.detail.mh);
    if (mh) ofrecerAnalisisEquipo(mh);
  });

  // Observador ligero para detectar cuando el usuario abre un equipo en pantalla
  let detectTimer = null;
  const observer = new MutationObserver(() => {
    if (detectTimer) clearTimeout(detectTimer);
    detectTimer = setTimeout(detectarEquipoEnPagina, 700);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    ejecutarAnalisis();
  });

  // Revisión inicial tras cargar la vista
  setTimeout(detectarEquipoEnPagina, 1200);
}

if (typeof document !== 'undefined') {
  if (window.MonconAuth && window.MonconAuth.user) {
    mountPanchaFloatingWidget();
  } else {
    document.addEventListener('moncon-auth-ready', mountPanchaFloatingWidget, { once: true });
  }
}
