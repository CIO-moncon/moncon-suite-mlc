// ============================================================================
// orquestador.js — Orquestador Multi-Agente Open Source (estilo LangGraph, MIT)
// ----------------------------------------------------------------------------
// - Delega en 7 especialistas: ciclos, control_sap, vibraciones, lubricacion,
//   termografia, hallazgos e informes_om.
// - Usa modelo chico para triage/lectura y modelo grande solo para decisión.
// - El chat (ejecutarFlujoAgente) SOLO LEE: no guarda memoria ni crea
//   propuestas solo; devuelve `borradoresSugeridos` para que el usuario confirme.
// - Aplica aprobaciones atómicas (Nivel 3) guardando snapshotAnterior en
//   `pancha_acciones` para soportar Deshacer (undo).
// - Genera el resumen proactivo matinal (Cron Trigger) ordenado por ISA-18.2.
// ============================================================================

import {
  ACCIONES_PROHIBIDAS_AUTO,
  NODOS_PRODUCCION_PROTEGIDOS,
  crearCacheLectura,
  ejecutarHerramientaMcp
} from './herramientas-mcp.ts';
import {
  validarHistorial,
  construirMensajesConversacion,
  mhDesdeHistorial,
  ultimaPreguntaUsuario
} from './historial-chat.ts';
import type { ArgsHerramienta, CruzarCiclosSapFn, CtxHerramienta, LimitesVibracion, ResultadoCruce } from './herramientas-mcp.ts';
import type { BorradorSugerido, Cita, MatrizRol, NodoAccion, NodoPropuesta, RegistroLibre, SalidaFlujoAgente, StoreRtdb, TurnoHistorial } from '../tipos.ts';

export interface Especialista {
  nombre: string;
  modeloTier: 'chico' | 'grande';
  herramientas: string[];
}

export type IdEspecialista =
  | 'ciclos' | 'control_sap' | 'vibraciones' | 'modos_falla' | 'pronostico'
  | 'lubricacion' | 'termografia' | 'hallazgos' | 'informes_om';

/** Evaluación normativa inyectable (aceite o vibración). */
export interface EvaluacionNorma {
  nivel: string;
  detalle: string;
  norma: string;
  zona?: string;
}

/** Funciones de la suite que se inyectan (pruebas y navegador). */
export interface DepsAgente {
  cruzarCiclosSap?: CruzarCiclosSapFn;
  resolverLimitesVibracionEquipo?: (activo: RegistroLibre) => LimitesVibracion;
  semanaPmsActiva?: () => string;
  fechaReferencia?: string;
  evaluarAceiteNorma?: (muestra: unknown) => EvaluacionNorma;
  evaluarVibracionIso?: (valorMmS: unknown, activo: RegistroLibre) => EvaluacionNorma;
  valorVibracionMmS?: number | string;
}

export interface OpcionesFlujoAgente {
  prompt?: string;
  modulo?: string;
  mh?: string;
  semanaPms?: string;
  autonomiaActiva?: boolean;
  nivelMaximo?: number;
  autonomiaConfig?: MatrizRol | null;
  solicitante?: string;
  historial?: TurnoHistorial[] | unknown;
  store: StoreRtdb;
  deps?: DepsAgente;
}

