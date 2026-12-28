// ============================================================================
// js/importar-cola.js — Cola de archivos entre la página Importar y los módulos
// ----------------------------------------------------------------------------
// importar.html deja cada Excel en IndexedDB con su módulo de destino. Al abrir
// el módulo, este script toma su archivo, activa el modo edición si el perfil
// lo permite y lo entrega al mismo <input type="file"> del módulo: se importa
// con la lógica de siempre (vista previa, campos cambiados, deshacer).
// ============================================================================

import { MODULOS_IMPORTACION } from './importar-detector.js?v=2026-12-28c';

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

// Módulos que aceptan varios archivos juntos (carga masiva con una sola revisión).
export const MODULOS_LOTE = new Set(['aceite', 'mediciones', 'dynamox']);
// Módulos que reportan avance directamente vía iniciarProgreso().
// Dynamox usa modales y eventos genéricos, así que necesita seguirFasesGenericas().
const MODULOS_CON_PROGRESO = new Set(['aceite', 'mediciones']);

// ---------------------------------------------------------------------------
// Modo "embebido": la página Importar abre el módulo dentro de un marco
// invisible (?embebido=1). Del módulo solo se ven la vista previa, las
// confirmaciones y los avisos; el usuario se queda en Importar y ahí ve la
// animación de carga y el resultado.
// ---------------------------------------------------------------------------
export const EMBEBIDO = typeof window !== 'undefined' && window.parent !== window &&
  /[?&]embebido=1\b/.test(String(location.search || ''));

function avisarPadre(datos) {
  try { window.parent.postMessage({ fuente: 'moncon-embebido', ...datos }, location.origin); } catch { /* sin padre */ }
}

