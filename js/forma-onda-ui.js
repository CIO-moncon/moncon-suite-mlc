// ============================================================================
// js/forma-onda-ui.js — Panel "Forma de onda" en Diagnóstico numérico (Espectros IA)
// ----------------------------------------------------------------------------
// Carga UFF/UNV 58 (ASCII o binario), CSV/TXT de alta frecuencia o WAV, o
// genera una señal sintética; la analiza en un Web Worker (métricas, espectro,
// kurtograma, envolvente y STFT) y diagnostica rodamiento, eje y engrane con
// la misma lógica OS-CFAR del panel de espectro. Las señales se guardan SOLO
// en este equipo (IndexedDB). Expone la herramienta formaOndaCargada a PanchItA.
// ============================================================================
import { escapeHtml as esc, getChartTheme } from './utils.js?v=2026-12-22f';
import { frecuenciasRodamiento } from './fichas-equipo-core.js?v=2026-12-28c';
import { ETIQUETA_ESTADO } from './diagnostico-espectral.js?v=2026-12-26d';
import { leerArchivoFormaOnda } from './forma-onda-lectores.js?v=2026-12-26a';
import { analizarFormaOnda, generarSenalSintetica, TIPOS_SINTETICOS, reducirMinMax } from './workers/forma-onda-core.js?v=2026-12-28c';
import { guardarSenal, listarSenales, leerSenal, borrarSenal } from './forma-onda-almacen.js?v=2026-12-26a';
import { diagnosticoFormaOnda, crearHerramientaFormaOnda } from './forma-onda-diagnostico.js?v=2026-12-28c';
import { dprTope } from './movimiento-core.js?v=2027-01-02v1';

const RUTA_WORKER = './js/workers/forma-onda.worker.js?v=2026-12-30v1';
const $ = (id) => document.getElementById(id);
const estado = { canales: [], senal: null, resultado: null, opciones: null, diag: null, worker: null, pedido: 0, pintado: 0 };
let baseRod = null;

async function cargarBase() {
  if (!baseRod) baseRod = (await import('./biblioteca-rodamientos-datos.js?v=2026-12-20a')).RODAMIENTOS || [];
  return baseRod;
}
async function factoresRodamiento(codigo) {
  if (!codigo) return null;
  const fr = frecuenciasRodamiento(codigo, 60, await cargarBase());
  return fr && fr.encontrado ? { codigo: fr.codigo, factores: fr.factores } : null;
}

const fmt = (v, d = 3) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('es-CL', { maximumFractionDigits: d }));
const info = (txt) => { const el = $('foInfo'); if (el) el.textContent = txt; };

// ---------------------------------------------------------------- análisis
function analizarEnWorker(datos, fs, opciones) {
  if (typeof Worker === 'undefined') return Promise.reject(new Error('sin Worker'));
  if (!estado.worker) estado.worker = new Worker(RUTA_WORKER, { type: 'module' });
  const id = ++estado.pedido;
  return new Promise((res, rej) => {
    const w = estado.worker;
    const alTerminar = (ev) => {
      if (!ev.data || ev.data.id !== id) return;
      w.removeEventListener('message', alTerminar);
      w.removeEventListener('error', alFallar);
      if (ev.data.ok) res({ ...ev.data.resultado, msTotal: ev.data.msTotal, enWorker: true });
      else rej(new Error(ev.data.error));
    };
    const alFallar = (e) => {
      w.removeEventListener('message', alTerminar);
      w.removeEventListener('error', alFallar);
      estado.worker = null;
      rej(new Error((e && e.message) || 'El Worker falló.'));
    };
    w.addEventListener('message', alTerminar);
    w.addEventListener('error', alFallar);
    const copia = Float64Array.from(datos);
    w.postMessage({ id, datos: copia, fs, opciones }, [copia.buffer]);
  });
}

