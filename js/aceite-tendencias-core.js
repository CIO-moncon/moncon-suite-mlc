// @ts-check
// ============================================================================
// aceite-tendencias-core.js — Motor de tendencias de aceite por componente
// (módulo puro, sin DOM ni Firebase)
// ----------------------------------------------------------------------------
// Complementa a tribologia-core.js (que evalúa UNA muestra) mirando la
// historia del componente:
//   1. Detecta CAMBIOS DE ACEITE y rellenos: registro (eventos del componente,
//      intervenciones, muestra marcada como línea base, órdenes de Control SAP
//      con «cambio de aceite» — aceite-cambios-sap-core.js), horas de aceite que
//      vuelven a cero, caída conjunta de metales de desgaste, recuperación de
//      aditivos, viscosidad que vuelve al nominal y TAN/oxidación que bajan.
//      Cada criterio suma evidencia; la confianza es la suma acotada a 1.
//   2. Separa la historia en CICLOS DE ACEITE: un cambio reinicia la línea
//      base y la tendencia, sin borrar los ciclos anteriores.
//   3. Límites estadísticos por componente (ASTM D7720): media + 2σ
//      (precaución) y + 3σ (crítico) con atípicos fuera (Hampel); con pocos
//      datos (< 8 muestras) o si la estadística queda sobre el límite
//      absoluto, manda el absoluto (límite del Excel o catálogo).
//   4. Velocidad de cambio en el ciclo vigente: por 100 h de aceite si hay
//      horas, si no por 30 días; se compara con la de ciclos anteriores.
//   5. Modo: desgaste, contaminación (Si/Al polvo, Na/K refrigerante, agua) o
//      degradación (viscosidad, oxidación, TAN/TBN, aditivos), con razones.
//   6. Robustez: unidades de agua (% → ppm), <LD, celdas vacías, atípicos y
//      aviso cuando la viscosidad sugiere compartimentos mezclados.
// Referencias: ASTM D7720-11 (límites estadísticos), ASTM D6224 y D7874
// (criterios de cambio de aceite), ISO 4406 (limpieza). Ver docs/motores-analisis.md.
// ============================================================================

import { identificarVariable, parseLectura, resolverLimiteVariable } from './tribologia-core.js?v=2026-12-31v1';
import { gradoLubricante, textoLubricanteComponente } from './lubricante-grado-core.js?v=2026-12-31m1';
import { cambioSapAplicaAComponente, TOLERANCIA_OM_DIAS } from './aceite-cambios-sap-core.js?v=2026-12-31m1';
import { mediana, hampel, mediaSd, regresionLineal } from './estadistica-robusta-core.js?v=2026-12-31m1';
import { rulRobusto } from './rul-robusto-core.js?v=2026-12-31m1';

const DIA = 86400000;

const METALES_DESGASTE = ['fe', 'cu', 'pb', 'al', 'cr', 'sn', 'ni'];
const ADITIVOS = ['zn', 'p', 'ca', 'mg', 'mo', 'ba'];
const DEGRADACION_ALTA = ['tan', 'oxidacion', 'nitracion', 'sulfatacion'];

/** Mínimo de muestras para usar límites estadísticos (ASTM D7720 recomienda ≥ 10; 8 con poda robusta). */
export const MIN_MUESTRAS_ESTADISTICA = 8;
/** Confianza mínima para declarar un cambio de aceite detectado sin registro. */
export const CONFIANZA_CAMBIO = 0.5;

const NOMBRES = {
  fe: 'Fierro', cu: 'Cobre', pb: 'Plomo', al: 'Aluminio', cr: 'Cromo', sn: 'Estaño', ni: 'Níquel',
  si: 'Silicio', na: 'Sodio', k: 'Potasio', agua: 'Agua', glicol: 'Glicol',
  zn: 'Zinc', p: 'Fósforo', ca: 'Calcio', mg: 'Magnesio', mo: 'Molibdeno', ba: 'Bario',
  tan: 'TAN', tbn: 'TBN', oxidacion: 'Oxidación', nitracion: 'Nitración', sulfatacion: 'Sulfatación',
  visc40: 'Viscosidad 40 °C', visc100: 'Viscosidad 100 °C', visc: 'Viscosidad', pq: 'PQ',
  iso_4: 'ISO >4 µm', iso_6: 'ISO >6 µm', iso_14: 'ISO >14 µm'
};

/**
 * @typedef {Object} MuestraNormalizada
 * @property {number} idx            índice original en comp.samples
 * @property {string} fecha          aaaa-mm-dd
 * @property {number} ms
 * @property {number|null} horasAceite
 * @property {boolean} esLineaBase
 * @property {Record<string, number|null>} v   valor por canon (agua en ppm)
 * @property {Record<string, boolean>} ld      true = bajo límite de detección
 */

/**
 * @typedef {Object} CambioAceite
 * @property {number} idx           índice (en la lista normalizada) de la primera muestra con aceite nuevo
 * @property {string} fecha
 * @property {'cambio'|'relleno'|'filtracion'} tipo
 * @property {number} confianza     0–1
 * @property {'registro'|'detectado'} origen
 * @property {string[]} evidencias
 * @property {'sap'|'manual'} [fuente]   de dónde viene el registro (solo origen registro)
 * @property {string} [om]                N° de OM de Control SAP que lo confirma
 * @property {boolean} [quimica]          la química también muestra el cambio
 */

/**
 * Normaliza fecha a aaaa-mm-dd ('' si no se reconoce).
 * @param {unknown} raw
 * @returns {string}
 */
