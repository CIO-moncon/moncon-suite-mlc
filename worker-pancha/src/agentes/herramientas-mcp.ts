// ============================================================================
// herramientas-mcp.js — Servidor de herramientas MCP (JSON-RPC 2.0, MIT)
// ----------------------------------------------------------------------------
// Expone las funciones puras de la suite como herramientas JSON con niveles
// estrictos de autonomía (0..4) y lista negra permanente de acciones prohibidas.
// Ninguna herramienta de nivel 0 a 2 puede escribir en nodos de producción.
// ============================================================================

import { buscarConocimientoCpm } from './conocimiento-cpm.ts';
import { leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox } from './kpis-compartidos.ts';
import type { Cita, MensajeChat, RegistroLibre, StoreRtdb } from '../tipos.ts';

export type NivelAutonomia = 0 | 1 | 2 | 3 | 4;

/** Herramienta del catálogo MCP (tools/list). */
export interface EspecHerramientaMcp {
  name: string;
  nivel: NivelAutonomia;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
}

/** Argumentos que aceptan las herramientas (cada una usa los suyos). */
export interface ArgsHerramienta {
  mh?: string;
  limite?: number | string;
  fecha?: string;
  area?: string;
  pms?: string;
  punto?: string;
  variable?: string;
  fechaReferencia?: string;
  tipoEquipo?: string;
  consulta?: string;
  topK?: number | string;
  nodoDestino?: string;
  clave?: string;
  antes?: unknown;
  despues?: unknown;
  motivo?: string;
  descripcion?: string;
  resumen?: string;
  norma?: string;
  criticidad?: string;
  [campo: string]: unknown;
}

export interface CacheLectura {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  stats(): { entries: number };
}

export interface ResultadoCruce {
  semana: string;
  conteos: Record<string, number>;
  [campo: string]: unknown;
}

export type CruzarCiclosSapFn = (
  registros: unknown,
  ordenes: unknown,
  pms: string,
  opciones: { fechaReferencia?: string }
) => ResultadoCruce;

export interface LimitesVibracion {
  ab: number;
  bc: number;
  cd: number;
  norma: string;
  [campo: string]: unknown;
}

/** Contexto de ejecución de una herramienta. */
export interface CtxHerramienta {
  store: StoreRtdb;
  autonomiaActiva?: boolean;
  nivelMaximo?: number;
  cache?: CacheLectura | null;
  solicitante?: string;
  modeloUsado?: string;
  mensajes?: MensajeChat[];
  ahoraMs?: number | null;
  cruzarCiclosSapFn?: CruzarCiclosSapFn;
  resolverLimitesFn?: (activo: RegistroLibre) => LimitesVibracion;
  semanaPmsActivaFn?: () => string;
}

/**
 * Resultado de una herramienta. `data` depende de la herramienta (ficha del
 * equipo, conteos de ciclo, lista de hallazgos, propuesta creada...).
 */
export interface ResultadoHerramienta {
  ok: boolean;
  blocked?: boolean;
  error?: string;
  mensaje?: string;
  data?: any;
  citas?: Cita[];
}

export type PermisoHerramienta =
  | { ok: false; error: string }
  | { ok: true; spec: EspecHerramientaMcp };

export const NIVELES_AUTONOMIA = {
  LEER: 0,
  SUGERIR: 1,
  PREPARAR: 2,
  EJECUTAR_APROBADO: 3,
  AUTOMATICO: 4
};

// Lista negra permanente: jamás automático ni ejecutable sin intervención humana directa
export const ACCIONES_PROHIBIDAS_AUTO = new Set([
  'borrar_registro',
  'cerrar_semana_sap',
  'importar_excel',
  'cambiar_usuario_rol',
  'restablecer_clave',
  'modificar_umbrales',
  'reconocer_alarma',
  'suprimir_alarma',
  'escribir_control_sap'
]);

export const NODOS_PRODUCCION_PROTEGIDOS = new Set([
  'activos_criticos',
  'moncon_ciclos_records_v3',
  'ciclos_registros_v2',
  'ciclos_huellas_v2',
  'moncon_ciclos_config_v3',
  'moncon_control_sap_v1',
  'sap_ordenes_v2',
  'sap_huellas_v2',
  'moncon_hallazgos_v4',
  'historial_informes',
  'moncon_sensores_dynamox_v1',
  'dynamox_lecturas_v2',
  'dynamox_huellas_v2',
  'moncon_mediciones_tag_v1',
  'moncon_analisis_aceite_v1',
  'aceite_muestras_v2',
  'aceite_huellas_v2',
  'moncon_alarmas_estado_v1',
  'alarmas_estado_v2',
  'importaciones',
  'equipos_resumen_v1',
  'fmea_modos_falla_v1',
  'usuarios',
  'roles',
  'configuracion_ia'
]);

