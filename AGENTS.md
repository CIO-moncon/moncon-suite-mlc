# AGENTS.md — MONCON Suite (Mina Los Colorados)

## Qué es

- Sitio estático multipágina (HTML + ES modules) con `package.json` (Vite + Tailwind). Pruebas: `npm test` (`node --test tests/*.test.mjs`), `npm --prefix worker-pancha test`, `node tests/axe-check.mjs`, `node tests/css-compilado.mjs`, `npm run build` y humo `SITIO=dist node tests/e2e/humo.mjs`. Si cambias clases Tailwind, `npm run build:css` y comitea `css/tailwind.min.css`.
- Páginas: `index.html` (portal/login), `ciclos.html`, `hallazgos.html`, `ruf-rul.html`, `sensores-dynamox.html`, `biblioteca.html`, `control-sap.html`, `informes-om.html`, `espectros-ia.html`, `mapa-planta.html`, `usuarios.html`. La lógica compartida vive en `js/` (incluyendo `js/ciclos.js` y `js/ciclos-sync.js` para Control de Ciclos y cruce por área real, `js/control-sap.js` para Control Gestión SAP, `js/informes-om.js` para Informes Técnicos por Equipo — Respaldo OM / MH SAP conectado a `activos_criticos` y `historial_informes`, `js/espectros-ia.js` para Diagnóstico Espectral IA con Gemini 2.5 Flash Vision conectado a `configuracion_ia/gemini_api_key` y `activos_criticos`, y `js/mapa-planta.js` para el Mapa Interactivo Multi-Nivel y Estadísticas de Criticidad con Leaflet.js + Chart.js).
- Build de `dist/`: Vite 8 (Rolldown + Oxc, Rust, MIT), ~1 s en vez de ~4 s con Vite 6. `vite.config.js` fija el `build.target` de antes (es2020, chrome87, safari14, firefox78, edge88), minifica el CSS con esbuild y conserva los comentarios de licencia `/*! */`, así que los CSS de `dist/` salen idénticos byte a byte; los JS cambian de nombre y de minificador (Oxc) y aparece el trozo `rolldown-runtime`. `scripts/precache-dist.mjs` acepta los `import()` con comillas invertidas (así los escribe Rolldown). La raíz que publica Pages hoy no pasa por Vite.
- Lint de Python: `python -m ruff check .` (Ruff, Rust, MIT; `ruff.toml` con solo `E9` y `F`: sintaxis, nombres sin definir, imports sin usar). Corre en el CI antes de pytest. No uses `ruff format` (reformatea en masa).
- Lint: `npm run lint` (oxlint, Rust, MIT; config en `.oxlintrc.json`). Corre en el CI con `--quiet` y falla con cualquier error de la categoría correctness (asignación en condición, `typeof` inválido, código inalcanzable, etc.). Las reglas con patrones intencionales ya presentes (variables sin usar, escapes de más, `a && a.b()` como sentencia, regex de control) quedan como aviso. Solo revisa `.js/.mjs/.ts`; los `<script>` dentro de los HTML no.
- `hallazgos.html` y `js/ciclos.js` contienen lógica extensa (150–330 KB). Usa `grep`/`Select-String` para ubicar código; no los leas completos.
- Firebase (Auth + Realtime Database) y Tailwind/Chart.js/Lucide se cargan por CDN. Tailwind no está compilado.

## Arquitectura Centralizada Obligatoria

- **Ningún agente debe duplicar** listas de áreas, subáreas, estados de criticidad, estilos ni componentes de navegación. Antes de escribir una lista nueva, revisa si ya vive en uno de los archivos centrales; si existe, impórtala o referénciala.
- Para llevar la suite a otra planta se edita **solo** `js/config-planta.js`: los módulos no deben repetir el nombre de la faena, áreas, semáforo ni rutas de Firebase escritas a mano.

Responsabilidad de cada archivo central (una sola fuente de verdad):

- `js/config-planta.js`: catálogos y constantes de planta — identidad, áreas/subáreas, técnicas e instrumentos de medición, diccionario de criticidad (`NORMAL`, `ALERTA`, `CRITICO`, `DETENIDO`) y rutas/colecciones de Firebase. Exporta `CONFIG_PLANTA` y lo expone como `window.CONFIG_PLANTA` para scripts inline. No inicializa Firebase ni manipula el DOM.
- `css/tremor.css` (se arma con `npm run build:tremor-css` desde `css/tremor-base.css`, `css/tremor-adaptadores.css` y `css/tremor-paginas.css`): tema único Tremor claro/oscuro (`html[data-ui="tremor"]`, `.dark`), semáforo visual (`--status-info`, `--status-ok`, `--status-warn`, `--status-crit`) y utilidades `mp-*`. Único lugar para colores, bordes y tipografía. `js/tema-tremor.js` (script clásico en `<head>`) aplica claro/oscuro antes de pintar y es el único selector de tema (`#tremorTemaToggle`, `localStorage.moncon_tremor_tema`).
- `js/ui.js`: navegación común, cabecera, perfil de usuario y el botón Solo lectura / Modo edición (`#themeToggleSlot`). Único lugar para `MonconUI.toast/confirm` y la API de tema (`getTheme`/`setTheme`/`toggleTheme`, que delega en `js/tema-tremor.js`).
- `js/pdf-report.js`: motor único de exportación PDF (`generateCorporatePdf`). Siempre fondo blanco y texto oscuro, aunque la app esté en Modo Sala; no crear generadores PDF por módulo.

Reglas de uso:

- Los catálogos que ya tienen dueño en `js/biblioteca-contenido.js` (`MACHINES`, `KNOWLEDGE`, `ARTICLES`, `GLOSSARY`) se referencian desde `CONFIG_PLANTA.fuentes`; no se copian.
- Los módulos con scripts inline importan `CONFIG_PLANTA` desde `./js/config-planta.js` (o usan `window.CONFIG_PLANTA`) en lugar de declarar constantes propias.
- Alta de área, técnica, criticidad o ruta Firebase: primero en `CONFIG_PLANTA` y luego subir la versión del módulo en todas las páginas que lo cargan (ver Cache-busting).

## Reglas de UI y Arquitectura

- Todo el sistema visual depende de `css/tremor.css` (Tremor claro/oscuro).
- Prohibido crear estilos en línea (`style="..."`) o archivos CSS dispersos por módulo.
- Prohibido modificar o renombrar `id`, atributos `data-*`, rutas de navegación o lógica en `/js` y `sw.js` al hacer ajustes visuales.
- Mantener compatibilidad PWA (`manifest.webmanifest` / `sw.js`) y vista limpia de impresión (`@media print`) para reportes en `informes-om.html`.

## Ejecutar y verificar

