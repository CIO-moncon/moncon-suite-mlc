// @ts-check
// ============================================================================
// vibracion-global-core.js — Motor de vibración por valores globales
// (módulo puro, sin DOM ni Firebase)
// ----------------------------------------------------------------------------
// Trabaja POR PUNTO (MH + punto + dirección + unidad), no con el máximo del
// equipo por fecha (que mezcla puntos distintos):
//   1. Filtra lecturas con el equipo detenido (muy bajas frente a su nivel
//      normal) y marca atípicos aislados (Hampel).
//   2. Separa intervenciones: corte registrado (OM/intervención) o bajada
//      brusca detectada con PELT; la tendencia y la línea base se reinician
//      ahí. Subidas en escalón se informan como «salto de nivel».
//   3. Línea base robusta del segmento vigente (mediana y σ = 1,4826·MAD) con
//      límites estadísticos (alerta = base + 3σ y ≥ 1,6×; peligro = base + 6σ
//      y ≥ 2,5×) acotados por las zonas ISO 20816 de la clase de máquina.
//   4. Persistencia k de n (2 de las 3 últimas lecturas) antes de confirmar
//      una alarma; una sola lectura alta queda como «por confirmar».
//   5. CUSUM tabular contra la línea base (alerta temprana de desplazamiento
//      sostenido) y velocidad de cambio (Theil-Sen, mm/s cada 30 días).
//   6. RUL por punto con rulRobusto (segmento vigente, rango P10–P90).
// ============================================================================

import { evaluarVibracionConLimites } from './umbrales-norma.js?v=2026-12-26r31';
import { mediana, sigmaRobusta, picosAislados, pelt, cusum, pendienteTheilSen } from './estadistica-robusta-core.js?v=2026-12-31m1';
import { rulRobusto, bajadasDetectadas } from './rul-robusto-core.js?v=2026-12-31m1';

const DIA = 86400000;

/** Parámetros por defecto (docs/motores-analisis.md). */
export const CRITERIOS_VIBRACION = Object.freeze({
  /** Lectura < máx(0,1 mm/s, 25 % de la mediana) = equipo detenido. */
  detenidoAbs: 0.1,
  detenidoRel: 0.25,
  lecturasBase: 6,
  kAlerta: 3,
  kPeligro: 6,
  factorAlerta: 1.6,
  factorPeligro: 2.5,
  persistenciaK: 2,
  persistenciaN: 3,
  razonEscalon: 1.5
});

/**
 * Fecha 'aaaa-mm-dd' → ms UTC (NaN si no es fecha).
 * @param {unknown} f
 * @returns {number}
 */
function msFecha(f) {
  const s = String(f ?? '');
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? Date.parse(`${s.slice(0, 10)}T00:00:00Z`) : NaN;
}

/**
 * Umbral bajo el cual una lectura se considera con el equipo detenido.
 * @param {number[]} vals
 * @returns {number}
 */
export function umbralDetenido(vals) {
  const pos = vals.filter((v) => v > 0);
  const med = mediana(pos);
  return Math.max(CRITERIOS_VIBRACION.detenidoAbs, CRITERIOS_VIBRACION.detenidoRel * (med || 0));
}

/**
 * @typedef {Object} EvaluacionPunto
 * @property {string} id
 * @property {string} etiqueta
 * @property {number} lecturas
 * @property {number} detenidas
 * @property {number} atipicas
 * @property {number|null} ultimo
 * @property {string} fechaUltimo
 * @property {string} zonaIso
 * @property {{media:number, sigma:number, alerta:number, peligro:number, n:number, desde:string}|null} base
 * @property {'NORMAL'|'PRECAUCION'|'ALERTA'|'CRITICO'|'SIN_DATO'} nivel
 * @property {boolean} confirmada
 * @property {Array<{fecha:string, tipo:'intervencion'|'escalon', razon:number, origen:'registro'|'detectado'}>} cambios
 * @property {string} segmentoDesde
 * @property {number|null} velocidad30d
 * @property {string} cusumDesde
 * @property {import('./rul-robusto-core.js').ResultadoRulRobusto} rul
 * @property {string[]} razones
 */

