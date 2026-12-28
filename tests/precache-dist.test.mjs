// ============================================================================
// precache-dist.test.mjs — cierre auditoría 2026-12-26.
// `SITIO=dist node tests/e2e/offline-terreno.mjs` fallaba: los archivos con
// hash de dist/ no estaban en APP_SHELL_URLS. El build (vite.config.js) ahora
// reescribe la lista de dist/sw.js con scripts/precache-dist.mjs.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PAGINAS_TREMOR } from '../scripts/sw-tremor.mjs';
import { grafoEstaticoDist, listaPrecacheDist, reescribirPrecacheDist, PAGINAS_OFFLINE } from '../scripts/precache-dist.mjs';

function distFalso() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-'));
  const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
  w('terreno.html', `<html><head><style>.f{background:url('./assets/login-AbC.webp')}</style>
    <script type="module" crossorigin src="./assets/terreno-X1.js"></script>
    <link rel="modulepreload" crossorigin href="./assets/tarjetas-Y2.js">
    <link rel="stylesheet" crossorigin href="./assets/tarjetas-Z3.css"></head>
    <body><img src="./assets/logo-L4.png?v=2026-12-22a"><a href="https://ejemplo.cl/assets/x.js">x</a></body></html>`);
  w('index.html', '<script type="module" src="./assets/index-I9.js"></script>');
  w('assets/terreno-X1.js', 'import{a}from"./tarjetas-Y2.js";import"./audit-A5.js";import{x}from"https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";');
  w('assets/tarjetas-Y2.js', 'const m=()=>import("./pancha-widget-P6.js");const d=__vite__mapDeps.viteFileDeps=["assets/paleta-Q7.js"];export{m}');
  w('assets/pancha-widget-P6.js', 'const a=new URL(""+new URL("pancha-avatar-V8.webp",import.meta.url).href,import.meta.url);');
  w('assets/paleta-Q7.js', 'export const p=1;');
  w('assets/audit-A5.js', 'export const z=1;');
  w('assets/tarjetas-Z3.css', '@font-face{src:url(./fa-solid-F1.woff2?v=2026-12-22a) format("woff2")}.x{background:url(data:image/png;base64,AAA)}');
  w('assets/fa-solid-F1.woff2', 'f');
  w('assets/login-AbC.webp', 'w');
  w('assets/logo-L4.png', 'p');
  w('assets/pancha-avatar-V8.webp', 'v');
  w('assets/index-I9.js', 'export{}');
  w('assets/icons/icon-192.png', 'i');
  w('sw.js', "const CACHE_VERSION = 'x';\nconst APP_SHELL_URLS = [\n  './index.html',\n  './terreno.html',\n  './js/terreno.js?v=1',\n  './assets/icons/icon-192.png',\n  './css/theme.css?v=2'\n];\nself.x = 1;\n");
  return d;
}

test('el grafo de terreno.html junta JS, import() diferidos, CSS, fuentes e imágenes con su ?v= exacto', () => {
  const d = distFalso();
  const g = grafoEstaticoDist(d, ['terreno.html']);
  for (const u of ['assets/terreno-X1.js', 'assets/tarjetas-Y2.js', 'assets/audit-A5.js', 'assets/pancha-widget-P6.js',
    'assets/paleta-Q7.js', 'assets/pancha-avatar-V8.webp', 'assets/tarjetas-Z3.css', 'assets/fa-solid-F1.woff2?v=2026-12-22a',
    'assets/login-AbC.webp', 'assets/logo-L4.png?v=2026-12-22a']) assert.ok(g.includes(u), `falta ${u}`);
  assert.ok(!g.some((u) => /index-I9|gstatic|ejemplo|data:/.test(u)), 'solo el grafo de la página offline y del mismo origen');
  // Terreno y las mismas páginas React + Tremor que la raíz precarga (scripts/sw-tremor.mjs).
  assert.deepEqual(PAGINAS_OFFLINE, ['terreno.html', ...PAGINAS_TREMOR]);
});

test('dist/sw.js: quedan las entradas que existen y se agregan las con hash', () => {
  const d = distFalso();
  const lista = reescribirPrecacheDist(d);
  const sw = fs.readFileSync(path.join(d, 'sw.js'), 'utf8');
  assert.ok(lista.includes('./terreno.html') && lista.includes('./index.html') && lista.includes('./assets/icons/icon-192.png'));
  assert.ok(!lista.some((u) => u.includes('/js/terreno.js') || u.includes('theme.css')), 'lo que no existe en dist/ sale');
  assert.ok(lista.includes('./assets/terreno-X1.js') && lista.includes('./assets/logo-L4.png?v=2026-12-22a'));
  assert.match(sw, /const APP_SHELL_URLS = \[\n  '\.\/index\.html',[\s\S]*'\.\/assets\/terreno-X1\.js'[\s\S]*\];\nself\.x = 1;/);
  // Correrlo de nuevo sobre el sw.js ya reescrito da la misma lista (idempotente).
  assert.deepEqual(reescribirPrecacheDist(d), lista);
  assert.deepEqual(listaPrecacheDist(d, ['./nada.html']), listaPrecacheDist(d, []));
});

test('vite.config.js usa el generador y el CI corre offline-terreno sobre dist/', () => {
  const vite = fs.readFileSync('vite.config.js', 'utf8');
  assert.match(vite, /import \{ reescribirPrecacheDist \} from '\.\/scripts\/precache-dist\.mjs';/);
  assert.match(vite, /reescribirPrecacheDist\(dist\);/);
  const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(ci, /npx vite build/);
  assert.match(ci, /run: SITIO=dist node tests\/e2e\/offline-terreno\.mjs/);
  assert.ok(ci.indexOf('npx vite build') < ci.indexOf('npm install --no-save playwright'), 'npm ci antes de Playwright (npm ci borra node_modules)');
});

test('Rolldown/Oxc (Vite 8) escribe los import() y las listas con comillas invertidas: también entran al grafo', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-'));
  const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
  w('terreno.html', '<script type="module" crossorigin src="./assets/terreno-X1.js"></script>');
  w('assets/terreno-X1.js', 'import{t as e}from"./rolldown-runtime-R0.js";let m=()=>se(()=>import(`./pancha-widget-P6.js`),__vite__mapDeps([0,1]));const l=[`assets/paleta-Q7.js`];let x=`./no-${e}.js`;');
  w('assets/rolldown-runtime-R0.js', 'export const t=1;');
  w('assets/pancha-widget-P6.js', 'const a=new URL(`pancha-avatar-V8.webp`,import.meta.url);');
  w('assets/paleta-Q7.js', 'export const p=1;');
  w('assets/pancha-avatar-V8.webp', 'v');
  const g = grafoEstaticoDist(d, ['terreno.html']);
  for (const u of ['assets/terreno-X1.js', 'assets/rolldown-runtime-R0.js', 'assets/pancha-widget-P6.js', 'assets/paleta-Q7.js', 'assets/pancha-avatar-V8.webp']) assert.ok(g.includes(u), `falta ${u}`);
  assert.ok(!g.some((u) => u.includes('${')), 'una plantilla con ${} no es una ruta');
});
