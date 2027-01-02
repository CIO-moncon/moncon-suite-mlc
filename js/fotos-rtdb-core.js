// @ts-check
// ============================================================================
// js/fotos-rtdb-core.js — Fotos de hallazgos sin Base64 en la RTDB (núcleo puro)
// ----------------------------------------------------------------------------
// Regla: moncon_hallazgos_v4 guarda solo URLs https de Cloudinary (u otra nube).
// Cada página que escucha los hallazgos activos baja el nodo entero al abrir,
// así que una foto en Base64 (100-260 KB) se descarga en cada apertura.
//   - Miniatura = la misma foto de Cloudinary con transformación en la URL
//     (w_400), nunca una dataURL. Video: portada so_0 de Cloudinary.
//   - Si la subida falla (sin red, Cloudinary caído o sin configurar) el
//     adjunto va «pendiente» (url vacía, originalLocal) y la foto queda en
//     IndexedDB hasta que se sube; después se parcha solo la URL.
//   - Guardia final (sinBase64) antes de cada escritura: quita cualquier
//     dataURL que se haya colado y dice dónde.
//   - Migración de lo que ya está en la base (solo administrador): vista previa
//     (planFotos), respaldo JSON, subida sin firma y update() por registro
//     (migrarFotos), idempotente y reanudable (caché hash → secure_url).
// Sin DOM ni Firebase: la página inyecta leer/escribir/subir
// (pruebas en tests/fotos-rtdb-core.test.mjs y tests/e2e/hallazgos-fotos-migracion.mjs).
// ============================================================================

import { transformarCloudinary, portadaVideoCloudinary, TRANSF_MINIATURA } from './cloudinary-core.js?v=2026-12-30v1';

const RE_DATA_URL = /^data:[a-z]+\/[a-z0-9.+-]+;base64,/i;
const RE_B64_PURO = /^[A-Za-z0-9+/]+={0,2}$/;
/** Largo desde el que un texto sin prefijo que es solo Base64 cuenta como archivo. */
export const LARGO_BASE64_PURO = 1024;
/** Campos cuyo valor es una miniatura (se guarda la URL con transformación). */
const CAMPOS_MINIATURA = new Set(['thumbUrl', 'foto']);

/** ¿El valor es un archivo en Base64 (dataURL o texto largo solo Base64)? */
export function esBase64(v) {
  if (typeof v !== 'string' || !v) return false;
  if (RE_DATA_URL.test(v.slice(0, 80))) return true;
  return v.length >= LARGO_BASE64_PURO && RE_B64_PURO.test(v);
}

/** Bytes UTF-8 del valor en JSON (lo que baja la RTDB). */
export function bytesJson(valor) {
  try { return new TextEncoder().encode(JSON.stringify(valor ?? null)).length; } catch { return 0; }
}

/**
 * Rutas (a/b/0/c) de cada hoja en Base64 dentro de `valor`, con sus bytes.
 * @returns {{ ruta: string, bytes: number }[]}
 */
export function rutasBase64(valor, base = '') {
  /** @type {{ ruta: string, bytes: number }[]} */
  const out = [];
  const visitar = (v, ruta) => {
    if (esBase64(v)) { out.push({ ruta, bytes: v.length + 2 }); return; }
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) visitar(x, ruta ? `${ruta}/${k}` : k);
    }
  };
  visitar(valor, base);
  return out;
}

/** ¿Hay algún Base64 en el valor (objeto, parche o lista)? */
export function contieneBase64(valor) {
  return rutasBase64(valor).length > 0;
}

/**
 * Copia de `valor` sin Base64: cada hoja en Base64 pasa a '' (o se borra si
 * `borrar`). Guardia final antes de escribir en la RTDB.
 * @returns {{ valor: any, quitadas: string[] }}
 */
