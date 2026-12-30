# Propuestas de rendimiento pendientes (después de velocidad 2)

Estado: **propuestas, no implementadas**. Lo hecho en la rama `velocidad-2` (Base64 fuera
de la RTDB en Terreno, lecturas compartidas, PDF/PPTX/MiniSearch y gráficos bajo demanda,
caché inmutable para React/Tremor y caché primero para módulos con `?v=`) no cambia ningún
número de KPI ni de informe. Estas propuestas tampoco deberían cambiarlos; cada una indica
qué toca y qué riesgo tiene. Ordenadas por ahorro esperado frente a esfuerzo.

## 1. Campo `actualizadoEn` + índice en hallazgos para sincronizar solo lo cambiado

**Hoy.** `moncon_hallazgos_v4` y `moncon_seguridad_v1` se leen completos al abrir cada
página que los usa (Hallazgos, portal, Mapa, Terreno); velocidad 2 ya evita leerlos dos
veces en la misma página (`leerConCache`), pero cada visita baja el nodo entero (Hallazgos:
~314 KB de Firebase tras quitar el Base64). Las reglas indexan `equipo`, `estado` y
`fechaDeteccion`, no una marca de modificación. `equipos_resumen_v1`, `sap_ordenes_v2` y
Ciclos ya usan este patrón (`orderByChild('actualizadoEn')` + `startAt`, ver
`js/rtdb-lectura.js`).

**Propuesta.**
1. Toda escritura de un hallazgo (`hallazgos.js`, `hallazgos-seguridad.js`,
   `hallazgos-terreno-bridge.js`, `terreno-sync.js`, PanchItA) agrega
   `actualizadoEn: serverTimestamp()`. Un borrado pasa a ser lápida
   (`{ eliminado: true, actualizadoEn }`) para que el delta lo vea.
2. `firebase-rules.json`: agregar `"actualizadoEn"` a `.indexOn` de ambos nodos
   (cambio del dueño del proyecto: ese archivo no se toca en esta rama).
3. Copia local en IndexedDB + marca; al abrir: copia local al instante y
   `query(ref, orderByChild('actualizadoEn'), startAt(marca))` para el delta.
4. Migración única (script en `scripts/`, en seco por defecto) que pone `actualizadoEn` a
   los hallazgos que no lo tienen; hasta que corra, la página cae a la lectura completa.

**Ahorro esperado.** De ~314 KB a unos pocos KB por visita repetida en Hallazgos; igual en
Mapa/portal cuando usan la copia. **Riesgo:** medio (toca todas las rutas de escritura);
los KPI no cambian porque se calculan sobre la misma lista fusionada.

## 2. Contador de hallazgos de seguridad abiertos

**Hoy.** Para mostrar cuántos hallazgos de seguridad siguen abiertos se descarga
`moncon_seguridad_v1` entero y se cuenta en el navegador.

**Propuesta.** Un nodo `moncon_seguridad_meta_v1/abiertos` (como ya existe
`moncon_hallazgos_meta_v4`) que se actualiza con `runTransaction` al crear, cerrar o
reabrir. El portal lee solo ese número; la lista completa se pide al entrar a Seguridad.
Un job nocturno (o el script de limpieza RTDB) recuenta y corrige si se desvía, para que
el número mostrado sea siempre el mismo que daría contar la lista. **Ahorro:** el nodo
completo en cada carga del portal. **Riesgo:** bajo-medio; requiere regla de escritura
nueva (dueño del proyecto).

## 3. Dejar de duplicar `media` y `adjuntos`

**Hoy.** `terreno-sync.js` escribe el mismo arreglo dos veces en cada reporte
(`media: uploadedMedia, adjuntos: uploadedMedia`), así que cada URL, miniatura y metadato
viaja y se guarda doble. Lectores: `adjuntos` en 5 módulos; `media` en
`fichas-fotos.js`, `hallazgos-terreno-bridge.js` y `pancha-especialistas.js`.

**Propuesta.** Escribir solo `adjuntos`; los tres lectores de `media` usan
`h.adjuntos || h.media` (compatibles con lo ya guardado). Más adelante, un script en seco
borra `media` cuando es idéntico a `adjuntos`. **Ahorro:** ~la mitad del peso de
adjuntos por hallazgo de Terreno. **Riesgo:** bajo.

## 4. SDK modular de Firebase (estimación; no hecho porque toca `firebase-config.js`)

