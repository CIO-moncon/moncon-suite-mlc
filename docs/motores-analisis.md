# Motores de análisis: aceite, vibración por valores globales y RUL

Tres módulos puros (sin DOM ni Firebase, probados en Node) más uno de
estadística común. Se conectan al Centro 360° y a Análisis de aceite solo para
calcular y mostrar: **no escriben en la RTDB**.

| Módulo | Qué hace |
| --- | --- |
| `js/estadistica-robusta-core.js` | Mediana, MAD, Hampel, picos aislados, regresión con intervalo de predicción t-Student, Theil-Sen, AICc, dos tramos, PELT, CUSUM. |
| `js/aceite-tendencias-core.js` | Cambios de aceite, rellenos y filtraciones; ciclos de aceite; límites ASTM D7720; velocidad por 100 h o 30 d; modo de falla; RUL del ciclo vigente. |
| `js/vibracion-global-core.js` | Por punto (MH + punto + dirección + unidad): equipo detenido, atípicos, intervenciones, línea base, persistencia 2 de 3, ISO 20816, CUSUM, RUL. |
| `js/rul-robusto-core.js` | RUL del segmento vigente con lineal / exponencial / dos tramos (por AICc y promedio de modelos), P10–P50–P90 y «datos insuficientes»; estado combinado. |

`calcularRul` (`js/decision-rul.js`) y su copia en Python (`scripts/rul_compartido.py`)
**no cambian**: el nocturno y su backtest siguen igual. Los motores nuevos se
calculan al lado y, en el Centro 360°, mandan en la tarjeta y el KPI de RUL
cuando tienen base (ver Integración).

## Por qué el motor anterior «no cumplía» (auditoría)

1. **Mezcla ciclos y reparaciones.** La regresión toma las últimas 8 mediciones
   de toda la serie. Si hubo un cambio de aceite o una reparación sin registrar,
   la pendiente mezcla el aceite viejo con el nuevo (o el rodamiento dañado con
   el nuevo). En el backtest de aceite esto da un error medio de 64 días.
2. **El máximo global del equipo por fecha mezcla puntos.** Un día manda el
   motor, otro el reductor: la «tendencia» es de puntos distintos.
3. **Sin incertidumbre ni mínimo de calidad.** Con 2 puntos ya da un número
   (R² no se exige); un plazo de 300 días con 3 lecturas se ve igual de firme
   que uno de 20 días con 15.
4. **Sin limpieza.** Una lectura con el equipo detenido (0,03 mm/s) o un pico
   aislado entran a la regresión; un pico sobre C/D da «SUPERADO (0 d)».
5. **Pendiente mínima fija en unidades absolutas** (0,005 por día), la misma para
   mm/s y para ppm.
6. **Aceite en el Centro 360°**: la última muestra contra 70 % / 100 % del
   límite, y si la variable no trae un límite numérico se usa 100 por defecto.
   Una viscosidad sin límite numérico (320 cSt, o un rango «288 - 352» que no
   se lee como número) queda «crítica» siempre: en el backtest, 100 % de falsas
   alarmas en componentes sanos.
7. **Cambios de aceite solo si se registran** (evento o intervención). El motor
   tribológico ya marcaba caídas (`isDropping`), pero no reiniciaba la línea base.
8. **Umbrales duplicados en Mediciones TAG** (`SEVERITY_RULES`, solo grupo I/II
   rígido) distintos a `umbrales-norma.js` (que tiene flexible y reductor).
   No se tocó en esta rama: queda como pendiente.

## Aceite (`aceite-tendencias-core.js`)

- **Cambio de aceite**: entre dos muestras seguidas suma evidencia:
  horas de aceite que vuelven a empezar (0,55), metales de desgaste que caen
  ≥ 50 % juntos (0,35), aditivos que suben ≥ 15 % (0,2), viscosidad que vuelve
  a ±5 % del nominal desde ±7 % (0,15), TAN/oxidación que bajan ≥ 30 % (0,15).
  Se declara con confianza ≥ 0,5 y evidencia química (metales u horas). Un
  evento registrado o una muestra marcada como línea base tiene confianza 1.
- **Relleno**: metales bajan 20–50 % y suben aditivos → dilución; no reinicia.
- **Filtración**: ISO 4406 baja ≥ 2 códigos en 2 canales (o PQ −50 %) sin
  caída de metales.
- **Ciclo de aceite**: un cambio reinicia línea base, velocidad y RUL; los
  ciclos anteriores se conservan (sirven para la estadística).
- **Límites**: contaminantes (Si, Na, K, agua) con ASTM D7720 sobre el nivel
  (media + 2σ precaución, + 3σ o 2 muestras seguidas sobre 2σ = alerta), con
  ≥ 8 muestras, atípicos fuera (Hampel) y σ mínima del 10 % de la media.
  Desgaste (Fe, Cu, Pb, Al, Cr, Sn, PQ): el nivel se acumula en cada ciclo, así
  que la estadística va sobre el **incremento entre muestras del mismo ciclo**
  normalizado por 100 h de aceite (o por 30 días). El límite absoluto (Excel o
  catálogo) siempre manda para crítico.
