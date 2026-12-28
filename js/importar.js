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

import { ensureXLSX } from './vendor-loader.js?v=2026-12-26a';
import { detectarTipoExcel, MODULOS_IMPORTACION } from './importar-detector.js?v=2026-12-26bx';
import { leerCola, agregarACola, vaciarCola, quitarDeCola } from './importar-cola.js?v=2026-12-28b';
import { ejecutarDeshacerConConfirmacion } from './import-ui.js?v=2026-12-27tw4';
import { iniciarProgreso } from './progreso-carga.js?v=2026-12-28c';
import { esCsvDynamox, agregarCsvTendencias } from './importar-tendencias.js?v=2026-12-27tw4';
import { db, ref, query, orderByChild, equalTo, limitToLast, get } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-28c';

const $ = (id) => document.getElementById(id);
const fmtNum = (n) => Number(n || 0).toLocaleString('es-CL');
const fmtTamano = (bytes) => {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
};
const cederPintado = () => new Promise((r) => setTimeout(r, 0));
let archivos = []; // { id, file, modulo, confianza, motivo, filas, etiquetaTamano, estadoTexto, estadoTipo, progresoPct }

const ORDEN_MODULOS = ['ciclos', 'sap', 'hallazgos', 'aceite', 'mediciones', 'dynamox'];
const ETIQUETA_CONFIANZA = { alta: 'Alta', media: 'Media', baja: 'Revisar' };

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
    ? 'mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900'
    : 'mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700';
  box.className = estilos;
  box.innerHTML = html;
}

