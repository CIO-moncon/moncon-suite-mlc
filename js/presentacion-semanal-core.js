// @ts-check
// ============================================================================
// presentacion-semanal-core.js — Datos de la presentación semanal (sin DOM)
// ----------------------------------------------------------------------------
// Semana PMS (lunes a domingo, con semanas fusionadas) desde Ciclos y hallazgos
// activos. Funciones puras para poder probarlas en Node.
// ============================================================================
import { resumirGestion } from './informe-gestion-core.js?v=2026-12-26a';
import { inicioSemanaPmsISO, finSemanaPmsISO } from './semana-pms.js?v=2026-12-26a';

const ORDEN_SEV = { CRITICA: 0, ALTA: 1, MEDIA: 2, BAJA: 3 };

/**
 * Rango de fechas de una semana PMS.
 * @param {string} code  PMSss-aaaa
 * @returns {{code:string, desde:string, hasta:string, etiqueta:string}}
 */
export function periodoSemana(code) {
  const desde = inicioSemanaPmsISO(code);
  const hasta = finSemanaPmsISO(code);
  return { code, desde, hasta, etiqueta: `${code} (${desde} al ${hasta})` };
}

/**
 * @param registros  ciclos_registros_v2 (objeto o lista) que cubran todas las semanas
 * @param semanas    códigos PMS en orden cronológico; la última es la semana a presentar
 */
export function datosSemana(registros, semanas) {
  const lista = Array.isArray(registros) ? registros : Object.values(registros || {});
  const tendencia = semanas.map((code) => {
    const p = periodoSemana(code);
    const r = resumirGestion(lista, p);
    return { code, cumplimiento: r.cumplimiento, programadas: r.programadas, realizadas: r.realizadas, emergentes: r.emergentes };
  });
  const periodo = periodoSemana(semanas[semanas.length - 1]);
  return { periodo, resumen: resumirGestion(lista, periodo), tendencia };
}

/**
 * Hallazgos ACTIVO por severidad para la presentación semanal.
 * @param {Moncon.Hallazgo[]|Record<string, Moncon.Hallazgo>} hallazgos
 * @returns {{total:number, porSeveridad:Record<string, number>, filas:any[]}}
 */
export function resumirHallazgos(hallazgos) {
  const lista = (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || {}))
    .filter((h) => h && typeof h === 'object' && String(h.estado || '').toUpperCase() === 'ACTIVO');
  const porSeveridad = { CRITICA: 0, ALTA: 0, MEDIA: 0, BAJA: 0 };
  lista.forEach((h) => {
    const s = String(h.severidad || 'MEDIA').toUpperCase();
    porSeveridad[s in porSeveridad ? s : 'MEDIA'] += 1;
  });
  const filas = lista
    .slice()
    .sort((a, b) => (ORDEN_SEV[String(a.severidad).toUpperCase()] ?? 2) - (ORDEN_SEV[String(b.severidad).toUpperCase()] ?? 2)
      || String(a.fechaDeteccion || '').localeCompare(String(b.fechaDeteccion || '')))
    .map((h) => ({
      severidad: String(h.severidad || 'MEDIA').toUpperCase(),
      equipo: String(h.equipo || ''),
      area: String(h.area || ''),
      componente: String(h.componente || ''),
      descripcion: String(h.descripcion || '').replace(/\s+/g, ' ').trim(),
      fecha: String(h.fechaDeteccion || ''),
      aviso: String(h.aviso || '')
    }));
  return { total: lista.length, porSeveridad, filas };
}

/** Parte una lista en trozos para repartir tablas largas en varias láminas. */
export function trozos(lista, tam) {
  const out = [];
  for (let i = 0; i < lista.length; i += tam) out.push(lista.slice(i, i + tam));
  return out.length ? out : [[]];
}
