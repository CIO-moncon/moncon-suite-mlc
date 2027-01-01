// @ts-check
// ============================================================================
// js/seguimientos-integracion-core.js — Cómo los otros módulos alimentan y leen
// «Seguimientos» (núcleo puro, sin DOM ni Firebase)
// ----------------------------------------------------------------------------
// - Hallazgos → módulo, en un solo sentido (D2): un hallazgo marcado «En
//   seguimiento» crea o actualiza el seguimiento HAL_<id> (parcheDesdeHallazgo);
//   al cerrar el hallazgo se PREGUNTA si cerrar también el seguimiento
//   (parcheCierreDesdeHallazgo). El módulo nunca escribe el hallazgo.
// - «Crear seguimiento» desde TAG, Aceite, Centro 360°, Control SAP y la
//   emergente abre seguimientos.html?nuevo=1&… (urlNuevoSeguimiento).
// - Bitácora diaria SAP: une los seguimientos del día de los hallazgos con los
//   del módulo sin repetir el mismo hallazgo (unirSeguimientosBitacora) y cuenta
//   los de la semana PMS (resumenSemanaModulo).
// Todo parche pasa después por parcheSoloAgrega (historial solo para agregar).
// ============================================================================

import { crearSeguimiento, parcheAlta, idHallazgo, idLibre, cerrarSeguimiento, semanaPmsDe, mhValido, omDeSemana, TIPOS_ORIGEN } from './seguimientos-core.js?v=2027-01-01av1';
import { normalizarFrecuencia, normalizarFechasPlan, isoValido } from './hallazgos-seguimiento.js?v=2027-01-01v1';