- Los módulos ES fallan con `file://`; sirve por HTTP:
  `python -m http.server 8765 --bind 127.0.0.1` → <http://127.0.0.1:8765/index.html>
- Verificación mínima tras editar JS: `node --check` (copia el archivo a `.mjs`; los imports remotos no se ejecutan).
- El login real necesita una cuenta con `usuarios/{uid}` y `roles/{uid}` y las reglas publicadas.
- `hallazgos.html?demo=1` siembra datos de ejemplo; sin ese parámetro no hay demo.

## Cache-busting (se olvida siempre)

- Cada `<script src="./js/...">` y los imports entre módulos llevan `?v=YYYY-MM-DDx` (excepto `firebase-config.js`, que no se versiona). Al cambiar un módulo, sube su versión en **todas** las páginas que lo cargan y en los imports que lo referencian.
- Cadena de la biblioteca: `biblioteca.html` → `biblioteca-tecnica.js` → `biblioteca-contenido.js`.
- `auth.js`, `ui.js` y `tv.js` se cargan en todas las páginas; `audit.js` se carga en `ciclos.html`, `hallazgos.html`, `control-sap.html`, `informes-om.html`, `espectros-ia.html` y `mapa-planta.html`.
- Si no subes la versión, el navegador sirve el JS viejo y el cambio "no aparece".

## Firebase y autenticación

- Inicializa solo desde `js/firebase-config.js` (exporta `db`, `auth` y reexporta `ref/onValue/set/update/remove/get/push/query/limitToLast`). No crees otra app.
- Carga `js/auth.js` como módulo en toda página. El cuerpo queda oculto con `html.auth-pending` hasta validar la sesión.
- No cargues datos en `DOMContentLoaded`: espera `document.addEventListener('moncon-auth-ready', ...)`.
- `data-roles="administrador,analista"` solo oculta UI; la barrera real es `firebase-rules.json`, que se publica **a mano** en Firebase Console.
- Nodos `roles/{uid}` y `usuarios/{uid}` en minúscula, con `activo: true`; el rol también en minúsculas (`administrador`, `analista`, `usuario`).
- Auto-registro solo con correo `@ndtcpf.cl`; el admin aprueba en `usuarios.html`. Plan Spark: sin Cloud Functions, no se crean cuentas desde el formulario admin.
- El rol `usuario` es de solo lectura en las reglas.

## Regla MH

- Solo equipos `MH` + 3–6 dígitos + letra opcional (`/^MH\d{3,6}[A-Z]?$/`). Se filtra al leer, guardar e importar. No la relajes sin actualizar reglas y todos los módulos.

## Hallazgos y ciclos

- Hallazgos por registro en `moncon_hallazgos_v4/{id}`; guarda solo altas/cambios/bajas. No reescribas el nodo completo.
- Sanea IDs con `String(id).replace(/[.#$\[\]\/]/g, '-')` antes de escribir en Firebase.
- Migración v3→v4: una sola vez, marcada en `moncon_hallazgos_meta_v4`; `moncon_hallazgos_v3` es respaldo de solo lectura.
- `syncEquipoToCiclos(equipo)` escribe `moncon_ciclos_config_v3/{equipo}` (`cycleDays`, `note`, `findingId`, `findingSince`, `findingCount`) y vuelve al ciclo estándar del área (`cicloEstandarDias` de `js/hallazgos-seguimiento.js`: `cicloObjetivoDias` del área, 28 d en Planta MLC) cuando no quedan hallazgos activos. Centro 360° también compara «Ciclo acotado» contra ese estándar, no contra 30.
- `ciclos.html` debe conservar las claves no-MH de `moncon_ciclos_config_v3`, en especial `_ruf_rul`.
- Importaciones de Excel históricos (todas): llave determinista. **Llaves nuevas se agregan completas; en las existentes solo se escriben los campos que cambiaron, y un vacío del Excel nunca borra** (`compararRegistrosIncrementales` → `descartarLlavesExistentes` → `revisarModificadas`/`cambiosDeCandidata` → `rutasSoloNuevas` + `rutasCambios` en `js/import-incremental-core.js` e `import-incremental.js`). Vacío = `undefined`, `null`, `''`, solo espacios/NBSP o un número no finito (`valorConDato`). Una fila que en un registro nuevo lleva valores por defecto o derivados (SAP: PENDIENTE, adjunto, tipo, área; Ciclos: r/t/tp/c) pasa `cambiosContra(actual)` para que en uno existente se compare solo lo que trae el Excel, contra lo leído de la base por llave (no contra la ventana de la pantalla). Las marcas `updatedAt`/`updatedBy`/`importadoPor`/`archivo` no cuentan como cambio. Nunca hagas `set()` de un nodo ni reemplaces un registro existente completo.
- Fechas de Excel/CSV: usa `js/fechas-excel.js` (serial con aritmética UTC, sistema 1904, dd-mm por defecto, fechas imposibles = ''). Ciclos lee con `raw:true`; con `raw:false` SheetJS entrega `m/d/yy` y se invierten día y mes.
- Auditoría: `window.MonconAudit.log(modulo, accion, entidad, detalle)`. Es solo anexar y requiere `audit.js` cargado.

## Seguimientos de condición (`seguimientos.html`)

