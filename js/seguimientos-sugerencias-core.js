// @ts-check
// ============================================================================
// js/seguimientos-sugerencias-core.js — Candidatos a seguimiento (módulo puro)
// ----------------------------------------------------------------------------
// Lee lo que ya existe y propone; NO crea nada solo (docs PROPUESTA §4.3):
//   - Mediciones TAG: último registro del equipo (≤ 60 d) con algún punto en
//     A1 (insatisfactorio/alerta) o A2 (inaceptable/detención), con la misma
//     regla del veredicto de la página (severidad-tag-core.js).
//   - Aceite: última muestra de cada componente (≤ 120 d) con veredicto
//     «alerta» (A1) o «crítico» (A2) de evaluarMuestraTribologia, respetando el
//     diagnóstico manual (diagOverride).
//   - Dynamox: anomalía vigente del análisis nocturno (anomaliaDePrediccion).
// El módulo Seguimientos filtra los equipos que ya tienen uno abierto
// (sugerenciasSeguimiento en seguimientos-core.js).
// ============================================================================
import { evalMetric } from './severidad-tag-core.js?v=2027-01-01a';
import { normalizarSeccionesRegistro, extraerFechaYEtiquetaRegistro, aListaSeguro, parseNumTag } from './mediciones-tag-graficos-core.js?v=2027-01-01v2';
import { evaluarMuestraTribologia } from './tribologia-core.js?v=2026-12-31v1';
import { anomaliaDePrediccion } from './anomalia-dynamox.js?v=2026-12-27tw4';

const MH_RE = /^MH[0-9]{3,6}[A-Z]?$/;
const txt = (v) => String(v == null ? '' : v).trim();
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const numCl = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
const UNIDAD = { vib: 'mm/s', temp: '°C', cf: 'gE' };

/**
 * Candidatos desde Mediciones TAG (moncon_mediciones_tag_v1: {MH: {recId: registro}}).
 * @param {Record<string, any>} nodo @param {{ hoy: string, dias?: number }} o
 */
export function candidatosTag(nodo, { hoy, dias = 60 }) {
  const out = [];
  Object.entries(nodo || {}).forEach(([mh, regs]) => {
    if (!MH_RE.test(mh) || !regs || typeof regs !== 'object') return;
    /** @type {any} */
    let ultimo = null;
    let fechaUlt = '';
    aListaSeguro(Object.values(regs)).forEach((r) => {
      const f = extraerFechaYEtiquetaRegistro(r).fechaIso;
      if (f && f >= fechaUlt) { fechaUlt = f; ultimo = r; }
    });
    if (!ultimo || !fechaUlt || diasEntre(fechaUlt, hoy) > dias || diasEntre(fechaUlt, hoy) < 0) return;
    const g = txt(ultimo.grupoIso) || 'G2';
    let peor = 0;
    let peorTxt = '';
    let peorValor = -Infinity;
    const puntos = [];
    normalizarSeccionesRegistro(ultimo).forEach((sec) => {
      const cols = (sec.columns || []).filter((c) => c.type === 'vib' || c.type === 'temp' || c.type === 'cf');
      (sec.rows || []).forEach((row) => {
        cols.forEach((c) => {
          const ev = evalMetric(c.type, row[c.key], g);
          if (ev.level < 3) return;
          const nombre = [txt(row.punto || row.point || row.elemento || row.componente), txt(c.group)].filter(Boolean).join(' ');
          const v = parseNumTag(row[c.key]);
          if (nombre && !puntos.includes(nombre)) puntos.push(nombre);
          if (ev.level > peor || (ev.level === peor && v !== null && v > peorValor)) {
            peor = ev.level; peorValor = v === null ? peorValor : v;
            peorTxt = `${nombre || 'punto'} ${v === null ? '' : numCl(v)} ${UNIDAD[c.type] || ''}`.replace(/\s+/g, ' ').trim();
          }
        });
      });
    });
    if (peor >= 3) out.push({ mh, fuente: 'aviso_tag', nivel: peor === 4 ? 'A2' : 'A1', detalle: `${peor === 4 ? 'A2' : 'A1'} · ${peorTxt}`, fecha: fechaUlt, puntos });
  });
  return out;
}

/**
 * Candidatos desde Aceite (moncon_analisis_aceite_v1: {MH: {compId: componente}}).
 * @param {Record<string, any>} nodo @param {{ hoy: string, dias?: number }} o
 */
export function candidatosAceite(nodo, { hoy, dias = 120 }) {
  const out = [];
  Object.entries(nodo || {}).forEach(([mh, comps]) => {
    if (!MH_RE.test(mh) || !comps || typeof comps !== 'object') return;
    Object.entries(comps).forEach(([compId, comp]) => {
      if (!comp || !Array.isArray(comp.samples) || !comp.samples.length) return;
      let idx = -1;
      let max = '';
      comp.samples.forEach((s, i) => { const f = txt(s && s.fecha); if (/^\d{4}-\d{2}-\d{2}$/.test(f) && f >= max) { max = f; idx = i; } });
      if (idx < 0 || diasEntre(max, hoy) > dias || diasEntre(max, hoy) < 0) return;
      const nombre = txt(comp.sheetName || comp.nombre || compId);
      let estado = txt(comp.samples[idx].diagOverride);
      let regla = '';
      if (!estado || estado === 'auto') {
        try {
          const rep = evaluarMuestraTribologia(comp, idx, { componentLabel: nombre });
          estado = rep.autoState; regla = txt(rep.reglaAplicada);
        } catch { return; }
      }
      if (estado !== 'alerta' && estado !== 'critico') return;
      const nivel = estado === 'critico' ? 'A2' : 'A1';
      out.push({ mh, fuente: 'aceite', nivel, detalle: `${nivel} aceite · ${nombre}${regla ? ` · ${regla}` : ''}`, fecha: max, puntos: [{ nombre, tecnica: 'aceite', fuente: 'aceite' }] });
    });
  });
  return out;
}

/**
 * Candidatos desde Dynamox (resultados_predictivos_v1: {mh: predicción}).
 * @param {Record<string, any>} nodo @param {{ ahora?: number }} [o]
 */
export function candidatosDynamox(nodo, { ahora = Date.now() } = {}) {
  const out = [];
  Object.entries(nodo || {}).forEach(([k, pred]) => {
    const mh = txt(k).toUpperCase();
    if (!MH_RE.test(mh)) return;
    const an = anomaliaDePrediccion(pred, { ahora });
    if (!an) return;
    const f = an.desde.split('-').reverse().join('-');
    out.push({ mh, fuente: 'dynamox', nivel: an.cruzaIso ? 'A1' : '', detalle: `Anomalía Dynamox ${numCl(an.score)} desde ${f}${an.variables.length ? ` · ${an.variables.join(', ')}` : ''}`, fecha: an.desde, puntos: [] });
  });
  return out;
}
