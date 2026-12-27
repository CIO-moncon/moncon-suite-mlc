// @ts-check
// ============================================================================
// js/confiabilidad-core.js — Motor puro de Confiabilidad, Bad Actors y ROI
// ----------------------------------------------------------------------------
// Calcula en código determinista (sin costo externo):
//   - Pareto de Bad Actors y Modos de Falla ISO 14224
//   - MTBF aproximado por familia de equipos
//   - ROI / Valor MONCON de Fallas Evitadas + Lead Time P-F promedio
//   - Salud Tribológica por área (ISO 4406 / desgaste / contaminación)
// ============================================================================

import { esHallazgoAbierto } from './umbrales-norma.js?v=2026-12-26r31';

export const TARIFAS_HORA_DEFECTO = {
  default: 4500,
  'AREA 51': 8500,
  'AREA 52': 8500,
  'AREA 53': 6500,
  'AREA 54': 5500,
  'AREA 55': 5000,
  'AREA 61': 6000,
  'AREA 82': 7000,
  'AREA 84': 5500
};

function norm(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Familia del equipo por su descripción (Chancadores, Bombas, …; 'Otros' si no calza).
 * @param {string} [descripcion]
 * @param {string} [componente]
 * @param {string} [area]
 * @returns {string}
 */
export function clasificarFamiliaEquipo(descripcion = '', componente = '', area = '') {
  const t = norm(`${descripcion} ${componente} ${area}`);
  if (/hpgr|molino|sag|bolas/.test(t)) return 'Molinos / HPGR';
  if (/chancad|triturad|cono|mandibula/.test(t)) return 'Chancadores';
  if (/correa|faja|alimentad|apilad|polea/.test(t)) return 'Correas / Alimentadores';
  if (/harner|criba|zarand/.test(t)) return 'Harneros';
  if (/bomba|hidrocicl/.test(t)) return 'Bombas';
  if (/reductor|engran|caja|transmis|tambor/.test(t)) return 'Reductores / Transmisión';
  if (/ssee|litr|lidb|sept|tablero|transformad|electric|breaker|cable/.test(t)) return 'Sistemas Eléctricos';
  if (/ventilad|colector|soplad|extractor/.test(t)) return 'Ventiladores / Colectores';
  return 'Otros';
}

/**
 * Modo de falla ISO 14224 del hallazgo (su `modoFalla` o inferido del texto).
 * @param {Moncon.Hallazgo} [hallazgo]
 * @returns {string}
 */
export function inferirModoFallaIso14224(hallazgo = {}) {
  if (hallazgo && hallazgo.modoFalla && String(hallazgo.modoFalla).trim()) {
    return String(hallazgo.modoFalla).trim();
  }
  const t = norm(`${hallazgo.descripcion || ''} ${hallazgo.componente || ''} ${hallazgo.tecnica || ''}`);
  if (/rodamiento|bpfo|bpfi|descanso|jaula|pista|cojinete/.test(t)) return 'Rodamiento / Descanso';
  if (/desaline|acople|axial/.test(t)) return 'Desalineación';
  if (/desbalance|1x/.test(t)) return 'Desbalanceo';
  if (/soltura|holgura|perno|base|anclaje/.test(t)) return 'Soltura mecánica';
  if (/aceite|lubric|grasa|fuga|viscos|silice|agua|iso\s*4406|particul/.test(t)) return 'Lubricación / Contaminación';
  if (/termograf|punto\s*caliente|fase|empalme|electric|delta\s*t|sobrecalent/.test(t)) return 'Sobrecalentamiento eléctrico';
  if (/engran|gmf|diente|reductor/.test(t)) return 'Engranaje / Transmisión';
  if (/cavitac|flujo|sello|bomba/.test(t)) return 'Cavitación / Flujo';
  if (/sensor|bateria|gateway|dynamox/.test(t)) return 'Instrumentación / Sensor';
  if (/correa|polea|desgaste|polin/.test(t)) return 'Desgaste estructural / Correas';
  return 'Otro';
}

function esCerrado(h) {
  return !esHallazgoAbierto(h);
}

function horasDefectoPorSeveridad(sev) {
  const s = String(sev || '').toUpperCase();
  if (s === 'CRITICA' || s === 'CRITICO' || s === 'A2') return 8;
  if (s === 'ALTA' || s === 'ALERTA' || s === 'A1') return 4;
  return 2;
}

function diasEntre(desdeStr, hastaStr) {
  const d1 = Date.parse(`${String(desdeStr || '').slice(0, 10)}T00:00:00Z`);
  const d2 = Date.parse(`${String(hastaStr || '').slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) return null;
  return Math.max(0, Math.round((d2 - d1) / 86400000));
}

/**
 * Equipos con más hallazgos críticos/alerta y Pareto de modos de falla.
 * @param {Moncon.Hallazgo[]} [hallazgos]
 * @param {Record<string, Moncon.Equipo>} [activos]
 * @param {{area?:string, top?:number, [k:string]:any}} [opciones]
 * @returns {{topEquipos: any[], paretoModosFalla: Array<{modo:string, cantidad:number, pct:number, pctAcumulado:number}>}}
 */
export function calcularBadActors(hallazgos = [], activos = {}, opciones = {}) {
  // opciones.detenciones: detenciones de Paradas (objeto o lista) ya filtradas por la ventana.
  const list = (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || []))
    .filter((h) => h && typeof h === 'object' && /^MH\d{3,6}[A-Z]?$/i.test(String(h.equipo || '').trim()));

  const eqMap = new Map();
  const modoMap = new Map();

  for (const h of list) {
    const mh = String(h.equipo).trim().toUpperCase();
    const modo = inferirModoFallaIso14224(h);
    const area = String(h.area || (activos[mh] && activos[mh].area) || 'PLANTA').toUpperCase();
    const activo = !esCerrado(h);
    const critico = /CRITIC/i.test(String(h.severidad || ''));

    if (!eqMap.has(mh)) {
      eqMap.set(mh, { mh, area, total: 0, activos: 0, criticos: 0, modos: new Map() });
    }
    const e = eqMap.get(mh);
    e.total += 1;
    if (activo) e.activos += 1;
    if (critico) e.criticos += 1;
    e.modos.set(modo, (e.modos.get(modo) || 0) + 1);

    modoMap.set(modo, (modoMap.get(modo) || 0) + 1);
  }

  const dets = Array.isArray(opciones.detenciones) ? opciones.detenciones : Object.values(opciones.detenciones || {});
  for (const d of dets) {
    if (!d || String(d.tipo || '').trim().toUpperCase() === 'PLANIFICADA') continue;
    const mh = mhConf(d.mh);
    if (!mh) continue;
    if (!eqMap.has(mh)) {
      eqMap.set(mh, { mh, area: String((activos[mh] && activos[mh].area) || d.area || 'PLANTA').toUpperCase(), total: 0, activos: 0, criticos: 0, modos: new Map() });
    }
    const e = eqMap.get(mh);
    e.detImprevistas = (e.detImprevistas || 0) + 1;
  }

  const topEquipos = Array.from(eqMap.values())
    .map((e) => {
      const modoPrincipal = Array.from(e.modos.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Otro';
      return {
        mh: e.mh,
        area: e.area,
        total: e.total,
        activos: e.activos,
        criticos: e.criticos,
        detImprevistas: e.detImprevistas || 0,
        modoPrincipal: e.total ? modoPrincipal : 'Detención imprevista (Paradas)'
      };
    })
    // Una detención imprevista es una falla consumada: pesa como un hallazgo más en el orden.
    .sort((a, b) => (b.total + b.detImprevistas) - (a.total + a.detImprevistas) || b.detImprevistas - a.detImprevistas || b.criticos - a.criticos || a.mh.localeCompare(b.mh))
    .slice(0, 10);

  const totalModos = Array.from(modoMap.values()).reduce((a, b) => a + b, 0);
  let acumulado = 0;
  const paretoModosFalla = Array.from(modoMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([modo, cantidad]) => {
      const pct = totalModos > 0 ? Number(((cantidad / totalModos) * 100).toFixed(1)) : 0;
      acumulado = Math.min(100, Number((acumulado + pct).toFixed(1)));
      return { modo, cantidad, pct, pctAcumulado: acumulado };
    });

  return { topEquipos, paretoModosFalla };
}

// ----------------------------------------------------------------------------
// Intervalo medio entre fallas por familia (2026-12-26). Antes contaba cualquier
// hallazgo como falla, daba 730 d con 0 eventos y usaba 365 d en "Todo".
//  - La familia sale SOLO del activo (no del componente del hallazgo).
//  - Falla = hallazgo CRÍTICO/ALTO no descartado ni falsa alarma, o detención
//    imprevista de Paradas; una por equipo y día.
//  - Ventana real: `diasVentana`, o desde la primera falla hasta hoy si es null.
//  - Sin fallas: mtbfDias = null ("> ventana").
// Es tiempo calendario (equipos × días), no tiempo de operación: la UI lo rotula
// "intervalo medio entre fallas".
// ----------------------------------------------------------------------------
const MH_RE_CONF = /^MH\d{3,6}[A-Z]?$/;
function mhConf(raw) {
  const c = String(raw == null ? '' : raw).replace(/\s+/g, '').toUpperCase();
  return MH_RE_CONF.test(c) ? c : '';
}
function sevConf(raw) {
  const s = String(raw || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (s === 'CRITICO' || s === 'CRITICA' || s === 'A2') return 'CRITICO';
  if (s === 'ALERTA' || s === 'ALTA' || s === 'A1') return 'ALERTA';
  return 'OTRO';
}

/**
 * Intervalo medio entre fallas por familia (tiempo calendario; ver comentario arriba).
 * @param {Moncon.Hallazgo[]} [hallazgos]
 * @param {Record<string, Moncon.Equipo>} [activos]
 * @param {number|null} [diasVentana]  null = desde la primera falla hasta hoy
 * @param {{area?:string, detenciones?:Moncon.Detencion[], hoy?:string}} [opciones]
 * @returns {Array<{familia:string, equipos:number, eventos:number, mtbfDias:number|null, diasVentana:number, conParadas:boolean, horasDetenidas:number, mtbfOperacionDias:number|null}>}
 */
export function calcularMtbfPorFamilia(hallazgos = [], activos = {}, diasVentana = 365, opciones = {}) {
  const { area = '', detenciones = [], hoy = new Date().toISOString().slice(0, 10) } = opciones || {};
  const areaFiltro = String(area || '').toUpperCase();
  const familiaDe = (mh) => {
    const act = activos[mh] || {};
    return clasificarFamiliaEquipo(act.descripcion || act.tipo || '', act.nombre || '', '');
  };
  const famEquipos = new Map();
  const agregarEquipo = (mh) => {
    const fam = familiaDe(mh);
    if (!famEquipos.has(fam)) famEquipos.set(fam, new Set());
    famEquipos.get(fam).add(mh);
    return fam;
  };

  for (const [mhRaw, act] of Object.entries(activos || {})) {
    const mh = mhConf(mhRaw);
    if (!mh || !act) continue;
    if (areaFiltro && areaFiltro !== 'TODAS' && String(act.area || '').toUpperCase() !== areaFiltro) continue;
    agregarEquipo(mh);
  }

  const fallas = new Map(); // `${mh}|${dia}` → familia
  let primera = '';
  const registrar = (mh, dia) => {
    if (!mh || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return;
    const fam = agregarEquipo(mh);
    fallas.set(`${mh}|${dia}`, fam);
    if (!primera || dia < primera) primera = dia;
  };

  const list = Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || {});
  for (const h of list) {
    if (!h || typeof h !== 'object') continue;
    const mh = mhConf(h.equipo || h.mh);
    if (!mh) continue;
    const estado = String(h.estado || '').toUpperCase();
    if (estado === 'DESCARTADO' || h.resultadoIntervencion === 'falsa_alarma') continue;
    if (sevConf(h.severidad || h.criticidad) === 'OTRO') continue;
    registrar(mh, String(h.fechaDeteccion || '').slice(0, 10));
  }
  const dets = Array.isArray(detenciones) ? detenciones : Object.values(detenciones || {});
  // Horas detenidas por equipo (planificadas e imprevistas) para el tiempo de operación.
  const horasDetMh = new Map();
  let conParadas = false;
  for (const d of dets) {
    if (!d) continue;
    const mh = mhConf(d.mh);
    if (!mh) continue;
    if (areaFiltro && areaFiltro !== 'TODAS' && activos[mh] && String(activos[mh].area || '').toUpperCase() !== areaFiltro) continue;
    conParadas = true;
    const hd = Math.max(0, Number(d.horas) || 0);
    if (hd) horasDetMh.set(mh, (horasDetMh.get(mh) || 0) + hd);
    if (String(d.tipo || '').toUpperCase() === 'PLANIFICADA') continue;
    registrar(mh, String(d.fecha || '').slice(0, 10));
  }

  const ventanaNum = Number(diasVentana);
  const dias = Number.isFinite(ventanaNum) && ventanaNum > 0
    ? ventanaNum
    : (primera ? Math.max(1, Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${primera}T00:00:00Z`)) / 86400000)) : 365);

  const famEventos = new Map();
  for (const fam of fallas.values()) famEventos.set(fam, (famEventos.get(fam) || 0) + 1);

  return Array.from(famEquipos.entries())
    .map(([familia, setEq]) => {
      const equipos = setEq.size;
      const eventos = famEventos.get(familia) || 0;
      const mtbfDias = eventos > 0 ? Math.round((equipos * dias) / eventos) : null;
      // Tiempo de operación = calendario − horas detenidas registradas en Paradas
      // (cada equipo con tope en la ventana). Solo si hay datos de Paradas.
      let horasDetenidas = 0;
      for (const mh of setEq) horasDetenidas += Math.min(horasDetMh.get(mh) || 0, dias * 24);
      const mtbfOperacionDias = conParadas && eventos > 0
        ? Math.round(((equipos * dias * 24 - horasDetenidas) / 24 / eventos) * 10) / 10
        : null;
      return { familia, equipos, eventos, mtbfDias, diasVentana: dias, conParadas, horasDetenidas: Math.round(horasDetenidas * 10) / 10, mtbfOperacionDias };
    })
    .sort((a, b) => b.eventos - a.eventos || (a.mtbfDias ?? Infinity) - (b.mtbfDias ?? Infinity) || a.familia.localeCompare(b.familia));
}

