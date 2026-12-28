# MONCON Suite — Mina Los Colorados

Suite web de **monitoreo de condición (CPM)** para la planta de Mina Los Colorados: ciclos de
medición, hallazgos, órdenes SAP, sensores Dynamox, aceite, vibraciones y termografía en un solo
lugar. Son archivos HTML/JS estáticos publicados en GitHub Pages y sincronizados en tiempo real con
Firebase Realtime Database.

**Proyecto open source.** El código se publica bajo licencia MIT (`LICENSE`). Toda dependencia nueva
debe tener licencia MIT, Apache-2.0, ISC, BSD, OFL o MPL-2.0, y los modelos de IA deben ser abiertos
y gratuitos. No se agrega código AGPL ni de licencia no declarada.

## Estado actual (diciembre 2026)

| Ámbito | Estado |
| --- | --- |
| Planta MLC | En **pruebas funcionales**. Es el único ámbito en uso. |
| Mina MLC (END en estructuras y aceite en equipos móviles) | **Proyecto**, sin código. Diseño en `docs/diseno-v2.md`. |
| Otras faenas (multifaena) | **Proyecto**, sin código. Mismo documento. |

## Qué hace hoy el sistema

| Archivo | Módulo | Qué hace |
| --- | --- | --- |
| `index.html` | Portal | Acceso con cuenta corporativa, accesos a los módulos, KPI en vivo con minitendencia diaria, mapa de calor de mediciones por área y semana, chat de Pancha. |
| `ciclos.html` | Control de ciclos | Ciclo de 28 días por equipo MH: última medición, próxima según semana PMS, vencidos, próximos, fuera de ciclo, motivo de no medición, críticos, tracker de los últimos 8 ciclos e importación de la planilla diaria (solo agrega lo nuevo). |
| `hallazgos.html` | Bitácora de hallazgos | Registro de anomalías (terreno, plataformas, SAP, externo) con fotos, seguimiento hasta el cierre, ranking por área y equipo, informe para WhatsApp y exportación a Excel. |
| `terreno.html` | CPF Terreno | Formulario móvil para reportar hallazgos en terreno, con historial local y cola de envío cuando no hay señal. |
| `control-sap.html` | Control de gestión SAP | Carga del export SAP con mapeo de columnas, avisos y órdenes PMS, notificaciones, cierre técnico (CTEC) y KPI de gestión. Cruce con Ciclos. |
| `sensores-dynamox.html` | Sensores Dynamox | Inventario de sensores, carga de reportes Excel o pack multi-CSV con mapeo, estado por sensor y sincronización con Ciclos. Solo agrega lecturas nuevas e informa cuántas se omitieron. |
| `centro-operaciones.html` | Centro de operaciones 360° | Vista por equipo: tendencias, hallazgos, órdenes SAP, severidad ISO 20816-3, RUF y RUL, con un rango de tiempo único (24 h a 1 año, últimas N mediciones o fechas) y cursor sincronizado entre gráficos. |
| `informes-om.html` | Informes técnicos por equipo | Ficha del equipo y sus componentes, cambios de componente, informes por OM/MH y total de informes precalculado para el portal. |
| `analisis-aceite.html` | Análisis de aceite | Muestras por equipo y componente (horas de aceite y componente, ISO 4406, viscosidad), condición normal, seguimiento (A1) o aviso (A2), recomendación y aviso SAP. |
| `mediciones-tag.html` | Mediciones por TAG | Historial de mediciones por punto y TAG, con importación incremental. |
| `espectros-ia.html` | Diagnóstico espectral | Lectura de capturas FFT y forma de onda (Dynamox, SKF, Fluke) bajo ISO 20816. Usa Gemma 4 (Apache-2.0) a través del Worker. |
| `mapa-planta.html` | Mapa de planta | Mapa multinivel de activos con criticidad, críticos activos y equipos en alerta. |
| `biblioteca.html` | Biblioteca técnica | Conceptos por nivel, glosario, guía por máquina, buscador de fallas y simulador de espectros. No escribe en la base. |
| `usuarios.html` | Usuarios y roles | Aprobación de solicitudes @ndtcpf.cl y gestión de perfiles (administrador, analista, usuario). Solo administradores. |

### Pancha (asistente)
Bot de preguntas sobre los datos de la suite. Responde con cifras calculadas en código según norma
(ISO 20816-3, ISO 4406, ISA-18.2) y cita la evidencia. Corre en un Cloudflare Worker
(`worker-pancha/`) con modelos abiertos (gpt-oss vía Groq u OpenRouter). Recuerda los últimos
6 turnos solo en el navegador. No escribe en la base.

### Automatizaciones (GitHub Actions)

| Workflow | Cuándo | Qué hace |
| --- | --- | --- |
| `ci.yml` | Cada push | Pruebas Node, pruebas del Worker, accesibilidad (axe) y build. |
| `rtdb-backup.yml` | 01:00 Chile | Respaldo cifrado de la base, 30 días. Requiere secretos. |
| `nightly-predictivo.yml` | 03:00 Chile | Pronóstico, RUL, anomalías y confiabilidad en Python; escribe solo en `resultados_predictivos_v1`. |
| `nightly-pancha-eval.yml` | 04:00 Chile | Evalúa a Pancha con 40 casos. |
| `pancha-ronda.yml` | 07:00 y 19:00 Chile | Ronda de revisión de Pancha. |
| `deploy-pages.yml` | Manual | Publica `dist/` (opcional; Pages ya se publica en cada push a `main`). |

