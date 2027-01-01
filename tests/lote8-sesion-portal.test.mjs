// ============================================================================
// tests/lote8-sesion-portal.test.mjs — Regresión sesión, tema único y portal
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { esPaginaTremor, marcadoPagina } from './marcado-paginas.mjs';

test('Sesión: auth.js espera authStateReady(), quita setPersistence() sin await y evita flash de #authGate', () => {
  const auth = fs.readFileSync('js/auth.js', 'utf8');
  const authCode = auth.replace(/\/\/.*$/gm, '');
  assert.match(authCode, /async function initAuth\(\)/);
  assert.match(authCode, /await auth\.authStateReady\(\)/);
  assert.ok(!/setPersistence\s*\(/.test(authCode), 'initAuth no debe llamar setPersistence() en cada página');
  assert.match(auth, /hasValidSessionCache/);
  assert.match(auth, /!hasValidSessionCache/);
  assert.ok(!/!isLoginPage\(\)\s*&&\s*Boolean\(cachedInicial|!isLoginPage\(\)\s*&&\s*Boolean\(readSessionCache/.test(authCode), 'La protección de caché debe aplicar también al volver al portal index.html');
  assert.match(auth, /getIdToken\(true\)/);
});

test('Tema único: las 22 páginas cargan solo Tremor (claro/oscuro) y auth.js/ui.js vigentes', () => {
  const htmlFiles = fs.readdirSync('.').filter((f) => f.endsWith('.html'));
  assert.equal(htmlFiles.length, 22);
  const sw = fs.readFileSync('sw.js', 'utf8');
  const uiV = sw.match(/js\/ui\.js\?v=[0-9A-Za-z-]+/)[0];
  const authV = sw.match(/js\/auth\.js\?v=[0-9A-Za-z-]+/)[0];
  const temaV = sw.match(/js\/tema-tremor\.js\?v=[0-9A-Za-z-]+/)[0];
  const cssV = sw.match(/css\/tremor\.css\?v=[0-9A-Za-z-]+/)[0];
  // Lo que traía la apariencia anterior (selector de skins, tema del día, theme.css, hojas de vendor).
  const ANTIGUO = /moncon_skin|data-skin|css\/theme\.css|tema-dia|css\/vendor\/|tarjetas\.js|moncon_theme/i;
  for (const f of htmlFiles) {
    const html = fs.readFileSync(f, 'utf8');
    assert.ok(esPaginaTremor(f), `${f} debe estar en Tremor`);
    assert.doesNotMatch(html, ANTIGUO, `${f} no debe cargar ni arrancar la apariencia anterior`);
    assert.ok(html.includes(temaV) && html.includes(cssV), `${f} debe cargar el tema Tremor vigente (${temaV}, ${cssV})`);
    assert.ok(html.includes(authV) && html.includes(uiV), `${f} debe cargar auth.js y ui.js actualizados`);
  }
  for (const f of ['css/theme.css', 'css/skin-hark.css', 'css/tema-dia.css', 'js/tema-dia.js', 'js/tarjetas.js', 'css/vendor', 'js/vendor/hark.js']) {
    assert.ok(!fs.existsSync(f), `${f} ya no existe`);
  }
});

test('Portal rápido: #portalDetalleOperativo colapsado y carga diferida en 2 fases', () => {
  const index = marcadoPagina('index.html');
  assert.match(index, /<div id="portalSearchSlot"><\/div>/);
  assert.match(index, /<details id="portalDetalleOperativo"/);
  assert.ok(index.indexOf('Módulos de trabajo') < index.indexOf('id="portalDetalleOperativo"'), 'Módulos deben ir antes del monitor operativo pesado');
  const portalCtrl = fs.readFileSync('js/portal-controlador.js', 'utf8');
  assert.match(portalCtrl, /function cargarDetalleOperativo\(\)/);
  assert.match(portalCtrl, /if \(!kpisResumenOk\) cargarDetalleOperativo\(\)/);

  const hm = fs.readFileSync('js/portal-heatmap.js', 'utf8');
  assert.match(hm, /getElementById\('portalDetalleOperativo'\)/);
  assert.match(hm, /addEventListener\('toggle'/);

  const pp = fs.readFileSync('js/pancha-propuestas.js', 'utf8');
  assert.match(pp, /getElementById\('portalDetalleOperativo'\)/);
  assert.match(pp, /iniciarDetalle/);

  const pro = fs.readFileSync('js/portal-moncon-pro.js', 'utf8');
  assert.match(pro, /portalSearchSlot/);
  assert.match(pro, /addEventListener\('focus', activarResumen/);
});

test('Velocidad: cache-local.js es IndexedDB nativo sin Dexie/CDN y sw.js captura fallos CDN', async () => {
  const cacheSrc = fs.readFileSync('js/cache-local.js', 'utf8');
  assert.ok(!/ensureDexie|vendor-loader|cdn\.jsdelivr\.net/i.test(cacheSrc), 'cache-local.js no debe depender de Dexie ni CDN');
  assert.match(cacheSrc, /indexedDB\.open\(DB_NAME\)/);

  const cache = await import('../js/cache-local.js');
  await cache.guardarInstantanea('test_lote8_snap', { ok: true, n: 42 });
  const snap = await cache.leerInstantanea('test_lote8_snap');
  assert.deepEqual(snap.valor, { ok: true, n: 42 });

  const guardados = await cache.guardarRegistrosCache('test_lote8_mod', { a1: { mh: 'MH1001', v: 1 } });
  assert.equal(guardados, 1);
  const leidos = await cache.leerRegistrosCache('test_lote8_mod');
  assert.deepEqual(leidos, { a1: { mh: 'MH1001', v: 1 } });
  assert.ok((await cache.getUltimaActualizacion('test_lote8_mod')) > 0);

  const sw = fs.readFileSync('sw.js', 'utf8');
  assert.match(sw, /CDN_CACHE[\s\S]*?\.catch\(\(\) => new Response\('', \{ status: 503/);

  const co = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.match(co, /refrescarDatosEnMemoriaEquipo/);
  assert.match(co, /pancha360Cache/);
});
