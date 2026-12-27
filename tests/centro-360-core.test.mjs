// centro-360-core.js: los cálculos del Centro 360° salen de un módulo puro que
// usan la página y PanchItA, así el chat da las mismas cifras que la pantalla.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCrossSeries, evaluarEquipo360, ensamblarDatosEquipo360, maximosUltimaMedicion,
  evaluarAceite360, limiteDefectoSerie, rulDeSerie, puntosOrdenados
} from '../js/centro-360-core.js';
import { calcularRul, dictaminarEquipo } from '../js/decision-rul.js';
import { calcularIndiceSaludEquipo } from '../js/indice-salud.js';
import { limitesVibracionEquipo } from '../js/umbrales-norma.js';

const DIA = 86400000;
const ahora = Date.UTC(2026, 11, 26, 15);
const iso = (d) => new Date(ahora - d * DIA).toISOString().slice(0, 10);

export function fixtureEquipo() {
  const vibRaw = {};
  [60, 45, 30, 15, 2].forEach((d, i) => {
    vibRaw[`r${i}`] = { fecha: iso(d), points: [
      { componente: 'Motor', punto: 'LA', vib: 3 + i * 0.6, temp: 40 + i },
      { componente: 'Motor', punto: 'LOA', vib: 2 + i * 0.3 }
    ] };
  });
  return {
    activos: { MH2709: { area: 'CHANCADO', descripcion: 'Correa transportadora CV-01' } },
    cicloCfg: { cycleDays: 28, ultimoCiclo: { fecha: iso(2) } },
    vibRaw,
    oilRaw: { REDUCTOR: { id: 'RED', variables: [{ key: 'fe', name: 'Fierro (Fe)', limit: 100 }], samples: [
      { fecha: iso(40), values: { fe: 40 } }, { fecha: iso(10), values: { fe: 85 } }
    ] } },
    hallazgosTodos: [
      { id: 'h1', equipo: 'MH2709', estado: 'ACTIVO', severidad: 'ALERTA', descripcion: 'Holgura' },
      { id: 'h2', equipo: 'MH-2709', estado: 'CERRADO', severidad: 'CRITICO' },
      { id: 'h3', equipo: 'MH2710', estado: 'ACTIVO', severidad: 'CRITICO' }
    ],
    sapTodas: [{ tagEquipo: 'MH2709', estadoSAP: 'PENDIENTE' }, { tagEquipo: 'MH2709', estadoSAP: 'NOTI', tieneAdjunto: false }],
    detencionesRaw: {}
  };
}

test('ensamblarDatosEquipo360 filtra hallazgos y SAP por MH normalizado, como loadEquipo360', () => {
  const d = ensamblarDatosEquipo360('MH2709', fixtureEquipo(), { ahora });
  assert.equal(d.hallazgos.length, 2);
  assert.equal(d.sapOrders.length, 2);
  assert.equal(d.vibRecords.length, 5);
  assert.equal(d.diasSinMedir, 2);
  assert.equal(d.asset.area, 'CHANCADO');
});

test('evaluarEquipo360: RUL, salud y dictamen iguales a las funciones compartidas', () => {
  const d = ensamblarDatosEquipo360('MH2709', fixtureEquipo(), { ahora });
  const ev = evaluarEquipo360(d, { ahora });
  const lim = limitesVibracionEquipo(d.asset, { grupo: 'auto', soporte: 'auto' });
  assert.deepEqual(ev.limites, lim);
  // Máximo global por fecha contra la frontera C/D ISO del equipo (igual que la tarjeta).
  const g = buildCrossSeries(d.vibRecords, d.oilComponents).find((s) => s.id === 'VIB::__GLOBAL_MAX__');
  const pts = puntosOrdenados(g.points).map((p) => ({ ms: p.ms, val: p.val }));
  const r = calcularRul({ pts, umbral: lim.cd, ahora });
  assert.equal(ev.rul.vibracion.lastVal, r.ultimo.val);
  assert.equal(ev.rul.vibracion.dias, r.superado || r.yaCruzo ? 0 : (Number.isFinite(r.dias) ? r.dias : null));
  // Última medición: 5,4 mm/s y 44 °C.
  const m = maximosUltimaMedicion(d.vibRecords);
  assert.equal(m.maxVib, 5.4);
  assert.equal(ev.vibracion.maxVib, 5.4);
  // Aceite: Fe 85 de 100 → ALERTA (≥ 70 %).
  assert.equal(ev.aceite.nivel, 'ALERTA');
  const salud = calcularIndiceSaludEquipo({
    nivelVibracion: ev.vibracion.nivel, nivelAceite: 'ALERTA',
    hallazgosAbiertos: ev.hallazgos.activos, diasSinMedir: 2, detencionesRecientes: []
  });
  assert.deepEqual(ev.salud, salud);
  const dic = dictaminarEquipo({
    vibPts: pts, limites: lim,
    aceite: { label: 'Fierro (Fe)', lastVal: 85, limite: 100, dias: ev.rul.aceite.dias === null ? Infinity : (ev.rul.aceite.superado ? 0 : ev.rul.aceite.dias), superado: false, degradando: !ev.rul.aceite.estable },
    hallazgosActivos: [{ nivel: 'ALERTA' }], detenciones: [], cf: null, ahora
  });
  assert.equal(ev.decision.codigo, dic.codigo);
});

test('el Centro 360° usa centro-360-core (sin copias locales de las series ni del aceite)', () => {
  const src = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.match(src, /from '\.\/centro-360-core\.js\?v=/);
  assert.doesNotMatch(src, /function buildCrossSeries\(/);
  assert.doesNotMatch(src, /function parseNum\(/);
  assert.match(src, /maximosUltimaMedicion\(vibRecords\)/);
  assert.match(src, /evaluarAceite360\(oilComponents, getDefaultLimitForSeries\)/);
  assert.match(src, /ensamblarDatosEquipo360\(mh,/);
  assert.match(src, /rulDeSerie\(seriesObj, threshold, \{ ahora: ahoraRul, filtrar: filterPointsByRulRange \}\)/);
});

test('limiteDefectoSerie y evaluarAceite360 mantienen los límites de catálogo', () => {
  assert.equal(limiteDefectoSerie({ source: 'vib', unit: 'mm/s' }, 4.5), 4.5);
  assert.equal(limiteDefectoSerie({ source: 'oil', label: 'Silicio (Si)' }, 4.5), 35);
  const r = evaluarAceite360({ A: { id: 'A', variables: [{ key: 'w', name: 'Agua ppm' }], samples: [{ fecha: '2026-12-01', values: { w: 600 } }] } });
  assert.equal(r.oilCrit, true);
  assert.equal(rulDeSerie(null, 1), null);
});
