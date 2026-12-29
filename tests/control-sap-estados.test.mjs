import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/control-sap.js', import.meta.url), 'utf8');
const ini = src.indexOf('function normalizeEstadoSAP');
const fin = src.indexOf('function esPendienteOReprog');
const cuerpo = src.slice(ini, src.indexOf('\n}', fin) + 2);
const f = new Function(`${cuerpo}; return { normalizeEstadoSAP, esEjecutada, reprogVigente, esPendienteOReprog, estadoVisible };`)();

test('estado SAP: NOTI sin CTEC queda NOTI, no pendiente', () => {
  assert.equal(f.normalizeEstadoSAP('LIB NOTI NLIQ'), 'NOTI');
  assert.equal(f.normalizeEstadoSAP('LIB  NOTP'), 'NOTI');
  assert.equal(f.normalizeEstadoSAP('LIB NOTI CTEC'), 'CTEC');
  assert.equal(f.normalizeEstadoSAP('LIB'), 'PENDIENTE');
  assert.equal(f.normalizeEstadoSAP(''), 'PENDIENTE');
});

test('una marca REPROG antigua no deja pendiente a una orden NOTI', () => {
  assert.equal(f.esPendienteOReprog({ estadoSAP: 'NOTI', reprogramado: true }), false);
  assert.equal(f.reprogVigente({ estadoSAP: 'CTEC', reprogramado: true }), false);
  assert.equal(f.esPendienteOReprog({ estadoSAP: 'PENDIENTE', reprogramado: false }), true);
  assert.equal(f.reprogVigente({ estadoSAP: 'PENDIENTE', reprogramado: true }), true);
});

test('estado visible: REPROG para reprogramadas no ejecutadas', () => {
  assert.equal(f.estadoVisible({ estadoSAP: 'PENDIENTE', reprogramado: true }), 'REPROG');
  assert.equal(f.estadoVisible({ estadoSAP: 'NOTI', reprogramado: true }), 'NOTI');
  assert.equal(f.estadoVisible({ estadoSAP: 'PENDIENTE' }), 'PENDIENTE');
  assert.equal(f.estadoVisible({ estadoSAP: 'CTEC' }), 'CTEC');
});

test('orden de pantalla y PDF: fecha más antigua primero, sin fecha al final', () => {
  const ini2 = src.indexOf('function weekSortValue');
  const w = src.slice(ini2, src.indexOf('\n}', ini2) + 2);
  const iniO = src.indexOf('function prioridadOrden');
  const finO = src.indexOf('function getFilteredOrders');
  const g = new Function(`${cuerpo}; ${w}; function getOrderDateYMD(o){ return o.fechaProgramada || ''; } ${src.slice(iniO, finO)}; return { ordenarComoPantalla };`)();
  const lista = [
    { numeroOrden: '3', fechaProgramada: '2026-12-20', estadoSAP: 'NOTI' },
    { numeroOrden: '4', fechaProgramada: '', estadoSAP: 'PENDIENTE' },
    { numeroOrden: '1', fechaProgramada: '2026-12-01', estadoSAP: 'CTEC' },
    { numeroOrden: '2', fechaProgramada: '2026-12-10', estadoSAP: 'PENDIENTE' }
  ];
  assert.deepEqual(g.ordenarComoPantalla(lista).map((o) => o.numeroOrden), ['1', '2', '3', '4']);
  assert.equal(lista[0].numeroOrden, '3');
});

test('Bandeja REPROG: queda en 0 cuando solo hay PMS pendientes por programa sin marcar REPROG', () => {
  const iniK = src.indexOf('function computeKpis');
  const finK = src.indexOf('\n}', iniK) + 2;
  const kFn = new Function(`${cuerpo}; ${src.slice(iniK, finK)}; return computeKpis;`)();
  const soloPendientes = [
    { tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'PENDIENTE', reprogramado: false },
    { tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'NOTI', tieneAdjunto: true, reprogramado: false },
    { tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC', tieneAdjunto: true, reprogramado: true }
  ];
  const k1 = kFn(soloPendientes);
  assert.equal(k1.reprogTotal, 0);
  assert.equal(k1.markedReprog, 0);
  assert.equal(k1.pendingUnmarked, 1);

  const conReprog = [
    ...soloPendientes,
    { tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'PENDIENTE', reprogramado: true }
  ];
  const k2 = kFn(conReprog);
  assert.equal(k2.reprogTotal, 1);
  assert.equal(k2.markedReprog, 1);
  assert.equal(k2.pendingUnmarked, 1);

  assert.match(src, /if \(activeQuickPill === 'REPROG' && !reprogVigente\(o\)\) return false;/);
});

test('Órdenes restantes: tarjeta KPI, filtro rápido y KPI en PDF consolidado', () => {
  const tsx = readFileSync(new URL('../src/paginas/control-sap-secciones.tsx', import.meta.url), 'utf8');
  assert.match(tsx, /id="kpiCardRestantes"/);
  assert.match(tsx, /id="kpiRestantes"/);
  assert.match(tsx, /id="kpiRestantesSub"/);
  assert.match(tsx, /id="pillRestantesBtn"/);
  assert.match(src, /if \(activeQuickPill === 'RESTANTES' && \(reprogVigente\(o\) \|\| o\.tipoOrden !== 'PMS_PROGRAMADO' \|\| o\.estadoSAP !== 'PENDIENTE'\)\) return false;/);
  assert.match(src, /bindKpi\('kpiCardRestantes', 'RESTANTES'\);/);
  assert.match(src, /document\.getElementById\('pillRestantesBtn'\)\?\.addEventListener\('click', \(\) => toggleQuickPill\('RESTANTES'\)\);/);
  assert.match(src, /document\.getElementById\('pillRestantesBtn'\)\?\.classList\.toggle\('is-active', activeQuickPill === 'RESTANTES'\);/);
  assert.match(src, /label:\s*'Órdenes restantes'/);
});
