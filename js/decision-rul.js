// @ts-check
// ============================================================================
// decision-rul.js — Dictamen de decisión para jefatura (módulo puro)
// ----------------------------------------------------------------------------
// Traduce la tendencia de vibración (ISO 20816), el aceite y los hallazgos a
// una de tres decisiones, con la evidencia que la respalda:
//   INTERVENIR  → el equipo ya no da más: programar la intervención.
//   SEGUIMIENTO → puede seguir operando con mediciones más seguidas.
//   MONITOREO   → se mantiene en la ruta normal.
//   SIN_BASE    → no hay datos suficientes para decidir.
// Sin Firebase ni DOM.
// ============================================================================

import { limpio, b, cerrar } from './wa-texto.js?v=2027-01-01v1';
import { fechaCL, textoCL, numCL } from './formato-cl.js?v=2026-12-28c';
import { separarUnidad } from './reportes-wa.js?v=2027-01-01v2';

const DIA = 86400000;

export const DECISIONES = {
  INTERVENIR: { codigo: 'INTERVENIR', titulo: 'Intervenir', frase: 'El equipo ya no puede seguir sin intervención.', nivel: 'CRITICO' },
  SEGUIMIENTO: { codigo: 'SEGUIMIENTO', titulo: 'Seguir con seguimiento', frase: 'Puede seguir operando con mediciones más seguidas.', nivel: 'ALERTA' },
  MONITOREO: { codigo: 'MONITOREO', titulo: 'Mantener en monitoreo', frase: 'Puede seguir operando con la ruta normal.', nivel: 'NORMAL' },
  SIN_BASE: { codigo: 'SIN_BASE', titulo: 'Sin base para decidir', frase: 'Faltan mediciones para respaldar una decisión.', nivel: 'SIN_DATO' }
};

/** Regresión lineal sobre los últimos `ventana` puntos ({ms, val}). */
export function tendencia(pts = [], ventana = 8) {
  const p = pts.filter((x) => x && Number.isFinite(x.ms) && Number.isFinite(x.val)).sort((a, b) => a.ms - b.ms).slice(-ventana);
  const n = p.length;
  if (!n) return null;
  const ultimo = p[n - 1];
  if (n < 2) return { n, ultimo, pendiente: 0, r2: 0 };
  const t0 = p[0].ms;
  const xs = p.map((q) => (q.ms - t0) / DIA);
  const ys = p.map((q) => q.val);
  const sx = xs.reduce((a, b) => a + b, 0);
  const sy = ys.reduce((a, b) => a + b, 0);
  const sxy = xs.reduce((a, x, i) => a + x * ys[i], 0);
  const sxx = xs.reduce((a, x) => a + x * x, 0);
  const den = n * sxx - sx * sx;
  if (!den) return { n, ultimo, pendiente: 0, r2: 0 };
  const m = (n * sxy - sx * sy) / den;
  const b = (sy - m * sx) / n;
  const my = sy / n;
  const ssT = ys.reduce((a, y) => a + (y - my) ** 2, 0);
  const ssR = ys.reduce((a, y, i) => a + (y - (b + m * xs[i])) ** 2, 0);
  return { n, ultimo, pendiente: m, r2: ssT > 0 ? Math.max(0, 1 - ssR / ssT) : 0 };
}

/** Días hasta que la tendencia llegue al umbral (0 si ya lo pasó, Infinity si no sube).
 *  Mismo comparador que calcularRul y la zona del dictamen: sobre el límite (>). */
export function diasHasta(t, umbral) {
  if (!t || !Number.isFinite(umbral)) return Infinity;
  if (t.ultimo.val > umbral) return 0;
  if (!(t.pendiente > 0.005)) return Infinity;
  return Math.max(1, Math.round((umbral - t.ultimo.val) / t.pendiente));
}