/**
 * Costo evitado por hallazgos resueltos antes de la falla (horas de detención × tarifa).
 * @param {Moncon.Hallazgo[]} [hallazgos]
 * @param {Record<string, number>} [tarifas]  USD por hora según criticidad
 * @returns {Record<string, any>}
 */
export function calcularRoiFallasEvitadas(hallazgos = [], tarifas = TARIFAS_HORA_DEFECTO) {
  const list = (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || []))
    .filter((h) => h && typeof h === 'object' && /^MH\d{3,6}[A-Z]?$/i.test(String(h.equipo || '').trim()));

  const tar = { ...TARIFAS_HORA_DEFECTO, ...(tarifas || {}) };
  const totalHallazgos = list.length;
  const cerrados = list.filter(esCerrado);
  const tasaCierrePct = totalHallazgos > 0 ? Number(((cerrados.length / totalHallazgos) * 100).toFixed(1)) : 0;

  const casos = [];
  let totalHoras = 0;
  let totalUsd = 0;
  const leadTimes = [];

  for (const h of cerrados) {
    // Sin tildes: "CRÍTICA" es CRITICA (antes no calzaba con /CRITIC/ y no contaba).
    const sev = String(h.severidad || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const esEvitada = h.fallaEvitada === true
      || (h.fallaEvitada !== false && h.resultadoIntervencion !== 'falsa_alarma' && /CRITIC|ALTA|A1|A2/.test(sev));
    if (!esEvitada) continue;

    const area = String(h.area || 'PLANTA').toUpperCase();
    const horasExp = Number(h.horasEvitadas);
    const horasEvitadas = Number.isFinite(horasExp) && horasExp > 0 ? horasExp : horasDefectoPorSeveridad(sev);
    const tarifaHora = Number.isFinite(Number(tar[area])) && Number(tar[area]) > 0
      ? Number(tar[area])
      : (Number(tar.default) || TARIFAS_HORA_DEFECTO.default);
    const ahorroUsd = Math.round(horasEvitadas * tarifaHora);
    const leadTimeDias = diasEntre(h.fechaDeteccion, h.fechaResuelto);
    if (leadTimeDias !== null) leadTimes.push(leadTimeDias);

    totalHoras += horasEvitadas;
    totalUsd += ahorroUsd;

    casos.push({
      id: h.id || '',
      mh: String(h.equipo).trim().toUpperCase(),
      area,
      modoFalla: inferirModoFallaIso14224(h),
      avisoSap: h.aviso || '',
      severidad: sev || 'ALTA',
      fechaDeteccion: h.fechaDeteccion || '',
      fechaResuelto: h.fechaResuelto || '',
      leadTimeDias,
      asFound: h.valorAntes || '',
      asLeft: h.valorDespues || '',
      horasEvitadas,
      tarifaHora,
      ahorroUsd
    });
  }

  casos.sort((a, b) => b.ahorroUsd - a.ahorroUsd || b.horasEvitadas - a.horasEvitadas);
  const leadTimePromedioDias = leadTimes.length
    ? Number((leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length).toFixed(1))
    : 0;

  return {
    totalCasos: casos.length,
    totalHoras,
    totalUsd,
    leadTimePromedioDias,
    tasaCierrePct,
    casos
  };
}

