import test from 'node:test';
import assert from 'node:assert/strict';

import { cruzarCiclosSap } from '../js/cruce-ciclos-sap.js';

test('cruce: medido y notificado con CTEC + adjunto -> OK y dentro de 28 dias', () => {
  const ciclos = [
    { s: '51', fp: '2026-12-14', fe: '2026-12-15', a: 'AR52', e: 'MH2709', om: '90001001', r: 1, m: '' }
  ];
  const sap = [
    { numeroOrden: '90001001', tagEquipo: 'MH2709', area: 'AREA 52', semanaPlanificada: 'PMS51-2026', fechaProgramada: '2026-12-15', estadoSAP: 'CTEC', tieneAdjunto: true }
  ];

  const res = cruzarCiclosSap(ciclos, sap, 'PMS51-2026', { fechaReferencia: '2026-12-17' });
  assert.equal(res.conteos.OK, 1);
  const row = res.porEquipo.MH2709;
  assert.equal(row.estadoCruce, 'OK');
  assert.equal(row.omCoincidente, '90001001');
  assert.equal(row.diasDesdeUltimaMedicion, 2);
  assert.equal(row.dentroCiclo28d, true);
  assert.equal(row.estadoCiclo, 'DENTRO_28D');
});

test('cruce: medido sin notificar en SAP -> FALTA_NOTI', () => {
  const ciclos = [
    { s: '51', fp: '2026-12-14', fe: '2026-12-16', a: 'AR53', e: 'MH3410', om: '90001002', r: 1, m: '' }
  ];
  const sap = [
    { numeroOrden: '90001002', tagEquipo: 'MH3410', area: 'AR53', semanaPlanificada: 'PMS51-2026', estadoSAP: 'PENDIENTE', tieneAdjunto: false }
  ];

  const res = cruzarCiclosSap(ciclos, sap, 'PMS51-2026', { fechaReferencia: '2026-12-17' });
  assert.equal(res.conteos.FALTA_NOTI, 1);
  assert.equal(res.porEquipo.MH3410.estadoCruce, 'FALTA_NOTI');
});

test('cruce: NOTI sin CTEC o sin adjunto -> FALTA_CTEC_ANEXO', () => {
  const ciclos = [
    { s: '51', fp: '2026-12-14', fe: '2026-12-15', a: 'AR54', e: 'MH2724', om: '90001003', r: 1, m: '' },
    { s: '51', fp: '2026-12-14', fe: '2026-12-15', a: 'AR54', e: 'MH2726', om: '90001004', r: 1, m: '' }
  ];
  const sap = [
    { numeroOrden: '90001003', tagEquipo: 'MH2724', semanaPlanificada: 'PMS51-2026', estadoSAP: 'NOTI', tieneAdjunto: true },
    { numeroOrden: '90001004', tagEquipo: 'MH2726', semanaPlanificada: 'PMS51-2026', estadoSAP: 'CTEC', tieneAdjunto: false }
  ];

  const res = cruzarCiclosSap(ciclos, sap, 'PMS51-2026', { fechaReferencia: '2026-12-17' });
  assert.equal(res.conteos.FALTA_CTEC_ANEXO, 2);
  assert.equal(res.porEquipo.MH2724.estadoCruce, 'FALTA_CTEC_ANEXO');
  assert.equal(res.porEquipo.MH2726.estadoCruce, 'FALTA_CTEC_ANEXO');
});

test('cruce: NOTI en SAP sin medicion en planilla -> REVISAR_RESPALDO y la OM programada CTEC cierra el ciclo', () => {
  // Planilla: ultima medicion hace 35 dias (historial). SAP: OM programada CTEC hace 2 dias (regla 2026-12-30).
  const ciclos = [
    { s: '46', fp: '2026-11-12', fe: '2026-11-12', a: 'AR61', e: 'MH3121', om: '90000900', r: 1, m: '' }
  ];
  const sap = [
    { numeroOrden: '90001005', tagEquipo: 'MH3121', semanaPlanificada: 'PMS51-2026', fechaProgramada: '2026-12-15', estadoSAP: 'CTEC', tieneAdjunto: true }
  ];

  const res = cruzarCiclosSap(ciclos, sap, 'PMS51-2026', { fechaReferencia: '2026-12-17' });
  const row = res.porEquipo.MH3121;
  assert.equal(row.estadoCruce, 'REVISAR_RESPALDO');
  assert.equal(row.ultimaMedicionPlanillaISO, '2026-11-12');
  assert.equal(row.diasDesdeUltimaMedicion, 2);
  assert.equal(row.dentroCiclo28d, true);
  assert.equal(row.estadoCiclo, 'DENTRO_28D');
});

