# Cloudinary en MONCON (fotos y videos de hallazgos)

Estado: activo desde la rama `cloudinary` (2026-12-30). Cuenta gratis `bdxmtmit`,
preset sin firma `moncon-terreno`, carpeta `cpf_terreno_hallazgos`, "Disallow public ID"
activado. No hay API secret en el cliente ni hace falta.

## Qué va dónde

| Dónde | Qué guarda |
|---|---|
| Cloudinary | El original de cada foto (1024 px, JPEG 0,70, ~80-110 KB) y cada video de Terreno o de la web. |
| RTDB (`moncon_hallazgos_v4`, `moncon_seguridad_v1`) | Solo la `secure_url` (~2 KB por hallazgo). Sin Base64. |
| Teléfono (IndexedDB) | Solo si Cloudinary falla: el original espera ahí y la RTDB lleva una miniatura ≤ 30 KB; al volver la red se sube y se parcha `url`/`thumbUrl`/`foto`. |

Si Cloudinary y Storage fallan al crear un hallazgo desde la web, la RTDB guarda solo
una miniatura ≤ 30 KB (`soloMiniatura: true`) y se avisa; ese original no se conserva.

## Tamaños que se piden (transformaciones al vuelo)

| Vista | Transformación |
|---|---|
| Listas y tarjetas (Hallazgos, Seguridad) | `w_400,c_limit,q_auto,f_auto` |
| Visor y detalle de Terreno | `w_1600,c_limit,q_auto` |
| PDF, foto grande | `w_1024,c_limit,q_auto:good,f_jpg` |
| PDF, 4 fotos por fila | `w_400,c_limit,q_auto:good,f_jpg` |
| Portada de video | `so_0,w_400,c_limit,q_auto` (.jpg) |

`c_limit` evita agrandar fotos chicas. `res.cloudinary.com` responde
`Access-Control-Allow-Origin: *`, así que el PDF puede leer la foto (fetch → canvas → jsPDF).

## Service Worker y CSP

El SW no intercepta `api.cloudinary.com` ni `res.cloudinary.com` (BYPASS_HOSTS): las fotos
quedan en la caché HTTP del navegador (Cloudinary manda `max-age=2592000, immutable`).
La suite no tiene Content-Security-Policy; si se agrega, debe permitir
`connect-src https://api.cloudinary.com https://res.cloudinary.com` e
`img-src https://res.cloudinary.com` (lo revisa `tests/sw-cloudinary.test.mjs`).

## Plan gratis: 25 créditos al mes

1 crédito = 1.000 transformaciones, o 1 GB guardado, o 1 GB de descarga. Estimación por
foto: ~0,1 MB guardado, hasta ~5 derivados (w_400 en WebP/AVIF/JPEG, w_1024, w_1600) y
~1,4 MB de descarga en su vida (unas 30 vistas de lista, 3 del visor, 2 PDF) ≈ **0,0065
créditos por foto**. Con 2 fotos por hallazgo: **~1.900 hallazgos al mes** antes de llegar
a 25. Lo que más gasta son las transformaciones (la primera vez que se pide cada tamaño);
lo guardado casi no pesa (25 GB ≈ 250.000 fotos). Los videos pesan mucho más: 1 GB de
reproducción = 1 crédito.

## Recomendado en la consola de Cloudinary (lo hace el dueño de la cuenta)

El preset sin firma es público: quien lea el JS puede subir a la cuenta. Para acotarlo:
1. En el preset `moncon-terreno`: formatos permitidos `jpg,png,webp,heic,mp4,mov`, tamaño
   máximo de archivo (p. ej. 15 MB imagen, 80 MB video) y, si se quiere, una transformación
   de entrada `c_limit,w_1600` para que nadie guarde fotos gigantes.
2. Settings → Security → "Strict transformations" activado, dejando permitidas solo las
   cinco transformaciones de arriba: así nadie puede gastar créditos pidiendo tamaños
   arbitrarios.
