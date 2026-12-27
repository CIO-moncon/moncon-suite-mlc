// Auditoría 2026-12-26 #2: el Centro 360° mostraba cuatro RUL distintos para el
// mismo equipo (tarjeta/KPI hasta "colapso" 11 mm/s con pendiente mínima 0,01,
// dictamen hasta C/D con 0,005, tabla con pendiente entre 2 puntos). Ahora todos
// usan calcularRul con la frontera C/D ISO del equipo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calcularRul, dictaminarEquipo, PENDIENTE_MIN_RUL } from '../js/decision-rul.js';
import { limitesVibracionEquipo } from '../js/umbrales-norma.js';

const DIA = 86400000;
const ahora = Date.UTC(2026, 11, 26, 12);
const src = (fs.readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../js/centro-360-core.js', import.meta.url), 'utf8'));

test('serie 6,5 → 6,9 a 0,008 mm/s/día: tarjeta/KPI y dictamen dan los mismos días', () => {
  const pts = [0, 1, 2, 3, 4, 5].map((i) => ({ ms: ahora - (50 - i * 10) * DIA, val: 6.5 + 0.08 * i }));
  const lim = limitesVibracionEquipo({ descripcion: 'Chancador primario' });
  const r = calcularRul({ pts, umbral: lim.cd, ahora });
  assert.ok(Number.isFinite(r.dias), 'antes la tarjeta decía "Estable" (pendiente mínima 0,01)');
  const d = dictaminarEquipo({ vibPts: pts, limites: lim, ahora });
  assert.equal(d.diasZonaD, r.dias);
  assert.equal(PENDIENTE_MIN_RUL, 0.005);
});

test('el Centro usa calcularRul para tarjeta, KPI, tabla y dictamen, contra C/D ISO', () => {
  // Tarjeta / KPI: máximo global contra la frontera C/D, no contra el "colapso".
  assert.match(src, /const vibRul = calcSeriesRul\(gVibSerie, lim\.cd\)/);
  assert.doesNotMatch(src, /calcSeriesRul\(vibSeries\[0\], colapsoVal\)/);
  // calcSeriesRul y la tabla delegan en calcularRul (sin pendiente propia 0,01 ni exponencial).
  assert.ok((src.match(/calcularRul\(\{/g) || []).length >= 2);
  assert.doesNotMatch(src, /slope <= 0\.01|slope > 0\.01/);
  assert.doesNotMatch(src, /expDias/);
  // KPI y ventana crítica: solo vibración y aceite, igual que el dictamen (con rango, el P50: rulQueManda).
  assert.match(src, /rulQueManda\(\{ vibDias: vibRul \? rulEffDays\(vibRul\) : null, oilDias: oilRul \? rulEffDays\(oilRul\) : null/);
  // El dictamen recibe el mismo instante que las tarjetas.
  assert.match(src, /ahora: ahoraRul/);
});
