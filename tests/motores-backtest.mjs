// ============================================================================
// motores-backtest.mjs — Backtest «antes vs después» de los motores de
// vibración, aceite y RUL sobre series sintéticas con fallas y cambios
// conocidos (semillas fijas). Lo usa tests/motores-backtest.test.mjs; a mano:
//   node tests/motores-backtest.mjs        (imprime las métricas en JSON)
// «Antes» = calcularRul (regresión lineal de las últimas 8 mediciones de toda
// la serie), alarma por la última lectura contra ISO y evaluarAceite360 (última
// muestra contra 70 % / 100 % del límite); cambios de aceite solo si están
// registrados. «Después» = rul-robusto-core, vibracion-global-core y
// aceite-tendencias-core.
// ============================================================================
import { serieVibracion, componenteAceite, T0, DIA } from './fixtures/motores-sinteticos.mjs';
import { calcularRul } from '../js/decision-rul.js';
import { evaluarVibracionConLimites } from '../js/umbrales-norma.js';
import { evaluarAceite360 } from '../js/centro-360-core.js';
import { evaluarPuntoVibracion } from '../js/vibracion-global-core.js';
import { evaluarComponenteAceite, normalizarComponente, detectarCambiosAceite, cambiosRegistrados, viscosidadNominal } from '../js/aceite-tendencias-core.js';
import { rulRobusto } from '../js/rul-robusto-core.js';
import { aleatorioConSemilla } from '../js/estadistica-robusta-core.js';
import { cambiosAceiteDesdeSap } from '../js/aceite-cambios-sap-core.js';

const LIM = { ab: 2.3, bc: 4.5, cd: 7.1 };
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (x) => (x === null ? null : Math.round(x * 10) / 10);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

const tiemposRulDe = (c) => [90, 60, 30, 10].includes(c.real);

export function backtestVibracion({ semilla = 31 } = {}) {
  const rnd = aleatorioConSemilla(semilla);
  const casos = [];
  for (let i = 0; i < 60; i++) {
    const tipo = i < 20 ? 'sano' : (i < 45 ? 'falla' : 'falla-tras-reparacion');
    const fallaDia = tipo === 'sano' ? null : 380 + Math.round(rnd() * 180);
    const reparacionDia = tipo === 'falla-tras-reparacion' ? fallaDia - 260 : (tipo === 'sano' && i % 3 === 0 ? 200 + Math.round(rnd() * 120) : null);
    const pts = serieVibracion({ semilla: 1000 + i, base: 1.2 + rnd() * 1.5, fallaDia, reparacionDia, inicioDegradacion: 120 + Math.round(rnd() * 80), dias: 600 });
    // RUL: 90, 60, 30 y 10 días antes de la falla. Alarmas: en cada medición
    // desde el día 120 (para contar falsas alarmas contra el nivel real sin ruido).
    const tiemposRul = tipo === 'sano' ? [] : [fallaDia - 90, fallaDia - 60, fallaDia - 30, fallaDia - 10].filter((d) => d > 200);
    const tiempos = [...new Set([...pts.filter((p) => p.dia >= 120).map((p) => p.dia), ...tiemposRul])].sort((a, b) => a - b);
    tiempos.forEach((t) => {
      const sub = pts.filter((p) => p.dia <= t);
      const ahora = T0 + t * DIA;
      const antes = calcularRul({ pts: sub.map((p) => ({ ms: p.ms, val: p.val })), umbral: LIM.cd, ahora });
      const ev = evaluarPuntoVibracion({ id: `p${i}`, points: sub.map((p) => ({ fecha: iso(p.ms), val: p.val })) }, { limites: LIM, ahora });
      const ultimaCruda = sub[sub.length - 1];
      casos.push({
        tipo, t, real: fallaDia === null ? null : fallaDia - t, conReparacion: reparacionDia !== null, esRul: tiemposRul.includes(t) || tipo === 'sano',
        nivelReal: ultimaCruda.nivelReal, base: ultimaCruda.base, precaucionDespues: ev.nivel !== 'NORMAL' && ev.nivel !== 'SIN_DATO',
        antesDias: antes && Number.isFinite(antes.dias) ? antes.dias : null,
        despues: ev.rul,
        alarmaAntes: ['ALERTA', 'CRITICO'].includes(evaluarVibracionConLimites(ultimaCruda.val, LIM).nivel),
        alarmaDespues: ['ALERTA', 'CRITICO'].includes(ev.nivel)
      });
    });
  }
  const fallas = casos.filter((c) => c.real !== null && c.esRul && tiemposRulDe(c));
  const sanos = casos.filter((c) => c.real === null && !c.conReparacion && c.t >= 300);
  // Falsa alarma: alarma cuando el nivel real (sin ruido) no cambió (≤ 1,15 × su
  // nivel sano) y está bajo la frontera B/C. Aviso temprano: nivel real entre
  // 1,6 × el sano y la frontera B/C (degradación que ISO todavía no ve).
  const sinDano = casos.filter((c) => c.nivelReal <= 1.15 * c.base && c.nivelReal < LIM.bc);
  const tempranos = casos.filter((c) => c.nivelReal >= 1.6 * c.base && c.nivelReal < LIM.bc);
  const errAntes = fallas.filter((c) => c.antesDias !== null).map((c) => Math.abs(c.antesDias - c.real));
  const conNum = fallas.filter((c) => c.despues.estado === 'ok' || c.despues.estado === 'superado');
  const errDesp = conNum.map((c) => Math.abs(c.despues.dias - Math.max(0, c.real)));
  const cubre = conNum.filter((c) => c.despues.estado === 'superado' || (c.real >= c.despues.p10 && (c.despues.p90 === null || c.real <= c.despues.p90))).length;
  const t30 = fallas.filter((c) => c.real === 30 || c.real === 10);
  void sanos;
  return {
    casos: casos.length,
    rulMaeAntes: r1(media(errAntes)),
    rulMaeDespues: r1(media(errDesp)),
    rulConNumeroAntes: pct(errAntes.length, fallas.length),
    rulConNumeroDespues: pct(conNum.length, fallas.length),
    coberturaP10P90: pct(cubre, conNum.length),
    numerosFalsosSanosAntes: pct(sanos.filter((c) => c.antesDias !== null && c.antesDias < 365).length, sanos.length),
    numerosFalsosSanosDespues: pct(sanos.filter((c) => c.despues.estado === 'ok').length, sanos.length),
    evaluacionesSinDano: sinDano.length,
    falsasAlarmasAntes: pct(sinDano.filter((c) => c.alarmaAntes).length, sinDano.length),
    falsasAlarmasDespues: pct(sinDano.filter((c) => c.alarmaDespues).length, sinDano.length),
    avisoTempranoAntes: pct(tempranos.filter((c) => c.alarmaAntes).length, tempranos.length),
    avisoTempranoDespues: pct(tempranos.filter((c) => c.alarmaDespues || c.precaucionDespues).length, tempranos.length),
    deteccionUltimos30dAntes: pct(t30.filter((c) => c.alarmaAntes).length, t30.length),
    deteccionUltimos30dDespues: pct(t30.filter((c) => c.alarmaDespues).length, t30.length)
  };
}

