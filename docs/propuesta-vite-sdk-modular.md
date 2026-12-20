# Propuesta: Vite + SDK modular de Firebase (#13)

Estado: **propuesta, no implementada**. Este documento solo describe los pasos;
el sitio sigue publicándose tal cual desde la rama `main` (GitHub Pages sirve los
archivos fuente, con `?v=` para invalidar caché).

## Por qué

Hoy cada página carga el SDK de Firebase 10.12.0 desde `www.gstatic.com` a través de
`js/firebase-config.js`, que importa de forma estática cuatro paquetes completos:

| Paquete (gstatic 10.12.0) | KB sin comprimir | KB gzip |
|---|---:|---:|
| firebase-app.js | 99 | 21,9 |
| firebase-database.js | 182 | 47,3 |
| firebase-auth.js | 147 | 38,8 |
| firebase-storage.js | 45 | 13,4 |
| **Total** | **474** | **121,4** |

(Medido el 2026-12-19 descargando cada archivo y comprimiéndolo con gzip -9.)

- Los paquetes de gstatic no se pueden recortar (*tree-shaking*): se baja todo
  `firebase-database.js` aunque una página use solo `ref`, `get` y `onValue`.
- `firebase-storage.js` se baja en todas las páginas: 26 archivos (HTML y JS) importan
  `firebase-config.js`, pero solo lo usan `hallazgos.js`,
  `hallazgos-terreno-bridge.js` y `terreno-sync.js` (subida de fotos/adjuntos).

## Por qué no se hizo ahora la carga diferida de Storage

Cargar `firebase-storage` bajo demanda exige quitar la línea
`import { getStorage, ... } from ".../firebase-storage.js"` y el
`export const storage = getStorage(app)` de `js/firebase-config.js`. Ese archivo
está protegido (configuración del proyecto y autenticación) y además no lleva `?v=`,
así que un cambio podría quedar viejo en la caché de los navegadores y dejar a
`hallazgos.js`/`terreno-sync.js` importando un export que ya no existe. Por eso se
dejó igual. Ahorro esperado si se hace: ~13 KB gzip por página que no sube archivos.

## Pasos propuestos

1. **Storage bajo demanda (sin Vite, primer paso seguro)**
   1. Crear `js/storage-loader.js` con
      `export async function obtenerStorage()` que haga
      `const m = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js')`
      y devuelva `{ storage: m.getStorage(app), storageRef: m.ref, uploadBytesResumable: m.uploadBytesResumable, getDownloadURL: m.getDownloadURL }`.
      `app` se obtiene con `getApp()` de `firebase-app.js` (misma URL = misma instancia),
      sin tocar `firebase-config.js`.
   2. Cambiar `hallazgos.js`, `hallazgos-terreno-bridge.js` y `terreno-sync.js` para
      llamar `await obtenerStorage()` justo antes de subir.
   3. Solo cuando ningún módulo importe `storage` desde `firebase-config.js`, el
      dueño del proyecto quita esas dos líneas de `firebase-config.js` y le pone `?v=`
      a todas sus referencias (cambio manual, revisado aparte por tocar ese archivo).

2. **Vite como empaquetador de producción**
   1. `vite.config.*` ya declara las 14 páginas como entradas y `npm run build`
      genera `dist/`. Falta publicarlo: cambiar GitHub Pages a "GitHub Actions" y
      agregar un job que haga `npm ci && npm run build` y publique `dist/`
      (`actions/upload-pages-artifact` + `actions/deploy-pages`).
   2. Mientras tanto `dist/` no se sube al repositorio (regla vigente).
   3. Con Vite los `?v=` dejan de hacer falta: los archivos salen con hash en el nombre.
      Quitar `bump.py` del flujo recién cuando el despliegue desde `dist/` esté estable.

3. **SDK modular desde npm**
   1. `npm i firebase@10.12.0` (licencia Apache-2.0).
   2. Reemplazar las URLs de gstatic por `firebase/app`, `firebase/database`,
      `firebase/auth`, `firebase/storage` en un `firebase-config` nuevo para el build
      (el actual se mantiene para la versión sin empaquetar hasta migrar del todo).
   3. Vite recorta lo que no se usa y separa `firebase/storage` en un trozo propio
      que solo bajan las páginas que suben archivos.
   4. Ahorro esperado: del orden de 40–60 KB gzip por página en SDK (estimación, a
      confirmar midiendo `dist/` con `medir.mjs`).

4. **Verificación antes de cambiar el despliegue**
   - `node --test tests/*.test.mjs`, `npm --prefix worker-pancha test`,
     `node tests/axe-check.mjs`, `npm run build`.
   - Medir KB gzip por página de `dist/` y comparar con la medición sin empaquetar.
   - Probar en un proyecto Firebase de pruebas o emulador; nunca contra la RTDB de
     producción.
   - Revisar que login, registro y la restricción `@ndtcpf.cl` sigan iguales.

## Riesgos

- El *service worker* (`sw.js`) precarga rutas de los archivos fuente; con Vite hay
  que pasar a `vite-plugin-pwa` (ya está en `devDependencies`) y retirar `sw.js`.
- Dos copias del SDK (gstatic + npm) en la misma página crean dos instancias de
  Firebase: la migración debe ser por página completa, no por módulo.
