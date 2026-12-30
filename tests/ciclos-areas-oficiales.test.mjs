import test from 'node:test';
import assert from 'node:assert/strict';
import {
  esAreaOficialPlanta,
  resolverAreaRealEquipo,
  obtenerCatalogoAreas
} from '../js/config-planta.js';
import { calcularAvanceCiclosPorArea } from '../js/ciclos-indice.js';

test('esAreaOficialPlanta solo acepta áreas oficiales de planta y rechaza basura/equipos', () => {
  for (const ok of ['AREA 49', 'AREA 50', 'AREA 51', 'AREA 52', 'AREA 53', 'AREA 54', 'AREA 55', 'AREA 61', 'AREA 82', 'AREA 84', 'SSEE', 'LINEA ELECTRICA', 'AR52']) {
    assert.equal(esAreaOficialPlanta(ok), true, `${ok} debería ser área oficial`);
  }
  for (const bad of ['', 'PLANTA', 'INVALID DATE', 'STACKER PILA DE RECHAZOS SIN VALOR', 'TAM. MAGNETICO 1° MH3472', 'SIN ÁREA', '2026-12-30']) {
    assert.equal(esAreaOficialPlanta(bad), false, `${bad} NO debería ser área oficial`);
  }
});

test('resolverAreaRealEquipo y obtenerCatalogoAreas excluyen textos basura y recuperan AREA 82 para MH3472', () => {
  const activos = {
    MH3472: { area: 'TAM. MAGNETICO 1° MH3472' },
    MH3481: { area: 'TAM. MAGNETICO 2° MH3481' },
    MH99998: { area: 'INVALID DATE' },
    MH99997: { area: 'STACKER PILA DE RECHAZOS SIN VALOR' }
  };
  assert.equal(resolverAreaRealEquipo('MH3472', 'TAM. MAGNETICO 1° MH3472', activos), 'AREA 82');
  assert.equal(resolverAreaRealEquipo('MH3481', 'TAM. MAGNETICO 2° MH3481', activos), 'AREA 82');

  const catalogo = obtenerCatalogoAreas(activos, ['INVALID DATE', 'PLANTA', 'STACKER PILA DE RECHAZOS SIN VALOR', 'TAM. MAGNETICO 1° MH3472']);
  const codigos = catalogo.map((c) => c.codigo);
  assert.ok(codigos.includes('AREA 82'));
  assert.equal(codigos.includes('PLANTA'), false);
  assert.equal(codigos.includes('INVALID DATE'), false);
  assert.equal(codigos.includes('STACKER PILA DE RECHAZOS SIN VALOR'), false);
  assert.equal(codigos.includes('TAM. MAGNETICO 1° MH3472'), false);
});

test('calcularAvanceCiclosPorArea solo emite tarjetas de áreas oficiales', () => {
  const activos = {
    MH3472: { area: 'TAM. MAGNETICO 1° MH3472' },
    MH99998: { area: 'INVALID DATE' }
  };
  const lista = [
    { equipo: 'MH3472', area: 'TAM. MAGNETICO 1° MH3472', estadoCicloActual: 'MEDIDO_EN_CICLO', status: 'AL_DIA' },
    { equipo: 'MH99998', area: 'INVALID DATE', estadoCicloActual: 'PENDIENTE_EN_CICLO', status: 'VENCIDO' },
    { equipo: 'MH99997', area: 'PLANTA', estadoCicloActual: 'PENDIENTE_EN_CICLO', status: 'VENCIDO' },
    { equipo: 'MH99996', area: 'STACKER PILA DE RECHAZOS SIN VALOR', estadoCicloActual: 'MEDIDO_EN_CICLO', status: 'AL_DIA' }
  ];
  const cards = calcularAvanceCiclosPorArea(lista, activos);
  const nombres = cards.map((c) => c.area);
  assert.deepEqual(nombres, ['AREA 82']);
  assert.equal(cards[0].total, 1);
  assert.equal(cards[0].medidos, 1);
});