async function analizar() {
  const s = estado.senal;
  if (!s) { info('Primero carga un archivo o genera una señal de prueba.'); return; }
  const btn = $('foAnalizarBtn');
  btn.disabled = true;
  info('Analizando…');
  const manual = $('foBandaModo').value === 'manual';
  const f1 = Number($('foF1Input').value);
  const f2 = Number($('foF2Input').value);
  if (manual && !(f2 > f1 && f1 >= 0)) { info('Para la banda manual, f2 debe ser mayor que f1 (Hz).'); btn.disabled = false; return; }
  const opciones = { banda: manual ? { f1, f2 } : null, nfft: Number($('foLineasSelect').value) || 16384 };
  try {
    let r;
    try { r = await analizarEnWorker(s.datos, s.fs, opciones); }
    catch (e) {
      console.warn('[forma-onda] Worker no disponible, se calcula en la pantalla:', e && e.message);
      const t0 = performance.now();
      r = { ...analizarFormaOnda(s.datos, s.fs, opciones), enWorker: false };
      r.msTotal = performance.now() - t0;
    }
    estado.resultado = r;
    await diagnosticar();
    $('foResultado').classList.remove('hidden');
    info(`${s.nombre} · ${fmt(s.fs, 1)} Hz · ${fmt(r.duracion, 2)} s · ${r.n.toLocaleString('es-CL')} muestras`);
  } catch (e) {
    info(e.message || String(e));
  } finally { btn.disabled = false; }
}

async function opcionesDiagnostico() {
  const rpm = Number($('rpmInput')?.value) || null;
  const codigo = String($('dxRodInput')?.value || '').trim();
  const rodamiento = await factoresRodamiento(codigo);
  return {
    rpm,
    rodamiento,
    codigoPedido: codigo,
    dientes: Number($('foDientesInput').value) || null,
    unidad: estado.senal ? estado.senal.unidad : '',
    direccion: [$('direccionSelect')?.value, estado.senal && estado.senal.direccion].filter(Boolean).join(' ')
  };
}

async function diagnosticar() {
  const r = estado.resultado;
  if (!r) return;
  const o = await opcionesDiagnostico();
  estado.opciones = o;
  estado.diag = diagnosticoFormaOnda(r, o);
  pintarTodo();
}