// ----------------------------------------------------------------------------
// Aceite (2026-12-26): las muestras reales de Análisis de Aceite guardan los
// valores en `values.vN`, con el nombre de cada variable en `comp.variables[]`
// (no en `Fe`/`Si`/`agua` sueltos). El agua va en ppm, igual que el resto de la
// suite. Límites: el de la variable (columna "Límites" del Excel: crítico = límite,
// alerta = 95 %), o la referencia por defecto de analisis-aceite.js.
// ----------------------------------------------------------------------------
const VARIABLES_ACEITE = {
  fe: { re: /fierro|hierro|\(fe\)|^fe\b/i, ref: { warn: 70, crit: 100 }, etiqueta: 'Desgaste Fe' },
  si: { re: /silicio|\(si\)|^si\b/i, ref: { warn: 25, crit: 35 }, etiqueta: 'Contaminación Si/Polvo' },
  agua: { re: /agua|h2o|water/i, ref: { warn: 200, crit: 500 }, etiqueta: 'Agua en aceite' }
};

function numAceite(v) {
  if (v === null || v === undefined) return NaN;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  let c = String(v).trim().replace(/\*+$/g, '').replace(/\s*(ppm|%)\s*$/i, '').trim();
  if (!c || /^(\?|-|s\/m|n\/a)/i.test(c)) return NaN;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(c)) c = c.replace(/,/g, '');
  else if (/^\d+,\d+$/.test(c)) c = c.replace(',', '.');
  else if (/^[<>]\s*\d/.test(c)) c = c.replace(/^[<>]\s*/, '');
  const n = Number(c);
  return Number.isFinite(n) ? n : NaN;
}

