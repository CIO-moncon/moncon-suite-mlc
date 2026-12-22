// ============================================================================
// libro-excel.worker.js — Lee un Excel completo fuera del hilo de la pantalla
// ----------------------------------------------------------------------------
// Devuelve el libro tal como lo entrega XLSX.read (celdas, combinaciones y
// nombres de hoja) para que Aceite y Mediciones TAG sigan usando su mismo
// lector, pero sin congelar la página mientras SheetJS procesa el archivo.
// SheetJS CE 0.20.3 (Apache-2.0).
// ============================================================================

/* global importScripts, XLSX */
const XLSX_CDN = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

self.onmessage = (event) => {
  const { id, buffer, opciones } = event.data || {};
  try {
    if (!buffer) throw new Error('BUFFER_VACIO');
    if (typeof XLSX === 'undefined') importScripts(XLSX_CDN);
    const wb = XLSX.read(new Uint8Array(buffer), Object.assign({ type: 'array' }, opciones || {}));
    self.postMessage({ id, ok: true, libro: { SheetNames: wb.SheetNames, Sheets: wb.Sheets } });
  } catch (err) {
    self.postMessage({ id, ok: false, error: (err && err.message) || 'Error leyendo Excel en segundo plano' });
  }
};