### Reglas de datos
- Solo equipos MH (`MH` + 3 a 6 dígitos + letra opcional).
- Importaciones de Excel: los registros nuevos se agregan completos; en los que ya existían solo se
  actualizan los campos que cambiaron (ej. estado SAP de LIB a CTEC). Un campo vacío nunca borra un
  dato y toda importación se puede deshacer. Hallazgos y Mediciones por TAG solo agregan.
- Los KPI y el mapa de calor se leen de resúmenes precalculados (`equipos_resumen_v1`,
  `kpis_portal_v1`) para bajar menos datos.
- Colores de alarma fijos según ISA-18.2.

### Pendientes conocidos
- Desplegar `worker-pancha` y publicar `firebase-rules.json`.
- Cargar los secretos `FIREBASE_SERVICE_ACCOUNT_JSON` y `RTDB_BACKUP_PASSPHRASE` para que corran
  respaldo y predictivo.
- RUL sin datos de RMS ni temperatura: Dynamox no los exporta en el Excel actual.

## Tecnología y licencias

| Pieza | Licencia |
| --- | --- |
| Código de MONCON | MIT |
| Tailwind CSS, Chart.js, uPlot, SheetJS (CE), Font Awesome Free (código) | MIT / Apache-2.0 |
| Geist (fuente) | OFL-1.1 |
| DuckDB-WASM, Perspective | MIT / Apache-2.0 |
| Python nocturno: Chronos-Bolt, STUMPY, PyOD, lifelines, ProgPy | Apache-2.0 / BSD / MIT / NASA OSA |
| Modelos de IA: gpt-oss, Qwen, Gemma 4 (visión) | Apache-2.0 |

Firebase (Auth y Realtime Database), Cloudflare Workers y GitHub Pages son servicios gratuitos
de terceros, no open source; el código que corre sobre ellos sí lo es.

## Tema visual

Un solo tema: Tremor (React + Tailwind) en modo claro y oscuro, en `css/tremor.css` y
`js/tema-tremor.js` (sigue al sistema hasta que se elige con el botón; la elección queda en
`localStorage.moncon_tremor_tema`). Paleta gray + blue-500, tipografía Geist. Los colores de
estado siguen ISA-18.2 y se usan solo en semáforos. Diseño adaptable probado en 360, 390, 768, 1024 y
1440 px.

## Marca y recursos gráficos

| Archivo | Uso |
| --- | --- |
| `assets/logo-cpf.png` | Logo de CPF Ingeniería Ltda. en el login, cabeceras y favicon. |
| `assets/login-industrial.jpg` | Fondo del login (Pexels, ID 29590119, licencia gratuita). |

## Autenticación y roles

La suite usa **Firebase Authentication** con correo y clave. Ya no existe la clave compartida
`Moncon2027` ni la validación por hash en el navegador.

- Cada persona tiene su propia cuenta: por auto-registro con aprobación del administrador o, para
  la primera cuenta administradora, creada en Firebase Console → Authentication → Users.
- Al iniciar sesión, `js/auth.js` carga `usuarios/{uid}` y `roles/{uid}`.
- Si la cuenta no tiene perfil/rol, la solicitud está pendiente o la cuenta está inactiva, se
  bloquea el acceso al portal y se muestra el estado de la solicitud.
- El botón **Salir** cierra la sesión de Firebase.
- Si se abre un módulo sin sesión, se redirige al portal.
- La interfaz oculta acciones según el rol con atributos `data-roles`; las reglas de Firebase son
  la barrera real.

### Perfiles

| Perfil | Alcance |
| --- | --- |
| **Administrador** | Control total: usuarios/roles, configuración de ciclos, hallazgos, RUL, exportaciones, eliminación y auditoría. |
| **Analista** | Gestión técnica: crear/editar/cerrar hallazgos, seguimientos, ciclos, análisis RUL y reportes. No gestiona usuarios ni elimina registros. |
| **Usuario** | Perfil de terreno: lectura de tableros, historial y análisis. En esta fase las acciones de escritura están restringidas a administrador/analista. |

La evolución prevista es migrar hallazgos a registros por ID para que el perfil Usuario pueda crear
y hacer seguimiento solo de sus propios hallazgos, sin sobrescribir el resto de la bitácora.

### Crear la primera cuenta administradora

1. Firebase Console → Authentication → **Sign-in method** → habilitar **Email/Password**.
2. Authentication → **Users** → **Add user**: crear el correo del administrador y su clave.
3. Copiar el **UID** del usuario.
4. Realtime Database → **Data**: crear `roles/{uid}` = `{ "rol": "administrador" }`.
5. Crear `usuarios/{uid}` = `{ "nombre": "Nombre", "email": "correo@cpf.cl", "activo": true, "areas": [] }`.
6. Publicar las reglas de `firebase-rules.json`.
7. Entrar al portal con esa cuenta.
8. Desde **Usuarios y Roles**, registrar los demás UIDs, roles, áreas y estado.

