// @ts-check
// ============================================================================
// pancha-herramientas-chat.js — Herramientas de LECTURA del chat de PanchItA
// ----------------------------------------------------------------------------
// El modelo elige herramientas; el navegador las ejecuta con la sesión del
// usuario (reglas de Firebase) y con las MISMAS funciones de cada módulo, así
// las cifras del chat son las de la pantalla:
//   resumenEquipo        → centro-360-core (Centro 360°: RUL, ISO, salud, dictamen)
//   equiposFueraDeCiclo  → kpis-compartidos-core (Control de Ciclos)
//   controlSap           → cruzarCiclosSap (pestaña Cruce de Control SAP)
//   paradas              → resumirDetenciones (Paradas)
//   confiabilidad        → calcularBadActors / calcularMtbfPorFamilia (Confiabilidad)
//   dynamox              → calcularDynamox / sensoresDynamoxDeEquipo (Dynamox)
//   fichaTecnica          → resumenFicha / frecuenciasRodamiento (Fichas de equipo)
// Nunca escribe: el lector solo expone get / queryEq / queryRange.
// ============================================================================

import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { ensamblarDatosEquipo360, evaluarEquipo360, limiteDefectoSerie, parseNum } from './centro-360-core.js?v=2027-01-01v6';
import { leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox, hoySantiagoIso } from './kpis-compartidos-core.js?v=2027-01-01v2';
import { cruzarCiclosSap } from './cruce-ciclos-sap.js?v=2027-01-01v3';
import { semanaPmsActiva } from './semana-pms.js?v=2026-12-26a';
import { resumirDetenciones } from './paradas-core.js?v=2027-01-01v4';
import { calcularBadActors, calcularMtbfPorFamilia } from './confiabilidad-core.js?v=2026-12-28c';
import { resumenFicha, frecuenciasRodamiento } from './fichas-equipo-core.js?v=2026-12-28c';
import { esHallazgoAbierto, normalizarSeveridadHallazgo } from './umbrales-norma.js?v=2026-12-26r31';
import { rulDePrediccion, textoRangoRul } from './decision-rul.js?v=2027-01-01v3';
import { anomaliaDePrediccion, textoAnomalia, fechaClAnomalia } from './anomalia-dynamox.js?v=2026-12-27tw4';
import { listaDetenciones, restarDiasIso } from './detenciones-equipo.js?v=2027-01-01v1';
import { normalizarCodigoEquipo, variantesCodigoEquipo, sensoresDynamoxDeEquipo } from './dynamox-core.js?v=2027-01-01v1';
import { fusionarHallazgos, ESTADO_HALLAZGO_ACTIVO } from './rtdb-lectura-core.js?v=2026-12-30v1';

/** @type {Record<string, string>} */
const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const RUTA = {
  activos: COL.activosCriticos || 'activos_criticos',
  ciclosConfig: COL.ciclosConfig || 'moncon_ciclos_config_v3',
  medicionesTag: COL.medicionesTag || 'moncon_mediciones_tag_v1',
  dynLecturas: COL.dynamoxLecturasV2 || 'dynamox_lecturas_v2',
  sensores: COL.sensoresDynamox || 'moncon_sensores_dynamox_v1',
  aceite: COL.analisisAceite || 'moncon_analisis_aceite_v1',
  aceiteV2: COL.aceiteMuestrasV2 || 'aceite_muestras_v2',
  rufRul: COL.rufRul || 'moncon_ruf_rul_v1',
  sapV2: COL.sapOrdenesV2 || 'sap_ordenes_v2',
  sapLegacy: COL.controlSap || 'moncon_control_sap_v1',
  hallazgos: COL.hallazgos || 'moncon_hallazgos_v4',
  ciclosV2: COL.ciclosRegistrosV2 || 'ciclos_registros_v2',
  ciclosLegacy: COL.ciclosRecords || 'moncon_ciclos_records_v3',
  paradas: `${COL.paradasPlanta || 'moncon_paradas_v1'}/detenciones`,
  fichas: COL.fichasEquipo || 'moncon_fichas_equipo_v1',
  kpis: COL.kpisPortal || 'kpis_portal_v1',
  equiposResumen: COL.equiposResumen || 'equipos_resumen_v1',
  predictivos: 'resultados_predictivos_v1'
};

const ORDEN_SEV = { CRITICO: 0, ALERTA: 1, PRECAUCION: 2, NORMAL: 3, SIN_DATO: 4 };
const r1 = (n) => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 10) / 10 : null);
const fin = (n) => (Number.isFinite(n) ? n : null);

/**
 * MH válido para las herramientas de PanchItA ("mh-2709" → "MH2709"); '' si no lo es.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizarMhPancha(raw) {
  const mh = normalizarCodigoEquipo(raw);
  return /^MH\d{3,6}[A-Z]?$/.test(mh) ? mh : '';
}

function hallazgoCompacto(h) {
  return {
    id: h.id || '',
    mh: normalizarCodigoEquipo(h.equipo || h.tag) || h.equipo || '',
    area: h.area || '',
    severidad: normalizarSeveridadHallazgo(h.criticidad || h.severidad),
    componente: h.componente || '',
    tecnica: h.tecnica || '',
    descripcion: String(h.descripcion || '').slice(0, 160),
    fechaDeteccion: String(h.fechaDeteccion || '').slice(0, 10),
    proximoSeguimiento: String(h.proximoSeg || '').slice(0, 10),
    aviso: h.aviso || ''
  };
}

function ordenarHallazgos(a, b) {
  const sa = ORDEN_SEV[a.severidad] ?? 9;
  const sb = ORDEN_SEV[b.severidad] ?? 9;
  if (sa !== sb) return sa - sb;
  return String(b.fechaDeteccion).localeCompare(String(a.fechaDeteccion));
}

/** Anomalía Dynamox del nightly para el chat (fecha dd-mm-aaaa y la frase lista). */
function anomaliaResumen(a) {
  if (!a) return null;
  return { desde: fechaClAnomalia(a.desde), variables: a.variables, score: a.score, cruzaIso: a.cruzaIso, texto: textoAnomalia(a) };
}

