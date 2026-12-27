// ============================================================================
// js/forma-onda-almacen.js — Señales de forma de onda guardadas SOLO en el equipo
// ----------------------------------------------------------------------------
// IndexedDB del navegador ('moncon_formas_onda_v1'): un almacén 'meta' con la
// ficha de cada señal (nombre, fs, unidad, muestras, MH, origen, fecha) y otro
// 'datos' con las muestras (Float32Array). Nada va a la RTDB ni a Storage:
// borrar los datos del sitio o cambiar de equipo las pierde, y así se dice en
// la pantalla.
// ============================================================================

export const BD_FORMAS_ONDA = 'moncon_formas_onda_v1';
export const MAX_MUESTRAS_GUARDADAS = 8 * 1024 * 1024;

/**
 * Ficha y muestras a guardar (valida y convierte a Float32Array).
 * @param {{nombre?:string, fs:number, datos:ArrayLike<number>, unidad?:string, origen?:string, mh?:string, verdad?:object|null}} s
 * @param {{ahora?:number, id?:string}} [o]
 */
export function registroDeSenal(s, { ahora = Date.now(), id = '' } = {}) {
  const fs = Number(s && s.fs);
  const n = s && s.datos ? s.datos.length : 0;
  if (!(fs > 0)) throw new Error('La señal no tiene frecuencia de muestreo.');
  if (n < 16) throw new Error('La señal es demasiado corta para guardarla.');
  if (n > MAX_MUESTRAS_GUARDADAS) throw new Error(`La señal tiene ${n} muestras; el máximo para guardar en el equipo es ${MAX_MUESTRAS_GUARDADAS}.`);
  const clave = id || `s${ahora.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const meta = {
    id: clave,
    nombre: String((s.nombre || 'Señal')).slice(0, 160),
    fs,
    muestras: n,
    duracion: n / fs,
    unidad: String(s.unidad || '').slice(0, 24),
    origen: String(s.origen || 'archivo').slice(0, 24),
    mh: String(s.mh || '').toUpperCase().slice(0, 12),
    verdad: s.verdad && typeof s.verdad === 'object' ? s.verdad : null,
    creada: ahora
  };
  return { meta, datos: s.datos instanceof Float32Array ? s.datos : Float32Array.from(s.datos) };
}

function abrir(idb = globalThis.indexedDB) {
  if (!idb) return Promise.reject(new Error('Este navegador no permite guardar señales en el equipo (IndexedDB).'));
  return new Promise((res, rej) => {
    const req = idb.open(BD_FORMAS_ONDA, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('datos')) db.createObjectStore('datos');
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error || new Error('No se pudo abrir el almacén local.'));
  });
}

function transaccion(db, almacenes, modo, fn) {
  return new Promise((res, rej) => {
    const tx = db.transaction(almacenes, modo);
    let salida;
    tx.oncomplete = () => res(salida);
    tx.onerror = () => rej(tx.error || new Error('Error del almacén local.'));
    tx.onabort = () => rej(tx.error || new Error('Se canceló la operación del almacén local (¿sin espacio?).'));
    const pedir = (req) => new Promise((ok) => { req.onsuccess = () => ok(req.result); });
    Promise.resolve(fn(tx, pedir)).then((v) => { salida = v; });
  });
}

/** Guarda la señal en el equipo y devuelve su ficha. */
export async function guardarSenal(senal, { idb } = {}) {
  const { meta, datos } = registroDeSenal(senal);
  const db = await abrir(idb);
  try {
    await transaccion(db, ['meta', 'datos'], 'readwrite', (tx) => {
      tx.objectStore('meta').put(meta);
      tx.objectStore('datos').put(datos, meta.id);
    });
    return meta;
  } finally { db.close(); }
}

/** Fichas guardadas, la más nueva primero (sin muestras). */
export async function listarSenales({ idb } = {}) {
  const db = await abrir(idb);
  try {
    const lista = await transaccion(db, ['meta'], 'readonly', (tx, pedir) => pedir(tx.objectStore('meta').getAll()));
    return (lista || []).sort((a, b) => b.creada - a.creada);
  } finally { db.close(); }
}

/** Ficha y muestras (Float32Array) de una señal guardada; null si no existe. */
export async function leerSenal(id, { idb } = {}) {
  const db = await abrir(idb);
  try {
    const [meta, datos] = await transaccion(db, ['meta', 'datos'], 'readonly', (tx, pedir) => Promise.all([
      pedir(tx.objectStore('meta').get(id)), pedir(tx.objectStore('datos').get(id))
    ]));
    return meta && datos ? { ...meta, datos } : null;
  } finally { db.close(); }
}

/** Borra una señal del equipo (solo local). */
export async function borrarSenal(id, { idb } = {}) {
  const db = await abrir(idb);
  try {
    await transaccion(db, ['meta', 'datos'], 'readwrite', (tx) => {
      tx.objectStore('meta').delete(id);
      tx.objectStore('datos').delete(id);
    });
  } finally { db.close(); }
}