> Las cuentas se crean en Firebase Authentication; el módulo **Usuarios y Roles** asigna el perfil,
> el rol, las áreas y el estado. El módulo no crea la cuenta de Authentication: solo administra su
> perfil y permisos.

### Contraseñas y primer acceso

- **Auto-registro (recomendado):** la persona crea su cuenta desde el login con su correo
  `@ndtcpf.cl` y su propia contraseña. El administrador solo aprueba y asigna el rol.
- **Creación manual:** el primer administrador (y casos especiales) se crea en Firebase
  Authentication; luego se registra su UID en **Usuarios y Roles**.
- El administrador **no puede ver ni definir** la contraseña final. Puede enviar enlaces de
  restablecimiento con **Restablecer clave**, cambiar el rol, desactivar la cuenta o eliminar el
  perfil. Firebase nunca expone las contraseñas y no se deben almacenar en Realtime Database.
- La creación de cuentas **desde un formulario del administrador** requiere una Cloud Function con
  el Admin SDK (plan Blaze). Con el auto-registro no es necesaria para el flujo normal.

### Auto-registro y aprobación

Para evitar crear cada cuenta en Firebase Console:

1. La persona entra al login y pulsa **“Crear cuenta”**.
2. Se registra con un correo **@ndtcpf.cl** y una contraseña propia.
3. La cuenta queda **pendiente** en el nodo `solicitudes/{uid}` y recibe un correo de verificación.
4. El administrador entra a **Usuarios y Roles → Solicitudes Pendientes**.
5. Pulsa **Aprobar**, elige el rol, las áreas y guarda.
6. La app crea `usuarios/{uid}` y `roles/{uid}` y marca la solicitud como aprobada.
7. La persona pulsa **Actualizar estado** en su pantalla de espera y entra al portal.

Mientras la solicitud esté pendiente o rechazada, la cuenta **no puede leer ni escribir** los nodos
de la suite: las reglas exigen un perfil activo (`usuarios/{uid}/activo = true`).

El administrador también puede **Rechazar** una solicitud. Para volver a habilitarla, puede aprobar
manualmente el UID desde el formulario de usuarios o ajustar la solicitud en Firebase Console.

> El dominio permitido está en dos lugares: el formulario de registro (`js/auth.js`) y la regla de
> `solicitudes` en `firebase-rules.json`. Si cambia el dominio corporativo, actualiza ambos.
> La regla de `solicitudes` solo permite al usuario crear su solicitud con estado `pendiente` y
> `emailVerified: false`; no puede escribir `rol` ni `activo`.
> Todos los perfiles deben tener `activo: true`; las reglas de datos exigen ese campo.

### Diagnóstico de acceso

- **El login indica que no hay perfil o rol:** revisa que existan `roles/{uid}` y `usuarios/{uid}`,
  con el rol en minúsculas (`administrador`, `analista`, `usuario`) y `activo: true`.
- **Nodo `Roles` con mayúscula:** Firebase distingue mayúsculas. El nodo correcto es `roles`
  (minúscula). Crea `roles/{uid}` con `{ "rol": "administrador" }`, crea `usuarios/{uid}` con el
  perfil y luego elimina el nodo antiguo `Roles`.
- **Una solicitud pendiente no aparece en Usuarios y Roles:** confirma que publicaste las reglas de
  `firebase-rules.json`; el administrador necesita leer `solicitudes` y el usuario necesita crear
  la suya.
- **La cuenta se creó pero no quedó la solicitud:** vuelve a intentar el registro. La app elimina
  la cuenta recién creada cuando no puede guardar la solicitud, para liberar el correo.
- **Orden de activación:** primero crea el perfil/rol del administrador y publica las reglas;
  después habilita el auto-registro para el resto del equipo.

### Creación manual en Firebase Console

1. Authentication → **Add user** con el correo y una contraseña temporal.
2. Copiar el UID.
3. Registrar el UID, nombre, correo y rol en **Usuarios y Roles**.
4. Enviar **Restablecer clave** para que la persona cree su contraseña definitiva.

## Regla principal: solo equipos MH

Todo el flujo de datos está restringido a equipos cuyo código empieza con **`MH`**:

- Al **leer** desde Firebase se descartan los registros que no sean MH.
- Al **guardar** se filtran antes de escribir en la nube.
- Al **importar Excel/JSON** se omiten las filas cuyo equipo no cumpla el formato MH.
- En `ciclos.html` la configuración por equipo también se filtra por código MH.
- En el portal (`index.html`) los KPIs solo cuentan registros MH.

Formato aceptado: `MH` + entre 3 y 6 dígitos + una letra opcional (ej. `MH2702`, `MH27100A`).

> Si un archivo Excel contiene equipos de otra familia, esos registros **no** se cargan y se
> informan como excluidos en el mensaje de resultado.

## Bitácora de Hallazgos y Seguimiento (`hallazgos.html`)

El módulo de Hallazgos pasa de ser un simple registro de anomalías a una **bitácora completa de
condiciones** con memoria de seguimiento, sincronización automática con el Control de Ciclos y
análisis por área y equipo.

### Flujo general

