// @ts-check
// ============================================================================
// rul-robusto-core.js — RUL con segmento vigente, selección de modelo e
// intervalo de predicción (módulo puro, sin DOM ni Firebase)
// ----------------------------------------------------------------------------
// Qué cambia respecto de calcularRul (js/decision-rul.js, que sigue igual por
// la paridad con scripts/rul_compartido.py):
//   1. Solo usa el SEGMENTO VIGENTE: desde el último corte (intervención
//      registrada, cambio de aceite o una bajada brusca detectada con PELT).
//      Antes la regresión mezclaba la serie vieja con la nueva.
//   2. Limpia la serie: descarta lecturas con el equipo detenido (umbral) y
//      atípicos aislados (Hampel) antes de ajustar.
//   3. Ajusta lineal, exponencial y dos tramos continuos, y elige por AICc.
//   4. Entrega P10 / P50 / P90 desde el intervalo de predicción (t-Student)
//      de la recta (o del log en el exponencial).
//   5. Si no hay datos para afirmar nada (pocos puntos, R² bajo, pendiente no
//      significativa o proyección muy lejos de lo medido) dice
//      «datos insuficientes» en vez de inventar un número.
// ============================================================================

import {
  mediana, picosAislados, pelt, regresionLineal, semianchoPrediccion, aicc, ajusteDosTramos, cuantilT
} from './estadistica-robusta-core.js?v=2026-12-31m1';

const DIA = 86400000;

/** Criterios por defecto (documentados en docs/motores-analisis.md). */
export const CRITERIOS_RUL = Object.freeze({
  minPuntos: 5,
  minR2: 0.6,
  /** t de la pendiente mínima para decir que sube (≈ 90 % unilateral). */
  minTPendiente: 1.4,
  /** La proyección P50 no puede ir más allá de este múltiplo del tramo medido. */
  maxExtrapolacion: 3,
  confianza: 0.8,
  /** Bajada que se considera un reinicio (mediana después / antes). */
  razonBajada: 0.7,
  horizonteDias: 3650,
  /** (P90 − P10) / P50 máximo para publicar un plazo. */
  maxAnchoRelativo: 3
});

/**
 * @typedef {Object} ResultadoRulRobusto
 * @property {'ok'|'superado'|'estable'|'insuficiente'} estado
 * @property {number|null} dias      P50 desde hoy (0 si superado)
 * @property {number|null} p10       días desde hoy (más pesimista)
 * @property {number|null} p90       días desde hoy (null = más allá del horizonte)
 * @property {''|'lineal'|'exponencial'|'tramos'} modelo
 * @property {number|null} r2
 * @property {number} n              puntos del segmento vigente usados
 * @property {number} descartados    detenido + atípicos
 * @property {number|null} desdeMs   inicio del segmento vigente
 * @property {string} motivoCorte    '' | 'registro' | 'bajada detectada' | origenCortes
 * @property {number|null} pendienteDia  unidad/día (lineal) en el último tramo
 * @property {number|null} ultimo
 * @property {number} umbral
 * @property {number} antiguedad     días desde la última medición
 * @property {'alta'|'media'|'baja'|''} confianza
 * @property {string} motivo         explicación legible
 * @property {boolean} [lejano]      estable porque el cruce queda fuera del horizonte respaldado
 */

/**
 * Bajadas bruscas de nivel (posibles intervenciones) con PELT sobre el log.
 * @param {Array<{ms:number, val:number}>} pts  ordenados, valores > 0
 * @param {{razon?:number, minTramo?:number}} [o]
 * @returns {Array<{idx:number, ms:number, razon:number}>}  idx = primer punto del tramo nuevo
 */
export function bajadasDetectadas(pts, { razon = CRITERIOS_RUL.razonBajada, minTramo = 2 } = {}) {
  const pos = pts.filter((p) => p.val > 0);
  if (pos.length < 2 * minTramo) return [];
  const logs = pos.map((p) => Math.log(p.val));
  const cortes = pelt(logs, { minTramo });
  const out = [];
  let ini = 0;
  cortes.forEach((c, i) => {
    const fin = i + 1 < cortes.length ? cortes[i + 1] : pos.length;
    const antes = mediana(pos.slice(Math.max(ini, c - 3), c).map((p) => p.val));
    const despues = mediana(pos.slice(c, Math.min(fin, c + 3)).map((p) => p.val));
    const salto = pos[c].val / pos[c - 1].val;
    if (antes && despues && despues / antes <= razon && salto <= razon) out.push({ idx: pts.indexOf(pos[c]), ms: pos[c].ms, razon: despues / antes });
    ini = c;
  });
  return out;
}

