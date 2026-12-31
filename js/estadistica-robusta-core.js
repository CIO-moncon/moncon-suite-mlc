// @ts-check
// ============================================================================
// estadistica-robusta-core.js — Estadística robusta y detección de cambios
// ----------------------------------------------------------------------------
// Funciones puras (sin DOM ni Firebase) que usan los motores de aceite,
// vibración y RUL: mediana, MAD, filtro de Hampel, regresión lineal con
// intervalo de predicción t-Student, Theil-Sen, CUSUM tabular, PELT con costo
// L2 y ajuste de dos tramos continuos.
//
// Créditos y licencias (ver docs/terceros.md):
//   - medianAbsoluteDeviation: portado de simple-statistics
//     (https://github.com/simple-statistics/simple-statistics, ISC,
//     © Tom MacWright y colaboradores).
//   - pelt(): recursión y poda portadas de ruptures/detection/pelt.py
//     (https://github.com/deepcharles/ruptures, BSD-2-Clause,
//     © Charles Truong, Laurent Oudre, Nicolas Vayatis). Costo L2 con sumas
//     acumuladas como ruptures/costs/costl2.py.
//   - ajusteDosTramos(): idea de pwlf (https://github.com/cjekel/piecewise_linear_fit_py,
//     MIT, © Charles Jekel): búsqueda del quiebre que minimiza el error de una
//     recta continua por tramos (aquí búsqueda exhaustiva, sin optimizador).
//   - Hampel (Hampel 1974), Theil-Sen (Theil 1950, Sen 1968), CUSUM tabular
//     (Page 1954, Montgomery «Introduction to SQC»), intervalo de predicción
//     OLS (Draper & Smith) y cuantiles normal (Acklam) / t (Cornish-Fisher):
//     escritos desde la literatura, sin código de terceros.
// ============================================================================

/**
 * Números finitos de una lista (descarta null, NaN, texto).
 * @param {unknown[]} xs
 * @returns {number[]}
 */
export function finitos(xs) {
  return (Array.isArray(xs) ? xs : [])
    .filter((x) => x !== null && x !== undefined && !(typeof x === 'string' && !x.trim()))
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

/**
 * Mediana (null si no hay datos).
 * @param {number[]} xs
 * @returns {number|null}
 */
export function mediana(xs) {
  const v = finitos(xs).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Desviación absoluta mediana (MAD, sin escalar). Portado de simple-statistics (ISC).
 * @param {number[]} xs
 * @returns {number|null}
 */
export function mad(xs) {
  const v = finitos(xs);
  const med = mediana(v);
  if (med === null) return null;
  return mediana(v.map((x) => Math.abs(x - med)));
}

/** Factor que lleva el MAD a σ con datos normales. */
export const K_MAD = 1.4826;

/**
 * σ robusta = 1,4826·MAD (0 si todos son iguales).
 * @param {number[]} xs
 * @returns {number|null}
 */
export function sigmaRobusta(xs) {
  const m = mad(xs);
  return m === null ? null : K_MAD * m;
}

/**
 * Media y desviación estándar muestral (n−1).
 * @param {number[]} xs
 * @returns {{n:number, media:number|null, sd:number|null}}
 */
export function mediaSd(xs) {
  const v = finitos(xs);
  const n = v.length;
  if (!n) return { n, media: null, sd: null };
  const media = v.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { n, media, sd: null };
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - media) ** 2, 0) / (n - 1));
  return { n, media, sd };
}

/**
 * Filtro de Hampel: marca como atípico el punto que se aleja más de `k`·σ
 * robusta de la mediana de su ventana (±`medio` vecinos). No modifica la serie.
 * @param {number[]} xs
 * @param {{medio?:number, k?:number, pisoRelativo?:number}} [o]
 *   pisoRelativo: σ mínima como fracción de la mediana local (evita marcar
 *   ruido normal en series casi planas).
 * @returns {boolean[]} true = atípico
 */
export function hampel(xs, { medio = 3, k = 3, pisoRelativo = 0.05 } = {}) {
  const v = Array.isArray(xs) ? xs.map(Number) : [];
  return v.map((x, i) => {
    if (!Number.isFinite(x)) return false;
    const ventana = [];
    for (let j = Math.max(0, i - medio); j <= Math.min(v.length - 1, i + medio); j++) {
      if (j !== i && Number.isFinite(v[j])) ventana.push(v[j]);
    }
    if (ventana.length < 3) return false;
    const med = /** @type {number} */ (mediana(ventana));
    const s = Math.max(/** @type {number} */ (sigmaRobusta(ventana)), Math.abs(med) * pisoRelativo, 1e-9);
    return Math.abs(x - med) > k * s;
  });
}

