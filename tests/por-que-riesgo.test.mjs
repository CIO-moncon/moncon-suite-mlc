// «Por qué» (roadmap fase 4): el índice de salud y el dictamen traen el
// desglose de los factores que subieron el riesgo; el Centro 360° y PanchItA
// muestran el mismo desglose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcularIndiceSaludEquipo, textoFactoresSalud } from '../js/indice-salud.js';
import { dictaminarEquipo, factoresDictamen } from '../js/decision-rul.js';
import { ensamblarDatosEquipo360, evaluarEquipo360 } from '../js/centro-360-core.js';
import { crearHerramientasLectura } from '../js/pancha-herramientas-chat.js';
import { baseDemo, lectorMemoria } from './pancha-herramientas-chat.test.mjs';
import { marcadoPagina } from './marcado-paginas.mjs';

test('índice de salud: cada factor con sus puntos y detalle, del que más pesa al que menos', () => {
  const s = calcularIndiceSaludEquipo({
    nivelVibracion: 'ALERTA', nivelAceite: 'PRECAUCION',
    hallazgosAbiertos: [{ estado: 'ACTIVO', criticidad: 'A2' }, { estado: 'ACTIVO', criticidad: 'A1' }],
    diasSinMedir: 34, detencionesRecientes: [{ imprevista: true, catastrofica: false }]
  });
  assert.deepEqual(s.factores.map((f) => [f.clave, f.puntos]), [['vibracion', -20], ['hallazgos', -15], ['aceite', -8], ['ciclo', -6], ['detenciones', -5]]);
  // La suma de los factores explica el puntaje
  assert.equal(100 + s.factores.reduce((a, f) => a + f.puntos, 0), s.score);
  // «El peor estado manda» aparece como factor cuando recorta el puntaje
  const tope = calcularIndiceSaludEquipo({ nivelVibracion: 'CRITICO' });
  assert.deepEqual(tope.factores.map((f) => [f.clave, f.puntos]), [['vibracion', -35], ['peorEstado', -16]]);
  assert.equal(tope.score, 49);
  assert.match(tope.factores[1].detalle, /Vibraciones en crítico: el índice queda en 49 o menos/);
  assert.match(s.factores.find((f) => f.clave === 'hallazgos').detalle, /1 crítico \(−10 c\/u\) y 1 en alerta/);
  assert.match(textoFactoresSalud(s), /^Vibraciones −20: nivel alerta/);
});

test('índice de salud sano: sin factores', () => {
  const s = calcularIndiceSaludEquipo({ nivelVibracion: 'NORMAL', nivelAceite: 'NORMAL' });
  assert.equal(s.score, 100);
  assert.deepEqual(s.factores, []);
  assert.equal(textoFactoresSalud(s), 'Ningún factor bajó el índice.');
});

test('dictamen: factores con técnica y nivel (intervenir primero)', () => {
  const ahora = Date.UTC(2026, 11, 26);
  const vibPts = [20, 10, 1].map((d, i) => ({ ms: ahora - d * 864e5, val: [3, 5, 8][i] }));
  const d = dictaminarEquipo({ vibPts, limites: { ab: 2.3, bc: 4.5, cd: 7.1 }, hallazgosActivos: [{ nivel: 'ALERTA' }], cf: 12, ahora, aceite: { label: 'Fe', lastVal: 120, limite: 100, superado: true, dias: 0 } });
  assert.equal(d.codigo, 'INTERVENIR');
  assert.deepEqual(d.factores.map((f) => [f.nivel, f.fuente]), [['INTERVENIR', 'Vibración'], ['INTERVENIR', 'Aceite'], ['SEGUIMIENTO', 'CF+'], ['SEGUIMIENTO', 'Hallazgos']]);
  assert.deepEqual(factoresDictamen([], ['fallas repetidas (2 detenciones imprevistas en 90 días)']), [{ fuente: 'Paradas', motivo: 'fallas repetidas (2 detenciones imprevistas en 90 días)', nivel: 'SEGUIMIENTO' }]);
  assert.deepEqual(dictaminarEquipo({}).factores, []);
});

test('PanchItA (resumenEquipo) trae el mismo desglose que el Centro 360°', async () => {
  const AHORA = Date.UTC(2026, 11, 26, 15);
  const db = baseDemo();
  const r = await crearHerramientasLectura(lectorMemoria(db), { ahora: () => AHORA }).ejecutar('resumenEquipo', { mh: 'MH2709' });
  assert.ok(Array.isArray(r.indiceSalud.factores));
  // Texto corto «Factor −n: detalle»; la suma de los puntos explica el índice
  const puntos = r.indiceSalud.factores.map((t) => Number(t.match(/ (-\d+):/)[1]));
  assert.equal(100 + puntos.reduce((a, b) => a + b, 0), r.indiceSalud.valor);
  assert.ok(Array.isArray(r.dictamen.factoresRiesgo));
  r.dictamen.factoresRiesgo.forEach((t) => assert.match(t, /^(Vibración|Aceite|Hallazgos|Paradas|CF\+): .+ \((intervenir|seguimiento)\)$/));
  assert.ok(JSON.stringify(r).length <= 2400, `resumenEquipo cabe en el tope del agente (${JSON.stringify(r).length})`);
  const ev = evaluarEquipo360(ensamblarDatosEquipo360('MH2709', { activos: { MH2709: db.activos_criticos.MH2709 }, vibRaw: db.moncon_mediciones_tag_v1.MH2709 }, { ahora: AHORA }), { ahora: AHORA });
  assert.ok(Array.isArray(ev.salud.factores) && Array.isArray(ev.decision.factores));
});

test('Centro 360° pinta el «por qué» del índice y del dictamen', () => {
  const js = readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8');
  const html = marcadoPagina('centro-operaciones.html');
  assert.match(js, /renderSaludPorQue\(data\.salud\)/);
  assert.match(js, /\$\('coDecisionFactores'\)\.innerHTML = fac\.map/);
  assert.match(html, /id="coSaludFactores"/);
  assert.match(html, /Por qué subió el riesgo/);
});
