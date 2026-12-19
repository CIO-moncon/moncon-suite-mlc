// ============================================================================
// tests/pancha-etapa-a.test.mjs — Etapa A: Herramientas solo lectura de Pancha
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { HERRAMIENTAS_OPENAI, crearEjecutorHerramientas } from '../js/pancha/herramientas.js';

const MOCK_DB = {
  equipos_resumen_v1: {
    MH2712: { mh: 'MH2712', area: 'AR52', estadoCiclo: 'FUERA_CICLO', ultimaMedicion: '2026-11-01', ultimaOm: '31737685' },
    MH1001: { mh: 'MH1001', area: 'AR54', estadoCiclo: 'DENTRO_CICLO', ultimaMedicion: '2026-12-18', ultimaOm: '31739000' }
  },
  'equipos_resumen_v1/MH2712': { mh: 'MH2712', area: 'AR52', estadoCiclo: 'FUERA_CICLO', ultimaMedicion: '2026-11-01', ultimaOm: '31737685' },
  'moncon_mediciones_tag_v1/MH2712': {
    a: { fecha: '2026-10-10', punto: 'LA', vib: 2.1 },
    b: { fecha: '2026-11-01', punto: 'LA', vib: 5.4 }
  },
  'moncon_analisis_aceite_v1/MH2712': {
    m1: { fecha: '2026-11-05', iso4406: '18/16/13', severidad: 'ALERTA' }
  },
  'moncon_termografias_v1/MH2712': {
    t1: { fecha: '2026-11-10', deltaT: 18 }
  },
  moncon_hallazgos_v4: {
    H1: { id: 'H1', equipo: 'MH2712', area: 'AR52', severidad: 'CRITICO', estado: 'ABIERTO', fechaDeteccion: '2026-11-01' },
    H2: { id: 'H2', equipo: 'MH1001', area: 'AR54', severidad: 'BAJO', estado: 'CERRADO', fechaDeteccion: '2026-10-01' }
  },
  sap_ordenes_v2: {
    O1: { om: '31737685', equipo: 'MH2712', estado: 'NOTI', fecha: '2026-12-10' },
    O2: { om: '31739000', equipo: 'MH1001', estado: 'CTEC', fecha: '2026-12-10' }
  },
  kpis_portal_v1: { criticosActivos: 3, hallazgosAbiertos: 18 }
};

test('Etapa A: HERRAMIENTAS_OPENAI declara las 9 herramientas en formato OpenAI tools', () => {
  const nombres = HERRAMIENTAS_OPENAI.map((t) => t.function.name);
  const esperados = [
    'equiposFueraDeCiclo',
    'estadoEquipo',
    'serieVibracion',
    'serieAceite',
    'termografias',
    'hallazgosAbiertos',
    'avisosSapSinCierre',
    'cruzarCiclosSap',
    'kpisPortal'
  ];
  assert.deepEqual(nombres, esperados);
  assert.ok(HERRAMIENTAS_OPENAI.every((t) => t.type === 'function' && t.function.parameters.type === 'object'));
});

test('Etapa A: ejecutor calcula cifras y severidad en código (solo lectura)', async () => {
  const exec = crearEjecutorHerramientas(async (ruta) => MOCK_DB[ruta] ?? null);

  const fuera = await exec.ejecutar('equiposFueraDeCiclo', { dias: 28 });
  assert.equal(fuera.totalFuera, 1);
  assert.equal(fuera.top[0].mh, 'MH2712');

  const est = await exec.ejecutar('estadoEquipo', { mh: 'mh2712' });
  assert.equal(est.encontrado, true);
  assert.equal(est.ultimaOm, '31737685');

  const vib = await exec.ejecutar('serieVibracion', { mh: 'MH2712' });
  assert.equal(vib.muestras, 2);
  assert.equal(vib.zonaIso20816, 'C');
  assert.equal(vib.confianza, 'baja');

  const ter = await exec.ejecutar('termografias', { mh: 'MH2712' });
  assert.equal(ter.ultimas[0].severidadNeta, 'CRITICO');

  const hal = await exec.ejecutar('hallazgosAbiertos', { filtro: 'CRITICO' });
  assert.equal(hal.totalAbiertos, 1);

  const cruce = await exec.ejecutar('cruzarCiclosSap', { mh: 'MH2712' });
  assert.equal(cruce.ordenesSinCtec.length, 1);

  const kpis = await exec.ejecutar('kpisPortal');
  assert.equal(kpis.criticosActivos, 3);
});
