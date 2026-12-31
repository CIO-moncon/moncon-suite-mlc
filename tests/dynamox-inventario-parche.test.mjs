import test from 'node:test';
import assert from 'node:assert/strict';
import { parcheInventarioDynamox, resolverUltimaActualizacionExcel } from '../js/dynamox-core.js';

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

test('inventario Dynamox: con fileName siempre actualiza _meta_pack sin tocar sensores iguales', () => {
  const actual = {
    S1: { tagEquipo: 'MH3471', nivelBateria: 80, gatewayAsociado: 'GW1', estadoConexion: 'EN_LINEA' },
    _meta_pack: { unsensorizedCount: 4, updatedAt: '2026-12-01T10:00:00.000Z' }
  };
  const filas = [
    { key: 'S1', payload: { tagEquipo: 'MH3471', nivelBateria: 80, gatewayAsociado: 'GW1', estadoConexion: 'EN_LINEA' } }
  ];
  const ahora = Date.parse('2026-12-31T13:30:00.000Z');

  // Excel individual (packStats: null) con 0 sensores modificados
  const rExcel = parcheInventarioDynamox(filas, actual, {
    packStats: null,
    fileName: ' reporte_dynamox_dic.xlsx ',
    usuario: 'analista@ndtcpf.cl',
    ahora
  });
  assert.equal(rExcel.nuevos, 0);
  assert.equal(rExcel.conCambios, 0);
  assert.equal(rExcel.sinCambios, 1);
  assert.ok(!Object.keys(rExcel.parche).some((k) => k.startsWith('S1')));
  assert.deepEqual(rExcel.parche._meta_pack, {
    unsensorizedCount: 4,
    updatedAt: '2026-12-31T13:30:00.000Z',
    archivoNombre: 'reporte_dynamox_dic.xlsx',
    usuario: 'analista@ndtcpf.cl'
  });

  // Pack sin cambio en skippedUnsensorized pero con fileName
  const rPack = parcheInventarioDynamox(filas, actual, {
    packStats: { skippedUnsensorized: 4 },
    fileName: 'Pack Dynamox (5 archivos)',
    usuario: 'operador@ndtcpf.cl',
    ahora
  });
  assert.deepEqual(rPack.parche._meta_pack, {
    unsensorizedCount: 4,
    updatedAt: '2026-12-31T13:30:00.000Z',
    archivoNombre: 'Pack Dynamox (5 archivos)',
    usuario: 'operador@ndtcpf.cl'
  });
});

test('resolverUltimaActualizacionExcel: prioriza fuentes, ignora deshechas/tendencias y enriquece metadata', () => {
  const tsMeta = Date.parse('2026-12-30T12:00:00.000Z');
  const tsImpMismaCarga = tsMeta + 15000;
  const tsImpMasNueva = Date.parse('2026-12-31T09:00:00.000Z');

  // Misma carga (<= 60 s): ganador es importaciones y hereda metadata faltante de metaPack si aplica
  const rMisma = resolverUltimaActualizacionExcel({
    metaPack: { updatedAt: new Date(tsMeta).toISOString(), archivoNombre: 'pack_meta.xlsx', usuario: 'meta@ndtcpf.cl' },
    importaciones: [
      { modulo: 'dynamox', deshecha: false, cuando: tsImpMismaCarga, archivoNombre: '', usuario: '' },
      { modulo: 'dynamox', deshecha: true, cuando: tsImpMasNueva + 99999, archivoNombre: 'deshecho.xlsx' },
      { modulo: 'dynamox', deshecha: false, cuando: tsImpMasNueva + 99999, archivoNombre: '2 CSV de tendencias Dynamox' },
      { modulo: 'dynamox', deshecha: false, cuando: tsImpMasNueva + 99999, archivoNombre: 'chart (2).csv' },
      { modulo: 'ciclos', deshecha: false, cuando: tsImpMasNueva + 99999, archivoNombre: 'ciclos.xlsx' }
    ],
    sensores: [
      { fechaUltimaDescarga: '2026-12-28' },
      { fechaUltimaDescarga: '2026-12-30' }
    ]
  });
  assert.deepEqual(rMisma, {
    timestamp: tsImpMismaCarga,
    archivoNombre: 'pack_meta.xlsx',
    usuario: 'meta@ndtcpf.cl',
    ultimaDescargaIso: '2026-12-30',
    fuente: 'importaciones'
  });

  // metaPack más reciente (> 60 s): gana metaPack sin tomar nombre de otra carga
  const rMeta = resolverUltimaActualizacionExcel({
    metaPack: { updatedAt: new Date(tsImpMasNueva).toISOString() },
    importaciones: [
      { modulo: 'dynamox', deshecha: false, cuando: tsMeta, archivoNombre: 'viejo.xlsx', usuario: 'viejo@ndtcpf.cl' }
    ],
    sensores: { S1: { fechaUltimaDescarga: '2026-12-29' }, _meta_pack: { updatedAt: 1 } }
  });
  assert.deepEqual(rMeta, {
    timestamp: tsImpMasNueva,
    archivoNombre: '',
    usuario: '',
    ultimaDescargaIso: '2026-12-29',
    fuente: 'meta_pack'
  });

  // Respaldo con updatedAt en sensores
  const tsSensor = Date.parse('2026-12-25T15:00:00.000Z');
  const rSensores = resolverUltimaActualizacionExcel({
    metaPack: null,
    importaciones: [],
    sensores: {
      S1: { updatedAt: tsSensor - 10000, updatedBy: 'u1@ndtcpf.cl', fechaUltimaDescarga: '2026-12-24' },
      S2: { updatedAt: tsSensor, updatedBy: 'u2@ndtcpf.cl', fechaUltimaDescarga: '2026-12-25' }
    }
  });
  assert.deepEqual(rSensores, {
    timestamp: tsSensor,
    archivoNombre: '',
    usuario: 'u2@ndtcpf.cl',
    ultimaDescargaIso: '2026-12-25',
    fuente: 'sensores'
  });

  // Respaldo con fechaUltimaDescarga cuando no hay timestamps
  const rDescarga = resolverUltimaActualizacionExcel({
    sensores: [{ fechaUltimaDescarga: '2026-12-20' }]
  });
  assert.deepEqual(rDescarga, {
    timestamp: null,
    archivoNombre: '',
    usuario: '',
    ultimaDescargaIso: '2026-12-20',
    fuente: 'descarga'
  });

  // Sin ningún dato
  assert.equal(resolverUltimaActualizacionExcel({}), null);
});
