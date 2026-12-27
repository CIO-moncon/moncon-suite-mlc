// ============================================================================
// kpis-compartidos.js — KPI de Ciclos y Dynamox para Pancha con la MISMA regla
// que los módulos de la suite. La lógica vive en js/kpis-compartidos-core.js
// (la usa también el chat en el navegador) y el conteo de críticos y hallazgos
// activos en js/equipos-maestro.js (contarEquipos, el de calcularKpisPortal);
// wrangler la empaqueta con esbuild.
// Solo calcula: la escritura de kpis_portal_v1 la hace la cron (index.ts).
// ============================================================================

export { hoySantiagoIso, leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox } from '../../../js/kpis-compartidos-core.js';
export { contarEquipos } from '../../../js/equipos-maestro.js';
