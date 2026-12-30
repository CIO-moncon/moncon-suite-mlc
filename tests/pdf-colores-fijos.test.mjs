// El PDF "universal" sale con la misma paleta sin importar el tema abierto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { paletaPdf } from '../js/pdf-report.js';

test('PDF: paleta fija Tremor por defecto, aunque la página tenga otro tema', () => {
  const temaAzul = (n) => ({ '--mp-header-bg': '#0B2545', '--mp-accent': '#3b6e8f' })[n];
  const fija = paletaPdf(undefined, temaAzul);
  assert.deepEqual(fija, paletaPdf('fijos', temaAzul));
  assert.deepEqual(fija.navy, [17, 24, 39]);
  assert.deepEqual(fija.accent, [59, 130, 246]);
  assert.deepEqual(fija.skySoft, [209, 213, 219]);
  // Sólo con colores: 'pagina' sigue al tema.
  assert.deepEqual(paletaPdf('pagina', temaAzul).navy, [11, 37, 69]);
});

test('PDF: la portada usa el color de la franja (no un azul marino fijo)', () => {
  const src = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.doesNotMatch(src, /rgba\(11, 37, 69/);
  assert.match(src, /background\(COVER_H \/ PAGE_W, C\.navy\)/);
  assert.match(src, /const C = paletaPdf\(options\.colores\);/);
});

test('PDF: vista previa incluye conmutador Informe A4 / Presentación 16:9 y renderizador universal', () => {
  const src = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.match(src, /function renderCorporateDeckPdf\(/);
  assert.match(src, /data-pdf-formato="a4"/);
  assert.match(src, /data-pdf-formato="presentacion"/);
  assert.match(src, /Informe A4/);
  assert.match(src, /Presentación 16:9/);
  assert.match(src, /Resumen Ejecutivo/);
  assert.match(src, /drawDeckTable/);
  assert.match(src, /section\.image/);
  assert.match(src, /section\.gallery/);
  assert.match(src, /section\.paragraphs/);
  assert.match(src, /section\.timeline/);
  assert.match(src, /options\.firmas/);
});

test('PDF mensual Python, PPT y PDF JS: alineados a la paleta Tremor (#111827 / #3B82F6 / #F9FAFB)', () => {
  const py = fs.readFileSync('scripts/informe_mensual.py', 'utf8');
  assert.match(py, /"navy":\s*"#111827"/);
  assert.match(py, /"accent":\s*"#3B82F6"/);
  assert.match(py, /"soft":\s*"#F9FAFB"/);
  assert.doesNotMatch(py, /#0B1B6B|#CC181E/);
  const pdf = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.doesNotMatch(pdf, /#0B1B6B|#CC181E/);
  assert.doesNotMatch(pdf, /Contraportada 16:9/);
  const pptx = fs.readFileSync('js/amenazas-pptx.js', 'utf8');
  assert.doesNotMatch(pptx, /#0B1B6B|#CC181E/);
});

test('PDF: soporta hasta 8 KPIs en filas balanceadas (A4 y 16:9)', () => {
  const src = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.equal((src.match(/\.slice\(0, 8\)/g) || []).length, 2);
});

test('PDF Consolidado Control SAP: 6 KPIs, 3 gráficos en modo claro y detalle por OM', () => {
  const sap = fs.readFileSync('js/control-sap.js', 'utf8');
  for (const label of [
    '% Adherencia programa',
    'Consolidado vs prog.',
    'Adjuntos técnicos',
    'Cerrados (CTEC)',
    'Órdenes emergentes',
    'Bandeja REPROG'
  ]) {
    assert.ok(sap.includes(`label: '${label}'`), `Falta KPI ${label}`);
  }
  assert.match(sap, /function buildConsolidadoChartConfig\(/);
  assert.match(sap, /async function renderChartConfigToPdfImage\(/);
  assert.match(sap, /dark: false/);
  assert.match(sap, /Tendencia semanal y Pareto de desviaciones/);
  assert.match(sap, /Consolidado de ejecución · realizado programa \(OM 3\*\) \+ emergentes \(OM 2\*\) vs\. programado/);
  assert.match(sap, /tablaDetalleComoPantalla\(enPantalla\)/);
});
