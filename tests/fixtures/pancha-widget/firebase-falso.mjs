// Firebase falso para probar el widget de PanchItA en jsdom (sin red).
export const estado = { db: {}, escrituras: [] };
const nav = (ruta) => String(ruta || '').split('/').filter(Boolean).reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), estado.db);
const snap = (v) => ({ exists: () => v !== undefined && v !== null, val: () => (v === undefined ? null : structuredClone(v)) });
export const db = {};
export const auth = { currentUser: { getIdToken: async () => 'token-prueba' } };
export const ref = (_db, ruta = '') => ({ ruta });
export const query = (r, ...partes) => ({ ruta: r.ruta, partes });
export const orderByChild = (c) => ({ tipo: 'orderByChild', c });
export const equalTo = (v) => ({ tipo: 'equalTo', v });
export const startAt = (v) => ({ tipo: 'startAt', v });
export const endAt = (v) => ({ tipo: 'endAt', v });
export const limitToLast = (n) => ({ tipo: 'limitToLast', n });
export async function get(r) {
  const v = nav(r.ruta);
  if (!r.partes) return snap(v);
  const campo = (r.partes.find((p) => p.tipo === 'orderByChild') || {}).c;
  const igual = r.partes.find((p) => p.tipo === 'equalTo');
  let e = Object.entries(v || {});
  if (campo && igual) e = e.filter(([, x]) => x && x[campo] === igual.v);
  const lim = r.partes.find((p) => p.tipo === 'limitToLast');
  if (lim) e = e.slice(-lim.n);
  return snap(e.length ? Object.fromEntries(e) : null);
}
export async function update(r, cambios) {
  estado.escrituras.push({ ruta: r.ruta, cambios: structuredClone(cambios) });
  const base = nav(r.ruta) || {};
  Object.entries(cambios).forEach(([k, v]) => { if (v === null) delete base[k]; else base[k] = v; });
  const partes = r.ruta.split('/').filter(Boolean);
  let o = estado.db;
  partes.slice(0, -1).forEach((p) => { o[p] = o[p] || {}; o = o[p]; });
  o[partes[partes.length - 1]] = base;
}
export const set = async () => { throw new Error('set no permitido en la prueba'); };
export const push = async () => { throw new Error('push no permitido en la prueba'); };
export const remove = async () => { throw new Error('remove no permitido en la prueba'); };
export const onValue = () => () => {};
export const onDisconnect = () => ({});
export let storage = null;