// ---------------------------------------------------------------- dibujo
// tam: tamaño CSS leído antes (dibujo progresivo); sin él se lee del lienzo.
// Resolución = la de la pantalla: en 2x/3x igual que antes; en 1x ya no se
// rasteriza al doble para después achicar. Tope 2 en lienzos grandes (dprTope,
// js/movimiento-core.js): en 3x el lienzo baja de 9× a 4× píxeles.
function lienzo(canvas, tam) {
  const w = (tam ? tam.w : canvas.clientWidth) || 600;
  const h = (tam ? tam.h : canvas.clientHeight) || 180;
  const dpr = dprTope(Math.max(1, window.devicePixelRatio || 1), w, h);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

const MARGEN = { izq: 48, der: 10, arr: 10, aba: 26 };

function ejes(ctx, w, h, { xMin, xMax, yMin, yMax, xEtiqueta, yEtiqueta }, ct) {
  const fuente = Math.round(10 * ct.scale);
  ctx.font = `${fuente}px system-ui, sans-serif`;
  ctx.strokeStyle = ct.grid;
  ctx.fillStyle = ct.text;
  ctx.lineWidth = 1;
  const X = (v) => MARGEN.izq + ((v - xMin) / (xMax - xMin || 1)) * (w - MARGEN.izq - MARGEN.der);
  const Y = (v) => h - MARGEN.aba - ((v - yMin) / (yMax - yMin || 1)) * (h - MARGEN.arr - MARGEN.aba);
  for (let i = 0; i <= 4; i++) {
    const yv = yMin + ((yMax - yMin) * i) / 4;
    const y = Y(yv);
    ctx.beginPath(); ctx.moveTo(MARGEN.izq, y); ctx.lineTo(w - MARGEN.der, y); ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(fmt(yv, Math.abs(yMax) < 1 ? 3 : 1), MARGEN.izq - 4, y + 3);
  }
  for (let i = 0; i <= 5; i++) {
    const xv = xMin + ((xMax - xMin) * i) / 5;
    ctx.textAlign = i === 0 ? 'left' : (i === 5 ? 'right' : 'center');
    ctx.fillText(fmt(xv, xMax < 10 ? 2 : 0), X(xv), h - MARGEN.aba + fuente + 3);
  }
  ctx.textAlign = 'right';
  ctx.fillText(xEtiqueta || '', w - MARGEN.der, h - 2);
  ctx.textAlign = 'left';
  ctx.fillText(yEtiqueta || '', MARGEN.izq + 2, MARGEN.arr + fuente);
  return { X, Y };
}

function dibujarOnda(canvas, s) {
  const { ctx, w, h } = lienzo(canvas);
  const ct = getChartTheme();
  const red = reducirMinMax(s.datos, Math.max(200, Math.floor(w - MARGEN.izq - MARGEN.der)));
  const yMax = Math.max(...red.max.map(Math.abs), ...red.min.map(Math.abs)) || 1;
  const dur = s.datos.length / s.fs;
  const { X, Y } = ejes(ctx, w, h, { xMin: 0, xMax: dur, yMin: -yMax, yMax, xEtiqueta: 's', yEtiqueta: s.unidad || '' }, ct);
  ctx.strokeStyle = ct.series[0];
  ctx.lineWidth = 1;
  ctx.beginPath();
  red.min.forEach((lo, i) => {
    const x = X((i * red.paso) / s.fs);
    ctx.moveTo(x, Y(lo)); ctx.lineTo(x, Y(red.max[i]));
  });
  ctx.stroke();
}

function dibujarEspectro(canvas, esp, { fmax, marcadores = [], unidad = '' }, tam) {
  const { ctx, w, h } = lienzo(canvas, tam);
  const ct = getChartTheme();
  const tope = Math.min(fmax || Infinity, esp.freqs[esp.freqs.length - 1]);
  let kFin = esp.freqs.length - 1;
  while (kFin > 1 && esp.freqs[kFin] > tope) kFin--;
  let yMax = 0;
  for (let k = 1; k <= kFin; k++) if (esp.mags[k] > yMax) yMax = esp.mags[k];
  yMax = yMax * 1.1 || 1;
  const { X, Y } = ejes(ctx, w, h, { xMin: 0, xMax: tope, yMin: 0, yMax, xEtiqueta: 'Hz', yEtiqueta: unidad }, ct);
  // Marcadores primero (debajo del trazo)
  const fuente = Math.round(9 * ct.scale);
  ctx.font = `${fuente}px system-ui, sans-serif`;
  marcadores.filter((m) => m.hz > 0 && m.hz <= tope).forEach((m, i) => {
    const x = X(m.hz);
    ctx.strokeStyle = m.color || ct.warn;
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(x, MARGEN.arr); ctx.lineTo(x, h - MARGEN.aba); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = m.color || ct.warn;
    ctx.textAlign = 'left';
    ctx.fillText(m.etiqueta, x + 2, MARGEN.arr + fuente * (1 + (i % 3)));
  });
  ctx.strokeStyle = ct.series[0];
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  // Una columna por pixel con el máximo, así no se pierden líneas angostas.
  const ancho = w - MARGEN.izq - MARGEN.der;
  const porPx = Math.max(1, Math.floor(kFin / ancho));
  for (let k = 0; k <= kFin; k += porPx) {
    let m = 0;
    for (let j = k; j < Math.min(kFin + 1, k + porPx); j++) if (esp.mags[j] > m) m = esp.mags[j];
    const x = X(esp.freqs[k]);
    if (k === 0) ctx.moveTo(x, Y(m)); else ctx.lineTo(x, Y(m));
  }
  ctx.stroke();
}

function colorMapa(t) {
  // Escala perceptual (azul oscuro → verde → amarillo), legible en claro y oscuro.
  const p = [[13, 8, 135], [84, 2, 163], [139, 10, 165], [185, 50, 137], [219, 92, 104], [244, 136, 73], [254, 188, 43], [240, 249, 33]];
  const x = Math.max(0, Math.min(1, t)) * (p.length - 1);
  const i = Math.min(p.length - 2, Math.floor(x));
  const f = x - i;
  return p[i].map((c, j) => Math.round(c + f * (p[i + 1][j] - c)));
}

function dibujarEspectrograma(canvas, st, fmax, tam) {
  const { ctx, w, h } = lienzo(canvas, tam);
  const ct = getChartTheme();
  const filasUso = st.frecs.findIndex((f) => f > (fmax || Infinity));
  const nf = filasUso > 0 ? filasUso : st.filas;
  const tMax = st.tiempos[st.tiempos.length - 1] || 1;
  const { X, Y } = ejes(ctx, w, h, { xMin: 0, xMax: tMax, yMin: 0, yMax: st.frecs[nf - 1] || 1, xEtiqueta: 's', yEtiqueta: 'Hz' }, ct);
  const piso = st.maxDb - 60;
  const img = document.createElement('canvas');
  img.width = st.cuadros; img.height = nf;
  const ic = img.getContext('2d');
  const d = ic.createImageData(st.cuadros, nf);
  for (let c = 0; c < st.cuadros; c++) {
    for (let f = 0; f < nf; f++) {
      const v = (st.db[c * st.filas + f] - piso) / (st.maxDb - piso);
      const [r, g, b] = colorMapa(v);
      const o = ((nf - 1 - f) * st.cuadros + c) * 4;
      d.data[o] = r; d.data[o + 1] = g; d.data[o + 2] = b; d.data[o + 3] = 255;
    }
  }
  ic.putImageData(d, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, X(0), Y(st.frecs[nf - 1]), X(tMax) - X(0), Y(0) - Y(st.frecs[nf - 1]));
}

function dibujarKurtograma(canvas, k, elegida, tam) {
  const { ctx, w, h } = lienzo(canvas, tam);
  const ct = getChartTheme();
  if (!k || !k.niveles.length) return;
  const nyq = k.niveles[0].bandas[0].f2;
  const { X } = ejes(ctx, w, h, { xMin: 0, xMax: nyq, yMin: 0, yMax: 0, xEtiqueta: 'Hz', yEtiqueta: '' }, ct);
  ctx.clearRect(0, 0, MARGEN.izq - 1, h - MARGEN.aba);
  const maxK = Math.max(KURT_MIN_ESCALA, ...k.niveles.flatMap((n) => n.bandas.map((b) => b.kurtosis || 0)));
  const altoFila = (h - MARGEN.arr - MARGEN.aba) / k.niveles.length;
  const fuente = Math.round(9 * ct.scale);
  ctx.font = `${fuente}px system-ui, sans-serif`;
  k.niveles.forEach((n, i) => {
    const y = MARGEN.arr + i * altoFila;
    n.bandas.forEach((b) => {
      const [r, g, bl] = colorMapa((b.kurtosis || 0) / maxK);
      ctx.fillStyle = `rgb(${r},${g},${bl})`;
      ctx.fillRect(X(b.f1), y, Math.max(1, X(b.f2) - X(b.f1)), altoFila);
    });
    ctx.fillStyle = ct.text;
    ctx.textAlign = 'right';
    ctx.fillText(`N${fmt(n.nivel, 1)}`, MARGEN.izq - 4, y + altoFila / 2 + 3);
  });
  if (elegida) {
    ctx.strokeStyle = ct.text;
    ctx.lineWidth = 2;
    const fila = elegida.nivel !== undefined ? k.niveles.findIndex((n) => n.nivel === elegida.nivel) : -1;
    const y = fila >= 0 ? MARGEN.arr + fila * altoFila : MARGEN.arr;
    ctx.strokeRect(X(elegida.f1), y, Math.max(2, X(elegida.f2) - X(elegida.f1)), fila >= 0 ? altoFila : h - MARGEN.arr - MARGEN.aba);
  }
}
const KURT_MIN_ESCALA = 2;

// ---------------------------------------------------------------- tablas
function chip(estadoTxt, nivel) {
  const cls = nivel === 'alto' ? 'mp-chip--crit' : nivel === 'ok' ? 'mp-chip--ok' : nivel === 'neutro' ? '' : 'mp-chip--warn';
  return `<span class="mp-chip ${cls} text-[10px]">${esc(estadoTxt)}</span>`;
}

// Corre fn después de que se pinte el cuadro actual (rAF + tarea), sin bloquear.
const trasElCuadro = (fn) => requestAnimationFrame(() => setTimeout(fn, 0));

// Dibujo progresivo: métricas, forma de onda, espectro y textos en el acto;
// envolvente, espectrograma y kurtograma después de pintar ese cuadro.
// Los tamaños de los lienzos se leen todos al principio, como antes, así el
// resultado final es el mismo pixel a pixel. Un repintado nuevo anula lo pendiente.
function pintarTodo() {
  const s = estado.senal;
  const r = estado.resultado;
  const d = estado.diag;
  if (!s || !r || !d) return;
  const turno = ++estado.pintado;
  const m = r.metricas;
  $('foMetricas').innerHTML = [
    ['RMS', fmt(m.rms, 4), s.unidad],
    ['Pico', fmt(m.pico, 4), s.unidad],
    ['Pico a pico', fmt(m.picoPico, 4), s.unidad],
    ['Factor de cresta', fmt(m.factorCresta, 2), m.factorCresta > 5 ? 'impactos' : ''],
    ['Curtosis', fmt(m.curtosis, 2), m.curtosis > 4 ? 'impulsiva' : '3 = gaussiana']
  ].map(([t, v, u]) => `<div class="glass-card rounded-lg p-2"><dt class="text-[10px] font-bold uppercase tracking-wider text-slate-500">${esc(t)}</dt><dd class="text-sm font-extrabold text-slate-900 mono">${esc(v)} <span class="text-[10px] font-semibold text-slate-600">${esc(u || '')}</span></dd></div>`).join('');

  const fmaxZoom = Number($('foZoomInput').value) || null;
  const marcEsp = [];
  if (d.ejeHz) [1, 2, 3].forEach((o) => marcEsp.push({ hz: o * d.ejeHz, etiqueta: `${o}X` }));
  if (d.engrane && d.engrane.gmfHz) {
    marcEsp.push({ hz: d.engrane.gmfHz, etiqueta: 'GMF' });
    [-1, 1].forEach((sg) => marcEsp.push({ hz: d.engrane.gmfHz + sg * d.ejeHz, etiqueta: sg < 0 ? '−1X' : '+1X' }));
  }
  const fmaxEsp = fmaxZoom || (d.engrane && d.engrane.gmfHz ? Math.min(s.fs / 2, d.engrane.gmfHz * 2.5) : (d.ejeHz ? Math.min(s.fs / 2, d.ejeHz * 12) : null));
  const cvEnv = $('foEnvCanvas'); const cvStft = $('foStftCanvas'); const cvKurt = $('foKurtCanvas');
  const tamDe = (cv) => ({ w: cv.clientWidth, h: cv.clientHeight });
  const tamEnv = tamDe(cvEnv); const tamStft = tamDe(cvStft); const tamKurt = tamDe(cvKurt);
  dibujarOnda($('foOndaCanvas'), s);
  dibujarEspectro($('foEspectroCanvas'), r.espectro, { fmax: fmaxEsp, marcadores: marcEsp, unidad: `${s.unidad || ''} pico` });
  const marcEnv = [];
  const fr = d.rodamiento && d.rodamiento.frecuencias;
  if (fr) [['bpfo', 'BPFO'], ['bpfi', 'BPFI'], ['bsf', 'BSF'], ['ftf', 'FTF']].forEach(([k2, t]) => {
    if (!fr[k2]) return;
    marcEnv.push({ hz: fr[k2], etiqueta: t });
    if (k2 === 'bpfo' || k2 === 'bpfi') marcEnv.push({ hz: 2 * fr[k2], etiqueta: `2×${t}` });
  });
  if (d.ejeHz) marcEnv.push({ hz: d.ejeHz, etiqueta: '1X' });
  const fmaxEnv = fmaxZoom || Math.min(r.envolvente.banda.ancho, fr ? Math.max(fr.bpfi || 0, fr.bpfo || 0) * 3.5 : (d.ejeHz ? d.ejeHz * 15 : 500));
  trasElCuadro(() => {
    if (turno !== estado.pintado) return;
    dibujarEspectro(cvEnv, r.envolvente, { fmax: fmaxEnv, marcadores: marcEnv, unidad: `${s.unidad || ''} env.` }, tamEnv);
    if (r.espectrograma) dibujarEspectrograma(cvStft, r.espectrograma, fmaxZoom || s.fs / 2, tamStft);
    dibujarKurtograma(cvKurt, r.kurtograma, r.envolvente.origenBanda === 'kurtograma' ? r.kurtograma.mejor : r.envolvente.banda, tamKurt);
  });

  const b = r.envolvente.banda;
  const origen = { kurtograma: 'elegida por el kurtograma', manual: 'manual', defecto: 'por defecto (sin banda impulsiva clara)' }[r.envolvente.origenBanda] || '';
  $('foBandaInfo').textContent = `Banda de la envolvente: ${fmt(b.f1, 0)}–${fmt(b.f2, 0)} Hz, ${origen}${r.kurtograma && r.kurtograma.mejor ? ` · curtosis espectral máx. ${fmt(r.kurtograma.mejor.kurtosis, 2)} en ${fmt(r.kurtograma.mejor.fc, 0)} Hz` : ''}.`;

  const partes = [];
  if (d.giro) partes.push(`<p class="text-xs"><strong>Velocidad:</strong> ${esc(d.giro.texto)}</p>`);
  else partes.push('<p class="text-xs text-slate-600">Sin RPM en el formulario: no se marcan 1X, rodamiento ni engrane.</p>');
  if (d.rodamiento) {
    const rd = d.rodamiento;
    partes.push(`<p class="text-xs font-semibold text-slate-800">${esc(rd.texto)}</p>
      <div class="table-wrap overflow-x-auto"><table class="w-full text-left text-xs border-collapse">
      <caption class="text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 pb-1">Rodamiento ${esc(rd.codigo)} en la envolvente a ${fmt(d.rpmUso, 0)} RPM</caption>
      <thead><tr><th class="px-2 py-1.5">Falla</th><th class="px-2 py-1.5">Esperada</th><th class="px-2 py-1.5">Pico</th><th class="px-2 py-1.5">Nivel / umbral</th><th class="px-2 py-1.5">Estado</th></tr></thead>
      <tbody>${rd.chequeos.map((c) => `<tr class="border-t border-slate-200"><td class="px-2 py-1.5 font-semibold">${esc(c.falla)}</td>
        <td class="px-2 py-1.5 mono">${fmt(c.esperadoHz, 2)} Hz</td><td class="px-2 py-1.5 mono">${c.picoHz != null ? `${fmt(c.picoHz, 2)} Hz` : '—'}</td>
        <td class="px-2 py-1.5 mono">${c.nivelDb != null ? `${fmt(c.nivelDb, 1)} / ${fmt(c.umbralDb, 1)} dB` : '—'}</td>
        <td class="px-2 py-1.5">${chip(ETIQUETA_ESTADO[c.estado] || c.estado, c.estado === 'respaldada' ? 'alto' : c.estado === 'ausente' ? 'ok' : c.estado === 'no_testeable' ? 'neutro' : 'medio')}</td></tr>`).join('')}</tbody></table></div>`);
  } else if (estado.opciones && estado.opciones.codigoPedido) {
    partes.push(`<p class="text-xs text-amber-700">El rodamiento ${esc(estado.opciones.codigoPedido)} no está en la base NTN: no se marcan BPFO/BPFI/BSF/FTF.</p>`);
  } else partes.push('<p class="text-xs text-slate-600">Sin código de rodamiento (campo Rodamiento del panel de espectro): no se evalúan BPFO/BPFI/BSF/FTF.</p>');
  if (d.engrane) {
    const g = d.engrane;
    partes.push(`<p class="text-xs"><strong>Engrane:</strong> ${esc(g.texto)} ${g.estado === 'modulado' ? chip('Modulado', 'medio') : g.estado === 'normal' ? chip('Sin modulación', 'ok') : ''}</p>`);
  }
  partes.push(`<p class="text-xs"><strong>Patrones de eje:</strong> ${d.ejes.length ? d.ejes.map((p) => `${esc(p.patron)} (${esc(p.detalle)})`).join(' · ') : (d.ejeHz ? 'sin desbalance, desalineación ni soltura.' : '—')}${d.ejeHz && !d.espectroVelocidad ? ' <span class="text-slate-600">(unidad sin conversión a velocidad: comparación relativa)</span>' : ''}</p>`);
  if (s.verdad) partes.push(`<p class="text-[11px] text-slate-600">Señal sintética de prueba: ${esc(Object.entries(s.verdad).filter(([k2]) => k2 !== 'tipo').map(([k2, v]) => `${k2} ${typeof v === 'number' ? fmt(v, 2) : v}`).join(' · '))}.</p>`);
  $('foDiagnostico').innerHTML = partes.join('');
  const msT = r.ms || {};
  $('foRendimiento').textContent = `Cálculo ${r.enWorker ? 'en Web Worker' : 'en la pantalla'}: ${fmt(r.msTotal, 0)} ms (espectro ${fmt(msT.espectro, 0)} · kurtograma ${fmt(msT.kurtograma, 0)} · envolvente ${fmt(msT.envolvente, 0)} · STFT ${fmt(msT.stft, 0)} ms). JavaScript puro, sin WASM.`;
}

// ---------------------------------------------------------------- carga
function elegirCanal(i) {
  const c = estado.canales[i];
  if (!c) return;
  const escala = Number($('foEscalaInput').value) || 1;
  const datos = escala === 1 ? c.datos : Float64Array.from(c.datos, (v) => v * escala);
  estado.senal = { ...c, datos, mh: String($('mhInput')?.value || '').trim().toUpperCase() };
  estado.resultado = null;
  estado.pintado++; // anula el dibujo progresivo pendiente de la señal anterior
  $('foResultado').classList.add('hidden');
  info(`${c.nombre} · ${c.formato || ''} · ${fmt(c.fs, 1)} Hz · ${fmt(c.datos.length / c.fs, 2)} s · ${c.datos.length.toLocaleString('es-CL')} muestras${c.unidad ? ` · ${c.unidad}` : ''}. Pulsa Analizar.`);
  $('foGuardarBtn').disabled = false;
}

function ponerCanales(canales, nombreArchivo) {
  estado.canales = canales.map((c) => ({ ...c, nombre: nombreArchivo && canales.length === 1 ? `${nombreArchivo} · ${c.nombre}` : c.nombre }));
  $('foCanalSelect').innerHTML = estado.canales.map((c, i) => `<option value="${i}">${esc(c.nombre)}</option>`).join('');
  elegirCanal(0);
}

async function refrescarGuardadas(seleccion = '') {
  const sel = $('foGuardadasSelect');
  try {
    const lista = await listarSenales();
    sel.innerHTML = `<option value="">${lista.length ? 'Elegir señal guardada…' : 'Sin señales guardadas'}</option>${lista.map((m) => `<option value="${esc(m.id)}">${esc(m.nombre)} · ${fmt(m.duracion, 2)} s${m.mh ? ` · ${esc(m.mh)}` : ''}</option>`).join('')}`;
    if (seleccion) sel.value = seleccion;
  } catch (e) {
    sel.innerHTML = '<option value="">Almacén local no disponible</option>';
  }
  $('foBorrarBtn').disabled = !sel.value;
}

function iniciar() {
  if (!$('foSection')) return;
  $('foSintTipoSelect').innerHTML = Object.entries(TIPOS_SINTETICOS).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('');
  $('foArchivoInput').addEventListener('change', async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    info(`Leyendo ${file.name}…`);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const r = leerArchivoFormaOnda(file.name, bytes, { fs: Number($('foFsInput').value) || null });
      ponerCanales(r.canales.map((c) => ({ ...c, origen: 'archivo' })), file.name);
      if (r.omitidos && r.omitidos.length) info(`${$('foInfo').textContent} (${r.omitidos.length} dataset(s) omitido(s): ${r.omitidos.map((o) => o.motivo).slice(0, 2).join('; ')})`);
    } catch (e) {
      info(`No se pudo leer ${file.name}: ${e.message || e}`);
    }
  });
  $('foCanalSelect').addEventListener('change', (ev) => elegirCanal(Number(ev.target.value)));
  $('foEscalaInput').addEventListener('change', () => elegirCanal(Number($('foCanalSelect').value) || 0));
  $('foSintBtn').addEventListener('click', async () => {
    const rpm = Number($('rpmInput')?.value) || 1480;
    const tipo = $('foSintTipoSelect').value;
    const rod = await factoresRodamiento(String($('dxRodInput')?.value || '').trim());
    const f1 = rpm / 60;
    const s = generarSenalSintetica({
      tipo, rpm, duracion: 4, dientes: Number($('foDientesInput').value) || 23,
      frecuencias: rod ? { bpfo: rod.factores.bpfo * f1, bpfi: rod.factores.bpfi * f1 } : {}
    });
    if (!$('rpmInput').value) $('rpmInput').value = String(rpm);
    if (tipo === 'engrane' && !$('foDientesInput').value) $('foDientesInput').value = '23';
    ponerCanales([{ ...s, formato: 'sintética' }], '');
    await analizar();
  });
  $('foAnalizarBtn').addEventListener('click', analizar);
  $('foBandaModo').addEventListener('change', () => {
    const manual = $('foBandaModo').value === 'manual';
    $('foF1Input').disabled = !manual;
    $('foF2Input').disabled = !manual;
  });
  $('foZoomInput').addEventListener('change', () => pintarTodo());
  $('foDientesInput').addEventListener('change', () => diagnosticar());
  $('rpmInput')?.addEventListener('change', () => diagnosticar());
  $('dxRodInput')?.addEventListener('change', () => diagnosticar());
  $('foGuardarBtn').addEventListener('click', async () => {
    if (!estado.senal) return;
    try {
      const meta = await guardarSenal(estado.senal);
      info(`Guardada en este equipo: ${meta.nombre}. No se sube a la base.`);
      await refrescarGuardadas(meta.id);
    } catch (e) { info(e.message || String(e)); }
  });
  $('foGuardadasSelect').addEventListener('change', async (ev) => {
    $('foBorrarBtn').disabled = !ev.target.value;
    if (!ev.target.value) return;
    try {
      const s = await leerSenal(ev.target.value);
      if (s) ponerCanales([{ ...s, datos: Float64Array.from(s.datos), formato: 'guardada en el equipo' }], '');
    } catch (e) { info(e.message || String(e)); }
  });
  $('foBorrarBtn').addEventListener('click', async () => {
    const id = $('foGuardadasSelect').value;
    if (!id) return;
    const ok = window.MonconUI && window.MonconUI.confirm ? await window.MonconUI.confirm('¿Borrar esta señal de este equipo? No está en la base: no se puede recuperar.') : true;
    if (!ok) return;
    await borrarSenal(id).catch((e) => info(e.message || String(e)));
    await refrescarGuardadas();
  });
  window.addEventListener('resize', () => { clearTimeout(estado.redibujo); estado.redibujo = setTimeout(pintarTodo, 200); });
  refrescarGuardadas();

  // Herramienta de PanchItA sobre la señal cargada (solo lectura, solo esta página).
  const conjunto = crearHerramientaFormaOnda(() => (estado.senal && estado.resultado ? { senal: estado.senal, resultado: estado.resultado, opciones: estado.opciones } : null), { frecuencias: factoresRodamiento });
  window.MonconPanchaHerramientasPagina = (window.MonconPanchaHerramientasPagina || []).filter((c) => !c.nombres.includes('formaOndaCargada')).concat([conjunto]);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
else iniciar();
