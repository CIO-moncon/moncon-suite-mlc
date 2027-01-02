// ============================================================================
// tipos.d.ts — Modelos de datos de MONCON para el chequeo de tipos (roadmap fase 2)
// ----------------------------------------------------------------------------
// Solo tipos: no se carga en el navegador, no entra al build y no cambia el
// comportamiento. Los módulos JS los usan en su JSDoc como `Moncon.Hallazgo`,
// `Moncon.ResultadoPredictivo`, etc. `npx tsc -p tsconfig.json` revisa los
// módulos listados en tsconfig.json (ver AGENTS.md › Tipos).
//
// Son descripciones de lo que hay en la RTDB, no un esquema estricto: casi todo
// es opcional porque los nodos se llenaron con importaciones de distintas épocas.
// ============================================================================

/**
 * Los imports entre módulos llevan `?v=AAAA-MM-DDx` (cache-busting) y tsc no
 * sabe quitar ese sufijo: esos imports quedan como `any` en `tsc -p`. El test
 * tests/tipos-entre-modulos.test.mjs sí revisa los tipos ENTRE módulos (resuelve
 * los imports sin el `?v=`).
 */
declare module '*';

declare namespace Moncon {
  /** Semáforo común de la suite (CONFIG_PLANTA.criticidad). */
  type Nivel = 'CRITICO' | 'ALERTA' | 'PRECAUCION' | 'NORMAL' | 'SIN_DATO';

  /** Código de equipo `MH` + 3–6 dígitos + letra opcional (regla MH). */
  type CodigoMh = string;

  /** Fecha de negocio `aaaa-mm-dd`. */
  type FechaIso = string;

  // --------------------------------------------------------------------------
  // MH / equipo — activos_criticos/{mh}
  // --------------------------------------------------------------------------
  interface Equipo {
    mh?: CodigoMh;
    area?: string;
    subarea?: string;
    descripcion?: string;
    nombre?: string;
    tipo?: string;
    tipoEquipo?: string;
    criticidad?: string;
    estado?: string;
    /** ISO 20816-3: 'grupo1' | 'grupo2' (o texto con 1/2). */
    grupoIso?: string;
    isoGrupo?: string;
    /** 'rigido' | 'flexible'. */
    soporteIso?: string;
    isoSoporte?: string;
    proceso?: string;
    /** Umbrales ISO propios del equipo (roadmap fase 4); mandan sobre grupo y soporte. */
    limitesIsoEquipo?: LimitesIsoEquipo | null;
    ultimoDiagnosticoIa?: { fecha?: string; fallaDetectada?: string; [k: string]: any } | null;
    bitacora?: Record<string, any> | any[];
    actualizadoEn?: number | string;
    [k: string]: any;
  }

  /** Límites ISO 20816 (mm/s RMS) del equipo: fronteras A/B, B/C y C/D. */
  interface LimitesIso {
    ab: number;
    bc: number;
    cd: number;
    norma?: string;
    grupo?: string;
    soporte?: string;
    /** true cuando B/C y C/D vienen de limitesIsoEquipo. */
    porEquipo?: boolean;
    autorLimites?: string;
    fechaLimites?: string;
  }

  /**
   * activos_criticos/{mh}/limitesIsoEquipo — umbrales propios del equipo (mm/s RMS).
   * Solo los escribe un Administrador desde la ficha técnica, con confirmación y
   * auditoría (js/limites-equipo-core.js). `activo: false` = retirados (se vuelve
   * a la norma sin borrar el registro). Leídos por resolverLimitesVibracionEquipo
   * y scripts/rul_compartido.py con prioridad sobre el grupo o el soporte.
   */
  interface LimitesIsoEquipo {
    bc: number;
    cd: number;
    /** Nombre o correo de quien los fijó. */
    autor: string;
    /** ISO 8601 (UTC) del cambio. */
    fecha: string;
    activo?: boolean;
  }

  // --------------------------------------------------------------------------
  // Medición de vibración — moncon_mediciones_tag_v1/{mh}/{id} y dynamox_lecturas_v2
  // --------------------------------------------------------------------------
  interface ColumnaTag { key: string; type: 'text' | 'vib' | 'temp' | 'cf' | string; label?: string; group?: string }
  interface SeccionTag { columns?: ColumnaTag[]; rows?: Array<Record<string, any>> }
  interface PoleaTag { elemento?: string; nombre?: string; laVib?: number | string; lbVib?: number | string; laTemp?: number | string; lbTemp?: number | string; [k: string]: any }
  interface PuntoTag { componente?: string; punto?: string; vib?: number | string; temp?: number | string; cf?: number | string; [k: string]: any }

