import { defineConfig } from 'vite';
import { resolve, join, dirname } from 'node:path';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { reescribirPrecacheDist } from './scripts/precache-dist.mjs';

const RAIZ = import.meta.dirname;

// Archivos que el código pide por ruta en tiempo de ejecución (no por import):
// imágenes en innerHTML, scripts clásicos, workers, la redirección de /terreno/
// y el service worker propio. Se copian tal cual a dist/.
// js/tema-tremor.js es un script clásico síncrono en <head> (modo claro/oscuro antes de pintar): Vite no lo empaqueta.
const ESTATICOS = ['assets', 'js/vendor', 'js/workers', 'js/tema-tremor.js', 'terreno', 'manifest.webmanifest', 'sw.js'];

function copiarEstaticos() {
  return {
    name: 'moncon-copiar-estaticos',
    apply: 'build',
    closeBundle() {
      const dist = resolve(RAIZ, 'dist');
      for (const r of ESTATICOS) {
        const origen = resolve(RAIZ, r);
        if (existsSync(origen)) cpSync(origen, join(dist, r), { recursive: true });
      }
      // Todas las páginas traen <link rel="modulepreload"> a js/ de la raíz (scripts/sw-tremor.mjs, marcados
      // vite-ignore): en dist/ esas rutas no existen y Vite agrega su propia precarga, así que se quitan.
      for (const pg of PAGINAS_DIST) {
        const f = join(dist, pg);
        if (!existsSync(f)) continue;
        const html = readFileSync(f, 'utf8');
        const limpio = html.replace(/[ \t]*<!-- tremor:modulepreload:inicio[\s\S]*?<!-- tremor:modulepreload:fin -->\r?\n?/, '');
        if (limpio !== html) writeFileSync(f, limpio);
      }
      // El service worker precarga lo que existe en dist/ y el grafo con hash de
      // las páginas offline (terreno.html): scripts/precache-dist.mjs.
      reescribirPrecacheDist(dist);
    }
  };
}

// Las 21 páginas de la suite (entradas del build), en la raíz de dist/.
const PAGINAS_DIST = ['index.html', 'ciclos.html', 'hallazgos.html', 'terreno.html', 'sensores-dynamox.html', 'control-sap.html',
  'informes-om.html', 'mediciones-tag.html', 'analisis-aceite.html', 'centro-operaciones.html', 'espectros-ia.html', 'mapa-planta.html',
  'biblioteca.html', 'fichas-equipo.html', 'usuarios.html', 'importar.html', 'activos.html', 'orbitas.html', 'dynamox-prueba.html',
  'paradas.html', 'confiabilidad.html', 'seguimientos.html'];

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    // Mismos navegadores objetivo (build.target 'modules' de Vite 6). Minificación CSS con
    // Lightning CSS (Rust), unificada con Tailwind v4 y sin dependencia directa de esbuild.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    cssMinify: 'lightningcss',
    rolldownOptions: {
      input: {
        index: resolve(RAIZ, 'index.html'),
        ciclos: resolve(RAIZ, 'ciclos.html'),
        hallazgos: resolve(RAIZ, 'hallazgos.html'),
        terreno: resolve(RAIZ, 'terreno.html'),
        dynamox: resolve(RAIZ, 'sensores-dynamox.html'),
        controlSap: resolve(RAIZ, 'control-sap.html'),
        informesOm: resolve(RAIZ, 'informes-om.html'),
        medicionesTag: resolve(RAIZ, 'mediciones-tag.html'),
        analisisAceite: resolve(RAIZ, 'analisis-aceite.html'),
        centro360: resolve(RAIZ, 'centro-operaciones.html'),
        espectrosIa: resolve(RAIZ, 'espectros-ia.html'),
        mapaPlanta: resolve(RAIZ, 'mapa-planta.html'),
        biblioteca: resolve(RAIZ, 'biblioteca.html'),
        fichasEquipo: resolve(RAIZ, 'fichas-equipo.html'),
        usuarios: resolve(RAIZ, 'usuarios.html'),
        importar: resolve(RAIZ, 'importar.html'),
        activos: resolve(RAIZ, 'activos.html'),
        orbitas: resolve(RAIZ, 'orbitas.html'),
        dynamoxPrueba: resolve(RAIZ, 'dynamox-prueba.html'),
        paradas: resolve(RAIZ, 'paradas.html'),
        confiabilidad: resolve(RAIZ, 'confiabilidad.html'),
        seguimientos: resolve(RAIZ, 'seguimientos.html')
      }
    }
  },
  plugins: [copiarEstaticos()]
});