/**
 * Prepara la serie: ordena, descarta detenidos y atípicos, y corta en el
 * último reinicio (registrado o detectado).
 * @param {Array<{ms:number, val:number}>} ptsRaw
 * @param {{cortesMs?:number[], umbralDetenido?:number|null, detectarBajadas?:boolean, origenCortes?:string}} [o]
 */
export function segmentoVigente(ptsRaw, { cortesMs = [], umbralDetenido = null, detectarBajadas = true, origenCortes = 'registro' } = {}) {
  const ord = (Array.isArray(ptsRaw) ? ptsRaw : [])
    .filter((p) => p && Number.isFinite(p.ms) && Number.isFinite(p.val))
    .sort((a, b) => a.ms - b.ms);
  let descartados = 0;
  let pts = ord;
  if (Number.isFinite(umbralDetenido)) {
    pts = ord.filter((p) => p.val >= /** @type {number} */ (umbralDetenido));
    descartados += ord.length - pts.length;
  }
  // Atípicos aislados (Hampel) ANTES de buscar bajadas: un pico seguido de una
  // lectura normal no es una intervención. El último punto se conserva si el
  // anterior también está alto (no es un pico aislado: es el estado actual).
  const marcas = picosAislados(pts.map((p) => p.val));
  const n0 = pts.length;
  if (n0 >= 2 && marcas[n0 - 1] && pts[n0 - 2].val > pts[n0 - 1].val * 0.8) marcas[n0 - 1] = false;
  const limpios = pts.filter((_, i) => !marcas[i]);
  descartados += pts.length - limpios.length;
  let desdeMs = null; let motivoCorte = '';
  const corteReg = (cortesMs || []).filter((c) => Number.isFinite(c)).sort((a, b) => a - b).pop();
  if (Number.isFinite(corteReg)) { desdeMs = corteReg; motivoCorte = origenCortes; }
  if (detectarBajadas) {
    const baj = bajadasDetectadas(limpios);
    const ult = baj[baj.length - 1];
    if (ult && (desdeMs === null || ult.ms > desdeMs)) { desdeMs = ult.ms; motivoCorte = 'bajada detectada'; }
  }
  const seg = desdeMs === null ? limpios : limpios.filter((p) => p.ms >= /** @type {number} */ (desdeMs));
  return { seg, descartados, desdeMs, motivoCorte, ultimoOperando: pts[pts.length - 1] || null };
}

/**
 * Primer x ≥ x0 (en días) en que f(x) ≥ umbral, buscando por pasos y luego bisección.
 * @param {(x:number)=>number} f
 * @param {number} x0
 * @param {number} umbral
 * @param {number} horizonte
 * @returns {number|null}
 */
function primerCruce(f, x0, umbral, horizonte) {
  if (f(x0) >= umbral) return x0;
  let paso = 1; let a = x0; let b = x0 + paso;
  while (b - x0 <= horizonte) {
    if (f(b) >= umbral) {
      for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) >= umbral) b = m; else a = m; }
      return b;
    }
    a = b; paso = Math.min(paso * 1.5, 30); b = a + paso;
  }
  return null;
}

/**
 * RUL robusto de una serie contra un umbral (sobre el umbral = falla).
 * @param {Object} o
 * @param {Array<{ms:number, val:number}>} o.pts
 * @param {number} o.umbral
 * @param {number} [o.ahora]
 * @param {number[]} [o.cortesMs]       reinicios registrados (intervención, cambio de aceite)
 * @param {number|null} [o.umbralDetenido]  lecturas bajo este valor = equipo detenido
 * @param {boolean} [o.detectarBajadas]
 * @param {string} [o.origenCortes]   cómo se nombra el corte en los textos ('registro', 'el cambio de aceite')
 * @param {Partial<Record<keyof typeof CRITERIOS_RUL, number>>} [o.criterios]
 * @returns {ResultadoRulRobusto}
 */
