// Orden, agrupación y KPI de Hallazgos (js/hallazgos-orden.js): la pantalla y los PDF usan lo mismo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ordenarHallazgos, agruparHallazgos, compararPrioridad, rangoCriticidad, estadoVisible, edadDias,
  resumenKpis, pasaFiltroKpi, normalizarModoOrden, normalizarAgrupacion, leerVistaGuardada, escribirVistaEnUrl
} from '../js/hallazgos-orden.js';

const HOY = '2026-12-31';
const H = (id, o) => ({ id, equipo: 'MH1000', area: 'AREA 52', estado: 'ACTIVO', severidad: 'MEDIA', fechaDeteccion: '2026-12-01', ...o });
const ids = (l) => l.map((x) => x.id);

test('rango de criticidad: crítico > alto > medio > bajo > sin dato (severidad, criticidad ISA y riesgo)', () => {
  assert.equal(rangoCriticidad({ severidad: 'CRITICA' }), 4);
  assert.equal(rangoCriticidad({ criticidad: 'CRITICO' }), 4);
  assert.equal(rangoCriticidad({ severidad: 'ALTA' }), 3);
  assert.equal(rangoCriticidad({ criticidad: 'ALERTA' }), 3);
  assert.equal(rangoCriticidad({ severidad: 'MEDIA' }), 2);
  assert.equal(rangoCriticidad({ severidad: 'BAJA' }), 1);
  assert.equal(rangoCriticidad({}), 0);
  assert.equal(rangoCriticidad({ tipoReporte: 'SEGURIDAD', riesgo: 'ALTO' }), 3);
  assert.equal(rangoCriticidad({ tipoReporte: 'SEGURIDAD', riesgo: 'BAJO' }), 1);
});

test('Seguridad: abiertas por riesgo y la más antigua primero; controladas al final por cierre (dd/mm/aa)', () => {
  const S = (id, o) => ({ id, tipoReporte: 'SEGURIDAD', estado: 'ABIERTO', riesgo: 'MEDIO', ...o });
  const l = [
    S('medio-nuevo', { fecha: '29/12/26' }), S('alto-nuevo', { riesgo: 'ALTO', fecha: '28/12/26' }),
    S('cerrada-vieja', { estado: 'CERRADO', fechaCierre: '01/12/26', fecha: '01/11/26' }), S('alto-viejo', { riesgo: 'ALTO', fecha: '01/12/26' }),
    S('bajo', { riesgo: 'BAJO', fecha: '01/10/26' }), S('cerrada-reciente', { estado: 'CERRADO', fechaCierre: '30/12/26', fecha: '20/12/26' })
  ];
  assert.deepEqual(ids(ordenarHallazgos(l)), ['alto-viejo', 'alto-nuevo', 'medio-nuevo', 'bajo', 'cerrada-reciente', 'cerrada-vieja']);
});

test('prioridad: abiertos por criticidad, luego el más antiguo; cerrados al final por cierre más reciente', () => {
  const lista = [
    H('medio-nuevo', { severidad: 'MEDIA', fechaDeteccion: '2026-12-29' }),
    H('cerrado-viejo', { estado: 'RESUELTO', severidad: 'CRITICA', fechaResuelto: '2026-11-01' }),
    H('critico-nuevo', { severidad: 'CRITICA', fechaDeteccion: '2026-12-27' }),
    H('bajo', { severidad: 'BAJA', fechaDeteccion: '2026-10-01' }),
    H('alto-viejo', { severidad: 'ALTA', fechaDeteccion: '2026-10-02' }),
    H('critico-viejo', { severidad: 'CRITICA', fechaDeteccion: '2026-12-10' }),
    H('cerrado-reciente', { estado: 'CERRADO', severidad: 'MEDIA', fechaResuelto: '2026-12-28' }),
    H('medio-viejo', { severidad: 'MEDIA', fechaDeteccion: '2026-11-01' }),
    H('alto-nuevo', { severidad: 'ALTA', fechaDeteccion: '2026-12-19' })
  ];
  assert.deepEqual(ids(ordenarHallazgos(lista)), [
    'critico-viejo', 'critico-nuevo', 'alto-viejo', 'alto-nuevo', 'medio-viejo', 'medio-nuevo', 'bajo',
    'cerrado-reciente', 'cerrado-viejo'
  ]);
});

