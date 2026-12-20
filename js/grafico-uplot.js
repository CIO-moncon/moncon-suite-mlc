// ============================================================================
// js/grafico-uplot.js — Fase 4: Gráficos de series temporales con uPlot (MIT)
// ----------------------------------------------------------------------------
// Ultrarrápido y liviano (~45 KB) para tendencias de vibración, temperatura y
// aceite en centro-operaciones.html, mediciones-tag.html y sensores-dynamox.html.
// ============================================================================
// Los gráficos con la misma `claveSync` comparten cursor con la opción nativa
// `cursor.sync` de uPlot; por defecto, todos los de tendencia de la página.
import uPlot from 'uplot';
import { opcionesCursorUplot, CLAVE_TENDENCIAS } from './cursor-sync.js';

export function crearGraficoSerie({
  contenedor,
  titulo = 'Tendencia',
  timestamps = [],
  valores = [],
  unidad = 'mm/s',
  color = '#7a756f',
  width = 640,
  height = 240,
  claveSync = CLAVE_TENDENCIAS
} = {}) {
  if (!contenedor) return null;
  const opts = {
    title: titulo,
    width: Math.max(240, Number(width) || contenedor.clientWidth || 640),
    height: Math.max(160, Number(height) || 240),
    scales: { x: { time: true } },
    cursor: claveSync ? opcionesCursorUplot(claveSync) : {},
    series: [
      { label: 'Fecha' },
      { label: unidad, stroke: color, width: 2 }
    ]
  };
  return new uPlot(opts, [timestamps, valores], contenedor);
}
