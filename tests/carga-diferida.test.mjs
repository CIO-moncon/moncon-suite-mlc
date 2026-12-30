// Velocidad 2 — librerías pesadas bajo demanda: el motor PDF (pdf-report.js + jsPDF),
// el generador PPTX del portal y el buscador MiniSearch se descargan al usarlos, no al abrir la página.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as diferido from '../js/pdf-diferido.js';
import * as motor from '../js/pdf-report.js';

const leer = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const js = fs.readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js'));

test('ningún módulo importa estáticamente pdf-report.js; todos pasan por pdf-diferido.js', () => {
  const estaticos = js.filter((f) => f !== 'pdf-report.js' && /^\s*import\s[^;]*from\s*'\.\/pdf-report\.js/m.test(leer('js/' + f)));
  assert.deepEqual(estaticos, []);
  const usan = js.filter((f) => /from '\.\/pdf-diferido\.js\?v=/.test(leer('js/' + f)));
  assert.ok(usan.length >= 15, `solo ${usan.length} módulos usan pdf-diferido.js`);
  assert.match(leer('js/pdf-diferido.js'), /import\('\.\/pdf-report\.js\?v=/);
});

test('pdf-diferido mantiene la misma API (subtítulo síncrono, generadores async) y una sola implementación', async () => {
  // (en Node el ?v= hace instancias distintas del módulo: se compara el resultado y el código)
  assert.equal(motor.subtituloPdf('A', 'B'), diferido.subtituloPdf('A', 'B'));
  assert.deepEqual(motor.identidadPdf(), diferido.identidadPdf());
  assert.doesNotMatch(leer('js/pdf-report.js'), /export function (subtituloPdf|identidadPdf)/, 'una sola implementación');
  assert.equal(typeof diferido.subtituloPdf('Informe'), 'string');
  assert.match(diferido.subtituloPdf('Informe'), /Informe$/);
  assert.equal(diferido.generateCorporatePdf.constructor.name, 'AsyncFunction');
  assert.equal(diferido.generateHallazgosDeckPdf.constructor.name, 'AsyncFunction');
  // la carga diferida resuelve al mismo módulo del motor
  const m = await diferido.cargarPdfReport();
  assert.equal(typeof m.generateCorporatePdf, 'function');
});

test('portal: PPTX y buscador 360° sin import estático ni modulepreload', () => {
  const tsx = leer('src/paginas/portal.tsx');
  assert.doesNotMatch(tsx, /^import .*amenazas-pptx/m);
  assert.match(tsx, /await import\('@legado\/amenazas-pptx\.js\?v=/);
  assert.doesNotMatch(leer('js/portal-moncon-pro.js'), /^import .*buscador-equipos/m);
  const html = leer('index.html');
  for (const f of ['amenazas-pptx.js', 'pdf-report.js', 'buscador-equipos.js', 'minisearch.js']) {
    assert.doesNotMatch(html, new RegExp(`modulepreload" href="\\./js/(vendor/)?${f.replace('.', '\\.')}`), `${f} no debe precargarse en index.html`);
  }
  // sin red siguen disponibles: el SW precarga los módulos diferidos
  const sw = leer('sw.js');
  for (const f of ['pdf-report.js', 'pdf-diferido.js', 'amenazas-pptx.js', 'buscador-equipos.js']) assert.match(sw, new RegExp(`'\\./js/${f.replace('.', '\\.')}\\?v=`), f);
});