// Tope del resultado de una herramienta (MAX_CARACTERES_RESULTADO en
// pancha-agente-chat.js): sobre él, el agente corta el JSON a ciegas.
export const TOPE_RESUMEN_EQUIPO = 2400;

const corto = (t, n) => { const x = String(t ?? ''); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };

/**
 * Deja resumenEquipo bajo el tope sin perder lo que manda (RUL, zona y límites
 * ISO, dictamen, anomalía y el «por qué»): recorta primero lo menos importante
 * (bitácora, diagnóstico espectral, lista de hallazgos, variables de aceite,
 * detalle de la regresión, razones repetidas) y anota en `recortado` (texto) qué abrevió o quitó.
 * @param {Record<string, any>} resumen
 * @param {number} [max]
 * @returns {Record<string, any>}
 */
export function compactarResumenEquipo(resumen, max = TOPE_RESUMEN_EQUIPO) {
  const r = structuredClone(resumen);
  const recortado = [];
  const largo = () => JSON.stringify(recortado.length ? { ...r, recortado: recortado.join(', ') } : r).length;
  const h = r.hallazgosActivos;
  /** @type {Array<[string, () => boolean]>} */
  const pasos = [
    ['bitácora', () => { if (r.bitacoraEspectral && r.bitacoraEspectral.length) { delete r.bitacoraEspectral; return true; } return false; }],
    ['espectral', () => {
      const u = r.ultimoDiagnosticoEspectral;
      if (!u || typeof u !== 'object') return false;
      r.ultimoDiagnosticoEspectral = { fecha: String(u.fecha || '').slice(0, 10), falla: corto(u.fallaDetectada || u.falla || '', 80) };
      return true;
    }],
    ['hallazgos', () => {
      if (!h || !Array.isArray(h.lista) || !h.lista.length) return false;
      h.lista = h.lista.map((x) => ({ severidad: x.severidad, componente: corto(x.componente, 40), descripcion: corto(x.descripcion, 80), proximoSeguimiento: x.proximoSeguimiento }));
      return true;
    }],
    ['hallazgos', () => { if (h && h.lista && h.lista.length > 3) { h.lista = h.lista.slice(0, 3); return true; } return false; }],
    ['aceite', () => { if (r.aceite && r.aceite.variablesAltas && r.aceite.variablesAltas.length > 3) { r.aceite.variablesAltas = r.aceite.variablesAltas.slice(0, 3); return true; } return false; }],
    ['regresión', () => {
      let hizo = false;
      ['vibracion', 'aceite'].forEach((k) => {
        const x = r.rul && r.rul[k];
        if (!x) return;
        ['estable', 'pendientePorDia', 'r2', 'puntos', 'diasDesdeUltimaMedicion'].forEach((c) => { if (c in x) { delete x[c]; hizo = true; } });
      });
      return hizo;
    }],
    ['razones', () => { const d = r.dictamen; if (d && d.razones && d.razones.length) { d.razones = d.razones.slice(0, 3).map((t) => corto(t, 120)); return true; } return false; }],
    ['espectral', () => { if (r.ultimoDiagnosticoEspectral) { delete r.ultimoDiagnosticoEspectral; return true; } return false; }],
    ['hallazgos', () => { if (h && h.lista && h.lista.length > 1) { h.lista = h.lista.slice(0, 1); return true; } return false; }],
    ['rango', () => {
      const g = r.rul && r.rul.rangoZonaD;
      if (!g) return false;
      r.rul.rangoZonaD = { p10: g.p10, p50: g.p50, p90: g.p90, prob30: g.prob30, texto: g.texto };
      return true;
    }],
    ['por qué', () => {
      if (r.indiceSalud && r.indiceSalud.factores) r.indiceSalud.factores = r.indiceSalud.factores.map((t) => corto(t, 90));
      if (r.dictamen && r.dictamen.factoresRiesgo) r.dictamen.factoresRiesgo = r.dictamen.factoresRiesgo.map((t) => corto(t, 90));
      return true;
    }],
    ['razones', () => { if (r.dictamen && r.dictamen.razones) { delete r.dictamen.razones; return true; } return false; }],
    ['hallazgos', () => { if (h && h.lista) { delete h.lista; return true; } return false; }],
    ['aceite', () => { if (r.aceite && r.aceite.variablesAltas) { delete r.aceite.variablesAltas; return true; } return false; }],
    ['fuente', () => { delete r.fuente; delete r.dynamox; return true; }],
    ['por qué', () => {
      if (r.indiceSalud && r.indiceSalud.factores) r.indiceSalud.factores = r.indiceSalud.factores.slice(0, 4).map((t) => corto(t, 70));
      if (r.dictamen && r.dictamen.factoresRiesgo) r.dictamen.factoresRiesgo = r.dictamen.factoresRiesgo.slice(0, 4).map((t) => corto(t, 70));
      if (r.dictamen && r.dictamen.frase) r.dictamen.frase = corto(r.dictamen.frase, 160);
      if (r.comportamientoAnomalo && r.comportamientoAnomalo.texto) r.comportamientoAnomalo.texto = corto(r.comportamientoAnomalo.texto, 160);
      return true;
    }]
  ];
  for (const [etiqueta, paso] of pasos) {
    if (largo() <= max) break;
    if (paso() && !recortado.includes(etiqueta)) recortado.push(etiqueta);
  }
  if (recortado.length) r.recortado = recortado.join(', ');
  if (JSON.stringify(r).length <= max) return r;
  // Último recurso (textos patológicos): solo lo que manda, abreviado.
  const v = r.vibracion || {}; const d = r.dictamen || {}; const rul = r.rul || {};
  return {
    mh: r.mh, encontrado: r.encontrado,
    rul: { diasMinimo: rul.diasMinimo ?? null, rangoZonaD: rul.rangoZonaD ? corto(rul.rangoZonaD.texto, 140) : null },
    vibracion: { zonaIso: v.zonaIso, nivel: v.nivel, limites: v.limites ? { bc: v.limites.bc, cd: v.limites.cd } : null },
    dictamen: { codigo: d.codigo, frase: corto(d.frase, 200), factoresRiesgo: (d.factoresRiesgo || []).slice(0, 3).map((t) => corto(t, 100)) },
    comportamientoAnomalo: r.comportamientoAnomalo ? corto(r.comportamientoAnomalo.texto, 200) : null,
    indiceSalud: r.indiceSalud ? { valor: r.indiceSalud.valor, banda: r.indiceSalud.banda, factores: (r.indiceSalud.factores || []).slice(0, 3).map((t) => corto(t, 100)) } : null,
    enlace: r.enlace,
    recortado: 'todo salvo RUL, ISO, dictamen, anomalía y por qué'
  };
}