export const ESPECIALISTAS_AGENTE: Record<IdEspecialista, Especialista> = {
  ciclos:       { nombre: 'Agente Ciclos y Ruta',      modeloTier: 'chico',  herramientas: ['semanaPmsActiva', 'historialMediciones', 'cruceSemana'] },
  control_sap:  { nombre: 'Agente Control SAP',        modeloTier: 'chico',  herramientas: ['semanaPmsActiva', 'cruceSemana'] },
  vibraciones:  { nombre: 'Agente Vibraciones ISO',    modeloTier: 'grande', herramientas: ['leerEquipo', 'umbralesEquipo', 'modosFallaEquipo', 'historialMediciones', 'crearBorradorHallazgo'] },
  modos_falla:  { nombre: 'Agente Modos de Falla ISO', modeloTier: 'grande', herramientas: ['leerEquipo', 'modosFallaEquipo', 'listarHallazgos'] },
  pronostico:   { nombre: 'Agente Pronóstico',         modeloTier: 'chico',  herramientas: ['leerEquipo', 'historialMediciones', 'umbralesEquipo'] },
  lubricacion:  { nombre: 'Agente Lubricación Aceite', modeloTier: 'grande', herramientas: ['leerEquipo', 'muestraAceite', 'modosFallaEquipo', 'crearBorradorHallazgo'] },
  termografia:  { nombre: 'Agente Termografía NETA',   modeloTier: 'chico',  herramientas: ['leerEquipo', 'listarHallazgos', 'modosFallaEquipo', 'crearBorradorHallazgo'] },
  hallazgos:    { nombre: 'Agente Hallazgos',          modeloTier: 'chico',  herramientas: ['listarHallazgos', 'alarmasActivas', 'crearBorradorHallazgo'] },
  informes_om:  { nombre: 'Agente Informes OM',        modeloTier: 'grande', herramientas: ['leerEquipo', 'historialMediciones', 'listarHallazgos', 'crearBorradorInforme'] }
};

export function seleccionarEspecialista(modulo = '', prompt = ''): IdEspecialista {
  const txt = `${modulo} ${prompt}`.toLowerCase();
  if (/sap|noti|ctec|reprog|cruce/.test(txt)) return 'control_sap';
  if (/ciclo|28\s*d|ruta|vencid/.test(txt)) return 'ciclos';
  if (/aceite|lubric|4406|d7720|visc|ferro/.test(txt)) return 'lubricacion';
  if (/termo|Δt|delta\s*t|neta|18434/.test(txt)) return 'termografia';
  if (/fmea|modo\s+de\s+falla|14224|rodamiento|engrane/.test(txt)) return 'modos_falla';
  if (/pronost|rul|weibull|mtbf|anomal/.test(txt)) return 'pronostico';
  if (/informe|om\b|borrador\s+informe/.test(txt)) return 'informes_om';
  if (/hallazgo|seguimiento|a1|a2/.test(txt)) return 'hallazgos';
  return 'vibraciones';
}

/**
 * Ejecuta un flujo multi-agente:
 *   Nodo 1 (Triage) -> Nodo 2 (Recolección MCP con caché) -> Nodo 3 (Decisión + Citas) -> Nodo 4 (Memoria)
 */