/** Valor y límites de Fe, Si o agua (ppm) en una muestra, por nombre de variable. */
export function leerVariableAceite(muestra = {}, comp = {}, tipo = 'fe') {
  const def = VARIABLES_ACEITE[tipo];
  if (!def || !muestra) return { valor: NaN, warn: def ? def.ref.warn : NaN, crit: def ? def.ref.crit : NaN };
  const vars = Array.isArray(comp && comp.variables) ? comp.variables : Object.values((comp && comp.variables) || {});
  const v = vars.find((x) => x && def.re.test(`${x.name || ''}${x.sublabel ? ` ${x.sublabel}` : ''}`) && !/aditiv/i.test(String(x.group || '')));
  let valor = NaN;
  let warn = def.ref.warn;
  let crit = def.ref.crit;
  if (v) {
    valor = numAceite(muestra.values && muestra.values[v.key]);
    const lim = numAceite(v.limit);
    if (Number.isFinite(lim) && lim > 0) { crit = lim; warn = Math.round(lim * 0.95 * 10) / 10; }
  }
  // Compatibilidad: muestras antiguas con el valor suelto (agua en % → ppm).
  if (!Number.isFinite(valor)) {
    if (tipo === 'fe') valor = numAceite(muestra.Fe ?? muestra.fe ?? muestra.fePpm);
    else if (tipo === 'si') valor = numAceite(muestra.Si ?? muestra.si ?? muestra.siPpm);
    else {
      const pct = numAceite(muestra.aguaPct);
      valor = Number.isFinite(pct) ? pct * 10000 : numAceite(muestra.aguaPpm ?? muestra.agua ?? muestra.H2O);
    }
  }
  return { valor, warn, crit };
}

