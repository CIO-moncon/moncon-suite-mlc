// ============================================================================
// normas-calculo.js — Cálculos deterministas de normas y validación JSON (Bloque 2B)
// ----------------------------------------------------------------------------
// El código calcula primero (ISO 20816-3/-9, ISO 4406, ASTM D7720, NETA ΔT);
// el modelo recibe esos resultados como hechos fijos y su salida JSON es
// validada estrictamente antes de entregarse al usuario.
// ============================================================================

import type { Cita, RutaModelo, StoreRtdb, RespuestaCifraDirecta } from '../tipos.ts';

export type Severidad = 'SIN_DATOS' | 'NORMAL' | 'ALERTA' | 'CRITICO';

export interface LimitesIso20816 {
  ab: number;
  bc: number;
  cd: number;
}

export interface ResultadoIso20816 {
  norma: 'ISO 20816-3';
  valor: number;
  unidad: 'mm/s';
  zona: string;
  severidad: Severidad;
  limites: LimitesIso20816;
}

export interface ResultadoAceite {
  norma: 'ISO 4406 / ASTM D7720';
  iso4406: string | null;
  severidad: Severidad;
  alertas: string[];
}

export interface ResultadoNeta {
  norma: 'ISO 18434-1 / NETA';
  deltaT: number;
  unidad: '°C';
  severidad: Severidad;
  prioridad: string;
}

/** Mediciones y estado del equipo (cuerpo de /stream y datos del ciclo autónomo). */
export interface EntradaNormas {
  vibracionRms?: unknown;
  isoGrupo?: unknown;
  isoBase?: unknown;
  iso4406?: unknown;
  fePpm?: unknown;
  siPpm?: unknown;
  aguaPct?: unknown;
  deltaT?: unknown;
  estadoOperacional?: unknown;
  condicion?: unknown;
  equipoDetenido?: unknown;
  rpm?: unknown;
  antiguedadDias?: unknown;
  fechaUltimaMedicion?: unknown;
  ahoraMs?: unknown;
  fallaSensor?: unknown;
  sinGateway?: unknown;
  bateriaPct?: unknown;
  diasSinDescarga?: unknown;
  pendienteAcelerada?: unknown;
  tendencia30d?: unknown;
  tendencia60d?: unknown;
  tendencia90d?: unknown;
  medicionesCount?: unknown;
}

export interface CalidadDato {
  valido: boolean;
  estado: 'VALIDO' | 'ANOMALIA_INSTRUMENTACION' | 'EQUIPO_DETENIDO' | 'DATO_OBSOLETO';
  equipoDetenido: boolean;
  datoObsoleto: boolean;
  antiguedadDias: number | null;
  fallaSensor: boolean;
  suprimirAlarmaMecanica: boolean;
  penalizacionConfianza: number;
  alertasCalidad: string[];
  datosFaltantes: string[];
}

export type Tecnica = 'vibraciones' | 'aceite' | 'termografia';

export interface CorrelacionMultitecnica {
  nivel: 'SIN_DATOS' | 'ANOMALIA_DATO' | 'ALTA' | 'MEDIA' | 'NORMAL';
  esConvergente: boolean;
  tecnicasPresentes: Tecnica[];
  tecnicasEnAlarma: Tecnica[];
  tendenciaAcelerada: boolean;
  tecnicaComplementariaSugerida: Tecnica | null;
  confianzaPct: number;
  resumen: string;
}

export interface HechosParciales {
  iso20816?: ResultadoIso20816 | null;
  aceite?: ResultadoAceite | null;
  neta?: ResultadoNeta | null;
  calidadDato?: CalidadDato;
}

export interface HechosNormativos {
  severidad_calculada: Severidad;
  confianza_calculada: 'BAJA' | 'MEDIA' | 'ALTA';
  confianzaPct: number;
  medicionesCount: number;
  iso20816: ResultadoIso20816 | null;
  aceite: ResultadoAceite | null;
  neta: ResultadoNeta | null;
  tendencia30d: unknown;
  calidadDato: CalidadDato;
  correlacion: CorrelacionMultitecnica;
  datosFaltantes: string[];
}

export type ValidacionRespuesta =
  | { ok: false; motivo: string }
  | { ok: true; data: Record<string, unknown> };