1. **Origen**: cada hallazgo se registra con un campo `origen` que clasifica la fuente:
   `TERRENO` (inspección en planta), `PLATAFORMA` (plataforma de análisis), `SAP` (aviso SAP/OM) u
   `EXTERNO` (reporte externo). Los filtros incluyen el origen y el reporte de WhatsApp lo resume.
2. **Frecuencia sugerida**: al elegir la severidad, el formulario propone la frecuencia de
   seguimiento (`CRITICA` 3 días, `ALTA` 7 días, `MEDIA` 15 días). Se puede ajustar por hallazgo y
   también **configurar por pantalla** en el enlace **“Configurar”** del formulario: los valores se
   guardan en el navegador (`localStorage`, clave `moncon_hallazgos_freq_v1`) y se aplican a nuevos
   hallazgos e importaciones sin frecuencia. La sincronización con Ciclos usa la frecuencia más
   urgente entre los hallazgos activos del equipo.
3. **Ayuda / memoria de seguimiento**: el hallazgo guarda un arreglo `seguimientos[]` con cada
   control (`fecha`, `nota`, `proximo`, `auto`). El último seguimiento se muestra en la tarjeta y
   en la sección de memoria del historial resuelto.
4. **Sincronización con Control de Ciclos**: con el checkbox **“Crear / actualizar seguimiento
   automático en Control de Ciclos”** (activado por defecto), al guardar, registrar seguimiento,
   resolver, reabrir, reprogramar o eliminar se ejecuta `syncEquipoToCiclos(equipo)`, que escribe en
   `moncon_ciclos_config_v3/{equipo}`:

   - `cycleDays`: la frecuencia más urgente entre los hallazgos activos del equipo (mínimo entre
     las frecuencias, rango 1–365).
   - `note`: la nota del hallazgo prioritario (severidad más crítica) o el último seguimiento
     registrado (con prefijo `[N hallazgos]` si hay más de uno).
   - `findingId`, `findingSince`, `findingCount`: referencia del hallazgo activo y conteo.

   Cuando el último hallazgo activo del equipo se resuelve o se elimina, la configuración vuelve a
   `cycleDays: 30` y limpia la nota (`findingId`, `findingSince` y `findingCount` se eliminan).

5. **Cierre y histórico**: al marcar **“Problema Resuelto”** el hallazgo pasa a estado `RESUELTO` con
   `fechaResuelto` y `notaCierre` y queda disponible para el análisis. Se puede reabrir o eliminar.
6. **Análisis por área y equipo**: el tab **Ranking** ahora incluye tarjetas compactas del
   **“Resumen de Fallas por Área”** con totales, activos, resueltos, críticos y tasa de resolución.
   Al hacer clic en una tarjeta se abre el **detalle del área**: KPIs, tendencia mensual, desglose
   por origen, componentes recurrentes, tabla de equipos del área (con acceso a su historial) y lista
   de hallazgos del periodo. El **desglose por origen** también aparece por equipo en el ranking.
7. **Tendencia y técnica**: el mismo tab incluye:
   - **Tendencia Mensual** (detectados vs. resueltos) con totales y balance del periodo.
   - **Fallas por Técnica** (vibraciones, termografía, END, etc.) con total, activos y críticos.
   - La tendencia particular de cada área se muestra dentro del **detalle del área**.
8. **Filtro de periodo**: el selector **Periodo** del tab de análisis permite ver
   `Todo el histórico`, `Últimos 12`, `6` o `3` meses. Aplica al resumen por área, ranking, tendencia,
   técnicas, informe WhatsApp y exportación Excel. La preferencia se guarda en el navegador
   (`localStorage`, clave `moncon_hallazgos_period_v1`).

### Tarjetas de hallazgos activos

- Cada condición activa se muestra en una **tarjeta compacta** con foto miniatura, equipo, severidad,
  componente, descripción resumida (2 líneas) y badges de fecha, aviso SAP, ciclos y seguimiento.
- Al hacer clic en la tarjeta se abre el **detalle del hallazgo** con evidencia ampliable, metadatos,
  descripción completa, plan de acción, memoria de seguimiento y acciones: editar, registrar
  seguimiento, reprogramar, resolver/reabrir e ir al historial del equipo.

### Informes y exportación

- Informe de incidencias para WhatsApp (`Informe de Hallazgos Activos`).
- **Informe de Reincidencia** (`openAnalysisWhatsappReport`) con totales, tasa de resolución,
  críticos activos, **desglose por origen**, resumen por área, top de equipos, **tendencia del
  periodo seleccionado**, **fallas por técnica** y una sección de **prioridad inmediata** con los
  hallazgos críticos activos ordenados por próximo control.
- Exportación Excel **“Exportar Análisis (5 hojas)”** con:
  - `Bitacora_Hallazgos`: tabla completa con origen, frecuencia, seguimientos y último control.
  - `Resumen_Area`: fallos por área, tasa de resolución, críticos activos, desglose por origen,
    equipos con más fallas y componentes recurrentes.
  - `Resumen_Equipo`: top de equipos por total, tasa de resolución, críticos activos, desglose por
    origen, componente principal y último hallazgo registrado.
  - `Tendencia_Mensual`: detectados, resueltos, activos, críticos y balance por mes del periodo.
  - `Resumen_Tecnica`: totales, activos, resueltos, críticos y equipos afectados por especialidad.

