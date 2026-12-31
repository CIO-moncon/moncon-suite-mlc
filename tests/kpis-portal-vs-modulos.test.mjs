// ============================================================================
// KPI del portal vs. módulos (auditoría ETAPA CRÍTICA #2)
// ----------------------------------------------------------------------------
// Demuestra con datos de ejemplo que el portal (index.html) y cada módulo
// (ciclos.html, sensores-dynamox.html) calculan el MISMO número, y deja
// documentada la causa raíz de las diferencias anteriores.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  VENTANA_CICLOS,
  aplicarVentanaRegistrosV2,
  ultimosPorClave,
  ventanaHistorialOm,
  limpiarActivosCiclos,
  limpiarConfigCiclos,
  normalizarRegistrosCiclos,
  construirRegistrosDerivadosEnVivo,
  combinarRegistrosCiclos,
  construirIndiceCiclosPorEquipo,
  calcularEstadoCiclos,
  resumirKpisCiclos
} from '../js/ciclos-indice.js';
import {
  normalizarSensoresDynamox,
  resumirKpisDynamox,
  calcularKpisDynamox
} from '../js/dynamox-core.js';
import { contarEquipos } from '../js/equipos-maestro.js';
import { cruzarCiclosSap } from '../js/cruce-ciclos-sap.js';

const HOY = '2026-12-19';
const AHORA_MS = Date.parse('2026-12-19T15:00:00Z');

// ----------------------------------------------------------------------------
// Datos de ejemplo (equipos MH90xx que no existen en el catálogo de planta)
// ----------------------------------------------------------------------------
const activosRaw = {
  MH9001: { area: 'AREA 49', criticidad: 'NORMAL' },
  MH9002: { area: 'AREA 49', criticidad: 'ALERTA' },
  MH9003: { area: 'LINEA ELECTRICA', criticidad: 'NORMAL' }, // regla de área: ciclo 90 d
  MH9006: { area: 'AREA 49', criticidad: 'NORMAL' }, // sin ninguna medición
  _meta: { nota: 'clave interna' }
};

// ciclos_registros_v2 tal como está en RTDB (con fechaIso)
const ciclosRegistrosV2 = {
  r1: { e: 'MH9001', a: 'AREA 49', s: '50', fp: '2026-12-10', fe: '2026-12-10', r: 1, om: 'OM1', fechaIso: '2026-12-10' },
  r2: { e: 'MH9002', a: 'AREA 49', s: '44', fp: '2026-10-30', fe: '2026-10-30', r: 1, om: 'OM2', fechaIso: '2026-10-30' },
  r3: { e: 'MH9003', a: 'LINEA ELECTRICA', s: '42', fp: '2026-10-15', fe: '2026-10-15', r: 1, om: 'OM3', fechaIso: '2026-10-15' },
  r4: { e: 'MH9004', a: 'AREA 49', s: '44', fp: '2026-11-01', fe: '2026-11-01', r: 1, om: 'OM4', fechaIso: '2026-11-01' },
  r5: { e: 'MH9005', a: 'AREA 49', s: '22', fp: '2026-06-01', fe: '2026-06-01', r: 1, om: 'OM5', fechaIso: '2026-06-01' }, // fuera de la ventana de 90 d
  r7: { e: 'MH9007', a: 'AREA 49', s: '50', fp: '2026-12-08', fe: '', r: 0, om: 'OM7', fechaIso: '2026-12-08' } // programado sin medir
};

const configRaw = {
  MH9008: { cycleDays: 28, standby: true, note: 'Stand By / Fuera de línea' },
  _ruf_rul: { algo: 1 }
};

// Informe OM reciente que mide MH9004 (Ciclos lo cuenta, la planilla no)
const historialRaw = {
  inf1: { mh: 'MH9004', fechaInspeccion: '2026-12-15', puntosTotales: 4, puntosMedidos: 4, numeroOrden: 'OM900' }
};

// moncon_sensores_dynamox_v1: el campo real es tagEquipo (no equipo)
const dynamoxRaw = {
  _gateways: { gw1: { nombre: 'GW-1' } },
  _meta_pack: { cargado: '2026-12-18' },
  S1: { tagEquipo: 'MH9009', idSensor: 'S1', estadoConexion: 'En línea', gatewayAsociado: 'GW-1', fechaUltimaDescarga: '2026-12-18', nivelBateria: '91 - 100%' },
  S2: { tagEquipo: 'MH9001', idSensor: 'S2', estadoConexion: 'Sin gateway', fechaUltimaDescarga: '2026-10-01', nivelBateria: 40 },
  S3: { tagEquipo: 'BOMBA-X', idSensor: 'S3', estadoConexion: 'En línea', fechaUltimaDescarga: '2026-12-18' } // sin tag MH: no cuenta
};

