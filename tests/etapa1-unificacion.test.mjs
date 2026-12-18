// ============================================================================
// etapa1-unificacion.test.mjs — Pruebas Etapa 1 (puntos 6 a 9)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  contarEquipos,
  calcularKpisPortal,
  calcularHeatmap8Sem
} from '../js/equipos-maestro.js';

test('equipos-maestro: filtra MH válidos y evita descalce 776/774 y 18/17', () => {
  const fuentes = {
    activosCriticos: {
      MH2701: { area: 'AREA 52', criticidad: 'CRITICO' },
      MH2702: { area: 'AREA 52', criticidad: 'ALERTA' },
      NO_ES_MH: { area: 'AREA 52', criticidad: 'CRITICO' }
    },
    dynamox: {
      s1: { id: 'DX1', equipo: 'MH2701', estadoConexion: 'EN_LINEA' },
      s2: { id: 'DX2', equipo: 'MH2702', estadoConexion: 'SIN_GATEWAY' },
      s3: { id: 'DX3', equipo: 'BOMBA-AUX', estadoConexion: 'EN_LINEA' }
    },
    hallazgos: {
      h1: { equipo: 'MH2701', estado: 'ACTIVO', severidad: 'CRITICA' },
      h2: { equipo: 'MH2701', estado: 'ACTIVO', severidad: 'ALTA' },
      h3: { equipo: 'MH2702', estado: 'RESUELTO', severidad: 'ALTA' },
      h4: { equipo: 'NO-MH', estado: 'ACTIVO', severidad: 'CRITICA' }
    },
    equiposResumen: {
      MH2701: { mh: 'MH2701', area: 'AREA 52', estadoCiclo: 'DENTRO_CICLO', ultimaMedicion: '2026-12-15' },
      MH2702: { mh: 'MH2702', area: 'AREA 52', estadoCiclo: 'FUERA_CICLO', ultimaMedicion: '2026-11-01' }
    }
  };

  const sens = contarEquipos(fuentes, { universo: 'dynamox_sensores' });
  const hallRegs = contarEquipos(fuentes, { universo: 'hallazgos_activos_registros' });
  const hallEqs = contarEquipos(fuentes, { universo: 'hallazgos_activos' });

  assert.equal(sens.total, 2, 'Solo sensores con código MH válido');
  assert.equal(hallRegs.total, 2, '2 registros activos con MH válido');
  assert.equal(hallEqs.total, 1, '1 equipo único con hallazgo activo');

  const kpis = calcularKpisPortal(fuentes, { ahora: '2026-12-18T12:00:00Z' });
  assert.equal(kpis.criticosActivos.valor, 1);
  assert.equal(kpis.criticosActivos.universo, 'activos_criticos');
  assert.equal(kpis.hallazgosActivos.valor, 2);
  assert.equal(kpis.hallazgosActivos.equiposUnicos, 1);
  assert.equal(kpis.dynamox.sensores, 2);
  assert.equal(kpis.equiposCiclo.valor, 2);
  assert.equal(kpis.equiposCiclo.dentroCiclo, 1);
  assert.equal(kpis.equiposCiclo.porcentaje, 50);
});

test('equipos-maestro: calcularHeatmap8Sem genera matriz área × semanas PMS', () => {
  const hm = calcularHeatmap8Sem({
    semanasPms: ['PMS50-2026', 'PMS51-2026'],
    ciclosRecords: [
      { e: 'MH2701', a: 'AREA 52', pms: 'PMS50-2026', r: 1 },
      { e: 'MH2702', a: 'AREA 52', pms: 'PMS50-2026', r: 0 },
      { e: 'MH2701', a: 'AREA 52', pms: 'PMS51-2026', r: 1 }
    ]
  });

  assert.equal(hm.areas['AREA 52']['PMS50-2026'].medidos, 1);
  assert.equal(hm.areas['AREA 52']['PMS50-2026'].total, 2);
  assert.equal(hm.areas['AREA 52']['PMS50-2026'].pct, 50);
  assert.equal(hm.areas['AREA 52']['PMS51-2026'].pct, 100);
});

test('ciclos-sync.js: no reescribe moncon_ciclos_records_v3 con set() y usa update() multiruta en ciclos_registros_v2', () => {
  const src = fs.readFileSync('js/ciclos-sync.js', 'utf8');
  assert.equal(/set\s*\(\s*ref\s*\(\s*db\s*,\s*PATH_CICLOS_RECORDS/.test(src), false);
  assert.equal(/PATH_CICLOS_REGISTROS_V2/.test(src), true);
  assert.equal(/PATH_EQUIPOS_RESUMEN/.test(src), true);
  assert.equal(/PATH_KPIS_PORTAL/.test(src), true);
});
