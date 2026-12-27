// ============================================================================
// autonomo.js — Ciclo autónomo de Panchita (FASE 7)
// ----------------------------------------------------------------------------
// - Pasos: observar -> evaluar -> decidir -> actuar -> reportar.
// - Reglas deterministas primero; el LLM nunca inventa cifras.
// - Lista blanca Nivel 4 con tope diario, Deshacer y Kill Switch.
// - Autonomía que se gana: >=20 casos en 30d y >=90% aprobación (+ promptfoo)
//   propone subir a Nivel 4; 3 rechazos/deshacer seguidos baja de nivel sola.
// ============================================================================

import { ACCIONES_PROHIBIDAS_AUTO } from './herramientas-mcp.ts';
import { auditarCalidadDato } from './normas-calculo.ts';
import type { ResultadoCruce } from './herramientas-mcp.ts';
import type {
  AvisoNtfy,
  Evidencia,
  FilaRutaRiesgo,
  MatrizRol,
  NodoActivoCritico,
  NodoCicloDinamico,
  NodoHallazgo,
  NodoMetricaAutonomia,
  NodoPredictivo,
  NodoPropuesta,
  NodoResumenDiario,
  StoreRtdb
} from '../tipos.ts';

export interface EvaluacionNivel {
  nivelSiguiente: number;
  accion: 'BAJAR_AUTOMATICO' | 'PROPONER_SUBIDA_ADMIN' | 'MANTENER';
  motivo?: string;
  proponerSubidaANivel4?: boolean;
  tasaAprobacion?: number;
}

/** Métrica tal como se guarda en pancha_metricas_autonomia_v1/{tipo}. */
export interface MetricaRegistrada {
  casos30d: number;
  aprobados30d: number;
  rechazosSeguidos: number;
  nivelActual: number;
  propuestaSubidaNivel?: boolean;
  tasaAprobacion?: number;
  precisionTerreno?: NodoMetricaAutonomia['precisionTerreno'];
}

export interface Decision {
  tipo: 'ciclo_dinamico_sugerido' | 'pedir_remedicion' | 'borrador_hallazgo';
  mh: string;
  detalle: NodoCicloDinamico | NodoPropuesta;
}

export interface OpcionesCicloAutonomo {
  autonomiaActiva?: boolean;
  autonomiaConfig?: MatrizRol | null;
  topeDiarioAcciones?: number;
  accionesHoy?: number;
  fechaHoyISO?: string;
  activos?: Record<string, NodoActivoCritico | null>;
  predictivos?: Record<string, NodoPredictivo | undefined>;
  hallazgos?: Record<string, NodoHallazgo | null>;
  cruceSemana?: ResultadoCruce | null;
  store?: StoreRtdb;
  notificarNtfy?: ((aviso: AvisoNtfy) => Promise<unknown>) | null;
  /** Claves "tipo:MH" de propuestas que ya esperan decisión. */
  yaPendientes?: Set<string> | null;
}

export type SalidaCicloAutonomo =
  | { ok: false; motivo: string; decisiones: Decision[] }
  | { ok: true; motivo?: undefined; decisiones: Decision[]; resumen: NodoResumenDiario; rutaSugerida: FilaRutaRiesgo[] };

export const ACCIONES_NIVEL_4_PERMITIDAS = new Set([
  'armar_ruta_riesgo',
  'ciclo_dinamico_sugerido',
  'borrador_hallazgo',
  'borrador_noti_om',
  'agrupar_alarmas',
  'aviso_ntfy_critico',
  'pedir_remedicion'
]);

