// ============================================================================
// libro-excel.js — XLSX.read en segundo plano (Web Worker) con respaldo
// ----------------------------------------------------------------------------
// leerLibroExcel(buf, opciones) entrega el mismo { SheetNames, Sheets } que
// window.XLSX.read. Si el navegador no tiene Workers, el worker falla o tarda
// más de 60 s, lee en el hilo principal como antes. Sin Firebase ni DOM.
// ============================================================================

import { pasarLibroFecha1904A1900 } from './fechas-excel.js?v=2026-12-26by';

const RUTA_WORKER = './js/workers/libro-excel.worker.js?v=2026-12-26ax';
const LIMITE_MS = 60000;
let secuencia = 0;

function leerEnHiloPrincipal(buf, opciones) {
  if (!globalThis.XLSX) throw new Error('La librería de Excel aún no cargó.');
  const wb = globalThis.XLSX.read(buf, Object.assign({ type: 'array', cellNF: true }, opciones || {}));
  // Igual que el worker: libro con fechas 1904 → seriales 1900.
  wb.fecha1904 = pasarLibroFecha1904A1900(wb, globalThis.XLSX);
  return wb;
}

export function leerLibroExcel(buf, opciones = {}) {
  if (typeof Worker === 'undefined') return Promise.resolve(leerEnHiloPrincipal(buf, opciones));
  return new Promise((resolve, reject) => {
    let worker;
    let terminado = false;
    const respaldo = (motivo) => {
      if (terminado) return;
      terminado = true;
      try { if (worker) worker.terminate(); } catch (_) { /* nada */ }
      console.warn('[libro-excel] lectura en segundo plano no disponible, se usa el hilo principal:', motivo);
      try { resolve(leerEnHiloPrincipal(buf, opciones)); } catch (e) { reject(e); }
    };
    try {
      worker = new Worker(RUTA_WORKER);
    } catch (e) {
      respaldo(e && e.message);
      return;
    }
    const id = ++secuencia;
    const reloj = setTimeout(() => respaldo('tiempo agotado'), LIMITE_MS);
    worker.onmessage = (ev) => {
      const data = ev.data || {};
      if (data.id !== id || terminado) return;
      clearTimeout(reloj);
      if (!data.ok) { respaldo(data.error); return; }
      terminado = true;
      worker.terminate();
      resolve(data.libro);
    };
    worker.onerror = (err) => { clearTimeout(reloj); respaldo(err && err.message); };
    // Copia del buffer: el original lo siguen usando la huella SHA-256 y el respaldo.
    // Acepta ArrayBuffer o una vista (Uint8Array); siempre transfiere un ArrayBuffer propio.
    const copia = ArrayBuffer.isView(buf)
      ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
      : buf.slice(0);
    try {
      worker.postMessage({ id, buffer: copia, opciones }, [copia]);
    } catch (e) {
      clearTimeout(reloj);
      respaldo(e && e.message);
    }
  });
}
