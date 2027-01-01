// @ts-check
// ============================================================================
// js/seguimientos-core.js — Módulo «Seguimientos» (núcleo puro)
// ----------------------------------------------------------------------------
// Un registro por seguimiento (equipo + puntos + origen + frecuencia) con su
// historial de EVENTOS (creado, acortado, extendido, control, pausado, cerrado…,
// siempre con motivo) y sus CONTROLES (valores por punto). Sin DOM ni Firebase:
// valida, calcula y devuelve PARCHES para `update()` de la RTDB.
//
// Dónde vive (decisión D1, sin tocar firebase-rules.json):
//   moncon_fichas_equipo_v1/seguimientos/{MH}/{segId}
//   La regla del nodo deja escribir a administrador y analista y no valida la
//   estructura: por eso el MH se valida aquí (MH_RE, el mismo de las reglas) y el
//   historial se protege en código: eventos y controles solo se AGREGAN (llaves
//   nuevas); ningún parche los cambia ni los borra (parcheSoloAgrega).
//
// Reglas (docs/PROPUESTA §4):
//   - Acortar, extender y cerrar exigen motivo (código; «OTRO» exige texto).
//   - El próximo control usa la MISMA regla de Hallazgos: proximoAlMarcar y
//     siguienteControl de js/hallazgos-seguimiento.js (se importan, no se copian).
//   - El módulo NO escribe cycleDays: Ciclos lo LEE (D3: un seguimiento activo
//     acorta el ciclo mostrado; el ciclo de 28 d lo sigue cerrando solo una OM
//     PROGRAMADA). Ver frecuenciaCicloPorEquipo.
//   - Hallazgos alimenta el módulo en un solo sentido (D2): idHallazgo().
// ============================================================================

import { proximoAlMarcar, siguienteControl, proximosControles, estadoControl, normalizarFrecuencia, normalizarFechasPlan, isoValido, sumarDias, FRECUENCIAS_RAPIDAS } from './hallazgos-seguimiento.js?v=2027-01-01v1';
import { calcularSemanaPms, inicioSemanaPmsISO, finSemanaPmsISO } from './semana-pms.js?v=2026-12-26a';
import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';

export { FRECUENCIAS_RAPIDAS, proximosControles };

/** MH válido (mismo patrón que firebase-rules.json para …/$mh). */
export const MH_RE = /^MH[0-9]{3,6}[A-Z]?$/;
export const ESTADOS = Object.freeze(['ACTIVO', 'PAUSADO', 'CERRADO']);
export const DECISIONES = Object.freeze(['MANTENER', 'ACORTAR', 'EXTENDER', 'CERRAR']);
export const TENDENCIAS = Object.freeze(['MEJORA', 'ESTABLE', 'EMPEORA']);
export const NIVELES = Object.freeze(['NORMAL', 'A1', 'A2', 'SIN_DATO']);
export const TECNICAS = Object.freeze(['vibracion', 'temperatura', 'cf', 'aceite', 'termografia']);
export const SEVERIDADES = Object.freeze(['CRITICA', 'ALTA', 'MEDIA', 'BAJA']);
/** Días antes del próximo control en que se avisa «vence pronto». */
export const DIAS_VENCE_PRONTO = 3;

export const TIPOS_ORIGEN = Object.freeze({
  hallazgo: 'Hallazgo',
  aviso_tag: 'Aviso TAG',
  aceite: 'Aceite',
  om_sap: 'OM SAP',
  dynamox: 'Dynamox',
  intervencion: 'Intervención',
  emergente: 'Emergente',
  manual: 'Manual'
});

/** Motivos codificados (lista única, la usan la página, el PDF y WhatsApp). */
export const MOTIVOS = Object.freeze({
  ACORTAR: Object.freeze({
    TENDENCIA_AL_ALZA: 'Tendencia al alza',
    CRUZA_A1: 'Cruza A1',
    CRUZA_A2: 'Cruza A2',
    ACEITE_EMPEORA: 'Aceite empeora',
    ANOMALIA_DYNAMOX: 'Anomalía Dynamox',
    FUERA_DE_GRUPO: 'Fuera de su grupo',
    PEDIDO_OPERACIONES: 'Pedido de operaciones',
    OTRO: 'Otro'
  }),
  EXTENDER: Object.freeze({
    ESTABLE_N_CONTROLES: 'Estable en los últimos controles',
    MEJORA_POST_INTERVENCION: 'Mejora post intervención',
    SIN_ACCESO_EQUIPO_DETENIDO: 'Sin acceso / equipo detenido',
    OTRO: 'Otro'
  }),
  CERRAR: Object.freeze({
    RESUELTO: 'Resuelto',
    DERIVADO_OM: 'Derivado a OM',
    SIN_DESVIACION: 'Sin desviación',
    REEMPLAZADO: 'Reemplazado',
    EQUIPO_BAJA: 'Equipo de baja'
  })
});

export const ETIQUETA_EVENTO = Object.freeze({
  CREADO: 'Creado',
  FRECUENCIA_ACORTADA: 'Frecuencia acortada',
  FRECUENCIA_EXTENDIDA: 'Frecuencia extendida',
  PUNTOS_CAMBIADOS: 'Puntos cambiados',
  CONTROL: 'Control',
  PAUSADO: 'Pausado',
  REANUDADO: 'Reanudado',
  CERRADO: 'Cerrado',
  REABIERTO: 'Reabierto',
  VINCULADO_OM: 'Vinculado a OM',
  ACTUALIZADO: 'Actualizado'
});

