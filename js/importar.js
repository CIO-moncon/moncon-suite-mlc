// ============================================================================
// js/importar.js — Página Importar: sube todos los Excel en un solo lugar
// ----------------------------------------------------------------------------
// 1. Lee solo las primeras filas de cada archivo (rápido) y reconoce su tipo.
// 2. El usuario revisa o cambia el módulo de cada uno.
// 3. "Importar en orden" deja los archivos en una cola local (IndexedDB) y abre
//    el primer módulo; ese módulo importa con su lógica de siempre y un aviso
//    lleva de vuelta aquí para seguir con el siguiente.
// No escribe en Firebase: guardar lo hace cada módulo tras su vista previa.
// ============================================================================

import { ensureXLSX } from './vendor-loader.js?v=2026-12-19v';
import { detectarTipoExcel, MODULOS_IMPORTACION } from './importar-detector.js?v=2026-12-21w';
import { leerCola, agregarACola, vaciarCola, quitarDeCola } from './importar-cola.js?v=2026-12-21w';
import { ejecutarDeshacerConConfirmacion } from './import-ui.js?v=2026-12-21u';

const $ = (id) => document.getElementById(id);
let archivos = []; // { id, file, modulo, confianza, motivo }

const ORDEN_MODULOS = ['ciclos', 'sap', 'hallazgos', 'aceite', 'mediciones', 'dynamox'];
const ETIQUETA_CONFIANZA = { alta: 'Alta', media: 'Media', baja: 'Revisar' };

function estado(texto) {
  const el = $('impEstado');
  if (el) el.textContent = texto;
}

async function leerPrimerasFilas(file) {
  const XLSX = await ensureXLSX();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', sheetRows: 40, cellDates: false });
  const sheets = {};
  wb.SheetNames.forEach((n) => {
    sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
  });
  return { sheetNames: wb.SheetNames, sheets };
}

async function agregarArchivos(lista) {
  const nuevos = Array.from(lista || []).filter((f) => /\.(xlsx|xls|xlsm|csv)$/i.test(f.name));
  if (!nuevos.length) {
    estado('Solo se aceptan archivos Excel (.xlsx, .xls) o CSV.');
    return;
  }
  estado(`Reconociendo ${nuevos.length} archivo${nuevos.length === 1 ? '' : 's'}…`);
  for (const file of nuevos) {
    if (archivos.some((a) => a.file.name === file.name && a.file.size === file.size)) continue;
    let det = { modulo: null, confianza: 'baja', motivo: 'No se pudo leer el archivo' };
    try {
      det = detectarTipoExcel(await leerPrimerasFilas(file));
    } catch (err) {
      console.warn('[importar] lectura', file.name, err);
    }
    archivos.push({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      modulo: det.modulo,
      confianza: det.confianza,
      motivo: det.motivo
    });
  }
  const sinTipo = archivos.filter((a) => !a.modulo).length;
  estado(sinTipo
    ? `${archivos.length} archivo${archivos.length === 1 ? '' : 's'}. ${sinTipo} sin módulo reconocido: elígelo en la lista o quítalo.`
    : `${archivos.length} archivo${archivos.length === 1 ? '' : 's'} listos.`);
  render();
}

function render() {
  const wrap = $('impListaWrap');
  const body = $('impLista');
  if (!wrap || !body) return;
  wrap.classList.toggle('hidden', archivos.length === 0);
  body.innerHTML = '';
  archivos.forEach((a) => {
    const tr = document.createElement('tr');
    tr.className = 'border-t border-slate-200 align-top';

    const tdNombre = document.createElement('td');
    tdNombre.className = 'py-2.5 pr-3 font-semibold text-slate-900 break-all';
    tdNombre.textContent = a.file.name;

    const tdMod = document.createElement('td');
    tdMod.className = 'py-2 pr-3';
    const sel = document.createElement('select');
    sel.className = 'border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white text-slate-900';
    sel.setAttribute('aria-label', `Módulo para ${a.file.name}`);
    const vacio = document.createElement('option');
    vacio.value = '';
    vacio.textContent = 'Elegir módulo';
    sel.appendChild(vacio);
    ORDEN_MODULOS.forEach((k) => {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = MODULOS_IMPORTACION[k].etiqueta;
      if (a.modulo === k) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      a.modulo = sel.value || null;
      a.confianza = sel.value ? 'alta' : 'baja';
      a.motivo = sel.value ? 'Elegido por ti' : '';
      render();
    });
    tdMod.appendChild(sel);

    const tdConf = document.createElement('td');
    tdConf.className = 'py-2.5 pr-3 text-slate-700';
    tdConf.textContent = a.modulo ? ETIQUETA_CONFIANZA[a.confianza] : '—';

    const tdMot = document.createElement('td');
    tdMot.className = 'py-2.5 pr-3 text-slate-500';
    tdMot.textContent = a.motivo || '—';

    const tdAcc = document.createElement('td');
    tdAcc.className = 'py-2 text-right';
    const quitar = document.createElement('button');
    quitar.type = 'button';
    quitar.className = 'px-2.5 py-1 rounded-full border border-slate-300 text-slate-700';
    quitar.textContent = 'Quitar';
    quitar.setAttribute('aria-label', `Quitar ${a.file.name}`);
    quitar.addEventListener('click', () => {
      archivos = archivos.filter((x) => x.id !== a.id);
      render();
    });
    tdAcc.appendChild(quitar);

    tr.append(tdNombre, tdMod, tdConf, tdMot, tdAcc);
    body.appendChild(tr);
  });
  const btn = $('impIniciar');
  if (btn) btn.disabled = !archivos.some((a) => a.modulo);
}

