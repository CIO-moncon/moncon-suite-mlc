// @ts-check
// ============================================================================
// js/severidad-tag-core.js — Rangos y nivel de una medición TAG (módulo puro)
// ----------------------------------------------------------------------------
// Rangos exactos Grupo II Rígido y Grupo I Rígido con avisos SAP A1 / A2. Antes
// vivían dentro de js/mediciones-tag.js; se movieron aquí SIN CAMBIOS para que
// el veredicto de Mediciones TAG y las sugerencias del módulo Seguimientos usen
// la misma regla. Sin DOM ni Firebase.
// ============================================================================
import { parseNumTag } from './mediciones-tag-graficos-core.js?v=2027-01-01v2';

export const SEVERITY_RULES = {
  G2: {
    label: 'Grupo II Rígido',
    vib: { bueno: 1.4, satisf: 2.8, insat: 4.5 },
    cf: { bueno: 5, satisf: 10, insat: 15 },
    temp: { bueno: 36, satisf: 46, insat: 66 }
  },
  G1: {
    label: 'Grupo I Rígido',
    vib: { bueno: 2.3, satisf: 4.5, insat: 7.1 },
    cf: { bueno: 5, satisf: 10, insat: 15 },
    temp: { bueno: 36, satisf: 46, insat: 66 }
  }
};

/**
 * Nivel de un valor: 0 sin medir, 1 bueno, 2 satisfactorio/precaución,
 * 3 A1 (insatisfactorio/alerta), 4 A2 (inaceptable/detención).
 * @param {string} type 'vib' | 'cf' | 'temp'
 * @param {unknown} val
 * @param {string} [groupKey]
 */
export function evalMetric(type, val, groupKey = 'G2') {
  const n = parseNumTag(val);
  if (n === null) return { level: 0, state: 'S/M', sap: 'Sin aviso', cls: '' };
  const rulesGroup = SEVERITY_RULES[/** @type {'G1'|'G2'} */ (groupKey)] || SEVERITY_RULES.G2;
  const r = rulesGroup[/** @type {'vib'|'cf'|'temp'} */ (type)];
  if (!r) return { level: 0, state: '—', sap: 'Sin aviso', cls: '' };
  if (n <= r.bueno) return { level: 1, state: 'Bueno', sap: 'Sin aviso', cls: 'sev-bueno' };
  if (n <= r.satisf) return { level: 2, state: type === 'temp' ? 'Precaución' : 'Satisfactorio', sap: 'Monitoreo', cls: 'sev-satisfactorio' };
  if (n <= r.insat) return { level: 3, state: type === 'temp' ? 'Alerta' : 'Insatisfactorio', sap: 'A1 (A1-3/4/5)', cls: 'sev-insatisfactorio' };
  return { level: 4, state: type === 'temp' ? 'Detención' : 'Inaceptable', sap: 'A2 (A2-1/2)', cls: 'sev-inaceptable' };
}
