// ============================================================================
// js/importar.js — Página Importar: sube todos los Excel en un solo lugar
// ----------------------------------------------------------------------------
// 1. Lee solo las primeras filas de cada archivo (rápido) y reconoce su tipo.
// 2. El usuario revisa o cambia el módulo de cada uno.
// 3. "Importar en orden" deja los archivos en una cola local (IndexedDB) y abre
//    cada módulo en un marco invisible dentro de esta página; el módulo importa
//    con su lógica de siempre y el avance (barra y resumen) se ve aquí.
// No escribe en Firebase: guardar lo hace cada módulo tras su vista previa.
// ============================================================================

import { ensureXLSX } from './vendor-loader.js?v=2026-12-30v1';
import { detectarTipoExcel, resumirContenidoLibro, MODULOS_IMPORTACION } from './importar-detector.js?v=2026-12-28c';
import { leerCola, agregarACola, vaciarCola, quitarDeCola } from './importar-cola.js?v=2026-12-28f';
import { ejecutarDeshacerConConfirmacion } from './import-ui.js?v=2026-12-30v2';
import { esCsvDynamox, agregarCsvTendencias } from './importar-tendencias.js?v=2026-12-30v4';
import { extraerMhDeNombreArchivo } from './import-actualizacion-core.js?v=2026-12-30v1';
import { db, ref, query, orderByChild, equalTo, limitToLast, get } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';

const $ = (id) => document.getElementById(id);
const fmtNum = (n) => Number(n || 0).toLocaleString('es-CL');
const fmtTamano = (bytes) => {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
};
const cederPintado = () => new Promise((r) => setTimeout(r, 0));
let archivos = []; // { id, file, modulo, confianza, motivo, filas, resumen, sugerido, etiquetaTamano, estadoTexto, estadoTipo, progresoPct }
let moduloPreseleccionado = '';
let cancelarImportacionActual = null;
let cancelacionSolicitada = false;
const INACTIVIDAD_MS = 90000;

const ORDEN_MODULOS = ['ciclos', 'sap', 'hallazgos', 'aceite', 'mediciones', 'dynamox'];
const ETIQUETA_CONFIANZA = { alta: 'Alta', media: 'Media', baja: 'Revisar' };

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function estado(texto) {
  const el = $('impEstado');
  if (el) el.textContent = texto;
}

function mostrarProgreso(titulo, detalle, fraccion = 0) {
  const wrap = $('impProgresoWrap');
  const tit = $('impProgresoTitulo');
  const pct = $('impProgresoPct');
  const bar = $('impProgresoBar');
  const det = $('impProgresoDetalle');
  if (!wrap) return;
  const p = Math.max(0, Math.min(100, Math.round((Number(fraccion) || 0) * 100)));
  wrap.classList.remove('hidden');
  if (tit) tit.textContent = titulo;
  if (pct) pct.textContent = `${p}%`;
  if (bar) {
    bar.style.transition = 'width .45s ease-out';
    bar.style.width = `${Math.max(2, p)}%`;
  }
  if (det) det.textContent = detalle || '';
}

function ocultarProgreso() {
  $('impProgresoWrap')?.classList.add('hidden');
}

function resumenLote(html, tono = 'neutral') {
  const box = $('impResumenLote');
  if (!box) return;
  if (!html) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const estilos = tono === 'ok'
    ? 'mb-3 rounded-lg border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200'
    : 'mb-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 px-3 py-2 text-xs text-gray-700 dark:text-gray-300';
  box.className = estilos;
  box.innerHTML = html;
}

function detectarDelimitadorCsv(texto) {
  const primera = String(texto || '').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] || '';
  const puntosComa = (primera.match(/;/g) || []).length;
  const comas = (primera.match(/,/g) || []).length;
  return puntosComa > comas ? ';' : ',';
}

async function leerInfoArchivo(file) {
  const XLSX = await ensureXLSX();
  const buf = await file.arrayBuffer();
  const isCsv = /\.csv$/i.test(file.name);
  let filas = 0;
  let wb;
  if (isCsv) {
    const u8 = new Uint8Array(buf);
    for (let i = 0; i < u8.length; i++) {
      if (u8[i] === 10) filas += 1;
    }
    filas = Math.max(0, filas - 1);
    const muestraTxt = new TextDecoder('utf-8').decode(u8.slice(0, 65536)).replace(/^\uFEFF/, '');
    const delim = detectarDelimitadorCsv(muestraTxt);
    wb = XLSX.read(muestraTxt, {
      type: 'string',
      FS: delim,
      sheetRows: 80,
      cellDates: false,
      cellStyles: false,
      cellFormula: false,
      cellHTML: false,
      cellNF: false
    });
  } else {
    wb = XLSX.read(buf, {
      type: 'array',
      sheetRows: 80,
      cellDates: false,
      cellStyles: false,
      cellFormula: false,
      cellHTML: false,
      cellNF: false
    });
  }
  const sheets = {};
  const sheetRowCounts = {};
  let totalReal = 0;
  wb.SheetNames.forEach((n) => {
    const ws = wb.Sheets[n];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    sheets[n] = rows;
    if (isCsv) {
      sheetRowCounts[n] = filas;
      totalReal += filas;
    } else {
      let realHoja = rows.length > 1 ? rows.length - 1 : 0;
      const refStr = ws && ws['!ref'];
      if (refStr && typeof XLSX.utils.decode_range === 'function') {
        try {
          const rg = XLSX.utils.decode_range(refStr);
          const span = Math.max(0, rg.e.r - rg.s.r);
          if (span > realHoja) realHoja = span;
        } catch { /* fallback a rows.length */ }
      }
      sheetRowCounts[n] = realHoja;
      totalReal += realHoja;
    }
  });
  const resumen = resumirContenidoLibro({ sheetNames: wb.SheetNames, sheets, sheetRowCounts });
  return { sheetNames: wb.SheetNames, sheets, sheetRowCounts, resumen, filas: isCsv ? filas : totalReal };
}

