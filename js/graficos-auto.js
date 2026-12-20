// ============================================================================
// js/graficos-auto.js — Etapa 5 (Punto 58)
// ----------------------------------------------------------------------------
// Genera especificaciones declarativas de gráficos automáticos (compatibles con
// uPlot MIT) por reglas para el informe mensual, sin dependencias externas.
// ============================================================================

export function generarEspecificacionesInformeMensual(resumen = {}) {
  const specs = [];

  const porArea = Array.isArray(resumen.porArea) ? resumen.porArea : [];
  if (porArea.length > 0) {
    specs.push({
      id: 'cumplimiento_area',
      motor: 'uPlot (MIT)',
      tipo: 'barras',
      titulo: 'Cumplimiento de ciclo 28 días por área',
      labels: porArea.map((a) => String(a.area || 'S/A')),
      series: [
        {
          label: 'Cumplimiento (%)',
          color: '#7a756f',
          values: porArea.map((a) => Number(a.cumplimientoPct ?? 0))
        }
      ]
    });
  }

  const tendencia = Array.isArray(resumen.tendenciaSemanal) ? resumen.tendenciaSemanal : [];
  if (tendencia.length >= 2) {
    specs.push({
      id: 'tendencia_alarmas',
      motor: 'uPlot (MIT)',
      tipo: 'linea',
      titulo: 'Evolución semanal de alertas críticas',
      labels: tendencia.map((t) => String(t.semana || '')),
      series: [
        {
          label: 'Críticos activos',
          color: '#C62828',
          values: tendencia.map((t) => Number(t.criticos ?? 0))
        }
      ]
    });
  }

  const topRiesgo = Array.isArray(resumen.topRiesgo) ? resumen.topRiesgo.slice(0, 10) : [];
  if (topRiesgo.length > 0) {
    specs.push({
      id: 'top_riesgo',
      motor: 'uPlot (MIT)',
      tipo: 'barras_horizontales',
      titulo: 'Top equipos en riesgo (Índice de salud)',
      labels: topRiesgo.map((e) => String(e.mh || '')),
      series: [
        {
          label: 'Riesgo (100 - salud)',
          color: '#B45309',
          values: topRiesgo.map((e) => Math.max(0, 100 - Number(e.salud ?? 100)))
        }
      ]
    });
  }

  return specs;
}