// Ciclos, Control SAP, Hallazgos y Dynamox no tienen barra propia: aquí se
// traduce lo que hacen (vista previa, guardado, avisos) a la barra de Importar.
const fasesGenericas = {};
function seguirFasesGenericas(modulo, nombre) {
  const etiqueta = (MODULOS_IMPORTACION[modulo] || {}).etiqueta || modulo;
  const prog = (accion, datos = {}) => avisarPadre({ tipo: 'progreso', accion, titulo: `Importando en ${etiqueta}`, ...datos });
  let fase = 'leyendo';
  let fin = false;
  let espera = null;
  let esperaCancelMapeo = null;
  let mapeoConfirmado = false;
  const terminar = (accion, datos) => {
    if (fin) return;
    fin = true;
    clearTimeout(espera);
    clearTimeout(esperaCancelMapeo);
    document.removeEventListener('click', marcarConfirmacionMapeo, true);
    prog(accion, datos);
  };
  const marcarConfirmacionMapeo = (ev) => {
    const t = ev.target;
    if (t instanceof Element && t.closest('#btnConfirmImport, #btnConfirmPackImport')) {
      mapeoConfirmado = true;
      clearTimeout(esperaCancelMapeo);
      prog('paso', { texto: 'Preparando vista previa…', fraccion: 0.45 });
    }
  };
  document.addEventListener('click', marcarConfirmacionMapeo, true);
  prog('inicio');
  prog('paso', { texto: `Leyendo «${nombre}»…`, fraccion: 0.25 });
  fasesGenericas.mapeo = () => {
    if (fase !== 'leyendo') return;
    clearTimeout(esperaCancelMapeo);
    mapeoConfirmado = false;
    fase = 'mapeo';
    prog('paso', { texto: 'Revisa las columnas y confirma.', fraccion: 0.4 });
  };
  fasesGenericas.mapeoCerrado = () => {
    if (fin || fase !== 'mapeo') return;
    clearTimeout(esperaCancelMapeo);
    if (mapeoConfirmado) {
      fase = 'preparando';
      prog('paso', { texto: 'Comparando con la base…', fraccion: 0.48 });
      return;
    }
    esperaCancelMapeo = setTimeout(() => {
      if (!fin && fase === 'mapeo' && !mapeoConfirmado) {
        terminar('cancelado', { texto: 'Importación cancelada al revisar columnas.' });
      }
    }, 450);
  };
  window.addEventListener('moncon-import-fase', (ev) => {
    const d = ev.detail || {};
    clearTimeout(espera);
    clearTimeout(esperaCancelMapeo);
    if (d.fase === 'paso') {
      if (fase === 'leyendo' || fase === 'preparando' || fase === 'guardando') {
        prog('paso', { texto: d.texto, fraccion: d.fraccion });
      }
      return;
    }
    if (d.fase === 'duplicado') {
      terminar('terminar', { resumen: { sinCambios: true, texto: d.texto || 'Ya estaba importado (sin cambios).' } });
      return;
    }
    if (d.fase === 'vista-previa') { fase = 'vista'; prog('paso', { texto: 'Revisa la vista previa y confirma.', fraccion: 0.5 }); }
    else if (d.fase === 'cancelado') {
      if (d.sinCambios) {
        terminar('terminar', {
          resumen: {
            leidos: Number(d.leidos || 0),
            nuevos: 0,
            actualizados: 0,
            yaEstaban: Number(d.yaExistian || d.leidos || 0),
            sinCambios: true,
            texto: 'Ya estaba al día (sin datos nuevos ni cambios).'
          }
        });
      } else {
        terminar('cancelado', { texto: 'Cancelado: no se guardó nada.' });
      }
    }
    else if (d.fase === 'confirmado' || d.fase === 'guardando') { fase = 'guardando'; prog('paso', { texto: 'Guardando en la base…', fraccion: 0.75 }); }
    else if (d.fase === 'guardado') terminar('terminar', { resumen: d.resumen || {} });
    else if (d.fase === 'error') terminar('error', { texto: d.texto || 'No se pudo importar.' });
  });
  // Módulos que terminan con un aviso (Hallazgos) o que se detienen antes de la
  // vista previa (archivo repetido, sin filas): el aviso cierra la barra.
  // Se ignoran avisos informativos intermedios (ej. "se usó la fecha programada")
  // para no abortar la importación antes de que abra la vista previa.
  const mirarAvisos = (stack) => {
    new MutationObserver((muts) => {
      muts.forEach((m) => m.addedNodes.forEach((n) => {
        if (fin || !(n instanceof HTMLElement)) return;
        if (fase !== 'leyendo' && fase !== 'preparando') return;
        const texto = (n.textContent || '').replace(/\s+/g, ' ').trim();
        if (!texto) return;
        if (/modo edici[oó]n|se us[oó] la fecha programada|cargando|leyendo/i.test(texto)) return;
        // Archivo repetido (SHA-256 idéntico): ya está al día, no es un error.
        if (/ya fue importado/i.test(texto)) {
          clearTimeout(espera);
          espera = setTimeout(() => {
            if (fase !== 'leyendo' && fase !== 'preparando') return;
            terminar('terminar', { resumen: { sinCambios: true, texto: 'Ya estaba importado (sin cambios).' } });
          }, 900);
          return;
        }
        const clase = String(n.className || '');
        const tono = String((n.dataset && n.dataset.uiToastTone) || '').toLowerCase();
        const esTerminalError = /no se encontraron|no se pudo|el archivo no contiene|solo lectura|no tiene suficientes filas|sin hojas|sin tablas|sin c[oó]digo mh/i.test(texto);
        const esTonoAlerta = tono === 'error' || tono === 'warning' || /\b(error|rose|red|danger|warn|amber)\b/i.test(clase) || /error|no se|inv[aá]lid/i.test(texto);
        const esFinalExito = /excel importado|importaci[oó]n completada|carga completa|registros nuevos|sin lecturas nuevas ni cambios|reporte sap importado|reporte dynamox importado|carga autom[aá]tica/i.test(texto);
        if (!esTerminalError && !esFinalExito && !esTonoAlerta) return;
        clearTimeout(espera);
        espera = setTimeout(() => {
          if (fase !== 'leyendo' && fase !== 'preparando') return;
          const malo = esTerminalError || (esTonoAlerta && !esFinalExito);
          terminar(malo ? 'error' : 'terminar', malo ? { texto } : { resumen: { texto } });
        }, 1800);
      }));
    }).observe(stack, { childList: true, subtree: true });
  };
  const stack = document.getElementById('monconToasts');
  if (stack) mirarAvisos(stack);
  else {
    const obs = new MutationObserver(() => {
      const s = document.getElementById('monconToasts');
      if (s) { obs.disconnect(); mirarAvisos(s); }
    });
    obs.observe(document.body, { childList: true });
  }
}

