import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esDeOtraPlanta, construirFilasDynamoxDesdeExcel } from '../js/dynamox-core.js';

test('esDeOtraPlanta reconoce Planta de Pellets en cualquier texto', () => {
  assert.equal(esDeOtraPlanta('Valle del Huasco > Planta de Pellets > Correa 5'), true);
  assert.equal(esDeOtraPlanta('[PP] Gateway Peletizadora 2'), true);
  assert.equal(esDeOtraPlanta('PLANTA PÉLLETS'), true);
  assert.equal(esDeOtraPlanta('[MLC] GW Área 52', 'MH2702 Correa'), false);
  assert.equal(esDeOtraPlanta('[PP] Molino 1'), true);
  assert.equal(esDeOtraPlanta('[PP] - Bombas Vacío'), true);
  assert.equal(esDeOtraPlanta('[MLC] MH2401'), false);
  assert.equal(esDeOtraPlanta('', null, undefined), false);
  assert.equal(esDeOtraPlanta(['x', 'pellets norte']), true);
});

test('Excel Dynamox: filas de Pellets o sin TAG MH se omiten y se cuentan', () => {
  const headers = ['Serie', 'Activo', 'Ubicación', 'Gateway'];
  const mapping = { idSensor: 'Serie', tagEquipo: 'Activo', area: 'Ubicación', gatewayAsociado: 'Gateway' };
  const rows = [
    ['S1', 'MH2702 - Correa', 'Area 50', '[MLC] GW1'],
    ['S2', 'Correa 5', 'Planta de Pellets', '[PP] GW9'],
    ['S3', 'MH9999', 'Area 52', 'GW Pellets'],
    ['S4', 'Chancador PP', 'Patio', 'GW X']
  ];
  const r = construirFilasDynamoxDesdeExcel(rows, headers, mapping, { sensorsMap: {} });
  assert.deepEqual(r.rows.map((x) => x.key), ['S1']);
  assert.equal(r.omitidosOtraPlanta, 3);
});

test('Pack Dynamox filtra gateways y la tarjeta permite editar y borrar sensores', () => {
  const s = readFileSync(new URL('../js/dynamox.js', import.meta.url), 'utf8');
  assert.match(s, /skippedOtraPlanta/);
  assert.match(s, /gateways: gatewaysMlc/);
  assert.match(s, /data-gw-edit=/);
  assert.match(s, /function editarGateway\(g\)/);
  assert.match(s, /Eliminar sensores también/);
});
