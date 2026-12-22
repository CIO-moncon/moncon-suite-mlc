// ============================================================================
// recorrido-novedades.js — Recorrido guiado y panel de Novedades
// ----------------------------------------------------------------------------
// Recorrido: idea de Driver.js (MIT). La primera vez que alguien entra al
// Portal se resaltan 5 o 6 partes clave con una explicación corta. Se puede
// repetir desde el buscador (lupa / Ctrl+K → "Ver recorrido").
// Novedades: idea de release-please (Apache-2.0). Lee los últimos commits del
// repo público en GitHub (sin claves) y los muestra como lista de cambios.
// ============================================================================

import { escapeHtml as esc, fetchWithTimeout } from './utils.js?v=2026-12-22f';

const REPO = 'CIO-moncon/moncon-suite-mlc';
const CLAVE_VISTO = 'moncon_recorrido_portal_v1';
const CLAVE_NOVEDADES = 'moncon_novedades_cache_v1';
const CLAVE_ULTIMA_VISTA = 'moncon_novedades_vistas_v1';

export const PASOS_PORTAL = [
  { sel: '#monconTopNav', titulo: 'Módulos', texto: 'Desde aquí pasas a Ciclos, Hallazgos, SAP, Aceite, Mediciones TAG y el resto.' },
  { sel: '#paletaComandosBtn', titulo: 'Buscador rápido', texto: 'Escribe el número de un equipo (por ejemplo 2704) o el nombre de un módulo. En computador también abre con Ctrl+K.' },
  { sel: '#editModeToggle', titulo: 'Solo lectura / Modo edición', texto: 'Por defecto todo está protegido. Activa el modo edición solo cuando vayas a cambiar datos.' },
  { sel: '#kpiCriticosCard', titulo: 'Indicadores', texto: 'Resumen de críticos, hallazgos, ciclos y sensores. Toca una tarjeta para ir al detalle.' },
  { sel: '#portalHeatmapContainer', titulo: 'Mapa de calor', texto: 'Estado de cada área en las últimas semanas, con los colores de estado de la norma.' },
  { sel: '#portalAlarmsContainer', titulo: 'Alarmas', texto: 'Alarmas activas ordenadas por prioridad.' }
];

// escapeHtml importado desde utils.js como esc

function visible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/** Filtra los pasos cuyo elemento existe y se ve en esta pantalla. */
export function pasosDisponibles(pasos, buscar = (s) => document.querySelector(s)) {
  return pasos.filter((p) => { try { return visible(buscar(p.sel)); } catch (_) { return false; } });
}