export function sinBase64(valor) {
  /** @type {string[]} */
  const quitadas = [];
  const limpiar = (v, ruta) => {
    if (esBase64(v)) { quitadas.push(ruta); return ''; }
    if (Array.isArray(v)) return v.map((x, i) => limpiar(x, ruta ? `${ruta}/${i}` : String(i)));
    if (v && typeof v === 'object') {
      /** @type {Record<string, any>} */
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = limpiar(x, ruta ? `${ruta}/${k}` : k);
      return o;
    }
    return v;
  };
  return { valor: limpiar(valor, ''), quitadas };
}

/** Miniatura de una URL remota: foto de Cloudinary con w_400; video, su portada; otra nube, la misma URL. */
export function miniaturaDe(url, tipo = '') {
  const u = String(url || '');
  if (!/^https:\/\//i.test(u)) return '';
  if (tipo === 'video' || /\/video\/upload\//i.test(u)) return portadaVideoCloudinary(u);
  return transformarCloudinary(u, TRANSF_MINIATURA);
}

/**
 * Adjunto subido: URL del original y miniatura por transformación de Cloudinary.
 * @param {{ id?: string, tipo?: string, etiqueta?: string, sizeBytes?: number, durationSec?: number|null, mimeType?: string, name?: string }} m
 * @param {string} url secure_url
 */
export function adjuntoSubido(m, url) {
  const tipo = m && m.tipo === 'video' ? 'video' : 'image';
  return {
    id: (m && m.id) || '',
    tipo,
    etiqueta: (m && m.etiqueta) || '',
    url,
    thumbUrl: miniaturaDe(url, tipo),
    sizeBytes: (m && m.sizeBytes) || 0,
    durationSec: tipo === 'video' ? ((m && m.durationSec) || null) : null,
    mimeType: (m && m.mimeType) || (tipo === 'video' ? 'video/mp4' : 'image/jpeg'),
    ...(m && m.name ? { name: m.name } : {})
  };
}

/**
 * Adjunto cuya foto no se pudo subir: sin URL ni Base64; el archivo queda en
 * IndexedDB del dispositivo que la tomó y se sube al volver la conexión
 * (parcheOriginalSubido cambia la URL vacía por la secure_url).
 */
export function adjuntoPendiente(m) {
  const tipoOriginal = m && m.tipo === 'video' ? 'video' : 'image';
  return {
    id: (m && m.id) || '',
    tipo: tipoOriginal,
    tipoOriginal,
    etiqueta: (m && m.etiqueta) || '',
    url: '',
    thumbUrl: '',
    sizeBytes: (m && (m.sizeBytes || (m.blob && m.blob.size))) || 0,
    durationSec: tipoOriginal === 'video' ? ((m && m.durationSec) || null) : null,
    mimeType: (m && m.mimeType) || (tipoOriginal === 'video' ? 'video/mp4' : 'image/jpeg'),
    mimeOriginal: (m && m.mimeType) || '',
    originalLocal: true,
    pendiente: true,
    ...(m && m.name ? { name: m.name } : {})
  };
}

/** Cantidad de adjuntos pendientes de subir (sin URL todavía). */
export function fotosPendientes(registro) {
  const lista = registro && registro.adjuntos ? Object.values(registro.adjuntos) : [];
  return lista.filter((a) => a && a.pendiente === true && !a.url).length;
}

// ------------------------------------------------------------- migración

/** Huella corta de un texto (FNV-1a 32 bits + largo): llave de la caché de subidas. */
export function huella(texto) {
  const s = String(texto || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `h${(h >>> 0).toString(16).padStart(8, '0')}-${s.length}`;
}

/** Tipo MIME de una dataURL ('' si es Base64 sin prefijo). */
export function mimeDeDataUrl(v) {
  const m = String(v || '').match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,/i);
  return m ? m[1].toLowerCase() : '';
}

/** dataURL lista para subir (al Base64 sin prefijo se le pone image/jpeg). */
export function comoDataUrl(v) {
  const s = String(v || '');
  return RE_DATA_URL.test(s.slice(0, 80)) ? s : `data:image/jpeg;base64,${s}`;
}

/**
 * Vista previa de la migración: qué registros y campos tienen Base64 y cuántos
 * bytes se dejarían de bajar. No escribe nada.
 * @param {Record<string, any>} nodo moncon_hallazgos_v4 (o parte)
 */
export function planFotos(nodo) {
  const items = [];
  const unicas = new Set();
  let bytes = 0;
  for (const [id, reg] of Object.entries(nodo || {})) {
    if (!reg || typeof reg !== 'object') continue;
    const campos = rutasBase64(reg);
    if (!campos.length) continue;
    const b = campos.reduce((a, c) => a + c.bytes, 0);
    for (const c of campos) unicas.add(huella(valorEn(reg, c.ruta)));
    bytes += b;
    items.push({ id, equipo: reg.equipo || '', fecha: reg.fechaDeteccion || reg.fecha || '', origen: reg.origen || '', campos, bytes: b });
  }
  items.sort((a, b) => b.bytes - a.bytes);
  const bytesNodo = bytesJson(nodo || {});
  return {
    items,
    resumen: { registros: items.length, campos: items.reduce((a, i) => a + i.campos.length, 0), imagenes: unicas.size, bytes, bytesNodo, bytesDespues: Math.max(0, bytesNodo - bytes) }
  };
}

/** Valor en la ruta a/b/0/c de un objeto. */
export function valorEn(obj, ruta) {
  return String(ruta).split('/').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

const orden = (ruta) => {
  const k = ruta.split('/').pop();
  return k === 'foto' ? 2 : (k === 'thumbUrl' ? 1 : 0);
};

/**
 * Parche de un registro: sube cada Base64 (una vez por contenido, usando la
 * caché) y lo cambia por la secure_url; thumbUrl y foto quedan como miniatura
 * de Cloudinary (w_400). Una miniatura en Base64 junto a una URL ya remota no
 * se sube: pasa a la miniatura de esa URL. Si una subida falla, ese campo se
 * deja como está (se reintenta en la próxima pasada) y el resto sigue.
 * @param {Record<string, any>} registro valor actual (recién leído)
 * @param {{ subir: (dataUrl: string, nombre: string, tipo: 'image'|'video') => Promise<string>,
 *           cache?: Record<string, string>, onSubida?: (h: string, url: string) => void, id?: string }} op
 */
export async function parcheMigracion(registro, op) {
  /** @type {Record<string, string>} */
  const parche = {};
  const errores = [];
  let subidas = 0;
  let reutilizadas = 0;
  const cache = op.cache || {};
  const campos = rutasBase64(registro).map((c) => c.ruta).sort((a, b) => orden(a) - orden(b));
  const final = (ruta) => (ruta in parche ? parche[ruta] : valorEn(registro, ruta));
  for (const ruta of campos) {
    const partes = ruta.split('/');
    const campo = partes[partes.length - 1];
    const padre = partes.slice(0, -1).join('/');
    const v = /** @type {string} */ (valorEn(registro, ruta));
    const h = huella(v);
    if (campo === 'thumbUrl') {
      const hermana = final(padre ? `${padre}/url` : 'url');
      if (typeof hermana === 'string' && /^https:\/\//i.test(hermana)) { parche[ruta] = miniaturaDe(hermana) || hermana; continue; }
    }
    let url = cache[h] || '';
    if (url) reutilizadas += 1;
    else {
      const mime = mimeDeDataUrl(v);
      const tipo = mime.startsWith('video/') ? 'video' : 'image';
      const ext = tipo === 'video' ? 'mp4' : (mime.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      try {
        url = await op.subir(comoDataUrl(v), `${String(op.id || registro.id || 'hallazgo').replace(/[^\w-]/g, '_')}-${partes.join('_')}.${ext}`, tipo);
        if (!/^https:\/\//i.test(String(url || ''))) throw new Error('la subida no devolvió una URL https');
        cache[h] = url;
        subidas += 1;
        if (op.onSubida) op.onSubida(h, url);
      } catch (e) {
        errores.push({ ruta, error: (e && e.message) || String(e) });
        continue;
      }
    }
    parche[ruta] = CAMPOS_MINIATURA.has(campo) ? (miniaturaDe(url) || url) : url;
  }
  return { parche, subidas, reutilizadas, errores };
}

/**
 * Migración completa (o reanudada) de los registros del plan. Por registro:
 * lee el valor actual, arma el parche, comprueba que no lleve Base64 y lo
 * escribe con update() del registro (nunca set del nodo). Antes de la primera
 * escritura entrega el respaldo de los registros tal como estaban.
 * @param {{ ids: string[], nodo?: string,
 *           leer: (id: string) => Promise<any>,
 *           escribir: (id: string, parche: Record<string, string>) => Promise<void>,
 *           subir: (dataUrl: string, nombre: string, tipo: 'image'|'video') => Promise<string>,
 *           respaldo?: (r: { tipo: string, nodo: string, creadoEn: number, registros: Record<string, any> }) => Promise<void>|void,
 *           cache?: Record<string, string>, guardarCache?: (c: Record<string, string>) => void,
 *           log?: (linea: string) => void, ahora?: () => number }} op
 */
export async function migrarFotos(op) {
  const log = op.log || (() => {});
  const ahora = op.ahora || (() => Date.now());
  const cache = op.cache || {};
  const actuales = {};
  for (const id of op.ids) {
    const v = await op.leer(id);
    if (v && typeof v === 'object' && contieneBase64(v)) actuales[id] = v;
  }
  const ids = Object.keys(actuales);
  const res = { registros: 0, campos: 0, subidas: 0, reutilizadas: 0, errores: /** @type {any[]} */ ([]), bytesAntes: 0, bytesDespues: 0, sinCambios: op.ids.length - ids.length };
  if (!ids.length) { log('Nada que migrar: ningún registro tiene Base64.'); return res; }
  if (op.respaldo) {
    await op.respaldo({ tipo: 'respaldo_fotos_base64', nodo: op.nodo || 'moncon_hallazgos_v4', creadoEn: ahora(), registros: actuales });
    log(`Respaldo local de ${ids.length} registro(s) descargado antes de escribir.`);
  }
  for (const id of ids) {
    const reg = actuales[id];
    const antes = bytesJson(reg);
    const r = await parcheMigracion(reg, { subir: op.subir, cache, id, onSubida: () => { if (op.guardarCache) op.guardarCache(cache); } });
    res.subidas += r.subidas; res.reutilizadas += r.reutilizadas;
    for (const e of r.errores) { res.errores.push({ id, ...e }); log(`✗ ${id} ${e.ruta}: ${e.error}`); }
    const n = Object.keys(r.parche).length;
    if (!n) { res.bytesAntes += antes; res.bytesDespues += antes; continue; }
    if (contieneBase64(r.parche)) throw new Error(`El parche de ${id} todavía trae Base64; no se escribió.`);
    await op.escribir(id, r.parche);
    const despues = JSON.parse(JSON.stringify(reg));
    for (const [ruta, val] of Object.entries(r.parche)) {
      const p = ruta.split('/'); let o = despues;
      for (const k of p.slice(0, -1)) o = o[k];
      o[p[p.length - 1]] = val;
    }
    const bd = bytesJson(despues);
    res.bytesAntes += antes; res.bytesDespues += bd;
    res.registros += 1; res.campos += n;
    log(`✓ ${id}: ${n} campo(s) → URL de Cloudinary (${Math.round(antes / 1024)} KB → ${Math.round(bd / 1024)} KB)`);
  }
  log(`Listo: ${res.registros} registro(s), ${res.campos} campo(s), ${res.subidas} subida(s) nuevas, ${res.reutilizadas} reutilizada(s)${res.errores.length ? `, ${res.errores.length} error(es) (vuelve a presionar «Migrar» para reintentar)` : ''}.`);
  return res;
}
