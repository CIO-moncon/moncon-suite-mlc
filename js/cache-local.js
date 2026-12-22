// ============================================================================
// cache-local.js — Caché local IndexedDB 100 % nativo (0 dependencias externas)
// ----------------------------------------------------------------------------
// - Reemplaza Dexie por IndexedDB nativo para eliminar descargas CDN lentas
//   o bloqueadas (net::ERR_FAILED).
// - Mantiene la misma base `moncon_cache_v2` y stores `registros` + `meta`.
// - Abre sin versión fija primero para convivir sin VersionError con bases
//   creadas previamente por Dexie (versión nativa 10).
// - Incluye respaldo en memoria cuando IndexedDB no está disponible (Node/privado).
// ============================================================================

import { tenantCacheKey } from './faena-context.js?v=2026-12-22g';

const DB_NAME = 'moncon_cache_v2';
const STORE_REGISTROS = 'registros';
const STORE_META = 'meta';

let dbPromise = null;
const memRegistros = new Map();
const memMeta = new Map();

function hasIndexedDb() {
  try {
    return typeof globalThis !== 'undefined' && Boolean(globalThis.indexedDB) && typeof globalThis.indexedDB.open === 'function';
  } catch (_) {
    return false;
  }
}

function crearStores(db) {
  if (!db.objectStoreNames.contains(STORE_REGISTROS)) {
    const store = db.createObjectStore(STORE_REGISTROS, { keyPath: 'key' });
    store.createIndex('modulo', 'modulo', { unique: false });
    store.createIndex('mh', 'mh', { unique: false });
    store.createIndex('updatedAt', 'updatedAt', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORE_META)) {
    db.createObjectStore(STORE_META, { keyPath: 'key' });
  }
}

function openWithVersion(version) {
  return new Promise((resolve, reject) => {
    const req = version !== undefined
      ? globalThis.indexedDB.open(DB_NAME, version)
      : globalThis.indexedDB.open(DB_NAME);
    req.onupgradeneeded = () => {
      crearStores(req.result);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDB_OPEN_ERROR'));
    req.onblocked = () => reject(new Error('IDB_BLOCKED'));
  });
}

function getDb() {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = openWithVersion()
    .then(async (db) => {
      const faltanStores = !db.objectStoreNames.contains(STORE_REGISTROS)
        || !db.objectStoreNames.contains(STORE_META);
      if (faltanStores) {
        const nextVer = (db.version || 1) + 1;
        db.close();
        return openWithVersion(nextVer);
      }
      return db;
    })
    .then((db) => {
      db.onversionchange = () => {
        try { db.close(); } catch (_) {}
        dbPromise = null;
      };
      return db;
    })
    .catch(() => {
      dbPromise = null;
      return null;
    });

  return dbPromise;
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDB_REQ_ERROR'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('IDB_TX_ERROR'));
    tx.onabort = () => reject(tx.error || new Error('IDB_TX_ABORT'));
  });
}

export async function getUltimaActualizacion(modulo) {
  const key = `sync_${modulo}`;
  try {
    const db = await getDb();
    if (!db) {
      const row = memMeta.get(key);
      return row ? Number(row.updatedAt || 0) : 0;
    }
    const tx = db.transaction(STORE_META, 'readonly');
    const row = await reqToPromise(tx.objectStore(STORE_META).get(key));
    return row ? Number(row.updatedAt || 0) : 0;
  } catch (_) {
    const row = memMeta.get(key);
    return row ? Number(row.updatedAt || 0) : 0;
  }
}

export async function setUltimaActualizacion(modulo, updatedAt = Date.now()) {
  const row = { key: `sync_${modulo}`, updatedAt: Number(updatedAt) };
  memMeta.set(row.key, row);
  try {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(row);
    await txDone(tx);
  } catch (_) {}
}

export async function guardarRegistrosCache(modulo, mapa = {}) {
  const now = Date.now();
  const rows = Object.entries(mapa || {}).map(([id, val]) => ({
    key: `${modulo}::${id}`,
    modulo,
    mh: String((val && (val.mh || val.e || val.equipo || val.tagEquipo)) || '').toUpperCase(),
    updatedAt: Number((val && val.actualizadoEn) || now),
    data: val
  }));
  for (const r of rows) memRegistros.set(r.key, r);
  memMeta.set(`sync_${modulo}`, { key: `sync_${modulo}`, updatedAt: now });

  try {
    const db = await getDb();
    if (!db) return rows.length;
    const tx = db.transaction([STORE_REGISTROS, STORE_META], 'readwrite');
    const regStore = tx.objectStore(STORE_REGISTROS);
    for (const r of rows) regStore.put(r);
    tx.objectStore(STORE_META).put({ key: `sync_${modulo}`, updatedAt: now });
    await txDone(tx);
    return rows.length;
  } catch (_) {
    return rows.length;
  }
}

export async function leerRegistrosCache(modulo) {
  const fromMem = () => {
    const out = {};
    for (const [k, r] of memRegistros.entries()) {
      if (r && r.modulo === modulo) {
        out[k.slice(modulo.length + 2)] = r.data;
      }
    }
    return out;
  };
  try {
    const db = await getDb();
    if (!db) return fromMem();
    const tx = db.transaction(STORE_REGISTROS, 'readonly');
    const store = tx.objectStore(STORE_REGISTROS);
    let rows;
    if (store.indexNames.contains('modulo')) {
      rows = await reqToPromise(store.index('modulo').getAll(modulo));
    } else {
      const all = await reqToPromise(store.getAll());
      rows = (all || []).filter((r) => r && r.modulo === modulo);
    }
    const out = {};
    for (const r of rows || []) {
      const id = r.key.slice(modulo.length + 2);
      out[id] = r.data;
    }
    return out;
  } catch (_) {
    return fromMem();
  }
}

// ---------------------------------------------------------------------------
// Instantáneas: una copia completa por clave (lecturas RTDB con vigencia).
// Reemplazan el valor anterior entero, así lo borrado en la base no queda pegado.
// ---------------------------------------------------------------------------
export async function guardarInstantanea(clave, valor) {
  const key = `snap_${tenantCacheKey(clave)}`;
  const row = { key, updatedAt: Date.now(), valor };
  memMeta.set(key, row);
  try {
    const db = await getDb();
    if (!db) return true;
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(row);
    await txDone(tx);
    return true;
  } catch (_) {
    return false;
  }
}

export async function leerInstantanea(clave) {
  const key = `snap_${tenantCacheKey(clave)}`;
  try {
    const db = await getDb();
    if (!db) {
      const row = memMeta.get(key);
      return row ? { valor: row.valor, ts: Number(row.updatedAt || 0) } : null;
    }
    const tx = db.transaction(STORE_META, 'readonly');
    const row = await reqToPromise(tx.objectStore(STORE_META).get(key));
    if (!row) return null;
    return { valor: row.valor, ts: Number(row.updatedAt || 0) };
  } catch (_) {
    const row = memMeta.get(key);
    return row ? { valor: row.valor, ts: Number(row.updatedAt || 0) } : null;
  }
}
