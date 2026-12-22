// ============================================================================
// recorrido-novedades.js — Recorrido guiado y panel de Novedades
// ----------------------------------------------------------------------------
// Recorrido: idea de Driver.js (MIT). La primera vez que alguien entra al
// Portal se resaltan 5 o 6 partes clave con una explicación corta. Se puede
// repetir desde el buscador (lupa / Ctrl+K → "Ver recorrido").
// Novedades: idea de release-please (Apache-2.0). Lee los últimos commits del
// repo público en GitHub (sin claves) y los muestra como lista de cambios.
// ============================================================================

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

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
  foco.style.cssText = 'position:fixed;z-index:9998;border-radius:10px;box-shadow:0 0 0 9999px rgba(2,6,23,.62);outline:2px solid #94a3b8;transition:all .2s;pointer-events:none';
  const globo = document.createElement('div');
  globo.setAttribute('role', 'dialog');
  globo.setAttribute('aria-live', 'polite');
  globo.style.cssText = 'position:fixed;z-index:9999;max-width:320px;padding:12px 14px;border-radius:10px;background:var(--hk-surface,#111827);color:inherit;border:1px solid rgba(148,163,184,.3);box-shadow:0 12px 30px rgba(0,0,0,.4);font-size:13px';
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
      <div style="font-size:11px;opacity:.6">${i + 1} de ${lista.length}</div>
      <div style="font-weight:700;margin:2px 0 4px">${esc(p.titulo)}</div>
      <div style="opacity:.85;line-height:1.4">${esc(p.texto)}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px">
        <button type="button" data-r="saltar" style="font-size:12px;opacity:.7;padding:4px 8px">Saltar</button>
        <button type="button" data-r="sig" style="font-size:12px;font-weight:600;padding:4px 10px;border-radius:6px;border:1px solid rgba(148,163,184,.4)">${i === lista.length - 1 ? 'Listo' : 'Siguiente'}</button>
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
  const r = await fetch(`https://api.github.com/repos/${REPO}/commits?sha=main&per_page=20`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
  const items = (await r.json()).map((x) => ({ sha: x.sha.slice(0, 7), fecha: x.commit && x.commit.author && x.commit.author.date, titulo: tituloCommit(x.commit && x.commit.message) }))
    .filter((x) => x.titulo && !/^merge /i.test(x.titulo));
  try { localStorage.setItem(CLAVE_NOVEDADES, JSON.stringify({ t: Date.now(), items })); } catch (_) { /* nada */ }
  return items;
}

export async function abrirNovedades() {
  const fondo = document.createElement('div');
  fondo.setAttribute('role', 'dialog');
  fondo.setAttribute('aria-modal', 'true');
  fondo.setAttribute('aria-label', 'Novedades del sistema');
  fondo.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:10vh 12px 12px;background:rgba(2,6,23,.55)';
  fondo.innerHTML = `<div style="width:100%;max-width:560px;max-height:75vh;overflow:auto;border-radius:12px;background:var(--hk-surface,#111827);border:1px solid rgba(148,163,184,.25);padding:14px 16px">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><strong>Novedades</strong>
    <button type="button" data-cerrar style="margin-left:auto;font-size:12px;opacity:.7">Cerrar</button></div>
    <div data-lista style="font-size:13px;opacity:.85">Cargando…</div></div>`;
  document.body.appendChild(fondo);
  const cerrar = () => fondo.remove();
  fondo.addEventListener('click', (ev) => { if (ev.target === fondo || ev.target.closest('[data-cerrar]')) cerrar(); });
  const cont = fondo.querySelector('[data-lista]');
  try {
    const items = await leerCommits();
    let vista = 0;
    try { vista = Number(localStorage.getItem(CLAVE_ULTIMA_VISTA) || 0); } catch (_) { /* nada */ }
    cont.innerHTML = `<ul style="list-style:none;margin:0;padding:0">${items.map((x) => {
      const t = Date.parse(x.fecha) || 0;
      const nuevo = t > vista ? '<span style="font-size:10px;font-weight:700;padding:0 5px;border-radius:4px;border:1px solid rgba(148,163,184,.5);margin-right:6px">NUEVO</span>' : '';
      const f = t ? new Date(t).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      return `<li style="padding:8px 0;border-bottom:1px solid rgba(148,163,184,.15)"><div style="font-size:11px;opacity:.6">${esc(f)}</div><div>${nuevo}${esc(x.titulo)}</div></li>`;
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
