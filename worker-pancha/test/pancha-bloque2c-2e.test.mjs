// ============================================================================
// pancha-bloque2c-2e.test.mjs — Pruebas Bloques 2C, 2D y 2E
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarConocimientoCpm } from '../src/agentes/conocimiento-cpm.js';
import { ordenarCascadaPorAciertos } from '../src/agentes/normas-calculo.js';
import { ejecutarHerramientaMcp } from '../src/agentes/herramientas-mcp.js';

test('Bloque 2D: buscarConocimientoCpm indexa criterios CPM y cita sección', async () => {
  const hits = buscarConocimientoCpm('ISO 20816 grupo 2 zona D', 2);
  assert.ok(hits.length >= 1);
  assert.ok(hits[0].seccion.includes('ISO 20816'));

  const res = await ejecutarHerramientaMcp('buscarConocimiento', { consulta: 'NETA delta T termografia' }, {
    store: { read: async () => null, write: async () => true }
  });
  assert.equal(res.ok, true);
  assert.ok(res.citas.length >= 1);
});

test('Bloque 2E: ordenarCascadaPorAciertos ordena por % aciertos y excluye modelos < 80%', () => {
  const routes = [
    { id: 'r1', modelo: 'mod-a', prioridad: 10 },
    { id: 'r2', modelo: 'mod-b', prioridad: 20 },
    { id: 'r3', modelo: 'mod-c', prioridad: 30 }
  ];
  const metricas = {
    'mod-a': { aciertos: 7, total: 10, aciertosPct: 70 }, // < 80% -> sale
    'mod-b': { aciertos: 9, total: 10, aciertosPct: 90 },
    'mod-c': { aciertos: 19, total: 20, aciertosPct: 95 }
  };
  const ordered = ordenarCascadaPorAciertos(routes, metricas, 80);
  assert.equal(ordered.length, 2);
  assert.equal(ordered[0].id, 'r3');
  assert.equal(ordered[1].id, 'r2');
});