export interface ModoFallaFmea {
  modoFalla: string;
  iso14224: string;
  accion: string;
}

export const TABLA_FMEA_DEFAULT: Record<string, Record<string, ModoFallaFmea>> = {
  reductor: {
    axial_alta: { modoFalla: 'Desalineamiento o carga axial excesiva en engranajes/empuje', iso14224: 'FME-VIB-AX', accion: 'Verificar alineamiento y juego axial' },
    frecuencia_engrane: { modoFalla: 'Desgaste o picadura en dientes de engrane', iso14224: 'FME-GMF', accion: 'Inspección boroscópica y análisis de partículas Fe en aceite' },
    bpfo_bpfi: { modoFalla: 'Fatiga superficial en pista de rodamiento', iso14224: 'FME-BRG', accion: 'Programar cambio de rodamiento y revisar lubricación' },
    fe_ppm_alto: { modoFalla: 'Desgaste adhesivo/abrasivo en engranajes o rodamientos', iso14224: 'FME-OIL-FE', accion: 'Remuestrear aceite, revisar filtración y partículas' }
  },
  bomba: {
    radial_1x: { modoFalla: 'Desbalanceo hidráulico o mecánico de impulsor', iso14224: 'FME-UNB', accion: 'Revisar balanceo, incrustaciones y cavitación' },
    axial_alta: { modoFalla: 'Desalineamiento eje bomba-motor', iso14224: 'FME-MIS', accion: 'Alinear acoplamiento con láser' },
    temp_sello: { modoFalla: 'Falla de sello mecánico o lubricación insuficiente', iso14224: 'FME-SEAL', accion: 'Inspeccionar plan de sello y flujo de enfriamiento' }
  },
  ventilador: {
    radial_1x: { modoFalla: 'Desbalanceo por acumulación de polvo o desgaste de álabes', iso14224: 'FME-UNB', accion: 'Limpieza de rodete y balanceo dinámico' },
    soltura_2x: { modoFalla: 'Soltura estructural en base o pernos de anclaje', iso14224: 'FME-LOO', accion: 'Reapriete de pernos y revisión de chasis' }
  },
  motor: {
    elec_2fl: { modoFalla: 'Excentricidad de entrehierro o barra rota en rotor', iso14224: 'FME-ELEC', accion: 'Prueba de corriente de motor (MCSA) y termografía' },
    delta_t_conexion: { modoFalla: 'Falso contacto o sobrecarga en caja de conexiones', iso14224: 'FME-TERM', accion: 'Reapriete de bornes y limpieza de contactos (NETA)' }
  },
  general: {
    radial_1x: { modoFalla: 'Desbalanceo o soltura mecánica', iso14224: 'FME-GEN-1X', accion: 'Inspección mecánica y verificación de fijaciones' },
    alta_frecuencia: { modoFalla: 'Falla incipiente de rodamiento o falta de lubricación', iso14224: 'FME-GEN-HF', accion: 'Verificar engrase y espectro de envolvente' }
  }
};

export const NODOS_SEGUROS_NIVEL_2 = new Set([
  'pancha_propuestas',
  'pancha_memoria',
  'pancha_resumen_diario'
]);