export function rulRobusto({ pts, umbral, ahora = Date.now(), cortesMs = [], umbralDetenido = null, detectarBajadas = true, criterios = {}, origenCortes = 'registro' }) {
  const C = { ...CRITERIOS_RUL, ...criterios };
  const u = Number(umbral);
  const prep = segmentoVigente(pts, { cortesMs, umbralDetenido, detectarBajadas, origenCortes });
  const seg = prep.seg;
  const n = seg.length;
  const ultimo = n ? seg[n - 1] : null;
  /** @type {ResultadoRulRobusto} */
  const base = {
    estado: 'insuficiente', dias: null, p10: null, p90: null, modelo: '', r2: null, n,
    descartados: prep.descartados, desdeMs: prep.desdeMs, motivoCorte: prep.motivoCorte,
    pendienteDia: null, ultimo: ultimo ? ultimo.val : null, umbral: u,
    antiguedad: ultimo ? Math.max(0, Math.round((ahora - ultimo.ms) / DIA)) : 0, confianza: '', motivo: ''
  };
  if (!Number.isFinite(u) || u <= 0) return { ...base, motivo: 'Sin límite para proyectar.' };
  if (!ultimo) return { ...base, motivo: 'Sin mediciones válidas en el segmento vigente.' };
  // Superado: la última lectura válida y la anterior sobre el límite (persistencia 2 de 2),
  // o la última muy sobre el límite (≥ 1,25×).
  const penult = n >= 2 ? seg[n - 2] : null;
  // Una lectura muy sobre el límite (≥ 1,25×) cuenta aunque Hampel la vea aislada.
  const uo = prep.ultimoOperando;
  if (uo && uo.ms > ultimo.ms && uo.val >= 1.25 * u) {
    return { ...base, estado: 'superado', dias: 0, p10: 0, p90: 0, ultimo: uo.val, confianza: 'media', motivo: `Última medición ${coma(redondear(uo.val))} muy sobre el límite ${coma(redondear(u))} (confirmar con otra medición).` };
  }
  if (ultimo.val > u && ((penult && penult.val > u) || ultimo.val >= 1.25 * u || n === 1)) {
    return { ...base, estado: 'superado', dias: 0, p10: 0, p90: 0, confianza: 'alta', motivo: `Última medición ${coma(redondear(ultimo.val))} sobre el límite ${coma(redondear(u))}.` };
  }
  if (n < C.minPuntos) {
    return { ...base, motivo: `Datos insuficientes: ${n} de ${C.minPuntos} mediciones mínimas en el segmento vigente${prep.motivoCorte ? ` (desde ${prep.motivoCorte})` : ''}.` };
  }
  const t0 = seg[0].ms;
  const xs = seg.map((p) => (p.ms - t0) / DIA);
  const ys = seg.map((p) => p.val);
  const xUlt = xs[n - 1];
  const xAhora = (ahora - t0) / DIA;
  const tramo = Math.max(xUlt - xs[0], 1);

  /** @type {Array<{modelo:'lineal'|'exponencial'|'tramos', aicc:number, r2:number, f:(x:number)=>number, banda:(x:number)=>number, pendiente:number, tPend:number, transform:(y:number)=>number}>} */
  const cands = [];
  const lin = regresionLineal(xs, ys);
  if (lin) {
    cands.push({
      modelo: 'lineal', aicc: aicc(lin.sse, n, 3), r2: lin.r2,
      f: (x) => lin.a + lin.b * x,
      banda: (x) => semianchoPrediccion(lin, x, C.confianza),
      pendiente: lin.b, tPend: lin.sb > 0 ? lin.b / lin.sb : (lin.b > 0 ? Infinity : 0), transform: (y) => y
    });
  }
  if (ys.every((y) => y > 0)) {
    const logs = ys.map(Math.log);
    const ex = regresionLineal(xs, logs);
    if (ex) {
      const sseOrig = ys.reduce((a, y, i) => a + (y - Math.exp(ex.a + ex.b * xs[i])) ** 2, 0);
      const ym = ys.reduce((a, y) => a + y, 0) / n;
      const sst = ys.reduce((a, y) => a + (y - ym) ** 2, 0);
      cands.push({
        modelo: 'exponencial', aicc: aicc(sseOrig, n, 3), r2: sst > 0 ? Math.max(0, 1 - sseOrig / sst) : 0,
        f: (x) => ex.a + ex.b * x,
        banda: (x) => semianchoPrediccion(ex, x, C.confianza),
        pendiente: ex.b, tPend: ex.sb > 0 ? ex.b / ex.sb : (ex.b > 0 ? Infinity : 0), transform: Math.log
      });
    }
  }
  if (n >= 7) {
    const dt = ajusteDosTramos(xs, ys, { minTramo: 3 });
    if (dt && dt.b2 > dt.b1) {
      // Intervalo con la recta del último tramo (puntos desde el quiebre).
      // Proyección con el último tramo (desde el quiebre): recta o exponencial,
      // la que mejor ajuste ese tramo (AICc sobre los mismos puntos).
      const xt = xs.slice(dt.idx); const yt = ys.slice(dt.idx);
      const ult = regresionLineal(xt, yt);
      const ultExp = yt.every((y) => y > 0) ? regresionLineal(xt, yt.map(Math.log)) : null;
      const sseExp = ultExp ? yt.reduce((a, y, i) => a + (y - Math.exp(ultExp.a + ultExp.b * xt[i])) ** 2, 0) : Infinity;
      const usaExp = Boolean(ultExp && ult && aicc(sseExp, yt.length, 3) < aicc(ult.sse, yt.length, 3));
      const aj = usaExp ? ultExp : ult;
      if (aj) {
        cands.push({
          modelo: 'tramos', aicc: aicc(dt.sse, n, 4), r2: dt.r2,
          f: (x) => aj.a + aj.b * x,
          banda: (x) => semianchoPrediccion(aj, x, C.confianza),
          pendiente: aj.b, tPend: aj.sb > 0 ? aj.b / aj.sb : (aj.b > 0 ? Infinity : 0), transform: usaExp ? Math.log : (y) => y
        });
      }
    }
  }
  // Dos tramos en escala logarítmica: plano y luego crecimiento exponencial
  // (la forma típica de un rodamiento que empieza a fallar). El AICc se calcula
  // con el error en la escala original para compararlo con los demás.
  if (n >= 7 && ys.every((y) => y > 0)) {
    const logs = ys.map(Math.log);
    const dtl = ajusteDosTramos(xs, logs, { minTramo: 3 });
    if (dtl && dtl.b2 > dtl.b1) {
      const xt = xs.slice(dtl.idx); const lt = logs.slice(dtl.idx);
      const aj = regresionLineal(xt, lt);
      if (aj) {
        const c = dtl.quiebre;
        const ajuste = (x) => Math.exp(dtl.a + dtl.b1 * x + (dtl.b2 - dtl.b1) * Math.max(0, x - c));
        const sse = ys.reduce((acc, y, i) => acc + (y - ajuste(xs[i])) ** 2, 0);
        const ym = ys.reduce((a, y) => a + y, 0) / n;
        const sst = ys.reduce((a, y) => a + (y - ym) ** 2, 0);
        cands.push({
          modelo: 'tramos', aicc: aicc(sse, n, 4), r2: sst > 0 ? Math.max(0, 1 - sse / sst) : 0,
          f: (x) => aj.a + aj.b * x,
          banda: (x) => semianchoPrediccion(aj, x, C.confianza),
          pendiente: aj.b, tPend: aj.sb > 0 ? aj.b / aj.sb : (aj.b > 0 ? Infinity : 0), transform: Math.log
        });
      }
    }
  }
  if (!cands.length) return { ...base, motivo: 'Datos insuficientes: no se pudo ajustar una tendencia.' };
  cands.sort((a, b) => a.aicc - b.aicc);
  const m = cands[0];
  const pendDia = m.modelo === 'exponencial' ? ultimo.val * m.pendiente : m.pendiente;
  const r = { ...base, modelo: m.modelo, r2: redondear(m.r2, 3), pendienteDia: redondear(pendDia, 5) };
  if (!(m.pendiente > 0) || m.tPend < C.minTPendiente) {
    return { ...r, estado: 'estable', confianza: m.r2 >= C.minR2 ? 'media' : 'baja', motivo: m.pendiente > 0 ? 'Sin alza estadísticamente clara en el segmento vigente.' : 'Tendencia estable o a la baja en el segmento vigente.' };
  }
  if (m.r2 < C.minR2) {
    return { ...r, motivo: `Datos insuficientes: la tendencia explica solo el ${Math.round(m.r2 * 100)} % de la variación (mínimo ${Math.round(C.minR2 * 100)} %).` };
  }
  const cruces = (c) => {
    const uT = c.transform(u);
    return {
      p50: primerCruce(c.f, xUlt, uT, C.horizonteDias),
      p10: primerCruce((x) => c.f(x) + c.banda(x), xUlt, uT, C.horizonteDias),
      p90: primerCruce((x) => c.f(x) - c.banda(x), xUlt, uT, C.horizonteDias)
    };
  };
  const cm = cruces(m);
  let xP50 = cm.p50;
  if (xP50 === null || (xP50 - xUlt) > C.maxExtrapolacion * tramo) {
    // Sube, pero tan lento que el cruce quedaría fuera de lo que respaldan los datos:
    // no se publica un número (sería extrapolar), se informa como alza lenta.
    const lejos = Math.round(Math.min(C.maxExtrapolacion * tramo, C.horizonteDias));
    return { ...r, estado: 'estable', lejano: true, confianza: 'media', motivo: `Alza lenta: el cruce quedaría a más de ${lejos} d, fuera del período que respaldan los datos (${Math.round(tramo)} d medidos).` };
  }
  // Promedio de modelos (pesos de Akaike) entre los que también suben y están a
  // ΔAICc ≤ 4 del mejor: la forma de la degradación es incierta, y en el
  // backtest elegir un solo modelo daba plazos sistemáticamente optimistas.
  let xP10 = cm.p10 === null ? xP50 : Math.min(cm.p10, xP50);
  let xP90 = cm.p90 === null ? null : Math.max(cm.p90, xP50);
  const plausibles = cands.filter((c) => c !== m && c.pendiente > 0 && c.aicc - m.aicc <= 4 && c.r2 >= C.minR2);
  if (plausibles.length) {
    let sw = 1; let sx = xP50;
    plausibles.forEach((c) => {
      const cc = cruces(c);
      if (cc.p50 === null) { xP90 = null; return; }
      const w = Math.exp(-(c.aicc - m.aicc) / 2);
      sw += w; sx += w * cc.p50;
      xP10 = Math.min(xP10, cc.p10 === null ? cc.p50 : cc.p10, cc.p50);
      if (xP90 !== null) xP90 = cc.p90 === null ? null : Math.max(xP90, cc.p90);
    });
    xP50 = sx / sw;
  }
  const desdeHoy = (x) => (x === null ? null : Math.max(0, Math.round(x - xAhora)));
  const dias = desdeHoy(xP50);
  const p10 = desdeHoy(Math.min(xP10, xP50));
  const p90 = xP90 === null ? null : desdeHoy(Math.max(xP90, xP50));
  const ancho = p90 === null ? Infinity : (p90 - /** @type {number} */ (p10)) / Math.max(1, /** @type {number} */ (dias));
  if (ancho > C.maxAnchoRelativo) {
    return { ...r, estado: 'insuficiente', motivo: `Datos insuficientes: la incertidumbre es demasiado grande (P10 ${p10} d, P90 ${p90 === null ? 'sin cruce' : `${p90} d`}) para dar un plazo.` };
  }
  const confianza = n >= 8 && m.r2 >= 0.8 && ancho <= 1 ? 'alta' : (ancho <= 2 ? 'media' : 'baja');
  return {
    ...r, estado: 'ok', dias, p10, p90, confianza,
    motivo: `Modelo ${m.modelo} (R² ${Math.round(m.r2 * 100)} %, ${n} puntos${prep.motivoCorte ? `, desde ${prep.motivoCorte}` : ''}).`
  };
}

