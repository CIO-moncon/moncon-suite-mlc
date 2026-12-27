// ============================================================================
// forma-onda.worker.js — Análisis de forma de onda fuera del hilo de la pantalla
// ----------------------------------------------------------------------------
// Worker de módulo: recibe { id, datos (Float64Array transferido), fs, opciones }
// y devuelve el resultado de analizarFormaOnda (métricas, espectro,
// kurtograma, envolvente y STFT) con el tiempo de cálculo. No lee ni escribe
// nada fuera del equipo.
// ============================================================================
import { analizarFormaOnda } from './forma-onda-core.js?v=2026-12-27a';

self.onmessage = (ev) => {
  const { id, datos, fs, opciones } = ev.data || {};
  const t0 = performance.now();
  try {
    const r = analizarFormaOnda(datos, fs, opciones || {});
    const st = r.espectrograma;
    const transferir = st ? [st.db.buffer] : [];
    self.postMessage({ id, ok: true, resultado: r, msTotal: performance.now() - t0 }, transferir);
  } catch (e) {
    self.postMessage({ id, ok: false, error: (e && e.message) || String(e) });
  }
};
