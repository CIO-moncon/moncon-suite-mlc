import test from 'node:test';
import assert from 'node:assert/strict';
import { indiceEquivalente, elementosParaEtiqueta, opcionesCursorUplot, CLAVE_TENDENCIAS, pluginCursorSincronizado } from '../js/cursor-sync.js';

test('opcionesCursorUplot usa cursor.sync con clave común', () => {
  assert.deepEqual(opcionesCursorUplot(), { sync: { key: CLAVE_TENDENCIAS, setSeries: true } });
  assert.equal(opcionesCursorUplot('x').sync.key, 'x');
});

test('indiceEquivalente busca la misma fecha en otro eje', () => {
  assert.equal(indiceEquivalente(['2026-12-01', '2026-12-08'], '2026-12-08'), 1);
  assert.equal(indiceEquivalente(['2026-12-01'], '2026-11-30'), -1);
  assert.equal(indiceEquivalente(null, 'a'), -1);
});

test('elementosParaEtiqueta omite huecos y series ocultas', () => {
  const datos = { labels: ['a', 'b'], datasets: [{ data: [1, null] }, { data: [2, 3] }, { data: [4, 5] }] };
  assert.deepEqual(elementosParaEtiqueta(datos, 'b', (i) => i !== 2), [{ datasetIndex: 1, index: 1 }]);
  assert.deepEqual(elementosParaEtiqueta(datos, 'z'), []);
});

test('plugin Chart.js propaga la fecha a los otros gráficos del grupo', () => {
  const plugin = pluginCursorSincronizado('t');
  const mk = (labels) => ({
    canvas: { isConnected: true }, data: { labels, datasets: [{ data: labels.map(() => 1) }] },
    act: [], setActiveElements(e) { this.act = e; }, getActiveElements() { return this.act; },
    isDatasetVisible: () => true, getDatasetMeta: () => ({ data: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }),
    tooltip: { setActiveElements(e) { this.e = e; } }, update() {}
  });
  const a = mk(['d1', 'd2']);
  const b = mk(['d0', 'd2']);
  plugin.afterInit(a); plugin.afterInit(b);
  a.act = [{ datasetIndex: 0, index: 1 }];
  plugin.afterEvent(a, { event: { type: 'mousemove' } });
  assert.deepEqual(b.act, [{ datasetIndex: 0, index: 1 }]);
  plugin.afterEvent(a, { event: { type: 'mouseout' } });
  assert.deepEqual(b.act, []);
});
