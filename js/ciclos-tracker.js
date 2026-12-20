// ============================================================================
// js/ciclos-tracker.js — Barra «tracker» de los últimos N ciclos por equipo.
// ----------------------------------------------------------------------------
// Idea del componente Tracker de Tremor (Apache-2.0); código propio. Cada celda
// es un ciclo (ventana de `cicloDias` días contada hacia atrás desde hoy) y se
// colorea con los colores de estado existentes: Medido / No medido / Pendiente.
// Lógica pura (sin DOM): arma los tramos y el HTML.
// ============================================================================

export const ESTADOS_TRACKER = Object.freeze({
  MEDIDO: { clave: 'MEDIDO', etiqueta: 'Medido', clase: 'medido' },
  NO_MEDIDO: { clave: 'NO_MEDIDO', etiqueta: 'No medido', clase: 'no-medido' },
  PENDIENTE: { clave: 'PENDIENTE', etiqueta: 'Pendiente', clase: 'pendiente' },
  SIN_DATOS: { clave: 'SIN_DATOS', etiqueta: 'Sin historial', clase: 'sin-datos' }
});

const DIA_MS = 86400000;
const ISO_RE = /^\d{4}-\d{2}-\d{2}/;

function iso(s) {
  const t = String(s || '').trim();
  return ISO_RE.test(t) ? t.slice(0, 10) : '';
}
function ms(isoStr) { return Date.parse(`${isoStr}T00:00:00Z`); }
function msAIso(n) { return new Date(n).toISOString().slice(0, 10); }
function corta(isoStr) { return `${isoStr.slice(8, 10)}/${isoStr.slice(5, 7)}`; }

/**
 * Tramos de los últimos `n` ciclos, del más antiguo al actual.
 * registros: [{ fe, fp, r, m }] del equipo (formato de moncon_ciclos_records).
 *  - MEDIDO: alguna medición realizada (r === 1) con fecha de ejecución en el ciclo.
 *  - NO_MEDIDO: intento con motivo en el ciclo, o ciclo ya cerrado sin medición.
 *  - PENDIENTE: ciclo en curso aún sin medición.
 *  - SIN_DATOS: ciclo anterior al primer registro del equipo (no se castiga).
 */
export function construirTrackerCiclos({ registros = [], cicloDias = 30, n = 8, hoyIso = '' } = {}) {
  const hoy = iso(hoyIso) || new Date().toISOString().slice(0, 10);
  const ciclo = Math.max(1, Math.round(Number(cicloDias) || 30));
  const total = Math.max(1, Math.min(52, Math.round(Number(n) || 8)));
  const regs = (Array.isArray(registros) ? registros : []).map((r) => ({
    fe: iso(r && r.fe),
    fp: iso(r && r.fp),
    hecho: Number(r && r.r) === 1,
    motivo: String((r && r.m) || '').trim()
  }));
  const fechas = regs.flatMap((r) => [r.fe, r.fp]).filter(Boolean).sort();
  const primera = fechas[0] || '';
  const tHoy = ms(hoy);
  const tramos = [];
  for (let i = 0; i < total; i++) {
    const fin = msAIso(tHoy - (total - 1 - i) * ciclo * DIA_MS);
    const inicio = msAIso(ms(fin) - (ciclo - 1) * DIA_MS);
    const dentro = (f) => f && f >= inicio && f <= fin;
    const medicion = regs.filter((r) => r.hecho && dentro(r.fe)).map((r) => r.fe).sort().pop();
    const intento = regs.find((r) => !r.hecho && r.motivo && (dentro(r.fe) || dentro(r.fp)));
    const actual = i === total - 1;
    let estado;
    let detalle = '';
    if (medicion) { estado = ESTADOS_TRACKER.MEDIDO; detalle = `medido el ${corta(medicion)}`; }
    else if (intento) { estado = ESTADOS_TRACKER.NO_MEDIDO; detalle = intento.motivo; }
    else if (actual) { estado = ESTADOS_TRACKER.PENDIENTE; detalle = 'ciclo en curso'; }
    else if (!primera || fin < primera) { estado = ESTADOS_TRACKER.SIN_DATOS; }
    else { estado = ESTADOS_TRACKER.NO_MEDIDO; detalle = 'sin medición en el ciclo'; }
    tramos.push({ inicio, fin, actual, estado: estado.clave, etiqueta: estado.etiqueta, clase: estado.clase, detalle });
  }
  return tramos;
}

/** Conteo por estado de los tramos. */
export function resumirTracker(tramos = []) {
  const out = { MEDIDO: 0, NO_MEDIDO: 0, PENDIENTE: 0, SIN_DATOS: 0 };
  tramos.forEach((t) => { if (t && out[t.estado] != null) out[t.estado] += 1; });
  return out;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * HTML de la barra. El contenedor lleva role="img" con un resumen legible por
 * lector de pantalla y cada celda su título (tooltip al pasar el cursor).
 */
export function trackerHtml(tramos = [], { cicloDias = 30, equipo = '' } = {}) {
  if (!tramos.length) return '';
  const c = resumirTracker(tramos);
  const partes = [`${c.MEDIDO} medido${c.MEDIDO === 1 ? '' : 's'}`, `${c.NO_MEDIDO} no medido${c.NO_MEDIDO === 1 ? '' : 's'}`];
  if (c.PENDIENTE) partes.push(`${c.PENDIENTE} pendiente`);
  if (c.SIN_DATOS) partes.push(`${c.SIN_DATOS} sin historial`);
  const resumen = `${equipo ? `${equipo}: ` : ''}últimos ${tramos.length} ciclos de ${cicloDias} d: ${partes.join(', ')}`;
  const detalle = tramos.map((t) => `${corta(t.inicio)}–${corta(t.fin)} ${t.etiqueta}${t.detalle ? ` (${t.detalle})` : ''}`).join('; ');
  const celdas = tramos.map((t) => `<span class="mp-tracker__celda mp-tracker__celda--${t.clase}${t.actual ? ' mp-tracker__celda--actual' : ''}" title="${esc(`${corta(t.inicio)}–${corta(t.fin)} · ${t.etiqueta}${t.detalle ? ` · ${t.detalle}` : ''}`)}"></span>`).join('');
  return `<span class="mp-tracker" role="img" aria-label="${esc(`${resumen}. ${detalle}`)}">${celdas}</span>`;
}
