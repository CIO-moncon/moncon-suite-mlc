// ============================================================================
// cloudinary-core.js — Fotos y videos de hallazgos en Cloudinary (plan gratis)
// ----------------------------------------------------------------------------
// Subida sin firma (upload preset "unsigned"): no hay API secret en el cliente.
// El preset fija la carpeta y tiene "Disallow public ID": nunca se manda
// public_id; la carpeta se manda igual (es la misma del preset, no choca).
// Las URLs de entrega (res.cloudinary.com) se transforman al vuelo para pedir
// solo el tamaño que cada vista necesita: miniatura en listas, foto grande en
// el visor y en el PDF. Una URL que no es de Cloudinary se devuelve tal cual.
// Sin dependencias del navegador salvo fetch/XMLHttpRequest/FormData, que se
// pueden inyectar (pruebas en tests/cloudinary-core.test.mjs).
// ============================================================================

/** Miniatura de listas y tarjetas: 400 px, calidad y formato automáticos. */
export const TRANSF_MINIATURA = 'w_400,c_limit,q_auto,f_auto';
/** Visor de fotos a pantalla completa. */
export const TRANSF_VISOR = 'w_1600,c_limit,q_auto';
/** Foto grande del PDF: nítida pero liviana; JPEG porque jsPDF no lee WebP/AVIF. */
export const TRANSF_PDF = 'w_1024,c_limit,q_auto:good,f_jpg';
/** Foto chica del PDF (4 por fila): mismo derivado que la miniatura, en JPEG. */
export const TRANSF_PDF_CHICA = 'w_400,c_limit,q_auto:good,f_jpg';

const RE_TRANSF = /^(?:(?:w|h|c|q|f|g|e|so|eo|du|dpr|ar|x|y|z|r|a|o|b|bo|co|fl|t|l|pg|dn|d|vc|ac|br)_[^/,]+)(?:,(?:w|h|c|q|f|g|e|so|eo|du|dpr|ar|x|y|z|r|a|o|b|bo|co|fl|t|l|pg|dn|d|vc|ac|br)_[^/,]+)*$/;
const RE_ENTREGA = /^https:\/\/res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\//i;

/** ¿La URL es de entrega de Cloudinary (res.cloudinary.com/.../upload/...)? */
export function esUrlCloudinary(url) {
  return RE_ENTREGA.test(String(url || ''));
}

/** ¿Hay cloudName y uploadPreset configurados? */
export function cloudinaryConfigurado(cfg) {
  return Boolean(cfg && cfg.cloudName && cfg.uploadPreset);
}

/**
 * Inserta una transformación justo después de /upload/ (si ya había una, se
 * reemplaza, para no encadenar derivados). Solo imágenes; videos y URLs ajenas
 * vuelven sin cambios.
 * @param {string} url
 * @param {string} transf p. ej. 'w_400,c_limit,q_auto,f_auto'
 */
export function transformarCloudinary(url, transf) {
  const u = String(url || '');
  const m = u.match(RE_ENTREGA);
  if (!m || m[1].toLowerCase() !== 'image' || !transf) return u;
  const base = m[0];
  let resto = u.slice(base.length);
  // Quita una transformación previa: primer segmento hecho solo de parámetros
  // conocidos (w_, h_, c_, q_, f_…). La carpeta (cpf_terreno_hallazgos) no calza.
  const seg = resto.split('/');
  if (seg.length > 1 && RE_TRANSF.test(seg[0])) {
    resto = seg.slice(1).join('/');
  }
  return `${base}${transf}/${resto}`;
}

/** Miniatura para listas; una URL no Cloudinary (dataURL, Storage) queda igual. */
export function miniaturaCloudinary(url) {
  return transformarCloudinary(url, TRANSF_MINIATURA);
}

/** Foto para el visor (1600 px). */
export function visorCloudinary(url) {
  return transformarCloudinary(url, TRANSF_VISOR);
}