La plantilla `.xlsx` incluye la columna `Origen` y el importador acepta la columna `Origen` para
que las plataformas alimenten la misma bitácora. Si una fila importada no trae `Frecuencia_Dias`, se
usa la frecuencia sugerida según su severidad (crítica 3D, alta 7D, media 15D).

## RUF & RUL predictivo

La antigua consola `ruf-rul.html` quedó integrada al Centro de operaciones 360° (`centro-operaciones.html`). Funciones:

- **Clasificación ISO 20816-3**: zonas A/B/C/D según grupo de máquina y tipo de fundación.
- **Doble regresión**: tendencia exponencial y lineal de vibración y del parámetro de aceite
  (Fe ppm, índice PQ o ISO 4406 >14 µm), con R² y ecuación mostrada.
- **RUL dual**: horas restantes hasta el umbral de colapso vibratorio y hasta la alarma de aceite.
- **Tribología + vibración**: correlación causa-efecto y estado del lubricante.
- **Asistente RUF**: checklist de síntomas FFT/tribología que entrega causa raíz probable, modo de
  fallo y plan de acción.
- **Reporte ejecutivo**: texto formateado para WhatsApp con activo, aviso SAP, zona ISO, evolución,
  tasas, RUL y recomendación.
- **Análisis en la Nube**: guardar, listar, cargar y eliminar análisis compartidos desde Firebase.

### Entrada de datos y persistencia

- Tabla manual de lecturas (`horas`, `mm/s RMS`, aceite, temperatura) o pegado desde Excel/CSV.
- El importador acepta coma, punto y coma o tabulación, y **decimales con coma** (formato Chile).
- Borrador automático en el navegador (`localStorage`, clave `moncon_ruf_rul_v1`).
- Guardado explícito en Firebase con el botón **Guardar en Nube**: crea o actualiza el análisis
  seleccionado. La tarjeta **Análisis en la Nube** permite cargar y eliminar registros.
- El módulo queda protegido por el login compartido y se accede desde el portal.

### Nodos Firebase y compatibilidad

1. **Nodo dedicado** `moncon_ruf_rul_v1` (recomendado). Ya está incluido en `firebase-rules.json`:
   lectura para usuarios autenticados y escritura para administrador/analista.
2. **Modo compatibilidad** `moncon_ciclos_config_v3/_ruf_rul`: si el nodo dedicado no está disponible,
   el módulo guarda automáticamente en este hijo del nodo de ciclos. `ciclos.html` preserva las
   claves que no son de equipos MH al guardar la configuración, por lo que `_ruf_rul` no se borra.
3. El estado de la conexión se muestra en pantalla (`Firebase: conectado`, `compatibilidad` o
   `sin permisos`) y el borrador local sigue disponible siempre.

### Revisión de código aplicada

- Versión de Lucide fijada (no `@latest`) y registro explícito del plugin de anotaciones de Chart.js.
- Corrección del parser CSV para decimales con coma.
- Toasts construidos con `textContent` (sin inyección de HTML).
- El gráfico ya no se reconstruye al escribir TAG/descripción/SAP; solo con cambios numéricos.
- RUL distingue entre umbral realmente superado, valor inminente y tendencia estable.
- Copiado de reporte con `navigator.clipboard` y fallback a `execCommand`.
- Autoguardado local y guardado/carga/eliminación en Firebase.
- `ciclos.html` ahora usa `update` por equipo y conserva claves internas al resetear.

> Limitaciones: el diagnóstico RUF es una ayuda heurística; no reemplaza el informe de laboratorio
> ni la inspección física. Los umbrales ISO deben validarse según la máquina y su fundación. Si no
> se habilita el nodo dedicado, los análisis quedan en el nodo de compatibilidad de ciclos.

## Importación de Excel históricos: nuevas completas, existentes solo campos cambiados

Regla para **todas** las importaciones de Excel (Dynamox, Ciclos, Control SAP, Aceite,
Mediciones por TAG y Hallazgos):

- Cada fila tiene una llave determinista calculada de sus datos (en Ciclos:
  `equipo + fecha + OM + actividad`; en SAP: `orden + operación`; en Dynamox:
  `sensor + MH + fecha y hora de descarga + tipo de dato`).
- Antes de escribir se revisa qué llaves ya existen, leyendo solo el índice de huellas y esas
  llaves (por rango cuando comparten MH o sensor), nunca el nodo completo.
- Las llaves que **no** existen se agregan completas. En las que ya existen se escriben **solo
  los campos que cambiaron**, comparados contra el registro guardado en la base, con `update()`
  multiruta. Nunca se hace `set()` de un nodo completo.
- Una celda vacía (o con solo espacios) **nunca borra** un dato existente, y los valores por
  defecto de una fila nueva (estado PENDIENTE, adjunto, turno, realizado…) no pisan un
  registro guardado.
- La vista previa y el aviso final muestran "X nuevas, Z actualizadas, Y sin cambios".
- Los registros que no son MH se excluyen.

La hoja `Equipos Criticos` (si existe) se usa para marcar el flag crítico. Las hojas con nombre
numérico (`01`, `02`, …) se interpretan como semanas; si no hay ninguna, se procesan todas las
hojas de datos.

