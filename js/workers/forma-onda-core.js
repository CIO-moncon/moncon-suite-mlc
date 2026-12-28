// ============================================================================
// js/workers/forma-onda-core.js — Análisis de forma de onda (vibración)
// ----------------------------------------------------------------------------
// Funciones puras, sin imports, para que las use tanto la pantalla como el
// Web Worker (js/workers/forma-onda.worker.js, que se copia tal cual a dist/).
// Escrito desde cero (MIT, como el resto de la suite):
//   - FFT radix-2 iterativa (Cooley–Tukey) con tablas de giro por tamaño.
//   - Métricas globales: RMS, pico, pico a pico, factor de cresta, curtosis.
//   - Espectro de amplitud promediado (Welch, Hann, 50 % de solape).
//   - Envolvente por señal analítica (Hilbert en frecuencia) de una banda,
//     bajada a la tasa que la banda necesita, y su espectro.
//   - Espectrograma (STFT) en dB con agregación por máximo para pintar.
//   - Kurtograma rápido (Antoni 2007, árbol binario + 1/3) con curtosis
//     espectral del envolvente complejo: E|z|⁴ / (E|z|²)² − 2 (0 = ruido gaussiano).
//   - Generador de señales sintéticas con frecuencias conocidas (desbalance,
//     desalineamiento, falla de pista externa/interna y engrane).
// Las señales nunca salen del equipo: este módulo no lee ni escribe nada.
// ============================================================================

const DOS_PI = 2 * Math.PI;

/** Menor potencia de 2 ≥ n. */
export function siguientePot2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** Mayor potencia de 2 ≤ n (mínimo 1). */
export function potencia2Abajo(n) {
  let p = 1;
  while (p * 2 <= n) p <<= 1;
  return p;
}

const tablas = new Map();
function tablaGiro(n) {
  let t = tablas.get(n);
  if (t) return t;
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((DOS_PI * i) / n); sin[i] = Math.sin((DOS_PI * i) / n); }
  const inv = new Uint32Array(n);
  const bits = Math.round(Math.log2(n));
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0, x = i; b < bits; b++, x >>= 1) r = (r << 1) | (x & 1);
    inv[i] = r;
  }
  t = { cos, sin, inv };
  if (tablas.size > 24) tablas.clear();
  tablas.set(n, t);
  return t;
}

/**
 * FFT compleja en el lugar (largo potencia de 2). Directa: X[k] = Σ x[n]·e^{-j2πkn/N}.
 * Inversa: sin dividir por N (quien llama escala).
 * @param {Float64Array} re
 * @param {Float64Array} im
 * @param {boolean} [inversa]
 */
