// Velocidad 2 — los trozos React/Tremor con hash (js/tremor/react-AbC123.js) van a una caché
// que no se borra al subir CACHE_VERSION: una publicación que no cambió React no lo descarga de nuevo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const swSrc = fs.readFileSync('sw.js', 'utf8');
const ORIGEN = 'https://moncon.test';
const hashes = [...swSrc.matchAll(/'\.\/js\/tremor\/([\w-]+\.js)'/g)].map((m) => m[1]);

function cargarSw({ cachesIniciales = {}, red = async (u) => ({ ok: true, status: 200, url: u, clone() { return this; } }) } = {}) {
  const almacen = new Map(Object.entries(cachesIniciales).map(([n, urls]) => [n, new Map(urls.map((u) => [u, { ok: true, viejo: true, clone() { return this; } }]))]));
  const pedidos = [];
  const abrir = (n) => {
    if (!almacen.has(n)) almacen.set(n, new Map());
    const m = almacen.get(n);
    const clave = (r) => new URL(r.url || r, ORIGEN + '/sw.js').href;
    return {
      match: async (r) => m.get(clave(r)),
      put: async (r, res) => { m.set(clave(r), res); },
      add: async (r) => { const u = clave(r); pedidos.push(u); m.set(u, await red(u)); },
      keys: async () => [...m.keys()].map((url) => ({ url })),
      delete: async (r) => m.delete(clave(r)),
    };
  };
  const handlers = {};
  const ctx = {
    self: { location: { origin: ORIGEN, href: ORIGEN + '/sw.js' }, addEventListener: (t, fn) => { handlers[t] = fn; }, clients: { claim: async () => {} }, skipWaiting: () => {} },
    caches: {
      open: async (n) => abrir(n), keys: async () => [...almacen.keys()], delete: async (n) => almacen.delete(n),
      match: async (r) => { for (const n of almacen.keys()) { const h = await abrir(n).match(r); if (h) return h; } return undefined; },
    },
    fetch: async (r) => { const u = r.url || r; pedidos.push(u); return red(u); },
    Response: class { constructor(b, o) { this.status = o?.status; this.ok = false; } },
    URL, Promise, console, Request: class { constructor(u, o) { this.url = u; this.cache = o && o.cache; } },
  };
  vm.createContext(ctx);
  vm.runInContext(swSrc, ctx);
  return { handlers, almacen, pedidos, inm: vm.runInContext('INMUTABLE_CACHE', ctx), version: vm.runInContext('CACHE_VERSION', ctx) };
}
const esperar = (sw, tipo) => new Promise((ok) => sw.handlers[tipo]({ waitUntil: (p) => p.then(ok, ok) }));

test('hay trozos con hash en la precarga y la caché inmutable no lleva la versión de la app', () => {
  assert.ok(hashes.some((h) => h.startsWith('react-')), 'react-<hash>.js en APP_SHELL_URLS');
  const sw = cargarSw();
  assert.match(sw.inm, /^moncon-inmutable-v\d+$/);
  assert.notEqual(sw.inm, sw.version);
});

test('install: los trozos con hash ya guardados no se vuelven a descargar; el resto va a la caché de la versión', async () => {
  const react = `${ORIGEN}/js/tremor/${hashes.find((h) => h.startsWith('react-'))}`;
  const sw = cargarSw({ cachesIniciales: { 'moncon-inmutable-v1': [react] } });
  await esperar(sw, 'install');
  assert.ok(!sw.pedidos.includes(react), 'React ya estaba: no se pide a la red');
  const otros = hashes.filter((h) => !h.startsWith('react-')).map((h) => `${ORIGEN}/js/tremor/${h}`);
  for (const u of otros) assert.ok(sw.almacen.get(sw.inm).has(u), `${u} queda en la caché inmutable`);
  assert.ok([...sw.almacen.get(sw.version).keys()].some((u) => u.includes('/js/ui.js?v=')), 'los módulos con ?v= van a la caché de la versión');
  assert.ok(![...sw.almacen.get(sw.version).keys()].some((u) => /\/js\/tremor\/[\w-]+\.js$/.test(u)), 'ningún trozo con hash duplicado en la caché de la versión');
});

test('activate conserva la caché inmutable, borra la versión anterior y suelta trozos que ya no se usan', async () => {
  const viejo = `${ORIGEN}/js/tremor/react-VIEJO123.js`;
  const actual = `${ORIGEN}/js/tremor/${hashes[0]}`;
  const sw = cargarSw({ cachesIniciales: { 'moncon-inmutable-v1': [viejo, actual], 'moncon-suite-v2026-01-01r1': [] } });
  await esperar(sw, 'activate');
  assert.ok(sw.almacen.has(sw.inm));
  assert.ok(!sw.almacen.has('moncon-suite-v2026-01-01r1'));
  assert.ok(!sw.almacen.get(sw.inm).has(viejo), 'el trozo viejo se suelta');
  assert.ok(sw.almacen.get(sw.inm).has(actual), 'el trozo vigente se queda');
});

test('fetch de un trozo con hash: caché primero, sin red si ya está', async () => {
  const actual = `${ORIGEN}/js/tremor/${hashes[0]}`;
  const sw = cargarSw({ cachesIniciales: { 'moncon-inmutable-v1': [actual] } });
  let p; sw.handlers.fetch({ request: { url: actual, method: 'GET', mode: 'cors' }, respondWith: (x) => { p = x; } });
  const res = await p;
  assert.equal(res.viejo, true);
  assert.deepEqual(sw.pedidos, []);
});

test('install pide cada URL con cache: reload (salta la caché HTTP del navegador)', () => {
  const modos = [];
  const src = swSrc.slice(swSrc.indexOf("self.addEventListener('install'"), swSrc.indexOf("self.addEventListener('message'"));
  for (const m of src.matchAll(/\.add\(([^;]+)\);/g)) modos.push(m[1]);
  assert.ok(modos.length >= 2);
  for (const m of modos) assert.match(m, /new Request\(url, \{ cache: 'reload' \}\)/);
});

test("fetch de un módulo con ?v=: caché primero, sin red si ya está; si no está, red y se guarda", async () => {
  const conV = `${ORIGEN}/js/ui.js?v=2026-12-30v2`;
  const sw = cargarSw({ cachesIniciales: { 'moncon-suite-v2026-12-30r121': [conV] } });
  let p; sw.handlers.fetch({ request: { url: conV, method: 'GET', mode: 'cors' }, respondWith: (x) => { p = x; } });
  assert.equal((await p).viejo, true);
  assert.deepEqual(sw.pedidos, [], 'con ?v= no se revalida contra la red');
  const nueva = `${ORIGEN}/js/ui.js?v=2026-12-30v3`;
  sw.handlers.fetch({ request: { url: nueva, method: 'GET', mode: 'cors' }, respondWith: (x) => { p = x; } });
  const res = await p;
  assert.equal(res.ok, true);
  assert.deepEqual(sw.pedidos, [nueva], 'una ?v= nueva es una URL nueva: va a la red');
  await new Promise((ok) => setTimeout(ok, 0));
  assert.ok(sw.almacen.get(sw.version).has(nueva), 'y queda en la caché de la versión');
});

test('fetch de un módulo con ?v= sin red y sin copia: 503, no rompe', async () => {
  const sw = cargarSw({ red: async () => { throw new Error('sin red'); } });
  let p; sw.handlers.fetch({ request: { url: `${ORIGEN}/js/x.js?v=1`, method: 'GET', mode: 'cors' }, respondWith: (x) => { p = x; } });
  assert.equal((await p).status, 503);
});