`hallazgos.html` también importa Excel/JSON agregando solo lo nuevo:

- Excel: llave `equipo + fecha de detección + descripción` (ID determinista); omite los existentes.
- JSON: acepta un arreglo o `{ "findings": [...] }` y omite los `id` que ya existen.

`sensores-dynamox.html` guarda cada lectura en `dynamox_lecturas_v2` con una llave determinista
(sensor + MH + fecha y hora de descarga + tipo de dato + hash corto). Si faltan lecturas de
antes del 19-12-26, ver [docs/reimportar-dynamox.md](docs/reimportar-dynamox.md).

## Puesta en marcha local

No requiere instalación ni compilación. Por restricciones de CORS de los módulos ES, sirve la
carpeta con un servidor HTTP simple:

```bash
python -m http.server 8765 --bind 127.0.0.1
```

Luego abre <http://127.0.0.1:8765/index.html>.

Para entrar necesitas una cuenta de **Firebase Authentication** con perfil y rol asignados
(ver *Autenticación y roles*). El antiguo password compartido ya no se usa.

Para cargar los datos de ejemplo de hallazgos de forma explícita usa `hallazgos.html?demo=1`.
Sin ese parámetro la app no siembra datos de demostración.

## Firebase

Proyecto: `dashboard-vulnerabilidades-mlc`

Nodos usados por la app:

| Nodo | Contenido |
| --- | --- |
| `moncon_hallazgos_v4` | Hallazgos por registro (clave = id). Escritura por registro, sin sobrescribir la bitácora completa. |
| `moncon_hallazgos_meta_v4` | Marca de migración desde v3 (copia única). |
| `moncon_hallazgos_v3` | Respaldo legado, solo lectura. |
| `moncon_auditoria_v1` | Registro de auditoría: solo anexar (no se editan ni borran entradas). |
| `moncon_ciclos_records_v3` | Registros históricos de ciclos/OM. |
| `moncon_ciclos_config_v3` | Configuración por equipo (`cycleDays`, `critico`, `standby`, `note`, `overrideLastDate`). También puede contener `_ruf_rul` como respaldo de análisis RUF/RUL si el nodo dedicado no está habilitado. |
| `moncon_ruf_rul_v1` | Análisis RUF/RUL guardados (nodo dedicado; opcional si se usa el modo compatibilidad). |
| `usuarios` | Perfil de cada UID: nombre, email, áreas, estado y fechas de auditoría. |
| `roles` | Rol de cada UID (`administrador`, `analista`, `usuario`). Solo el administrador puede escribirlo. |
| `solicitudes` | Auto-registros pendientes de aprobación: nombre, email, estado y verificación de correo. |

La configuración de Firebase vive en `js/firebase-config.js`.

### Modelo de datos

**Hallazgo** (`moncon_hallazgos_v4`, clave = id):

```json
{
  "id": "H-...",
  "area": "AR52",
  "equipo": "MH2709",
  "componente": "Polea Motriz P1",
  "tecnica": "Termografía",
  "origen": "TERRENO",
  "syncCiclos": true,
  "severidad": "ALTA",
  "aviso": "A1 15984200",
  "fechaDeteccion": "2026-12-03",
  "freqDias": 7,
  "proximoSeg": "2026-12-10",
  "descripcion": "Temperatura 68 °C en descanso lado libre",
  "accion": "Verificar lubricación",
  "foto": "data:image/jpeg;base64,...",
  "estado": "ACTIVO",
  "fechaResuelto": "",
  "notaCierre": "",
  "seguimientos": [
    {
      "fecha": "2026-12-03",
      "nota": "Control de temperatura en 66 °C, lubricación OK.",
      "proximo": "2026-12-10",
      "auto": false
    }
  ]
}
```

Campos nuevos o relevantes:

- `origen`: `TERRENO`, `PLATAFORMA`, `SAP` o `EXTERNO`.
- `syncCiclos`: permite desactivar la sincronización automática con Control de Ciclos.
- `seguimientos`: memoria de observaciones; cada control registra fecha, nota, próximo control y
  si fue automático. La última nota se propaga a la `note` de la configuración de ciclos.

**Registro de ciclo** (`moncon_ciclos_records_v3`):

```json
{
  "s": "49",
  "fp": "2026-11-30",
  "a": "AR61",
  "e": "MH3121",
  "om": "31697541",
  "ac": "ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D",
  "t": "D",
  "tp": "Programada",
  "r": 0,
  "fe": "",
  "m": "Equipo detenido por necesidad operacional",
  "c": 0
}
```

- `r`: `1` ejecutado, `0` pendiente.
- `fe`: fecha de ejecución; `fp`: fecha programada.
- `c`: `1` equipo crítico.
- `m`: motivo de no ejecución.

**Configuración por equipo** (`moncon_ciclos_config_v3`):

```json
{
  "MH2702": {
    "cycleDays": 14,
    "critico": true,
    "standby": false,
    "note": "Seguimiento vulnerabilidad"
  }
}
```

La bitácora de hallazgos puede alimentar esta configuración cuando el hallazgo está activo:

