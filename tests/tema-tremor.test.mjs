// Tema Tremor (rama tremor): un solo modo claro/oscuro, sigue al sistema por defecto,
// guarda la elección y migra sin errores desde los skins antiguos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function cargar() {
  const ctx = { globalThis: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync('js/tema-tremor.js', 'utf8'), ctx);
  return ctx.MonconTemaTremor;
}
const almacen = (inicial = {}) => {
  const m = new Map(Object.entries(inicial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('sin elección guardada sigue a prefers-color-scheme', () => {
  const t = cargar();
  assert.equal(t.temaEfectivo(t.leerPreferencia(almacen()), true), 'dark');
  assert.equal(t.temaEfectivo(t.leerPreferencia(almacen()), false), 'light');
});

test('la elección guardada manda sobre el sistema y se persiste', () => {
  const t = cargar();
  const a = almacen();
  t.guardarPreferencia(a, 'dark');
  assert.equal(a.getItem('moncon_tremor_tema'), 'dark');
  assert.equal(t.temaEfectivo(t.leerPreferencia(a), false), 'dark');
  t.guardarPreferencia(a, 'industrial');
  assert.equal(a.getItem('moncon_tremor_tema'), 'dark', 'un valor no válido no se guarda');
});

test('migración: skins antiguos se ignoran y un valor inválido se borra sin errores', () => {
  const t = cargar();
  const a = almacen({ moncon_skin_v2: 'hark', moncon_skin: 'industrial', moncon_tema_modo: 'terreno', moncon_theme: 'dark', moncon_tremor_tema: 'hark' });
  assert.equal(t.leerPreferencia(a), null);
  assert.equal(a.getItem('moncon_tremor_tema'), null, 'valor inválido borrado');
  assert.equal(a.getItem('moncon_skin_v2'), 'hark', 'las páginas sin migrar aún lo usan: no se borra en el prototipo');
  assert.deepEqual([...t.CLAVES_ANTIGUAS], ['moncon_skin_v2', 'moncon_skin', 'moncon_tema_modo']);
  const roto = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() { throw new Error('bloqueado'); } };
  assert.equal(t.leerPreferencia(roto), null);
  assert.doesNotThrow(() => t.guardarPreferencia(roto, 'dark'));
});

test('el script corre antes de pintar y las páginas Tremor no traen selector de skin', () => {
  for (const f of ['index.html', 'mediciones-tag.html', 'espectros-ia.html']) {
    const html = fs.readFileSync(f, 'utf8');
    const iTema = html.indexOf('<script src="./js/tema-tremor.js');
    assert.ok(iTema > 0 && iTema < html.indexOf('<link rel="stylesheet"'), `${f}: tema-tremor.js síncrono antes del CSS`);
    assert.doesNotMatch(html, /data-skin|moncon_skin|skin-hark|theme\.css|tema-dia/);
  }
  const css = fs.readFileSync('css/tremor.css', 'utf8');
  assert.match(css, /\.moncon-modules-skin-toggle[^{]*\{ display: none !important; \}/, 'se oculta el botón de skins que agrega ui.js');
  assert.match(css, /#themeToggle,/, 'se oculta el selector antiguo: queda solo #tremorTemaToggle');
  assert.match(fs.readFileSync('src/ui/comunes.tsx', 'utf8'), /id="tremorTemaToggle"[\s\S]*aria-pressed/);
});