export async function ejecutarFlujoAgente({
  prompt = '',
  modulo = '',
  mh = '',
  semanaPms = '',
  autonomiaActiva = true,
  nivelMaximo = 2,
  autonomiaConfig = null,
  solicitante = '',
  historial = [],
  store,
  deps = {}
}: OpcionesFlujoAgente): Promise<SalidaFlujoAgente> {
  const cache = crearCacheLectura(30000);
  // Memoria corta de la conversación (validada y recortada; sin escribir en RTDB)
  const turnosPrevios = validarHistorial(historial);
  const mensajes = construirMensajesConversacion(turnosPrevios, prompt);
  let especialistaId = seleccionarEspecialista(modulo, prompt);
  // Pregunta de seguimiento sin tema propio («¿y eso?»): se toma el tema del turno anterior
  if (turnosPrevios.length && especialistaId === 'vibraciones') {
    const previo = ultimaPreguntaUsuario(turnosPrevios);
    if (previo) especialistaId = seleccionarEspecialista(modulo, `${previo} ${prompt}`);
  }
  const esp = ESPECIALISTAS_AGENTE[especialistaId];
  const citas: Cita[] = [];
  const observaciones: string[] = [];
  const propuestasCreadas: unknown[] = [];
  const borradoresSugeridos: BorradorSugerido[] = [];
  let llamadasLlm = 0;

  const ctx: CtxHerramienta & { modeloUsado: string } = {
    store,
    cache,
    autonomiaActiva,
    nivelMaximo,
    solicitante,
    mensajes,
    modeloUsado: esp.modeloTier === 'grande' ? 'openai/gpt-oss-120b' : 'openai/gpt-oss-20b',
    cruzarCiclosSapFn: deps.cruzarCiclosSap,
    resolverLimitesFn: deps.resolverLimitesVibracionEquipo,
    semanaPmsActivaFn: deps.semanaPmsActiva
  };

  const runTool = (toolName: string, args: ArgsHerramienta) => {
    const matVal = autonomiaConfig && Number.isFinite(Number(autonomiaConfig[toolName]))
      ? Number(autonomiaConfig[toolName])
      : nivelMaximo;
    const effectiveLevel = nivelMaximo <= 0 ? 0 : matVal;
    return ejecutarHerramientaMcp(toolName, args, { ...ctx, nivelMaximo: effectiveLevel });
  };

  let mhClean = String(mh || '').trim().toUpperCase();
  let mhHeredado = '';
  if (!mhClean && turnosPrevios.length) {
    mhHeredado = mhDesdeHistorial(turnosPrevios);
    mhClean = mhHeredado;
  }

  // Nodo 2: Recolección estructurada vía herramientas MCP (Nivel 0)
  if (mhClean) {
    const eqRes = await runTool('leerEquipo', { mh: mhClean });
    if (eqRes.citas) citas.push(...eqRes.citas);
    if (!eqRes.data) {
      observaciones.push(`No hay ficha registrada para ${mhClean} en activos_criticos (sin datos suficientes, no se inventan valores).`);
    } else {
      const limRes = await runTool('umbralesEquipo', { mh: mhClean });
      if (limRes.citas) citas.push(...limRes.citas);
      const fmeaRes = await runTool('modosFallaEquipo', { mh: mhClean });
      if (fmeaRes.citas) citas.push(...fmeaRes.citas);
      observaciones.push(`Equipo ${mhClean} (${eqRes.data.area || 'sin área'}) evaluado bajo ${limRes.data.norma} y tabla FMEA (${(fmeaRes.data && fmeaRes.data.categoria) || 'general'}).`);
    }
  }

  if (especialistaId === 'control_sap' || especialistaId === 'ciclos') {
    const semTarget = semanaPms || (typeof deps.semanaPmsActiva === 'function' ? deps.semanaPmsActiva() : '');
    const cruceRes = await runTool('cruceSemana', { pms: semTarget, fechaReferencia: deps.fechaReferencia });
    if (cruceRes.ok && cruceRes.data) {
      if (cruceRes.citas) citas.push(...cruceRes.citas);
      const c = (cruceRes.data as ResultadoCruce).conteos;
      observaciones.push(
        `Semana ${cruceRes.data.semana}: ${c.OK} OK, ${c.FALTA_NOTI} sin NOTI, ${c.FALTA_CTEC_ANEXO} sin CTEC/adjunto, ${c.REVISAR_RESPALDO} por revisar respaldo, ${c.fuera28d} fuera de ciclo 28 d.`
      );
    }
  }

  if (especialistaId === 'lubricacion' && mhClean) {
    const oilRes = await runTool('muestraAceite', { mh: mhClean });
    if (oilRes.citas) citas.push(...oilRes.citas);
    if (oilRes.data && typeof deps.evaluarAceiteNorma === 'function') {
      const ev = deps.evaluarAceiteNorma(oilRes.data);
      observaciones.push(`Aceite ${mhClean}: ${ev.nivel} (${ev.detalle}) según ${ev.norma}.`);
      if (ev.nivel === 'CRITICO') {
        // Solo sugerencia: el chat nunca escribe solo; el usuario confirma en la app.
        borradoresSugeridos.push({ tipo: 'hallazgo', mh: mhClean, criticidad: 'CRITICO', descripcion: `Muestra de aceite crítica en ${mhClean}: ${ev.detalle}`, norma: ev.norma });
      }
    } else if (!oilRes.data) {
      observaciones.push(`Sin muestras de aceite disponibles para ${mhClean}.`);
    }
  }

  // Si se inyectó evaluador de vibración con lectura explícita
  if (especialistaId === 'vibraciones' && mhClean && Number.isFinite(Number(deps.valorVibracionMmS)) && typeof deps.evaluarVibracionIso === 'function') {
    const eqRes = await runTool('leerEquipo', { mh: mhClean });
    const ev = deps.evaluarVibracionIso(deps.valorVibracionMmS, eqRes.data || {});
    observaciones.push(`Vibración ${mhClean}: ${ev.nivel} (${ev.detalle}) según ${ev.norma}.`);
    citas.push({ modulo: 'umbrales-norma', registro: mhClean, norma: ev.norma });
    if (ev.nivel === 'ALERTA' || ev.nivel === 'CRITICO') {
      borradoresSugeridos.push({ tipo: 'hallazgo', mh: mhClean, criticidad: ev.nivel, descripcion: `Tendencia de vibración cruza límite ${ev.zona} en ${mhClean}: ${ev.detalle}`, norma: ev.norma });
    }
  }

  // Nodo 4 (memoria por equipo en RTDB) retirado el 2026-12-26: el chat no
  // escribe en la base por su cuenta. La memoria corta va en el historial.

  const salida: SalidaFlujoAgente = {
    ok: true,
    especialista: especialistaId,
    nombreEspecialista: esp.nombre,
    modeloTier: esp.modeloTier,
    modeloUsado: ctx.modeloUsado,
    llamadasLlm,
    cacheStats: cache.stats(),
    observaciones,
    propuestasCreadas,
    borradoresSugeridos,
    citas
  };
  // Sin historial la respuesta queda exactamente igual que antes
  if (turnosPrevios.length) {
    salida.contextoConversacion = { turnosPrevios: turnosPrevios.length, mhHeredado };
  }
  return salida;
}

