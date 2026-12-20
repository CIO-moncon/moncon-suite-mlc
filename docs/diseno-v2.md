# MONCON v2 — Diseño técnico (multifaena y módulo Mina)

Estado: borrador para aprobación · 2026-12-20

> Mina y multifaena son **proyecto**. Las pruebas funcionales se hacen primero en Planta MLC. Todo debe seguir siendo open source (MIT, Apache, ISC, BSD, OFL, MPL) y con modelos de IA abiertos.

## 1. Objetivo
Llevar MONCON de una suite para Planta MLC a una plataforma que sirva a varias faenas y, dentro de MLC, al área Mina: END (ensayos no destructivos) en estructuras y análisis de aceite en equipos móviles. Sin perder datos ni romper el uso diario.

## 2. Principios
- Producción nunca se toca a mano: todo pasa por staging.
- Un solo maestro de activos; el resto de los módulos lo referencia.
- Cada faena aislada por reglas, no solo por interfaz.
- Importaciones solo agregan (nunca reemplazan registros existentes).
- Licencias permitidas: MIT, Apache, ISC, BSD, OFL, MPL.

## 3. Fase v1.9 — Base
| Tema | Cambio | Criterio de listo |
|---|---|---|
| Staging | Segundo proyecto Firebase y rama `staging` que despliega a una URL aparte | Cambio probado en staging antes de main |
| Respaldos | Workflow `rtdb-backup` diario cifrado funcionando | 7 respaldos seguidos en verde |
| Auditoría | Nodo `auditoria_v1/{faena}/{yyyymm}/{id}`: quién, qué ruta, antes/después resumido, cuándo | Cada escritura de admin/analista deja registro |
| Maestro de activos | Jerarquía Faena → Área → Equipo → Componente → Punto (ISO 14224) | Mapa de calor, Ciclos y Centro leen el área desde el maestro |

## 4. Fase v2.0 — Multifaena
### 4.1 Modelo de datos
```
/faenas/{faenaId}/config          nombre, logo, zona horaria, unidades, umbrales
/faenas/{faenaId}/areas/{areaId}
/faenas/{faenaId}/activos/{tag}   area, tipo, criticidad, componentes{}
/faenas/{faenaId}/ciclos/...      (mismo esquema actual, bajo la faena)
/faenas/{faenaId}/hallazgos/...
/faenas/{faenaId}/aceite/...
/faenas/{faenaId}/end/...
/membresias/{uid}/{faenaId}       rol: admin | supervisor | tecnico | lector
```
- `faenaId` inicial: `mlc-planta`. Luego `mlc-mina` y otras faenas.
- Reglas: lectura y escritura solo si `membresias/{uid}/{faenaId}` existe y el rol lo permite.

### 4.2 Interfaz
- Selector de faena en la barra superior, recordado por usuario.
- Vista corporativa (solo roles con 2+ faenas): KPI comparados por faena.
- Configuración por faena desde la interfaz, sin tocar código.

### 4.3 Migración
1. Copiar nodos actuales a `/faenas/mlc-planta/...` en staging con script de solo lectura sobre producción.
2. Validar conteos (equipos, registros, hallazgos) contra el origen.
3. Ventana corta en producción: copiar, validar, cambiar la app a la nueva ruta.
4. Nodos antiguos quedan de solo lectura 30 días y luego se archivan.

### 4.4 Base de datos
RTDB funciona para una faena. Para varias y para reportes cruzados, evaluar en v2.0 opciones open source: PostgreSQL (con Supabase autoalojable, Apache-2.0) o PocketBase (MIT). Decisión con costo mensual estimado antes de migrar.

## 5. Fase v2.1 — Módulo Mina (MLC)
### 5.1 Activos
Tipos: camión de extracción, pala, cargador, perforadora, bulldozer, motoniveladora. Cada equipo con componentes intercambiables (motor, transmisión, mandos finales, diferencial, hidráulico) que tienen su propio número de serie y horas.

### 5.2 END en estructuras
- Puntos de inspección por equipo (tolva, chasis, brazos, pasadores, soldaduras críticas) con esquema o foto de referencia.
- Registro: técnica (UT, PM, LP, espesores), inspector, fecha, horómetro, indicación (tipo, largo, profundidad, ubicación), fotos.
- Estado: Aceptable / Monitorear / Reparar, con criterio de aceptación configurable por punto.
- Seguimiento de grietas: crecimiento por inspección y alerta si supera el límite.

### 5.3 Aceite por componente
- Importación de informes del laboratorio (Excel/CSV/PDF), solo agrega.
- Variables: metales de desgaste, contaminantes (Si, Na, agua), viscosidad, TBN/TAN, ISO 4406, PQ.
- Tendencia por horas del componente; el historial sigue al componente si cambia de equipo.
- Semáforo por límites del fabricante o del laboratorio, configurables.

### 5.4 Ciclos por horómetro
- Frecuencia por horas o por horas + días, lo que ocurra primero.
- Horómetros cargados a mano o importados desde el sistema de despacho.

## 6. Fase v2.2 — Inteligencia
- Sin acceso a la API de Dynamox (sí a la app): el módulo Dynamox sigue como control de descargas y sensores sin gateway. Si la app exporta el historial de RMS y temperatura, se importa para el RUL; si no, el RUL usa las mediciones propias (colector portátil y aceite).
- Alarmas con estado (activa, reconocida, despejada) y responsable.
- Severidad ISO 20816 por clase de máquina.
- Costo evitado por hallazgo y MTBF por área; informe mensual automático.

## 7. Riesgos
| Riesgo | Mitigación |
|---|---|
| Pérdida de datos en migración | Staging, conteos de control, nodos antiguos en solo lectura |
| Costo Firebase al crecer | Consultas acotadas, resúmenes precalculados, presupuesto con alerta |
| Calidad de datos de laboratorio | Plantilla de importación validada y vista previa antes de guardar |
| Adopción en terreno | Modo sin conexión, QR por equipo, formularios cortos |

## 8. Decisiones pendientes
1. ¿PostgreSQL/Supabase o PocketBase para v2.0? (ambos open source)
2. ¿Qué laboratorio de aceite y en qué formato entrega?
3. ¿Hay acceso al sistema de despacho para horómetros?
4. Criterios de aceptación END por punto: ¿norma interna de CMP o del fabricante?
5. Nombres de faenas y responsables de cada una.