/** Firma de ejecutarHerramientaMcp inyectada en responderPreguntaCifraDirecta. */
export type EjecutarMcpFn = (
  toolName: string,
  args: Record<string, unknown>,
  ctx: { store: StoreRtdb }
) => Promise<{ ok: boolean; data?: any; citas?: Cita[]; error?: string } | null | undefined>;

/** Métrica de evaluación por modelo (promptfoo). */
export interface MetricaModelo {
  total?: number | string;
  aciertos?: number | string;
  aciertosPct?: number | string;
}

export function calcularZonaIso20816(rms: unknown, { grupo = 2 as unknown, base = 'rigida' as unknown } = {}): ResultadoIso20816 | null {
  const val = Number(rms);
  if (!Number.isFinite(val) || val < 0) return null;
  const g = Number(grupo) === 1 ? 1 : 2;
  const rigida = String(base || 'rigida').toLowerCase() !== 'flexible';
  const limites = g === 1
    ? (rigida ? { ab: 2.3, bc: 4.5, cd: 7.1 } : { ab: 3.5, bc: 7.1, cd: 11.0 })
    : (rigida ? { ab: 1.4, bc: 2.8, cd: 4.5 } : { ab: 2.3, bc: 4.5, cd: 7.1 });

  let zona = 'A';
  let severidad: Severidad = 'NORMAL';
  if (val > limites.cd) {
    zona = 'D';
    severidad = 'CRITICO';
  } else if (val > limites.bc) {
    zona = 'C';
    severidad = 'ALERTA';
  } else if (val > limites.ab) {
    zona = 'B';
    severidad = 'NORMAL';
  }
  return { norma: 'ISO 20816-3', valor: val, unidad: 'mm/s', zona, severidad, limites };
}

export function calcularIso4406YAstmD7720({ iso4406 = '' as unknown, fePpm = null as unknown, siPpm = null as unknown, aguaPct = null as unknown }: EntradaNormas = {}): ResultadoAceite {
  const res: ResultadoAceite = { norma: 'ISO 4406 / ASTM D7720', iso4406: String(iso4406 || '').trim() || null, severidad: 'NORMAL', alertas: [] };
  if (res.iso4406) {
    const parts = res.iso4406.split('/').map((n) => Number(n.trim())).filter((n) => Number.isFinite(n));
    if (parts.length === 3) {
      if (parts[0] >= 22 || parts[1] >= 19 || parts[2] >= 16) {
        res.severidad = 'CRITICO';
        res.alertas.push(`ISO 4406 ${res.iso4406} sobre límite crítico`);
      } else if (parts[0] >= 20 || parts[1] >= 17 || parts[2] >= 14) {
        res.severidad = 'ALERTA';
        res.alertas.push(`ISO 4406 ${res.iso4406} en precaución`);
      }
    }
  }
  const fe = Number(fePpm);
  if (Number.isFinite(fe)) {
    if (fe >= 100) {
      res.severidad = 'CRITICO';
      res.alertas.push(`Fe ${fe} ppm >= 100 ppm`);
    } else if (fe >= 50 && res.severidad !== 'CRITICO') {
      res.severidad = 'ALERTA';
      res.alertas.push(`Fe ${fe} ppm >= 50 ppm`);
    }
  }
  const si = Number(siPpm);
  if (Number.isFinite(si) && si >= 25 && res.severidad !== 'CRITICO') {
    res.severidad = si >= 50 ? 'CRITICO' : 'ALERTA';
    res.alertas.push(`Si ${si} ppm`);
  }
  const h2o = Number(aguaPct);
  if (Number.isFinite(h2o)) {
    if (h2o >= 0.5) {
      res.severidad = 'CRITICO';
      res.alertas.push(`Agua ${h2o}% >= 0.5%`);
    } else if (h2o >= 0.1 && res.severidad !== 'CRITICO') {
      res.severidad = 'ALERTA';
      res.alertas.push(`Agua ${h2o}% >= 0.1%`);
    }
  }
  return res;
}

