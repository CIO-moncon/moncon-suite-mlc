// @ts-check
// ============================================================================
// limites-equipo-core.js — Umbrales ISO editables por equipo (roadmap fase 4)
// ----------------------------------------------------------------------------
// Campo: activos_criticos/{mh}/limitesIsoEquipo = { bc, cd (mm/s RMS), autor,
// fecha (ISO), activo }. Lo edita SOLO un Administrador desde la ficha técnica,
// con confirmación, y cada cambio queda en la auditoría (moncon_auditoria_v1).
// La escritura la hace la app por acción del usuario (update no destructivo del
// campo). Lo leen resolverLimitesVibracionEquipo (js/umbrales-norma.js) y
// scripts/rul_compartido.py, con prioridad sobre el grupo o el soporte.
// «Volver a la norma» no borra: deja activo: false con autor y fecha.
// Sin DOM ni Firebase: confirmar, escribir y auditar llegan inyectados.
// ============================================================================

import { normalizarLimitesIsoEquipo, LIMITE_ISO_EQUIPO_MAX } from './umbrales-norma.js?v=2026-12-26r31';

export const CAMPO_LIMITES_EQUIPO = 'limitesIsoEquipo';

/** Solo el rol Administrador edita los umbrales del equipo. */
export function puedeEditarLimitesEquipo(rol) {
  return String(rol || '').trim().toLowerCase() === 'administrador';
}

const fmt = (v) => String(v).replace('.', ',');

/**
 * Prepara el cambio sin escribir nada: valida rol y valores.
 * @param {{mh:string, bc?:unknown, cd?:unknown, rol?:string, autor?:string, ahora?:Date, quitar?:boolean, actual?:unknown}} p
 * @returns {{ok:true, ruta:string, valor:Record<string, any>, pregunta:string, detalleAuditoria:string, accion:string} | {ok:false, motivo:string}}
 */
export function prepararCambioLimites({ mh, bc, cd, rol, autor = '', ahora = new Date(), quitar = false, actual = null }) {
  const codigo = String(mh || '').trim().toUpperCase();
  if (!/^MH\d{3,6}[A-Z]?$/.test(codigo)) return { ok: false, motivo: 'Código MH inválido.' };
  if (!puedeEditarLimitesEquipo(rol)) return { ok: false, motivo: 'Solo un Administrador puede cambiar los umbrales del equipo.' };
  const fecha = ahora.toISOString();
  const ruta = `activos_criticos/${codigo}/${CAMPO_LIMITES_EQUIPO}`;
  const previo = normalizarLimitesIsoEquipo(actual);
  if (quitar) {
    if (!previo) return { ok: false, motivo: 'El equipo no tiene umbrales propios activos.' };
    return {
      ok: true,
      ruta,
      accion: 'quitar_limites_equipo',
      valor: { bc: previo.bc, cd: previo.cd, autor: String(autor || ''), fecha, activo: false },
      pregunta: `¿Volver a los límites de la norma en ${codigo}? Los umbrales propios (B/C ${fmt(previo.bc)} · C/D ${fmt(previo.cd)} mm/s) dejan de usarse en toda la suite y en el análisis nocturno.`,
      detalleAuditoria: `Vuelve a la norma (antes B/C ${previo.bc} · C/D ${previo.cd} mm/s)`
    };
  }
  const limpio = normalizarLimitesIsoEquipo({ bc, cd });
  if (!limpio) return { ok: false, motivo: `Valores inválidos: B/C y C/D en mm/s, con 0 < B/C < C/D ≤ ${LIMITE_ISO_EQUIPO_MAX}.` };
  return {
    ok: true,
    ruta,
    accion: 'editar_limites_equipo',
    valor: { bc: limpio.bc, cd: limpio.cd, autor: String(autor || ''), fecha, activo: true },
    pregunta: `¿Fijar umbrales propios en ${codigo}: B/C ${fmt(limpio.bc)} mm/s y C/D ${fmt(limpio.cd)} mm/s? Mandan sobre el grupo y el soporte ISO en el Centro 360°, el dictamen, el RUL y el análisis nocturno.`,
    detalleAuditoria: `B/C ${limpio.bc} · C/D ${limpio.cd} mm/s${previo ? ` (antes B/C ${previo.bc} · C/D ${previo.cd})` : ' (antes según norma)'}`
  };
}

/**
 * Pide confirmación y, solo si el usuario acepta, escribe el campo y lo audita.
 * @param {Parameters<typeof prepararCambioLimites>[0] & {
 *   confirmar: (pregunta:string) => Promise<boolean>|boolean,
 *   escribir: (ruta:string, valor:Record<string, any>) => Promise<any>,
 *   auditar?: (accion:string, entidad:string, detalle:string) => any
 * }} p
 * @returns {Promise<{ok:boolean, motivo?:string, valor?:Record<string, any>}>}
 */
export async function guardarLimitesEquipo(p) {
  const plan = prepararCambioLimites(p);
  if ('motivo' in plan) return { ok: false, motivo: plan.motivo };
  const si = await p.confirmar(plan.pregunta);
  if (si !== true) return { ok: false, motivo: 'cancelado' };
  await p.escribir(plan.ruta, plan.valor);
  if (typeof p.auditar === 'function') {
    try { await p.auditar(plan.accion, String(p.mh || '').trim().toUpperCase(), plan.detalleAuditoria); } catch (_) { /* la auditoría no frena el cambio */ }
  }
  return { ok: true, valor: plan.valor };
}
