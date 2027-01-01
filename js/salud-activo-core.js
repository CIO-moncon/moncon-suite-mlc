// @ts-check
// ============================================================================
// salud-activo-core.js — Salud del activo (índice v2) de un MH, explicable
// ----------------------------------------------------------------------------
// Etapa 1 de «todos los módulos en función de la salud del activo». Un solo
// cálculo del índice para la página Centro 360°, evaluarEquipo360 (lo que usa
// PanchItA) y el resumen mensual del portal: cada uno le pasa lo que ya leyó y
// obtiene el MISMO número.
//
// - Puro: sin Firebase ni DOM. No escribe en la base (el resumen persistido es
//   la etapa 4). Es INFORMATIVO: no cambia estados, alarmas, A1/A2, ISO ni el
//   ciclo; solo explica.
// - Los puntos los suma calcularIndiceSaludEquipo (indice-salud.js, ampliado y
//   compatible); aquí se arman sus entradas desde las fuentes y se le pone a cada
//   punto su fuente, motivo, fecha y un enlace al módulo con ?mh=.
// - Pesos (PROPUESTA §4.2, aprobados): vibración −35/−20/−10, aceite −25/−15/−8,
//   termografía −25/−15/−8 (solo si hay dato), hallazgos abiertos −10 crítico y
//   −5 resto (tope −25), detenciones imprevistas 30 d −10/−5 (tope −15), días
//   sin medir −1 por día sobre el ciclo del equipo (tope −15), seguimiento con
//   control vencido −5 (tope −10), OM vencidas −3 (tope −9), RUL P50 < 30 d −10
//   y < 90 d −5 (probZonaD30d ≥ 0,5 → ALERTA), anomalía Dynamox −5 (−10 si cruza
//   ISO B/C), tendencia de aceite D7720 con nivel normal −5. «Fuera de su grupo»,
//   seguimientos al día y OM pendientes sin vencer son avisos sin puntos.
// ============================================================================

import { calcularIndiceSaludEquipo } from './indice-salud.js?v=2027-01-01v1';
import { esHallazgoAbierto, normalizarSeveridadHallazgo } from './umbrales-norma.js?v=2026-12-26r31';
import { rangoRulDePrediccion } from './decision-rul.js?v=2027-01-01v3';
import { anomaliaDePrediccion } from './anomalia-dynamox.js?v=2026-12-27tw4';
import { estadoDerivado, diasAtraso, listaSeguimientos } from './seguimientos-core.js?v=2027-01-01av1';
import { extraerSemanaOrdenSap } from './cruce-ciclos-sap.js?v=2027-01-01v3';
import { finSemanaPmsISO, hoySantiagoISO, calcularSemanaPms } from './semana-pms.js?v=2026-12-26a';
import { tipoOrdenSapCiclo } from './ciclos-indice.js?v=2027-01-01v2';
import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';
import { normalizarFrecuencia, CICLO_ESTANDAR_DIAS } from './hallazgos-seguimiento.js?v=2027-01-01v1';

export const VERSION_SALUD = 2;

/** Aceite con muestra de más de estos días no cuenta como vigente para la confianza. */
export const DIAS_ACEITE_VIGENTE = 90;

/** Página de cada módulo (los enlaces llevan ?mh= y, si hay, el id o la OM). */
export const PAGINA_MODULO = Object.freeze({
  centro: './centro-operaciones.html',
  ciclos: './ciclos.html',
  hallazgos: './hallazgos.html',
  seguimientos: './seguimientos.html',
  tag: './mediciones-tag.html',
  aceite: './analisis-aceite.html',
  dynamox: './sensores-dynamox.html',
  sap: './control-sap.html',
  informes: './informes-om.html',
  paradas: './paradas.html'
});

/**
 * URL del módulo con el MH cargado: `./hallazgos.html?mh=MH2704&id=H1`.
 * @param {keyof typeof PAGINA_MODULO} modulo
 * @param {{mh?: string, id?: string, om?: string, hash?: string}} [p]
 * @returns {string}
 */
