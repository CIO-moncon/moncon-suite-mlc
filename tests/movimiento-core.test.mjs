// movimiento-core: gráficos y animaciones que no gastan CPU/GPU cuando no se ven.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dprTope, posicionEnVista, debeAnimar, esInfinita, bucleVisible, crearPluginGraficos,
  crearControlAnimaciones, instalarMovimiento, TOPE_DPR, AREA_LIENZO_GRANDE, PAUSA_ESQUELETO_MS, ID_PLUGIN
} from '../js/movimiento-core.js';

// --- entorno falso mínimo ---------------------------------------------------
function docFalso() {
  const oyentes = {};
  return {
    visibilityState: 'visible',
    addEventListener(t, f) { (oyentes[t] ||= new Set()).add(f); },
    removeEventListener(t, f) { oyentes[t]?.delete(f); },
    emitir(t, ev = {}) { for (const f of Array.from(oyentes[t] || [])) f(ev); },
    oyentes: (t) => (oyentes[t] ? oyentes[t].size : 0)
  };
}
function relojFalso() {
  let id = 0; const vivos = new Map(); const tos = [];
  return {
    setInterval(fn, ms) { id++; vivos.set(id, { fn, ms }); return id; },
    clearInterval(i) { vivos.delete(i); },
    setTimeout(fn, ms) { tos.push({ fn, ms }); return tos.length; },
    tic() { for (const { fn } of Array.from(vivos.values())) fn(); },
    vencerTimeouts() { const l = tos.splice(0); l.forEach((t) => t.fn()); },
    vencerPrimero() { const t = tos.shift(); if (t) t.fn(); },
    activos: () => vivos.size
  };
}
function ioFalso() {
  const instancias = [];
  class IO { constructor(cb) { this.cb = cb; this.obs = new Set(); instancias.push(this); } observe(el) { this.obs.add(el); } unobserve(el) { this.obs.delete(el); } disconnect() { this.obs.clear(); } }
  IO.instancias = instancias;
  IO.emitir = (el, isIntersecting) => instancias.forEach((i) => { if (i.obs.has(el)) i.cb([{ target: el, isIntersecting }]); });
  return IO;
}
function animFalsa(infinita = true) {
  return { playState: 'running', effect: { getTiming: () => ({ iterations: infinita ? Infinity : 1 }) }, pause() { this.playState = 'paused'; }, play() { this.playState = 'running'; } };
}
function elFalso({ anims = [animFalsa()], rect = { top: 10, bottom: 50, left: 0, right: 100, width: 100, height: 40 }, skel = false, vacio = true } = {}) {
  return { isConnected: true, firstChild: vacio ? null : {}, getAnimations: () => anims, getBoundingClientRect: () => rect, matches: (sel) => skel && sel === '[data-skel]', anims };
}

// --- (c) densidad -------------------------------------------------------------
test('dprTope: tope 2 en lienzos grandes o sin tamaño; los chicos quedan igual; nunca sube', () => {
  assert.equal(TOPE_DPR, 2);
  assert.equal(dprTope(3, 800, 400), 2);
  assert.equal(dprTope(3.5, 0, 0), 2, 'sin tamaño aún (sección oculta) = grande');
  assert.equal(dprTope(3, 120, 40), 3, 'minitendencia conserva la densidad nativa');
  assert.equal(dprTope(2, 800, 400), 2, 'Modo TV / escritorio (Math.max(2, dpr)) no cambia');
  assert.equal(dprTope(1, 800, 400), 1, 'PDF con densidad 1 sigue en 1');
  assert.equal(dprTope(0), 1);
  assert.ok(300 * 200 >= AREA_LIENZO_GRANDE);
});