const txt = (v) => String(v == null ? '' : v).trim();
// MH con la regla única (equipos-maestro.normalizarMh); si no es MH, como antes.
const mhDe = (v) => normalizarMh(v) || txt(v).toUpperCase().replace(/[\s_-]+/g, '');
const lista = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter((x) => x && typeof x === 'object');

/** Ruta del módulo a partir de CONFIG_PLANTA.firebase.colecciones. */
export function rutaSeguimientos(colecciones) {
  return txt(colecciones && colecciones.seguimientos) || `${txt(colecciones && colecciones.fichasEquipo) || 'moncon_fichas_equipo_v1'}/seguimientos`;
}

/** MH normalizado y válido, o ''. */
export function mhValido(v) {
  const m = mhDe(v);
  return MH_RE.test(m) ? m : '';
}

/** Llave RTDB segura (sin . # $ [ ] /). */
export function llaveSegura(v) {
  return txt(v).replace(/[.#$[\]/]+/g, '_').slice(0, 120);
}

/** SEG_aaaammdd_<base36> */
export function nuevoIdSeguimiento(hoy, azar = Math.random()) {
  const d = (isoValido(hoy) || '0000-00-00').replace(/-/g, '');
  return `SEG_${d}_${Math.floor(azar * 36 ** 6).toString(36).padStart(6, '0')}`;
}

/** Id de un evento o control: orden cronológico por la marca de tiempo. */
export function nuevoIdEvento(prefijo, ahora, azar = Math.random()) {
  return `${prefijo}${Math.max(0, Math.round(Number(ahora) || 0)).toString(36).padStart(9, '0')}${Math.floor(azar * 36 ** 3).toString(36).padStart(3, '0')}`;
}

/**
 * Id libre para un evento/control: nunca pisa uno que ya existe en el registro
 * ni uno ya usado en el mismo parche (si la marca de tiempo coincide, avanza).
 * @param {any} seg @param {'eventos'|'controles'} campo @param {string} prefijo
 * @param {number} ahora @param {number|undefined} azar @param {Set<string>} [usados]
 */
export function idLibre(seg, campo, prefijo, ahora, azar, usados = new Set()) {
  const existentes = (seg && seg[campo]) || {};
  let t = Math.round(Number(ahora) || 0);
  let id = nuevoIdEvento(prefijo, t, azar);
  while (existentes[id] !== undefined || usados.has(id)) { t += 1; id = nuevoIdEvento(prefijo, t, azar); }
  usados.add(id);
  return id;
}

/** Seguimiento que nace de un hallazgo (D2): un id fijo por hallazgo, idempotente. */
export function idHallazgo(hallazgoId) {
  return `HAL_${llaveSegura(hallazgoId)}`;
}

/** Etiqueta del motivo (código o texto libre). */
export function etiquetaMotivo(tipo, codigo, texto = '') {
  const tabla = /** @type {Record<string, string>} */ (MOTIVOS[/** @type {'ACORTAR'|'EXTENDER'|'CERRAR'} */ (tipo)] || {});
  const base = tabla[txt(codigo)] || '';
  const libre = txt(texto);
  if (!base) return libre;
  if (txt(codigo) === 'OTRO') return libre || base;
  return libre ? `${base}: ${libre}` : base;
}

/** Motivo obligatorio: código válido; «OTRO» exige texto. Devuelve el error o ''. */
export function errorMotivo(tipo, codigo, texto) {
  const tabla = MOTIVOS[/** @type {'ACORTAR'|'EXTENDER'|'CERRAR'} */ (tipo)] || {};
  if (!txt(codigo) || !Object.prototype.hasOwnProperty.call(tabla, txt(codigo))) return 'Elige el motivo.';
  if (txt(codigo) === 'OTRO' && !txt(texto)) return 'Escribe el motivo (elegiste «Otro»).';
  return '';
}

/** Punto normalizado: { id, nombre, tecnica, direccion?, fuente }. */
export function normalizarPunto(p) {
  if (typeof p === 'string') p = { nombre: p };
  if (!p || typeof p !== 'object') return null;
  const nombre = txt(p.nombre || p.label || p.id);
  if (!nombre) return null;
  const tecnica = TECNICAS.includes(txt(p.tecnica)) ? txt(p.tecnica) : 'vibracion';
  /** @type {{id: string, nombre: string, tecnica: string, fuente: string, direccion?: string}} */
  const out = { id: llaveSegura(p.id || nombre), nombre, tecnica, fuente: txt(p.fuente) || 'manual' };
  if (txt(p.direccion)) out.direccion = txt(p.direccion);
  return out;
}

function planNormalizado(p) {
  return {
    frecuenciaDias: normalizarFrecuencia(p && (p.frecuenciaDias ?? p.frecuencia)),
    inicio: isoValido(p && p.inicio),
    fechas: normalizarFechasPlan(p && p.fechas)
  };
}
const planParaRegla = (plan) => ({ frecuencia: plan.frecuenciaDias, inicio: plan.inicio, fechas: plan.fechas });

/** Semana PMS de una fecha aaaa-mm-dd, o ''. */
export function semanaPmsDe(iso) {
  const d = isoValido(iso);
  return d ? calcularSemanaPms(d).code : '';
}

/**
 * Valida un seguimiento completo. Devuelve la lista de errores (vacía si está bien).
 * @param {any} s
 */
export function validarSeguimiento(s) {
  const e = [];
  if (!s || typeof s !== 'object') return ['Seguimiento vacío.'];
  if (!mhValido(s.mh)) e.push('Equipo inválido: usa el TAG MH (p. ej. MH2704).');
  if (!txt(s.id)) e.push('Falta el id.');
  if (!txt(s.titulo)) e.push('Escribe un título corto (qué se sigue).');
  if (!s.origen || !Object.prototype.hasOwnProperty.call(TIPOS_ORIGEN, txt(s.origen.tipo))) e.push('Origen inválido.');
  if (!ESTADOS.includes(txt(s.estado))) e.push('Estado inválido.');
  const f = Number(s.plan && s.plan.frecuenciaDias);
  if (!Number.isFinite(f) || f < 1 || f > 365) e.push('Frecuencia entre 1 y 365 días.');
  if (s.estado !== 'CERRADO' && !isoValido(s.proximoControl)) e.push('Falta el próximo control.');
  return e;
}

/**
 * Crea un seguimiento nuevo (con su evento CREADO).
 * @param {any} datos { mh, area, titulo, motivo, origen:{tipo,…}, puntos, frecuenciaDias, inicio, fechas, severidad, responsable, id? }
 * @param {{ hoy: string, por?: string, ahora?: number, azar?: number }} ctx
 * @returns {{ seg: any, errores: string[] }}
 */
export function crearSeguimiento(datos, ctx) {
  const hoy = isoValido(ctx && ctx.hoy);
  const ahora = Number(ctx && ctx.ahora) || Date.now();
  const por = txt(ctx && ctx.por);
  const mh = mhValido(datos && datos.mh);
  const plan = planNormalizado({ frecuenciaDias: datos && datos.frecuenciaDias, inicio: datos && datos.inicio, fechas: datos && datos.fechas });
  const proximo = isoValido(datos && datos.proximoControl) || proximoAlMarcar(planParaRegla(plan), hoy);
  const tipo = txt(datos && datos.origen && datos.origen.tipo) || 'manual';
  const origen = { ...(datos && datos.origen ? datos.origen : {}), tipo, fechaOrigen: isoValido(datos && datos.origen && datos.origen.fechaOrigen) || hoy };
  Object.keys(origen).forEach((k) => { if (origen[k] === undefined || origen[k] === '') delete origen[k]; });
  const id = txt(datos && datos.id) || nuevoIdSeguimiento(hoy, ctx && ctx.azar);
  const puntos = lista((datos && datos.puntos || []).map((p) => (typeof p === 'string' ? { nombre: p } : p))).map(normalizarPunto).filter(Boolean);
  const evId = nuevoIdEvento('E', ahora, ctx && ctx.azar);
  const seg = {
    id, mh, area: txt(datos && datos.area),
    titulo: txt(datos && datos.titulo),
    motivo: txt(datos && datos.motivo),
    origen,
    puntos,
    plan: { ...plan, inicio: plan.inicio || hoy },
    proximoControl: proximo,
    semanaPmsProximo: semanaPmsDe(proximo),
    estado: 'ACTIVO',
    creadoEn: ahora, creadoPor: por, actualizadoEn: ahora, actualizadoPor: por,
    eventos: { [evId]: { fecha: hoy, ts: ahora, por, tipo: 'CREADO', a: plan.frecuenciaDias, motivoTexto: txt(datos && datos.motivo) || `Origen: ${TIPOS_ORIGEN[tipo] || tipo}` } },
    controles: {}
  };
  if (SEVERIDADES.includes(txt(datos && datos.severidad))) seg.severidad = txt(datos.severidad);
  if (txt(datos && datos.responsable)) seg.responsable = txt(datos.responsable);
  const errores = validarSeguimiento(seg);
  if (!hoy) errores.push('Fecha de hoy inválida.');
  return { seg, errores };
}

/** Parche de alta: una sola ruta {MH}/{id} (update, nunca set del nodo). */
export function parcheAlta(seg) {
  return { [`${seg.mh}/${seg.id}`]: seg };
}

function base(seg) { return `${seg.mh}/${seg.id}`; }
function sello(seg, ctx, parche) {
  const ahora = Number(ctx && ctx.ahora) || Date.now();
  parche[`${base(seg)}/actualizadoEn`] = ahora;
  parche[`${base(seg)}/actualizadoPor`] = txt(ctx && ctx.por);
  return ahora;
}

/**
 * Cambiar la frecuencia con motivo obligatorio. Recalcula el próximo control
 * desde el último control (o el inicio) con la nueva frecuencia.
 * @returns {{ parche: Record<string, any>, errores: string[], evento?: any }}
 */
export function cambiarFrecuencia(seg, nueva, ctx) {
  const de = normalizarFrecuencia(seg && seg.plan && seg.plan.frecuenciaDias);
  const a = Math.round(Number(nueva));
  if (!Number.isFinite(a) || a < 1 || a > 365) return { parche: {}, errores: ['Frecuencia entre 1 y 365 días.'] };
  if (a === de) return { parche: {}, errores: ['La frecuencia es la misma.'] };
  const tipoMot = a < de ? 'ACORTAR' : 'EXTENDER';
  const err = errorMotivo(tipoMot, ctx && ctx.motivoCodigo, ctx && ctx.motivoTexto);
  if (err) return { parche: {}, errores: [err] };
  if (seg.estado === 'CERRADO') return { parche: {}, errores: ['El seguimiento está cerrado.'] };
  const parche = {};
  const usados = /** @type {Set<string>} */ (ctx && ctx.usados) || new Set();
  const ahora = sello(seg, ctx, parche);
  const hoy = isoValido(ctx && ctx.hoy);
  const ultimo = ultimoControl(seg);
  const desde = (ultimo && isoValido(ultimo.fecha)) || hoy;
  const plan = { ...planNormalizado(seg.plan), frecuenciaDias: a };
  const proximo = isoValido(ctx && ctx.proximo) || siguienteControl(planParaRegla(plan), desde);
  parche[`${base(seg)}/plan/frecuenciaDias`] = a;
  parche[`${base(seg)}/proximoControl`] = proximo;
  parche[`${base(seg)}/semanaPmsProximo`] = semanaPmsDe(proximo);
  const evento = { fecha: hoy, ts: ahora, por: txt(ctx && ctx.por), tipo: a < de ? 'FRECUENCIA_ACORTADA' : 'FRECUENCIA_EXTENDIDA', de, a, motivoCodigo: txt(ctx.motivoCodigo), motivoTexto: txt(ctx.motivoTexto) };
  parche[`${base(seg)}/eventos/${idLibre(seg, 'eventos', 'E', ahora, ctx && ctx.azar, usados)}`] = evento;
  return { parche, errores: [], evento };
}

/**
 * Registrar un control. La decisión ACORTAR/EXTENDER exige nueva frecuencia y
 * motivo; CERRAR exige resultado y motivo (cierra el seguimiento).
 * @param {any} seg
 * @param {any} c { fecha, om, fuente, resultados:[{puntoId,punto,valor,unidad,nivel}], tendencia, decision, nota,
 *                  nuevaFrecuencia, motivoCodigo, motivoTexto, resultado, proximo }
 * @param {{ hoy?: string, por?: string, ahora?: number, azar?: number, usados?: Set<string> }} ctx
 */
export function registrarControl(seg, c, ctx) {
  const e = [];
  if (!seg || seg.estado === 'CERRADO') return { parche: {}, errores: ['El seguimiento está cerrado.'] };
  const fecha = isoValido(c && c.fecha);
  if (!fecha) e.push('Fecha del control inválida.');
  const decision = DECISIONES.includes(txt(c && c.decision)) ? txt(c.decision) : 'MANTENER';
  const resultados = lista(c && c.resultados).map((r) => {
    const v = r.valor === '' || r.valor === null || r.valor === undefined ? null : Number(String(r.valor).replace(',', '.'));
    /** @type {any} */
    const o = { puntoId: llaveSegura(r.puntoId || r.punto), punto: txt(r.punto || r.puntoId), valor: Number.isFinite(v) ? v : null, nivel: NIVELES.includes(txt(r.nivel)) ? txt(r.nivel) : (Number.isFinite(v) ? 'NORMAL' : 'SIN_DATO') };
    if (txt(r.unidad)) o.unidad = txt(r.unidad);
    return o;
  }).filter((r) => r.punto);
  if (!resultados.length && !txt(c && c.nota)) e.push('Anota al menos un valor o una observación.');
  const de = normalizarFrecuencia(seg.plan && seg.plan.frecuenciaDias);
  let a = de;
  if (decision === 'ACORTAR' || decision === 'EXTENDER') {
    a = Math.round(Number(c && c.nuevaFrecuencia));
    if (!Number.isFinite(a) || a < 1 || a > 365) e.push('Nueva frecuencia entre 1 y 365 días.');
    else if (decision === 'ACORTAR' && a >= de) e.push(`Para acortar, la nueva frecuencia debe ser menor que ${de} días.`);
    else if (decision === 'EXTENDER' && a <= de) e.push(`Para extender, la nueva frecuencia debe ser mayor que ${de} días.`);
    const err = errorMotivo(decision, c && c.motivoCodigo, c && c.motivoTexto);
    if (err) e.push(err);
  }
  if (decision === 'CERRAR') {
    const err = errorMotivo('CERRAR', c && (c.resultado || c.motivoCodigo), c && c.motivoTexto);
    if (err) e.push(err === 'Elige el motivo.' ? 'Elige el resultado del cierre.' : err);
    if (!txt(c && c.motivoTexto)) e.push('Escribe el motivo del cierre.');
  }
  if (e.length) return { parche: {}, errores: e };
  const parche = {};
  const usados = /** @type {Set<string>} */ (ctx && ctx.usados) || new Set();
  const ahora = sello(seg, ctx, parche);
  const por = txt(ctx && ctx.por);
  const ctrlId = idLibre(seg, 'controles', 'C', ahora, ctx && ctx.azar, usados);
  /** @type {any} */
  const control = { fecha, ts: ahora, fuente: ['manual', 'tag', 'aceite', 'dynamox', 'hallazgo'].includes(txt(c.fuente)) ? txt(c.fuente) : 'manual', resultados, decision, nota: txt(c.nota), por };
  if (TENDENCIAS.includes(txt(c.tendencia))) control.tendencia = txt(c.tendencia);
  if (txt(c.om)) control.om = txt(c.om);
  if (decision === 'ACORTAR' || decision === 'EXTENDER') { control.frecuenciaDe = de; control.frecuenciaA = a; control.motivoCodigo = txt(c.motivoCodigo); control.motivoTexto = txt(c.motivoTexto); }
  if (decision === 'CERRAR') { control.motivoCodigo = txt(c.resultado || c.motivoCodigo); control.motivoTexto = txt(c.motivoTexto); }
  parche[`${base(seg)}/controles/${ctrlId}`] = control;
  parche[`${base(seg)}/eventos/${idLibre(seg, 'eventos', 'E', ahora, ctx && ctx.azar, usados)}`] = { fecha, ts: ahora, por, tipo: 'CONTROL', controlId: ctrlId, motivoTexto: txt(c.nota) || `${resultados.length} punto(s) medidos` };
  if (decision === 'CERRAR') {
    Object.assign(parche, parcheCierre(seg, { resultado: control.motivoCodigo, motivo: control.motivoTexto, om: control.om, fecha }, { ...ctx, ahora: ahora + 1, usados }));
    return { parche, errores: [], control };
  }
  const plan = { ...planNormalizado(seg.plan), frecuenciaDias: a };
  const proximo = isoValido(c.proximo) || siguienteControl(planParaRegla(plan), fecha);
  parche[`${base(seg)}/proximoControl`] = proximo;
  parche[`${base(seg)}/semanaPmsProximo`] = semanaPmsDe(proximo);
  if (a !== de) {
    parche[`${base(seg)}/plan/frecuenciaDias`] = a;
    parche[`${base(seg)}/eventos/${idLibre(seg, 'eventos', 'E', ahora + 1, ctx && ctx.azar, usados)}`] = { fecha, ts: ahora + 1, por, tipo: a < de ? 'FRECUENCIA_ACORTADA' : 'FRECUENCIA_EXTENDIDA', de, a, motivoCodigo: txt(c.motivoCodigo), motivoTexto: txt(c.motivoTexto), controlId: ctrlId };
  }
  return { parche, errores: [], control };
}

function parcheCierre(seg, d, ctx) {
  const parche = {};
  const usados = /** @type {Set<string>} */ (ctx && ctx.usados) || new Set();
  const ahora = Number(ctx && ctx.ahora) || Date.now();
  const por = txt(ctx && ctx.por);
  const fecha = isoValido(d.fecha) || isoValido(ctx && ctx.hoy);
  parche[`${base(seg)}/estado`] = 'CERRADO';
  parche[`${base(seg)}/cierre`] = { fecha, resultado: txt(d.resultado), motivo: txt(d.motivo), por, ...(txt(d.om) ? { om: txt(d.om) } : {}) };
  parche[`${base(seg)}/actualizadoEn`] = ahora;
  parche[`${base(seg)}/actualizadoPor`] = por;
  parche[`${base(seg)}/eventos/${idLibre(seg, 'eventos', 'E', ahora, ctx && ctx.azar, usados)}`] = { fecha, ts: ahora, por, tipo: 'CERRADO', motivoCodigo: txt(d.resultado), motivoTexto: txt(d.motivo) };
  return parche;
}

/** Cerrar con resultado y motivo obligatorios. */
export function cerrarSeguimiento(seg, d, ctx) {
  if (!seg || seg.estado === 'CERRADO') return { parche: {}, errores: ['Ya está cerrado.'] };
  const err = errorMotivo('CERRAR', d && d.resultado, d && d.motivo);
  const e = [];
  if (err) e.push('Elige el resultado del cierre.');
  if (!txt(d && d.motivo)) e.push('Escribe el motivo del cierre.');
  if (e.length) return { parche: {}, errores: e };
  return { parche: parcheCierre(seg, d, ctx), errores: [] };
}

/** Pausar (equipo detenido / Stand By: no vence) o reanudar, con motivo. */
export function pausarReanudar(seg, pausar, ctx) {
  if (!seg || seg.estado === 'CERRADO') return { parche: {}, errores: ['El seguimiento está cerrado.'] };
  if (!txt(ctx && ctx.motivoTexto)) return { parche: {}, errores: ['Escribe el motivo.'] };
  if (pausar && seg.estado === 'PAUSADO') return { parche: {}, errores: ['Ya está pausado.'] };
  if (!pausar && seg.estado !== 'PAUSADO') return { parche: {}, errores: ['No está pausado.'] };
  const parche = {};
  const usados = /** @type {Set<string>} */ (ctx && ctx.usados) || new Set();
  const ahora = sello(seg, ctx, parche);
  const hoy = isoValido(ctx && ctx.hoy);
  parche[`${base(seg)}/estado`] = pausar ? 'PAUSADO' : 'ACTIVO';
  if (!pausar) {
    // Al reanudar: la fecha puntual pendiente más cercana o hoy + frecuencia.
    const pl = planNormalizado(seg.plan);
    const proximo = proximoAlMarcar({ frecuencia: pl.frecuenciaDias, fechas: pl.fechas }, hoy);
    parche[`${base(seg)}/proximoControl`] = proximo;
    parche[`${base(seg)}/semanaPmsProximo`] = semanaPmsDe(proximo);
  }
  parche[`${base(seg)}/eventos/${idLibre(seg, 'eventos', 'E', ahora, ctx && ctx.azar, usados)}`] = { fecha: hoy, ts: ahora, por: txt(ctx.por), tipo: pausar ? 'PAUSADO' : 'REANUDADO', motivoTexto: txt(ctx.motivoTexto) };
  return { parche, errores: [] };
}

/** Cambiar los puntos seguidos (evento PUNTOS_CAMBIADOS con de → a). */
export function cambiarPuntos(seg, puntos, ctx) {
  const nuevos = lista((puntos || []).map((p) => (typeof p === 'string' ? { nombre: p } : p))).map(normalizarPunto).filter(Boolean);
  const antes = (seg.puntos || []).map((p) => p.nombre).join(', ');
  const despues = nuevos.map((p) => p && p.nombre).join(', ');
  if (antes === despues) return { parche: {}, errores: ['Los puntos son los mismos.'] };
  const parche = {};
  const usados = /** @type {Set<string>} */ (ctx && ctx.usados) || new Set();
  const ahora = sello(seg, ctx, parche);
  parche[`${base(seg)}/puntos`] = nuevos;
  parche[`${base(seg)}/eventos/${idLibre(seg, 'eventos', 'E', ahora, ctx && ctx.azar, usados)}`] = { fecha: isoValido(ctx && ctx.hoy), ts: ahora, por: txt(ctx && ctx.por), tipo: 'PUNTOS_CAMBIADOS', de: antes || '—', a: despues || '—', motivoTexto: txt(ctx && ctx.motivoTexto) || 'Cambio de puntos' };
  return { parche, errores: [] };
}

/**
 * Protección del historial en código: un parche no puede tocar un evento o un
 * control que ya existe, ni borrar (null) nada bajo eventos/controles, ni
 * reemplazar el registro completo de un seguimiento existente.
 * @param {Record<string, any>} existentes  mapa {MH: {segId: seg}} (lo leído)
 * @param {Record<string, any>} parche
 * @returns {string[]} problemas (vacío = se puede escribir)
 */
export function parcheSoloAgrega(existentes, parche) {
  const p = [];
  for (const [ruta, valor] of Object.entries(parche || {})) {
    const partes = ruta.split('/');
    const [mh, id, campo, hijo] = partes;
    if (!MH_RE.test(mh || '')) { p.push(`MH inválido en ${ruta}`); continue; }
    if (!id) { p.push(`ruta sin seguimiento: ${ruta}`); continue; }
    const seg = existentes && existentes[mh] && existentes[mh][id];
    if (partes.length === 2 && seg) p.push(`no se reemplaza un seguimiento existente: ${ruta}`);
    if (campo === 'eventos' || campo === 'controles') {
      if (valor === null) p.push(`no se borra historial: ${ruta}`);
      if (!hijo && seg) p.push(`no se reemplaza ${campo} completo: ${ruta}`);
      if (hijo && seg && seg[campo] && seg[campo][hijo] !== undefined) p.push(`no se cambia historial existente: ${ruta}`);
      if (partes.length > 4) p.push(`no se edita dentro de un ${campo === 'eventos' ? 'evento' : 'control'}: ${ruta}`);
    }
  }
  return p;
}

/** Aplana {MH: {id: seg}} a una lista, descartando MH inválidos y registros rotos. */
export function listaSeguimientos(raw) {
  const out = [];
  for (const [mh, porId] of Object.entries(raw || {})) {
    if (!MH_RE.test(mh) || !porId || typeof porId !== 'object') continue;
    for (const [id, s] of Object.entries(porId)) {
      if (!s || typeof s !== 'object') continue;
      out.push({ ...s, id: txt(s.id) || id, mh, estado: ESTADOS.includes(txt(s.estado)) ? txt(s.estado) : 'ACTIVO' });
    }
  }
  return out;
}

/** Eventos ordenados (más antiguo primero). */
export function eventosOrdenados(seg) {
  return Object.entries((seg && seg.eventos) || {}).map(([id, e]) => ({ id, ...e }))
    .sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0) || String(a.fecha || '').localeCompare(String(b.fecha || '')) || a.id.localeCompare(b.id));
}

