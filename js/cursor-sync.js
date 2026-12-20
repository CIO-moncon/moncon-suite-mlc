// ============================================================================
// js/cursor-sync.js — Cursor sincronizado entre gráficos de tendencia de una
// misma página.
// ----------------------------------------------------------------------------
// - uPlot (MIT, © Leon Sorokin): se usa su opción nativa `cursor.sync` con una
//   clave común (`opcionesCursorUplot`), sin copiar código de uPlot.
// - Chart.js (MIT): los gráficos actuales de Centro de Operaciones son Chart.js;
//   `pluginCursorSincronizado` replica la misma idea (misma clave → al pasar el
//   cursor por una fecha, los demás gráficos marcan esa misma fecha).
// ============================================================================

export const CLAVE_TENDENCIAS = 'moncon-tendencias';

/** Opción `cursor` de uPlot para unirse a un grupo de sincronización. */
export function opcionesCursorUplot(clave = CLAVE_TENDENCIAS) {
  return { sync: { key: clave, setSeries: true } };
}

/** Índice de la misma etiqueta (fecha ISO u otra) en otro eje X; -1 si no está. */
export function indiceEquivalente(etiquetas, etiqueta) {
  if (!Array.isArray(etiquetas) || etiqueta == null) return -1;
  const objetivo = String(etiqueta);
  return etiquetas.findIndex((e) => String(e) === objetivo);
}

/**
 * Elementos a activar en un gráfico destino para una etiqueta: un punto por
 * dataset visible que tenga valor en ese índice.
 */
export function elementosParaEtiqueta(datos, etiqueta, esVisible = () => true) {
  const idx = indiceEquivalente(datos && datos.labels, etiqueta);
  if (idx < 0) return [];
  return ((datos && datos.datasets) || [])
    .map((ds, datasetIndex) => ({ datasetIndex, index: idx, v: ds && Array.isArray(ds.data) ? ds.data[idx] : null }))
    .filter((x) => x.v != null && esVisible(x.datasetIndex))
    .map(({ datasetIndex, index }) => ({ datasetIndex, index }));
}

const grupos = new Map();
function grupo(clave) {
  if (!grupos.has(clave)) grupos.set(clave, new Set());
  return grupos.get(clave);
}

function propagar(clave, origen, etiqueta) {
  grupo(clave).forEach((c) => {
    if (c === origen) return;
    if (!c.canvas || !c.canvas.isConnected) { grupo(clave).delete(c); return; }
    const elementos = elementosParaEtiqueta(c.data, etiqueta, (i) => c.isDatasetVisible(i));
    c.$cursorSync = true;
    try {
      c.setActiveElements(elementos);
      if (c.tooltip) {
        const punto = elementos.length ? c.getDatasetMeta(elementos[0].datasetIndex).data[elementos[0].index] : null;
        c.tooltip.setActiveElements(elementos, punto ? { x: punto.x, y: punto.y } : { x: 0, y: 0 });
      }
      c.update('none');
    } catch (_) {
      // un gráfico a medio destruir no debe romper el cursor de los demás
    } finally {
      c.$cursorSync = false;
    }
  });
}

/** Plugin en línea de Chart.js que une el gráfico al grupo `clave`. */
export function pluginCursorSincronizado(clave = CLAVE_TENDENCIAS) {
  return {
    id: 'monconCursorSync',
    afterInit(chart) { grupo(clave).add(chart); },
    afterDestroy(chart) { grupo(clave).delete(chart); },
    afterEvent(chart, args) {
      const e = args && args.event;
      if (!e || chart.$cursorSync) return;
      let etiqueta = null;
      if (e.type === 'mousemove') {
        const act = chart.getActiveElements();
        etiqueta = act.length && chart.data.labels ? chart.data.labels[act[0].index] : null;
      } else if (e.type !== 'mouseout') {
        return;
      }
      if (chart.$cursorSyncUltima === etiqueta) return;
      chart.$cursorSyncUltima = etiqueta;
      propagar(clave, chart, etiqueta);
    }
  };
}
