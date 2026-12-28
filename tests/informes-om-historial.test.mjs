// ============================================================================
// Informes OM — historial y filtro de área (ETAPA ALTA #8)
// ----------------------------------------------------------------------------
// Causa raíz: la ventana de historial_informes se pedía con limitToLast(400)
// por CLAVE, y la clave empieza con el MH (`MH2712_OM_fecha_xxxx`). Con más de
// 400 informes, los equipos de número bajo quedaban fuera aunque fueran los
// más recientes. Además el filtro de área de la tabla nunca se llenaba.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';

import {
  VENTANA_HISTORIAL_OM,
  CAMPO_ORDEN_HISTORIAL,
  normalizarHistorialInformes,
  areasDesdeDatos,
  filtrarHistorial,
  combinarHistorial,
  fechaInformeIso
} from '../js/informes-om-core.js';
import { ultimosPorClave } from '../js/ciclos-indice.js';

function historialDeEjemplo() {
  const hist = {};
  for (let i = 0; i < 450; i += 1) {
    const mh = `MH9${String(100 + (i % 300)).padStart(3, '0')}`;
    hist[`${mh}_OM${i}_2025-01-01_x${i}`] = { mh, area: 'AREA 61', fechaInspeccion: '2025-01-01', numeroOrden: `OM${i}` };
  }
  hist['MH2712_123_2026-12-12_ab'] = { mh: 'MH2712', area: 'AR52', fechaInspeccion: '2026-12-12', numeroOrden: '123' };
  return hist;
}

/** Réplica de orderByChild(campo) + limitToLast(n) de RTDB. */
function ultimosPorCampo(raw, campo, n) {
  const entries = Object.entries(raw).sort(([ka, a], [kb, b]) => {
    const x = a[campo]; const y = b[campo];
    if (x === y) return ka < kb ? -1 : 1;
    return x < y ? -1 : 1;
  });
  return Object.fromEntries(entries.slice(-n));
}

test('la ventana por clave dejaba fuera al informe más reciente de MH2712 (causa raíz)', () => {
  const raw = historialDeEjemplo();
  const porClave = ultimosPorClave(raw, VENTANA_HISTORIAL_OM);
  assert.equal(Object.values(porClave).some((r) => r.mh === 'MH2712'), false);
});

test('la ventana por fechaInspeccion incluye el informe más reciente', () => {
  const raw = historialDeEjemplo();
  assert.equal(CAMPO_ORDEN_HISTORIAL, 'fechaInspeccion');
  const porFecha = ultimosPorCampo(raw, CAMPO_ORDEN_HISTORIAL, VENTANA_HISTORIAL_OM);
  const lista = normalizarHistorialInformes(porFecha, {});
  assert.equal(lista[0].mh, 'MH2712');
  assert.equal(lista[0].areaReal, 'AREA 52');
});

