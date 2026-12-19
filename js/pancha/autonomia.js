// ============================================================================
// js/pancha/autonomia.js — Etapa D: Niveles de autonomía N0–N4 y auditoría
// ----------------------------------------------------------------------------
// Nunca permite escribir en usuarios, login, registro, roles ni configuración.
// ============================================================================

export const NIVELES = ['N0', 'N1', 'N2', 'N3', 'N4'];
export const NODOS_PROHIBIDOS = [
  'usuarios',
  'roles',
  'solicitudes',
  'login',
  'registro',
  'configuracion'
];

export function esRutaProhibida(ruta) {
  const base = String(ruta || '').replace(/^\/+/, '').split('/')[0].toLowerCase();
  return NODOS_PROHIBIDOS.includes(base);
}

export function verificarPermisoEscritura({ nivelActual = 'N0', nivelRequerido = 'N1', ruta = '' } = {}) {
  if (esRutaProhibida(ruta)) {
    return { permitido: false, motivo: `Ruta protegida: ${ruta}` };
  }
  const idxActual = NIVELES.indexOf(nivelActual);
  const idxReq = NIVELES.indexOf(nivelRequerido);
  if (idxActual < 0 || idxReq < 0) {
    return { permitido: false, motivo: 'Nivel de autonomía inválido.' };
  }
  if (idxActual < idxReq) {
    return { permitido: false, motivo: `Requiere ${nivelRequerido}, actual ${nivelActual}.` };
  }
  return { permitido: true, requiereAprobacion: nivelRequerido === 'N3' };
}

export function evaluarCambioNivel({ nivelActual = 'N1', aprobacionesSeguidas = 0, rechazado = false } = {}) {
  const idx = NIVELES.indexOf(nivelActual);
  if (idx < 0) return { nivelSiguiente: 'N0', proponerSubida: false };
  if (rechazado) {
    return { nivelSiguiente: NIVELES[Math.max(0, idx - 1)], proponerSubida: false, motivo: 'Rechazo del analista' };
  }
  if (aprobacionesSeguidas >= 20 && idx < NIVELES.length - 1) {
    return { nivelSiguiente: nivelActual, proponerSubida: true, nivelPropuesto: NIVELES[idx + 1] };
  }
  return { nivelSiguiente: nivelActual, proponerSubida: false };
}

export function construirEntradaAuditoria({ quien, que, antes = null, despues = null, nivel = 'N1' } = {}) {
  return {
    fecha: new Date().toISOString(),
    quien: String(quien || 'pancha'),
    que: String(que || ''),
    nivel,
    antes,
    despues,
    deshacerDisponible: true
  };
}
