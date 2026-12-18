// ============================================================================
// tests/etapa5-predictivo.test.mjs — Etapa 5: Análisis nocturno avanzado
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  esConsultaSoloLectura,
  consultaTendenciaEquipo,
  consultaRankingRiesgo,
  consultaComparacionAreas
} from '../js/duckdb-consultas.js';
import { generarEspecificacionesInformeMensual } from '../js/graficos-auto.js';
import { construirCrucePerspective, ESQUEMA_PERSPECTIVE } from '../js/cruce-perspective.js';

test('Etapa 5: duckdb-consultas.js genera SQL solo lectura y siempre incluye consulta', () => {
  const c1 = consultaTendenciaEquipo("mh2712' OR '1'='1");
  const c2 = consultaRankingRiesgo(15);
  const c3 = consultaComparacionAreas();

  assert.equal(esConsultaSoloLectura(c1.sql), true);
  assert.equal(esConsultaSoloLectura(c2.sql), true);
  assert.equal(esConsultaSoloLectura(c3.sql), true);
  assert.equal(esConsultaSoloLectura('DELETE FROM x;'), false);
  assert.equal(esConsultaSoloLectura('DROP TABLE x;'), false);
  assert.ok(c1.sql.includes("''"));
  assert.ok(c2.sql.includes('LIMIT 15'));
  assert.ok(c3.sql.includes('GROUP BY area'));
});

test('Etapa 5: graficos-auto.js genera especificaciones uPlot por reglas', () => {
  const specs = generarEspecificacionesInformeMensual({
    porArea: [{ area: 'AR52', cumplimientoPct: 92 }, { area: 'AR54', cumplimientoPct: 81 }],
    tendenciaSemanal: [{ semana: 'PMS49-2026', criticos: 5 }, { semana: 'PMS50-2026', criticos: 3 }],
    topRiesgo: [{ mh: 'MH2712', salud: 38 }]
  });
  assert.equal(specs.length, 3);
  assert.equal(specs[0].id, 'cumplimiento_area');
  assert.equal(specs[1].id, 'tendencia_alarmas');
  assert.equal(specs[2].id, 'top_riesgo');
  assert.equal(specs[2].series[0].values[0], 62);
});

test('Etapa 5: cruce-perspective.js cruza Dynamox + Ciclos + SAP y ordena por riesgo', () => {
  const res = construirCrucePerspective({
    ciclos: [
      { mh: 'MH2712', area: 'AR52', estado: 'FUERA_DE_CICLO', fecha: '2026-11-01', diasSinMedir: 45 },
      { mh: 'MH1001', area: 'AR54', estado: 'OK', fecha: '2026-12-17', diasSinMedir: 1 }
    ],
    sap: [{ mh: 'mh2712', estado: 'FALTA_CTEC_ANEXO' }],
    dynamox: [{ mh: 'MH2712', estado: 'ALERTA' }]
  });

  assert.deepEqual(res.esquema, ESQUEMA_PERSPECTIVE);
  assert.equal(res.filas.length, 2);
  assert.equal(res.filas[0].mh, 'MH2712');
  assert.equal(res.filas[0].riesgoScore, 100);
  assert.equal(res.filas[1].mh, 'MH1001');
  assert.equal(res.filas[1].riesgoScore, 0);
});

test('Etapa 5: requirements-predictivo.txt incluye pyarrow, tsfresh y sktime open source', () => {
  const req = fs.readFileSync('scripts/requirements-predictivo.txt', 'utf8');
  assert.ok(req.includes('pyarrow'));
  assert.ok(req.includes('tsfresh'));
  assert.ok(req.includes('sktime'));
  assert.ok(!/\bAGPL\b/i.test(req));

  const py = fs.readFileSync('scripts/predictivo_nocturno.py', 'utf8');
  assert.ok(py.includes('compute_tsfresh_features'));
  assert.ok(py.includes('select_best_forecast_model'));
  assert.ok(py.includes('export_snapshot_parquet'));
});
