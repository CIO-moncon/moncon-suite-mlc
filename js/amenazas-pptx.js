// ============================================================================
// amenazas-pptx.js — Presentación PowerPoint editable «Amenazas y Vulnerabilidades»
// ----------------------------------------------------------------------------
// Usa PptxGenJS 4.0.1 (MIT) bajo demanda vía js/vendor-loader.js.
// Identidad Tremor + ISA-101 (#111827, #3B82F6, #F9FAFB, logo CPF, Arial) con
// gráficos y tablas nativas editables en PowerPoint:
//   1. Portada CPF
//   2. Resumen de hallazgos activos (Doughnut + 4 KPIs + variación semanal)
//   3. Distribución y variación por severidad (tarjetas Δ + barras agrupadas)
//   4. Comparación por área (barras apiladas + tabla Δ con fila TOTAL)
//   5. Hallazgos críticos y alerta por equipo MH (barras + tabla Δ)
//   6. Bad Actors: hallazgos activos por equipo MH (barras + tabla Δ, paginada)
//   7. Contraportada CPF
// ============================================================================

import { db, ref, get, query, orderByChild, equalTo } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { loadVendor } from './vendor-loader.js?v=2026-12-30v1';
import { fechaCL, fechaHoraCL, nombreArchivoPdf, numCL } from './formato-cl.js?v=2026-12-28c';
import {
  resumirAmenazasSemanales,
  formatearDelta,
  VENTANA_MESES_PPTX,
  restarMesesIso,
  estaEnVentanaIso,
  filtrarPuntosVentana,
  filtrarDatos360Ventana
} from './amenazas-semanal-core.js?v=2027-01-01v1';
import {
  ensamblarDatosEquipo360,
  evaluarEquipo360,
  aplicarCortesIntervencionDatos360,
  buildCrossSeries,
  enrichAndSortSeries,
  limiteDefectoSerie,
  puntosOrdenados
} from './centro-360-core.js?v=2027-01-01v7';
import { textoRangoRulCorto } from './decision-rul.js?v=2027-01-01v3';
import { textoAnomaliaCorto } from './anomalia-dynamox.js?v=2026-12-27tw4';
import {
  evaluarIntervencionesEquipo,
  extraerFechasMedicionesVib,
  extraerFechasMedicionesAceite,
  textoCorteReinicio
} from './intervenciones-core.js?v=2026-12-30v3';
import { resolverAreaEquipo } from './portal-heatmap-core.js?v=2027-01-01v1';
import { evaluarVibracionConLimites, limitesVibracionEquipo } from './umbrales-norma.js?v=2026-12-26r31';
import { variantesCodigoEquipo } from './dynamox-core.js?v=2027-01-01v1';

const FUENTE = 'Arial';
const CPF = {
  // Paleta Tremor claro + acento de gestión #3B82F6 + cierre Tremor oscuro #090E1A
  navy: '111827',         // tinta / encabezado de tabla Tremor (gray-900)
  navyDark: '090E1A',     // contraportada Tremor oscuro
  navySoft: 'EFF6FF',     // fondo acento gestión suave (blue-50)
  accent: '3B82F6',       // acento gestión Tremor (blue-500)
  accentText: '1D4ED8',   // texto acento AA (blue-700)
  accentBorder: 'BFDBFE', // borde acento (blue-200)
  red: 'DC2626',          // ISA-101 crítico
  canvas: 'F9FAFB',       // lienzo Tremor (gray-50)
  surfaceSoft: 'F3F4F6',  // superficie suave Tremor (gray-100)
  tableTotal: '1F2937',   // fila TOTAL (gray-800)
  white: 'FFFFFF',
  ink: '111827',
  inkSoft: '374151',
  muted: '6B7280',
  darkMuted: '9CA3AF',
  border: 'E5E7EB',
  roseSoft: 'FEF2F2',
  roseText: 'B91C1C',
  emeraldSoft: 'ECFDF5',
  emeraldText: '047857'
};
const SEV_HEX = {
  CRITICO: 'DC2626',
  ALERTA: 'F97316',
  PRECAUCION: 'EAB308',
  NORMAL: '15803D',
  SIN_DATO: '6B7280'
};
const SEV_SOFT = {
  CRITICO: { bg: 'FEF2F2', fg: 'B91C1C', border: 'FECACA' },
  ALERTA: { bg: 'FFF7ED', fg: 'C2410C', border: 'FED7AA' },
  PRECAUCION: { bg: 'FEFCE8', fg: 'A16207', border: 'FEF08A' },
  NORMAL: { bg: 'ECFDF5', fg: '047857', border: 'A7F3D0' },
  SIN_DATO: { bg: 'F3F4F6', fg: '4B5563', border: 'E5E7EB' }
};

const limpiarTextoXml = (s) => String(s ?? '')
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
  .replace(/⚡/g, 'Alerta Dynamox: ');

const valFinito = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const redondear3 = (n) => Math.round(n * 1000) / 1000;

const cortar = (s, n) => {
  const txt = limpiarTextoXml(s);
  return txt.length > n ? `${txt.slice(0, Math.max(0, n - 1))}…` : txt;
};

function trozos(lista, tam) {
  if (!Array.isArray(lista) || lista.length === 0) return [];
  const out = [];
  for (let i = 0; i < lista.length; i += tam) out.push(lista.slice(i, i + tam));
  return out;
}

function encabezadoLamina(slide, plantaLabel, tituloPrefijo, tituloAcento, logoHref) {
  // Franja superior fina de acento Tremor
  slide.addShape('rect', { x: 0, y: 0, w: 13.33, h: 0.06, fill: { color: CPF.accent } });

  if (plantaLabel) {
    slide.addText(limpiarTextoXml(plantaLabel), {
      x: 0.5, y: 0.2, w: 9.5, h: 0.26, fontSize: 10, bold: true, color: CPF.muted, fontFace: FUENTE
    });
  }
  const runs = [{ text: limpiarTextoXml(tituloPrefijo), options: { color: CPF.ink, bold: true } }];
  if (tituloAcento) runs.push({ text: ` | ${limpiarTextoXml(tituloAcento)}`, options: { color: CPF.accentText, bold: true } });
  slide.addText(runs, { x: 0.5, y: 0.44, w: 9.8, h: 0.5, fontSize: 22, fontFace: FUENTE });
  slide.addShape('rect', { x: 0.5, y: 1.0, w: 12.33, h: 0.02, fill: { color: CPF.border } });
  slide.addShape('rect', { x: 0.5, y: 0.99, w: 1.6, h: 0.04, fill: { color: CPF.accent } });

  if (logoHref) {
    const logoEnc = opcionesImagenPptx(logoHref, 11.0, 0.2, 1.8, 0.68, false);
    if (logoEnc) {
      try { slide.addImage(logoEnc); } catch (_) {}
    }
  }
}

function estiloDelta(delta) {
  const n = Number(delta || 0);
  if (n > 0) return { fill: { color: CPF.roseSoft }, color: CPF.roseText, bold: true };
  if (n < 0) return { fill: { color: CPF.emeraldSoft }, color: CPF.emeraldText, bold: true };
  return { color: CPF.muted };
}

