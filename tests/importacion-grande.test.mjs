// Archivos grandes (auditoría 26-12-2026, #14): menos lecturas por llave y worker con tiempo límite.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planLecturaLlaves } from '../js/import-incremental-core.js';

test('#14 planLecturaLlaves agrupa por prefijo (MH/sensor) y deja sueltas las llaves aisladas', () => {
  const ciclos = Array.from({ length: 30 }, (_, i) => `MH2705_2026-${String((i % 12) + 1).padStart(2, '0')}-01_${4000 + i}_VIB`);
  const sap = ['31710101_0000', '31710102_0000'];
  const plan = planLecturaLlaves([...ciclos, ...sap, ciclos[0]]);
  assert.equal(plan.grupos.length, 1);
  assert.equal(plan.grupos[0].llaves.length, 30);
  assert.equal(plan.grupos[0].desde, [...ciclos].sort()[0]);
  assert.equal(plan.grupos[0].limite, 30 * 3 + 50);
  assert.deepEqual(plan.sueltas, sap);
});

test('#14 llavesExistentesEnNodo usa el plan por rango y el worker de Excel tiene tiempo límite', () => {
  const src = fs.readFileSync('js/import-incremental.js', 'utf8');
  assert.match(src, /planLecturaLlaves\(llaves\)/);
  assert.match(src, /orderByKey\(\), startAt\(g\.desde\), endAt\(g\.hasta\), limitToFirst\(g\.limite\)/);
  assert.match(src, /setTimeout\([\s\S]{0,400}LIMITE_WORKER_MS\)/);
});