- Datos: un registro por seguimiento en `moncon_fichas_equipo_v1/seguimientos/{MH}/{segId}` (nodo ya cubierto por las reglas publicadas: escriben administrador y analista; `firebase-rules.json` no cambia). Campos: `mh`, `area`, `titulo`, `motivo`, `origen` { tipo (`hallazgo`, `aviso_tag`, `aceite`, `om_sap`, `dynamox`, `intervencion`, `emergente`, `manual`), hallazgoId/intervencionId/om/detalle/fechaOrigen }, `puntos` [{ id, nombre, tecnica, fuente }], `plan` { frecuenciaDias, inicio, fechas }, `proximoControl`, `semanaPmsProximo`, `estado` (`ACTIVO`/`PAUSADO`/`CERRADO`), `severidad`, `cierre` { fecha, resultado, motivo, por }, `eventos/{id}` (línea de tiempo: CREADO, FRECUENCIA_ACORTADA/EXTENDIDA con `de`/`a` y motivo, PUNTOS_CAMBIADOS, CONTROL, PAUSADO/REANUDADO, CERRADO, REABIERTO…) y `controles/{id}` (fecha, resultados por punto con nivel NORMAL/A1/A2, tendencia, decisión). Tipo: `Moncon.Seguimiento` en `js/tipos.d.ts`.
- Reglas (todas en `js/seguimientos-core.js`, puro): cada cambio sale como **parche** de rutas y se escribe con `update()` sobre la ruta del módulo, nunca `set()` del nodo. Antes de escribir, `parcheSoloAgrega(existentes, parche)` exige que `eventos` y `controles` solo crezcan (no se reemplaza ni se borra historial). Acortar/extender la frecuencia y cerrar piden motivo de la lista `MOTIVOS` (o texto en «Otro»). Sugerencias (`js/seguimientos-sugerencias-core.js`: A1/A2 de TAG, aceite alerta/crítico, anomalía Dynamox) solo proponen; nada se crea solo.
- Sincronización en un solo sentido (`js/seguimientos-integracion-core.js`): Hallazgos → módulo. Un hallazgo «En seguimiento» crea o actualiza `{MH}/HAL_<id>` (`parcheDesdeHallazgo`). Al cerrar el hallazgo, o al volver de «En seguimiento» a «Abierto» sin cerrarlo, se **pregunta** «¿Cerrar también el seguimiento?» (`parcheCierreDesdeHallazgo` / `parcheFinSeguimientoDesdeHallazgo`, Resuelto + motivo editable). El módulo **nunca** escribe `moncon_hallazgos_v4`. «Crear seguimiento» en TAG, Aceite, Centro 360°, Control SAP y la emergente solo abre `seguimientos.html?nuevo=1&…` (`urlNuevoSeguimiento`).
- Control de Ciclos lee el módulo en vivo y un seguimiento ACTIVO más corto acorta el ciclo **mostrado** (chip «Seg. N D», `frecuenciaCicloPorEquipo`), **sin escribir `cycleDays`**; lo que cierra el ciclo sigue siendo la OM PROGRAMADA. La bitácora diaria SAP suma los controles del día del módulo (`seguimientosModuloDelDia`, `unirSeguimientosBitacora`).
- Migración (`js/seguimientos-migracion-core.js`, botón «Revisar migración» **solo administrador**): llaves fijas e idempotentes `HAL_<id>` (hallazgo ACTIVO con `enSeguimiento` o legado `EN_SEGUIMIENTO`; la misma llave que usa Hallazgos en vivo), `MIG_I_<id>` (intervención/emergente con seguimiento activo no validado) y `MIG_C_<MH>` (ciclo acortado a mano bajo el estándar del área, sin `findingId`, no en Stand By y sin otro seguimiento abierto). Vista previa con conteo por origen; abrir/cancelar no escribe; «Aplicar» pide confirmar y, justo antes de escribir, `parcheSoloNuevas` quita lo que haya aparecido desde la vista previa. Solo altas `{MH}/{llave}`; el origen (hallazgos, intervenciones, configuración de Ciclos) no se toca. Pruébala **solo** con el Firebase falso (`tests/e2e/seguimientos-migracion.mjs`), nunca contra producción.
- Pruebas: `tests/seguimientos*.test.mjs`, `tests/ciclos-seguimientos-modulo.test.mjs`; e2e `tests/e2e/seguimientos.mjs`, `seguimientos-migracion.mjs`, `hallazgos-seguimiento.mjs` y `bitacora-sap.mjs`.

## Tipos (chequeo sin migrar, roadmap fase 2)

- El código sigue siendo JavaScript: **no** se renombra nada a `.ts`, no hay paso de compilación y el build (Vite) no cambia. TypeScript (`devDependency`, Apache-2.0) solo **revisa**: `npx tsc -p tsconfig.json` (`allowJs` + `checkJs` + `noEmit`). Corre en el CI (job `tests-y-accesibilidad`).
- Alcance: los módulos listados en `files` de `tsconfig.json` (los `js/*core*.js`, `decision-rul.js`, `umbrales-norma.js`, `formato-cl.js`, `wa-texto.js` y `pancha-herramientas-chat.js`). Cada uno empieza con `// @ts-check` (excepto `kpis-compartidos-core.js`: lo importa el Worker de PanchItA con tsc estricto y `checkJs:false`, y el pragma lo obligaría a pasar `strict`; igual lo revisa el `checkJs` de la raíz) y sus funciones exportadas llevan JSDoc (`@param`/`@returns`). Para sumar un módulo: agrégalo a `files`, pon `// @ts-check` arriba, documenta lo exportado y deja `npx tsc -p tsconfig.json` en 0 errores.
- Modelos de datos en `js/tipos.d.ts` (solo tipos, no se carga en el navegador): `Moncon.Equipo` (activos_criticos, con `limitesIsoEquipo` → `Moncon.LimitesIsoEquipo`), `Moncon.MedicionVibracion` / `Moncon.LecturaDynamox`, `Moncon.ComponenteAceite`, `Moncon.Hallazgo`, `Moncon.OrdenSap`, `Moncon.Detencion`, `Moncon.ResultadoRul` (calcularRul), `Moncon.RangoRul` (rangoRulDePrediccion), `Moncon.AnomaliaDetalle` y `Moncon.ResultadoPredictivo` (resultados_predictivos_v1, con el rango P10/P50/P90 y los campos de anomalía). Úsalos en JSDoc: `@param {Moncon.Hallazgo[]} hallazgos`. Si cambias un nodo de la RTDB, actualiza su interfaz.
- Imports con `?v=`: tsc no sabe quitar el sufijo de cache-busting, así que en `tsc -p` esos imports quedan como `any` (`declare module '*'` en `tipos.d.ts`). Los tipos **entre** módulos los revisa `tests/tipos-entre-modulos.test.mjs`, que arma el mismo programa con la API de TypeScript resolviendo los imports sin `?v=`; corre con `npm test` y solo exige 0 errores en los módulos de `files`.
- Configuración no estricta a propósito (`strict: false`): primero se documenta; los errores que aparezcan se corrigen sin cambiar el comportamiento (anotación JSDoc, `/** @type {…} */ (x)`), y si un error es un bug real va en su propio commit con su test.

## Fechas y proyección

