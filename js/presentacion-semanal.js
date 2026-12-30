// ============================================================================
// presentacion-semanal.js — Presentación semanal en PowerPoint (PptxGenJS, MIT)
// ----------------------------------------------------------------------------
// Botón "Presentación semanal" en Ciclos. Lee (solo lectura) Ciclos de las
// últimas 8 semanas PMS y los hallazgos ACTIVOS, y arma un .pptx con gráficos
// nativos de PowerPoint (editables): portada, indicadores, cumplimiento por
// área, tendencia, no realizadas y hallazgos activos. No escribe nada.
// ============================================================================
import { db, ref, get, query, orderByChild, startAt, endAt, equalTo } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';
import { loadVendor } from './vendor-loader.js?v=2026-12-30v1';
import { ultimasSemanasPms, hoySantiagoISO } from './semana-pms.js?v=2026-12-26a';
import { datosSemana, resumirHallazgos, trozos, periodoSemana } from './presentacion-semanal-core.js?v=2026-12-26a';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';
import { fechaHoraCL, nombreArchivoPdf } from './formato-cl.js?v=2026-12-28c';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODO_CICLOS = COL.ciclosRegistrosV2 || 'ciclos_registros_v2';
const NODO_HALLAZGOS = COL.hallazgos || 'moncon_hallazgos_v4';
const SEMANAS = 8;
const FUENTE = 'Arial'; // equivalente a la Helvetica del PDF
const COLOR = { tinta: '1D1D1F', texto: '334155', suave: '636366', linea: 'E2E8F0', fondo: 'F5F5F7', critico: 'C62828', alerta: 'B45309', normal: '047857', info: '0369A1' };
const SEV_COLOR = { CRITICA: COLOR.critico, ALTA: COLOR.alerta, MEDIA: COLOR.info, BAJA: COLOR.normal };
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const sumarDias = (iso, d) => { const t = new Date(`${iso}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
const corto = (s, n) => (String(s || '').length > n ? `${String(s).slice(0, n - 1)}…` : String(s || ''));

function montarDialogo() {
  if (document.getElementById('presSemanalDlg')) return;
  const semanas = ultimasSemanasPms(SEMANAS, hoySantiagoISO()).slice().reverse();
  const dlg = document.createElement('dialog');
  dlg.id = 'presSemanalDlg';
  dlg.className = 'tr-dialogo-tremor tr-dialogo-tremor--sm tr-legado';
  dlg.setAttribute('aria-labelledby', 'presSemanalTitulo');
  dlg.innerHTML = `
    <div class="p-5 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50">
      <div class="flex items-center justify-between gap-3 mb-3">
        <h2 id="presSemanalTitulo" class="text-base font-semibold">Presentación semanal (PowerPoint)</h2>
        <button type="button" data-ps-cerrar class="text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50 text-sm px-2" aria-label="Cerrar">✕</button>
      </div>
      <label for="presSemanalSemana" class="text-xs font-medium text-gray-700 dark:text-gray-300">Semana</label>
      <select id="presSemanalSemana" class="w-full mt-1 mb-3 px-3 py-2 rounded-md border border-gray-300 dark:border-gray-800 text-sm bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50">
        ${semanas.map((c, i) => `<option value="${esc(c)}"${i === 0 ? ' selected' : ''}>${esc(periodoSemana(c).etiqueta)}${i === 0 ? ' · en curso' : ''}</option>`).join('')}
      </select>
      <p class="text-[11px] text-gray-600 dark:text-gray-400 mb-3">Incluye indicadores de Ciclos, cumplimiento por área, tendencia de 8 semanas, no realizadas y hallazgos activos. Los gráficos quedan editables en PowerPoint.</p>
      <div id="presSemanalEstado" class="text-xs text-gray-700 dark:text-gray-300 min-h-[1.25rem]" role="status"></div>
      <div class="flex justify-end mt-3">
        <button type="button" data-ps-generar class="px-3 py-2 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white">Descargar presentación</button>
      </div>
    </div>`;
  document.body.appendChild(dlg);
  dlg.querySelector('[data-ps-cerrar]').addEventListener('click', () => dlg.close());
  dlg.querySelector('[data-ps-generar]').addEventListener('click', generar);
}

function estado(t) { const el = document.getElementById('presSemanalEstado'); if (el) el.textContent = t; }

async function leerDatos(codeSemana) {
  const todas = ultimasSemanasPms(SEMANAS + 12, hoySantiagoISO());
  const idx = todas.indexOf(codeSemana);
  const semanas = todas.slice(Math.max(0, idx - SEMANAS + 1), idx + 1);
  const desde = periodoSemana(semanas[0]).desde;
  const hasta = periodoSemana(semanas[semanas.length - 1]).hasta;
  const [snapC, snapH] = await Promise.all([
    get(query(ref(db, NODO_CICLOS), orderByChild('fechaIso'), startAt(sumarDias(desde, -15)), endAt(sumarDias(hasta, 15)))),
    get(query(ref(db, NODO_HALLAZGOS), orderByChild('estado'), equalTo('ACTIVO'))).catch(() => null)
  ]);
  return { ...datosSemana(snapC.val() || {}, semanas), hallazgos: resumirHallazgos(snapH ? snapH.val() || {} : {}) };
}

function titulo(slide, texto, sub) {
  slide.addShape('rect', { x: 0, y: 0, w: 13.33, h: 0.08, fill: { color: COLOR.tinta }, line: { color: COLOR.tinta } });
  slide.addText(texto, { x: 0.5, y: 0.3, w: 12.3, h: 0.6, fontSize: 24, bold: true, color: COLOR.tinta, fontFace: FUENTE });
  if (sub) slide.addText(sub, { x: 0.5, y: 0.85, w: 12.3, h: 0.35, fontSize: 12, color: COLOR.suave, fontFace: FUENTE });
}

function armarPptx(PptxGenJS, d) {
  const ident = CONFIG_PLANTA.identidad || {};
  // Misma identidad que el PDF (CONFIG_PLANTA) y la misma tipografía (Helvetica/Arial).
  const org = ident.organizacion || '';
  const planta = ident.planta || ident.faena || '';
  const pie = ['MONCON Suite', org, planta].filter(Boolean).join(' · ');
  const { periodo, resumen: s, tendencia, hallazgos: h } = d;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `Reporte semanal ${periodo.code}`;
  pptx.company = org;
  pptx.defineSlideMaster({
    title: 'MONCON',
    background: { color: 'FFFFFF' },
    objects: [{ text: { text: `${pie} · Documento de uso interno · confidencial`, options: { x: 0.5, y: 7.05, w: 11, h: 0.3, fontSize: 9, color: COLOR.suave, fontFace: FUENTE } } }],
    slideNumber: { x: 12.4, y: 7.05, w: 0.5, h: 0.3, fontSize: 9, color: COLOR.suave }
  });

  // 1. Portada
  const p = pptx.addSlide();
  p.background = { color: COLOR.tinta };
  p.addText('Reporte semanal de mantenimiento predictivo', { x: 0.7, y: 2.2, w: 12, h: 0.9, fontSize: 34, bold: true, color: 'FFFFFF', fontFace: FUENTE });
  p.addText(periodo.etiqueta, { x: 0.7, y: 3.15, w: 12, h: 0.5, fontSize: 18, color: 'D1D5DB' });
  p.addText([org, planta].filter(Boolean).join(' · '), { x: 0.7, y: 3.7, w: 12, h: 0.4, fontSize: 14, color: 'A1A1A6', fontFace: FUENTE });
  p.addText(`Emitido ${fechaHoraCL(new Date())}`, { x: 0.7, y: 6.5, w: 12, h: 0.3, fontSize: 10, color: 'A1A1A6', fontFace: FUENTE });
  // Logo CPF como en la portada del PDF.
  try { p.addImage({ path: new URL('../assets/logo-cpf.png', import.meta.url).href, x: 0.7, y: 0.6, w: 1.6, h: 0.75, sizing: { type: 'contain', w: 1.6, h: 0.75 } }); } catch (_) {}

  // 2. Indicadores
  const k = pptx.addSlide({ masterName: 'MONCON' });
  titulo(k, 'Indicadores de la semana', periodo.etiqueta);
  const tarjetas = [
    ['Cumplimiento', pct(s.cumplimiento), s.cumplimiento == null ? COLOR.info : (s.cumplimiento >= 0.9 ? COLOR.normal : COLOR.alerta)],
    ['Programadas', `${s.realizadas} de ${s.programadas}`, COLOR.tinta],
    ['Emergentes', String(s.emergentes), COLOR.info],
    ['Hallazgos activos', String(h.total), h.porSeveridad.CRITICA ? COLOR.critico : COLOR.tinta]
  ];
  tarjetas.forEach(([lbl, val, col], i) => {
    const x = 0.5 + i * 3.1;
    k.addShape('roundRect', { x, y: 1.5, w: 2.9, h: 1.5, fill: { color: COLOR.fondo }, line: { color: COLOR.linea }, rectRadius: 0.1 });
    k.addText(lbl, { x: x + 0.2, y: 1.6, w: 2.5, h: 0.4, fontSize: 12, color: COLOR.suave });
    k.addText(val, { x: x + 0.2, y: 2.0, w: 2.5, h: 0.8, fontSize: 30, bold: true, color: col });
  });
  if (s.programadas) {
    k.addChart(pptx.ChartType.doughnut, [{ name: 'Programadas', labels: ['Realizadas', 'Pendientes'], values: [s.realizadas, s.pendientes] }], {
      x: 0.5, y: 3.3, w: 5.8, h: 3.6, holeSize: 60, chartColors: [COLOR.normal, COLOR.alerta], showLegend: true, legendPos: 'b', showPercent: true, dataLabelColor: 'FFFFFF', showTitle: true, title: 'Programadas de la semana', titleFontSize: 12
    });
  }
  k.addChart(pptx.ChartType.bar, [{ name: 'Hallazgos', labels: ['Crítica', 'Alta', 'Media', 'Baja'], values: [h.porSeveridad.CRITICA, h.porSeveridad.ALTA, h.porSeveridad.MEDIA, h.porSeveridad.BAJA] }], {
    x: 6.8, y: 3.3, w: 6, h: 3.6, barDir: 'col', chartColors: [COLOR.critico, COLOR.alerta, COLOR.info, COLOR.normal], showValue: true, showTitle: true, title: 'Hallazgos activos por severidad', titleFontSize: 12, valAxisHidden: true, valGridLine: { style: 'none' }, catAxisLabelFontSize: 11
  });

  // 3. Cumplimiento por área
  if (s.porArea.length) {
    const a = pptx.addSlide({ masterName: 'MONCON' });
    titulo(a, 'Cumplimiento por área', 'Actividades programadas de la semana');
    a.addChart(pptx.ChartType.bar, [
      { name: 'Programadas', labels: s.porArea.map((g) => corto(g.area, 18)), values: s.porArea.map((g) => g.programadas) },
      { name: 'Realizadas', labels: s.porArea.map((g) => corto(g.area, 18)), values: s.porArea.map((g) => g.realizadas) }
    ], { x: 0.5, y: 1.4, w: 12.3, h: 5.5, barDir: 'col', barGrouping: 'clustered', chartColors: ['A1A1A6', COLOR.normal], showValue: true, showLegend: true, legendPos: 'b', catAxisLabelFontSize: 10, valGridLine: { color: COLOR.linea, size: 0.5 } });
  }

  // 4. Tendencia
  const t = pptx.addSlide({ masterName: 'MONCON' });
  titulo(t, `Tendencia de cumplimiento · últimas ${tendencia.length} semanas`, 'Programadas realizadas sobre programadas, por semana PMS');
  t.addChart(pptx.ChartType.line, [{ name: 'Cumplimiento %', labels: tendencia.map((x) => x.code.replace(/-\d{4}$/, '')), values: tendencia.map((x) => (x.cumplimiento == null ? 0 : Math.round(x.cumplimiento * 100))) }], {
    x: 0.5, y: 1.4, w: 8.2, h: 5.5, chartColors: [COLOR.info], lineSize: 3, lineDataSymbolSize: 8, showValue: true, valAxisMinVal: 0, valAxisMaxVal: 100, valGridLine: { color: COLOR.linea, size: 0.5 }
  });
  t.addTable([
    [{ text: 'Semana', options: { bold: true, fill: { color: COLOR.fondo } } }, { text: 'Prog.', options: { bold: true, fill: { color: COLOR.fondo } } }, { text: 'Real.', options: { bold: true, fill: { color: COLOR.fondo } } }, { text: '%', options: { bold: true, fill: { color: COLOR.fondo } } }],
    ...tendencia.map((x) => [x.code.replace(/-\d{4}$/, ''), String(x.programadas), String(x.realizadas), pct(x.cumplimiento)])
  ], { x: 8.9, y: 1.5, w: 3.9, fontSize: 10, color: COLOR.texto, border: { type: 'solid', color: COLOR.linea, pt: 0.5 }, rowH: 0.3 });

  // 5. No realizadas
  const cab = (cols) => cols.map((c) => ({ text: c, options: { bold: true, color: 'FFFFFF', fill: { color: COLOR.tinta } } }));
  const grupos = trozos(s.noRealizadas, 12);
  grupos.forEach((g, i) => {
    const sl = pptx.addSlide({ masterName: 'MONCON' });
    titulo(sl, `Actividades no realizadas (${s.noRealizadas.length})${grupos.length > 1 ? ` · ${i + 1} de ${grupos.length}` : ''}`, 'Con el motivo registrado en Ciclos');
    if (!g.length) { sl.addText('Todas las actividades programadas de la semana se realizaron.', { x: 0.5, y: 1.6, w: 12, h: 0.5, fontSize: 16, color: COLOR.normal }); return; }
    sl.addTable([cab(['Fecha', 'Área', 'Equipo', 'OM', 'Actividad', 'Motivo']),
      ...g.map((r) => [r.fecha, corto(r.area, 22), r.equipo, r.om, corto(r.actividad, 45), corto(r.motivo, 55)])
    ], { x: 0.5, y: 1.4, w: 12.3, colW: [1.1, 1.8, 1.3, 1.2, 3.3, 3.6], fontSize: 10, color: COLOR.texto, border: { type: 'solid', color: COLOR.linea, pt: 0.5 }, rowH: 0.36, autoPage: false });
  });

  // 6. Hallazgos activos
  const gh = trozos(h.filas, 10);
  gh.forEach((g, i) => {
    const sl = pptx.addSlide({ masterName: 'MONCON' });
    titulo(sl, `Hallazgos activos (${h.total})${gh.length > 1 ? ` · ${i + 1} de ${gh.length}` : ''}`, 'Críticos primero, luego por antigüedad');
    if (!g.length) { sl.addText('Sin hallazgos activos.', { x: 0.5, y: 1.6, w: 12, h: 0.5, fontSize: 16, color: COLOR.normal }); return; }
    sl.addTable([cab(['Severidad', 'Equipo', 'Área', 'Componente', 'Descripción', 'Detectado']),
      ...g.map((r) => [{ text: r.severidad, options: { bold: true, color: SEV_COLOR[r.severidad] || COLOR.texto } }, r.equipo, corto(r.area, 18), corto(r.componente, 24), corto(r.descripcion, 80), r.fecha])
    ], { x: 0.5, y: 1.4, w: 12.3, colW: [1.2, 1.3, 1.7, 2.1, 4.8, 1.2], fontSize: 10, color: COLOR.texto, border: { type: 'solid', color: COLOR.linea, pt: 0.5 }, rowH: 0.45, autoPage: false });
  });

  return pptx;
}

async function generar() {
  const btn = document.querySelector('#presSemanalDlg [data-ps-generar]');
  const code = document.getElementById('presSemanalSemana').value;
  if (btn) btn.disabled = true;
  try {
    estado('Cargando la librería de PowerPoint…');
    const PptxGenJS = await loadVendor('pptxgen');
    estado('Leyendo Ciclos y hallazgos activos…');
    const datos = await leerDatos(code);
    estado('Armando las láminas…');
    const pptx = armarPptx(PptxGenJS, datos);
    await pptx.writeFile({ fileName: nombreArchivoPdf('Reporte-semanal', code).replace(/\.pdf$/, '.pptx') });
    estado(`Listo: ${code}, ${datos.resumen.programadas} programadas y ${datos.hallazgos.total} hallazgos activos.`);
  } catch (err) {
    estado(`No se pudo generar: ${err.message || err}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

export function abrirPresentacionSemanal() {
  montarDialogo();
  const dlg = document.getElementById('presSemanalDlg');
  if (!dlg.open) dlg.showModal();
}
window.abrirPresentacionSemanal = abrirPresentacionSemanal;