- `cycleDays`: frecuencia más urgente entre hallazgos activos del equipo.
- `note`: última observación del hallazgo prioritario o del último seguimiento registrado.
- `findingId` / `findingSince` / `findingCount`: referencia del hallazgo que originó el seguimiento.
- Al dejar de haber hallazgos activos para el equipo, la configuración vuelve a `cycleDays: 30` y
  limpia la nota.

**Análisis RUF/RUL** (`moncon_ruf_rul_v1` o `moncon_ciclos_config_v3/_ruf_rul`):

```json
{
  "RUL-1796438073624": {
    "id": "RUL-1796438073624",
    "tag": "MH2702",
    "desc": "Molino SAG / Caja Reductora Principal #2",
    "sap": "10489210",
    "priority": "A2 - Urgente",
    "isoGroup": "group1",
    "isoSupport": "rigid",
    "oilMetric": "fe_ppm",
    "velThreshold": "25.0",
    "oilThreshold": "120",
    "measurements": [
      { "hours": 0, "vel": 3.8, "oil": 24, "temp": 52 }
    ],
    "checks": {
      "sensorOk": true,
      "loadStable": true,
      "radial1x": false,
      "axial2x": true,
      "looseness": false,
      "bearingTemp": true
    },
    "createdAt": 1796438073624,
    "updatedAt": 1796438073624
  }
}
```

## Cálculo de estado de ciclos

Para cada equipo MH:

1. Se toma la última fecha de ejecución (`fe`) o el override manual de configuración.
2. Se calculan los días transcurridos contra la fecha de corte (`refDateInput`, por defecto hoy).
3. `diasRestantes = cycleDays - diasTranscurridos`.
4. Estado: `VENCIDO` (< 0), `PROXIMO` (≤ 7), `ALDIA` (> 7), `FUERA_DE_LINEA` (stand by) o
   `SIN_MEDICION` (sin registros ejecutados).
5. El estado Stand By automático se decide solo con el registro más reciente del equipo.
6. **Proyección PMS**: se calcula la próxima ocurrencia del ciclo desde la fecha de corte
   (`última medición + n × ciclo`) y se muestra como `PMSsemana-año` (ej. `PMS02-2027`). Si el
   equipo está vencido, la proyección avanza en múltiplos del ciclo hasta la primera fecha futura.
   La numeración PMS usa **semanas calendario: la semana 1 va del 1 al 7 de enero y reinicia cada
   año**; la fecha de corte también alimenta el badge `Consolidado PMSxx-año`. Las fechas de la
   interfaz, reportes y CSV se muestran como `dd-mm-aa`.

Las fechas se formatean en horario local (no se usa `toISOString()` para fechas de negocio),
evitando corrimientos de día por zona horaria.

## Biblioteca de apoyo (conceptos, glosario, máquinas y buscador)

La biblioteca está pensada como material de consulta para analistas y para personas que recién
empiezan en vibraciones. El contenido vive en `js/biblioteca-contenido.js` y la interfaz en
`js/biblioteca-tecnica.js`.

- **Conceptos:** 14 artículos organizados por sección (fundamentos, medición, análisis, criterios,
  fallas, balanceo y alineación, complementarias). Cada artículo tiene bloques marcados como
  *Básico*, *Intermedio* o *Avanzado*. El selector de nivel muestra u oculta bloques sin cambiar de
  artículo, y el buscador interno filtra por título, resumen o contenido.
- **Glosario:** 36 términos (amplitud, aliasing, BPFO/BPFI, CPM, envolvente, oil whirl, RUL, etc.) con
  definición simple y búsqueda. Cada término enlaza al buscador técnico.
- **Máquinas:** 13 tipos de equipo (ventiladores, bombas, motores, reductores, correas y poleas,
  chancadores, HPGR, molinos, turbinas y compresores, zarandas, espesadores, ciclones y celdas de
  flotación) con fallas típicas, dónde medir, frecuencias de referencia y consejos. Las fallas se
  enlazan a su ficha del buscador.
- **Buscador técnico:** 60 fichas de fallas con qué es, máquinas donde se detecta, señales en el
  espectro, tips de detección, cómo analizarla, recomendaciones y la órbita con las máquinas donde
  aplica. Cubre mecánica, dinámica, lubricación, rodamientos, engranajes, transmisión, eléctrica,
  proceso, estructural, instrumentación, térmica, reciprocante y transporte. Desde la ficha se abre
  el simulador con esa falla.
- **Órbita en el simulador:** la tarjeta *Órbita del eje* muestra la trayectoria del centro del eje
  para la falla seleccionada, con su forma y las máquinas donde se aplica.
- **Alcance:** el contenido es orientativo y no reemplaza la norma aplicable ni el criterio del
  fabricante. Las órbitas son modelos ilustrativos de la forma típica de cada falla.

## Modo TV (sala de monitoreo)

Todas las páginas de la suite tienen un **modo TV** para pantallas grandes:

- **Activar:** botón flotante **Modo TV** (abajo a la izquierda). Al activarlo, la página entra
  en **pantalla completa** y ajusta textos y gráficos para la TV. Para desactivarlo, usa el botón
  **Salir del modo TV**, la tecla `Esc` o `?tv=0`.