test('posicionEnVista distingue dentro, fuera y sin tamaño', () => {
  assert.equal(posicionEnVista({ top: 100, bottom: 200, left: 0, right: 100, width: 100, height: 100 }, 900, 1280), 'dentro');
  assert.equal(posicionEnVista({ top: 1500, bottom: 1600, left: 0, right: 100, width: 100, height: 100 }, 900, 1280), 'fuera');
  assert.equal(posicionEnVista({ top: 950, bottom: 1000, left: 0, right: 100, width: 100, height: 50 }, 900, 1280, 200), 'dentro', 'margen');
  assert.equal(posicionEnVista({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, 900, 1280), 'sin-tamano');
  assert.equal(posicionEnVista(null, 900, 1280), 'sin-tamano');
});

test('debeAnimar: solo visible, en vista, sin movimiento reducido y sin aquietar', () => {
  assert.equal(debeAnimar({}), true);
  assert.equal(debeAnimar({ reducido: true }), false);
  assert.equal(debeAnimar({ oculta: true }), false);
  assert.equal(debeAnimar({ enVista: false }), false);
  assert.equal(debeAnimar({ quieta: true }), false);
  assert.equal(esInfinita(animFalsa(true)), true);
  assert.equal(esInfinita(animFalsa(false)), false);
  assert.equal(esInfinita(null), false);
});

// --- (b) bucles ---------------------------------------------------------------
test('bucleVisible: se detiene con la pestaña oculta y se pone al día al volver', () => {
  const doc = docFalso(); const win = relojFalso(); let n = 0;
  const detener = bucleVisible(() => { n++; }, 30000, { doc, win });
  assert.equal(win.activos(), 1); assert.equal(detener.activo(), true);
  win.tic(); assert.equal(n, 1);
  doc.visibilityState = 'hidden'; doc.emitir('visibilitychange');
  assert.equal(win.activos(), 0, 'oculta: sin intervalo');
  win.tic(); assert.equal(n, 1, 'oculta: no corre');
  doc.visibilityState = 'visible'; doc.emitir('visibilitychange');
  assert.equal(n, 2, 'al volver se pone al día una vez, sin esperar el intervalo');
  assert.equal(win.activos(), 1);
  doc.emitir('visibilitychange'); assert.equal(n, 2, 'un visibilitychange repetido no duplica');
  detener(); assert.equal(win.activos(), 0); assert.equal(doc.oyentes('visibilitychange'), 0);
});

test('bucleVisible con ponerseAlDia:false no llama al volver; abierto oculto no arranca', () => {
  const doc = docFalso(); doc.visibilityState = 'hidden'; const win = relojFalso(); let n = 0;
  bucleVisible(() => { n++; }, 12000, { doc, win, ponerseAlDia: false });
  assert.equal(win.activos(), 0);
  doc.visibilityState = 'visible'; doc.emitir('visibilitychange');
  assert.equal(n, 0); assert.equal(win.activos(), 1);
});

// --- (a)(c) plugin de Chart.js ------------------------------------------------
test('plugin: movimiento reducido apaga la animación del gráfico (también en cada update)', () => {
  let reducido = true;
  const p = crearPluginGraficos({ win: { devicePixelRatio: 1 }, reducido: () => reducido });
  assert.equal(p.id, ID_PLUGIN);
  const ch = { options: { animation: { duration: 220 } }, canvas: null };
  p.beforeInit(ch); assert.equal(ch.options.animation, false);
  ch.options.animation = { duration: 220 }; p.beforeUpdate(ch); assert.equal(ch.options.animation, false);
  reducido = false; const ch2 = { options: { animation: { duration: 220 } }, canvas: null };
  p.beforeInit(ch2); p.beforeUpdate(ch2); assert.deepEqual(ch2.options.animation, { duration: 220 }, 'sin preferencia no se toca');
});

test('plugin: tope de densidad según el tamaño del contenedor', () => {
  const p = crearPluginGraficos({ win: { devicePixelRatio: 3 }, reducido: () => false });
  const grande = { options: { devicePixelRatio: 3 }, canvas: { parentNode: { clientWidth: 900, clientHeight: 360 } } };
  p.beforeInit(grande); assert.equal(grande.options.devicePixelRatio, 2);
  const chico = { options: { devicePixelRatio: 3 }, canvas: { parentNode: { clientWidth: 120, clientHeight: 36 } } };
  p.beforeInit(chico); assert.equal(chico.options.devicePixelRatio, 3);
  const pdf = { options: { devicePixelRatio: 1 }, canvas: { parentNode: null, clientWidth: 0, clientHeight: 0 } };
  p.beforeInit(pdf); assert.equal(pdf.options.devicePixelRatio, 1);
  const sinOpcion = { options: {}, canvas: { parentNode: { clientWidth: 900, clientHeight: 400 } } };
  p.beforeInit(sinOpcion); assert.equal(sinOpcion.options.devicePixelRatio, 2, 'sin opción usa la de la pantalla con tope');
});

// --- (a)(b) animaciones CSS infinitas ----------------------------------------
function entornoAnim({ reducido = false } = {}) {
  const doc = docFalso(); const reloj = relojFalso(); const IO = ioFalso();
  const win = { document: doc, innerHeight: 900, innerWidth: 1280, IntersectionObserver: IO, setTimeout: reloj.setTimeout };
  const c = crearControlAnimaciones({ win, reducido: () => reducido });
  return { doc, reloj, IO, win, c };
}

test('animaciones: se pausan con la pestaña oculta y vuelven al verse', () => {
  const { doc, c } = entornoAnim(); const el = elFalso();
  c.alIniciar({ target: el });
  assert.equal(el.anims[0].playState, 'running');
  doc.visibilityState = 'hidden'; c.sincronizarTodos();
  assert.equal(el.anims[0].playState, 'paused');
  doc.visibilityState = 'visible'; c.sincronizarTodos();
  assert.equal(el.anims[0].playState, 'running');
});

test('animaciones: fuera de la vista se pausan (IntersectionObserver) y al entrar corren', () => {
  const { IO, c } = entornoAnim(); const el = elFalso({ rect: { top: 2000, bottom: 2040, left: 0, right: 100, width: 100, height: 40 } });
  c.alIniciar({ target: el });
  assert.equal(el.anims[0].playState, 'paused', 'ya fuera al empezar');
  IO.emitir(el, true); assert.equal(el.anims[0].playState, 'running');
  IO.emitir(el, false); assert.equal(el.anims[0].playState, 'paused');
  el.isConnected = false; IO.emitir(el, false); assert.equal(c.vigilados.size, 0, 'elemento quitado deja de vigilarse');
});

test('animaciones: movimiento reducido las deja quietas; las finitas no se tocan', () => {
  const { c } = entornoAnim({ reducido: true }); const fin = animFalsa(false); const el = elFalso({ anims: [animFalsa(), fin] });
  c.alIniciar({ target: el });
  assert.equal(el.anims[0].playState, 'paused'); assert.equal(fin.playState, 'running');
  const soloFinita = elFalso({ anims: [animFalsa(false)] }); c.alIniciar({ target: soloFinita });
  assert.equal(c.vigilados.has(soloFinita), false);
});

test(`esqueleto vacío deja de brillar tras ${PAUSA_ESQUELETO_MS} ms; si llegó el dato, no`, () => {
  const { reloj, c } = entornoAnim();
  const vacio = elFalso({ skel: true }); c.alIniciar({ target: vacio });
  const lleno = elFalso({ skel: true }); c.alIniciar({ target: lleno }); lleno.firstChild = {};
  const normal = elFalso(); c.alIniciar({ target: normal });
  reloj.vencerTimeouts();
  assert.equal(vacio.anims[0].playState, 'paused');
  assert.equal(lleno.anims[0].playState, 'running');
  assert.equal(normal.anims[0].playState, 'running', 'un spinner no se aquieta por tiempo');
  // Se vuelve a vaciar (recarga): empieza otra vuelta y brilla de nuevo.
  vacio.anims[0] = animFalsa(); c.alIniciar({ target: vacio });
  assert.equal(vacio.anims[0].playState, 'running');
});

test('esqueleto: el temporizador de una vuelta anterior no lo aquieta antes de tiempo', () => {
  const { reloj, c } = entornoAnim(); const el = elFalso({ skel: true });
  c.alIniciar({ target: el }); // vuelta 1
  c.alIniciar({ target: el }); // se llenó y se vació otra vez: vuelta 2
  reloj.vencerPrimero(); assert.equal(el.anims[0].playState, 'running', 'vence la vuelta 1: no aquieta');
  reloj.vencerPrimero(); assert.equal(el.anims[0].playState, 'paused', 'vence la vuelta 2: aquieta');
});

// --- instalación ---------------------------------------------------------------
test('instalarMovimiento: idempotente, engancha Chart al aparecer y con reducido apaga defaults', () => {
  const doc = docFalso(); doc.getAnimations = () => [];
  const registrados = [];
  const win = { document: doc, innerHeight: 900, innerWidth: 1280, devicePixelRatio: 3, IntersectionObserver: ioFalso(), setTimeout() {},
    matchMedia: () => ({ matches: true, addEventListener() {} }), addEventListener() {} };
  const api = instalarMovimiento(win);
  assert.equal(instalarMovimiento(win), api);
  assert.equal(api.reducido(), true);
  const Chart = { defaults: { animation: {} }, register: (p) => registrados.push(p.id) };
  win.Chart = Chart;
  assert.equal(win.Chart, Chart);
  assert.deepEqual(registrados, [ID_PLUGIN]);
  assert.equal(Chart.defaults.animation, false);
  win.Chart = Chart; assert.equal(registrados.length, 1, 'no registra dos veces');
  assert.equal(api.estado().graficosEnganchados, 1);
});

test('instalarMovimiento: registra animaciones infinitas que empezaron antes de cargar', () => {
  const doc = docFalso(); const el = elFalso({ skel: true });
  doc.getAnimations = () => [{ ...animFalsa(), effect: { getTiming: () => ({ iterations: Infinity }), target: el } }];
  const win = { document: doc, innerHeight: 900, innerWidth: 1280, IntersectionObserver: ioFalso(), setTimeout() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {} };
  const api = instalarMovimiento(win);
  assert.equal(api.estado().animacionesVigiladas, 1);
  assert.equal(doc.oyentes('animationstart'), 1);
  assert.equal(doc.oyentes('visibilitychange'), 1);
});