- Fechas de negocio en `dd-mm-aa` y hora local: no uses `toISOString()` para formatearlas.
- Informes (PDF, WhatsApp, presentación): fechas `dd-mm-aaaa`, números con coma decimal y nombres de archivo/referencias con `js/formato-cl.js` (`fechaCL`, `fechaHoraCL`, `numCL`, `nombreArchivoPdf`, `referenciaPdf`). No armes fechas a mano con `getDate()`/`padStart`.
- RUL con incertidumbre (roadmap fase 1): el nightly (`scripts/rul_probabilistico.py`) publica en `resultados_predictivos_v1/{mh}` y en cada `puntos[i]` los campos nuevos `rulP10`, `rulP50`, `rulP90` (días desde la corrida hasta zona D), `rulModelo` (`lineal`/`exponencial`/`medido`), `rulConfianza` y `probZonaD30d`, sin tocar los anteriores. En JS se leen y se escriben **solo** con `rangoRulDePrediccion` / `textoRangoRul` / `textoRangoRulCorto` / `fraseRangoRul` de `js/decision-rul.js` (Centro 360°: tarjeta, tabla y dictamen; PanchItA: `resumenEquipo.rul.rangoZonaD`). Descuentan los días desde `actualizadoEn` y descartan corridas de más de 7 días; sin rango, cada lugar sigue con `calcularRul`. Acierto: `scripts/backtest_rul.py` (sintético en CI; producción solo lectura con el workflow manual `backtest-rul.yml`).
- Semana PMS = semana ISO/SAP (lunes a domingo, ISO-8601, con semana 53), formato `PMSss-aaaa`, calculada en America/Santiago solo con `js/semana-pms.js`. La compañía confirmó que la PMS01-2027 parte el lunes 04-01-2027; la 53 de 2026 se fusionó en la PMS52-2026 (21-12-2026 al 03-01-2027, `SEMANAS_PMS_FUSIONADAS`). No uses semanas calendario (1–7 de enero) ni armes la semana a mano.
- `rulQueManda` (`js/decision-rul.js`): el KPI «RUL estimado» y la «Ventana crítica» del Centro 360°, y `diasMinimo` de PanchItA (`evaluarEquipo360`), toman vibración contra aceite con la vibración en el P50 del rango nocturno cuando existe (0 si ya está en zona D), igual que la tarjeta; sin rango, los días de `calcularRul`; empate = vibración. Con filtro de fechas activo se avisa que el rango usa todo el historial.

## Centro 360°: «por qué», anomalías, triaxial y umbrales por equipo (roadmap fase 4)

- «Por qué» del índice de salud: `calcularIndiceSaludEquipo` (`js/indice-salud.js`) devuelve `factores` [{ clave, factor, puntos (negativos), detalle }] ordenados del que más pesa al que menos: vibración, aceite, termografía, hallazgos abiertos (−10 crítico / −5 resto, tope −25), detenciones recientes (tope −15), días sin medir (−1 por día sobre 28, tope −15) y «El peor estado manda» cuando el tope recorta. 100 + suma de puntos = índice. Texto: `textoFactoresSalud`.
- «Por qué» del dictamen: `dictaminarEquipo` devuelve `factores` [{ fuente (Vibración/Aceite/Hallazgos/Paradas/CF+), motivo, nivel INTERVENIR|SEGUIMIENTO }] (`factoresDictamen`), intervenir primero. El Centro 360° los muestra en `#coSaludPorQue` y `#coDecisionPorQue`; PanchItA en `resumenEquipo.indiceSalud.factores` y `dictamen.factoresRiesgo` (texto corto). Días en los motivos con `enDias` («hoy», «en 1 día», «en unos N días»).
- Anomalías Dynamox: el nightly (`scripts/anomalia_dynamox.py`, z robusto MAD + Isolation Forest con persistencia) publica en `resultados_predictivos_v1/{mh}` los campos nuevos `anomaliaScore`, `anomaliaDesde` (aaaa-mm-dd), `anomaliaVariables` y `anomaliaDetalle` (`cruzaIsoBC`, `limiteBC`, `sensores`…). Se leen **solo** con `js/anomalia-dynamox.js` (`anomaliaDePrediccion`, `textoAnomalia`, `textoAnomaliaCorto`), que descarta corridas de más de 7 días: aviso `#coAnomaliaBox` del Centro 360° y `comportamientoAnomalo` en `resumenEquipo`/`pendientesHoy` («comportamiento anómalo desde dd-mm-aaaa … sin cruzar ISO todavía»).
- Tendencia triaxial: `seriesTriaxiales` (`js/centro-360-core.js`) arma desde `dynamox_lecturas_v2` (ejeX/ejeY/ejeZ) una serie por punto y métrica con el máximo diario por eje y sin días con el equipo detenido; queda en `dynamox.triaxial` y la sección `#coTriaxialSection` solo aparece si hay ejes (línea C/D ISO en velocidad, ventana de tiempo global).
- Umbrales ISO por equipo: campo nuevo `activos_criticos/{mh}/limitesIsoEquipo` = { bc, cd (mm/s RMS), autor, fecha ISO, activo }. Se edita en la ficha técnica (`fichas-equipo.html`) **solo con rol Administrador**, con `MonconUI.confirm` y registro en la auditoría (`fichas-equipo` / `editar_limites_equipo` o `quitar_limites_equipo`); lo escribe la app por acción del usuario con un update del campo (`js/limites-equipo-core.js`, flujo con confirmar/escribir/auditar inyectados). «Volver a la norma» no borra: deja `activo: false`. Lo leen `resolverLimitesVibracionEquipo` (`js/umbrales-norma.js`, `normalizarLimitesIsoEquipo`: 0 < B/C < C/D ≤ 50) y `scripts/rul_compartido.py` (`normalizar_limites_iso_equipo`, copia exacta) con prioridad sobre el grupo o soporte de la ficha y sobre el selector manual del Centro 360° (`origen: 'equipo'`, `porEquipo: true`, norma «… · B/C y C/D propios del equipo»); así lo usan el Centro 360°, el dictamen, el RUL, el heatmap, PanchItA y el nightly. Sin el campo (o inválido) todo sigue igual. `firebase-rules.json` valida el campo (Administrador y estructura); se publica con el workflow manual `publicar-reglas.yml`.
- PanchItA `resumenEquipo`: el resultado de una herramienta tiene tope de 2.400 caracteres (`MAX_CARACTERES_RESULTADO`). `compactarResumenEquipo` (`js/pancha-herramientas-chat.js`) ordena por importancia (RUL y rango, zona y límites ISO, dictamen y factores, anomalía, «por qué») y recorta primero lo menos importante (bitácora, diagnóstico espectral, lista de hallazgos, variables de aceite, detalle de la regresión, razones), anotando qué quitó en `recortado`. Si agregas campos, ponlos en el orden que corresponde y revisa `tests/resumen-pancha-tope.test.mjs`.

## Salud del activo: índice v2 explicable (`js/salud-activo-core.js`)

