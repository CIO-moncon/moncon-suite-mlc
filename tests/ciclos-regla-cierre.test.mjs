// ============================================================================
// ciclos-regla-cierre.test.mjs — Regla del usuario (2026-12-30): lo único que
// cierra (reinicia) el ciclo de 28 días de un equipo MH es SAP con una OM
// PROGRAMADA en NOTI/CTEC (en la ruta se mide el equipo completo). Emergentes,
// mediciones puntuales, planilla, terreno, Informes OM y Dynamox parcial
// quedan en el historial y NO reinician el ciclo. La planilla aporta el motivo.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';

import * as indice from '../js/ciclos-indice.js';

// Import por espacio de nombres: antes del cambio las funciones nuevas no existen y
// cada prueba falla en su aserción (no en la carga del archivo).
const { calcularEstadoCiclos, combinarRegistrosCiclos } = indice;
const registroCierraCiclo = indice.registroCierraCiclo || (() => undefined);
const tipoOrdenSapCiclo = indice.tipoOrdenSapCiclo || (() => undefined);
import { filasCiclosDesdeLibro } from '../js/ciclos-import-core.js';
import { cruzarCiclosSap } from '../js/cruce-ciclos-sap.js';

const HOY = '2026-12-30';
const activosRaw = { MH9101: { area: 'AREA 49', criticidad: 'NORMAL' } };

function estado(fuentes) {
  const { mapByMh } = calcularEstadoCiclos({ activosRaw, refDateStr: HOY, ...fuentes });
  return mapByMh.MH9101;
}

// Registro de planilla medido hace 10 días; última OM programada hace 40 días.
const planillaReciente = { e: 'MH9101', a: 'AREA 49', s: '51', om: '30009', fp: '2026-12-20', fe: '2026-12-20', fechaIso: '2026-12-20', r: 1, tp: 'Programada' };
const sapProgramadaVieja = { numeroOrden: '30001', tagEquipo: 'MH9101', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: '2026-11-20' };

test('planilla r=1 NO reinicia el ciclo: queda en el historial', () => {
  const e = estado({ registrosRaw: [planillaReciente], sapRaw: { o1: sapProgramadaVieja } });
  assert.equal(e.effectiveLastDate, '2026-11-20');
  assert.equal(e.fuenteCierre, 'SAP_PROGRAMADA');
  assert.equal(e.status, 'VENCIDO');
  assert.equal(e.lastHistDate, '2026-12-20');
  assert.equal(e.lastHistTipo, 'Planilla Ciclos');
});

test('OM PROGRAMADA SAP en NOTI/CTEC sí cierra el ciclo', () => {
  const e = estado({ sapRaw: { o1: { ...sapProgramadaVieja, fechaProgramada: '2026-12-22', estadoSAP: 'NOTI' } } });
  assert.equal(e.effectiveLastDate, '2026-12-22');
  assert.equal(e.status, 'ALDIA');
  assert.equal(e.estadoCicloActual, 'MEDIDO_EN_CICLO');
});

test('OM EMERGENTE en NOTI/CTEC NO reinicia el ciclo (aunque tenga OM)', () => {
  const e = estado({
    sapRaw: {
      o1: sapProgramadaVieja,
      o2: { numeroOrden: '20077', tagEquipo: 'MH9101', tipoOrden: 'EMERGENTE', estadoSAP: 'CTEC', fechaProgramada: '2026-12-26' }
    }
  });
  assert.equal(e.effectiveLastDate, '2026-11-20');
  assert.equal(e.status, 'VENCIDO');
  assert.equal(e.lastHistDate, '2026-12-26');
  assert.equal(e.lastHistTipo, 'OM emergente');
});

test('OM correctiva tampoco cierra (conservador: solo la programada)', () => {
  const e = estado({ sapRaw: { o1: { numeroOrden: '40001', tagEquipo: 'MH9101', tipoOrden: 'CORRECTIVO', estadoSAP: 'CTEC', fechaProgramada: '2026-12-26' } } });
  assert.equal(e.status, 'SIN_MEDICION');
  assert.equal(e.lastHistTipo, 'OM correctiva');
});

test('Informe OM completo no cierra por sí solo: es respaldo en el historial', () => {
  const e = estado({ historialRaw: { i1: { mh: 'MH9101', fechaInspeccion: '2026-12-24', numeroOrden: '30010', puntosTotales: 6, puntosMedidos: 6 } } });
  assert.equal(e.status, 'SIN_MEDICION');
  assert.equal(e.lastHistTipo, 'Informe OM');
});