const txt = (v) => String(v == null ? '' : v).trim();
const SEVERIDAD = /** @type {Record<string, string>} */ ({ CRITICA: 'CRITICA', CRÍTICA: 'CRITICA', ALTA: 'ALTA', MEDIA: 'MEDIA', BAJA: 'BAJA' });
const ETIQUETA_SEV = /** @type {Record<string, string>} */ ({ CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' });

/** Motivo fijo de los cambios que llegan desde Hallazgos (queda en la línea de tiempo). */
export const MOTIVO_DESDE_HALLAZGOS = 'Cambio de frecuencia en Hallazgos';

/** Título corto del seguimiento de un hallazgo: el componente o el inicio de la descripción. */
export function tituloDeHallazgo(h) {
  const comp = txt(h && h.componente);
  const desc = txt(h && h.descripcion).replace(/\s+/g, ' ');
  const base = comp && comp.toLowerCase() !== 'general' ? comp : (desc || 'Hallazgo');
  return base.length > 80 ? `${base.slice(0, 79).trimEnd()}…` : base;
}

/** Lo que el seguimiento toma del hallazgo (plan, próximo control, título…). */
export function datosDeHallazgo(h) {
  const sev = SEVERIDAD[txt(h && h.severidad).toUpperCase()] || '';
  const fechaDet = isoValido(h && h.fechaDeteccion);
  return {
    mh: mhValido(h && h.equipo),
    area: txt(h && h.area),
    titulo: tituloDeHallazgo(h),
    motivo: txt(h && h.descripcion),
    frecuenciaDias: normalizarFrecuencia(h && h.freqDias),
    inicio: isoValido(h && h.seguimientoInicio) || fechaDet,
    fechas: normalizarFechasPlan(h && h.seguimientoFechas),
    proximoControl: isoValido(h && h.proximoSeg),
    severidad: sev,
    origen: {
      tipo: 'hallazgo',
      hallazgoId: txt(h && h.id),
      detalle: [sev ? `Severidad ${ETIQUETA_SEV[sev]}` : '', txt(h && h.tecnica)].filter(Boolean).join(' · '),
      aviso: txt(h && h.aviso),
      fechaOrigen: fechaDet
    },
    puntos: txt(h && h.componente) && txt(h.componente).toLowerCase() !== 'general' ? [{ nombre: txt(h.componente), fuente: 'hallazgo' }] : []
  };
}

/**
 * Parche para el seguimiento HAL_<id> de un hallazgo marcado «En seguimiento».
 * - Sin registro: lo crea (evento CREADO).
 * - Abierto: actualiza frecuencia (evento con MOTIVO_DESDE_HALLAZGOS), fechas,
 *   próximo control, título, área y severidad; solo lo que cambió.
 * - Cerrado: lo reabre (evento REABIERTO) con el plan del hallazgo.
 * @param {any} h hallazgo
 * @param {any} existente seguimiento HAL_<id> leído (o null)
 * @param {{ hoy: string, por?: string, ahora?: number, azar?: number }} ctx
 * @returns {{ parche: Record<string, any>, errores: string[], accion: 'crear'|'actualizar'|'reabrir'|'nada' }}
 */
export function parcheDesdeHallazgo(h, existente, ctx) {
  const d = datosDeHallazgo(h);
  if (!d.mh) return { parche: {}, errores: ['Equipo inválido en el hallazgo.'], accion: 'nada' };
  if (!d.origen.hallazgoId) return { parche: {}, errores: ['El hallazgo no tiene id.'], accion: 'nada' };
  const id = idHallazgo(d.origen.hallazgoId);
  if (!existente) {
    const { seg, errores } = crearSeguimiento({ ...d, id }, ctx);
    if (errores.length) return { parche: {}, errores, accion: 'nada' };
    return { parche: parcheAlta(seg), errores: [], accion: 'crear' };
  }
  const seg = { ...existente, mh: d.mh, id };
  const base = `${d.mh}/${id}`;
  const parche = /** @type {Record<string, any>} */ ({});
  const usados = new Set();
  const ahora = Number(ctx && ctx.ahora) || Date.now();
  const hoy = isoValido(ctx && ctx.hoy);
  const por = txt(ctx && ctx.por);
  let t = ahora;
  const evento = (e) => { parche[`${base}/eventos/${idLibre(seg, 'eventos', 'E', t, ctx && ctx.azar, usados)}`] = { fecha: hoy, ts: t, por, ...e }; t += 1; };
  const reabrir = existente.estado === 'CERRADO';
  if (reabrir) {
    parche[`${base}/estado`] = 'ACTIVO';
    parche[`${base}/cierre`] = null;
    evento({ tipo: 'REABIERTO', motivoTexto: 'El hallazgo volvió a quedar «En seguimiento»' });
  }
  const planAntes = existente.plan || {};
  const deFrec = normalizarFrecuencia(planAntes.frecuenciaDias);
  if (d.frecuenciaDias !== deFrec) {
    parche[`${base}/plan/frecuenciaDias`] = d.frecuenciaDias;
    evento({ tipo: d.frecuenciaDias < deFrec ? 'FRECUENCIA_ACORTADA' : 'FRECUENCIA_EXTENDIDA', de: deFrec, a: d.frecuenciaDias, motivoCodigo: 'OTRO', motivoTexto: MOTIVO_DESDE_HALLAZGOS });
  }
  if (JSON.stringify(normalizarFechasPlan(planAntes.fechas)) !== JSON.stringify(d.fechas)) parche[`${base}/plan/fechas`] = d.fechas;
  if (d.inicio && isoValido(planAntes.inicio) !== d.inicio) parche[`${base}/plan/inicio`] = d.inicio;
  if (d.proximoControl && d.proximoControl !== existente.proximoControl) {
    parche[`${base}/proximoControl`] = d.proximoControl;
    parche[`${base}/semanaPmsProximo`] = semanaPmsDe(d.proximoControl);
  }
  if (d.titulo !== txt(existente.titulo)) parche[`${base}/titulo`] = d.titulo;
  if (d.area && d.area !== txt(existente.area)) parche[`${base}/area`] = d.area;
  if (d.severidad && d.severidad !== txt(existente.severidad)) parche[`${base}/severidad`] = d.severidad;
  if (!Object.keys(parche).length) return { parche, errores: [], accion: 'nada' };
  parche[`${base}/actualizadoEn`] = ahora;
  parche[`${base}/actualizadoPor`] = por;
  return { parche, errores: [], accion: reabrir ? 'reabrir' : 'actualizar' };
}

/**
 * Parche para cerrar el seguimiento de un hallazgo que se cerró (solo cuando la
 * persona lo confirma): resultado RESUELTO y la nota de cierre del hallazgo.
 * @param {any} seg seguimiento HAL_<id>
 * @param {any} h hallazgo ya cerrado
 * @param {{ hoy: string, por?: string, ahora?: number, azar?: number }} ctx
 */
export function parcheCierreDesdeHallazgo(seg, h, ctx) {
  const nota = txt(h && (h.notaCierre || h.resultadoIntervencion));
  return cerrarSeguimiento(seg, {
    resultado: 'RESUELTO',
    motivo: `Hallazgo cerrado en Hallazgos${nota ? `: ${nota}` : ''}`,
    fecha: isoValido(h && h.fechaResuelto) || isoValido(ctx && ctx.hoy)
  }, ctx);
}

/**
 * Cierre del seguimiento cuando el hallazgo deja «En seguimiento» y vuelve a
 * «Abierto» sin cerrarse (se pregunta igual que al cerrar). El hallazgo sigue
 * abierto: solo termina el control acotado del módulo.
 * @param {any} seg @param {string} nota @param {{ hoy?: string, por?: string, ahora?: number }} ctx
 */
export function parcheFinSeguimientoDesdeHallazgo(seg, nota, ctx) {
  const n = txt(nota);
  return cerrarSeguimiento(seg, {
    resultado: 'RESUELTO',
    motivo: `Hallazgo vuelve a «Abierto» en Hallazgos (sin seguimiento)${n ? `: ${n}` : ''}`,
    fecha: isoValido(ctx && ctx.hoy)
  }, ctx);
}

/**
 * Enlace «Crear seguimiento»: abre la ventana de alta ya rellena. Solo lleva lo
 * que hay; el módulo valida todo de nuevo al guardar.
 * @param {{ mh?: string, origen?: string, detalle?: string, om?: string, titulo?: string, motivo?: string,
 *           puntos?: Array<string|{nombre?: string}>, hallazgoId?: string, intervencionId?: string, muestraId?: string, frecuencia?: number }} p
 * @param {string} [pagina]
 */
export function urlNuevoSeguimiento(p = {}, pagina = './seguimientos.html') {
  const q = new URLSearchParams();
  q.set('nuevo', '1');
  const mh = mhValido(p.mh);
  if (mh) q.set('mh', mh);
  q.set('origen', Object.prototype.hasOwnProperty.call(TIPOS_ORIGEN, txt(p.origen)) ? txt(p.origen) : 'manual');
  /** @type {Array<[string, any]>} */ ([['detalle', p.detalle], ['om', p.om], ['titulo', p.titulo], ['motivo', p.motivo], ['hallazgoId', p.hallazgoId], ['intervencionId', p.intervencionId], ['muestraId', p.muestraId]])
    .forEach(([k, v]) => { const s = txt(v).replace(/\s+/g, ' ').slice(0, 300); if (s) q.set(k, s); });
  const puntos = (Array.isArray(p.puntos) ? p.puntos : []).map((x) => txt(typeof x === 'string' ? x : x && x.nombre).replace(/,/g, ' ')).filter(Boolean);
  if (puntos.length) q.set('puntos', [...new Set(puntos)].slice(0, 24).join(','));
  const f = Math.round(Number(p.frecuencia));
  if (Number.isFinite(f) && f >= 1 && f <= 365) q.set('frecuencia', String(f));
  return `${pagina}?${q.toString()}`;
}

/**
 * Bitácora diaria: seguimientos de los hallazgos + los del módulo. Un ítem del
 * módulo que nace de un hallazgo (hallazgoId) y no trae valores medidos es el
 * eco de lo que Hallazgos ya informa (alta, cambio de frecuencia, cierre): se
 * quita si ese hallazgo ya sale en la bitácora (creado el día o con su propio
 * seguimiento del día). Los controles con valores del módulo siempre quedan.
 * @param {any[]} deHallazgos ítems de seguimientosHallazgosDelDia
 * @param {any[]} delModulo ítems de seguimientosModuloDelDia
 * @param {string[]} [hallazgosDelDia] ids de los hallazgos que ya salen en «Hallazgos del día»
 */
export function unirSeguimientosBitacora(deHallazgos, delModulo, hallazgosDelDia = []) {
  const ya = new Set([...(deHallazgos || []).map((s) => txt(s && s.hallazgoId)), ...(hallazgosDelDia || []).map(txt)].filter(Boolean));
  const conValores = (s) => Array.isArray(s.resultados) && s.resultados.some((r) => r && r.valor !== null && r.valor !== undefined && r.valor !== '');
  const delMod = (delModulo || []).filter((s) => s && !(txt(s.hallazgoId) && ya.has(txt(s.hallazgoId)) && !conValores(s)));
  return [...(deHallazgos || []), ...delMod];
}

/**
 * Línea «Seguimientos de la semana» de la bitácora: seguimientos ACTIVOS cuyo
 * próximo control cae en la semana PMS, y cuántos no tienen OM esa semana.
 * @param {any[]} segs @param {string} semana código PMS @param {any[]} ordenes
 * @returns {{ total: number, sinOm: number }}
 */
export function resumenSemanaModulo(segs, semana, ordenes) {
  const w = txt(semana).toUpperCase();
  const delaSemana = (segs || []).filter((s) => s && s.estado === 'ACTIVO' && txt(s.semanaPmsProximo || semanaPmsDe(s.proximoControl)).toUpperCase() === w);
  return { total: delaSemana.length, sinOm: delaSemana.filter((s) => !omDeSemana(ordenes || [], s.mh, w).length).length };
}

const escAttr = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Botón-enlace «Crear seguimiento» (HTML) para TAG, Aceite, Centro 360°, Control
 * SAP y la emergente. Solo lo ven administrador y analista (data-roles); abre la
 * ventana de alta del módulo con lo que se conoce ya puesto. No escribe nada.
 * @param {Parameters<typeof urlNuevoSeguimiento>[0]} p
 * @param {{ id?: string, compacto?: boolean }} [op]
 */
export function enlaceCrearSeguimientoHtml(p, op = {}) {
  const mh = mhValido(p && p.mh);
  const etiqueta = `Crear seguimiento${mh ? ` de ${mh}` : ''}`;
  return `<a${op.id ? ` id="${escAttr(op.id)}"` : ''} href="${escAttr(urlNuevoSeguimiento(p))}" data-roles="administrador,analista" data-crear-seguimiento="1"`
    + ` class="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-900 shadow-xs hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900"`
    + `${op.compacto ? ` title="${escAttr(etiqueta)}" aria-label="${escAttr(etiqueta)}"` : ''}>`
    + `<i class="fa-solid fa-list-check" aria-hidden="true"></i>${op.compacto ? '' : '<span>Crear seguimiento</span>'}</a>`;
}