function fechaMuestraIso(m) {
  const f = String((m && (m.fecha || m.fechaMuestra)) || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(f)) return f.slice(0, 10);
  const d = f.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (d) return `${d[3].length === 2 ? `20${d[3]}` : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
  return '';
}

/** Muestra más reciente por fecha; sin fechas, la última por posición. */
export function ultimaMuestraPorFecha(samples = []) {
  const list = (Array.isArray(samples) ? samples : Object.values(samples || {})).filter((m) => m && typeof m === 'object');
  if (!list.length) return null;
  let mejor = null;
  let mejorF = '';
  list.forEach((m) => { const f = fechaMuestraIso(m); if (f && f >= mejorF) { mejor = m; mejorF = f; } });
  return mejor || list[list.length - 1];
}

/**
 * Salud del aceite por área a partir de las muestras reales.
 * @param {Record<string, Record<string, Moncon.ComponenteAceite>>} [aceiteRaw]
 * @param {Record<string, Moncon.Equipo>} [activos]
 * @returns {any[]}
 */
export function calcularSaludTribologica(aceiteRaw = {}, activos = {}) {
  const porArea = new Map();

  for (const [mhRaw, comps] of Object.entries(aceiteRaw || {})) {
    const mh = String(mhRaw || '').trim().toUpperCase();
    if (!/^MH\d{3,6}[A-Z]?$/i.test(mh) || !comps || typeof comps !== 'object') continue;
    const area = String((activos[mh] && activos[mh].area) || 'PLANTA').toUpperCase();
    if (!porArea.has(area)) {
      porArea.set(area, { area, criticos: 0, alertas: 0, normales: 0, muestras: 0, alertasClave: new Set() });
    }
    const bucket = porArea.get(area);

    for (const comp of Object.values(comps)) {
      if (!comp || typeof comp !== 'object') continue;
      const samples = Array.isArray(comp.samples) ? comp.samples : Object.values(comp.samples || {});
      if (!samples.length) continue;
      // La más reciente por fecha (no por posición: las muestras de PDF se agregan al final).
      const last = ultimaMuestraPorFecha(samples) || {};
      bucket.muestras += 1;

      const estado = String(last.estado || last.condicion || last.severidad || '').toUpperCase();
      const lecturas = Object.keys(VARIABLES_ACEITE).map((tipo) => ({ tipo, ...leerVariableAceite(last, comp, tipo) }));
      const nivelDe = (l) => (!Number.isFinite(l.valor) ? 0 : (l.valor >= l.crit ? 2 : (l.valor >= l.warn ? 1 : 0)));

      let sev = 'NORMAL';
      if (/CRITIC/.test(estado) || lecturas.some((l) => nivelDe(l) === 2)) {
        sev = 'CRITICO';
      } else if (/ALERT|PRECAUC|ALT/.test(estado) || lecturas.some((l) => nivelDe(l) === 1)) {
        sev = 'ALERTA';
      }

      if (sev === 'CRITICO') bucket.criticos += 1;
      else if (sev === 'ALERTA') bucket.alertas += 1;
      else bucket.normales += 1;

      lecturas.forEach((l) => { if (nivelDe(l) > 0) bucket.alertasClave.add(VARIABLES_ACEITE[l.tipo].etiqueta); });
      if (last.iso4406) bucket.alertasClave.add(`ISO ${last.iso4406}`);
    }
  }

  return Array.from(porArea.values())
    .map((b) => ({
      area: b.area,
      muestras: b.muestras,
      criticos: b.criticos,
      alertas: b.alertas,
      normales: b.normales,
      principalesAlertas: Array.from(b.alertasClave).slice(0, 3)
    }))
    .sort((a, b) => b.criticos - a.criticos || b.alertas - a.alertas || a.area.localeCompare(b.area));
}
