// @ts-check
// ============================================================================
// hallazgos-seguimiento.js — «En seguimiento» marcado a mano y plan de controles
// ----------------------------------------------------------------------------
// Un hallazgo está «En seguimiento» solo si una persona lo marcó así en el
// formulario (o es un registro antiguo con estado EN_SEGUIMIENTO). Ya no se
// deriva de tener seguimientos escritos.
//
// Campos de moncon_hallazgos_v4/{id} (las reglas solo validan `equipo` y
// `estado` ≤ 30 caracteres, así que los campos nuevos se aceptan sin tocarlas):
//   estado              'ACTIVO' | 'RESUELTO' (sin cambio). Se mantiene 'ACTIVO'
//                       en seguimiento porque la lectura en vivo de la página
//                       filtra por estado = 'ACTIVO' (índice «estado»).
//   enSeguimiento       true cuando se marcó «En seguimiento» (campo nuevo).
//   freqDias            cada cuántos días (existente; también va a Ciclos).
//   proximoSeg          próximo control (existente).
//   seguimientoInicio   primer control del plan, aaaa-mm-dd (nuevo, opcional).
//   seguimientoFechas   fechas puntuales de control, aaaa-mm-dd (nuevo, opcional).
//   seguimientos[]      memoria de controles (existente).
//
// Regla del próximo control:
//   · al marcar: la fecha más cercana entre el inicio y las fechas puntuales
//     pendientes (≥ hoy); si no hay ninguna, hoy + frecuencia;
//   · al registrar un control el día D: la primera fecha puntual posterior a D;
//     si no quedan, D + frecuencia.
// Puro: no toca el DOM ni la base. Pruebas: tests/hallazgos-seguimiento.test.mjs.
// ============================================================================

import { estaAbierto, estadoVisible } from './hallazgos-orden.js?v=2026-12-31h3';

/** Botones rápidos de frecuencia (días). */
export const FRECUENCIAS_RAPIDAS = Object.freeze([1, 3, 7, 14, 28]);
export const FRECUENCIA_MIN = 1;
export const FRECUENCIA_MAX = 365;
export const FRECUENCIA_POR_DEFECTO = 7;
/** Tope de fechas puntuales por hallazgo (el registro se guarda completo). */
export const MAX_FECHAS_PLAN = 24;

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Ciclo estándar de la planta (días) cuando el área no define el suyo. */
export const CICLO_ESTANDAR_DIAS = 28;

/**
 * Ciclo al que vuelve un equipo en Control de Ciclos cuando se cierra su último
 * hallazgo con seguimiento: el del área (reglas.cicloObjetivoDias), si no el de
 * la planta (operativo.cicloEstandarDias), si no 28. El mismo cálculo de
 * «defaultCycle» de Ciclos, así el equipo deja de figurar «en seguimiento».
 */
export function cicloEstandarDias(reglasArea, operativo) {
  const n = Number(reglasArea && reglasArea.cicloObjetivoDias) || Number(operativo && operativo.cicloEstandarDias) || CICLO_ESTANDAR_DIAS;
  return Math.max(1, Math.min(365, Math.round(n)));
}

/** @param {unknown} v @returns {string} aaaa-mm-dd válido o '' */
export function isoValido(v) {
  const s = String(v == null ? '' : v).trim().slice(0, 10);
  if (!ISO_RE.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? s : '';
}

/**
 * Suma días a una fecha aaaa-mm-dd (aritmética UTC, sin horario de verano).
 * @param {string} iso @param {number} dias @returns {string}
 */
export function sumarDias(iso, dias) {
  const s = isoValido(iso);
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + Math.round(Number(dias) || 0))).toISOString().slice(0, 10);
}

/**
 * Frecuencia en días entre 1 y 365; lo inválido vuelve al valor por defecto.
 * @param {unknown} v @param {number} [porDefecto]
 * @returns {number}
 */