function rulCompacto(r) {
  if (!r) return null;
  return {
    serie: String((r.series && r.series.label) || ''),
    ultimoValor: r.lastVal,
    umbral: r.threshold,
    dias: r.superado || r.yaCruzo ? 0 : r.dias,
    superado: Boolean(r.superado),
    estable: Boolean(r.estable),
    pendientePorDia: r1(r.slope * 1000) !== null ? Math.round(r.slope * 1000) / 1000 : null,
    r2: r1(r.r2 * 100) !== null ? Math.round(r.r2 * 100) : null,
    puntos: Array.isArray(r.pts) ? r.pts.length : 0,
    diasDesdeUltimaMedicion: r.antiguedad
  };
}

/** Envuelve el lector con caché (por ruta y consulta) para no repetir lecturas en una pregunta. */
export function crearLectorConCache(lector, { ttlMs = 120000, ahora = () => Date.now() } = {}) {
  const cache = new Map();
  const memo = (clave, fn) => {
    const hit = cache.get(clave);
    if (hit && ahora() - hit.t < ttlMs) return hit.p;
    const p = Promise.resolve().then(fn).catch(() => null);
    cache.set(clave, { t: ahora(), p });
    return p;
  };
  return {
    get: (ruta) => memo(`g:${ruta}`, () => lector.get(ruta)),
    queryEq: (nodo, campo, valor) => memo(`q:${nodo}:${campo}:${valor}`, () => (lector.queryEq ? lector.queryEq(nodo, campo, valor) : null)),
    queryRange: (ruta, o = {}) => memo(`r:${ruta}:${JSON.stringify(o)}`, () => (lector.queryRange ? lector.queryRange(ruta, o) : lector.get(ruta))),
    limpiar: () => cache.clear()
  };
}