- **Modo**: desgaste / contaminación / degradación / mixto, con pistas de causa
  (Si:Al 2–5 polvo, Na/K refrigerante, Fe+Cr rodamientos, Cu+Pb+Sn bujes).
- **Aviso**: viscosidad en dos grupos que se alternan → posibles compartimentos
  mezclados en la misma hoja.

## Vibración por valores globales (`vibracion-global-core.js`)

- Equipo detenido: lectura < máx(0,1 mm/s; 25 % de la mediana del punto).
- Pico aislado: Hampel y además ≥ 1,5 veces sobre ambos vecinos.
- Intervención: corte registrado o bajada detectada con PELT sobre el log
  (mediana después / antes ≤ 0,7 y salto inmediato ≤ 0,7).
- Línea base del segmento vigente: mediana de las primeras 6 lecturas y
  σ = 1,4826·MAD (mínimo 10 % de la base). Alerta = máx(base + 3σ; 1,6 × base)
  y peligro = máx(base + 6σ; 2,5 × base), ambos acotados por B/C y C/D ISO de la
  clase de máquina (`limitesVibracionEquipo`).
- Persistencia: 2 de las 3 últimas lecturas sobre el límite **y** la última
  también. Una sola lectura alta = «por confirmar». Una lectura ≥ 1,5 × C/D es
  crítica aunque esté sola.
- CUSUM (k = 0,5σ, h = 5σ) contra la línea base: desplazamiento sostenido.
- Escalón: subida ≥ 1,5× de un tramo al siguiente.

## RUL (`rul-robusto-core.js`)

- Segmento vigente: desde el último corte (registro o bajada detectada).
- Mínimo 5 puntos (4 en aceite), R² ≥ 0,6 y pendiente con t ≥ 1,4.
- Modelos: lineal, exponencial, dos tramos (recta o exponencial en el último
  tramo) y dos tramos en log; gana el menor AICc y se promedian (pesos de
  Akaike) los que están a ΔAICc ≤ 4. P10 / P90 desde el intervalo de predicción
  del 80 % y la envolvente de los modelos plausibles.
- «Datos insuficientes» si no se cumple lo anterior o si (P90 − P10) / P50 > 3.
- «Estable» si no sube, o si el cruce queda a más de 3 veces el período medido
  (no se extrapola).
- «Superado» si las 2 últimas lecturas válidas están sobre el límite, o una
  sola ≥ 1,25 × el límite.
- **Estado combinado**: el peor nivel manda; el RUL es el menor con base
  (ok o superado); convergencia = las dos técnicas en alerta.

## Backtest (tests/motores-backtest.test.mjs, semillas fijas)

`node tests/motores-backtest.mjs` imprime las cifras. 60 series de vibración
(20 sanas, 25 con falla, 15 con falla tras una reparación; ruido 8 %, 5 %
lecturas detenidas, 3 % picos) y 40 componentes de aceite (3–4 ciclos, 30 %
de cambios registrados, horas de aceite en ~45 % de las muestras, rellenos).

| Métrica | Antes | Después |
| --- | --- | --- |
| Vibración · error medio del RUL (días) | 100,5 | 27,9 |
| Vibración · rango P10–P90 cubre la falla real | — | 87 % |
| Vibración · plazos inventados en equipos sanos | 6 % | 0 % |
| Vibración · falsas alarmas (nivel real sin cambio) | 2 % | 0,5 % |
| Vibración · aviso temprano (1,6× la base, aún bajo B/C) | 10,6 % | 96,3 % |
| Vibración · alarma en los últimos 30 días antes de la falla | 86,3 % | 98,8 % |
| Aceite · cambios de aceite detectados | 37 % (solo registrados) | 100 % |
| Aceite · cambios inventados / rellenos confundidos | — | 0 / 0 de 45 |
| Aceite · falsas alarmas en componentes sanos | 100 % (2,2 % sin la viscosidad) | 1,4 % |
| Aceite · error medio del RUL a Fe = 100 ppm (días) | 64,1 | 7 |
| Aceite · casos con plazo | 65,8 % | 82,9 % |

El P50 nuevo todavía tiende a ser algo optimista en degradaciones que
aceleran: para programar conviene mirar el **P10**.

## Integración

- Centro 360° (`js/centro-360-core.js` → `evaluarEquipo360(...).motores` y
  `js/centro-operaciones.js`): tarjetas de RUL de vibración y aceite con rango o
  «Datos insuficientes», sección «Motores de análisis» con chips de cambio de
  aceite detectado, intervención detectada, alarmas por punto y estado
  combinado. El rango del análisis nocturno, cuando existe, sigue mandando en
  la tarjeta de vibración.
- Análisis de aceite: chip «Cambio de aceite detectado», ciclo vigente y modo,
  sin ocultar la historia anterior.

## Preguntas abiertas

- Compartimento y viscosidad nominal (grado ISO VG) por componente: sin grado
  en la ficha se usa la mediana histórica.
- Clase de máquina ISO 20816 (grupo, soporte rígido/flexible) por equipo: hoy
  se infiere del tipo si la ficha no la trae.
- ¿Existe un registro de cambios de aceite (SAP, planilla)? Con él la
  detección pasa de inferida a confirmada.