export function normalizarFrecuencia(v, porDefecto = FRECUENCIA_POR_DEFECTO) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < FRECUENCIA_MIN) return porDefecto;
  return Math.min(FRECUENCIA_MAX, n);
}

/** «cada 7 d» @param {unknown} v @returns {string} */
export function textoFrecuencia(v) {
  return `cada ${normalizarFrecuencia(v)} d`;
}

/**
 * Fechas puntuales: válidas, sin repetir, ordenadas, con tope. Acepta arreglo u
 * objeto (la RTDB devuelve un objeto si el arreglo quedó con huecos).
 * @param {unknown} v @returns {string[]}
 */
export function normalizarFechasPlan(v) {
  const arr = Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []);
  return [...new Set(arr.map(isoValido).filter(Boolean))].sort().slice(0, MAX_FECHAS_PLAN);
}

/**
 * ¿Marcado a mano «En seguimiento»? Solo abiertos.
 * @param {any} f @returns {boolean}
 */
export function estaEnSeguimiento(f) {
  return estadoVisible(f) === 'seguimiento';
}

/**
 * Plan guardado del hallazgo.
 * @param {any} f
 * @returns {{ frecuencia: number, inicio: string, fechas: string[] }}
 */
export function planDeHallazgo(f) {
  return {
    frecuencia: normalizarFrecuencia(f && f.freqDias),
    inicio: isoValido(f && f.seguimientoInicio),
    fechas: normalizarFechasPlan(f && f.seguimientoFechas)
  };
}

/**
 * Próximo control al marcar (o al cambiar) el plan.
 * @param {{ frecuencia?: unknown, inicio?: unknown, fechas?: unknown }} plan
 * @param {string} hoy aaaa-mm-dd
 * @returns {string}
 */
export function proximoAlMarcar(plan, hoy) {
  const h = isoValido(hoy);
  const freq = normalizarFrecuencia(plan && plan.frecuencia);
  const candidatas = normalizarFechasPlan(plan && plan.fechas).filter((d) => !h || d >= h);
  const inicio = isoValido(plan && plan.inicio);
  if (inicio) candidatas.push(inicio);
  if (candidatas.length) return candidatas.sort()[0];
  return h ? sumarDias(h, freq) : '';
}

/**
 * Próximo control después de un control hecho el día `fecha`.
 * @param {{ frecuencia?: unknown, fechas?: unknown }} plan
 * @param {string} fecha aaaa-mm-dd del control realizado
 * @returns {string}
 */
export function siguienteControl(plan, fecha) {
  const d = isoValido(fecha);
  if (!d) return '';
  const pendiente = normalizarFechasPlan(plan && plan.fechas).find((x) => x > d);
  return pendiente || sumarDias(d, normalizarFrecuencia(plan && plan.frecuencia));
}

/**
 * Los próximos `n` controles a partir del próximo (incluido).
 * @param {{ frecuencia?: unknown, fechas?: unknown }} plan
 * @param {string} proximo aaaa-mm-dd
 * @param {number} [n]
 * @returns {string[]}
 */
export function proximosControles(plan, proximo, n = 3) {
  const p = isoValido(proximo);
  if (!p) return [];
  const out = [p];
  while (out.length < n) {
    const sig = siguienteControl(plan, out[out.length - 1]);
    if (!sig) break;
    out.push(sig);
  }
  return out;
}

/**
 * Estado del control para mostrar: 'vencido' (antes de hoy), 'hoy' o 'al-dia'.
 * '' si no hay fecha.
 * @param {string} proximo @param {string} hoy
 * @returns {''|'vencido'|'hoy'|'al-dia'}
 */
export function estadoControl(proximo, hoy) {
  const p = isoValido(proximo);
  const h = isoValido(hoy);
  if (!p || !h) return '';
  if (p < h) return 'vencido';
  return p === h ? 'hoy' : 'al-dia';
}