export const CATALOGO_HERRAMIENTAS_MCP: EspecHerramientaMcp[] = [
  { name: 'leerEquipo', nivel: 0, description: 'Lee ficha de un equipo MH desde activos_criticos y su memoria previa.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } }, required: ['mh'] } },
  { name: 'historialMediciones', nivel: 0, description: 'Obtiene resumen numérico y últimas mediciones desde ciclos_registros_v2 para un MH.', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, limite: { type: 'number' } }, required: ['mh'] } },
  { name: 'equiposFueraDeCiclo', nivel: 0, description: 'Cuenta y lista equipos MH fuera de ciclo (ciclo vencido) con la misma regla y universo que Control de Ciclos: ciclo de 28 d o el del área/cycleDays, Stand By excluido, sin medición aparte.', inputSchema: { type: 'object', properties: { area: { type: 'string' }, fecha: { type: 'string' } } } },
  { name: 'resumenKpiPortal', nivel: 0, description: 'Devuelve los KPIs consolidados del portal desde kpis_portal_v1 con universo y hora de cálculo.', inputSchema: { type: 'object', properties: {} } },
  { name: 'estadoDynamox', nivel: 0, description: 'Consulta estado y telemetría de sensores Dynamox por equipo MH o resumen global.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } } } },
  { name: 'cruceSapEquipo', nivel: 0, description: 'Ejecuta cruce de órdenes SAP (sap_ordenes_v2) vs ciclos_registros_v2 para un equipo MH.', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, pms: { type: 'string' } }, required: ['mh'] } },
  { name: 'tendenciaPunto', nivel: 0, description: 'Calcula tendencia lineal (pendiente 30 d, máximo, última medición) para un punto y variable de un MH.', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, punto: { type: 'string' }, variable: { type: 'string' } }, required: ['mh'] } },
  { name: 'cruceSemana', nivel: 0, description: 'Ejecuta cruce Ciclos vs SAP para una semana PMS.', inputSchema: { type: 'object', properties: { pms: { type: 'string' } }, required: ['pms'] } },
  { name: 'listarHallazgos', nivel: 0, description: 'Lista hallazgos filtrados por equipo, área o estado.', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, estado: { type: 'string' } } } },
  { name: 'muestraAceite', nivel: 0, description: 'Lee muestras de aceite de un MH y las evalúa con ISO 4406 / ASTM D7720.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } }, required: ['mh'] } },
  { name: 'umbralesEquipo', nivel: 0, description: 'Devuelve umbrales ISO 20816-3 / 20816-9 del equipo.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } }, required: ['mh'] } },
  { name: 'semanaPmsActiva', nivel: 0, description: 'Devuelve la semana PMS activa en America/Santiago (incluyendo semana 53).', inputSchema: { type: 'object', properties: {} } },
  { name: 'contarEquipos', nivel: 0, description: 'Cuenta equipos MH por universo explícito.', inputSchema: { type: 'object', properties: { universo: { type: 'string' } } } },
  { name: 'alarmasActivas', nivel: 0, description: 'Devuelve alarmas activas agrupadas por equipo según ISA-18.2.', inputSchema: { type: 'object', properties: {} } },
  { name: 'modosFallaEquipo', nivel: 0, description: 'Consulta la tabla FMEA sensor -> modo de falla según ISO 14224 para el tipo de equipo.', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, tipoEquipo: { type: 'string' } } } },
  { name: 'buscarConocimiento', nivel: 0, description: 'Busca en la biblioteca técnica y criterios CPM indexados citando fuente y sección.', inputSchema: { type: 'object', properties: { consulta: { type: 'string' }, topK: { type: 'number' } }, required: ['consulta'] } },
  { name: 'crearBorradorHallazgo', nivel: 2, description: 'Prepara un borrador de hallazgo en pancha_propuestas (sin tocar producción).', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, criticidad: { type: 'string' }, descripcion: { type: 'string' }, norma: { type: 'string' } }, required: ['mh', 'descripcion'] } },
  { name: 'crearBorradorInforme', nivel: 2, description: 'Prepara un borrador de Informe OM en pancha_propuestas (sin tocar producción).', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, resumen: { type: 'string' }, norma: { type: 'string' } }, required: ['mh', 'resumen'] } },
  { name: 'proponerCambio', nivel: 2, description: 'Crea una propuesta con diff antes/después en pancha_propuestas para aprobación humana.', inputSchema: { type: 'object', properties: { nodoDestino: { type: 'string' }, clave: { type: 'string' }, antes: {}, despues: {}, motivo: { type: 'string' }, norma: { type: 'string' } }, required: ['nodoDestino', 'clave', 'motivo'] } }
];

