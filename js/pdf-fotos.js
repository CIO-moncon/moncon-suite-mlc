// ============================================================================
// pdf-fotos.js — Fotos para los PDF (jsPDF solo acepta dataURL)
// ----------------------------------------------------------------------------
// Compartido por el PDF de Hallazgos (hallazgos.js) y el de Seguridad
// (hallazgos-seguridad.js). Cada foto (derivado de Cloudinary, Storage, blob:
// del original local o dataURL antiguo) se descarga con CORS, se recorta y se
// achica en un canvas y vuelve como dataURL JPEG. Una foto que no carga queda
// con dataUrl null y el PDF muestra "Foto no disponible" en su lugar.
// Los ítems traen { fuente, caption, tono, localId? } (ver planFotos y
// planFotosSeguridad en hallazgos-pdf-core.js).
// ============================================================================

// Foto → JPEG recortado y achicado (cover-fit), para que el PDF pese poco y sin deformar.
export async function fotoAJpegPdf(src, anchoPx, ratio = 0.75) {
  let fuente;
  if (/^data:/i.test(src)) {
    fuente = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = src;
    });
  } else {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try {
      const resp = await fetch(src, { signal: ctrl.signal, mode: 'cors' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      fuente = await createImageBitmap(await resp.blob());
    } finally {
      clearTimeout(t);
    }
  }
  const w0 = fuente.naturalWidth || fuente.width;
  const h0 = fuente.naturalHeight || fuente.height;
  if (!w0 || !h0) throw new Error('imagen vacía');
  const W = anchoPx;
  const H = Math.round(anchoPx * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const esc = Math.max(W / w0, H / h0);
  ctx.drawImage(fuente, (W - w0 * esc) / 2, (H - h0 * esc) / 2, w0 * esc, h0 * esc);
  if (typeof fuente.close === 'function') fuente.close();
  return canvas.toDataURL('image/jpeg', 0.76);
}

// Adjuntos de Terreno cuyo original quedó solo en el teléfono que los capturó: si este
// equipo es ese teléfono, el PDF usa el original (blob:) en vez de la miniatura ≤ 30 KB.
export async function usarOriginalesLocalesPdf(items, campoFuente, campoId) {
  if (!items.some((it) => it[campoId])) return;
  try {
    const { srcCompleto } = await import('./terreno-originales.js?v=2027-01-02v1');
    for (const it of items) {
      if (it[campoId]) it[campoFuente] = await srcCompleto({ id: it[campoId], originalLocal: true, url: it[campoFuente] });
    }
  } catch {
    // sin IndexedDB: queda la miniatura
  }
}

export async function cargarFotosPdf(items, anchoPx, ratio = 0.75) {
  const out = items.map((it) => ({ caption: it.caption, tone: it.tono, dataUrl: null }));
  let i = 0;
  const trabajador = async () => {
    while (i < items.length) {
      const k = i++;
      try { out[k].dataUrl = await fotoAJpegPdf(items[k].fuente, anchoPx, ratio); } catch (err) { console.warn('Foto para PDF:', err); }
    }
  };
  await Promise.all([trabajador(), trabajador(), trabajador(), trabajador()]);
  return out;
}
