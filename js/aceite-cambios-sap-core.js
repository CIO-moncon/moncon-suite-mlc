// @ts-check
// ============================================================================
// aceite-cambios-sap-core.js — Cambios de aceite registrados en Control SAP
// (módulo puro, sin DOM ni Firebase; solo lee, no escribe la RTDB)
// ----------------------------------------------------------------------------
// Una orden de Control SAP (sap_ordenes_v2, o el nodo antiguo) cuyo texto dice
// «cambio de aceite» (y variantes) y que está NOTI o CTEC se toma como un cambio
// de aceite REGISTRADO del equipo (tagEquipo = MH):
//   - Texto: descripcionTrabajo (texto breve) + textoLargo si viene. Tolera
//     tildes, mayúsculas, puntos y abreviaturas (CAMB., CBIO, CMB, LUB.).
//   - Exclusiones: relleno / rellenar / completar o reponer nivel, toma de
//     muestra, análisis de aceite y fugas no son cambios.
//   - Fecha: cierre (fechaCierre) > notificación (fechaNotificacion) >
//     ejecución (fechaEjecucion / fechaFinReal) > programada (fechaProgramada,
//     que en la importación también recibe «fecha fin real» / «ejecución»).
//   - Compartimento: si el texto lo nombra (reductor, motor, caja, hidráulico,
//     …) aplica a ese componente; si no, al equipo con confianza media.
// emparejarCambiosSap(): un cambio detectado por la química con una OM a ±7
// días queda «Confirmado por OM xxxx». Ver docs/motores-analisis.md.
// ============================================================================

const DIA = 86400000;
/** Tolerancia (días) entre la OM y el cambio que muestra la química. */
export const TOLERANCIA_OM_DIAS = 7;

/**
 * Texto en mayúsculas, sin tildes, con la puntuación como espacio.
 * @param {unknown} s
 */
