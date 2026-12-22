// ============================================================================
// tests/lote5-modernizacion.test.mjs — Verificación Lote 5 (ES2023+ y modularidad)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  escapeHtml,
  debounce,
  throttle,
  deepClone,
  stripUndefined,
  fetchWithTimeout,
  safeStorageGet,
  safeStorageSet
} from '../js/utils.js';

test('utils: deepClone clona objetos anidados sin compartir referencias', () => {
  const orig = { a: 1, b: { c: [1, 2, 3] }, d: new Date('2026-12-22T00:00:00Z') };
  const copy = deepClone(orig);
  copy.b.c.push(4);
  assert.deepEqual(orig.b.c, [1, 2, 3]);
  assert.equal(copy.d.toISOString(), orig.d.toISOString());
});

test('utils: stripUndefined elimina undefined recursivamente (listo para RTDB)', () => {
  const r = stripUndefined({ a: 1, b: undefined, c: { d: 2, e: undefined }, f: [1, undefined, { g: undefined, h: 3 }] });
  assert.deepEqual(r, { a: 1, c: { d: 2 }, f: [1, null, { h: 3 }] });
  assert.ok(!('b' in r));
});

test('utils: debounce y throttle agrupan llamadas frecuentes', async () => {
  let count = 0;
  const d = debounce(() => { count++; }, 30);
  d(); d(); d();
  assert.equal(count, 0);
  await new Promise((res) => setTimeout(res, 60));
  assert.equal(count, 1);

  let tCount = 0;
  const t = throttle(() => { tCount++; }, 40);
  t(); t(); t();
  assert.equal(tCount, 1);
  await new Promise((res) => setTimeout(res, 65));
  assert.equal(tCount, 2);
});

test('utils: safeStorageGet / safeStorageSet toleran errores de cuota o null', () => {
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.equal(safeStorageGet(bad, 'k', 'fb'), 'fb');
  assert.equal(safeStorageSet(bad, 'k', 'v'), false);
  assert.equal(escapeHtml('<img src=x onerror="1">'), '&lt;img src=x onerror=&quot;1&quot;&gt;');
  assert.equal(typeof fetchWithTimeout, 'function');
});

test('Lote 5: scripts inline pesados extraídos a módulos ES modernos', () => {
  for (const [htmlFile, modPath] of [
    ['index.html', 'js/portal-clima-reloj.js'],
    ['biblioteca.html', 'js/biblioteca-simulador.js'],
    ['usuarios.html', 'js/usuarios-admin.js']
  ]) {
    assert.ok(fs.existsSync(modPath), `${modPath} debe existir`);
    const html = fs.readFileSync(htmlFile, 'utf8');
    assert.ok(html.includes(`./${modPath}?v=`), `${htmlFile} debe enlazar ${modPath}`);
  }
  const indexHtml = fs.readFileSync('index.html', 'utf8');
  assert.ok(!indexHtml.includes('initPortalClockAndWeather'), 'reloj/clima no debe quedar inline en index.html');
  const usuariosHtml = fs.readFileSync('usuarios.html', 'utf8');
  assert.ok(!usuariosHtml.includes('onclick="clearUserForm()"'), 'usuarios.html sin onclick inline');
});

test('Lote 5: MonconUI.prompt() expuesto, delegación de eventos y sin JSON.parse(JSON.stringify) en aceite/tag', () => {
  const ui = fs.readFileSync('js/ui.js', 'utf8');
  assert.match(ui, /prompt:\s*promptDialog/);
  const hm = fs.readFileSync('js/portal-heatmap.js', 'utf8');
  assert.match(hm, /alHost\.dataset\.delegated/);
  assert.match(hm, /fetchWithTimeout\(/);
  const pp = fs.readFileSync('js/pancha-propuestas.js', 'utf8');
  assert.match(pp, /host\.dataset\.delegated/);
  assert.match(pp, /fetchWithTimeout\(/);
  for (const f of ['js/analisis-aceite.js', 'js/mediciones-tag.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/JSON\.parse\s*\(\s*JSON\.stringify/.test(src), `${f} no debe usar JSON.parse(JSON.stringify)`);
  }
});