export function backtestAceite({ semilla = 47 } = {}) {
  const rnd = aleatorioConSemilla(semilla);
  let reales = 0; let detAntes = 0; let detDesp = 0; let falsosCambios = 0; let rellenos = 0; let rellenosComoCambio = 0;
  const evSanos = []; const errAntes = []; const errDesp = []; let rulCasos = 0; let rulConNumDesp = 0; let rulConNumAntes = 0;
  const avisoTemprano = new Map();
  for (let i = 0; i < 40; i++) {
    const falla = i % 2 === 1;
    const g = componenteAceite({ semilla: 500 + i, falla, ciclos: 3 + (i % 2), tasaFe: 1.2 + rnd() * 0.8, pHoras: i % 4 === 0 ? 0 : 0.6, ...(falla ? { cadenciaDias: 15, muestrasPorCiclo: 12, factorFalla: 2.5, pRelleno: 0 } : {}) });
    const { muestras } = normalizarComponente(g.comp);
    const reg = cambiosRegistrados(g.comp);
    const cambios = detectarCambiosAceite(muestras, { nominalVisc: viscosidadNominal(g.comp, muestras).valor, registrados: reg });
    const idxCambio = new Set(cambios.filter((c) => c.tipo === 'cambio').map((c) => c.idx));
    const idxReg = new Set(cambios.filter((c) => c.origen === 'registro').map((c) => c.idx));
    g.cambiosReales.forEach((k) => { reales++; if (idxReg.has(k)) detAntes++; if (idxCambio.has(k)) detDesp++; });
    idxCambio.forEach((k) => { if (!g.cambiosReales.includes(k)) falsosCambios++; });
    g.rellenosReales.forEach((k) => { rellenos++; if (idxCambio.has(k) && !g.cambiosReales.includes(k)) rellenosComoCambio++; });
    // Falsas alarmas en componentes sanos: evaluar en cada muestra desde la 4.ª.
    if (!falla) {
      for (let k = 4; k <= g.comp.samples.length; k++) {
        const comp = { ...g.comp, samples: g.comp.samples.slice(0, k) };
        const ahora = Date.parse(`${comp.samples[k - 1].fecha}T00:00:00Z`) + 3 * DIA;
        const antes = evaluarAceite360({ [comp.id]: comp });
        const sinVisc = { ...comp, variables: comp.variables.filter((v) => !/viscosidad/i.test(v.name)) };
        const antesSinVisc = evaluarAceite360({ [comp.id]: sinVisc });
        const desp = evaluarComponenteAceite(comp, { ahora });
        evSanos.push({ antes: antes.oilWarn || antes.oilCrit, antesSinVisc: antesSinVisc.oilWarn || antesSinVisc.oilCrit, despues: desp.nivel === 'ALERTA' || desp.nivel === 'CRITICO' });
      }
    } else if (g.fallaCruceMs) {
      // RUL hasta Fe = 100 ppm en el último ciclo.
      const n = g.comp.samples.length;
      const iniUlt = g.cambiosReales[g.cambiosReales.length - 1] || 0;
      for (let k = iniUlt + 4; k <= n; k++) {
        const samples = g.comp.samples.slice(0, k);
        const ahora = Date.parse(`${samples[k - 1].fecha}T00:00:00Z`) + 3 * DIA;
        const real = Math.round((g.fallaCruceMs - ahora) / DIA);
        if (real < 0) continue;
        rulCasos++;
        const pts = samples.map((s) => ({ ms: Date.parse(`${s.fecha}T00:00:00Z`), val: Number(s.values.fe) }));
        const antes = calcularRul({ pts, umbral: 100, ahora });
        if (antes && Number.isFinite(antes.dias)) { rulConNumAntes++; errAntes.push(Math.abs(antes.dias - real)); }
        const comp = { ...g.comp, samples };
        const { muestras: m2 } = normalizarComponente(comp);
        const c2 = detectarCambiosAceite(m2, { nominalVisc: viscosidadNominal(comp, m2).valor, registrados: cambiosRegistrados(comp) });
        const cortesMs = c2.filter((c) => c.tipo === 'cambio').map((c) => Date.parse(`${c.fecha}T00:00:00Z`));
        const rr = rulRobusto({ pts, umbral: 100, ahora, cortesMs, detectarBajadas: false, criterios: { minPuntos: 4 } });
        if (rr.estado === 'ok' || rr.estado === 'superado') { rulConNumDesp++; errDesp.push(Math.abs(rr.dias - real)); }
        // Detección antes de cruzar el crítico (100 ppm): ¿algún aviso?
        const ultFe = Number(samples[k - 1].values.fe);
        if (ultFe < 100) {
          const sinVisc = { ...comp, variables: comp.variables.filter((v) => !/viscosidad/i.test(v.name)) };
          const a = evaluarAceite360({ [comp.id]: sinVisc });
          const d = evaluarComponenteAceite(comp, { ahora });
          if (!avisoTemprano.has(i)) avisoTemprano.set(i, { antes: false, despues: false });
          const st = avisoTemprano.get(i);
          st.antes = st.antes || a.oilWarn || a.oilCrit;
          st.despues = st.despues || ['PRECAUCION', 'ALERTA', 'CRITICO'].includes(d.nivel);
        }
      }
    }
  }
  return {
    componentes: 40,
    cambiosReales: reales,
    deteccionCambiosAntes: pct(detAntes, reales),
    deteccionCambiosDespues: pct(detDesp, reales),
    cambiosFalsosDespues: falsosCambios,
    rellenosConfundidosConCambio: `${rellenosComoCambio} de ${rellenos}`,
    falsasAlarmasAntes: pct(evSanos.filter((e) => e.antes).length, evSanos.length),
    falsasAlarmasAntesSinViscosidad: pct(evSanos.filter((e) => e.antesSinVisc).length, evSanos.length),
    falsasAlarmasDespues: pct(evSanos.filter((e) => e.despues).length, evSanos.length),
    evaluacionesSanas: evSanos.length,
    avisoAntesDelCriticoAntes: pct([...avisoTemprano.values()].filter((x) => x.antes).length, avisoTemprano.size),
    avisoAntesDelCriticoDespues: pct([...avisoTemprano.values()].filter((x) => x.despues).length, avisoTemprano.size),
    rulCasos,
    rulMaeAntes: r1(media(errAntes)),
    rulMaeDespues: r1(media(errDesp)),
    rulConNumeroAntes: pct(rulConNumAntes, rulCasos),
    rulConNumeroDespues: pct(rulConNumDesp, rulCasos)
  };
}

