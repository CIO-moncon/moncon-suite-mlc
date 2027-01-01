// @ts-check
// ============================================================================
// motores-centro-core.js — Une los motores nuevos (aceite, vibración por
// punto, RUL robusto) con lo que muestra el Centro 360° (módulo puro).
// ----------------------------------------------------------------------------
// - evaluarAceiteCentro: mismo resultado que evaluarAceite360 pero con la
//   viscosidad como BANDA alrededor del nominal (tribologia-core), en vez de
//   «más es peor» contra el límite por defecto 100 (que dejaba crítico a todo
//   aceite ISO VG ≥ 100 sin un límite numérico en el Excel).
// - esSerieBanda: series que no entran al RUL «más es peor» (viscosidad).
// - evaluarMotoresEquipo: vibración por punto + aceite por componente +
//   estado combinado, con los textos de las tarjetas y los chips. Las órdenes
//   de Control SAP con «cambio de aceite» (NOTI/CTEC) entran como cambios
//   registrados: chip «Cambio de aceite confirmado (OM …)» o «detectado».
// Sin DOM ni Firebase; lo usa js/centro-operaciones.js.
// ============================================================================

import { evaluarAceite360 } from './centro-360-core.js?v=2027-01-01v7';
import { evaluarVariableTribologia } from './tribologia-core.js?v=2026-12-31v1';
import { evaluarVibracionGlobal } from './vibracion-global-core.js?v=2026-12-31m1';
import { evaluarAceiteEquipo, pistasCausa } from './aceite-tendencias-core.js?v=2026-12-31m2';
import { estadoCombinado, diasParaManda, textoRulRobusto } from './rul-robusto-core.js?v=2026-12-31m1';
import { cambiosAceiteDesdeSap, textoCambioAceite } from './aceite-cambios-sap-core.js?v=2026-12-31m1';

const RE_VISCOSIDAD = /\b(viscosidad|visc)\b|\bcst\b/i;
const RE_INDICE = /[ií]ndice/i;

/**
 * ¿La serie o variable es de viscosidad (banda, no «más es peor»)?
 * @param {string|{label?:string, name?:string}|null|undefined} s
 * @returns {boolean}
 */
export function esSerieBanda(s) {
  const t = typeof s === 'string' ? s : String((s && (s.label || s.name)) || '');
  return RE_VISCOSIDAD.test(t) && !RE_INDICE.test(t);
}

/**
 * evaluarAceite360 con la viscosidad evaluada como banda (±10 % alerta, ±15 %
 * crítico respecto del rango del Excel, el grado ISO VG o la línea base).
 * @param {Record<string, Moncon.ComponenteAceite>} oilComponents
 * @param {(s:any)=>number} [limiteFn]
 * @returns {ReturnType<typeof evaluarAceite360>}
 */
export function evaluarAceiteCentro(oilComponents = {}, limiteFn) {
  /** @type {Record<string, Moncon.ComponenteAceite>} */
  const sinVisc = {};
  Object.entries(oilComponents || {}).forEach(([k, c]) => {
    if (!c || typeof c !== 'object') return;
    sinVisc[k] = { ...c, variables: (c.variables || []).filter((v) => !esSerieBanda(v && `${v.name || ''} ${v.sublabel || ''}`)) };
  });
  const r = limiteFn ? evaluarAceite360(sinVisc, limiteFn) : evaluarAceite360(sinVisc);
  Object.values(oilComponents || {}).forEach((c) => {
    if (!c || !Array.isArray(c.samples) || !c.samples.length) return;
    const s = c.samples[c.samples.length - 1];
    (c.variables || []).filter((v) => esSerieBanda(v && `${v.name || ''} ${v.sublabel || ''}`)).forEach((v) => {
      const raw = s.values ? s.values[v.key] : undefined;
      const ev = evaluarVariableTribologia(v, raw, { meta: c.meta || {} });
      if (ev.level < 2 || ev.value === null) return;
      if (ev.level === 3) r.oilCrit = true; else r.oilWarn = true;
      const dev = ev.pctDev !== null ? ` (${ev.pctDev > 0 ? '+' : ''}${Math.round(ev.pctDev)} %)` : '';
      r.oilSummaryParts.push(`${c.id || c.sheetName ? `${c.id || c.sheetName} ` : ''}${v.name}=${ev.value}${dev}`);
    });
  });
  return r;
}

/** @param {string} iso */
const ms = (iso) => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
/** @param {string} iso aaaa-mm-dd → dd-mm-aaaa */
const fechaCl = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso)) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : String(iso || ''));
const coma = (n) => String(n).replace('.', ',');

/**
 * @typedef {{tono:'ok'|'info'|'warn'|'crit'|'caution'|'neutral', texto:string, titulo?:string}} ChipMotor
 */

