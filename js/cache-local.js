// ============================================================================
// cache-local.js — Caché local IndexedDB con Dexie.js (Apache 2.0) — FASE 1B
// ----------------------------------------------------------------------------
// - Almacena tablas cacheadas por módulo y marca de última actualización.
// - Permite delta sync y lectura offline en Terreno sin señal.
// ============================================================================

import { ensureDexie } from './vendor-loader.js?v=2026-12-19v';

const DB_NAME = 'moncon_cache_v2';
let dexieInstance = null;

async function getDb() {
  if (dexieInstance) return dexieInstance;
  const Dexie = await ensureDexie();
  const db = new Dexie(DB_NAME);
  db.version(1).stores({
    registros: 'key, modulo, mh, updatedAt',
    meta: 'key'
  });
  await db.open();
  dexieInstance = db;
  return db;
}

export async function getUltimaActualizacion(modulo) {
  try {
    const db = await getDb();
    const row = await db.meta.get(`sync_${modulo}`);
    return row ? Number(row.updatedAt || 0) : 0;
  } catch (_) {
    return 0;
  }
}

export async function setUltimaActualizacion(modulo, updatedAt = Date.now()) {
  try {
    const db = await getDb();
    await db.meta.put({ key: `sync_${modulo}`, updatedAt: Number(updatedAt) });
  } catch (_) {}
}

export async function guardarRegistrosCache(modulo, mapa = {}) {
  try {
    const db = await getDb();
    const now = Date.now();
    const rows = Object.entries(mapa || {}).map(([id, val]) => ({
      key: `${modulo}::${id}`,
      modulo,
      mh: String((val && (val.mh || val.e || val.equipo || val.tagEquipo)) || '').toUpperCase(),
      updatedAt: Number((val && val.actualizadoEn) || now),
      data: val
    }));
    if (rows.length) await db.registros.bulkPut(rows);
    await setUltimaActualizacion(modulo, now);
    return rows.length;
  } catch (_) {
    return 0;
  }
}

export async function leerRegistrosCache(modulo) {
  try {
    const db = await getDb();
    const rows = await db.registros.where('modulo').equals(modulo).toArray();
    const out = {};
    for (const r of rows) {
      const id = r.key.slice(modulo.length + 2);
      out[id] = r.data;
    }
    return out;
  } catch (_) {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Instantáneas: una copia completa por clave (lecturas RTDB con vigencia).
// Reemplazan el valor anterior entero, así lo borrado en la base no queda pegado.
// ---------------------------------------------------------------------------
export async function guardarInstantanea(clave, valor) {
  try {
    const db = await getDb();
    await db.meta.put({ key: `snap_${clave}`, updatedAt: Date.now(), valor });
    return true;
  } catch (_) {
    return false;
  }
}

export async function leerInstantanea(clave) {
  try {
    const db = await getDb();
    const row = await db.meta.get(`snap_${clave}`);
    if (!row) return null;
    return { valor: row.valor, ts: Number(row.updatedAt || 0) };
  } catch (_) {
    return null;
  }
}