/**
 * Control SAP: los mismos 40 componentes sin eventos registrados, con una OM
 * «cambio de aceite» (texto variado: CAMB., CBIO, renovación, drenado y relleno…)
 * cerrada 0–10 días después de cada cambio real, y OM de ruido del mismo equipo
 * (relleno, completar nivel, toma de muestra, análisis, fuga, cambio de filtro de
 * aceite, OM de otro compartimento y cambios PENDIENTES sin ejecutar).
 */
export function backtestSap({ semilla = 53 } = {}) {
  const rnd = aleatorioConSemilla(semilla);
  const POS = ['CAMBIO DE ACEITE REDUCTOR', 'CAMB. ACEITE RED.', 'CBIO ACEITE REDUCTOR CV', 'Renovación de aceite reductor', 'DRENADO Y RELLENO ACEITE REDUCTOR', 'Reemplazo de aceite motorreductor', 'cambio lubricante reductor', 'PM02 CAMBIO DE ACEITE Y FILTRO REDUCTOR'];
  const RUIDO = ['RELLENO ACEITE REDUCTOR', 'Completar nivel aceite reductor', 'TOMA DE MUESTRA ACEITE REDUCTOR', 'ANALISIS DE ACEITE REDUCTOR', 'REPARAR FUGA DE ACEITE REDUCTOR', 'CAMBIO DE FILTRO DE ACEITE REDUCTOR', 'CAMBIO DE ACEITE MOTOR'];
  let reales = 0; let conOm = 0; let confirmados = 0; let confirmadosQuimica = 0; let falsos = 0; let ruido = 0; let pendientes = 0;
  for (let i = 0; i < 40; i++) {
    const falla = i % 2 === 1;
    const g = componenteAceite({ semilla: 500 + i, falla, ciclos: 3 + (i % 2), pRegistro: 0, pHoras: i % 4 === 0 ? 0 : 0.6, nombre: 'RE2704', ...(falla ? { cadenciaDias: 15, muestrasPorCiclo: 12, factorFalla: 2.5, pRelleno: 0 } : {}) });
    const cad = falla ? 15 : 30;
    const ordenes = [];
    g.cambiosReales.forEach((k, j) => {
      reales++; conOm++;
      const fCambio = Date.parse(`${g.comp.samples[k].fecha}T00:00:00Z`) - (cad / 2) * DIA;
      ordenes.push({ numeroOrden: `3${i}${j}`, tagEquipo: 'MH2704', estadoSAP: rnd() < 0.5 ? 'CTEC' : 'NOTI', descripcionTrabajo: POS[(i + j) % POS.length], fechaCierre: iso(fCambio + Math.floor(rnd() * 11) * DIA) });
    });
    // Ruido: 3 OM por componente en fechas al azar dentro de la historia, y un cambio PENDIENTE.
    const ini = Date.parse(`${g.comp.samples[0].fecha}T00:00:00Z`); const fin = Date.parse(`${g.comp.samples.at(-1).fecha}T00:00:00Z`);
    for (let q = 0; q < 3; q++) { ruido++; ordenes.push({ numeroOrden: `9${i}${q}`, tagEquipo: 'MH2704', estadoSAP: 'CTEC', descripcionTrabajo: RUIDO[(i + q) % RUIDO.length], fechaCierre: iso(ini + rnd() * (fin - ini)) }); }
    pendientes++; ordenes.push({ numeroOrden: `8${i}`, tagEquipo: 'MH2704', estadoSAP: 'PENDIENTE', descripcionTrabajo: 'CAMBIO DE ACEITE REDUCTOR', fechaProgramada: iso(ini + rnd() * (fin - ini)) });
    const cambiosSap = cambiosAceiteDesdeSap(ordenes, { mh: 'MH2704' });
    const ev = evaluarComponenteAceite(g.comp, { cambiosSap, nComponentes: 1 });
    const sapIdx = new Map(ev.cambios.filter((c) => c.tipo === 'cambio' && c.fuente === 'sap').map((c) => [c.idx, c]));
    const { muestras } = normalizarComponente(g.comp);
    g.cambiosReales.forEach((k) => { const c = sapIdx.get(muestras.findIndex((x) => x.idx === k)); if (c) { confirmados++; if (c.quimica) confirmadosQuimica++; } });
    sapIdx.forEach((c, idx) => { if (!g.cambiosReales.includes(muestras[idx].idx)) falsos++; });
  }
  return {
    componentes: 40,
    cambiosReales: reales,
    omDeCambio: conOm,
    omDeRuido: ruido,
    omPendientes: pendientes,
    confirmadosPorOm: pct(confirmados, conOm),
    confirmadosTambienPorQuimica: pct(confirmadosQuimica, confirmados),
    cambiosFalsosPorOm: falsos
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify({ vibracion: backtestVibracion(), aceite: backtestAceite(), sap: backtestSap() }, null, 2));
}