/**
 * Evaluación de los motores para un equipo del Centro 360°.
 * @param {Object} o
 * @param {Array<any>} o.series           buildCrossSeries (ya acotado por la ventana o el corte)
 * @param {Record<string, Moncon.ComponenteAceite>} [o.oilComponents]
 * @param {Array<any>|Record<string, any>} [o.intervenciones]
 * @param {{vibraciones?:{fecha?:string}|null, aceite?:{fecha?:string}|null}} [o.cortesReinicio]
 * @param {{ab:number, bc:number, cd:number}} o.limites
 * @param {Array<any>|Record<string, any>} [o.sapOrders]  órdenes de Control SAP del equipo (solo lectura)
 * @param {string} [o.mh]
 * @param {number} [o.ahora]
 */
export function evaluarMotoresEquipo({ series, oilComponents = {}, intervenciones = [], cortesReinicio = {}, limites, sapOrders = [], mh = '', ahora = Date.now() }) {
  const cortesVib = cortesReinicio && cortesReinicio.vibraciones && cortesReinicio.vibraciones.fecha ? [ms(cortesReinicio.vibraciones.fecha)] : [];
  const listaInt = Array.isArray(intervenciones) ? intervenciones : Object.values(intervenciones || {});
  const vib = evaluarVibracionGlobal(series || [], { limites, cortesMs: cortesVib.filter(Number.isFinite), ahora });
  const cambiosSap = cambiosAceiteDesdeSap(sapOrders || [], { mh });
  const oil = evaluarAceiteEquipo(oilComponents || {}, { intervenciones: listaInt, cambiosSap, ahora });
  const combinado = estadoCombinado({
    vibracion: vib.puntos.length ? { nivel: vib.nivel, rul: vib.rul, razones: vib.razones } : null,
    aceite: oil.componentes.length ? { nivel: oil.nivel, rul: oil.rul, razones: oil.razones } : null
  });

  /** @type {ChipMotor[]} */
  const chips = [];
  oil.componentes.forEach((c) => {
    const ult = c.ultimoCambio;
    if (ult && ult.origen === 'detectado') {
      chips.push({ tono: 'info', texto: `${textoCambioAceite(ult)} · ${c.componente} · ${fechaCl(ult.fecha)}`, titulo: `Confianza ${Math.round(ult.confianza * 100)} %: ${ult.evidencias.join('; ')}. Sin OM de cambio de aceite en Control SAP a ±7 días. La tendencia y el RUL parten de este ciclo; la historia anterior se conserva.` });
    } else if (ult && ult.origen === 'registro' && ult.fuente === 'sap') {
      chips.push({ tono: 'ok', texto: `${textoCambioAceite(ult)} · ${c.componente} · ${fechaCl(ult.fecha)}`, titulo: `${ult.evidencias.join('; ')}. ${ult.quimica ? 'La química también muestra el cambio.' : 'Registrado en Control SAP; la química no lo muestra con claridad.'} La tendencia y el RUL parten de este ciclo.` });
    } else if (ult && ult.origen === 'registro') {
      chips.push({ tono: 'neutral', texto: `Ciclo de aceite desde ${fechaCl(ult.fecha)} · ${c.componente}`, titulo: 'Cambio de aceite registrado.' });
    }
    const rell = [...c.cambios].reverse().find((x) => x.tipo === 'relleno');
    if (rell && (!ult || rell.fecha > ult.fecha)) chips.push({ tono: 'caution', texto: `Relleno probable · ${c.componente} · ${fechaCl(rell.fecha)}`, titulo: rell.evidencias.join('; ') });
    if (c.avisos.length) chips.push({ tono: 'caution', texto: `Revisar compartimentos · ${c.componente}`, titulo: c.avisos.join(' ') });
    if (c.modo && c.nivel !== 'NORMAL' && c.nivel !== 'SIN_DATO') {
      const modo = { desgaste: 'desgaste', contaminacion: 'contaminación', degradacion: 'degradación del aceite', mixto: 'desgaste y contaminación' }[c.modo] || c.modo;
      chips.push({ tono: c.nivel === 'CRITICO' ? 'crit' : (c.nivel === 'ALERTA' ? 'warn' : 'caution'), texto: `Aceite ${c.componente}: ${modo}`, titulo: c.razones.join('; ') });
    }
  });
  vib.intervencionesDetectadas.slice(-2).forEach((i) => chips.push({ tono: 'info', texto: `Intervención detectada · ${i.punto} · ${fechaCl(i.fecha)}`, titulo: `La vibración bajó a ${Math.round((i.razon || 0) * 100)} % del nivel anterior: la línea base y la tendencia del punto parten de esa fecha.` }));
  vib.puntos.filter((p) => p.nivel === 'ALERTA' || p.nivel === 'CRITICO').slice(0, 3).forEach((p) => chips.push({ tono: p.nivel === 'CRITICO' ? 'crit' : 'warn', texto: `${p.etiqueta}: ${p.nivel === 'CRITICO' ? 'crítico' : 'alerta'}${p.confirmada ? ' confirmada' : ''}`, titulo: p.razones.join(' ') }));
  vib.puntos.filter((p) => p.nivel === 'PRECAUCION').slice(0, 2).forEach((p) => chips.push({ tono: 'caution', texto: `${p.etiqueta}: por confirmar`, titulo: p.razones.join(' ') }));
  if (vib.lecturasDetenidas) chips.push({ tono: 'neutral', texto: `${vib.lecturasDetenidas} ${vib.lecturasDetenidas === 1 ? 'lectura' : 'lecturas'} con equipo detenido fuera del cálculo` });

  const pistas = oil.peor ? pistasCausa(oil.peor) : [];
  const vibRul = vib.rul;
  const oilRul = oil.rul;
  const subVib = !vibRul ? 'Sin mediciones mm/s por punto.'
    : (vibRul.estado === 'ok' ? `Punto ${vib.rulPunto} · ${vibRul.motivo} Planificar con el P10.`
      : (vibRul.estado === 'superado' ? `Punto ${vib.rulPunto || '—'}: ${vibRul.motivo}` : vibRul.motivo));
  const subOil = !oilRul ? 'Sin muestras de aceite.'
    : `${oilRul.variable} (${oilRul.componente}) → límite ${coma(oilRul.umbral)}. ${oilRul.estado === 'ok' ? `${oilRul.motivo} Ciclo de aceite vigente.` : oilRul.motivo}`;
  const dV = diasParaManda(null, vibRul);
  const dO = diasParaManda(null, oilRul);
  return {
    vibracion: vib,
    aceite: oil,
    cambiosSap,
    combinado,
    chips,
    pistas,
    tarjetaVib: { valor: textoRulRobusto(vibRul), sub: subVib },
    tarjetaOil: { valor: textoRulRobusto(oilRul), sub: subOil },
    diasVib: dV,
    diasOil: dO
  };
}