export function calcularSeveridadNetaDeltaT(deltaT: unknown): ResultadoNeta | null {
  const dt = Number(deltaT);
  if (!Number.isFinite(dt)) return null;
  let severidad: Severidad = 'NORMAL';
  let prioridad = 'Monitoreo rutinario';
  if (dt >= 40) {
    severidad = 'CRITICO';
    prioridad = 'Intervención inmediata (NETA ΔT >= 40 °C)';
  } else if (dt >= 15) {
    severidad = 'CRITICO';
    prioridad = 'Deficiencia mayor (NETA ΔT 15–40 °C)';
  } else if (dt >= 4) {
    severidad = 'ALERTA';
    prioridad = 'Posible deficiencia (NETA ΔT 4–15 °C)';
  }
  return { norma: 'ISO 18434-1 / NETA', deltaT: dt, unidad: '°C', severidad, prioridad };
}

const SEV_RANK: Record<Severidad, number> = { SIN_DATOS: 0, NORMAL: 1, ALERTA: 2, CRITICO: 3 };

const ESTADOS_DETENIDOS = new Set([
  'DETENIDO',
  'DETENIDA',
  'STANDBY',
  'STAND BY',
  'STAND-BY',
  'FUERA DE SERVICIO',
  'FUERA DE LINEA',
  'FUERA DE LÍNEA',
  'PARADA',
  'PARADO',
  'OFF'
]);

/**
 * Auditoría determinista de calidad del dato e instrumentación antes de emitir
 * cualquier alarma mecánica o llamar al LLM.
 */
export function auditarCalidadDato(input: EntradaNormas = {}): CalidadDato {
  const estadoRaw = String(input.estadoOperacional || input.condicion || '').trim().toUpperCase();
  const rpmNum = input.rpm !== undefined && input.rpm !== null && input.rpm !== '' ? Number(input.rpm) : NaN;
  const equipoDetenido = Boolean(input.equipoDetenido)
    || ESTADOS_DETENIDOS.has(estadoRaw)
    || (Number.isFinite(rpmNum) && rpmNum === 0);

  let antiguedadDias: number | null = null;
  if (input.antiguedadDias !== undefined && input.antiguedadDias !== null && input.antiguedadDias !== '' && Number.isFinite(Number(input.antiguedadDias))) {
    antiguedadDias = Math.max(0, Number(input.antiguedadDias));
  } else if (input.fechaUltimaMedicion) {
    const ms = Date.parse(String(input.fechaUltimaMedicion));
    if (Number.isFinite(ms)) {
      const refMs = Number.isFinite(Number(input.ahoraMs)) ? Number(input.ahoraMs) : Date.now();
      antiguedadDias = Math.max(0, Math.floor((refMs - ms) / 86400000));
    }
  }
  const datoObsoleto = antiguedadDias !== null && antiguedadDias > 60;

  const bateriaPct = input.bateriaPct !== undefined && input.bateriaPct !== null && input.bateriaPct !== '' ? Number(input.bateriaPct) : NaN;
  const diasSinDescarga = input.diasSinDescarga !== undefined && input.diasSinDescarga !== null && input.diasSinDescarga !== '' ? Number(input.diasSinDescarga) : NaN;
  const fallaSensor = Boolean(input.fallaSensor)
    || Boolean(input.sinGateway)
    || (Number.isFinite(bateriaPct) && bateriaPct < 15)
    || (Number.isFinite(diasSinDescarga) && diasSinDescarga >= 30);

  const alertasCalidad: string[] = [];
  const datosFaltantes: string[] = [];

  if (fallaSensor) {
    if (input.sinGateway) alertasCalidad.push('Sensor sin gateway activo');
    if (Number.isFinite(bateriaPct) && bateriaPct < 15) alertasCalidad.push(`Batería crítica de sensor (${bateriaPct}%)`);
    if (Number.isFinite(diasSinDescarga) && diasSinDescarga >= 30) alertasCalidad.push(`Sensor con ${diasSinDescarga} días sin descarga`);
    if (input.fallaSensor && !alertasCalidad.length) alertasCalidad.push('Anomalía de instrumentación/sensor reportada');
    datosFaltantes.push('Validar estado de sensor/gateway antes de diagnosticar falla mecánica');
  }

  if (equipoDetenido) {
    alertasCalidad.push(Number.isFinite(rpmNum) && rpmNum === 0 ? 'Equipo detenido (0 RPM)' : `Equipo en condición ${estadoRaw || 'DETENIDO'}`);
    datosFaltantes.push('Confirmar medición con equipo en marcha y carga representativa');
  }

  if (datoObsoleto) {
    alertasCalidad.push(`Última medición obsoleta (${antiguedadDias} días > 60 días)`);
    datosFaltantes.push(`Actualizar medición en terreno (última hace ${antiguedadDias} días)`);
  }

  let estado: CalidadDato['estado'] = 'VALIDO';
  if (fallaSensor) estado = 'ANOMALIA_INSTRUMENTACION';
  else if (equipoDetenido) estado = 'EQUIPO_DETENIDO';
  else if (datoObsoleto) estado = 'DATO_OBSOLETO';

  const suprimirAlarmaMecanica = Boolean(equipoDetenido || fallaSensor);
  const penalizacionConfianza = fallaSensor ? 45 : (equipoDetenido ? 40 : (datoObsoleto ? 25 : 0));

  return {
    valido: estado === 'VALIDO',
    estado,
    equipoDetenido,
    datoObsoleto,
    antiguedadDias,
    fallaSensor,
    suprimirAlarmaMecanica,
    penalizacionConfianza,
    alertasCalidad,
    datosFaltantes
  };
}

