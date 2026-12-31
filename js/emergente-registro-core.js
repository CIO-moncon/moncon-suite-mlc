// @ts-check
// ============================================================================
// emergente-registro-core.js — Registro de una orden emergente o medición
// puntual por puntos (módulo PURO: sin Firebase ni DOM)
// ----------------------------------------------------------------------------
// Regla del usuario (2026-12-30): una emergente no implica que el equipo se
// midió completo; puede ser un solo punto en duda. Se registra qué puntos se
// midieron (de la lista del equipo: activos críticos ∪ spots Dynamox) y si ese
// punto o puntos necesitan seguimiento.
//
// Se guarda como una intervención en el nodo que ya existe y cuyas reglas ya
// permiten escribir a administrador y analista:
//   moncon_fichas_equipo_v1/intervenciones/{MH}/{id}
// Así aparece en la hoja de vida del equipo (línea de tiempo del Centro 360°)
// y, si pide seguimiento, en Ciclos > Seguimientos (mismo mecanismo de
// intervenciones con seguimiento: meta de mediciones posteriores). No cierra el
// ciclo ni reinicia la línea base (tipo medicion_emergente).
// ============================================================================

export const TIPO_INTERVENCION_EMERGENTE = 'medicion_emergente';
export const ORIGEN_EMERGENTE_PUNTOS = 'emergente-puntos';
const MH_RE = /^MH\d{3,6}[A-Z]?$/;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Llave del registro, apta para RTDB (sin . # $ [ ] /).
 * @param {string} fecha YYYY-MM-DD
 * @param {number} ahoraMs
 * @returns {string}
 */
export function idRegistroEmergente(fecha, ahoraMs) {
  return `EMG_${String(fecha || '').replace(/-/g, '')}_${Math.max(0, Math.round(Number(ahoraMs) || 0)).toString(36)}`
    .replace(/[.#$[\]/]/g, '-');
}

/**
 * Arma el registro a guardar. Devuelve { ok:false, error } si falta algo.
 * @param {{
 *   mh: string, fecha: string, om?: string, area?: string,
 *   puntos: Array<{id: string, nombre: string}>,
 *   medidos: string[], necesitaSeguimiento: boolean, puntosSeguimiento?: string[],
 *   meta?: number, nota?: string, autor?: string, ahoraMs?: number,
 *   listaCompleta?: boolean, fuenteLista?: string
 * }} p
 * @returns {{ ok: true, id: string, ruta: string, registro: Record<string, any> } | { ok: false, error: string }}
 */
export function construirRegistroEmergente(p) {
  const mh = String((p && p.mh) || '').trim().toUpperCase();
  if (!MH_RE.test(mh)) return { ok: false, error: 'Código de equipo inválido (MH + 3 a 6 dígitos).' };
  const fecha = String(p.fecha || '').trim();
  if (!FECHA_RE.test(fecha)) return { ok: false, error: 'Indica la fecha de la medición.' };
  const puntos = Array.isArray(p.puntos) ? p.puntos.filter((x) => x && x.id && x.nombre) : [];
  const porId = new Map(puntos.map((x) => [String(x.id), String(x.nombre)]));
  const medidos = Array.from(new Set((p.medidos || []).map(String))).filter((id) => porId.has(id));
  if (!medidos.length) return { ok: false, error: 'Marca al menos un punto medido.' };
  const necesita = Boolean(p.necesitaSeguimiento);
  const seg = necesita ? Array.from(new Set((p.puntosSeguimiento || []).map(String))).filter((id) => medidos.includes(id)) : [];
  if (necesita && !seg.length) return { ok: false, error: 'Elige qué punto o puntos necesitan seguimiento.' };
  const metaNum = Math.round(Number(p.meta));
  const meta = Number.isFinite(metaNum) && metaNum >= 1 ? Math.min(20, metaNum) : 4;
  const ahoraMs = Number(p.ahoraMs) || Date.now();
  const om = String(p.om || '').trim().toUpperCase();
  const nombres = (ids) => ids.map((id) => porId.get(id) || id);
  const nomMedidos = nombres(medidos);
  const nomNoMedidos = puntos.filter((x) => !medidos.includes(String(x.id))).map((x) => String(x.nombre));
  const nomSeg = nombres(seg);
  const notaUsuario = String(p.nota || '').trim();
  const resumen = `Emergente${om ? ` OM ${om}` : ''}: ${medidos.length}/${puntos.length} punto(s) medido(s) (${nomMedidos.join(', ')}). `
    + (necesita ? `Seguimiento: ${nomSeg.join(', ')} (${meta} med.).` : 'Sin seguimiento.')
    + ' No cierra el ciclo.';
  const id = idRegistroEmergente(fecha, ahoraMs);
  const registro = {
    id,
    mh,
    fecha,
    tipo: TIPO_INTERVENCION_EMERGENTE,
    componente: (necesita ? nomSeg : nomMedidos).join(', '),
    otSap: om,
    nota: notaUsuario ? `${resumen} ${notaUsuario}` : resumen,
    autor: String(p.autor || '').trim(),
    creadoEn: new Date(ahoraMs).toISOString(),
    area: String(p.area || '').trim(),
    origen: ORIGEN_EMERGENTE_PUNTOS,
    cierraCiclo: false,
    puntos: {
      total: puntos.length,
      medidos: nomMedidos,
      noMedidos: nomNoMedidos,
      seguimiento: nomSeg,
      listaCompleta: Boolean(p.listaCompleta),
      fuenteLista: String(p.fuenteLista || '')
    },
    seguimiento: necesita
      ? { activo: true, meta, tecnica: 'vibraciones', estado: 'EN_SEGUIMIENTO' }
      : { activo: false, meta, tecnica: 'vibraciones', estado: 'SIN_SEGUIMIENTO' }
  };
  return { ok: true, id, ruta: `${mh}/${id}`, registro };
}
