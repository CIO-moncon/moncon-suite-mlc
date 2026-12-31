// ============================================================================
// vibracion-global-core.test.mjs — línea base por punto, detenido, atípicos,
// persistencia k de n, ISO 20816, intervenciones (registro y detectadas),
// escalón, CUSUM, velocidad y resumen del equipo.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluarPuntoVibracion, evaluarVibracionGlobal, umbralDetenido, CRITERIOS_VIBRACION } from '../js/vibracion-global-core.js';
import { serieVibracion, T0, DIA } from './fixtures/motores-sinteticos.mjs';

const LIM = { ab: 2.3, bc: 4.5, cd: 7.1 };
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const puntos = (vals, cada = 14, ini = T0) => vals.map((v, i) => ({ fecha: iso(ini + i * cada * DIA), val: v }));
const ahoraDe = (pts) => Date.parse(`${pts[pts.length - 1].fecha}T00:00:00Z`) + DIA;

test('umbral de detenido: 0,1 mm/s mínimo o 25 % de la mediana', () => {
  assert.equal(umbralDetenido([0.2, 0.25, 0.3]), 0.1);
  assert.ok(Math.abs(umbralDetenido([2, 2, 2, 0.05]) - 0.5) < 1e-9);
});

test('lecturas con el equipo detenido no bajan la línea base ni cuentan como reparación', () => {
  const pts = puntos([2, 2.1, 0.04, 2, 2.2, 0.03, 2.1, 2.05, 2.1]);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) });
  assert.equal(ev.detenidas, 2);
  assert.equal(ev.cambios.length, 0);
  assert.equal(ev.nivel, 'NORMAL');
  assert.ok(ev.base.media >= 2);
});

test('un pico aislado no confirma alarma (persistencia 2 de 3)', () => {
  const pts = puntos([2, 2.1, 1.9, 2, 2.1, 2, 5.2]);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) });
  assert.equal(ev.confirmada, false);
  assert.notEqual(ev.nivel, 'ALERTA');
  assert.notEqual(ev.nivel, 'CRITICO');
});

test('dos de tres lecturas sobre su línea base confirman la alerta aunque ISO diga zona B', () => {
  const pts = puntos([1.2, 1.3, 1.25, 1.2, 1.3, 1.25, 2.2, 2.4, 2.5]);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) });
  assert.equal(ev.nivel, 'ALERTA');
  assert.equal(ev.confirmada, true);
  assert.equal(ev.zonaIso, 'Zona B');
  assert.ok(ev.base.alerta < LIM.bc);
});

test('zona D persistente = crítico; una sola lectura ≥ 1,5 × C/D también', () => {
  const pts = puntos([2, 2.5, 3.5, 5, 6.5, 7.5, 8]);
  assert.equal(evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) }).nivel, 'CRITICO');
  const pts2 = puntos([2, 2.1, 2, 2.2, 2.1, 11]);
  assert.equal(evaluarPuntoVibracion({ id: 'b', points: pts2 }, { limites: LIM, ahora: ahoraDe(pts2) }).nivel, 'CRITICO');
});

test('tras una intervención detectada la línea base y la alarma se reinician', () => {
  const pts = puntos([2, 2.8, 3.8, 5, 6, 6.5, 2.1, 2, 2.2, 2.1]);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) });
  assert.ok(ev.cambios.some((c) => c.tipo === 'intervencion' && c.origen === 'detectado'));
  assert.equal(ev.segmentoDesde, pts[6].fecha);
  assert.equal(ev.nivel, 'NORMAL');
  assert.ok(ev.base.media < 2.5);
});

test('la lectura que baja justo después de alarmas queda «por confirmar», no en alerta', () => {
  const pts = puntos([1.5, 1.5, 1.6, 1.5, 3.5, 3.8, 4, 1.4]);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) });
  assert.equal(ev.nivel, 'PRECAUCION');
  assert.ok(ev.razones.some((r) => /posible intervención/.test(r)));
});