/** Controles ordenados por fecha (más antiguo primero). */
export function controlesOrdenados(seg) {
  return Object.entries((seg && seg.controles) || {}).map(([id, c]) => ({ id, ...c }))
    .sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')) || (Number(a.ts) || 0) - (Number(b.ts) || 0));
}

export function ultimoControl(seg) {
  const c = controlesOrdenados(seg);
  return c.length ? c[c.length - 1] : null;
}

/**
 * Estado a mostrar: 'cerrado' | 'pausado' | 'vencido' | 'hoy' | 'vence-pronto' (≤ 3 d) | 'al-dia'.
 */
export function estadoDerivado(seg, hoy) {
  if (!seg) return 'al-dia';
  if (seg.estado === 'CERRADO') return 'cerrado';
  if (seg.estado === 'PAUSADO') return 'pausado';
  const est = estadoControl(seg.proximoControl, hoy);
  if (est === 'vencido' || est === 'hoy') return est;
  const limite = sumarDias(hoy, DIAS_VENCE_PRONTO);
  if (limite && isoValido(seg.proximoControl) && seg.proximoControl <= limite) return 'vence-pronto';
  return 'al-dia';
}

export const ETIQUETA_ESTADO = Object.freeze({ cerrado: 'Cerrado', pausado: 'Pausado', vencido: 'Vencido', hoy: 'Vence hoy', 'vence-pronto': 'Vence pronto', 'al-dia': 'Al día' });

