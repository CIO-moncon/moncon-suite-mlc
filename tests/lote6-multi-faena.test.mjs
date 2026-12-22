// ============================================================================
// tests/lote6-multi-faena.test.mjs — Verificación Arquitectura Multi-Faena
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FAENAS_REGISTRO,
  esCodigoEquipoValido,
  normalizarCodigoEquipoFaena,
  tenantPath,
  tenantCacheKey,
  esModuloActivo,
  obtenerUbicacionFaena,
  obtenerCatalogoProblemas
} from '../js/faena-context.js';
import { FAENA_MLC } from '../js/faenas/mlc.js';
import { FAENA_DEMO } from '../js/faenas/plantilla-nueva-faena.js';

test('Multi-faena MLC: mantiene compatibilidad 100 % con raíz RTDB y códigos MH', () => {
  assert.equal(FAENAS_REGISTRO.mlc.id, 'mlc');
  assert.equal(esCodigoEquipoValido('MH2704', FAENA_MLC), true);
  assert.equal(esCodigoEquipoValido('EQ-101', FAENA_MLC), false);
  assert.equal(normalizarCodigoEquipoFaena('2704', FAENA_MLC), 'MH2704');
  assert.equal(tenantPath('activos_criticos', FAENA_MLC), 'activos_criticos');
  assert.equal(tenantCacheKey('rtdb_activos_criticos', FAENA_MLC), 'rtdb_activos_criticos');
  assert.equal(esModuloActivo('dynamox', FAENA_MLC), true);
  assert.ok(Object.keys(FAENA_MLC.areaPorEquipo).length > 200);
});

test('Multi-faena DEMO: valida códigos propios, aísla RTDB/caché y filtra módulos', () => {
  assert.equal(esCodigoEquipoValido('EQ-101', FAENA_DEMO), true);
  assert.equal(esCodigoEquipoValido('MH2704', FAENA_DEMO), false);
  assert.equal(normalizarCodigoEquipoFaena('101', FAENA_DEMO), 'EQ-101');
  assert.equal(tenantPath('activos_criticos', FAENA_DEMO), 'faenas/faena-demo/activos_criticos');
  assert.equal(tenantPath('faenas/faena-demo/activos_criticos', FAENA_DEMO), 'faenas/faena-demo/activos_criticos');
  assert.equal(tenantCacheKey('rtdb_activos_criticos', FAENA_DEMO), 'faena-demo::rtdb_activos_criticos');
  assert.equal(esModuloActivo('dynamox', FAENA_DEMO), false);
  assert.equal(esModuloActivo('control-sap', FAENA_DEMO), false);
  assert.equal(esModuloActivo('ciclos', FAENA_DEMO), true);
  const ubi = obtenerUbicacionFaena(FAENA_DEMO);
  assert.equal(ubi.ciudad, 'Antofagasta');
});

test('Multi-faena DEMO: catálogo de problemas sin referencias a MLC ni MH', () => {
  const probs = obtenerCatalogoProblemas(FAENA_DEMO);
  assert.ok(probs.length >= 3);
  const serial = JSON.stringify(FAENA_DEMO);
  assert.ok(!/Los Colorados/i.test(serial), 'FAENA_DEMO no debe mencionar Los Colorados');
  assert.ok(!/\bMH\d{3,}/.test(serial), 'FAENA_DEMO no debe contener equipos MH');
});

test('Módulos core desacoplados del hardcode de MLC y documentación presente', () => {
  const auth = fs.readFileSync('js/auth.js', 'utf8');
  assert.ok(!auth.includes('Mina Los Colorados'), 'auth.js debe leer planta desde CONFIG_PLANTA.identidad');
  assert.ok(!auth.includes('@ndtcpf\\.cl$'), 'auth.js debe validar dominioCorreo dinámicamente');
  const clima = fs.readFileSync('js/portal-clima-reloj.js', 'utf8');
  assert.ok(!clima.includes('-28.29') && !clima.includes('-70.82'), 'portal-clima-reloj.js debe usar ubicacion de faena');
  const guia = fs.readFileSync('docs/multi-faena-guia.md', 'utf8');
  assert.ok(guia.includes('Plan Spark') && guia.includes('faenas/{faenaId}'));
});