test('prioridad: empates por equipo (orden natural) y luego id; sin fecha al final de su criticidad', () => {
  const lista = [
    H('b', { equipo: 'MH27204', severidad: 'ALTA', fechaDeteccion: '2026-12-01' }),
    H('sinfecha', { equipo: 'MH1000', severidad: 'ALTA', fechaDeteccion: '' }),
    H('a', { equipo: 'MH2704', severidad: 'ALTA', fechaDeteccion: '2026-12-01' }),
    H('a2', { equipo: 'MH2704', severidad: 'ALTA', fechaDeteccion: '2026-12-01' })
  ];
  assert.deepEqual(ids(ordenarHallazgos(lista, 'prioridad')), ['a', 'a2', 'b', 'sinfecha']);
  // es estable al reordenar la entrada
  assert.deepEqual(ids(ordenarHallazgos(lista.slice().reverse(), 'prioridad')), ['a', 'a2', 'b', 'sinfecha']);
});

test('cerrados sin fecha de cierre van al final de los cerrados; DESCARTADO cuenta como cerrado', () => {
  const lista = [
    H('c-sinfecha', { estado: 'RESUELTO', fechaResuelto: '' }),
    H('descartado', { estado: 'DESCARTADO', fechaResuelto: '2026-12-20' }),
    H('abierto', { severidad: 'MEDIA' })
  ];
  assert.deepEqual(ids(ordenarHallazgos(lista)), ['abierto', 'descartado', 'c-sinfecha']);
});

test('otros modos: recientes, antiguos, equipo y área; siempre abiertos antes que cerrados', () => {
  const lista = [
    H('x', { equipo: 'MH5501', area: 'AREA 55', creadoEn: 3, severidad: 'MEDIA' }),
    H('y', { equipo: 'MH2501', area: 'AREA 9', creadoEn: 1, severidad: 'CRITICA' }),
    H('z', { equipo: 'MH2704', area: 'AREA 52', creadoEn: 2, severidad: 'ALTA' }),
    H('cerr', { equipo: 'MH0001', area: 'AREA 1', creadoEn: 9, estado: 'RESUELTO', fechaResuelto: '2026-12-30' })
  ];
  assert.deepEqual(ids(ordenarHallazgos(lista, 'recientes')), ['x', 'z', 'y', 'cerr']);
  assert.deepEqual(ids(ordenarHallazgos(lista, 'antiguos')), ['y', 'z', 'x', 'cerr']);
  assert.deepEqual(ids(ordenarHallazgos(lista, 'equipo')), ['y', 'z', 'x', 'cerr']);
  assert.deepEqual(ids(ordenarHallazgos(lista, 'area')), ['y', 'z', 'x', 'cerr'], 'AREA 9 antes que AREA 52 (natural)');
  assert.equal(ordenarHallazgos(lista, 'nada').length, 4);
});

test('agrupar por área: grupos en orden de su abierto más urgente, con conteos', () => {
  const lista = [
    H('a1', { area: 'AREA 51', severidad: 'MEDIA' }),
    H('b1', { area: 'AREA 52', severidad: 'CRITICA' }),
    H('b2', { area: 'AREA 52', severidad: 'ALTA' }),
    H('b3', { area: 'AREA 52', estado: 'RESUELTO', fechaResuelto: '2026-12-20' }),
    H('c1', { area: 'AREA 54', estado: 'RESUELTO', fechaResuelto: '2026-12-21' })
  ];
  const g = agruparHallazgos(lista, 'area');
  assert.deepEqual(g.map((x) => x.clave), ['AREA 52', 'AREA 51', 'AREA 54']);
  assert.deepEqual(ids(g[0].items), ['b1', 'b2', 'b3']);
  assert.deepEqual([g[0].total, g[0].abiertos, g[0].criticos], [3, 2, 1]);
  assert.deepEqual([g[2].total, g[2].abiertos], [1, 0]);
});

test('agrupar por equipo y sin agrupar', () => {
  const lista = [H('1', { equipo: 'MH2704', severidad: 'MEDIA' }), H('2', { equipo: 'MH2501', severidad: 'ALTA' }), H('3', { equipo: 'MH2704', severidad: 'CRITICA' })];
  const g = agruparHallazgos(lista, 'equipo');
  assert.deepEqual(g.map((x) => [x.clave, ids(x.items)]), [['MH2704', ['3', '1']], ['MH2501', ['2']]]);
  const n = agruparHallazgos(lista, 'ninguno');
  assert.equal(n.length, 1);
  assert.deepEqual(ids(n[0].items), ['3', '2', '1']);
  assert.deepEqual(agruparHallazgos([], 'ninguno'), []);
});

