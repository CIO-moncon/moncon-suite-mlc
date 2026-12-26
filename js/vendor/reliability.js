/*!
 * @opexcg/reliability 0.1.0 — https://github.com/Opex-Technologies-Pte-Ltd/reliability
 * Commit 9552011eaf4666f2a79451aee828d8a2a1637ac0 (2026-11-15), compilado a ESM con esbuild sin cambios.
 * Copyright 2026 Opex Technologies Pte. Ltd. Licencia Apache-2.0 (ver reliability.LICENSE y reliability.NOTICE).
 */
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// ../../../tmp/rel/src/src/errors.ts
var ReliabilityError = class extends Error {
  constructor(code, message) {
    super(message);
    __publicField(this, "code");
    this.name = "ReliabilityError";
    this.code = code;
  }
};
function assertFinite(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ReliabilityError("INVALID_INPUT", `${name} must be a finite number, got ${value}`);
  }
}
function assertNonNegative(value, name) {
  assertFinite(value, name);
  if (value < 0) {
    throw new ReliabilityError("INVALID_INPUT", `${name} must be >= 0, got ${value}`);
  }
}

// ../../../tmp/rel/src/src/special.ts
var LANCZOS_G = 7;
var LANCZOS_COEF = [
  0.9999999999998099,
  676.5203681218851,
  -1259.1392167224028,
  771.3234287776531,
  -176.6150291621406,
  12.507343278686905,
  -0.13857109526572012,
  9984369578019572e-21,
  15056327351493116e-23
];
var HALF_LN_2PI = 0.5 * Math.log(2 * Math.PI);
function gamma(z) {
  if (z < 0.5) {
    return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  }
  const zm = z - 1;
  let x = LANCZOS_COEF[0];
  for (let i = 1; i < LANCZOS_G + 2; i++) x += LANCZOS_COEF[i] / (zm + i);
  const t = zm + LANCZOS_G + 0.5;
  return Math.sqrt(2 * Math.PI) * t ** (zm + 0.5) * Math.exp(-t) * x;
}
function lnGamma(z) {
  if (!(z > 0)) {
    throw new ReliabilityError("INVALID_INPUT", `lnGamma is defined here for z > 0, got ${z}`);
  }
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  }
  const zm = z - 1;
  let x = LANCZOS_COEF[0];
  for (let i = 1; i < LANCZOS_G + 2; i++) x += LANCZOS_COEF[i] / (zm + i);
  const t = zm + LANCZOS_G + 0.5;
  return HALF_LN_2PI + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}