/**
 * Correlación determinista multitécnica (Vibraciones ISO 20816 + Aceite ISO 4406/ASTM D7720
 * + Termografía NETA ΔT + tendencia) con cálculo explícito de confianza %.
 */
export function evaluarCorrelacionMultitecnica(input: EntradaNormas = {}, hechosParciales: HechosParciales = {}): CorrelacionMultitecnica {
  const iso20816 = hechosParciales.iso20816 !== undefined
    ? hechosParciales.iso20816
    : (input.vibracionRms !== undefined && input.vibracionRms !== null
      ? calcularZonaIso20816(input.vibracionRms, { grupo: input.isoGrupo, base: input.isoBase })
      : null);
  const aceite = hechosParciales.aceite !== undefined
    ? hechosParciales.aceite
    : ((input.iso4406 || input.fePpm !== undefined || input.siPpm !== undefined || input.aguaPct !== undefined)
      ? calcularIso4406YAstmD7720(input)
      : null);
  const neta = hechosParciales.neta !== undefined
    ? hechosParciales.neta
    : (input.deltaT !== undefined && input.deltaT !== null
      ? calcularSeveridadNetaDeltaT(input.deltaT)
      : null);
  const calidadDato = hechosParciales.calidadDato || auditarCalidadDato(input);

  const entradas = ([
    { id: 'vibraciones', obj: iso20816 },
    { id: 'aceite', obj: aceite },
    { id: 'termografia', obj: neta }
  ] as Array<{ id: Tecnica; obj: { severidad: Severidad } | null | undefined }>).filter((t) => Boolean(t.obj));

  const tecnicasPresentes = entradas.map((t) => t.id);
  const tecnicasEnAlarma = entradas
    .filter((t) => t.obj!.severidad === 'ALERTA' || t.obj!.severidad === 'CRITICO')
    .map((t) => t.id);

  const tendenciaAcelerada = Boolean(input.pendienteAcelerada)
    || /aceler|alza|crecient|subiend|empeor/i.test(String(input.tendencia30d || ''))
    || /aceler|alza|crecient|subiend|empeor/i.test(String(input.tendencia60d || ''))
    || /aceler|alza|crecient|subiend|empeor/i.test(String(input.tendencia90d || ''));

  const todasTecnicas: Tecnica[] = ['vibraciones', 'aceite', 'termografia'];
  let tecnicaComplementariaSugerida: Tecnica | null = null;
  if (tecnicasEnAlarma.length === 1) {
    const unica = tecnicasEnAlarma[0];
    if (unica === 'vibraciones') tecnicaComplementariaSugerida = tecnicasPresentes.includes('aceite') ? 'termografia' : 'aceite';
    else if (unica === 'aceite') tecnicaComplementariaSugerida = tecnicasPresentes.includes('vibraciones') ? 'termografia' : 'vibraciones';
    else tecnicaComplementariaSugerida = todasTecnicas.find((t) => !tecnicasPresentes.includes(t)) || 'vibraciones';
  }

  let nivel: CorrelacionMultitecnica['nivel'] = 'SIN_DATOS';
  let esConvergente = false;
  let resumen = 'Sin evidencia técnica suficiente para correlacionar.';

  if (calidadDato.suprimirAlarmaMecanica) {
    nivel = 'ANOMALIA_DATO';
    resumen = calidadDato.fallaSensor
      ? 'No corresponde alarma mecánica: anomalía de instrumentación/sensor detectada.'
      : 'No corresponde alarma mecánica: equipo detenido o en Stand By.';
  } else if (tecnicasEnAlarma.length >= 2) {
    nivel = 'ALTA';
    esConvergente = true;
    resumen = `Convergencia multitécnica en ${tecnicasEnAlarma.join(' + ')}${tendenciaAcelerada ? ' con tendencia acelerada' : ''}.`;
  } else if (tecnicasEnAlarma.length === 1) {
    nivel = 'MEDIA';
    resumen = `Hallazgo aislado en ${tecnicasEnAlarma[0]}. Se recomienda cruzar con ${tecnicaComplementariaSugerida}.`;
  } else if (tecnicasPresentes.length > 0) {
    nivel = 'NORMAL';
    resumen = `Sin alarmas convergentes en ${tecnicasPresentes.join(', ')}.`;
  }

  const medicionesCount = Number(input.medicionesCount ?? 0);
  let confianzaPct = 0;
  if (medicionesCount > 0 || tecnicasPresentes.length > 0) {
    confianzaPct = medicionesCount < 3 ? 35 : (medicionesCount < 6 ? 65 : 78);
    if (tecnicasEnAlarma.length >= 2) confianzaPct += 12;
    else if (tecnicasPresentes.length >= 2) confianzaPct += 5;
    if (input.tendencia30d) confianzaPct += 5;
    confianzaPct -= calidadDato.penalizacionConfianza;
    confianzaPct = Math.max(10, Math.min(98, Math.round(confianzaPct)));
  }

  return {
    nivel,
    esConvergente,
    tecnicasPresentes,
    tecnicasEnAlarma,
    tendenciaAcelerada,
    tecnicaComplementariaSugerida,
    confianzaPct,
    resumen
  };
}