/**
 * Picos aislados: Hampel + la lectura se separa de AMBOS vecinos (≥ `razon`
 * veces por arriba o por abajo). Así un cambio de nivel al final de la serie
 * (dos o más lecturas altas seguidas) no se descarta como atípico.
 * @param {number[]} xs
 * @param {{medio?:number, k?:number, pisoRelativo?:number, razon?:number}} [o]
 * @returns {boolean[]}
 */
export function picosAislados(xs, { medio = 3, k = 3.5, pisoRelativo = 0.08, razon = 1.5 } = {}) {
  const v = Array.isArray(xs) ? xs.map(Number) : [];
  const h = hampel(v, { medio, k, pisoRelativo });
  return h.map((marca, i) => {
    if (!marca) return false;
    const vecinos = [v[i - 1], v[i + 1]].filter((x) => Number.isFinite(x) && x > 0);
    if (!vecinos.length || !(v[i] > 0)) return marca;
    return vecinos.every((x) => v[i] >= razon * x) || vecinos.every((x) => v[i] * razon <= x);
  });
}

// ----------------------------------------------------------------------------
// Cuantiles de la normal y la t de Student
// ----------------------------------------------------------------------------
/**
 * Cuantil de la normal estándar (algoritmo de Acklam, error < 1,2e-9).
 * @param {number} p  0 < p < 1
 * @returns {number}
 */
export function cuantilNormal(p) {
  if (!(p > 0 && p < 1)) return NaN;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) return -cuantilNormal(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * Cuantil de la t de Student con `gl` grados de libertad. Exacto para gl 1 y 2;
 * para gl ≥ 3, expansión de Cornish-Fisher (error < 0,5 % en p ∈ [0,75; 0,995]).
 * @param {number} p
 * @param {number} gl
 * @returns {number}
 */
export function cuantilT(p, gl) {
  if (!(p > 0 && p < 1) || !(gl >= 1)) return NaN;
  if (gl === 1) return Math.tan(Math.PI * (p - 0.5));
  if (gl === 2) { const a = 4 * p * (1 - p); return 2 * (p - 0.5) * Math.sqrt(2 / a); }
  const z = cuantilNormal(p);
  const z3 = z ** 3; const z5 = z ** 5; const z7 = z ** 7; const z9 = z ** 9;
  return z
    + (z3 + z) / (4 * gl)
    + (5 * z5 + 16 * z3 + 3 * z) / (96 * gl ** 2)
    + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * gl ** 3)
    + (79 * z9 + 776 * z7 + 1482 * z5 - 1920 * z3 - 945 * z) / (92160 * gl ** 4);
}

// ----------------------------------------------------------------------------
// Regresiones
// ----------------------------------------------------------------------------
/**
 * @typedef {Object} AjusteLineal
 * @property {number} n
 * @property {number} a          intercepto
 * @property {number} b          pendiente
 * @property {number} r2
 * @property {number} s          error estándar residual (gl = n−2)
 * @property {number} sb         error estándar de la pendiente
 * @property {number} xMedia
 * @property {number} sxx
 * @property {number} sse
 */

/**
 * Mínimos cuadrados y = a + b·x con errores estándar (null si n < 3 o x constante).
 * @param {number[]} xs
 * @param {number[]} ys
 * @returns {AjusteLineal|null}
 */
export function regresionLineal(xs, ys) {
  const pares = [];
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) pares.push([xs[i], ys[i]]);
  }
  const n = pares.length;
  if (n < 3) return null;
  const xm = pares.reduce((a, p) => a + p[0], 0) / n;
  const ym = pares.reduce((a, p) => a + p[1], 0) / n;
  let sxx = 0; let sxy = 0; let syy = 0;
  pares.forEach(([x, y]) => { sxx += (x - xm) ** 2; sxy += (x - xm) * (y - ym); syy += (y - ym) ** 2; });
  if (!(sxx > 0)) return null;
  const b = sxy / sxx;
  const a = ym - b * xm;
  const sse = pares.reduce((acc, [x, y]) => acc + (y - (a + b * x)) ** 2, 0);
  const s = Math.sqrt(sse / (n - 2));
  return { n, a, b, r2: syy > 0 ? Math.max(0, 1 - sse / syy) : 0, s, sb: s / Math.sqrt(sxx), xMedia: xm, sxx, sse };
}