export function iniciarRecorrido(pasos = PASOS_PORTAL) {
  const lista = pasosDisponibles(pasos);
  if (!lista.length) return;
  let i = 0;
  const foco = document.createElement('div');
  foco.className = 'moncon-tour-focus';
  const globo = document.createElement('div');
  globo.className = 'moncon-tour-popover';
  globo.setAttribute('role', 'dialog');
  globo.setAttribute('aria-live', 'polite');
  document.body.append(foco, globo);
  const terminar = () => {
    foco.remove(); globo.remove();
    try { localStorage.setItem(CLAVE_VISTO, '1'); } catch (_) { /* nada */ }
    document.removeEventListener('keydown', teclas);
  };
  const mostrar = () => {
    const p = lista[i];
    const el = document.querySelector(p.sel);
    if (!el) { terminar(); return; }
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    Object.assign(foco.style, { top: `${r.top - 6}px`, left: `${r.left - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
    globo.innerHTML = `
      <div class="moncon-tour-step">${i + 1} de ${lista.length}</div>
      <div class="moncon-tour-title">${esc(p.titulo)}</div>
      <div class="moncon-tour-body">${esc(p.texto)}</div>
      <div class="moncon-tour-actions">
        <button type="button" data-r="saltar" class="moncon-tour-skip">Saltar</button>
        <button type="button" data-r="sig" class="moncon-tour-next">${i === lista.length - 1 ? 'Listo' : 'Siguiente'}</button>
      </div>`;
    const abajo = r.bottom + 12 + 150 < innerHeight;
    const top = abajo ? r.bottom + 12 : Math.max(8, r.top - 12 - globo.offsetHeight);
    const left = Math.min(Math.max(8, r.left), innerWidth - Math.min(320, innerWidth - 16) - 8);
    Object.assign(globo.style, { top: `${top}px`, left: `${left}px` });
    globo.querySelector('[data-r="sig"]').focus();
  };
  const avanzar = () => { i++; if (i >= lista.length) terminar(); else mostrar(); };
  function teclas(ev) { if (ev.key === 'Escape') terminar(); else if (ev.key === 'ArrowRight') avanzar(); }
  globo.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-r]');
    if (!b) return;
    if (b.dataset.r === 'saltar') terminar(); else avanzar();
  });
  document.addEventListener('keydown', teclas);
  mostrar();
}

/** Título legible de un commit: primera línea, sin prefijos técnicos tipo "fix:". */
export function tituloCommit(mensaje) {
  return String(mensaje || '').split('\n')[0].replace(/^(feat|fix|chore|refactor|perf|docs|style|test|ci)(\([^)]*\))?!?:\s*/i, '').trim();
}

async function leerCommits() {
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE_NOVEDADES) || 'null');
    if (c && Date.now() - c.t < 3600000 && Array.isArray(c.items)) return c.items;
  } catch (_) { /* nada */ }
  const r = await fetchWithTimeout(`https://api.github.com/repos/${REPO}/commits?sha=main&per_page=20`, { headers: { Accept: 'application/vnd.github+json' } }, 8000);
  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
  const items = (await r.json()).map((x) => ({ sha: x.sha.slice(0, 7), fecha: x.commit && x.commit.author && x.commit.author.date, titulo: tituloCommit(x.commit && x.commit.message) }))
    .filter((x) => x.titulo && !/^merge /i.test(x.titulo));
  try { localStorage.setItem(CLAVE_NOVEDADES, JSON.stringify({ t: Date.now(), items })); } catch (_) { /* nada */ }
  return items;
}

export async function abrirNovedades() {
  const fondo = document.createElement('div');
  fondo.className = 'moncon-novedades-backdrop';
  fondo.setAttribute('role', 'dialog');
  fondo.setAttribute('aria-modal', 'true');
  fondo.setAttribute('aria-label', 'Novedades del sistema');
  fondo.innerHTML = `<div class="moncon-novedades-dialog">
    <div class="moncon-novedades-head"><strong>Novedades</strong>
    <button type="button" data-cerrar class="moncon-novedades-close" aria-label="Cerrar novedades">Cerrar</button></div>
    <div data-lista class="moncon-novedades-list">Cargando…</div></div>`;
  document.body.appendChild(fondo);
  const cerrar = () => fondo.remove();
  fondo.addEventListener('click', (ev) => { if (ev.target === fondo || ev.target.closest('[data-cerrar]')) cerrar(); });
  const cont = fondo.querySelector('[data-lista]');
  try {
    const items = await leerCommits();
    let vista = 0;
    try { vista = Number(localStorage.getItem(CLAVE_ULTIMA_VISTA) || 0); } catch (_) { /* nada */ }
    cont.innerHTML = `<ul class="moncon-novedades-ul">${items.map((x) => {
      const t = Date.parse(x.fecha) || 0;
      const nuevo = t > vista ? '<span class="moncon-novedades-badge">NUEVO</span>' : '';
      const f = t ? new Date(t).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      return `<li class="moncon-novedades-item"><div class="moncon-novedades-date">${esc(f)}</div><div>${nuevo}${esc(x.titulo)}</div></li>`;
    }).join('')}</ul>`;
    try { localStorage.setItem(CLAVE_ULTIMA_VISTA, String(Date.now())); } catch (_) { /* nada */ }
  } catch (e) {
    cont.textContent = 'No se pudieron leer las novedades ahora. Intenta más tarde.';
  }
}

export function iniciarRecorridoYNovedades() {
  if (window.__monconRecorrido) return;
  window.__monconRecorrido = true;
  document.addEventListener('moncon-paleta-accion', (ev) => {
    const a = ev.detail && ev.detail.accion;
    if (a === 'novedades') abrirNovedades();
    else if (a === 'recorrido') {
      if (document.querySelector('#kpiCriticosCard')) iniciarRecorrido();
      else location.href = './index.html#recorrido';
    }
  });
  let embebido = false;
  try { embebido = new URLSearchParams(location.search).get('embebido') === '1' || window.top !== window; } catch (_) { embebido = true; }
  if (embebido || !document.querySelector('#kpiCriticosCard')) return;
  let visto = '1';
  try { visto = localStorage.getItem(CLAVE_VISTO); } catch (_) { /* nada */ }
  const pedido = location.hash === '#recorrido';
  if (visto && !pedido) return;
  const arrancar = () => setTimeout(() => {
    const gate = document.getElementById('authGate');
    if (gate && visible(gate)) return;
    iniciarRecorrido();
  }, 1500);
  document.addEventListener('moncon-auth-ready', arrancar, { once: true });
}