  /** Registro de Mediciones TAG: secciones con columnas, poleas o puntos sueltos. */
  interface MedicionVibracion {
    fecha?: string;
    sections?: SeccionTag[];
    pulleys?: PoleaTag[];
    points?: PuntoTag[];
    [k: string]: any;
  }

  /** Lectura diaria de un sensor Dynamox (dynamox_lecturas_v2). */
  interface LecturaDynamox {
    equipo?: CodigoMh;
    tagEquipo?: string;
    idSensor?: string;
    fechaIso?: FechaIso;
    fechaHoraDescarga?: string;
    metrica?: 'velocidad' | 'temperatura' | 'aceleracion' | string;
    rms?: number | null;
    temperatura?: number | null;
    aceleracionRms?: number | null;
    ejeX?: number | null;
    ejeY?: number | null;
    ejeZ?: number | null;
    maximo?: number | null;
    muestras?: number;
    equipoDetenido?: boolean;
    [k: string]: any;
  }

  // --------------------------------------------------------------------------
  // Aceite — moncon_analisis_aceite_v1/{mh}/{componente} y aceite_muestras_v2
  // --------------------------------------------------------------------------
  interface VariableAceite { key: string; name: string; limit?: number | string | null; sublabel?: string }
  interface MuestraAceite { fecha?: string; values?: Record<string, number | string | null>; [k: string]: any }
  interface ComponenteAceite {
    id?: string;
    sheetName?: string;
    variables?: VariableAceite[];
    samples?: MuestraAceite[];
    [k: string]: any;
  }

  // --------------------------------------------------------------------------
  // Hallazgo — moncon_hallazgos_v4/{id}
  // --------------------------------------------------------------------------
  interface Hallazgo {
    id?: string;
    equipo?: CodigoMh;
    mh?: CodigoMh;
    tag?: string;
    area?: string;
    /** ACTIVO | RESUELTO | CERRADO | MITIGADO | DESCARTADO | … */
    estado?: string;
    /** CRITICA | ALTA | MEDIA (o CRITICO/ALERTA/A1/A2 en datos antiguos). */
    severidad?: string;
    criticidad?: string;
    fechaDeteccion?: FechaIso;
    fechaResuelto?: FechaIso;
    proximoSeg?: FechaIso;
    /** Frecuencia de control en días (1–365); también va a Control de Ciclos. */
    freqDias?: number;
    /** «En seguimiento» marcado a mano en el formulario (estado sigue ACTIVO). */
    enSeguimiento?: boolean;
    /** Primer control del plan de seguimiento (opcional). */
    seguimientoInicio?: FechaIso;
    /** Fechas puntuales de control del plan (opcional, ordenadas, máx. 24). */
    seguimientoFechas?: FechaIso[];
    descripcion?: string;
    analisisTecnico?: string;
    pancha?: Record<string, any>;
    componente?: string;
    tecnica?: string;
    modoFalla?: string;
    resultadoIntervencion?: string;
    /** Portada: miniatura remota (Cloudinary w_400). Nunca Base64 (js/fotos-rtdb-core.js). */
    foto?: string;
    adjuntos?: AdjuntoHallazgo[];
    /** Terreno: mismo contenido que adjuntos. */
    media?: AdjuntoHallazgo[];
    [k: string]: any;
  }
  /** Foto o video de un hallazgo: solo URLs https (Cloudinary/Storage), nunca dataURL. */
  interface AdjuntoHallazgo {
    id?: string;
    tipo?: 'image' | 'video';
    /** secure_url del original ('' mientras está pendiente de subir). */
    url?: string;
    /** Miniatura por transformación de Cloudinary (w_400 / portada so_0 del video). */
    thumbUrl?: string;
    mimeType?: string;
    sizeBytes?: number;
    etiqueta?: string;
    /** El archivo sigue en IndexedDB del dispositivo que lo tomó (se sube al volver la conexión). */
    originalLocal?: boolean;
    /** Sin URL todavía: la subida falló (sin red / Cloudinary caído). */
    pendiente?: boolean;
    [k: string]: any;
  }

