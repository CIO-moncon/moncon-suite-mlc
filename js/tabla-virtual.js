// ============================================================================
// js/tabla-virtual.js — Fase 3: Virtualización con @tanstack/virtual-core (MIT)
// ----------------------------------------------------------------------------
// Permite renderizar miles de filas fluidamente en Ciclos, Control SAP y
// Sensores Dynamox sin congelar el navegador ni duplicar memoria DOM.
// ============================================================================
import { Virtualizer, elementScroll, observeElementOffset, observeElementRect } from '@tanstack/virtual-core';

export function crearTablaVirtual({ scrollEl, count, estimateSize = 44, overscan = 10, onChange } = {}) {
  const virtualizer = new Virtualizer({
    count: Math.max(0, Number(count) || 0),
    getScrollElement: () => scrollEl,
    estimateSize: () => estimateSize,
    overscan,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    onChange: (instance) => {
      if (typeof onChange === 'function') onChange(instance.getVirtualItems(), instance.getTotalSize());
    }
  });
  return virtualizer;
}
