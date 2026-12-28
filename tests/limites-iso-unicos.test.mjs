// Auditoría 2026-12-26 #3: los límites ISO 20816 salen de UNA función
// (resolverLimitesVibracionEquipo / limitesVibracionEquipo) en el Centro 360°,
// el dictamen, la línea de tiempo y el nocturno.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { limitesVibracionEquipo, evaluarVibracionConLimites, evaluarVibracionIso, resolverLimitesVibracionEquipo } from '../js/umbrales-norma.js';
import { marcadoPagina } from './marcado-paginas.mjs';

const fichas = [
  { descripcion: 'Chancador primario' },
  { descripcion: 'Bomba de pulpa' },
  { tipo: 'Reductor planetario' },
  { grupoIso: '1', soporteIso: 'flexible' }
];

test('sin sobrescritura manual, los límites son los de la ficha del equipo', () => {
  for (const f of fichas) {
    const a = limitesVibracionEquipo(f, { grupo: 'auto', soporte: 'auto' });
    const b = resolverLimitesVibracionEquipo(f);
    assert.deepEqual([a.ab, a.bc, a.cd, a.grupo, a.soporte], [b.ab, b.bc, b.cd, b.grupo, b.soporte]);
    assert.equal(a.origen, 'ficha');
    // El Centro y la línea de tiempo dan la misma zona para el mismo valor.
    for (const v of [1, 2.9, 4.6, 5, 7.2, 8]) assert.equal(evaluarVibracionConLimites(v, a).nivel, evaluarVibracionIso(v, f).nivel);
  }
});

test('el selector manual solo sobrescribe grupo o soporte (valores antiguos group1/rigid incluidos)', () => {
  const m = limitesVibracionEquipo({ descripcion: 'Bomba' }, { grupo: 'group1', soporte: 'rigid' });
  assert.equal(m.cd, 7.1);
  assert.equal(m.origen, 'manual');
  const s = limitesVibracionEquipo({ descripcion: 'Chancador' }, { grupo: 'auto', soporte: 'flexible' });
  assert.equal(s.cd, 11.0);
  assert.equal(evaluarVibracionConLimites(null, s).nivel, 'SIN_DATO');
});

test('5,0 mm/s en un chancador: KPI del Centro y dictamen dicen zona C, no CRÍTICO fijo', () => {
  const lim = limitesVibracionEquipo({ descripcion: 'Chancador primario' });
  assert.equal(evaluarVibracionConLimites(5, lim).nivel, 'ALERTA');
  const src = fs.readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /maxVib\s*>\s*4\.5/, 'el KPI de vibración no debe usar 4,5 fijo');
  assert.doesNotMatch(src, /\|\|\s*'group1'/, 'el dictamen no debe partir en grupo 1 fijo');
  assert.match(src, /limitesIsoCentro\(asset\)/);
  // centro-operaciones.html (React + Tremor): la opción por defecto va en el defaultValue del <select>
  const html = marcadoPagina('centro-operaciones.html');
  assert.match(html, /<select defaultValue="auto" id="coIsoGroup"[\s\S]*?<option value="auto">ISO según ficha del equipo<\/option>/);
});