function betaContinuedFraction(a, b, x) {
  const MAXIT = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
function incompleteBeta(a, b, x) {
  if (!(a > 0) || !(b > 0)) {
    throw new ReliabilityError("INVALID_PARAMETER", `incompleteBeta needs a, b > 0 (got ${a}, ${b})`);
  }
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) return bt * betaContinuedFraction(a, b, x) / a;
  return 1 - bt * betaContinuedFraction(b, a, 1 - x) / b;
}
function fCdf(x, d1, d2) {
  if (x <= 0) return 0;
  return incompleteBeta(d1 / 2, d2 / 2, d1 * x / (d1 * x + d2));
}
function fQuantile(d1, d2, p) {
  if (!(d1 > 0) || !(d2 > 0) || !(p > 0) || !(p < 1)) return NaN;
  const cdf = (x) => fCdf(x, d1, d2);
  let hi = 1;
  while (cdf(hi) < p && hi < 1e12) hi *= 2;
  let lo = 0;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (cdf(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
function normalQuantile(p) {
  assertFinite(p, "p");
  if (!(p > 0 && p < 1)) {
    throw new ReliabilityError("INVALID_INPUT", `normalQuantile needs 0 < p < 1, got ${p}`);
  }
  const q = p - 0.5;
  if (Math.abs(q) <= 0.425) {
    const r2 = 0.180625 - q * q;
    return q * (((((((r2 * 2509.0809287301227 + 33430.57558358813) * r2 + 67265.7709270087) * r2 + 45921.95393154987) * r2 + 13731.69376550946) * r2 + 1971.5909503065513) * r2 + 133.14166789178438) * r2 + 3.3871328727963665) / (((((((r2 * 5226.495278852546 + 28729.085735721943) * r2 + 39307.89580009271) * r2 + 21213.794301586597) * r2 + 5394.196021424751) * r2 + 687.1870074920579) * r2 + 42.31333070160091) * r2 + 1);
  }
  let r = q < 0 ? p : 1 - p;
  r = Math.sqrt(-Math.log(r));
  let val;
  if (r <= 5) {
    r -= 1.6;
    val = (((((((r * 7745450142783414e-19 + 0.022723844989269184) * r + 0.2417807251774506) * r + 1.2704582524523684) * r + 3.6478483247632045) * r + 5.769497221460691) * r + 4.630337846156546) * r + 1.4234371107496835) / (((((((r * 10507500716444169e-25 + 5475938084995345e-19) * r + 0.015198666563616457) * r + 0.14810397642748008) * r + 0.6897673349851) * r + 1.6763848301838038) * r + 2.053191626637759) * r + 1);
  } else {
    r -= 5;
    val = (((((((r * 20103343992922881e-23 + 27115555687434876e-21) * r + 0.0012426609473880784) * r + 0.026532189526576124) * r + 0.29656057182850487) * r + 1.7848265399172913) * r + 5.463784911164114) * r + 6.657904643501103) / (((((((r * 20442631033899397e-31 + 1421511758316446e-22) * r + 18463183175100548e-21) * r + 7868691311456133e-19) * r + 0.014875361290850615) * r + 0.1369298809227358) * r + 0.599832206555888) * r + 1);
  }
  return q < 0 ? -val : val;
}
function empiricalQuantile(values, q) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * Math.min(Math.max(q, 0), 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// ../../../tmp/rel/src/src/weibull.ts
function assertWeibull(params) {
  if (!params || !(params.shape > 0) || !Number.isFinite(params.shape)) {
    throw new ReliabilityError("INVALID_PARAMETER", `Weibull shape must be a finite number > 0, got ${params?.shape}`);
  }
  if (!(params.scale > 0) || !Number.isFinite(params.scale)) {
    throw new ReliabilityError("INVALID_PARAMETER", `Weibull scale must be a finite number > 0, got ${params.scale}`);
  }
}
function weibullPdf(params, hours) {
  assertWeibull(params);
  assertNonNegative(hours, "hours");
  const { shape: b, scale: e } = params;
  return b / e * (hours / e) ** (b - 1) * Math.exp(-((hours / e) ** b));
}
function weibullCdf(params, hours) {
  assertWeibull(params);
  assertNonNegative(hours, "hours");
  return -Math.expm1(-((hours / params.scale) ** params.shape));
}
function weibullReliability(params, hours) {
  assertWeibull(params);
  assertNonNegative(hours, "hours");
  return Math.exp(-((hours / params.scale) ** params.shape));
}
function weibullHazard(params, hours) {
  assertWeibull(params);
  assertNonNegative(hours, "hours");
  const { shape: b, scale: e } = params;
  return b / e * (hours / e) ** (b - 1);
}
function weibullMean(params) {
  assertWeibull(params);
  return params.scale * gamma(1 + 1 / params.shape);
}
function weibullQuantile(params, probability) {
  assertWeibull(params);
  assertFinite(probability, "probability");
  if (!(probability > 0 && probability < 1)) {
    throw new ReliabilityError("INVALID_INPUT", `probability must be in (0, 1), got ${probability}`);
  }
  return params.scale * (-Math.log1p(-probability)) ** (1 / params.shape);
}
function bLife(params, percent) {
  assertFinite(percent, "percent");
  if (!(percent > 0 && percent < 100)) {
    throw new ReliabilityError("INVALID_INPUT", `percent must be in (0, 100), got ${percent}`);
  }
  return weibullQuantile(params, percent / 100);
}
function conditionalReliability(params, ageHours, missionHours) {
  assertWeibull(params);
  assertNonNegative(ageHours, "ageHours");
  assertNonNegative(missionHours, "missionHours");
  const { shape: b, scale: e } = params;
  return Math.exp((ageHours / e) ** b - ((ageHours + missionHours) / e) ** b);
}
function remainingUsefulLife(model, ageHours, options = {}) {
  assertWeibull(model);
  assertNonNegative(ageHours, "ageHours");
  const z = zForConfidence(options.confidence ?? 0.9);
  const { shape: b, scale: e } = model;
  const ratio = ageHours / e;
  const u = ratio > 0 ? ratio ** b : 0;
  const w = Math.LN2 + u;
  const t = e * w ** (1 / b);
  const medianHours = Math.max(0, t - ageHours);
  const cov = model.covariance;
  if (!cov) return { medianHours, interval: null };
  const gEta = 1 - u / w;
  const gBeta = -Math.log(w) / b + (u > 0 ? u * Math.log(ratio) / w : 0);
  const variance = gEta * gEta * cov[0][0] + 2 * gEta * gBeta * cov[0][1] + gBeta * gBeta * cov[1][1];
  if (!Number.isFinite(variance) || variance < 0) return { medianHours, interval: null };
  const se = Math.sqrt(variance);
  const lnT = Math.log(Math.max(t, Number.MIN_VALUE));
  return {
    medianHours,
    interval: {
      lowerHours: Math.max(0, Math.exp(lnT - z * se) - ageHours),
      upperHours: Math.max(0, Math.exp(lnT + z * se) - ageHours)
    }
  };
}
function zForConfidence(confidence) {
  assertFinite(confidence, "confidence");
  if (!(confidence > 0 && confidence < 1)) {
    throw new ReliabilityError("INVALID_INPUT", `confidence must be in (0, 1), got ${confidence}`);
  }
  return normalQuantile(0.5 + confidence / 2);
}

// ../../../tmp/rel/src/src/fit.ts
function normalise(data) {
  if (!Array.isArray(data)) {
    throw new ReliabilityError("INVALID_INPUT", "life data must be an array");
  }
  return data.map((d, i) => {
    const ev = typeof d === "number" ? { hours: d, failed: true } : d;
    if (!ev || typeof ev.hours !== "number" || !Number.isFinite(ev.hours) || ev.hours < 0) {
      throw new ReliabilityError(
        "INVALID_INPUT",
        `life data[${i}].hours must be a finite number >= 0, got ${ev?.hours}`
      );
    }
    return { hours: ev.hours, failed: ev.failed === true };
  });
}
function fitWeibull(data, options = {}) {
  const events = normalise(data);
  const minFailures = Math.max(2, options.minFailures ?? 2);
  const failures = events.filter((e) => e.failed).length;
  if (failures < minFailures) return null;
  const method = options.method ?? "mrr";
  if (method === "mrr") return fitMrr(events, failures);
  if (method === "mle") return fitMle(events, failures);
  throw new ReliabilityError("INVALID_INPUT", `unknown fit method '${String(method)}'`);
}
function medianRanks(data) {
  return rankPoints(normalise(data));
}
function rankPoints(events) {
  const sorted = [...events].sort(
    (a, b) => a.hours - b.hours || (a.failed === b.failed ? 0 : a.failed ? -1 : 1)
  );
  const n = sorted.length;
  const points = [];
  let mon = 0;
  for (let i = 0; i < n; i++) {
    const ev = sorted[i];
    if (!ev.failed) continue;
    const reverseRank = n - i;
    mon += (n + 1 - mon) / (1 + reverseRank);
    points.push({ hours: ev.hours, adjustedRank: mon, medianRank: (mon - 0.3) / (n + 0.4) });
  }
  return points;
}
function rankRegressionCovariance(shape, failures) {
  if (!(shape > 0) || !(failures >= 1)) {
    throw new ReliabilityError("INVALID_INPUT", "rankRegressionCovariance needs shape > 0 and failures >= 1");
  }
  let varLnEta = 0;
  for (let k = 1; k <= failures; k++) varLnEta += 1 / (k * k);
  varLnEta /= shape * shape;
  return [
    [varLnEta, 0],
    [0, 1 / failures]
  ];
}
function fitMrr(events, failures) {
  const all = rankPoints(events);
  const points = [];
  const xs = [];
  const ys = [];
  for (const p of all) {
    if (!(p.medianRank > 0 && p.medianRank < 1) || !(p.hours > 0)) continue;
    const x = Math.log(p.hours);
    const y = Math.log(-Math.log(1 - p.medianRank));
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    xs.push(x);
    ys.push(y);
    points.push(p);
  }
  if (xs.length < 2) return null;
  const fit = ordinaryLeastSquares(xs, ys);
  if (!fit || !Number.isFinite(fit.slope) || fit.slope <= 0) return null;
  const shape = fit.slope;
  const scale = Math.exp(-fit.intercept / fit.slope);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  return {
    method: "mrr",
    shape,
    scale,
    failures,
    suspensions: events.length - failures,
    rSquared: fit.rSquared,
    logLikelihood: logLikelihood(events, shape, scale),
    covariance: rankRegressionCovariance(shape, failures),
    points
  };
}
function ordinaryLeastSquares(x, y) {
  const n = x.length;
  if (n < 2) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i];
    sumY += y[i];
    sumXY += x[i] * y[i];
    sumX2 += x[i] * x[i];
  }
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return null;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const meanY = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    ssTot += (y[i] - meanY) ** 2;
    ssRes += (y[i] - (slope * x[i] + intercept)) ** 2;
  }
  return { slope, intercept, rSquared: ssTot > 0 ? 1 - ssRes / ssTot : 0 };
}
function logLikelihood(events, shape, scale) {
  let ll = 0;
  for (const e of events) {
    const z = e.hours / scale;
    if (e.failed) ll += Math.log(shape / scale) + (shape - 1) * Math.log(z);
    ll -= z ** shape;
  }
  return Number.isFinite(ll) ? ll : null;
}
function fitMle(events, failures) {
  if (events.some((e) => e.failed && e.hours === 0)) {
    throw new ReliabilityError("INVALID_INPUT", "MLE needs failure times > 0");
  }
  const used = events.filter((e) => e.hours > 0);
  const tMax = Math.max(...used.map((e) => e.hours));
  const lnT = used.map((e) => Math.log(e.hours / tMax));
  const failed = used.map((e) => e.failed);
  const r = failures;
  let meanLnFail = 0;
  for (let i = 0; i < lnT.length; i++) if (failed[i]) meanLnFail += lnT[i];
  meanLnFail /= r;
  const g = (beta) => {
    let s02 = 0;
    let s1 = 0;
    for (const l of lnT) {
      const w = Math.exp(beta * l);
      s02 += w;
      s1 += w * l;
    }
    return s1 / s02 - 1 / beta - meanLnFail;
  };
  let lo = 1e-3;
  let hi = 1;
  while (g(lo) > 0) {
    lo /= 10;
    if (lo < 1e-12) return null;
  }
  while (g(hi) < 0) {
    hi *= 2;
    if (hi > 1e4) return null;
  }
  let lnLo = Math.log(lo);
  let lnHi = Math.log(hi);
  for (let i = 0; i < 200 && lnHi - lnLo > 1e-14; i++) {
    const mid = (lnLo + lnHi) / 2;
    if (g(Math.exp(mid)) < 0) lnLo = mid;
    else lnHi = mid;
  }
  const shape = Math.exp((lnLo + lnHi) / 2);
  let s0 = 0;
  for (const l of lnT) s0 += Math.exp(shape * l);
  const scale = tMax * (s0 / r) ** (1 / shape);
  if (!Number.isFinite(shape) || !Number.isFinite(scale) || scale <= 0) return null;
  return {
    method: "mle",
    shape,
    scale,
    failures,
    suspensions: events.length - failures,
    rSquared: null,
    logLikelihood: logLikelihood(events, shape, scale),
    covariance: mleCovariance(used, shape, scale),
    points: []
  };
}
function mleCovariance(events, shape, scale) {
  const lnEta = Math.log(scale);
  let r = 0;
  let sumU = 0;
  let sumZU = 0;
  let sumZ2U = 0;
  let sumZf = 0;
  for (const e of events) {
    const z = Math.log(e.hours) - lnEta;
    const u = Math.exp(shape * z);
    sumU += u;
    sumZU += z * u;
    sumZ2U += z * z * u;
    if (e.failed) {
      r++;
      sumZf += z;
    }
  }
  const b = shape;
  const iaa = b * b * sumU;
  const iab = -b * (sumU - r) - b * b * sumZU;
  const ibb = -b * sumZf + b * sumZU + b * b * sumZ2U;
  const det = iaa * ibb - iab * iab;
  if (!(det > 0) || !Number.isFinite(det)) return null;
  return [
    [ibb / det, -iab / det],
    [-iab / det, iaa / det]
  ];
}

// ../../../tmp/rel/src/src/proportional-hazards.ts
var MAX_NEWTON_ITERS = 100;
var STEP_TOL = 1e-8;
var NLL_TOL = 1e-10;
var BOUND_LN_ETA = 25;
var BOUND_LN_P = 5;
var BOUND_GAMMA = 40;
function fitWeibullPh(samples, covariateNames, options = {}) {
  const k = covariateNames.length;
  if (k === 0) throw new ReliabilityError("INVALID_INPUT", "at least one covariate name is required");
  samples.forEach((s, i) => {
    if (!(s.hours > 0) || !Number.isFinite(s.hours)) {
      throw new ReliabilityError("INVALID_INPUT", `samples[${i}].hours must be a finite number > 0`);
    }
    const start = s.startHours ?? 0;
    if (!(start >= 0) || start >= s.hours) {
      throw new ReliabilityError("INVALID_INPUT", `samples[${i}].startHours must be in [0, hours)`);
    }
    if (!Array.isArray(s.x) || s.x.length !== k) {
      throw new ReliabilityError("DIMENSION_MISMATCH", `samples[${i}].x must have ${k} values`);
    }
    if (s.x.some((v) => !Number.isFinite(v))) {
      throw new ReliabilityError("INVALID_INPUT", `samples[${i}].x must be finite numbers`);
    }
  });
  if (samples.length < 2) return null;
  const failures = samples.filter((s) => s.failed).length;
  if (failures < Math.max(1, options.minFailures ?? 5)) return null;
  const means = new Array(k).fill(0);
  const stds = new Array(k).fill(1);
  for (let j = 0; j < k; j++) {
    const col = samples.map((s) => s.x[j]);
    means[j] = col.reduce((a, b) => a + b, 0) / col.length;
    const varj = col.reduce((a, b) => a + (b - means[j]) ** 2, 0) / (col.length - 1);
    stds[j] = Math.max(Math.sqrt(Math.max(varj, 0)), 1e-9);
  }
  const xs = samples.map((s) => s.x.map((v, j) => (v - means[j]) / stds[j]));
  const nll = (theta2) => {
    const a = theta2[0];
    const b = theta2[1];
    if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.POSITIVE_INFINITY;
    if (Math.abs(a) > BOUND_LN_ETA || Math.abs(b) > BOUND_LN_P) return 1e15;
    const gamma3 = theta2.slice(2);
    if (gamma3.some((g) => !Number.isFinite(g) || Math.abs(g) > BOUND_GAMMA)) return 1e15;
    const p = Math.exp(b);
    let total = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const lnd = Math.log(s.hours) - a;
      let z = 0;
      for (let j = 0; j < k; j++) z += gamma3[j] * xs[i][j];
      const hEnd = Math.exp(p * lnd + z);
      if (!Number.isFinite(hEnd)) return 1e15;
      const start = s.startHours ?? 0;
      const hStart = start > 0 ? Math.exp(p * (Math.log(start) - a) + z) : 0;
      total += hEnd - hStart;
      if (s.failed) total += -b + a - (p - 1) * lnd - z;
    }
    return Number.isFinite(total) ? total : 1e15;
  };
  const sortedHours = samples.map((s) => s.hours).sort((m, n) => m - n);
  const mid = sortedHours[Math.floor(sortedHours.length / 2)];
  const warm = options.warmStart;
  const theta0 = [
    Math.log(Math.max(warm?.baseScale ?? mid, 1e-9)),
    Math.log(Math.max(warm?.shape ?? 1, 1e-6)),
    ...new Array(k).fill(0)
  ];
  const solved = newtonSolve(nll, theta0);
  if (!solved) return null;
  const { theta, iterations, converged } = solved;
  const gamma2 = theta.slice(2);
  const hess = fdHessian(nll, theta);
  const cov = hess ? invertMatrix(hess) : null;
  const coefSe = cov ? gamma2.map((_, j) => {
    const v = cov[j + 2]?.[j + 2];
    return v != null && v >= 0 ? Math.sqrt(v) : null;
  }) : gamma2.map(() => null);
  return {
    shape: Math.exp(theta[1]),
    baseScale: Math.exp(theta[0]),
    coef: gamma2,
    coefSe,
    covariateNames: [...covariateNames],
    covariateMeans: means,
    covariateStdDevs: stds,
    hazardRatios: gamma2.map((g) => Math.exp(g)),
    logLik: -solved.nll,
    iterations,
    converged,
    failures,
    // Lives, not pieces: a split life is still one failed or censored unit.
    suspensions: new Set(samples.map((s, i) => s.group ?? `__${i}`)).size - failures,
    cov
  };
}
function checkX(fit, rawX) {
  if (rawX.length !== fit.coef.length) {
    throw new ReliabilityError(
      "DIMENSION_MISMATCH",
      `expected ${fit.coef.length} covariate values, got ${rawX.length}`
    );
  }
}
function weibullPhLinearPredictor(fit, rawX) {
  checkX(fit, rawX);
  let z = 0;
  for (let j = 0; j < rawX.length; j++) {
    z += fit.coef[j] * (rawX[j] - fit.covariateMeans[j]) / fit.covariateStdDevs[j];
  }
  return z;
}
function weibullPhScale(fit, rawX) {
  return fit.baseScale * Math.exp(-weibullPhLinearPredictor(fit, rawX) / fit.shape);
}
function weibullPhRemainingLife(fit, rawX, ageHours, options = {}) {
  assertNonNegative(ageHours, "ageHours");
  const zScore = zForConfidence(options.confidence ?? 0.9);
  const z = weibullPhLinearPredictor(fit, rawX);
  const p = fit.shape;
  const eta = fit.baseScale * Math.exp(-z / p);
  const L = Math.log(Math.max(ageHours, Number.MIN_VALUE)) - Math.log(eta);
  const u = Math.exp(p * L);
  const w = Math.LN2 + u;
  const t = eta * Math.pow(w, 1 / p);
  const medianHours = Math.max(0, t - ageHours);
  if (!fit.cov) return { medianHours, interval: null };
  const xs = rawX.map((v, j) => (v - fit.covariateMeans[j]) / fit.covariateStdDevs[j]);
  const g = new Array(2 + fit.coef.length).fill(0);
  g[0] = 1 - u / w;
  g[1] = (z - Math.log(w)) / p + (u > 0 ? u * (L - z / p) / w : 0);
  for (let j = 0; j < xs.length; j++) g[j + 2] = -(xs[j] / p) * (1 - u / w);
  let variance = 0;
  for (let i = 0; i < g.length; i++) {
    for (let j = 0; j < g.length; j++) variance += g[i] * g[j] * (fit.cov[i]?.[j] ?? 0);
  }
  if (!Number.isFinite(variance) || variance < 0) return { medianHours, interval: null };
  const se = Math.sqrt(variance);
  const lnT = Math.log(Math.max(t, Number.MIN_VALUE));
  return {
    medianHours,
    interval: {
      lowerHours: Math.max(0, Math.exp(lnT - zScore * se) - ageHours),
      upperHours: Math.max(0, Math.exp(lnT + zScore * se) - ageHours)
    }
  };
}
function newtonSolve(f, theta0) {
  let theta = theta0.slice();
  let fTheta = f(theta);
  if (!Number.isFinite(fTheta)) return null;
  let converged = false;
  let iterations = 0;
  for (let it = 0; it < MAX_NEWTON_ITERS; it++) {
    iterations = it + 1;
    const grad = fdGradient(f, theta);
    const hess = fdHessian(f, theta);
    if (!grad || !hess) break;
    let step = null;
    const trace = hess.reduce((s, r, i) => s + (r[i] ?? 0), 0);
    const baseRidge = Math.max(trace * 1e-8, 1e-10);
    for (let tries = 0; tries < 12; tries++) {
      const add = tries === 0 ? 0 : baseRidge * 10 ** (tries - 1);
      const ridged = hess.map((row, i) => row.map((v, j) => i === j ? v + add : v));
      const d = solveLinear(
        ridged,
        grad.map((v) => -v)
      );
      if (d && d.every((v) => Number.isFinite(v))) {
        const slope2 = grad.reduce((s, v, i) => s + v * d[i], 0);
        if (slope2 < 0) {
          step = d;
          break;
        }
      }
    }
    if (!step) break;
    const dir = step;
    const slope = grad.reduce((s, v, i) => s + v * dir[i], 0);
    let t = 1;
    let next = f(theta.map((v, i) => v + t * dir[i]));
    while (t > 1 / 2 ** 30 && !(Number.isFinite(next) && next <= fTheta + 1e-4 * t * slope)) {
      t /= 2;
      next = f(theta.map((v, i) => v + t * dir[i]));
    }
    const maxStep = Math.max(...dir.map((v) => Math.abs(t * v)));
    theta = theta.map((v, i) => v + t * dir[i]);
    const fNext = next;
    if (maxStep < STEP_TOL || Math.abs(fTheta - fNext) < NLL_TOL) {
      fTheta = fNext;
      converged = true;
      break;
    }
    fTheta = fNext;
  }
  if (!Number.isFinite(fTheta)) return null;
  return { theta, nll: fTheta, iterations, converged };
}
function fdGradient(f, theta) {
  const g = [];
  for (let j = 0; j < theta.length; j++) {
    const h = 1e-6 * Math.max(1, Math.abs(theta[j]));
    const tp = theta.slice();
    const tm = theta.slice();
    tp[j] = tp[j] + h;
    tm[j] = tm[j] - h;
    const fp = f(tp);
    const fm = f(tm);
    if (!Number.isFinite(fp) || !Number.isFinite(fm)) return null;
    g.push((fp - fm) / (2 * h));
  }
  return g;
}
function fdHessian(f, theta) {
  const n = theta.length;
  const hess = [];
  for (let i = 0; i < n; i++) {
    const row = new Array(n).fill(0);
    const hi = 1e-4 * Math.max(1, Math.abs(theta[i]));
    for (let j = i; j < n; j++) {
      const hj = 1e-4 * Math.max(1, Math.abs(theta[j]));
      const tpp = theta.slice();
      const tpm = theta.slice();
      const tmp = theta.slice();
      const tmm = theta.slice();
      tpp[i] = tpp[i] + hi;
      tpp[j] = tpp[j] + hj;
      tpm[i] = tpm[i] + hi;
      tpm[j] = tpm[j] - hj;
      tmp[i] = tmp[i] - hi;
      tmp[j] = tmp[j] + hj;
      tmm[i] = tmm[i] - hi;
      tmm[j] = tmm[j] - hj;
      const v = (f(tpp) - f(tpm) - f(tmp) + f(tmm)) / (4 * hi * hj);
      if (!Number.isFinite(v)) return null;
      row[j] = v;
    }
    hess.push(row);
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) hess[i][j] = hess[j][i];
  }
  return hess;
}
function solveLinear(a, b) {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    }
    if (Math.abs(m[piv][col]) < 1e-14) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = col + 1; r < n; r++) {
      const factor = m[r][col] / m[col][col];
      for (let c = col; c <= n; c++) m[r][c] = m[r][c] - factor * m[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r][n];
    for (let c = r + 1; c < n; c++) s -= m[r][c] * x[c];
    x[r] = s / m[r][r];
  }
  return x;
}
function invertMatrix(a) {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    }
    if (Math.abs(m[piv][col]) < 1e-14) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    const pivot = m[col][col];
    for (let c = 0; c < 2 * n; c++) m[col][c] = m[col][c] / pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r][col];
      if (factor === 0) continue;
      for (let c = 0; c < 2 * n; c++) m[r][c] = m[r][c] - factor * m[col][c];
    }
  }
  return m.map((row) => row.slice(n));
}