test('informes-om.js consulta por fechaInspeccion y por mh, ambos indexados en las reglas', () => {
  const src = fs.readFileSync(new URL('../js/informes-om.js', import.meta.url), 'utf8');
  assert.match(src, /orderByChild\(CAMPO_ORDEN_HISTORIAL\), limitToLast\(VENTANA_HISTORIAL_OM\)/);
  assert.match(src, /orderByChild\(CAMPO_EQUIPO_HISTORIAL\), equalTo\(mh\)/);
  assert.doesNotMatch(src, /query\(ref\(db, PATH_HISTORIAL\), limitToLast\(/);
  const reglas = JSON.parse(fs.readFileSync(new URL('../firebase-rules.json', import.meta.url), 'utf8'));
  assert.deepEqual(reglas.rules.historial_informes['.indexOn'].slice().sort(), ['fechaInspeccion', 'mh']);
});

test('el filtro de área se llena desde los datos y filtra la tabla', () => {
  const activos = { MH27306: { area: 'AREA 54' } };
  const lista = normalizarHistorialInformes({
    a: { mh: 'MH2712', area: 'AR52', fechaInspeccion: '2026-12-12' },
    b: { mh: 'mh27306', area: '', fechaInspeccion: '10-12-26' },
    c: { equipo: 'MH2712', area: 'AREA 52', fecha: '2026-11-01' },
    d: { area: 'AREA 52', fechaInspeccion: '2026-12-01' }
  }, activos);
  assert.equal(lista.length, 3, 'descarta informes sin MH');
  assert.equal(lista[1].fechaInspeccion, '2026-12-10');

  const areas = areasDesdeDatos(lista, activos);
  assert.deepEqual(areas.map((a) => [a.codigo, a.total]), [['AREA 52', 2], ['AREA 54', 1]]);
  assert.ok(areas.length > 0, 'ya no queda solo "Todas las áreas"');

  assert.deepEqual(filtrarHistorial(lista, { area: 'AREA 54' }).map((r) => r.mh), ['MH27306']);
  assert.equal(filtrarHistorial(lista, { area: 'ALL' }).length, 3);
  assert.deepEqual(filtrarHistorial(lista, { mh: 'MH2712', area: 'AREA 52' }).map((r) => r.id), ['a', 'c']);
});

test('combinarHistorial une ventana e historial del equipo sin duplicar', () => {
  const comb = combinarHistorial({ x: { mh: 'MH1' } }, { x: { mh: 'MH1' }, y: { mh: 'MH2712' } });
  assert.deepEqual(Object.keys(comb).sort(), ['x', 'y']);
  assert.equal(fechaInformeIso({ fechaInspeccion: '5/1/2026' }), '2026-01-05');
});

// ----------------------------------------------------------------------------
// Filtro "Ciclo" de los activos registrados (antes no hacía nada)
// ----------------------------------------------------------------------------
import {
  ESTADOS_CICLO_INFORME,
  estadoCicloInformeOm,
  filtrarActivosPorCiclo,
  contarActivosPorCiclo
} from '../js/informes-om-core.js';

test('el filtro Ciclo clasifica Pendiente / Medido / No medido con el ciclo del área', () => {
  const activos = { MH2712: { area: 'AREA 52' }, MH2401: { area: 'AREA 51' }, MH3471: { area: 'AREA 82' } };
  const lista = normalizarHistorialInformes({
    a: { mh: 'MH-2712', fechaInspeccion: '2026-12-12', puntosTotales: 4, puntosMedidos: 4 },
    b: { mh: 'MH2401', fechaInspeccion: '2026-12-15', puntosTotales: 4, puntosMedidos: 0 },
    c: { mh: 'MH3471', fechaInspeccion: '2026-10-01', puntosTotales: 4, puntosMedidos: 4 } // fuera del ciclo
  }, activos);
  const hoyIso = '2026-12-19';
  const mhs = Object.keys(activos);
  assert.equal(estadoCicloInformeOm(lista, 'MH2712', { hoyIso }), ESTADOS_CICLO_INFORME.MEDIDO);
  assert.equal(estadoCicloInformeOm(lista, 'MH2401', { hoyIso }), ESTADOS_CICLO_INFORME.NO_MEDIDO);
  assert.equal(estadoCicloInformeOm(lista, 'MH3471', { hoyIso }), ESTADOS_CICLO_INFORME.PENDIENTE);
  assert.deepEqual(filtrarActivosPorCiclo(mhs, lista, activos, 'MEDIDO_EN_CICLO', { hoyIso }), ['MH2712']);
  assert.deepEqual(filtrarActivosPorCiclo(mhs, lista, activos, 'NO_MEDIDO', { hoyIso }), ['MH2401']);
  assert.deepEqual(filtrarActivosPorCiclo(mhs, lista, activos, 'PENDIENTE_EN_CICLO', { hoyIso }), ['MH3471']);
  assert.equal(filtrarActivosPorCiclo(mhs, lista, activos, 'ALL', { hoyIso }).length, 3);
  assert.deepEqual(contarActivosPorCiclo(mhs, lista, activos, { hoyIso }), { ALL: 3, PENDIENTE_EN_CICLO: 1, MEDIDO_EN_CICLO: 1, NO_MEDIDO: 1 });
});

test('el selector Ciclo de informes-om.html está conectado y sus valores coinciden con el núcleo', () => {
  const html = marcadoPagina('informes-om.html');
  const valores = [...html.matchAll(/<option value="([A-Z_]+)">/g)].map((m) => m[1]);
  Object.values(ESTADOS_CICLO_INFORME).forEach((v) => assert.ok(valores.includes(v), `falta la opción ${v}`));
  const src = fs.readFileSync(new URL('../js/informes-om.js', import.meta.url), 'utf8');
  assert.match(src, /filterAssetsCycle\.addEventListener\('change', populateMhCatalogUI\)/);
  assert.match(src, /filtrarActivosPorCiclo\(areaKeys, reportesCiclo, activosMap, cicloFiltro/);
});

test('estadoCicloInformeOm sin hoyIso usa el día de Chile, no el UTC de toISOString()', async () => {
  const { estadoCicloInformeOm, hoyChileIso } = await import('../js/informes-om-core.js');
  // 31-12-2026 22:00 en Chile (UTC−3) = 01-01-2027 01:00 UTC
  const ahora = new Date(Date.UTC(2027, 0, 1, 1, 0));
  assert.equal(hoyChileIso(ahora), '2026-12-31');
  assert.equal(new Date(ahora).toISOString().slice(0, 10), '2027-01-01');
  // Ciclo de 28 días desde el 31-12 de Chile: entra el informe del 03-12 (con el día UTC quedaba fuera).
  const rep = [{ mh: 'MH2712', fechaInspeccion: '2026-12-03', puntosTotales: 4, puntosMedidos: 4 }];
  assert.equal(estadoCicloInformeOm(rep, 'MH2712', { cicloDias: 28, ahora }), 'MEDIDO_EN_CICLO');
  assert.equal(estadoCicloInformeOm(rep, 'MH2712', { cicloDias: 28, hoyIso: '2027-01-01' }), 'PENDIENTE_EN_CICLO');
});