// ----------------------------------------------------------------------------
// RUL compartido (2026-12-26): UNA sola función para todo MONCON. La usan el
// dictamen, las tarjetas, el KPI y la tabla del Centro 360°, y su copia en
// Python (scripts/rul_compartido.py) la usa el análisis nocturno. Cuenta los
// días DESDE HOY: descuenta la antigüedad de la última medición.
// ----------------------------------------------------------------------------
/** Pendiente mínima (unidad por día) para considerar que una serie sube. */
export const PENDIENTE_MIN_RUL = 0.005;
/** Cuántas mediciones recientes entran en la regresión. */
export const VENTANA_RUL = 8;

/**
 * @param {object} [o]
 * @param {Array<{ms:number, val:number}>} [o.pts]  serie (cualquier orden)
 * @param {number|string} [o.umbral]  límite (p. ej. la frontera C/D ISO del equipo); sin número → null
 * @param {number} [o.ahora]       ms; por defecto Date.now()
 * @param {number} [o.ventana]     mediciones recientes en la regresión (VENTANA_RUL)
 * @param {number} [o.pendienteMin]  pendiente mínima por día para "sube" (PENDIENTE_MIN_RUL)
 * @returns {Moncon.ResultadoRul|null}
 *   `dias` = días desde hoy (0 si ya está o ya habría cruzado; Infinity si no sube).
 */
export function calcularRul({ pts = [], umbral, ahora = Date.now(), ventana = VENTANA_RUL, pendienteMin = PENDIENTE_MIN_RUL } = {}) {
  const t = tendencia(pts, ventana);
  if (!t || !Number.isFinite(Number(umbral))) return null;
  const u = Number(umbral);
  const antiguedadExacta = Math.max(0, (ahora - t.ultimo.ms) / DIA);
  // Comparador ISO del proyecto (igual que evaluarVibracionIso): sobre el límite.
  const superado = t.ultimo.val > u;
  const sube = t.pendiente > pendienteMin;
  let diasDesdeUltimo = Infinity;
  let dias = Infinity;
  let yaCruzo = false;
  let fechaCruceMs = null;
  if (superado) {
    diasDesdeUltimo = 0;
    dias = 0;
    fechaCruceMs = t.ultimo.ms;
  } else if (sube) {
    const exacto = (u - t.ultimo.val) / t.pendiente;
    diasDesdeUltimo = Math.max(1, Math.round(exacto));
    fechaCruceMs = t.ultimo.ms + exacto * DIA;
    const restante = exacto - antiguedadExacta;
    if (restante <= 0) { dias = 0; yaCruzo = true; } else dias = Math.max(1, Math.round(restante));
  }
  return {
    n: t.n,
    ultimo: t.ultimo,
    pendiente: t.pendiente,
    r2: t.r2,
    antiguedad: Math.round(antiguedadExacta),
    umbral: u,
    superado,
    sube,
    estable: !superado && !sube,
    tendenciaFirme: t.n >= 3 && t.r2 >= 0.5,
    diasDesdeUltimo,
    dias,
    yaCruzo,
    fechaCruceMs
  };
}

/**
 * Lee el RUL publicado por el análisis nocturno (resultados_predictivos_v1/{mh}).
 * Solo acepta resultados con `rulUnidad: 'dias'` (desde 2026-12-26); los
 * anteriores estaban en número de muestras y se ignoran hasta el próximo cálculo.
 * @returns {null|{dias:number, firme:boolean, superado:boolean, limite:number|null}}
 */
export function rulDePrediccion(pred) {
  if (!pred || typeof pred !== 'object' || pred.rulUnidad !== 'dias') return null;
  const d = Number(pred.rulDias);
  if (pred.rulDias === null || pred.rulDias === undefined || !Number.isFinite(d) || d < 0) return null;
  const lim = Number(pred.rulLimite);
  return { dias: d, firme: pred.rulTendenciaFirme === true, superado: pred.rulSuperado === true, limite: Number.isFinite(lim) ? lim : null };
}