export function evaluarAscensoODescenso(metrica: NodoMetricaAutonomia = {}, promptfooScorePct = 100): EvaluacionNivel {
  const casos30d = Number(metrica.casos30d || 0);
  const aprobados30d = Number(metrica.aprobados30d || 0);
  const rechazosSeguidos = Number(metrica.rechazosSeguidos || 0);
  const nivelActual = Number(metrica.nivelActual ?? 2);

  if (rechazosSeguidos >= 3 && nivelActual > 2) {
    return {
      nivelSiguiente: nivelActual - 1,
      accion: 'BAJAR_AUTOMATICO',
      motivo: '3 rechazos o deshacer consecutivos'
    };
  }

  const tasaAprobacion = casos30d > 0 ? (aprobados30d / casos30d) * 100 : 0;
  if (
    nivelActual < 4 &&
    casos30d >= 20 &&
    tasaAprobacion >= 90 &&
    Number(promptfooScorePct) >= 90
  ) {
    return {
      nivelSiguiente: nivelActual,
      proponerSubidaANivel4: true,
      tasaAprobacion: Number(tasaAprobacion.toFixed(1)),
      accion: 'PROPONER_SUBIDA_ADMIN',
      motivo: `${casos30d} casos en 30d con ${tasaAprobacion.toFixed(1)}% de aprobación`
    };
  }

  return {
    nivelSiguiente: nivelActual,
    proponerSubidaANivel4: false,
    tasaAprobacion: Number(tasaAprobacion.toFixed(1)),
    accion: 'MANTENER'
  };
}

export function registrarResultadoDecision(metrica: NodoMetricaAutonomia = {}, aprobado: boolean, promptfooScorePct = 100): { metrica: MetricaRegistrada; evaluacion: EvaluacionNivel } {
  const next: MetricaRegistrada = {
    casos30d: Number(metrica.casos30d || 0) + 1,
    aprobados30d: Number(metrica.aprobados30d || 0) + (aprobado ? 1 : 0),
    rechazosSeguidos: aprobado ? 0 : Number(metrica.rechazosSeguidos || 0) + 1,
    nivelActual: Number(metrica.nivelActual ?? 2)
  };
  const evalRes = evaluarAscensoODescenso(next, promptfooScorePct);
  next.nivelActual = evalRes.nivelSiguiente;
  next.propuestaSubidaNivel = Boolean(evalRes.proponerSubidaANivel4);
  next.tasaAprobacion = evalRes.tasaAprobacion ?? 0;
  return { metrica: next, evaluacion: evalRes };
}

