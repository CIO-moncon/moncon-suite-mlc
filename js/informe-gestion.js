// ============================================================================
// informe-gestion.js — Botón "Informe de gestión" en Ciclos (solo lectura)
// ----------------------------------------------------------------------------
// Arma el informe mensual (26 al 25) desde ciclos_registros_v2: cumplimiento,
// emergentes, actividades no realizadas con motivo, PDF, Excel y texto del
// correo para copiar. Lee solo el mes elegido (índice fechaIso); no escribe.
// ============================================================================
import { db, ref, get, query, orderByChild, startAt, endAt } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { fechaHoraCL, nombreArchivoPdf } from './formato-cl.js?v=2026-12-28c';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2026-12-30v9';
import { ensureXLSX } from './vendor-loader.js?v=2026-12-30v1';
import { periodoGestion, periodoCerrado, resumirGestion, textoCorreo } from './informe-gestion-core.js?v=2026-12-26a';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODO = COL.ciclosRegistrosV2 || 'ciclos_registros_v2';
// esc centralizado en ./utils.js => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoyIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const sumarDias = (iso, d) => { const t = new Date(`${iso}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };

let actual = null; // { periodo, resumen }

function opcionesPeriodo() {
  const cerrado = periodoCerrado(hoyIso());
  const [a, m] = cerrado.hasta.split('-').map(Number);
  const out = [];
  for (let i = -1; i < 12; i++) {
    let mm = m - i; let aa = a;
    while (mm < 1) { mm += 12; aa -= 1; }
    while (mm > 12) { mm -= 12; aa += 1; }
    const p = periodoGestion(aa, mm);
    out.push({ valor: `${aa}-${mm}`, texto: i === -1 ? `${p.etiqueta} (en curso)` : p.etiqueta, defecto: i === 0 });
  }
  return out;
}

function montarDialogo() {
  if (document.getElementById('informeGestionDlg')) return;
  const dlg = document.createElement('dialog');
  dlg.id = 'informeGestionDlg';
  dlg.className = 'tr-dialogo-tremor tr-legado';
  dlg.setAttribute('aria-labelledby', 'informeGestionTitulo');
  dlg.innerHTML = `
    <div class="p-5 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50">
      <div class="flex items-center justify-between gap-3 mb-3">
        <h2 id="informeGestionTitulo" class="text-base font-semibold">Informe de gestión mensual</h2>
        <button type="button" data-ig-cerrar class="text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50 text-sm px-2" aria-label="Cerrar">✕</button>
      </div>
      <label for="informeGestionPeriodo" class="text-xs font-medium text-gray-700 dark:text-gray-300">Período</label>
      <select id="informeGestionPeriodo" class="w-full mt-1 mb-3 px-3 py-2 rounded-md border border-gray-300 dark:border-gray-800 text-sm bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50">
        ${opcionesPeriodo().map((o) => `<option value="${o.valor}"${o.defecto ? ' selected' : ''}>${esc(o.texto)}</option>`).join('')}
      </select>
      <div id="informeGestionCuerpo" class="text-sm" role="status"></div>
      <div class="flex flex-wrap gap-2 mt-4">
        <button type="button" data-ig-pdf class="px-3 py-2 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50" disabled>Descargar PDF</button>
        <button type="button" data-ig-xlsx class="px-3 py-2 rounded-md text-xs font-semibold border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50 hover:bg-gray-50 dark:hover:bg-gray-900/60 disabled:opacity-50" disabled>Descargar Excel</button>
        <button type="button" data-ig-correo class="px-3 py-2 rounded-md text-xs font-semibold border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50 hover:bg-gray-50 dark:hover:bg-gray-900/60 disabled:opacity-50" disabled>Copiar texto del correo</button>
      </div>
    </div>`;
  document.body.appendChild(dlg);
  dlg.querySelector('[data-ig-cerrar]').addEventListener('click', () => dlg.close());
  dlg.querySelector('#informeGestionPeriodo').addEventListener('change', cargar);
  dlg.querySelector('[data-ig-pdf]').addEventListener('click', descargarPdf);
  dlg.querySelector('[data-ig-xlsx]').addEventListener('click', descargarExcel);
  dlg.querySelector('[data-ig-correo]').addEventListener('click', copiarCorreo);
}