// ----------------------------------------------------------------------------
// Rango probabilístico del análisis nocturno (roadmap fase 1, 2026-12-26).
// scripts/rul_probabilistico.py publica en resultados_predictivos_v1/{mh}
// (y en cada elemento de `puntos`) rulP10/rulP50/rulP90 (días desde la corrida
// hasta zona D), rulModelo, rulConfianza y probZonaD30d. Estas funciones son las
// ÚNICAS que los leen y los escriben en pantalla: Centro 360° (tarjeta, tabla,
// dictamen) y la herramienta resumenEquipo de PanchItA. Sin rango → cada lugar
// sigue con calcularRul.
// ----------------------------------------------------------------------------
/** Un rango del nightly más viejo que esto no se muestra (días). */
export const MAX_ANTIGUEDAD_RANGO_DIAS = 7;

/**
 * @typedef {Object} RangoRul
 * @property {number} p10   días desde hoy (percentil 10)
 * @property {number} p50   días desde hoy (mediana)
 * @property {number|null} p90  días desde hoy; null = sin cruce a la vista
 * @property {number|null} prob30  probabilidad 0–1 de llegar a zona D antes de 30 días
 * @property {string} modelo  'lineal' | 'exponencial' | 'medido'
 * @property {string} confianza  'alta' | 'media' | 'baja'
 * @property {boolean} superado  la última medición ya está sobre C/D
 * @property {number} antiguedadDias  días enteros desde la corrida nocturna
 * @property {'equipo'|'punto'} fuente
 */

/**
 * Lee el rango P10/P50/P90 del análisis nocturno para el equipo o para un
 * punto (`punto` = etiqueta de la serie, igual a la del Centro 360°).
 * Descuenta los días transcurridos desde `actualizadoEn` para contar desde hoy.
 * @param {any} pred  resultados_predictivos_v1/{mh}
 * @param {{ahora?: number, punto?: string}} [opciones]
 * @returns {RangoRul|null}
 */
export function rangoRulDePrediccion(pred, { ahora = Date.now(), punto = '' } = {}) {
  if (!pred || typeof pred !== 'object' || pred.rulUnidad !== 'dias') return null;
  let src = pred;
  if (punto) {
    const lista = Array.isArray(pred.puntos) ? pred.puntos : Object.values(pred.puntos || {});
    src = lista.find((x) => x && typeof x === 'object' && x.punto === punto) || null;
    if (!src) return null;
  }
  const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const p50 = num(src.rulP50);
  const p10 = num(src.rulP10);
  if (!Number.isFinite(p50) || p50 < 0 || !Number.isFinite(p10)) return null;
  const corrida = Date.parse(String(pred.actualizadoEn || ''));
  if (!Number.isFinite(corrida)) return null;
  const antig = Math.max(0, Math.floor((ahora - corrida) / DIA));
  if (antig > MAX_ANTIGUEDAD_RANGO_DIAS) return null;
  const p90raw = num(src.rulP90);
  const menos = (v) => Math.max(0, Math.round(v) - antig);
  const prob = num(src.probZonaD30d);
  const modelo = String(src.rulModelo || '');
  return {
    p10: menos(p10),
    p50: menos(p50),
    p90: Number.isFinite(p90raw) ? menos(p90raw) : null,
    prob30: Number.isFinite(prob) && prob >= 0 && prob <= 1 ? prob : null,
    modelo,
    confianza: String(src.rulConfianza || ''),
    superado: modelo === 'medido',
    antiguedadDias: antig,
    fuente: punto ? 'punto' : 'equipo'
  };
}

const diasTxt = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;

/**
 * «P50 26 días, entre 18 y 40; 80% de llegar a zona D antes de 30 días».
 * @param {RangoRul|null} r
 * @returns {string}
 */
export function textoRangoRul(r) {
  if (!r) return '';
  if (r.superado) return 'Ya en zona D: la última medición está sobre el límite C/D';
  let t = `P50 ${diasTxt(r.p50)}`;
  if (r.p90 === null) t += `, ${r.p10} como mínimo (sin tope a la vista)`;
  else if (r.p10 !== r.p90) t += `, entre ${r.p10} y ${r.p90}`;
  if (r.prob30 !== null) t += `; ${Math.round(r.prob30 * 100)}% de llegar a zona D antes de 30 días`;
  return t;
}

/**
 * Texto corto para celdas y valores grandes: «26 d (18–40)».
 * @param {RangoRul|null} r
 * @returns {string}
 */