test('cruce: no medido con observacion de planilla y REPROG en SAP', () => {
  const ciclos = [
    { s: '51', fp: '2026-12-14', fe: '', a: 'AR61', e: 'MH27100A', om: '90001006', r: 0, m: 'Equipo detenido por bloqueo operacional' }
  ];
  const sap = [
    { numeroOrden: '90001006', tagEquipo: 'MH27100A', semanaPlanificada: 'PMS51-2026', estadoSAP: 'PENDIENTE', reprogramado: true }
  ];

  const res = cruzarCiclosSap(ciclos, sap, 'PMS51-2026', { fechaReferencia: '2026-12-17' });
  const row = res.porEquipo.MH27100A;
  assert.equal(row.estadoCruce, 'NO_MEDIDO');
  assert.match(row.observacionPlanilla, /bloqueo operacional/i);
  assert.equal(row.tieneReprog, true);
  assert.equal(row.estadoCiclo, 'SIN_MEDICION');
});

test('cruce: normaliza MH escrito distinto y areas heterogeneas (AR52 vs AREA 52)', () => {
  const ciclos = [
    { s: '51', fp: '2026-12-14', fe: '2026-12-16', a: 'AR52', e: '  mh 2712 ', om: '00090001007', r: 1, m: '' }
  ];
  const sap = [
    { numeroOrden: '90001007', tagEquipo: 'MH2712', area: 'AREA 52', semanaPlanificada: 'PMS51-2026', estadoSAP: 'CTEC', tieneAdjunto: true }
  ];

  const res = cruzarCiclosSap(ciclos, sap, 'PMS51-2026', { fechaReferencia: '2026-12-17' });
  assert.equal(res.conteos.total, 1);
  assert.equal(res.porEquipo.MH2712.estadoCruce, 'OK');
  assert.equal(res.porEquipo.MH2712.omCoincidente, '90001007');
  assert.match(res.porEquipo.MH2712.area, /52/);
});

test('cruce: la semana 53 fusionada cuenta como PMS52-2026', () => {
  const ciclos = [
    { s: '53', fp: '2026-12-28', fe: '2026-12-30', a: 'AR82', e: 'MH3471', om: '90001053', r: 1, m: '' }
  ];
  const sap = [
    { numeroOrden: '90001053', tagEquipo: 'MH3471', area: 'AR82', semanaPlanificada: 'PMS53-2026', fechaProgramada: '2026-12-30', estadoSAP: 'CTEC', tieneAdjunto: true }
  ];

  const res = cruzarCiclosSap(ciclos, sap, 'PMS53-2026', { fechaReferencia: '2026-12-31' });
  assert.equal(res.semana, 'PMS52-2026');
  assert.equal(res.conteos.OK, 1);
  assert.equal(res.porEquipo.MH3471.diasDesdeUltimaMedicion, 1);
  assert.equal(res.porEquipo.MH3471.dentroCiclo28d, true);
});

test('cruce: funciona con mapas por llave de ciclos_registros_v2 y sap_ordenes_v2', () => {
  const ciclosV2 = {
    'MH2712_2026-12-15_90001088_VIB': {
      s: '50',
      fp: '15-12-26',
      fe: '15-12-26',
      fechaIso: '2026-12-15',
      a: 'Área 52',
      e: 'MH2712',
      om: '90001088',
      ac: 'Vibraciones',
      r: 1,
      m: '',
      huella: 'abc123'
    }
  };
  const sapV2 = {
    '90001088_0010': {
      numeroOrden: '90001088',
      operacion: '0010',
      tagEquipo: 'MH2712',
      area: 'AREA 52',
      semanaPlanificada: 'PMS50-2026',
      fechaProgramada: '2026-12-15',
      estadoSAP: 'CTEC',
      tieneAdjunto: true,
      huella: 'def456'
    }
  };

  const res = cruzarCiclosSap(ciclosV2, sapV2, 'PMS50-2026', { fechaReferencia: '2026-12-18' });
  assert.equal(res.conteos.OK, 1);
  assert.equal(res.resumenCumplimiento.dentroCiclo28d, 1);
  assert.equal(res.porEquipo.MH2712.estadoCruce, 'OK');
});