// ---------------------------------------------------------------------------
// Catálogo en formato OpenAI `tools` (descripciones cortas: cuidan los tokens).
// ---------------------------------------------------------------------------
const obj = (properties = {}, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const fn = (name, description, parameters = obj()) => ({ type: 'function', function: { name, description, parameters } });
const MH = { type: 'string', description: 'Código MH, ej. MH2709' };

export const HERRAMIENTAS_LECTURA = [
  fn('resumenEquipo', 'Ficha 360° de un equipo MH igual al Centro 360°: área, ciclo, hallazgos activos, SAP, última vibración vs límites ISO 20816 del equipo, aceite, índice de salud con los factores que lo bajaron, RUL (días) y dictamen (INTERVENIR/SEGUIMIENTO/MONITOREO) con los factores que subieron el riesgo, comportamiento anómalo Dynamox (aunque no cruce ISO), último diagnóstico espectral.', obj({ mh: MH }, ['mh'])),
  fn('aceiteEquipo', 'Última muestra de aceite por componente de un MH: cada variable con su límite y % del límite (ISO 4406, Fe, Si, agua, viscosidad).', obj({ mh: MH }, ['mh'])),
  fn('equiposFueraDeCiclo', 'Equipos con ciclo vencido con la regla de Control de Ciclos (28 d o cycleDays; Stand By excluido). Total y lista ordenada por días.', obj({ area: { type: 'string', description: 'Área opcional' } })),
  fn('hallazgosAbiertos', 'Hallazgos abiertos (no cerrados) filtrables por MH, área, severidad (CRITICO/ALERTA/PRECAUCION) o texto; incluye próximo seguimiento.', obj({ mh: MH, area: { type: 'string' }, severidad: { type: 'string' }, texto: { type: 'string' } })),
  fn('controlSap', 'Cruce Ciclos vs SAP de una semana PMS (igual a la pestaña Cruce de Control SAP): OK, falta NOTI, falta CTEC/anexo, revisar respaldo, no medido, fuera de 28 d.', obj({ semana: { type: 'string', description: 'Ej. PMS51; vacío = semana actual' }, mh: MH })),
  fn('dynamox', 'Sensores Dynamox: resumen global (sensores, equipos, sin gateway, ≥30 d sin descarga) o detalle de un MH.', obj({ mh: MH })),
  fn('paradas', 'Detenciones de Paradas en un rango: total, imprevistas, catastróficas, sin aviso previo, horas; filtra por MH.', obj({ desde: { type: 'string', description: 'YYYY-MM-DD; vacío = 90 días' }, hasta: { type: 'string' }, mh: MH })),
  fn('confiabilidad', 'Bad Actors (top equipos con más fallas y modo principal) y MTBF por familia, igual al módulo Confiabilidad.', obj({ dias: { type: 'number', description: 'Ventana en días (365 por defecto)' }, area: { type: 'string' } })),
  fn('fichaTecnica', 'Ficha técnica del equipo (motor, reductor, rodamientos) y frecuencias de falla de sus rodamientos (BPFO/BPFI/BSF/FTF en Hz).', obj({ mh: MH }, ['mh'])),
  fn('frecuenciasRodamiento', 'Calcula BPFO, BPFI, BSF y FTF (Hz) de un rodamiento por código y rpm, con la base NTN de la Biblioteca.', obj({ codigo: { type: 'string', description: 'Ej. 22222, 6316' }, rpm: { type: 'number' } }, ['codigo', 'rpm'])),
  fn('buscarEquipos', 'Busca equipos por código, número, área o descripción (ej. "chancador", "2709", "correa").', obj({ texto: { type: 'string' } }, ['texto'])),
  fn('kpisPlanta', 'KPI del portal (ciclos, hallazgos, Dynamox, SAP) calculados por la suite, con hora de cálculo.'),
  fn('pendientesHoy', 'Lo pendiente del turno y la ronda priorizada: seguimientos de hallazgos vencidos, críticos abiertos, RUL corto, comportamiento anómalo Dynamox, fuera de ciclo, SAP sin NOTI/CTEC. Úsala para "¿qué tengo pendiente?", "prioriza mi ronda" o "resumen del turno".', obj({ area: { type: 'string' } }))
];

/**
 * Crea las herramientas de lectura sobre un lector RTDB de solo lectura.
 * @param {{get(ruta), queryEq?(nodo,campo,valor), queryRange?(ruta,opts)}} lector
 * @param {{ahora?: () => number, cargarRodamientos?: () => Promise<Array>}} [opciones]
 */
export function crearHerramientasLectura(lector, { ahora = () => Date.now(), cargarRodamientos = null } = {}) {
  if (!lector || typeof lector.get !== 'function') throw new Error('Se requiere un lector de solo lectura con get(ruta).');
  const L = crearLectorConCache(lector, { ahora });
  const store = { read: (p) => L.get(p), queryRange: (p, o) => L.queryRange(p, o) };
  const valores = (x) => (Array.isArray(x) ? x : Object.values(x || {})).filter((v) => v && typeof v === 'object');
  // Lectura en vivo del nodo completo: los activos salen de la misma lectura (como la consulta en vivo de los módulos).
  const hallazgosTodos = async () => {
    const raw = (await L.get(RUTA.hallazgos)) || {};
    const activos = Object.fromEntries(Object.entries(raw).filter(([, h]) => h && String(h.estado || '').toUpperCase() === ESTADO_HALLAZGO_ACTIVO));
    return fusionarHallazgos(raw, activos);
  };
  const hoy = () => hoySantiagoIso(new Date(ahora()));

  async function datosEquipo(mh) {
    const dynQueries = [L.queryEq(RUTA.dynLecturas, 'equipo', mh), ...variantesCodigoEquipo(mh).map((v) => L.queryEq(RUTA.dynLecturas, 'tagEquipo', v))];
    const [asset, cicloCfg, vibRaw, dynParts, oilRaw, oilV2Raw, rulRaw, sapV2Raw, sensoresRaw, hTodos, detRaw, predRaw, intervRaw] = await Promise.all([
      L.get(`${RUTA.activos}/${mh}`),
      L.get(`${RUTA.ciclosConfig}/${mh}`),
      L.get(`${RUTA.medicionesTag}/${mh}`),
      Promise.all(dynQueries),
      L.get(`${RUTA.aceite}/${mh}`),
      L.queryEq(RUTA.aceiteV2, 'mh', mh),
      L.get(`${RUTA.rufRul}/${mh}`),
      L.queryEq(RUTA.sapV2, 'tagEquipo', mh),
      L.get(RUTA.sensores),
      hallazgosTodos(),
      L.get(RUTA.paradas),
      // Rango P10/P50/P90 del análisis nocturno (si falla la lectura, sigue sin rango).
      Promise.resolve().then(() => L.get(`${RUTA.predictivos}/${mh}`)).catch(() => null),
      // Intervenciones técnicas (cambios de componente/aceite) para reiniciar línea base y RUL.
      Promise.resolve().then(() => L.get(`${RUTA.fichas}/intervenciones/${mh}`)).catch(() => null)
    ]);
    let sapTodas = [];
    if (!sapV2Raw || !Object.keys(sapV2Raw).length) sapTodas = valores(await L.get(RUTA.sapLegacy));
    return ensamblarDatosEquipo360(mh, {
      activos: asset ? { [mh]: asset } : {},
      cicloCfg, vibRaw, dynRaw: Object.assign({}, ...(dynParts || []).map((p) => p || {})), oilRaw, oilV2Raw, rulRaw, sapV2Raw,
      sensoresRaw, hallazgosTodos: hTodos, sapTodas, detencionesRaw: detRaw || {}, predRaw, intervRaw
    }, { ahora: ahora() });
  }

  const impl = {
    /** @param {{mh?: string}} [a] */
    async resumenEquipo({ mh } = {}) {
      const eq = normalizarMhPancha(mh);
      if (!eq) return { error: 'Código MH inválido. Usa el formato MH2709.' };
      const d = await datosEquipo(eq);
      const ev = evaluarEquipo360(d, { ahora: ahora() });
      const asset = d.asset || {};
      const sinDatos = !d.asset && !d.vibRecords.length && !d.hallazgos.length && !d.sapOrders.length && !Object.keys(d.oilComponents || {}).length;
      const bitacora = valores(asset.bitacora).slice(-3).map((b) => ({ fecha: String(b.fecha || b.fechaISO || '').slice(0, 10), texto: String(b.texto || b.fallaDetectada || b.nota || '').slice(0, 140) }));
      // Orden por importancia (si algo se recorta, es lo del final): RUL, ISO,
      // dictamen, anomalía y «por qué» primero; compactarResumenEquipo cuida el tope.
      return compactarResumenEquipo({
        mh: eq,
        encontrado: !sinDatos,
        area: asset.area || '',
        descripcion: asset.descripcion || asset.nombre || '',
        criticidad: asset.criticidad || '',
        rul: {
          diasMinimo: fin(ev.rul.diasGanador),
          // Rango del análisis nocturno hasta zona D (mismo texto que el Centro 360°); null = no hay, vale calcularRul.
          rangoZonaD: ev.rul.rango ? { ...ev.rul.rango, texto: textoRangoRul(ev.rul.rango) } : null,
          vibracion: rulCompacto(ev.rul.vibracion), aceite: rulCompacto(ev.rul.aceite)
        },
        vibracion: {
          zonaIso: ev.vibracion.evalVibIso.zona, nivel: ev.vibracion.nivel,
          limites: { ab: ev.limites.ab, bc: ev.limites.bc, cd: ev.limites.cd, norma: ev.limites.norma },
          ultimaMedicion: ev.vibracion.lastVib ? String(ev.vibracion.lastVib.fecha || '').slice(0, 10) : null,
          registros: ev.vibracion.totalRegistros,
          maxMmS: ev.vibracion.maxVib, maxTempC: ev.vibracion.maxTemp, maxCf: ev.vibracion.maxCf
        },
        dictamen: { codigo: ev.decision.codigo, titulo: ev.decision.titulo, frase: ev.decision.frase, factoresRiesgo: (ev.decision.factores || []).map((f) => `${f.fuente}: ${f.motivo} (${f.nivel === 'INTERVENIR' ? 'intervenir' : 'seguimiento'})`), razones: (ev.decision.razones || []).slice(0, 5) },
        // Fase 4: «comportamiento anómalo desde dd-mm-aaaa … sin cruzar ISO todavía» (null = sin anomalía vigente).
        comportamientoAnomalo: anomaliaResumen(ev.anomalia),
        // «Por qué»: factores que bajaron el índice (mismos que el Centro 360°), en texto corto.
        indiceSalud: { valor: ev.salud.indice, banda: ev.salud.banda, limitante: ev.salud.limitante || '', factores: (ev.salud.factores || []).map((f) => `${f.factor} ${f.puntos}: ${f.detalle}`) },
        hallazgosActivos: { total: ev.hallazgos.activos.length, criticos: ev.hallazgos.criticos.length, lista: ev.hallazgos.activos.map(hallazgoCompacto).sort(ordenarHallazgos).slice(0, 5) },
        aceite: { nivel: ev.aceite.nivel, componentes: ev.aceite.componentes, ultimaMuestra: ev.aceite.lastOilDate || null, variablesAltas: ev.aceite.oilSummaryParts.slice(0, 6) },
        sap: { total: ev.sap.total, pendientesOReprogramadas: ev.sap.pendientes.length, notiSinAdjunto: ev.sap.notiSinAdjunto.length },
        ciclo: { cycleDays: ev.ciclo.cycleDays, diasSinMedir: d.diasSinMedir },
        dynamox: { sensores: d.dynamox.sensores.length, lecturasConValores: d.dynamox.conValores },
        detencionesRegistradas: d.detenciones.length,
        ultimoDiagnosticoEspectral: asset.ultimoDiagnosticoIa || null,
        bitacoraEspectral: bitacora,
        enlace: `centro-operaciones.html?mh=${eq}`,
        fuente: 'Centro 360° (centro-360-core)'
      });
    },

    /** @param {{mh?: string}} [a] */
    async aceiteEquipo({ mh } = {}) {
      const eq = normalizarMhPancha(mh);
      if (!eq) return { error: 'Código MH inválido.' };
      const d = await datosEquipo(eq);
      const comps = Object.values(d.oilComponents || {}).filter((c) => c && Array.isArray(c.samples) && c.samples.length);
      if (!comps.length) return { fuente: 'Análisis de aceite', mh: eq, componentes: [], nota: 'Sin muestras de aceite cargadas para este equipo.' };
      return {
        fuente: 'Análisis de aceite (mismos límites que Centro 360°)',
        mh: eq,
        componentes: comps.slice(0, 6).map((c) => {
          const s = c.samples[c.samples.length - 1];
          const vars = (c.variables || []).map((v) => {
            const val = parseNum(s.values && s.values[v.key]);
            if (val === null) return null;
            const realLim = parseNum(v.limit);
            const lim = realLim && realLim > 0 ? realLim : limiteDefectoSerie({ source: 'oil', label: v.name, limit: realLim }, 7.1);
            return { variable: v.name, valor: val, limite: lim, pctLimite: lim > 0 ? Math.round((val / lim) * 100) : null };
          }).filter(Boolean).sort((a, b) => (b.pctLimite || 0) - (a.pctLimite || 0));
          return { componente: c.id || c.sheetName || '', muestras: c.samples.length, ultimaMuestra: String(s.fecha || '').slice(0, 10), variables: vars.slice(0, 10) };
        })
      };
    },

    async equiposFueraDeCiclo({ area = '' } = {}) {
      const fuentes = await leerFuentesCiclos(store, { ahoraMs: ahora() });
      const r = calcularFueraDeCiclo(fuentes, { area, fecha: hoy() });
      return {
        fuente: 'Control de Ciclos (ciclos-indice)',
        fechaReferencia: r.fechaReferencia, area: r.area,
        totalUniverso: r.totalUniverso, fueraDeCiclo: r.totalFueraDeCiclo, sinMedicion: r.sinMedicion, standBy: r.fueraLinea, enCiclo: r.enCiclo,
        equipos: r.equipos.slice(0, 15)
      };
    },

    async hallazgosAbiertos({ mh = '', area = '', severidad = '', texto = '' } = {}) {
      const eq = mh ? normalizarMhPancha(mh) : '';
      const ar = String(area || '').trim().toUpperCase();
      const sev = severidad ? normalizarSeveridadHallazgo(severidad) : '';
      const t = String(texto || '').trim().toLowerCase();
      const lista = (await hallazgosTodos()).filter((h) => h && esHallazgoAbierto(h)).map(hallazgoCompacto)
        .filter((h) => (!eq || h.mh === eq) && (!ar || String(h.area).toUpperCase() === ar) && (!sev || h.severidad === sev)
          && (!t || `${h.descripcion} ${h.componente} ${h.tecnica}`.toLowerCase().includes(t)))
        .sort(ordenarHallazgos);
      const porSeveridad = lista.reduce((acc, h) => { acc[h.severidad] = (acc[h.severidad] || 0) + 1; return acc; }, {});
      const hoyIso = hoy();
      return {
        fuente: 'Hallazgos (abiertos = no resueltos/cerrados/descartados)',
        total: lista.length,
        porSeveridad,
        seguimientoVencido: lista.filter((h) => h.proximoSeguimiento && h.proximoSeguimiento <= hoyIso).length,
        lista: lista.slice(0, 15)
      };
    },

    async controlSap({ semana = '', mh = '' } = {}) {
      const sem = String(semana || '').trim().toUpperCase() || semanaPmsActiva(new Date(ahora()));
      const [ciclosRaw, sapRaw, activos] = await Promise.all([
        L.queryRange(RUTA.ciclosV2, { orderBy: '$key', limitToLast: 800 }),
        L.queryRange(RUTA.sapV2, { orderBy: '$key', limitToLast: 600 }),
        L.get(RUTA.activos)
      ]);
      let ciclos = valores(ciclosRaw);
      if (!ciclos.length) ciclos = valores(await L.get(RUTA.ciclosLegacy));
      let ordenes = valores(sapRaw);
      if (!ordenes.length) ordenes = valores(await L.get(RUTA.sapLegacy));
      const res = cruzarCiclosSap(ciclos, ordenes, sem, { activosCriticos: activos || {}, cicloDiasDefecto: 28 });
      const eq = mh ? normalizarMhPancha(mh) : '';
      const items = (res.items || []).filter((i) => !eq || i.mh === eq);
      return {
        fuente: 'Control SAP · Cruce Ciclos vs SAP (cruzarCiclosSap)',
        semana: res.semana,
        conteos: res.conteos,
        cumplimiento: res.resumenCumplimiento,
        pendientes: items.filter((i) => i.estadoCruce !== 'OK').slice(0, 15).map((i) => ({ mh: i.mh, area: i.area, estado: i.estadoCruce, detalle: String(i.detalleEstado || i.etiquetaEstado || '').slice(0, 90), oms: (i.omsSap || []).slice(0, 3), diasDesdeUltimaMedicion: i.diasDesdeUltimaMedicion }))
      };
    },

    async dynamox({ mh = '' } = {}) {
      const raw = (await L.get(RUTA.sensores)) || {};
      const eq = mh ? normalizarMhPancha(mh) : '';
      if (eq) {
        const sens = sensoresDynamoxDeEquipo(raw, eq, new Date(`${hoy()}T12:00:00`));
        return {
          fuente: 'Dynamox (dynamox-core)', mh: eq, sensores: sens.length,
          lista: sens.slice(0, 10).map((s) => ({ id: s.idSensor, punto: s.puntoMedicion || '', conexion: s.estadoConexion || '', gateway: s.gatewayAsociado || '', ultimaDescarga: s.fechaUltimaDescarga || null, diasSinDescarga: s.diasTranscurridos ?? null, estado: (s.sync && s.sync.label) || '', bateria: s.nivelBateria ?? null }))
        };
      }
      return { fuente: 'Dynamox (dynamox-core)', ...calcularDynamox(raw, { ahora: new Date(ahora()) }) };
    },

    async paradas({ desde = '', hasta = '', mh = '' } = {}) {
      const hoyIso = hoy();
      const d0 = /^\d{4}-\d{2}-\d{2}$/.test(desde) ? desde : restarDiasIso(hoyIso, 90);
      const d1 = /^\d{4}-\d{2}-\d{2}$/.test(hasta) ? hasta : '9999-12-31';
      const [det, hall] = await Promise.all([L.get(RUTA.paradas), hallazgosTodos()]);
      const eq = mh ? normalizarMhPancha(mh) : '';
      const base = eq ? Object.fromEntries(Object.entries(det || {}).filter(([, v]) => v && normalizarCodigoEquipo(v.mh) === eq)) : (det || {});
      const r = resumirDetenciones(base, { desde: d0, hasta: d1, hallazgos: hall });
      return {
        fuente: 'Paradas (resumirDetenciones)', desde: d0, hasta: d1 === '9999-12-31' ? hoyIso : d1, mh: eq || null,
        total: r.total, planificadas: r.planificadas, imprevistas: r.imprevistas, catastroficas: r.catastroficas,
        sinAvisoPrevio: r.sinAvisoPrevio, horasImprevistas: r.horasImprevistas, pctSinAvisoPrevio: r.pctSinAvisoPrevio,
        ultimas: r.lista.slice(0, 8).map((x) => ({ fecha: x.fecha, mh: x.mh, tipo: x.tipo || (x.imprevista ? 'IMPREVISTA' : 'PLANIFICADA'), horas: x.horas, causa: String(x.causa || x.motivo || x.descripcion || '').slice(0, 100), alertaPrevia: x.alertaPrevia }))
      };
    },

    async confiabilidad({ dias = 365, area = '' } = {}) {
      const ventana = Number(dias) > 0 ? Number(dias) : 365;
      const hoyIso = hoy();
      const desde = restarDiasIso(hoyIso, ventana);
      const ar = String(area || '').trim().toUpperCase() || 'TODAS';
      const [hall, activos, det] = await Promise.all([hallazgosTodos(), L.get(RUTA.activos), L.get(RUTA.paradas)]);
      const act = activos || {};
      const filtrados = hall.filter((h) => h && !(h.fechaDeteccion && String(h.fechaDeteccion).slice(0, 10) < desde) && (ar === 'TODAS' || String(h.area || '').toUpperCase() === ar));
      const detenciones = listaDetenciones(det || {}, { desde, hasta: hoyIso }).filter((x) => ar === 'TODAS' || String((act[x.mh] && act[x.mh].area) || x.area || '').toUpperCase() === ar);
      const bad = calcularBadActors(filtrados, act, { detenciones });
      const mtbf = calcularMtbfPorFamilia(filtrados, act, ventana, { area: ar, detenciones, hoy: hoyIso });
      return {
        fuente: 'Confiabilidad (calcularBadActors / calcularMtbfPorFamilia)', ventanaDias: ventana, area: ar,
        badActors: bad.topEquipos.slice(0, 10),
        paretoModosFalla: bad.paretoModosFalla.slice(0, 6),
        mtbfPorFamilia: mtbf.slice(0, 8)
      };
    },

    /** @param {{mh?: string}} [a] */
    async fichaTecnica({ mh } = {}) {
      const eq = normalizarMhPancha(mh);
      if (!eq) return { error: 'Código MH inválido.' };
      const f = await L.get(`${RUTA.fichas}/${eq}`);
      if (!f) return { fuente: 'Fichas de equipo', mh: eq, encontrada: false };
      const base = typeof cargarRodamientos === 'function' ? await cargarRodamientos().catch(() => []) : [];
      const rpmMotor = f.motor && f.motor.rpm;
      const rod = (Array.isArray(f.rodamientos) ? f.rodamientos : Object.values(f.rodamientos || {})).slice(0, 8).map((r) => ({
        punto: r.punto || '', codigo: r.codigo || '', rpm: r.rpm || rpmMotor || null,
        frecuencias: r.codigo && base.length ? frecuenciasRodamiento(r.codigo, r.rpm || rpmMotor, base) : null
      }));
      return { fuente: 'Fichas de equipo', mh: eq, encontrada: true, resumen: resumenFicha(f), motor: f.motor || null, reductor: f.reductor || null, rodamientos: rod };
    },

    async frecuenciasRodamiento({ codigo = '', rpm = 0 } = {}) {
      const base = typeof cargarRodamientos === 'function' ? await cargarRodamientos().catch(() => []) : [];
      if (!base.length) return { error: 'La base de rodamientos no está disponible.' };
      const r = frecuenciasRodamiento(codigo, rpm, base);
      return r ? { fuente: 'Biblioteca · NTN Formulas to Calculate Bearing Frequencies', rpm: Number(rpm) || null, ...r } : { error: 'Código de rodamiento inválido.' };
    },

    async buscarEquipos({ texto = '' } = {}) {
      const { construirIndiceEquipos, buscarEquipos } = await import('./buscador-equipos.js?v=2027-01-01v1');
      const [activos, resumen] = await Promise.all([L.get(RUTA.activos), L.get(RUTA.equiposResumen)]);
      const indice = construirIndiceEquipos({ activos: activos || {}, equiposResumen: resumen || {}, catalogo: CONFIG_PLANTA.areaPorEquipo || {} });
      return { fuente: 'Buscador de equipos', resultados: buscarEquipos(indice, texto, 10) };
    },

    async kpisPlanta() {
      const k = (await L.get(RUTA.kpis)) || {};
      return { fuente: 'kpis_portal_v1 (calculado por la suite)', ...k };
    },

    async pendientesHoy({ area = '' } = {}) {
      const hoyIso = hoy();
      const ar = String(area || '').trim().toUpperCase();
      const [ciclo, hall, sap, pred, dyn] = await Promise.all([
        impl.equiposFueraDeCiclo({ area }).catch(() => null),
        impl.hallazgosAbiertos({ area }).catch(() => null),
        impl.controlSap({}).catch(() => null),
        L.get(RUTA.predictivos),
        impl.dynamox({}).catch(() => null)
      ]);
      const todosHall = (await hallazgosTodos()).filter((h) => h && esHallazgoAbierto(h)).map(hallazgoCompacto)
        .filter((h) => !ar || String(h.area).toUpperCase() === ar);
      const vencidos = todosHall.filter((h) => h.proximoSeguimiento && h.proximoSeguimiento <= hoyIso).sort(ordenarHallazgos);
      const rulCorto = Object.entries(pred || {}).map(([mh, p]) => ({ mh, r: rulDePrediccion(p) }))
        .filter((x) => x.r && x.r.dias <= 30).sort((a, b) => a.r.dias - b.r.dias)
        .map((x) => ({ mh: x.mh, rulDias: x.r.dias, superado: x.r.superado, firme: x.r.firme }));
      const anomalos = Object.entries(pred || {}).map(([mh, p]) => ({ mh, a: anomaliaDePrediccion(p, { ahora: ahora() }) }))
        .filter((x) => x.a).sort((a, b) => b.a.score - a.a.score)
        .map((x) => ({ mh: x.mh, ...anomaliaResumen(x.a) }));
      // Ronda: un puntaje por equipo con el motivo más fuerte primero.
      const ronda = new Map();
      const sumar = (mh, pts, motivo) => {
        if (!mh) return;
        const e = ronda.get(mh) || { mh, puntaje: 0, motivos: [] };
        e.puntaje += pts;
        e.motivos.push(motivo);
        ronda.set(mh, e);
      };
      vencidos.forEach((h) => sumar(h.mh, h.severidad === 'CRITICO' ? 100 : (h.severidad === 'ALERTA' ? 70 : 40), `seguimiento ${h.severidad} vencido (${h.proximoSeguimiento})`));
      todosHall.filter((h) => h.severidad === 'CRITICO' && !vencidos.includes(h)).forEach((h) => sumar(h.mh, 60, 'hallazgo CRÍTICO abierto'));
      anomalos.forEach((x) => sumar(x.mh, x.cruzaIso ? 55 : 35, x.texto));
      rulCorto.forEach((x) => sumar(x.mh, x.superado || x.rulDias <= 7 ? 90 : 50, x.superado ? 'límite C/D superado' : `RUL ${x.rulDias} d`));
      (ciclo && ciclo.equipos ? ciclo.equipos : []).slice(0, 15).forEach((e) => sumar(e.mh, Math.min(45, 20 + (Number(e.diasTranscurridos) || 0) - (Number(e.cycleDays) || 28)), `fuera de ciclo (${e.diasTranscurridos} d)`));
      const rondaSugerida = Array.from(ronda.values()).sort((a, b) => b.puntaje - a.puntaje).slice(0, 12);
      return {
        fuente: 'Hallazgos, Ciclos, Control SAP, análisis predictivo nocturno y Dynamox',
        fecha: hoyIso,
        seguimientosVencidos: { total: vencidos.length, lista: vencidos.slice(0, 8) },
        hallazgosAbiertos: hall ? { total: hall.total, porSeveridad: hall.porSeveridad } : null,
        rulCorto: rulCorto.slice(0, 8),
        comportamientoAnomalo: anomalos.slice(0, 8),
        fueraDeCiclo: ciclo ? { total: ciclo.fueraDeCiclo, top: ciclo.equipos.slice(0, 8) } : null,
        sapSemana: sap ? { semana: sap.semana, faltaNoti: sap.conteos.FALTA_NOTI, faltaCtecAnexo: sap.conteos.FALTA_CTEC_ANEXO, revisarRespaldo: sap.conteos.REVISAR_RESPALDO } : null,
        dynamoxSinDescarga30d: dyn ? dyn.criticos30d : null,
        rondaSugerida
      };
    }
  };

  return {
    herramientas: HERRAMIENTAS_LECTURA,
    nombres: HERRAMIENTAS_LECTURA.map((t) => t.function.name),
    async ejecutar(nombre, args = {}) {
      const f = impl[nombre];
      if (!f) return { error: `Herramienta desconocida: ${nombre}` };
      try {
        return await f(args && typeof args === 'object' ? args : {});
      } catch (err) {
        return { error: `No pude leer los datos (${String((err && err.message) || err).slice(0, 120)}).` };
      }
    }
  };
}