export function calcularHechosNormativos(input: EntradaNormas = {}): HechosNormativos {
  const isoVib = input.vibracionRms !== undefined && input.vibracionRms !== null
    ? calcularZonaIso20816(input.vibracionRms, { grupo: input.isoGrupo, base: input.isoBase })
    : null;
  const aceite = (input.iso4406 || input.fePpm !== undefined || input.siPpm !== undefined || input.aguaPct !== undefined)
    ? calcularIso4406YAstmD7720(input)
    : null;
  const neta = input.deltaT !== undefined && input.deltaT !== null
    ? calcularSeveridadNetaDeltaT(input.deltaT)
    : null;

  const list = [isoVib, aceite, neta].filter(Boolean) as Array<{ severidad: Severidad }>;
  let severidad: Severidad = 'SIN_DATOS';
  for (const item of list) {
    if (SEV_RANK[item.severidad] > SEV_RANK[severidad]) {
      severidad = item.severidad;
    }
  }

  const calidadDato = auditarCalidadDato(input);
  const correlacion = evaluarCorrelacionMultitecnica(input, { iso20816: isoVib, aceite, neta, calidadDato });

  const medicionesCount = Number(input.medicionesCount ?? 0);
  let confianza: HechosNormativos['confianza_calculada'] = medicionesCount < 3 ? 'BAJA' : (list.length > 0 ? 'ALTA' : 'MEDIA');

  if (calidadDato.suprimirAlarmaMecanica) {
    severidad = list.length > 0 ? 'NORMAL' : 'SIN_DATOS';
    confianza = 'BAJA';
  } else if (calidadDato.datoObsoleto) {
    confianza = 'BAJA';
  }

  return {
    severidad_calculada: severidad,
    confianza_calculada: confianza,
    confianzaPct: correlacion.confianzaPct,
    medicionesCount,
    iso20816: isoVib,
    aceite,
    neta,
    tendencia30d: input.tendencia30d ?? null,
    calidadDato,
    correlacion,
    datosFaltantes: calidadDato.datosFaltantes
  };
}

const CAMPOS_REQUERIDOS = [
  'diagnostico',
  'severidad_calculada',
  'evidencia',
  'modo_falla_probable',
  'recomendacion',
  'plazo',
  'confianza',
  'datos_faltantes'
];

