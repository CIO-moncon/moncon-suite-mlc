import { datos, registrar } from './estado.js';

const limpiar = (p) => String(p || '').replace(/^\/+|\/+$/g, '');
function leer(path) {
  let n = datos();
  for (const k of limpiar(path).split('/').filter(Boolean)) {
    if (n == null || typeof n !== 'object') return null;
    n = n[k];
  }
  return n === undefined ? null : JSON.parse(JSON.stringify(n));
}
function escribir(path, valor) {
  const partes = limpiar(path).split('/').filter(Boolean);
  if (!partes.length) return;
  let n = datos();
  for (const k of partes.slice(0, -1)) { if (!n[k] || typeof n[k] !== 'object') n[k] = {}; n = n[k]; }
  if (valor === null) delete n[partes.at(-1)]; else n[partes.at(-1)] = valor;
}
function snap(path, valor) {
  const key = limpiar(path).split('/').filter(Boolean).at(-1) || null;
  return {
    key,
    ref: { path: limpiar(path), key },
    val: () => valor,
    exists: () => valor !== null && valor !== undefined,
    child: (c) => snap(`${limpiar(path)}/${c}`, valor && typeof valor === 'object' ? (valor[c] ?? null) : null),
    forEach(cb) { if (valor && typeof valor === 'object') for (const k of Object.keys(valor)) { if (cb(snap(`${limpiar(path)}/${k}`, valor[k])) === true) break; } return false; },
    hasChildren: () => !!(valor && typeof valor === 'object' && Object.keys(valor).length),
    numChildren: () => (valor && typeof valor === 'object' ? Object.keys(valor).length : 0),
    toJSON: () => valor
  };
}
const pathDe = (r) => (r && (r._query ? r.ref.path : r.path)) || '';

export function getDatabase() { return { falso: true }; }
export function ref(_db, path = '') { const p = limpiar(path); return { path: p, key: p.split('/').at(-1) || null, toString: () => p }; }
export function child(r, c) { return ref(null, `${pathDe(r)}/${c}`); }
export function query(r, ...c) { return { _query: true, ref: { path: pathDe(r) }, path: pathDe(r), c: c.filter((x) => x && x.t) }; }
export const limitToLast = (n) => ({ t: 'limitToLast', n }); export const limitToFirst = (n) => ({ t: 'limitToFirst', n });
export const orderByChild = () => ({}); export const orderByKey = () => ({ t: 'orderByKey' }); export const orderByValue = () => ({});
export const equalTo = () => ({}); export const startAt = () => ({}); export const endAt = () => ({});
export const startAfter = () => ({}); export const endBefore = (v) => ({ t: 'endBefore', v });
// Cada get() queda en globalThis.__monconLecturas ({ path, c }). Con orderByKey se
// aplican endBefore / limitToFirst / limitToLast sobre las llaves (lo demás se ignora, como antes).
function porLlave(valor, c) {
  if (!c.some((x) => x.t === 'orderByKey') || !valor || typeof valor !== 'object') return valor;
  let ks = Object.keys(valor).sort();
  for (const x of c) {
    if (x.t === 'endBefore') ks = ks.filter((k) => k < x.v);
    if (x.t === 'limitToFirst') ks = ks.slice(0, x.n);
    if (x.t === 'limitToLast') ks = ks.slice(-x.n);
  }
  return ks.length ? Object.fromEntries(ks.map((k) => [k, valor[k]])) : null;
}
export async function get(r) {
  const p = pathDe(r);
  const c = (r && r.c) || [];
  (globalThis.__monconLecturas = globalThis.__monconLecturas || []).push({ path: p, c });
  return snap(p, porLlave(leer(p), c));
}
export function onValue(r, cb, errCb) {
  const p = pathDe(r);
  const t = setTimeout(() => { try { cb(snap(p, leer(p))); } catch (e) { if (errCb) errCb(e); else throw e; } }, 5);
  return () => clearTimeout(t);
}
export function onChildAdded() { return () => {}; }
export function onChildChanged() { return () => {}; }
export function onChildRemoved() { return () => {}; }
export function off() {}
export async function set(r, v) { registrar('set', pathDe(r), v); escribir(pathDe(r), v); }
export async function update(r, v) { registrar('update', pathDe(r), v); for (const [k, x] of Object.entries(v || {})) escribir(`${pathDe(r)}/${k}`, x); }
export async function remove(r) { registrar('remove', pathDe(r)); escribir(pathDe(r), null); }
export function push(r, v) { const k = 'k' + Math.random().toString(36).slice(2, 10); const nr = ref(null, `${pathDe(r)}/${k}`); if (v !== undefined) { registrar('push', nr.path, v); escribir(nr.path, v); } const pr = Promise.resolve(nr); return Object.assign(pr, nr); }
export async function runTransaction(r, fn) { const v = fn(leer(pathDe(r))); registrar('transaction', pathDe(r), v); escribir(pathDe(r), v); return { committed: true, snapshot: snap(pathDe(r), v) }; }
export function onDisconnect() { return { set: async () => {}, remove: async () => {}, update: async () => {}, cancel: async () => {} }; }
export function serverTimestamp() { return Date.now(); }
export function increment(n) { return n; }
export function goOffline() {} export function goOnline() {}