export function textoRangoRulCorto(r) {
  if (!r) return '';
  if (r.superado) return '0d (Superado)';
  if (r.p90 === null) return `${r.p50}d (≥${r.p10})`;
  return r.p10 === r.p90 ? `${r.p50}d` : `${r.p50}d (${r.p10}–${r.p90})`;
}

/**
 * RUL que manda en el KPI «RUL estimado» y en la «Ventana crítica»: vibración
 * contra aceite, con la vibración en el P50 del rango nocturno cuando existe
 * (0 si ya está en zona D), así coinciden con la tarjeta de vibración. Sin
 * rango, la vibración usa los días de calcularRul. Empate: manda vibración.
 * @param {{vibDias?:number|null, oilDias?:number|null, rango?:RangoRul|null}} [e]
 *   días efectivos (0 = superado, Infinity = estable, null = sin dato)
 * @returns {{fuente:'vib'|'oil'|null, dias:number|null, vibDias:number|null, oilDias:number|null, conRango:boolean}}
 */
export function rulQueManda({ vibDias = null, oilDias = null, rango = null } = {}) {
  const ok = (v) => v !== null && v !== undefined && !Number.isNaN(Number(v));
  const vib = rango ? (rango.superado ? 0 : rango.p50) : (ok(vibDias) ? Number(vibDias) : null);
  const oil = ok(oilDias) ? Number(oilDias) : null;
  /** @type {'vib'|'oil'|null} */
  let fuente = null;
  if (vib !== null && (oil === null || vib <= oil)) fuente = 'vib';
  else if (oil !== null) fuente = 'oil';
  return { fuente, dias: fuente === 'vib' ? vib : (fuente === 'oil' ? oil : null), vibDias: vib, oilDias: oil, conRango: Boolean(rango) };
}

/**
 * Línea de evidencia para el dictamen y el texto a jefatura.
 * @param {RangoRul|null} r
 * @returns {string}
 */
export function fraseRangoRul(r) {
  if (!r) return '';
  const det = [r.modelo && r.modelo !== 'medido' ? `modelo ${r.modelo}` : '', r.confianza ? `confianza ${r.confianza}` : ''].filter(Boolean).join(', ');
  return `Rango probabilístico (análisis nocturno${det ? `, ${det}` : ''}): ${textoRangoRul(r)}.`;
}