/**
 * Días que entran al «RUL que manda» desde el RUL clásico y el robusto:
 * robusto insuficiente → null (no se inventa); superado → 0; ok → P50;
 * estable → Infinity. Sin robusto → los días clásicos.
 * @param {number|null} diasClasicos
 * @param {ResultadoRulRobusto|null|undefined} robusto
 * @returns {number|null}
 */
export function diasParaManda(diasClasicos, robusto) {
  if (!robusto) return diasClasicos;
  if (robusto.estado === 'superado') return 0;
  if (robusto.estado === 'ok') return robusto.dias;
  if (robusto.estado === 'estable') return Infinity;
  return null;
}

/**
 * Texto corto para tarjetas: «45 d (P10–P90: 30–70 d)», «Superado»,
 * «Estable», «Datos insuficientes».
 * @param {ResultadoRulRobusto|null|undefined} r
 * @returns {string}
 */
export function textoRulRobusto(r) {
  if (!r) return 'Sin datos';
  if (r.estado === 'superado') return 'Superado (0 d)';
  if (r.estado === 'estable') return 'Estable';
  if (r.estado === 'insuficiente') return 'Datos insuficientes';
  const p90 = r.p90 === null ? `>${Math.min(CRITERIOS_RUL.horizonteDias, 365)}` : String(r.p90);
  return `${r.dias} d (P10–P90: ${r.p10}–${p90} d)`;
}