function prepararEmbebido() {
  const st = document.createElement('style');
  st.id = 'monconEmbebidoEstilos';
  st.textContent = `
    html.moncon-embebido,
    html.moncon-embebido body,
    html.moncon-embebido body.mp-module {
      background: transparent !important;
      background-image: none !important;
    }
    html.moncon-embebido body > * { visibility: hidden !important; }
    html.moncon-embebido body > #monconIncrementalPreviewModal,
    html.moncon-embebido body > [data-ui-dialog],
    html.moncon-embebido body > #monconToasts { visibility: visible !important; }
    html.moncon-embebido body > #monconIncrementalPreviewModal *,
    html.moncon-embebido body > [data-ui-dialog] *,
    html.moncon-embebido body > #monconToasts * { visibility: visible !important; }
    html.moncon-embebido #mappingModal, html.moncon-embebido #mappingModal *,
    html.moncon-embebido #packImportModal, html.moncon-embebido #packImportModal * { visibility: visible !important; }`;
  document.head.appendChild(st);
  document.documentElement.classList.add('moncon-embebido');
  // Avisar al padre cuando hay un cuadro que necesita clic (para dejar pasar el mouse)
  const hayModal = () => Boolean(document.querySelector(
    'body > #monconIncrementalPreviewModal, body > [data-ui-dialog], #mappingModal:not(.hidden), #packImportModal:not(.hidden)'));
  let antes = null;
  const revisar = () => {
    const ahora = hayModal();
    if (ahora !== antes) { antes = ahora; avisarPadre({ tipo: 'modal', abierto: ahora }); }
    const hayMapeo = Boolean(document.querySelector('#mappingModal:not(.hidden), #packImportModal:not(.hidden)'));
    if (hayMapeo) fasesGenericas.mapeo?.();
    else fasesGenericas.mapeoCerrado?.();
  };
  const modalesObservados = new WeakSet();
  const classObs = new MutationObserver(revisar);
  const conectarModales = () => {
    ['mappingModal', 'packImportModal'].forEach((id) => {
      const m = document.getElementById(id);
      if (m && !modalesObservados.has(m)) {
        modalesObservados.add(m);
        classObs.observe(m, { attributes: true, attributeFilter: ['class'] });
      }
    });
  };
  const bodyObs = new MutationObserver(() => {
    conectarModales();
    revisar();
  });
  bodyObs.observe(document.body, { childList: true });
  conectarModales();
  revisar();
  window.addEventListener('pagehide', () => {
    bodyObs.disconnect();
    classObs.disconnect();
  }, { once: true });
  window.addEventListener('message', (ev) => {
    if (ev.origin !== location.origin || !ev.data || ev.data.fuente !== 'moncon-importar') return;
    if (ev.data.tipo === 'mostrar-pagina') document.documentElement.classList.remove('moncon-embebido');
  });
  avisarPadre({ tipo: 'listo' });
}

function esperar(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function esperarSesion(maxMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (window.MonconAuth && window.MonconAuth.user && window.MonconAuth.role) break;
    await esperar(250);
  }
  const tAuth = Date.now();
  while (Date.now() - tAuth < 4000) {
    if (!document.documentElement.classList.contains('auth-pending')) return true;
    await esperar(150);
  }
  return Boolean(window.MonconAuth && window.MonconAuth.user && window.MonconAuth.role);
}

