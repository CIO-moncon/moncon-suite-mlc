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

test('#10 inventario Dynamox: la última descarga no retrocede y los gateways se fusionan', () => {
  const actual = {
    ABC123: { fechaUltimaDescarga: '2026-12-20', fechaHoraDescarga: '2026-12-20T08:00:00', nivelBateria: 80 },
    _gateways: { GW1: { gatewayId: 'GW1', gatewayName: 'Gateway 1', connectivity: 'online', lastCollection: '2026-12-20T08:00:00', spotCount: 12 } }
  };
  const filas = [{ key: 'ABC123', payload: { fechaUltimaDescarga: '2026-12-01', fechaHoraDescarga: '2026-12-01T09:00:00', nivelBateria: 75 } }];
  const gateways = [{ gatewayId: 'GW1', gatewayName: '', connectivity: 'offline', lastCollection: '2026-12-01T09:00:00', spotCount: 0 }];
  const { parche } = parcheInventarioDynamox(filas, actual, { ahora: 1, gateways });
  assert.deepEqual(parche, { 'ABC123/nivelBateria': 75, 'ABC123/updatedAt': 1, '_gateways/GW1/connectivity': 'offline' });
  // Una fecha más nueva sí se escribe.
  const r2 = parcheInventarioDynamox([{ key: 'ABC123', payload: { fechaUltimaDescarga: '2026-12-24' } }], actual, { ahora: 2 });
  assert.equal(r2.parche['ABC123/fechaUltimaDescarga'], '2026-12-24');
  // Un gateway nuevo entra completo.
  const r3 = parcheInventarioDynamox([], actual, { gateways: [{ gatewayId: 'GW2', gatewayName: 'Gateway 2' }] });
  assert.equal(r3.parche['_gateways/GW2'].gatewayName, 'Gateway 2');
});

test('#10 Dynamox lee el inventario fresco antes de armar las filas del pack', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('js/dynamox.js', 'utf8');
  assert.match(src, /await refrescarInventarioParaImportar\(\);\s*\n\s*\n\s*\/\/ Si es 1 solo archivo/);
});

test('#13 números con separador de miles es-CL', async () => {
  const { numeroDesdeTexto } = await import('../js/import-incremental-core.js');
  const { leerCsvTendencia } = await import('../js/dynamox-tendencias-core.js');
  assert.deepEqual(camposCambiados({ v: 1234.5 }, { v: '1.234,5' }), {});
  assert.deepEqual(camposCambiados({ v: 1234567 }, { v: '1.234.567' }), {});
  assert.equal(numeroDesdeTexto('1,234.5'), 1234.5);
  assert.equal(numeroDesdeTexto('1.234'), 1.234);
  assert.equal(numeroDesdeTexto('12,5'), 12.5);
  assert.equal(numeroDesdeTexto('abc'), null);
  const csv = 'DateTime;Horizontal (X);Axial (Y);Vertical (Z)\n2025-01-01 10:00;1.234,5;0,8;2\n';
  assert.deepEqual(leerCsvTendencia(csv).filas[0], { dia: '2025-01-01', iso: '2025-01-01T10:00:00', x: 1234.5, y: 0.8, z: 2 });
});