export function enlaceModulo(modulo, { mh = '', id = '', om = '', hash = '' } = {}) {
  const base = PAGINA_MODULO[modulo] || PAGINA_MODULO.centro;
  const q = new URLSearchParams();
  if (mh) q.set('mh', mh);
  if (id) q.set('id', String(id));
  if (om) q.set('om', String(om));
  const s = q.toString();
  return `${base}${s ? `?${s}` : ''}${hash ? `#${hash}` : ''}`;
}

const txt = (v) => String(v == null ? '' : v).trim();
const lista = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter((x) => x && typeof x === 'object');
/** Fecha aaaa-mm-dd de ISO, dd-mm-aaaa o marca de tiempo; '' si no hay. */
function isoDe(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v)) return v > 1e11 ? hoySantiagoISO(new Date(v)) : '';
  const s = txt(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
const diasEntre = (desdeIso, hastaIso) => Math.floor((Date.parse(`${hastaIso}T00:00:00Z`) - Date.parse(`${desdeIso}T00:00:00Z`)) / 86400000);
const maxIso = (...xs) => xs.filter(Boolean).sort().pop() || '';
/** dd-mm-aaaa para los textos. */
export const fechaClSalud = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '');
const ESTADOS_EJECUTADA = ['NOTI', 'CTEC'];
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Nivel de un Informe OM (criticidadGlobal) en la escala del semáforo.
 * @param {any} inf
 * @returns {'CRITICO'|'ALERTA'|'PRECAUCION'|'NORMAL'|'SIN_DATO'}
 */
export function nivelInformeOm(inf) {
  const raw = txt(inf && (inf.criticidadGlobal || inf.criticidad));
  const n = normalizarSeveridadHallazgo(raw);
  if (n !== 'SIN_DATO') return n;
  const t = raw.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/CRIT/.test(t)) return 'CRITICO';
  if (/ALERT|ALARM/.test(t)) return 'ALERTA';
  if (/PRECAU|MEDIA|OBSERV/.test(t)) return 'PRECAUCION';
  if (/NORMAL|OK|BUEN/.test(t)) return 'NORMAL';
  return 'SIN_DATO';
}

/**
 * Ciclo del equipo para los días sin medir: el configurado en Ciclos (o el
 * estándar del área) y, si un seguimiento ACTIVO del módulo pide menos, ese.
 * @param {{cicloCfg?: any, cicloEstandar?: number, seguimientos?: Array<any>}} p
 * @returns {{dias:number, origen:string}}
 */
export function cicloDelEquipo({ cicloCfg = null, cicloEstandar = CICLO_ESTANDAR_DIAS, seguimientos = [] } = {}) {
  const estandar = Number(cicloEstandar) > 0 ? Math.round(Number(cicloEstandar)) : CICLO_ESTANDAR_DIAS;
  const cfg = cicloCfg && Number(cicloCfg.cycleDays) > 0 ? Math.round(Number(cicloCfg.cycleDays)) : 0;
  let dias = cfg || estandar;
  let origen = cfg ? (cfg < estandar ? 'ciclo acotado en Ciclos' : 'ciclo configurado en Ciclos') : 'estándar del área';
  (seguimientos || []).forEach((s) => {
    if (!s || s.estado !== 'ACTIVO') return;
    const f = normalizarFrecuencia(s.plan && s.plan.frecuenciaDias);
    if (f < dias) { dias = f; origen = `seguimiento activo cada ${f} d`; }
  });
  return { dias, origen };
}

/**
 * Última medición del equipo para «días sin medir»: la planilla de Ciclos
 * (ultimoCiclo.fecha), la regla OM (última OM programada del MH en NOTI/CTEC) o
 * el último control registrado en un seguimiento del módulo, la más reciente.
 * @param {{cicloCfg?: any, sapOrders?: Array<any>, mh?: string, seguimientos?: Array<any>}} p
 * @returns {{fecha:string, fuente:string, om:string}}
 */
