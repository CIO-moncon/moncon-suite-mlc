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
// "El peor estado manda" (2026-12-25): una técnica en CRITICO, o un hallazgo
// crítico abierto, deja el índice en banda CRITICO (≤ 49) aunque el resto esté
// bien; ALERTA lo deja en ≤ 74 y PRECAUCION en ≤ 89. Así una sola señal grave
// no se diluye en el promedio.
//
// Planta lineal: cualquier equipo detenido detiene la línea, así que todos los
// equipos pesan igual (criticidad 1) y el índice de la planta es el del peor
// equipo (indiceLineaPlanta), no un promedio.
// ============================================================================

import { esHallazgoAbierto, normalizarSeveridadHallazgo } from './umbrales-norma.js?v=2026-12-26r29';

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
  detencionesRecientes = []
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
  for (const h of hallazgosAbiertos || []) {
    if (!h) continue;
    if (!esHallazgoAbierto(h)) continue;
    // Misma escala que umbrales-norma (A2 = crítico, A1 = alerta, tildes incluidas).
    const sevRaw = h.severidad || h.criticidad || '';
    const nivelNorma = normalizarSeveridadHallazgo(sevRaw);
    const eh = nivelNorma !== 'SIN_DATO' ? nivelNorma : normEstado(sevRaw);
    pHall += eh === 'CRITICO' ? 10 : 5;
    considerar(eh === 'CRITICO' ? 'CRITICO' : (eh === 'ALERTA' ? 'ALERTA' : 'PRECAUCION'), 'Hallazgo abierto');
  }
  pHall = Math.min(25, pHall);
  score -= pHall;
  desglose.hallazgos = -pHall;

  // Detenciones imprevistas de Paradas (las planificadas no cuentan).
  let pDet = 0;
  for (const det of detencionesRecientes || []) {
    if (!det) continue;
    const imprevista = det.imprevista !== undefined ? Boolean(det.imprevista) : String(det.tipo || '').trim().toUpperCase() !== 'PLANIFICADA';
    if (!imprevista) continue;
    const catastrofica = Boolean(det.catastrofica);
    pDet += catastrofica ? 10 : 5;
    considerar(catastrofica ? 'ALERTA' : 'PRECAUCION', 'Detención imprevista');
  }
  pDet = Math.min(15, pDet);
  score -= pDet;
  desglose.detenciones = -pDet;

  const dias = Number(diasSinMedir);
  const pCiclo = Number.isFinite(dias) && dias > 28 ? Math.min(15, Math.round(dias - 28)) : 0;
  score -= pCiclo;
  desglose.ciclo = -pCiclo;

  const tope = TOPE_POR_ESTADO[peor.estado];
  const aditivo = Math.round(score);
  if (tope !== undefined && score > tope) score = tope;
  desglose.peorEstadoManda = tope !== undefined && aditivo > tope ? tope - aditivo : 0;
  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  let banda = 'SALUDABLE';
  if (finalScore < 50) banda = 'CRITICO';
  else if (finalScore < 75) banda = 'ALERTA';
  else if (finalScore < 90) banda = 'PRECAUCION';

  return { score: finalScore, indice: finalScore, banda, desglose, peorEstado: peor.estado, limitante: peor.fuente };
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