/**
 * Semiancho del intervalo de predicción de una observación nueva en x0.
 * @param {AjusteLineal} aj
 * @param {number} x0
 * @param {number} [confianza=0.8]  bilateral (0,8 → P10–P90)
 * @returns {number}
 */
export function semianchoPrediccion(aj, x0, confianza = 0.8) {
  const t = cuantilT(1 - (1 - confianza) / 2, Math.max(1, aj.n - 2));
  return t * aj.s * Math.sqrt(1 + 1 / aj.n + (x0 - aj.xMedia) ** 2 / aj.sxx);
}

/**
 * Pendiente de Theil-Sen (mediana de las pendientes entre pares), robusta a atípicos.
 * @param {number[]} xs
 * @param {number[]} ys
 * @returns {number|null}
 */
export function pendienteTheilSen(xs, ys) {
  const m = [];
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      const dx = xs[j] - xs[i];
      if (dx !== 0 && Number.isFinite(dx) && Number.isFinite(ys[i]) && Number.isFinite(ys[j])) m.push((ys[j] - ys[i]) / dx);
    }
  }
  return mediana(m);
}

/**
 * Criterio AICc para un ajuste por mínimos cuadrados con `k` parámetros.
 * @param {number} sse
 * @param {number} n
 * @param {number} k
 * @returns {number}
 */
export function aicc(sse, n, k) {
  if (!(n > k + 1)) return Infinity;
  const s = Math.max(sse, 1e-12) / n;
  return n * Math.log(s) + 2 * k + (2 * k * (k + 1)) / (n - k - 1);
}

/**
 * Recta continua de dos tramos con el quiebre en uno de los x (búsqueda exhaustiva,
 * al menos `minTramo` puntos por lado). Devuelve el mejor quiebre y la recta del
 * último tramo (la que importa para proyectar).
 * @param {number[]} xs  ordenados
 * @param {number[]} ys
 * @param {{minTramo?:number}} [o]
 * @returns {null|{quiebre:number, idx:number, sse:number, r2:number, b1:number, b2:number, a:number}}
 */
export function ajusteDosTramos(xs, ys, { minTramo = 3 } = {}) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2 * minTramo) return null;
  const ym = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const sst = ys.slice(0, n).reduce((a, y) => a + (y - ym) ** 2, 0);
  let mejor = null;
  for (let i = minTramo - 1; i <= n - minTramo; i++) {
    const c = xs[i];
    // y = a + b1·x + d·max(0, x − c)  →  mínimos cuadrados con 3 columnas
    const X = []; const Y = [];
    for (let j = 0; j < n; j++) { X.push([1, xs[j], Math.max(0, xs[j] - c)]); Y.push(ys[j]); }
    const coef = minimosCuadrados(X, Y);
    if (!coef) continue;
    const sse = Y.reduce((acc, y, j) => acc + (y - (coef[0] + coef[1] * X[j][1] + coef[2] * X[j][2])) ** 2, 0);
    if (!mejor || sse < mejor.sse) mejor = { quiebre: c, idx: i, sse, r2: sst > 0 ? Math.max(0, 1 - sse / sst) : 0, b1: coef[1], b2: coef[1] + coef[2], a: coef[0] };
  }
  return mejor;
}

/**
 * Mínimos cuadrados por ecuaciones normales (matrices pequeñas, eliminación de Gauss).
 * @param {number[][]} X
 * @param {number[]} Y
 * @returns {number[]|null}
 */
export function minimosCuadrados(X, Y) {
  const k = X[0] ? X[0].length : 0;
  if (!k) return null;
  const A = Array.from({ length: k }, () => Array.from({ length: k + 1 }, () => 0));
  for (let r = 0; r < X.length; r++) {
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) A[i][j] += X[r][i] * X[r][j];
      A[i][k] += X[r][i] * Y[r];
    }
  }
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j];
    }
  }
  return A.map((fila, i) => fila[k] / fila[i]);
}

