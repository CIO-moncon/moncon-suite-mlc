import test from 'node:test';
import assert from 'node:assert/strict';
import { RODAMIENTOS, TIPOS_RODAMIENTO } from '../js/biblioteca-rodamientos-datos.js';
import { buscarEnFilas, frecuenciasA, normalizarDesignacion, fichaEquipo } from '../js/biblioteca-componentes.js';
import { calcularFrecuenciasRodamiento } from '../js/espectros-frecuencias.js';

test('biblioteca: 6205 sale del catálogo NTN con 9 bolas y BPFO 3,59', () => {
  const [r] = buscarEnFilas(RODAMIENTOS, 'SKF 6205-2RS C3', TIPOS_RODAMIENTO, 1);
  assert.equal(r.designacion, '6205');
  assert.equal(r.elementos, 9);
  assert.equal(r.factores.bpfo, 3.59);
});

test('biblioteca: los factores del catálogo cuadran con la geometría', () => {
  for (const fila of RODAMIENTOS.slice(0, 300)) {
    const [, , n, bd, pd, ang, bpfo] = fila;
    const f = calcularFrecuenciasRodamiento({ rpm: 60, nBolillos: n, bd, pd, anguloDeg: ang });
    assert.ok(Math.abs(f.bpfo - bpfo) < 0.06, `${fila[0]}: ${f.bpfo} vs ${bpfo}`);
  }
});

test('biblioteca: normaliza sufijos y busca esféricos sin letra final', () => {
  assert.equal(normalizarDesignacion('22220 EK'), '22220');
  const res = buscarEnFilas(RODAMIENTOS, '22220EK', TIPOS_RODAMIENTO, 3);
  assert.ok(res.length > 0 && res[0].designacion.startsWith('22220'));
});

test('biblioteca: frecuencias en Hz y ficha de reductor con GMF', () => {
  const [r] = buscarEnFilas(RODAMIENTOS, '6205', TIPOS_RODAMIENTO, 1);
  const f = frecuenciasA(r, 1500);
  assert.ok(Math.abs(f.BPFO.hz - 89.75) < 0.01);
  const ficha = fichaEquipo({ tipo: 'reductores', rpm: 1500, dientes: 20, rodamientos: [r] });
  assert.equal(ficha.extras[0].hz, 500);
  assert.ok(ficha.rodamientos[0].fallasTipo.fallas.length > 0);
});

test('biblioteca: cónicos e insertos UC, con aproximación marcada', async () => {
  const { CONICOS, INSERTOS_UC } = await import('../js/biblioteca-rodamientos-dimensiones.js');
  const { buscarTodo, factoresDesdeGeometria } = await import('../js/biblioteca-componentes.js');
  const cat = { filas: RODAMIENTOS, tipos: TIPOS_RODAMIENTO, conicos: CONICOS, insertos: INSERTOS_UC };
  const [con] = buscarTodo(cat, 'NTN 4T-32216U', 1);
  assert.equal(con.designacion, '32216');
  assert.equal(con.factores, null);
  assert.deepEqual([con.medidas.d, con.medidas.D], [80, 140]);
  const [uc] = buscarTodo(cat, 'UCP208', 1);
  assert.equal(uc.designacion, 'UC208');
  assert.equal(uc.aproximadoDe, '6208');
  const f = factoresDesdeGeometria({ elementos: 9, diametroElemento: 7.94, diametroPrimitivo: 39.04 });
  assert.ok(Math.abs(f.bpfo - 3.585) < 0.01);
});
