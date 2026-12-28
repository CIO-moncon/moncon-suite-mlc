import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  esEquipoEnSeguimientoCiclo,
  prioridadSeguimientoCiclo,
  construirPanelSeguimientos,
  formatearWhatsappSeguimientos,
  construirFilasCsvSeguimientos
} from '../js/ciclos-seguimientos-core.js';

const EQUIPOS_BASE = [
  { equipo: 'MH2701', area: 'AREA 52', cycleDays: 28, findingCount: 0, status: 'ALDIA', daysRemaining: 12, isStandBy: false, lastDate: '2026-12-10' },
  { equipo: 'MH2702', area: 'AREA 52', cycleDays: 7, findingCount: 1, findingId: 'H-1', status: 'VENCIDO', daysRemaining: -2, isStandBy: false, lastDate: '2026-12-19', note: 'Rodamiento LA' },
  { equipo: 'MH2705', area: 'AREA 53', cycleDays: 14, findingCount: 0, status: 'VENCIDO', daysRemaining: -8, isStandBy: false, lastDate: '2026-12-06', note: 'Alta vibración' },
  { equipo: 'MH2710', area: 'AREA 52', cycleDays: 15, findingCount: 0, status: 'PROXIMO', daysRemaining: 3, isStandBy: false, lastDate: '2026-12-16', note: 'Seguimiento' },
  { equipo: 'MH2715', area: 'AREA 54', cycleDays: 28, findingCount: 1, findingId: 'H-9', status: 'ALDIA', daysRemaining: 15, isStandBy: false, lastDate: '2026-12-15', note: 'Hallazgo abierto' },
  { equipo: 'MH2799', area: 'AREA 55', cycleDays: 7, findingCount: 0, status: 'FUERA_DE_LINEA', daysRemaining: 0, isStandBy: true, lastDate: '2026-12-01' }
];

const INTERVENCIONES = {
  MH2702: {
    i1: { id: 'i1', mh: 'MH2702', fecha: '2026-12-10', tipo: 'cambio_rodamiento', componente: 'Motor LA', otSap: '4001', seguimiento: { activo: true, meta: 4, tecnica: 'vibraciones', estado: 'EN_SEGUIMIENTO' } }
  },
  MH2720: {
    i2: { id: 'i2', mh: 'MH2720', fecha: '2026-12-01', tipo: 'cambio_aceite', componente: 'Reductor', seguimiento: { activo: true, meta: 2, tecnica: 'aceite', estado: 'EN_SEGUIMIENTO' } }
  }
};

const FECHAS = {
  MH2702: { fechasVib: ['2026-12-15'] },
  MH2720: { fechasAceite: ['2026-12-05', '2026-12-12'] }
};

describe('ciclos-seguimientos-core', () => {
  it('identifica correctamente qué equipos están en seguimiento de ciclo', () => {
    assert.equal(esEquipoEnSeguimientoCiclo({ cycleDays: 28, findingCount: 0, status: 'ALDIA' }, 28), false);
    assert.equal(esEquipoEnSeguimientoCiclo({ cycleDays: 7, findingCount: 0, status: 'VENCIDO' }, 28), true);
    assert.equal(esEquipoEnSeguimientoCiclo({ cycleDays: 28, findingCount: 1, status: 'ALDIA' }, 28), true);
    assert.equal(prioridadSeguimientoCiclo({ status: 'VENCIDO', isStandBy: false }), 0);
    assert.equal(prioridadSeguimientoCiclo({ status: 'PROXIMO', isStandBy: false }), 1);
    assert.equal(prioridadSeguimientoCiclo({ status: 'ALDIA', isStandBy: false }), 2);
    assert.equal(prioridadSeguimientoCiclo({ status: 'VENCIDO', isStandBy: true }), 3);
  });

  it('ordena ciclo por urgencia, deduplica KPIs únicos y cruza con emergentes 4 med.', () => {
    const panel = construirPanelSeguimientos({
      equiposCiclo: EQUIPOS_BASE,
      activosMap: { MH2720: { area: 'AREA 82', descripcion: 'Chancador' } },
      intervencionesPorMh: INTERVENCIONES,
      fechasPorMh: FECHAS,
      cicloBase: 28
    });

    assert.deepEqual(panel.cicloTodos.map((x) => x.mh), ['MH2705', 'MH2702', 'MH2710', 'MH2715', 'MH2799']);
    assert.equal(panel.cicloTodos[1].emergentesActivos, 1);

    // MH2702 aparece en ambos (ciclo + emergente) → no se duplica en totalUnicos
    // Activos ciclo: MH2705, MH2702, MH2710, MH2715 (4) + MH2720 (1) = 5 (MH2799 es Stand By)
    assert.equal(panel.kpis.totalUnicos, 5);
    assert.equal(panel.kpis.vencidosCiclo, 2);
    assert.equal(panel.kpis.proximosCiclo, 1);
    assert.equal(panel.kpis.emergentesActivos, 1);
    assert.equal(panel.kpis.emergentesListos, 1);
    assert.equal(panel.kpis.urgentesTotal, 3);
    assert.equal(panel.radarUrgentes[0].mh, 'MH2702');
    assert.equal(panel.radarUrgentes[1].mh, 'MH2705');
  });

  it('aplica filtros de tipo, área y búsqueda', () => {
    const soloListos = construirPanelSeguimientos({
      equiposCiclo: EQUIPOS_BASE,
      activosMap: { MH2720: { area: 'AREA 82' } },
      intervencionesPorMh: INTERVENCIONES,
      fechasPorMh: FECHAS,
      filtroTipo: 'listos'
    });
    assert.equal(soloListos.cicloVisibles.length, 0);
    assert.equal(soloListos.emergentesVisibles.length, 1);
    assert.equal(soloListos.emergentesVisibles[0].mh, 'MH2720');

    const soloArea53 = construirPanelSeguimientos({
      equiposCiclo: EQUIPOS_BASE,
      intervencionesPorMh: INTERVENCIONES,
      fechasPorMh: FECHAS,
      filtroArea: 'AREA 53'
    });
    assert.deepEqual(soloArea53.cicloVisibles.map((x) => x.mh), ['MH2705']);
    assert.equal(soloArea53.emergentesVisibles.length, 0);

    const porTexto = construirPanelSeguimientos({
      equiposCiclo: EQUIPOS_BASE,
      intervencionesPorMh: INTERVENCIONES,
      fechasPorMh: FECHAS,
      busqueda: '4001'
    });
    assert.deepEqual(porTexto.emergentesVisibles.map((x) => x.mh), ['MH2702']);
  });

  it('genera texto WhatsApp sin undefined y filas CSV consistentes', () => {
    const panel = construirPanelSeguimientos({
      equiposCiclo: EQUIPOS_BASE,
      activosMap: { MH2720: { area: 'AREA 82' } },
      intervencionesPorMh: INTERVENCIONES,
      fechasPorMh: FECHAS
    });
    const wa = formatearWhatsappSeguimientos(panel, '2026-12-28');
    assert.ok(!/undefined/i.test(wa));
    assert.match(wa, /RESUMEN SEGUIMIENTOS MONCON — 28-12-2026/);
    assert.match(wa, /MH2702.*1\/4 med\./);
    assert.match(wa, /MH2705.*VENCIDO 8d/);

    const csv = construirFilasCsvSeguimientos(panel);
    assert.equal(csv.headers.length, 8);
    assert.equal(csv.rows.length, panel.emergentesVisibles.length + panel.cicloVisibles.length);
  });
});