/**
 * Ventana crítica con los RUL robustos: el menor con base; si ninguno tiene
 * base, «Datos insuficientes» (o «Estable» si todo lo que hay es estable).
 * Con rango nocturno de vibración, su P50 manda en la vibración.
 * @param {ReturnType<typeof evaluarMotoresEquipo>} m
 * @param {{p50?:number|null, p10?:number|null, p90?:number|null, superado?:boolean}|null} [rangoVib]
 * @returns {{valor:string, sub:string, dias:number|null, fuente:''|'vib'|'oil', insuficiente:boolean}}
 */
export function ventanaCriticaMotores(m, rangoVib = null) {
  const dV = rangoVib ? (rangoVib.superado ? 0 : (rangoVib.p50 ?? null)) : m.diasVib;
  const dO = m.diasOil;
  const cand = [['vib', dV], ['oil', dO]].filter(([, d]) => d !== null && d !== undefined);
  if (!cand.length) {
    const motivo = (m.vibracion.rul && m.vibracion.rul.motivo) || (m.aceite.rul && m.aceite.rul.motivo) || 'Sin series suficientes.';
    return { valor: 'Datos insuficientes', sub: motivo, dias: null, fuente: '', insuficiente: true };
  }
  cand.sort((a, b) => Number(a[1]) - Number(b[1]));
  const [fuente, dias] = /** @type {['vib'|'oil', number]} */ (cand[0]);
  if (!Number.isFinite(dias)) return { valor: 'Estable', sub: 'Vibración y aceite sin alza clara en su segmento vigente.', dias: Infinity, fuente: '', insuficiente: false };
  const r = fuente === 'vib' ? (rangoVib ? null : m.vibracion.rul) : m.aceite.rul;
  const rango = r && r.estado === 'ok' ? ` (P10–P90: ${r.p10}–${r.p90 ?? '>365'} d)` : (fuente === 'vib' && rangoVib && !rangoVib.superado ? ` (P10–P90 nocturno: ${rangoVib.p10}–${rangoVib.p90 ?? '?'} d)` : '');
  const otro = fuente === 'vib' ? dO : dV;
  const comp = otro === null || otro === undefined ? (fuente === 'vib' ? ' · aceite: datos insuficientes' : ' · vibración: datos insuficientes') : (Number.isFinite(otro) ? ` · ${fuente === 'vib' ? 'aceite' : 'vibración'}: ${otro} d` : ` · ${fuente === 'vib' ? 'aceite' : 'vibración'}: estable`);
  return {
    valor: dias === 0 ? '0 días' : `${dias} días`,
    sub: `Primero en ${fuente === 'vib' ? 'vibración' : 'aceite'}${rango}${comp}`,
    dias, fuente, insuficiente: false
  };
}
