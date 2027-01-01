// ============================================================================
// indice-salud.js — Índice de Salud 0–100 + Alarma Estadística 3σ (FASE 6)
// ----------------------------------------------------------------------------
// Fórmula documentada:
//   Base = 100
//   - Vibración:   CRITICO -35 | ALERTA -20 | PRECAUCION -10
//   - Aceite:      CRITICO -25 | ALERTA -15 | PRECAUCION -8
//   - Termografía: CRITICO -25 | ALERTA -15 | PRECAUCION -8
//   - Hallazgos abiertos: -10 c/crítico, -5 c/alerta o media (máx -25)
//   - Días sin medir (> 28 d): -1 por día adicional (máx -15)
//   - Detenciones imprevistas recientes de Paradas (la ventana la da quien
//     llama, 30 d en el Centro 360°): -10 c/catastrófica, -5 c/imprevista
//     (máx -15). Tope: catastrófica → ALERTA (≤ 74), imprevista → PRECAUCION (≤ 89).
//   Resultado acotado a [0, 100].
//
// Índice v2 (2027-01-01, etapa 1 de «todo en función de la salud del activo»;
// lo arma js/salud-activo-core.js, que pone fuente, fecha y enlace a cada punto).
// Entradas nuevas, todas opcionales (sin ellas el número es el de siempre):
//   - cicloDias: los días sin medir se cuentan sobre el ciclo del equipo (área
//     o seguimiento), no sobre 28 fijo; diasSinMedir null = «sin fecha» (0 pts).
//   - Seguimiento activo con control vencido: -5 c/u (máx -10).
//   - OM SAP vencidas (pendiente o reprogramada tras su semana PMS): -3 c/u (máx -9).
//   - RUL P50 del nightly < 30 d: -10; < 90 d: -5. probZonaD30d >= 0,5 → ALERTA (≤ 74).
//   - Anomalía Dynamox vigente: -5 (-10 si ya cruza la frontera B/C ISO).
//   - Tendencia de aceite D7720 en alarma con el nivel absoluto normal: -5.
//   Es INFORMATIVO: no cambia estados, alarmas, A1/A2, ISO ni el ciclo.
//
// "El peor estado manda" (2026-12-25): una técnica en CRITICO, o un hallazgo
// crítico abierto, deja el índice en banda CRITICO (≤ 49) aunque el resto esté
// bien; ALERTA lo deja en ≤ 74 y PRECAUCION en ≤ 89. Así una sola señal grave
// no se diluye en el promedio.
//
// Planta lineal: cualquier equipo detenido detiene la línea, así que todos los
// equipos pesan igual (criticidad 1) y el índice de la planta es el del peor
// equipo (indiceLineaPlanta), no un promedio.
// ============================================================================

import { esHallazgoAbierto, normalizarSeveridadHallazgo } from './umbrales-norma.js?v=2026-12-26r31';

const TOPE_POR_ESTADO = { CRITICO: 49, ALERTA: 74, PRECAUCION: 89 };
const ORDEN_ESTADO = { CRITICO: 3, ALERTA: 2, PRECAUCION: 1, NORMAL: 0, SIN_DATO: 0 };
const normEstado = (s) => {
  const t = String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/CRIT|EMERG|DETEN/.test(t)) return 'CRITICO';
  if (/ALERT|ALTA/.test(t)) return 'ALERTA';
  if (/PRECAU|MEDIA/.test(t)) return 'PRECAUCION';
  if (/NORMAL|OK|BAJA/.test(t)) return 'NORMAL';
  return 'SIN_DATO';
};

const PENALIZACION_VIB = { CRITICO: 35, ALERTA: 20, PRECAUCION: 10, NORMAL: 0, SIN_DATO: 0 };
const PENALIZACION_TEC = { CRITICO: 25, ALERTA: 15, PRECAUCION: 8, NORMAL: 0, SIN_DATO: 0 };

