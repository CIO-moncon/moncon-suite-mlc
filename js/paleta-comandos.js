// ============================================================================
// paleta-comandos.js — Buscador rápido (Ctrl+K o la lupa de la cabecera)
// ----------------------------------------------------------------------------
// Escribes "2704" y saltas al equipo en Centro 360° o Ciclos; escribes
// "aceite" y abres el módulo. Recuerda los últimos equipos en localStorage.
// ============================================================================
import { sugerenciasPaleta, codigoEquipoDesdeTexto } from './paleta-comandos-core.js?v=2026-12-22a';
import { debounce, escapeHtml as esc } from './utils.js?v=2026-12-22f';

const CLAVE_RECIENTES = 'moncon_paleta_recientes_v1';
let modulos = [];
let caja = null;

function leerRecientes() {
  try { return JSON.parse(localStorage.getItem(CLAVE_RECIENTES) || '[]').filter(Boolean); } catch (_) { return []; }
}
function guardarReciente(mh) {
  if (!mh) return;
  try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify([mh, ...leerRecientes().filter((x) => x !== mh)].slice(0, 8))); } catch (_) { /* nada */ }
}
// esc centralizado en ./utils.js => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function construir() {
  caja = document.createElement('div');
  caja.id = 'monconPaleta';
  caja.setAttribute('role', 'dialog');
  caja.setAttribute('aria-modal', 'true');
  caja.setAttribute('aria-label', 'Buscador rápido');
  caja.style.cssText = 'position:fixed;inset:0;z-index:9999;display:none;align-items:flex-start;justify-content:center;padding:12vh 12px 12px;background:rgba(2,6,23,.55)';
  caja.innerHTML = `
    <div style="width:100%;max-width:520px;border-radius:12px;overflow:hidden;background:var(--hk-surface,#111827);border:1px solid rgba(148,163,184,.25);box-shadow:0 20px 50px rgba(0,0,0,.45)">
      <input id="monconPaletaInput" type="search" autocomplete="off" placeholder="Equipo (2704) o módulo (aceite)…" aria-label="Buscar equipo o módulo"
        style="width:100%;padding:14px 16px;font-size:16px;background:transparent;color:inherit;border:0;border-bottom:1px solid rgba(148,163,184,.2);outline:none" />
      <ul id="monconPaletaLista" role="listbox" style="list-style:none;margin:0;padding:6px;max-height:55vh;overflow:auto"></ul>
      <div style="padding:6px 12px;font-size:11px;opacity:.6">Enter abre · Esc cierra · Ctrl+K desde cualquier módulo</div>
    </div>`;
  document.body.appendChild(caja);
  const input = caja.querySelector('#monconPaletaInput');
  const lista = caja.querySelector('#monconPaletaLista');
  let items = [];
  let activo = 0;
  const pintar = () => {
    items = sugerenciasPaleta(input.value, modulos, leerRecientes());
    activo = Math.min(activo, Math.max(0, items.length - 1));
    lista.innerHTML = items.length ? items.map((it, i) => `
      <li role="option" aria-selected="${i === activo}" data-i="${i}" style="display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:8px;cursor:pointer;${i === activo ? 'background:rgba(148,163,184,.16)' : ''}">
        <i class="fa-solid ${esc(it.icono)}" style="width:16px;opacity:.7"></i>
        <span style="font-weight:600">${esc(it.etiqueta)}</span>
        <span style="margin-left:auto;font-size:12px;opacity:.65">${esc(it.detalle)}</span>
      </li>`).join('') : '<li style="padding:10px;opacity:.65">Sin resultados</li>';
  };
  const ir = (it) => {
    if (!it) return;
    if (it.tipo === 'equipo') guardarReciente(it.etiqueta);
    else guardarReciente(codigoEquipoDesdeTexto(input.value));
    if (String(it.href).startsWith('#')) {
      cerrarPaleta();
      document.dispatchEvent(new CustomEvent('moncon-paleta-accion', { detail: { accion: it.href.slice(1) } }));
      return;
    }
    location.href = it.href;
  };
  input.addEventListener('input', debounce(() => { activo = 0; pintar(); }, 80));
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown') { activo = Math.min(items.length - 1, activo + 1); pintar(); ev.preventDefault(); }
    else if (ev.key === 'ArrowUp') { activo = Math.max(0, activo - 1); pintar(); ev.preventDefault(); }
    else if (ev.key === 'Enter') { ir(items[activo]); ev.preventDefault(); }
  });
  lista.addEventListener('click', (ev) => {
    const li = ev.target.closest('[data-i]');
    if (li) ir(items[Number(li.dataset.i)]);
  });
  caja.addEventListener('click', (ev) => { if (ev.target === caja) cerrarPaleta(); });
  caja._pintar = pintar;
}

export function abrirPaleta() {
  if (!caja) construir();
  caja.style.display = 'flex';
  const input = caja.querySelector('#monconPaletaInput');
  input.value = '';
  caja._pintar();
  setTimeout(() => input.focus(), 0);
}
export function cerrarPaleta() { if (caja) caja.style.display = 'none'; }

export function iniciarPaleta(navegacion = []) {
  if (window.__monconPaleta) return;
  window.__monconPaleta = true;
  modulos = navegacion;
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === 'k') { ev.preventDefault(); abrirPaleta(); }
    else if (ev.key === 'Escape' && caja && caja.style.display !== 'none') cerrarPaleta();
  });
  const montarBoton = () => {
    const slot = document.getElementById('themeToggleSlot');
    if (!slot || document.getElementById('paletaComandosBtn')) return;
    const b = document.createElement('button');
    b.id = 'paletaComandosBtn';
    b.type = 'button';
    b.title = 'Buscar equipo o módulo (Ctrl+K)';
    b.setAttribute('aria-label', 'Buscar equipo o módulo');
    b.className = 'px-2 py-1 rounded-md border border-slate-300 text-slate-600 text-xs';
    b.innerHTML = '<i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>';
    b.addEventListener('click', abrirPaleta);
    slot.prepend(b);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montarBoton);
  else montarBoton();
}
