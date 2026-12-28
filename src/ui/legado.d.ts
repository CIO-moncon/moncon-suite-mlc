// Tipos mínimos de los módulos JS existentes que la interfaz React importa en
// tiempo de ejecución (prefijo @legado/ → ../ en js/tremor/), sin modificarlos.
declare module '@legado/umbrales-norma.js?v=2026-12-26r31' {
  export function esHallazgoAbierto(h: unknown): boolean;
  export function normalizarSeveridadHallazgo(raw: unknown): 'CRITICO' | 'ALERTA' | 'PRECAUCION' | 'NORMAL' | 'SIN_DATO';
}
declare module '@legado/portal-heatmap-core.js?v=2026-12-26r31' {
  export function resolverAreaEquipo(mh: string, activos?: Record<string, unknown>, ...candidatas: unknown[]): string;
}
interface Window {
  __monconPortalDatos?: { activos: Record<string, any>; hallazgos: Record<string, any>; informes: Record<string, any>; ciclos: any[] };
}
interface Window {
  MonconTemaTremor?: { actual: () => 'light' | 'dark'; alternar: () => 'light' | 'dark'; siguePreferenciaSistema: () => boolean };
}