function habilitar(si) {
  document.querySelectorAll('#informeGestionDlg [data-ig-pdf],#informeGestionDlg [data-ig-xlsx],#informeGestionDlg [data-ig-correo]').forEach((b) => { b.disabled = !si; });
}

async function cargar() {
  const sel = document.getElementById('informeGestionPeriodo');
  const cuerpo = document.getElementById('informeGestionCuerpo');
  const [a, m] = sel.value.split('-').map(Number);
  const periodo = periodoGestion(a, m);
  habilitar(false);
  cuerpo.innerHTML = '<p class="text-slate-500 text-xs py-4">Leyendo el mes en Ciclos…</p>';
  try {
    // Margen de 15 días: fechaIso puede ser la de ejecución; el filtro fino va por fecha programada.
    const q = query(ref(db, NODO), orderByChild('fechaIso'), startAt(sumarDias(periodo.desde, -15)), endAt(sumarDias(periodo.hasta, 15)));
    const snap = await get(q);
    const resumen = resumirGestion(snap.val() || {}, periodo);
    actual = { periodo, resumen };
    pintar();
    habilitar(resumen.programadas + resumen.totalRealizado > 0);
  } catch (err) {
    cuerpo.innerHTML = `<p class="text-rose-700 text-xs py-4">No se pudo leer Ciclos: ${esc(err.message)}</p>`;
  }
}