export function calcularIndiceSaludEquipo({
  nivelVibracion = 'SIN_DATO',
  nivelAceite = 'SIN_DATO',
  nivelTermografia = 'SIN_DATO',
  hallazgosAbiertos = [],
  diasSinMedir = 0,
  detencionesRecientes = [],
  cicloDias = 28,
  seguimientosVencidos = [],
  omVencidas = [],
  rul = null,
  anomalia = null,
  tendenciaAceite = null
} = {}) {
  let score = 100;
  const desglose = {};

  const nVib = normEstado(nivelVibracion);
  const nAce = normEstado(nivelAceite);
  const nTer = normEstado(nivelTermografia);
  const pVib = PENALIZACION_VIB[nVib] || 0;
  const pAce = PENALIZACION_TEC[nAce] || 0;
  const pTer = PENALIZACION_TEC[nTer] || 0;
  // Peor estado entre técnicas y hallazgos abiertos (para el tope).
  let peor = { estado: 'NORMAL', fuente: '' };
  const considerar = (estado, fuente) => { if (ORDEN_ESTADO[estado] > ORDEN_ESTADO[peor.estado]) peor = { estado, fuente }; };
  considerar(nVib, 'Vibraciones');
  considerar(nAce, 'Aceite');
  considerar(nTer, 'Termografía');
  score -= (pVib + pAce + pTer);
  desglose.vibracion = -pVib;
  desglose.aceite = -pAce;
  desglose.termografia = -pTer;

  let pHall = 0;
  let nHallCrit = 0;
  let nHallOtros = 0;
  for (const h of hallazgosAbiertos || []) {
    if (!h) continue;
    if (!esHallazgoAbierto(h)) continue;
    // Misma escala que umbrales-norma (A2 = crítico, A1 = alerta, tildes incluidas).
    const sevRaw = h.severidad || h.criticidad || '';
    const nivelNorma = normalizarSeveridadHallazgo(sevRaw);
    const eh = nivelNorma !== 'SIN_DATO' ? nivelNorma : normEstado(sevRaw);
    pHall += eh === 'CRITICO' ? 10 : 5;
    if (eh === 'CRITICO') nHallCrit += 1; else nHallOtros += 1;
    considerar(eh === 'CRITICO' ? 'CRITICO' : (eh === 'ALERTA' ? 'ALERTA' : 'PRECAUCION'), 'Hallazgo abierto');
  }
  pHall = Math.min(25, pHall);
  score -= pHall;
  desglose.hallazgos = -pHall;

  // Detenciones imprevistas de Paradas (las planificadas no cuentan).
  let pDet = 0;
  let nCatas = 0;
  let nImprev = 0;
  for (const det of detencionesRecientes || []) {
    if (!det) continue;
    const imprevista = det.imprevista !== undefined ? Boolean(det.imprevista) : String(det.tipo || '').trim().toUpperCase() !== 'PLANIFICADA';
    if (!imprevista) continue;
    const catastrofica = Boolean(det.catastrofica);
    pDet += catastrofica ? 10 : 5;
    if (catastrofica) nCatas += 1; else nImprev += 1;
    considerar(catastrofica ? 'ALERTA' : 'PRECAUCION', 'Detención imprevista');
  }
  pDet = Math.min(15, pDet);
  score -= pDet;
  desglose.detenciones = -pDet;

  // Días sin medir sobre el ciclo del equipo (28 d si no se indica). null/'' = sin fecha: no resta.
  const ciclo = Number.isFinite(Number(cicloDias)) && Number(cicloDias) > 0 ? Math.round(Number(cicloDias)) : 28;
  const dias = diasSinMedir === null || diasSinMedir === undefined || diasSinMedir === '' ? NaN : Number(diasSinMedir);
  const pCiclo = Number.isFinite(dias) && dias > ciclo ? Math.min(15, Math.round(dias - ciclo)) : 0;
  score -= pCiclo;
  desglose.ciclo = -pCiclo;

  // Seguimientos del módulo con el control vencido (los al día no restan).
  const nSegVenc = (seguimientosVencidos || []).filter(Boolean).length;
  const pSeg = Math.min(10, nSegVenc * 5);
  score -= pSeg;
  desglose.seguimientos = -pSeg;

  // OM SAP vencidas (pendientes o reprogramadas después de su semana PMS).
  const nOm = (omVencidas || []).filter(Boolean).length;
  const pOm = Math.min(9, nOm * 3);
  score -= pOm;
  desglose.omVencidas = -pOm;

  // RUL del análisis nocturno (P50 hasta zona D) y probabilidad de zona D en 30 días.
  const p50 = rul && Number.isFinite(Number(rul.p50)) ? Number(rul.p50) : null;
  const pRul = p50 === null ? 0 : (p50 < 30 ? 10 : (p50 < 90 ? 5 : 0));
  score -= pRul;
  desglose.rul = -pRul;
  const prob30 = rul && Number.isFinite(Number(rul.prob30)) ? Number(rul.prob30) : null;
  if (prob30 !== null && prob30 >= 0.5) considerar('ALERTA', 'RUL (zona D en 30 días)');

  // Anomalía Dynamox vigente del nightly.
  const pAnom = anomalia ? (anomalia.cruzaIso ? 10 : 5) : 0;
  score -= pAnom;
  desglose.anomalia = -pAnom;

  // Tendencia de aceite (límites estadísticos D7720) solo si el nivel absoluto está normal.
  const nTend = tendenciaAceite ? normEstado(tendenciaAceite.nivel) : 'NORMAL';
  const pTend = (nTend === 'PRECAUCION' || nTend === 'ALERTA' || nTend === 'CRITICO') && (nAce === 'NORMAL' || nAce === 'SIN_DATO') ? 5 : 0;
  score -= pTend;
  desglose.tendenciaAceite = -pTend;

  const tope = TOPE_POR_ESTADO[peor.estado];
  const aditivo = Math.round(score);
  if (tope !== undefined && score > tope) score = tope;
  desglose.peorEstadoManda = tope !== undefined && aditivo > tope ? tope - aditivo : 0;
  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  let banda = 'SALUDABLE';
  if (finalScore < 50) banda = 'CRITICO';
  else if (finalScore < 75) banda = 'ALERTA';
  else if (finalScore < 90) banda = 'PRECAUCION';

  // «Por qué»: cada factor que bajó el índice, del que más pesa al que menos.
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const factores = [];
  const nivelTxt = (n) => ({ CRITICO: 'crítico', ALERTA: 'alerta', PRECAUCION: 'precaución' }[n] || n.toLowerCase());
  if (pVib) factores.push({ clave: 'vibracion', factor: 'Vibraciones', puntos: -pVib, detalle: `nivel ${nivelTxt(nVib)} (ISO 20816)` });
  if (pAce) factores.push({ clave: 'aceite', factor: 'Aceite', puntos: -pAce, detalle: `nivel ${nivelTxt(nAce)}` });
  if (pTer) factores.push({ clave: 'termografia', factor: 'Termografía', puntos: -pTer, detalle: `nivel ${nivelTxt(nTer)}` });
  if (pHall) {
    const partes = [nHallCrit ? `${plural(nHallCrit, 'crítico', 'críticos')} (−10 c/u)` : '', nHallOtros ? `${plural(nHallOtros, 'en alerta o media', 'en alerta o media')} (−5 c/u)` : ''].filter(Boolean);
    factores.push({ clave: 'hallazgos', factor: 'Hallazgos abiertos', puntos: -pHall, detalle: `${partes.join(' y ')}${pHall === 25 && nHallCrit * 10 + nHallOtros * 5 > 25 ? ', tope −25' : ''}` });
  }
  if (pDet) {
    const partes = [nCatas ? `${plural(nCatas, 'catastrófica', 'catastróficas')} (−10 c/u)` : '', nImprev ? `${plural(nImprev, 'imprevista', 'imprevistas')} (−5 c/u)` : ''].filter(Boolean);
    factores.push({ clave: 'detenciones', factor: 'Detenciones recientes', puntos: -pDet, detalle: `${partes.join(' y ')}${pDet === 15 && nCatas * 10 + nImprev * 5 > 15 ? ', tope −15' : ''}` });
  }
  if (pCiclo) factores.push({ clave: 'ciclo', factor: 'Días sin medir', puntos: -pCiclo, detalle: `${Math.round(dias)} días (−1 por día sobre ${ciclo}${pCiclo === 15 ? ', tope −15' : ''})` });
  if (pSeg) factores.push({ clave: 'seguimientos', factor: 'Seguimiento con control vencido', puntos: -pSeg, detalle: `${plural(nSegVenc, 'seguimiento vencido', 'seguimientos vencidos')} (−5 c/u${pSeg === 10 && nSegVenc * 5 > 10 ? ', tope −10' : ''})` });
  if (pOm) factores.push({ clave: 'omVencidas', factor: 'OM vencidas', puntos: -pOm, detalle: `${plural(nOm, 'OM pendiente o reprogramada', 'OM pendientes o reprogramadas')} tras su semana PMS (−3 c/u${pOm === 9 && nOm * 3 > 9 ? ', tope −9' : ''})` });
  if (pRul) factores.push({ clave: 'rul', factor: 'RUL', puntos: -pRul, detalle: `P50 ${p50} ${p50 === 1 ? 'día' : 'días'} hasta zona D (${pRul === 10 ? 'menos de 30 días' : 'menos de 90 días'})` });
  if (pAnom) factores.push({ clave: 'anomalia', factor: 'Anomalía Dynamox', puntos: -pAnom, detalle: anomalia.cruzaIso ? 'comportamiento anómalo, ya sobre la frontera B/C ISO' : 'comportamiento anómalo vigente, sin cruzar ISO' });
  if (pTend) factores.push({ clave: 'tendenciaAceite', factor: 'Tendencia de aceite', puntos: -pTend, detalle: `nivel normal, pero la tendencia D7720 está en ${nivelTxt(nTend)}` });
  if (desglose.peorEstadoManda) factores.push({ clave: 'peorEstado', factor: 'El peor estado manda', puntos: desglose.peorEstadoManda, detalle: `${peor.fuente} en ${nivelTxt(peor.estado)}: el índice queda en ${tope} o menos` });
  factores.sort((a, b) => a.puntos - b.puntos);

  return { score: finalScore, indice: finalScore, banda, desglose, peorEstado: peor.estado, limitante: peor.fuente, factores };
}

