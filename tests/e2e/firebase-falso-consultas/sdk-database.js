// Firebase RTDB falso PARA MEDIR BYTES (tests/e2e/bytes-rtdb.mjs): la consulta se resuelve en el servidor de prueba (XHR síncrono a /__q,
// sin red emulada); la página solo parsea lo que recibe y la demora de red se simula con setTimeout
// (RTT 150 ms + bytes / 1,6 Mbps). Escrituras: quedan en una capa local y en __monconEscrituras.
import { registrar } from './estado.js';
const g = globalThis; g.__fbBytes = g.__fbBytes || [];
const limpiar = (p) => String(p || '').replace(/^\/+|\/+$/g, '');
const local = new Map();
function escribir(path, valor) { local.set(limpiar(path), valor); }
async function pedir(p, cons) {
  if (local.has(p)) { const v = local.get(p); return [v, JSON.stringify(v ?? null).length]; }
  const r = await fetch('/__q', { method: 'POST', body: JSON.stringify({ p, c: cons }) }); if (!r.ok) throw new Error('Firebase falso: sin red'); const t = (await r.text()) || 'null';
  return [JSON.parse(t), t.length];
}
function contar(op, path, cons, v) { try { g.__fbBytes.push({ op, path, q: cons.map((c) => c.t + (c.campo ? ':' + c.campo : '') + (c.v !== undefined ? '=' + String(c.v).slice(0, 12) : '') + (c.n ? ':' + c.n : '')).join(','), bytes: (typeof v === 'number' ? v : 0), pila: (new Error().stack || '').split('\n').slice(3, 7).map((x) => x.trim().replace(/https?:\/\/[^/]+\//, '').replace(/\?v=[\w-]+/, '')).join(' < ') }); } catch (_) {} }
function snap(path, valor) {
  const key = limpiar(path).split('/').filter(Boolean).at(-1) || null;
  return { key, ref: { path: limpiar(path), key }, val: () => valor, exists: () => valor !== null && valor !== undefined && !(typeof valor === 'object' && !Object.keys(valor).length),
    child: (c) => snap(`${limpiar(path)}/${c}`, valor && typeof valor === 'object' ? (valor[c] ?? null) : null),
    forEach(cb) { if (valor && typeof valor === 'object') for (const k of Object.keys(valor)) { if (cb(snap(`${limpiar(path)}/${k}`, valor[k])) === true) break; } return false; },
    hasChildren: () => !!(valor && typeof valor === 'object' && Object.keys(valor).length), numChildren: () => (valor && typeof valor === 'object' ? Object.keys(valor).length : 0), toJSON: () => valor };
}
const pathDe = (r) => (r && (r._query ? r.ref.path : r.path)) || '';
const consDe = (r) => (r && r._cons) || [];
async function resolver(r) { const p = pathDe(r); const [v, n] = await pedir(p, consDe(r)); return [p, v, n]; }
export function getDatabase() { return { falso: true }; }
export function ref(_db, path = '') { const p = limpiar(path); return { path: p, key: p.split('/').at(-1) || null, toString: () => p }; }
export function child(r, c) { return ref(null, `${pathDe(r)}/${c}`); }
export function query(r, ...cons) { return { _query: true, ref: { path: pathDe(r) }, path: pathDe(r), _cons: [...consDe(r), ...cons.filter(Boolean)] }; }
export const limitToLast = (n) => ({ t: 'limit', n, ult: true }); export const limitToFirst = (n) => ({ t: 'limit', n, ult: false });
export const orderByChild = (campo) => ({ t: 'order', o: 'child', campo }); export const orderByKey = () => ({ t: 'order', o: 'key' }); export const orderByValue = () => ({ t: 'order', o: 'value' });
export const equalTo = (v) => ({ t: 'equalTo', v }); export const startAt = (v) => ({ t: 'startAt', v }); export const endAt = (v) => ({ t: 'endAt', v });
export const startAfter = (v) => ({ t: 'startAfter', v }); export const endBefore = (v) => ({ t: 'endBefore', v });
// Como el SDK real: escuchas idénticas comparten una sola descarga, y get() sobre datos que ya
// cubre una escucha activa sin query (misma ruta o ancestro) sale de la caché del SDK.
const claveQ = (r) => pathDe(r) + '|' + JSON.stringify(consDe(r));
const activas = new Map();
const cubierto = (r) => activas.has(claveQ(r)) || [...activas.keys()].some((k) => k.endsWith('|[]') && (pathDe(r) + '/').startsWith(k.slice(0, -3) + '/'));
const demora = (n) => (g.__sinDemora ? 5 : 150 + n / 204.8); // RTT + 1,6 Mbps, como la red emulada
export async function get(r) { const [p, v, n] = await resolver(r); if (cubierto(r)) { contar('get-cache', p, [], 0); return snap(p, v); } contar('get', p, consDe(r), n); await new Promise((ok) => setTimeout(ok, demora(n))); return snap(p, v); }
export function onValue(r, cb, errCb) {
  const k = claveQ(r); const ya = (activas.get(k) || 0) > 0; activas.set(k, (activas.get(k) || 0) + 1);
  const p0 = pathDe(r); let t;
  const lanzar = async () => { let p, v, n; try { [p, v, n] = await resolver(r); } catch (e) { if (errCb) errCb(e); return; } if (ya) contar('onValue-compartida', p, [], 0); else contar('onValue', p, consDe(r), n); t = setTimeout(() => { try { cb(snap(p, v)); } catch (e) { if (errCb) errCb(e); else throw e; } }, ya ? 5 : demora(n)); };
  t = setTimeout(lanzar, 0); void p0;
  return () => { clearTimeout(t); activas.set(k, Math.max(0, (activas.get(k) || 1) - 1)); if (!activas.get(k)) activas.delete(k); };
}
export function onChildAdded(r, cb) { let vivo = true; const k = claveQ(r); const ya = (activas.get(k) || 0) > 0; (async () => { const [p, v, n] = await resolver(r); if (!vivo) return; if (ya || cubierto(r)) contar('onChildAdded-compartida', p, [], 0); else contar('onChildAdded', p, consDe(r), n); if (v && typeof v === 'object') for (const c of Object.keys(v)) { try { cb(snap(`${p}/${c}`, v[c])); } catch (e) { console.warn(e); } } })(); return () => { vivo = false; }; } export function onChildChanged() { return () => {}; } export function onChildRemoved() { return () => {}; }
export function off() {}
export async function set(r, v) { registrar('set', pathDe(r), v); escribir(pathDe(r), v); }
export async function update(r, v) { registrar('update', pathDe(r), v); for (const [k, x] of Object.entries(v || {})) escribir(`${pathDe(r)}/${k}`, x); }
export async function remove(r) { registrar('remove', pathDe(r)); escribir(pathDe(r), null); }
export function push(r, v) { const k = 'k' + Math.random().toString(36).slice(2, 10); const nr = ref(null, `${pathDe(r)}/${k}`); if (v !== undefined) { registrar('push', nr.path, v); escribir(nr.path, v); } const pr = Promise.resolve(nr); return Object.assign(pr, nr); }
export async function runTransaction(r, fn) { const v = fn((await pedir(pathDe(r), []))[0]); registrar('transaction', pathDe(r), v); escribir(pathDe(r), v); return { committed: true, snapshot: snap(pathDe(r), v) }; }
export function onDisconnect() { return { set: async () => {}, remove: async () => {}, update: async () => {}, cancel: async () => {} }; }
export function serverTimestamp() { return Date.now(); } export function increment(n) { return n; }
export function goOffline() {} export function goOnline() {}