export function validarPermisoHerramienta({
  toolName,
  nivelMaximoPermitido = 2,
  autonomiaActiva = true,
  nodoDestino = ''
}: { toolName: string; nivelMaximoPermitido?: number; autonomiaActiva?: boolean; nodoDestino?: string }): PermisoHerramienta {
  if (ACCIONES_PROHIBIDAS_AUTO.has(toolName)) {
    return { ok: false, error: `Acción "${toolName}" bloqueada permanentemente para agentes autónomos.` };
  }
  const spec = CATALOGO_HERRAMIENTAS_MCP.find((t) => t.name === toolName);
  if (!spec) {
    return { ok: false, error: `Herramienta MCP desconocida: "${toolName}".` };
  }
  if (spec.nivel > 0 && !autonomiaActiva) {
    return { ok: false, error: 'Interruptor general de autonomía apagado: solo se permiten lecturas (Nivel 0).' };
  }
  if (spec.nivel > nivelMaximoPermitido) {
    return { ok: false, error: `Herramienta "${toolName}" requiere Nivel ${spec.nivel}, pero el tope configurado es Nivel ${nivelMaximoPermitido}.` };
  }
  // Barrera dura: Nivel 0..2 JAMÁS escribe en un nodo de producción
  if (spec.nivel <= 2 && nodoDestino) {
    const rootNode = String(nodoDestino).split('/')[0];
    if (NODOS_PRODUCCION_PROTEGIDOS.has(rootNode) && toolName !== 'proponerCambio') {
      return { ok: false, error: `Bloqueo de seguridad: Nivel ${spec.nivel} no puede escribir en nodo de producción "${rootNode}".` };
    }
    if (rootNode === 'moncon_control_sap_v1' || rootNode === 'usuarios' || rootNode === 'roles' || rootNode === 'moncon_alarmas_estado_v1') {
      return { ok: false, error: `Bloqueo de seguridad: el nodo "${rootNode}" está protegido y no puede modificarse vía agente.` };
    }
  }
  return { ok: true, spec };
}

export function crearCacheLectura(ttlMs = 30000): CacheLectura {
  const store = new Map<string, { value: unknown; exp: number }>();
  return {
    get(key: string) {
      const hit = store.get(key);
      if (!hit || hit.exp < Date.now()) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key: string, value: unknown) {
      store.set(key, { value, exp: Date.now() + ttlMs });
    },
    stats() {
      return { entries: store.size };
    }
  };
}

/**
 * Ejecuta una herramienta MCP con caché de lectura y barreras de seguridad.
 * @param {string} toolName
 * @param {object} args
 * @param {object} ctx - { store, autonomiaActiva, nivelMaximo, cache, solicitante }
 */
