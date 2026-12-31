// Tema Tremor (rama tremor): un solo modo claro/oscuro, sigue al sistema por defecto,
// guarda la elección y borra sin errores las claves de la apariencia anterior.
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
  t.guardarPreferencia(a, 'sepia');
  assert.equal(a.getItem('moncon_tremor_tema'), 'dark', 'un valor no válido no se guarda');
});

test('migración: las claves de la apariencia anterior se ignoran y se borran; las demás no se tocan', () => {
  const t = cargar();
  const a = almacen({ moncon_skin_v2: 'hark', moncon_skin: 'industrial', moncon_tema_modo: 'terreno', moncon_theme: 'dark', moncon_tremor_tema: 'hark', moncon_session_cache_v1: 'x', moncon_edit_mode_v1: '1' });
  assert.equal(t.leerPreferencia(a), null);
  assert.equal(a.getItem('moncon_tremor_tema'), null, 'valor inválido borrado');
  assert.deepEqual([...t.CLAVES_ANTIGUAS], ['moncon_skin_v2', 'moncon_skin', 'moncon_tema_modo', 'moncon_theme']);
  assert.equal(t.limpiarClavesAntiguas(a), 4);
  for (const k of t.CLAVES_ANTIGUAS) assert.equal(a.getItem(k), null, `${k} borrada`);
  assert.equal(a.getItem('moncon_session_cache_v1'), 'x', 'la sesión no se toca');
  assert.equal(a.getItem('moncon_edit_mode_v1'), '1', 'otras claves no se tocan');
  assert.equal(t.limpiarClavesAntiguas(a), 0, 'segunda vez: nada que borrar');
  const roto = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() { throw new Error('bloqueado'); } };
  assert.equal(t.leerPreferencia(roto), null);
  assert.doesNotThrow(() => t.guardarPreferencia(roto, 'dark'));
  assert.doesNotThrow(() => t.limpiarClavesAntiguas(roto));
});

test('el script corre antes de pintar y las páginas no traen la apariencia anterior', () => {
  for (const f of ['index.html', 'mediciones-tag.html', 'espectros-ia.html']) {
    const html = fs.readFileSync(f, 'utf8');
    const iTema = html.indexOf('<script src="./js/tema-tremor.js');
    assert.ok(iTema > 0 && iTema < html.indexOf('<link rel="stylesheet"'), `${f}: tema-tremor.js síncrono antes del CSS`);
    assert.doesNotMatch(html, /data-skin|moncon_skin|skin-hark|theme\.css|tema-dia/);
  }
  // ui.js ya no crea el selector de tema antiguo ni el de skins: queda solo #tremorTemaToggle.
  const ui = fs.readFileSync('js/ui.js', 'utf8');
  assert.doesNotMatch(ui, /moncon-modules-skin-toggle|mountThemeToggle|updateThemeToggle|MonconTemaDia|moncon_theme|moncon_skin|btn\.id = 'themeToggle'/);
  assert.match(ui, /slot\.id = 'themeToggleSlot'/, 'el espacio de Solo lectura se conserva');
  // Vista Mandante retirada: ni botón ni API; la clave vieja de sessionStorage se borra al cargar.
  assert.doesNotMatch(ui, /mandanteViewToggle|MandanteView|moncon-mandante-change|mp-mandante-btn/);
  assert.match(ui, /sessionStorage\.removeItem\('moncon_mandante_view_v1'\)/);
  assert.match(ui, /MonconTemaTremor/, 'MonconUI.setTheme delega en tema-tremor.js');
  assert.match(fs.readFileSync('src/ui/comunes.tsx', 'utf8'), /id="tremorTemaToggle"[\s\S]*aria-pressed/);
});

test('Vista Mandante retirada: sin botón, sin estilos y sin data-mandante-hide en páginas ni en Tremor', () => {
  const archivos = [
    ...fs.readdirSync('.').filter((f) => f.endsWith('.html')),
    ...fs.readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
    ...fs.readdirSync('js/tremor').filter((f) => f.endsWith('.js')).map((f) => `js/tremor/${f}`),
    ...fs.readdirSync('src/paginas').map((f) => `src/paginas/${f}`),
    'css/tremor.css', 'css/tremor-base.css', 'css/tailwind.min.css'
  ];
  for (const f of archivos) {
    const t = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /data-mandante-hide|mandanteViewToggle|mandante-view|MandanteView/, f);
  }
  // El resumen ejecutivo para el mandante (Hallazgos / Pancha) es otra función y se queda.
  assert.match(fs.readFileSync('js/hallazgos.js', 'utf8'), /copiarResumenMandanteHallazgo/);
});
