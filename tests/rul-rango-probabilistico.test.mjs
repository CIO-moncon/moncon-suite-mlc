// Roadmap fase 1: el rango P10/P50/P90 del análisis nocturno se lee y se
// escribe con UNA función (decision-rul.js) en el Centro 360° (tarjeta, tabla,
// dictamen) y en resumenEquipo de PanchItA. Sin rango, todo sigue con calcularRul.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rangoRulDePrediccion, textoRangoRul, textoRangoRulCorto, fraseRangoRul, dictaminarEquipo, MAX_ANTIGUEDAD_RANGO_DIAS } from '../js/decision-rul.js';
import { ensamblarDatosEquipo360, evaluarEquipo360 } from '../js/centro-360-core.js';
import { crearHerramientasLectura } from '../js/pancha-herramientas-chat.js';
import { baseDemo, lectorMemoria } from './pancha-herramientas-chat.test.mjs';

const DIA = 86400000;
const AHORA = Date.UTC(2026, 11, 26, 15);
const corrida = (diasAtras) => new Date(AHORA - diasAtras * DIA - 3 * 3600000).toISOString().replace(/\.\d+Z$/, 'Z');
const pred = (extra = {}) => ({
  mh: 'MH2709', rulUnidad: 'dias', rulDias: 31, actualizadoEn: corrida(0),
  rulP10: 18, rulP50: 26, rulP90: 40, rulModelo: 'exponencial', rulConfianza: 'media', probZonaD30d: 0.8,
  puntos: [{ punto: '[VIB] Motor LA (mm/s)', rulDias: 40, rulP10: 30, rulP50: 41, rulP90: 60, rulModelo: 'lineal', rulConfianza: 'alta', probZonaD30d: 0.12 }],
  ...extra
});

test('lee el rango del equipo y lo escribe igual que el roadmap', () => {
  const r = rangoRulDePrediccion(pred(), { ahora: AHORA });
  assert.deepEqual([r.p10, r.p50, r.p90, r.prob30, r.modelo, r.confianza, r.fuente], [18, 26, 40, 0.8, 'exponencial', 'media', 'equipo']);
  assert.equal(textoRangoRul(r), 'P50 26 días, entre 18 y 40; 80% de llegar a zona D antes de 30 días');
  assert.equal(textoRangoRulCorto(r), '26d (18–40)');
  assert.match(fraseRangoRul(r), /^Rango probabilístico \(análisis nocturno, modelo exponencial, confianza media\): P50 26 días/);
});

test('rango por punto + eje con la etiqueta de la serie', () => {
  const r = rangoRulDePrediccion(pred(), { ahora: AHORA, punto: '[VIB] Motor LA (mm/s)' });
  assert.equal(textoRangoRulCorto(r), '41d (30–60)');
  assert.equal(r.fuente, 'punto');
  assert.equal(rangoRulDePrediccion(pred(), { ahora: AHORA, punto: '[VIB] otro (mm/s)' }), null);
});

test('cuenta desde hoy, descarta lo viejo y lo que no viene en días', () => {
  const r = rangoRulDePrediccion(pred({ actualizadoEn: corrida(3) }), { ahora: AHORA });
  assert.deepEqual([r.p10, r.p50, r.p90, r.antiguedadDias], [15, 23, 37, 3]);
  assert.equal(rangoRulDePrediccion(pred({ actualizadoEn: corrida(MAX_ANTIGUEDAD_RANGO_DIAS + 1) }), { ahora: AHORA }), null);
  assert.equal(rangoRulDePrediccion(pred({ rulUnidad: undefined }), { ahora: AHORA }), null);
  assert.equal(rangoRulDePrediccion(pred({ rulP50: null }), { ahora: AHORA }), null);
  assert.equal(rangoRulDePrediccion({ rulUnidad: 'dias', rulDias: 5, actualizadoEn: corrida(0) }, { ahora: AHORA }), null); // nightly antiguo sin campos nuevos
  assert.equal(rangoRulDePrediccion(null), null);
});

