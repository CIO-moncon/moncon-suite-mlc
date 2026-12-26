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

// Libros con sistema de fechas 1904 (Excel Mac antiguo): las celdas numéricas con
// formato de fecha se pasan al sistema 1900 (+1462 días) para que todos los
// lectores, que esperan seriales 1900, den la fecha que muestra Excel.
function pasarLibroA1900(wb) {
  const props = wb && wb.Workbook && wb.Workbook.WBProps;
  if (!props || !props.date1904) return false;
  (wb.SheetNames || []).forEach((n) => {
    const ws = wb.Sheets && wb.Sheets[n];
    if (!ws) return;
    Object.keys(ws).forEach((k) => {
      if (k.charAt(0) === '!') return;
      const c = ws[k];
      if (c && c.t === 'n' && typeof c.v === 'number' && c.z && XLSX.SSF.is_date(c.z)) c.v += 1462;
    });
  });
  props.date1904 = false;
  return true;
}

self.onmessage = (event) => {
  const { id, buffer, opciones } = event.data || {};
  try {
    if (!buffer) throw new Error('BUFFER_VACIO');
    if (typeof XLSX === 'undefined') importScripts(XLSX_CDN);
    const wb = XLSX.read(new Uint8Array(buffer), Object.assign({ type: 'array', cellNF: true }, opciones || {}));
    const fecha1904 = pasarLibroA1900(wb);
    self.postMessage({ id, ok: true, libro: { SheetNames: wb.SheetNames, Sheets: wb.Sheets, fecha1904 } });
  } catch (err) {
    self.postMessage({ id, ok: false, error: (err && err.message) || 'Error leyendo Excel en segundo plano' });
  }
};
