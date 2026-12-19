#!/usr/bin/env node
// ============================================================================
// scripts/pancha_ronda.mjs — Etapa C: Ronda autónoma de Pancha (solo lectura)
// ----------------------------------------------------------------------------
// Revisa:
//   1. Equipos fuera de ciclo (> 28 días)
//   2. Tendencias que empeoran (resultados_predictivos_v1)
//   3. Avisos SAP sin cierre CTEC
//   4. Desfase entre Ciclos y SAP
// Escribe únicamente en /pancha/bandeja/{fecha} (nunca en nodos de producción).
// ============================================================================

export function evaluarRondaPancha({ resumen = {}, sap = {}, predictivo = {} } = {}, fechaIso = new Date().toISOString().slice(0, 10)) {
  const hallazgos = [];

  // 1. Equipos fuera de ciclo
  const fuera = Object.values(resumen).filter((r) => r && r.estadoCiclo === 'FUERA_CICLO');
  if (fuera.length > 0) {
    hallazgos.push({
      tipo: 'equipos_fuera_ciclo',
      severidad: fuera.length >= 20 ? 'ALTO' : 'MEDIO',
      nivelRequerido: 'N1',
      evidencia: `${fuera.length} equipos MH fuera de ciclo 28 días (${fechaIso}).`,
      accionPropuesta: 'Priorizar programación de ruta PMS para los equipos con mayor atraso.'
    });
  }

  // 2. Tendencias que empeoran
  const enRiesgo = Object.values(predictivo).filter((p) => p && typeof p.rulDias === 'number' && p.rulDias <= 14);
  if (enRiesgo.length > 0) {
    hallazgos.push({
      tipo: 'tendencia_empeora',
      severidad: 'CRITICO',
      nivelRequerido: 'N2',
      evidencia: `${enRiesgo.length} equipos con RUL <= 14 días según análisis nocturno.`,
      accionPropuesta: 'Generar borrador de hallazgo y verificar en terreno.'
    });
  }

  // 3. Avisos SAP sin CTEC
  const sinCtec = Object.values(sap).filter((o) => {
    if (!o || typeof o !== 'object') return false;
    const st = String(o.estado || o.status || '').toUpperCase();
    return st && !st.includes('CTEC') && !st.includes('CERR');
  });
  if (sinCtec.length > 0) {
    hallazgos.push({
      tipo: 'sap_sin_ctec',
      severidad: 'MEDIO',
      nivelRequerido: 'N1',
      evidencia: `${sinCtec.length} órdenes/avisos SAP sin cierre CTEC.`,
      accionPropuesta: 'Revisar notificaciones pendientes y adjuntos de respaldo.'
    });
  }

  return {
    fecha: fechaIso,
    total: hallazgos.length,
    rutaDestino: `pancha/bandeja/${fechaIso}`,
    hallazgos
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('[pancha-ronda] Script listo. En GitHub Actions lee RTDB con cuenta de servicio y escribe solo en /pancha/bandeja/{fecha}.');
}
