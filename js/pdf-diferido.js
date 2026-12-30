// ============================================================================
// pdf-diferido.js — Motor PDF bajo demanda
// ----------------------------------------------------------------------------
// Los módulos importan de aquí generateCorporatePdf / generateHallazgosDeckPdf /
// generateHallazgosBoletinPdf / subtituloPdf con la misma firma de siempre; js/pdf-report.js (~95 KB, 26 KB
// gzip) y jsPDF se descargan recién al pedir un PDF, no al abrir la página.
// subtituloPdf e identidadPdf viven aquí (son síncronos y livianos) y
// pdf-report.js los reexporta, así hay una sola implementación.
// ============================================================================
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';

let carga = null;

/** Importa js/pdf-report.js una vez; si falla (sin red), el próximo intento reintenta. */
export function cargarPdfReport() {
  if (!carga) carga = import('./pdf-report.js?v=2026-12-30v9').catch((e) => { carga = null; throw e; });
  return carga;
}

export async function generateCorporatePdf(opciones) {
  return (await cargarPdfReport()).generateCorporatePdf(opciones);
}

export async function generateHallazgosDeckPdf(opciones = {}) {
  return (await cargarPdfReport()).generateHallazgosDeckPdf(opciones);
}

export async function generateHallazgosBoletinPdf(opciones = {}) {
  return (await cargarPdfReport()).generateHallazgosBoletinPdf(opciones);
}

// Identidad de la faena activa (js/config-planta.js): para llevar la suite a otra
// planta se edita sólo config-planta.js; el motor no repite nombres a mano.
export function identidadPdf() {
  const id = (CONFIG_PLANTA && CONFIG_PLANTA.identidad) || {};
  return { organizacion: id.organizacion || '', planta: id.planta || id.faena || '' };
}

/** Subtítulo común: "<organización> · <planta> · <complementos>". */
export function subtituloPdf(...extras) {
  const { organizacion, planta } = identidadPdf();
  return [organizacion, planta, ...extras].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
}
