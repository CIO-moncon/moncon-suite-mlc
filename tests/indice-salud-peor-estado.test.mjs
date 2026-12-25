import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularIndiceSaludEquipo, indiceLineaPlanta } from '../js/indice-salud.js';

test('el peor estado manda: una técnica CRITICO deja el equipo en banda CRITICO', () => {
  const r = calcularIndiceSaludEquipo({ nivelVibracion: 'CRITICO' });
  assert.equal(r.banda, 'CRITICO');
  assert.ok(r.score <= 49);
  assert.equal(r.limitante, 'Vibraciones');
  assert.equal(r.indice, r.score);
});

test('aceite en ALERTA no baja de banda ALERTA aunque lo demás esté normal', () => {
  const r = calcularIndiceSaludEquipo({ nivelVibracion: 'NORMAL', nivelAceite: 'ALERTA' });
  assert.equal(r.banda, 'ALERTA');
  assert.equal(r.limitante, 'Aceite');
});

test('hallazgo crítico abierto manda; resuelto no', () => {
  assert.equal(calcularIndiceSaludEquipo({ hallazgosAbiertos: [{ estado: 'ACTIVO', severidad: 'CRITICA' }] }).banda, 'CRITICO');
  assert.equal(calcularIndiceSaludEquipo({ hallazgosAbiertos: [{ estado: 'RESUELTO', severidad: 'CRITICA' }] }).banda, 'SALUDABLE');
});

test('sin datos queda saludable y sin limitante', () => {
  const r = calcularIndiceSaludEquipo({});
  assert.equal(r.score, 100);
  assert.equal(r.limitante, '');
});

test('planta lineal: el índice de la línea es el del peor equipo', () => {
  const l = indiceLineaPlanta([{ mh: 'MH1', score: 95, banda: 'SALUDABLE' }, { mh: 'MH2', score: 40, banda: 'CRITICO' }, { mh: 'MH3', score: 80, banda: 'PRECAUCION' }]);
  assert.equal(l.score, 40);
  assert.equal(l.banda, 'CRITICO');
  assert.deepEqual(l.limitantes, ['MH2']);
  assert.equal(l.porBanda.CRITICO, 1);
  assert.equal(indiceLineaPlanta([]).banda, 'SIN_DATO');
});