function pintar() {
  const { periodo, resumen: s } = actual;
  const cuerpo = document.getElementById('informeGestionCuerpo');
  if (!s.programadas && !s.totalRealizado) {
    cuerpo.innerHTML = `<p class="text-slate-500 text-xs py-4">No hay registros de Ciclos entre el ${esc(periodo.desde)} y el ${esc(periodo.hasta)}.</p>`;
    return;
  }
  const kpi = (t, v) => `<div class="rounded-lg border border-slate-200 px-3 py-2"><div class="text-[11px] text-slate-500">${t}</div><div class="text-lg font-extrabold">${v}</div></div>`;
  cuerpo.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
      ${kpi('Cumplimiento', pct(s.cumplimiento))}
      ${kpi('Programadas', `${s.realizadas} de ${s.programadas}`)}
      ${kpi('Emergentes', s.emergentes)}
      ${kpi('Total realizado', s.totalRealizado)}
    </div>
    <h3 class="text-xs font-bold text-slate-700 mb-1">Actividades no realizadas (${s.noRealizadas.length})</h3>
    ${s.noRealizadas.length ? `<div style="max-height:240px;overflow:auto" class="border border-slate-200 rounded-lg">
      <table class="w-full text-[11px]"><thead class="bg-slate-50 text-slate-600"><tr><th class="text-left px-2 py-1">Área</th><th class="text-left px-2 py-1">Equipo</th><th class="text-left px-2 py-1">Actividad</th><th class="text-left px-2 py-1">Motivo</th></tr></thead>
      <tbody>${s.noRealizadas.map((r) => `<tr class="border-t border-slate-100"><td class="px-2 py-1">${esc(r.area)}</td><td class="px-2 py-1 font-mono">${esc(r.equipo)}</td><td class="px-2 py-1">${esc(r.actividad)}</td><td class="px-2 py-1">${esc(r.motivo)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="text-xs text-slate-500">Todas las programadas se realizaron.</p>'}`;
}

async function descargarPdf() {
  if (!actual) return;
  const { periodo, resumen: s } = actual;
  const ident = CONFIG_PLANTA.identidad || {};
  await generateCorporatePdf({
    title: `Informe de gestión · ${periodo.mesNombre}`,
    subtitle: subtituloPdf('Laboratorio predictivo', periodo.etiqueta),
    reference: `IG-${periodo.hasta.replace(/-/g, '')}`,
    status: { text: pct(s.cumplimiento), tone: s.cumplimiento == null ? 'info' : (s.cumplimiento >= 0.9 ? 'normal' : 'warning') },
    meta: [
      { label: 'Período', value: periodo.etiqueta },
      { label: 'Fuente', value: 'Ciclos (programa predictivo)' },
      { label: 'Emitido', value: fechaHoraCL(new Date()) }
    ],
    kpis: [
      { label: 'Cumplimiento', value: pct(s.cumplimiento), sub: `${s.realizadas} de ${s.programadas} programadas`, tone: 'navy' },
      { label: 'Pendientes', value: String(s.pendientes), tone: s.pendientes ? 'warning' : 'normal' },
      { label: 'Emergentes', value: String(s.emergentes), tone: 'info' },
      { label: 'Total realizado', value: String(s.totalRealizado), tone: 'normal' }
    ],
    sections: [
      s.noRealizadas.length
        ? { heading: 'Actividades no realizadas', table: { headers: ['Área', 'Equipo', 'OM', 'Actividad', 'Motivo'], rows: s.noRealizadas.map((r) => [r.area, r.equipo, r.om, r.actividad, r.motivo]) } }
        : { heading: 'Actividades no realizadas', paragraphs: ['Todas las actividades programadas del período se realizaron.'], tone: 'normal' },
      { heading: 'Cumplimiento por área', table: { headers: ['Área', 'Programadas', 'Realizadas', '% Cumpl.'], rows: s.porArea.map((g) => [g.area, String(g.programadas), String(g.realizadas), pct(g.cumplimiento)]) } }
    ],
    fileName: nombreArchivoPdf('Informe-Gestion', periodo.etiqueta)
  });
}

async function descargarExcel() {
  if (!actual) return;
  await ensureXLSX();
  const { periodo, resumen: s } = actual;
  const X = window.XLSX;
  const wb = X.utils.book_new();
  const resumen = [
    ['Programa', 'Programadas:', s.programadas],
    ['', 'Realizadas:', s.realizadas],
    ['', 'Pendientes:', s.pendientes],
    ['', 'CUMPLIMIENTO:', s.cumplimiento == null ? '' : s.cumplimiento],
    [],
    ['', 'Emergentes:', s.emergentes],
    ['', 'Total realizado:', s.totalRealizado],
    [],
    ['', 'Fecha Progr.', 'Area', 'Equipo', 'OM', 'Actividad', 'Turno', 'Tipo', 'Realizado', 'Fecha Ejecución', 'Motivo'],
    ...s.registros.map((r) => ['', r.fp || r.fechaIso || '', r.a || '', r.e || r.equipo || '', r.om || '', r.ac || '', r.t || '', r.tp || 'Programada', r.r === 1 || r.r === true, r.fe || '', r.m || ''])
  ];
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(resumen), 'Planta');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([
    ['Área', 'Equipo', 'OM', 'Actividad', 'Fecha Progr.', 'Motivo'],
    ...s.noRealizadas.map((r) => [r.area, r.equipo, r.om, r.actividad, r.fecha, r.motivo])
  ]), 'No realizadas');
  X.writeFile(wb, `Informe de gestion ${periodo.mesNombre}.xlsx`);
}

async function copiarCorreo() {
  if (!actual) return;
  const texto = textoCorreo(actual.resumen, actual.periodo);
  try {
    await navigator.clipboard.writeText(texto);
    window.MonconUI?.toast('Texto del correo copiado.', { type: 'success' });
  } catch (_) {
    window.prompt('Copia el texto del correo:', texto);
  }
}

export function abrirInformeGestion() {
  montarDialogo();
  const dlg = document.getElementById('informeGestionDlg');
  if (!dlg.open) dlg.showModal();
  cargar();
}
window.abrirInformeGestion = abrirInformeGestion;
