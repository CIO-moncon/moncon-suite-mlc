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