export function normalizarTextoSap(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[.,;:()[\]{}"'#*+_]/g, ' ')
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/\s*-\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ACEITE = String.raw`(?:ACEITE|ACEITES|ACEIT|ACEI|ACE|LUBRICANTE|LUBRICANTES|LUBRIC|LUBR|LUB|OIL)`;
const CAMBIO = String.raw`(?:CAMBIO|CAMBIAR|CAMB|CBIO|CMBIO|CMB|CBO|RECAMBIO|RENOVACION|RENOVAR|RENOV|REEMPLAZO|REEMPLAZAR|REEMP|REEMPL|SUSTITUCION|SUSTITUIR)`;
const DE = String.raw`(?:\s+(?:DE|DEL|D|DL|EL|LA|\/))*`;

/** Frases que indican cambio de aceite (sobre el texto normalizado). */
const POSITIVOS = [
  { id: 'cambio de aceite', re: new RegExp(String.raw`\b${CAMBIO}${DE}\s+${ACEITE}\b`) },
  { id: 'drenado', re: /\bDREN(?:ADO|AJE|AR|A)\b/ },
  { id: 'flushing', re: /\bFLUSH(?:ING)?\b|\bLAVADO INTERNO\b/ }
];
/** Exclusiones: no son cambios aunque mencionen aceite. */
const EXCLUSIONES = [
  { id: 'relleno', re: /\bRELLEN(?:O|AR|A|ADO)\b|\bREPONER\b|\bREPOSICION\b|\bAGREGAR\b|\bADICION(?:AR)?\b/ },
  { id: 'completar nivel', re: /\bCOMPLETAR\b|\bNIVEL(?:AR|ACION)?\b/ },
  { id: 'toma de muestra', re: /\bTOMA(?:R)?\s+(?:DE\s+)?MUESTRA|\bMUESTRE(?:O|AR)\b|\bMUESTRA\b/ },
  { id: 'análisis de aceite', re: new RegExp(String.raw`\bANALI(?:SIS|S|Z)${DE}\s+${ACEITE}\b|\bTRIBOLOG`) },
  { id: 'fuga', re: /\bFUGA(?:S)?\b|\bFILTRACION(?:ES)? DE ACEITE\b|\bDERRAME\b/ }
];

/**
 * ¿El texto de la orden es un cambio de aceite?
 * Reglas: hace falta una frase positiva; una exclusión la anula, salvo
 *  - «drenado y relleno / llenado» (el relleno es el llenado del aceite nuevo), y
 *  - «cambio de aceite y toma de muestra / análisis» (la muestra es la del aceite nuevo).
 * «Drenado» y «flushing» solos necesitan que el texto mencione aceite o lubricante.
 * @param {unknown} texto
 * @returns {{es:boolean, patron:string, exclusion:string}}
 */
export function esCambioAceiteSap(texto) {
  const s = normalizarTextoSap(texto);
  if (!s) return { es: false, patron: '', exclusion: '' };
  const pos = POSITIVOS.find((p) => p.re.test(s));
  if (!pos) return { es: false, patron: '', exclusion: '' };
  const menciona = new RegExp(String.raw`\b${ACEITE}\b`).test(s);
  if ((pos.id === 'drenado' || pos.id === 'flushing') && !menciona) return { es: false, patron: pos.id, exclusion: 'sin aceite en el texto' };
  const exc = EXCLUSIONES.find((e) => e.re.test(s));
  if (exc) {
    const drenadoYRelleno = pos.id === 'drenado' && exc.id === 'relleno' && /\bDREN\w*\b.*\b(?:Y|E|\/)\s+(?:RE)?LLEN/.test(s);
    const cambioYMuestra = pos.id === 'cambio de aceite' && (exc.id === 'toma de muestra' || exc.id === 'análisis de aceite')
      && !EXCLUSIONES.some((e) => (e.id === 'relleno' || e.id === 'completar nivel' || e.id === 'fuga') && e.re.test(s));
    if (!drenadoYRelleno && !cambioYMuestra) return { es: false, patron: pos.id, exclusion: exc.id };
  }
  return { es: true, patron: pos.id, exclusion: '' };
}

/** Compartimentos (canon → expresión sobre texto normalizado). El orden importa: motorreductor es reductor. */
/** @type {Array<[string, RegExp]>} */
const COMPARTIMENTOS = [
  ['reductor', /\bMOTOR? ?REDUCTOR(?:ES)?\b|\bREDUCTOR(?:ES|A)?\b|\bREDUC\b|\bRED\b|\bRDT\b|\bGEAR ?BOX\b|\bCAJA REDUCTORA\b|^RE\d/],
  ['mando final', /\bMANDOS? FINAL(?:ES)?\b|\bFINAL DRIVE\b/],
  ['diferencial', /\bDIFERENCIAL(?:ES)?\b|\bDIF\b/],
  ['caja', /\bCAJA(?:S)?(?! REDUCTORA)\b|\bTRANSMISION\b|\bTRANSM\b|\bTRANS\b/],
  ['hidráulico', /\bHIDRAULIC[OA]S?\b|\bHIDR\b|\bHYD\w*\b|\bOLEOHIDRAULIC\w*\b|\bUNIDAD HIDRAULICA\b/],
  ['compresor', /\bCOMPRESOR(?:ES)?\b/],
  ['descanso', /\bDESCANSOS?\b|\bCHUMACERAS?\b|\bCOJINETES?\b|\bPILLOW\b/],
  ['acoplamiento', /\bACOPLAMIENTOS?\b|\bACOPLES?\b|\bCOPLES?\b/],
  ['motor', /\bMOTOR(?:ES)?\b|\bMOT\b|\bMTR\b/]
];

/**
 * Compartimentos que nombra un texto (orden SAP o nombre de componente).
 * @param {unknown} texto
 * @returns {string[]}
 */
export function compartimentosDeTexto(texto) {
  const s = normalizarTextoSap(texto);
  if (!s) return [];
  const out = [];
  let resto = s;
  COMPARTIMENTOS.forEach(([canon, re]) => {
    if (re.test(resto)) {
      out.push(canon);
      // «motorreductor» no cuenta además como motor.
      if (canon === 'reductor') resto = resto.replace(/\bMOTOR? ?REDUCTOR(?:ES)?\b/g, ' ');
    }
  });
  return out;
}

/**
 * Compartimento de un componente de aceite (nombre de hoja, id, ID / TAG componente).
 * @param {{id?:string, sheetName?:string, meta?:Record<string, any>}|null|undefined} comp
 * @returns {string[]}
 */
export function compartimentosDeComponente(comp) {
  if (!comp) return [];
  const meta = comp.meta || {};
  return compartimentosDeTexto([comp.sheetName, comp.id, meta.idComponente, meta.tagComponente].filter(Boolean).join(' '));
}

/** @param {unknown} raw → aaaa-mm-dd o '' */
function fechaIso(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 1e11) return new Date(raw).toISOString().slice(0, 10); // epoch ms
    return '';
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

/** @param {unknown} est → estado normalizado NOTI / CTEC / otro */
function estadoEjecutado(est) {
  const s = String(est ?? '').toUpperCase();
  if (/\bCTEC\b|\bTECO\b|\bCLSD\b|CERR/.test(s)) return 'CTEC';
  if (/\bNOTI\b|\bNOTIF/.test(s)) return 'NOTI';
  return '';
}

/**
 * @typedef {Object} CambioSap
 * @property {string} om               N° de orden
 * @property {string} aviso            N° de aviso ('' si no viene)
 * @property {string} mh               tagEquipo
 * @property {string} fecha            aaaa-mm-dd (cierre > notificación > ejecución > programada)
 * @property {'cierre'|'notificacion'|'ejecucion'|'programada'} fechaOrigen
 * @property {'NOTI'|'CTEC'} estado
 * @property {string[]} compartimentos  vacío = no lo dice (aplica al equipo)
 * @property {'alta'|'media'} confianza alta = el texto nombra el compartimento
 * @property {string} patron           frase que lo marcó
 * @property {string} texto            texto breve de la orden
 */

/**
 * Cambios de aceite registrados en las órdenes SAP (solo NOTI o CTEC).
 * @param {Array<any>|Record<string, any>|null|undefined} ordenes
 * @param {{mh?:string}} [o] si viene, solo las órdenes de ese equipo
 * @returns {CambioSap[]}
 */
export function cambiosAceiteDesdeSap(ordenes, { mh = '' } = {}) {
  const lista = Array.isArray(ordenes) ? ordenes : Object.values(ordenes || {});
  const mhN = String(mh || '').trim().toUpperCase();
  /** @type {CambioSap[]} */
  const out = [];
  const vistos = new Set();
  lista.forEach((o) => {
    if (!o || typeof o !== 'object') return;
    const tag = String(o.tagEquipo || o.equipo || '').trim().toUpperCase();
    if (mhN && tag && tag !== mhN && !tag.startsWith(`${mhN}-`) && !tag.startsWith(`${mhN} `)) return;
    const estado = estadoEjecutado(o.estadoSAP || o.estado || o.statusSistema);
    if (!estado) return;
    const texto = [o.descripcionTrabajo, o.textoBreve, o.textoLargo, o.descripcion].filter((x) => typeof x === 'string' && x.trim()).join(' · ');
    const r = esCambioAceiteSap(texto);
    if (!r.es) return;
    /** @type {Array<[CambioSap['fechaOrigen'], unknown]>} */
    const cand = [['cierre', o.fechaCierre], ['notificacion', o.fechaNotificacion], ['ejecucion', o.fechaEjecucion || o.fechaFinReal], ['programada', o.fechaProgramada]];
    const hit = cand.map(([k, v]) => /** @type {[CambioSap['fechaOrigen'], string]} */ ([k, fechaIso(v)])).find(([, f]) => f);
    if (!hit) return;
    const om = String(o.numeroOrden || o.om || '').trim().toUpperCase();
    const comps = compartimentosDeTexto(texto);
    const clave = `${om}|${hit[1]}`;
    if (vistos.has(clave)) return; // sap_ordenes_v2: una fila por operación de la misma OM
    vistos.add(clave);
    out.push({
      om,
      aviso: String(o.numeroAviso || '').trim().toUpperCase(),
      mh: tag || mhN,
      fecha: hit[1],
      fechaOrigen: hit[0],
      estado: /** @type {'NOTI'|'CTEC'} */ (estado),
      compartimentos: comps,
      confianza: comps.length ? 'alta' : 'media',
      patron: r.patron,
      texto: String(o.descripcionTrabajo || texto).trim().slice(0, 160)
    });
  });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.om.localeCompare(b.om));
}

/**
 * ¿El cambio SAP aplica a este componente?
 * - El texto nombra compartimento: aplica si el componente es de ese compartimento;
 *   si el nombre del componente no dice compartimento, aplica solo si es el único del equipo.
 * - El texto no lo nombra: aplica al equipo (confianza media); con varios
 *   componentes, el reinicio del ciclo exige evidencia química (`requiereQuimica`).
 * @param {CambioSap} c
 * @param {{id?:string, sheetName?:string, meta?:Record<string, any>}} comp
 * @param {number} [nComponentes]
 * @returns {{aplica:boolean, requiereQuimica:boolean}}
 */
export function cambioSapAplicaAComponente(c, comp, nComponentes = 1) {
  const deComp = compartimentosDeComponente(comp);
  if (c.compartimentos.length) {
    if (deComp.length) return { aplica: deComp.some((x) => c.compartimentos.includes(x)), requiereQuimica: false };
    return { aplica: nComponentes <= 1, requiereQuimica: false };
  }
  return { aplica: true, requiereQuimica: nComponentes > 1 };
}

/**
 * Empareja cambios detectados por la química con OM de cambio de aceite a ±tolerancia días.
 * Cada OM confirma a lo más un cambio (el más cercano en fecha).
 * @template {{fecha:string}} T
 * @param {T[]} detectados
 * @param {CambioSap[]} sap
 * @param {{tolDias?:number}} [o]
 * @returns {Array<T & {om:string|null, diasDif:number|null, confirmado:boolean}>}
 */
export function emparejarCambiosSap(detectados, sap, { tolDias = TOLERANCIA_OM_DIAS } = {}) {
  const ms = (f) => Date.parse(`${String(f).slice(0, 10)}T00:00:00Z`);
  const pares = [];
  detectados.forEach((d, i) => sap.forEach((s, j) => {
    const dd = Math.round((ms(s.fecha) - ms(d.fecha)) / DIA);
    if (Number.isFinite(dd) && Math.abs(dd) <= tolDias) pares.push({ i, j, dd });
  }));
  pares.sort((a, b) => Math.abs(a.dd) - Math.abs(b.dd) || a.i - b.i);
  const usadosD = new Map(); const usadosS = new Set();
  pares.forEach((p) => { if (!usadosD.has(p.i) && !usadosS.has(p.j)) { usadosD.set(p.i, p); usadosS.add(p.j); } });
  return detectados.map((d, i) => {
    const p = usadosD.get(i);
    return { ...d, om: p ? sap[p.j].om : null, diasDif: p ? p.dd : null, confirmado: Boolean(p) };
  });
}

/**
 * Texto del chip: «Cambio de aceite confirmado (OM 4001234)» o «Cambio de aceite detectado».
 * @param {{origen?:string, fuente?:string, om?:string|null}} cambio
 */
export function textoCambioAceite(cambio) {
  if (cambio && cambio.fuente === 'sap' && cambio.om) return `Cambio de aceite confirmado (OM ${cambio.om})`;
  if (cambio && cambio.origen === 'registro') return 'Cambio de aceite registrado';
  return 'Cambio de aceite detectado';
}