export function ultimaMedicionEquipo({ cicloCfg = null, sapOrders = [], mh = '', seguimientos = [] } = {}) {
  const planilla = isoDe(cicloCfg && cicloCfg.ultimoCiclo && cicloCfg.ultimoCiclo.fecha);
  let omFecha = '';
  let om = '';
  lista(sapOrders).forEach((o) => {
    if (mh && normalizarMh(o.tagEquipo || o.equipo || o.mh) && normalizarMh(o.tagEquipo || o.equipo || o.mh) !== mh) return;
    if (!ESTADOS_EJECUTADA.includes(txt(o.estadoSAP).toUpperCase())) return;
    if (tipoOrdenSapCiclo(o.tipoOrden) !== 'PMS_PROGRAMADO') return;
    const f = isoDe(o.fechaNotificacion) || isoDe(o.fechaCierre) || isoDe(o.fechaEjecucion) || isoDe(o.fechaProgramada);
    if (f && f > omFecha) { omFecha = f; om = txt(o.numeroOrden); }
  });
  let control = '';
  (seguimientos || []).forEach((s) => {
    Object.values((s && s.controles) || {}).forEach((c) => { const f = isoDe(c && c.fecha); if (f && f > control) control = f; });
  });
  const mejor = maxIso(planilla, omFecha, control);
  if (!mejor) return { fecha: '', fuente: '', om: '' };
  if (mejor === omFecha) return { fecha: omFecha, fuente: 'OM programada NOTI/CTEC', om };
  if (mejor === planilla) return { fecha: planilla, fuente: 'planilla de Ciclos', om: '' };
  return { fecha: control, fuente: 'control de seguimiento', om: '' };
}

/**
 * OM del equipo sin ejecutar (PENDIENTE o reprogramada, no NOTI/CTEC), separadas
 * en vencidas (su semana PMS ya terminó) y pendientes dentro de plazo.
 * @param {Array<any>} sapOrders
 * @param {string} hoy aaaa-mm-dd
 * @param {string} [mh]  si se indica, se ignoran las OM de otro equipo
 */
export function omsPendientesEquipo(sapOrders, hoy, mh = '') {
  const anio = calcularSemanaPms(hoy).year;
  const vencidas = [];
  const enPlazo = [];
  lista(sapOrders).forEach((o) => {
    const mhOm = normalizarMh(o.tagEquipo || o.equipo || o.mh);
    if (mh && mhOm && mhOm !== mh) return;
    const est = txt(o.estadoSAP).toUpperCase();
    if (ESTADOS_EJECUTADA.includes(est)) return;
    if (est !== 'PENDIENTE' && !o.reprogramado) return;
    const semana = extraerSemanaOrdenSap(o, anio);
    const fin = semana ? finSemanaPmsISO(semana) : '';
    const item = { om: txt(o.numeroOrden), semana, fin, reprogramada: Boolean(o.reprogramado), descripcion: txt(o.descripcionTrabajo) };
    if (fin && fin < hoy) vencidas.push(item); else enPlazo.push(item);
  });
  const orden = (a, b) => String(a.fin || '9999').localeCompare(String(b.fin || '9999')) || a.om.localeCompare(b.om);
  return { vencidas: vencidas.sort(orden), enPlazo: enPlazo.sort(orden) };
}

/**
 * @typedef {Object} FactorSalud
 * @property {string} clave
 * @property {string} fuente   módulo que respalda el punto (Mediciones TAG, Hallazgos…)
 * @property {string} factor   nombre corto
 * @property {string} motivo   por qué resta, con el dato que lo respalda
 * @property {string} detalle  versión corta (la de indice-salud)
 * @property {number} puntos   negativo; la suma de los puntos da el índice
 * @property {string} fecha    aaaa-mm-dd o '' («sin fecha»)
 * @property {string} enlace   módulo con ?mh=
 */

/**
 * @typedef {Object} AvisoSalud
 * @property {string} clave
 * @property {string} fuente
 * @property {string} motivo
 * @property {string} fecha
 * @property {string} enlace
 */