/**
 * Nivel 3: Aplica una propuesta previamente aprobada por un usuario autorizado
 * en una sola escritura atómica, guardando snapshotAnterior en `pancha_acciones`
 * para permitir Deshacer (undo).
 */
export async function aprobarYAplicarPropuesta({
  propuestaId,
  aprobadoPor,
  rolAprobador,
  autonomiaActiva = true,
  store
}: { propuestaId: string; aprobadoPor: string; rolAprobador: string; autonomiaActiva?: boolean; store: StoreRtdb }): Promise<{ ok: false; error: string } | { ok: true; accion: NodoAccion }> {
  if (!autonomiaActiva) {
    return { ok: false, error: 'Interruptor general de autonomía apagado.' };
  }
  const rol = String(rolAprobador || '').toLowerCase();
  if (rol !== 'administrador' && rol !== 'analista') {
    return { ok: false, error: 'Rol insuficiente para aprobar propuestas.' };
  }

  const prop: NodoPropuesta | null = await store.read(`pancha_propuestas/${propuestaId}`);
  if (!prop) return { ok: false, error: `Propuesta ${propuestaId} no encontrada.` };
  if (prop.estado !== 'PENDIENTE') return { ok: false, error: `La propuesta ya está en estado ${prop.estado}.` };

  const rootNode = String(prop.nodoDestino || '').split('/')[0];
  if (rootNode === 'moncon_control_sap_v1' || rootNode === 'usuarios' || rootNode === 'roles' || rootNode === 'moncon_alarmas_estado_v1') {
    return { ok: false, error: `Nodo "${rootNode}" bloqueado por política de seguridad.` };
  }
  if (ACCIONES_PROHIBIDAS_AUTO.has(prop.tipo)) {
    return { ok: false, error: `Acción "${prop.tipo}" prohibida.` };
  }

  const targetKey = prop.claveDestino || `${prop.mh || 'REG'}_${Date.now()}`;
  const fullTargetPath = `${rootNode}/${targetKey}`;
  const snapshotAnterior = await store.read(fullTargetPath);
  const accionId = `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const accionRecord: NodoAccion = {
    id: accionId,
    propuestaId,
    rutaDestino: fullTargetPath,
    solicitadoPor: prop.solicitadoPor || 'pancha-agente',
    aprobadoPor,
    timestamp: Date.now(),
    modelo: prop.modelo || 'open-source-cascade',
    razonamiento: prop.motivo || '',
    norma: prop.norma || '',
    snapshotAnterior: snapshotAnterior ?? null,
    estado: 'APLICADA'
  };

  // Escritura atómica multi-ruta
  await store.atomicUpdate!({
    [fullTargetPath]: prop.despues,
    [`pancha_propuestas/${propuestaId}/estado`]: 'APLICADA',
    [`pancha_propuestas/${propuestaId}/aprobadoPor`]: aprobadoPor,
    [`pancha_propuestas/${propuestaId}/accionId`]: accionId,
    [`pancha_acciones/${accionId}`]: accionRecord
  });

  return { ok: true, accion: accionRecord };
}

/**
 * Revierte atómicamente una acción aprobada usando su `snapshotAnterior`.
 */
export async function deshacerAccionPancha({ accionId, ejecutadoPor, rolEjecutor, store }: { accionId: string; ejecutadoPor: string; rolEjecutor: string; store: StoreRtdb }): Promise<{ ok: false; error: string } | { ok: true; accionId: string; restaurado: unknown }> {
  const rol = String(rolEjecutor || '').toLowerCase();
  if (rol !== 'administrador' && rol !== 'analista') {
    return { ok: false, error: 'Rol insuficiente para deshacer acciones.' };
  }
  const acc: NodoAccion | null = await store.read(`pancha_acciones/${accionId}`);
  if (!acc) return { ok: false, error: `Acción ${accionId} no encontrada.` };
  if (acc.estado === 'DESHECHA') return { ok: false, error: 'La acción ya fue deshecha.' };

  await store.atomicUpdate!({
    [acc.rutaDestino]: acc.snapshotAnterior ?? null,
    [`pancha_acciones/${accionId}/estado`]: 'DESHECHA',
    [`pancha_acciones/${accionId}/deshechaPor`]: ejecutadoPor,
    [`pancha_acciones/${accionId}/deshechaEn`]: Date.now()
  });

  return { ok: true, accionId, restaurado: acc.snapshotAnterior ?? null };
}

/**
 * Cron matinal (proactividad): genera resumen diario ordenado por prioridad ISA-18.2
 * en `pancha_resumen_diario/{fechaISO}`.
 */
export async function generarResumenMatinal({ fechaISO, semanaPms, store, deps = {} }: { fechaISO: string; semanaPms: string; store: StoreRtdb; deps?: DepsAgente }) {
  const ciclos = (await store.read('ciclos_registros_v2')) || (await store.read('moncon_ciclos_records_v3')) || [];
  const sap = (await store.read('sap_ordenes_v2')) || (await store.read('moncon_control_sap_v1')) || [];
  const hallazgos = (await store.read('moncon_hallazgos_v4')) || {};
  const propuestas = (await store.read('pancha_propuestas')) || {};

  const cruce: Pick<ResultadoCruce, 'conteos'> & { items?: unknown[] } = typeof deps.cruzarCiclosSap === 'function'
    ? deps.cruzarCiclosSap(ciclos, sap, semanaPms, { fechaReferencia: fechaISO })
    : { conteos: { OK: 0, FALTA_NOTI: 0, FALTA_CTEC_ANEXO: 0, fuera28d: 0 }, items: [] };

  const hallActivos = Object.values<RegistroLibre>(hallazgos).filter((h) => h && String(h.estado || 'ACTIVO').toUpperCase() === 'ACTIVO');
  const propPendientes = Object.values<RegistroLibre>(propuestas).filter((p) => p && p.estado === 'PENDIENTE');

  const resumen = {
    fecha: fechaISO,
    semanaPms,
    generadoEn: Date.now(),
    prioridades: {
      fueraCiclo28d: cruce.conteos.fuera28d || 0,
      sapFaltaNoti: cruce.conteos.FALTA_NOTI || 0,
      sapFaltaCtecAnexo: cruce.conteos.FALTA_CTEC_ANEXO || 0,
      hallazgosActivos: hallActivos.length,
      propuestasPendientes: propPendientes.length
    },
    citas: [
      { modulo: 'Ciclos / Control SAP', registro: semanaPms },
      { modulo: 'Hallazgos', registro: `${hallActivos.length} activos`, norma: 'ANSI/ISA-18.2' }
    ]
  };

  await store.write(`pancha_resumen_diario/${fechaISO}`, resumen);
  return resumen;
}