// ../../../tmp/rel/src/src/model-comparison.ts
function compareSurvivalModels(cases, models) {
  return models.map((model) => {
    const preds = cases.map((c) => model.predict(c.ageHours, c.x));
    let concordant = 0;
    let comparable = 0;
    for (let i = 0; i < cases.length; i++) {
      if (preds[i] == null || !Number.isFinite(preds[i])) continue;
      for (let j = i + 1; j < cases.length; j++) {
        if (preds[j] == null || !Number.isFinite(preds[j])) continue;
        let early;
        let late;
        if (cases[i].failedWithinWindow && !cases[j].failedWithinWindow) {
          early = i;
          late = j;
        } else if (!cases[i].failedWithinWindow && cases[j].failedWithinWindow) {
          early = j;
          late = i;
        } else {
          continue;
        }
        if (cases[late].actualRemainingHours <= cases[early].actualRemainingHours) continue;
        comparable++;
        const dp = preds[early] - preds[late];
        if (Math.abs(dp) < 1e-12) concordant += 0.5;
        else if (dp < 0) concordant += 1;
      }
    }
    for (let i = 0; i < cases.length; i++) {
      if (!cases[i].failedWithinWindow || preds[i] == null) continue;
      for (let j = i + 1; j < cases.length; j++) {
        if (!cases[j].failedWithinWindow || preds[j] == null) continue;
        if (cases[i].actualRemainingHours === cases[j].actualRemainingHours) continue;
        const early = cases[i].actualRemainingHours < cases[j].actualRemainingHours ? i : j;
        const late = early === i ? j : i;
        comparable++;
        const dp = preds[early] - preds[late];
        if (Math.abs(dp) < 1e-12) concordant += 0.5;
        else if (dp < 0) concordant += 1;
      }
    }
    const errs = [];
    for (let i = 0; i < cases.length; i++) {
      if (!cases[i].failedWithinWindow || preds[i] == null) continue;
      const actual = Math.max(cases[i].actualRemainingHours, 1e-9);
      errs.push(Math.abs(preds[i] - cases[i].actualRemainingHours) / actual * 100);
    }
    errs.sort((m, n) => m - n);
    const median = errs.length === 0 ? null : errs.length % 2 === 1 ? errs[(errs.length - 1) / 2] : (errs[errs.length / 2 - 1] + errs[errs.length / 2]) / 2;
    return {
      name: model.name,
      concordance: comparable > 0 ? concordant / comparable : null,
      comparablePairs: comparable,
      medianAbsPctError: median,
      evaluatedFailures: errs.length
    };
  });
}
function weibullPhPredictor(fit) {
  return (age, x) => {
    if (x.length !== fit.coef.length || !(age >= 0) || !Number.isFinite(age)) return null;
    return weibullPhRemainingLife(fit, x, age).medianHours;
  };
}