/**
 * Evalúa un punto de medición (serie de valores globales mm/s).
 * @param {{id:string, label?:string, points:Array<{fecha:string, val:number}>}} serie
 * @param {{limites:{ab:number, bc:number, cd:number}, cortesMs?:number[], ahora?:number}} o
 * @returns {EvaluacionPunto}
 */
export function evaluarPuntoVibracion(serie, { limites, cortesMs = [], ahora = Date.now() }) {
  const C = CRITERIOS_VIBRACION;
  const todos = (serie.points || [])
    .map((p) => ({ fecha: String(p.fecha).slice(0, 10), ms: msFecha(p.fecha), val: Number(p.val) }))
    .filter((p) => Number.isFinite(p.ms) && Number.isFinite(p.val) && p.val >= 0)
    .sort((a, b) => a.ms - b.ms);
  const umbralDet = umbralDetenido(todos.map((p) => p.val));
  const operando = todos.filter((p) => p.val >= umbralDet);
  const marcas = picosAislados(operando.map((p) => p.val));
  const n0 = operando.length;
  // El último punto alto no es «atípico» si el anterior también está alto: es el estado actual.
  if (n0 >= 2 && marcas[n0 - 1] && operando[n0 - 2].val > operando[n0 - 1].val * 0.8) marcas[n0 - 1] = false;
  const limpios = operando.filter((_, i) => !marcas[i]);
  /** @type {EvaluacionPunto['cambios']} */
  const cambios = [];
  (cortesMs || []).filter(Number.isFinite).forEach((c) => cambios.push({ fecha: new Date(c).toISOString().slice(0, 10), tipo: 'intervencion', razon: NaN, origen: 'registro' }));
  bajadasDetectadas(limpios).forEach((b) => cambios.push({ fecha: new Date(b.ms).toISOString().slice(0, 10), tipo: 'intervencion', razon: Math.round(b.razon * 100) / 100, origen: 'detectado' }));
  const inicioSeg = Math.max(-Infinity, ...cambios.map((c) => msFecha(c.fecha)));
  const seg = limpios.filter((p) => !Number.isFinite(inicioSeg) || p.ms >= inicioSeg);
  // Escalones hacia arriba dentro del segmento vigente.
  if (seg.length >= 4) {
    const logs = seg.map((p) => Math.log(Math.max(p.val, 1e-3)));
    pelt(logs, { minTramo: 2 }).forEach((c) => {
      const antes = mediana(seg.slice(Math.max(0, c - 3), c).map((p) => p.val));
      const desp = mediana(seg.slice(c, c + 3).map((p) => p.val));
      if (antes && desp && desp / antes >= C.razonEscalon && seg[c].val / seg[c - 1].val >= C.razonEscalon * 0.9) cambios.push({ fecha: seg[c].fecha, tipo: 'escalon', razon: Math.round((desp / antes) * 100) / 100, origen: 'detectado' });
    });
  }
  cambios.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const ult = seg[seg.length - 1] || limpios[limpios.length - 1] || null;
  // Última lectura real con el equipo operando (aunque se vea como pico aislado).
  const ultReal = operando[operando.length - 1] || null;
  const razones = [];
  /** @type {EvaluacionPunto['base']} */
  let base = null;
  if (seg.length >= 3) {
    const prim = seg.slice(0, Math.min(C.lecturasBase, seg.length)).map((p) => p.val);
    const med = /** @type {number} */ (mediana(prim));
    const sig = Math.max(/** @type {number} */ (sigmaRobusta(prim)), 0.1 * med, 0.05);
    const alerta = Math.min(Math.max(med + C.kAlerta * sig, C.factorAlerta * med), limites.bc);
    const peligro = Math.min(Math.max(med + C.kPeligro * sig, C.factorPeligro * med), limites.cd);
    base = { media: r2(med), sigma: r2(sig), alerta: r2(Math.min(alerta, peligro)), peligro: r2(peligro), n: prim.length, desde: seg[0].fecha };
  }
  let nivel = /** @type {EvaluacionPunto['nivel']} */ (ult ? 'NORMAL' : 'SIN_DATO');
  let confirmada = false;
  const iso = ult ? evaluarVibracionConLimites(ult.val, limites) : null;
  if (ult) {
    const recientes = seg.slice(-C.persistenciaN);
    const limA = base ? base.alerta : limites.bc;
    const limP = base ? base.peligro : limites.cd;
    const sobreA = recientes.filter((p) => p.val > limA).length;
    const sobreP = recientes.filter((p) => p.val > limP).length;
    const sobreCd = recientes.filter((p) => p.val > limites.cd).length;
    // Una alarma confirmada exige que la ÚLTIMA lectura siga sobre el límite
    // (además de k de n): si acaba de bajar, puede ser una intervención.
    const ultSobre = (lim) => ult.val > lim;
    if ((sobreCd >= C.persistenciaK && ultSobre(limites.cd)) || ult.val >= 1.5 * limites.cd) { nivel = 'CRITICO'; confirmada = true; razones.push(`Zona D ISO (${nc(ult.val)} mm/s > ${nc(limites.cd)}) en ${sobreCd} de las últimas ${recientes.length} lecturas.`); } else if (sobreP >= C.persistenciaK && ultSobre(limP)) { nivel = 'ALERTA'; confirmada = true; razones.push(`${sobreP} de ${recientes.length} lecturas sobre el límite de peligro de su línea base (${nc(limP)} mm/s).`); } else if (sobreA >= C.persistenciaK && ultSobre(limA)) { nivel = 'ALERTA'; confirmada = true; razones.push(`${sobreA} de ${recientes.length} lecturas sobre el límite de alerta de su línea base (${nc(limA)} mm/s, base ${base ? nc(base.media) : '—'}).`); } else if (ult.val > limA) { nivel = 'PRECAUCION'; razones.push(`Última lectura ${nc(ult.val)} mm/s sobre ${nc(limA)} pero sin repetir: confirmar con otra medición.`); } else if (sobreA >= C.persistenciaK) { nivel = 'PRECAUCION'; razones.push(`La última lectura bajó a ${nc(ult.val)} mm/s tras ${sobreA} lecturas altas: posible intervención, confirmar con la próxima medición.`); }
    if (ultReal && ultReal !== ult && ultReal.val >= 1.5 * limites.cd) { nivel = 'CRITICO'; razones.unshift(`Última lectura ${nc(ultReal.val)} mm/s, 1,5 veces o más sobre C/D (${nc(limites.cd)}): verificar de inmediato aunque esté aislada.`); }
    if (iso && iso.nivel === 'ALERTA' && nivel === 'NORMAL') { nivel = 'PRECAUCION'; razones.push(`Zona C ISO (${nc(ult.val)} > ${nc(limites.bc)} mm/s) con su línea base ya alta.`); }
  }
  // CUSUM contra la línea base (desplazamiento sostenido aunque no cruce límites).
  let cusumDesde = '';
  if (base && seg.length >= base.n + 3) {
    const cs = cusum(seg.slice(base.n).map((p) => p.val), { media: base.media, sigma: base.sigma });
    if (cs.alto !== null) {
      cusumDesde = seg[base.n + cs.alto].fecha;
      if (nivel === 'NORMAL') { nivel = 'PRECAUCION'; }
      razones.push(`CUSUM: el nivel se desplazó sobre su línea base desde ${fc(cusumDesde)}.`);
    }
  }
  const esc = cambios.filter((c) => c.tipo === 'escalon').pop();
  if (esc) razones.push(`Salto de nivel ×${String(esc.razon).replace('.', ',')} el ${fc(esc.fecha)}.`);
  const vel = seg.length >= 4 ? pendienteTheilSen(seg.map((p) => p.ms / DIA), seg.map((p) => p.val)) : null;
  const rul = rulRobusto({
    pts: operando.map((p) => ({ ms: p.ms, val: p.val })),
    umbral: limites.cd,
    ahora,
    cortesMs,
    umbralDetenido: umbralDet
  });
  return {
    id: serie.id,
    etiqueta: String(serie.label || serie.id).replace(/^\[VIB\]\s*/, '').replace(/\s*\(mm\/s\)\s*$/, ''),
    lecturas: todos.length,
    detenidas: todos.length - operando.length,
    atipicas: operando.length - limpios.length,
    ultimo: ult ? ult.val : null,
    fechaUltimo: ult ? ult.fecha : '',
    zonaIso: iso ? iso.zona : '—',
    base,
    nivel,
    confirmada,
    cambios,
    segmentoDesde: seg.length ? seg[0].fecha : '',
    velocidad30d: vel === null ? null : r2(vel * 30, 3),
    cusumDesde,
    rul,
    razones
  };
}