function banner(texto, pendientes) {
  const el = document.createElement('div');
  el.id = 'importarColaBanner';
  el.className = 'moncon-cola-banner';
  el.setAttribute('role', 'status');
  const p = document.createElement('span');
  p.className = 'moncon-cola-banner__text';
  p.textContent = texto;
  const a = document.createElement('a');
  a.className = 'moncon-cola-banner__link';
  a.href = './importar.html';
  a.textContent = pendientes ? `Seguir con ${pendientes} archivo${pendientes === 1 ? '' : 's'}` : 'Volver a Importar';
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'moncon-cola-banner__close';
  x.setAttribute('aria-label', 'Cerrar aviso');
  x.textContent = '×';
  x.addEventListener('click', () => el.remove());
  el.append(p, a, x);
  document.body.appendChild(el);
  // Solo se queda si faltan archivos por importar; si no, se va solo.
  if (!pendientes) setTimeout(() => el.remove(), 5000);
}

async function entregarArchivoPendiente() {
  const modulo = moduloDePagina();
  if (!modulo || !('indexedDB' in window)) return;
  let cola;
  try { cola = await leerCola(); } catch { return; }
  const delModulo = cola.filter((it) => it.modulo === modulo);
  if (!delModulo.length) {
    if (EMBEBIDO) avisarPadre({ tipo: 'sin-archivos', modulo });
    return;
  }
  const lote = MODULOS_LOTE.has(modulo) ? delModulo : [delModulo[0]];
  const item = lote[0];

  await esperarSesion();
  const input = document.getElementById(MODULOS_IMPORTACION[modulo].input);
  if (!input) return;

  const tUi = Date.now();
  while (!window.MonconUI && Date.now() - tUi < 3000) await esperar(100);
  const ui = window.MonconUI;
  const rol = String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
  const puedeEditar = rol === 'administrador' || rol === 'analista';
  if (!puedeEditar && EMBEBIDO) {
    for (const it of lote) await quitarDeCola(it.id).catch(() => {});
    avisarPadre({ tipo: 'progreso', accion: 'error', texto: 'Tu perfil es de solo lectura. No puedes importar archivos.' });
    return;
  }
  if (puedeEditar && ui && typeof ui.isEditMode === 'function' && !ui.isEditMode() && typeof ui.setEditMode === 'function') {
    ui.setEditMode(true);
  }
  await esperar(600);

  for (const it of lote) await quitarDeCola(it.id).catch(() => {});
  const ids = new Set(lote.map((it) => it.id));
  const restantes = cola.filter((it) => !ids.has(it.id)).length;

  const aArchivo = (it) => (it.file instanceof File ? it.file : new File([it.file], it.nombre, { type: it.tipo || '' }));
  try {
    const dt = new DataTransfer();
    lote.forEach((it) => dt.items.add(aArchivo(it)));
    input.files = dt.files;
    if (EMBEBIDO) {
      avisarPadre({ tipo: 'entregado', modulo, archivos: lote.length, conProgreso: true });
      if (!MODULOS_CON_PROGRESO.has(modulo)) {
        seguirFasesGenericas(modulo, lote.length > 1 ? `${lote.length} archivos` : item.nombre);
      }
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } catch (err) {
    console.error('[importar-cola] No se pudo entregar el archivo:', err);
    if (EMBEBIDO) { avisarPadre({ tipo: 'progreso', accion: 'error', texto: `No se pudo abrir «${item.nombre}» automáticamente.` }); return; }
    banner(`No se pudo abrir «${item.nombre}» automáticamente. Súbelo con el botón de importar de este módulo.`, restantes);
    return;
  }
  if (EMBEBIDO) return;
  const nombre = lote.length > 1 ? `${lote.length} archivos` : `«${item.nombre}»`;
  banner(`Importando ${nombre} en ${MODULOS_IMPORTACION[modulo].etiqueta}. Revisa la vista previa y confirma.`, restantes);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const inicio = () => { if (EMBEBIDO) prepararEmbebido(); entregarArchivoPendiente().catch((e) => console.warn('[importar-cola]', e)); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicio, { once: true });
  else inicio();
}
