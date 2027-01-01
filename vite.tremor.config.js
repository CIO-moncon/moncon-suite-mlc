// ============================================================================
// vite.tremor.config.js — Bundle de las páginas migradas a React + Tremor.
// ----------------------------------------------------------------------------
// Uso: npm run build:ui   (escribe js/tremor/, que se comitea como css/tailwind.min.css)
//
// Por qué un bundle comiteado: GitHub Pages publica la RAÍZ del repo sin pasar
// por Vite, así que cada página migrada carga un módulo ya compilado:
//   js/tremor/<pagina>.js   entrada con nombre fijo (se versiona con ?v= en el HTML)
//   js/tremor/*-[hash].js   trozos compartidos (React, Tremor) con hash de contenido
// Los módulos existentes de js/ (cálculos, normas) NO se copian al bundle: se
// importan en tiempo de ejecución con el MISMO ?v= que usa el resto de la suite
// (prefijo @legado/ → ../), así comparten instancia y caché con la página.
// ============================================================================
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const RAIZ = import.meta.dirname;

export default defineConfig({
  root: RAIZ,
  publicDir: false,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  oxc: { jsx: { runtime: 'automatic', importSource: 'react' } },
  build: {
    outDir: 'js/tremor',
    emptyOutDir: true,
    copyPublicDir: false,
    modulePreload: false,
    // Manifiesto para scripts/sw-tremor.mjs (precarga del SW); el script lo borra al terminar.
    manifest: true,
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    minify: true,
    sourcemap: false,
    rolldownOptions: {
      input: {
        portal: resolve(RAIZ, 'src/paginas/portal.tsx'),
        mediciones: resolve(RAIZ, 'src/paginas/mediciones.tsx'),
        espectros: resolve(RAIZ, 'src/paginas/espectros.tsx'),
        // Tanda 1 (pantallas chicas). Nombres distintos de los módulos de js/ (js/orbitas.js…) para que
        // cada ?v= sea de un solo archivo (las versiones se revisan por nombre de archivo).
        arbol: resolve(RAIZ, 'src/paginas/arbol.tsx'),
        harneros: resolve(RAIZ, 'src/paginas/harneros.tsx'),
        'prueba-dynamox': resolve(RAIZ, 'src/paginas/prueba-dynamox.tsx'),
        fichas: resolve(RAIZ, 'src/paginas/fichas.tsx'),
        'confiabilidad-ui': resolve(RAIZ, 'src/paginas/confiabilidad-ui.tsx'),
        'usuarios-ui': resolve(RAIZ, 'src/paginas/usuarios-ui.tsx'),
        'importar-ui': resolve(RAIZ, 'src/paginas/importar-ui.tsx'),
        'paradas-ui': resolve(RAIZ, 'src/paginas/paradas-ui.tsx'),
        'biblioteca-ui': resolve(RAIZ, 'src/paginas/biblioteca-ui.tsx'),
        'ciclos-ui': resolve(RAIZ, 'src/paginas/ciclos-ui.tsx'),
        'sensores-dynamox-ui': resolve(RAIZ, 'src/paginas/sensores-dynamox-ui.tsx'),
        'analisis-aceite-ui': resolve(RAIZ, 'src/paginas/analisis-aceite-ui.tsx'),
        'centro-operaciones-ui': resolve(RAIZ, 'src/paginas/centro-operaciones-ui.tsx'),
        'hallazgos-ui': resolve(RAIZ, 'src/paginas/hallazgos-ui.tsx'),
        'control-sap-ui': resolve(RAIZ, 'src/paginas/control-sap-ui.tsx'),
        'informes-om-ui': resolve(RAIZ, 'src/paginas/informes-om-ui.tsx'),
        'mapa-planta-ui': resolve(RAIZ, 'src/paginas/mapa-planta-ui.tsx'),
        'seguimientos-ui': resolve(RAIZ, 'src/paginas/seguimientos-ui.tsx')
      },
      preserveEntrySignatures: 'strict',
      external: [/^@legado\//],
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        chunkFileNames: '[name]-[hash].js',
        paths: (id) => id.replace(/^@legado\//, '../'),
        // React + react-dom en un trozo propio: cambia poco y queda en caché entre páginas.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 2 },
            { name: 'tremor', test: /node_modules[\\/]|src[\\/]components[\\/]tremor[\\/]/, priority: 1 }
          ]
        },
        comments: { legal: true }
      }
    }
  }
});