/**
 * Evalúa todas las series mm/s de un equipo (las de buildCrossSeries, sin el
 * máximo global) y resume el peor punto confirmado y el RUL que manda.
 * @param {Array<{id:string, label?:string, unit?:string, source?:string, points:Array<{fecha:string, val:number}>}>} series
 * @param {{limites:{ab:number, bc:number, cd:number}, cortesMs?:number[], ahora?:number}} o
 */
export function evaluarVibracionGlobal(series, o) {
  const pts = (series || []).filter((s) => s && s.unit === 'mm/s' && s.source !== 'oil' && !/__GLOBAL/.test(String(s.id)) && Array.isArray(s.points) && s.points.length);
  const puntos = pts.map((s) => evaluarPuntoVibracion(s, o));
  const peso = { SIN_DATO: 0, NORMAL: 1, PRECAUCION: 2, ALERTA: 3, CRITICO: 4 };
  puntos.sort((a, b) => peso[b.nivel] - peso[a.nivel] || (b.ultimo ?? 0) - (a.ultimo ?? 0));
  const peor = puntos[0] || null;
  const conBase = puntos.filter((p) => p.rul.estado === 'ok' || p.rul.estado === 'superado').sort((a, b) => (a.rul.dias ?? Infinity) - (b.rul.dias ?? Infinity));
  const rulPunto = conBase[0] || null;
  const estables = puntos.filter((p) => p.rul.estado === 'estable').length;
  const insuf = puntos.filter((p) => p.rul.estado === 'insuficiente');
  /** @type {import('./rul-robusto-core.js').ResultadoRulRobusto|null} */
  let rul = rulPunto ? rulPunto.rul : null;
  if (!rul && puntos.length) {
    rul = estables && !insuf.length
      ? { ...puntos[0].rul, estado: 'estable', motivo: 'Todos los puntos sin alza clara en su segmento vigente.' }
      : (estables ? { ...puntos.find((p) => p.rul.estado === 'estable').rul, motivo: `${estables} puntos estables y ${insuf.length} con datos insuficientes.` } : { ...insuf[0].rul });
  }
  const intervenciones = puntos.flatMap((p) => p.cambios.filter((c) => c.tipo === 'intervencion' && c.origen === 'detectado').map((c) => ({ ...c, punto: p.etiqueta })));
  return {
    puntos,
    nivel: peor ? peor.nivel : 'SIN_DATO',
    peor,
    rul,
    rulPunto: rulPunto ? rulPunto.etiqueta : '',
    intervencionesDetectadas: intervenciones,
    lecturasDetenidas: puntos.reduce((a, p) => a + p.detenidas, 0),
    razones: peor && peor.nivel !== 'NORMAL' ? peor.razones.map((t) => `${peor.etiqueta}: ${t}`) : []
  };
}

/** Número con coma decimal (informes en es-CL). @param {number} n */
function nc(n) {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

/** aaaa-mm-dd → dd-mm-aaaa. @param {string} f */
function fc(f) {
  return /^\d{4}-\d{2}-\d{2}/.test(f) ? `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}` : f;
}

/** @param {number} n @param {number} [d] */
function r2(n, d = 2) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