/**
 * Salud del activo (índice v2) de un MH.
 * @param {string} mhRaw
 * @param {{
 *   asset?: any,
 *   vibracion?: {nivel:string, fecha?:string, valor?:number|null, zona?:string, fuente?:string}|null,
 *   aceite?: {nivel:string, fecha?:string, resumen?:string[]}|null,
 *   aceiteTendencia?: {nivel:string, fecha?:string, razon?:string}|null,
 *   termografia?: {nivel:string, fecha?:string}|null,
 *   hallazgos?: Array<any>,
 *   detenciones?: Array<any>,
 *   cicloCfg?: any,
 *   sapOrders?: Array<any>,
 *   seguimientos?: Array<any>|Record<string, any>,
 *   informesOm?: Array<any>|Record<string, any>,
 *   prediccion?: any,
 *   sensoresDynamox?: Array<any>,
 *   grupo?: {lineas?: string[], fecha?: string, miembros?: number}|null
 * }} [f]
 * @param {{ahora?: number, cicloEstandar?: number}} [op]
 */
export function construirSaludActivo(mhRaw, f = {}, { ahora = Date.now(), cicloEstandar = CICLO_ESTANDAR_DIAS } = {}) {
  const mh = normalizarMh(mhRaw) || txt(mhRaw).toUpperCase();
  const hoy = hoySantiagoISO(new Date(ahora));
  /** @type {AvisoSalud[]} */
  const avisos = [];
  const aviso = (clave, fuente, motivo, fecha, enlace) => avisos.push({ clave, fuente, motivo, fecha: fecha || '', enlace });

  // Seguimientos del módulo (undefined = la fuente no se consultó).
  const segsDados = f.seguimientos !== undefined && f.seguimientos !== null;
  const segs = segsDados
    ? (Array.isArray(f.seguimientos) ? f.seguimientos.filter((s) => s && typeof s === 'object') : listaSeguimientos({ [mh]: f.seguimientos }))
    : [];
  const segActivos = segs.filter((s) => s.estado === 'ACTIVO');
  const segVencidos = segActivos.filter((s) => estadoDerivado(s, hoy) === 'vencido')
    .sort((a, b) => (diasAtraso(b, hoy) || 0) - (diasAtraso(a, hoy) || 0));
  segActivos.filter((s) => !segVencidos.includes(s)).forEach((s) => {
    aviso('seguimiento', 'Seguimientos', `Seguimiento activo al día${s.titulo ? ` (${txt(s.titulo)})` : ''}: próximo control ${fechaClSalud(s.proximoControl) || 'sin fecha'}`, isoDe(s.proximoControl), enlaceModulo('seguimientos', { mh }));
  });

  // Ciclo y días sin medir (sin fecha: «sin fecha», nunca 30 supuestos).
  const ciclo = cicloDelEquipo({ cicloCfg: f.cicloCfg, cicloEstandar, seguimientos: segActivos });
  const ultima = ultimaMedicionEquipo({ cicloCfg: f.cicloCfg, sapOrders: f.sapOrders, mh, seguimientos: segs });
  const diasSinMedir = ultima.fecha ? Math.max(0, diasEntre(ultima.fecha, hoy)) : null;
  if (diasSinMedir === null) aviso('ciclo', 'Control de Ciclos', `Días sin medir: sin fecha (no hay medición en la planilla de Ciclos, OM programada NOTI/CTEC ni control de seguimiento); ciclo del equipo ${ciclo.dias} d`, '', enlaceModulo('ciclos', { mh }));

  // OM SAP.
  const oms = omsPendientesEquipo(f.sapOrders || [], hoy, mh);
  if (oms.enPlazo.length) {
    aviso('om', 'Control SAP', `${plural(oms.enPlazo.length, 'OM pendiente', 'OM pendientes')} dentro de su semana PMS (${oms.enPlazo.slice(0, 3).map((o) => `${o.om || 's/n'}${o.semana ? ` ${o.semana}` : ''}`).join(', ')})`, oms.enPlazo[0].fin, enlaceModulo('sap', { mh, om: oms.enPlazo[0].om }));
  }

  // Vibración: la más reciente entre TAG/Dynamox (ISO con límites del equipo) e Informe OM.
  const informes = f.informesOm !== undefined && f.informesOm !== null
    ? lista(f.informesOm).filter((r) => normalizarMh(r.mh || r.equipo) === mh)
    : null;
  const ultimoInforme = informes && informes.length
    ? [...informes].sort((a, b) => String(isoDe(b.fechaInspeccion) || '').localeCompare(String(isoDe(a.fechaInspeccion) || '')) || (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))[0]
    : null;
  /** @type {{nivel:string, fecha:string, valor?:number|null, zona?:string, fuente?:string, om?:string}} */
  let vib = f.vibracion && f.vibracion.nivel ? { ...f.vibracion, fecha: isoDe(f.vibracion.fecha) } : { nivel: 'SIN_DATO', fecha: '', fuente: '' };
  if (ultimoInforme) {
    const fInf = isoDe(ultimoInforme.fechaInspeccion) || isoDe(ultimoInforme.timestamp);
    const nInf = nivelInformeOm(ultimoInforme);
    if (nInf !== 'SIN_DATO' && fInf && (!vib.fecha || fInf > vib.fecha)) {
      vib = { nivel: nInf, fecha: fInf, fuente: 'Informe OM', om: txt(ultimoInforme.om), valor: null, zona: '' };
    }
  }
  const fuenteVib = vib.fuente === 'Informe OM' ? 'Informes OM' : (vib.fuente === 'Dynamox' ? 'Sensores Dynamox' : 'Mediciones TAG');
  const enlaceVib = vib.fuente === 'Informe OM' ? enlaceModulo('informes', { mh, om: vib.om }) : (vib.fuente === 'Dynamox' ? enlaceModulo('dynamox', { mh }) : enlaceModulo('tag', { mh }));

  // Aceite (nivel absoluto) y tendencia D7720.
  const ace = f.aceite && f.aceite.nivel ? f.aceite : { nivel: 'SIN_DATO', fecha: '' };
  const tend = f.aceiteTendencia && f.aceiteTendencia.nivel ? f.aceiteTendencia : null;

  // Hallazgos abiertos del equipo.
  const hallAbiertos = lista(f.hallazgos).filter((h) => esHallazgoAbierto(h));
  const sevH = (h) => normalizarSeveridadHallazgo(h.severidad || h.criticidad || '');
  const peorHall = [...hallAbiertos].sort((a, b) => (sevH(a) === 'CRITICO' ? 0 : 1) - (sevH(b) === 'CRITICO' ? 0 : 1) || String(isoDe(b.fechaDeteccion || b.fecha)).localeCompare(String(isoDe(a.fechaDeteccion || a.fecha))))[0] || null;

  // Detenciones imprevistas (la ventana la da quien llama: 30 d).
  const dets = lista(f.detenciones);

  // RUL y anomalía del nightly.
  const rango = rangoRulDePrediccion(f.prediccion, { ahora });
  const anom = anomaliaDePrediccion(f.prediccion, { ahora });
  const fechaPred = isoDe(f.prediccion && f.prediccion.actualizadoEn);

  const salud = calcularIndiceSaludEquipo({
    nivelVibracion: vib.nivel,
    nivelAceite: ace.nivel,
    nivelTermografia: f.termografia && f.termografia.nivel ? f.termografia.nivel : 'SIN_DATO',
    hallazgosAbiertos: hallAbiertos,
    diasSinMedir,
    cicloDias: ciclo.dias,
    detencionesRecientes: dets,
    seguimientosVencidos: segVencidos,
    omVencidas: oms.vencidas,
    rul: rango ? { p50: rango.superado ? 0 : rango.p50, prob30: rango.prob30 } : null,
    anomalia: anom,
    tendenciaAceite: tend
  });

  // Fuente, fecha y enlace de cada punto.
  const esImprevista = (d) => (d.imprevista !== undefined ? Boolean(d.imprevista) : txt(d.tipo).toUpperCase() !== 'PLANIFICADA');
  const fechaDet = maxIso(...dets.filter(esImprevista).map((d) => isoDe(d.fecha)));
  const fechaHall = maxIso(...hallAbiertos.map((h) => isoDe(h.fechaDeteccion || h.fecha)));
  const mapa = {
    vibracion: () => ({ fuente: fuenteVib, fecha: vib.fecha, enlace: enlaceVib, extra: vib.fuente === 'Informe OM' ? `Informe OM${vib.om ? ` ${vib.om}` : ''} del ${fechaClSalud(vib.fecha)}` : (vib.valor !== null && vib.valor !== undefined ? `${String(vib.valor).replace('.', ',')} mm/s${vib.zona ? ` · ${vib.zona}` : ''}` : '') }),
    aceite: () => ({ fuente: 'Análisis de aceite', fecha: isoDe(ace.fecha), enlace: enlaceModulo('aceite', { mh }), extra: (ace.resumen || []).slice(0, 2).join(' · ') }),
    termografia: () => ({ fuente: 'Termografía', fecha: isoDe(f.termografia && f.termografia.fecha), enlace: enlaceModulo('informes', { mh }), extra: '' }),
    hallazgos: () => ({ fuente: 'Hallazgos', fecha: fechaHall, enlace: enlaceModulo('hallazgos', { mh, id: peorHall && peorHall.id ? peorHall.id : '' }), extra: peorHall ? txt(peorHall.componente || peorHall.descripcion).slice(0, 60) : '' }),
    detenciones: () => ({ fuente: 'Paradas', fecha: fechaDet, enlace: enlaceModulo('paradas', { mh }), extra: '' }),
    ciclo: () => ({ fuente: 'Control de Ciclos', fecha: ultima.fecha, enlace: enlaceModulo('ciclos', { mh }), extra: `última medición ${fechaClSalud(ultima.fecha)} (${ultima.fuente}${ultima.om ? ` ${ultima.om}` : ''}); ciclo ${ciclo.dias} d, ${ciclo.origen}` }),
    seguimientos: () => ({ fuente: 'Seguimientos', fecha: isoDe(segVencidos[0] && segVencidos[0].proximoControl), enlace: enlaceModulo('seguimientos', { mh }), extra: segVencidos.slice(0, 2).map((s) => `${txt(s.titulo) || 'seguimiento'}: control ${fechaClSalud(s.proximoControl)}, ${plural(diasAtraso(s, hoy) || 0, 'día', 'días')} de atraso`).join('; ') }),
    omVencidas: () => ({ fuente: 'Control SAP', fecha: oms.vencidas[0] ? oms.vencidas[0].fin : '', enlace: enlaceModulo('sap', { mh, om: oms.vencidas[0] ? oms.vencidas[0].om : '' }), extra: oms.vencidas.slice(0, 3).map((o) => `OM ${o.om || 's/n'}${o.semana ? ` (${o.semana})` : ''}${o.reprogramada ? ' reprogramada' : ''}`).join(', ') }),
    rul: () => ({ fuente: 'RUL nocturno', fecha: fechaPred, enlace: enlaceModulo('centro', { mh, hash: 'coRulSection' }), extra: rango && rango.prob30 !== null ? `${Math.round(rango.prob30 * 100)} % de llegar a zona D antes de 30 días` : '' }),
    anomalia: () => ({ fuente: 'Sensores Dynamox', fecha: anom ? anom.desde : '', enlace: enlaceModulo('dynamox', { mh }), extra: anom ? `desde ${fechaClSalud(anom.desde)}` : '' }),
    tendenciaAceite: () => ({ fuente: 'Análisis de aceite', fecha: isoDe(tend && tend.fecha) || isoDe(ace.fecha), enlace: enlaceModulo('aceite', { mh }), extra: tend && tend.razon ? txt(tend.razon).slice(0, 120) : '' })
  };
  const limitanteClave = { Vibraciones: 'vibracion', Aceite: 'aceite', 'Termografía': 'termografia', 'Hallazgo abierto': 'hallazgos', 'Detención imprevista': 'detenciones', 'RUL (zona D en 30 días)': 'rul' }[salud.limitante] || '';
  /** @type {FactorSalud[]} */
  const factores = (salud.factores || []).map((x) => {
    const m = x.clave === 'peorEstado' ? (limitanteClave && mapa[limitanteClave] ? mapa[limitanteClave]() : null) : (mapa[x.clave] ? mapa[x.clave]() : null);
    // motivo = detalle del índice + el dato que lo respalda; detalle queda corto (PanchItA tiene tope de caracteres).
    const motivo = m && m.extra && x.clave !== 'peorEstado' ? `${x.detalle} · ${m.extra}` : x.detalle;
    return {
      clave: x.clave,
      fuente: m ? m.fuente : '',
      factor: x.factor,
      motivo,
      detalle: x.detalle,
      puntos: x.puntos,
      fecha: m ? (m.fecha || '') : '',
      enlace: m ? m.enlace : enlaceModulo('centro', { mh })
    };
  });

  // Avisos sin puntos.
  if (f.grupo && Array.isArray(f.grupo.lineas) && f.grupo.lineas.length) {
    aviso('grupo', 'Mediciones TAG', `Fuera de su grupo (informativo, no es alarma): ${f.grupo.lineas.slice(0, 2).join('; ')}`, isoDe(f.grupo.fecha), enlaceModulo('tag', { mh }));
  }
  if (anom && !salud.desglose.anomalia) aviso('anomalia', 'Sensores Dynamox', 'Comportamiento anómalo vigente', anom.desde, enlaceModulo('dynamox', { mh }));

  // Confianza: fuentes con dato vigente.
  const fuentesConf = [];
  const conf = (fuente, vigente, detalle) => fuentesConf.push({ fuente, vigente: Boolean(vigente), detalle });
  const vibFechaMed = isoDe(f.vibracion && f.vibracion.fecha);
  conf('Vibración', vibFechaMed && diasEntre(vibFechaMed, hoy) <= ciclo.dias, vibFechaMed ? `última ${fechaClSalud(vibFechaMed)}` : 'sin dato');
  if (ace.nivel !== 'SIN_DATO' || isoDe(ace.fecha)) conf('Aceite', isoDe(ace.fecha) && diasEntre(isoDe(ace.fecha), hoy) <= DIAS_ACEITE_VIGENTE, isoDe(ace.fecha) ? `última muestra ${fechaClSalud(isoDe(ace.fecha))}` : 'sin fecha');
  const sensores = lista(f.sensoresDynamox);
  if (sensores.length) {
    const ult = maxIso(...sensores.map((s) => isoDe(s.fechaUltimaDescarga)));
    const vig = ult && diasEntre(ult, hoy) <= ciclo.dias;
    conf('Dynamox', vig, ult ? `última descarga ${fechaClSalud(ult)}` : 'sin descarga');
    if (!vig) aviso('dynamox', 'Sensores Dynamox', `Sensor Dynamox sin descarga en el ciclo (${ult ? `última ${fechaClSalud(ult)}` : 'sin fecha'}): la vibración puede estar vieja`, ult, enlaceModulo('dynamox', { mh }));
  }
  conf('Ciclo', diasSinMedir !== null && diasSinMedir <= ciclo.dias, ultima.fecha ? `última medición ${fechaClSalud(ultima.fecha)}` : 'sin fecha');
  conf('Seguimientos', segsDados, segsDados ? 'consultados' : 'no consultados');
  conf('Informes OM', informes !== null, informes !== null ? 'consultados' : 'no consultados');
  const vigentes = fuentesConf.filter((x) => x.vigente).length;
  const pct = fuentesConf.length ? Math.round((vigentes / fuentesConf.length) * 100) : 0;
  const confianza = { nivel: pct >= 75 ? 'alta' : (pct >= 40 ? 'media' : 'baja'), pct, fuentes: fuentesConf };

  return {
    version: VERSION_SALUD,
    mh,
    score: salud.score,
    indice: salud.indice,
    banda: salud.banda,
    peorEstado: salud.peorEstado,
    limitante: salud.limitante,
    desglose: salud.desglose,
    factores,
    avisos,
    confianza,
    ciclo: { dias: ciclo.dias, origen: ciclo.origen, ultimaMedicion: ultima.fecha, fuenteUltimaMedicion: ultima.fuente, diasSinMedir },
    calculadoEl: hoy
  };
}

/**
 * Texto corto del «por qué» v2: «Vibraciones −35: … (Mediciones TAG, 20-12-2026); …».
 * @param {{factores?: FactorSalud[]}} s
 */
export function textoPorQueSalud(s) {
  const f = (s && s.factores) || [];
  if (!f.length) return 'Ningún factor bajó el índice.';
  return f.map((x) => `${x.factor} ${String(x.puntos).replace('-', '−')}: ${x.motivo}${x.fuente ? ` (${x.fuente}${x.fecha ? `, ${fechaClSalud(x.fecha)}` : ', sin fecha'})` : ''}`).join('; ');
}