  // --------------------------------------------------------------------------
  // Seguimiento — moncon_fichas_equipo_v1/seguimientos/{MH}/{segId} (js/seguimientos-core.js)
  // --------------------------------------------------------------------------
  type TipoOrigenSeguimiento = 'hallazgo' | 'aviso_tag' | 'aceite' | 'om_sap' | 'dynamox' | 'intervencion' | 'emergente' | 'manual';
  interface PuntoSeguimiento { id: string; nombre: string; tecnica: 'vibracion' | 'temperatura' | 'cf' | 'aceite' | 'termografia' | string; direccion?: string; fuente: string }
  interface EventoSeguimiento {
    fecha: FechaIso;
    ts?: number;
    por?: string;
    tipo: 'CREADO' | 'FRECUENCIA_ACORTADA' | 'FRECUENCIA_EXTENDIDA' | 'PUNTOS_CAMBIADOS' | 'CONTROL' | 'PAUSADO' | 'REANUDADO' | 'CERRADO' | 'REABIERTO' | 'VINCULADO_OM' | 'ACTUALIZADO';
    de?: number | string;
    a?: number | string;
    motivoCodigo?: string;
    motivoTexto?: string;
    controlId?: string;
  }
  interface ResultadoControl { puntoId: string; punto: string; valor: number | null; unidad?: string; nivel: 'NORMAL' | 'A1' | 'A2' | 'SIN_DATO' }
  interface ControlSeguimiento {
    fecha: FechaIso;
    ts?: number;
    om?: string;
    fuente: 'manual' | 'tag' | 'aceite' | 'dynamox' | 'hallazgo';
    resultados: ResultadoControl[];
    tendencia?: 'MEJORA' | 'ESTABLE' | 'EMPEORA';
    decision: 'MANTENER' | 'ACORTAR' | 'EXTENDER' | 'CERRAR';
    frecuenciaDe?: number;
    frecuenciaA?: number;
    motivoCodigo?: string;
    motivoTexto?: string;
    nota?: string;
    por?: string;
  }
  interface Seguimiento {
    id: string;
    mh: CodigoMh;
    area?: string;
    titulo: string;
    motivo?: string;
    origen: { tipo: TipoOrigenSeguimiento; hallazgoId?: string; om?: string; aviso?: string; intervencionId?: string; muestraId?: string; fechaOrigen?: FechaIso; detalle?: string };
    puntos?: PuntoSeguimiento[];
    plan: { frecuenciaDias: number; inicio?: FechaIso; fechas?: FechaIso[] };
    proximoControl?: FechaIso;
    /** PMSss-aaaa del próximo control (para filtrar). */
    semanaPmsProximo?: string;
    estado: 'ACTIVO' | 'PAUSADO' | 'CERRADO';
    severidad?: 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA';
    responsable?: string;
    cierre?: { fecha: FechaIso; resultado: string; motivo: string; por?: string; om?: string };
    creadoEn?: number;
    creadoPor?: string;
    actualizadoEn?: number;
    actualizadoPor?: string;
    /** Solo se agregan (historial). */
    eventos?: Record<string, EventoSeguimiento>;
    controles?: Record<string, ControlSeguimiento>;
    migradoDe?: string;
  }

  // --------------------------------------------------------------------------
  // OM / SAP — sap_ordenes_v2/{llave} (y moncon_control_sap_v1 legado)
  // --------------------------------------------------------------------------
  interface OrdenSap {
    numeroOrden?: string;
    numeroAviso?: string;
    operacion?: string;
    tagEquipo?: string;
    descripcionTrabajo?: string;
    area?: string;
    /** PMSss-aaaa */
    semanaPlanificada?: string;
    fechaProgramada?: string;
    fechaCreacion?: string;
    claseOrden?: string;
    prioridad?: string;
    tipoOrden?: string;
    /** PENDIENTE | NOTI | CTEC */
    estadoSAP?: 'PENDIENTE' | 'NOTI' | 'CTEC' | string;
    reprogramado?: boolean;
    tieneAdjunto?: boolean;
    motivoDesviacion?: string;
    [k: string]: any;
  }

  // --------------------------------------------------------------------------
  // Parada / detención — moncon_paradas_v1/detenciones/{id}
  // --------------------------------------------------------------------------
  interface Detencion {
    mh?: CodigoMh;
    fecha?: FechaIso;
    /** IMPREVISTA | PLANIFICADA */
    tipo?: string;
    imprevista?: boolean;
    catastrofica?: boolean;
    horas?: number;
    causa?: string;
    [k: string]: any;
  }

  // --------------------------------------------------------------------------
  // Resultado RUL
  // --------------------------------------------------------------------------
  /** Punto de una serie para el RUL: fecha en ms y valor. */
  interface PuntoSerie { ms: number; val: number; fecha?: string; fechaIso?: string }

  /** Resultado de calcularRul (js/decision-rul.js). `dias` cuenta desde hoy. */
  interface ResultadoRul {
    n: number;
    ultimo: PuntoSerie;
    pendiente: number;
    r2: number;
    antiguedad: number;
    umbral: number;
    superado: boolean;
    sube: boolean;
    estable: boolean;
    tendenciaFirme: boolean;
    diasDesdeUltimo: number;
    /** 0 si ya está o ya habría cruzado; Infinity si no sube. */
    dias: number;
    yaCruzo: boolean;
    fechaCruceMs: number | null;
  }

