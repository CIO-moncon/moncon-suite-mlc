// @ts-check
// ============================================================================
// salud-guardada-config.js — Interruptor de la escritura del índice guardado
// ----------------------------------------------------------------------------
// false (por defecto): el Centro 360° SOLO LEE equipos_resumen_v1/{MH}/salud
// (tendencia e historial); no escribe nada en la base.
// true: al abrir un equipo, un analista o administrador guarda el índice del día
// (update() del nodo «salud», 4 s después del último cálculo, sin repetir si no
// cambió). Para activarlo: poner true, subir ?v= de este archivo en cascada y
// CACHE_VERSION en sw.js (bump.py), commit y push. Para apagarlo: volver a false.
// ============================================================================

export const ESCRIBIR_SALUD_GUARDADA = false;
