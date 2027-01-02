// ============================================================================
// linea-tiempo-core.js — Línea de tiempo completa del equipo (etapa 3)
// ----------------------------------------------------------------------------
// Puro: sin Firebase, sin DOM ni el navegador. Junta en UNA lista cronológica todo
// lo que afecta la salud de un MH, con las MISMAS entradas que ya recibe
// saludActivoDe360 (el objeto currentData del Centro 360°): no hace lecturas
// nuevas ni duplica las de la página.
//
// Fuentes: mediciones TAG y Dynamox (máximo mm/s con zona ISO y límites del
// equipo), muestras de aceite, hallazgos (abierto / cerrado, lista única de
// estados cerrados de umbrales-norma), seguimientos (eventos y controles), OM
// SAP (programada, ejecutada, vencida según su semana PMS), Informes OM,
// detenciones de Paradas, RUL / zona D y anomalía Dynamox del análisis nocturno,
// intervenciones (y los hitos locales del navegador, marcados «solo en este
// equipo/navegador»), la última medición del ciclo y los cambios del índice de
// salud guardado (etapa 4: cambio de banda o salto ≥ 10 puntos, desde
// d.saludGuardada.historial, que la página ya leyó).
//
// Cada evento: { id, fecha ('aaaa-mm-dd' o '' = sin fecha), fuente, tipo,
// titulo, detalle, nivel, enlace (urlModulo con ?mh=/?id=/?om=), local? }.
// Orden: de la más nueva a la más antigua; los eventos sin fecha van al final.
// No cambia el índice, estados ni alarmas, y no escribe en la base.
// ============================================================================

import { esHallazgoAbierto, normalizarSeveridadHallazgo, limitesVibracionEquipo, evaluarVibracionConLimites } from './umbrales-norma.js?v=2026-12-26r31';
import { normalizarIntervencion, obtenerTipoIntervencion } from './intervenciones-core.js?v=2026-12-30v3';
import { maximosUltimaMedicion } from './centro-360-core.js?v=2027-01-01v9';
import { omsPendientesEquipo, nivelInformeOm } from './salud-activo-core.js?v=2027-01-01v5';
import { rangoRulDePrediccion } from './decision-rul.js?v=2027-01-01v3';
import { anomaliaDePrediccion } from './anomalia-dynamox.js?v=2026-12-27tw4';
import { calcularSemanaPms, hoySantiagoISO } from './semana-pms.js?v=2026-12-26a';
import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';
import { urlModulo } from './enlaces-equipo-core.js?v=2027-01-01v2';
import { eventosCambioSalud } from './salud-guardada-core.js?v=2027-01-01v1';

/** Fuentes en el orden de los filtros (y desempate dentro del mismo día). */
export const FUENTES_LINEA = Object.freeze([
  { clave: 'salud', etiqueta: 'Índice de salud' },
  { clave: 'detencion', etiqueta: 'Paradas' },
  { clave: 'intervencion', etiqueta: 'Intervenciones' },
  { clave: 'hallazgo', etiqueta: 'Hallazgos' },
  { clave: 'seguimiento', etiqueta: 'Seguimientos' },
  { clave: 'sap', etiqueta: 'OM SAP' },
  { clave: 'informe', etiqueta: 'Informes OM' },
  { clave: 'anomalia', etiqueta: 'Anomalía Dynamox' },
  { clave: 'rul', etiqueta: 'RUL / zona D' },
  { clave: 'aceite', etiqueta: 'Aceite' },
  { clave: 'tag', etiqueta: 'Mediciones TAG' },
  { clave: 'dynamox', etiqueta: 'Dynamox' },
  { clave: 'ciclo', etiqueta: 'Ciclo' }
]);
const PRIO = Object.fromEntries(FUENTES_LINEA.map((f, i) => [f.clave, i]));
const ETIQUETA = Object.fromEntries(FUENTES_LINEA.map((f) => [f.clave, f.etiqueta]));

