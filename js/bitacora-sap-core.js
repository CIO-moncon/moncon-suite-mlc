// @ts-check
// ============================================================================
// js/bitacora-sap-core.js — Datos de la bitácora diaria SAP (módulo puro)
// ----------------------------------------------------------------------------
// Control SAP › Reporte WhatsApp arma la bitácora del día con textoControlSapWa
// (js/reportes-wa.js). Este módulo, sin DOM ni Firebase, decide QUÉ entra:
//   - hallazgosCreadosElDia(lista, ymd): hallazgos detectados/creados ese día
//     (los que solo tuvieron un control ese día van a «Seguimientos realizados»);
//   - seguimientosHallazgosDelDia(lista, ymd): cada control registrado ese día en
//     la memoria del hallazgo (seguimientos[]) y el cierre del hallazgo si tenía
//     seguimiento, con el texto COMPLETO de la nota.
// ============================================================================

import { esHallazgoAbierto } from './umbrales-norma.js?v=2026-12-26r31';
import { normalizarMh } from './equipos-maestro.js?v=2027-01-01v1';

/** Fecha aaaa-mm-dd de un valor ISO, dd-mm-aaaa, dd/mm/aa o marca de tiempo (hora local). */
export function ymdDe(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const raw = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const m = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

const listaDe = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter((x) => x && typeof x === 'object');
const mhDe = (h) => normalizarMh(h.equipo || h.mh) || String(h.equipo || h.mh || '').trim().toUpperCase();

/** Hallazgos creados (detectados) el día ymd. */
export function hallazgosCreadosElDia(lista, ymd) {
  return listaDe(lista).filter((h) => [h.fechaDeteccion, h.fecha, h.creadoEn, h.createdAt].some((v) => ymdDe(v) === ymd));
}

/** Texto del origen de un seguimiento de hallazgo: «Hallazgo · Rodamiento LA · detectado 12-12-2026». */
function origenHallazgo(h) {
  const partes = ['Hallazgo'];
  const comp = String(h.componente || '').trim();
  const modo = String(h.modoFalla || h.tecnica || '').trim();
  if (comp) partes.push(comp);
  if (modo) partes.push(modo);
  const f = ymdDe(h.fechaDeteccion);
  if (f) partes.push(`detectado ${f.split('-').reverse().join('-')}`);
  if (String(h.aviso || '').trim()) partes.push(`aviso ${String(h.aviso).trim()}`);
  return partes.join(' · ');
}

/**
 * Controles hechos el día ymd en la memoria de los hallazgos (seguimientos[]).
 * Devuelve ítems con la forma de `seguimientos` de textoControlSapWa. La nota va
 * completa, con sus saltos de línea. «Control sin observaciones nuevas» (posponer)
 * queda como decisión MANTENER. El cierre del día de un hallazgo con seguimiento
 * sale como decisión CERRAR con la nota de cierre.
 */
export function seguimientosHallazgosDelDia(lista, ymd) {
  const out = [];
  listaDe(lista).forEach((h) => {
    const mh = mhDe(h);
    const segs = listaDe(h.seguimientos);
    const freq = Math.max(0, Math.min(365, Number(h.freqDias) || 0));
    segs.forEach((s, i) => {
      if (ymdDe(s.fecha || s.createdAt || s.creadoEn) !== ymd) return;
      out.push({
        mh,
        area: h.area || '',
        titulo: h.componente || '',
        origen: origenHallazgo(h),
        nota: s.nota || '',
        decision: s.decision || (s.auto ? 'MANTENER' : ''),
        frecuenciaDe: s.frecuenciaDe,
        frecuenciaA: s.frecuenciaA || freq || undefined,
        motivo: s.motivo || '',
        proximo: s.proximo || '',
        por: s.por || '',
        hora: Number(s.hora || s.createdAt || s.creadoEn) || undefined,
        hallazgoId: h.id || '',
        orden: i
      });
    });
    const estado = String(h.estado || '').toUpperCase();
    // Cierre con la lista única de estados cerrados (umbrales-norma): ATENDIDO, EJECUTADO y NORMALIZADO también.
    if (segs.length && ymdDe(h.fechaResuelto) === ymd && !esHallazgoAbierto(h)) {
      out.push({
        mh,
        area: h.area || '',
        titulo: h.componente || '',
        origen: origenHallazgo(h),
        nota: h.resultadoIntervencion || '',
        decision: 'CERRAR',
        motivo: h.notaCierre || `Hallazgo ${estado.toLowerCase()}`,
        por: h.cerradoPor || '',
        hallazgoId: h.id || '',
        orden: segs.length
      });
    }
  });
  return out;
}