/** Días de atraso (positivo) o que faltan (negativo) al próximo control. */
export function diasAtraso(seg, hoy) {
  const p = isoValido(seg && seg.proximoControl);
  const h = isoValido(hoy);
  if (!p || !h) return null;
  return Math.round((Date.parse(`${h}T00:00:00Z`) - Date.parse(`${p}T00:00:00Z`)) / 86400000);
}

/** ¿Cambió la frecuencia en los últimos `dias`? 'acortada' | 'extendida' | '' (el último cambio manda). */
export function cambioFrecuenciaReciente(seg, hoy, dias = 30) {
  const desde = sumarDias(hoy, -dias);
  const ev = eventosOrdenados(seg).filter((e) => (e.tipo === 'FRECUENCIA_ACORTADA' || e.tipo === 'FRECUENCIA_EXTENDIDA') && isoValido(e.fecha) && e.fecha >= desde);
  if (!ev.length) return '';
  return ev[ev.length - 1].tipo === 'FRECUENCIA_ACORTADA' ? 'acortada' : 'extendida';
}

/** OM del mismo MH en la semana PMS dada (sap_ordenes_v2 o legado). */
export function omDeSemana(ordenes, mh, semana) {
  const m = mhDe(mh);
  return lista(ordenes).filter((o) => mhDe(o.tagEquipo || o.equipo) === m && txt(o.semanaPlanificada).toUpperCase() === txt(semana).toUpperCase())
    .sort((a, b) => String(a.numeroOrden || '').localeCompare(String(b.numeroOrden || '')));
}

