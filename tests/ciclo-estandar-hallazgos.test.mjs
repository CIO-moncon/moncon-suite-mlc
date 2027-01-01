// Al cerrar el último hallazgo con seguimiento, el equipo vuelve al ciclo
// estándar del área (28 d), no a 30: con 30 seguía figurando «en seguimiento»
// en Control de Ciclos (isSeguimiento = cycleDays !== defaultCycle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cicloEstandarDias, CICLO_ESTANDAR_DIAS } from '../js/hallazgos-seguimiento.js';
import { CONFIG_PLANTA, obtenerReglasArea } from '../js/config-planta.js';

test('cicloEstandarDias: área, luego planta, luego 28', () => {
  assert.equal(CICLO_ESTANDAR_DIAS, 28);
  assert.equal(cicloEstandarDias({ cicloObjetivoDias: 21 }, { cicloEstandarDias: 28 }), 21);
  assert.equal(cicloEstandarDias({}, { cicloEstandarDias: 35 }), 35);
  assert.equal(cicloEstandarDias(null, null), 28);
  assert.equal(cicloEstandarDias({ cicloObjetivoDias: 'x' }, {}), 28);
  assert.equal(cicloEstandarDias(obtenerReglasArea('AREA 52'), CONFIG_PLANTA.operativo), 28);
  assert.equal(cicloEstandarDias(obtenerReglasArea(''), CONFIG_PLANTA.operativo), 28);
});

test('syncEquipoToCiclos ya no escribe cycleDays: 30', () => {
  const src = readFileSync(new URL('../js/hallazgos.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('async function syncEquipoToCiclos('), src.indexOf('function openResolveModal('));
  assert.doesNotMatch(fn, /cycleDays:\s*30\b/);
  assert.match(fn, /cycleDays: cicloEstandarDias\(obtenerReglasArea\(areaEq\), CONFIG_PLANTA\.operativo\)/);
});
