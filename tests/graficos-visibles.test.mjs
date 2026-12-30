// Velocidad 2 — gráficos bajo el pliegue: se dibujan (y Chart.js se descarga) al acercarse a la
// pantalla; el PDF del mapa los fuerza antes de leer el lienzo; Control SAP espera Chart.js de verdad.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const leer = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
// Entorno mínimo de navegador con un IntersectionObserver manejable a mano
const observadores = [];
globalThis.window = { innerHeight: 900 };
globalThis.document = { documentElement: { clientHeight: 900 }, dispatchEvent() {}, createElement() { return {}; }, head: { appendChild() {} } };
globalThis.IntersectionObserver = class { constructor(cb) { this.cb = cb; this.els = []; this.vivo = true; observadores.push(this); } observe(el) { this.els.push(el); } disconnect() { this.vivo = false; } };
const el = (top, h = 150) => ({ getBoundingClientRect: () => ({ top, bottom: top + h, width: 300, height: h }) });
const { graficoVisible, forzarGraficoVisible } = await import('../js/vendor-loader.js');

test('en pantalla (o a menos de 200 px): se dibuja al tiro', () => {
  assert.equal(graficoVisible('a', [el(400)], () => {}), true);
  assert.equal(graficoVisible('b', [el(1000)], () => {}), true, 'a 100 px del borde inferior cuenta como visible');
});

test('bajo el pliegue: espera, y al entrar en pantalla dibuja una vez con el último redibujo', () => {
  let n = 0; let ultimo = '';
  assert.equal(graficoVisible('c', [el(3000)], () => { n += 1; ultimo = 'primero'; }), false);
  assert.equal(graficoVisible('c', [el(3000)], () => { n += 1; ultimo = 'segundo'; }), false);
  const io = observadores.at(-1);
  assert.equal(observadores.filter((o) => o.vivo).length, 1, 'un solo observador por clave');
  io.cb([{ isIntersecting: false }]);
  assert.equal(n, 0);
  io.cb([{ isIntersecting: true }]);
  assert.equal(n, 1); assert.equal(ultimo, 'segundo');
  assert.equal(io.vivo, false, 'el observador se suelta');
  assert.equal(graficoVisible('c', [el(3000)], () => {}), true, 'ya visible: los redibujos siguientes son inmediatos');
});

test('forzar (PDF) marca visible y devuelve el redibujo pendiente', () => {
  let n = 0;
  assert.equal(graficoVisible('d', [el(5000)], () => { n += 1; }), false);
  const fn = forzarGraficoVisible('d');
  assert.equal(typeof fn, 'function'); fn(); assert.equal(n, 1);
  assert.equal(graficoVisible('d', [el(5000)], () => {}), true);
  assert.equal(forzarGraficoVisible('d'), null);
});

test('lienzo oculto (pestaña cerrada, tamaño 0) espera; sin lienzos o sin IntersectionObserver dibuja como antes', () => {
  const oculto = { getBoundingClientRect: () => ({ top: 0, bottom: 0, width: 0, height: 0 }) };
  assert.equal(graficoVisible('e', [oculto], () => {}), false);
  assert.equal(graficoVisible('f', [null, undefined], () => {}), true);
});

test('cableado en Mapa de planta y Control SAP', () => {
  const mapa = leer('js/mapa-planta.js');
  assert.match(mapa, /graficoVisible\('mapa-graficos', lienzos/);
  assert.match(mapa, /async function exportCriticidadPdf\(\) \{[\s\S]{0,200}await asegurarGraficosParaPdf\(\);/);
  const sap = leer('js/control-sap.js');
  assert.match(sap, /graficoVisible\('sap-graficos', lienzos/);
  assert.match(sap, /await ensureChart\(\)\.then\(\(\) => true\)/);
  assert.doesNotMatch(sap, /chartDisponible\(\)\.catch/, 'chartDisponible() no es una promesa');
});