- **Un solo cálculo para los 3 caminos.** La página Centro 360°, `evaluarEquipo360` (lo que usa PanchItA) y el resumen mensual del portal (`js/informe-mensual.js`) llaman a `saludActivoDe360` (`js/centro-360-core.js`) sobre `aplicarCortesIntervencionDatos360(ensamblarDatosEquipo360(…))`, que arma las entradas y llama a `construirSaludActivo(mh, f, { ahora })`: mismo número en los tres. No depende de la ventana de fechas ni del selector Grupo/Soporte de la página. No calcules el índice por otro lado ni llames a `calcularIndiceSaludEquipo` directo desde la UI; si sumas una fuente, pásala por `saludActivoDe360` para que la tomen los tres (lo revisan `tests/salud-activo-core.test.mjs` y la e2e `tests/e2e/salud-activo.mjs`).
- **Entradas** (`f`, todas opcionales; `undefined` = la fuente no se consultó y no descuenta): `asset`, `vibracion` { nivel, fecha, valor, zona, fuente TAG/Dynamox } (límites por equipo con `limitesVibracionEquipo`), `aceite` { nivel, fecha, resumen }, `aceiteTendencia` (`evaluarAceiteEquipo`), `termografia`, `hallazgos`, `detenciones` (Paradas), `cicloCfg` (Ciclos), `sapOrders`, `seguimientos` (módulo, por MH), `informesOm`, `prediccion` (`resultados_predictivos_v1`: RUL P10/P50/P90 y anomalía, descartadas si tienen más de 7 días) y `grupo` («Fuera de su grupo»). Salida: `score`/`indice`, `banda`, `peorEstado`, `limitante`, `factores` [{ clave, factor, puntos, fuente, motivo, fecha, enlace }], `avisos` (sin puntos), `confianza` { nivel alta/media/baja, pct, fuentes }, `ciclo` { dias, origen, ultimaMedicion, fuenteUltimaMedicion, diasSinMedir } y `version` 2.
- **Pesos** (los suma `calcularIndiceSaludEquipo`, `js/indice-salud.js`; 100 + suma = índice, «el peor estado manda» recorta): vibración −35/−20/−10, aceite −25/−15/−8, termografía −25/−15/−8 (solo si hay dato), hallazgos abiertos −10 crítico y −5 resto (tope −25), detenciones imprevistas 30 d −10/−5 (tope −15), días sin medir −1 por día sobre el ciclo del equipo (tope −15), seguimiento con control vencido −5 (tope −10), OM vencidas −3 (tope −9), RUL P50 < 30 d −10 y < 90 d −5 (`probZonaD30d` ≥ 0,5 → ALERTA), anomalía Dynamox −5 (−10 si cruza ISO B/C), tendencia de aceite con nivel normal −5. Cambiar un peso es decisión del usuario: actualiza el comentario del módulo, esta lista y las pruebas.
- **Días sin medir:** ciclo del equipo = el configurado en Ciclos (o el estándar del área, 28 d) y, si un seguimiento ACTIVO del módulo pide menos, ese (`cicloDelEquipo`). Última medición = la más reciente entre la planilla de Ciclos (`ultimoCiclo.fecha`), la última OM programada del MH en NOTI/CTEC y el último control de un seguimiento del módulo (`ultimaMedicionEquipo`). Sin ninguna fecha no descuenta: aviso «Días sin medir: sin fecha», nunca 30 días supuestos.
- **Es informativo.** Puro (sin Firebase ni DOM) y no escribe en la base (el resumen persistido es la etapa 4). No cambia estados, alarmas, A1/A2, ISO, veredictos ni el ciclo. «Fuera de su grupo», seguimientos al día y OM pendientes sin vencer son avisos sin puntos.
- **Explicable:** cada factor y aviso lleva fuente, motivo, fecha (o «sin fecha») y enlace al módulo con `?mh=` (`enlaceModulo`, `PAGINA_MODULO`). El Centro 360° lo muestra en «¿Por qué este puntaje?» (`textoPorQueSalud`, `fechaClSalud`).
- **MH:** se normaliza solo con `normalizarMh` (`js/equipos-maestro.js`, la regla estricta de Dynamox); no escribas otra normalización en ningún módulo.
- **Hallazgos cerrados:** una sola lista, `ESTADOS_HALLAZGO_CERRADOS` (`js/umbrales-norma.js`: RESUELTO, CERRADO, MITIGADO, DESCARTADO, ATENDIDO, EJECUTADO, NORMALIZADO) con `esHallazgoAbierto`; la usan el índice, el WhatsApp de Hallazgos, la bitácora diaria SAP y el PDF de Hallazgos (que excluye DESCARTADO de «cerrados»). No copies la lista.

## Navegación por equipo (`js/enlaces-equipo-core.js`)

- **Una sola fuente de enlaces.** Toda URL «este equipo en otro módulo» sale de `urlModulo(modulo, { mh, id, om, hash })` (`MODULOS_EQUIPO`: centro, ciclos, hallazgos, seguimientos, tag, aceite, dynamox, sap, informes, paradas, fichas, espectros, mapa). El MH se normaliza con `normalizarMh`; `?id=` solo en Hallazgos y `?om=` en Control SAP e Informes OM. `salud-activo-core.enlaceModulo` la reutiliza. No armes `?mh=${encodeURIComponent(…)}` a mano en código nuevo.
- **Una sola lectura de `?mh=`:** `leerMhDeUrl(location.search)` (acepta también `?equipo=`) y `leerParametro` para `?om=`/`?id=`. Puro: sin Firebase, DOM ni `window`; tiene `// @ts-check` y está en `tsconfig.files`.
- **Módulos que filtran por `?mh=`:** Hallazgos (tarjetas e histórico; `?id=` sigue abriendo el hallazgo), Control SAP (todas las semanas del equipo y la OM de `?om=` resaltada con `aria-current`), Paradas (alcance y detenciones) y Sensores Dynamox (el TAG se compara con `coincideMh`). Mediciones TAG, Aceite, Informes OM, Seguimientos y Ciclos abren el equipo como antes, ahora con `leerMhDeUrl`. Comparar equipos siempre con `coincideMh` (MH27041 ≠ MH2704).
- **Aviso y menú (DOM en `js/enlaces-equipo.js`):** `montarFiltroMh` pinta «Filtrado por MHxxxx» (`role="status"`) con «Quitar filtro», que limpia `?mh=` y `?om=` con `history.replaceState` (`urlSinFiltroMh` conserva `?id=`, `?tab=`, `?orden=` y el `#hash`) y vuelve a la vista de siempre; el «Limpiar» de cada módulo también lo quita. `montarIrA` pinta el menú «Ir a…» (`<nav>` + `<details>`, Tremor, cabe en 390 px) con «Salud del activo» → `centro-operaciones.html?mh=…#coSaludPorQue`. Crea sus contenedores con id propio junto a un elemento del marcado: usa el elemento que devuelve, no `getElementById` de esos id (lo revisa `tests/tremor-paginas.test.mjs`).
- **No duplicar botones:** pasa en `excluir` los módulos que la vista ya enlaza (Centro 360°: los botones de la ficha Ciclos/Hallazgos/SAP/Vibraciones/Aceite, que ahora llevan `?mh=`; Seguimientos: su botón «Centro 360°»).
- **PDF:** con Hallazgos filtrado por equipo, el PDF sale solo de ese MH y lo dice (`sel.mh` en `filtrarParaPdf`): corporativo con subtítulo y fila «Equipo»; boletín con «Equipo: MHxxxx» en la línea de filtros (Estado · Severidad · Total, `opciones.equipoTexto` en `pdf-report.js`), no en el subtítulo, que se cortaba; presentación en la portada. El CSV/PDF de Control SAP y el PDF de Dynamox siguen a su tabla filtrada.
- No escribe en la base ni cambia el índice, estados o alarmas. Pruebas: `tests/enlaces-equipo-core.test.mjs` y la e2e `tests/e2e/enlaces-equipo.mjs` (Centro 360° → «por qué» → cada módulo filtrado → «Quitar filtro», 390 px claro/oscuro, axe, sin escrituras).