async function iniciar() {
  const listos = archivos.filter((a) => a.modulo);
  if (!listos.length) return;
  const omitidos = archivos.length - listos.length;
  listos.sort((x, y) => ORDEN_MODULOS.indexOf(x.modulo) - ORDEN_MODULOS.indexOf(y.modulo));
  await vaciarCola();
  await agregarACola(listos.map((a, i) => ({
    id: a.id,
    orden: i,
    modulo: a.modulo,
    nombre: a.file.name,
    tipo: a.file.type,
    file: a.file
  })));
  if (omitidos) estado(`${omitidos} archivo${omitidos === 1 ? '' : 's'} sin módulo no se importará${omitidos === 1 ? '' : 'n'}.`);
  location.href = `./${MODULOS_IMPORTACION[listos[0].modulo].pagina}`;
}

// Al volver desde un módulo: mostrar lo que queda en la cola y seguir.
async function mostrarPendientes() {
  let cola = [];
  try { cola = await leerCola(); } catch { return; }
  if (!cola.length) return;
  const sig = cola[0];
  const box = document.createElement('div');
  box.className = 'glass-card rounded-xl p-5 flex flex-wrap items-center justify-between gap-3';
  box.setAttribute('role', 'status');
  const txt = document.createElement('p');
  txt.className = 'text-sm text-slate-900';
  txt.textContent = `Quedan ${cola.length} archivo${cola.length === 1 ? '' : 's'}. Sigue «${sig.nombre}» en ${MODULOS_IMPORTACION[sig.modulo].etiqueta}.`;
  const acc = document.createElement('div');
  acc.className = 'flex gap-2';
  const seguir = document.createElement('a');
  seguir.href = `./${MODULOS_IMPORTACION[sig.modulo].pagina}`;
  seguir.className = 'px-4 py-2 rounded-full text-xs font-semibold bg-slate-900 text-white';
  seguir.textContent = 'Seguir';
  const cancelar = document.createElement('button');
  cancelar.type = 'button';
  cancelar.className = 'px-3 py-2 rounded-full text-xs font-semibold border border-slate-300 text-slate-700';
  cancelar.textContent = 'Cancelar el resto';
  cancelar.addEventListener('click', async () => { await vaciarCola(); box.remove(); });
  const saltar = document.createElement('button');
  saltar.type = 'button';
  saltar.className = 'px-3 py-2 rounded-full text-xs font-semibold border border-slate-300 text-slate-700';
  saltar.textContent = 'Saltar este';
  saltar.addEventListener('click', async () => { await quitarDeCola(sig.id); box.remove(); mostrarPendientes(); });
  acc.append(seguir, saltar, cancelar);
  box.append(txt, acc);
  const main = document.querySelector('main');
  if (main) main.prepend(box);
}

function enlazar() {
  const input = $('impFiles');
  const drop = $('impDrop');
  input?.addEventListener('change', (e) => {
    agregarArchivos(e.target.files);
    e.target.value = '';
  });
  if (drop) {
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.add('border-slate-500');
    }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.remove('border-slate-500');
    }));
    drop.addEventListener('drop', (e) => agregarArchivos(e.dataTransfer && e.dataTransfer.files));
  }
  $('impLimpiar')?.addEventListener('click', () => { archivos = []; estado(''); render(); });
  $('impIniciar')?.addEventListener('click', () => { iniciar().catch((err) => estado('No se pudo preparar la importación: ' + err.message)); });
  document.querySelectorAll('[data-deshacer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-deshacer');
      ejecutarDeshacerConConfirmacion(m, MODULOS_IMPORTACION[m].etiqueta);
    });
  });
  mostrarPendientes();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enlazar, { once: true });
else enlazar();