// ../../../tmp/rel/src/src/metrics.ts
var MS_PER_HOUR = 36e5;
function meanTimeBetweenFailures(operatingHours, failures) {
  assertNonNegative(operatingHours, "operatingHours");
  assertNonNegative(failures, "failures");
  return failures > 0 ? operatingHours / failures : null;
}
function meanTimeToRepair(repairHours) {
  if (repairHours.length === 0) return null;
  let sum = 0;
  repairHours.forEach((h, i) => {
    assertNonNegative(h, `repairHours[${i}]`);
    sum += h;
  });
  return sum / repairHours.length;
}
function failureRate(failures, operatingHours) {
  assertNonNegative(failures, "failures");
  assertNonNegative(operatingHours, "operatingHours");
  return operatingHours > 0 ? failures / operatingHours : null;
}
function inherentAvailability(mtbfHours, mttrHours) {
  assertNonNegative(mtbfHours, "mtbfHours");
  assertNonNegative(mttrHours, "mttrHours");
  const total = mtbfHours + mttrHours;
  if (total === 0) throw new ReliabilityError("INVALID_INPUT", "MTBF and MTTR are both 0");
  return mtbfHours / total;
}
function toMs(t, name) {
  const ms = t instanceof Date ? t.getTime() : t;
  if (typeof ms !== "number" || !Number.isFinite(ms)) {
    throw new ReliabilityError("INVALID_INPUT", `${name} must be a finite timestamp`);
  }
  return ms;
}
function timeBetweenFailures(timestamps) {
  const ms = timestamps.map((t, i) => toMs(t, `timestamps[${i}]`)).sort((a, b) => a - b);
  const out = [];
  for (let i = 1; i < ms.length; i++) {
    const hours = (ms[i] - ms[i - 1]) / MS_PER_HOUR;
    if (hours > 0) out.push(hours);
  }
  return out;
}
function summarizeDowntime(events, window) {
  const ws = toMs(window.start, "window.start");
  const we = toMs(window.end, "window.end");
  if (!(we > ws)) throw new ReliabilityError("INVALID_INPUT", "window.end must be after window.start");
  const clipped = [];
  let failures = 0;
  let failureDowntimeMs = 0;
  events.forEach((ev, i) => {
    const s = toMs(ev.start, `events[${i}].start`);
    const e = ev.end == null ? we : toMs(ev.end, `events[${i}].end`);
    if (e < s) throw new ReliabilityError("INVALID_INPUT", `events[${i}] ends before it starts`);
    const cs = Math.max(s, ws);
    const ce = Math.min(e, we);
    if (s >= ws && s < we) {
      failures++;
      failureDowntimeMs += Math.max(0, ce - cs);
    }
    if (ce > cs) clipped.push([cs, ce]);
  });
  clipped.sort((a, b) => a[0] - b[0]);
  let downMs = 0;
  let curS = -Infinity;
  let curE = -Infinity;
  for (const [s, e] of clipped) {
    if (s > curE) {
      if (curE > curS) downMs += curE - curS;
      curS = s;
      curE = e;
    } else if (e > curE) {
      curE = e;
    }
  }
  if (curE > curS) downMs += curE - curS;
  const observedHours = (we - ws) / MS_PER_HOUR;
  const downtimeHours = downMs / MS_PER_HOUR;
  const uptimeHours = observedHours - downtimeHours;
  return {
    observedHours,
    downtimeHours,
    uptimeHours,
    failures,
    mtbfHours: failures > 0 ? uptimeHours / failures : null,
    mttrHours: failures > 0 ? failureDowntimeMs / MS_PER_HOUR / failures : null,
    availability: uptimeHours / observedHours
  };
}