Hoy cada página baja de gstatic `firebase-app.js` + `firebase-database.js` +
`firebase-auth.js` completos (Storage ya se carga bajo demanda). Medido el 2026-12-30
empaquetando `firebase@10.12.0` desde npm con esbuild (minificado), con exactamente las
funciones que importa el sitio (app: `initializeApp`, `getApp`; database: 18 funciones
como `ref`, `get`, `onValue`, `query`, `runTransaction`; auth: 9 como `getAuth`,
`signInWithEmailAndPassword`, `onAuthStateChanged`):

| | KB sin comprimir | KB gzip |
|---|---:|---:|
| gstatic 10.12.0 (app + database + auth), ver `propuesta-vite-sdk-modular.md` | 428 | 108 |
| npm modular, recortado (*tree-shaking*) | 283 | 76 |
| **Ahorro por página (primera visita o sin caché)** | **~145** | **~32 (~30 %)** |

Además: con `initializeAuth(app, { persistence: browserLocalPersistence })` en vez de
`getAuth` se evita el código de ventanas emergentes/redirect, que el sitio no usa
(ahorro adicional no medido). En visitas repetidas el ahorro real es menor porque los
archivos de gstatic ya quedan en la caché CDN del SW. Requiere empaquetar
(`vite build`) y cambiar `firebase-config.js` y el login: decisión del dueño del
proyecto; ver los pasos en `propuesta-vite-sdk-modular.md`.

## 5. Dividir `control-sap.js`

`js/control-sap.js` pesa 165 KB (42 KB gzip, 3.791 líneas) y se baja entero al abrir
Control SAP, aunque gran parte solo se usa al pulsar un botón:

| Bloque | Líneas aprox. | KB aprox. | Cuándo se usa |
|---|---|---:|---|
| PDF operacional y ejecutivo (`exportOperationalSapPdf`, `exportExecutiveSapPdf`, imágenes de gráficos) | 2752–3750 | ~40 | al exportar PDF |
| Importación Excel (`handleExcelFile`, `commitExcelUpsert`, `copiarLegadoAV2`, ejemplo) | 823–1160 | ~20 | al importar |
| Cruce Ciclos–SAP a Excel | ~2271 | pocos | al exportar |

**Propuesta.** Mover cada bloque a `js/control-sap-pdf.js` y
`js/control-sap-importar.js` y cargarlos con `import()` al pulsar (mismo patrón que
`pdf-diferido.js`), dejando las funciones de cálculo compartidas en un `*-core.js`
probado con `node --test`. El SW los sigue precargando para uso sin red. **Ahorro:**
~60 KB (~15 KB gzip) menos de JS inicial en Control SAP. **Riesgo:** bajo-medio (archivo
grande con estado de módulo compartido); los cálculos no cambian, solo de archivo.

## 6. `hallazgos.js` todavía guarda Base64 en la RTDB cuando falla Storage

> **Hecho en la rama `cloudinary` (2026-12-30).** La web sube primero a Cloudinary (misma
> cuenta y preset que Terreno); si falla, prueba Storage (con 15 s de tope) y, si tampoco,
> guarda solo una miniatura ≤ 30 KB con `soloMiniatura: true` y avisa al usuario. Queda
> pendiente lo de abajo: guardar el original en IndexedDB para subirlo después (hoy, sin
> nube, el original de una foto subida desde la web se pierde y queda la miniatura).

**Hoy.** En la web, `uploadPendingMediaToStorage` (en `js/hallazgos.js`) sube las fotos a
Storage, pero si Storage no está disponible (sin red, sin plan, error) agrega el
`dataUrl` completo (hasta ~140 KB por foto, 960 px) como `url` y `thumbUrl` del
adjunto, y ese Base64 queda en `moncon_hallazgos_v4`. Es lo mismo que velocidad 2 ya
corrigió en Terreno.

**Opción propuesta (igual que Terreno).** Ante el fallo, guardar en la RTDB solo una
miniatura ≤ 30 KB (`miniaturaBajoLimite` de `terreno-media-core.js`) y el original en
IndexedDB (`adjuntoMiniaturaLocal`), marcando el adjunto como pendiente; al volver la red
se sube el original y se reemplaza la URL (`parcheOriginalSubido`). La vista completa usa
el original local mientras tanto. **Ahorro:** hasta ~110 KB por foto en la RTDB y en
cada lectura de hallazgos. **Riesgo:** bajo-medio; la foto original solo existe en ese
navegador hasta que se sube (igual que hoy en Terreno), lo que conviene avisar en la UI.