// ----------------------------------------------------------------------------
// Detección de cambios
// ----------------------------------------------------------------------------
/**
 * PELT (Killick et al. 2012) con costo L2 (cambios de media). Portado de
 * ruptures (BSD-2-Clause) con jump = 1. Devuelve los índices donde empieza
 * cada segmento nuevo (excluye 0 y n).
 * @param {number[]} xs
 * @param {{penalizacion?:number, minTramo?:number}} [o]
 *   penalizacion por defecto: 2·σ²·ln(n) con σ robusta de las diferencias.
 * @returns {number[]}
 */
export function pelt(xs, { penalizacion, minTramo = 2 } = {}) {
  const v = finitos(xs);
  const n = v.length;
  if (n < 2 * minTramo) return [];
  const s1 = [0]; const s2 = [0];
  for (let i = 0; i < n; i++) { s1.push(s1[i] + v[i]); s2.push(s2[i] + v[i] * v[i]); }
  const costo = (a, b) => (s2[b] - s2[a]) - ((s1[b] - s1[a]) ** 2) / (b - a);
  let pen = penalizacion;
  if (!(pen > 0)) {
    const dif = []; for (let i = 1; i < n; i++) dif.push(v[i] - v[i - 1]);
    const sig = Math.max(/** @type {number} */ (sigmaRobusta(dif)) / Math.SQRT2, 1e-6 * (Math.abs(/** @type {number} */ (mediana(v))) + 1));
    pen = 2 * sig * sig * Math.log(n);
  }
  /** @type {number[]} */
  const F = Array.from({ length: n + 1 }, () => Infinity);
  /** @type {number[]} */
  const previo = Array.from({ length: n + 1 }, () => 0);
  F[0] = -pen;
  let admisibles = [0];
  for (let t = minTramo; t <= n; t++) {
    let mejor = Infinity; let arg = 0;
    const valores = [];
    for (const s of admisibles) {
      if (t - s < minTramo) { valores.push(Infinity); continue; }
      const val = F[s] + costo(s, t) + pen;
      valores.push(val);
      if (val < mejor) { mejor = val; arg = s; }
    }
    F[t] = mejor; previo[t] = arg;
    admisibles = admisibles.filter((s, i) => valores[i] === Infinity || valores[i] - pen <= mejor);
    if (t - minTramo + 1 >= minTramo) admisibles.push(t - minTramo + 1);
  }
  const cortes = [];
  let t = n;
  while (t > 0) { const s = previo[t]; if (s > 0) cortes.unshift(s); t = s; }
  return cortes;
}

/**
 * CUSUM tabular bilateral (Page 1954) contra una media y σ de referencia.
 * k = holgura y h = umbral, ambos en σ (por defecto 0,5 y 5, Montgomery).
 * @param {number[]} xs
 * @param {{media:number, sigma:number, k?:number, h?:number}} ref
 * @returns {{alto:number|null, bajo:number|null, cAlto:number[], cBajo:number[]}}
 *   alto/bajo = índice de la primera señal hacia arriba / abajo (null si no hay)
 */
export function cusum(xs, { media, sigma, k = 0.5, h = 5 }) {
  const v = Array.isArray(xs) ? xs.map(Number) : [];
  const cAlto = []; const cBajo = [];
  let ca = 0; let cb = 0; let alto = null; let bajo = null;
  const sg = sigma > 0 ? sigma : 1e-9;
  v.forEach((x, i) => {
    if (!Number.isFinite(x)) { cAlto.push(ca); cBajo.push(cb); return; }
    const z = (x - media) / sg;
    ca = Math.max(0, ca + z - k);
    cb = Math.max(0, cb - z - k);
    cAlto.push(ca); cBajo.push(cb);
    if (alto === null && ca > h) alto = i;
    if (bajo === null && cb > h) bajo = i;
  });
  return { alto, bajo, cAlto, cBajo };
}

/**
 * Generador pseudoaleatorio con semilla (mulberry32, dominio público) para
 * pruebas y backtests reproducibles.
 * @param {number} semilla
 * @returns {() => number}
 */
export function aleatorioConSemilla(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Normal estándar con Box-Muller sobre un generador uniforme.
 * @param {() => number} rnd
 * @returns {number}
 */
export function normalAleatoria(rnd) {
  const u = Math.max(rnd(), 1e-12);
  const v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