/**
 * Estado combinado vibración + aceite: el peor nivel manda y el RUL es el menor
 * de los que tienen base (ok o superado).
 * @param {{vibracion?:{nivel?:string, rul?:ResultadoRulRobusto|null, razones?:string[]}|null, aceite?:{nivel?:string, rul?:ResultadoRulRobusto|null, razones?:string[]}|null}} o
 * @returns {{nivel:string, fuente:''|'vibracion'|'aceite'|'ambas', rul:ResultadoRulRobusto|null, fuenteRul:''|'vibracion'|'aceite', razones:string[], convergencia:boolean}}
 */
export function estadoCombinado({ vibracion = null, aceite = null } = {}) {
  const peso = { SIN_DATO: 0, NORMAL: 1, PRECAUCION: 2, ALERTA: 3, CRITICO: 4 };
  const nv = (vibracion && vibracion.nivel) || 'SIN_DATO';
  const na = (aceite && aceite.nivel) || 'SIN_DATO';
  const pv = peso[nv] ?? 0; const pa = peso[na] ?? 0;
  const nivel = pv >= pa ? nv : na;
  const fuente = pv === 0 && pa === 0 ? '' : (pv === pa ? 'ambas' : (pv > pa ? 'vibracion' : 'aceite'));
  const conBase = (r) => r && (r.estado === 'ok' || r.estado === 'superado');
  const rv = vibracion && conBase(vibracion.rul) ? vibracion.rul : null;
  const ra = aceite && conBase(aceite.rul) ? aceite.rul : null;
  let rul = null; let fuenteRul = /** @type {''|'vibracion'|'aceite'} */ ('');
  if (rv && (!ra || (rv.dias ?? Infinity) <= (ra.dias ?? Infinity))) { rul = rv; fuenteRul = 'vibracion'; } else if (ra) { rul = ra; fuenteRul = 'aceite'; }
  const convergencia = pv >= 3 && pa >= 3;
  const razones = [];
  if (convergencia) razones.push('Vibración y aceite en alarma a la vez: falla en curso confirmada por dos técnicas.');
  ((vibracion && vibracion.razones) || []).slice(0, 2).forEach((t) => razones.push(`Vibración: ${t}`));
  ((aceite && aceite.razones) || []).slice(0, 2).forEach((t) => razones.push(`Aceite: ${t}`));
  return { nivel, fuente, rul, fuenteRul, razones, convergencia };
}

/** @param {number} n */
function coma(n) {
  return String(n).replace('.', ',');
}

/** @param {number} n @param {number} [d] */
function redondear(n, d = 2) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

// Reexporta el cuantil t para las pruebas de intervalo.
export { cuantilT };