export function validarRespuestaEstructurada(obj: any, hechosFijos: Partial<HechosNormativos> | null = null): ValidacionRespuesta {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, motivo: 'json_no_objeto' };
  }
  for (const k of CAMPOS_REQUERIDOS) {
    if (!(k in obj)) return { ok: false, motivo: `falta_campo:${k}` };
  }
  if (typeof obj.diagnostico !== 'string' || !obj.diagnostico.trim()) {
    return { ok: false, motivo: 'diagnostico_vacio' };
  }
  if (!['NORMAL', 'ALERTA', 'CRITICO', 'SIN_DATOS'].includes(String(obj.severidad_calculada).toUpperCase())) {
    return { ok: false, motivo: 'severidad_invalida' };
  }
  if (!Array.isArray(obj.evidencia)) {
    return { ok: false, motivo: 'evidencia_no_array' };
  }
  for (const ev of obj.evidencia) {
    if (!ev || typeof ev !== 'object' || ev.dato === undefined || ev.valor === undefined || ev.fuente === undefined) {
      return { ok: false, motivo: 'evidencia_incompleta' };
    }
  }
  if (!Array.isArray(obj.datos_faltantes)) {
    return { ok: false, motivo: 'datos_faltantes_no_array' };
  }

  if (hechosFijos && hechosFijos.severidad_calculada && hechosFijos.severidad_calculada !== 'SIN_DATOS') {
    if (String(obj.severidad_calculada).toUpperCase() !== hechosFijos.severidad_calculada) {
      return { ok: false, motivo: 'contradice_hechos_fijos' };
    }
  }

  // Verificar que toda cifra relevante del diagnóstico esté respaldada en evidencia[]
  const evText = obj.evidencia.map((e: { valor: unknown }) => String(e.valor)).join(' ');
  const textoSinNormas = obj.diagnostico
    .replace(/\b(?:ISO|ASTM|ISA|NETA)\s*[\d.-]+\b/gi, '')
    .replace(/\bMH\d{3,6}[A-Z]?\b/gi, '')
    .replace(/\b30\s*d[ií]as\b/gi, '');
  const nums: string[] = textoSinNormas.match(/\b\d+(?:[.,]\d+)?\b/g) || [];
  const sinRespaldo = nums.filter((n) => {
    const normN = n.replace(',', '.');
    return !evText.includes(n) && !evText.includes(normN);
  });
  if (sinRespaldo.length > 0) {
    return { ok: false, motivo: `cifra_sin_respaldo:${sinRespaldo.join(',')}` };
  }

  const out = { ...obj };
  if (hechosFijos && Number(hechosFijos.medicionesCount) < 3) {
    out.confianza = 'BAJA';
  }
  return { ok: true, data: out };
}

/**
 * Responde preguntas directas de cifras desde las herramientas MCP sin llamar al LLM (< 5 s).
 */