test('ultimoCiclo MEDIDO de terreno / manual en la config no cierra el ciclo', () => {
  const e = estado({
    sapRaw: { o1: sapProgramadaVieja },
    configRaw: { MH9101: { cycleDays: 28, ultimoCiclo: { estado: 'MEDIDO', fecha: '2026-12-27', fuente: 'terreno', actividad: 'Punto 3 en duda' } } }
  });
  assert.equal(e.effectiveLastDate, '2026-11-20');
  assert.equal(e.status, 'VENCIDO');
  assert.equal(e.lastHistDate, '2026-12-27');
});

test('la planilla sigue aportando el motivo de no medición (NO_MEDIDO)', () => {
  const e = estado({
    sapRaw: { o1: sapProgramadaVieja },
    registrosRaw: [{ e: 'MH9101', a: 'AREA 49', s: '52', om: '30011', fp: '2026-12-23', fe: '', r: 0, m: 'Equipo sin carga, no se pudo medir' }]
  });
  assert.equal(e.estadoCicloActual, 'NO_MEDIDO');
  assert.equal(e.motivoCiclo, 'Equipo sin carga, no se pudo medir');
});

test('la misma OM en planilla y en SAP programada: no se duplica y cierra', () => {
  const base = [{ ...planillaReciente, om: '30020', fe: '2026-12-21', fp: '2026-12-21', s: '52' }];
  const derived = [{ s: '52', e: 'MH9101', om: '30020', fe: '2026-12-21', fp: '2026-12-21', r: 1, tp: 'Programada', origen: 'control-sap' }];
  const comb = combinarRegistrosCiclos(base, derived);
  assert.equal(comb.length, 1);
  assert.equal(comb[0].cierreSap, true);
  assert.equal(registroCierraCiclo(comb[0]), true);
  assert.equal(registroCierraCiclo(base[0]), false);
});

test('tipoOrdenSapCiclo replica la clasificación de Control SAP', () => {
  assert.equal(tipoOrdenSapCiclo(''), 'PMS_PROGRAMADO');
  assert.equal(tipoOrdenSapCiclo('PMS_PROGRAMADO'), 'PMS_PROGRAMADO');
  assert.equal(tipoOrdenSapCiclo('Emergente'), 'EMERGENTE');
  assert.equal(tipoOrdenSapCiclo('PM03'), 'EMERGENTE');
  assert.equal(tipoOrdenSapCiclo('CORRECTIVO'), 'CORRECTIVO');
});

test('importar planilla: realizado actualiza el último dato pero NO marca DENTRO_CICLO', () => {
  const parsed = {
    sheetNames: ['SEM 51'],
    sheets: { 'SEM 51': [['Equipo', 'OM', 'Actividad', 'Fecha Ejecución', 'Realizado'], ['MH9101', '30030', 'VIB', '15-12-2026', '1']] }
  };
  const { resumenPorEquipo } = filasCiclosDesdeLibro(parsed, {});
  assert.equal(resumenPorEquipo.MH9101.ultimaMedicion, '2026-12-15');
  assert.equal(resumenPorEquipo.MH9101.estadoCiclo, undefined);
});

test('cruce Ciclos↔SAP: 28 d desde la OM programada; la emergente no cuenta como NOTI', () => {
  const ciclos = [{ s: '52', fp: '2026-12-22', fe: '2026-12-22', e: 'MH9101', om: '20088', r: 1, m: '' }];
  const sap = [
    { numeroOrden: '20088', tagEquipo: 'MH9101', semanaPlanificada: 'PMS52-2026', tipoOrden: 'EMERGENTE', estadoSAP: 'CTEC', tieneAdjunto: true, fechaProgramada: '2026-12-22' },
    { numeroOrden: '30001', tagEquipo: 'MH9101', semanaPlanificada: 'PMS47-2026', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', tieneAdjunto: true, fechaProgramada: '2026-11-20' }
  ];
  const res = cruzarCiclosSap(ciclos, sap, 'PMS52-2026', { fechaReferencia: HOY });
  const row = res.porEquipo.MH9101;
  assert.equal(row.estadoCruce, 'FALTA_NOTI');
  assert.equal(row.soloEmergenteNoti, true);
  assert.equal(row.ultimaMedicionISO, '2026-11-20');
  assert.equal(row.ultimaMedicionPlanillaISO, '2026-12-22');
  assert.equal(row.estadoCiclo, 'FUERA_28D');
});