/**
 * KPI de la lista: activos · vencidos · de la semana PMS · acortados en 30 d · cerrados este mes.
 */
export function kpisSeguimientos(segs, hoy, semana) {
  const mes = txt(hoy).slice(0, 7);
  const act = segs.filter((s) => s.estado !== 'CERRADO');
  return {
    activos: act.filter((s) => s.estado === 'ACTIVO').length,
    pausados: act.filter((s) => s.estado === 'PAUSADO').length,
    vencidos: act.filter((s) => estadoDerivado(s, hoy) === 'vencido').length,
    semana: act.filter((s) => s.estado === 'ACTIVO' && (s.semanaPmsProximo || semanaPmsDe(s.proximoControl)) === semana).length,
    acortados30: act.filter((s) => cambioFrecuenciaReciente(s, hoy, 30) === 'acortada').length,
    cerradosMes: segs.filter((s) => s.estado === 'CERRADO' && txt(s.cierre && s.cierre.fecha).slice(0, 7) === mes).length
  };
}

/**
 * Filtro de la lista. f: { area, origen, estado ('ABIERTOS'|'ACTIVO'|'PAUSADO'|'CERRADO'|'VENCIDO'|''), semana, sinOm, texto }
 * `ordenes` solo se usa con sinOm.
 */
