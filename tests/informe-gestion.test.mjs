import test from 'node:test';
import assert from 'node:assert/strict';
import { periodoGestion, periodoCerrado, periodoActual, resumirGestion, textoCorreo } from '../js/informe-gestion-core.js';

test('período 26 al 25', () => {
  assert.deepEqual(periodoGestion(2026, 7).desde, '2026-06-26');
  assert.equal(periodoGestion(2026, 7).hasta, '2026-07-25');
  assert.equal(periodoGestion(2027, 1).desde, '2026-12-26');
  assert.equal(periodoCerrado('2026-12-22').hasta, '2026-11-25');
  assert.equal(periodoCerrado('2026-12-27').hasta, '2026-12-25');
  assert.equal(periodoActual('2026-12-27').hasta, '2027-01-25');
});

test('resumen igual al informe de julio (63 prog, 60 real, 16 emerg)', () => {
  const p = periodoGestion(2026, 7);
  const regs = {};
  for (let i = 0; i < 60; i++) regs['p' + i] = { fp: '2026-07-01', e: 'MH' + i, ac: 'Vib', tp: 'Programada', r: 1, a: 'AR52' };
  for (let i = 0; i < 3; i++) regs['n' + i] = { fp: '2026-07-02', e: 'MH9' + i, ac: 'END', tp: 'Programada', r: 0, a: 'AR84', m: 'Se reprogramará' };
  for (let i = 0; i < 16; i++) regs['x' + i] = { fp: '2026-06-28', e: 'MH8' + i, ac: 'Emerg', tp: 'Emergente', r: 1, a: 'AR82' };
  regs.fuera = { fp: '2026-07-26', e: 'MH1', ac: 'Vib', tp: 'Programada', r: 0 };
  regs.dup = { ...regs.p0 };
  const s = resumirGestion(regs, p);
  assert.equal(s.programadas, 63);
  assert.equal(s.realizadas, 60);
  assert.equal(s.pendientes, 3);
  assert.equal(Math.round(s.cumplimiento * 100), 95);
  assert.equal(s.emergentes, 16);
  assert.equal(s.totalRealizado, 76);
  assert.equal(s.noRealizadas[0].motivo, 'Se reprogramará');
  assert.match(textoCorreo(s, p), /95%/);
});
