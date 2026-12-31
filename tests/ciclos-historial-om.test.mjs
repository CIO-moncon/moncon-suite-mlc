// ============================================================================
// Ciclos — ventana de historial_informes por fechaInspeccion + MH normalizado
// ----------------------------------------------------------------------------
// Causa raíz: ciclos-indice tomaba los últimos 400 informes OM por CLAVE, y la
// clave empieza con el MH. Con más de 400 informes, los MH de número bajo
// (MH2712) quedaban fuera aunque tuvieran el informe más reciente, y un
// informe guardado como "MH-2712" no se reconocía como MH válido.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  VENTANA_CICLOS,
  ultimosPorClave,
  ultimosPorCampo,
  ventanaHistorialOm,
  calcularEstadoCiclos,
  resumirKpisCiclos
} from '../js/ciclos-indice.js';
import { leerFuentesCiclos, calcularFueraDeCiclo } from '../worker-pancha/src/agentes/kpis-compartidos.ts';

const HOY = '2026-12-19';

function historialGrande() {
  const hist = {};
  for (let i = 0; i < 450; i += 1) {
    const mh = `MH9${String(100 + (i % 300)).padStart(3, '0')}`;
    hist[`${mh}_OM${i}_2025-01-01_x${i}`] = { mh, area: 'AREA 49', fechaInspeccion: '2025-01-01', numeroOrden: `OM${i}`, puntosTotales: 2, puntosMedidos: 2 };
  }
  // Informe más reciente de MH2712, con el código escrito con guion
  hist['MH-2712_123_2026-12-12_ab'] = { mh: 'MH-2712', area: 'AREA 49', fechaInspeccion: '2026-12-12', numeroOrden: '123', puntosTotales: 4, puntosMedidos: 4 };
  return hist;
}

const activosRaw = { MH2712: { area: 'AREA 49', criticidad: 'NORMAL' } };

function estadoMh2712(historial) {
  const { list } = calcularEstadoCiclos({ activosRaw, historialRaw: historial, refDateStr: HOY });
  return list.find((x) => x.equipo === 'MH2712');
}

test('causa raíz: la ventana por clave deja fuera el informe más reciente de MH2712', () => {
  const porClave = ultimosPorClave(historialGrande(), VENTANA_CICLOS.limiteHistorialOm);
  assert.equal(Object.values(porClave).some((r) => /2712/.test(r.mh)), false);
  assert.equal(estadoMh2712(porClave).status, 'SIN_MEDICION');
});

test('la ventana por fechaInspeccion lo incluye y "MH-2712" se normaliza a MH2712', () => {
  const ventana = ventanaHistorialOm(historialGrande());
  assert.equal(Object.keys(ventana).length, VENTANA_CICLOS.limiteHistorialOm);
  assert.ok(ventana['MH-2712_123_2026-12-12_ab']);
  const e = estadoMh2712(ventana);
  // Regla 2026-12-30: el Informe OM entra al historial pero no cierra el ciclo
  // (solo la OM programada SAP NOTI/CTEC lo hace).
  assert.equal(e.lastHistDate, '2026-12-12');
  assert.equal(e.lastHistTipo, 'Informe OM');
  assert.equal(e.lastEjecDate, '');
  assert.equal(e.status, 'SIN_MEDICION');
});

test('ultimosPorCampo replica el orden de RTDB (sin campo primero, empate por clave)', () => {
  const raw = { b: { f: '2026-01-02' }, a: { f: '2026-01-02' }, c: {}, d: { f: '2025-12-31' } };
  assert.deepEqual(Object.keys(ultimosPorCampo(raw, 'f', 3)), ['d', 'a', 'b']);
});

test('Portal, Ciclos y Pancha (con y sin consultas RTDB) dan el mismo número', async () => {
  const historial = historialGrande();
  const db = {
    activos_criticos: activosRaw,
    moncon_ciclos_config_v3: {},
    moncon_sensores_dynamox_v1: {},
    ciclos_registros_v2: {},
    historial_informes: historial,
    sap_ordenes_v2: {}
  };
  const portal = resumirKpisCiclos(calcularEstadoCiclos({ activosRaw, historialRaw: ventanaHistorialOm(historial), refDateStr: HOY }).list);

  const sinConsultas = { read: async (p) => db[p] ?? null };
  const pedidas = [];
  const conConsultas = {
    read: async (p) => db[p] ?? null,
    async queryRange(node, params) {
      pedidas.push({ node, ...params });
      if (node === 'historial_informes') {
        assert.equal(params.orderBy, 'fechaInspeccion');
        return ultimosPorCampo(db[node], params.orderBy, params.limitToLast);
      }
      return db[node] || {};
    }
  };
  for (const store of [sinConsultas, conConsultas]) {
    const fuentes = await leerFuentesCiclos(store);
    const pancha = calcularFueraDeCiclo(fuentes, { fecha: HOY });
    assert.equal(pancha.totalUniverso, portal.total);
    assert.equal(pancha.totalFueraDeCiclo, portal.fueraDeCiclo);
    assert.equal(pancha.enCiclo, portal.enCiclo);
  }
  assert.ok(pedidas.some((p) => p.node === 'historial_informes' && p.limitToLast === 400));
});

test('ciclos.html e index.html piden la ventana por fechaInspeccion', () => {
  const ciclos = fs.readFileSync('js/ciclos.js', 'utf8');
  assert.match(ciclos, /query\(ref\(db, NODE_HISTORIAL_OM\), orderByChild\(VENTANA_CICLOS\.campoOrdenHistorialOm\), limitToLast\(VENTANA_CICLOS\.limiteHistorialOm\)\)/);
  const index = fs.readFileSync('js/portal-controlador.js', 'utf8');
  assert.match(index, /historialRaw: ventanaHistorialOm\(state\.historialRaw\)/);
  const reglas = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8'));
  assert.ok(reglas.rules.historial_informes['.indexOn'].includes('fechaInspeccion'));
});
