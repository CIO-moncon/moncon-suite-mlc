// Tipos mínimos de los módulos JS existentes que la interfaz React importa en
// tiempo de ejecución (prefijo @legado/ → ../ en js/tremor/), sin modificarlos.
declare module '@legado/umbrales-norma.js?v=2026-12-26r31' {
  export function esHallazgoAbierto(h: unknown): boolean;
  export function normalizarSeveridadHallazgo(raw: unknown): 'CRITICO' | 'ALERTA' | 'PRECAUCION' | 'NORMAL' | 'SIN_DATO';
}
declare module '@legado/portal-heatmap-core.js?v=2026-12-30v3' {
  export function resolverAreaEquipo(mh: string, activos?: Record<string, unknown>, ...candidatas: unknown[]): string;
}
declare module '@legado/amenazas-semanal-core.js?v=2026-12-30v6' {
  export interface AmenazaSeveridad {
    clave: 'CRITICO' | 'ALERTA' | 'PRECAUCION' | 'NORMAL' | 'SIN_DATO';
    etiqueta: string;
    antes: number;
    hoy: number;
    delta: number;
    deltaPct: string;
    pctHoy: number;
  }
  export interface AmenazaArea {
    area: string;
    antes: number;
    hoy: number;
    delta: number;
    critAntes: number;
    critHoy: number;
    deltaCrit: number;
    porSevHoy: Record<string, number>;
  }
  export interface AmenazaEquipo {
    mh: string;
    area: string;
    antes: number;
    hoy: number;
    delta: number;
    critico: number;
    alerta: number;
    precaucion: number;
    normal: number;
    sinDato: number;
  }
  export interface ResumenAmenazasSemanales {
    semanaPms: string;
    corteAnteriorIso: string;
    corteActualIso: string;
    corteAnteriorCL: string;
    corteActualCL: string;
    ventanaMeses?: number | null;
    ventanaDesdeIso?: string;
    ventanaDesdeCL?: string;
    totales: {
      antes: number;
      hoy: number;
      delta: number;
      deltaPct: string;
      critAlertaAntes: number;
      critAlertaHoy: number;
      deltaCritAlerta: number;
      deltaCritAlertaPct: string;
      participacionAntes: number;
      participacionHoy: number;
      deltaPp: number;
      equiposConHallazgos: number;
      equipoCriticoTop: string;
    };
    porSeveridad: AmenazaSeveridad[];
    titularSeveridad: string;
    porArea: AmenazaArea[];
    titularesArea: string[];
    porEquipoCritico: Array<{ mh: string; area: string; antes: number; hoy: number; critico: number; alerta: number; delta: number }>;
    titularCriticos: string;
    porEquipoTodos: AmenazaEquipo[];
    titularBadActors: string;
    hallazgosConFoto: Array<{
      mh: string;
      area: string;
      severidad: string;
      etiquetaSeveridad: string;
      fechaIso: string;
      fechaCL: string;
      esNuevoSemana: boolean;
      componente: string;
      descripcion: string;
      recomendacion: string;
      aviso: string;
      om: string;
      fotos: string[];
    }>;
  }
  export function formatearDelta(n: number): string;
  export function resumirAmenazasSemanales(
    hallazgos: unknown,
    activos?: Record<string, any>,
    opciones?: { corteActualIso?: string; corteAnteriorIso?: string; maxMeses?: number }
  ): ResumenAmenazasSemanales;
}
declare module '@legado/amenazas-pptx.js?v=2026-12-30v10' {
  export function descargarPptxAmenazas(opciones?: {
    hallazgos?: unknown;
    activos?: Record<string, any>;
    fechaCorte?: string;
    ventanaMeses?: number;
  }): Promise<{ fileName: string; resumen: unknown }>;
}
interface Window {
  __monconPortalDatos?: { activos: Record<string, any>; hallazgos: Record<string, any>; informes: Record<string, any>; ciclos: any[] };
}
interface Window {
  MonconTemaTremor?: { actual: () => 'light' | 'dark'; alternar: () => 'light' | 'dark'; siguePreferenciaSistema: () => boolean };
}
