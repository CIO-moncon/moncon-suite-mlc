import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';

const leer = (f) => fs.readFileSync(f, 'utf8');

test('mapa de calor: Leaflet.heat (BSD-2) bajo demanda, con SRI, y pesos por criticidad', () => {
  const vl = leer('js/vendor-loader.js');
  assert.match(vl, /leaflet\.heat@1\.0\.1\/dist\/leaflet-heat-global\.js/);
  assert.match(vl, /listo: \(\) => !!\(window\.L && window\.L\.heatLayer\)/);
  const mp = leer('js/mapa-planta.js');
  assert.match(mp, /const PESO_CALOR = \{ CRITICO: 1, ALERTA: 0\.6, NORMAL: 0\.15, DETENIDO: 0\.05 \}/);
  assert.match(mp, /renderHeatmap\(onThisLevel\)/);
  assert.match(marcadoPagina('mapa-planta.html'), /id="btnHeatmap" type="button" aria-pressed="false"/);
});

test('visor de fotos: PhotoSwipe (MIT) bajo demanda con SRI y respaldo al visor anterior', () => {
  const vl = leer('js/vendor-loader.js');
  assert.match(vl, /photoswipe@5\.4\.4\/dist\/umd\/photoswipe\.umd\.min\.js/);
  const visor = leer('js/visor-fotos.js');
  assert.match(visor, /loadVendor\('photoswipe'\)/);
  assert.match(visor, /return false;/);
  const h = leer('js/hallazgos.js');
  assert.match(h, /if \(await abrirVisorFotos\(fotos, inicio\)\) return;/);
  assert.doesNotMatch(h, /target="_blank" rel="noopener" class="block">\s*<img src="\$\{escapeHtml\(a\.url/);
  assert.match(leer('js/hallazgos-terreno-bridge.js'), /original\(id, \.\.\.resto\)/);
});

test('firma del inspector: signature_pad (MIT) bajo demanda, solo en el PDF y nunca en Firebase', () => {
  assert.match(leer('js/vendor-loader.js'), /signature_pad@5\.1\.10\/dist\/signature_pad\.umd\.min\.js/);
  const f = leer('js/firma-inspector.js');
  assert.doesNotMatch(f, /firebase|set\(|update\(|push\(/);
  assert.match(f, /loadVendor\('signaturePad'\)/);
  const om = leer('js/informes-om.js');
  assert.match(om, /emitOfficialPdf\(report, \{ firma: firmaParaPdf\(report\.analista\) \}\)/);
  assert.match(om, /firmas: firma \? \[firma\] : \[\]/);
  assert.match(leer('js/pdf-report.js'), /const firmas = \(options\.firmas \|\| \[\]\)\.filter/);
  assert.match(marcadoPagina('informes-om.html'), /id="firmaInspectorCanvas"/);
});

test('PDF de laboratorio de aceite: pdf.js (Apache-2.0) lee y cruza con las variables del componente sin grabar', async () => {
  const { extraerValoresDeTexto, normalizarFecha } = await import('../js/aceite-pdf.js');
  const vars = [
    { key: 'v0', name: 'Fierro (Fe) ppm' }, { key: 'v1', name: 'Cobre (Cu) ppm' },
    { key: 'v2', name: 'Silicio (Si) ppm' }, { key: 'v3', name: 'Viscosidad @100°C cSt' },
    { key: 'v4', name: 'Código ISO 4406' }, { key: 'v5', name: 'Partículas', sublabel: '>4' },
    { key: 'v6', name: 'Aluminio (Al) ppm' }
  ];
  const texto = 'Fecha de muestreo: 12/12/2026 N° Muestra: AB-12345\nHierro (Fe) 45 ppm\nCobre Cu 12\nSilicio Si <1\nViscosidad 100 °C 24,1 cSt\nPartículas >4 µm 12000\nISO 4406 21/19/16';
  const r = extraerValoresDeTexto(texto, vars);
  assert.deepEqual(r.valores, { v0: '45', v1: '12', v2: '<1', v3: '24.1', v4: '21/19/16', v5: '12000' });
  assert.equal(r.valores.v6, undefined, 'variable ausente no se inventa');
  assert.equal(r.meta.fecha, '2026-12-12');
  assert.equal(r.meta.muestraNro, 'AB-12345');
  assert.equal(normalizarFecha('2026/1/5'), '2026-01-05');
  const js = leer('js/analisis-aceite.js');
  const fn = js.slice(js.indexOf('async function leerPdfLaboratorio'), js.indexOf('async function handleExcelImport'));
  assert.doesNotMatch(fn, /\bset\(|\bupdate\(|\bpush\(ref/, 'leer el PDF no escribe en Firebase');
  assert.match(leer('js/vendor-loader.js'), /pdfjs-dist@3\.11\.174\/build\/pdf\.min\.js/);
});

test('presentación semanal: PptxGenJS (MIT) bajo demanda, solo lectura, datos por semana PMS', async () => {
  const core = await import('../js/presentacion-semanal-core.js');
  const sem = ['PMS49-2026', 'PMS50-2026'];
  const regs = [];
  sem.forEach((c, i) => {
    const p = core.periodoSemana(c);
    for (let k = 0; k < 4; k++) regs.push({ fp: p.desde, a: 'Molienda', e: `MH${k}`, ac: 'Vib', tp: 'Programada', r: k <= i + 1 ? 1 : 0 });
  });
  const d = core.datosSemana(regs, sem);
  assert.equal(d.periodo.code, 'PMS50-2026');
  assert.deepEqual(d.tendencia.map((t) => t.cumplimiento), [0.5, 0.75]);
  const h = core.resumirHallazgos({ a: { estado: 'ACTIVO', severidad: 'ALTA', fechaDeteccion: '2026-12-01' }, b: { estado: 'ACTIVO', severidad: 'CRITICA', fechaDeteccion: '2026-12-10' }, c: { estado: 'RESUELTO', severidad: 'CRITICA' } });
  assert.equal(h.total, 2);
  assert.equal(h.filas[0].severidad, 'CRITICA');
  assert.equal(core.trozos([1, 2, 3], 2).length, 2);
  const ui = leer('js/presentacion-semanal.js');
  assert.doesNotMatch(ui, /\b(set|update|push|remove)\(/, 'no escribe en Firebase');
  assert.match(ui, /loadVendor\('pptxgen'\)/);
  assert.match(leer('js/vendor-loader.js'), /pptxgenjs@4\.0\.1\/dist\/pptxgen\.bundle\.js/);
  // ciclos.html (React + Tremor): el botón llama a la misma función global (onclick de main → onClick)
  assert.match(marcadoPagina('ciclos.html'), /onClick=\{\(\) => w\.abrirPresentacionSemanal\(\)\}/);
});
