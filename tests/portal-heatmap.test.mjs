import test from 'node:test';
import assert from 'node:assert/strict';
import {
  construirMatrizHeatmap,
  diagnosticarVacio,
  resumenAFilasCiclo,
  resolverAreaEquipo
} from '../js/portal-heatmap-core.js';
import { CONFIG_PLANTA } from '../js/config-planta.js';
import { ultimasSemanasPms, calcularSemanaPms } from '../js/semana-pms.js';

const HOY = '2026-12-20';
const semanas = ultimasSemanasPms(8, HOY);
const [mhCatalogo, areaCatalogo] = Object.entries(CONFIG_PLANTA.areaPorEquipo)[0];

test('equipos_resumen_v1 sin `area` ni DENTRO_CICLO igual pinta la celda (área por MH)', () => {
  const resumen = {
    [mhCatalogo]: { mh: mhCatalogo, ultimaMedicion: '2026-12-15', estadoCiclo: 'FUERA_CICLO', actualizadoEn: 1 }
  };
  const filas = resumenAFilasCiclo(resumen);
  assert.equal(filas[0].r, 1);
  const { cells, stats } = construirMatrizHeatmap({ semanas, ciclos: filas });
  assert.equal(stats.enMapa, 1);
  assert.equal(stats.sinArea, 0);
  const sem = calcularSemanaPms('2026-12-15').code;
  const area = resolverAreaEquipo(mhCatalogo, {});
  assert.ok(area, `área de catálogo para ${mhCatalogo} (${areaCatalogo})`);
  assert.ok(cells.get(`${area}|${sem}`).has(mhCatalogo));
  assert.equal(diagnosticarVacio({ cells, stats, semanas }), null);
});

test('activos aporta el área y registros de ciclo dan varias semanas', () => {
  const activos = { MH9901: { area: 'AR52', criticidad: 'NORMAL' } };
  const ciclos = [
    { e: 'MH9901', r: 1, fe: '2026-12-01', ac: 'Medición de vibraciones' },
    { e: 'MH9901', r: 1, fe: '2026-12-15', ac: 'Medición de vibraciones' },
    { e: 'MH9901', r: 0, fe: '', fp: '2026-12-08' }
  ];
  const { cells } = construirMatrizHeatmap({ semanas, ciclos, activos });
  assert.equal(cells.size, 2);
  assert.ok(cells.has(`AREA 52|${calcularSemanaPms('2026-12-01').code}`));
});

test('hallazgo ALERTA domina la celda y genera alarma', () => {
  const activos = { MH9901: { area: 'AREA 52' } };
  const hallazgos = { h1: { equipo: 'MH9901', criticidad: 'ALTA', fecha: '2026-12-16', descripcion: 'Desbalance' } };
  const ciclos = [{ e: 'MH9901', r: 1, fe: '2026-12-15' }];
  const { cells, eventosAlarmas } = construirMatrizHeatmap({ semanas, ciclos, hallazgos, activos });
  const cell = cells.get(`AREA 52|${calcularSemanaPms('2026-12-16').code}`);
  assert.notEqual(cell.get('MH9901').nivel, 'NORMAL');
  assert.equal(eventosAlarmas.length, 1);
});

test('estado vacío con razón: sin datos, fuera de rango, filtro y sin conexión', () => {
  const vacio = construirMatrizHeatmap({ semanas, ciclos: [] });
  assert.match(diagnosticarVacio({ ...vacio, semanas }).titulo, /Sin mediciones/);

  const viejo = construirMatrizHeatmap({ semanas, ciclos: [{ e: mhCatalogo, r: 1, fe: '2025-01-10' }] });
  assert.equal(viejo.stats.fueraDeRango, 1);
  assert.match(diagnosticarVacio({ ...viejo, semanas }).detalle, /anterior a/);

  const filtro = construirMatrizHeatmap({ semanas, ciclos: [{ e: mhCatalogo, r: 1, fe: '2026-12-15' }], filtroTecnica: 'ACEITE' });
  assert.match(diagnosticarVacio({ ...filtro, semanas, filtroTecnica: 'ACEITE' }).titulo, /aceite/);

  const sinArea = construirMatrizHeatmap({ semanas, ciclos: [{ e: 'MH99999', r: 1, fe: '2026-12-15' }] });
  assert.match(diagnosticarVacio({ ...sinArea, semanas }).titulo, /sin área/);

  assert.match(diagnosticarVacio({ cells: new Map(), semanas, datosRecibidos: false }).titulo, /No llegaron/);
});

test('descarta áreas basura/genéricas y resuelve equipos MH desde catálogo oficial', () => {
  const activos = {
    MH3472: { area: 'TAM. MAGNETICO 1° MH3472', criticidad: 'NORMAL' },
    MH99998: { area: 'INVALID DATE', criticidad: 'NORMAL' }
  };
  assert.equal(resolverAreaEquipo('MH3472', activos), 'AREA 82');
  assert.equal(resolverAreaEquipo('MH99998', activos, 'PLANTA'), '');

  const ciclos = [
    { e: 'MH3472', r: 1, fe: '2026-12-15', a: 'TAM. MAGNETICO 1° MH3472' },
    { e: 'MH99998', r: 1, fe: '2026-12-15', a: 'STACKER PILA DE RECHAZOS SIN VALOR' }
  ];
  const { areas, cells, stats } = construirMatrizHeatmap({ semanas, ciclos, activos });
  assert.equal(areas.includes('INVALID DATE'), false);
  assert.equal(areas.includes('PLANTA'), false);
  assert.equal(areas.includes('STACKER PILA DE RECHAZOS SIN VALOR'), false);
  assert.equal(areas.includes('TAM. MAGNETICO 1° MH3472'), false);
  assert.ok(areas.includes('AREA 82'));
  assert.equal(stats.enMapa, 1);
  assert.equal(stats.sinArea, 1);
  assert.ok(cells.has(`AREA 82|${calcularSemanaPms('2026-12-15').code}`));
});
