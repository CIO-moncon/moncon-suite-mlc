// @ts-check
// ============================================================================
// salud-guardada-config.js — Interruptor de la escritura del índice guardado
// ----------------------------------------------------------------------------
// escribirSaludGuardada: false (por defecto): el Centro 360° SOLO LEE equipos_resumen_v1/{MH}/salud
// (tendencia e historial); no escribe nada en la base.
// escribirSaludGuardada: true: al abrir un equipo, un analista o administrador guarda el índice del día
// (update() del nodo «salud», 4 s después del último cálculo, sin repetir si no
// cambió). Para activarlo: poner true, subir ?v= de este archivo en cascada y
// CACHE_VERSION en sw.js (bump.py), commit y push. Para apagarlo: volver a false.
// ============================================================================

/** Un objeto (no una constante suelta) para que el build no lo pliegue y la e2e de dist lo pueda encender. */
export const SALUD_GUARDADA = Object.freeze({ escribirSaludGuardada: false });
