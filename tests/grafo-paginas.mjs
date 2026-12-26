// Grafo de recursos locales de una página: <script>/<link>/<img> del HTML y,
// de forma recursiva, los import estáticos y dinámicos de cada módulo JS.
// Devuelve las URLs relativas a la raíz tal como las pide el navegador (con ?v=).
import fs from 'node:fs';
import path from 'node:path';

const sinComentarios = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

export function grafoPagina(pagina) {
  const vistos = new Set();
  const pendientes = [];
  const html = fs.readFileSync(pagina, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of html.matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|data:|#|mailto:)/.test(u) || u.endsWith('.html') || u.includes('${')) continue;
    pendientes.push(path.posix.normalize(path.posix.join(path.posix.dirname(pagina), u)));
  }
  while (pendientes.length) {
    const u = pendientes.shift();
    if (vistos.has(u)) continue;
    vistos.add(u);
    const archivo = u.split('?')[0];
    if (!archivo.endsWith('.js') || !fs.existsSync(archivo)) continue;
    const src = sinComentarios(fs.readFileSync(archivo, 'utf8'));
    for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      pendientes.push(path.posix.normalize(path.posix.join(path.posix.dirname(archivo), m[1])));
    }
  }
  return [...vistos];
}

export const precargaSw = (sw = fs.readFileSync('sw.js', 'utf8')) => {
  const bloque = sw.slice(sw.indexOf('APP_SHELL_URLS'), sw.indexOf('];', sw.indexOf('APP_SHELL_URLS')));
  return [...bloque.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
};
