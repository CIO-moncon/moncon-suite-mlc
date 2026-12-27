// ============================================================================
// kpis-compartidos.js — KPI de Ciclos y Dynamox para Pancha con la MISMA regla
// que los módulos de la suite. La lógica vive en js/kpis-compartidos-core.js
// (la usa también el chat en el navegador); wrangler la empaqueta con esbuild.
// Solo lectura: nunca escribe en producción.
// ============================================================================

export { hoySantiagoIso, leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox } from '../../../js/kpis-compartidos-core.js';