  /** Elemento de `puntos` en resultados_predictivos_v1/{mh}. */
  interface RulPunto {
    punto: string;
    mediciones?: number;
    ultimoValor?: number;
    rulDias?: number | null;
    tendenciaFirme?: boolean;
    rulP10?: number | null;
    rulP50?: number | null;
    rulP90?: number | null;
    rulModelo?: 'lineal' | 'exponencial' | 'medido' | null;
    rulConfianza?: 'alta' | 'media' | 'baja' | 'insuficiente';
    probZonaD30d?: number | null;
  }

  /**
   * Rango RUL hasta zona D ya listo para mostrar (rangoRulDePrediccion en
   * js/decision-rul.js): días descontados desde `actualizadoEn` de la corrida.
   */
  interface RangoRul {
    p10: number;
    p50: number;
    p90: number | null;
    /** Probabilidad (0–1) de llegar a zona D antes de 30 días. */
    prob30: number | null;
    modelo: 'lineal' | 'exponencial' | 'medido' | string;
    confianza: string;
    /** true si el modelo es 'medido' (ya está en zona D). */
    superado: boolean;
    antiguedadDias: number;
    fuente: 'punto' | 'equipo';
  }

  /** anomaliaDetalle de resultados_predictivos_v1/{mh} (scripts/anomalia_dynamox.py). */
  interface AnomaliaDetalle {
    metodo?: string;
    umbralZ?: number;
    persistenciaDias?: number;
    /** El rms ya está sobre la frontera B/C ISO del equipo. */
    cruzaIsoBC?: boolean;
    limiteBC?: number;
    rmsUltimo?: number;
    sensores?: Array<{ idSensor?: string; punto?: string; score?: number; anomalo?: boolean; desde?: string; variables?: string[]; diasBase?: number; ultimoDia?: string }>;
    [k: string]: any;
  }

  /** resultados_predictivos_v1/{mh}, escrito por scripts/predictivo_nocturno.py. */
  interface ResultadoPredictivo extends Omit<RulPunto, 'punto'> {
    mh?: CodigoMh;
    actualizadoEn?: string;
    /** 'dias' desde 2026-12-26; los anteriores estaban en muestras y se ignoran. */
    rulUnidad?: 'dias' | string;
    rulLimite?: number;
    rulNorma?: string;
    rulSuperado?: boolean;
    rulTendenciaFirme?: boolean;
    puntos?: RulPunto[] | Record<string, RulPunto>;
    rulProbabilistico?: Record<string, any> | null;
    pronostico?: Record<string, any>;
    /** Comportamiento anómalo Dynamox (fase 4): z robusto del último día (mayor de los sensores). */
    anomaliaScore?: number | null;
    /** aaaa-mm-dd del primer día anómalo; sin él no hay anomalía vigente. */
    anomaliaDesde?: FechaIso | null;
    /** 'rms' | 'temperatura' | 'aceleracion' (RTDB puede devolverlo como objeto {0:…}). */
    anomaliaVariables?: string[] | Record<string, string> | null;
    anomaliaDetalle?: AnomaliaDetalle | null;
    [k: string]: any;
  }

  // --------------------------------------------------------------------------
  // Intervenciones permanentes — moncon_fichas_equipo_v1/intervenciones/{mh}/{id}
  // --------------------------------------------------------------------------
  interface SeguimientoIntervencion {
    activo: boolean;
    meta: number;
    tecnica: 'vibraciones' | 'aceite' | 'ambas';
    estado: 'EN_SEGUIMIENTO' | 'VALIDADO' | 'SIN_SEGUIMIENTO';
    medicionesManuales: string[];
    cerradoEn: string;
    cerradoPor: string;
    notaCierre: string;
  }

  interface IntervencionEquipo {
    id: string;
    mh: CodigoMh;
    fecha: FechaIso;
    tipo: string;
    componente: string;
    otSap: string;
    nota: string;
    autor: string;
    creadoEn: string;
    seguimiento: SeguimientoIntervencion;
  }

  interface EvaluacionSeguimiento {
    intervencion: IntervencionEquipo;
    tipo: {
      id: string;
      etiqueta: string;
      etiquetaCorta: string;
      icono: string;
      tono: string;
      seguimientoDefault: boolean;
      metaDefault: number;
      tecnicaDefault: 'vibraciones' | 'aceite' | 'ambas';
    };
    fase: 'EMERGENTE_ACTIVO' | 'LISTO_PARA_CERRAR' | 'VALIDADO' | 'SIN_SEGUIMIENTO';
    contadas: number;
    meta: number;
    faltantes: number;
    progresoPct: number;
    fechasContadas: string[];
    requiereEmergente: boolean;
    listoParaCerrar: boolean;
    cerrado: boolean;
    resumenCorto: string;
    mensajeEmergente: string;
  }
}
