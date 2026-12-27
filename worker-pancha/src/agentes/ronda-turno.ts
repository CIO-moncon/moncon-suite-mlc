// ============================================================================
// ronda-turno.js — Ronda programada de Panchita (la cron del Worker)
// ----------------------------------------------------------------------------
// Antes la cron solo recalculaba kpis_portal_v1 y el ciclo autónomo (FASE 7)
// corría únicamente si alguien llamaba a /api/pancha/ciclo-autonomo. Ahora,
// cada 2 h dentro del turno (07:00 a 23:00 Chile):
//   1. Observa: activos críticos, predictivos, fuera de ciclo y Dynamox.
//   2. Decide con reglas deterministas (autonomo.js), sin repetir propuestas
//      que ya esperan tu decisión.
//   3. Deja el brief del turno en pancha_resumen_diario/{fecha} con lo que
//      cambió desde la ronda anterior.
//   4. Avisa por ntfy solo al inicio de turno (07:00 y 19:00) o si aparece un
//      crítico nuevo; nunca cada 2 h por lo mismo.
//   5. Guarda la ronda en su memoria (Durable Object) para el chat.
// Respeta el Kill Switch (configuracion_ia/pancha/autonomia). Escribe solo en
// sus nodos de siempre: pancha_propuestas, ciclos_dinamicos_v1 y
// pancha_resumen_diario.
// ============================================================================

import { ejecutarCicloAutonomo } from './autonomo.ts';
import { leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox, hoySantiagoIso } from './kpis-compartidos.ts';
import type { Decision } from './autonomo.ts';
import type {
  AvisoNtfy,
  EntradaMemoria,
  EstadoRonda,
  NodoActivoCritico,
  NodoPropuesta,
  NodoResumenDiario,
  StoreRtdb
} from '../tipos.ts';

export interface OpcionesRonda {
  store?: StoreRtdb;
  ahora?: Date;
  notificar?: ((aviso: AvisoNtfy) => Promise<unknown>) | null;
  memorizar?: ((entrada: EntradaMemoria) => Promise<unknown>) | null;
  forzar?: boolean;
}

/** Resultado de la ronda (respuesta de /api/pancha/ronda y log de la cron). */
export type ResultadoRonda =
  | { ok: false; motivo: string; omitida?: undefined; decisiones?: undefined; avisado?: undefined }
  | { ok: true; omitida: true; motivo: string; decisiones?: undefined; avisado?: undefined }
  | { ok: true; omitida?: undefined; motivo?: undefined; fecha: string; decisiones: Decision[]; resumen: NodoResumenDiario; avisado: boolean; aviso: unknown };

export const TURNO = { desdeHora: 7, hastaHora: 23, iniciosTurno: [7, 19] };

/** Hora (0-23) en America/Santiago. */
export function horaSantiago(ahora: Date | number | string = new Date()): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santiago', hour: '2-digit', hour12: false })
    .format(ahora instanceof Date ? ahora : new Date(ahora));
  return Number(h) % 24;
}

export function enTurno(ahora: Date | number | string = new Date()): boolean {
  const h = horaSantiago(ahora);
  return h >= TURNO.desdeHora && h < TURNO.hastaHora;
}

export function esInicioDeTurno(ahora: Date | number | string = new Date()): boolean {
  const h = horaSantiago(ahora);
  // La cron corre cada 2 h en punto UTC; el inicio de turno cae en la ronda
  // de esa hora o en la siguiente (con horario de verano o de invierno).
  return TURNO.iniciosTurno.some((i) => h === i || h === i + 1);
}

/** Propuestas que ya esperan decisión, como "tipo:MH". */
export function clavesPendientes(propuestas: Record<string, Partial<NodoPropuesta> | null> = {}): Set<string> {
  const out = new Set<string>();
  Object.values(propuestas || {}).forEach((p) => {
    if (!p || String(p.estado || '').toUpperCase() !== 'PENDIENTE') return;
    out.add(`${p.tipo || ''}:${String(p.mh || '').toUpperCase()}`);
  });
  return out;
}

function criticosDe(activos: Record<string, NodoActivoCritico | null> = {}): string[] {
  return Object.entries(activos || {})
    .filter(([k, v]) => /^MH\d{3,6}[A-Z]?$/i.test(k) && v && String(v.criticidad || v.estado || '').toUpperCase() === 'CRITICO')
    .map(([k]) => k.toUpperCase())
    .sort();
}

/**
 * Compara con la ronda anterior del día y arma las líneas de "qué cambió".
 */
export function cambiosDesdeAnterior(anterior: Partial<NodoResumenDiario> | null = null, actual: Partial<EstadoRonda> = {}): { lineas: string[]; criticosNuevos: string[] } {
  if (!anterior || !anterior.estado) return { lineas: ['Primera ronda del día.'], criticosNuevos: actual.criticos || [] };
  const antes = new Set(anterior.estado!.criticos || []);
  const ahora = new Set(actual.criticos || []);
  const nuevos = [...ahora].filter((m) => !antes.has(m));
  const salieron = [...antes].filter((m) => !ahora.has(m));
  const lineas: string[] = [];
  if (nuevos.length) lineas.push(`Nuevos críticos: ${nuevos.join(', ')}`);
  if (salieron.length) lineas.push(`Dejaron de estar críticos: ${salieron.join(', ')}`);
  const dFuera = Number(actual.fueraCiclo || 0) - Number(anterior.estado!.fueraCiclo || 0);
  if (dFuera) lineas.push(`Fuera de ciclo: ${dFuera > 0 ? '+' : ''}${dFuera} (ahora ${actual.fueraCiclo})`);
  const dDyn = Number(actual.dynamoxCriticos || 0) - Number(anterior.estado!.dynamoxCriticos || 0);
  if (dDyn) lineas.push(`Sensores Dynamox sin descarga >30 d: ${dDyn > 0 ? '+' : ''}${dDyn} (ahora ${actual.dynamoxCriticos})`);
  if (!lineas.length) lineas.push('Sin cambios desde la ronda anterior.');
  return { lineas, criticosNuevos: nuevos };
}

