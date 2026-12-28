// ============================================================================
// montar.tsx — Arranque común de las páginas React + Tremor.
// ----------------------------------------------------------------------------
// Pinta la página SINCRÓNICAMENTE (flushSync) antes de que corran auth.js,
// ui.js y los scripts propios de la página: este módulo va PRIMERO entre los
// módulos de <head> y los módulos se ejecutan en orden, así que todos encuentran
// sus id. La interfaz se pinta una sola vez: los datos los siguen escribiendo
// los módulos existentes en los mismos id (no se reescribe la lógica).
// Solo tema Tremor (claro/oscuro, js/tema-tremor.js): sin skins.
// ============================================================================
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';

export function montarPagina(app: ReactNode, idRaiz = 'tremorRaiz') {
  const cont = document.getElementById(idRaiz);
  if (!cont) throw new Error(`Falta #${idRaiz}`);
  const raiz = createRoot(cont);
  flushSync(() => raiz.render(app));
  cont.setAttribute('data-tremor-listo', '1');
}