test('corte registrado (OM / intervención) reinicia aunque no haya bajada', () => {
  const pts = puntos([2, 2.2, 2.4, 2.6, 2.8, 3, 3.2]);
  const corte = Date.parse(`${pts[4].fecha}T00:00:00Z`);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts), cortesMs: [corte] });
  assert.equal(ev.segmentoDesde, pts[4].fecha);
  assert.ok(ev.cambios.some((c) => c.origen === 'registro'));
});

test('salto de nivel (escalón hacia arriba) se informa', () => {
  const pts = puntos([1.5, 1.55, 1.5, 1.6, 1.5, 3.2, 3.3, 3.25, 3.3]);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) });
  assert.ok(ev.cambios.some((c) => c.tipo === 'escalon'));
  assert.ok(ev.razones.some((r) => /Salto de nivel/.test(r)));
});

test('CUSUM avisa un desplazamiento pequeño y sostenido', () => {
  const vals = [2, 2.05, 1.95, 2, 2.02, 1.98, ...Array.from({ length: 10 }, (_, i) => 2.35 + (i % 2 ? 0.03 : -0.03))];
  const pts = puntos(vals);
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: ahoraDe(pts) });
  assert.ok(ev.cusumDesde, 'debe haber fecha de CUSUM');
  assert.notEqual(ev.nivel, 'NORMAL');
});

test('degradación sintética: alerta antes de zona D y RUL con rango', () => {
  const pts = serieVibracion({ semilla: 2, fallaDia: 500, dias: 470 }).map((p) => ({ fecha: iso(p.ms), val: p.val }));
  const ev = evaluarPuntoVibracion({ id: 'a', points: pts }, { limites: LIM, ahora: T0 + 470 * DIA });
  assert.ok(['ALERTA', 'CRITICO'].includes(ev.nivel));
  assert.equal(ev.rul.estado, 'ok');
  assert.ok(ev.rul.p10 <= 30 + 10, `P10 ${ev.rul.p10}`);
  assert.ok(ev.velocidad30d > 0);
});

test('equipo: ignora el máximo global y series no mm/s; peor punto y RUL que manda', () => {
  const sano = { id: 'VIB::[VIB] Motor M1H (mm/s)', label: '[VIB] Motor M1H (mm/s)', unit: 'mm/s', source: 'vib', points: puntos([2, 2.1, 2, 2.05, 2.1, 2]) };
  const malo = { id: 'VIB::[VIB] Reductor R1V (mm/s)', label: '[VIB] Reductor R1V (mm/s)', unit: 'mm/s', source: 'vib', points: puntos([2, 2.5, 3.5, 5, 6.5, 7.5, 8]) };
  const global = { id: 'VIB::__GLOBAL_MAX__', unit: 'mm/s', source: 'vib', points: puntos([9, 9, 9]) };
  const temp = { id: 'VIB::[TEMP] x', unit: '°C', source: 'vib', points: puntos([40, 41, 42]) };
  const r = evaluarVibracionGlobal([sano, malo, global, temp], { limites: LIM, ahora: ahoraDe(malo.points) });
  assert.equal(r.puntos.length, 2);
  assert.equal(r.nivel, 'CRITICO');
  assert.equal(r.peor.etiqueta, 'Reductor R1V (mm/s)');
  assert.equal(r.rul.estado, 'superado');
  assert.ok(r.razones[0].startsWith('Reductor'));
  assert.equal(evaluarVibracionGlobal([], { limites: LIM }).nivel, 'SIN_DATO');
});

test('equipo con todos los puntos planos: RUL estable con motivo', () => {
  const s = (id) => ({ id, label: id, unit: 'mm/s', source: 'vib', points: puntos([2, 2.1, 2, 2.05, 2.1, 2, 2.05, 2]) });
  const r = evaluarVibracionGlobal([s('a'), s('b')], { limites: LIM, ahora: ahoraDe(s('a').points) });
  assert.equal(r.rul.estado, 'estable');
});

test('criterios documentados', () => {
  assert.equal(CRITERIOS_VIBRACION.persistenciaK, 2);
  assert.equal(CRITERIOS_VIBRACION.persistenciaN, 3);
});
