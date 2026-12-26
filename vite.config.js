import { defineConfig } from 'vite';
import { resolve, join, dirname } from 'node:path';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

// Archivos que el código pide por ruta en tiempo de ejecución (no por import):
// imágenes en innerHTML, scripts clásicos, workers, la redirección de /terreno/
// y el service worker propio. Se copian tal cual a dist/.
const ESTATICOS = ['assets', 'js/vendor', 'js/workers', 'terreno', 'manifest.webmanifest', 'sw.js'];

function copiarEstaticos() {
  return {
    name: 'moncon-copiar-estaticos',
    apply: 'build',
    closeBundle() {
      const dist = resolve(__dirname, 'dist');
      for (const r of ESTATICOS) {
        const origen = resolve(__dirname, r);
        if (existsSync(origen)) cpSync(origen, join(dist, r), { recursive: true });
      }
      // El service worker precarga solo lo que existe en dist/ (los JS/CSS con hash
      // se guardan al primer uso).
      const swRuta = join(dist, 'sw.js');
      const sw = readFileSync(swRuta, 'utf8').replace(/const APP_SHELL_URLS = \[([\s\S]*?)\];/, (_, lista) => {
        const urls = [...lista.matchAll(/'([^']+)'/g)].map((m) => m[1])
          .filter((u) => existsSync(join(dist, u.split('?')[0])));
        return `const APP_SHELL_URLS = [\n${urls.map((u) => `  '${u.split('?')[0]}'`).join(',\n')}\n];`;
      });
      writeFileSync(swRuta, sw);
    }
  };
}

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        ciclos: resolve(__dirname, 'ciclos.html'),
        hallazgos: resolve(__dirname, 'hallazgos.html'),
        terreno: resolve(__dirname, 'terreno.html'),
        dynamox: resolve(__dirname, 'sensores-dynamox.html'),
        controlSap: resolve(__dirname, 'control-sap.html'),
        informesOm: resolve(__dirname, 'informes-om.html'),
        medicionesTag: resolve(__dirname, 'mediciones-tag.html'),
        analisisAceite: resolve(__dirname, 'analisis-aceite.html'),
        centro360: resolve(__dirname, 'centro-operaciones.html'),
        espectrosIa: resolve(__dirname, 'espectros-ia.html'),
        mapaPlanta: resolve(__dirname, 'mapa-planta.html'),
        biblioteca: resolve(__dirname, 'biblioteca.html'),
        fichasEquipo: resolve(__dirname, 'fichas-equipo.html'),
        usuarios: resolve(__dirname, 'usuarios.html'),
        importar: resolve(__dirname, 'importar.html'),
        activos: resolve(__dirname, 'activos.html'),
        orbitas: resolve(__dirname, 'orbitas.html'),
        dynamoxPrueba: resolve(__dirname, 'dynamox-prueba.html'),
        paradas: resolve(__dirname, 'paradas.html'),
        confiabilidad: resolve(__dirname, 'confiabilidad.html')
      }
    }
  },
  plugins: [copiarEstaticos()]
});
