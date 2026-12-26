// Un vacío del Excel nunca borra un dato existente (auditoría 26-12-2026, #9 y #10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { camposCambiados, valorConDato } from '../js/import-incremental-core.js';
import { parcheInventarioDynamox } from '../js/dynamox-core.js';

test('#9 camposCambiados: espacios, NBSP y NaN no sobrescriben', () => {
  const guardado = { nota: 'revisado', estado: 'CTEC', valor: 3 };
  assert.deepEqual(camposCambiados(guardado, { nota: '   ', estado: '\u00a0', valor: NaN }), {});
  assert.deepEqual(camposCambiados(guardado, { valor: Infinity, estado: ' NOTI ' }), { estado: ' NOTI ' });
  assert.equal(valorConDato(0), true);
  assert.equal(valorConDato(false), true);
  assert.equal(valorConDato('\u200b'), false);
});

test('#9/#10 inventario Dynamox: null, \'\', espacios y NaN no se escriben (null borra en RTDB)', () => {
  const actual = { ABC123: { nivelBateria: 80, subArea: 'Correa 1', gateway: 'GW1' } };
  const filas = [{ key: 'ABC123', payload: { nivelBateria: null, subArea: '', gateway: ' ', temp: NaN } }];
  const { parche, sinCambios } = parcheInventarioDynamox(filas, actual, { ahora: 1 });
  assert.deepEqual(parche, {});
  assert.equal(sinCambios, 1);
});