test('sin tope a la vista, superado y un día', () => {
  const sinTope = rangoRulDePrediccion(pred({ rulP90: null, probZonaD30d: null }), { ahora: AHORA });
  assert.equal(textoRangoRul(sinTope), 'P50 26 días, 18 como mínimo (sin tope a la vista)');
  assert.equal(textoRangoRulCorto(sinTope), '26d (≥18)');
  const sup = rangoRulDePrediccion(pred({ rulP10: 0, rulP50: 0, rulP90: 0, rulModelo: 'medido', probZonaD30d: 1 }), { ahora: AHORA });
  assert.equal(sup.superado, true);
  assert.equal(textoRangoRulCorto(sup), '0d (Superado)');
  const uno = rangoRulDePrediccion(pred({ rulP10: 1, rulP50: 1, rulP90: 1, probZonaD30d: 1 }), { ahora: AHORA });
  assert.equal(textoRangoRul(uno), 'P50 1 día; 100% de llegar a zona D antes de 30 días');
});

test('el dictamen agrega el rango como evidencia sin cambiar la decisión', () => {
  const vibPts = [60, 45, 30, 15, 2].map((d, i) => ({ ms: AHORA - d * DIA, val: 3 + i * 0.7 }));
  const base = { vibPts, limites: { ab: 2.3, bc: 4.5, cd: 7.1 }, ahora: AHORA };
  const sin = dictaminarEquipo(base);
  const rango = rangoRulDePrediccion(pred(), { ahora: AHORA });
  const con = dictaminarEquipo({ ...base, rangoRul: rango });
  assert.equal(con.codigo, sin.codigo);
  assert.equal(con.diasZonaD, sin.diasZonaD);
  assert.equal(con.razones.length, sin.razones.length + 1);
  assert.ok(con.razones.includes(fraseRangoRul(rango)));
  assert.equal(con.rangoZonaD, rango);
  assert.equal(sin.rangoZonaD, null);
});

test('Centro 360° (evaluarEquipo360) y PanchItA (resumenEquipo) muestran el mismo rango', async () => {
  const db = baseDemo();
  db.resultados_predictivos_v1.MH2709 = pred();
  const r = await crearHerramientasLectura(lectorMemoria(db), { ahora: () => AHORA }).ejecutar('resumenEquipo', { mh: 'MH2709' });
  const d = ensamblarDatosEquipo360('MH2709', {
    activos: { MH2709: db.activos_criticos.MH2709 }, vibRaw: db.moncon_mediciones_tag_v1.MH2709, predRaw: db.resultados_predictivos_v1.MH2709
  }, { ahora: AHORA });
  const ev = evaluarEquipo360(d, { ahora: AHORA });
  assert.equal(r.rul.rangoZonaD.texto, 'P50 26 días, entre 18 y 40; 80% de llegar a zona D antes de 30 días');
  assert.equal(r.rul.rangoZonaD.texto, textoRangoRul(ev.rul.rango));
  assert.ok(ev.decision.razones.includes(fraseRangoRul(ev.rul.rango)));
});

test('sin nightly nuevo, PanchItA y el Centro 360° siguen con calcularRul', async () => {
  const db = baseDemo();
  const r = await crearHerramientasLectura(lectorMemoria(db), { ahora: () => AHORA }).ejecutar('resumenEquipo', { mh: 'MH2709' });
  assert.equal(r.rul.rangoZonaD, null);
  assert.ok(Number.isFinite(r.rul.vibracion.dias) || r.rul.vibracion.dias === null);
  const ev = evaluarEquipo360(ensamblarDatosEquipo360('MH2709', { vibRaw: db.moncon_mediciones_tag_v1.MH2709 }, { ahora: AHORA }), { ahora: AHORA });
  assert.equal(ev.rul.rango, null);
  assert.ok(!ev.decision.razones.some((x) => x.startsWith('Rango probabilístico')));
});

