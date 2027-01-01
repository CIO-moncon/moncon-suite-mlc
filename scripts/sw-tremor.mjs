// ============================================================================
// sw-tremor.mjs — precarga del Service Worker para las páginas React + Tremor
// ----------------------------------------------------------------------------
// Las páginas migradas cargan módulos compilados en js/tremor/ cuyos trozos
// llevan hash de contenido (react-AbC123.js). Escribir esos nombres a mano en
// sw.js se rompe en cada build, así que este script reescribe el bloque
//   // tremor:precarga:inicio ... // tremor:precarga:fin
// dentro de APP_SHELL_URLS con:
//   1. los archivos del manifiesto de Vite (js/tremor/.vite/manifest.json):
//      entradas con nombre fijo (con la ?v= exacta que pide el HTML) y trozos
//      con hash (sin query, como los importa el navegador);
//   2. el resto del grafo estático de las páginas migradas (css/tremor.css,
//      js/tema-tremor.js, los módulos de js/ que importan, con su ?v=), para que
//      abran sin red con el SW recién instalado, como terreno.html.
// Las URLs que ya están fuera del bloque no se repiten. El manifiesto se borra
// al terminar (no se publica). Lo corre `npm run build:ui`; también a mano:
//   node scripts/sw-tremor.mjs            (reescribe sw.js)
//   node scripts/sw-tremor.mjs --revisar  (sale con 1 si sw.js no está al día)
// ============================================================================
import { existsSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PAGINAS_TREMOR = ['index.html', 'mediciones-tag.html', 'espectros-ia.html',
  'activos.html', 'orbitas.html', 'dynamox-prueba.html', 'fichas-equipo.html', 'confiabilidad.html',
  'usuarios.html', 'importar.html', 'paradas.html', 'biblioteca.html',
  'ciclos.html', 'sensores-dynamox.html', 'analisis-aceite.html', 'centro-operaciones.html',
  'hallazgos.html', 'control-sap.html', 'informes-om.html', 'mapa-planta.html', 'seguimientos.html'];
const INICIO = '  // tremor:precarga:inicio (generado por scripts/sw-tremor.mjs, no editar a mano)';
const FIN = '  // tremor:precarga:fin';
const MANIFIESTO = 'js/tremor/.vite/manifest.json';

const sinComentarios = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Grafo local (rutas desde la raíz, con su query) de una página: HTML + imports. */
export function grafo(pagina, raiz = '.') {
  const leer = (f) => readFileSync(posix.join(raiz, f), 'utf8');
  const html = leer(pagina).replace(/<!--[\s\S]*?-->/g, '');
  const cola = [];
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|data:|#|mailto:)/.test(u) || u.endsWith('.html') || u.includes('${')) continue;
    cola.push(posix.normalize(u));
  }
  // Módulos en línea (<script type="module"> sin src): sus import también cuentan.
  for (const m of html.matchAll(/<script\b[^>]*type="module"[^>]*>([\s\S]*?)<\/script>/g)) {
    for (const i of sinComentarios(m[1]).matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) cola.push(posix.normalize(i[1]));
  }
  const vistos = new Set();
  while (cola.length) {
    const u = cola.shift();
    if (vistos.has(u)) continue;
    const archivo = u.split('?')[0];
    if (!existsSync(posix.join(raiz, archivo))) continue;
    vistos.add(u);
    if (archivo.endsWith('.css')) {
      // url(...) de las hojas locales (fuentes de Font Awesome, imágenes): el navegador también las pide.
      for (const m of leer(archivo).matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)) {
        if (!/^(https?:|data:|#|\/)/.test(m[1])) cola.push(posix.normalize(posix.join(posix.dirname(archivo), m[1].split('#')[0])));
      }
      continue;
    }
    if (!archivo.endsWith('.js')) continue;
    const src = sinComentarios(leer(archivo));
    for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      cola.push(posix.normalize(posix.join(posix.dirname(archivo), m[1])));
    }
    // Workers que el módulo crea por ruta (new Worker('./js/workers/x.js?v=…')): rutas desde la página.
    for (const m of src.matchAll(/['"]\.\/(js\/workers\/[^'"]+\.js(?:\?[^'"]*)?)['"]/g)) cola.push(m[1]);
  }
  return [...vistos];
}

/** Archivos que lista el manifiesto de Vite (entradas y trozos importados). */
export function archivosManifiesto(raiz = '.') {
  const f = posix.join(raiz, MANIFIESTO);
  if (!existsSync(f)) return null;
  const m = JSON.parse(readFileSync(f, 'utf8'));
  return [...new Set(Object.values(m).flatMap((e) => [e.file, ...(e.css || [])]))].map((x) => posix.join('js/tremor', x)).sort();
}

/** Lista de precarga del bloque tremor (sin las URLs que sw.js ya tiene fuera del bloque). */
export function listaTremor(raiz = '.', sw = readFileSync(posix.join(raiz, 'sw.js'), 'utf8')) {
  const fuera = sw.replace(new RegExp(`${INICIO.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${FIN.trim()}`), '');
  const yaEsta = new Set([...fuera.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]));
  const deGrafo = PAGINAS_TREMOR.flatMap((p) => grafo(p, raiz));
  // Trozos con hash: del manifiesto si existe; si no, del directorio (mismo contenido).
  const trozos = archivosManifiesto(raiz) || readdirSync(posix.join(raiz, 'js/tremor')).filter((f) => f.endsWith('.js')).map((f) => `js/tremor/${f}`);
  const entradasConV = new Map(deGrafo.filter((u) => u.startsWith('js/tremor/')).map((u) => [u.split('?')[0], u]));
  const lista = new Set();
  for (const t of trozos) lista.add(entradasConV.get(t) || t);
  for (const u of deGrafo) lista.add(u);
  const orden = (u) => (u.startsWith('css/') ? 0 : u === 'js/tema-tremor.js' || u.startsWith('js/tema-tremor.js') ? 1 : u.startsWith('js/tremor/') ? 2 : 3);
  return [...lista].filter((u) => !yaEsta.has(u)).sort((a, b) => orden(a) - orden(b) || a.localeCompare(b));
}