/** Rangos del filtro de fechas. */
export const RANGOS_LINEA = Object.freeze([
  { clave: 'todo', etiqueta: 'Todo' },
  { clave: '30d', etiqueta: '30 días', dias: 30 },
  { clave: '90d', etiqueta: '90 días', dias: 90 },
  { clave: '6m', etiqueta: '6 meses', dias: 183 },
  { clave: '1a', etiqueta: '1 año', dias: 365 }
]);

/** Eventos por tanda en «Ver más» (no se pinta todo de una vez). */
export const TANDA_LINEA = 40;

export const TEXTO_LOCAL = 'Solo en este equipo/navegador';

const txt = (v) => String(v == null ? '' : v).trim();
const lista = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter((x) => x && typeof x === 'object');
const corto = (v, n = 140) => txt(v).replace(/\s+/g, ' ').slice(0, n);
const SEV_TXT = { CRITICO: 'crítico', ALERTA: 'en alerta', PRECAUCION: 'en precaución', NORMAL: 'normal' };
const nombrePropio = (s) => (s ? `${s.charAt(0)}${s.slice(1).toLowerCase()}` : '');

/**
 * Fecha aaaa-mm-dd desde ISO, dd-mm-aa(aa), dd/mm/aaaa, serial de Excel o marca
 * de tiempo (s o ms, hora de Chile). Año de 2 dígitos → 20aa. '' si no hay o no es válida.
 * @param {unknown} raw
 * @returns {string}
 */
export function fechaLinea(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return '';
    if (raw > 1e11) return hoySantiagoISO(new Date(raw));
    if (raw > 1e9) return hoySantiagoISO(new Date(raw * 1000));
    if (raw > 20000 && raw < 80000) return new Date((raw - 25569) * 86400000).toISOString().slice(0, 10);
    return '';
  }
  const s = txt(raw);
  let y; let m; let d;
  let r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (r) { [, y, m, d] = r; } else if ((r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?!\d)/))) {
    [, d, m, y] = r;
    if (y.length === 2) y = `20${y}`;
  } else if (/^\d{5}$/.test(s) || /^\d{10,13}$/.test(s)) {
    return fechaLinea(Number(s));
  } else return '';
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : '';
}

/** dd-mm-aaaa para mostrar; «sin fecha» si no hay. */
export const fechaClLinea = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : 'sin fecha');

const nivelAceite = (estado) => {
  const up = txt(estado).toUpperCase();
  if (!up) return 'SIN_DATO';
  if (/CRIT|ANORMAL|ROJO/.test(up)) return 'CRITICO';
  if (/ALERTA/.test(up)) return 'ALERTA';
  if (/PRECAU|AMARILL/.test(up)) return 'PRECAUCION';
  return 'NORMAL';
};

/**
 * Arma la línea de tiempo del equipo.
 * @param {Record<string, any>} data  currentData del Centro 360° (ensamblarDatosEquipo360 + lo que la página agrega)
 * @param {{ hitos?: Array<{fecha?: string, nota?: string, componente?: string}>, ahora?: number }} [op]
 * @returns {Array<{id:string, fecha:string, fuente:string, tipo:string, titulo:string, detalle:string, nivel:string, enlace:string, local?:boolean}>}
 */
