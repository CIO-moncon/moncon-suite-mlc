# Código y algoritmos de terceros

MONCON es MIT. Solo se usa código o ideas de proyectos con licencias permisivas
(MIT, Apache-2.0, ISC, BSD, OFL, MPL). Nunca GPL, AGPL ni LGPL. Se prefiere
portar funciones pequeñas a JavaScript, con crédito en el propio archivo, en vez
de sumar dependencias pesadas.

## Motores de análisis (aceite, vibración y RUL), 2026-12-31

| Proyecto | Licencia | Qué se tomó | Dónde |
| --- | --- | --- | --- |
| [simple-statistics](https://github.com/simple-statistics/simple-statistics) | ISC | `medianAbsoluteDeviation` (portado tal cual: mediana de las desviaciones a la mediana) | `js/estadistica-robusta-core.js` → `mad()` |
| [ruptures](https://github.com/deepcharles/ruptures) | BSD-2-Clause | Recursión y poda de PELT (`detection/pelt.py`) y costo L2 con sumas acumuladas (`costs/costl2.py`), con `jump = 1` | `js/estadistica-robusta-core.js` → `pelt()` |
| [pwlf](https://github.com/cjekel/piecewise_linear_fit_py) | MIT | Idea de la recta continua por tramos que minimiza el error; aquí con búsqueda exhaustiva del quiebre en vez de optimizador | `js/estadistica-robusta-core.js` → `ajusteDosTramos()` |

Algoritmos de dominio público o de la literatura, escritos desde la fuente y sin
código de terceros: filtro de Hampel (Hampel 1974), Theil-Sen (Theil 1950, Sen
1968), CUSUM tabular (Page 1954; Montgomery, *Introduction to Statistical
Quality Control*), intervalo de predicción de mínimos cuadrados (Draper & Smith),
cuantil normal (Acklam), cuantil t (expansión de Cornish-Fisher), AICc (Hurvich
& Tsai 1989), generador mulberry32 (dominio público).

Normas que guían los criterios (no son código): ASTM D7720-11 (límites
estadísticos de análisis de aceite), ASTM D6224 y D7874 (criterios de cambio de
aceite en equipos industriales), ISO 4406 (limpieza), ISO 20816-3/-9 (zonas de
vibración por clase de máquina).

### Evaluados y descartados

| Proyecto | Licencia | Decisión |
| --- | --- | --- |
| [lifelines](https://github.com/CamDavidsonPilon/lifelines) | MIT | Ya lo usa el nocturno en Python (Weibull con censura); no se porta a JS. |
| [filterpy](https://github.com/rlabbe/filterpy) | MIT | Kalman: más parámetros que ajustar por punto que lo que aportan rutas cada 14–28 días. |
| [statsmodels](https://github.com/statsmodels/statsmodels) | BSD-3-Clause | Referencia de fórmulas (intervalo de predicción OLS); no se copió código. |
| [pyod](https://github.com/yzhao062/pyod) | BSD-2-Clause | Detección de anomalías multivariable; el nocturno ya usa Isolation Forest de scikit-learn. |
| [bayesian_changepoint_detection](https://github.com/hildensia/bayesian_changepoint_detection) | MIT | Más pesado que PELT + CUSUM para series de 10–60 puntos; sin ganancia clara. |
| [mljs/regression](https://github.com/mljs/regression) | MIT | Regresión lineal/exponencial trivial de escribir; se evitó la dependencia. |
| [reliability](https://github.com/MatthewReid854/reliability) | LGPL-3.0 | Licencia no permitida. |
| [changepoint (R)](https://github.com/rkillick/changepoint) | GPL | Licencia no permitida. |
| [BayesianChangePointJS](https://github.com/mathew-kurian/BayesianChangePointJS) | sin licencia | Sin licencia: no se puede usar. |
| [progpy (NASA)](https://github.com/nasa/progpy) | NOSA 1.3 | Licencia no OSI-permisiva de la lista: no se usa. |
| Repos de «oil analysis» en GitHub | varias / sin licencia | Ninguno trae un motor de tendencias de aceite reutilizable (son notebooks o proyectos de curso). |
