# Reimportar los Excel de Dynamox (lecturas pisadas)

## Qué pasó

Hasta el 19-12-26 la importación del Excel de estado de Dynamox (`sensores-dynamox.html`)
armaba la llave de `dynamox_lecturas_v2` con campos que ese Excel no trae (`dyid`/`serial` y
`lastCollection`). Todas las filas terminaban con la misma llave, `_ESTADO`, y en cada
importación solo sobrevivía la última fila del archivo: las demás lecturas se perdieron.

Ahora cada lectura tiene una llave determinista y única:

```
{sensor}_{MH normalizado}_{fecha y hora de descarga}_{tipo de dato}_{hash corto}
ej. DYN-50A101_MH2702_2026-12-17T120000_ESTADO_SENSOR_0k3j9xa
```

El hash es FNV-1a (no aleatorio) de los mismos datos: reimportar el mismo Excel da las mismas
llaves y no duplica nada. Las lecturas antiguas se siguen leyendo, porque los módulos buscan por
`tagEquipo`/`equipo`/`idSensor` y no por la forma de la llave.

## ¿Se pueden recuperar las lecturas pisadas?

Desde la base, no. En `dynamox_lecturas_v2/_ESTADO` quedó solo la última fila de la última
importación, y cada bitácora en `importaciones/` guardó únicamente el valor anterior de esa
misma llave (una fila por importación). **La única forma de recuperarlas es volver a importar
los Excel originales.**

## Cómo reimportar

1. Reúne los Excel originales exportados desde Dynamox (uno por fecha de descarga).
2. Entra a **Sensores Dynamox** con un perfil `administrador` o `analista` y activa el modo edición.
3. Arrastra cada Excel a la zona de carga, del más antiguo al más reciente.
4. Revisa la vista previa: muestra cuántas lecturas son nuevas y cuántas ya existían (omitidas).
   Si reimportas un archivo que ya cargaste con la llave nueva, todas aparecen como ya existentes
   y no se escribe nada.
5. Confirma. Solo se agregan las lecturas nuevas con `update()` multiruta; nunca se reemplaza
   el nodo completo ni una lectura existente, aunque el Excel traiga otros valores para la
   misma llave (regla de todas las importaciones de Excel históricos).

Cuando termines, la lectura suelta `dynamox_lecturas_v2/_ESTADO` (y su huella en
`dynamox_huellas_v2/_ESTADO`) queda repetida con la llave nueva. Un administrador puede borrarla
a mano desde la consola de Firebase; no es obligatorio.