export function construirLineaTiempoEquipo(data = {}, { hitos = [], ahora = Date.now() } = {}) {
  const d = data || {};
  const mh = normalizarMh(d.mh) || txt(d.mh).toUpperCase();
  const hoy = hoySantiagoISO(new Date(ahora));
  const ev = [];
  let n = 0;
  const push = (fuente, fecha, titulo, detalle, nivel, enlace, extra = {}) => {
    ev.push({ id: `${fuente}-${n++}`, fecha: fecha || '', fuente, tipo: ETIQUETA[fuente] || fuente, titulo, detalle: corto(detalle), nivel: nivel || 'SIN_DATO', enlace, ...extra });
  };
  const url = (modulo, p = {}) => urlModulo(modulo, { mh, ...p });

  // Vibración TAG / Dynamox: un evento por fecha y origen, con el máximo mm/s y la zona ISO (límites del equipo).
  const lim = limitesVibracionEquipo(d.asset || {}, { grupo: 'auto', soporte: 'auto' });
  const vib = {};
  lista(d.vibRecords).forEach((r) => {
    const origen = txt(r.origen).toLowerCase() === 'dynamox' ? 'dynamox' : 'tag';
    const f = fechaLinea(r.fecha);
    const k = `${origen}|${f}`;
    const max = maximosUltimaMedicion([r]).maxVib;
    const prev = vib[k];
    if (!prev) vib[k] = { origen, f, max, n: 1 };
    else { prev.n += 1; if (max !== null && (prev.max === null || max > prev.max)) prev.max = max; }
  });
  Object.values(vib).forEach(({ origen, f, max }) => {
    const e = evaluarVibracionConLimites(max, lim);
    const nombre = origen === 'dynamox' ? 'Lectura Dynamox' : 'Medición TAG';
    push(origen, f, max !== null ? `${nombre}, máximo ${max.toFixed(2).replace('.', ',')} mm/s` : `${nombre} registrada`,
      max !== null ? `${e.zona} ${lim.norma || ''}`.trim() : '', max !== null ? e.nivel : 'SIN_DATO', url(origen === 'dynamox' ? 'dynamox' : 'tag'));
  });

  // Aceite: una muestra por componente y fecha.
  Object.values(d.oilComponents || {}).forEach((comp) => {
    if (!comp || !Array.isArray(comp.samples)) return;
    const nombre = comp.id && comp.id !== 'GENERAL' ? comp.id : (comp.sheetName || '');
    const vistas = new Set();
    comp.samples.forEach((s) => {
      if (!s) return;
      const f = fechaLinea(s.fecha || s.fechaMuestra);
      if (f && vistas.has(f)) return;
      vistas.add(f);
      const estado = txt(s.estado || s.condicion || s.diagnostico);
      push('aceite', f, `Muestra de aceite${nombre ? ` ${nombre}` : ''}`, estado, nivelAceite(estado), url('aceite'));
    });
  });

  // Hallazgos: apertura y, si está cerrado (lista única de estados cerrados), cierre.
  lista(d.hallazgos).forEach((h) => {
    const sev = txt(h.severidad || h.criticidad).toUpperCase();
    const abierto = esHallazgoAbierto(h);
    const estado = txt(h.estado || 'ACTIVO').toUpperCase();
    const desc = h.descripcion || h.sintoma || h.componente || h.detalle || '';
    const enlace = url('hallazgos', { id: h.id || h.key || '' });
    push('hallazgo', fechaLinea(h.fechaDeteccion || h.fecha || h.fechaCreacion || h.createdAt),
      `Hallazgo ${SEV_TXT[normalizarSeveridadHallazgo(sev)] || ''} abierto`.replace(/\s+/g, ' '), desc, abierto ? normalizarSeveridadHallazgo(sev) : 'SIN_DATO', enlace);
    if (!abierto) {
      const fc = fechaLinea(h.fechaResuelto || h.fechaCierre || h.fechaSol || h.fechaResolucion);
      push('hallazgo', fc, `Hallazgo cerrado (${estado.toLowerCase()})`, desc, 'NORMAL', enlace);
    }
  });

  // Seguimientos: eventos del historial y controles (el evento CONTROL se muestra como su control).
  const segs = Array.isArray(d.seguimientos) ? d.seguimientos : Object.entries(d.seguimientos || {}).map(([id, s]) => (s && typeof s === 'object' ? { id, ...s } : null));
  const TIT_EV = { CREADO: 'Seguimiento creado', FRECUENCIA_ACORTADA: 'Frecuencia acortada', FRECUENCIA_EXTENDIDA: 'Frecuencia extendida', PAUSADO: 'Seguimiento pausado', REANUDADO: 'Seguimiento reanudado', CERRADO: 'Seguimiento cerrado', PUNTOS_CAMBIADOS: 'Puntos del seguimiento cambiados' };
  segs.filter((s) => s && typeof s === 'object').forEach((s) => {
    const titulo = txt(s.titulo);
    const evs = Object.values(s.eventos || {});
    if (!evs.some((e) => e && e.tipo === 'CREADO') && s.creadoEn) push('seguimiento', fechaLinea(s.creadoEn), `Seguimiento creado${s.plan && s.plan.frecuenciaDias ? `, cada ${s.plan.frecuenciaDias} d` : ''}`, titulo, 'SIN_DATO', url('seguimientos'));
    const prox = fechaLinea(s.proximoControl);
    if (txt(s.estado || 'ACTIVO') === 'ACTIVO' && prox) push('seguimiento', prox, prox < hoy ? 'Control de seguimiento vencido' : 'Próximo control de seguimiento', titulo, prox < hoy ? 'ALERTA' : 'SIN_DATO', url('seguimientos'));
    evs.forEach((e) => {
      if (!e || e.tipo === 'CONTROL') return;
      const frec = (e.tipo === 'FRECUENCIA_ACORTADA' || e.tipo === 'FRECUENCIA_EXTENDIDA') && e.de && e.a ? ` de ${e.de} a ${e.a} d` : (e.tipo === 'CREADO' && e.a ? `, cada ${e.a} d` : '');
      push('seguimiento', fechaLinea(e.fecha || e.ts), `${TIT_EV[e.tipo] || `Seguimiento: ${txt(e.tipo).toLowerCase()}`}${frec}`,
        [titulo, e.motivoTexto].filter(Boolean).join(' · '), e.tipo === 'FRECUENCIA_ACORTADA' ? 'PRECAUCION' : 'SIN_DATO', url('seguimientos'));
    });
    Object.values(s.controles || {}).forEach((c) => {
      if (!c) return;
      const dec = txt(c.decision).toLowerCase();
      const nres = Array.isArray(c.resultados) ? c.resultados.length : Object.keys(c.resultados || {}).length;
      push('seguimiento', fechaLinea(c.fecha || c.ts), `Control de seguimiento${dec ? `: ${dec}` : ''}`,
        [titulo, c.tendencia ? `tendencia ${txt(c.tendencia).toLowerCase()}` : '', nres ? `${nres} punto(s)` : '', c.om ? `OM ${txt(c.om)}` : '', c.nota].filter(Boolean).join(' · '),
        /EMPEOR|ALZA|SUBE/i.test(txt(c.tendencia)) ? 'PRECAUCION' : 'SIN_DATO', url('seguimientos'));
    });
  });

  // OM SAP: ejecutada (NOTI/CTEC con su fecha), programada dentro de su semana PMS o vencida.
  const oms = omsPendientesEquipo(d.sapOrders || [], hoy, mh);
  const pend = new Set();
  oms.vencidas.forEach((o) => { pend.add(o.om); push('sap', o.fin, `OM ${o.om || 's/n'} vencida${o.semana ? ` (${o.semana})` : ''}${o.reprogramada ? ', reprogramada' : ''}`, o.descripcion, 'ALERTA', url('sap', { om: o.om })); });
  oms.enPlazo.forEach((o) => { pend.add(o.om); push('sap', o.fin, `OM ${o.om || 's/n'} programada${o.semana ? ` (${o.semana})` : ''}${o.reprogramada ? ', reprogramada' : ''}`, o.descripcion, 'SIN_DATO', url('sap', { om: o.om })); });
  lista(d.sapOrders).forEach((o) => {
    const mhOm = normalizarMh(o.tagEquipo || o.equipo || o.mh);
    if (mh && mhOm && mhOm !== mh) return;
    const num = txt(o.numeroOrden || o.numeroAviso);
    if (pend.has(num) && num) return;
    const trabajo = o.descripcionTrabajo || '';
    const fNoti = fechaLinea(o.fechaNotificacion);
    const fCierre = fechaLinea(o.fechaCierre);
    const sem = (f) => (f ? ` · ${calcularSemanaPms(f).code}` : '');
    if (fNoti) push('sap', fNoti, `OM ${num || 's/n'} ejecutada (notificada)`, `${txt(trabajo)}${sem(fNoti)}`, 'NORMAL', url('sap', { om: num }));
    if (fCierre) push('sap', fCierre, `OM ${num || 's/n'} cerrada (${txt(o.estadoSAP) || 'CTEC'})`, `${txt(trabajo)}${sem(fCierre)}`, 'NORMAL', url('sap', { om: num }));
    if (!fNoti && !fCierre) push('sap', fechaLinea(o.fechaProgramada || o.fechaEjecucion), `OM ${num || 's/n'} ${txt(o.estadoSAP).toLowerCase() || 'sin estado'}`, trabajo, 'SIN_DATO', url('sap', { om: num }));
  });

  // Informes OM del MH.
  lista(d.informesOm).filter((r) => !mh || normalizarMh(r.mh || r.equipo) === mh).forEach((r) => {
    const niv = nivelInformeOm(r);
    push('informe', fechaLinea(r.fechaInspeccion || r.fecha || r.timestamp), `Informe OM${r.om ? ` ${txt(r.om)}` : ''}${niv !== 'SIN_DATO' ? `, ${nombrePropio(txt(r.criticidadGlobal || r.criticidad).toUpperCase())}` : ''}`,
      r.resumen || r.observaciones || r.tecnico || '', niv, url('informes', { om: r.om }));
  });

  // Detenciones de Paradas.
  lista(d.detenciones).forEach((det) => {
    const imprevista = det.imprevista !== undefined ? Boolean(det.imprevista) : txt(det.tipo).toUpperCase() !== 'PLANIFICADA';
    const catastrofica = imprevista && Boolean(det.catastrofica);
    const horas = Math.max(0, Number(det.horas) || 0);
    push('detencion', fechaLinea(det.fecha), `Detención ${catastrofica ? 'catastrófica' : (imprevista ? 'imprevista' : 'planificada')}${horas ? `, ${String(Math.round(horas * 10) / 10).replace('.', ',')} h` : ''}`,
      det.nota || det.motivo || '', catastrofica ? 'CRITICO' : (imprevista ? 'ALERTA' : 'SIN_DATO'), url('paradas'));
  });

  // RUL / zona D y anomalía del análisis nocturno (vigentes).
  const pred = d._prediccionRaw !== undefined ? d._prediccionRaw : d.prediccion;
  const rango = rangoRulDePrediccion(pred, { ahora });
  if (rango) {
    const p30 = rango.prob30 !== null ? `${Math.round(rango.prob30 * 100)} % de zona D en 30 días` : '';
    const niv = rango.superado || rango.p50 < 30 || (rango.prob30 !== null && rango.prob30 >= 0.5) ? 'CRITICO' : (rango.p50 < 90 ? 'ALERTA' : 'NORMAL');
    push('rul', fechaLinea(pred.actualizadoEn), rango.superado ? 'Zona D superada (RUL medido)' : `RUL P50 ${rango.p50} d (P10 ${rango.p10} d)`, [p30, rango.modelo ? `modelo ${rango.modelo}` : ''].filter(Boolean).join(' · '), niv, url('centro', { hash: 'coRulSection' }));
  }
  const anom = anomaliaDePrediccion(pred, { ahora });
  if (anom) push('anomalia', anom.desde, `Comportamiento anómalo Dynamox${anom.cruzaIso ? ', cruza ISO B/C' : ''}`, anom.variables.slice(0, 3).join(', '), anom.cruzaIso ? 'ALERTA' : 'PRECAUCION', url('dynamox'));

  // Intervenciones registradas y hitos locales (solo este navegador).
  lista(d.intervenciones).forEach((raw) => {
    const it = normalizarIntervencion(raw);
    const meta = obtenerTipoIntervencion(it.tipo);
    const seg = it.seguimiento || {};
    const suf = seg.activo ? (seg.estado === 'VALIDADO' ? ' · falla corregida' : ' · emergente activo') : '';
    push('intervencion', fechaLinea(it.fecha), `${meta.etiqueta}${it.componente ? ` · ${it.componente}` : ''}${suf}`,
      [it.otSap ? `OT ${it.otSap}` : '', it.nota, it.autor ? `(${it.autor})` : ''].filter(Boolean).join(' · '),
      seg.activo ? (seg.estado === 'VALIDADO' ? 'NORMAL' : 'ALERTA') : 'SIN_DATO', url('centro', { hash: 'coTimelineSection' }));
  });
  (Array.isArray(hitos) ? hitos : []).forEach((h) => {
    if (!h || typeof h !== 'object') return;
    push('intervencion', fechaLinea(h.fecha), `Hito: ${corto(h.nota, 80) || 'sin nota'}${h.componente ? ` · ${txt(h.componente)}` : ''}`, TEXTO_LOCAL, 'SIN_DATO', url('centro', { hash: 'coTimelineSection' }), { local: true });
  });

  // Índice de salud guardado (etapa 4): cambio de banda o salto ≥ 10 puntos.
  eventosCambioSalud(d.saludGuardada && d.saludGuardada.historial, { mh }).forEach((e) => push('salud', e.fecha, e.titulo, e.detalle, e.nivel, e.enlace));

  // Ciclo de medición.
  const uc = d.cicloCfg && d.cicloCfg.ultimoCiclo;
  if (uc) push('ciclo', fechaLinea(uc.fecha), 'Última medición del ciclo', uc.observacion || uc.estado || '', 'SIN_DATO', url('ciclos'));

  return ordenarLineaTiempo(ev);
}