export function filtrarSeguimientos(segs, f = {}, hoy = '', ordenes = []) {
  const q = txt(f.texto).toUpperCase();
  return segs.filter((s) => {
    if (f.area && txt(s.area) !== f.area) return false;
    if (f.origen && txt(s.origen && s.origen.tipo) !== f.origen) return false;
    const est = f.estado || 'ABIERTOS';
    if (est === 'ABIERTOS' && s.estado === 'CERRADO') return false;
    if (['ACTIVO', 'PAUSADO', 'CERRADO'].includes(est) && s.estado !== est) return false;
    if (est === 'VENCIDO' && estadoDerivado(s, hoy) !== 'vencido') return false;
    const sem = s.semanaPmsProximo || semanaPmsDe(s.proximoControl);
    if (f.semana && sem !== f.semana) return false;
    if (f.sinOm && (s.estado === 'CERRADO' || omDeSemana(ordenes, s.mh, sem).length)) return false;
    if (q && !`${s.mh} ${s.titulo} ${s.area} ${s.motivo}`.toUpperCase().includes(q)) return false;
    return true;
  });
}

const ORDEN_ESTADO = { vencido: 0, hoy: 1, 'vence-pronto': 2, 'al-dia': 3, pausado: 4, cerrado: 5 };
/** Orden de la lista: vencidos primero, luego por próximo control y MH. */
export function ordenarSeguimientos(segs, hoy) {
  return segs.slice().sort((a, b) => ORDEN_ESTADO[estadoDerivado(a, hoy)] - ORDEN_ESTADO[estadoDerivado(b, hoy)]
    || String(a.proximoControl || '9999').localeCompare(String(b.proximoControl || '9999'))
    || a.mh.localeCompare(b.mh));
}

