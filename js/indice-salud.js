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
//   Resultado acotado a [0, 100].
// ============================================================================

const PENALIZACION_VIB = { CRITICO: 35, ALERTA: 20, PRECAUCION: 10, NORMAL: 0, SIN_DATO: 0 };
const PENALIZACION_TEC = { CRITICO: 25, ALERTA: 15, PRECAUCION: 8, NORMAL: 0, SIN_DATO: 0 };

export function calcularIndiceSaludEquipo({
  nivelVibracion = 'SIN_DATO',
  nivelAceite = 'SIN_DATO',
  nivelTermografia = 'SIN_DATO',
  hallazgosAbiertos = [],
  diasSinMedir = 0
} = {}) {
  let score = 100;
  const desglose = {};

  const pVib = PENALIZACION_VIB[String(nivelVibracion).toUpperCase()] || 0;
  const pAce = PENALIZACION_TEC[String(nivelAceite).toUpperCase()] || 0;
  const pTer = PENALIZACION_TEC[String(nivelTermografia).toUpperCase()] || 0;
  score -= (pVib + pAce + pTer);
  desglose.vibracion = -pVib;
  desglose.aceite = -pAce;
  desglose.termografia = -pTer;

  let pHall = 0;
  for (const h of hallazgosAbiertos || []) {
    if (!h) continue;
    const est = String(h.estado || 'ACTIVO').toUpperCase();
    if (est === 'RESUELTO' || est === 'CERRADO' || est === 'DESCARTADO') continue;
    const sev = String(h.severidad || h.criticidad || '').toUpperCase();
    pHall += (sev === 'CRITICA' || sev === 'CRITICO') ? 10 : 5;
  }
  pHall = Math.min(25, pHall);
  score -= pHall;
  desglose.hallazgos = -pHall;

  const dias = Number(diasSinMedir);
  const pCiclo = Number.isFinite(dias) && dias > 28 ? Math.min(15, Math.round(dias - 28)) : 0;
  score -= pCiclo;
  desglose.ciclo = -pCiclo;

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  let banda = 'SALUDABLE';
  if (finalScore < 50) banda = 'CRITICO';
  else if (finalScore < 75) banda = 'ALERTA';
  else if (finalScore < 90) banda = 'PRECAUCION';

  return { score: finalScore, banda, desglose };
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
