import test from 'node:test';
import assert from 'node:assert/strict';
import { parcheInventarioDynamox } from '../js/dynamox-core.js';

test('inventario Dynamox: agrega nuevos, parcha solo campos cambiados y no toca iguales', () => {
  const actual = {
    S1: { tagEquipo: 'MH3471', nivelBateria: 80, gatewayAsociado: 'GW1', estadoConexion: 'EN_LINEA', actualizadoEn: 'x' },
    S2: { tagEquipo: 'MH3472', nivelBateria: 50, gatewayAsociado: '', estadoConexion: 'SIN_GATEWAY' },
    _gateways: { GW1: { gatewayId: 'GW1', gatewayDyid: '', gatewayName: 'GW1', connectivity: 'online', lastConnectivity: '', lastCollection: '', spotCount: 3 } }
  };
  const filas = [
    { key: 'S1', payload: { tagEquipo: 'MH3471', nivelBateria: 75, gatewayAsociado: 'GW1', estadoConexion: 'EN_LINEA', actualizadoEn: 'y' } },
    { key: 'S2', payload: { tagEquipo: 'MH3472', nivelBateria: 50, gatewayAsociado: '', estadoConexion: 'SIN_GATEWAY', actualizadoEn: 'y' } },
    { key: 'S3', payload: { tagEquipo: 'MH3473', nivelBateria: 90 } }
  ];
  const gateways = [{ gatewayId: 'GW1', gatewayName: 'GW1', connectivity: 'online', spotCount: 3 }];
  const r = parcheInventarioDynamox(filas, actual, { gateways, ahora: 1000 });
  assert.equal(r.nuevos, 1);
  assert.equal(r.conCambios, 1);
  assert.equal(r.sinCambios, 1);
  assert.equal(r.gatewaysCambiados, 0);
  assert.equal(r.parche['S1/nivelBateria'], 75);
  assert.equal(r.parche['S1/updatedAt'], 1000);
  assert.ok(!('S1/actualizadoEn' in r.parche));
  assert.ok(!Object.keys(r.parche).some((k) => k.startsWith('S2')));
  assert.equal(r.parche.S3.nivelBateria, 90);
});