async function leerInfoArchivo(file) {
  const XLSX = await ensureXLSX();
  const buf = await file.arrayBuffer();
  const isCsv = /\.csv$/i.test(file.name);
  let filas = 0;
  if (isCsv) {
    const u8 = new Uint8Array(buf);
    for (let i = 0; i < u8.length; i++) {
      if (u8[i] === 10) filas += 1;
    }
    filas = Math.max(0, filas - 1);
  }
  const wb = XLSX.read(buf, {
    type: 'array',
    sheetRows: 40,
    cellDates: false,
    cellStyles: false,
    cellFormula: false,
    cellHTML: false,
    cellNF: false
  });
  const sheets = {};
  let filasMuestra = 0;
  wb.SheetNames.forEach((n) => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
    sheets[n] = rows;
    if (!isCsv && rows.length > 1) filasMuestra += rows.length - 1;
  });
  const filasExactas = isCsv ? filas : (filasMuestra < 39 * Math.max(1, wb.SheetNames.length) ? filasMuestra : 0);
  return { sheetNames: wb.SheetNames, sheets, filas: filasExactas };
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
    txtEl.className = 'text-[11px] font-semibold leading-tight ' + (
      item.estadoTipo === 'listo' ? 'text-emerald-700'
        : item.estadoTipo === 'error' ? 'text-rose-700'
          : (item.estadoTipo === 'cargando' || item.estadoTipo === 'leyendo') ? 'text-blue-700'
            : 'text-slate-600'
    );
  }
  if (barEl && progresoPct !== undefined) {
    barEl.style.transition = 'width .45s ease-out';
    barEl.style.width = `${item.progresoPct}%`;
    barEl.className = 'h-full rounded-full transition-all duration-200 ' + (
      item.estadoTipo === 'listo' ? 'bg-emerald-600'
        : item.estadoTipo === 'error' ? 'bg-rose-600'
          : 'bg-blue-600'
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
    if (!nuevos.length) return;
  }
  if (!nuevos.length) {
    estado('Solo se aceptan archivos Excel (.xlsx, .xls) o CSV.');
    return;
  }
  const pendientes = nuevos.filter((file) => !archivos.some((a) => a.file.name === file.name && a.file.size === file.size));
  if (!pendientes.length) {
    estado('Esos archivos ya están en la lista.');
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
    try {
      const info = await leerInfoArchivo(file);
      filas = info.filas || 0;
      actualizarFilaProgreso(item.id, { estadoTexto: 'Detectando módulo…', estadoTipo: 'leyendo', progresoPct: 75 });
      det = detectarTipoExcel(info);
    } catch (err) {
      console.warn('[importar] lectura', file.name, err);
    }
    item.modulo = det.modulo;
    item.confianza = det.confianza;
    item.motivo = det.motivo;
    item.filas = filas;
    item.etiquetaTamano = filas > 0 ? `${fmtNum(filas)} filas` : fmtTamano(file.size);
    item.estadoTexto = det.modulo ? 'Listo para importar' : 'Elegir módulo';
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
  estado(sinTipo
    ? `${archivos.length} archivo${archivos.length === 1 ? '' : 's'}${sufijoFilas}. ${sinTipo} sin módulo reconocido: elígelo en la lista o quítalo.`
    : `${archivos.length} archivo${archivos.length === 1 ? '' : 's'} listos${sufijoFilas}.`);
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
    tr.className = 'border-t border-slate-200 align-top';
    tr.setAttribute('data-archivo-id', a.id);

    const tdNombre = document.createElement('td');
    tdNombre.className = 'py-2.5 pr-3 font-semibold text-slate-900 break-all';
    tdNombre.textContent = a.file.name;

    const tdMod = document.createElement('td');
    tdMod.className = 'py-2 pr-3';
    const sel = document.createElement('select');
    sel.className = 'border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white text-slate-900';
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
      render();
    });
    tdMod.appendChild(sel);

    const tdFilas = document.createElement('td');
    tdFilas.className = 'py-2.5 pr-3 mono text-slate-700 whitespace-nowrap';
    tdFilas.textContent = a.etiquetaTamano || (a.filas > 0 ? fmtNum(a.filas) : fmtTamano(a.file && a.file.size));

    const tdConf = document.createElement('td');
    tdConf.className = 'py-2.5 pr-3 text-slate-700';
    tdConf.textContent = a.modulo ? ETIQUETA_CONFIANZA[a.confianza] : '—';

    const tdMot = document.createElement('td');
    tdMot.className = 'py-2.5 pr-3 text-slate-500';
    tdMot.textContent = a.motivo || '—';

    const tdEst = document.createElement('td');
    tdEst.className = 'py-2 pr-3 min-w-[165px]';
    const pct = Math.max(0, Math.min(100, Math.round(Number(a.progresoPct ?? 0))));
    const clsTxt = a.estadoTipo === 'listo'
      ? 'text-emerald-700'
      : (a.estadoTipo === 'error' ? 'text-rose-700' : ((a.estadoTipo === 'cargando' || a.estadoTipo === 'leyendo') ? 'text-blue-700' : 'text-slate-600'));
    const clsBar = a.estadoTipo === 'listo'
      ? 'bg-emerald-600'
      : (a.estadoTipo === 'error' ? 'bg-rose-600' : 'bg-blue-600');
    const wrapEst = document.createElement('div');
    wrapEst.className = 'space-y-1';
    const topEst = document.createElement('div');
    topEst.className = 'flex items-center justify-between gap-2';
    const spanTxt = document.createElement('span');
    spanTxt.setAttribute('data-row-estado', '1');
    spanTxt.className = `text-[11px] font-semibold leading-tight ${clsTxt}`;
    spanTxt.textContent = a.estadoTexto || 'Pendiente';
    const spanPct = document.createElement('span');
    spanPct.setAttribute('data-row-pct', '1');
    spanPct.className = 'mono text-[10px] text-slate-500 shrink-0';
    spanPct.textContent = `${pct}%`;
    topEst.append(spanTxt, spanPct);
    const track = document.createElement('div');
    track.className = 'w-full h-1.5 rounded-full bg-slate-200 overflow-hidden';
    const fill = document.createElement('div');
    fill.setAttribute('data-row-bar', '1');
    fill.className = `h-full rounded-full transition-all duration-200 ${clsBar}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    wrapEst.append(topEst, track);
    tdEst.appendChild(wrapEst);

    const tdAcc = document.createElement('td');
    tdAcc.className = 'py-2 text-right';
    const quitar = document.createElement('button');
    quitar.type = 'button';
    quitar.className = 'px-2.5 py-1 rounded-full border border-slate-300 text-slate-700';
    quitar.textContent = 'Quitar';
    quitar.disabled = a.estadoTipo === 'cargando' || a.estadoTipo === 'leyendo';
    quitar.setAttribute('aria-label', `Quitar ${a.file.name}`);
    quitar.addEventListener('click', () => {
      archivos = archivos.filter((x) => x.id !== a.id);
      if (!archivos.length) resumenLote('');
      render();
    });
    tdAcc.appendChild(quitar);

    tr.append(tdNombre, tdMod, tdFilas, tdConf, tdMot, tdEst, tdAcc);
    body.appendChild(tr);
  });
  const btn = $('impIniciar');
  if (btn) btn.disabled = !archivos.some((a) => a.modulo && a.estadoTipo !== 'listo' && a.estadoTipo !== 'leyendo');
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
    let prog = iniciarProgreso(`Importando en ${etiqueta}`);
    prog.paso(`Abriendo ${etiqueta}…`);
    let terminado = false;
    let vigilante = null;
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
        `Importando (${ctxProgreso.indice} de ${ctxProgreso.pasos}) · ${etiqueta}`,
        texto,
        globalFrac
      );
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
      clearInterval(relojAvance);
      clearTimeout(vigilante);
      window.removeEventListener('message', alMensaje);
      setTimeout(() => resolve(resultado), demora);
    };
    const mostrarPagina = () => {
      try { f.contentWindow.postMessage({ fuente: 'moncon-importar', tipo: 'mostrar-pagina' }, location.origin); } catch { /* nada */ }
      wrap.style.opacity = '1';
      wrap.style.pointerEvents = 'auto';
      prog.cerrar();
      botonVolver(() => acabar(0));
    };
    function alMensaje(ev) {
      if (ev.origin !== location.origin || ev.source !== f.contentWindow) return;
      const d = ev.data || {};
      if (d.fuente !== 'moncon-embebido') return;
      if (d.tipo === 'listo') {
        // Mantener el marco oculto mientras el módulo lee en segundo plano para no tapar Importar.
        vigilante = setTimeout(mostrarPagina, 45000);
      } else if (d.tipo === 'modal') {
        wrap.style.opacity = d.abierto ? '1' : '0';
        wrap.style.pointerEvents = d.abierto ? 'auto' : 'none';
      } else if (d.tipo === 'sin-archivos') {
        prog.cerrar();
        resultado = { estado: 'omitido', resumen: {} };
        acabar(0);
      } else if (d.tipo === 'entregado') {
        clearTimeout(vigilante);
        reportarBarra(`Leyendo en ${etiqueta}…`, 0.25);
        if (d.conProgreso === false) mostrarPagina(); // respaldo: se ve el módulo con un botón para volver
      } else if (d.tipo === 'progreso') {
        if (d.accion === 'inicio') {
          prog.cerrar();
          prog = iniciarProgreso(d.titulo || `Importando en ${etiqueta}`);
          reportarBarra(`Leyendo archivos en ${etiqueta}…`, 0.25);
        } else if (d.accion === 'paso') {
          prog.paso(d.texto, d.fraccion);
          reportarBarra(d.texto, typeof d.fraccion === 'number' ? d.fraccion : 0.3, true);
        } else if (d.accion === 'terminar') {
          prog.terminar(d.resumen || {});
          resultado = { estado: 'listo', resumen: d.resumen || {} };
          reportarBarra('Completado', 1);
          acabar(1200);
        } else if (d.accion === 'cancelado') {
          prog.cancelado(d.texto);
          resultado = { estado: 'cancelado', texto: d.texto || 'Cancelado' };
          acabar(700);
        } else if (d.accion === 'error') {
          prog.error(d.texto || 'No se pudo importar.');
          resultado = { estado: 'error', texto: d.texto || 'Error' };
          acabar(1200);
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
  if (btn) btn.disabled = true;
  const marco = crearMarco();
  const totales = { archivos: 0, leidos: 0, nuevos: 0, actualizados: 0, yaEstaban: 0, errores: 0 };
  try {
    const inicial = await leerCola().catch(() => []);
    const totalArchivos = Math.max(1, inicial.length);
    let completados = 0;
    let pasoIdx = 0;
    const maxVueltas = Math.max(50, inicial.length * 2 + 5);
    for (let vuelta = 0; vuelta < maxVueltas; vuelta++) {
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
        pasos: totalArchivos,
        base: completados,
        peso: idsPaso.size,
        total: totalArchivos,
        idsPaso
      });
      completados += idsPaso.size;
      const resto = await leerCola().catch(() => []);
      if (resto.some((x) => x.id === actual.id)) {
        await quitarDeCola(actual.id).catch(() => {});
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
        if (res.estado === 'error') {
          a.estadoTipo = 'error';
          a.estadoTexto = res.texto || 'Error al importar';
          a.progresoPct = 100;
        } else if (res.estado === 'cancelado') {
          a.estadoTipo = 'pendiente';
          a.estadoTexto = 'Cancelado';
          a.progresoPct = 0;
        } else if (r.nuevos || r.actualizados || r.leidos) {
          a.estadoTipo = 'listo';
          a.progresoPct = 100;
          const parts = [];
          if (r.nuevos) parts.push(`+${fmtNum(r.nuevos)} nuevos`);
          if (r.actualizados) parts.push(`${fmtNum(r.actualizados)} act.`);
          if (!parts.length && r.yaEstaban) parts.push('Ya estaban');
          a.estadoTexto = parts.join(' · ') || 'Importado';
        } else {
          a.estadoTipo = 'listo';
          a.progresoPct = 100;
          a.estadoTexto = r.texto ? 'Listo' : 'Importado';
        }
      });
      render();
    }
  } finally {
    marco.wrap.remove();
    document.getElementById('impVolverBtn')?.remove();
    mostrarProgreso('Importación terminada', `Se procesaron ${fmtNum(totales.archivos)} archivos.`, 1);
    setTimeout(ocultarProgreso, 1400);
    render();
    if (btn) btn.disabled = !archivos.some((a) => a.modulo && a.estadoTipo !== 'listo');
    const textoFin = totales.leidos || totales.nuevos || totales.actualizados
      ? `Carga completa: se agregaron <strong>${fmtNum(totales.nuevos)}</strong> registros nuevos, <strong>${fmtNum(totales.actualizados)}</strong> actualizados y <strong>${fmtNum(totales.yaEstaban)}</strong> ya estaban (de ${fmtNum(totales.leidos)} leídos).`
      : `Importación terminada (${fmtNum(totales.archivos)} archivo${totales.archivos === 1 ? '' : 's'}).`;
    resumenLote(textoFin, totales.errores ? 'neutral' : 'ok');
    estado('Importación terminada.');
    cargarUltimasImportaciones().catch(() => {});
  }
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
    const seleccionados = Array.from(e.target.files || []);
    e.target.value = '';
    if (seleccionados.length) agregarArchivos(seleccionados);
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
    drop.addEventListener('drop', (e) => {
      const soltados = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (soltados.length) agregarArchivos(soltados);
    });
  }
  $('impLimpiar')?.addEventListener('click', () => { archivos = []; estado(''); resumenLote(''); ocultarProgreso(); render(); });
  $('impIniciar')?.addEventListener('click', () => { iniciar().catch((err) => estado('No se pudo preparar la importación: ' + err.message)); });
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
  const nodoImp = (CONFIG_PLANTA.colecciones && CONFIG_PLANTA.colecciones.importaciones) || 'importaciones';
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