// ../../../tmp/rel/src/src/pca.ts
var STD_FLOOR = 1e-9;
var EIGEN_FLOOR = 1e-12;
var JACOBI_SWEEPS = 50;
function hotellingT2Limit(k, n, confidence = 0.99) {
  if (!Number.isFinite(k) || !Number.isFinite(n) || k < 1 || n <= k + 1) return null;
  const f = fQuantile(k, n - k, confidence);
  if (!Number.isFinite(f) || f <= 0) return null;
  return k * (n - 1) * (n + 1) / (n * (n - k)) * f;
}
function isPcaAnomalous(model, score) {
  if (score.error > model.threshold) return true;
  return model.t2Threshold != null && score.t2 > model.t2Threshold;
}
function symmetricEigen(matrix) {
  const d = matrix.length;
  for (const row of matrix) {
    if (row.length !== d) throw new ReliabilityError("DIMENSION_MISMATCH", "matrix must be square");
  }
  const a = matrix.map((row) => [...row]);
  const v = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_2, j) => i === j ? 1 : 0));
  for (let sweep = 0; sweep < JACOBI_SWEEPS; sweep++) {
    let off = 0;
    for (let i = 0; i < d; i++) {
      for (let j = i + 1; j < d; j++) off += a[i][j] ** 2;
    }
    if (off < 1e-12) break;
    for (let p = 0; p < d - 1; p++) {
      for (let q = p + 1; q < d; q++) {
        const apq = a[p][q];
        if (Math.abs(apq) < 1e-12) continue;
        const app = a[p][p];
        const aqq = a[q][q];
        const theta = (aqq - app) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < d; k++) {
          if (k === p || k === q) continue;
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[p][k] = a[k][p];
          a[k][q] = s * akp + c * akq;
          a[q][k] = a[k][q];
        }
        a[p][p] = c * c * app - 2 * c * s * apq + s * s * aqq;
        a[q][q] = s * s * app + 2 * c * s * apq + c * c * aqq;
        a[p][q] = 0;
        a[q][p] = 0;
        for (let k = 0; k < d; k++) {
          const vkp = v[k][p];
          const vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  return { values: a.map((row, i) => row[i]), vectors: v };
}
function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
function trainPca(matrix, options = {}) {
  const minSamples = options.minSamples ?? 50;
  const varianceToKeep = options.varianceToKeep ?? 0.9;
  const n = matrix.length;
  if (n < Math.max(minSamples, 3)) return null;
  const d = matrix[0].length;
  if (d < 2) return null;
  matrix.forEach((row, i) => {
    if (row.length !== d) {
      throw new ReliabilityError("DIMENSION_MISMATCH", `row ${i} has ${row.length} values, expected ${d}`);
    }
    if (row.some((v) => !Number.isFinite(v))) {
      throw new ReliabilityError("INVALID_INPUT", `row ${i} contains a non-finite value`);
    }
  });
  const means = Array.from({ length: d }, (_, j) => matrix.reduce((s, r) => s + r[j], 0) / n);
  const stdDevs = Array.from({ length: d }, (_, j) => {
    const variance = matrix.reduce((s, r) => s + (r[j] - means[j]) ** 2, 0) / (n - 1);
    return Math.max(Math.sqrt(variance), STD_FLOOR);
  });
  const z = matrix.map((row) => row.map((v, j) => (v - means[j]) / stdDevs[j]));
  const cov = Array.from({ length: d }, () => new Array(d).fill(0));
  for (let i = 0; i < d; i++) {
    for (let j = i; j < d; j++) {
      let s = 0;
      for (const row of z) s += row[i] * row[j];
      cov[i][j] = s / (n - 1);
      cov[j][i] = cov[i][j];
    }
  }
  const { values, vectors } = symmetricEigen(cov);
  const order = values.map((value, idx) => ({ value, idx })).sort((a, b) => b.value - a.value);
  const eigenvalues = order.map((e) => e.value);
  const totalVariance = eigenvalues.reduce((s, v) => s + Math.max(v, 0), 0);
  let retained = 1;
  let cumulative = 0;
  const maxK = Math.max(1, d - 1);
  for (let k = 1; k <= maxK && retained < maxK; k++) {
    cumulative += Math.max(eigenvalues[k - 1], 0);
    retained = k;
    if (totalVariance > 0 && cumulative / totalVariance >= varianceToKeep) break;
  }
  const components = order.slice(0, retained).map((e) => vectors.map((row) => row[e.idx]));
  const errors = z.map((row) => {
    const hat = reconstructZ(components, row);
    let err = 0;
    for (let i = 0; i < row.length; i++) err += (row[i] - hat[i]) ** 2;
    return err;
  });
  const errorMean = errors.reduce((s, v) => s + v, 0) / errors.length;
  const errorVar = errors.reduce((s, v) => s + (v - errorMean) ** 2, 0) / Math.max(1, errors.length - 1);
  return {
    dim: d,
    means,
    stdDevs,
    components,
    eigenvalues,
    retained,
    sampleCount: n,
    errorMean,
    errorStd: Math.sqrt(errorVar),
    threshold: empiricalQuantile(errors, options.speQuantile ?? 0.99),
    t2Threshold: hotellingT2Limit(retained, n, options.t2Confidence ?? 0.99)
  };
}
function reconstructZ(components, zRow) {
  const hat = new Array(zRow.length).fill(0);
  for (const component of components) {
    const w = dot(zRow, component);
    for (let i = 0; i < hat.length; i++) hat[i] = hat[i] + w * component[i];
  }
  return hat;
}
function scorePca(model, vector) {
  if (vector.length !== model.dim) return null;
  const zRow = vector.map((v, j) => (v - model.means[j]) / model.stdDevs[j]);
  const hat = reconstructZ(model.components, zRow);
  const reconstruction = hat.map((z, j) => model.means[j] + z * model.stdDevs[j]);
  let error = 0;
  const contributors = zRow.map((z, i) => {
    const residual = (z - hat[i]) ** 2;
    error += residual;
    return { index: i, contribution: residual };
  });
  contributors.sort((a, b) => b.contribution - a.contribution);
  const inverseEigen = model.components.map((_, i) => 1 / Math.max(model.eigenvalues[i] ?? 0, EIGEN_FLOOR));
  let t2 = 0;
  for (let i = 0; i < model.components.length; i++) {
    const w = dot(zRow, model.components[i]);
    t2 += w * w * inverseEigen[i];
  }
  const t2Contributors = zRow.map((z, j) => {
    let weight = 0;
    for (let i = 0; i < model.components.length; i++) {
      weight += model.components[i][j] ** 2 * inverseEigen[i];
    }
    return { index: j, contribution: z * z * weight };
  });
  t2Contributors.sort((a, b) => b.contribution - a.contribution);
  return { error, reconstruction, contributors, t2, t2Contributors };
}
export {
  ReliabilityError,
  bLife,
  compareSurvivalModels,
  conditionalReliability,
  empiricalQuantile,
  fCdf,
  fQuantile,
  failureRate,
  fitWeibull,
  fitWeibullPh,
  gamma,
  hotellingT2Limit,
  incompleteBeta,
  inherentAvailability,
  isPcaAnomalous,
  lnGamma,
  meanTimeBetweenFailures,
  meanTimeToRepair,
  medianRanks,
  normalQuantile,
  rankRegressionCovariance,
  remainingUsefulLife,
  scorePca,
  summarizeDowntime,
  symmetricEigen,
  timeBetweenFailures,
  trainPca,
  weibullCdf,
  weibullHazard,
  weibullMean,
  weibullPdf,
  weibullPhLinearPredictor,
  weibullPhPredictor,
  weibullPhRemainingLife,
  weibullPhScale,
  weibullQuantile,
  weibullReliability
};