function actualizarFilaProgreso(id, { estadoTexto, estadoTipo, progresoPct } = {}) {
  const item = archivos.find((a) => a.id === id);
  if (!item) return;
  if (estadoTexto !== undefined) item.estadoTexto = estadoTexto;
  if (estadoTipo !== undefined) item.estadoTipo = estadoTipo;
  if (progresoPct !== undefined) item.progresoPct = Math.max(0, Math.min(100, Math.round(progresoPct)));
  const row = document.querySelector(`tr[data-archivo-id="${CSS.escape(id)}"]`);
  if (!row) return;
  const txtEl = row.querySelector('[data-row-estado]');
  const barEl = row.querySelector('[data-row-bar]');
  const pctEl = row.querySelector('[data-row-pct]');
  if (txtEl && estadoTexto !== undefined) {
    txtEl.textContent = item.estadoTexto;
    txtEl.title = item.estadoTexto;
    txtEl.className = 'text-[11px] font-semibold leading-tight whitespace-normal wrap-break-word ' + (
      item.estadoTipo === 'listo' ? 'text-emerald-700 dark:text-emerald-400'
        : item.estadoTipo === 'error' ? 'text-rose-700 dark:text-rose-400'
          : (item.estadoTipo === 'cargando' || item.estadoTipo === 'leyendo') ? 'text-blue-700 dark:text-blue-400'
            : 'text-gray-600 dark:text-gray-400'
    );
  }
  if (barEl && progresoPct !== undefined) {
    barEl.style.transition = 'width .45s ease-out';
    barEl.style.width = `${item.progresoPct}%`;
    barEl.className = 'h-full rounded-full transition-all duration-200 ' + (
      item.estadoTipo === 'listo' ? 'bg-emerald-600 dark:bg-emerald-500'
        : item.estadoTipo === 'error' ? 'bg-rose-600 dark:bg-rose-500'
          : 'bg-blue-600 dark:bg-blue-500'
    );
  }
  if (pctEl && progresoPct !== undefined) {
    pctEl.textContent = `${item.progresoPct}%`;
  }
}

