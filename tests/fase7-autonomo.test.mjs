import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluarAscensoODescenso,
  registrarResultadoDecision,
  ejecutarCicloAutonomo,
  esAccionPermitidaNivel4
} from '../worker-pancha/src/agentes/autonomo.js';

test('FASE 7: autonomía que se gana (20 casos, >=90% y promptfoo >=90% propone subir; 3 rechazos baja sola)', () => {
  const sube = evaluarAscensoODescenso({ casos30d: 20, aprobados30d: 18, rechazosSeguidos: 0, nivelActual: 3 }, 92);
  assert.equal(sube.proponerSubidaANivel4, true);
  assert.equal(sube.accion, 'PROPONER_SUBIDA_ADMIN');

  // Si promptfoo < 90%, no sube
  const bloqueadoEval = evaluarAscensoODescenso({ casos30d: 25, aprobados30d: 24, rechazosSeguidos: 0, nivelActual: 3 }, 85);
  assert.equal(bloqueadoEval.proponerSubidaANivel4, false);

  // 3 rechazos seguidos baja de nivel automáticamente
  const baja = registrarResultadoDecision({ casos30d: 25, aprobados30d: 20, rechazosSeguidos: 2, nivelActual: 4 }, false, 95);
  assert.equal(baja.metrica.nivelActual, 3);
  assert.equal(baja.evaluacion.accion, 'BAJAR_AUTOMATICO');
});

test('FASE 7: ciclo autónomo genera ciclo dinámico en ciclos_dinamicos_v1 y respeta tope diario y Kill Switch', async () => {
  const writes = [];
  const store = {
    write: async (path, val) => { writes.push({ path, val }); }
  };

  // Kill Switch apagado -> 0 acciones
  const off = await ejecutarCicloAutonomo({ autonomiaActiva: false, store });
  assert.equal(off.ok, false);
  assert.equal(writes.length, 0);

  // Activo con equipo acelerando (RUL 6 días) y anomalía
  const out = await ejecutarCicloAutonomo({
    autonomiaActiva: true,
    topeDiarioAcciones: 5,
    fechaHoyISO: '2026-12-18',
    activos: { MH2712: { area: 'AR52', criticidad: 'CRITICO' } },
    predictivos: { MH2712: { rulDias: 6, anomalia: { anomalia: true, score: 4.1 } } },
    store
  });
  assert.equal(out.ok, true);
  assert.ok(writes.some((w) => w.path === 'ciclos_dinamicos_v1/MH2712' && w.val.cicloSugeridoDias === 7));
  assert.ok(writes.some((w) => w.path.startsWith('pancha_propuestas/prop_rem_MH2712_')));
  assert.ok(writes.some((w) => w.path === 'pancha_resumen_diario/2026-12-18'));
});

test('FASE 7: lista blanca Nivel 4 jamás permite borrar, cerrar semana, importar ni tocar SAP/usuarios', () => {
  assert.equal(esAccionPermitidaNivel4('ciclo_dinamico_sugerido'), true);
  assert.equal(esAccionPermitidaNivel4('armar_ruta_riesgo'), true);
  assert.equal(esAccionPermitidaNivel4('cerrar_semana_sap'), false);
  assert.equal(esAccionPermitidaNivel4('borrar_registro'), false);
  assert.equal(esAccionPermitidaNivel4('importar_excel'), false);
  assert.equal(esAccionPermitidaNivel4('escribir_control_sap'), false);
});

test('FASE 7: ciclo autónomo genera borrador_hallazgo en crítico convergente y respeta autonomiaConfig y accionesHoy', async () => {
  const writes = [];
  const store = {
    write: async (path, val) => { writes.push({ path, val }); }
  };

  const out = await ejecutarCicloAutonomo({
    autonomiaActiva: true,
    autonomiaConfig: { crearBorradorHallazgo: 2 },
    topeDiarioAcciones: 5,
    accionesHoy: 4,
    fechaHoyISO: '2026-12-23',
    activos: { MH2715: { area: 'AR52', criticidad: 'CRITICO' } },
    predictivos: { MH2715: { correlacion: { esConvergente: true, nivel: 'ALTA', confianzaPct: 86 } } },
    store
  });
  assert.equal(out.ok, true);
  assert.equal(out.decisiones.length, 1);
  assert.equal(out.decisiones[0].tipo, 'borrador_hallazgo');
  assert.equal(out.decisiones[0].detalle.nodoDestino, 'moncon_hallazgos_v4');
  assert.ok(writes.some((w) => w.path.startsWith('pancha_propuestas/prop_hal_MH2715_')));
});
