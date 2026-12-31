// ============================================================================
// pancha-bloque2a.test.mjs — Pruebas Etapa 2 Bloque 2A (herramientas MCP)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { ejecutarHerramientaMcp } from '../src/agentes/herramientas-mcp.ts';

function createMockStore() {
  const queries = [];
  const data = {
    'activos_criticos/MH2712': { area: 'AREA 52', descripcion: 'Chancador Secundario' },
    'kpis_portal_v1': {
      calculadoEn: '2026-12-18T12:00:00Z',
      criticosActivos: { valor: 3, universo: 'activos_criticos' },
      dynamox: { sensores: 774, equipos: 180 }
    },
    'equipos_resumen_v1': {
      MH2712: { mh: 'MH2712', area: 'AREA 52', ultimaMedicion: '2026-10-01', estadoCiclo: 'FUERA_CICLO' },
      MH2701: { mh: 'MH2701', area: 'AREA 52', ultimaMedicion: '2026-12-15', estadoCiclo: 'DENTRO_CICLO' }
    },
    'moncon_ciclos_config_v3': {
      MH2712: { cycleDays: 28, areaReal: 'AREA 52' },
      MH2701: { cycleDays: 28, areaReal: 'AREA 52' }
    },
    'ciclos_registros_v2': {
      k1: { e: 'MH2712', fe: '2026-10-01', r: 1, pms: 'PMS40-2026', fechaIso: '2026-10-01' },
      k2: { e: 'MH2701', fe: '2026-12-15', r: 1, pms: 'PMS50-2026', fechaIso: '2026-12-15' }
    },
    'dynamox_lecturas_v2': {
      d1: { equipo: 'MH2712', punto: 'DESC-H', fechaIso: '2026-11-01', rms: 2.1, unidad: 'mm/s' },
      d2: { equipo: 'MH2712', punto: 'DESC-H', fechaIso: '2026-12-01', rms: 3.6, unidad: 'mm/s' }
    },
    'moncon_sensores_dynamox_v1': {
      s1: { equipo: 'MH2712', idSensor: 'DX-2712', estadoConexion: 'EN_LINEA' }
    },
    'sap_ordenes_v2': {
      // Regla 2026-12-30: el ciclo lo cierra la OM programada SAP en NOTI/CTEC
      o1: { tagEquipo: 'MH2712', numeroOrden: '40001234', semanaPlanificada: 'PMS40-2026', estado: 'NOTI', estadoSAP: 'NOTI', tipoOrden: 'PMS_PROGRAMADO', fechaProgramada: '2026-10-01' },
      o2: { tagEquipo: 'MH2701', numeroOrden: '30005678', semanaPlanificada: 'PMS50-2026', estadoSAP: 'CTEC', tipoOrden: 'PMS_PROGRAMADO', fechaProgramada: '2026-12-15' }
    }
  };

  return {
    queries,
    async read(path) {
      return data[path] ?? null;
    },
    async write() {
      return true;
    },
    async queryByChild(node, child, value) {
      queries.push({ node, child, value });
      const target = String(value).trim().toUpperCase();
      const out = {};
      for (const [k, v] of Object.entries(data[node] || {})) {
        if (String(v[child] ?? '').trim().toUpperCase() === target) out[k] = v;
      }
      return out;
    }
  };
}

test('Bloque 2A: historialMediciones consulta ciclos_registros_v2 indexado y entrega resumen numérico', async () => {
  const store = createMockStore();
  const res = await ejecutarHerramientaMcp('historialMediciones', { mh: 'MH2712' }, { store });
  assert.equal(res.ok, true);
  assert.equal(res.data.resumenNumerico.totalRegistrosCiclo, 1);
  assert.equal(res.data.resumenNumerico.porPunto['DESC-H'].n, 2);
  assert.equal(res.data.resumenNumerico.porPunto['DESC-H'].maximo, 3.6);
  assert.ok(res.data.resumenNumerico.porPunto['DESC-H'].pendiente30d > 0);
  assert.ok(store.queries.some((q) => q.node === 'ciclos_registros_v2' && q.child === 'e' && q.value === 'MH2712'));
  assert.ok(res.citas.some((c) => c.modulo === 'ciclos_registros_v2'));
});

test('Bloque 2A: nuevas herramientas Nivel 0 (equiposFueraDeCiclo, resumenKpiPortal, estadoDynamox, cruceSapEquipo, tendenciaPunto)', async () => {
  const store = createMockStore();

  const fuera = await ejecutarHerramientaMcp('equiposFueraDeCiclo', { area: 'AREA 52', fecha: '2026-12-18' }, { store, ahoraMs: Date.parse('2026-12-18T15:00:00Z') });
  assert.equal(fuera.ok, true);
  assert.equal(fuera.data.totalFueraDeCiclo, 1);
  assert.equal(fuera.data.equipos[0].mh, 'MH2712');

  const kpi = await ejecutarHerramientaMcp('resumenKpiPortal', {}, { store });
  assert.equal(kpi.ok, true);
  assert.equal(kpi.data.criticosActivos.valor, 3);

  const dyn = await ejecutarHerramientaMcp('estadoDynamox', { mh: 'MH2712' }, { store });
  assert.equal(dyn.ok, true);
  assert.equal(dyn.data.totalSensores, 1);

  const sap = await ejecutarHerramientaMcp('cruceSapEquipo', { mh: 'MH2712' }, { store });
  assert.equal(sap.ok, true);
  assert.equal(sap.data.totalOrdenesSap, 1);

  const tend = await ejecutarHerramientaMcp('tendenciaPunto', { mh: 'MH2712', punto: 'DESC-H', variable: 'rms' }, { store });
  assert.equal(tend.ok, true);
  assert.equal(tend.data.n, 2);
  assert.equal(tend.data.maximo, 3.6);
  assert.ok(tend.data.pendiente30d > 0);
});
