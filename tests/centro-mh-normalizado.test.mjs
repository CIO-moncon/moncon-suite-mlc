// Auditoría 2026-12-26 #17: Centro 360° normaliza el MH de hallazgos y órdenes SAP
// (" mh 2704", "MH-2704" escritos por terreno o agentes son el mismo equipo).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizarCodigoEquipo } from '../js/dynamox-core.js';

test('variantes de escritura del MH dan el mismo código', () => {
  for (const v of [' mh 2704', 'MH-2704', 'mh2704 ', 'MH2704']) assert.equal(normalizarCodigoEquipo(v), 'MH2704', v);
});

test('Centro 360° compara hallazgos y órdenes SAP con el código normalizado', () => {
  const src = (fs.readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../js/centro-360-core.js', import.meta.url), 'utf8'));
  assert.doesNotMatch(src, /\.toUpperCase\(\) === mh\b/);
  assert.equal((src.match(/normalizarCodigoEquipo\(h\.equipo \|\| h\.tag\) === mh/g) || []).length, 2);
});
