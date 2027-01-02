// @ts-check
// ============================================================================
// movimiento-core.js — Gráficos y animaciones que no gastan CPU/GPU cuando no se ven
// ----------------------------------------------------------------------------
// Lo instala js/ui.js una vez por página (instalarMovimiento). Solo presentación:
// no cambia qué datos se muestran, solo cuándo se pintan.
//  (a) prefers-reduced-motion: Chart.js sin animaciones (Chart.defaults.animation
//      = false y cada gráfico) y las animaciones CSS infinitas quedan quietas.
//  (b) Pestaña oculta o elemento fuera de la vista (IntersectionObserver +
//      visibilitychange): las animaciones CSS infinitas (esqueletos de carga,
//      spinners, pulsos) se pausan y vuelven a correr al verse. Un esqueleto
//      ([data-skel]) que sigue vacío tras PAUSA_ESQUELETO_MS deja de brillar (en el
//      portal, el clima sin red y la insignia de alarmas gastaban ~10 % de CPU en
//      reposo, también en Modo TV). bucleVisible() es un setInterval que solo corre
//      con la pestaña visible y se pone al día al volver (reloj del portal).
//  (c) devicePixelRatio con tope 2 en lienzos grandes de Chart.js (dprTope); los
//      chicos conservan la densidad nativa y nunca se sube la densidad pedida (PDF
//      con 1 sigue en 1). En pantallas de densidad 3 el lienzo baja de 9× a 4× píxeles.
// No difiere el primer dibujo de los gráficos: medido, dibujar cuesta 1-35 ms por
// gráfico (móvil, CPU 4×) frente a cientos de ms de armado; Control SAP y Mapa ya
// usan graficoVisible (vendor-loader) para no armar los que están bajo el pliegue.
// Sin librerías nuevas. Las funciones de decisión son puras (pruebas unitarias en
// tests/movimiento-core.test.mjs); las de instalación reciben el entorno.
// ============================================================================

/** Área CSS (px²) desde la que un lienzo es «grande» y se le aplica el tope de densidad. */
export const AREA_LIENZO_GRANDE = 60000;
/** Densidad máxima (devicePixelRatio) de un lienzo grande. */
export const TOPE_DPR = 2;
/** Tras este tiempo vacío, el brillo de un esqueleto de carga se detiene (ms). */
export const PAUSA_ESQUELETO_MS = 10000;
export const ID_PLUGIN = 'moncon-movimiento';

/**
 * Densidad para un lienzo: tope TOPE_DPR si es grande o aún no tiene tamaño; los
 * chicos (0 < área < AREA_LIENZO_GRANDE) quedan como estaban. Nunca sube el valor pedido.
 * @param {number} dpr densidad pedida (la del gráfico o la de la pantalla)
 * @param {number} [ancho] ancho CSS en px
 * @param {number} [alto] alto CSS en px
 */
export function dprTope(dpr, ancho = 0, alto = 0) {
  const d = Number(dpr) > 0 ? Number(dpr) : 1;
  const area = (Number(ancho) || 0) * (Number(alto) || 0);
  if (area > 0 && area < AREA_LIENZO_GRANDE) return d;
  return Math.min(TOPE_DPR, d);
}

/**
 * Posición de un rectángulo respecto de la vista (con margen).
 * @param {{top:number,bottom:number,left:number,right:number,width:number,height:number}|null|undefined} r
 * @param {number} altoVista
 * @param {number} anchoVista
 * @param {number} [margen]
 * @returns {'sin-tamano'|'dentro'|'fuera'}
 */
export function posicionEnVista(r, altoVista, anchoVista, margen = 0) {
  if (!r || (!r.width && !r.height)) return 'sin-tamano';
  const dentroV = r.bottom > -margen && r.top < altoVista + margen;
  const dentroH = r.right > -margen && r.left < anchoVista + margen;
  return dentroV && dentroH ? 'dentro' : 'fuera';
}

/**
 * ¿Corre esta animación CSS infinita? Solo con la pestaña visible, el elemento en vista,
 * sin movimiento reducido y sin haberse aquietado (esqueleto que no llegó).
 * @param {{reducido?:boolean, oculta?:boolean, enVista?:boolean, quieta?:boolean}} e
 */
