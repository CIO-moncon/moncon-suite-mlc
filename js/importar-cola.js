// ============================================================================
// js/importar-cola.js — Cola de archivos entre la página Importar y los módulos
// ----------------------------------------------------------------------------
// importar.html deja cada Excel en IndexedDB con su módulo de destino. Al abrir
// el módulo, este script toma su archivo, activa el modo edición si el perfil
// lo permite y lo entrega al mismo <input type="file"> del módulo: se importa
// con la lógica de siempre (vista previa, campos cambiados, deshacer).
// ============================================================================

import { MODULOS_IMPORTACION } from './importar-detector.js?v=2026-12-20a';

const DB_NAME = 'moncon_importar';
const STORE = 'cola';

function abrirDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(modo, fn) {
  return abrirDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, modo);
    const store = t.objectStore(STORE);
    const out = fn(store);
    t.oncomplete = () => { db.close(); resolve(out && out.result !== undefined ? out.result : out); };
    t.onerror = () => { db.close(); reject(t.error); };
  }));
}

export async function leerCola() {
  const items = await tx('readonly', (s) => s.getAll());
  return (items || []).sort((a, b) => a.orden - b.orden);
}
export function agregarACola(items) {
  return tx('readwrite', (s) => { items.forEach((it) => s.put(it)); });
}
export function quitarDeCola(id) {
  return tx('readwrite', (s) => s.delete(id));
}
export function vaciarCola() {
  return tx('readwrite', (s) => s.clear());
}

export function moduloDePagina(path = location.pathname) {
  const archivo = path.split('/').pop() || 'index.html';
  return Object.keys(MODULOS_IMPORTACION).find((k) => MODULOS_IMPORTACION[k].pagina === archivo) || null;
}

function esperar(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function esperarSesion(maxMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (window.MonconAuth && window.MonconAuth.user && window.MonconAuth.role) return true;
    await esperar(250);
  }
  return false;
}

function banner(texto, pendientes) {
  const el = document.createElement('div');
  el.id = 'importarColaBanner';
  el.setAttribute('role', 'status');
  el.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:60;max-width:min(560px,92vw);display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:12px 16px;border-radius:18px;background:var(--hark-fill,#1d1d1f);color:var(--hark-fill-text,#f5f5f7);box-shadow:0 12px 32px rgba(0,0,0,.25);font-size:13px;line-height:1.35';
  const p = document.createElement('span');
  p.textContent = texto;
  p.style.flex = '1 1 240px';
  const a = document.createElement('a');
  a.href = './importar.html';
  a.textContent = pendientes ? `Seguir con ${pendientes} archivo${pendientes === 1 ? '' : 's'}` : 'Volver a Importar';
  a.style.cssText = 'font-weight:600;padding:8px 14px;border-radius:999px;background:var(--hark-fill-text,#f5f5f7);color:var(--hark-fill,#1d1d1f);text-decoration:none;white-space:nowrap';
  const x = document.createElement('button');
  x.type = 'button';
  x.setAttribute('aria-label', 'Cerrar aviso');
  x.textContent = '×';
  x.style.cssText = 'background:transparent;border:0;color:inherit;font-size:18px;cursor:pointer;padding:0 4px';
  x.addEventListener('click', () => el.remove());
  el.append(p, a, x);
  document.body.appendChild(el);
}

async function entregarArchivoPendiente() {
  const modulo = moduloDePagina();
  if (!modulo || !('indexedDB' in window)) return;
  let cola;
  try { cola = await leerCola(); } catch { return; }
  const item = cola.find((it) => it.modulo === modulo);
  if (!item) return;

  await esperarSesion();
  const input = document.getElementById(MODULOS_IMPORTACION[modulo].input);
  if (!input) return;

  const ui = window.MonconUI;
  const rol = String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
  const puedeEditar = rol === 'administrador' || rol === 'analista';
  if (puedeEditar && ui && typeof ui.isEditMode === 'function' && !ui.isEditMode() && typeof ui.setEditMode === 'function') {
    ui.setEditMode(true);
  }
  await esperar(600);

  await quitarDeCola(item.id).catch(() => {});
  const restantes = cola.filter((it) => it.id !== item.id).length;

  const file = item.file instanceof File ? item.file : new File([item.file], item.nombre, { type: item.tipo || '' });
  try {
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } catch (err) {
    console.error('[importar-cola] No se pudo entregar el archivo:', err);
    banner(`No se pudo abrir «${item.nombre}» automáticamente. Súbelo con el botón de importar de este módulo.`, restantes);
    return;
  }
  banner(`Importando «${item.nombre}» en ${MODULOS_IMPORTACION[modulo].etiqueta}. Revisa la vista previa y confirma.`, restantes);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const inicio = () => { entregarArchivoPendiente().catch((e) => console.warn('[importar-cola]', e)); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicio, { once: true });
  else inicio();
}