## Línea de tiempo del equipo (`js/linea-tiempo-core.js`, Centro 360°)

- **Núcleo puro** `construirLineaTiempoEquipo(currentData, { hitos, ahora })`: recibe el MISMO objeto que `saludActivoDe360` (lo que la página ya leyó); no hace lecturas nuevas a la base ni escribe. Fuentes (`FUENTES_LINEA`): Paradas, Intervenciones (y los hitos de `moncon_360_hitos_v1`, marcados «Solo en este equipo/navegador»), Hallazgos (abierto y cerrado, con `esHallazgoAbierto`: lista única de estados cerrados), Seguimientos (eventos, controles, creado, control vencido/próximo; el evento CONTROL se muestra como su control), OM SAP (ejecutada/cerrada con su semana PMS, programada o vencida con `omsPendientesEquipo`), Informes OM, Anomalía Dynamox y RUL / zona D (nightly vigente), Aceite, Mediciones TAG y Dynamox (máximo del día con zona ISO y límites del equipo) y Ciclo.
- Cada evento: `{ id, fecha, fuente, tipo, titulo, detalle, nivel, enlace, local? }`; `enlace` sale de `urlModulo` (`?mh=`, `?id=` del hallazgo, `?om=` de la OM). Fechas con `fechaLinea` (ISO, dd-mm-aa → 20aa, serial Excel, marcas de tiempo en hora de Chile). Orden: más nuevo primero, mismo día por el orden de `FUENTES_LINEA`, **sin fecha al final** («sin fecha»).
- **Página:** filtros por fuente (varias a la vez, `aria-pressed`) y rango (`RANGOS_LINEA`; con rango, los sin fecha quedan fuera), contador `aria-live` y «Ver 40 más» (`TANDA_LINEA`): nunca pintar la lista entera de una vez (Hallazgos llegó a bloquear 11,7 s por eso). «Ver más» enfoca el primer evento nuevo. Los cambios de banda del índice v2 no entran todavía: no hay historial persistido (etapa 4).
- No cambia el índice, estados ni alarmas. Pruebas: `tests/linea-tiempo-core.test.mjs` y la e2e `tests/e2e/linea-tiempo.mjs` (fuentes, orden, hito local, filtros, rango, ver más, enlace que abre Hallazgos filtrado, 390 px claro/oscuro, axe, sin escrituras).

## Índice de salud guardado (`js/salud-guardada-core.js`, etapa 4, la única que escribe en la base)

- **Rutas:** `equipos_resumen_v1/{MH}/salud/actual` = `{ indice, banda, descuentos[≤3 {clave, puntos}], version, calculadoEn }` (~150 B) y el historial FUERA del resumen, en `moncon_fichas_equipo_v1/saludHistorial/{MH}/{aaaa-mm-dd de Chile}` = `{ indice, banda }`. El historial no va dentro de `equipos_resumen_v1` porque ese nodo lo bajan entero el portal (relectura diaria) y la ronda de Pancha: con 400 días por equipo serían MB por lectura (meta: 360 MB/día gratis de la RTDB). Solo `update()` (nunca `set()`); el mismo día se pisa; si el día ya guardó lo mismo no se escribe; más de 400 días (`DIAS_HISTORIAL_SALUD`) se borran con `null`. Las reglas ya permiten ambos nodos a analista/administrador: no tocar `firebase-rules.json`.
- **Lecturas acotadas (costo RTDB):** por equipo abierto, `get` de `salud/actual` y `orderByKey + limitToLast(90)` del historial (~4 KB); antes de escribir, una consulta `orderByKey + endBefore(corte) + limitToFirst(50)` (casi siempre vacía). Nunca el nodo completo ni `onValue` sobre estos nodos. La tendencia y los eventos de la línea de tiempo cubren esos 90 días. El historial pasa por la copia local de `rtdb-lectura.js` (`leerConCache`, clave `rtdb_salud_historial_{MH}`, `TTL_LECTURA.saludHistorial` = 6 h; «Actualizar ahora» fuerza la red) y se reescribe con lo guardado después de cada escritura; `salud/actual` se lee siempre de la red (sin ella no se escribe). `historialConActual` completa el día de hoy desde `actual` cuando la copia es de ayer, para no reescribir el día.
- **Quién escribe:** el Centro 360° al abrir un equipo, con el índice que ya muestra (`saludActivoDe360`, sin recalcular en otro lado), 4 s después del último cálculo (`ESPERA_GUARDADO_SALUD_MS`) y solo si leyó antes el nodo. Si la base lo rechaza (rol sin permiso) no reintenta en esa visita. El nightly NO escribe: necesitaría bajar nodos completos de 12 fuentes cada noche y duplicar el armado de la página.
- **Interruptor:** `js/salud-guardada-config.js` → `SALUD_GUARDADA.escribirSaludGuardada` (`false` por defecto: solo lee; es un objeto congelado para que el build no lo pliegue). Activar = `true` + `bump.py` de ese archivo (cascada de `?v=` y `CACHE_VERSION`) + push; apagar = volver a `false` igual. No va en `config-planta.js` ni `auth.js`.
- **Lectura:** tendencia 30/90 días (Chart.js sin animación, «Sin historial aún» si no hay) bajo «¿Por qué este puntaje?», y en la línea de tiempo la fuente «Índice de salud»: cambio de banda o salto ≥ 10 puntos (`SALTO_SALUD`).
- **Resumen campo por campo:** `ciclos-sync` escribe `equipos_resumen_v1/{MH}` con `entradasResumenEquipo` (`js/resumen-equipo-core.js`): nunca volver a reemplazar el nodo completo del equipo, porque borraría `salud`.
- El cálculo del índice no cambia. Pruebas: `tests/salud-guardada-core.test.mjs`, `tests/resumen-campo-a-campo.test.mjs` y la e2e `tests/e2e/salud-guardada.mjs` (lecturas acotadas; apagado = sin escrituras; encendido = rutas exactas, recorte e idempotencia; 390 px, axe).

## Mediciones TAG: «Fuera de su grupo» (aviso informativo)