export function debeAnimar(e) {
  return !e.reducido && !e.oculta && e.enVista !== false && !e.quieta;
}

/** @param {any} anim */
export function esInfinita(anim) {
  const t = anim && anim.effect && typeof anim.effect.getTiming === 'function' ? anim.effect.getTiming() : null;
  return !!t && t.iterations === Infinity;
}

/**
 * setInterval que solo corre con la pestaña visible. Al ocultarse se detiene; al
 * volver llama fn una vez (ponerse al día) y reanuda. Devuelve la función que lo detiene.
 * @param {() => void} fn
 * @param {number} ms
 * @param {{ponerseAlDia?: boolean, doc?: any, win?: any}} [op]
 */
export function bucleVisible(fn, ms, op = {}) {
  const doc = op.doc || globalThis.document;
  const win = op.win || globalThis;
  const ponerseAlDia = op.ponerseAlDia !== false;
  /** @type {any} */ let id = null;
  const correr = () => { try { fn(); } catch (e) { console.warn('bucleVisible:', e); } };
  const iniciar = () => { if (id === null) id = win.setInterval(correr, ms); };
  const parar = () => { if (id !== null) { win.clearInterval(id); id = null; } };
  const alCambiar = () => {
    if (doc.visibilityState === 'hidden') { parar(); return; }
    if (id === null) { if (ponerseAlDia) correr(); iniciar(); }
  };
  if (doc.visibilityState !== 'hidden') iniciar();
  doc.addEventListener('visibilitychange', alCambiar);
  const detener = () => { parar(); doc.removeEventListener('visibilitychange', alCambiar); };
  detener.activo = () => id !== null;
  return detener;
}

/**
 * Plugin global de Chart.js: tope de densidad en lienzos grandes y sin animaciones
 * con movimiento reducido. No cambia datos, escalas ni colores.
 * @param {{ win: any, reducido: () => boolean }} entorno
 */
export function crearPluginGraficos(entorno) {
  const { win } = entorno;
  return {
    id: ID_PLUGIN,
    /** @param {any} ch */
    beforeInit(ch) {
      const o = ch && ch.options;
      if (!o) return;
      if (entorno.reducido()) o.animation = false;
      const c = ch.canvas;
      const p = c && c.parentNode;
      const ancho = (p && p.clientWidth) || (c && c.clientWidth) || 0;
      const alto = (p && p.clientHeight) || (c && c.clientHeight) || 0;
      const pedido = o.devicePixelRatio || win.devicePixelRatio || 1;
      const tope = dprTope(pedido, ancho, alto);
      if (tope !== pedido) o.devicePixelRatio = tope;
    },
    /** @param {any} ch */
    beforeUpdate(ch) {
      if (entorno.reducido() && ch && ch.options && ch.options.animation !== false) ch.options.animation = false;
    }
  };
}

/**
 * Control de animaciones CSS infinitas (Web Animations API, sin tocar estilos):
 * se pausan fuera de vista, con la pestaña oculta o con movimiento reducido.
 * @param {{ win: any, reducido: () => boolean }} entorno
 */
