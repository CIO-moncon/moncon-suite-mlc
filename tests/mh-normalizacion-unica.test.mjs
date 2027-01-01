// Una sola normalización de MH (equipos-maestro.normalizarMh, la regla estricta de
// Dynamox): «MH-2704», «mh 2704», «2704» y «MH2704 - Correa» son el mismo equipo
// en el índice, Paradas, Seguimientos, la bitácora SAP, el portal y el Centro 360°.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizarMh, normalizarCodigoMh } from '../js/equipos-maestro.js';
import { normalizarCodigoEquipo } from '../js/dynamox-core.js';
import { mhValido } from '../js/seguimientos-core.js';
import { construirCrucePerspective } from '../js/cruce-perspective.js';

const VARIANTES = ['MH2704', 'mh2704', ' MH 2704 ', 'MH-2704', 'MH_2704', 'mh.2704', '2704', 'MH2704 - Correa'];

test('normalizarMh: todas las variantes dan el mismo MH; lo que no es MH da vacío', () => {
  for (const v of VARIANTES) {
    assert.equal(normalizarMh(v), 'MH2704', v);
    assert.equal(normalizarCodigoMh(v), 'MH2704', `normalizarCodigoMh ${v}`);
    assert.equal(normalizarCodigoEquipo(v), 'MH2704', `dynamox ${v}`);
  }
  assert.equal(normalizarMh('MH2712A'), 'MH2712A');
  assert.equal(normalizarMh('MH2712AB'), 'MH2712');
  for (const v of ['AR52', '', null, undefined, 'MH12', 'ABC']) assert.equal(normalizarMh(v), '', String(v));
});

test('Seguimientos y el cruce usan la misma regla (y lo que no es MH queda como antes)', () => {
  for (const v of VARIANTES) assert.equal(mhValido(v), 'MH2704', v);
  const { filas } = construirCrucePerspective({ ciclos: [{ mh: 'MH-2704', estado: 'OK' }], sap: [], dynamox: [] });
  assert.ok(filas.some((f) => f.mh === 'MH2704'), JSON.stringify(filas));
});

test('ningún módulo del cruce del equipo vuelve a normalizar el MH a mano', () => {
  const reglas = {
    'seguimientos-core': /const mhDe = \(v\) => normalizarMh\(v\)/,
    'paradas-core': /const normMh = \(v\) => normalizarMh\(v\)/,
    'bitacora-sap-core': /const mhDe = \(h\) => normalizarMh\(/,
    'cruce-perspective': /return normalizarMh\(raw\)/,
    'fichas-equipo': /const normMh = \(v\) => normalizarMh\(v\)/,
    'informe-mensual': /normalizarMh\(h\.equipo/
  };
  for (const [a, re] of Object.entries(reglas)) assert.match(fs.readFileSync(new URL(`../js/${a}.js`, import.meta.url), 'utf8'), re, a);
  const dyn = fs.readFileSync(new URL('../js/dynamox-core.js', import.meta.url), 'utf8');
  assert.doesNotMatch(dyn, /export function normalizarCodigoEquipo/);
});
