// ============================================================================
// visor-fotos.js — Visor de fotos con zoom y deslizamiento (PhotoSwipe 5, MIT)
// ----------------------------------------------------------------------------
// - PhotoSwipe se descarga solo la primera vez que se abre una foto.
// - Pellizcar o doble toque para acercar, deslizar para pasar a la siguiente.
// - Si la librería no carga (sin Internet), devuelve false y el módulo usa su
//   visor de siempre.
// ============================================================================
import { loadVendor } from './vendor-loader.js?v=2026-12-30v1';

function medir(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1600, h: img.naturalHeight || 1200 });
    img.onerror = () => resolve({ w: 1600, h: 1200 });
    img.src = src;
  });
}

/**
 * @param {Array<{src: string, alt?: string, caption?: string}>} fotos
 * @param {number} inicio índice de la foto con que abre
 * @returns {Promise<boolean>} true si se abrió
 */
export async function abrirVisorFotos(fotos, inicio = 0) {
  const lista = (fotos || []).filter((f) => f && f.src);
  if (!lista.length) return false;
  let PhotoSwipe;
  try {
    PhotoSwipe = await loadVendor('photoswipe');
  } catch (_) {
    return false;
  }
  const dataSource = await Promise.all(lista.map(async (f) => {
    const { w, h } = await medir(f.src);
    return { src: f.src, width: w, height: h, alt: f.alt || '', caption: f.caption || '' };
  }));
  const pswp = new PhotoSwipe({
    dataSource,
    index: Math.max(0, Math.min(inicio, dataSource.length - 1)),
    bgOpacity: 0.94,
    showHideAnimationType: 'fade',
    wheelToZoom: true,
    closeTitle: 'Cerrar',
    zoomTitle: 'Acercar o alejar',
    arrowPrevTitle: 'Foto anterior',
    arrowNextTitle: 'Foto siguiente',
    errorMsg: 'No se pudo cargar la foto',
    indexIndicatorSep: ' de '
  });
  pswp.on('uiRegister', () => {
    pswp.ui.registerElement({
      name: 'pie-foto',
      order: 9,
      isButton: false,
      appendTo: 'root',
      onInit: (el) => {
        el.style.cssText = 'position:absolute;left:0;right:0;bottom:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:linear-gradient(transparent,rgba(0,0,0,.75));color:#fff;font-size:13px;line-height:1.35;text-align:center;pointer-events:none';
        const pintar = () => { el.textContent = (pswp.currSlide && pswp.currSlide.data.caption) || ''; };
        pswp.on('change', pintar);
        pintar();
      }
    });
  });
  pswp.init();
  return true;
}