function fechaIso(raw) {
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

/** @param {string} iso */
const msDe = (iso) => new Date(`${iso}T00:00:00Z`).getTime();

/**
 * Muestras del componente ordenadas por fecha, con valores por canon y agua en ppm.
 * Si dos variables caen en el mismo canon se usa la primera con dato.
 * @param {Moncon.ComponenteAceite} comp
 * @returns {{muestras: MuestraNormalizada[], canones: Record<string, {key:string, v:any, pctAgua:boolean}>}}
 */
export function normalizarComponente(comp) {
  const variables = Array.isArray(comp && comp.variables) ? comp.variables : [];
  const rawSamples = Array.isArray(comp && comp.samples) ? comp.samples : Object.values((comp && comp.samples) || {});
  /** @type {Record<string, {key:string, v:any, pctAgua:boolean}>} */
  const canones = {};
  variables.forEach((v) => {
    if (!v || !v.key) return;
    const id = identificarVariable(v);
    if (id.categoria === 'otra' || canones[id.canon]) return;
    canones[id.canon] = { key: v.key, v, pctAgua: id.esPorcentajeAgua };
  });
  /** @type {MuestraNormalizada[]} */
  const muestras = [];
  rawSamples.forEach((s, idx) => {
    if (!s || typeof s !== 'object') return;
    const fecha = fechaIso(s.fecha);
    if (!fecha) return;
    /** @type {Record<string, number|null>} */
    const v = {};
    /** @type {Record<string, boolean>} */
    const ld = {};
    Object.entries(canones).forEach(([canon, c]) => {
      const lec = parseLectura(s.values ? s.values[c.key] : undefined);
      let val = lec.value;
      // Agua en %: se lleva a ppm (1 % = 10 000 ppm). Si la columna no dice % pero
      // el valor es < 1 con otros > 50, también es %.
      if (val !== null && canon === 'agua' && (c.pctAgua || (val > 0 && val < 1 && /%/.test(String(s.values[c.key]))))) val = Math.round(val * 10000);
      v[canon] = val;
      ld[canon] = lec.belowDetection;
    });
    const h = parseLectura(s.horasAceite).value;
    muestras.push({ idx, fecha, ms: msDe(fecha), horasAceite: h !== null && h >= 0 ? h : null, esLineaBase: Boolean(s.esLineaBase), v, ld });
  });
  muestras.sort((a, b) => a.ms - b.ms || a.idx - b.idx);
  return { muestras, canones };
}

/**
 * @typedef {Object} NominalViscosidad
 * @property {number|null} valor     cSt
 * @property {40|100} temp           temperatura a la que vale el nominal
 * @property {'informe'|'historial'|''} fuente
 * @property {string} origen         texto para mostrar: «VG 320 (del informe)» o «nominal estimado por historial (…)»
 * @property {import('./lubricante-grado-core.js').GradoLubricante} grado
 */

/**
 * Viscosidad nominal del componente. Preferencia: grado ISO VG explícito del
 * lubricante del informe > número de la serie del producto > mediana histórica.
 * SAE: no se inventa un VG; si las muestras traen viscosidad a 100 °C se usa el
 * centro de la banda SAE J300/J306 a 100 °C, si no la mediana histórica.
 * ATF y grasa: mediana histórica.
 * @param {Moncon.ComponenteAceite} comp
 * @param {MuestraNormalizada[]} muestras
 * @returns {NominalViscosidad}
 */
export function viscosidadNominal(comp, muestras) {
  const grado = gradoLubricante(textoLubricanteComponente(comp));
  if (grado.vg !== null) return { valor: grado.vg, temp: 40, fuente: 'informe', origen: `VG ${grado.vg} (del informe)`, grado };
  const v40 = /** @type {number[]} */ (muestras.map((m) => m.v.visc40 ?? m.v.visc ?? null).filter((x) => x !== null));
  const v100 = /** @type {number[]} */ (muestras.map((m) => m.v.visc100 ?? null).filter((x) => x !== null));
  if (grado.tipo === 'sae' && grado.banda100 && grado.banda100[1] !== null && v100.length && !v40.length) {
    const [lo, hi] = grado.banda100;
    const c = round((lo + /** @type {number} */ (hi)) / 2, 1);
    return { valor: c, temp: 100, fuente: 'informe', origen: `${grado.etiqueta}: ${nc(lo)}–${nc(/** @type {number} */ (hi))} cSt a 100 °C (del informe)`, grado };
  }
  const usa100 = !v40.length && v100.length > 0;
  const med = mediana(usa100 ? v100 : v40);
  const por = grado.tipo === 'sae' ? `, ${grado.etiqueta} sin grado VG` : (grado.tipo === 'atf' ? ', ATF sin grado VG' : (grado.tipo === 'grasa' ? ', grasa' : ''));
  return {
    valor: med,
    temp: usa100 ? 100 : 40,
    fuente: med === null ? '' : 'historial',
    origen: med === null ? '' : `nominal estimado por historial (mediana ${nc(round(med, 1))} cSt${usa100 ? ' a 100 °C' : ''}${por})`,
    grado
  };
}

/**
 * Cambios de aceite de Control SAP (aceite-cambios-sap-core) que aplican al componente,
 * como registros para detectarCambiosAceite.
 * @param {Moncon.ComponenteAceite} comp
 * @param {Array<import('./aceite-cambios-sap-core.js').CambioSap>} [cambiosSap]
 * @param {number} [nComponentes]
 * @returns {Array<{fecha:string, tipo:'cambio', fuente:'sap', om:string, requiereQuimica:boolean, confianzaSap:'alta'|'media', fechaOrigen:string}>}
 */
export function registrosSapDelComponente(comp, cambiosSap = [], nComponentes = 1) {
  const out = [];
  (cambiosSap || []).forEach((c) => {
    if (!c || !c.fecha) return;
    const r = cambioSapAplicaAComponente(c, comp || {}, nComponentes);
    if (!r.aplica) return;
    out.push({ fecha: c.fecha, tipo: /** @type {'cambio'} */ ('cambio'), fuente: /** @type {'sap'} */ ('sap'), om: c.om, requiereQuimica: r.requiereQuimica, confianzaSap: c.confianza, fechaOrigen: c.fechaOrigen });
  });
  return out;
}

/**
 * Fechas registradas de cambio de aceite o filtración del componente
 * (comp.eventos, intervenciones del equipo filtradas por componente).
 * @param {Moncon.ComponenteAceite} comp
 * @param {Array<{tipo?:string, fecha?:string, componente?:string}>} [intervenciones]
 * @returns {Array<{fecha:string, tipo:'cambio'|'filtracion'}>}
 */
export function cambiosRegistrados(comp, intervenciones = []) {
  const out = [];
  const evs = Array.isArray(comp && comp.eventos) ? comp.eventos : Object.values((comp && comp.eventos) || {});
  const nombre = String((comp && (comp.sheetName || comp.id)) || '').toLowerCase();
  const tipo = (t) => (/filtr|dialis/i.test(String(t || '')) ? 'filtracion' : (/aceite|reductor|componente/i.test(String(t || '')) ? 'cambio' : null));
  evs.forEach((e) => {
    const t = e && tipo(e.tipo); const f = e && fechaIso(e.fecha);
    if (t && f) out.push({ fecha: f, tipo: t });
  });
  (Array.isArray(intervenciones) ? intervenciones : []).forEach((e) => {
    if (!e) return;
    const t = /cambio_aceite|cambio_componente|cambio_reductor/.test(String(e.tipo || '')) ? 'cambio' : (/filtracion/.test(String(e.tipo || '')) ? 'filtracion' : null);
    const f = fechaIso(e.fecha);
    const comp2 = String(e.componente || '').toLowerCase();
    if (!t || !f) return;
    if (comp2 && nombre && !nombre.includes(comp2) && !comp2.includes(nombre)) return;
    out.push({ fecha: f, tipo: t });
  });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Detecta cambios de aceite, rellenos y filtraciones entre muestras consecutivas.
 * Registros de Control SAP (fuente 'sap'): la OM entre la muestra anterior y esta
 * es un cambio registrado; una OM cerrada hasta TOLERANCIA_OM_DIAS después de esta
 * muestra también cuenta si la química de esta muestra ya muestra el cambio (cierre
 * tardío). Con `requiereQuimica` (OM sin compartimento en un equipo con varios),
 * solo reinicia el ciclo si la química muestra algo.
 * @param {MuestraNormalizada[]} muestras
 * @param {{nominalVisc?:number|null|{valor:number|null, temp?:number}, registrados?:Array<{fecha:string, tipo:'cambio'|'filtracion', fuente?:string, om?:string, requiereQuimica?:boolean}>}} [o]
 * @returns {CambioAceite[]}
 */
export function detectarCambiosAceite(muestras, { nominalVisc = null, registrados = [] } = {}) {
  /** @type {CambioAceite[]} */
  const out = [];
  const regUsados = new Set();
  /** @type {number|null} */
  const nomV = nominalVisc && typeof nominalVisc === 'object' ? nominalVisc.valor : (typeof nominalVisc === 'number' ? nominalVisc : null);
  const nomT = nominalVisc && typeof nominalVisc === 'object' && nominalVisc.temp === 100 ? 100 : 40;
  const viscDe = (/** @type {MuestraNormalizada} */ x) => (nomT === 100 ? (x.v.visc100 ?? null) : (x.v.visc40 ?? x.v.visc ?? null));
  const masDias = (/** @type {string} */ f, /** @type {number} */ d) => new Date(msDe(f) + d * DIA).toISOString().slice(0, 10);
  for (let i = 1; i < muestras.length; i++) {
    const a = muestras[i - 1];
    const b = muestras[i];
    const evid = [];
    let score = 0;
    // 0. Registro: evento entre la muestra anterior (excl.) y esta (incl.), o línea base manual.
    let reg = registrados.find((r, k) => !regUsados.has(k) && r.fecha > a.fecha && r.fecha <= b.fecha);
    if (b.esLineaBase) evid.push('muestra marcada como línea base');
    // 1. Horas de aceite vuelven a empezar.
    let horasReset = false;
    if (a.horasAceite !== null && b.horasAceite !== null && a.horasAceite > 0 && b.horasAceite < a.horasAceite * 0.5) {
      horasReset = true; score += 0.55; evid.push(`horas de aceite bajan de ${Math.round(a.horasAceite)} a ${Math.round(b.horasAceite)} h`);
    }
    // 2. Metales de desgaste caen juntos.
    const metales = METALES_DESGASTE.filter((c) => a.v[c] !== null && a.v[c] !== undefined && b.v[c] !== null && b.v[c] !== undefined && /** @type {number} */ (a.v[c]) >= 3);
    const caen = metales.filter((c) => /** @type {number} */ (b.v[c]) <= /** @type {number} */ (a.v[c]) * 0.5);
    const caenParcial = metales.filter((c) => /** @type {number} */ (b.v[c]) <= /** @type {number} */ (a.v[c]) * 0.8);
    const fracCaen = metales.length ? caen.length / metales.length : 0;
    if (caen.length >= 2 && fracCaen >= 0.6) { score += 0.35; evid.push(`metales de desgaste caen ≥ 50 % (${caen.map((c) => NOMBRES[c] || c).join(', ')})`); } else if (caen.length === 1 && metales.length === 1) { score += 0.2; evid.push(`${NOMBRES[caen[0]] || caen[0]} cae ≥ 50 %`); }
    // 3. Aditivos se recuperan.
    const adit = ADITIVOS.filter((c) => (a.v[c] ?? 0) > 0 && (b.v[c] ?? null) !== null);
    const suben = adit.filter((c) => /** @type {number} */ (b.v[c]) >= /** @type {number} */ (a.v[c]) * 1.15);
    if (suben.length && suben.length >= Math.ceil(adit.length / 2)) { score += 0.2; evid.push(`aditivos se recuperan (${suben.map((c) => NOMBRES[c] || c).join(', ')})`); }
    // 4. Viscosidad vuelve al nominal.
    const va = viscDe(a); const vb = viscDe(b);
    if (nomV && va !== null && vb !== null) {
      const da = Math.abs(va - nomV) / nomV; const db = Math.abs(vb - nomV) / nomV;
      if (da >= 0.07 && db <= 0.05) { score += 0.15; evid.push(`viscosidad vuelve al nominal (${nc(round(va))} → ${nc(round(vb))} cSt)`); }
    }
    // 5. TAN / oxidación bajan.
    const degr = DEGRADACION_ALTA.filter((c) => (a.v[c] ?? 0) > 0 && b.v[c] !== null && b.v[c] !== undefined && /** @type {number} */ (b.v[c]) <= /** @type {number} */ (a.v[c]) * 0.7);
    if (degr.length) { score += 0.15; evid.push(`${degr.map((c) => NOMBRES[c] || c).join(' y ')} bajan ≥ 30 %`); }
    // 6. Limpieza: ISO / PQ bajan mucho sin que bajen los metales → filtración.
    const isoBaja = ['iso_4', 'iso_6', 'iso_14'].filter((c) => a.v[c] !== null && a.v[c] !== undefined && b.v[c] !== null && b.v[c] !== undefined && /** @type {number} */ (a.v[c]) - /** @type {number} */ (b.v[c]) >= 2);
    const pqBaja = (a.v.pq ?? 0) > 0 && b.v.pq !== null && b.v.pq !== undefined && /** @type {number} */ (b.v.pq) <= /** @type {number} */ (a.v.pq) * 0.5;

    const evidenciaQuimica = caen.length >= 2 || horasReset || (caen.length === 1 && metales.length === 1);
    const quimicaCambio = score >= CONFIANZA_CAMBIO && evidenciaQuimica;
    // OM de Control SAP cerrada poco después de esta muestra (cierre tardío): cuenta si la química ya cambió aquí.
    if (!reg && quimicaCambio) {
      const lim = masDias(b.fecha, TOLERANCIA_OM_DIAS);
      reg = registrados.find((r, k) => !regUsados.has(k) && r.fuente === 'sap' && r.tipo === 'cambio' && r.fecha > b.fecha && r.fecha <= lim);
    }
    // OM sin compartimento en un equipo con varios: solo si la química muestra algo en este componente.
    const algoQuimico = quimicaCambio || horasReset || caen.length >= 1 || (caenParcial.length >= 2 && suben.length > 0) || score >= 0.2;
    if (reg && reg.requiereQuimica && !algoQuimico) { regUsados.add(registrados.indexOf(reg)); reg = undefined; }
    if (reg) regUsados.add(registrados.indexOf(reg));
    if (reg && reg.fuente === 'sap') {
      const txtOm = `OM ${reg.om || 's/n'} de Control SAP (${reg.fecha})`;
      out.push({ idx: i, fecha: b.fecha, tipo: 'cambio', confianza: reg.requiereQuimica ? 0.8 : 1, origen: 'registro', fuente: 'sap', om: reg.om || '', quimica: quimicaCambio, evidencias: [txtOm, ...evid] });
    } else if (reg) {
      out.push({ idx: i, fecha: b.fecha, tipo: reg.tipo === 'filtracion' ? 'filtracion' : 'cambio', confianza: 1, origen: 'registro', fuente: 'manual', quimica: quimicaCambio, evidencias: [`registrado el ${reg.fecha}`, ...evid] });
    } else if (b.esLineaBase) {
      out.push({ idx: i, fecha: b.fecha, tipo: 'cambio', confianza: 1, origen: 'registro', evidencias: evid });
    } else if (quimicaCambio) {
      out.push({ idx: i, fecha: b.fecha, tipo: 'cambio', confianza: round(Math.min(1, score), 2), origen: 'detectado', evidencias: evid });
    } else if (!caen.length && (isoBaja.length >= 2 || pqBaja) && suben.length === 0) {
      out.push({ idx: i, fecha: b.fecha, tipo: 'filtracion', confianza: round(Math.min(1, 0.3 + 0.2 * isoBaja.length + (pqBaja ? 0.2 : 0)), 2), origen: 'detectado', evidencias: [`limpieza mejora sin caída de metales (${isoBaja.length ? `ISO −${isoBaja.length} canales` : 'PQ −50 %'})`] });
    } else if (caenParcial.length >= 2 && caenParcial.length / Math.max(1, metales.length) >= 0.6 && suben.length) {
      out.push({ idx: i, fecha: b.fecha, tipo: 'relleno', confianza: round(Math.min(0.6, 0.25 + 0.1 * suben.length), 2), origen: 'detectado', evidencias: [`metales bajan 20–50 % y suben aditivos (${suben.map((c) => NOMBRES[c] || c).join(', ')}): dilución por relleno`] });
    }
  }
  return out;
}

/**
 * Ciclos de aceite: tramos entre cambios (solo los de tipo «cambio» reinician).
 * @param {MuestraNormalizada[]} muestras
 * @param {CambioAceite[]} cambios
 * @returns {Array<{n:number, desde:string, hasta:string, ini:number, fin:number, porCambio:CambioAceite|null}>}  fin exclusivo
 */
export function ciclosDeAceite(muestras, cambios) {
  const cortes = cambios.filter((c) => c.tipo === 'cambio').map((c) => c.idx);
  const lim = [0, ...cortes, muestras.length];
  const out = [];
  for (let i = 0; i < lim.length - 1; i++) {
    if (lim[i + 1] <= lim[i]) continue;
    out.push({
      n: out.length + 1, ini: lim[i], fin: lim[i + 1],
      desde: muestras[lim[i]].fecha, hasta: muestras[lim[i + 1] - 1].fecha,
      porCambio: i === 0 ? null : (cambios.find((c) => c.tipo === 'cambio' && c.idx === lim[i]) || null)
    });
  }
  return out;
}

/** Dirección mala de cada canon: 'alto' (sube = malo), 'bajo' (baja = malo), 'banda'. */
/**
 * ¿El nominal es de la misma temperatura que este canon de viscosidad?
 * @param {string} canon @param {{temp:number}} nominal
 */
function mismaTemp(canon, nominal) {
  return nominal.temp === 100 ? canon === 'visc100' : canon !== 'visc100';
}

/**
 * Nominal con que se compara un canon de viscosidad (null si no hay).
 * @param {string} canon @param {NominalViscosidad} nominal @param {number[]} hist
 * @returns {number|null}
 */
function nominalDeCanon(canon, nominal, hist) {
  if (mismaTemp(canon, nominal) && nominal.valor) return nominal.valor;
  return hist.length >= 3 ? mediana(hist) : null;
}

function direccion(canon) {
  if (canon.startsWith('visc')) return 'banda';
  if (ADITIVOS.includes(canon) || canon === 'tbn') return 'bajo';
  return 'alto';
}

/**
 * Límites ASTM D7720 de un canon con los valores del componente (todos los ciclos,
 * atípicos fuera). Con pocas muestras, o si la estadística supera el absoluto,
 * manda el absoluto.
 * @param {number[]} valores
 * @param {{warn?:number|null, crit?:number|null}|null} absoluto
 * @returns {{precaucion:number|null, critico:number|null, origen:'estadistico'|'absoluto'|'estadistico+absoluto'|'', n:number, media:number|null, sd:number|null}}
 */
export function limitesD7720(valores, absoluto) {
  const v = valores.filter((x) => Number.isFinite(x));
  const marcas = hampel(v, { medio: 4, k: 3, pisoRelativo: 0.1 });
  const limpios = v.filter((_, i) => !marcas[i]);
  const { n, media, sd } = mediaSd(limpios);
  const absW = absoluto && Number.isFinite(absoluto.warn) ? /** @type {number} */ (absoluto.warn) : null;
  const absC = absoluto && Number.isFinite(absoluto.crit) ? /** @type {number} */ (absoluto.crit) : null;
  if (n < MIN_MUESTRAS_ESTADISTICA || media === null || sd === null) {
    return { precaucion: absW, critico: absC, origen: absC !== null ? 'absoluto' : '', n, media, sd };
  }
  // σ mínima: 10 % de la media o 1 unidad, para que un histórico casi plano no
  // dispare alarmas con variaciones de laboratorio.
  const s = Math.max(sd, Math.abs(media) * 0.1, 1);
  let prec = media + 2 * s; let crit = media + 3 * s;
  let origen = /** @type {'estadistico'|'estadistico+absoluto'} */ ('estadistico');
  if (absC !== null && crit > absC) { crit = absC; origen = 'estadistico+absoluto'; }
  if (absW !== null && prec > absW) { prec = absW; origen = 'estadistico+absoluto'; }
  if (prec > crit) prec = crit;
  return { precaucion: round(prec, 2), critico: round(crit, 2), origen, n, media: round(media, 2), sd: round(sd, 2) };
}

/**
 * Incrementos entre muestras consecutivas del MISMO ciclo, normalizados por
 * 100 h de aceite (si ambas traen horas) o por 30 días. Es la serie que se
 * vuelve estacionaria en el diente de sierra del desgaste.
 * @param {MuestraNormalizada[]} muestras
 * @param {Array<{ini:number, fin:number, n:number}>} ciclos
 * @param {string} canon
 * @returns {Array<{valor:number, unidad:string, ciclo:number}>}
 */
export function incrementosNormalizados(muestras, ciclos, canon) {
  const out = [];
  const conHoras = muestras.filter((m) => m.horasAceite !== null).length >= muestras.length * 0.8;
  ciclos.forEach((ci) => {
    for (let i = ci.ini + 1; i < ci.fin; i++) {
      const a = muestras[i - 1]; const b = muestras[i];
      const va = a.v[canon]; const vb = b.v[canon];
      if (va === null || va === undefined || vb === null || vb === undefined) continue;
      if (conHoras && a.horasAceite !== null && b.horasAceite !== null && b.horasAceite > a.horasAceite) {
        out.push({ valor: (vb - va) / (b.horasAceite - a.horasAceite) * 100, unidad: 'por 100 h', ciclo: ci.n });
      } else if (!conHoras && b.ms > a.ms) {
        out.push({ valor: (vb - va) / ((b.ms - a.ms) / DIA) * 30, unidad: 'por 30 d', ciclo: ci.n });
      }
    }
  });
  return out;
}

/**
 * Velocidad de cambio de un canon en un ciclo: por 100 h de aceite si hay ≥ 3
 * muestras con horas; si no, por 30 días.
 * @param {MuestraNormalizada[]} muestrasCiclo
 * @param {string} canon
 * @returns {{valor:number, unidad:'por 100 h'|'por 30 d', n:number}|null}
 */
export function velocidadCambio(muestrasCiclo, canon) {
  const conVal = muestrasCiclo.filter((m) => m.v[canon] !== null && m.v[canon] !== undefined);
  const conHoras = conVal.filter((m) => m.horasAceite !== null);
  if (conHoras.length >= 3) {
    const aj = regresionLineal(conHoras.map((m) => /** @type {number} */ (m.horasAceite)), conHoras.map((m) => /** @type {number} */ (m.v[canon])));
    if (aj) return { valor: round(aj.b * 100, 3), unidad: 'por 100 h', n: conHoras.length };
  }
  if (conVal.length >= 3) {
    const aj = regresionLineal(conVal.map((m) => m.ms / DIA), conVal.map((m) => /** @type {number} */ (m.v[canon])));
    if (aj) return { valor: round(aj.b * 30, 3), unidad: 'por 30 d', n: conVal.length };
  }
  return null;
}

/**
 * Posibles compartimentos mezclados: la viscosidad forma dos grupos separados
 * (razón ≥ 1,8 entre medianas) que se alternan.
 * @param {MuestraNormalizada[]} muestras
 * @returns {boolean}
 */
export function compartimentosMezclados(muestras) {
  const vs = muestras.map((m) => m.v.visc40 ?? m.v.visc ?? null).filter((x) => x !== null && x > 0);
  if (vs.length < 4) return false;
  const ord = [...vs].sort((a, b) => a - b);
  let mejor = { razon: 1, corte: 0 };
  for (let i = 1; i < ord.length; i++) { const r = ord[i] / ord[i - 1]; if (r > mejor.razon) mejor = { razon: r, corte: ord[i] }; }
  if (mejor.razon < 1.8) return false;
  const grupos = vs.map((x) => (x >= mejor.corte ? 1 : 0));
  const altos = grupos.filter(Boolean).length;
  if (altos < 2 || vs.length - altos < 2) return false;
  let cambios = 0; for (let i = 1; i < grupos.length; i++) if (grupos[i] !== grupos[i - 1]) cambios++;
  return cambios >= 2;
}

/**
 * @typedef {Object} EvaluacionCanon
 * @property {string} canon
 * @property {string} nombre
 * @property {string} categoria
 * @property {number|null} valor
 * @property {'NORMAL'|'PRECAUCION'|'ALERTA'|'CRITICO'|'SIN_DATO'} nivel
 * @property {ReturnType<typeof limitesD7720>} limites
 * @property {ReturnType<typeof velocidadCambio>} velocidad
 * @property {number|null} velocidadHistorica   mediana de ciclos anteriores
 * @property {string} razon
 */

/**
 * Evaluación completa de un componente de aceite.
 * @param {Moncon.ComponenteAceite} comp
 * @param {{intervenciones?:Array<any>, cambiosSap?:Array<import('./aceite-cambios-sap-core.js').CambioSap>, nComponentes?:number, ahora?:number}} [o]
 *   cambiosSap: cambiosAceiteDesdeSap(...) del equipo; nComponentes: componentes de aceite del equipo.
 */
export function evaluarComponenteAceite(comp, { intervenciones = [], cambiosSap = [], nComponentes = 1, ahora = Date.now() } = {}) {
  const { muestras, canones } = normalizarComponente(comp);
  const nombreComp = String((comp && (comp.sheetName || comp.id)) || 'Componente');
  const nominal = viscosidadNominal(comp, muestras);
  const registrados = [...cambiosRegistrados(comp, intervenciones), ...registrosSapDelComponente(comp, cambiosSap, nComponentes)]
    .sort((x, y) => x.fecha.localeCompare(y.fecha));
  const cambios = detectarCambiosAceite(muestras, { nominalVisc: nominal, registrados });
  const ciclos = ciclosDeAceite(muestras, cambios);
  const vigente = ciclos[ciclos.length - 1] || null;
  const mCiclo = vigente ? muestras.slice(vigente.ini, vigente.fin) : [];
  const ultima = muestras[muestras.length - 1] || null;
  const avisos = [];
  if (compartimentosMezclados(muestras)) avisos.push('La viscosidad forma dos grupos que se alternan: puede haber muestras de compartimentos distintos mezcladas en esta hoja.');
  if (!muestras.length) {
    return { componente: nombreComp, muestras: 0, cambios, ciclos, cicloVigente: null, ultimoCambio: null, canones: [], nivel: 'SIN_DATO', modo: '', razones: [], avisos, rul: null, nominalViscosidad: nominal };
  }

  /** @type {EvaluacionCanon[]} */
  const evaluaciones = [];
  Object.entries(canones).forEach(([canon, c]) => {
    const id = identificarVariable(c.v);
    if (!['desgaste', 'contaminacion', 'degradacion', 'viscosidad', 'aditivos', 'ferro', 'iso'].includes(id.categoria)) return;
    const valor = ultima.v[canon] ?? null;
    const dir = direccion(canon);
    // Absoluto desde el límite del Excel o el catálogo de tribologia-core (agua en ppm).
    const resuelto = resolverLimiteVariable(c.v, { meta: (comp && comp.meta) || {} });
    let abs = resuelto && resuelto.mode === 'upper' ? { warn: resuelto.warn ?? null, crit: resuelto.crit ?? null } : null;
    if (abs && canon === 'agua' && c.pctAgua) abs = { warn: abs.warn !== null ? abs.warn * 10000 : null, crit: abs.crit !== null ? abs.crit * 10000 : null };
    const nombre = NOMBRES[canon] || String(c.v.name || canon);
    const serie = muestras.map((m) => m.v[canon]);
    // Contaminantes: nivel estacionario → límites estadísticos D7720 del nivel.
    // Desgaste: el nivel se acumula en cada ciclo (diente de sierra), así que la
    // estadística va sobre el INCREMENTO entre muestras del mismo ciclo,
    // normalizado por 100 h de aceite (o por 30 días), y el nivel usa el absoluto.
    const esAcumulativo = id.categoria === 'desgaste' || id.categoria === 'ferro';
    const hist = serie.filter((x) => x !== null && x !== undefined && Number.isFinite(x));
    const limites = dir === 'alto' && !esAcumulativo && id.categoria !== 'iso' && id.categoria !== 'degradacion'
      ? limitesD7720(/** @type {number[]} */ (hist), abs)
      : { precaucion: abs ? abs.warn : null, critico: abs ? abs.crit : null, origen: /** @type {any} */ (abs ? 'absoluto' : ''), n: hist.length, media: null, sd: null };
    const tasas = esAcumulativo ? incrementosNormalizados(muestras, ciclos, canon) : [];
    const limTasa = tasas.length >= 6 ? limitesD7720(tasas.slice(0, -2).map((t) => t.valor), null) : null;
    const vel = dir === 'alto' ? velocidadCambio(mCiclo, canon) : null;
    const velHist = dir === 'alto' ? mediana(ciclos.slice(0, -1).map((ci) => velocidadCambio(muestras.slice(ci.ini, ci.fin), canon)).filter((x) => x && x.unidad === (vel && vel.unidad)).map((x) => /** @type {any} */ (x).valor)) : null;
    let nivel = /** @type {EvaluacionCanon['nivel']} */ (valor === null ? 'SIN_DATO' : 'NORMAL');
    const motivos = [];
    const subir = (/** @type {EvaluacionCanon['nivel']} */ n2, /** @type {string} */ txt) => {
      const peso0 = { SIN_DATO: 0, NORMAL: 1, PRECAUCION: 2, ALERTA: 3, CRITICO: 4 };
      if (peso0[n2] > peso0[nivel]) nivel = n2;
      motivos.push(txt);
    };
    if (valor !== null && dir === 'alto' && !ultima.ld[canon]) {
      const absC = abs && abs.crit !== null ? abs.crit : null;
      const absW = abs && abs.warn !== null ? abs.warn : null;
      if (absC !== null && valor > absC) subir('CRITICO', `${nombre} ${nc(round(valor))} > ${nc(round(absC))} (límite absoluto)`);
      else if (absW !== null && valor > absW) subir('ALERTA', `${nombre} ${nc(round(valor))} > ${nc(round(absW))} (alerta absoluta)`);
      if (limites.origen === 'estadistico' || limites.origen === 'estadistico+absoluto') {
        const prev = mCiclo.length >= 2 ? mCiclo[mCiclo.length - 2].v[canon] : null;
        const sobreC = limites.critico !== null && valor > limites.critico;
        const sobreP = limites.precaucion !== null && valor > limites.precaucion;
        const persistente = sobreP && prev !== null && prev !== undefined && limites.precaucion !== null && prev > limites.precaucion;
        if (sobreC || persistente) subir('ALERTA', `${nombre} ${nc(round(valor))} sobre su límite estadístico D7720 (${nc(round(/** @type {number} */ (sobreC ? limites.critico : limites.precaucion)))}${persistente && !sobreC ? ', 2 muestras seguidas' : ''})`);
        else if (sobreP) subir('PRECAUCION', `${nombre} ${nc(round(valor))} sobre media + 2σ del componente (${nc(round(/** @type {number} */ (limites.precaucion)))})`);
      }
      // Desgaste: incremento entre las dos últimas muestras del ciclo frente a la
      // estadística de incrementos de toda la historia (sin los dos últimos).
      if (limTasa && limTasa.origen === 'estadistico' && tasas.length) {
        const ult = tasas[tasas.length - 1];
        const ant = tasas.length >= 2 ? tasas[tasas.length - 2] : null;
        const sobreC = limTasa.critico !== null && ult.valor > limTasa.critico;
        const sobreP = limTasa.precaucion !== null && ult.valor > limTasa.precaucion;
        const persistente = sobreP && ant && limTasa.precaucion !== null && ant.valor > limTasa.precaucion && ant.ciclo === ult.ciclo;
        if (sobreC && persistente) subir('ALERTA', `${nombre} sube ${nc(round(ult.valor))} ppm ${ult.unidad} y ya van 2 muestras sobre lo normal del componente (límite D7720 de velocidad ${nc(round(/** @type {number} */ (limTasa.critico)))})`);
        else if (sobreP) subir('PRECAUCION', `${nombre} sube ${nc(round(ult.valor))} ppm ${ult.unidad}, más rápido que lo habitual (media + 2σ = ${nc(round(/** @type {number} */ (limTasa.precaucion)))})`);
      }
    } else if (valor !== null && dir === 'banda' && nominalDeCanon(canon, nominal, hist) !== null) {
      // El nominal (VG a 40 °C, banda SAE a 100 °C o mediana) solo vale a su temperatura;
      // la otra viscosidad se compara con su propia mediana histórica.
      const nom = /** @type {number} */ (nominalDeCanon(canon, nominal, hist));
      const dev = (valor - nom) / nom;
      const ref = mismaTemp(canon, nominal) ? nominal.origen : `mediana histórica ${nc(round(nom))} cSt`;
      if (Math.abs(dev) > 0.15) subir('CRITICO', `${nombre} ${nc(round(valor))} cSt (${dev > 0 ? '+' : ''}${Math.round(dev * 100)} % del nominal ${nc(round(nom))}; ${ref})`);
      else if (Math.abs(dev) > 0.1) subir('ALERTA', `${nombre} ${nc(round(valor))} cSt (${dev > 0 ? '+' : ''}${Math.round(dev * 100)} % del nominal ${nc(round(nom))}; ${ref})`);
    } else if (valor !== null && dir === 'bajo') {
      // Aditivos: contra la primera muestra del ciclo vigente (aceite nuevo).
      const ref = mCiclo.length ? mCiclo[0].v[canon] : null;
      if (ref && ref > 0 && mCiclo.length >= 2) {
        const caida = 1 - valor / ref;
        if (caida >= 0.35) subir('ALERTA', `${nombre} cae ${Math.round(caida * 100)} % desde el inicio del ciclo (agotamiento de aditivo)`);
        else if (caida >= 0.25) subir('PRECAUCION', `${nombre} cae ${Math.round(caida * 100)} % desde el inicio del ciclo`);
      }
    }
    const razon = motivos.join('; ');
    evaluaciones.push({ canon, nombre, categoria: id.categoria, valor, nivel, limites, velocidad: vel, velocidadHistorica: velHist === null ? null : round(velHist, 3), razon });
  });

  const peso = { SIN_DATO: 0, NORMAL: 1, PRECAUCION: 2, ALERTA: 3, CRITICO: 4 };
  const enAlarma = evaluaciones.filter((e) => peso[e.nivel] >= 2).sort((a, b) => peso[b.nivel] - peso[a.nivel]);
  const nivel = enAlarma.length ? enAlarma[0].nivel : (evaluaciones.some((e) => e.nivel === 'NORMAL') ? 'NORMAL' : 'SIN_DATO');
  const modo = clasificarModo(enAlarma, ultima);

  // RUL del aceite: el canon de desgaste/contaminación más cercano a su crítico,
  // solo con el ciclo vigente (rulRobusto corta en el cambio).
  const cortesMs = cambios.filter((c) => c.tipo === 'cambio').map((c) => msDe(c.fecha));
  /** @type {{canon:string, nombre:string, rul:import('./rul-robusto-core.js').ResultadoRulRobusto}|null} */
  let rul = null;
  evaluaciones.filter((e) => (e.categoria === 'desgaste' || e.categoria === 'contaminacion' || e.categoria === 'ferro') && e.limites.critico)
    .forEach((e) => {
      const pts = muestras.filter((m) => m.v[e.canon] !== null && m.v[e.canon] !== undefined).map((m) => ({ ms: m.ms, val: /** @type {number} */ (m.v[e.canon]) }));
      const r = rulRobusto({ pts, umbral: /** @type {number} */ (e.limites.critico), ahora, cortesMs, detectarBajadas: false, criterios: { minPuntos: 4 }, origenCortes: 'el cambio de aceite' });
      const orden = (x) => (x.estado === 'superado' ? 0 : (x.estado === 'ok' ? 1 + (x.dias ?? 0) / 1e5 : (x.estado === 'insuficiente' ? 3 : 4)));
      if (!rul || orden(r) < orden(rul.rul)) rul = { canon: e.canon, nombre: e.nombre, rul: r };
    });

  const ultimoCambio = [...cambios].reverse().find((c) => c.tipo === 'cambio') || null;
  const razones = enAlarma.map((e) => e.razon).filter(Boolean);
  return {
    componente: nombreComp,
    muestras: muestras.length,
    cambios,
    ciclos,
    cicloVigente: vigente ? { n: vigente.n, desde: vigente.desde, muestras: vigente.fin - vigente.ini } : null,
    ultimoCambio,
    canones: evaluaciones,
    nivel,
    modo,
    razones,
    avisos,
    rul,
    nominalViscosidad: nominal
  };
}

/**
 * Modo dominante con razones legibles a partir de los canones en alarma.
 * @param {EvaluacionCanon[]} enAlarma
 * @param {MuestraNormalizada|null} ultima
 * @returns {''|'desgaste'|'contaminacion'|'degradacion'|'mixto'}
 */
export function clasificarModo(enAlarma, ultima) {
  if (!enAlarma.length) return '';
  const cat = (e) => (e.categoria === 'desgaste' || e.categoria === 'ferro' ? 'desgaste'
    : (e.categoria === 'contaminacion' || e.categoria === 'iso' ? 'contaminacion' : 'degradacion'));
  const pesos = { desgaste: 0, contaminacion: 0, degradacion: 0 };
  const w = { PRECAUCION: 1, ALERTA: 2, CRITICO: 3 };
  enAlarma.forEach((e) => { pesos[cat(e)] += w[e.nivel] || 0; });
  const orden = Object.entries(pesos).sort((a, b) => b[1] - a[1]);
  if (orden[0][1] === 0) return '';
  if (orden[1][1] > 0 && orden[1][1] >= orden[0][1] * 0.75) return 'mixto';
  void ultima;
  return /** @type {any} */ (orden[0][0]);
}

/**
 * Pistas de causa raíz con relaciones entre elementos (Si:Al polvo, Na/K
 * refrigerante, Fe+Cr rodamientos, Cu+Pb+Sn bujes).
 * @param {ReturnType<typeof evaluarComponenteAceite>} ev
 * @returns {string[]}
 */
export function pistasCausa(ev) {
  const al = new Set(ev.canones.filter((e) => e.nivel === 'ALERTA' || e.nivel === 'CRITICO' || e.nivel === 'PRECAUCION').map((e) => e.canon));
  const val = (c) => { const e = ev.canones.find((x) => x.canon === c); return e ? e.valor : null; };
  const out = [];
  if (al.has('si')) {
    const si = val('si'); const alu = val('al');
    if (si && alu && alu > 0 && si / alu >= 1.5 && si / alu <= 6) out.push('Silicio y aluminio en proporción de polvo (Si:Al 2–5): ingreso de tierra; revisar sellos y respiradero.');
    else out.push('Silicio alto: posible ingreso de polvo o antiespumante; confirmar con aluminio y conteo de partículas.');
  }
  if (al.has('na') || al.has('k')) out.push('Sodio o potasio altos: posible ingreso de agua de proceso o refrigerante.');
  if (al.has('agua')) out.push('Agua sobre el límite: revisar sellos, condensación y respiradero desecante.');
  if (al.has('fe') && al.has('cr')) out.push('Fierro con cromo: desgaste de rodamientos o engranajes aleados.');
  else if (al.has('fe')) out.push('Fierro alto: desgaste de engranajes o ejes; confirmar con PQ/ferrografía.');
  if ([...al].filter((c) => ['cu', 'pb', 'sn'].includes(c)).length >= 2) out.push('Cobre, plomo o estaño juntos: desgaste de bujes o metal antifricción.');
  if (al.has('visc40') || al.has('visc100') || al.has('visc')) out.push('Viscosidad fuera de banda: degradación, contaminación con otro aceite o relleno con grado distinto.');
  if (al.has('oxidacion') || al.has('tan')) out.push('Oxidación o TAN altos: aceite degradado; programar cambio (ASTM D6224).');
  return out;
}

/**
 * Evalúa todos los componentes de un equipo y entrega el peor estado.
 * @param {Record<string, Moncon.ComponenteAceite>} oilComponents
 * @param {{intervenciones?:Array<any>, cambiosSap?:Array<import('./aceite-cambios-sap-core.js').CambioSap>, ahora?:number}} [o]
 */
export function evaluarAceiteEquipo(oilComponents = {}, o = {}) {
  const peso = { SIN_DATO: 0, NORMAL: 1, PRECAUCION: 2, ALERTA: 3, CRITICO: 4 };
  const lista = Object.values(oilComponents || {}).filter((c) => c && typeof c === 'object');
  const comps = lista.map((c) => evaluarComponenteAceite(c, { ...o, nComponentes: lista.length }));
  const peor = [...comps].sort((a, b) => (peso[b.nivel] || 0) - (peso[a.nivel] || 0))[0] || null;
  const conRul = comps.filter((c) => c.rul && (c.rul.rul.estado === 'ok' || c.rul.rul.estado === 'superado'));
  conRul.sort((a, b) => (/** @type {any} */ (a.rul).rul.dias ?? Infinity) - (/** @type {any} */ (b.rul).rul.dias ?? Infinity));
  const rulComp = conRul[0] || comps.find((c) => c.rul) || null;
  const cambiosRecientes = comps.flatMap((c) => c.cambios.filter((x) => x.tipo === 'cambio' && x.origen === 'detectado').map((x) => ({ ...x, componente: c.componente })));
  return {
    componentes: comps,
    nivel: peor ? peor.nivel : 'SIN_DATO',
    peor,
    rul: rulComp && rulComp.rul ? { ...rulComp.rul.rul, variable: rulComp.rul.nombre, componente: rulComp.componente } : null,
    cambiosDetectados: cambiosRecientes,
    razones: comps.flatMap((c) => c.razones.map((r) => `${c.componente}: ${r}`))
  };
}

/** Número con coma decimal (es-CL). @param {number} n */
function nc(n) {
  return String(n).replace('.', ',');
}

/** @param {number} n @param {number} [d] */
function round(n, d = 1) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