- Regla en `js/grupo-mediana-core.js` (pura, `PARAMETROS_GRUPO`): grupo = familia (`clasificarFamiliaEquipo`) + configuración de poleas de la última medición + mismo punto y dirección; pares = medición más cercana de cada otro equipo en ±21 d; ≥5 puntos contando el evaluado; MAD/mediana ≤ 0,15; marca solo si el valor es > 1,0 mm/s **y** > 1,75× la mediana de los demás (validado con datos reales: 0,55 % de marcas falsas). Los puntos se leen con `seriesTodosLosPuntosTag` de `mediciones-tag-graficos-core.js` (misma lectura que el gráfico, una pasada por equipo).
- `js/grupo-mediana-ui.js` pinta `#mtGrupoAviso` (bajo el veredicto) y la sección «Fuera de su grupo (informativo)» del PDF de la página. Lee todo `moncon_mediciones_tag_v1` en **solo lectura** con `leerConCache` (copia de 6 h) y prepara los pares en pausas cortas. No es una alarma: no cambia el estado, el veredicto ni los avisos A1/A2. Sin grupo válido o sin punto marcado no muestra nada. Prueba: `tests/e2e/fuera-grupo.mjs`.

## Presupuesto de bytes RTDB (cuota gratis: 360 MB/día de descarga)

- La RTDB cobra cada byte descargado (páginas, nightly, ronda de Pancha y respaldo). Meta: uso normal (10-15 usuarios por turno) bajo ~250 MB/día.
- Historiales que solo crecen se leen con copia local incremental (`js/rtdb-sync-core.js` + `sincronizarPorEquipo` / `sincronizarPlano` en `rtdb-lectura.js`): completa 1 vez por semana por navegador (`TTL_SYNC.completo`), y cada 6 h solo lo nuevo. Mediciones TAG por MH con `orderByKey().startAfter(última clave)` (llaves `IMP_{MH}_{fecha}_…`); `dynamox_lecturas_v2` con `orderByChild('fechaIso').startAt(marca)` (índice publicado). La copia lleva uid y versión (`VERSION_COPIA_SYNC`): otro usuario o formato nuevo = lectura completa. Sin red se usa la copia; si IndexedDB falla se lee completo como antes. Ediciones y borrados de registros viejos llegan con la completa semanal.
- Copias compartidas: `rtdb_tag_sync_v1` (Fuera de su grupo, informe mensual, sugerencias de Seguimientos) y `rtdb_dynamox_lecturas_sync_v1` (informe mensual). No abrir otra lectura completa de esos nodos: usar la copia.
- Reabrir una escucha vuelve a bajar todo su resultado; una escucha abierta solo recibe cambios. Por eso `PAUSA_OCULTA_MS` es 30 min y las escuchas de uso ocasional se abren recién al usarlas (hallazgos del Reporte WhatsApp en Control SAP).
- `tests/e2e/bytes-rtdb.mjs` (en CI) falla si una página pasa su presupuesto, en KB de RTDB con datos de volumen planta (`datos-volumen.mjs`):

| Página | Fría (1.ª visita) | Tibia (recarga) | Vencida (copias vencidas) |
|---|---|---|---|
| Mediciones TAG (`?mh=`) | 17 000 | 100 | 150 |
| Control SAP | 500 | 80 | 480 |
| Portal (`index.html`) | 3 700 | 530 | 3 700 |
| Hallazgos | 3 100 | 510 | 3 100 |
| Seguimientos | 320 | 20 | 320 |
| Centro 360° (`?mh=`) | 3 650 | 630 | 3 650 |

- Los 3000 hallazgos de `datos-volumen.mjs` llevan fotos con la forma que queda tras «Revisar fotos» (1 de cada 3 con portada + 2 adjuntos; 1 de cada 10 de Terreno con 3 fotos en `media` y `adjuntos`; solo URLs de Cloudinary con miniatura w_400 por URL). Por eso Portal, Hallazgos y Centro 360° suben (enero 2027, ~+1,6 MB en fría y ~+200 KB en tibia). La prueba falla si alguna respuesta de la RTDB trae Base64: con fotos en Base64 (forma real antes de migrar, ~165 KB por hallazgo) la escucha de hallazgos activos bajaría cientos de MB.
- Referencia real (exportación de producción, enero 2027): los 50 hallazgos activos pesaban 8,35 MB por apertura con Base64 y ~75 KB tras migrar.
- Si una página nueva lee un nodo grande, agrégala a `PRESUPUESTO` en la prueba. Subir un presupuesto requiere decir por qué en el commit.

## Fotos de hallazgos: nunca Base64 en la RTDB

- `moncon_hallazgos_v4` (y `moncon_seguridad_v1`) guardan **solo URLs https** (Cloudinary; Storage en datos antiguos). Cada página que escucha los hallazgos activos baja el nodo entero al abrir: una foto en Base64 (100-260 KB) se descargaba en cada apertura (exportación de enero 2027: 95 % del nodo era Base64).
- Núcleo puro `js/fotos-rtdb-core.js`: `esBase64`, `sinBase64` (guardia antes de cada escritura), `adjuntoSubido` (miniatura = la misma URL con `w_400,c_limit,q_auto,f_auto`; video = portada `so_0`), `adjuntoPendiente` (url vacía, `originalLocal`, `pendiente`), `planFotos` / `parcheMigracion` / `migrarFotos`.
- Sin nube (sin red, Cloudinary caído o sin configurar): el adjunto va «pendiente» y el archivo queda en IndexedDB (`moncon_terreno_v1`; la web usa la cola `WEB-<id>` con `origen: 'web_hallazgos'`, que Terreno no lista). `subirOriginalesPendientes` (terreno-sync) lo sube al volver la conexión y parcha solo `url`/`thumbUrl`/`foto` (`parcheOriginalSubido`). Nunca una miniatura dataURL.
- `saveFindings` pasa lo nuevo o cambiado por la guardia; en un registro antiguo que aún trae Base64 escribe solo los campos cambiados. Editar un hallazgo con foto antigua en Base64 la sube en ese momento. Un respaldo JSON importado sube sus fotos Base64 antes de escribir.
- PDF (`fotosDeHallazgo`, `planFotosSeguridad`, galería de Seguridad): solo URLs remotas (derivados w_1024 / w_400); Base64 y pendientes no van.
- «Revisar fotos» (botón **solo administrador** en Hallazgos, `js/hallazgos-fotos-migracion.js`, import dinámico): vista previa con hallazgos, campos, imágenes distintas y MB (no escribe); «Migrar» pide confirmar, descarga un respaldo JSON **antes** de escribir, sube cada Base64 una vez con el preset sin firma (sin API secret, sin `public_id`) y escribe `update()` por hallazgo (`moncon_hallazgos_v4/{id}`), nunca el nodo. Idempotente (lo ya migrado se salta) y reanudable (caché hash → secure_url en `localStorage` `moncon_migracion_fotos_v1`). Una miniatura Base64 junto a una foto que se sube no se sube aparte. Pruébala **solo** con el Firebase falso y Cloudinary simulado: `tests/e2e/hallazgos-fotos-migracion.mjs` (réplica sintética, o `EXPORT=/ruta/copia.json` con una copia de la exportación real).
- Pruebas: `tests/fotos-rtdb-core.test.mjs`; e2e `terreno-miniatura`, `terreno-cloudinary` y `hallazgos-web-subida` fallan si una escritura a hallazgos lleva `data:image`.