export function crearControlAnimaciones(entorno) {
  const { win } = entorno;
  const doc = win.document;
  /** @type {Set<any>} */ const vigilados = new Set();
  /** @type {WeakMap<any, boolean>} */ const enVista = new WeakMap();
  /** @type {WeakSet<any>} */ const quietos = new WeakSet();
  /** @type {WeakMap<any, number>} */ const vuelta = new WeakMap();
  const IO = win.IntersectionObserver;
  const io = IO ? new IO((/** @type {any[]} */ entradas) => {
    for (const en of entradas) {
      const el = en.target;
      if (!el.isConnected) { vigilados.delete(el); io.unobserve(el); continue; }
      enVista.set(el, en.isIntersecting);
      sincronizar(el);
    }
  }) : null;

  /** @param {any} el */
  const infinitas = (el) => (typeof el.getAnimations === 'function' ? el.getAnimations() : []).filter(esInfinita);

  /** @param {any} el */
  function sincronizar(el) {
    const correr = debeAnimar({ reducido: entorno.reducido(), oculta: doc.visibilityState === 'hidden', enVista: enVista.get(el), quieta: quietos.has(el) });
    for (const a of infinitas(el)) {
      if (correr && a.playState === 'paused') a.play();
      else if (!correr && a.playState === 'running') a.pause();
    }
  }

  /** @param {any} ev */
  function alIniciar(ev) {
    const el = ev && ev.target;
    if (!el || typeof el.getAnimations !== 'function' || !infinitas(el).length) return;
    quietos.delete(el);
    if (!vigilados.has(el)) {
      vigilados.add(el);
      const r = el.getBoundingClientRect();
      enVista.set(el, posicionEnVista(r, win.innerHeight || 0, win.innerWidth || 0, 0) !== 'fuera');
      if (io) io.observe(el);
    }
    if (typeof el.matches === 'function' && el.matches('[data-skel]')) {
      // Cada vez que el esqueleto vuelve a vaciarse empieza otra vuelta; solo aquieta la última.
      const n = (vuelta.get(el) || 0) + 1;
      vuelta.set(el, n);
      win.setTimeout(() => {
        if (vuelta.get(el) === n && el.isConnected && !el.firstChild) { quietos.add(el); sincronizar(el); }
      }, PAUSA_ESQUELETO_MS);
    }
    sincronizar(el);
  }
  function sincronizarTodos() { for (const el of vigilados) { if (!el.isConnected) { vigilados.delete(el); if (io) io.unobserve(el); } else sincronizar(el); } }
  return { alIniciar, sincronizarTodos, vigilados };
}

/**
 * Instala todo una vez por página (idempotente). Engancha Chart.js cuando aparece
 * window.Chart (lo carga vendor-loader, biblioteca-simulador o un <script>), sin tocar
 * los cargadores; también escucha moncon-chart-listo.
 * @param {any} [win]
 */
export function instalarMovimiento(win = globalThis) {
  if (!win || !win.document) return null;
  if (win.__monconMovimiento) return win.__monconMovimiento;
  const doc = win.document;
  const mq = typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reducido = () => !!(mq && mq.matches);
  const entorno = { win, reducido };
  const plugin = crearPluginGraficos(entorno);
  const animaciones = crearControlAnimaciones(entorno);
  /** @type {Set<any>} */ const registrados = new Set();

  /** @param {any} Chart */
  function engancharChart(Chart) {
    if (!Chart || registrados.has(Chart) || typeof Chart.register !== 'function') return;
    registrados.add(Chart);
    try {
      Chart.register(plugin);
      if (reducido() && Chart.defaults) Chart.defaults.animation = false;
    } catch (e) { console.warn('movimiento: no se pudo registrar en Chart.js', e); }
  }
  if (win.Chart) engancharChart(win.Chart);
  else {
    let actual;
    try {
      Object.defineProperty(win, 'Chart', {
        configurable: true, enumerable: true,
        get: () => actual,
        set: (v) => { actual = v; engancharChart(v); }
      });
    } catch (_) { /* propiedad no configurable: se engancha con moncon-chart-listo */ }
  }
  win.addEventListener('moncon-chart-listo', () => engancharChart(win.Chart));

  doc.addEventListener('animationstart', animaciones.alIniciar, true);
  // Las que empezaron antes de cargar este módulo (los esqueletos se pintan al abrir).
  const previas = typeof doc.getAnimations === 'function' ? doc.getAnimations() : [];
  for (const el of new Set(previas.filter(esInfinita).map((/** @type {any} */ a) => a.effect && a.effect.target).filter(Boolean))) animaciones.alIniciar({ target: el });
  doc.addEventListener('visibilitychange', () => animaciones.sincronizarTodos());
  if (mq && typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', () => {
      animaciones.sincronizarTodos();
      if (reducido()) for (const Ch of registrados) if (Ch.defaults) Ch.defaults.animation = false;
    });
  }

  const api = {
    reducido,
    estado: () => ({ animacionesVigiladas: animaciones.vigilados.size, graficosEnganchados: registrados.size })
  };
  win.__monconMovimiento = api;
  return api;
}
