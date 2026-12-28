// Fase 4 del roadmap: lectura del comportamiento anómalo Dynamox que publica el
// nightly (scripts/anomalia_dynamox.py) en resultados_predictivos_v1/{mh}.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { anomaliaDePrediccion, textoAnomalia, textoAnomaliaCorto, fechaClAnomalia, MAX_ANTIGUEDAD_ANOMALIA_DIAS } from '../js/anomalia-dynamox.js';
import { ensamblarDatosEquipo360, evaluarEquipo360 } from '../js/centro-360-core.js';
import { crearHerramientasLectura } from '../js/pancha-herramientas-chat.js';
import { baseDemo, lectorMemoria } from './pancha-herramientas-chat.test.mjs';
import { marcadoPagina } from './marcado-paginas.mjs';

const DIA = 86400000;
const AHORA = Date.UTC(2026, 11, 26, 15);

// Forma exacta que deja el nightly (salida real de anomalias_por_equipo con datos sintéticos).
const pred = (extra = {}) => ({
  mh: 'MH2709', actualizadoEn: '2026-12-26T06:10:00Z', rulUnidad: 'dias', rulDias: null,
  anomaliaScore: 16.46, anomaliaDesde: '2026-12-24', anomaliaVariables: ['rms'],
  anomaliaDetalle: { metodo: 'zscore_robusto_mad+isolation_forest', umbralZ: 3.5, persistenciaDias: 2, cruzaIsoBC: false, limiteBC: 4.5, rmsUltimo: 3.6,
    sensores: [{ idSensor: 'DX1', punto: '01 LA', score: 16.46, anomalo: true, desde: '2026-12-24', variables: ['rms'], diasBase: 33, ultimoDia: '2026-12-26' }] },
  ...extra
});

test('anomaliaDePrediccion lee los campos nuevos y arma la frase en dd-mm-aaaa', () => {
  const a = anomaliaDePrediccion(pred(), { ahora: AHORA });
  assert.deepEqual(a, { score: 16.5, desde: '2026-12-24', variables: ['rms'], cruzaIso: false, metodo: 'zscore_robusto_mad+isolation_forest', antiguedadDias: 0 });
  assert.equal(textoAnomalia(a), 'Comportamiento anómalo desde 24-12-2026 en vibración (rms), sin cruzar ISO todavía');
  assert.equal(textoAnomaliaCorto(a), 'Anómalo desde 24-12-2026 (z 16,5)');
  const dos = anomaliaDePrediccion(pred({ anomaliaVariables: { 0: 'rms', 1: 'temperatura' }, anomaliaDetalle: { cruzaIsoBC: true } }), { ahora: AHORA });
  assert.equal(textoAnomalia(dos), 'Comportamiento anómalo desde 24-12-2026 en vibración (rms) y temperatura, ya sobre la frontera B/C ISO');
  assert.equal(fechaClAnomalia('2026-01-05'), '05-01-2026');
});

test('sin anomalía, sin campos (nightly viejo) o corrida vencida → null', () => {
  assert.equal(anomaliaDePrediccion(pred({ anomaliaDesde: null }), { ahora: AHORA }), null);
  assert.equal(anomaliaDePrediccion({ rulUnidad: 'dias', actualizadoEn: '2026-12-26T06:00:00Z' }, { ahora: AHORA }), null);
  assert.equal(anomaliaDePrediccion(pred(), { ahora: AHORA + (MAX_ANTIGUEDAD_ANOMALIA_DIAS + 1) * DIA }), null);
  assert.equal(anomaliaDePrediccion(null), null);
  assert.equal(textoAnomalia(null), '');
  for (const t of [textoAnomalia(anomaliaDePrediccion(pred(), { ahora: AHORA })), textoAnomaliaCorto(anomaliaDePrediccion(pred(), { ahora: AHORA }))]) {
    assert.doesNotMatch(t, /undefined|null|NaN|\d{4}-\d{2}-\d{2}/);
  }
});

test('Centro 360°: evaluarEquipo360 trae la anomalía y la pantalla tiene su aviso', () => {
  const db = baseDemo();
  const d = ensamblarDatosEquipo360('MH2709', { activos: { MH2709: db.activos_criticos.MH2709 }, vibRaw: db.moncon_mediciones_tag_v1.MH2709, predRaw: pred() }, { ahora: AHORA });
  assert.equal(evaluarEquipo360(d, { ahora: AHORA }).anomalia.desde, '2026-12-24');
  const sin = ensamblarDatosEquipo360('MH2709', { activos: { MH2709: db.activos_criticos.MH2709 }, vibRaw: db.moncon_mediciones_tag_v1.MH2709 }, { ahora: AHORA });
  assert.equal(evaluarEquipo360(sin, { ahora: AHORA }).anomalia, null);
  const html = marcadoPagina('centro-operaciones.html');
  assert.match(html, /id="coAnomaliaBox" class="hidden[^"]*" role="status"/);
  const js = fs.readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8');
  assert.match(js, /anomaliaDePrediccion\(currentData && currentData\.prediccion\)/);
});

test('PanchItA: resumenEquipo y pendientesHoy dicen «comportamiento anómalo desde … sin cruzar ISO todavía»', async () => {
  const db = baseDemo();
  db.resultados_predictivos_v1.MH2709 = pred();
  const h = crearHerramientasLectura(lectorMemoria(db), { ahora: () => AHORA });
  const r = await h.ejecutar('resumenEquipo', { mh: 'MH2709' });
  assert.equal(r.comportamientoAnomalo.texto, 'Comportamiento anómalo desde 24-12-2026 en vibración (rms), sin cruzar ISO todavía');
  assert.equal(r.comportamientoAnomalo.desde, '24-12-2026');
  const p = await h.ejecutar('pendientesHoy', {});
  assert.equal(p.comportamientoAnomalo.length, 1);
  assert.equal(p.comportamientoAnomalo[0].mh, 'MH2709');
  const ronda = p.rondaSugerida.find((e) => e.mh === 'MH2709');
  assert.ok(ronda.motivos.some((m) => /comportamiento anómalo desde 24-12-2026/i.test(m)));
  // Equipo sin campos nuevos: null, no rompe.
  const r2 = await h.ejecutar('resumenEquipo', { mh: 'MH2710' });
  assert.equal(r2.comportamientoAnomalo, null);
});