async function agregarArchivos(lista) {
  let nuevos = Array.from(lista || []).filter((f) => /\.(xlsx|xls|xlsm|csv)$/i.test(f.name));
  // Los CSV de gráficos de Dynamox (chart.csv) van a la sección Tendencias Dynamox.
  const csvDynamox = [];
  for (const f of nuevos) {
    try { if (await esCsvDynamox(f)) csvDynamox.push(f); } catch { /* se trata como Excel */ }
  }
  if (csvDynamox.length) {
    agregarCsvTendencias(csvDynamox);
    nuevos = nuevos.filter((f) => !csvDynamox.includes(f));
    const msgTend = `${csvDynamox.length} CSV de tendencias Dynamox enviado${csvDynamox.length === 1 ? '' : 's'} a la sección «Tendencias Dynamox» abajo.`;
    if (!nuevos.length) { estado(msgTend); return; }
    estado(msgTend);
  }
  if (!nuevos.length) {
    estado('Solo se aceptan archivos Excel (.xlsx, .xls, .xlsm) o CSV.');
    return;
  }
  // Si un archivo ya terminó ('listo') o falló ('error'), permitir volver a subirlo reemplazándolo.
  const enCurso = new Set();
  const idsReemplazar = new Set();
  const pendientes = [];
  nuevos.forEach((file) => {
    const prev = archivos.find((a) => a.file.name === file.name && a.file.size === file.size);
    if (!prev) {
      pendientes.push(file);
    } else if (prev.estadoTipo === 'listo' || prev.estadoTipo === 'error') {
      idsReemplazar.add(prev.id);
      pendientes.push(file);
    } else {
      enCurso.add(prev.id);
    }
  });
  if (idsReemplazar.size) {
    archivos = archivos.filter((a) => !idsReemplazar.has(a.id));
  }
  if (!pendientes.length) {
    estado(enCurso.size ? 'Esos archivos ya están en la lista.' : 'No se agregaron archivos nuevos.');
    return;
  }

  // Mostrar de inmediato las filas con su barra individual antes de parsear Excel pesados
  const nuevosItems = pendientes.map((file) => ({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    file,
    modulo: null,
    confianza: 'baja',
    motivo: 'Leyendo encabezados…',
    filas: 0,
    estadoTexto: 'En cola…',
    estadoTipo: 'leyendo',
    progresoPct: 5
  }));
  archivos.push(...nuevosItems);
  render();

  estado(`Leyendo y reconociendo ${pendientes.length} archivo${pendientes.length === 1 ? '' : 's'}…`);
  for (let i = 0; i < nuevosItems.length; i++) {
    const item = nuevosItems[i];
    const file = item.file;
    mostrarProgreso(
      `Leyendo archivos (${i + 1} de ${nuevosItems.length})`,
      `Analizando «${file.name}»…`,
      i / nuevosItems.length
    );
    actualizarFilaProgreso(item.id, { estadoTexto: 'Leyendo archivo…', estadoTipo: 'leyendo', progresoPct: 30 });
    await cederPintado();
    let det = { modulo: null, confianza: 'baja', motivo: 'No se pudo leer el archivo' };
    let filas = 0;
    let resumen = null;
    try {
      const info = await leerInfoArchivo(file);
      filas = info.filas || 0;
      resumen = info.resumen || null;
      actualizarFilaProgreso(item.id, { estadoTexto: 'Detectando módulo…', estadoTipo: 'leyendo', progresoPct: 75 });
      det = detectarTipoExcel(info);
    } catch (err) {
      console.warn('[importar] lectura', file.name, err);
    }
    item.resumen = resumen;
    item.sugerido = det.modulo;
    if (moduloPreseleccionado && MODULOS_IMPORTACION[moduloPreseleccionado]) {
      item.modulo = moduloPreseleccionado;
      item.confianza = 'alta';
      item.motivo = det.modulo && det.modulo !== moduloPreseleccionado
        ? `Fijado por ti (el detector sugería ${MODULOS_IMPORTACION[det.modulo].etiqueta})`
        : 'Destino elegido por ti antes de subir';
    } else {
      item.modulo = det.modulo;
      item.confianza = det.confianza;
      item.motivo = det.motivo;
    }
    item.filas = filas;
    item.mhDetectado = (item.modulo === 'aceite' || item.modulo === 'mediciones')
      ? extraerMhDeNombreArchivo(file.name, { minDigitos: item.modulo === 'aceite' ? 4 : 3 })
      : '';
    const hojasN = resumen && resumen.hojas ? resumen.hojas.length : 0;
    const partesMeta = [];
    if (hojasN > 1) partesMeta.push(`${hojasN} hojas`);
    if (filas > 0) partesMeta.push(`${fmtNum(filas)} filas`);
    partesMeta.push(fmtTamano(file.size));
    item.etiquetaTamano = partesMeta.join(' · ');
    item.estadoTexto = item.modulo ? 'Listo para importar' : 'Elegir módulo';
    item.estadoTipo = 'pendiente';
    item.progresoPct = 100;
    render();
    await cederPintado();
  }
  mostrarProgreso('Lectura completada', `${pendientes.length} archivo${pendientes.length === 1 ? '' : 's'} analizado${pendientes.length === 1 ? '' : 's'}.`, 1);
  setTimeout(ocultarProgreso, 900);

  const sinTipo = archivos.filter((a) => !a.modulo).length;
  const totalFilas = archivos.reduce((acc, a) => acc + (Number(a.filas) || 0), 0);
  const sufijoFilas = totalFilas > 0 ? ` · ${fmtNum(totalFilas)} filas detectadas` : '';
  const notaCsv = csvDynamox.length ? ` (${csvDynamox.length} CSV enviado${csvDynamox.length === 1 ? '' : 's'} a Tendencias Dynamox abajo).` : '';
  estado((sinTipo
    ? `${archivos.length} archivo${archivos.length === 1 ? '' : 's'}${sufijoFilas}. ${sinTipo} sin módulo reconocido: elígelo en la lista o quítalo.`
    : `${archivos.length} archivo${archivos.length === 1 ? '' : 's'} listos${sufijoFilas}.`) + notaCsv);
  resumenLote(`<strong>${fmtNum(archivos.length)}</strong> archivo${archivos.length === 1 ? '' : 's'} listo${archivos.length === 1 ? '' : 's'}${sufijoFilas}. Pulsa <strong>Importar en orden</strong> para validar nuevos y actualizar cambios.`);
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
    tr.className = 'border-t border-gray-200 dark:border-gray-800 align-top hover:bg-gray-50/70 dark:hover:bg-gray-900/40';
    tr.setAttribute('data-archivo-id', a.id);

    const tdNombre = document.createElement('td');
    tdNombre.className = 'py-2.5 pr-3 max-w-xs whitespace-normal wrap-break-word';
    const nomWrap = document.createElement('div');
    nomWrap.className = 'flex flex-wrap items-center gap-1.5';
    const nomDiv = document.createElement('div');
    nomDiv.className = 'font-semibold text-gray-900 dark:text-gray-50 break-all';
    nomDiv.textContent = a.file.name;
    nomWrap.appendChild(nomDiv);
    if (a.mhDetectado) {
      const chipMh = document.createElement('span');
      chipMh.className = 'inline-flex items-center px-1.5 py-0.5 rounded-sm bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-500/40 text-[10px] font-bold mono';
      chipMh.textContent = a.mhDetectado;
      nomWrap.appendChild(chipMh);
    }
    tdNombre.appendChild(nomWrap);
    if (a.etiquetaTamano) {
      const metaDiv = document.createElement('div');
      metaDiv.className = 'text-[11px] text-gray-500 dark:text-gray-400 mt-0.5';
      metaDiv.textContent = a.etiquetaTamano;
      tdNombre.appendChild(metaDiv);
    }

    const tdMod = document.createElement('td');
    tdMod.className = 'py-2 pr-3';
    const sel = document.createElement('select');
    sel.className = !a.modulo
      ? 'border border-amber-400 dark:border-amber-500/50 rounded-lg px-2 py-1.5 text-xs bg-amber-50 dark:bg-amber-950/30 text-gray-900 dark:text-gray-50'
      : 'border border-gray-300 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50';
    sel.setAttribute('aria-label', `Módulo para ${a.file.name}`);
    sel.disabled = a.estadoTipo === 'cargando' || a.estadoTipo === 'leyendo' || a.estadoTipo === 'listo';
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
      a.estadoTexto = sel.value ? 'Listo para importar' : 'Elegir módulo';
      a.mhDetectado = (a.modulo === 'aceite' || a.modulo === 'mediciones')
        ? extraerMhDeNombreArchivo(a.file.name, { minDigitos: a.modulo === 'aceite' ? 4 : 3 })
        : '';
      render();
    });
    tdMod.appendChild(sel);
    if (!a.modulo) {
      const ayudaMod = document.createElement('div');
      ayudaMod.className = 'text-[10px] font-medium text-amber-800 dark:text-amber-300 mt-1';
      ayudaMod.textContent = 'Elige el módulo al que pertenece este archivo';
      tdMod.appendChild(ayudaMod);
    }

    const tdFilas = document.createElement('td');
    tdFilas.className = 'py-2.5 pr-3 mono text-gray-700 dark:text-gray-300 whitespace-nowrap';
    tdFilas.textContent = a.filas > 0 ? `${fmtNum(a.filas)} filas` : fmtTamano(a.file && a.file.size);

    const tdConf = document.createElement('td');
    tdConf.className = 'py-2.5 pr-3';
    if (a.modulo) {
      const badgeConf = document.createElement('span');
      const clsConf = a.confianza === 'alta'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/35'
        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-500/35';
      badgeConf.className = `inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${clsConf}`;
      badgeConf.textContent = ETIQUETA_CONFIANZA[a.confianza];
      tdConf.appendChild(badgeConf);
    } else {
      tdConf.className = 'py-2.5 pr-3 text-gray-500 dark:text-gray-400';
      tdConf.textContent = '—';
    }

    const tdMot = document.createElement('td');
    tdMot.className = 'py-2.5 pr-3 max-w-xs whitespace-normal wrap-break-word text-gray-600 dark:text-gray-400';
    const motTxt = document.createElement('div');
    motTxt.textContent = a.motivo || '—';
    tdMot.appendChild(motTxt);
    // Diagnóstico transparente si no se reconoció el módulo o hubo error
    if ((!a.modulo || a.estadoTipo === 'error') && a.resumen && Array.isArray(a.resumen.hojas) && a.resumen.hojas.length) {
      const det = document.createElement('details');
      det.className = 'mt-1 text-[11px]';
      if (a.estadoTipo === 'error') det.open = true;
      const sum = document.createElement('summary');
      sum.className = 'cursor-pointer font-semibold text-blue-700 dark:text-blue-400 hover:underline';
      sum.textContent = `Ver lo encontrado (${a.resumen.hojas.length} hoja${a.resumen.hojas.length === 1 ? '' : 's'})`;
      const ul = document.createElement('ul');
      ul.className = 'mt-1 space-y-0.5 pl-3 list-disc text-gray-600 dark:text-gray-400';
      a.resumen.hojas.slice(0, 5).forEach((h) => {
        const li = document.createElement('li');
        li.textContent = `${h.nombre} (${fmtNum(h.filas)} filas): ${h.encabezados.length ? h.encabezados.join(', ') : 'sin encabezados claros'}`;
        ul.appendChild(li);
      });
      det.append(sum, ul);
      tdMot.appendChild(det);
    }

    const tdEst = document.createElement('td');
    tdEst.className = 'py-2 pr-3 min-w-[180px] max-w-xs whitespace-normal';
    const pct = Math.max(0, Math.min(100, Math.round(Number(a.progresoPct ?? 0))));
    const clsTxt = a.estadoTipo === 'listo'
      ? 'text-emerald-700 dark:text-emerald-400'
      : (a.estadoTipo === 'error' ? 'text-rose-700 dark:text-rose-400' : ((a.estadoTipo === 'cargando' || a.estadoTipo === 'leyendo') ? 'text-blue-700 dark:text-blue-400' : 'text-gray-600 dark:text-gray-400'));
    const clsBar = a.estadoTipo === 'listo'
      ? 'bg-emerald-600 dark:bg-emerald-500'
      : (a.estadoTipo === 'error' ? 'bg-rose-600 dark:bg-rose-500' : 'bg-blue-600 dark:bg-blue-500');
    const wrapEst = document.createElement('div');
    wrapEst.className = 'space-y-1';
    const topEst = document.createElement('div');
    topEst.className = 'flex items-center justify-between gap-2';
    const icoCls = a.estadoTipo === 'listo'
      ? 'fa-solid fa-circle-check text-emerald-600 dark:text-emerald-400'
      : a.estadoTipo === 'error'
        ? 'fa-solid fa-circle-exclamation text-rose-600 dark:text-rose-400'
        : (a.estadoTipo === 'cargando' || a.estadoTipo === 'leyendo')
          ? 'fa-solid fa-spinner fa-spin text-blue-600 dark:text-blue-400'
          : 'fa-solid fa-clock text-gray-400 dark:text-gray-500';
    const txtWrap = document.createElement('span');
    txtWrap.className = 'flex items-start gap-1.5 min-w-0 flex-1 whitespace-normal';
    const icoEl = document.createElement('i');
    icoEl.className = `${icoCls} text-[11px] shrink-0 mt-0.5`;
    icoEl.setAttribute('aria-hidden', 'true');
    const spanTxt = document.createElement('span');
    spanTxt.setAttribute('data-row-estado', '1');
    spanTxt.className = `text-[11px] font-semibold leading-tight whitespace-normal wrap-break-word ${clsTxt}`;
    spanTxt.textContent = a.estadoTexto || 'Pendiente';
    spanTxt.title = a.estadoTexto || 'Pendiente';
    txtWrap.append(icoEl, spanTxt);
    const spanPct = document.createElement('span');
    spanPct.setAttribute('data-row-pct', '1');
    spanPct.className = 'mono text-[10px] text-gray-500 dark:text-gray-400 shrink-0';
    spanPct.textContent = `${pct}%`;
    topEst.append(txtWrap, spanPct);
    const track = document.createElement('div');
    track.className = 'w-full h-1.5 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden';
    const fill = document.createElement('div');
    fill.setAttribute('data-row-bar', '1');
    fill.className = `h-full rounded-full transition-all duration-200 ${clsBar}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    wrapEst.append(topEst, track);
    tdEst.appendChild(wrapEst);

    const tdAcc = document.createElement('td');
    tdAcc.className = 'py-2 pl-2 text-right whitespace-nowrap align-top';
    const accWrap = document.createElement('div');
    accWrap.className = 'inline-flex items-center gap-1.5';
    if (a.estadoTipo === 'listo' && a.modulo && MODULOS_IMPORTACION[a.modulo]) {
      const mhParam = Array.isArray(a.equipos) && a.equipos.length ? `?mh=${encodeURIComponent(a.equipos[a.equipos.length - 1])}` : '';
      const link = document.createElement('a');
      link.href = `./${MODULOS_IMPORTACION[a.modulo].pagina}${mhParam}`;
      link.className = 'px-2.5 py-1 rounded-full border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold';
      link.textContent = `Abrir ${MODULOS_IMPORTACION[a.modulo].etiqueta}`;
      accWrap.appendChild(link);
    } else if (a.estadoTipo === 'error' && a.modulo) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'px-2.5 py-1 rounded-full border border-blue-300 dark:border-blue-500/40 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-semibold';
      retry.textContent = 'Reintentar';
      retry.addEventListener('click', () => {
        a.estadoTipo = 'pendiente';
        a.estadoTexto = 'Listo para importar';
        a.progresoPct = 100;
        render();
        iniciar().catch((err) => estado('No se pudo reintentar: ' + err.message));
      });
      accWrap.appendChild(retry);
    }
    const quitar = document.createElement('button');
    quitar.type = 'button';
    quitar.className = 'px-2.5 py-1 rounded-full border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800';
    quitar.textContent = 'Quitar';
    quitar.disabled = a.estadoTipo === 'cargando' || a.estadoTipo === 'leyendo';
    quitar.setAttribute('aria-label', `Quitar ${a.file.name}`);
    quitar.addEventListener('click', () => {
      archivos = archivos.filter((x) => x.id !== a.id);
      if (!archivos.length) resumenLote('');
      render();
    });
    accWrap.appendChild(quitar);
    tdAcc.appendChild(accWrap);

    tr.append(tdNombre, tdMod, tdFilas, tdConf, tdMot, tdEst, tdAcc);
    body.appendChild(tr);
  });
  const pendientesImport = archivos.filter((a) => a.modulo && a.estadoTipo !== 'listo' && a.estadoTipo !== 'leyendo' && a.estadoTipo !== 'cargando').length;
  const cantListos = archivos.filter((a) => a.estadoTipo === 'listo').length;
  const btn = $('impIniciar');
  if (btn) {
    btn.disabled = pendientesImport === 0;
    btn.textContent = pendientesImport > 0
      ? `Importar ${pendientesImport} archivo${pendientesImport === 1 ? '' : 's'}`
      : 'Importar en orden';
  }
  const btnListos = $('impLimpiarListos');
  if (btnListos) btnListos.classList.toggle('hidden', cantListos === 0);
}

async function iniciar() {
  const listos = archivos.filter((a) => a.modulo && a.estadoTipo !== 'listo');
  if (!listos.length) return;
  const omitidos = archivos.filter((a) => !a.modulo).length;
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
  await procesarEnMarco();
}

// ---------------------------------------------------------------------------
// Importar sin salir de esta página: cada módulo se abre en un marco invisible
// (?embebido=1), importa con su lógica de siempre y manda aquí su avance.
// Solo su vista previa y sus confirmaciones aparecen encima de esta página.
// ---------------------------------------------------------------------------
function crearMarco() {
  document.getElementById('impMarco')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'impMarco';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:10040;pointer-events:none;opacity:0;transition:opacity .15s;';
  const f = document.createElement('iframe');
  f.title = 'Importación en curso';
  f.setAttribute('allowtransparency', 'true');
  f.style.cssText = 'width:100%;height:100%;border:0;background:transparent;color-scheme:normal;';
  wrap.appendChild(f);
  document.body.appendChild(wrap);
  return { wrap, f };
}

function botonVolver(onClick) {
  document.getElementById('impVolverBtn')?.remove();
  const b = document.createElement('button');
  b.id = 'impVolverBtn';
  b.type = 'button';
  b.textContent = 'Listo, volver a Importar';
  b.style.cssText = 'position:fixed;top:12px;right:12px;z-index:10050;padding:10px 16px;border-radius:6px;border:1px solid var(--mp-border,#1f2937);background:var(--mp-surface-elevated,#111827);color:var(--mp-text,#f9fafb);font-weight:600;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.22);cursor:pointer;';
  b.addEventListener('click', () => { b.remove(); onClick(); });
  document.body.appendChild(b);
}

function importarModuloEnMarco(marco, modulo, vuelta = 0, ctxProgreso = null) {
  const { wrap, f } = marco;
  const etiqueta = MODULOS_IMPORTACION[modulo].etiqueta;
  return new Promise((resolve) => {
    let terminado = false;
    let vigilante = null;
    let vigilanteActividad = null;
    let modalAbierto = false;
    let resultado = { estado: 'listo', resumen: {} };
    // Avance fluido: la barra nunca retrocede y, entre un aviso del módulo y el
    // siguiente, sigue avanzando de a poco (sin pasar del próximo hito) con los
    // segundos transcurridos. Se detiene mientras espera tu confirmación.
    const t0 = Date.now();
    let realLocal = 0;
    let vistoLocal = 0;
    let textoActual = `Abriendo ${etiqueta}…`;
    let esperandoUsuario = false;
    const pintarBarra = () => {
      if (!ctxProgreso) return;
      const seg = Math.round((Date.now() - t0) / 1000);
      const texto = (!esperandoUsuario && vistoLocal < 1 && seg >= 3)
        ? `${textoActual} · ${seg} s`
        : textoActual;
      const pctLocal = Math.max(0, Math.min(100, Math.round(vistoLocal * 100)));
      if (ctxProgreso.idsPaso) {
        ctxProgreso.idsPaso.forEach((fid) => actualizarFilaProgreso(fid, {
          estadoTexto: esperandoUsuario ? `${textoActual}` : texto,
          estadoTipo: 'cargando',
          progresoPct: pctLocal
        }));
      }
      const globalFrac = (ctxProgreso.base + vistoLocal * ctxProgreso.peso) / Math.max(1, ctxProgreso.total);
      mostrarProgreso(
        `Importando paso ${ctxProgreso.indice} de ${ctxProgreso.pasos} · ${etiqueta}${ctxProgreso.peso > 1 ? ` (${ctxProgreso.peso} archivos)` : ''}`,
        texto,
        globalFrac
      );
    };
    const reiniciarInactividad = () => {
      clearTimeout(vigilanteActividad);
      if (terminado || modalAbierto || esperandoUsuario) return;
      vigilanteActividad = setTimeout(() => {
        if (terminado || modalAbierto || esperandoUsuario) return;
        resultado = {
          estado: 'error',
          texto: 'El módulo tardó demasiado sin responder. Pulsa Reintentar o abre el módulo directamente.'
        };
        acabar(0);
      }, INACTIVIDAD_MS);
    };
    // delModulo: la fracción viene del módulo (0 = empezó a leer) y se ubica
    // en el tramo 25–100 %, porque abrir el módulo y entregarle el archivo ya es el 25 %.
    const reportarBarra = (texto, fraccion = 0, delModulo = false) => {
      const f = Math.max(0, Math.min(1, Number(fraccion) || 0));
      const local = delModulo && f < 1 ? 0.25 + f * 0.75 : f;
      realLocal = Math.max(realLocal, local);
      vistoLocal = Math.max(vistoLocal, realLocal);
      if (texto) textoActual = texto;
      esperandoUsuario = /revisa|confirma/i.test(textoActual);
      if (esperandoUsuario) clearTimeout(vigilanteActividad);
      else reiniciarInactividad();
      pintarBarra();
    };
    const relojAvance = setInterval(() => {
      if (terminado || !ctxProgreso || esperandoUsuario) return;
      const techo = Math.min(0.96, realLocal + 0.2);
      if (vistoLocal < techo) vistoLocal = Math.min(techo, vistoLocal + Math.max(0.002, (techo - vistoLocal) * 0.05));
      pintarBarra();
    }, 300);
    reportarBarra(`Abriendo ${etiqueta}…`, 0.08);
    const acabar = (demora = 0) => {
      if (terminado) return;
      terminado = true;
      cancelarImportacionActual = null;
      clearInterval(relojAvance);
      clearTimeout(vigilante);
      clearTimeout(vigilanteActividad);
      window.removeEventListener('message', alMensaje);
      setTimeout(() => resolve(resultado), demora);
    };
    cancelarImportacionActual = () => {
      resultado = { estado: 'cancelado', texto: 'Importación cancelada por el usuario.' };
      try { f.src = 'about:blank'; } catch { /* nada */ }
      acabar(0);
    };
    const mostrarPagina = () => {
      try { f.contentWindow.postMessage({ fuente: 'moncon-importar', tipo: 'mostrar-pagina' }, location.origin); } catch { /* nada */ }
      wrap.style.opacity = '1';
      wrap.style.pointerEvents = 'auto';
      clearTimeout(vigilanteActividad);
      botonVolver(() => acabar(0));
    };
    function alMensaje(ev) {
      if (ev.origin !== location.origin || ev.source !== f.contentWindow) return;
      const d = ev.data || {};
      if (d.fuente !== 'moncon-embebido') return;
      if (d.tipo === 'listo') {
        // Mantener el marco oculto mientras el módulo lee en segundo plano para no tapar Importar.
        vigilante = setTimeout(mostrarPagina, 45000);
        reiniciarInactividad();
      } else if (d.tipo === 'modal') {
        modalAbierto = Boolean(d.abierto);
        wrap.style.opacity = modalAbierto ? '1' : '0';
        wrap.style.pointerEvents = modalAbierto ? 'auto' : 'none';
        if (modalAbierto) clearTimeout(vigilanteActividad);
        else reiniciarInactividad();
      } else if (d.tipo === 'sin-archivos') {
        resultado = { estado: 'omitido', resumen: {} };
        acabar(0);
      } else if (d.tipo === 'entregado') {
        clearTimeout(vigilante);
        reportarBarra(`Leyendo en ${etiqueta}…`, 0.25);
        if (d.conProgreso === false) mostrarPagina(); // respaldo: se ve el módulo con un botón para volver
      } else if (d.tipo === 'progreso') {
        if (d.accion === 'inicio') {
          reportarBarra(`Leyendo archivos en ${etiqueta}…`, 0.25);
        } else if (d.accion === 'paso') {
          reportarBarra(d.texto, typeof d.fraccion === 'number' ? d.fraccion : 0.3, true);
        } else if (d.accion === 'terminar') {
          resultado = { estado: 'listo', resumen: d.resumen || {} };
          reportarBarra('Completado', 1);
          acabar(400);
        } else if (d.accion === 'cancelado') {
          resultado = { estado: 'cancelado', texto: d.texto || 'Cancelado' };
          acabar(300);
        } else if (d.accion === 'error') {
          resultado = { estado: 'error', texto: d.texto || 'No se pudo importar.' };
          acabar(400);
        }
      }
    }
    window.addEventListener('message', alMensaje);
    wrap.style.opacity = '0';
    wrap.style.pointerEvents = 'none';
    f.src = `./${MODULOS_IMPORTACION[modulo].pagina}?embebido=1&run=${vuelta}_${Date.now()}`;
  });
}

async function procesarEnMarco() {
  const btn = $('impIniciar');
  const btnCancelar = $('impCancelar');
  if (btn) btn.disabled = true;
  cancelacionSolicitada = false;
  if (btnCancelar) {
    btnCancelar.disabled = false;
    btnCancelar.classList.remove('hidden');
  }
  const marco = crearMarco();
  const totales = { archivos: 0, leidos: 0, nuevos: 0, actualizados: 0, yaEstaban: 0, errores: 0 };
  try {
    const inicial = await leerCola().catch(() => []);
    const totalArchivos = Math.max(1, inicial.length);
    const totalPasos = (() => {
      if (!inicial.length) return 1;
      const lotes = new Set();
      let ind = 0;
      inicial.forEach((it) => {
        if (it.modulo === 'aceite' || it.modulo === 'mediciones' || it.modulo === 'dynamox') lotes.add(it.modulo);
        else ind += 1;
      });
      return Math.max(1, ind + lotes.size);
    })();
    let completados = 0;
    let pasoIdx = 0;
    const maxVueltas = Math.max(50, inicial.length * 2 + 5);
    for (let vuelta = 0; vuelta < maxVueltas; vuelta++) {
      if (cancelacionSolicitada) break;
      let cola = [];
      try { cola = await leerCola(); } catch { break; }
      if (!cola.length) break;
      const actual = cola[0];
      const modulo = actual.modulo;
      const esLote = modulo === 'aceite' || modulo === 'mediciones' || modulo === 'dynamox';
      const idsPaso = new Set((esLote ? cola.filter((x) => x.modulo === modulo) : [actual]).map((x) => x.id));
      archivos.forEach((a) => {
        if (idsPaso.has(a.id)) {
          a.estadoTipo = 'cargando';
          a.estadoTexto = 'Iniciando…';
          a.progresoPct = 5;
        }
      });
      render();
      pasoIdx += 1;
      const res = await importarModuloEnMarco(marco, modulo, vuelta, {
        indice: pasoIdx,
        pasos: totalPasos,
        base: completados,
        peso: idsPaso.size,
        total: totalArchivos,
        idsPaso
      });
      completados += idsPaso.size;
      // Limpiar de la cola TODOS los archivos del paso (no solo actual.id) para evitar bucles
      const resto = await leerCola().catch(() => []);
      for (const it of resto) {
        if (idsPaso.has(it.id)) await quitarDeCola(it.id).catch(() => {});
      }
      const r = (res && res.resumen) || {};
      totales.archivos += idsPaso.size;
      totales.leidos += Number(r.leidos || 0);
      totales.nuevos += Number(r.nuevos || 0);
      totales.actualizados += Number(r.actualizados || 0);
      totales.yaEstaban += Number(r.yaEstaban || 0);
      if (res && res.estado === 'error') totales.errores += 1;

      archivos.forEach((a) => {
        if (!idsPaso.has(a.id)) return;
        const eqs = Array.isArray(r.equipos) ? r.equipos.filter(Boolean) : [];
        if (eqs.length) a.equipos = eqs;
        const eqSuffix = eqs.length ? ` · ${eqs.length === 1 ? eqs[0] : `${eqs.length} eq.`}` : '';
        if (res.estado === 'error') {
          a.estadoTipo = 'error';
          a.estadoTexto = res.texto || 'Error al importar';
          a.progresoPct = 100;
        } else if (res.estado === 'cancelado') {
          a.estadoTipo = 'pendiente';
          a.estadoTexto = 'Cancelado';
          a.progresoPct = 0;
        } else if (r.sinCambios) {
          a.estadoTipo = 'listo';
          a.progresoPct = 100;
          a.estadoTexto = (r.yaEstaban ? `Al día (${fmtNum(r.yaEstaban)})` : 'Ya estaba al día') + eqSuffix;
        } else if (r.nuevos || r.actualizados || r.leidos) {
          a.estadoTipo = 'listo';
          a.progresoPct = 100;
          const parts = [];
          if (r.nuevos) parts.push(`+${fmtNum(r.nuevos)} nuevos`);
          if (r.actualizados) parts.push(`${fmtNum(r.actualizados)} act.`);
          if (!parts.length && r.yaEstaban) parts.push('Al día');
          a.estadoTexto = (parts.join(' · ') || 'Importado') + eqSuffix;
        } else {
          a.estadoTipo = 'listo';
          a.progresoPct = 100;
          a.estadoTexto = (r.texto ? 'Listo' : 'Importado') + eqSuffix;
        }
      });
      render();
      if (cancelacionSolicitada) break;
    }
    if (cancelacionSolicitada) {
      await vaciarCola().catch(() => {});
      archivos.forEach((a) => {
        if (a.estadoTipo === 'cargando' || a.estadoTipo === 'leyendo') {
          a.estadoTipo = 'pendiente';
          a.estadoTexto = 'Cancelado';
          a.progresoPct = 0;
        }
      });
    }
  } finally {
    cancelarImportacionActual = null;
    if (btnCancelar) {
      btnCancelar.classList.add('hidden');
      btnCancelar.disabled = true;
    }
    marco.wrap.remove();
    document.getElementById('impVolverBtn')?.remove();
    if (cancelacionSolicitada) {
      mostrarProgreso('Importación cancelada', 'No se siguieron procesando archivos.', 0);
      setTimeout(ocultarProgreso, 1400);
      render();
      if (btn) btn.disabled = !archivos.some((a) => a.modulo && a.estadoTipo !== 'listo');
      resumenLote('Importación cancelada. Puedes reintentar cuando quieras.', 'neutral');
      estado('Importación cancelada.');
      window.MonconUI?.toast?.('Importación cancelada.', { type: 'info' });
    } else {
      mostrarProgreso('Importación terminada', `Se procesaron ${fmtNum(totales.archivos)} archivos.`, 1);
      setTimeout(ocultarProgreso, 1400);
      render();
      if (btn) btn.disabled = !archivos.some((a) => a.modulo && a.estadoTipo !== 'listo');
      const modulosOkMap = new Map();
      archivos.filter((a) => a.estadoTipo === 'listo' && a.modulo).forEach((a) => {
        const mhUlt = Array.isArray(a.equipos) && a.equipos.length ? a.equipos[a.equipos.length - 1] : '';
        if (!modulosOkMap.has(a.modulo) || mhUlt) modulosOkMap.set(a.modulo, mhUlt);
      });
      const linksHtml = modulosOkMap.size
        ? ` <span class="inline-flex flex-wrap gap-1.5 ml-2">${Array.from(modulosOkMap.entries()).map(([m, mh]) => `<a href="./${MODULOS_IMPORTACION[m].pagina}${mh ? `?mh=${encodeURIComponent(mh)}` : ''}" class="underline font-semibold hover:opacity-80">Abrir ${esc(MODULOS_IMPORTACION[m].etiqueta)}</a>`).join(' · ')}</span>`
        : '';
      const textoFin = totales.leidos || totales.nuevos || totales.actualizados
        ? `Carga completa: se agregaron <strong>${fmtNum(totales.nuevos)}</strong> registros nuevos, <strong>${fmtNum(totales.actualizados)}</strong> actualizados y <strong>${fmtNum(totales.yaEstaban)}</strong> ya estaban (de ${fmtNum(totales.leidos)} leídos).${linksHtml}`
        : `Importación terminada (${fmtNum(totales.archivos)} archivo${totales.archivos === 1 ? '' : 's'}).${linksHtml}`;
      resumenLote(textoFin, totales.errores ? 'neutral' : 'ok');
      estado(totales.errores ? 'Importación terminada con observaciones.' : 'Importación terminada.');
      window.MonconUI?.toast?.(
        totales.errores ? `Terminó con ${totales.errores} error(es). Revisa el estado en la tabla.` : 'Importación terminada.',
        { type: totales.errores ? 'warning' : 'success' }
      );
      cargarUltimasImportaciones().catch(() => {});
    }
  }
}

// Al volver desde un módulo: mostrar lo que queda en la cola y seguir.
async function mostrarPendientes() {
  let cola = [];
  try { cola = await leerCola(); } catch { return; }
  if (!cola.length) return;
  const sig = cola[0];
  const box = document.createElement('div');
  box.className = 'rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs';
  box.setAttribute('role', 'status');
  const txt = document.createElement('p');
  txt.className = 'text-sm text-gray-900 dark:text-gray-50';
  txt.textContent = `Quedan ${cola.length} archivo${cola.length === 1 ? '' : 's'}. Sigue «${sig.nombre}» en ${MODULOS_IMPORTACION[sig.modulo].etiqueta}.`;
  const acc = document.createElement('div');
  acc.className = 'flex gap-2';
  const seguir = document.createElement('a');
  seguir.href = `./${MODULOS_IMPORTACION[sig.modulo].pagina}`;
  seguir.className = 'px-4 py-2 rounded-full text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white';
  seguir.textContent = 'Seguir';
  const cancelar = document.createElement('button');
  cancelar.type = 'button';
  cancelar.className = 'px-3 py-2 rounded-full text-xs font-semibold border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800';
  cancelar.textContent = 'Cancelar el resto';
  cancelar.addEventListener('click', async () => { await vaciarCola(); box.remove(); });
  const saltar = document.createElement('button');
  saltar.type = 'button';
  saltar.className = 'px-3 py-2 rounded-full text-xs font-semibold border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800';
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
    const seleccionados = Array.from(e.target.files || []);
    e.target.value = '';
    if (seleccionados.length) agregarArchivos(seleccionados);
  });
  // Evitar que soltar un archivo por error fuera del recuadro lo abra en el navegador.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  if (drop) {
    const titDrop = $('impDropTitulo');
    const titOriginal = titDrop ? titDrop.textContent : '';
    let dragDepth = 0;
    const marcarDrop = (activo) => {
      drop.classList.toggle('border-blue-500', activo);
      drop.classList.toggle('bg-blue-50/70', activo);
      drop.classList.toggle('dark:bg-blue-950/30', activo);
      if (titDrop) titDrop.textContent = activo ? '¡Suelta tus archivos aquí!' : titOriginal;
    };
    drop.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth += 1;
      marcarDrop(true);
    });
    drop.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    drop.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) marcarDrop(false);
    });
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      marcarDrop(false);
      const soltados = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (soltados.length) agregarArchivos(soltados);
    });
  }
  const modBtns = document.querySelectorAll('#impModuloRapido [data-mod-rapido]');
  modBtns.forEach((b) => {
    b.addEventListener('click', () => {
      moduloPreseleccionado = b.getAttribute('data-mod-rapido') || '';
      modBtns.forEach((other) => {
        const activo = (other.getAttribute('data-mod-rapido') || '') === moduloPreseleccionado;
        other.setAttribute('aria-pressed', activo ? 'true' : 'false');
        other.className = 'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ' + (
          activo
            ? 'border-blue-600 bg-blue-600 text-white'
            : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'
        );
      });
    });
  });
  $('impLimpiar')?.addEventListener('click', () => { archivos = []; estado(''); resumenLote(''); ocultarProgreso(); render(); });
  $('impLimpiarListos')?.addEventListener('click', () => {
    archivos = archivos.filter((a) => a.estadoTipo !== 'listo');
    if (!archivos.length) { estado(''); resumenLote(''); }
    render();
  });
  $('impIniciar')?.addEventListener('click', () => { iniciar().catch((err) => estado('No se pudo preparar la importación: ' + err.message)); });
  $('impCancelar')?.addEventListener('click', () => {
    cancelacionSolicitada = true;
    const btnC = $('impCancelar');
    if (btnC) btnC.disabled = true;
    if (typeof cancelarImportacionActual === 'function') cancelarImportacionActual();
  });
  document.querySelectorAll('[data-deshacer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-deshacer');
      ejecutarDeshacerConConfirmacion(m, MODULOS_IMPORTACION[m].etiqueta, () => cargarUltimasImportaciones().catch(() => {}));
    });
  });
  mostrarPendientes();
  if (window.MonconAuth && window.MonconAuth.user) cargarUltimasImportaciones().catch(() => {});
  else document.addEventListener('moncon-auth-ready', () => cargarUltimasImportaciones().catch(() => {}), { once: true });
}

async function cargarUltimasImportaciones() {
  const nodoImp = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.importaciones) || 'importaciones';
  const slots = document.querySelectorAll('[data-deshacer-info]');
  await Promise.all(Array.from(slots).map(async (el) => {
    const mod = el.getAttribute('data-deshacer-info');
    if (!mod) return;
    try {
      const q = query(ref(db, nodoImp), orderByChild('modulo'), equalTo(mod), limitToLast(5));
      const snap = await get(q);
      if (!snap.exists()) { el.textContent = 'Sin cargas recientes'; return; }
      const ult = Object.values(snap.val() || {})
        .filter((x) => x && !x.deshecha)
        .sort((a, b) => Number(b.cuando || 0) - Number(a.cuando || 0))[0];
      if (!ult) { el.textContent = 'Sin cargas activas'; return; }
      const fecha = ult.cuando ? new Date(ult.cuando).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      const nom = ult.fileName || ult.archivoNombre || 'archivo';
      el.textContent = `Última: ${nom}${fecha ? ` (${fecha})` : ''}`;
    } catch {
      el.textContent = '';
    }
  }));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enlazar, { once: true });
else enlazar();
