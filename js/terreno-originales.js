// ============================================================================
// terreno-originales.js — Vista completa con el original guardado en el teléfono
// Los adjuntos de Terreno en Plan Spark llegan a la RTDB como miniatura ≤ 30 KB
// (originalLocal: true). Si este dispositivo es el que capturó la foto o el
// video, el original sigue en IndexedDB (moncon_terreno_v1) y se muestra ese;
// si no, se queda la miniatura. Se carga solo cuando hay adjuntos así.
// ============================================================================
import { esOriginalLocal, srcVistaCompleta } from './terreno-media-core.js?v=2027-01-02v1';

const urls = new Map();

/** URL blob: del original local, o '' si no está en este dispositivo. */
export async function urlOriginalLocal(adjunto) {
  if (!esOriginalLocal(adjunto)) return '';
  if (urls.has(adjunto.id)) return urls.get(adjunto.id);
  let url = '';
  try {
    const { getMediaById } = await import('./terreno-db.js?v=2026-12-30v1');
    const m = await getMediaById(adjunto.id);
    url = m && m.blob ? URL.createObjectURL(m.blob) : '';
  } catch {
    url = '';
  }
  urls.set(adjunto.id, url);
  return url;
}

/** Fuente para el visor: original local si está; si no, la miniatura guardada. */
export async function srcCompleto(adjunto) {
  return srcVistaCompleta(adjunto, await urlOriginalLocal(adjunto));
}

/**
 * Cambia en `raiz` cada enlace [data-original-local="id"] por el original local
 * (foto: href e <img>; video: reproductor). Sin original, no toca nada.
 */
export async function mejorarVistaConOriginales(raiz) {
  if (!raiz) return 0;
  let n = 0;
  for (const el of raiz.querySelectorAll('[data-original-local]')) {
    const id = el.getAttribute('data-original-local');
    const url = await urlOriginalLocal({ id, originalLocal: true });
    if (!url) continue;
    n += 1;
    if (el.getAttribute('data-tipo-original') === 'video') {
      const v = document.createElement('video');
      v.controls = true; v.playsInline = true; v.preload = 'metadata'; v.src = url;
      v.className = 'w-full max-h-[55vh] mx-auto bg-black';
      const img = el.querySelector('img');
      if (img) v.poster = img.getAttribute('src') || '';
      el.replaceWith(v);
    } else {
      if (el.tagName === 'A') el.setAttribute('href', url);
      const img = el.querySelector('img');
      if (img) { img.src = url; img.classList.remove('hidden'); }
      const txt = el.querySelector('[data-pendiente-txt]');
      if (txt) txt.remove();
    }
  }
  return n;
}
