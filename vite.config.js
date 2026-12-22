import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'node:path';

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
        usuarios: resolve(__dirname, 'usuarios.html'),
        importar: resolve(__dirname, 'importar.html'),
        activos: resolve(__dirname, 'activos.html')
      }
    }
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,webmanifest}'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.hostname.includes('firebaseio.com'),
            handler: 'NetworkOnly'
          }
        ]
      }
    })
  ]
});
