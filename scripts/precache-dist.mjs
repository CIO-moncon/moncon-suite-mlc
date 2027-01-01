// ============================================================================
// precache-dist.mjs — lista de precarga del Service Worker en dist/
// ----------------------------------------------------------------------------
// Vite renombra los JS/CSS/imágenes con hash (assets/terreno-AbC123.js), así
// que las rutas de APP_SHELL_URLS (./js/terreno.js?v=...) no existen en dist/.
// Este módulo, sin dependencias, reescribe la lista de dist/sw.js:
//   1. deja las entradas de la fuente que existen en dist/ (HTML, assets
//      copiados tal cual, manifest), con su URL exacta;
//   2. agrega el grafo estático completo de las páginas offline (terreno.html):
//      lo que el HTML compilado pide en src/href bajo assets/ (con su ?v= exacto,
//      porque el SW busca la URL tal cual), los imports de cada JS (también los
//      import() diferidos que la página carga sola: Pancha, paleta, novedades,
//      como en la raíz, que precarga todo el grafo de terreno.html), las
//      dependencias que Vite lista en __vite__mapDeps, las imágenes con
//      new URL(..., import.meta.url) y los url() de cada CSS y <style> en línea.
// Lo usa el plugin de vite.config.js al cerrar el build; también se puede
// correr a mano: `node scripts/precache-dist.mjs [dist]`.
// ============================================================================
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Páginas que deben abrir sin red con el SW recién instalado. */
/** Terreno y las páginas React + Tremor (portal, Mediciones, Espectros y las de las tandas 1 y 2), como en la raíz (scripts/sw-tremor.mjs). */
export const PAGINAS_OFFLINE = ['terreno.html', 'index.html', 'mediciones-tag.html', 'espectros-ia.html',
  'activos.html', 'orbitas.html', 'dynamox-prueba.html', 'fichas-equipo.html', 'confiabilidad.html',
  'usuarios.html', 'importar.html', 'paradas.html', 'biblioteca.html',
  'ciclos.html', 'sensores-dynamox.html', 'analisis-aceite.html', 'centro-operaciones.html',
  'hallazgos.html', 'control-sap.html', 'informes-om.html', 'mapa-planta.html', 'seguimientos.html'];

const externa = (u) => /^(?:[a-z]+:|\/\/|#)/i.test(u);

/** Grafo estático (rutas relativas a dist/, con su query) de las páginas dadas. */
export function grafoEstaticoDist(dist, paginas = PAGINAS_OFFLINE) {
  const cola = [];
  for (const pg of paginas) {
    const f = join(dist, pg);
    if (!existsSync(f)) continue;
    const html = readFileSync(f, 'utf8');
    for (const m of html.matchAll(/\b(?:src|href)=["'](?:\.\/)?(assets\/[^"'#\s]+)["']/g)) cola.push(m[1]);
    // url(...) de los <style> en línea (fondo del login, etc.)
    for (const m of html.matchAll(/url\(\s*["']?(?:\.\/)?(assets\/[^"')#\s]+)["']?\s*\)/g)) cola.push(m[1]);
  }
  const vistos = new Set();
  const out = [];
  while (cola.length) {
    const u = cola.shift();
    if (vistos.has(u)) continue;
    vistos.add(u);
    const archivo = u.split('?')[0];
    if (!existsSync(join(dist, archivo))) continue;
    out.push(u);
    const dir = posix.dirname(archivo);
    if (archivo.endsWith('.js')) {
      const js = readFileSync(join(dist, archivo), 'utf8');
      // import{a}from"./x.js" · import"./x.js" · export*from"./x.js" · import("./x.js")
      for (const m of js.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'`](\.{1,2}\/[^"'`$]+)["'`]/g)) cola.push(posix.join(dir, m[1]));
      // new URL("x.webp", import.meta.url): imágenes que el JS pide por ruta
      for (const m of js.matchAll(/new URL\(\s*["'`]([^"'`$]+)["'`]\s*,\s*import\.meta\.url/g)) if (!externa(m[1])) cola.push(posix.join(dir, m[1]));
      // __vite__mapDeps(...) lista las dependencias de los import() desde la raíz: "assets/x.js"
      for (const m of js.matchAll(/["'`](assets\/[^"'`\s]+\.(?:js|css))["'`]/g)) cola.push(m[1]);
    } else if (archivo.endsWith('.css')) {
      const css = readFileSync(join(dist, archivo), 'utf8');
      for (const m of css.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)) {
        const r = m[1].split('#')[0];
        if (r && !externa(r) && !r.startsWith('/')) cola.push(posix.join(dir, r));
      }
    }
  }
  return out;
}

/** Nueva lista APP_SHELL_URLS para dist/ a partir de la lista de la fuente. */
export function listaPrecacheDist(dist, listaFuente = [], paginas = PAGINAS_OFFLINE) {
  const urls = new Set();
  // URL exacta (con su ?v=): el SW busca la petición tal cual, y así la lista
  // sale igual si se reescribe dos veces.
  for (const u of listaFuente) if (existsSync(join(dist, u.split('?')[0]))) urls.add(u);
  for (const u of grafoEstaticoDist(dist, paginas)) urls.add(`./${u}`);
  return [...urls];
}

/** Reescribe APP_SHELL_URLS en dist/sw.js. Devuelve la lista escrita. */
export function reescribirPrecacheDist(dist, paginas = PAGINAS_OFFLINE) {
  const swRuta = join(dist, 'sw.js');
  let lista = [];
  const sw = readFileSync(swRuta, 'utf8').replace(/const APP_SHELL_URLS = \[([\s\S]*?)\];/, (_, cuerpo) => {
    const fuente = [...cuerpo.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    lista = listaPrecacheDist(dist, fuente, paginas);
    return `const APP_SHELL_URLS = [\n${lista.map((u) => `  '${u}'`).join(',\n')}\n];`;
  });
  writeFileSync(swRuta, sw);
  return lista;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] || 'dist');
  console.log(`APP_SHELL_URLS de ${dist}/sw.js: ${reescribirPrecacheDist(dist).length} URLs`);
}
