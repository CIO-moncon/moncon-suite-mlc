// ============================================================================
// terreno-media-core.js — Adjuntos de Terreno sin Base64 pesado en la RTDB
// ----------------------------------------------------------------------------
// En Plan Spark (sin Cloudinary ni Storage) la base solo guarda una miniatura
// JPEG de hasta 30 KB por adjunto; la foto o el video original se queda en la
// cola local del teléfono (IndexedDB) hasta que exista Cloudinary/Storage. La
// vista completa usa el original si está en este dispositivo y, si no, la
// miniatura. Los registros antiguos con Base64 completo se leen igual.
// Funciones puras: la compresión y la lectura de blobs se inyectan (pruebas
// en tests/terreno-media-core.test.mjs).
// ============================================================================

/** Largo máximo de la dataURL guardada en la RTDB (caracteres = bytes en JSON). */
export const LIMITE_MINIATURA_RTDB = 30 * 1024;

/** Pasos de compresión [lado mayor px, calidad JPEG], del más fino al más chico. */
export const PASOS_MINIATURA = [
  [640, 0.62], [560, 0.58], [480, 0.55], [400, 0.5], [320, 0.46],
  [260, 0.42], [200, 0.38], [160, 0.34], [120, 0.3], [96, 0.25]
];

/**
 * Comprime de forma iterativa hasta que la dataURL quede bajo el límite.
 * @param {Blob} fuente imagen (foto original o portada del video)
 * @param {{ comprimir: (b: Blob, max: number, calidad: number) => Promise<Blob>,
 *           aDataUrl: (b: Blob) => Promise<string>, limite?: number, pasos?: number[][] }} op
 * @returns {Promise<string>} dataURL ≤ límite, o '' si ningún paso lo logra
 */
export async function miniaturaBajoLimite(fuente, op) {
  if (!fuente || !op || typeof op.comprimir !== 'function' || typeof op.aDataUrl !== 'function') return '';
  const limite = Number(op.limite) || LIMITE_MINIATURA_RTDB;
  const pasos = Array.isArray(op.pasos) && op.pasos.length ? op.pasos : PASOS_MINIATURA;
  for (const [max, calidad] of pasos) {
    let blob;
    try { blob = await op.comprimir(fuente, max, calidad); } catch { continue; }
    if (!blob) continue;
    let url = '';
    try { url = String(await op.aDataUrl(blob) || ''); } catch { url = ''; }
    if (url && url.length <= limite) return url;
  }
  return '';
}

/**
 * Adjunto para la RTDB cuyo original queda en el teléfono.
 * Se guarda como imagen (la miniatura) para que hallazgos.html, el PDF y el
 * puente de Terreno la muestren sin cambios; `tipoOriginal` dice si era video.
 */
export function adjuntoMiniaturaLocal(m, miniatura) {
  const tipoOriginal = m && m.tipo === 'video' ? 'video' : 'image';
  const base = (m && m.etiqueta) || '';
  const etiqueta = tipoOriginal === 'video'
    ? (base ? `${base} (video en el teléfono)` : 'Video guardado en el teléfono')
    : base;
  return {
    id: (m && m.id) || '',
    tipo: 'image',
    tipoOriginal,
    etiqueta,
    url: miniatura || '',
    thumbUrl: '',
    sizeBytes: (m && (m.sizeBytes || (m.blob && m.blob.size))) || 0,
    durationSec: tipoOriginal === 'video' ? ((m && m.durationSec) || null) : null,
    mimeType: 'image/jpeg',
    mimeOriginal: (m && m.mimeType) || '',
    originalLocal: true
  };
}

/** ¿El original de este adjunto quedó solo en el teléfono que lo capturó? */
export function esOriginalLocal(a) {
  return Boolean(a && a.originalLocal === true && a.id);
}

/** Origen para la vista completa: el original local si está, si no la miniatura/URL guardada. */
export function srcVistaCompleta(adjunto, urlOriginalLocal) {
  if (urlOriginalLocal) return urlOriginalLocal;
  return (adjunto && (adjunto.url || adjunto.thumbUrl)) || '';
}

/** Bytes que ocupa un valor en la RTDB (JSON), para pruebas y medición. */
export function bytesRtdb(valor) {
  try { return new TextEncoder().encode(JSON.stringify(valor ?? null)).length; } catch { return 0; }
}

/**
 * Parche RTDB que reemplaza la miniatura por la URL remota del original ya
 * subido, buscando el adjunto por id en las listas `adjuntos` y `media`. Si la
 * portada del registro (`foto`) era esa miniatura, también pasa a la URL remota
 * (la de la portada del video si era video), para no dejar Base64 en la RTDB.
 * @returns {Object|null} rutas relativas al registro → valor, o null si no está
 */
export function parcheOriginalSubido(registro, idAdjunto, urlRemota, thumbRemota = '') {
  if (!registro || !idAdjunto || !/^https:\/\//i.test(String(urlRemota || ''))) return null;
  const parche = {};
  let miniaturaVieja = '';
  let portadaNueva = '';
  for (const lista of ['adjuntos', 'media']) {
    const arr = registro[lista];
    if (!arr || typeof arr !== 'object') continue;
    for (const [i, a] of Object.entries(arr)) {
      if (!a || a.id !== idAdjunto || a.originalLocal !== true) continue;
      const video = a.tipoOriginal === 'video';
      parche[`${lista}/${i}/url`] = urlRemota;
      parche[`${lista}/${i}/thumbUrl`] = video ? (thumbRemota || a.url || '') : (thumbRemota || urlRemota);
      parche[`${lista}/${i}/tipo`] = video ? 'video' : 'image';
      parche[`${lista}/${i}/mimeType`] = a.mimeOriginal || a.mimeType || '';
      parche[`${lista}/${i}/originalLocal`] = null;
      if (a.pendiente) parche[`${lista}/${i}/pendiente`] = null;
      miniaturaVieja = miniaturaVieja || a.url || '';
      portadaNueva = portadaNueva || (video ? (thumbRemota || '') : (thumbRemota || urlRemota));
    }
  }
  // Portada: si era esa miniatura, si estaba vacía (adjunto pendiente, sin Base64) o si era Base64
  const fotoVieja = registro.foto;
  if (portadaNueva && ((miniaturaVieja && fotoVieja === miniaturaVieja) || !fotoVieja || /^data:/i.test(String(fotoVieja)))) parche.foto = portadaNueva;
  return Object.keys(parche).length ? parche : null;
}