export function reescribirSw(raiz = '.') {
  const f = posix.join(raiz, 'sw.js');
  const sw = readFileSync(f, 'utf8');
  const bloque = [INICIO, ...listaTremor(raiz, sw).map((u) => `  './${u}',`), FIN].join('\n');
  let nuevo;
  if (sw.includes(INICIO)) {
    nuevo = sw.replace(new RegExp(`${INICIO.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${FIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), bloque);
  } else {
    // Primera vez: el bloque va al principio de APP_SHELL_URLS.
    nuevo = sw.replace('const APP_SHELL_URLS = [\n', `const APP_SHELL_URLS = [\n${bloque}\n`);
  }
  return { sw, nuevo, archivo: f };
}

// ---------------------------------------------------------------------------
// <link rel="modulepreload"> de TODAS las páginas de la suite (21 HTML de la raíz):
//   · páginas Tremor: los trozos que importa su entrada (React, Tremor, comunes y los
//     módulos de js/ con su ?v=), justo antes del <script type="module"> de la entrada;
//   · todas: la cadena estática de auth.js y ui.js (firebase-config.js, utils.js,
//     config-planta.js → faena-context.js → faenas/*, con su ?v= exacto). La página se
//     muestra cuando la sesión resuelve (auth-pending) y esa cadena se descubría en
//     cascada, un nivel por ida y vuelta. En las legadas el bloque va antes de auth.js.
// Los 3 modulepreload de Firebase (gstatic) que ya traen los HTML no se tocan.
// Bloque entre <!-- tremor:modulepreload:inicio --> y <!-- tremor:modulepreload:fin -->.
const PI = '<!-- tremor:modulepreload:inicio (generado por scripts/sw-tremor.mjs) -->';
const PF = '<!-- tremor:modulepreload:fin -->';

/** Las páginas de la suite (HTML de la raíz) que llevan el bloque de modulepreload. */
export function paginasSuite(raiz = '.') {
  return readdirSync(raiz).filter((f) => f.endsWith('.html')).sort();
}

/** Imports estáticos (recursivos) de un módulo compilado, rutas desde la raíz con su query. */
export function importsEstaticos(modulo, raiz = '.') {
  const vistos = new Set();
  const cola = [modulo];
  const out = [];
  while (cola.length) {
    const u = cola.shift();
    const archivo = u.split('?')[0];
    if (vistos.has(u) || !existsSync(posix.join(raiz, archivo))) continue;
    vistos.add(u);
    if (u !== modulo) out.push(u);
    // Los módulos de js/ pueden nombrar imports en comentarios; los trozos compilados (js/tremor/) no se tocan.
    const crudo = readFileSync(posix.join(raiz, archivo), 'utf8');
    const src = archivo.startsWith('js/tremor/') ? crudo : sinComentarios(crudo);
    for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*)["'](\.{1,2}\/[^"']+)["']/g)) cola.push(posix.normalize(posix.join(posix.dirname(archivo), m[1])));
  }
  return out;
}

export function reescribirHtml(pagina, raiz = '.') {
  const f = posix.join(raiz, pagina);
  const html = readFileSync(f, 'utf8');
  const mTremor = html.match(/^([ \t]*)<script type="module" src="\.\/(js\/tremor\/[\w-]+\.js)(?:\?[^"]*)?"><\/script>/m);
  const mAuth = html.match(/^([ \t]*)<script type="module" src="\.\/(js\/auth\.js(?:\?[^"]*)?)"><\/script>/m);
  const ancla = mTremor || mAuth;
  if (!ancla) return { html, nuevo: html, archivo: f };
  const sangria = ancla[1];
  const ui = (html.match(/<script type="module" src="\.\/(js\/ui\.js(?:\?[^"]*)?)"><\/script>/) || [])[1];
  const lista = [...new Set([
    ...(mTremor ? importsEstaticos(mTremor[2], raiz) : []),
    ...(mAuth ? importsEstaticos(mAuth[2], raiz) : []),
    ...(ui ? importsEstaticos(ui, raiz) : [])
  ])];
  // vite-ignore: el build de dist/ (vite.config.js) no los empaqueta; ahí se quita el bloque y Vite pone los suyos.
  const links = lista.map((u) => `${sangria}<link rel="modulepreload" href="./${u}" vite-ignore />`);
  // Respeta el fin de línea del HTML (CRLF o LF): el bloque no mezcla finales dentro de un archivo.
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const bloque = [`${sangria}${PI}`, ...links, `${sangria}${PF}`].join(eol);
  const re = new RegExp(`[ \\t]*${PI.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${PF.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\r?\\n`);
  let nuevo = html.replace(re, '');
  nuevo = nuevo.replace(ancla[0], `${bloque}${eol}${ancla[0]}`);
  return { html, nuevo, archivo: f };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { sw, nuevo, archivo } = reescribirSw('.');
  const htmls = paginasSuite('.').map((p) => reescribirHtml(p, '.'));
  if (process.argv.includes('--revisar')) {
    const malos = htmls.filter((h) => h.html !== h.nuevo).map((h) => h.archivo);
    if (sw !== nuevo || malos.length) { console.error(`precarga Tremor / modulepreload desactualizado en ${[sw !== nuevo ? 'sw.js' : '', ...malos].filter(Boolean).join(', ')} (npm run build:ui)`); process.exit(1); }
    console.log(`sw.js y modulepreload de las ${htmls.length} páginas al día`);
  } else {
    if (sw !== nuevo) writeFileSync(archivo, nuevo);
    for (const h of htmls) if (h.html !== h.nuevo) writeFileSync(h.archivo, h.nuevo);
    rmSync('js/tremor/.vite', { recursive: true, force: true });
    console.log(`sw.js: precarga Tremor ${sw !== nuevo ? 'actualizada' : 'sin cambios'}; modulepreload: ${htmls.filter((h) => h.html !== h.nuevo).length} página(s) actualizada(s)`);
  }
}
