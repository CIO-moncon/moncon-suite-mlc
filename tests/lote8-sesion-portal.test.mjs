// ============================================================================
// tests/lote8-sesion-skin-portal.test.mjs — Regresión sesión, skin y portal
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

test('Skin Industrial ISA-101: 18 HTML usan moncon_skin_v2 default industrial y CSS gana a tema-dia', () => {
  const htmlFiles = fs.readdirSync('.').filter((f) => f.endsWith('.html'));
  assert.ok(htmlFiles.length >= 18);
  // La versión vigente de theme.css es la que precarga el service worker
  // (ya ninguna página carga theme.css desde que Terreno pasó a Tremor: el SW dejó de precargarla)
  const themeV = (fs.readFileSync('sw.js', 'utf8').match(/css\/theme\.css\?v=[0-9A-Za-z-]+/) || ['css/theme.css'])[0];
  const uiV = fs.readFileSync('sw.js', 'utf8').match(/js\/ui\.js\?v=[0-9A-Za-z-]+/)[0];
  const authV = fs.readFileSync('sw.js', 'utf8').match(/js\/auth\.js\?v=[0-9A-Za-z-]+/)[0];
  for (const f of htmlFiles) {
    const html = fs.readFileSync(f, 'utf8');
    if (esPaginaTremor(f)) {
      // Rama tremor: las páginas migradas tienen SOLO el tema Tremor (claro/oscuro), sin skins.
      assert.doesNotMatch(html, /moncon_skin|css\/theme\.css|skin-hark|tema-dia|css\/vendor\/hark/, `${f} no debe cargar skins`);
      assert.ok(html.includes('./js/tema-tremor.js') && html.includes('./css/tremor.css'), `${f} debe cargar el tema Tremor`);
      assert.ok(html.includes(authV) && html.includes(uiV), `${f} debe cargar auth.js y ui.js actualizados`);
      continue;
    }
    assert.ok(html.includes("localStorage.getItem('moncon_skin_v2')||'industrial'"), `${f} debe usar moncon_skin_v2 default industrial`);
    assert.ok(html.includes(themeV), `${f} debe cargar theme.css actualizado (${themeV})`);
    assert.ok(html.includes(authV), `${f} debe cargar auth.js actualizado (${authV})`);
    assert.ok(html.includes(uiV), `${f} debe cargar ui.js actualizado (${uiV})`);
  }
  const css = fs.readFileSync('css/theme.css', 'utf8');
  assert.match(css, /html\[data-skin="industrial"\] body\.ciclo-dia-activo\s*\{[\s\S]*?background:\s*var\(--mp-bg\)\s*!important/);
  assert.match(css, /html\[data-skin="industrial"\] header\.glass-header\s*\{[\s\S]*?border-bottom:\s*2px solid #0ea5e9\s*!important/);
});

test('Portal rápido: #portalDetalleOperativo colapsado y carga diferida en 2 fases', () => {
  const index = marcadoPagina('index.html');
  assert.match(index, /<div id="portalSearchSlot"><\/div>/);
  assert.match(index, /<details id="portalDetalleOperativo"/);
  assert.ok(index.indexOf('Módulos de trabajo') < index.indexOf('id="portalDetalleOperativo"'), 'Módulos deben ir antes del monitor operativo pesado');
  assert.match(index, /function cargarDetalleOperativo\(\)/);
  assert.match(index, /if \(!kpisResumenOk\) cargarDetalleOperativo\(\)/);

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