test('estado visible y edad en días', () => {
  assert.equal(estadoVisible(H('a')), 'abierto');
  // «En seguimiento» se marca a mano; tener seguimientos escritos ya no basta (migración al leer)
  assert.equal(estadoVisible(H('a', { seguimientos: [{ fecha: '2026-12-20', nota: 'sigue igual' }] })), 'abierto');
  assert.equal(estadoVisible(H('a', { enSeguimiento: true })), 'seguimiento');
  assert.equal(estadoVisible(H('a', { enSeguimiento: true, estado: 'RESUELTO' })), 'cerrado');
  assert.equal(estadoVisible(H('a', { estado: 'SEGUIMIENTO' })), 'seguimiento');
  assert.equal(estadoVisible(H('a', { seguimientos: [{ fecha: '2026-12-20', nota: 'auto', auto: true }] })), 'abierto');
  assert.equal(estadoVisible(H('a', { estado: 'EN_SEGUIMIENTO' })), 'seguimiento');
  assert.equal(estadoVisible(H('a', { estado: 'RESUELTO' })), 'cerrado');
  assert.equal(edadDias(H('a', { fechaDeteccion: '2026-12-10' }), HOY), 21);
  assert.equal(edadDias(H('a', { estado: 'RESUELTO', fechaDeteccion: '2026-12-01', fechaResuelto: '2026-12-11' }), HOY), 10);
  assert.equal(edadDias(H('a', { fechaDeteccion: '' }), HOY), null);
  // Seguridad: fechas dd/mm/aa
  const seg = { tipoReporte: 'SEGURIDAD', estado: 'ABIERTO', fecha: '25/12/26' };
  assert.equal(edadDias(seg, HOY), 6);
  assert.equal(edadDias({ ...seg, estado: 'CERRADO', fechaCierre: '28/12/26' }, HOY), 3);
});

test('KPI y filtros rápidos', () => {
  const lista = [
    H('c', { severidad: 'CRITICA', fechaDeteccion: '2026-12-21' }),
    H('s', { severidad: 'MEDIA', fechaDeteccion: '2026-12-01', enSeguimiento: true, seguimientos: [{ nota: 'ok', fecha: '2026-12-15' }], proximoSeg: '2026-12-30' }),
    H('r1', { estado: 'RESUELTO', fechaResuelto: '2026-12-05' }),
    H('r2', { estado: 'RESUELTO', fechaResuelto: '2026-11-30' })
  ];
  assert.deepEqual(resumenKpis(lista, HOY), { abiertos: 2, criticosAbiertos: 1, enSeguimiento: 1, cerradosMes: 1, edadPromedio: 20 });
  assert.deepEqual(ids(lista.filter((f) => pasaFiltroKpi(f, 'ALL', HOY))), ['c', 's']);
  assert.deepEqual(ids(lista.filter((f) => pasaFiltroKpi(f, 'CRITICOS', HOY))), ['c']);
  assert.deepEqual(ids(lista.filter((f) => pasaFiltroKpi(f, 'SEGUIMIENTO', HOY))), ['s']);
  assert.deepEqual(ids(lista.filter((f) => pasaFiltroKpi(f, 'CERRADOS_MES', HOY))), ['r1']);
  assert.deepEqual(ids(lista.filter((f) => pasaFiltroKpi(f, 'SEGUIMIENTO_HOY', HOY))), ['s']);
});

test('orden y agrupación: URL manda sobre lo guardado; valores antiguos se traducen; URL limpia por defecto', () => {
  const alm = { getItem: (k) => ({ moncon_hallazgos_orden: 'recientes', moncon_hallazgos_agrupar: 'area' })[k] ?? null };
  assert.deepEqual(leerVistaGuardada('', alm), { orden: 'recientes', agrupar: 'area' });
  assert.deepEqual(leerVistaGuardada('?orden=equipo&agrupar=ninguno', alm), { orden: 'equipo', agrupar: 'ninguno' });
  assert.deepEqual(leerVistaGuardada('?orden=xx', null), { orden: 'prioridad', agrupar: 'ninguno' });
  assert.equal(normalizarModoOrden('CRITICIDAD'), 'prioridad');
  assert.equal(normalizarModoOrden('RECIENTES'), 'recientes');
  assert.equal(normalizarAgrupacion('EQUIPO'), 'equipo');
  assert.equal(escribirVistaEnUrl('?tab=seguridad', { orden: 'prioridad', agrupar: 'ninguno' }), '?tab=seguridad');
  assert.equal(escribirVistaEnUrl('?id=H1', { orden: 'antiguos', agrupar: 'equipo' }), '?id=H1&orden=antiguos&agrupar=equipo');
  assert.equal(escribirVistaEnUrl('?orden=area', {}), '');
  assert.equal(compararPrioridad(H('a', { severidad: 'CRITICA' }), H('b', { severidad: 'MEDIA' })) < 0, true);
});