- **Pantalla completa:** si el navegador bloquea la solicitud automática (por ejemplo al abrir con
  `?tv=1`, porque la pantalla completa exige un clic del usuario), aparece el botón
  **Pantalla completa** junto al botón de modo TV. Al salir de pantalla completa con `Esc`, el modo
  TV también se desactiva para no quedar en un estado intermedio.
- **Qué cambia:** textos y espacios escalados (raíz de 19 px y tamaños en píxeles aumentados),
  gráficos más altos y con letra mayor, y densidad de píxeles de 2x en todos los gráficos Chart.js
  para que no se vean pixelados.
- **Pantalla siempre encendida:** mientras el modo está activo se pide *Wake Lock* al navegador,
  para que la TV no entre en suspensión. Requiere un origen seguro (HTTPS o localhost) y su
  disponibilidad depende del navegador.
- **Dónde se guarda:** en el navegador de la TV (`localStorage`, clave `moncon_tv`). Basta
  activarlo una vez en cada equipo de sala.
- **Archivo:** `js/tv.js`. La clase `tv-mode` se aplica en `<html>` antes de pintar la página.

## Auditoría y migración de hallazgos (Spark)

- **Por registro:** cada hallazgo se guarda en `moncon_hallazgos_v4/{id}`. Al guardar, la app solo
  escribe los registros creados, modificados o eliminados. Dos personas pueden editar hallazgos
  distintos sin pisarse.
- **Migración única:** la primera vez que un administrador o analista abre Hallazgos con el nodo v4
  vacío, copia `moncon_hallazgos_v3` a v4 y registra la marca en `moncon_hallazgos_meta_v4`. No se
  repite, aunque después se eliminen todos los registros. El nodo v3 queda de solo lectura.
- **Auditoría automática:** cada alta, cambio de estado, edición o eliminación de hallazgo, la
  migración y las acciones de Ciclos (medición registrada, historial restaurado, ciclos restablecidos)
  generan una entrada en `moncon_auditoria_v1` con fecha, usuario, rol, módulo, acción, entidad y
  detalle. Lotes de más de 25 cambios se resumen en una sola entrada.
- **Visor:** Usuarios y Roles → *Registro de auditoría* muestra las últimas 100 entradas (solo
  administrador).
- **Inmutabilidad:** las reglas solo permiten crear entradas con el uid del propio usuario. Nadie
  puede editarlas ni borrarlas desde la app.
- **Validación de equipos:** `moncon_hallazgos_v4` solo acepta registros con código MH válido.
- **Límite:** Firebase Console sigue pudiendo editar cualquier nodo, porque ignora las reglas. Para
  auditar también esas acciones se requiere Cloud Functions (plan Blaze).
## Seguridad

La suite usa **Firebase Authentication** y reglas por rol. El archivo `firebase-rules.json` contiene
la versión recomendada para publicar en Realtime Database:

- Solo usuarios autenticados leen los nodos MONCON.
- Solo **administrador** y **analista** escriben hallazgos, ciclos y análisis RUL.
- `usuarios` y `roles` solo los escribe un administrador; cada usuario puede leer su propio perfil y rol.
- El login visual anterior y la clave compartida fueron retirados.

> **Orden de activación:** primero crea la cuenta administradora y su perfil/rol en Firebase
> Console, y recién después publica las reglas. Si publicas antes, nadie podrá entrar.

Pendientes recomendados:

1. Los nodos `alertas_terreno`, `triage_hallazgos` y `control_informes_espectrales` se retiraron
   de las reglas (2026-12-20): ningún módulo los usa. Para revisar qué nodos tiene la base y borrar
   los retirados, usa el workflow manual **Limpieza RTDB** (modo `revisar` primero; `borrar` exige
   un respaldo diario exitoso de las últimas 24 h).
2. Migrar las fotos de hallazgos de base64 a **Firebase Storage**, con reglas de tamaño y tipo.
3. Agregar **App Check** (reCAPTCHA v3) para reducir llamadas fuera de la app.
4. Incorporar reglas `.validate` por campo (formato MH, estados, largos máximos).
5. Implementar auditoría append-only y respaldos periódicos.
6. Restringir la API key por dominios como capa adicional (no protege la base por sí sola).

La evolución para permisos finos por usuario requiere migrar los hallazgos de un arreglo único a
registros por ID, para que las reglas puedan validar propietario, área y estado por registro.

## Respaldo y despliegue

- **Respaldo**: automático y cifrado cada noche con `rtdb-backup.yml` (30 días). Manual: Firebase Console → Realtime Database → menú ⋮ → *Export JSON*.
- **Despliegue**: GitHub Pages publica cada push a `main`. No requiere compilación; `npm run build`
  genera `dist/` opcional.
- Antes de reemplazar datos en producción, exporta los nodos y prueba la carga de Excel en un
  entorno de prueba.

## Notas de operación

- La fecha de corte es editable en pantalla y por defecto es el día actual.
- El botón de WhatsApp genera un resumen de seguimientos, próximos a vencer, vencidos recientes
  y equipos en stand by.
- El reporte de **Reincidencia** para WhatsApp se genera desde el resumen por área y el ranking de
  equipos con más hallazgos.
- El CSV consolidado se exporta con BOM UTF-8 para abrir correctamente en Excel.
- Las fotos se comprimen en el navegador (máx. ~800 px y ~150 KB) antes de guardarse.
