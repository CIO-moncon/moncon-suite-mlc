// ============================================================================
// Buscador "Hoja de Vida 360°" del portal (ETAPA ALTA #10)
// ----------------------------------------------------------------------------
// Causa raíz: tras la optimización de ancho de banda el portal solo escucha
// equipos_resumen_v1, pero el buscador filtraba activos_criticos / ciclos /
// hallazgos en memoria (vacíos) y comparaba el texto tal cual. Resultado:
// MH2712, 2712 o 5101 no devolvían nada.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  normalizarConsultaEquipo,
  construirIndiceEquipos,
  buscarEquipos,
  urlCentro360
} from '../js/buscador-equipos.js';
import { CONFIG_PLANTA } from '../js/config-planta.js';

const indice = () => construirIndiceEquipos({
  equiposResumen: { MH27306: { mh: 'MH27306' }, x: { mh: 'MH-2712', area: 'AREA 52' }, _meta: {} },
  catalogo: CONFIG_PLANTA.areaPorEquipo
});

test('normaliza la consulta: MH2712, mh-2712, 2712 y textos', () => {
  assert.deepEqual(normalizarConsultaEquipo('MH2712'), { mh: 'MH2712', numero: '2712', texto: 'MH2712' });
  assert.deepEqual(normalizarConsultaEquipo(' mh-2712 '), { mh: 'MH2712', numero: '2712', texto: 'MH2712' });
  assert.deepEqual(normalizarConsultaEquipo('2712'), { mh: 'MH2712', numero: '2712', texto: 'MH2712' });
  assert.deepEqual(normalizarConsultaEquipo('5101'), { mh: 'MH5101', numero: '5101', texto: 'MH5101' });
  assert.deepEqual(normalizarConsultaEquipo('27'), { mh: '', numero: '27', texto: '27' });
  assert.deepEqual(normalizarConsultaEquipo('MH27'), { mh: '', numero: '27', texto: 'MH27' });
  assert.deepEqual(normalizarConsultaEquipo('Área 52'), { mh: '', numero: '', texto: 'AREA 52' });
});

test('MH2712, 2712 y MH-2712 responden con MH2712 primero', () => {
  const idx = indice();
  for (const q of ['MH2712', '2712', 'MH-2712', 'mh 2712']) {
    const r = buscarEquipos(idx, q);
    assert.ok(r.length > 0, q);
    assert.equal(r[0].mh, 'MH2712', q);
    assert.equal(r[0].area, 'AREA 52', q);
    assert.equal(r[0].enIndice, true, q);
  }
});

test('5101 responde aunque no esté en el índice (se ofrece abrir su Centro 360°)', () => {
  const r = buscarEquipos(indice(), '5101');
  assert.deepEqual(r.map((x) => [x.mh, x.enIndice]), [['MH5101', false]]);
});

test('prefijos de número y búsqueda por área', () => {
  const idx = indice();
  const r27 = buscarEquipos(idx, '27', 50);
  assert.ok(r27.length > 5);
  assert.ok(r27.every((x) => x.mh.startsWith('MH27')));
  assert.ok(buscarEquipos(idx, 'MH273', 50).some((x) => x.mh === 'MH27306'));
  assert.ok(buscarEquipos(idx, 'area 52', 50).some((x) => x.mh === 'MH2712'));
  assert.deepEqual(buscarEquipos(idx, 'x'), []);
  assert.deepEqual(buscarEquipos(null, '2712').map((x) => x.mh), ['MH2712']);
});

test('navega al Centro 360° del equipo con el código normalizado', () => {
  assert.equal(urlCentro360('2712'), './centro-operaciones.html?mh=MH2712');
  assert.equal(urlCentro360('MH-27306'), './centro-operaciones.html?mh=MH27306');
  assert.equal(urlCentro360('hola'), '');
});

test('el portal usa el índice, es un combobox accesible y MiniSearch es MIT local', () => {
  const src = fs.readFileSync(new URL('../js/portal-moncon-pro.js', import.meta.url), 'utf8');
  // velocidad 2: MiniSearch se descarga al enfocar o tocar el buscador (import dinámico)
  assert.match(src, /import\('\.\/buscador-equipos\.js\?v=/);
  assert.doesNotMatch(src, /from '\.\/buscador-equipos\.js/);
  assert.match(src, /addEventListener\('focus', \(\) => \{ cargarBuscador\(\)/);
  assert.match(src, /role="combobox"/);
  assert.match(src, /aria-activedescendant/);
  for (const k of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) assert.ok(src.includes(`'${k}'`), k);
  assert.match(src, /window\.location\.href = url/);
  const vendor = fs.readFileSync(new URL('../js/vendor/minisearch.js', import.meta.url), 'utf8');
  assert.match(vendor.slice(0, 800), /MIT/);
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /portal-moncon-pro\.js\?v=\d{4}-\d{2}-\d{2}[a-z]/);
});