export async function ejecutarCicloAutonomo({
  autonomiaActiva = true,
  autonomiaConfig = null,
  topeDiarioAcciones = 25,
  accionesHoy = 0,
  fechaHoyISO = '',
  activos = {},
  predictivos = {},
  hallazgos = {},
  cruceSemana = null,
  store,
  notificarNtfy = null,
  yaPendientes = null
}: OpcionesCicloAutonomo = {}): Promise<SalidaCicloAutonomo> {
  if (!autonomiaActiva) {
    return { ok: false, motivo: 'Kill Switch de autonomía apagado', decisiones: [] };
  }

  const nivelBorradorHallazgo = autonomiaConfig && Number.isFinite(Number(autonomiaConfig.crearBorradorHallazgo))
    ? Number(autonomiaConfig.crearBorradorHallazgo)
    : 2;
  const hallazgosActivosPorMh = new Set(
    Object.values(hallazgos || {})
      .filter((h) => h && String(h.estado || 'ACTIVO').toUpperCase() === 'ACTIVO' && h.equipo)
      .map((h) => String(h!.equipo).trim().toUpperCase())
  );

  let disponibles = Math.max(0, Number(topeDiarioAcciones) - Number(accionesHoy));
  const decisiones: Decision[] = [];
  const rutaRiesgo: FilaRutaRiesgo[] = [];

  // 1. Observar + Evaluar deterministamente
  for (const [mhRaw, activo] of Object.entries(activos || {})) {
    const mh = String(mhRaw || '').trim().toUpperCase();
    if (!/^MH\d{3,6}[A-Z]?$/.test(mh) || !activo) continue;

    const pred: NodoPredictivo = (predictivos && predictivos[mh]) || {};
    const crit = String(activo.criticidad || activo.estado || 'NORMAL').toUpperCase();
    const rulDias = pred.rulDias ?? (pred.pronostico && pred.pronostico.diasCD && pred.pronostico.diasCD.probable);
    const anomalia = Boolean(pred.anomalia && pred.anomalia.anomalia);

    const calidad = auditarCalidadDato({
      estadoOperacional: activo.estadoOperacional || activo.condicion || activo.estado,
      equipoDetenido: crit === 'DETENIDO' || activo.detenido === true,
      rpm: activo.rpm,
      fallaSensor: Boolean(pred.fallaSensor || activo.fallaSensor),
      sinGateway: Boolean(pred.sinGateway || activo.sinGateway),
      bateriaPct: pred.bateriaPct ?? activo.bateriaPct,
      diasSinDescarga: pred.diasSinDescarga ?? activo.diasSinDescarga
    });

    if (calidad.suprimirAlarmaMecanica) {
      rutaRiesgo.push({
        mh,
        area: activo.area || 'SIN ÁREA',
        riesgoScore: 0,
        crit,
        rulDias: null,
        calidadDato: calidad.estado
      });
      continue;
    }

    let riesgoScore = crit === 'CRITICO' ? 100 : (crit === 'ALERTA' ? 70 : (crit === 'PRECAUCION' ? 40 : 10));
    if (rulDias != null && rulDias <= 14) riesgoScore += 25;
    if (anomalia) riesgoScore += 15;
    if (pred.correlacion && pred.correlacion.esConvergente) riesgoScore += 20;
    rutaRiesgo.push({ mh, area: activo.area || 'SIN ÁREA', riesgoScore, crit, rulDias, calidadDato: calidad.estado });

    // Regla: Ciclo dinámico (14 o 7 días) si tendencia acelera, en nodo separado ciclos_dinamicos_v1
    if (disponibles > 0 && rulDias != null && rulDias <= 14) {
      const cicloSugerido = rulDias <= 7 ? 7 : 14;
      const payload: NodoCicloDinamico = {
        mh,
        cicloSugeridoDias: cicloSugerido,
        rulDias,
        motivo: `Tendencia predictiva alcanza límite C/D en ${rulDias} días`,
        confianza: (pred.pronostico && pred.pronostico.confianza) || 'baja',
        fecha: fechaHoyISO
      };
      if (store && typeof store.write === 'function') {
        await store.write(`ciclos_dinamicos_v1/${mh}`, payload);
      }
      decisiones.push({ tipo: 'ciclo_dinamico_sugerido', mh, detalle: payload });
      disponibles -= 1;
    }

    // Regla: Anomalía estadística -> pedir remedición (propuesta Nivel 2)
    // Si ya hay una remedición pendiente para el equipo, no se vuelve a proponer.
    const yaPedida = yaPendientes instanceof Set && yaPendientes.has(`pedir_remedicion:${mh}`);
    if (disponibles > 0 && anomalia && !yaPedida) {
      const propId = `prop_rem_${mh}_${Date.now()}`;
      const evidencia: Evidencia[] = [];
      if (pred.anomalia && pred.anomalia.score !== undefined) {
        evidencia.push({ dato: 'Score anomalía', valor: String(pred.anomalia.score), fuente: 'resultados_predictivos_v1' });
      }
      if (rulDias != null) {
        evidencia.push({ dato: 'RUL estimado', valor: `${rulDias} d`, fuente: 'pronostico_rul' });
      }
      const confianzaPct = Number.isFinite(Number(pred.confianzaPct))
        ? Number(pred.confianzaPct)
        : (pred.correlacion && Number.isFinite(Number(pred.correlacion.confianzaPct))
          ? Number(pred.correlacion.confianzaPct)
          : (calidad.datoObsoleto ? 45 : 70));
      const prop: NodoPropuesta = {
        id: propId,
        tipo: 'pedir_remedicion',
        mh,
        motivo: `Anomalía estadística detectada en ${mh} (score ${pred.anomalia!.score || '3σ'}). Confirmar con remedición.`,
        norma: 'ASTM D7720 / ISO 13374',
        nivelAutonomia: 'N2',
        confianzaPct,
        correlacion: pred.correlacion || null,
        evidencia,
        estado: 'PENDIENTE',
        creadoEn: Date.now()
      };
      if (store && typeof store.write === 'function') {
        await store.write(`pancha_propuestas/${propId}`, prop);
      }
      decisiones.push({ tipo: 'pedir_remedicion', mh, detalle: prop });
      disponibles -= 1;
    }

    // Regla: Crítico con convergencia multitécnica -> preparar borrador de hallazgo (Nivel 2/3)
    const yaHallazgoPend = yaPendientes instanceof Set && yaPendientes.has(`borrador_hallazgo:${mh}`);
    const esConvergente = Boolean(pred.correlacion && pred.correlacion.esConvergente);
    if (
      disponibles > 0 &&
      nivelBorradorHallazgo >= 2 &&
      crit === 'CRITICO' &&
      esConvergente &&
      !yaHallazgoPend &&
      !hallazgosActivosPorMh.has(mh)
    ) {
      const propId = `prop_hal_${mh}_${Date.now()}`;
      const confianzaPct = Number.isFinite(Number(pred.confianzaPct))
        ? Number(pred.confianzaPct)
        : (Number.isFinite(Number(pred.correlacion!.confianzaPct)) ? Number(pred.correlacion!.confianzaPct) : 80);
      const descripcion = `Convergencia multitécnica en equipo crítico ${mh}${rulDias != null ? ` (RUL ~${rulDias} d)` : ''}. Revisar en terreno y emitir seguimiento.`;
      const prop: NodoPropuesta = {
        id: propId,
        tipo: 'borrador_hallazgo',
        mh,
        nodoDestino: 'moncon_hallazgos_v4',
        claveDestino: propId,
        despues: {
          id: propId,
          equipo: mh,
          area: activo.area || 'SIN ÁREA',
          origen: 'PLATAFORMA',
          severidad: 'CRITICA',
          estado: 'ACTIVO',
          descripcion,
          fecha: fechaHoyISO,
          creadoPor: 'pancha-autonomo'
        },
        motivo: descripcion,
        norma: 'ISO 20816-3 / ISO 13374',
        nivelAutonomia: 'N2',
        confianzaPct,
        correlacion: pred.correlacion,
        evidencia: [
          { dato: 'Criticidad activo', valor: crit, fuente: 'activos_criticos' },
          { dato: 'Correlación', valor: pred.correlacion!.nivel || 'CONVERGENTE', fuente: 'resultados_predictivos_v1' }
        ],
        estado: 'PENDIENTE',
        creadoEn: Date.now()
      };
      if (store && typeof store.write === 'function') {
        await store.write(`pancha_propuestas/${propId}`, prop);
      }
      decisiones.push({ tipo: 'borrador_hallazgo', mh, detalle: prop });
      disponibles -= 1;
    }
  }

  rutaRiesgo.sort((a, b) => b.riesgoScore - a.riesgoScore);
  const topRuta = rutaRiesgo.slice(0, 10);

  // 2. Brief de turno (máx 10 líneas) en pancha_resumen_diario/{fecha}
  const criticosCount = rutaRiesgo.filter((r) => r.crit === 'CRITICO').length;
  const briefLineas = [
    `Turno ${fechaHoyISO || 'hoy'} · Equipos evaluados: ${rutaRiesgo.length}`,
    `Críticos activos: ${criticosCount} · Decisiones autónomas: ${decisiones.length}`,
    `Top riesgo: ${topRuta.slice(0, 5).map((r) => `${r.mh}(${r.riesgoScore})`).join(', ') || 'Sin críticos'}`
  ];
  const resumen: NodoResumenDiario = {
    fecha: fechaHoyISO,
    semanaPms: (cruceSemana && cruceSemana.semana) || '',
    brief: briefLineas.slice(0, 10).join('\n'),
    rutaSugerida: topRuta,
    prioridades: {
      fueraCiclo28d: Number((cruceSemana && cruceSemana.conteos && cruceSemana.conteos.fuera28d) || 0),
      sapFaltaNoti: Number((cruceSemana && cruceSemana.conteos && cruceSemana.conteos.FALTA_NOTI) || 0),
      sapFaltaCtecAnexo: Number((cruceSemana && cruceSemana.conteos && cruceSemana.conteos.FALTA_CTEC_ANEXO) || 0)
    },
    actualizadoEn: Date.now()
  };

  if (store && typeof store.write === 'function' && fechaHoyISO) {
    await store.write(`pancha_resumen_diario/${fechaHoyISO}`, resumen);
  }

  if (typeof notificarNtfy === 'function' && criticosCount > 0) {
    await notificarNtfy({
      titulo: `Panchita · ${criticosCount} críticos en planta`,
      mensaje: resumen.brief
    });
  }

  return { ok: true, decisiones, resumen, rutaSugerida: topRuta };
}

export function esAccionPermitidaNivel4(tipo: string): boolean {
  if (ACCIONES_PROHIBIDAS_AUTO.has(tipo)) return false;
  return ACCIONES_NIVEL_4_PERMITIDAS.has(tipo);
}