export async function responderPreguntaCifraDirecta(prompt: unknown, store: StoreRtdb, ejecutarMcpFn: EjecutarMcpFn): Promise<RespuestaCifraDirecta | null> {
  const q = String(prompt || '').trim().toLowerCase();
  if (!q || typeof ejecutarMcpFn !== 'function') return null;

  const esPreguntaCifra = /\b(cu[aá]ntos?|cu[aá]ntas?|total|porcentaje|%|kpi|fuera de ciclo|en ciclo|sensores? dynamox|hallazgos? activos?)\b/i.test(q);
  if (!esPreguntaCifra) return null;

  if (/fuera de ciclo|atrasad|en ciclo/i.test(q)) {
    const areaMatch = q.match(/\b(area\s*\d+|chancado|molienda|concentradora|filtrado|puerto)\b/i);
    const res = await ejecutarMcpFn('equiposFueraDeCiclo', areaMatch ? { area: areaMatch[1].toUpperCase() } : {}, { store });
    if (res && res.ok && res.data) {
      return {
        directo: true,
        respuesta: `Equipos fuera de ciclo (${res.data.area}): ${res.data.totalFueraDeCiclo} de ${res.data.totalUniverso} equipos en ruta de ciclo`
          + `${Number.isFinite(res.data.sinMedicion) ? ` · ${res.data.sinMedicion} sin medición` : ''}`
          + `${Number.isFinite(res.data.fueraLinea) ? ` · ${res.data.fueraLinea} en Stand By` : ''}`
          + ` (misma regla que Control de Ciclos, fecha ref. ${res.data.fechaReferencia}).`,
        citas: res.citas,
        datos: res.data
      };
    }
  }

  if (/dynamox|sensor/i.test(q)) {
    const dynRes = await ejecutarMcpFn('estadoDynamox', {}, { store });
    const d = dynRes && dynRes.ok && dynRes.data;
    if (d && Number.isFinite(Number(d.sensores)) && d.regla === 'dynamox-core') {
      return {
        directo: true,
        respuesta: `Sensores Dynamox: ${d.sensores} sensores en ${d.equipos} equipos MH (${d.sinGateway} sin gateway · ${d.criticos30d} con ≥ 30 d sin descarga), misma regla que el módulo Dynamox.`,
        citas: dynRes.citas,
        datos: d
      };
    }
  }

  const kpiRes = await ejecutarMcpFn('resumenKpiPortal', {}, { store });
  if (kpiRes && kpiRes.ok && kpiRes.data) {
    const k = kpiRes.data;
    if (/dynamox|sensor/i.test(q) && k.dynamox) {
      return {
        directo: true,
        respuesta: `Sensores Dynamox: ${k.dynamox.sensores} sensores en ${k.dynamox.equipos} equipos (${k.dynamox.universo}, calculado ${k.calculadoEn || 'reciente'}).`,
        citas: kpiRes.citas,
        datos: k.dynamox
      };
    }
    if (/hallazgo/i.test(q) && k.hallazgosActivos) {
      return {
        directo: true,
        respuesta: `Hallazgos activos: ${k.hallazgosActivos.valor} registros en ${k.hallazgosActivos.equiposUnicos} equipos (${k.hallazgosActivos.universo}, calculado ${k.calculadoEn || 'reciente'}).`,
        citas: kpiRes.citas,
        datos: k.hallazgosActivos
      };
    }
    if (/cr[ií]tico|en alerta|universo/i.test(q) && k.criticosActivos) {
      return {
        directo: true,
        respuesta: `Equipos críticos activos: ${k.criticosActivos.valor} (${k.criticosActivos.enAlerta || 0} en alerta) sobre ${k.criticosActivos.universoTotal} ${k.criticosActivos.universo}.`,
        citas: kpiRes.citas,
        datos: k.criticosActivos
      };
    }
  }

  return null;
}

/**
 * Ordena la cascada de modelos por porcentaje de aciertos en evaluación (mayor primero)
 * y excluye modelos que caigan bajo el umbral mínimo (80 % por defecto).
 */
export function ordenarCascadaPorAciertos<R extends Pick<RutaModelo, 'id' | 'modelo' | 'prioridad'>>(routes: R[] = [], metricasPorModelo: Record<string, MetricaModelo | undefined> = {}, minAciertosPct = 80): R[] {
  const list = Array.isArray(routes) ? routes.slice() : [];
  return list
    .filter((r) => {
      const m = metricasPorModelo && (metricasPorModelo[r.modelo] || metricasPorModelo[r.id]);
      if (!m || !Number.isFinite(Number(m.total)) || Number(m.total) < 5) return true;
      const pct = Number(m.aciertosPct ?? ((Number(m.aciertos || 0) / Number(m.total)) * 100));
      return pct >= minAciertosPct;
    })
    .sort((a, b) => {
      const ma = metricasPorModelo && (metricasPorModelo[a.modelo] || metricasPorModelo[a.id]);
      const mb = metricasPorModelo && (metricasPorModelo[b.modelo] || metricasPorModelo[b.id]);
      const pa = ma && Number(ma.total) >= 5 ? Number(ma.aciertosPct ?? ((Number(ma.aciertos || 0) / Number(ma.total)) * 100)) : -1;
      const pb = mb && Number(mb.total) >= 5 ? Number(mb.aciertosPct ?? ((Number(mb.aciertos || 0) / Number(mb.total)) * 100)) : -1;
      if (pa !== pb) return pb - pa;
      return (a.prioridad ?? 100) - (b.prioridad ?? 100);
    });
}
