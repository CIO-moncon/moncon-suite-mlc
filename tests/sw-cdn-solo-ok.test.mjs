// ============================================================================
// sw-cdn-solo-ok.test.mjs — B3 auditoría 2026-12-26.
// El SW guardaba en 'moncon-cdn-v1' (que nunca se borraba) cualquier respuesta
// opaca, aunque fuera un error, y Terreno cargaba Leaflet sin integrity ni
// crossorigin: si unpkg fallaba una vez, el mapa quedaba roto para siempre.
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
import vm from 'node:vm';

const swSrc = fs.readFileSync('sw.js', 'utf8');

// Ejecuta sw.js con un entorno de Service Worker mínimo y devuelve sus manejadores.
function cargarSw({ respuestaRed, cachesIniciales = [] }) {
  const almacen = new Map(cachesIniciales.map((n) => [n, new Map()]));
  const borradas = [];
  const abrir = (n) => {
    if (!almacen.has(n)) almacen.set(n, new Map());
    const m = almacen.get(n);
    return {
      match: async (req) => m.get(req.url || req),
      put: async (req, res) => { m.set(req.url || req, res); },
      add: async () => {},
    };
  };
  const handlers = {};
  const ctx = {
    self: {
      location: { origin: 'https://moncon.test' },
      addEventListener: (t, fn) => { handlers[t] = fn; },
      clients: { claim: async () => {} },
      skipWaiting: () => {},
    },
    caches: {
      open: async (n) => abrir(n),
      keys: async () => [...almacen.keys()],
      delete: async (n) => { borradas.push(n); return almacen.delete(n); },
      match: async () => undefined,
    },
    fetch: async () => respuestaRed,
    Response: class { constructor(b, o) { this.status = o?.status; this.ok = false; } },
    URL,
    Promise,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(swSrc, ctx);
  return { handlers, almacen, borradas, cdnCache: vm.runInContext('CDN_CACHE', ctx), version: vm.runInContext('CACHE_VERSION', ctx) };
}

async function pedir(sw, url) {
  let p;
  sw.handlers.fetch({ request: { url, method: 'GET', mode: 'no-cors' }, respondWith: (x) => { p = x; } });
  const res = await p;
  await new Promise((r) => setTimeout(r, 0));
  return res;
}

const URL_LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const respuesta = (o) => ({ ...o, clone() { return this; } });

test('una respuesta opaca o con error de la CDN no se guarda en la caché CDN', async () => {
  for (const res of [respuesta({ ok: false, type: 'opaque', status: 0 }), respuesta({ ok: false, type: 'cors', status: 503 })]) {
    const sw = cargarSw({ respuestaRed: res });
    const r = await pedir(sw, URL_LEAFLET);
    assert.equal(r, res, 'la respuesta igual se entrega a la página');
    assert.equal(sw.almacen.get(sw.cdnCache)?.has(URL_LEAFLET) ?? false, false, `no debe guardar ${res.type}/${res.status}`);
  }
});

test('una respuesta correcta (res.ok) de la CDN sí se guarda', async () => {
  const res = respuesta({ ok: true, type: 'cors', status: 200 });
  const sw = cargarSw({ respuestaRed: res });
  await pedir(sw, URL_LEAFLET);
  assert.equal(sw.almacen.get(sw.cdnCache).get(URL_LEAFLET), res);
});

test('la caché CDN lleva versión y activate borra las versiones anteriores (moncon-cdn-v1)', async () => {
  const sw = cargarSw({ respuestaRed: null, cachesIniciales: ['moncon-cdn-v1', 'moncon-suite-viejo'] });
  assert.match(sw.cdnCache, /^moncon-cdn-v\d+$/);
  assert.notEqual(sw.cdnCache, 'moncon-cdn-v1', 'hay que subir la versión para descartar las respuestas opacas guardadas');
  let espera;
  sw.handlers.activate({ waitUntil: (p) => { espera = p; } });
  await espera;
  assert.ok(sw.borradas.includes('moncon-cdn-v1'));
  assert.ok(sw.borradas.includes('moncon-suite-viejo'));
  assert.ok(!sw.borradas.includes(sw.cdnCache) && !sw.borradas.includes(sw.version));
});

test('Leaflet se carga con integrity y crossorigin (loadVendor en Terreno, atributos en el mapa de planta)', () => {
  const vl = fs.readFileSync('js/vendor-loader.js', 'utf8');
  const bloque = vl.slice(vl.indexOf('leaflet: {'), vl.indexOf('}', vl.indexOf('leaflet: {')));
  assert.match(bloque, /url: 'https:\/\/unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.js'/);
  assert.match(bloque, /integrity: 'sha256-20nQCchB9co0qIjJZRGuk2\/Z9VM\+kNiyxNV1lvTlZBo='/);
  assert.match(bloque, /cssIntegrity: 'sha256-p4NxAoJBhIIN\+hmNHrzRCf9tD\/miZyoHS5obTRR9BMY='/);
  assert.match(vl, /export const ensureLeaflet = \(\) => loadVendor\('leaflet'\)/);
  assert.match(vl, /script\.crossOrigin = 'anonymous';/);
  assert.match(vl, /link\.crossOrigin = 'anonymous';[\s\S]*?link\.integrity = cfg\.cssIntegrity/);

  const terreno = fs.readFileSync('js/terreno.js', 'utf8');
  assert.match(terreno, /import \{ ensureLeaflet \} from '\.\/vendor-loader\.js\?v=/);
  assert.ok(!/unpkg\.com\/leaflet/.test(terreno), 'Terreno ya no arma el <script> de Leaflet a mano');

  const mapa = marcadoPagina('mapa-planta.html');
  for (const tag of mapa.match(/<(?:link|script)[^>]*leaflet@1\.9\.4[^>]*>/g)) {
    assert.match(tag, /integrity="sha256-/);
    assert.match(tag, /crossorigin="anonymous"/);
  }
});