export function fft(re, im, inversa = false) {
  const n = re.length;
  if (n <= 1) return;
  if ((n & (n - 1)) !== 0) throw new Error('La FFT necesita un largo potencia de 2.');
  const { cos, sin, inv } = tablaGiro(n);
  for (let i = 0; i < n; i++) {
    const j = inv[i];
    if (j > i) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const signo = inversa ? 1 : -1;
  for (let tam = 2; tam <= n; tam <<= 1) {
    const mitad = tam >> 1;
    const paso = n / tam;
    for (let i = 0; i < n; i += tam) {
      for (let j = 0, k = 0; j < mitad; j++, k += paso) {
        const wr = cos[k];
        const wi = signo * sin[k];
        const a = i + j;
        const b = a + mitad;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

/** Ventana de Hann simétrica de largo n. */
export function ventanaHann(n) {
  const w = new Float64Array(n);
  if (n === 1) { w[0] = 1; return w; }
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((DOS_PI * i) / (n - 1));
  return w;
}

/**
 * Métricas globales de la señal (sin la media): RMS, pico, pico a pico,
 * factor de cresta (pico/RMS) y curtosis (m4/m2², 3 = gaussiana).
 * @param {ArrayLike<number>} x
 */
export function metricasSenal(x) {
  const n = x.length;
  if (!n) return { n: 0, media: null, rms: null, pico: null, picoPico: null, factorCresta: null, curtosis: null, asimetria: null };
  let s = 0;
  for (let i = 0; i < n; i++) s += x[i];
  const media = s / n;
  let m2 = 0; let m3 = 0; let m4 = 0; let max = -Infinity; let min = Infinity;
  for (let i = 0; i < n; i++) {
    const d = x[i] - media;
    const d2 = d * d;
    m2 += d2; m3 += d2 * d; m4 += d2 * d2;
    if (d > max) max = d;
    if (d < min) min = d;
  }
  m2 /= n; m3 /= n; m4 /= n;
  const rms = Math.sqrt(m2);
  const pico = Math.max(Math.abs(max), Math.abs(min));
  return {
    n,
    media,
    rms,
    pico,
    picoPico: max - min,
    factorCresta: rms > 0 ? pico / rms : null,
    curtosis: m2 > 0 ? m4 / (m2 * m2) : null,
    asimetria: m2 > 0 ? m3 / Math.pow(m2, 1.5) : null
  };
}

/**
 * Espectro de amplitud promediado (Welch): segmentos de nfft con Hann y
 * solape, potencia promediada y raíz. Amplitud PICO (escala 'pico') o RMS.
 * Devuelve arreglos comunes (no tipados) para que el diagnóstico OS-CFAR
 * (diagnostico-espectral.js) los use tal cual.
 * @param {ArrayLike<number>} x
 * @param {number} fs  Hz
 * @param {{nfft?:number, solape?:number, escala?:'pico'|'rms', fmax?:number}} [o]
 * @returns {{freqs:number[], mags:number[], df:number, nfft:number, promedios:number}}
 */
export function espectroAmplitud(x, fs, { nfft = 0, solape = 0.5, escala = 'pico', fmax = Infinity } = {}) {
  const n = x.length;
  if (n < 16 || !(fs > 0)) throw new Error('Señal muy corta o sin frecuencia de muestreo.');
  const N = Math.min(nfft > 0 ? potencia2Abajo(nfft) : potencia2Abajo(n), potencia2Abajo(n));
  const w = ventanaHann(N);
  let sw = 0;
  for (let i = 0; i < N; i++) sw += w[i];
  let media = 0;
  for (let i = 0; i < n; i++) media += x[i];
  media /= n;
  const paso = Math.max(1, Math.round(N * (1 - solape)));
  const pot = new Float64Array(N / 2 + 1);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let prom = 0;
  for (let ini = 0; ini + N <= n; ini += paso) {
    for (let i = 0; i < N; i++) { re[i] = (x[ini + i] - media) * w[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k <= N / 2; k++) pot[k] += re[k] * re[k] + im[k] * im[k];
    prom++;
  }
  const df = fs / N;
  const kMax = Math.min(N / 2, Math.floor(fmax / df));
  const factor = (escala === 'rms' ? Math.SQRT2 : 2) / sw;
  const freqs = Array.from({ length: kMax + 1 });
  const mags = Array.from({ length: kMax + 1 });
  for (let k = 0; k <= kMax; k++) {
    freqs[k] = k * df;
    const a = Math.sqrt(pot[k] / prom) * factor;
    mags[k] = k === 0 ? a / 2 : a;
  }
  return { freqs, mags, df, nfft: N, promedios: prom };
}

/** Fracción de cada extremo que se suaviza (Tukey) antes de la FFT completa. */
export const BORDE_TUKEY = 0.02;

/**
 * FFT de la señal completa (sin media, con ceros hasta potencia de 2). Los
 * extremos se suavizan con una ventana Tukey: sin eso, el corte del registro
 * se ve como un impacto y engaña al kurtograma.
 */
export function fftSenal(x) {
  const n = x.length;
  const N = siguientePot2(n);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let media = 0;
  for (let i = 0; i < n; i++) media += x[i];
  media /= n;
  const b = Math.max(1, Math.floor(n * BORDE_TUKEY));
  for (let i = 0; i < n; i++) {
    const d = Math.min(i, n - 1 - i);
    const w = d >= b ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * d) / b);
    re[i] = (x[i] - media) * w;
  }
  fft(re, im);
  return { re, im, N, n };
}

/**
 * Envolvente compleja de la banda [f1, f2] desde la FFT de la señal: se toman
 * esos bines, se corren a banda base (la curtosis y |z| no cambian con el
 * corrimiento), se duplican (señal analítica) y se vuelve al tiempo con una
 * IFFT del tamaño que la banda necesita (submuestreo sin costo).
 * @param {{re:Float64Array, im:Float64Array, N:number, n:number}} F  fftSenal
 * @param {number} fs
 * @param {number} f1
 * @param {number} f2
 * @param {{sobremuestreo?:number}} [o]  2 para que |z| no se doble en el espectro
 * @returns {{re:Float64Array, im:Float64Array, fs:number, n:number, f1:number, f2:number}}
 */
export function bandaCompleja(F, fs, f1, f2, { sobremuestreo = 1 } = {}) {
  const df = fs / F.N;
  const k1 = Math.max(1, Math.ceil(f1 / df));
  const k2 = Math.min(F.N / 2 - 1, Math.floor(f2 / df));
  if (k2 < k1) throw new Error('La banda elegida no tiene líneas de frecuencia.');
  const nb = k2 - k1 + 1;
  const M = Math.max(16, siguientePot2(Math.ceil(nb * sobremuestreo)));
  const re = new Float64Array(M);
  const im = new Float64Array(M);
  const esc = (2 * 1) / F.N; // analítica (×2) y 1/N de la IFFT completa
  for (let k = k1; k <= k2; k++) { re[k - k1] = F.re[k] * esc; im[k - k1] = F.im[k] * esc; }
  fft(re, im, true);
  const fsB = M * df;
  const nValidas = Math.max(1, Math.min(M, Math.round((F.n * M) / F.N)));
  return { re: re.subarray(0, nValidas), im: im.subarray(0, nValidas), fs: fsB, n: nValidas, f1: k1 * df, f2: k2 * df };
}

/**
 * Curtosis espectral de un envolvente complejo: E|z|⁴/(E|z|²)² − 2.
 * Deja fuera los bordes suavizados (BORDE_TUKEY más un margen).
 */
export function curtosisCompleja(re, im, { borde = BORDE_TUKEY * 2 } = {}) {
  const n = re.length;
  const ini = Math.floor(n * borde);
  const fin = n - ini;
  let s2 = 0; let s4 = 0;
  for (let i = ini; i < fin; i++) { const p = re[i] * re[i] + im[i] * im[i]; s2 += p; s4 += p * p; }
  const m = fin - ini;
  if (!(s2 > 0) || m < 1) return 0;
  s2 /= m; s4 /= m;
  return s4 / (s2 * s2) - 2;
}

/**
 * Kurtograma rápido: niveles binarios (2^L bandas) y de 1/3 (3·2^L bandas)
 * entre 0 y fs/2. Devuelve la grilla y la mejor banda para la envolvente.
 * @param {ArrayLike<number>|{re,im,N,n}} entrada  señal o fftSenal ya hecha
 * @param {number} fs
 * @param {{nivelMax?:number, fMin?:number, muestrasMin?:number}} [o]
 */
export function kurtogramaRapido(entrada, fs, { nivelMax = 7, fMin = 0, muestrasMin = 64 } = {}) {
  const F = entrada && entrada.re && entrada.N ? entrada : fftSenal(entrada);
  const nyq = fs / 2;
  const tope = Math.max(1, Math.min(nivelMax, Math.floor(Math.log2(F.n)) - Math.ceil(Math.log2(muestrasMin)) + 1));
  const niveles = [];
  let mejor = null;
  const evaluarNivel = (nivel, nBandas) => {
    const ancho = nyq / nBandas;
    const bandas = [];
    for (let b = 0; b < nBandas; b++) {
      const f1 = b * ancho;
      const f2 = (b + 1) * ancho;
      let k = null;
      if (f2 > fMin) {
        try {
          const z = bandaCompleja(F, fs, f1, f2);
          if (z.n >= Math.min(muestrasMin, F.n)) k = curtosisCompleja(z.re, z.im);
        } catch { k = null; }
      }
      const banda = { f1, f2, fc: (f1 + f2) / 2, kurtosis: k };
      bandas.push(banda);
      if (k !== null && (!mejor || k > mejor.kurtosis)) mejor = { ...banda, ancho, nivel };
    }
    niveles.push({ nivel, ancho, bandas });
  };
  evaluarNivel(0, 1);
  for (let L = 1; L <= tope; L++) {
    evaluarNivel(L, 2 ** L);
    // Nivel de 1/3 entre L y L+1: 3·2^(L−1) bandas (1.6 → 3, 2.6 → 6, …).
    if (L < tope) evaluarNivel(L + Math.log2(3) - 1, 3 * 2 ** (L - 1));
  }
  niveles.sort((a, b) => a.nivel - b.nivel);
  return { niveles, mejor };
}

/**
 * Envolvente de la banda [f1, f2] y su espectro de amplitud (pico).
 * @param {ArrayLike<number>|{re,im,N,n}} entrada
 * @param {number} fs
 * @param {{f1:number, f2:number}} banda
 * @param {{lineas?:number, fmax?:number}} [o]  lineas: tope de la FFT del envolvente
 */
export function espectroEnvolvente(entrada, fs, banda, { lineas = 32768, fmax = Infinity } = {}) {
  const F = entrada && entrada.re && entrada.N ? entrada : fftSenal(entrada);
  const f1 = Math.max(0, Number(banda && banda.f1) || 0);
  const f2 = Math.min(fs / 2, Number(banda && banda.f2) || fs / 2);
  if (!(f2 > f1)) throw new Error('La banda de la envolvente debe tener f2 > f1.');
  const z = bandaCompleja(F, fs, f1, f2, { sobremuestreo: 2 });
  const env = new Float64Array(z.n);
  for (let i = 0; i < z.n; i++) env[i] = Math.hypot(z.re[i], z.im[i]);
  const nfft = Math.min(potencia2Abajo(z.n), potencia2Abajo(Math.max(16, lineas * 2)));
  const ancho = z.f2 - z.f1;
  const esp = espectroAmplitud(env, z.fs, { nfft, fmax: Math.min(fmax, ancho, z.fs / 2) });
  return { ...esp, banda: { f1: z.f1, f2: z.f2, ancho }, fsEnvolvente: z.fs, envolventeRms: metricasSenal(env).rms };
}

/**
 * Espectrograma (STFT con Hann) en dB, reducido para pintar: a lo más
 * maxCuadros columnas y maxFrecs filas (máximo de cada grupo de bines).
 * @param {ArrayLike<number>} x
 * @param {number} fs
 * @param {{nfft?:number, maxCuadros?:number, maxFrecs?:number, fmax?:number}} [o]
 */
export function espectrograma(x, fs, { nfft = 1024, maxCuadros = 320, maxFrecs = 256, fmax = Infinity } = {}) {
  const n = x.length;
  const N = Math.min(potencia2Abajo(nfft), potencia2Abajo(n));
  const salto = Math.max(Math.floor(N / 4), Math.ceil((n - N) / Math.max(1, maxCuadros - 1)));
  const cuadros = Math.max(1, Math.floor((n - N) / salto) + 1);
  const w = ventanaHann(N);
  let sw = 0;
  for (let i = 0; i < N; i++) sw += w[i];
  const kMax = Math.min(N / 2, Math.floor(fmax / (fs / N)));
  const grupo = Math.max(1, Math.ceil((kMax + 1) / maxFrecs));
  const filas = Math.ceil((kMax + 1) / grupo);
  const db = new Float32Array(cuadros * filas);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let media = 0;
  for (let i = 0; i < n; i++) media += x[i];
  media /= n;
  let minDb = Infinity; let maxDb = -Infinity;
  const tiempos = Array.from({ length: cuadros });
  for (let c = 0; c < cuadros; c++) {
    const ini = c * salto;
    for (let i = 0; i < N; i++) { re[i] = (x[ini + i] - media) * w[i]; im[i] = 0; }
    fft(re, im);
    tiempos[c] = (ini + N / 2) / fs;
    for (let f = 0; f < filas; f++) {
      // Compara potencias (re² + im²) y saca una sola raíz por grupo: Math.hypot por
      // bin era la mitad del costo del STFT y el dB resultante es el mismo.
      let m2 = 0;
      for (let k = f * grupo; k < Math.min(kMax + 1, (f + 1) * grupo); k++) {
        const p = re[k] * re[k] + im[k] * im[k];
        if (p > m2) m2 = p;
      }
      const m = (2 * Math.sqrt(m2)) / sw;
      const v = 20 * Math.log10(m + 1e-12);
      db[c * filas + f] = v;
      if (v > maxDb) maxDb = v;
      if (v < minDb) minDb = v;
    }
  }
  const frecs = Array.from({ length: filas }, (_, f) => (f * grupo + (grupo - 1) / 2) * (fs / N));
  return { tiempos, frecs, db, cuadros, filas, minDb, maxDb, nfft: N, df: fs / N, dt: salto / fs };
}

/**
 * Reduce la señal a pares mín/máx por columna para dibujarla sin perder picos.
 * @param {ArrayLike<number>} x
 * @param {number} columnas
 * @returns {{min:number[], max:number[], paso:number}}
 */
export function reducirMinMax(x, columnas = 1200) {
  const n = x.length;
  const paso = Math.max(1, Math.ceil(n / columnas));
  const min = []; const max = [];
  for (let i = 0; i < n; i += paso) {
    let lo = Infinity; let hi = -Infinity;
    for (let j = i; j < Math.min(n, i + paso); j++) { if (x[j] < lo) lo = x[j]; if (x[j] > hi) hi = x[j]; }
    min.push(lo); max.push(hi);
  }
  return { min, max, paso };
}

/**
 * Picos principales de un espectro (máximos locales), de mayor a menor, con
 * su orden respecto del giro si se da ejeHz.
 */
export function picosPrincipales(esp, { cantidad = 8, ejeHz = null, fMin = 0 } = {}) {
  const { freqs, mags } = esp;
  const lista = [];
  for (let i = 1; i < mags.length - 1; i++) {
    if (freqs[i] < fMin) continue;
    if (mags[i] > mags[i - 1] && mags[i] >= mags[i + 1]) lista.push(i);
  }
  lista.sort((a, b) => mags[b] - mags[a]);
  const elegidos = [];
  for (const i of lista) {
    if (elegidos.some((j) => Math.abs(j - i) <= 2)) continue;
    elegidos.push(i);
    if (elegidos.length >= cantidad) break;
  }
  return elegidos.map((i) => ({ hz: redondear(freqs[i], 3), amplitud: redondear(mags[i], 5), orden: ejeHz > 0 ? redondear(freqs[i] / ejeHz, 2) : null }));
}

/** Curtosis espectral desde la que una banda se considera impulsiva (ruido ≈ 0). */
export const KURTOSIS_IMPULSIVA = 1;

/**
 * Análisis completo de una señal (lo que corre el Worker): métricas, espectro,
 * kurtograma, envolvente (banda dada o la mejor del kurtograma) y STFT.
 * @param {ArrayLike<number>} datos
 * @param {number} fs
 * @param {{banda?:{f1:number,f2:number}|null, nfft?:number, kurtograma?:boolean, stft?:boolean, nivelMax?:number, fmaxEspectro?:number, lineasEnvolvente?:number, ahora?:() => number}} [o]
 */
export function analizarFormaOnda(datos, fs, {
  banda = null, nfft = 16384, kurtograma = true, stft = true, nivelMax = 7, fmaxEspectro = Infinity, lineasEnvolvente = 32768,
  ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
} = {}) {
  if (!(fs > 0)) throw new Error('Falta la frecuencia de muestreo (Hz).');
  if (!datos || datos.length < 256) throw new Error('La señal necesita al menos 256 muestras.');
  const ms = {};
  let t = ahora();
  const metricas = metricasSenal(datos);
  ms.metricas = ahora() - t;
  t = ahora();
  const espectro = espectroAmplitud(datos, fs, { nfft, fmax: fmaxEspectro });
  ms.espectro = ahora() - t;
  t = ahora();
  const F = fftSenal(datos);
  ms.fftCompleta = ahora() - t;
  let kurt = null;
  if (kurtograma || !banda) {
    t = ahora();
    kurt = kurtogramaRapido(F, fs, { nivelMax });
    ms.kurtograma = ahora() - t;
  }
  let bandaUso = banda && Number(banda.f2) > Number(banda.f1) ? { f1: Number(banda.f1), f2: Number(banda.f2) } : null;
  let origenBanda = 'manual';
  if (!bandaUso) {
    const m = kurt && kurt.mejor;
    // Sin una banda impulsiva clara, una banda ancha de alta frecuencia.
    if (m && m.kurtosis >= KURTOSIS_IMPULSIVA) {
      bandaUso = { f1: m.f1, f2: m.f2 };
      origenBanda = 'kurtograma';
    } else {
      bandaUso = { f1: Math.min(1000, fs * 0.05), f2: fs * 0.4 };
      origenBanda = 'defecto';
    }
  }
  t = ahora();
  const envolvente = { ...espectroEnvolvente(F, fs, bandaUso, { lineas: lineasEnvolvente }), origenBanda };
  ms.envolvente = ahora() - t;
  let stftRes = null;
  if (stft) {
    t = ahora();
    stftRes = espectrograma(datos, fs, { nfft: Math.min(2048, potencia2Abajo(Math.max(256, datos.length / 64))), fmax: fmaxEspectro });
    ms.stft = ahora() - t;
  }
  return { fs, n: datos.length, duracion: datos.length / fs, metricas, espectro, kurtograma: kurt, envolvente, espectrograma: stftRes, ms };
}

// ---------------------------------------------------------------------------
// Generador de señales sintéticas (para probar sin sensor)
// ---------------------------------------------------------------------------
function prng(semilla) {
  let s = (Number(semilla) >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
function gauss(rnd) {
  const u = Math.max(1e-12, rnd());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(DOS_PI * rnd());
}

export const TIPOS_SINTETICOS = {
  desbalance: 'Desbalance (1X dominante)',
  desalineamiento: 'Desalineamiento (2X ≥ 1X)',
  pista_externa: 'Falla pista externa (impactos a BPFO)',
  pista_interna: 'Falla pista interna (BPFI modulada por 1X)',
  engrane: 'Engrane (GMF con bandas laterales ±1X)'
};

/**
 * Señal sintética de aceleración (g) con frecuencias conocidas.
 * @param {{tipo?:string, fs?:number, duracion?:number, rpm?:number, ruido?:number, semilla?:number,
 *   ordenBpfo?:number, ordenBpfi?:number, dientes?:number, resonanciaHz?:number, frecuencias?:{bpfo?:number,bpfi?:number}}} [o]
 */
export function generarSenalSintetica({
  tipo = 'desbalance', fs = 25600, duracion = 2, rpm = 1480, ruido = 0.05, semilla = 7,
  ordenBpfo = 3.57, ordenBpfi = 5.43, dientes = 23, resonanciaHz = 3200, frecuencias = {}
} = {}) {
  if (!TIPOS_SINTETICOS[tipo]) throw new Error(`Tipo de señal desconocido: ${tipo}`);
  const n = Math.max(256, Math.round(fs * duracion));
  const x = new Float64Array(n);
  const f1 = rpm / 60;
  const rnd = prng(semilla);
  const verdad = { tipo, ejeHz: f1, rpm };
  const sen = (f, a, fase = 0) => { for (let i = 0; i < n; i++) x[i] += a * Math.sin(DOS_PI * f * (i / fs) + fase); };
  if (tipo === 'desbalance') {
    sen(f1, 1.0); sen(2 * f1, 0.08, 0.4);
    verdad.dominanteHz = f1;
  } else if (tipo === 'desalineamiento') {
    sen(f1, 0.5); sen(2 * f1, 0.8, 0.7); sen(3 * f1, 0.3, 1.1);
    verdad.dominanteHz = 2 * f1;
  } else if (tipo === 'pista_externa' || tipo === 'pista_interna') {
    const interna = tipo === 'pista_interna';
    const ff = interna ? (Number(frecuencias.bpfi) || ordenBpfi * f1) : (Number(frecuencias.bpfo) || ordenBpfo * f1);
    verdad[interna ? 'bpfi' : 'bpfo'] = ff;
    verdad.resonanciaHz = resonanciaHz;
    const tau = 6 / resonanciaHz; // decae en ~6 ciclos de la resonancia
    const largo = Math.min(n, Math.ceil(tau * 6 * fs));
    let tImp = 0.5 / ff;
    while (tImp < duracion) {
      const amp = interna ? 0.6 * (1 + 0.8 * Math.cos(DOS_PI * f1 * tImp)) : 1.0;
      const i0 = Math.round(tImp * fs);
      for (let j = 0; j < largo && i0 + j < n; j++) {
        const tt = j / fs;
        x[i0 + j] += amp * Math.exp(-tt / tau) * Math.sin(DOS_PI * resonanciaHz * tt);
      }
      // 1 % de deslizamiento aleatorio, como un rodamiento real
      tImp += (1 / ff) * (1 + 0.01 * (rnd() - 0.5));
    }
    sen(f1, 0.15);
  } else if (tipo === 'engrane') {
    const gmf = dientes * f1;
    verdad.gmfHz = gmf;
    verdad.dientes = dientes;
    for (let i = 0; i < n; i++) {
      const tt = i / fs;
      x[i] += (1 + 0.5 * Math.cos(DOS_PI * f1 * tt)) * 0.6 * Math.sin(DOS_PI * gmf * tt) + 0.2 * Math.sin(DOS_PI * 2 * gmf * tt + 0.3);
    }
    sen(f1, 0.2);
  }
  if (ruido > 0) for (let i = 0; i < n; i++) x[i] += ruido * gauss(rnd);
  return { datos: x, fs, unidad: 'g', nombre: `Sintética · ${TIPOS_SINTETICOS[tipo]} · ${rpm} RPM`, origen: 'sintetica', verdad };
}

function redondear(v, d = 3) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const k = 10 ** d;
  return Math.round(v * k) / k;
}
