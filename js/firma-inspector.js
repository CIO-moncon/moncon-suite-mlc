// ============================================================================
// firma-inspector.js — Firma a mano del inspector para el PDF oficial OM
// (signature_pad 5, MIT).
// ----------------------------------------------------------------------------
// - La librería se descarga recién al abrir "Firma del inspector".
// - La firma va SOLO en el PDF: no se guarda en Firebase.
// - "Recordar en este equipo" la deja en localStorage de este navegador.
// ============================================================================
import { loadVendor } from './vendor-loader.js?v=2026-12-30v1';

const CLAVE = 'moncon_firma_inspector_v1';
let pad = null;

function ajustarCanvas(canvas) {
  const ratio = Math.max(window.devicePixelRatio || 1, 1);
  const datos = pad && !pad.isEmpty() ? pad.toData() : null;
  canvas.width = canvas.offsetWidth * ratio;
  canvas.height = canvas.offsetHeight * ratio;
  canvas.getContext('2d').scale(ratio, ratio);
  if (pad) {
    pad.clear();
    if (datos) pad.fromData(datos);
  }
}

async function prepararPad() {
  if (pad) return pad;
  const canvas = document.getElementById('firmaInspectorCanvas');
  if (!canvas) return null;
  const SignaturePad = await loadVendor('signaturePad');
  pad = new SignaturePad(canvas, { penColor: '#0F172A', backgroundColor: 'rgba(255,255,255,0)', minWidth: 0.8, maxWidth: 2.4 });
  ajustarCanvas(canvas);
  window.addEventListener('resize', () => ajustarCanvas(canvas));
  const guardada = localStorage.getItem(CLAVE);
  if (guardada) {
    try { await pad.fromDataURL(guardada, { ratio: 1, width: canvas.offsetWidth, height: canvas.offsetHeight }); } catch (_) {}
    const chk = document.getElementById('firmaInspectorRecordar');
    if (chk) chk.checked = true;
  }
  return pad;
}

export function iniciarFirmaInspector() {
  const caja = document.getElementById('firmaInspectorBox');
  if (!caja) return;
  caja.addEventListener('toggle', () => {
    if (caja.open) prepararPad().catch(() => {
      const aviso = document.getElementById('firmaInspectorAviso');
      if (aviso) aviso.textContent = 'No se pudo cargar el panel de firma. Revisa la conexión a Internet.';
    });
  });
  document.getElementById('firmaInspectorLimpiar')?.addEventListener('click', () => {
    if (pad) pad.clear();
    localStorage.removeItem(CLAVE);
    const chk = document.getElementById('firmaInspectorRecordar');
    if (chk) chk.checked = false;
  });
  document.getElementById('firmaInspectorRecordar')?.addEventListener('change', (ev) => {
    if (!ev.target.checked) localStorage.removeItem(CLAVE);
  });
}

/** Firma lista para el PDF, o null si no hay. */
export function firmaParaPdf(nombre) {
  if (!pad || pad.isEmpty()) return null;
  const dataUrl = pad.toDataURL('image/png');
  const chk = document.getElementById('firmaInspectorRecordar');
  if (chk && chk.checked) {
    try { localStorage.setItem(CLAVE, dataUrl); } catch (_) {}
  }
  const canvas = document.getElementById('firmaInspectorCanvas');
  return { nombre: nombre || '', cargo: 'Analista / Inspector', dataUrl, width: canvas ? canvas.width : 600, height: canvas ? canvas.height : 220 };
}
