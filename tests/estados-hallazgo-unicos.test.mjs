// Auditoría 2026-12-26 #8: una sola definición de "hallazgo cerrado" para toda la suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { esHallazgoAbierto, esHallazgoResuelto, ESTADOS_HALLAZGO_CERRADOS } from '../js/umbrales-norma.js';
import { calcularIndiceSaludEquipo } from '../js/indice-salud.js';
import { construirAlcanceParada } from '../js/paradas-core.js';
import { construirLineaTiempo } from '../js/linea-tiempo-equipo.js';
import { calcularBadActors } from '../js/confiabilidad-core.js';

test('estados cerrados: masculino, femenino, tildes y sinónimos', () => {
  for (const e of ['RESUELTO', 'resuelta', 'Cerrado', 'MITIGADO', 'DESCARTADO', 'Atendido', 'EJECUTADO', 'normalizada']) {
    assert.equal(esHallazgoAbierto({ estado: e }), false, e);
  }
  for (const e of ['ACTIVO', '', 'EN SEGUIMIENTO', 'PENDIENTE']) assert.equal(esHallazgoAbierto({ estado: e }), true, e);
  assert.equal(esHallazgoResuelto({ estado: 'DESCARTADO' }), false);
  assert.equal(esHallazgoResuelto({ estado: 'MITIGADO' }), true);
  assert.ok(ESTADOS_HALLAZGO_CERRADOS.includes('MITIGADO'));
});

test('un CRÍTICO DESCARTADO o MITIGADO es cerrado en índice, Paradas, línea de tiempo y Confiabilidad', () => {
  for (const estado of ['DESCARTADO', 'MITIGADO']) {
    const h = { id: 'h', equipo: 'MH2704', severidad: 'CRITICA', estado, fecha: '2026-12-01' };
    assert.equal(calcularIndiceSaludEquipo({ hallazgosAbiertos: [h] }).indice, 100, estado);
    assert.equal(construirAlcanceParada({ hallazgos: [h] }).length, 0, estado);
    const ev = construirLineaTiempo({ hallazgos: [h] }).find((x) => x.tipo === 'Hallazgo');
    assert.ok(ev && ev.nivel !== 'CRITICO', estado);
    assert.equal(calcularBadActors([h]).topEquipos[0].activos, 0, estado);
  }
});

test('ningún módulo vuelve a definir su propia lista de cerrados', () => {
  const archivos = ['hallazgos', 'paradas-core', 'linea-tiempo-equipo', 'informe-mensual', 'equipos-maestro', 'confiabilidad-core', 'portal-moncon-pro', 'indice-salud', 'portal-heatmap-core', 'mapa-planta'];
  for (const a of archivos) {
    const src = fs.readFileSync(new URL(`../js/${a}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\[\s*'RESUELTO',\s*'CERRADO'|st(ado)? === 'RESUELTO' \|\||st !== 'RESUELTO'|CLOSED_STATES|est === 'RESUELTO'/, a);
  }
  const centro = fs.readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8');
  assert.match(centro, /const activeHall = hallazgos\.filter\(\(h\) => esHallazgoAbierto\(h\)\)/);
  // El PDF de Centro 360° tampoco tiene su propia lista (antes un MITIGADO o DESCARTADO salía en amarillo).
  assert.doesNotMatch(centro, /cerrad\|normaliz\|resuelt/);
});
