// ============================================================================
// marcado-paginas.mjs — Marcado de una página para las pruebas estáticas.
// Las páginas migradas a React + Tremor (rama tremor) ya no traen su marcado en
// el .html: lo pinta src/paginas/<entrada>.tsx con los mismos id y data-*. Este
// ayudante devuelve el HTML más el JSX de esa página (className→class,
// htmlFor→for) para que las pruebas que buscan id/atributos sigan valiendo.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Páginas migradas: html → entrada en src/paginas/ (y bundle js/tremor/<entrada>.js). */
export const PAGINAS_TREMOR = Object.freeze({
  'index.html': 'portal', 'mediciones-tag.html': 'mediciones', 'espectros-ia.html': 'espectros',
  'activos.html': 'arbol', 'orbitas.html': 'harneros', 'dynamox-prueba.html': 'prueba-dynamox',
  'fichas-equipo.html': 'fichas', 'confiabilidad.html': 'confiabilidad-ui',
  'usuarios.html': 'usuarios-ui', 'importar.html': 'importar-ui', 'paradas.html': 'paradas-ui', 'biblioteca.html': 'biblioteca-ui',
  'ciclos.html': 'ciclos-ui', 'sensores-dynamox.html': 'sensores-dynamox-ui', 'analisis-aceite.html': 'analisis-aceite-ui', 'centro-operaciones.html': 'centro-operaciones-ui',
  'hallazgos.html': 'hallazgos-ui', 'control-sap.html': 'control-sap-ui', 'informes-om.html': 'informes-om-ui', 'mapa-planta.html': 'mapa-planta-ui',
  'seguimientos.html': 'seguimientos-ui'
});

/** Páginas en Tremor con su marcado estático en el .html (sin bundle React): Terreno abre sin red aunque falle un trozo de JS. */
export const PAGINAS_TREMOR_ESTATICAS = Object.freeze(['terreno.html']);

export function esPaginaTremor(pagina) {
  const nombre = path.basename(pagina);
  return Object.prototype.hasOwnProperty.call(PAGINAS_TREMOR, nombre) || PAGINAS_TREMOR_ESTATICAS.includes(nombre);
}

export function marcadoPagina(pagina) {
  const nombre = path.basename(pagina);
  const html = fs.readFileSync(path.join(RAIZ, nombre), 'utf8');
  const entrada = PAGINAS_TREMOR[nombre];
  if (!entrada || !html.includes(`./js/tremor/${entrada}.js`)) return html;
  const leer = (f) => fs.readFileSync(path.join(RAIZ, 'src/paginas', f), 'utf8')
    .replace(/\bclassName=/g, 'class=')
    .replace(/\bhtmlFor=/g, 'for=');
  const jsx = leer(`${entrada}.tsx`);
  // Partes de la misma página en src/paginas/ (import './x'): su marcado también cuenta.
  const partes = [...jsx.matchAll(/from '\.\/([\w-]+)'/g)].map((m) => `${m[1]}.tsx`);
  return [`${html}\n<!-- src/paginas/${entrada}.tsx -->\n${jsx}`, ...partes.map((p) => `<!-- src/paginas/${p} -->\n${leer(p)}`)].join('\n');
}