test('Centro 360° usa las funciones compartidas en tarjeta, tabla y dictamen (no formatea a mano)', () => {
  const src = readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8');
  assert.match(src, /safeGet\(`resultados_predictivos_v1\/\$\{mh\}`\)/);
  assert.match(src, /rulTxt = textoRangoRulCorto\(rango\)/);
  assert.match(src, /\$\('coRulVibSub'\)\.textContent = `\$\{textoRangoRul\(rangoVib\)\}/);
  assert.match(src, /rangoRul: rangoRulDePrediccion\(currentData && currentData\.prediccion/);
  assert.doesNotMatch(src, /rulP50|rulP10|rulP90|probZonaD30d/); // solo decision-rul.js lee los campos
});

test('KPI «RUL estimado» y «Ventana crítica»: con rango manda el P50 de vibración (rulQueManda)', async () => {
  const { rulQueManda } = await import('../js/decision-rul.js');
  const r = rangoRulDePrediccion(pred(), { ahora: AHORA }); // P50 26
  assert.deepEqual(rulQueManda({ vibDias: 80, oilDias: 40, rango: r }), { fuente: 'vib', dias: 26, vibDias: 26, oilDias: 40, conRango: true });
  assert.equal(rulQueManda({ vibDias: 80, oilDias: 10, rango: r }).fuente, 'oil');
  assert.equal(rulQueManda({ vibDias: 5, oilDias: 10 }).dias, 5, 'sin rango: calcularRul');
  assert.equal(rulQueManda({ vibDias: null, oilDias: null, rango: r }).dias, 26, 'rango sin serie lineal en el filtro');
  assert.equal(rulQueManda({ vibDias: Infinity, oilDias: Infinity }).fuente, 'vib');
  assert.equal(rulQueManda({}).fuente, null);
  const sup = rangoRulDePrediccion(pred({ rulP10: 0, rulP50: 0, rulP90: 0, rulModelo: 'medido' }), { ahora: AHORA });
  assert.equal(rulQueManda({ vibDias: 30, oilDias: 5, rango: sup }).dias, 0);
});

test('evaluarEquipo360 (PanchItA diasMinimo) usa el mismo P50 que la tarjeta', async () => {
  const db = baseDemo();
  const d = ensamblarDatosEquipo360('MH2709', {
    activos: { MH2709: db.activos_criticos.MH2709 }, vibRaw: db.moncon_mediciones_tag_v1.MH2709, predRaw: pred({ rulP50: 3, rulP10: 1, rulP90: 9 })
  }, { ahora: AHORA });
  const ev = evaluarEquipo360(d, { ahora: AHORA });
  assert.equal(ev.rul.diasGanador, 3);
  assert.equal(ev.rul.fuenteGanador, 'vib');
  const r = await crearHerramientasLectura(lectorMemoria({ ...db, resultados_predictivos_v1: { MH2709: pred({ rulP50: 3, rulP10: 1, rulP90: 9 }) } }), { ahora: () => AHORA }).ejecutar('resumenEquipo', { mh: 'MH2709' });
  // PanchItA también lee el aceite de la base demo: manda el menor entre el P50 (3) y el aceite.
  assert.equal(r.rul.diasMinimo, r.rul.aceite && Number.isFinite(r.rul.aceite.dias) ? Math.min(3, r.rul.aceite.dias) : (r.rul.aceite && r.rul.aceite.superado ? 0 : 3));
  assert.ok(r.rul.diasMinimo <= 3);
});

test('Centro 360°: KPI y ventana crítica con rulQueManda; el rango avisa que no usa el filtro de fechas', () => {
  const src = readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8');
  assert.match(src, /const manda = rulQueManda\(\{ vibDias: vibRul \? rulEffDays\(vibRul\) : null, oilDias: oilRul \? rulEffDays\(oilRul\) : null, rango: rangoVib \}\)/);
  assert.match(src, /\$\('kpiRulSub'\)\.textContent = `Vib · \$\{textoP50\(rangoVib\)\}\$\{notaRangoFiltro\}`/);
  assert.match(src, /\$\('coRulMinSub'\)\.textContent = `Primero en Vibración · \$\{textoP50\(rangoVib\)\}/);
  assert.match(src, /rango nocturno con todo el historial \(no usa el filtro de fechas\)/);
  assert.doesNotMatch(src, /candidateRuls\.slice\(\)\.sort/, 'ya no elige el ganador sin el rango');
});
