// ============================================================================
// excel-import.worker.js — Web Worker para lectura de Excel fuera del hilo UI
// ----------------------------------------------------------------------------
// - Usa SheetJS CE 0.20.3 (Apache 2.0) vía importScripts.
// - Calcula SHA-256 del archivo completo para deduplicación instantánea.
// - Devuelve matrices por hoja sin bloquear el navegador.
// ============================================================================

/* global importScripts, XLSX */
const XLSX_CDN = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
let xlsxLoaded = false;

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

self.onmessage = async (event) => {
  const { id, buffer, cellDates = false, raw = true } = event.data || {};
  try {
    if (!buffer) throw new Error('BUFFER_VACIO');
    const archivoSha256 = await sha256Hex(buffer);

    if (!xlsxLoaded && typeof XLSX === 'undefined') {
      importScripts(XLSX_CDN);
      xlsxLoaded = true;
    }

    const data = new Uint8Array(buffer);
    const workbook = XLSX.read(data, { type: 'array', cellDates: Boolean(cellDates), raw: Boolean(raw) });
    const sheets = {};
    for (const name of workbook.SheetNames) {
      sheets[name] = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '', raw: Boolean(raw) });
    }

    self.postMessage({
      id,
      ok: true,
      archivoSha256,
      sheetNames: workbook.SheetNames,
      sheets
    });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: (err && err.message) || 'Error leyendo Excel en Web Worker'
    });
  }
};