/** Historial de un equipo: todos sus seguimientos (abiertos primero, luego cerrados por fecha). */
export function historialEquipo(segs, mh) {
  const m = mhDe(mh);
  return segs.filter((s) => s.mh === m).sort((a, b) => Number(a.estado === 'CERRADO') - Number(b.estado === 'CERRADO') || (Number(b.creadoEn) || 0) - (Number(a.creadoEn) || 0));
}

/**
 * Para Control de Ciclos (D3): menor frecuencia de los seguimientos ACTIVOS por
 * equipo. Ciclos la usa para acortar el ciclo mostrado; no escribe nada.
 * @returns {Record<string, { dias: number, n: number, titulo: string }>}
 */
export function frecuenciaCicloPorEquipo(segs) {
  /** @type {Record<string, { dias: number, n: number, titulo: string }>} */
  const out = {};
  segs.forEach((s) => {
    if (s.estado !== 'ACTIVO' || !MH_RE.test(s.mh)) return;
    const d = normalizarFrecuencia(s.plan && s.plan.frecuenciaDias);
    const prev = out[s.mh];
    if (!prev) out[s.mh] = { dias: d, n: 1, titulo: txt(s.titulo) };
    else { prev.n += 1; if (d < prev.dias) { prev.dias = d; prev.titulo = txt(s.titulo); } }
  });
  return out;
}

/** Texto del origen: «Hallazgo · detalle», «Aviso TAG · A1 7,8 mm/s». */
export function textoOrigen(o) {
  if (!o) return TIPOS_ORIGEN.manual;
  const partes = [TIPOS_ORIGEN[txt(o.tipo)] || txt(o.tipo) || TIPOS_ORIGEN.manual];
  if (txt(o.detalle)) partes.push(txt(o.detalle));
  if (txt(o.om)) partes.push(`OM ${txt(o.om)}`);
  if (txt(o.aviso)) partes.push(`aviso ${txt(o.aviso)}`);
  return partes.join(' · ');
}

/**
 * Seguimientos hechos el día ymd (bitácora diaria SAP): un ítem por control
 * registrado ese día, más los cambios de frecuencia, pausas y cierres sin
 * control ese día. Forma de `seguimientos` de textoControlSapWa. Todo el texto
 * va completo.
 */
