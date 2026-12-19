// ============================================================================
// tests/pancha-etapa-def.test.mjs — Etapas D, E y F de Pancha Autónoma
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  esRutaProhibida,
  verificarPermisoEscritura,
  evaluarCambioNivel,
  construirEntradaAuditoria
} from '../js/pancha/autonomia.js';
import { crearRegistroMemoria, buscarMemoriaRelevante } from '../js/pancha/memoria.js';

test('Etapa D: bloquea siempre nodos prohibidos y respeta matriz N0-N4', () => {
  assert.equal(esRutaProhibida('usuarios/u1'), true);
  assert.equal(esRutaProhibida('/configuracion/sistema'), true);
  assert.equal(verificarPermisoEscritura({ nivelActual: 'N4', nivelRequerido: 'N1', ruta: 'login/x' }).permitido, false);
  assert.equal(verificarPermisoEscritura({ nivelActual: 'N1', nivelRequerido: 'N3', ruta: 'pancha/bandeja' }).permitido, false);
  assert.equal(verificarPermisoEscritura({ nivelActual: 'N3', nivelRequerido: 'N3', ruta: 'pancha/bandeja' }).requiereAprobacion, true);

  const sube = evaluarCambioNivel({ nivelActual: 'N2', aprobacionesSeguidas: 20 });
  assert.equal(sube.proponerSubida, true);
  assert.equal(sube.nivelPropuesto, 'N3');

  const baja = evaluarCambioNivel({ nivelActual: 'N3', rechazado: true });
  assert.equal(baja.nivelSiguiente, 'N2');

  const aud = construirEntradaAuditoria({ quien: 'pancha', que: 'borrador', antes: null, despues: { id: 1 }, nivel: 'N2' });
  assert.equal(aud.deshacerDisponible, true);
});

test('Etapa E: memoria guarda decisiones y recupera casos parecidos', () => {
  const m1 = crearRegistroMemoria({ mh: 'mh2712', accion: 'crear_hallazgo', decision: 'rechazado', motivo: 'Parada programada' });
  const m2 = crearRegistroMemoria({ mh: 'mh1001', accion: 'cerrar_aviso', decision: 'editado', motivo: 'Falta CTEC' });
  const rel = buscarMemoriaRelevante([m1, m2], { mh: 'MH2712', accion: 'hallazgo' });
  assert.equal(rel.length, 1);
  assert.equal(rel[0].mh, 'MH2712');
});

test('Etapa F: tests/pancha-eval.json tiene 30 preguntas reales', () => {
  const evalSet = JSON.parse(fs.readFileSync('tests/pancha-eval.json', 'utf8'));
  assert.equal(evalSet.length, 30);
  assert.ok(evalSet.every((c) => c.pregunta && c.herramientaEsperada));
});
