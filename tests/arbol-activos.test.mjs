import test from 'node:test';
import assert from 'node:assert/strict';
import { construirArbol, filtrarArbol, nivelDeTexto } from '../js/arbol-activos-core.js';

test('árbol: agrupa por área, peor estado sube por la rama', () => {
  const activos = {
    MH2704: { area: 'AR52', descripcion: 'Correa 2704', criticidad: 'ALERTA', componentes: [{ nombre: 'Reductor', estado: 'CRITICO' }, 'Motor'] },
    MH2501: { area: 'AREA 51', criticidad: 'NORMAL' }
  };
  const resumen = { MH2704: { mh: 'MH2704', ultimaMedicion: '2026-12-20' }, MH9999: { mh: 'MH9999', area: 'AREA 51', ultimoNivel: 'CRITICO' } };
  const a = construirArbol({ activos, resumen, faena: 'MLC' });
  assert.equal(a.totalEquipos, 3);
  const a52 = a.areas.find((g) => g.area === 'AREA 52');
  assert.ok(a52);
  assert.equal(a52.equipos[0].componentes.length, 2);
  assert.equal(a52.equipos[0].ultimaMedicion, '2026-12-20');
  const a51 = a.areas.find((g) => g.area === 'AREA 51');
  assert.equal(a51.nivel, 'CRITICO');
  assert.equal(a51.equipos[0].mh, 'MH9999');
  assert.equal(a.nivel, 'CRITICO');
});

test('árbol: filtro por componente', () => {
  const a = construirArbol({ activos: { MH1: { area: 'AREA 51', componentes: ['Reductor'] }, MH2: { area: 'AREA 51' } } });
  const f = filtrarArbol(a, 'reduc');
  assert.deepEqual(f.areas[0].equipos.map((e) => e.mh), ['MH1']);
});

test('nivelDeTexto', () => {
  assert.equal(nivelDeTexto('Insatisfactorio'), 'ALERTA');
  assert.equal(nivelDeTexto('satisfactorio'), 'PRECAUCION');
  assert.equal(nivelDeTexto('Crítico'), 'CRITICO');
  assert.equal(nivelDeTexto(''), 'SIN_DATO');
});