/**
 * Portada JPEG de un video de Cloudinary (primer segundo, 400 px). '' si no es video de Cloudinary.
 */
export function portadaVideoCloudinary(url) {
  const u = String(url || '');
  const m = u.match(RE_ENTREGA);
  if (!m || m[1].toLowerCase() !== 'video') return '';
  const resto = u.slice(m[0].length).replace(/\.[a-z0-9]+(\?.*)?$/i, '');
  return `${m[0]}so_0,w_400,c_limit,q_auto/${resto}.jpg`;
}

/** Campos del formulario de subida sin firma (sin public_id: el preset lo prohíbe). */
export function camposSubida(cfg) {
  const campos = { upload_preset: String(cfg.uploadPreset) };
  if (cfg.carpeta) campos.folder = String(cfg.carpeta);
  return campos;
}

/** URL del endpoint de subida. */
export function urlSubida(cfg, tipoRecurso = 'image') {
  const tipo = tipoRecurso === 'video' ? 'video' : 'image';
  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/${tipo}/upload`;
}

/** secure_url de la respuesta JSON de Cloudinary, o error claro. */
export function urlDeRespuesta(json) {
  const url = json && (json.secure_url || '');
  if (!/^https:\/\//i.test(url)) throw new Error('Respuesta inválida de Cloudinary');
  return url;
}

/**
 * Sube un archivo a Cloudinary sin firma y devuelve su secure_url (https).
 * Con onProgress y XMLHttpRequest disponible usa XHR (avance de subida, útil en
 * videos); si no, fetch.
 * @param {Blob} blob
 * @param {string} nombre nombre del archivo (Cloudinary lo guarda como original_filename)
 * @param {'image'|'video'} tipoRecurso
 * @param {{ cfg: {cloudName:string, uploadPreset:string, carpeta?:string},
 *           onProgress?: (pct:number) => void, fetch?: Function, XHR?: any, FormData?: any }} op
 * @returns {Promise<string>}
 */
export function subirACloudinary(blob, nombre, tipoRecurso, op) {
  const cfg = (op && op.cfg) || {};
  if (!cloudinaryConfigurado(cfg)) return Promise.reject(new Error('CLOUDINARY_NOT_CONFIGURED'));
  if (!blob) return Promise.reject(new Error('Archivo vacío'));
  const FD = (op && op.FormData) || globalThis.FormData;
  const form = new FD();
  form.append('file', blob, nombre || 'archivo');
  for (const [k, v] of Object.entries(camposSubida(cfg))) form.append(k, v);
  const url = urlSubida(cfg, tipoRecurso);
  const XHR = (op && op.XHR) || globalThis.XMLHttpRequest;
  const onProgress = op && op.onProgress;
  if (onProgress && XHR) {
    return new Promise((resolve, reject) => {
      const xhr = new XHR();
      xhr.open('POST', url);
      if (xhr.upload) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) onProgress(Math.round((ev.loaded / ev.total) * 100));
        };
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try { resolve(urlDeRespuesta(JSON.parse(xhr.responseText))); } catch (e) { reject(e instanceof SyntaxError ? new Error('Respuesta inválida de Cloudinary') : e); }
        } else {
          reject(new Error(`Error Cloudinary (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error('Error de red al subir a Cloudinary'));
      xhr.send(form);
    });
  }
  const f = (op && op.fetch) || globalThis.fetch;
  return Promise.resolve()
    .then(() => f(url, { method: 'POST', body: form }))
    .catch(() => { throw new Error('Error de red al subir a Cloudinary'); })
    .then(async (resp) => {
      if (!resp || !resp.ok) throw new Error(`Error Cloudinary (${resp ? resp.status : 0})`);
      let json;
      try { json = await resp.json(); } catch { throw new Error('Respuesta inválida de Cloudinary'); }
      return urlDeRespuesta(json);
    });
}