function opcionesImagenPptx(src, x, y, w, h, permitirRemoto = true) {
  if (!src || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return null;
  }
  const bx = redondear3(x);
  const by = redondear3(y);
  const bw = redondear3(w);
  const bh = redondear3(h);
  if (typeof src === 'object' && typeof src.data === 'string' && src.data.startsWith('data:image/')) {
    const wPx = Number(src.wPx || 0);
    const hPx = Number(src.hPx || 0);
    if (Number.isFinite(wPx) && wPx > 0 && Number.isFinite(hPx) && hPx > 0) {
      const esc = Math.min(bw / wPx, bh / hPx);
      const nw = Math.max(0.05, redondear3(wPx * esc));
      const nh = Math.max(0.05, redondear3(hPx * esc));
      const nx = redondear3(bx + (bw - nw) / 2);
      const ny = redondear3(by + (bh - nh) / 2);
      return { data: src.data, x: nx, y: ny, w: nw, h: nh };
    }
    return { data: src.data, x: bx, y: by, w: bw, h: bh };
  }
  if (typeof src !== 'string') return null;
  if (src.startsWith('data:image/')) {
    return { data: src, x: bx, y: by, w: bw, h: bh };
  }
  if (!permitirRemoto && /^https?:\/\//i.test(src)) return null;
  return { path: src, x: bx, y: by, w: bw, h: bh };
}

/**
 * Construye el objeto PptxGenJS de «Amenazas y Vulnerabilidades» (editable).
 * @param {any} PptxGenJS Constructor de PptxGenJS
 * @param {ReturnType<typeof resumirAmenazasSemanales>} r Resumen semanal
 * @param {{ logoHref?: string | { data: string, wPx?: number, hPx?: number }, fotosPorHallazgo?: Record<string, string | { data: string, wPx?: number, hPx?: number }>, fichas360?: any[], graficosRuf?: any[], ventanaMeses?: number }} [opciones]
 */
export function armarPptxAmenazas(PptxGenJS, r, opciones = {}) {
  const ident = (CONFIG_PLANTA && CONFIG_PLANTA.identidad) || {};
  const org = limpiarTextoXml(ident.organizacion || '');
  const planta = limpiarTextoXml(ident.planta || ident.faena || '');
  const maxMeses = Math.min(VENTANA_MESES_PPTX, Math.max(1, Number(opciones.ventanaMeses || r.ventanaMeses || VENTANA_MESES_PPTX)));
  const hastaIso = r.corteActualIso || '';
  const desdeIso = r.ventanaDesdeIso || (hastaIso ? restarMesesIso(hastaIso, maxMeses) : '');
  const ventanaTxt = `últimos ${maxMeses} meses`;
  const desdeCL = r.ventanaDesdeCL || (desdeIso ? `${desdeIso.slice(8, 10)}-${desdeIso.slice(5, 7)}-${desdeIso.slice(0, 4)}` : '');
  const plantaLabel = [planta, limpiarTextoXml(r.semanaPms)].filter(Boolean).join(' · ');
  const pie = ['MONCON Suite', org, planta].filter(Boolean).join(' · ');
  let logoHref = opciones.logoHref !== undefined ? opciones.logoHref : '';
  if (opciones.logoHref === undefined) {
    try { logoHref = new URL('../assets/logo-cpf.png', import.meta.url).href; } catch (_) {}
  }
  const fotosMap = opciones.fotosPorHallazgo || null;

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = limpiarTextoXml(`Amenazas y Vulnerabilidades ${r.semanaPms}`);
  pptx.company = org;

  pptx.defineSlideMaster({
    title: 'CPF_AMENAZAS',
    background: { color: CPF.canvas },
    objects: [
      { rect: { x: 0, y: 7.04, w: 13.33, h: 0.02, fill: { color: CPF.border } } },
      { text: { text: `${pie} · Documento de uso interno · confidencial`, options: { x: 0.5, y: 7.1, w: 11.4, h: 0.28, fontSize: 9, color: CPF.muted, fontFace: FUENTE } } }
    ],
    slideNumber: { x: 12.25, y: 7.1, w: 0.6, h: 0.28, fontSize: 9, color: CPF.muted }
  });

  const t = r.totales;
  const emitTxt = limpiarTextoXml(`Emitido ${fechaHoraCL(new Date())}`);

  // ------------------------------------------------------------------ 1. Portada limpia Tremor
  const p = pptx.addSlide();
  p.background = { color: CPF.white };
  p.addShape('rect', { x: 0, y: 0, w: 0.18, h: 7.5, fill: { color: CPF.accent } });

  const logoPortada = opcionesImagenPptx(logoHref, 0.75, 0.48, 3.25, 1.32, false);
  if (logoPortada) {
    try { p.addImage(logoPortada); } catch (_) {}
  }
  p.addText([org, 'Monitoreo de Condiciones y Confiabilidad de Activos'].filter(Boolean).join('  ·  '), {
    x: 4.35, y: 0.96, w: 8.2, h: 0.36, fontSize: 12, bold: true, color: CPF.muted, align: 'right', fontFace: FUENTE
  });
  p.addShape('rect', { x: 0.75, y: 2.02, w: 11.83, h: 0.02, fill: { color: CPF.border } });

  p.addText(limpiarTextoXml(`${r.semanaPms}  ·  Comparativo semanal`), {
    x: 0.75, y: 2.48, w: 11.8, h: 0.38, fontSize: 14, bold: true, color: CPF.accentText, fontFace: FUENTE
  });
  p.addText('Amenazas y Vulnerabilidades', {
    x: 0.75, y: 2.9, w: 11.8, h: 0.95, fontSize: 38, bold: true, color: CPF.ink, fontFace: FUENTE
  });
  p.addText(plantaLabel, {
    x: 0.75, y: 3.92, w: 11.8, h: 0.5, fontSize: 20, color: CPF.accentText, fontFace: FUENTE
  });
  p.addText(limpiarTextoXml(`Cortes comparados: ${r.corteAnteriorCL} vs. ${r.corteActualCL}  ·  Ventana de análisis: ${ventanaTxt}${desdeCL ? ` (${desdeCL} al ${r.corteActualCL})` : ''}  ·  ${emitTxt}`), {
    x: 0.75, y: 4.48, w: 11.8, h: 0.36, fontSize: 12, color: CPF.muted, fontFace: FUENTE
  });

  // Banda inferior Tremor con 4 KPI Cards
  p.addShape('rect', { x: 0.18, y: 5.18, w: 13.15, h: 2.32, fill: { color: CPF.canvas } });
  p.addShape('rect', { x: 0.18, y: 5.18, w: 13.15, h: 0.02, fill: { color: CPF.border } });

  const portKpis = [
    ['HALLAZGOS ACTIVOS', String(t.hoy), `Anterior: ${t.antes} (${formatearDelta(t.delta)})`, CPF.accent],
    ['CRÍTICO / ALERTA', String(t.critAlertaHoy), `Anterior: ${t.critAlertaAntes} (${formatearDelta(t.deltaCritAlerta)})`, t.critAlertaHoy > 0 ? SEV_HEX.CRITICO : SEV_HEX.NORMAL],
    ['EQUIPOS MH', String(t.equiposConHallazgos), 'Con hallazgos abiertos', CPF.accent],
    ['CRÍTICO PRINCIPAL', limpiarTextoXml(t.equipoCriticoTop || '—'), 'Mayor carga crítica / alerta', t.equipoCriticoTop && t.equipoCriticoTop !== '—' ? SEV_HEX.CRITICO : CPF.muted]
  ];
  portKpis.forEach(([lbl, val, sub, col], i) => {
    const kx = 0.75 + i * 3.02;
    p.addShape('roundRect', { x: kx, y: 5.56, w: 2.78, h: 1.52, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
    p.addShape('rect', { x: kx, y: 5.56, w: 2.78, h: 0.08, fill: { color: col } });
    p.addText(lbl, { x: kx + 0.18, y: 5.76, w: 2.42, h: 0.24, fontSize: 9, bold: true, color: CPF.muted, fontFace: FUENTE });
    p.addText(val, { x: kx + 0.18, y: 6.06, w: 2.42, h: 0.52, fontSize: val.length > 6 ? 20 : 28, bold: true, color: col === CPF.accent ? CPF.ink : col, fontFace: FUENTE });
    p.addText(limpiarTextoXml(sub), { x: kx + 0.18, y: 6.64, w: 2.42, h: 0.28, fontSize: 10, color: CPF.muted, fontFace: FUENTE });
  });

  // ------------------------------------------------------------------ 2. Resumen
  const s2 = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
  encabezadoLamina(s2, plantaLabel, 'Hallazgos', 'Resumen ejecutivo', logoHref);

  s2.addShape('roundRect', { x: 0.5, y: 1.32, w: 5.55, h: 4.45, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
  const sevConDatos = r.porSeveridad.filter((s) => valFinito(s.hoy) > 0);
  if (sevConDatos.length > 0 && pptx.ChartType && pptx.ChartType.doughnut) {
    s2.addChart(pptx.ChartType.doughnut, [{
      name: 'Hallazgos activos',
      labels: sevConDatos.map((s) => limpiarTextoXml(s.etiqueta) || '—'),
      values: sevConDatos.map((s) => valFinito(s.hoy))
    }], {
      x: 0.7, y: 1.48, w: 5.15, h: 4.1, holeSize: 58,
      chartColors: sevConDatos.map((s) => SEV_HEX[s.clave] || CPF.muted),
      showLegend: true, legendPos: 'b', showPercent: true, dataLabelColor: CPF.white,
      showTitle: true, title: `Activos por severidad (${t.hoy})`, titleFontSize: 12, titleColor: CPF.navy
    });
  } else {
    s2.addText('Sin hallazgos activos al corte.', {
      x: 0.7, y: 3.1, w: 5.15, h: 0.6, align: 'center', fontSize: 15, color: CPF.muted, fontFace: FUENTE
    });
  }

  const kpis = [
    ['TOTAL HALLAZGOS ACTIVOS', String(t.hoy), `Corte anterior: ${t.antes} (${formatearDelta(t.delta)})`, CPF.navy],
    ['CRÍTICO O ALERTA', String(t.critAlertaHoy), `Participación: ${numCL(t.participacionHoy, 1)} %`, t.critAlertaHoy > 0 ? CPF.red : SEV_HEX.NORMAL],
    ['EQUIPOS MH CON HALLAZGOS', String(t.equiposConHallazgos), 'Con al menos un hallazgo abierto', CPF.navy],
    ['EQUIPO CRÍTICO PRINCIPAL', limpiarTextoXml(t.equipoCriticoTop || '—'), 'Mayor carga crítica / alerta', CPF.red]
  ];
  kpis.forEach(([lbl, val, sub, col], i) => {
    const cx = 6.35 + (i % 2) * 3.3;
    const cy = 1.32 + Math.floor(i / 2) * 2.3;
    s2.addShape('roundRect', { x: cx, y: cy, w: 3.12, h: 2.12, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
    s2.addShape('rect', { x: cx, y: cy, w: 0.08, h: 2.12, fill: { color: col } });
    s2.addText(lbl, { x: cx + 0.22, y: cy + 0.24, w: 2.75, h: 0.42, fontSize: 10, bold: true, color: CPF.muted, fontFace: FUENTE });
    s2.addText(val, { x: cx + 0.22, y: cy + 0.72, w: 2.75, h: 0.78, fontSize: val.length > 5 ? 24 : 34, bold: true, color: col, fontFace: FUENTE });
    s2.addText(limpiarTextoXml(sub), { x: cx + 0.22, y: cy + 1.56, w: 2.75, h: 0.42, fontSize: 10, color: CPF.muted, fontFace: FUENTE });
  });

  // Franja resumen de variación semanal (acento gestión Tremor)
  s2.addShape('roundRect', { x: 0.5, y: 5.95, w: 12.33, h: 0.9, fill: { color: CPF.navySoft }, line: { color: CPF.accentBorder, width: 1 }, rectRadius: 0.08 });
  s2.addShape('rect', { x: 0.5, y: 5.95, w: 0.08, h: 0.9, fill: { color: CPF.accent } });
  const deltaStr = `${formatearDelta(t.delta)}${t.deltaPct ? `; ${t.deltaPct}` : ''}`;
  const deltaCritStr = `${formatearDelta(t.deltaCritAlerta)}${t.deltaCritAlertaPct ? `; ${t.deltaCritAlertaPct}` : ''}`;
  const deltaPpStr = `${t.deltaPp > 0 ? '+' : ''}${numCL(t.deltaPp, 1)} pp`;
  s2.addText(
    [
      { text: limpiarTextoXml(`Activos: ${t.antes} → ${t.hoy} (${deltaStr})    ·    `), options: { bold: true, color: CPF.navy } },
      { text: limpiarTextoXml(`Crítico / Alerta: ${t.critAlertaAntes} → ${t.critAlertaHoy} (${deltaCritStr})    ·    `), options: { bold: true, color: t.deltaCritAlerta > 0 ? CPF.red : CPF.navy } },
      { text: limpiarTextoXml(`Participación: ${numCL(t.participacionAntes, 1)} % → ${numCL(t.participacionHoy, 1)} % (${deltaPpStr})`), options: { color: CPF.ink } }
    ],
    { x: 0.75, y: 6.18, w: 11.83, h: 0.44, fontSize: 12, align: 'center', fontFace: FUENTE }
  );

  // ------------------------------------------------------------------ 3. Por severidad
  const s3 = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
  encabezadoLamina(s3, plantaLabel, 'Hallazgos', 'Distribución por severidad', logoHref);

  const sevTarjetas = r.porSeveridad.slice(0, 4);
  const tw = (12.33 - (sevTarjetas.length - 1) * 0.25) / Math.max(1, sevTarjetas.length);
  sevTarjetas.forEach((s, i) => {
    const x = 0.5 + i * (tw + 0.25);
    const col = SEV_HEX[s.clave] || CPF.muted;
    s3.addShape('roundRect', { x, y: 1.32, w: tw, h: 1.65, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
    s3.addShape('rect', { x, y: 1.32, w: tw, h: 0.1, fill: { color: col } });
    s3.addText(limpiarTextoXml(s.etiqueta).toUpperCase(), { x: x + 0.2, y: 1.54, w: tw - 0.4, h: 0.3, fontSize: 11, bold: true, color: col, fontFace: FUENTE });
    s3.addText(`${s.antes} → ${s.hoy}`, { x: x + 0.2, y: 1.88, w: tw - 0.4, h: 0.55, fontSize: 25, bold: true, color: CPF.ink, fontFace: FUENTE });
    const txtVar = s.delta === 0 ? 'Sin variación' : `${formatearDelta(s.delta)}${s.deltaPct ? ` (${s.deltaPct})` : ''}`;
    const colVar = s.delta > 0 ? CPF.roseText : (s.delta < 0 ? CPF.emeraldText : CPF.muted);
    s3.addText(limpiarTextoXml(txtVar), { x: x + 0.2, y: 2.48, w: tw - 0.4, h: 0.32, fontSize: 11, bold: s.delta !== 0, color: colVar, fontFace: FUENTE });
  });

  s3.addShape('roundRect', { x: 0.5, y: 3.16, w: 12.33, h: 3.1, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
  const sevSuma = r.porSeveridad.reduce((acc, s) => acc + valFinito(s.antes) + valFinito(s.hoy), 0);
  if (r.porSeveridad.length > 0 && sevSuma > 0 && pptx.ChartType && pptx.ChartType.bar) {
    s3.addChart(pptx.ChartType.bar, [
      { name: limpiarTextoXml(`Anterior (${r.corteAnteriorCL})`), labels: r.porSeveridad.map((s) => limpiarTextoXml(s.etiqueta) || '—'), values: r.porSeveridad.map((s) => valFinito(s.antes)) },
      { name: limpiarTextoXml(`Actual (${r.corteActualCL})`), labels: r.porSeveridad.map((s) => limpiarTextoXml(s.etiqueta) || '—'), values: r.porSeveridad.map((s) => valFinito(s.hoy)) }
    ], {
      x: 0.75, y: 3.3, w: 11.83, h: 2.82,
      barDir: 'col', barGrouping: 'clustered',
      chartColors: ['9CA3AF', CPF.accent],
      showValue: true, showLegend: true, legendPos: 'b',
      valAxisMinVal: 0, catAxisLabelFontSize: 11, valGridLine: { color: CPF.border, size: 1 }
    });
  } else {
    s3.addText('Sin hallazgos registrados para comparar severidad.', {
      x: 0.75, y: 4.4, w: 11.83, h: 0.5, align: 'center', fontSize: 13, color: CPF.muted, fontFace: FUENTE
    });
  }
  s3.addText(limpiarTextoXml(r.titularSeveridad), {
    x: 0.5, y: 6.42, w: 12.33, h: 0.45, fontSize: 13, bold: true, color: CPF.navy, fontFace: FUENTE
  });

  // ------------------------------------------------------------------ 4. Por área
  const s4 = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
  encabezadoLamina(s4, plantaLabel, 'Hallazgos', 'Comparación por área', logoHref);

  s4.addShape('roundRect', { x: 0.5, y: 1.32, w: 5.75, h: 4.9, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
  const topAreasChart = r.porArea.slice(0, 8);
  const sumaAreas = topAreasChart.reduce((acc, a) => acc + valFinito(a.porSevHoy.CRITICO) + valFinito(a.porSevHoy.ALERTA) + valFinito(a.porSevHoy.PRECAUCION) + valFinito(a.porSevHoy.NORMAL), 0);
  if (topAreasChart.length > 0 && sumaAreas > 0 && pptx.ChartType && pptx.ChartType.bar) {
    s4.addChart(pptx.ChartType.bar, [
      { name: 'Crítico', labels: topAreasChart.map((a) => cortar(a.area, 16) || '—'), values: topAreasChart.map((a) => valFinito(a.porSevHoy.CRITICO)) },
      { name: 'Alerta', labels: topAreasChart.map((a) => cortar(a.area, 16) || '—'), values: topAreasChart.map((a) => valFinito(a.porSevHoy.ALERTA)) },
      { name: 'Precaución', labels: topAreasChart.map((a) => cortar(a.area, 16) || '—'), values: topAreasChart.map((a) => valFinito(a.porSevHoy.PRECAUCION)) },
      { name: 'Normal', labels: topAreasChart.map((a) => cortar(a.area, 16) || '—'), values: topAreasChart.map((a) => valFinito(a.porSevHoy.NORMAL)) }
    ], {
      x: 0.65, y: 1.48, w: 5.45, h: 4.58,
      barDir: 'col', barGrouping: 'stacked',
      chartColors: [SEV_HEX.CRITICO, SEV_HEX.ALERTA, SEV_HEX.PRECAUCION, SEV_HEX.NORMAL],
      showLegend: true, legendPos: 'b', valAxisMinVal: 0,
      catAxisLabelFontSize: 10, valGridLine: { color: CPF.border, size: 1 },
      showTitle: true, title: 'Hallazgos activos por área y severidad', titleFontSize: 11, titleColor: CPF.navy
    });
  } else {
    s4.addText('Sin hallazgos por área.', { x: 0.7, y: 3.4, w: 5.3, h: 0.5, align: 'center', fontSize: 13, color: CPF.muted, fontFace: FUENTE });
  }

  const cabBase = (cols) => cols.map((c) => ({
    text: limpiarTextoXml(c) || '—', options: { bold: true, color: CPF.white, fill: { color: CPF.navy }, fontSize: 10, align: 'center' }
  }));
  const areasTabla = r.porArea.slice(0, 12);
  const filasArea = areasTabla.map((a) => ([
    { text: cortar(a.area, 20) || '—', options: { align: 'left', bold: a.delta !== 0, color: CPF.ink } },
    { text: String(a.antes), options: { align: 'center' } },
    { text: String(a.hoy), options: { align: 'center', bold: true } },
    { text: formatearDelta(a.delta), options: { align: 'center', ...estiloDelta(a.delta) } },
    { text: String(a.critAntes), options: { align: 'center' } },
    { text: String(a.critHoy), options: { align: 'center', bold: true } },
    { text: formatearDelta(a.deltaCrit), options: { align: 'center', ...estiloDelta(a.deltaCrit) } }
  ]));
  filasArea.push([
    { text: 'TOTAL', options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'left' } },
    { text: String(t.antes), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: String(t.hoy), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: formatearDelta(t.delta), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: String(t.critAlertaAntes), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: String(t.critAlertaHoy), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: formatearDelta(t.deltaCritAlerta), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } }
  ]);
  s4.addTable(
    [cabBase(['Área', 'Ant.', 'Act.', 'Δ', 'C/A ant.', 'C/A act.', 'Δ C/A']), ...filasArea],
    { x: 6.45, y: 1.32, w: 6.38, colW: [1.88, 0.72, 0.72, 0.72, 0.78, 0.78, 0.78], fontSize: 10, fontFace: FUENTE, color: CPF.ink, border: { type: 'solid', color: CPF.border, pt: 0.5 }, rowH: 0.34, autoPage: false }
  );
  if (r.titularesArea.length > 0) {
    s4.addText(limpiarTextoXml(r.titularesArea.join('  ')), {
      x: 0.5, y: 6.38, w: 12.33, h: 0.5, fontSize: 12, bold: true, color: CPF.navy, fontFace: FUENTE
    });
  }

  // ------------------------------------------------------------------ 5. Críticos y alerta por equipo
  const s5 = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
  encabezadoLamina(s5, plantaLabel, 'Hallazgos', 'Críticos y alerta por equipo MH', logoHref);

  s5.addShape('roundRect', { x: 0.5, y: 1.32, w: 5.75, h: 4.9, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
  const topCritChart = r.porEquipoCritico.slice(0, 10);
  const sumaCrit = topCritChart.reduce((acc, e) => acc + valFinito(e.critico) + valFinito(e.alerta), 0);
  if (topCritChart.length > 0 && sumaCrit > 0 && pptx.ChartType && pptx.ChartType.bar) {
    s5.addChart(pptx.ChartType.bar, [
      { name: 'Crítico', labels: topCritChart.map((e) => limpiarTextoXml(e.mh) || '—'), values: topCritChart.map((e) => valFinito(e.critico)) },
      { name: 'Alerta', labels: topCritChart.map((e) => limpiarTextoXml(e.mh) || '—'), values: topCritChart.map((e) => valFinito(e.alerta)) }
    ], {
      x: 0.65, y: 1.48, w: 5.45, h: 4.58,
      barDir: 'col', barGrouping: 'stacked',
      chartColors: [SEV_HEX.CRITICO, SEV_HEX.ALERTA],
      showLegend: true, legendPos: 'b', valAxisMinVal: 0,
      catAxisLabelFontSize: 10, valGridLine: { color: CPF.border, size: 1 },
      showTitle: true, title: 'Top equipos críticos / alerta', titleFontSize: 11, titleColor: CPF.navy
    });
  } else {
    s5.addText('Sin hallazgos críticos ni alerta.', { x: 0.7, y: 3.4, w: 5.3, h: 0.5, align: 'center', fontSize: 13, color: CPF.muted, fontFace: FUENTE });
  }

  const critTabla = r.porEquipoCritico.slice(0, 12);
  const filasCrit = critTabla.map((e) => ([
    { text: limpiarTextoXml(e.mh) || '—', options: { align: 'left', bold: true, color: CPF.navy } },
    { text: String(e.critico), options: { align: 'center', color: e.critico > 0 ? SEV_HEX.CRITICO : CPF.muted, bold: e.critico > 0 } },
    { text: String(e.alerta), options: { align: 'center', color: e.alerta > 0 ? SEV_HEX.ALERTA : CPF.muted } },
    { text: String(e.antes), options: { align: 'center' } },
    { text: String(e.hoy), options: { align: 'center', bold: true } },
    { text: formatearDelta(e.delta), options: { align: 'center', ...estiloDelta(e.delta) } }
  ]));
  filasCrit.push([
    { text: 'TOTAL', options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'left' } },
    { text: String(r.porEquipoCritico.reduce((s, e) => s + e.critico, 0)), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: String(r.porEquipoCritico.reduce((s, e) => s + e.alerta, 0)), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: String(t.critAlertaAntes), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: String(t.critAlertaHoy), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
    { text: formatearDelta(t.deltaCritAlerta), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } }
  ]);
  s5.addTable(
    [cabBase(['Equipo MH', 'Crítico', 'Alerta', 'Ant.', 'Act.', 'Δ']), ...filasCrit],
    { x: 6.45, y: 1.32, w: 6.38, colW: [1.68, 0.94, 0.94, 0.94, 0.94, 0.94], fontSize: 10, fontFace: FUENTE, color: CPF.ink, border: { type: 'solid', color: CPF.border, pt: 0.5 }, rowH: 0.34, autoPage: false }
  );
  if (r.titularCriticos) {
    s5.addText(limpiarTextoXml(r.titularCriticos), {
      x: 0.5, y: 6.38, w: 12.33, h: 0.45, fontSize: 12, bold: true, color: CPF.navy, fontFace: FUENTE
    });
  }

  // ------------------------------------------------------------------ 6+. Bad Actors por equipo MH
  const gruposEq = trozos(r.porEquipoTodos, 14);
  if (gruposEq.length === 0) gruposEq.push([]);
  gruposEq.forEach((grupo, idx) => {
    const sl = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
    const suf = gruposEq.length > 1 ? ` (${idx + 1}/${gruposEq.length})` : '';
    encabezadoLamina(sl, plantaLabel, 'Bad Actors', `Hallazgos activos por equipo${suf}`, logoHref);

    if (idx === 0) {
      sl.addShape('roundRect', { x: 0.5, y: 1.32, w: 5.75, h: 4.9, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
      const top12 = r.porEquipoTodos.slice(0, 12);
      const sumaTop12 = top12.reduce((acc, e) => acc + valFinito(e.critico) + valFinito(e.alerta) + valFinito(e.precaucion) + valFinito(e.normal), 0);
      if (top12.length > 0 && sumaTop12 > 0 && pptx.ChartType && pptx.ChartType.bar) {
        sl.addChart(pptx.ChartType.bar, [
          { name: 'Crítico', labels: top12.map((e) => limpiarTextoXml(e.mh) || '—'), values: top12.map((e) => valFinito(e.critico)) },
          { name: 'Alerta', labels: top12.map((e) => limpiarTextoXml(e.mh) || '—'), values: top12.map((e) => valFinito(e.alerta)) },
          { name: 'Precaución', labels: top12.map((e) => limpiarTextoXml(e.mh) || '—'), values: top12.map((e) => valFinito(e.precaucion)) },
          { name: 'Normal', labels: top12.map((e) => limpiarTextoXml(e.mh) || '—'), values: top12.map((e) => valFinito(e.normal)) }
        ], {
          x: 0.65, y: 1.48, w: 5.45, h: 4.58,
          barDir: 'col', barGrouping: 'stacked',
          chartColors: [SEV_HEX.CRITICO, SEV_HEX.ALERTA, SEV_HEX.PRECAUCION, SEV_HEX.NORMAL],
          showLegend: true, legendPos: 'b', valAxisMinVal: 0,
          catAxisLabelFontSize: 9, valGridLine: { color: CPF.border, size: 1 },
          showTitle: true, title: 'Top 12 equipos por hallazgos activos', titleFontSize: 11, titleColor: CPF.navy
        });
      } else {
        sl.addText('Sin equipos con hallazgos.', { x: 0.7, y: 3.4, w: 5.3, h: 0.5, align: 'center', fontSize: 13, color: CPF.muted, fontFace: FUENTE });
      }
    }

    const xTabla = idx === 0 ? 6.45 : 0.5;
    const wTabla = idx === 0 ? 6.38 : 12.33;
    const colW = idx === 0 ? [1.45, 2.23, 0.9, 0.9, 0.9] : [2.1, 5.13, 1.7, 1.7, 1.7];
    const filasEq = grupo.map((e) => ([
      { text: limpiarTextoXml(e.mh) || '—', options: { align: 'left', bold: true, color: CPF.navy } },
      { text: cortar(e.area, idx === 0 ? 22 : 40) || '—', options: { align: 'left', color: CPF.muted } },
      { text: String(e.antes), options: { align: 'center' } },
      { text: String(e.hoy), options: { align: 'center', bold: true } },
      { text: formatearDelta(e.delta), options: { align: 'center', ...estiloDelta(e.delta) } }
    ]));
    if (idx === gruposEq.length - 1) {
      filasEq.push([
        { text: 'TOTAL', options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'left' } },
        { text: `${t.equiposConHallazgos} equipo(s) activos`, options: { color: CPF.white, fill: { color: CPF.tableTotal }, align: 'left' } },
        { text: String(t.antes), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
        { text: String(t.hoy), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } },
        { text: formatearDelta(t.delta), options: { bold: true, color: CPF.white, fill: { color: CPF.tableTotal }, align: 'center' } }
      ]);
    }
    sl.addTable(
      [cabBase(['Equipo MH', 'Área', 'Ant.', 'Act.', 'Δ']), ...filasEq],
      { x: xTabla, y: 1.32, w: wTabla, colW, fontSize: 9, fontFace: FUENTE, color: CPF.ink, border: { type: 'solid', color: CPF.border, pt: 0.5 }, rowH: 0.31, autoPage: false }
    );
    if (idx === 0 && r.titularBadActors) {
      sl.addText(limpiarTextoXml(r.titularBadActors), {
        x: 0.5, y: 6.38, w: 12.33, h: 0.45, fontSize: 12, bold: true, color: CPF.navy, fontFace: FUENTE
      });
    }
  });

  // ------------------------------------------------------------------ 6b. Priorización y Fichas 360° de equipos críticos
  const fichas360 = Array.isArray(opciones.fichas360) ? opciones.fichas360 : [];
  const DICTAMEN_HEX = {
    INTERVENIR: { bg: CPF.roseSoft, fg: CPF.roseText, bar: CPF.red, lbl: 'INTERVENIR' },
    SEGUIMIENTO: { bg: 'FEF3C7', fg: '92400E', bar: SEV_HEX.ALERTA, lbl: 'SEGUIMIENTO' },
    MONITOREO: { bg: CPF.emeraldSoft, fg: CPF.emeraldText, bar: SEV_HEX.NORMAL, lbl: 'MONITOREO' },
    SIN_BASE: { bg: CPF.navySoft, fg: CPF.muted, bar: SEV_HEX.SIN_DATO, lbl: 'SIN BASE' }
  };
  const NIVEL_COL = { CRITICO: CPF.red, ALERTA: SEV_HEX.ALERTA, PRECAUCION: SEV_HEX.PRECAUCION, NORMAL: SEV_HEX.NORMAL, SIN_DATO: CPF.muted };

  if (fichas360.length > 0) {
    // Tabla maestra de priorización 360°
    const sp = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
    encabezadoLamina(sp, plantaLabel, 'Priorización 360°', `Salud de equipos críticos (Top ${fichas360.length})`, logoHref);

    const filasPrior = fichas360.map((f, i) => {
      const dm = DICTAMEN_HEX[f.dictamenCodigo] || DICTAMEN_HEX.SIN_BASE;
      const tieneSalud = f.saludScore != null && Number.isFinite(Number(f.saludScore));
      const salNum = tieneSalud ? Number(f.saludScore) : null;
      const salCol = !tieneSalud ? CPF.muted : (salNum < 50 ? CPF.roseText : (salNum < 75 ? '92400E' : CPF.emeraldText));
      const salBg = !tieneSalud ? CPF.navySoft : (salNum < 50 ? CPF.roseSoft : (salNum < 75 ? 'FEF3C7' : CPF.emeraldSoft));
      const vibTxt = f.vibUltimo != null && Number.isFinite(Number(f.vibUltimo)) ? `${numCL(f.vibUltimo, 2)} (${f.vibZonaCorta || f.vibNivel})` : '—';
      const oilTxt = f.aceiteNivel && f.aceiteNivel !== 'SIN_DATO'
        ? `${f.aceiteNivel === 'CRITICO' ? 'Crít.' : (f.aceiteNivel === 'ALERTA' ? 'Al.' : 'OK')}${f.aceiteLabel ? ` · ${cortar(f.aceiteLabel, 14)}` : ''}`
        : '—';
      const hallTxt = `${f.critico || 0}C / ${f.alerta || 0}A`;
      const sapTxt = f.aviso || f.om ? `${f.aviso || '—'} / ${f.om || '—'}` : '—';
      return [
        { text: String(i + 1), options: { align: 'center', bold: true, color: CPF.navy } },
        { text: limpiarTextoXml(f.mh) || '—', options: { align: 'left', bold: true, color: CPF.navy } },
        { text: cortar(f.area || '—', 16) || '—', options: { align: 'left', color: CPF.muted } },
        { text: tieneSalud ? `${salNum}/100` : '—', options: { align: 'center', bold: true, color: salCol, fill: { color: salBg } } },
        { text: dm.lbl, options: { align: 'center', bold: true, color: dm.fg, fill: { color: dm.bg } } },
        { text: limpiarTextoXml(vibTxt) || '—', options: { align: 'center', color: NIVEL_COL[f.vibNivel] || CPF.ink, bold: f.vibNivel === 'CRITICO' } },
        { text: limpiarTextoXml(oilTxt) || '—', options: { align: 'center', color: NIVEL_COL[f.aceiteNivel] || CPF.ink, bold: f.aceiteNivel === 'CRITICO' } },
        { text: cortar(f.rulCorto || '—', 18) || '—', options: { align: 'center', color: CPF.ink } },
        { text: hallTxt, options: { align: 'center', color: (f.critico || 0) > 0 ? CPF.red : CPF.muted, bold: (f.critico || 0) > 0 } },
        { text: cortar(sapTxt, 18) || '—', options: { align: 'center', color: CPF.muted } }
      ];
    });
    sp.addTable(
      [cabBase(['#', 'Equipo', 'Área', 'Salud', 'Dictamen', 'Vibración', 'Tribología', 'RUL', 'Hall.', 'Aviso / OM']), ...filasPrior],
      {
        x: 0.4, y: 1.28, w: 12.53,
        colW: [0.42, 1.05, 1.45, 0.9, 1.25, 1.55, 1.68, 1.58, 0.85, 1.8],
        fontSize: 9, fontFace: FUENTE, color: CPF.ink,
        border: { type: 'solid', color: CPF.border, pt: 0.5 }, rowH: 0.38, autoPage: false
      }
    );

    const nInt = fichas360.filter((f) => f.dictamenCodigo === 'INTERVENIR').length;
    const nSeg = fichas360.filter((f) => f.dictamenCodigo === 'SEGUIMIENTO').length;
    sp.addText(
      `Resumen: ${nInt} equipo(s) en dictamen INTERVENIR  ·  ${nSeg} en SEGUIMIENTO  ·  Ordenado por dictamen, menor índice de salud y menor RUL.`,
      { x: 0.4, y: 6.45, w: 12.53, h: 0.36, fontSize: 11, bold: true, color: CPF.navy, fontFace: FUENTE }
    );

    // Helper local para agregar un gráfico de líneas editable (vibración o tribología)
    const dibujarGraficoLinea = (slide, x, y, w, h, { tituloGraf, puntos, labelSerie, unidad, colorSerie, limAlerta, limCritico, lblAlerta, lblCritico }) => {
      slide.addShape('roundRect', { x, y, w, h, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
      const ptsValidos = (Array.isArray(puntos) ? puntos : []).filter((pt) => pt && Number.isFinite(Number(pt.val)));
      if (ptsValidos.length < 2) {
        slide.addText('Sin serie histórica válida (≥ 2 mediciones).', {
          x: x + 0.2, y: y + h / 2 - 0.25, w: w - 0.4, h: 0.5, align: 'center', fontSize: 11, color: CPF.muted, fontFace: FUENTE
        });
        return;
      }
      const labels = ptsValidos.map((pt, i) => limpiarTextoXml(pt.fechaCL) || String(i + 1));
      const vals = ptsValidos.map((pt) => Number(pt.val));
      const limA = limAlerta != null && Number.isFinite(Number(limAlerta)) && Number(limAlerta) > 0 ? Number(limAlerta) : null;
      const limC = limCritico != null && Number.isFinite(Number(limCritico)) && Number(limCritico) > 0 ? Number(limCritico) : null;
      const maxVal = Math.max(...vals, limC || 0, limA || 0, 1);
      const valAxisMaxVal = Math.max(1, Math.ceil(maxVal * 1.18));
      const series = [{ name: limpiarTextoXml(`${labelSerie}${unidad ? ` (${unidad})` : ''}`) || 'Serie', labels, values: vals }];
      const colors = [colorSerie];
      if (limA !== null) {
        series.push({ name: limpiarTextoXml(lblAlerta || `Alerta (${numCL(limA, 1)})`), labels, values: labels.map(() => limA) });
        colors.push(SEV_HEX.ALERTA);
      }
      if (limC !== null) {
        series.push({ name: limpiarTextoXml(lblCritico || `Límite (${numCL(limC, 1)})`), labels, values: labels.map(() => limC) });
        colors.push(CPF.red);
      }
      slide.addChart(pptx.ChartType.line, series, {
        x: x + 0.14, y: y + 0.12, w: w - 0.28, h: h - 0.24,
        chartColors: colors, lineSize: 2, lineDataSymbolSize: 6,
        showLegend: true, legendPos: 'b', legendFontSize: 9,
        valAxisMinVal: 0, valAxisMaxVal,
        catAxisLabelFontSize: 8, valAxisLabelFontSize: 9,
        valGridLine: { color: CPF.border, size: 1 },
        showTitle: true, title: limpiarTextoXml(tituloGraf) || 'Tendencia', titleFontSize: 11, titleColor: CPF.navy
      });
    };

    const dibujarPanelDiag = (slide, x, y, w, h, f, fotoSrc) => {
      slide.addShape('roundRect', { x, y, w, h, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
      const fotoOpt = fotoSrc ? opcionesImagenPptx(fotoSrc, x + 0.16, y + 0.14, w - 0.32, Math.min(1.9, h * 0.56), !fotosMap) : null;
      let ty = y + 0.18;
      if (fotoOpt) {
        slide.addShape('rect', { x: x + 0.12, y: y + 0.12, w: w - 0.24, h: Math.min(1.96, h * 0.58), fill: { color: CPF.canvas }, line: { color: CPF.border, width: 1 } });
        try { slide.addImage(fotoOpt); } catch (_) {}
        ty = y + Math.min(1.96, h * 0.58) + 0.2;
      }
      const lineas = [];
      if (f.norma) lineas.push(`Norma ISO: ${cortar(f.norma, 46)}`);
      if (f.maxTemp != null || f.maxCf != null) {
        lineas.push(`Temp. máx.: ${f.maxTemp != null ? `${numCL(f.maxTemp, 1)} °C` : '—'}  ·  CF+: ${f.maxCf != null ? numCL(f.maxCf, 2) : '—'}`);
      }
      if (f.anomaliaTexto) lineas.push(`Alerta Dynamox: ${cortar(f.anomaliaTexto, 64)}`);
      if (f.seguimientoTexto) lineas.push(`Post-cambio: ${cortar(f.seguimientoTexto, 64)}`);
      if (f.factoresSalud && f.factoresSalud.length) {
        lineas.push(`Salud: ${cortar(f.factoresSalud.join(' · '), 95)}`);
      }
      if (!lineas.length) lineas.push('Sin alertas complementarias registradas.');
      slide.addText(limpiarTextoXml(lineas.join('\n')), {
        x: x + 0.2, y: ty, w: w - 0.4, h: Math.max(0.5, y + h - ty - 0.12),
        fontSize: 9, color: CPF.ink, valign: 'top', fontFace: FUENTE
      });
    };

    // 1 Ficha 360° editable por cada equipo crítico (Top 12)
    fichas360.forEach((f, idx) => {
      const sf = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
      encabezadoLamina(sf, plantaLabel, `Salud 360° (${idx + 1}/${fichas360.length})`, `${f.mh}${f.area ? ` · ${cortar(f.area, 26)}` : ''}`, logoHref);

      const dm = DICTAMEN_HEX[f.dictamenCodigo] || DICTAMEN_HEX.SIN_BASE;
      const tieneSalud = f.saludScore != null && Number.isFinite(Number(f.saludScore));
      const salNum = tieneSalud ? Number(f.saludScore) : null;
      const salCol = !tieneSalud ? CPF.muted : (salNum < 50 ? CPF.red : (salNum < 75 ? SEV_HEX.ALERTA : SEV_HEX.NORMAL));

      // Banda superior: Dictamen + Salud + 5 mini-KPIs
      sf.addShape('roundRect', { x: 0.45, y: 1.2, w: 1.92, h: 0.92, fill: { color: dm.bar }, rectRadius: 0.06 });
      sf.addText('DICTAMEN', { x: 0.52, y: 1.3, w: 1.78, h: 0.24, align: 'center', fontSize: 8, bold: true, color: CPF.white, fontFace: FUENTE });
      sf.addText(dm.lbl, { x: 0.52, y: 1.56, w: 1.78, h: 0.42, align: 'center', fontSize: 15, bold: true, color: CPF.white, fontFace: FUENTE });

      const miniCards = [
        ['ÍNDICE SALUD', tieneSalud ? `${salNum}/100` : '—', f.saludBanda || '', salCol],
        ['VIBRACIÓN MÁX.', f.vibUltimo != null && Number.isFinite(Number(f.vibUltimo)) ? `${numCL(f.vibUltimo, 2)} mm/s` : 'Sin dato', f.vibZonaLabel || '', NIVEL_COL[f.vibNivel] || CPF.muted],
        ['TRIBOLOGÍA', f.aceiteNivel && f.aceiteNivel !== 'SIN_DATO' ? f.aceiteNivel : 'Sin dato', cortar(f.aceiteResumen || '', 26), NIVEL_COL[f.aceiteNivel] || CPF.muted],
        ['RUL QUE MANDA', cortar(f.rulCorto || 'Sin estimación', 18), f.prob30 != null ? `Prob. 30 d: ${numCL(f.prob30 * 100, 0)} %` : (f.pendienteTexto || ''), CPF.navy],
        ['HALLAZGOS / CICLO', `${f.critico || 0}C · ${f.alerta || 0}A`, f.diasSinMedir != null ? `${f.diasSinMedir} d sin medir` : '', (f.critico || 0) > 0 ? CPF.red : CPF.navy]
      ];
      miniCards.forEach(([lbl, val, sub, col], k) => {
        const mx = 2.51 + k * 2.09;
        sf.addShape('roundRect', { x: mx, y: 1.2, w: 1.98, h: 0.92, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.06 });
        sf.addShape('rect', { x: mx, y: 1.2, w: 1.98, h: 0.06, fill: { color: col } });
        sf.addText(lbl, { x: mx + 0.1, y: 1.31, w: 1.78, h: 0.2, fontSize: 8, bold: true, color: CPF.muted, fontFace: FUENTE });
        sf.addText(limpiarTextoXml(val) || '—', { x: mx + 0.1, y: 1.5, w: 1.78, h: 0.32, fontSize: val.length > 12 ? 11 : 14, bold: true, color: col, fontFace: FUENTE });
        sf.addText(limpiarTextoXml(sub), { x: mx + 0.1, y: 1.84, w: 1.78, h: 0.22, fontSize: 8, color: CPF.muted, fontFace: FUENTE });
      });

      // Zona central adaptable (últimos 6 meses y desde último cambio/intervención registrada)
      const desdeVibEf = f.corteVibIso && (!desdeIso || f.corteVibIso > desdeIso) ? f.corteVibIso : desdeIso;
      const desdeOilEf = f.corteOilIso && (!desdeIso || f.corteOilIso > desdeIso) ? f.corteOilIso : desdeIso;
      const etiqVib = f.corteVibTexto || ventanaTxt;
      const etiqOil = f.corteOilTexto || ventanaTxt;
      const vibPtsValidos = filtrarPuntosVentana(f.vibPuntos, { desdeIso: desdeVibEf, hastaIso }).filter((pt) => pt && Number.isFinite(Number(pt.val)));
      const oilPtsValidos = filtrarPuntosVentana(f.aceitePuntos, { desdeIso: desdeOilEf, hastaIso }).filter((pt) => pt && Number.isFinite(Number(pt.val)));
      const tieneVib = vibPtsValidos.length >= 2 && pptx.ChartType && pptx.ChartType.line;
      const tieneOil = oilPtsValidos.length >= 2 && pptx.ChartType && pptx.ChartType.line;
      const fotoSrc = f.fotoSrc ? (fotosMap ? (fotosMap[f.fotoSrc] || null) : f.fotoSrc) : null;
      const cy = 2.26;
      const ch = 3.42;

      if (tieneVib && tieneOil) {
        dibujarGraficoLinea(sf, 0.45, cy, 6.1, ch, {
          tituloGraf: `Vibración global vs. límites ISO (${f.vibUnidad || 'mm/s'} · ${etiqVib})`,
          puntos: vibPtsValidos, labelSerie: 'Vibración', unidad: f.vibUnidad || 'mm/s',
          colorSerie: CPF.navy, limAlerta: f.bc, limCritico: f.cd,
          lblAlerta: `B/C (${numCL(f.bc, 1)})`, lblCritico: `C/D (${numCL(f.cd, 1)})`
        });
        dibujarGraficoLinea(sf, 6.75, cy, 6.1, ch, {
          tituloGraf: `Tribología: ${cortar(f.aceiteLabel || 'Variable crítica', 24)} (${etiqOil})`,
          puntos: oilPtsValidos, labelSerie: cortar(f.aceiteLabel || 'Aceite', 20), unidad: f.aceiteUnidad || '',
          colorSerie: '0F766E', limAlerta: null, limCritico: f.aceiteLimite,
          lblCritico: f.aceiteLimite ? `Límite (${numCL(f.aceiteLimite, 1)})` : ''
        });
      } else if (tieneVib) {
        dibujarGraficoLinea(sf, 0.45, cy, 7.9, ch, {
          tituloGraf: `Vibración global vs. límites ISO (${f.vibUnidad || 'mm/s'} · ${etiqVib})`,
          puntos: vibPtsValidos, labelSerie: 'Vibración', unidad: f.vibUnidad || 'mm/s',
          colorSerie: CPF.navy, limAlerta: f.bc, limCritico: f.cd,
          lblAlerta: `B/C (${numCL(f.bc, 1)})`, lblCritico: `C/D (${numCL(f.cd, 1)})`
        });
        dibujarPanelDiag(sf, 8.55, cy, 4.3, ch, f, fotoSrc);
      } else if (tieneOil) {
        dibujarGraficoLinea(sf, 0.45, cy, 7.9, ch, {
          tituloGraf: `Tribología: ${cortar(f.aceiteLabel || 'Variable crítica', 28)} (${etiqOil})`,
          puntos: oilPtsValidos, labelSerie: cortar(f.aceiteLabel || 'Aceite', 20), unidad: f.aceiteUnidad || '',
          colorSerie: '0F766E', limAlerta: null, limCritico: f.aceiteLimite,
          lblCritico: f.aceiteLimite ? `Límite (${numCL(f.aceiteLimite, 1)})` : ''
        });
        dibujarPanelDiag(sf, 8.55, cy, 4.3, ch, f, fotoSrc);
      } else {
        // Sin curvas históricas suficientes: detalle técnico + foto del hallazgo
        sf.addShape('roundRect', { x: 0.45, y: cy, w: 6.45, h: ch, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
        sf.addText('Estado y factores de salud del activo', { x: 0.68, y: cy + 0.18, w: 6.0, h: 0.34, fontSize: 12, bold: true, color: CPF.navy, fontFace: FUENTE });
        const detLineas = [
          `Dictamen: ${f.dictamenFrase || dm.lbl}`,
          f.norma ? `Norma ISO: ${f.norma}` : '',
          f.anomaliaTexto ? `Alerta Dynamox: ${f.anomaliaTexto}` : '',
          f.seguimientoTexto ? `Post-cambio: ${f.seguimientoTexto}` : '',
          f.factoresSalud && f.factoresSalud.length ? `Factores salud: ${f.factoresSalud.join(' · ')}` : '',
          f.hallazgoDesc ? `Hallazgo principal: ${cortar(f.hallazgoDesc, 220)}` : '',
          `Sin serie histórica suficiente (≥ 2 puntos) en los ${ventanaTxt} para graficar curvas todavía.`
        ].filter(Boolean);
        sf.addText(limpiarTextoXml(detLineas.join('\n\n')), {
          x: 0.68, y: cy + 0.62, w: 6.0, h: ch - 0.8, fontSize: 10, color: CPF.ink, valign: 'top', fontFace: FUENTE
        });
        dibujarPanelDiag(sf, 7.1, cy, 5.75, ch, f, fotoSrc);
      }

      // Franja inferior Tremor: «Por qué y recomendación»
      sf.addShape('roundRect', { x: 0.45, y: 5.82, w: 12.4, h: 1.06, fill: { color: CPF.navySoft }, line: { color: CPF.accentBorder, width: 1 }, rectRadius: 0.06 });
      sf.addShape('rect', { x: 0.45, y: 5.82, w: 0.09, h: 1.06, fill: { color: CPF.accent } });

      const notasExtra = [
        tieneVib && tieneOil && f.anomaliaTexto ? `Alerta Dynamox: ${f.anomaliaTexto}` : '',
        tieneVib && tieneOil && f.seguimientoTexto ? `Post-cambio: ${f.seguimientoTexto}` : ''
      ].filter(Boolean);
      const porque = (f.motivosDictamen && f.motivosDictamen.length ? f.motivosDictamen.join(' · ') : (f.factoresSalud || []).join(' · ')) || 'Revisar condición integral en Centro 360°.';
      const txtPorque = [porque, ...notasExtra].join('  |  ');
      sf.addText(
        [
          { text: 'Por qué: ', options: { bold: true, color: CPF.navy } },
          { text: cortar(txtPorque, 230), options: { color: CPF.ink } }
        ],
        { x: 0.68, y: 5.93, w: 11.98, h: 0.42, fontSize: 9, valign: 'top', fontFace: FUENTE }
      );
      const recTxt = f.recomendacion || f.dictamenFrase || 'Mantener en seguimiento operativo.';
      const sapPie = limpiarTextoXml(`   |   AVISO: ${f.aviso || '—'}   |   OM: ${f.om || '—'}`);
      sf.addText(
        [
          { text: 'Acción: ', options: { bold: true, color: CPF.red } },
          { text: cortar(recTxt, 160), options: { color: CPF.navy, bold: true } },
          { text: sapPie, options: { color: CPF.muted, bold: true } }
        ],
        { x: 0.68, y: 6.4, w: 11.98, h: 0.36, fontSize: 9, valign: 'top', fontFace: FUENTE }
      );
    });
  } else {
    // Respaldo de compatibilidad si solo se entregan graficosRuf
    const listaRuf = Array.isArray(opciones.graficosRuf) ? opciones.graficosRuf : [];
    listaRuf.forEach((g) => {
      const sr = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
      encabezadoLamina(sr, plantaLabel, 'RUF / RUL', `${g.mh}${g.area ? ` · ${cortar(g.area, 28)}` : ''}`, logoHref);
      sr.addShape('roundRect', { x: 0.5, y: 1.32, w: 8.35, h: 5.2, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
      const desdeRufEf = g.corteDesdeIso && (!desdeIso || g.corteDesdeIso > desdeIso) ? g.corteDesdeIso : desdeIso;
      const etiqRuf = g.corteTexto || ventanaTxt;
      const ptsValidos = filtrarPuntosVentana(g.puntos, { desdeIso: desdeRufEf, hastaIso }).filter((pt) => pt && Number.isFinite(Number(pt.val)));
      if (ptsValidos.length >= 2 && pptx.ChartType && pptx.ChartType.line) {
        const labels = ptsValidos.map((pt, i) => limpiarTextoXml(pt.fechaCL) || String(i + 1));
        const vals = ptsValidos.map((pt) => Number(pt.val));
        const limA = g.bc != null && Number.isFinite(Number(g.bc)) && Number(g.bc) > 0 ? Number(g.bc) : null;
        const limC = g.cd != null && Number.isFinite(Number(g.cd)) && Number(g.cd) > 0 ? Number(g.cd) : null;
        const maxVal = Math.max(...vals, limC || 0, limA || 0, 1);
        const series = [{ name: limpiarTextoXml(`Vibración máx. (${g.unidad || 'mm/s'})`), labels, values: vals }];
        const colors = [CPF.navy];
        if (limA !== null) {
          series.push({ name: limpiarTextoXml(`Alerta B/C (${numCL(limA, 1)})`), labels, values: labels.map(() => limA) });
          colors.push(SEV_HEX.ALERTA);
        }
        if (limC !== null) {
          series.push({ name: limpiarTextoXml(`Crítico C/D (${numCL(limC, 1)})`), labels, values: labels.map(() => limC) });
          colors.push(CPF.red);
        }
        sr.addChart(pptx.ChartType.line, series, {
          x: 0.7, y: 1.5, w: 7.95, h: 4.82, chartColors: colors, lineSize: 3, lineDataSymbolSize: 6,
          showLegend: true, legendPos: 'b', valAxisMinVal: 0, valAxisMaxVal: Math.max(1, Math.ceil(maxVal * 1.18)),
          catAxisLabelFontSize: 9, valGridLine: { color: CPF.border, size: 1 },
          showTitle: true, title: limpiarTextoXml(`Tendencia ${g.fuenteSerie || 'vibración global'} vs. límites ISO (${etiqRuf})`),
          titleFontSize: 12, titleColor: CPF.navy
        });
      }
      const rx = 9.1; const rw = 3.73; const zonaCol = SEV_HEX[String(g.zona || '').toUpperCase()] || CPF.navy;
      sr.addShape('roundRect', { x: rx, y: 1.32, w: rw, h: 5.2, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
      sr.addText(g.ultimoVal != null && Number.isFinite(Number(g.ultimoVal)) ? `${numCL(g.ultimoVal, 2)} ${g.unidad || 'mm/s'}` : 'Sin dato', {
        x: rx + 0.24, y: 1.88, w: rw - 0.48, h: 0.58, fontSize: 23, bold: true, color: zonaCol, fontFace: FUENTE
      });
      sr.addText(limpiarTextoXml(g.rulTexto || 'Sin estimación'), {
        x: rx + 0.24, y: 3.52, w: rw - 0.48, h: 0.65, fontSize: 16, bold: true, color: CPF.navy, valign: 'top', fontFace: FUENTE
      });
    });
  }

  // ------------------------------------------------------------------ 7. Evidencia fotográfica (espejo Tremor + ISA-101, 100% del texto sin recortes)
  const limpiarBloqueTexto = (s) => limpiarTextoXml(s)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((ln) => ln.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const estimarLineasTexto = (texto, anchoPulg, fontSizePt) => {
    const t = limpiarBloqueTexto(texto);
    if (!t) return 1;
    const cpl = Math.max(18, Math.floor((anchoPulg * 72) / (fontSizePt * 0.56)));
    return t.split('\n').reduce((acc, parrafo) => {
      const p = parrafo.trim();
      if (!p) return acc + 1;
      const palabras = p.split(/\s+/);
      let lineas = 1;
      let col = 0;
      for (const pal of palabras) {
        const l = pal.length;
        if (col === 0) {
          if (l > cpl) {
            lineas += Math.ceil(l / cpl) - 1;
            col = l % cpl || cpl;
          } else {
            col = l;
          }
        } else if (col + 1 + l <= cpl) {
          col += 1 + l;
        } else {
          lineas += 1;
          if (l > cpl) {
            lineas += Math.ceil(l / cpl) - 1;
            col = l % cpl || cpl;
          } else {
            col = l;
          }
        }
      }
      return acc + lineas;
    }, 0);
  };

  const altoBloque = (lineas, fs) => Math.max(0.24, Math.ceil((lineas * ((fs * 1.24) / 72) + 0.08) * 100) / 100);

  const calcularLayoutEvidencia2Up = (titTxt, anaTxt, recTxt) => {
    const tw = 5.52;
    const presupuesto = 4.02;
    const presets = [
      { fsTit: 10, fsAna: 10, fsRec: 9 },
      { fsTit: 9, fsAna: 9, fsRec: 9 },
      { fsTit: 9, fsAna: 8, fsRec: 8 },
      { fsTit: 8, fsAna: 8, fsRec: 8 }
    ];
    for (const p of presets) {
      const hTit = altoBloque(estimarLineasTexto(`Título: ${titTxt}`, tw, p.fsTit), p.fsTit);
      const hAna = altoBloque(estimarLineasTexto(`Análisis: ${anaTxt}`, tw, p.fsAna), p.fsAna);
      const hRec = altoBloque(estimarLineasTexto(`Recomendación: ${recTxt}`, tw, p.fsRec), p.fsRec);
      const fhLibre = presupuesto - hTit - hAna - hRec;
      if (fhLibre >= 1.15) {
        const fh = Math.min(1.88, Math.round(fhLibre * 100) / 100);
        return { cabe: true, fullWidth: false, ...p, hTit, hAna, hRec, fh };
      }
    }
    return { cabe: false, fullWidth: true };
  };

  const calcularLayoutEvidenciaFull = (titTxt, anaTxt, recTxt) => {
    const tw = 6.57;
    const presupuesto = 3.66;
    const presets = [
      { fsTit: 10, fsAna: 10, fsRec: 10 },
      { fsTit: 10, fsAna: 9, fsRec: 9 },
      { fsTit: 9, fsAna: 8, fsRec: 8 },
      { fsTit: 8, fsAna: 7, fsRec: 7 }
    ];
    for (const p of presets) {
      const hTit = altoBloque(estimarLineasTexto(`Título: ${titTxt}`, tw, p.fsTit), p.fsTit);
      const hAna = altoBloque(estimarLineasTexto(`Análisis: ${anaTxt}`, tw, p.fsAna), p.fsAna);
      const hRec = altoBloque(estimarLineasTexto(`Recomendación: ${recTxt}`, tw, p.fsRec), p.fsRec);
      if (hTit + hAna + hRec <= presupuesto) {
        return { ...p, hTit, hAna, hRec };
      }
    }
    const base = { fsTit: 8, fsAna: 7, fsRec: 7 };
    const hTit0 = altoBloque(estimarLineasTexto(`Título: ${titTxt}`, tw, base.fsTit), base.fsTit);
    const hAna0 = altoBloque(estimarLineasTexto(`Análisis: ${anaTxt}`, tw, base.fsAna), base.fsAna);
    const hRec0 = altoBloque(estimarLineasTexto(`Recomendación: ${recTxt}`, tw, base.fsRec), base.fsRec);
    const escala = presupuesto / Math.max(presupuesto, hTit0 + hAna0 + hRec0);
    return {
      ...base,
      hTit: Math.max(0.32, Math.round(hTit0 * escala * 100) / 100),
      hAna: Math.max(0.6, Math.round(hAna0 * escala * 100) / 100),
      hRec: Math.max(0.45, Math.round(hRec0 * escala * 100) / 100)
    };
  };

  const listaConFoto = (Array.isArray(r.hallazgosConFoto) ? r.hallazgosConFoto : [])
    .map((h) => {
      const imgs = (Array.isArray(h.fotos) ? h.fotos : [])
        .map((src) => (fotosMap ? fotosMap[src] : src))
        .filter((img) => {
          if (!img) return false;
          if (typeof img === 'object') return typeof img.data === 'string' && img.data.startsWith('data:image/');
          return typeof img === 'string' && img.length > 0 && (!fotosMap || img.startsWith('data:image/'));
        })
        .slice(0, 2);
      const titTxt = limpiarBloqueTexto([h.componente || '', h.tecnica || ''].filter(Boolean).join(' · ') || 'Hallazgo operativo');
      const anaTxt = limpiarBloqueTexto(h.descripcion || 'Sin análisis registrado.');
      const recTxt = limpiarBloqueTexto(h.recomendacion || 'Mantener en seguimiento operativo.');
      const layout2 = calcularLayoutEvidencia2Up(titTxt, anaTxt, recTxt);
      return { ...h, imgs, titTxt, anaTxt, recTxt, layout2 };
    })
    .filter((h) => h.imgs.length > 0);

  const paginasFoto = [];
  let cola2Up = [];
  for (const item of listaConFoto) {
    if (item.layout2.cabe) {
      cola2Up.push(item);
      if (cola2Up.length === 2) {
        paginasFoto.push({ fullWidth: false, items: cola2Up });
        cola2Up = [];
      }
    } else {
      if (cola2Up.length) {
        paginasFoto.push({ fullWidth: false, items: cola2Up });
        cola2Up = [];
      }
      paginasFoto.push({ fullWidth: true, items: [item] });
    }
  }
  if (cola2Up.length) paginasFoto.push({ fullWidth: false, items: cola2Up });

  const pintarCabeceraTarjeta = (sf, h, x, y, cw) => {
    const sevCol = SEV_HEX[h.severidad] || CPF.muted;
    const sevSoft = SEV_SOFT[h.severidad] || SEV_SOFT.SIN_DATO;
    sf.addShape('roundRect', { x, y, w: cw, h: 5.56, fill: { color: CPF.white }, line: { color: CPF.border, width: 1 }, rectRadius: 0.08 });
    sf.addShape('rect', { x, y, w: 0.1, h: 5.56, fill: { color: sevCol } });

    const sevLbl = limpiarTextoXml(String(h.etiquetaSeveridad || h.severidad).toUpperCase());
    sf.addShape('roundRect', { x: x + 0.24, y: y + 0.16, w: 1.48, h: 0.26, fill: { color: sevSoft.bg }, line: { color: sevSoft.border, width: 1 }, rectRadius: 0.12 });
    sf.addText(sevLbl, {
      x: x + 0.24, y: y + 0.17, w: 1.48, h: 0.24, align: 'center', fontSize: 9, bold: true, color: sevSoft.fg, fontFace: FUENTE
    });
    if (h.esNuevoSemana) {
      sf.addShape('roundRect', { x: x + 1.82, y: y + 0.16, w: 0.88, h: 0.26, fill: { color: CPF.accent }, rectRadius: 0.12 });
      sf.addText('NUEVO', {
        x: x + 1.82, y: y + 0.17, w: 0.88, h: 0.24, align: 'center', fontSize: 8, bold: true, color: CPF.white, fontFace: FUENTE
      });
    }
    const metaFecha = [h.fechaCL || '—', h.diasAbierto != null ? `${h.diasAbierto} d abierto` : ''].filter(Boolean).join(' · ');
    sf.addText(limpiarTextoXml(metaFecha), {
      x: x + cw - 2.32, y: y + 0.17, w: 2.1, h: 0.24, align: 'right', fontSize: 9, color: CPF.muted, fontFace: FUENTE
    });

    sf.addText(limpiarTextoXml(h.mh) || '—', {
      x: x + 0.24, y: y + 0.48, w: 2.1, h: 0.34, fontSize: 15, bold: true, color: CPF.ink, fontFace: FUENTE
    });
    sf.addText(limpiarTextoXml(h.area || 'SIN ÁREA').toUpperCase(), {
      x: x + 2.3, y: y + 0.54, w: cw - 2.54, h: 0.24, align: 'right', fontSize: 10, bold: true, color: CPF.accentText, fontFace: FUENTE
    });
  };

  paginasFoto.forEach((pagina, idx) => {
    const sf = pptx.addSlide({ masterName: 'CPF_AMENAZAS' });
    const suf = paginasFoto.length > 1 ? ` (${idx + 1}/${paginasFoto.length})` : '';
    encabezadoLamina(sf, plantaLabel, 'Evidencia', `Hallazgos con foto${suf}`, logoHref);

    if (pagina.fullWidth) {
      const h = pagina.items[0];
      const x = 0.5;
      const y = 1.24;
      const cw = 12.33;
      const ch = 5.56;
      pintarCabeceraTarjeta(sf, h, x, y, cw);
      sf.addShape('rect', { x: x + 0.24, y: y + 0.86, w: cw - 0.48, h: 0.02, fill: { color: CPF.border } });

      // Columna izquierda: 1 o 2 fotos grandes
      const fx = x + 0.24;
      const fy = y + 0.98;
      const fw = 5.05;
      const fh = 4.34;
      sf.addShape('rect', { x: fx, y: fy, w: fw, h: fh, fill: { color: CPF.canvas }, line: { color: CPF.border, width: 1 } });
      if (h.imgs.length === 1) {
        const opt = opcionesImagenPptx(h.imgs[0], fx + 0.08, fy + 0.08, fw - 0.16, fh - 0.16, !fotosMap);
        if (opt) { try { sf.addImage(opt); } catch (_) {} }
      } else {
        const ih = (fh - 0.24) / 2;
        const opt1 = opcionesImagenPptx(h.imgs[0], fx + 0.08, fy + 0.08, fw - 0.16, ih, !fotosMap);
        const opt2 = opcionesImagenPptx(h.imgs[1], fx + 0.08, fy + 0.16 + ih, fw - 0.16, ih, !fotosMap);
        if (opt1) { try { sf.addImage(opt1); } catch (_) {} }
        if (opt2) { try { sf.addImage(opt2); } catch (_) {} }
      }

      // Columna derecha: Título, Análisis y Recomendación 100% completos + AVISO / OM
      const rx = x + 5.52;
      const tw = 6.57;
      const lay = calcularLayoutEvidenciaFull(h.titTxt, h.anaTxt, h.recTxt);
      let cy = y + 0.98;

      sf.addText(
        [
          { text: 'Título: ', options: { bold: true, color: CPF.ink } },
          { text: h.titTxt, options: { bold: true, color: CPF.inkSoft } }
        ],
        { x: rx, y: cy, w: tw, h: lay.hTit, fontSize: lay.fsTit, valign: 'top', fontFace: FUENTE }
      );
      cy += lay.hTit + 0.1;

      const pieH = lay.hRec + 0.44;
      const hAnaReal = Math.max(0.5, y + ch - 0.22 - pieH - 0.12 - cy);
      sf.addText(
        [
          { text: 'Análisis: ', options: { bold: true, color: CPF.accentText } },
          { text: h.anaTxt, options: { color: CPF.inkSoft } }
        ],
        { x: rx, y: cy, w: tw, h: hAnaReal, fontSize: lay.fsAna, valign: 'top', fontFace: FUENTE }
      );

      const ry = y + ch - 0.22 - pieH;
      sf.addShape('roundRect', { x: rx, y: ry, w: tw, h: pieH, fill: { color: CPF.surfaceSoft }, line: { color: CPF.border, width: 1 }, rectRadius: 0.06 });
      sf.addText(
        [
          { text: 'Recomendación: ', options: { bold: true, color: CPF.ink } },
          { text: h.recTxt, options: { color: CPF.inkSoft } }
        ],
        { x: rx + 0.14, y: ry + 0.08, w: tw - 0.28, h: lay.hRec, fontSize: lay.fsRec, valign: 'top', fontFace: FUENTE }
      );
      const metaSap = limpiarTextoXml([`AVISO: ${h.aviso || '—'}`, `OM: ${h.om || '—'}`].join('   ·   '));
      sf.addText(metaSap, {
        x: rx + 0.14, y: ry + pieH - 0.3, w: tw - 0.28, h: 0.24, fontSize: 9, bold: true, color: CPF.accentText, fontFace: FUENTE
      });
      return;
    }

    pagina.items.forEach((h, col) => {
      const x = 0.5 + col * 6.33;
      const y = 1.24;
      const cw = 6.0;
      const ch = 5.56;
      const lay = h.layout2;
      pintarCabeceraTarjeta(sf, h, x, y, cw);

      // Título completo (sin cortar)
      const ty = y + 0.86;
      sf.addText(
        [
          { text: 'Título: ', options: { bold: true, color: CPF.ink } },
          { text: h.titTxt, options: { bold: true, color: CPF.inkSoft } }
        ],
        { x: x + 0.24, y: ty, w: cw - 0.48, h: lay.hTit, fontSize: lay.fsTit, valign: 'top', fontFace: FUENTE }
      );
      sf.addShape('rect', { x: x + 0.24, y: ty + lay.hTit + 0.02, w: cw - 0.48, h: 0.02, fill: { color: CPF.border } });

      // Marco de fotos adaptable (1 grande o 2 lado a lado)
      const fy = ty + lay.hTit + 0.08;
      const fh = lay.fh;
      sf.addShape('rect', { x: x + 0.24, y: fy, w: cw - 0.48, h: fh, fill: { color: CPF.canvas }, line: { color: CPF.border, width: 1 } });
      if (h.imgs.length === 1) {
        const opt = opcionesImagenPptx(h.imgs[0], x + 0.3, fy + 0.05, cw - 0.6, fh - 0.1, !fotosMap);
        if (opt) { try { sf.addImage(opt); } catch (_) {} }
      } else {
        const iw = (cw - 0.68) / 2;
        const opt1 = opcionesImagenPptx(h.imgs[0], x + 0.3, fy + 0.05, iw, fh - 0.1, !fotosMap);
        const opt2 = opcionesImagenPptx(h.imgs[1], x + 0.38 + iw, fy + 0.05, iw, fh - 0.1, !fotosMap);
        if (opt1) { try { sf.addImage(opt1); } catch (_) {} }
        if (opt2) { try { sf.addImage(opt2); } catch (_) {} }
      }

      // Análisis completo (sin recorte)
      const pieH = Math.max(0.72, lay.hRec + 0.4);
      const ry = y + ch - pieH;
      const ay = fy + fh + 0.08;
      const ah = Math.max(0.32, ry - ay - 0.06);
      sf.addText(
        [
          { text: 'Análisis: ', options: { bold: true, color: CPF.accentText } },
          { text: h.anaTxt, options: { color: CPF.inkSoft } }
        ],
        { x: x + 0.24, y: ay, w: cw - 0.48, h: ah, fontSize: lay.fsAna, valign: 'top', fontFace: FUENTE }
      );

      // Pie Tremor: recomendación completa + trazabilidad SAP (sin próxima medición interna)
      sf.addShape('roundRect', { x: x + 0.1, y: ry, w: cw - 0.12, h: pieH, fill: { color: CPF.surfaceSoft }, rectRadius: 0.05 });
      sf.addShape('rect', { x: x + 0.1, y: ry, w: cw - 0.12, h: 0.02, fill: { color: CPF.border } });
      sf.addText(
        [
          { text: 'Recomendación: ', options: { bold: true, color: CPF.ink } },
          { text: h.recTxt, options: { color: CPF.inkSoft } }
        ],
        { x: x + 0.24, y: ry + 0.08, w: cw - 0.48, h: lay.hRec, fontSize: lay.fsRec, valign: 'top', fontFace: FUENTE }
      );
      const metaSap = limpiarTextoXml([`AVISO: ${h.aviso || '—'}`, `OM: ${h.om || '—'}`].join('   ·   '));
      sf.addText(metaSap, {
        x: x + 0.24, y: ry + pieH - 0.28, w: cw - 0.48, h: 0.24, fontSize: 9, bold: true, color: CPF.accentText, fontFace: FUENTE
      });
    });
  });

  return pptx;
}

/**
 * Convierte una imagen (URL o data URL) a `{ data, wPx, hPx }` optimizado para incrustar en PPTX.
 * Devuelve null si falla CORS o tiempo de espera sin interrumpir la descarga.
 */
async function prepararImagenPptx(src, { maxAncho = 960, formato = 'image/jpeg', calidad = 0.82 } = {}) {
  if (!src || typeof src !== 'string') return null;
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return src.startsWith('data:image/') ? { data: src, wPx: 0, hPx: 0 } : null;
  }
  return new Promise((resolve) => {
    let terminado = false;
    const fin = (val) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => fin(src.startsWith('data:image/') ? { data: src, wPx: 0, hPx: 0 } : null), 6000);
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w0 = img.naturalWidth || img.width || 0;
        const h0 = img.naturalHeight || img.height || 0;
        if (!w0 || !h0) { fin(null); return; }
        const esc = Math.min(1, maxAncho / w0);
        const w = Math.max(1, Math.round(w0 * esc));
        const h = Math.max(1, Math.round(h0 * esc));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) { fin(src.startsWith('data:image/') ? { data: src, wPx: w0, hPx: h0 } : null); return; }
        if (formato === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        fin({ data: canvas.toDataURL(formato, calidad), wPx: w, hPx: h });
      } catch (_) {
        fin(src.startsWith('data:image/') ? { data: src, wPx: 0, hPx: 0 } : null);
      }
    };
    img.onerror = () => fin(null);
    img.src = src;
  });
}

async function safeGet(ruta) {
  try {
    const snap = await get(ref(db, ruta));
    return snap.exists() ? snap.val() : null;
  } catch (_) {
    return null;
  }
}

async function safeQueryEq(nodo, campo, valor) {
  try {
    const snap = await get(query(ref(db, nodo), orderByChild(campo), equalTo(valor)));
    return snap.exists() ? snap.val() : null;
  } catch (_) {
    return null;
  }
}

function esActivoCriticoToken(act) {
  if (!act || typeof act !== 'object') return false;
  const cands = [act.criticidad, act.criticidadActual, act.criticidadGlobal, act.estado];
  return cands.some((v) => /^(CRITIC[OA]|ROJO|ZONA[_\s-]?D|D|ALARMA|EMERGENCIA)$/i.test(String(v || '').trim()));
}

/**
 * Reúne los principales candidatos críticos cruzando hallazgos críticos/alerta
 * con activos marcados en estado CRÍTICO en `activos_criticos`.
 */
function seleccionarCandidatosCriticos(resumen, activos, maxCandidatos = 16) {
  const mapa = new Map();
  (resumen.porEquipoCritico || []).forEach((e) => {
    if (!e || !e.mh || !(e.hoy > 0)) return;
    mapa.set(e.mh, { mh: e.mh, area: e.area || '', critico: e.critico || 0, alerta: e.alerta || 0, activoCritico: false });
  });
  Object.entries(activos || {}).forEach(([k, val]) => {
    const mh = String(k || '').trim().toUpperCase();
    if (!/^MH\d{3,6}[A-Z]?$/.test(mh)) return;
    if (!esActivoCriticoToken(val)) return;
    if (mapa.has(mh)) {
      mapa.get(mh).activoCritico = true;
    } else {
      mapa.set(mh, { mh, area: resolverAreaEquipo(mh, activos || {}) || '', critico: 0, alerta: 0, activoCritico: true });
    }
  });
  return Array.from(mapa.values())
    .sort((a, b) =>
      ((b.critico > 0 || b.activoCritico) ? 1 : 0) - ((a.critico > 0 || a.activoCritico) ? 1 : 0) ||
      b.critico - a.critico ||
      b.alerta - a.alerta ||
      a.mh.localeCompare(b.mh)
    )
    .slice(0, maxCandidatos);
}

/**
 * Lee y evalúa 360° (solo lectura) los equipos críticos: vibración ISO,
 * tribología/aceite, índice de salud, dictamen, RUL, anomalía Dynamox y
 * seguimientos post-cambio (4 mediciones). Devuelve el Top 12 por riesgo real.
 */
async function construirFichas360Criticos(resumen, hallazgos, activos, { desdeIso = '', hastaIso = '' } = {}) {
  const col = (CONFIG_PLANTA && CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
  const nodoTag = col.medicionesTag || 'moncon_mediciones_tag_v1';
  const nodoDyn = col.dynamoxLecturasV2 || 'dynamox_lecturas_v2';
  const nodoOil = col.analisisAceite || 'moncon_analisis_aceite_v1';
  const nodoOilV2 = col.aceiteMuestrasV2 || 'aceite_muestras_v2';
  const nodoCiclo = col.ciclosConfig || 'moncon_ciclos_config_v3';
  const nodoRul = col.rufRul || 'moncon_ruf_rul_v1';
  const nodoSapV2 = col.sapOrdenesV2 || 'sap_ordenes_v2';
  const nodoFichas = col.fichasEquipo || 'moncon_fichas_equipo_v1';

  const candidatos = seleccionarCandidatosCriticos(resumen, activos, 16);
  if (!candidatos.length) return [];

  const listaHall = Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || {});
  const hallConFotoPorMh = new Map();
  (resumen.hallazgosConFoto || []).forEach((h) => {
    if (h && h.mh && !hallConFotoPorMh.has(h.mh)) hallConFotoPorMh.set(h.mh, h);
  });

  const resultados = await Promise.all(candidatos.map(async (cand) => {
    const mh = cand.mh;
    const dynQueries = [
      safeQueryEq(nodoDyn, 'equipo', mh),
      ...variantesCodigoEquipo(mh).map((v) => safeQueryEq(nodoDyn, 'tagEquipo', v))
    ];
    const [cicloCfg, vibRaw, dynParts, oilRaw, oilV2Raw, rulRaw, sapV2Raw, predRaw, intervRaw] = await Promise.all([
      safeGet(`${nodoCiclo}/${mh}`),
      safeGet(`${nodoTag}/${mh}`),
      Promise.all(dynQueries),
      safeGet(`${nodoOil}/${mh}`),
      safeQueryEq(nodoOilV2, 'mh', mh),
      safeGet(`${nodoRul}/${mh}`),
      safeQueryEq(nodoSapV2, 'tagEquipo', mh),
      safeGet(`resultados_predictivos_v1/${mh}`),
      safeGet(`${nodoFichas}/intervenciones/${mh}`)
    ]);

    const dynRaw = Object.assign({}, ...dynParts.filter(Boolean));
    const datos = ensamblarDatosEquipo360(mh, {
      activos, cicloCfg, vibRaw, dynRaw, oilRaw, oilV2Raw, rulRaw, sapV2Raw, predRaw, hallazgosTodos: listaHall, intervRaw
    });
    const datosVentana = aplicarCortesIntervencionDatos360(filtrarDatos360Ventana(datos, { desdeIso, hastaIso }), { hastaIso });
    const cortes = datosVentana.cortesReinicio || { vibraciones: null, aceite: null };
    const corteVibIso = cortes.vibraciones && (!desdeIso || cortes.vibraciones.fecha > desdeIso) ? cortes.vibraciones.fecha : desdeIso;
    const corteOilIso = cortes.aceite && (!desdeIso || cortes.aceite.fecha > desdeIso) ? cortes.aceite.fecha : desdeIso;
    const eval360 = evaluarEquipo360(datosVentana, { aplicarIntervenciones: false });
    const limIso = eval360.limites || limitesVibracionEquipo((activos && activos[mh]) || {}, { grupo: 'auto', soporte: 'auto' });
    const limiteFn = (s) => limiteDefectoSerie(s, limIso.cd);

    const series = eval360.series || buildCrossSeries(datosVentana.vibRecords || [], datosVentana.oilComponents || {});
    const gVib = series.find((s) => s.id === 'VIB::__GLOBAL_MAX__')
      || series.find((s) => s.source === 'vib' && s.unit === 'mm/s')
      || null;
    const vibPts = gVib ? filtrarPuntosVentana(puntosOrdenados(gVib.points), { desdeIso: corteVibIso, hastaIso }).slice(-12) : [];

    const rankedOil = enrichAndSortSeries(series, 2, limiteFn).filter((x) => x.series.source === 'oil' && !x.isMetaOrAdd);
    const oilTop = rankedOil[0] || null;
    const oilPts = oilTop ? filtrarPuntosVentana(puntosOrdenados(oilTop.series.points), { desdeIso: corteOilIso, hastaIso }).slice(-12) : [];
    const oilLabel = oilTop ? String(oilTop.series.label || '').replace(/^\[ACEITE[^\]]*\]\s*/i, '').trim() : '';

    const vibUltimo = vibPts.length ? Number(vibPts[vibPts.length - 1].val) : eval360.vibracion.maxVib;
    const evVib = vibUltimo != null ? evaluarVibracionConLimites(vibUltimo, limIso) : null;

    let rulCorto = 'Sin estimación';
    let prob30 = null;
    if (eval360.rul.rango) {
      rulCorto = textoRangoRulCorto(eval360.rul.rango);
      prob30 = eval360.rul.rango.prob30;
    } else if (eval360.rul.ganador) {
      const g = eval360.rul.ganador;
      const src = eval360.rul.fuenteGanador === 'oil' ? 'Aceite' : 'Vib.';
      if (g.superado || g.yaCruzo) rulCorto = `0 d (${src})`;
      else if (g.estable || g.dias === null) rulCorto = `Estable (${src})`;
      else rulCorto = `~${g.dias} d (${src})`;
    }
    const pendienteTexto = eval360.rul.vibracion && Number.isFinite(eval360.rul.vibracion.slope)
      ? `Pend.: ${eval360.rul.vibracion.slope >= 0 ? '+' : ''}${numCL(eval360.rul.vibracion.slope, 3)} mm/s/d`
      : '';

    // Seguimiento post-cambio (4 mediciones) dentro de la ventana de 6 meses
    let seguimientoTexto = '';
    if (intervRaw && typeof intervRaw === 'object') {
      const intervFiltradas = {};
      Object.entries(intervRaw).forEach(([k, val]) => {
        if (!val || typeof val !== 'object') return;
        const fInt = val.fecha || val.fechaIntervencion || val.fechaIso || val.createdAt;
        if (!desdeIso && !hastaIso) {
          intervFiltradas[k] = val;
        } else if (fInt && estaEnVentanaIso(fInt, desdeIso, hastaIso)) {
          intervFiltradas[k] = val;
        }
      });
      if (Object.keys(intervFiltradas).length > 0) {
        const fechasVib = extraerFechasMedicionesVib(vibRaw).filter((f) => estaEnVentanaIso(f, desdeIso, hastaIso));
        const fechasAceite = extraerFechasMedicionesAceite(oilRaw).filter((f) => estaEnVentanaIso(f, desdeIso, hastaIso));
        const segRes = evaluarIntervencionesEquipo(intervFiltradas, { fechasVib, fechasAceite });
        const seg = segRes.emergentesActivos[0] || segRes.listosParaCerrar[0] || null;
        if (seg) {
          const nom = seg.intervencion && (seg.intervencion.tipoEtiqueta || seg.intervencion.componente || 'Post-cambio');
          seguimientoTexto = `${nom} · med. ${seg.realizadas}/${seg.meta}`;
        }
      }
    }

    const hFoto = hallConFotoPorMh.get(mh) || null;
    const hAct = (eval360.hallazgos && eval360.hallazgos.criticos && eval360.hallazgos.criticos[0])
      || (eval360.hallazgos && eval360.hallazgos.activos && eval360.hallazgos.activos[0])
      || null;
    const aviso = (hFoto && hFoto.aviso) || (hAct && (hAct.aviso || hAct.numeroAviso)) || '';
    const om = (hFoto && hFoto.om) || (hAct && (hAct.om || hAct.numeroOrden)) || '';

    const motivosDictamen = (eval360.decision && Array.isArray(eval360.decision.factores) ? eval360.decision.factores : [])
      .slice(0, 3)
      .map((x) => x.motivo || x.detalle || '')
      .filter(Boolean);
    const factoresSalud = (eval360.salud && Array.isArray(eval360.salud.factores) ? eval360.salud.factores : [])
      .slice(0, 2)
      .map((x) => `${x.factor} (${x.puntos})`);

    return {
      mh,
      area: cand.area || resolverAreaEquipo(mh, activos || {}) || '',
      critico: cand.critico || 0,
      alerta: cand.alerta || 0,
      saludScore: eval360.salud ? eval360.salud.score : null,
      saludBanda: eval360.salud ? eval360.salud.banda : '',
      factoresSalud,
      dictamenCodigo: (eval360.decision && eval360.decision.codigo) || 'SIN_BASE',
      dictamenFrase: (eval360.decision && eval360.decision.frase) || '',
      motivosDictamen,
      diasGanador: Number.isFinite(eval360.rul.diasGanador) ? eval360.rul.diasGanador : Infinity,
      diasSinMedir: eval360.ciclo ? eval360.ciclo.diasSinMedir : null,
      vibUnidad: (gVib && gVib.unit) || 'mm/s',
      vibUltimo,
      vibNivel: evVib ? evVib.nivel : (eval360.vibracion.nivel || 'SIN_DATO'),
      vibZonaCorta: evVib && evVib.zona ? `Z${evVib.zona}` : '',
      vibZonaLabel: evVib ? (evVib.zona ? `Zona ${evVib.zona} · ${evVib.etiqueta}` : evVib.etiqueta) : '',
      vibPuntos: vibPts.filter((pt) => pt && Number.isFinite(Number(pt.val))).map((pt) => ({ fechaCL: fechaCL(pt.fechaIso), val: Math.round(Number(pt.val) * 100) / 100 })),
      bc: limIso.bc,
      cd: limIso.cd,
      norma: limIso.norma,
      maxTemp: eval360.vibracion.maxTemp,
      maxCf: eval360.vibracion.maxCf,
      aceiteNivel: eval360.aceite.nivel || 'SIN_DATO',
      aceiteLabel: oilLabel,
      aceiteUnidad: oilTop ? (oilTop.series.unit || '') : '',
      aceiteLimite: oilTop ? oilTop.lim : null,
      aceiteResumen: oilTop ? `${cortar(oilLabel, 14)}: ${numCL(oilTop.last ? oilTop.last.val : null, 1)}` : '',
      aceitePuntos: oilPts.filter((pt) => pt && Number.isFinite(Number(pt.val))).map((pt) => ({ fechaCL: fechaCL(pt.fechaIso), val: Math.round(Number(pt.val) * 100) / 100 })),
      rulCorto,
      prob30,
      pendienteTexto,
      anomaliaTexto: eval360.anomalia ? textoAnomaliaCorto(eval360.anomalia) : '',
      seguimientoTexto,
      fotoSrc: (hFoto && hFoto.fotos && hFoto.fotos[0]) || '',
      hallazgoDesc: (hFoto && hFoto.descripcion) || (hAct && (hAct.descripcion || hAct.sintoma)) || '',
      recomendacion: (hFoto && hFoto.recomendacion) || (hAct && (hAct.recomendacion || hAct.accion)) || '',
      corteVibIso: cortes.vibraciones ? cortes.vibraciones.fecha : '',
      corteOilIso: cortes.aceite ? cortes.aceite.fecha : '',
      corteVibTexto: textoCorteReinicio(cortes.vibraciones),
      corteOilTexto: textoCorteReinicio(cortes.aceite),
      aviso,
      om
    };
  }));

  const pesoDict = { INTERVENIR: 0, SEGUIMIENTO: 1, MONITOREO: 2, SIN_BASE: 3 };
  return resultados
    .sort((a, b) =>
      (pesoDict[a.dictamenCodigo] ?? 9) - (pesoDict[b.dictamenCodigo] ?? 9) ||
      (a.saludScore ?? 999) - (b.saludScore ?? 999) ||
      a.diasGanador - b.diasGanador ||
      b.critico - a.critico ||
      a.mh.localeCompare(b.mh)
    )
    .slice(0, 12);
}

/**
 * Descarga la presentación .pptx editable de Amenazas y Vulnerabilidades.
 * Solo lectura: si no recibe `hallazgos` o `activos`, los consulta con `get()`.
 * @param {{ hallazgos?: unknown, activos?: Record<string, any>, fechaCorte?: string, ventanaMeses?: number }} [opciones]
 */
export async function descargarPptxAmenazas(opciones = {}) {
  const col = (CONFIG_PLANTA && CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
  const nodoHall = col.hallazgos || 'moncon_hallazgos_v4';
  const nodoAct = col.activosCriticos || 'activos_criticos';
  const ventanaMeses = Math.min(VENTANA_MESES_PPTX, Math.max(1, Number(opciones.ventanaMeses) || VENTANA_MESES_PPTX));

  const tieneHall = opciones.hallazgos && (Array.isArray(opciones.hallazgos)
    ? opciones.hallazgos.length > 0
    : Object.keys(opciones.hallazgos).length > 0);
  const tieneAct = opciones.activos && Object.keys(opciones.activos).length > 0;

  const [PptxGenJS, hallazgos, activos] = await Promise.all([
    loadVendor('pptxgen'),
    tieneHall ? Promise.resolve(opciones.hallazgos) : get(ref(db, nodoHall)).then((s) => s.val() || {}),
    tieneAct ? Promise.resolve(opciones.activos) : get(ref(db, nodoAct)).then((s) => s.val() || {}).catch(() => ({}))
  ]);

  const resumen = resumirAmenazasSemanales(hallazgos, activos, { corteActualIso: opciones.fechaCorte, maxMeses: ventanaMeses });

  // Precargar logo PNG con transparencia, fotos de hallazgos y evaluación 360° Top 12 en paralelo (ventana ≤ 6 meses)
  const logoRaw = new URL('../assets/logo-cpf.png', import.meta.url).href;
  const srcsUnicos = Array.from(new Set(
    (resumen.hallazgosConFoto || []).flatMap((h) => (Array.isArray(h.fotos) ? h.fotos : []))
  ));
  const [logoData, fichas360, ...fotosData] = await Promise.all([
    prepararImagenPptx(logoRaw, { maxAncho: 900, formato: 'image/png', calidad: 1 }),
    construirFichas360Criticos(resumen, hallazgos, activos, { desdeIso: resumen.ventanaDesdeIso, hastaIso: resumen.corteActualIso }),
    ...srcsUnicos.map((src) => prepararImagenPptx(src, { maxAncho: 960, formato: 'image/jpeg', calidad: 0.82 }))
  ]);
  const fotosPorHallazgo = {};
  srcsUnicos.forEach((src, i) => {
    if (fotosData[i]) fotosPorHallazgo[src] = fotosData[i];
  });

  const pptx = armarPptxAmenazas(PptxGenJS, resumen, {
    logoHref: logoData || '',
    fotosPorHallazgo,
    fichas360,
    ventanaMeses
  });
  const fileName = nombreArchivoPdf('Amenazas-Vulnerabilidades', resumen.semanaPms).replace(/\.pdf$/, '.pptx');
  await pptx.writeFile({ fileName });
  return { fileName, resumen };
}
