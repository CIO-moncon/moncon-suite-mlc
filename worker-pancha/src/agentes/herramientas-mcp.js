// ============================================================================
// herramientas-mcp.js — Servidor de herramientas MCP (JSON-RPC 2.0, MIT)
// ----------------------------------------------------------------------------
// Expone las funciones puras de la suite como herramientas JSON con niveles
// estrictos de autonomía (0..4) y lista negra permanente de acciones prohibidas.
// Ninguna herramienta de nivel 0 a 2 puede escribir en nodos de producción.
// ============================================================================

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
  'moncon_ciclos_config_v3',
  'moncon_control_sap_v1',
  'moncon_hallazgos_v4',
  'historial_informes',
  'moncon_sensores_dynamox_v1',
  'moncon_mediciones_tag_v1',
  'moncon_analisis_aceite_v1',
  'moncon_alarmas_estado_v1',
  'usuarios',
  'roles',
  'configuracion_ia'
]);

export const NODOS_SEGUROS_NIVEL_2 = new Set([
  'pancha_propuestas',
  'pancha_memoria',
  'pancha_resumen_diario'
]);

export const CATALOGO_HERRAMIENTAS_MCP = [
  { name: 'leerEquipo', nivel: 0, description: 'Lee ficha de un equipo MH desde activos_criticos y su memoria previa.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } }, required: ['mh'] } },
  { name: 'historialMediciones', nivel: 0, description: 'Obtiene mediciones recientes de ciclos y TAG para un MH.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } }, required: ['mh'] } },
  { name: 'cruceSemana', nivel: 0, description: 'Ejecuta cruce Ciclos vs SAP para una semana PMS.', inputSchema: { type: 'object', properties: { pms: { type: 'string' } }, required: ['pms'] } },
  { name: 'listarHallazgos', nivel: 0, description: 'Lista hallazgos filtrados por equipo, área o estado.', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, estado: { type: 'string' } } } },
  { name: 'muestraAceite', nivel: 0, description: 'Lee muestras de aceite de un MH y las evalúa con ISO 4406 / ASTM D7720.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } }, required: ['mh'] } },
  { name: 'umbralesEquipo', nivel: 0, description: 'Devuelve umbrales ISO 20816-3 / 20816-9 del equipo.', inputSchema: { type: 'object', properties: { mh: { type: 'string' } }, required: ['mh'] } },
  { name: 'semanaPmsActiva', nivel: 0, description: 'Devuelve la semana PMS activa en America/Santiago (incluyendo semana 53).', inputSchema: { type: 'object', properties: {} } },
  { name: 'contarEquipos', nivel: 0, description: 'Cuenta equipos MH por universo explícito.', inputSchema: { type: 'object', properties: { universo: { type: 'string' } } } },
  { name: 'alarmasActivas', nivel: 0, description: 'Devuelve alarmas activas agrupadas por equipo según ISA-18.2.', inputSchema: { type: 'object', properties: {} } },
  { name: 'crearBorradorHallazgo', nivel: 2, description: 'Prepara un borrador de hallazgo en pancha_propuestas (sin tocar producción).', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, criticidad: { type: 'string' }, descripcion: { type: 'string' }, norma: { type: 'string' } }, required: ['mh', 'descripcion'] } },
  { name: 'crearBorradorInforme', nivel: 2, description: 'Prepara un borrador de Informe OM en pancha_propuestas (sin tocar producción).', inputSchema: { type: 'object', properties: { mh: { type: 'string' }, resumen: { type: 'string' }, norma: { type: 'string' } }, required: ['mh', 'resumen'] } },
  { name: 'proponerCambio', nivel: 2, description: 'Crea una propuesta con diff antes/después en pancha_propuestas para aprobación humana.', inputSchema: { type: 'object', properties: { nodoDestino: { type: 'string' }, clave: { type: 'string' }, antes: {}, despues: {}, motivo: { type: 'string' }, norma: { type: 'string' } }, required: ['nodoDestino', 'clave', 'motivo'] } }
];

export function validarPermisoHerramienta({
  toolName,
  nivelMaximoPermitido = 2,
  autonomiaActiva = true,
  nodoDestino = ''
}) {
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

export function crearCacheLectura(ttlMs = 30000) {
  const store = new Map();
  return {
    get(key) {
      const hit = store.get(key);
      if (!hit || hit.exp < Date.now()) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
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
export async function ejecutarHerramientaMcp(toolName, args = {}, ctx = {}) {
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

  const cachedRead = async (cacheKey, loader) => {
    if (cache) {
      const hit = cache.get(cacheKey);
      if (hit !== undefined) return { data: hit, fromCache: true };
    }
    const val = await loader();
    if (cache) cache.set(cacheKey, val);
    return { data: val, fromCache: false };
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
    const { data: ciclos } = await cachedRead('ciclos_all', () => store.read('moncon_ciclos_records_v3'));
    const list = (Array.isArray(ciclos) ? ciclos : Object.values(ciclos || {}))
      .filter((r) => r && String(r.e || r.equipo || '').trim().toUpperCase() === mh)
      .slice(-12);
    return { ok: true, data: list, citas: [{ modulo: 'moncon_ciclos_records_v3', registro: mh }] };
  }

  if (toolName === 'cruceSemana') {
    const pms = String(args.pms || '').trim().toUpperCase();
    const { data: ciclos } = await cachedRead('ciclos_all', () => store.read('moncon_ciclos_records_v3'));
    const { data: sap } = await cachedRead('sap_all', () => store.read('moncon_control_sap_v1'));
    const cruceFn = ctx.cruzarCiclosSapFn;
    if (typeof cruceFn !== 'function') {
      return { ok: false, error: 'Función cruzarCiclosSap no inyectada en el contexto.' };
    }
    const res = cruceFn(ciclos || [], sap || [], pms, { fechaReferencia: args.fechaReferencia });
    return { ok: true, data: res, citas: [{ modulo: 'Control SAP / Ciclos', registro: res.semana }] };
  }

  if (toolName === 'listarHallazgos') {
    const mh = String(args.mh || '').trim().toUpperCase();
    const { data } = await cachedRead('hallazgos_all', () => store.read('moncon_hallazgos_v4'));
    const list = Object.values(data || {}).filter((h) => {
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
    const activas = Object.values(hall || {}).filter((h) => h && String(h.estado || 'ACTIVO').toUpperCase() === 'ACTIVO');
    return { ok: true, data: activas, citas: [{ modulo: 'alarmas-isa18', registro: `${activas.length} activas`, norma: 'ANSI/ISA-18.2' }] };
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