// sap_ordenes_v2: regla 2026-12-30, solo la OM PROGRAMADA en NOTI/CTEC cierra el ciclo.
// La emergente de MH9004 queda en el historial (igual que su planilla y su Informe OM).
const sapRaw = {
  o1: { numeroOrden: '30001', tagEquipo: 'MH9001', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: '2026-12-10' },
  o2: { numeroOrden: '30002', tagEquipo: 'MH9002', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'NOTI', fechaProgramada: '2026-10-30' },
  o3: { numeroOrden: '30003', tagEquipo: 'MH9003', tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', fechaProgramada: '2026-10-15' },
  o4: { numeroOrden: '20004', tagEquipo: 'MH9004', tipoOrden: 'EMERGENTE', estadoSAP: 'NOTI', fechaProgramada: '2026-12-15' }
};

// ----------------------------------------------------------------------------
// Réplica del flujo de ciclos.html (initFirebaseSync + getConsolidatedState + renderAll)
// ----------------------------------------------------------------------------
function comoModuloCiclos() {
  const activosCriticosMap = limpiarActivosCiclos(activosRaw);
  // query(orderByChild('fechaIso'), startAt(hoy-90), limitToLast(800))
  const records = normalizarRegistrosCiclos(Object.values(aplicarVentanaRegistrosV2(ciclosRegistrosV2, AHORA_MS)), activosCriticosMap);
  const eqConfig = limpiarConfigCiclos(configRaw);
  const { derived, extraEquipments } = construirRegistrosDerivadosEnVivo({
    historialInformes: ventanaHistorialOm(historialRaw),
    dynamoxSensores: dynamoxRaw,
    controlSap: ultimosPorClave(sapRaw, VENTANA_CICLOS.limiteSap),
    activos: activosCriticosMap
  });
  const { list } = construirIndiceCiclosPorEquipo({
    recordsRaw: combinarRegistrosCiclos(records, derived),
    configRaw: eqConfig,
    activosRaw: activosCriticosMap,
    extraEquipments,
    refDateStr: HOY
  });
  return resumirKpisCiclos(list);
}

// Réplica de index.html → renderPlantHealthKpis (sección 3)
function comoPortalCiclos() {
  const registrosVentana = Object.values(aplicarVentanaRegistrosV2(ciclosRegistrosV2, AHORA_MS));
  const est = calcularEstadoCiclos({
    activosRaw,
    registrosRaw: registrosVentana,
    configRaw,
    historialRaw: ventanaHistorialOm(historialRaw),
    dynamoxRaw,
    sapRaw: ultimosPorClave(sapRaw, VENTANA_CICLOS.limiteSap),
    refDateStr: HOY
  });
  return resumirKpisCiclos(est.list);
}

test('KPI Ciclos: el portal y Control de Ciclos dan el mismo total y el mismo "fuera de ciclo"', () => {
  const modulo = comoModuloCiclos();
  const portal = comoPortalCiclos();
  assert.deepEqual(portal, modulo);
  // Números esperados con los datos de ejemplo
  assert.equal(portal.total, 8); // MH9001-9004, 9006-9009
  assert.equal(portal.fueraDeCiclo, 1); // solo MH9002 (OM programada NOTI hace 50 d)
  // MH9006 (solo en activos), MH9007 (programado sin medir), MH9004 (planilla, Informe OM
  // y OM emergente: historial, no cierran) y MH9009 (Dynamox parcial: historial)
  assert.equal(portal.sinMedicion, 4);
  assert.equal(portal.fueraLinea, 1); // MH9008 en Stand By
  assert.equal(portal.enCiclo, 2); // MH9001 y MH9003 (regla 90 d), ambos con OM programada SAP
});

test('KPI Ciclos: causa raíz de la diferencia con el cálculo anterior del portal (cruzarCiclosSap)', () => {
  const antes = cruzarCiclosSap(Object.values(ciclosRegistrosV2), sapRaw, 'PMS51-2026', {
    activosCriticos: activosRaw,
    configCiclos: configRaw,
    cicloDiasDefecto: 28,
    fechaReferencia: HOY
  }).resumenCumplimiento;
  // Antes: universo = solo equipos con registros en la planilla (todo el historial),
  // ciclo fijo 28 d para todas las áreas, sin Informes OM / Dynamox / SAP como medición,
  // y "sin medición" sumado a "fuera".
  assert.equal(antes.totalEquipos, 6);
  assert.equal(antes.fueraCiclo28d, 5);
  const ahora = comoPortalCiclos();
  assert.notEqual(antes.totalEquipos, ahora.total);
  assert.notEqual(antes.fueraCiclo28d, ahora.fueraDeCiclo);
});

test('KPI Dynamox: el portal y el módulo cuentan los mismos sensores (antes el portal daba 0)', () => {
  const hoy = new Date('2026-12-19T12:00:00');
  const modulo = resumirKpisDynamox(normalizarSensoresDynamox(dynamoxRaw, hoy)); // dynamox.js: sensorsList → updateKpis
  const portal = calcularKpisDynamox(dynamoxRaw, hoy); // index.html: renderDynamoxKpi
  assert.deepEqual(portal, modulo);
  assert.equal(portal.total, 2);
  assert.equal(portal.equipos, 2);
  assert.equal(portal.sinGateway, 1);
  assert.equal(portal.criticos, 1); // S2: ≥ 30 d sin descarga

  // Causa raíz: contarEquipos leía s.equipo / s.mh / s.codigoMh / s.asset, pero el
  // módulo guarda el tag en s.tagEquipo → el portal contaba 0 sensores.
  const antes = contarEquipos({ dynamox: dynamoxRaw }, { universo: 'dynamox_sensores' });
  assert.equal(antes.total, 0);
});

test('Cableado: portal y módulos usan las funciones compartidas (sin copias locales)', () => {
  const index = fs.readFileSync('js/portal-controlador.js', 'utf8');
  const ciclos = fs.readFileSync('js/ciclos.js', 'utf8');
  const dynamox = fs.readFileSync('js/dynamox.js', 'utf8');

  assert.match(index, /calcularEstadoCiclos\(/);
  assert.match(index, /resumirKpisCiclos\(estadoCiclos\.list\)/);
  assert.match(index, /limitToLast\(VENTANA_CICLOS\.limiteRegistros\)/);
  assert.match(index, /ventanaHistorialOm\(state\.historialRaw\)/);
  assert.equal(/EQUIPOS_BASE_FAENA/.test(index), false, 'no debe quedar un total de equipos fijo en el portal');
  assert.equal(/fueraCiclo28d/.test(index), false, 'el portal no debe usar la regla de cruzarCiclosSap para fuera de ciclo');

  // Panel ejecutivo simplificado: 4 KPIs accionables, sin barra duplicada y alineado con Control SAP
  const portalTsx = fs.readFileSync('src/paginas/portal.tsx', 'utf8');
  for (const id of ['kpiCriticosActivos', 'kpiFueraCiclo', 'kpiSapAdherencia', 'kpiSapAdjuntos']) {
    assert.ok(portalTsx.includes(`id: '${id}'`), `portal.tsx debe incluir KPI ${id}`);
  }
  assert.equal(portalTsx.includes('portalTriageBar'), false, 'la barra duplicada Acción hoy no debe estar');
  assert.match(index, /const reprogVigente = \(o\) => Boolean\(o\.reprogramado\) && o\.estadoSAP === 'PENDIENTE';/);
  assert.match(index, /const notifiedAll = weekOrders\.filter\(\(o\) => o\.estadoSAP === 'NOTI' \|\| o\.estadoSAP === 'CTEC'\);/);

  assert.match(ciclos, /resumirKpisCiclos\(allEquipments\)/);
  assert.match(ciclos, /construirRegistrosDerivadosEnVivo\(/);
  assert.match(ciclos, /limitToLast\(VENTANA_CICLOS\.limiteRegistros\)/);

  assert.match(dynamox, /resumirKpisDynamox\(sensorsList\)/);
  assert.match(dynamox, /normalizeSensorRecord,?\s*\n?[\s\S]*from '\.\/dynamox-core\.js/);
  assert.equal(/\nfunction normalizeSensorRecord\(/.test(dynamox), false, 'dynamox.js no debe tener su propia copia');
});
