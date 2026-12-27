// @ts-check
// ============================================================================
// informe-gestion-core.js — Informe de Gestión mensual (lógica pura)
// ----------------------------------------------------------------------------
// Replica el informe que se envía cada mes: período del 26 al 25, programadas,
// realizadas, pendientes, % de cumplimiento, emergentes y la lista de
// actividades no realizadas con su motivo. Fuente: ciclos_registros_v2
// (fp/fechaIso, a, e, om, ac, t, tp, r, fe, m).
// ============================================================================

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const pad = (n) => String(n).padStart(2, '0');

/**
 * Período de gestión que cierra el 25 del mes indicado (mes 1-12).
 * Ej.: julio 2026 → 2026-06-26 a 2026-07-25.
 */
export function periodoGestion(anio, mes) {
  const a = Number(anio); const m = Number(mes);
  const prevM = m === 1 ? 12 : m - 1;
  const prevA = m === 1 ? a - 1 : a;
  return {
    desde: `${prevA}-${pad(prevM)}-26`,
    hasta: `${a}-${pad(m)}-25`,
    etiqueta: `26 ${MESES[prevM - 1]} a 25 ${MESES[m - 1]} ${a}`,
    mesNombre: `${MESES[m - 1]} ${a}`
  };
}

/** Período en curso según la fecha (ISO YYYY-MM-DD): después del 25 ya es el del mes siguiente. */
export function periodoActual(hoyIso) {
  const [a, m, d] = String(hoyIso).slice(0, 10).split('-').map(Number);
  if (d > 25) return m === 12 ? periodoGestion(a + 1, 1) : periodoGestion(a, m + 1);
  return periodoGestion(a, m);
}

/** Último período cerrado (el que normalmente se informa). */
export function periodoCerrado(hoyIso) {
  const [a, m, d] = String(hoyIso).slice(0, 10).split('-').map(Number);
  if (d > 25) return periodoGestion(a, m);
  return m === 1 ? periodoGestion(a - 1, 12) : periodoGestion(a, m - 1);
}

/**
 * Tipo de registro de Ciclos: Emergente, Seguimiento o Programada.
 * @param {Record<string, any>} r
 * @returns {'Emergente'|'Seguimiento'|'Programada'}
 */
export function tipoRegistro(r) {
  const tp = String((r && (r.tp || r.tipo)) || '').toUpperCase();
  if (tp.startsWith('EMERG')) return 'Emergente';
  if (tp.startsWith('SEGUI')) return 'Seguimiento';
  return 'Programada';
}

const fechaDe = (r) => String((r && (r.fp || r.fechaIso || r.fechaProgramada)) || '').slice(0, 10);
const realizado = (r) => r && (r.r === 1 || r.r === true || r.r === '1' || String(r.realizado).toUpperCase() === 'TRUE');

/**
 * @param {object|Array} registros  ciclos_registros_v2 (objeto por llave o lista)
 * @param {{desde:string, hasta:string}} periodo
 */
export function resumirGestion(registros, periodo) {
  const lista = (Array.isArray(registros) ? registros : Object.values(registros || {}))
    .filter((r) => r && typeof r === 'object')
    .filter((r) => { const f = fechaDe(r); return f && f >= periodo.desde && f <= periodo.hasta; });

  const vistos = new Set();
  const unicos = [];
  for (const r of lista) {
    const k = `${fechaDe(r)}|${String(r.e || r.equipo || '').toUpperCase()}|${r.om || ''}|${r.ac || ''}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    unicos.push(r);
  }

  const programadas = unicos.filter((r) => tipoRegistro(r) === 'Programada');
  const realizadasProg = programadas.filter(realizado);
  const noRealizadas = programadas.filter((r) => !realizado(r));
  const extras = unicos.filter((r) => tipoRegistro(r) !== 'Programada' && realizado(r));
  const emergentes = extras.filter((r) => tipoRegistro(r) === 'Emergente').length;
  const seguimientos = extras.length - emergentes;

  const porArea = new Map();
  for (const r of programadas) {
    const a = String(r.a || r.area || 'SIN ÁREA');
    if (!porArea.has(a)) porArea.set(a, { area: a, programadas: 0, realizadas: 0 });
    const g = porArea.get(a);
    g.programadas += 1;
    if (realizado(r)) g.realizadas += 1;
  }

  return {
    programadas: programadas.length,
    realizadas: realizadasProg.length,
    pendientes: noRealizadas.length,
    cumplimiento: programadas.length ? realizadasProg.length / programadas.length : null,
    emergentes,
    seguimientos,
    totalRealizado: realizadasProg.length + extras.length,
    noRealizadas: noRealizadas
      .map((r) => ({
        fecha: fechaDe(r),
        area: String(r.a || r.area || ''),
        equipo: String(r.e || r.equipo || ''),
        om: String(r.om || ''),
        actividad: String(r.ac || r.actividad || ''),
        motivo: String(r.m || r.motivo || '').trim() || 'Sin motivo registrado'
      }))
      .sort((x, y) => x.area.localeCompare(y.area, 'es', { numeric: true }) || x.equipo.localeCompare(y.equipo, 'es', { numeric: true })),
    porArea: Array.from(porArea.values())
      .map((g) => ({ ...g, cumplimiento: g.programadas ? g.realizadas / g.programadas : null }))
      .sort((x, y) => x.area.localeCompare(y.area, 'es', { numeric: true })),
    registros: unicos
  };
}

/**
 * Texto del correo del informe de gestión.
 * @param {Record<string, any>} resumen  resumirGestion
 * @param {{etiqueta?:string, desde?:string, hasta?:string, [k:string]:any}} periodo
 * @param {string} [firma]
 * @returns {string}
 */
export function textoCorreo(resumen, periodo, firma = 'Francisco Leiva Herrera') {
  const pct = resumen.cumplimiento == null ? 'sin programa' : `${Math.round(resumen.cumplimiento * 100)}%`;
  return [
    'Estimado Adrián:',
    '',
    `Comparto el informe de gestión del período ${periodo.etiqueta}.`,
    '',
    `Cumplimiento del programa predictivo: ${pct} (${resumen.realizadas} de ${resumen.programadas} actividades programadas).`,
    `Emergentes realizadas: ${resumen.emergentes}. Total realizado: ${resumen.totalRealizado}.`,
    resumen.pendientes ? `Quedaron ${resumen.pendientes} actividades sin realizar; el detalle y los motivos van en el informe.` : 'No quedaron actividades programadas sin realizar.',
    '',
    'Atte.',
    firma,
    'Supervisor de turno predictivo'
  ].join('\n');
}