function fechaCorta(ms) {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

/**
 * «Por qué» del dictamen: cada condición que subió el riesgo, con su técnica y
 * si por sí sola manda intervenir o pedir seguimiento (las de intervenir primero).
 * @param {string[]} intervenir
 * @param {string[]} seguir
 * @returns {Array<{fuente:string, motivo:string, nivel:'INTERVENIR'|'SEGUIMIENTO'}>}
 */
export function factoresDictamen(intervenir = [], seguir = []) {
  const fuenteDe = (m) => (/aceite/i.test(m) ? 'Aceite' : /hallazgo/i.test(m) ? 'Hallazgos' : /detenci|fallas repetidas/i.test(m) ? 'Paradas' : /CF\+/.test(m) ? 'CF+' : 'Vibración');
  /** @type {Array<{fuente:string, motivo:string, nivel:'INTERVENIR'|'SEGUIMIENTO'}>} */
  const out = [];
  intervenir.forEach((m) => out.push({ fuente: fuenteDe(m), motivo: m, nivel: 'INTERVENIR' }));
  seguir.forEach((m) => out.push({ fuente: fuenteDe(m), motivo: m, nivel: 'SEGUIMIENTO' }));
  return out;
}

/** «hoy», «en 1 día» o «en unos N días» (antes decía «en unos 1 días»). */
export function enDias(n) {
  if (n <= 0) return 'hoy';
  if (n === 1) return 'en 1 día';
  return `en unos ${n} días`;
}

/**
 * @param {object} [e]
 * @param {Array<{ms:number, val:number}>} [e.vibPts]  máximo global de vibración por fecha (mm/s)
 * @param {{ab:number, bc:number, cd:number}} [e.limites]  límites ISO 20816 del equipo
 * @param {{label:string, lastVal:number, limite:number, dias?:number, superado?:boolean, degradando?:boolean, unidad?:string}|null} [e.aceite]  peor variable de aceite
 * @param {Array<{nivel:string, descripcion?:string}>} [e.hallazgosActivos]  nivel del semáforo
 * @param {Array<Moncon.Detencion>} [e.detenciones]  detenciones de Paradas (quien llama pasa las de 90 días)
 * @param {number|null} [e.cf]            CF+ máximo de la última medición
 * @param {number} [e.ahora]              ms
 * @param {RangoRul|null} [e.rangoRul]   rango P10/P50/P90 del nightly (rangoRulDePrediccion)
 */
export function dictaminarEquipo(e = {}) {
  const ahora = Number.isFinite(e.ahora) ? e.ahora : Date.now();
  const lim = e.limites || { ab: 2.3, bc: 4.5, cd: 7.1 };
  const t = tendencia(e.vibPts || []);
  const oil = e.aceite || null;
  const hall = e.hallazgosActivos || [];
  const razones = [];
  const motivosIntervenir = [];
  const motivosSeguir = [];

  let diasBC = Infinity;
  let diasCD = Infinity;
  let antiguedad = null;
  if (t) {
    const v = t.ultimo.val;
    antiguedad = Math.max(0, Math.round((ahora - t.ultimo.ms) / DIA));
    // Días desde HOY (no desde la última medición): si la medición está vieja,
    // la proyección puede haber cruzado ya el límite.
    const rBC = calcularRul({ pts: e.vibPts || [], umbral: lim.bc, ahora });
    const rCD = calcularRul({ pts: e.vibPts || [], umbral: lim.cd, ahora });
    diasBC = rBC ? rBC.dias : Infinity;
    diasCD = rCD ? rCD.dias : Infinity;
    const yaCruzoD = Boolean(rCD && rCD.yaCruzo);
    const zona = v > lim.cd ? 'D' : v > lim.bc ? 'C' : v > lim.ab ? 'B' : 'A';
    razones.push(`Vibración: ${v.toFixed(2)} mm/s el ${fechaCorta(t.ultimo.ms)}, zona ${zona} ISO 20816 (C/D en ${lim.cd} mm/s).`);
    if (t.n >= 2) {
      const sube = t.pendiente > 0.005;
      razones.push(sube
        ? `Tendencia: sube ${(t.pendiente * 30).toFixed(2)} mm/s al mes (${t.n} mediciones, ajuste R² ${(t.r2 * 100).toFixed(0)}%).`
        : `Tendencia: estable o a la baja en las últimas ${t.n} mediciones.`);
    }
    const tendenciaFirme = t.n >= 3 && t.r2 >= 0.5;
    if (zona === 'D') motivosIntervenir.push('vibración en zona D');
    else if (yaCruzoD && tendenciaFirme) motivosIntervenir.push('proyección ya cruzó zona D (medición desactualizada)');
    else if (yaCruzoD) motivosSeguir.push('la proyección ya habría cruzado zona D con pocos datos: medir de inmediato');
    else if (diasCD <= 15 && tendenciaFirme) motivosIntervenir.push(`llega a zona D ${enDias(diasCD)}`);
    else if (zona === 'C') motivosSeguir.push('vibración en zona C');
    if (zona !== 'D' && diasCD > 15 && diasCD <= 90) motivosSeguir.push(`proyecta zona D en unos ${diasCD} días`);
    else if (zona !== 'D' && !yaCruzoD && diasCD <= 15 && !tendenciaFirme && t.pendiente > 0.005) motivosSeguir.push('tendencia al alza con pocos datos');
    if (yaCruzoD) {
      razones.push(`Proyección lineal: habría entrado a zona D cerca del ${fechaCorta(rCD.fechaCruceMs)}, después de la última medición.`);
    } else if (Number.isFinite(diasCD) && diasCD > 0) {
      razones.push(`Proyección lineal: entra a zona D cerca del ${fechaCorta(rCD.fechaCruceMs)}${Number.isFinite(diasBC) && diasBC > 0 ? ` (zona C cerca del ${fechaCorta(rBC.fechaCruceMs)})` : ''}.`);
    }
  }
  // Rango del análisis nocturno (si lo trae): solo evidencia, no cambia la decisión.
  const rangoRul = e.rangoRul || null;
  if (rangoRul) razones.push(fraseRangoRul(rangoRul));

  if (oil) {
    const pct = oil.limite > 0 ? Math.round((oil.lastVal / oil.limite) * 100) : null;
    // Unidad después del número: "Fierro (Fe) 142,5 ppm, 143% del límite (100 ppm)".
    const sep = separarUnidad(oil.label);
    const unidad = oil.unidad || sep.unidad;
    const conU = (x) => `${numCL(x, 2, String(x))}${unidad ? ` ${unidad}` : ''}`;
    razones.push(`Aceite: ${sep.nombre || oil.label} ${conU(oil.lastVal)}${pct !== null ? `, ${pct}% del límite (${conU(oil.limite)})` : ''}${oil.degradando ? ', en alza' : ''}.`);
    const vibMal = t && (t.ultimo.val > lim.bc || t.pendiente > 0.005);
    if (oil.superado && vibMal) motivosIntervenir.push('aceite sobre límite junto con vibración alta o en alza');
    else if (oil.superado) motivosSeguir.push('aceite sobre límite');
    else if ((pct !== null && pct >= 70) || (oil.degradando && Number.isFinite(oil.dias) && oil.dias <= 90)) motivosSeguir.push('aceite acercándose al límite');
  }

  if (Number.isFinite(e.cf) && e.cf > 10) {
    razones.push(`CF+ ${e.cf}: impactos compatibles con daño de rodamiento.`);
    motivosSeguir.push('CF+ elevado');
  }

  const hCrit = hall.filter((h) => h.nivel === 'CRITICO');
  const hAlerta = hall.filter((h) => h.nivel === 'ALERTA');
  if (hall.length) razones.push(`Hallazgos activos: ${hall.length}${hCrit.length ? `, ${hCrit.length} crítico${hCrit.length > 1 ? 's' : ''}` : ''}.`);
  if (hCrit.length) motivosIntervenir.push('hallazgo crítico abierto');
  else if (hAlerta.length) motivosSeguir.push('hallazgo en alerta abierto');

  // Detenciones imprevistas de Paradas (quien llama pasa las de los últimos 90 días).
  const dets = (e.detenciones || []).filter((x) => x && (x.imprevista !== undefined ? x.imprevista : String(x.tipo || '').trim().toUpperCase() !== 'PLANIFICADA'));
  if (dets.length) {
    const fechas = dets.map((x) => String(x.fecha || '').slice(0, 10)).filter(Boolean).sort();
    const ultima = fechas[fechas.length - 1];
    const ultimaMs = ultima ? Date.parse(`${ultima}T12:00:00Z`) : NaN;
    const catas = dets.filter((x) => x.catastrofica).length;
    razones.push(`Paradas: ${dets.length} ${dets.length > 1 ? 'detenciones' : 'detención'} imprevista${dets.length > 1 ? 's' : ''} en 90 días${catas ? ` (${catas} catastrófica${catas > 1 ? 's' : ''})` : ''}${Number.isFinite(ultimaMs) ? `, la última el ${fechaCorta(ultimaMs)}` : ''}.`);
    if (dets.length >= 2) motivosSeguir.push(`fallas repetidas (${dets.length} detenciones imprevistas en 90 días)`);
    else motivosSeguir.push(catas ? 'detención catastrófica reciente' : 'detención imprevista reciente');
  }

  let d;
  if (motivosIntervenir.length) d = DECISIONES.INTERVENIR;
  else if (motivosSeguir.length) d = DECISIONES.SEGUIMIENTO;
  else if (!t && !oil) d = DECISIONES.SIN_BASE;
  else d = DECISIONES.MONITOREO;

  // Confianza: cuántos datos, qué tan recientes y qué tan clara es la tendencia.
  let confianza = 'Baja';
  if (t) {
    const clara = t.pendiente <= 0.005 || t.r2 >= 0.6;
    if (t.n >= 5 && antiguedad <= 30 && clara) confianza = 'Alta';
    else if (t.n >= 3 && antiguedad <= 60) confianza = 'Media';
  } else if (oil) confianza = 'Media';
  const avisos = [];
  if (antiguedad !== null && antiguedad > 45) avisos.push(`La última medición tiene ${antiguedad} días: medir antes de presentar.`);
  if (t && t.n < 3) avisos.push('Menos de 3 mediciones: la tendencia es indicativa.');
  if (!oil) avisos.push('Sin análisis de aceite que confirme el desgaste.');

  let accion;
  let proxima;
  if (d === DECISIONES.INTERVENIR) {
    const plazo = Number.isFinite(diasCD) && diasCD > 7 ? ahora + (diasCD - 7) * DIA : ahora + 7 * DIA;
    accion = `Programar intervención antes del ${fechaCorta(plazo)}. Mientras opere, medir cada 2 a 3 días.`;
    proxima = ahora + 3 * DIA;
  } else if (d === DECISIONES.SEGUIMIENTO) {
    accion = 'Seguir operando con medición semanal y revisar la decisión con cada dato nuevo. Pasa a intervenir si entra a zona D o la proyección baja de 15 días.';
    proxima = ahora + 7 * DIA;
  } else if (d === DECISIONES.MONITOREO) {
    accion = 'Mantener en la ruta normal del ciclo.';
    proxima = null;
  } else {
    accion = 'Tomar al menos 3 mediciones de vibración o una muestra de aceite antes de decidir.';
    proxima = ahora + 7 * DIA;
  }

  const motivos = d === DECISIONES.INTERVENIR ? motivosIntervenir : d === DECISIONES.SEGUIMIENTO ? motivosSeguir : [];
  return {
    ...d,
    motivos,
    factores: factoresDictamen(motivosIntervenir, motivosSeguir),
    razones,
    avisos,
    confianza,
    accion,
    proximaMedicion: proxima ? fechaCorta(proxima) : null,
    diasZonaD: Number.isFinite(diasCD) ? diasCD : null,
    diasZonaC: Number.isFinite(diasBC) ? diasBC : null,
    rangoZonaD: rangoRul
  };
}

/** Texto plano para enviar a jefatura (correo o WhatsApp). */
// Texto para jefatura (WhatsApp/portapapeles): título del equipo, decisión en
// negrita, base en viñetas y acción en líneas cortas; números con coma decimal y
// fechas dd-mm-aaaa (js/formato-cl.js). No cambia el dictamen, sólo cómo se escribe.
/**
 * Texto para jefatura (WhatsApp/portapapeles) del dictamen.
 * @param {string} mh
 * @param {{titulo?:string, frase?:string, motivos?:string[], razones?:string[], accion?:string, proximaMedicion?:string|null, confianza?:string, avisos?:string[]}} r  resultado de dictaminarEquipo
 * @param {string} [area]
 * @returns {string}
 */
export function textoJefatura(mh, r, area = '') {
  const frases = (txt) => textoCL(limpio(txt, '')).split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ])/).filter(Boolean);
  const accion = frases(r.accion);
  return cerrar([
    b(`${limpio(mh, 'Equipo')}${limpio(area, '') ? ` · ${limpio(area)}` : ''}`),
    `Decisión: ${b(String(r.titulo || '').toUpperCase())}`,
    limpio(r.frase, ''),
    r.motivos && r.motivos.length ? `Motivo: ${textoCL(limpio(r.motivos.join('; ')))}.`.replace(/\.\.$/, '.') : null,
    '',
    '*Base*',
    ...(r.razones || []).map((x) => `• ${textoCL(limpio(x)).replace(/\.$/, '')}`),
    '',
    '*Acción*',
    ...accion,
    r.proximaMedicion ? `📅 Próxima medición: ${fechaCL(r.proximaMedicion, limpio(r.proximaMedicion))}` : null,
    `Confianza: ${limpio(r.confianza, 's/i').toLowerCase()}${r.avisos && r.avisos.length ? `. ${textoCL(limpio(r.avisos.join(' ')))}` : ''}`
  ]);
}