/**
 * Resumen del seguimiento para tarjeta, detalle y PDF. `activo` es false si el
 * hallazgo no está marcado «En seguimiento» (o está cerrado).
 * @param {any} f @param {string} hoy
 */
export function resumenSeguimiento(f, hoy) {
  const plan = planDeHallazgo(f);
  const activo = estaEnSeguimiento(f);
  const proximo = isoValido(f && f.proximoSeg);
  return {
    activo,
    frecuencia: plan.frecuencia,
    frecuenciaTexto: textoFrecuencia(plan.frecuencia),
    inicio: plan.inicio,
    fechas: plan.fechas,
    proximo,
    proximos: activo ? proximosControles(plan, proximo, 3) : [],
    control: activo ? estadoControl(proximo, hoy) : ''
  };
}

/**
 * Estado elegido en el formulario según lo guardado.
 * @param {any} f @returns {'abierto'|'seguimiento'|'cerrado'}
 */
export function estadoFormulario(f) {
  return f ? estadoVisible(f) : 'abierto';
}

/**
 * Cambios que el formulario aplica sobre el registro según el estado elegido.
 * Devuelve el registro nuevo (copia); no escribe nada. Las claves que quedan
 * vacías se quitan (el guardado reemplaza el registro completo por id).
 *  · 'seguimiento': estado ACTIVO, enSeguimiento true, plan y próximo control.
 *  · 'abierto': estado ACTIVO, sin marca ni plan (la frecuencia de Ciclos queda).
 *  · 'cerrado': estado RESUELTO con fecha y nota de cierre.
 * Un registro antiguo con estado EN_SEGUIMIENTO pasa a ACTIVO + enSeguimiento al
 * guardarlo, así vuelve a la lectura en vivo de los activos.
 * @param {Record<string, any>} f registro actual (o base del nuevo)
 * @param {{ estado: string, frecuencia?: unknown, inicio?: unknown, fechas?: unknown, proximo?: unknown, fechaCierre?: unknown, notaCierre?: unknown }} sel
 * @param {string} hoy
 * @returns {Record<string, any>}
 */
export function aplicarEstadoFormulario(f, sel, hoy) {
  const r = { ...f };
  const estado = sel && (sel.estado === 'seguimiento' || sel.estado === 'cerrado') ? sel.estado : 'abierto';
  const freq = normalizarFrecuencia(sel && sel.frecuencia, normalizarFrecuencia(r.freqDias));
  r.freqDias = freq;
  delete r.enSeguimiento;
  delete r.seguimientoInicio;
  delete r.seguimientoFechas;
  if (estado === 'cerrado') {
    r.estado = 'RESUELTO';
    r.fechaResuelto = isoValido(sel.fechaCierre) || isoValido(r.fechaResuelto) || isoValido(hoy);
    r.notaCierre = String((sel.notaCierre != null ? sel.notaCierre : r.notaCierre) || '').trim() || 'Condición normalizada y verificada en terreno.';
    const prox = isoValido(sel.proximo) || isoValido(r.proximoSeg);
    if (prox) r.proximoSeg = prox;
    return r;
  }
  r.estado = 'ACTIVO';
  if (!estaAbierto(f) || !f) { r.fechaResuelto = ''; r.notaCierre = ''; }
  if (estado === 'seguimiento') {
    const plan = { frecuencia: freq, inicio: isoValido(sel.inicio), fechas: normalizarFechasPlan(sel.fechas) };
    r.enSeguimiento = true;
    if (plan.inicio) r.seguimientoInicio = plan.inicio;
    if (plan.fechas.length) r.seguimientoFechas = plan.fechas;
    r.proximoSeg = isoValido(sel.proximo) || proximoAlMarcar(plan, hoy);
    return r;
  }
  const prox = isoValido(sel && sel.proximo) || isoValido(r.proximoSeg);
  if (prox) r.proximoSeg = prox;
  return r;
}
