// resultado-excel (2026-12-26): un día marcado equipoDetenido no aporta vibración a 360°/RUL
// aunque conserve un `rms` antiguo (el import no borra campos).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registrosVibracionDynamox } from '../js/dynamox-core.js';

test('equipoDetenido: se ignora el rms; la temperatura sigue', () => {
  const regs = registrosVibracionDynamox([
    { idSensor: 'S1', fecha: '2026-12-01', rms: 4.2 },
    { idSensor: 'S1', fecha: '2026-12-02', rms: 4.4, equipoDetenido: true },
    { idSensor: 'S1', fecha: '2026-12-03', rms: 0.1, temperatura: 30, equipoDetenido: true }
  ]);
  const vibs = regs.flatMap((r) => r.points.map((p) => p.vib)).filter((v) => v !== null);
  assert.deepEqual(vibs, [4.2]);
  assert.equal(regs.length, 2);
  assert.equal(regs[1].points[0].temp, 30);
});
