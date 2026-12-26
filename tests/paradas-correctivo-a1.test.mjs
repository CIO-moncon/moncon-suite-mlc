// Auditoría 2026-12-26 #12: "CORREA" en la descripción no es un correctivo A1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { construirAlcanceParada } from '../js/paradas-core.js';

const orden = (o) => construirAlcanceParada({ sapOrdenes: [{ tagEquipo: 'MH2704', estadoSAP: 'ABIE', orden: '1', ...o }] });

test('preventivo PM02 de cambio de correa no entra como correctivo A1', () => {
  assert.equal(orden({ claseOrden: 'PM02', tipoOrden: 'PREVENTIVO', descripcion: 'Cambio de CORREA transportadora' }).length, 0);
  assert.equal(orden({ claseOrden: 'PM02', descripcion: 'Revisión CORRIENTE motor y CORROSIÓN base' }).length, 0);
});

test('A1, A2 y CORRECTIVO por clase/tipo/prioridad sí entran', () => {
  assert.equal(orden({ claseOrden: 'A1', descripcion: 'x' })[0].modoFalla, 'Correctivo programado (A1)');
  assert.equal(orden({ tipoOrden: 'Correctivo', descripcion: 'x' })[0].modoFalla, 'Correctivo programado (A1)');
  assert.equal(orden({ prioridad: 'A2', descripcion: 'x' })[0].modoFalla, 'Correctivo urgente (A2)');
});