export async function ejecutarHerramientaMcp(toolName: string, args: ArgsHerramienta = {}, ctx: CtxHerramienta = {} as CtxHerramienta): Promise<ResultadoHerramienta> {
  const perm = validarPermisoHerramienta({
    toolName,
    nivelMaximoPermitido: ctx.nivelMaximo ?? 2,
    autonomiaActiva: ctx.autonomiaActiva !== false,
    nodoDestino: args.nodoDestino || ''
  });
  if (!perm.ok) {
    return { ok: false, blocked: true, error: perm.error };
  }

  const store = ctx.store; // Adaptador de lectura/escritura (RTDB o mock en tests)
  const cache = ctx.cache || null;

  const cachedRead = async (cacheKey: string, loader: () => Promise<any>): Promise<{ data: any; fromCache: boolean }> => {
    if (cache) {
      const hit = cache.get(cacheKey);
      if (hit !== undefined) return { data: hit, fromCache: true };
    }
    const val = await loader();
    if (cache) cache.set(cacheKey, val);
    return { data: val, fromCache: false };
  };

  const queryByChild = async (node: string, child: string, value: unknown): Promise<any> => {
    if (typeof store.queryByChild === 'function') {
      return store.queryByChild(node, child, value);
    }
    const all = await store.read(node);
    if (!all || typeof all !== 'object') return {};
    const target = String(value).trim().toUpperCase();
    const out: RegistroLibre = {};
    for (const [k, v] of Object.entries(all as RegistroLibre)) {
      if (v && typeof v === 'object' && String(v[child] ?? '').trim().toUpperCase() === target) {
        out[k] = v;
      }
    }
    return out;
  };

  const calcularResumenSerie = (items: RegistroLibre[] = [], valField = 'valor') => {
    const valid = items
      .map((it) => ({
        fecha: String(it.fecha || it.fechaIso || it.fe || it.fp || '').slice(0, 10),
        valor: Number(it[valField]),
        unidad: String(it.unidad || '').trim(),
        punto: String(it.punto || it.puntoMedicion || it.ac || 'GENERAL').trim()
      }))
      .filter((it) => /^\d{4}-\d{2}-\d{2}$/.test(it.fecha) && Number.isFinite(it.valor))
      .sort((a, b) => a.fecha.localeCompare(b.fecha));

    if (valid.length === 0) {
      return { n: 0, ultimoValor: null, fechaUltimo: null, minimo: null, maximo: null, pendiente30d: null, proyeccion30d: null, unidad: '' };
    }
    const ultimo = valid[valid.length - 1];
    const valores = valid.map((v) => v.valor);
    const minimo = Math.min(...valores);
    const maximo = Math.max(...valores);
    let pendiente30d = 0;
    if (valid.length >= 2) {
      const t0 = Date.parse(`${valid[0].fecha}T00:00:00Z`);
      const xs = valid.map((v) => (Date.parse(`${v.fecha}T00:00:00Z`) - t0) / 86400000);
      const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
      const meanY = valores.reduce((a, b) => a + b, 0) / valores.length;
      let num = 0;
      let den = 0;
      for (let i = 0; i < xs.length; i += 1) {
        num += (xs[i] - meanX) * (valores[i] - meanY);
        den += (xs[i] - meanX) ** 2;
      }
      pendiente30d = den > 0 ? Number(((num / den) * 30).toFixed(3)) : 0;
    }
    return {
      n: valid.length,
      ultimoValor: ultimo.valor,
      fechaUltimo: ultimo.fecha,
      minimo,
      maximo,
      pendiente30d,
      proyeccion30d: Number((ultimo.valor + pendiente30d).toFixed(3)),
      unidad: ultimo.unidad || ''
    };
  };

  if (toolName === 'leerEquipo') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const { data } = await cachedRead(`equipo:${mh}`, () => store.read(`activos_criticos/${mh}`));
    if (!data) {
      return { ok: true, data: null, mensaje: `No hay datos registrados para ${mh} en activos_criticos.`, citas: [{ modulo: 'activos_criticos', registro: mh }] };
    }
    return { ok: true, data, citas: [{ modulo: 'activos_criticos', registro: mh }] };
  }

  if (toolName === 'historialMediciones') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const limite = Math.max(1, Math.min(50, Number(args.limite) || 12));
    const { data: rawV2 } = await cachedRead(`ciclos_v2:${mh}`, async () => {
      const byE = await queryByChild('ciclos_registros_v2', 'e', mh);
      if (byE && Object.keys(byE).length > 0) return byE;
      return queryByChild('ciclos_registros_v2', 'equipo', mh);
    });
    const { data: dynV2 } = await cachedRead(`dynamox_v2:${mh}`, () => queryByChild('dynamox_lecturas_v2', 'equipo', mh));

    const ciclosList = Object.values<RegistroLibre>(rawV2 || {})
      .filter((r) => r && String(r.e || r.equipo || '').trim().toUpperCase() === mh)
      .sort((a, b) => String(a.fechaIso || a.fe || a.fp || '').localeCompare(String(b.fechaIso || b.fe || b.fp || '')));
    const ultimasCiclos = ciclosList.slice(-limite);
    const medidos = ciclosList.filter((r) => Number(r.r) === 1 || String(r.estado || '').toUpperCase() === 'MEDIDO');
    const ultimoCiclo = ciclosList[ciclosList.length - 1] || null;

    const dynList = Object.values<RegistroLibre>(dynV2 || {}).filter((d) => d && typeof d === 'object');
    const porPunto: Record<string, Array<{ fecha: string; valor: number; unidad: string }>> = {};
    for (const d of dynList) {
      const pto = String(d.punto || d.puntoMedicion || 'GENERAL').trim();
      if (!porPunto[pto]) porPunto[pto] = [];
      const val = Number(d.rms ?? d.velocidad ?? d.valor ?? d.temperatura);
      if (Number.isFinite(val)) {
        porPunto[pto].push({
          fecha: d.fechaIso || d.fecha || '',
          valor: val,
          unidad: d.unidad || (d.temperatura !== undefined && d.rms === undefined ? '°C' : 'mm/s')
        });
      }
    }
    const resumenPorPunto: Record<string, ReturnType<typeof calcularResumenSerie>> = {};
    for (const [pto, pts] of Object.entries(porPunto)) {
      resumenPorPunto[pto] = calcularResumenSerie(pts, 'valor');
    }

    return {
      ok: true,
      data: {
        mh,
        resumenNumerico: {
          totalRegistrosCiclo: ciclosList.length,
          totalMedidos: medidos.length,
          ultimaFechaCiclo: ultimoCiclo ? (ultimoCiclo.fe || ultimoCiclo.fechaIso || ultimoCiclo.fp || '') : '',
          ultimoEstado: ultimoCiclo ? (Number(ultimoCiclo.r) === 1 ? 'MEDIDO' : 'NO_MEDIDO') : 'SIN_DATO',
          porPunto: resumenPorPunto
        },
        mediciones: ultimasCiclos
      },
      citas: [
        { modulo: 'ciclos_registros_v2', registro: mh },
        ...(dynList.length ? [{ modulo: 'dynamox_lecturas_v2', registro: mh }] : [])
      ]
    };
  }

  if (toolName === 'equiposFueraDeCiclo') {
    // Misma regla y universo que ciclos.html (js/ciclos-indice.js): no se usa equipos_resumen_v1.
    const ahoraMs = ctx.ahoraMs != null && Number.isFinite(Number(ctx.ahoraMs)) ? Number(ctx.ahoraMs) : Date.now();
    const { data: fuentes } = await cachedRead(`ciclos_fuentes:${Math.floor(ahoraMs / 60000)}`, () => leerFuentesCiclos(store, { ahoraMs }));
    const data = calcularFueraDeCiclo(fuentes, { fecha: args.fecha, area: args.area });
    return {
      ok: true,
      data,
      citas: [
        { modulo: 'ciclos_registros_v2', registro: `ventana ${data.fechaReferencia}` },
        { modulo: 'moncon_ciclos_config_v3', registro: 'cycleDays/standby' },
        { modulo: 'activos_criticos', registro: data.area }
      ]
    };
  }

  if (toolName === 'resumenKpiPortal') {
    const { data } = await cachedRead('kpis_portal_v1', () => store.read('kpis_portal_v1'));
    return {
      ok: true,
      data: data || null,
      citas: [{ modulo: 'kpis_portal_v1', registro: (data && data.calculadoEn) || 'actual' }]
    };
  }

  if (toolName === 'estadoDynamox') {
    const mh = String(args.mh || '').trim().toUpperCase();
    if (mh) {
      const { data: sensores } = await cachedRead(`dyn_sens:${mh}`, async () => {
        const byEq = await queryByChild('moncon_sensores_dynamox_v1', 'equipo', mh);
        if (byEq && Object.keys(byEq).length > 0) return byEq;
        return queryByChild('moncon_sensores_dynamox_v1', 'tagEquipo', mh);
      });
      const list = Object.values<RegistroLibre>(sensores || {}).filter((s) => s && typeof s === 'object');
      return {
        ok: true,
        data: { mh, totalSensores: list.length, sensores: list },
        citas: [{ modulo: 'moncon_sensores_dynamox_v1', registro: mh }]
      };
    }
    // Resumen global con la misma regla del módulo Dynamox (js/dynamox-core.js)
    const { data: dynRaw } = await cachedRead('dyn_sens_all', () => store.read('moncon_sensores_dynamox_v1'));
    if (dynRaw && typeof dynRaw === 'object' && Object.keys(dynRaw).length) {
      return {
        ok: true,
        data: calcularDynamox(dynRaw),
        citas: [{ modulo: 'moncon_sensores_dynamox_v1', registro: 'tagEquipo MH' }]
      };
    }
    const { data: kpis } = await cachedRead('kpis_portal_v1', () => store.read('kpis_portal_v1'));
    return {
      ok: true,
      data: (kpis && kpis.dynamox) || { sensores: 0, equipos: 0 },
      citas: [{ modulo: 'kpis_portal_v1', registro: 'dynamox' }]
    };
  }

  if (toolName === 'cruceSapEquipo') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const { data: sapV2 } = await cachedRead(`sap_v2:${mh}`, () => queryByChild('sap_ordenes_v2', 'tagEquipo', mh));
    const { data: ciclosV2 } = await cachedRead(`ciclos_v2:${mh}`, () => queryByChild('ciclos_registros_v2', 'e', mh));
    const ordenes = Object.values<RegistroLibre>(sapV2 || {});
    const registros = Object.values<RegistroLibre>(ciclosV2 || {});
    const cruceFn = ctx.cruzarCiclosSapFn;
    if (typeof cruceFn === 'function') {
      const pms = String(args.pms || '').trim().toUpperCase();
      const res = cruceFn(registros, ordenes, pms, { fechaReferencia: args.fechaReferencia });
      return { ok: true, data: res, citas: [{ modulo: 'sap_ordenes_v2', registro: mh }, { modulo: 'ciclos_registros_v2', registro: mh }] };
    }
    return {
      ok: true,
      data: { mh, totalOrdenesSap: ordenes.length, ordenes, totalRegistrosCiclo: registros.length, registros },
      citas: [{ modulo: 'sap_ordenes_v2', registro: mh }, { modulo: 'ciclos_registros_v2', registro: mh }]
    };
  }

  if (toolName === 'tendenciaPunto') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const puntoFiltro = String(args.punto || '').trim().toUpperCase();
    const variable = String(args.variable || 'valor').trim();
    const { data: dynV2 } = await cachedRead(`dynamox_v2:${mh}`, () => queryByChild('dynamox_lecturas_v2', 'equipo', mh));
    const rawList = Object.values<RegistroLibre>(dynV2 || {}).filter((d) => {
      if (!d || typeof d !== 'object') return false;
      if (puntoFiltro) {
        const pto = String(d.punto || d.puntoMedicion || '').trim().toUpperCase();
        if (!pto.includes(puntoFiltro)) return false;
      }
      return true;
    });
    const campo = rawList.some((d) => d[variable] !== undefined) ? variable : (rawList.some((d) => d.rms !== undefined) ? 'rms' : 'valor');
    const resumen = calcularResumenSerie(rawList, campo);
    return {
      ok: true,
      data: { mh, punto: args.punto || 'TODOS', variable: campo, ...resumen },
      citas: [{ modulo: 'dynamox_lecturas_v2', registro: `${mh}${args.punto ? `:${args.punto}` : ''}` }]
    };
  }

  if (toolName === 'cruceSemana') {
    const pms = String(args.pms || '').trim().toUpperCase();
    const { data: ciclosV2 } = await cachedRead(`ciclos_sem:${pms}`, () => queryByChild('ciclos_registros_v2', 'pms', pms));
    const { data: sapV2 } = await cachedRead(`sap_sem:${pms}`, () => queryByChild('sap_ordenes_v2', 'semanaPlanificada', pms));
    const ciclosList = Object.values<RegistroLibre>(ciclosV2 || {});
    const sapList = Object.values<RegistroLibre>(sapV2 || {});
    const ciclos = ciclosList.length ? ciclosList : (await cachedRead('ciclos_all', () => store.read('moncon_ciclos_records_v3'))).data;
    const sap = sapList.length ? sapList : (await cachedRead('sap_all', () => store.read('moncon_control_sap_v1'))).data;
    const cruceFn = ctx.cruzarCiclosSapFn;
    if (typeof cruceFn !== 'function') {
      return { ok: false, error: 'Función cruzarCiclosSap no inyectada en el contexto.' };
    }
    const res = cruceFn(ciclos || [], sap || [], pms, { fechaReferencia: args.fechaReferencia });
    return {
      ok: true,
      data: res,
      citas: [
        { modulo: ciclosList.length ? 'ciclos_registros_v2' : 'moncon_ciclos_records_v3', registro: res.semana },
        { modulo: sapList.length ? 'sap_ordenes_v2' : 'moncon_control_sap_v1', registro: res.semana }
      ]
    };
  }

  if (toolName === 'listarHallazgos') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const { data } = mh
      ? await cachedRead(`hallazgos:${mh}`, () => queryByChild('moncon_hallazgos_v4', 'equipo', mh))
      : await cachedRead('hallazgos_all', () => store.read('moncon_hallazgos_v4'));
    const list = Object.values<RegistroLibre>(data || {}).filter((h) => {
      if (!h || typeof h !== 'object') return false;
      if (mh && String(h.equipo || '').trim().toUpperCase() !== mh) return false;
      return true;
    });
    return { ok: true, data: list, citas: [{ modulo: 'moncon_hallazgos_v4', registro: mh || 'todos' }] };
  }

  if (toolName === 'muestraAceite') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const { data } = await cachedRead(`aceite:${mh}`, () => store.read(`moncon_analisis_aceite_v1/${mh}`));
    return { ok: true, data: data || null, citas: [{ modulo: 'moncon_analisis_aceite_v1', registro: mh, norma: 'ISO 4406 / ASTM D7720' }] };
  }

  if (toolName === 'umbralesEquipo') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const { data: act } = await cachedRead(`equipo:${mh}`, () => store.read(`activos_criticos/${mh}`));
    const limFn = ctx.resolverLimitesFn;
    const lim = typeof limFn === 'function' ? limFn(act || {}) : { ab: 1.4, bc: 2.8, cd: 4.5, norma: 'ISO 20816-3' };
    return { ok: true, data: lim, citas: [{ modulo: 'umbrales-norma', registro: mh, norma: lim.norma }] };
  }

  if (toolName === 'semanaPmsActiva') {
    const pms = typeof ctx.semanaPmsActivaFn === 'function' ? ctx.semanaPmsActivaFn() : '';
    return { ok: true, data: { semana: pms }, citas: [{ modulo: 'semana-pms', registro: pms }] };
  }

  if (toolName === 'contarEquipos') {
    const { data: act } = await cachedRead('activos_all', () => store.read('activos_criticos'));
    const total = Object.keys(act || {}).filter((k) => /^MH\d{3,6}[A-Z]?$/i.test(k)).length;
    return { ok: true, data: { total, etiqueta: `${total} activos críticos` }, citas: [{ modulo: 'activos_criticos', registro: 'maestro' }] };
  }

  if (toolName === 'alarmasActivas') {
    const { data: hall } = await cachedRead('hallazgos_all', () => store.read('moncon_hallazgos_v4'));
    const activas = Object.values<RegistroLibre>(hall || {}).filter((h) => h && String(h.estado || 'ACTIVO').toUpperCase() === 'ACTIVO');
    return { ok: true, data: activas, citas: [{ modulo: 'alarmas-isa18', registro: `${activas.length} activas`, norma: 'ANSI/ISA-18.2' }] };
  }

  if (toolName === 'modosFallaEquipo') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const { data: act } = mh ? await cachedRead(`equipo:${mh}`, () => store.read(`activos_criticos/${mh}`)) : { data: null };
    const { data: fmeaCustom } = await cachedRead('fmea_all', () => store.read('fmea_modos_falla_v1'));
    const desc = `${args.tipoEquipo || ''} ${(act && (act.tipoEquipo || act.descripcion || act.nombre)) || ''}`.toLowerCase();
    let categoria = 'general';
    if (/reductor|hpgr|engranaj|planetario/.test(desc)) categoria = 'reductor';
    else if (/bomba|hidrociclon|pulpa/.test(desc)) categoria = 'bomba';
    else if (/ventilador|extractor|soplador/.test(desc)) categoria = 'ventilador';
    else if (/motor|accionamiento/.test(desc)) categoria = 'motor';

    const tabla = (fmeaCustom && fmeaCustom[categoria]) || TABLA_FMEA_DEFAULT[categoria] || TABLA_FMEA_DEFAULT.general;
    return {
      ok: true,
      data: { mh: mh || 'PLANTA', categoria, modosFalla: tabla },
      citas: [{ modulo: 'fmea_modos_falla_v1', registro: categoria, norma: 'ISO 14224' }]
    };
  }

  if (toolName === 'buscarConocimiento') {
    const q = String(args.consulta || '').trim();
    const topK = Math.max(1, Math.min(6, Number(args.topK) || 3));
    const hits = buscarConocimientoCpm(q, topK);
    return {
      ok: true,
      data: hits,
      citas: hits.map((h) => ({ modulo: h.fuente, registro: h.seccion }))
    };
  }

  // Nivel 2: escribe EXCLUSIVAMENTE en pancha_propuestas (jamás en producción)
  if (toolName === 'crearBorradorHallazgo' || toolName === 'crearBorradorInforme' || toolName === 'proponerCambio') {
    const id = `prop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const propuesta = {
      id,
      tipo: toolName,
      mh: String(args.mh || args.clave || '').trim().toUpperCase(),
      nodoDestino: args.nodoDestino || (toolName === 'crearBorradorHallazgo' ? 'moncon_hallazgos_v4' : 'historial_informes'),
      claveDestino: args.clave || '',
      antes: args.antes ?? null,
      despues: args.despues ?? args,
      motivo: String(args.motivo || args.descripcion || args.resumen || '').trim(),
      norma: String(args.norma || 'ISO 13374').trim(),
      estado: 'PENDIENTE',
      creadoEn: Date.now(),
      solicitadoPor: ctx.solicitante || 'pancha-agente',
      modelo: ctx.modeloUsado || 'open-source-cascade'
    };
    await store.write(`pancha_propuestas/${id}`, propuesta);
    return { ok: true, data: propuesta, citas: [{ modulo: 'pancha_propuestas', registro: id, norma: propuesta.norma }] };
  }

  return { ok: false, error: `Herramienta no implementada: ${toolName}` };
}