/** Más nueva primero; mismo día por fuente (FUENTES_LINEA); sin fecha al final. */
export function ordenarLineaTiempo(eventos) {
  return [...eventos].sort((a, b) => {
    if (!a.fecha !== !b.fecha) return a.fecha ? -1 : 1;
    return b.fecha.localeCompare(a.fecha) || ((PRIO[a.fuente] ?? 99) - (PRIO[b.fuente] ?? 99)) || a.id.localeCompare(b.id, 'es', { numeric: true });
  });
}

/** Fecha desde la que muestra un rango ('' = todo). */
export function desdeRangoLinea(rango, hoyIso) {
  const r = RANGOS_LINEA.find((x) => x.clave === rango);
  if (!r || !r.dias || !/^\d{4}-\d{2}-\d{2}$/.test(String(hoyIso || ''))) return '';
  return new Date(Date.parse(`${hoyIso}T00:00:00Z`) - r.dias * 86400000).toISOString().slice(0, 10);
}

/**
 * Filtra por fuentes (vacío = todas) y rango. Con un rango, los eventos sin
 * fecha no se pueden ubicar y quedan fuera; con «Todo» van al final.
 * @param {Array<any>} eventos ordenados
 * @param {{fuentes?: string[], rango?: string, hoy?: string}} [f]
 */
export function filtrarLineaTiempo(eventos, { fuentes = [], rango = 'todo', hoy = hoySantiagoISO() } = {}) {
  const set = new Set(fuentes || []);
  const desde = desdeRangoLinea(rango, hoy);
  return (eventos || []).filter((e) => (!set.size || set.has(e.fuente)) && (!desde || (e.fecha && e.fecha >= desde)));
}

/** Cuántos eventos hay por fuente (para los filtros). */
export function contarPorFuente(eventos) {
  /** @type {Record<string, number>} */
  const c = {};
  (eventos || []).forEach((e) => { c[e.fuente] = (c[e.fuente] || 0) + 1; });
  return c;
}