/**
 * Texto corto del «por qué» del índice: "Vibraciones −35: nivel crítico…; …".
 * @param {{factores?: Array<{factor:string, puntos:number, detalle:string}>}} salud
 */
export function textoFactoresSalud(salud) {
  const f = (salud && salud.factores) || [];
  if (!f.length) return 'Ningún factor bajó el índice.';
  return f.map((x) => `${x.factor} ${String(x.puntos).replace('-', '−')}: ${x.detalle}`).join('; ');
}

/**
 * Índice de la línea (planta en serie): el del peor equipo. Devuelve también
 * cuántos equipos hay en cada banda y cuáles limitan la línea.
 * @param equipos [{ mh, score, banda }]
 */
export function indiceLineaPlanta(equipos = []) {
  const lista = (equipos || []).filter((e) => e && Number.isFinite(Number(e.score)));
  const porBanda = { CRITICO: 0, ALERTA: 0, PRECAUCION: 0, SALUDABLE: 0 };
  lista.forEach((e) => { porBanda[e.banda in porBanda ? e.banda : 'SALUDABLE'] += 1; });
  if (!lista.length) return { score: null, banda: 'SIN_DATO', limitantes: [], porBanda, equipos: 0 };
  const min = Math.min(...lista.map((e) => Number(e.score)));
  const limitantes = lista.filter((e) => Number(e.score) === min).map((e) => e.mh);
  const banda = min < 50 ? 'CRITICO' : (min < 75 ? 'ALERTA' : (min < 90 ? 'PRECAUCION' : 'SALUDABLE'));
  return { score: min, banda, limitantes, porBanda, equipos: lista.length };
}

export function evaluarAlarmaEstadistica3Sigma(valorActual, historial = []) {
  const actual = Number(valorActual);
  const nums = (historial || []).map(Number).filter(Number.isFinite);
  if (!Number.isFinite(actual) || nums.length < 5) {
    return { activa: false, motivo: 'Muestras insuficientes (< 5) para línea base 3σ' };
  }
  const media = nums.reduce((a, b) => a + b, 0) / nums.length;
  const varianza = nums.reduce((a, b) => a + (b - media) ** 2, 0) / nums.length;
  const sigma = Math.sqrt(varianza);
  const limite3Sigma = media + 3 * sigma;
  const activa = sigma > 0 && actual > limite3Sigma;
  return {
    activa,
    media: Number(media.toFixed(3)),
    sigma: Number(sigma.toFixed(3)),
    limite3Sigma: Number(limite3Sigma.toFixed(3)),
    valorActual: actual
  };
}