export function seguimientosModuloDelDia(segs, ymd) {
  const out = [];
  segs.forEach((s) => {
    const cab = { mh: s.mh, area: s.area, titulo: s.titulo, origen: textoOrigen(s.origen), puntos: (s.puntos || []).map((p) => p.nombre), hallazgoId: s.origen && s.origen.hallazgoId, segId: s.id };
    const ctrls = controlesOrdenados(s).filter((c) => c.fecha === ymd);
    const usados = new Set(ctrls.map((c) => c.id));
    ctrls.forEach((c) => {
      out.push({
        ...cab,
        resultados: (c.resultados || []).map((r) => ({ punto: r.punto, valor: r.valor, unidad: r.unidad, nivel: r.nivel })),
        tendencia: c.tendencia, nota: c.nota, decision: c.decision, om: c.om,
        frecuenciaDe: c.frecuenciaDe, frecuenciaA: c.frecuenciaA || normalizarFrecuencia(s.plan && s.plan.frecuenciaDias),
        motivo: c.decision === 'CERRAR' ? etiquetaMotivo('CERRAR', c.motivoCodigo, c.motivoTexto) : etiquetaMotivo(c.decision === 'EXTENDER' ? 'EXTENDER' : 'ACORTAR', c.motivoCodigo, c.motivoTexto),
        proximo: c.decision === 'CERRAR' ? '' : (s.proximoControl || ''),
        por: c.por, hora: Number(c.ts) || undefined
      });
    });
    eventosOrdenados(s).filter((e) => e.fecha === ymd && !usados.has(e.controlId) && ['FRECUENCIA_ACORTADA', 'FRECUENCIA_EXTENDIDA', 'CERRADO', 'PAUSADO', 'REANUDADO', 'CREADO'].includes(e.tipo)).forEach((e) => {
      const decision = { FRECUENCIA_ACORTADA: 'ACORTAR', FRECUENCIA_EXTENDIDA: 'EXTENDER', CERRADO: 'CERRAR' }[e.tipo] || '';
      const tipoMot = decision === 'EXTENDER' ? 'EXTENDER' : (decision === 'CERRAR' ? 'CERRAR' : 'ACORTAR');
      out.push({
        ...cab,
        nota: e.tipo === 'CREADO' ? `Seguimiento abierto. ${txt(s.motivo)}`.trim() : (e.tipo === 'PAUSADO' || e.tipo === 'REANUDADO' ? `${ETIQUETA_EVENTO[e.tipo]}.` : ''),
        decision, frecuenciaDe: e.de, frecuenciaA: e.a || normalizarFrecuencia(s.plan && s.plan.frecuenciaDias),
        motivo: e.tipo === 'CREADO' ? '' : (e.motivoCodigo ? etiquetaMotivo(tipoMot, e.motivoCodigo, e.motivoTexto) : txt(e.motivoTexto)),
        proximo: decision === 'CERRAR' || e.tipo === 'PAUSADO' ? '' : (s.proximoControl || ''),
        por: e.por, hora: Number(e.ts) || undefined
      });
    });
  });
  return out;
}

/** Semana PMS con sus fechas: { codigo, inicio, fin }. */
export function semanaConFechas(codigo) {
  return { codigo, inicio: inicioSemanaPmsISO(codigo), fin: finSemanaPmsISO(codigo) };
}

/**
 * Sugerencias (no se crea nada solo): equipos con A1/A2 TAG, aceite A1 o
 * anomalía Dynamox que NO tienen un seguimiento abierto.
 * @param {Array<{mh:string, area?:string, fuente:'aviso_tag'|'aceite'|'dynamox', nivel?:string, detalle?:string, fecha?:string, puntos?:any[]}>} candidatos
 * @param {any[]} segs
 */
export function sugerenciasSeguimiento(candidatos, segs) {
  const abiertos = new Set(segs.filter((s) => s.estado !== 'CERRADO').map((s) => s.mh));
  const porMh = new Map();
  lista(candidatos).forEach((c) => {
    const mh = mhValido(c.mh);
    if (!mh || abiertos.has(mh)) return;
    const prev = porMh.get(mh);
    const peso = (x) => ({ A2: 0, A1: 1 }[txt(x.nivel)] ?? 2);
    if (!prev || peso(c) < peso(prev)) porMh.set(mh, { ...c, mh });
  });
  return [...porMh.values()].sort((a, b) => ({ A2: 0, A1: 1 }[txt(a.nivel)] ?? 2) - ({ A2: 0, A1: 1 }[txt(b.nivel)] ?? 2) || a.mh.localeCompare(b.mh));
}

/** Filas CSV (encabezado + una fila por seguimiento). */
export function filasCsvSeguimientos(segs, hoy) {
  const filas = [['MH', 'Área', 'Título', 'Origen', 'Puntos', 'Frecuencia (d)', 'Próximo control', 'Semana PMS', 'Estado', 'Motivo', 'Último control', 'Creado por']];
  segs.forEach((s) => {
    const u = ultimoControl(s);
    filas.push([s.mh, txt(s.area), txt(s.titulo), textoOrigen(s.origen), (s.puntos || []).map((p) => p.nombre).join(' | '), String(normalizarFrecuencia(s.plan && s.plan.frecuenciaDias)),
      txt(s.proximoControl), txt(s.semanaPmsProximo || semanaPmsDe(s.proximoControl)), ETIQUETA_ESTADO[estadoDerivado(s, hoy)], txt(s.motivo), u ? txt(u.fecha) : '', txt(s.creadoPor)]);
  });
  return filas;
}
