// Rama tremor: bundle comiteado, CSS armado, semáforo idéntico en ambos modos y licencias abiertas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { armarTremorCss } from '../scripts/armar-tremor-css.mjs';
import { PAGINAS_TREMOR, marcadoPagina } from './marcado-paginas.mjs';

// Sensores Dynamox: js/dynamox.js busca el recuadro de carga, el botón de Excel de ejemplo y el indicador de mapeo
// guardado, que main quitó de sensores-dynamox.html; los trata como opcionales (?. / if (el)).
const OPCIONALES_MAIN = { 'sensores-dynamox.html': ['btnDownloadSampleXlsx', 'btnResetMapping', 'dynamoxDropzone', 'savedMappingBadge'] };
const TANDA4 = ['hallazgos.html', 'control-sap.html', 'informes-om.html', 'mapa-planta.html'];
const TANDA3 = ['ciclos.html', 'sensores-dynamox.html', 'analisis-aceite.html', 'centro-operaciones.html'];
const TANDA2 = ['usuarios.html', 'importar.html', 'paradas.html', 'biblioteca.html'];
const TANDA1 = ['activos.html', 'orbitas.html', 'dynamox-prueba.html', 'fichas-equipo.html', 'confiabilidad.html'];

test('css/tremor.css comiteado = tremor-base + tremor-adaptadores + tremor-paginas', () => {
  assert.equal(fs.readFileSync('css/tremor.css', 'utf8').replace(/\r\n/g, '\n'), armarTremorCss(), 'corre npm run build:tremor-css');
});

test('semáforo ISA/ISO: mismos rellenos en claro y oscuro (solo se definen una vez)', () => {
  const css = fs.readFileSync('css/tremor.css', 'utf8');
  const oscuro = css.slice(css.indexOf('html[data-ui="tremor"].dark {'), css.indexOf('/* ---------------------------------------------------------------- Base'));
  for (const v of ['--isa-ok', '--isa-precaucion', '--isa-alerta', '--isa-critico']) {
    assert.match(css, new RegExp(`${v}: #[0-9a-f]{6}`));
    assert.doesNotMatch(oscuro, new RegExp(`${v}:`), `${v} no cambia en modo oscuro`);
  }
  assert.doesNotMatch(css, /data-skin|skin-hark|\.dia-tarjeta/, 'sin reglas de skins');
});

test('cada página migrada monta su bundle antes de auth.js/ui.js y conserva sus id', () => {
  for (const [html, entrada] of Object.entries(PAGINAS_TREMOR)) {
    const s = fs.readFileSync(html, 'utf8');
    const iUi = s.indexOf(`./js/tremor/${entrada}.js?v=`);
    assert.ok(iUi > 0 && iUi < s.indexOf('./js/auth.js') && iUi < s.indexOf('./js/ui.js'), `${html}: el bundle va primero`);
    assert.ok(fs.existsSync(`js/tremor/${entrada}.js`), `falta js/tremor/${entrada}.js (npm run build:ui)`);
    assert.match(s, /<div id="tremorRaiz"/);
    const ids = new Set([...marcadoPagina(html).matchAll(/\sid="([^"$]+)"/g)].map((m) => m[1]));
    if (![...TANDA1, ...TANDA2, ...TANDA3, ...TANDA4].includes(html)) { assert.ok(ids.size > 30, `${html}: ${ids.size} id`); continue; }
    // Tandas 1 a 4: cada id que el módulo propio de la página busca por nombre (getElementById('x') / $('x'))
    // está escrito literal en el marcado (src/paginas/*.tsx), sin duplicados.
    const cuerpo = s.slice(s.indexOf('<body'));
    const modulos = [...cuerpo.matchAll(/src="\.\/(js\/[\w-]+\.js)/g)].map((m) => m[1]);
    assert.ok(modulos.length, `${html}: sin módulo propio`);
    for (const mod of modulos) {
      const src = fs.readFileSync(mod, 'utf8');
      // id que el propio módulo crea (el.id = 'x' o id="x" en su innerHTML): no van en el marcado.
      const propios = new Set([...src.matchAll(/\.id\s*=\s*['"]([\w-]+)['"]|\sid="([\w-]+)"/g)].map((m) => m[1] || m[2]));
      // id que crea js/ui.js para toda la suite (pila de avisos #monconToasts, que js/importar-cola.js espera).
      propios.add('monconToasts');
      // id que main ya no tiene en el marcado y el módulo usa como opcionales (?. / if): no se agregan.
      for (const id of OPCIONALES_MAIN[html] || []) propios.add(id);
      for (const [, id] of src.matchAll(/(?:getElementById\(|\$\()['"]([\w-]+)['"]\)/g)) assert.ok(ids.has(id) || propios.has(id), `${html}: falta #${id} (lo usa ${mod})`);
    }
    const todos = [...marcadoPagina(html).slice(s.length).matchAll(/\sid="([^"$]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(todos).size, todos.length, `${html}: id repetidos en el marcado`);
  }
  const ent = fs.readFileSync('js/tremor/portal.js', 'utf8');
  assert.match(ent, /\.\.\/umbrales-norma\.js\?v=2026-12-26r31/, 'los módulos de js/ se importan con el mismo ?v= (misma instancia)');
  assert.doesNotMatch(ent, /function esHallazgoAbierto/, 'la lógica existente no se copia al bundle');
});

test('dependencias nuevas con licencia abierta permisiva (MIT/Apache/ISC/BSD), sin GPL/AGPL', () => {
  const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
  const nuevas = ['react', 'react-dom', 'scheduler', '@radix-ui/react-slot', '@radix-ui/react-compose-refs', 'tailwind-merge', 'tailwind-variants', 'clsx'];
  for (const n of nuevas) {
    const p = lock.packages[`node_modules/${n}`];
    assert.ok(p, `${n} en package-lock`);
    assert.match(p.version, /^\d+\.\d+\.\d+$/);
    const lic = JSON.parse(fs.readFileSync(`node_modules/${n}/package.json`, 'utf8')).license;
    assert.match(String(lic), /^(MIT|Apache-2\.0|ISC|BSD-[23]-Clause)$/, `${n}: ${lic}`);
  }
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  for (const [n, v] of Object.entries(pkg.dependencies)) if (n !== 'minisearch') assert.match(v, /^\d+\.\d+\.\d+$/, `${n} con versión fija`);
  assert.ok(fs.existsSync('src/components/tremor/LICENSE') && /Apache License/.test(fs.readFileSync('src/components/tremor/LICENSE', 'utf8')));
  for (const f of fs.readdirSync('src/components/tremor').filter((x) => x.endsWith('.tsx'))) {
    assert.match(fs.readFileSync(`src/components/tremor/${f}`, 'utf8'), /^\/\/ Copiado de Tremor Raw .*Apache-2\.0/, `${f} conserva el aviso`);
  }
});