/**
 * Ronda completa. `store` es el de servicio (read, write, queryByChild,
 * queryRange); `notificar` envía ntfy; `memorizar` guarda en el DO.
 */
export async function ejecutarRondaProgramada({ store, ahora = new Date(), notificar = null, memorizar = null, forzar = false }: OpcionesRonda = {}): Promise<ResultadoRonda> {
  if (!store || typeof store.read !== 'function') return { ok: false, motivo: 'SIN_BASE' };
  if (!forzar && !enTurno(ahora)) return { ok: true, omitida: true, motivo: 'Fuera de turno' };

  const fecha = hoySantiagoIso(ahora);
  const [cfgAuto, cfgMatrix, activos, predictivos, hallazgos, pendientesRaw, anterior, fuentes] = await Promise.all([
    store.read('configuracion_ia/pancha/autonomia'),
    store.read('configuracion_ia/pancha/autonomiaConfig'),
    store.read('activos_criticos'),
    store.read('resultados_predictivos_v1'),
    store.read('moncon_hallazgos_v4'),
    typeof store.queryByChild === 'function' ? store.queryByChild('pancha_propuestas', 'estado', 'PENDIENTE') : null,
    store.read(`pancha_resumen_diario/${fecha}`),
    leerFuentesCiclos(store, { ahoraMs: ahora.getTime() }).catch(() => null)
  ]);

  // Sin activos la base no se pudo leer: decirlo en vez de reportar "0 de 0".
  if (!activos || typeof activos !== 'object' || !Object.keys(activos).length) {
    return { ok: false, motivo: 'NO_PUDE_LEER_LA_BASE' };
  }
  const autonomiaActiva = cfgAuto && typeof cfgAuto.autonomiaActiva === 'boolean' ? cfgAuto.autonomiaActiva : true;
  const autonomiaConfig = (cfgMatrix && (cfgMatrix.administrador || cfgMatrix.analista)) || null;
  const accionesHoy = Number((anterior && anterior.accionesHoy) || 0);
  const ciclo = fuentes ? calcularFueraDeCiclo(fuentes) : null;
  const dyn = fuentes ? calcularDynamox(fuentes.dynamoxRaw, { ahora }) : null;
  const estado: EstadoRonda = {
    criticos: criticosDe(activos),
    fueraCiclo: ciclo ? ciclo.totalFueraDeCiclo : null,
    dynamoxCriticos: dyn ? dyn.criticos30d : null
  };
  const cambios = cambiosDesdeAnterior(anterior, estado);

  const salida = await ejecutarCicloAutonomo({
    autonomiaActiva,
    autonomiaConfig,
    accionesHoy,
    fechaHoyISO: fecha,
    activos,
    predictivos: predictivos || {},
    hallazgos: hallazgos || {},
    yaPendientes: clavesPendientes(pendientesRaw || {}),
    store: {
      ...store,
      // El brief lo escribe esta ronda (con cambios y estado); el ciclo no.
      write: (p: string, v: unknown) => (String(p).startsWith('pancha_resumen_diario/') ? Promise.resolve() : store.write(p, v))
    },
    notificarNtfy: null
  });
  if (!salida.ok) return { ok: false, motivo: salida.motivo || 'CICLO_APAGADO' };

  const lineasExtra = [];
  if (ciclo) lineasExtra.push(`Ciclos: ${ciclo.enCiclo} en ciclo, ${ciclo.totalFueraDeCiclo} fuera, ${ciclo.sinMedicion} sin medición`);
  if (dyn) lineasExtra.push(`Dynamox: ${dyn.sensores} sensores, ${dyn.criticos30d} sin descarga >30 d`);
  const brief = [salida.resumen.brief, ...lineasExtra, ...cambios.lineas].slice(0, 10).join('\n');

  const resumen: NodoResumenDiario = {
    ...salida.resumen,
    brief,
    cambios: cambios.lineas,
    estado,
    accionesHoy: accionesHoy + salida.decisiones.length,
    rondas: Number((anterior && anterior.rondas) || 0) + 1,
    ultimaRonda: ahora.toISOString()
  };
  await store.write(`pancha_resumen_diario/${fecha}`, resumen);

  const avisar = typeof notificar === 'function' && (esInicioDeTurno(ahora) || cambios.criticosNuevos.length > 0);
  let aviso = null;
  if (avisar) {
    aviso = await notificar!({
      titulo: cambios.criticosNuevos.length ? `Panchita · crítico nuevo: ${cambios.criticosNuevos.join(', ')}` : 'Panchita · brief de turno',
      mensaje: brief,
      prioridad: cambios.criticosNuevos.length ? 'high' : 'default',
      tags: cambios.criticosNuevos.length ? 'warning' : 'clipboard'
    }).catch(() => null);
  }
  if (typeof memorizar === 'function') {
    await memorizar({ especialista: 'ronda', resumen: brief }).catch(() => null);
  }
  return { ok: true, fecha, decisiones: salida.decisiones, resumen, avisado: Boolean(avisar), aviso };
}