## Forma de onda (Espectros IA › Diagnóstico numérico)

- Lectores escritos desde la especificación en `js/forma-onda-lectores.js`: UFF/UNV dataset 58 (ASCII y 58b binario), CSV/TXT de alta frecuencia y WAV PCM. No copies código de pyuff ni vibro-formats (sin licencia clara).
- Cálculo en Web Worker, JavaScript puro sin WASM: RMS, pico, pico a pico, factor de cresta y curtosis; espectro Welch, kurtograma rápido, envolvente y STFT. `js/forma-onda-diagnostico.js` (funciones puras) une el resultado con `diagnostico-espectral.js`: rodamiento (BPFO/BPFI/BSF/FTF con la base de rodamientos) sobre la envolvente, patrones de eje sobre el espectro en velocidad, engranes (GMF y bandas laterales). UI en `js/forma-onda-ui.js` (`#foSection`), con generador de señal sintética.
- Las señales se guardan **solo** en IndexedDB del navegador (`moncon_formas_onda_v1`, `js/forma-onda-almacen.js`): nada va a la RTDB ni a Storage. PanchItA las lee con la herramienta de página `formaOndaCargada` (mismas cifras que la pantalla).

## Informe mensual automático (roadmap fase 4)

- `scripts/informe_mensual.py` genera el PDF del mes en **solo lectura** (GET con la cuenta de servicio; sin escrituras, lo verifica su test): hallazgos, ciclos, SAP, paradas, confiabilidad, RUL y anomalías del nightly, y el «Backtest RUL» si hay historial. Identidad del PDF corporativo (fechas dd-mm-aaaa, coma decimal), matplotlib + reportlab. Workflow `.github/workflows/informe-mensual.yml`: manual y el día 1 a las 08:00 America/Santiago; sube el PDF como artefacto y no envía correos. Prueba local: `python scripts/informe_mensual.py --sintetico`.
- No confundir con `js/informe-mensual.js` (resumen ejecutivo en pantalla, `construirResumenMensual`).

## UI, TV y gráficos

- Usa `window.MonconUI.toast/confirm` en vez de `alert/confirm`; requiere `ui.js` cargado.
- Modo TV: `js/tv.js` más un script inline temprano que lee `?tv=1|0` y `localStorage.moncon_tv`; la clase `tv-mode` se aplica en `<html>`.
- En Chart.js usa `devicePixelRatio: Math.max(2, devicePixelRatio)` y escala fuentes/líneas con `uiScale()` (1.6 en TV) para que se vean nítidos en pantalla grande. El plugin global de `js/movimiento-core.js` le pone tope 2 en lienzos grandes (ver «Movimiento»): no lo subas a mano por gráfico.
- El modo TV es global; no lo implementes solo en una página.

## Movimiento: gráficos y animaciones que no gastan cuando no se ven (`js/movimiento-core.js`)

- Lo instala `js/ui.js` una vez por página (`instalarMovimiento(window)`, idempotente; `window.__monconMovimiento.estado()` para pruebas). Solo presentación: nunca cambia qué datos se muestran. Sin librerías.
- **Movimiento reducido** (`prefers-reduced-motion`): `Chart.defaults.animation = false` y cada gráfico sin animación (plugin `moncon-movimiento` en `beforeInit`/`beforeUpdate`, aunque el módulo pida `{ duration }`); las animaciones CSS infinitas quedan quietas.
- **Animaciones CSS infinitas** (esqueletos `[data-skel]`, `fa-spin`, pulsos del mapa): se pausan con la pestaña oculta o fuera de la vista (IntersectionObserver) con Web Animations API, sin tocar estilos, y vuelven al verse. Un esqueleto que sigue vacío `PAUSA_ESQUELETO_MS` (10 s) deja de brillar (medido: el chip del clima sin red y la insignia de alarmas del Portal gastaban ~10 % de CPU en reposo, también en Modo TV). No agregues `setInterval`/rAF que repinten sin esto.
- **Intervalos que repintan:** usa `bucleVisible(fn, ms, { ponerseAlDia })`: solo existe con la pestaña visible y al volver llama `fn` una vez (reloj del Portal) o no (`ponerseAlDia: false`, rotación del Modo TV).
- **Densidad:** `dprTope(dpr, ancho, alto)` = tope `TOPE_DPR` (2) en lienzos grandes (≥ `AREA_LIENZO_GRANDE` px² CSS o sin tamaño aún); los chicos conservan la nativa y nunca sube (PDF con 1 sigue en 1). El plugin lo aplica a todo Chart.js; lienzos propios (forma de onda) lo llaman directo. En pantallas 3x los lienzos y sus imágenes en PDF pasan de 3× a 2× (el PDF del Centro 360° baja de ~377 a ~265 KB con las mismas 11 imágenes).
- **No difiere el primer dibujo** de los gráficos: medido (412 px, CPU 4×), dibujar cuesta 1-35 ms por gráfico frente a cientos de ms de armado; para no armar gráficos bajo el pliegue usa `graficoVisible` de `vendor-loader.js` (Control SAP, Mapa), con su `forzarGraficoVisible` antes del PDF.
- Pruebas: `tests/movimiento-core.test.mjs` y la e2e `tests/e2e/movimiento.mjs` (reducido, pestaña oculta con contadores de rAF/setInterval, fuera de vista, esqueleto, gráficos al entrar en vista con densidad 2, PDF del Centro 360°).

## Biblioteca técnica

- Contenido en `js/biblioteca-contenido.js` (`KNOWLEDGE`, `MACHINES`, `ARTICLES`, `GLOSSARY`); UI en `js/biblioteca-tecnica.js`.
- `norm()` convierte `-`, `_` y `/` en espacios: alias y claves con guiones deben seguir encontrando su ficha.
- El simulador solo usa fichas con `orbit.components`; no asumas que toda ficha nueva tiene órbita.

## Convenciones de edición

- Archivos en UTF-8 con acentos. En PowerShell lee/escribe con `-Encoding UTF8` o `[System.IO.File]::WriteAllText(..., UTF8Encoding($false))`; `Set-Content` sin encoding corrompe tildes y ñ.
- Hay BOM mixto (algunos HTML sin BOM, `auth.js`/`ui.js` con BOM). Haz ediciones puntuales; no reescribas HTML completos solo por estilo.
- Existe `.git`, pero `git` no está en PATH en este entorno. Verifica con `git --version` antes de prometer commits; si falta, los cambios quedan solo en disco.
