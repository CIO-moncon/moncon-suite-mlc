import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ejecutarHerramientaMcp,
  validarPermisoHerramienta
} from '../src/agentes/herramientas-mcp.js';

import {
  ejecutarFlujoAgente,
  aprobarYAplicarPropuesta,
  deshacerAccionPancha,
  generarResumenMatinal
} from '../src/agentes/orquestador.js';

import { cruzarCiclosSap } from '../../js/cruce-ciclos-sap.js';
import {
  evaluarVibracionIso,
  evaluarAceiteNorma,
  resolverLimitesVibracionEquipo
} from '../../js/umbrales-norma.js';
import { semanaPmsActiva } from '../../js/semana-pms.js';

function createMemoryStore(initial = {}) {
  const db = structuredClone(initial);
  const getByPath = (p) => {
    const parts = String(p).split('/').filter(Boolean);
    let cur = db;
    for (const k of parts) {
      if (cur == null || typeof cur !== 'object') return undefined;
      cur = cur[k];
    }
    return cur;
  };
  const setByPath = (p, val) => {
    const parts = String(p).split('/').filter(Boolean);
    let cur = db;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    if (val === null) delete cur[parts[parts.length - 1]];
    else cur[parts[parts.length - 1]] = structuredClone(val);
  };
  return {
    raw: db,
    async read(p) { return structuredClone(getByPath(p)); },
    async write(p, val) { setByPath(p, val); },
    async atomicUpdate(patch) {
      for (const [k, v] of Object.entries(patch)) setByPath(k, v);
    }
  };
}

test('FASE 5 eval: MH fuera de ciclo 28d y NOTI sin CTEC (Control SAP / Ciclos)', async () => {
  const store = createMemoryStore({
    activos_criticos: { MH9001: { area: 'AREA 52', tipo: 'Bomba centrífuga' } },
    moncon_ciclos_records_v3: [
      { s: '46', fp: '2026-11-10', fe: '2026-11-10', a: 'AR52', e: 'MH9001', om: '90001001', r: 1, m: '' },
      { s: '51', fp: '2026-12-14', fe: '2026-12-15', a: 'AR52', e: 'MH9002', om: '90001002', r: 1, m: '' }
    ],
    moncon_control_sap_v1: [
      { numeroOrden: '90001002', tagEquipo: 'MH9002', semanaPlanificada: 'PMS51-2026', estadoSAP: 'NOTI', tieneAdjunto: false }
    ]
  });

  const res = await ejecutarFlujoAgente({
    modulo: 'control-sap',
    prompt: 'Revisar NOTI sin CTEC y fuera de ciclo',
    semanaPms: 'PMS51-2026',
    store,
    deps: { cruzarCiclosSap, semanaPmsActiva, fechaReferencia: '2026-12-17' }
  });

  assert.equal(res.ok, true);
  assert.equal(res.especialista, 'control_sap');
  assert.equal(res.modeloTier, 'chico');
  assert.ok(res.observaciones.some((o) => o.includes('1 sin CTEC/adjunto')));
});

test('chat: tendencia vibracion cruza ISO 20816 -> sugiere un borrador SIN escribir nada en RTDB', async () => {
  const store = createMemoryStore({
    activos_criticos: { MH9010: { area: 'AREA 52', descripcion: 'Reductor planetario HPGR' } },
    moncon_hallazgos_v4: {}
  });

  const res = await ejecutarFlujoAgente({
    modulo: 'vibraciones',
    mh: 'MH9010',
    prompt: 'Analizar tendencia vibracion',
    store,
    deps: {
      evaluarVibracionIso,
      resolverLimitesVibracionEquipo,
      valorVibracionMmS: 8.2
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.especialista, 'vibraciones');
  assert.equal(res.propuestasCreadas.length, 0);
  assert.equal(res.borradoresSugeridos.length, 1);
  assert.match(res.borradoresSugeridos[0].norma, /ISO 20816-9/);
  // Producción permanece INTACTA y el chat no escribe por su cuenta (ni propuestas ni memoria)
  assert.equal(Object.keys(store.raw.moncon_hallazgos_v4).length, 0);
  assert.equal(store.raw.pancha_propuestas, undefined);
  assert.equal(store.raw.pancha_memoria, undefined);
});

test('chat: muestra de aceite critica (ISO 4406 + ASTM D7720) -> borrador sugerido, sin escribir', async () => {
  const store = createMemoryStore({
    activos_criticos: { MH9020: { area: 'AREA 61', tipo: 'Reductor' } },
    moncon_analisis_aceite_v1: {
      MH9020: { codigoIso: '21/19/16', objetivoIso: '18/16/13', valorParametro: 140, historialValores: [18, 20, 19, 21, 20] }
    },
    moncon_hallazgos_v4: {}
  });

  const res = await ejecutarFlujoAgente({
    modulo: 'analisis-aceite',
    mh: 'MH9020',
    prompt: 'Evaluar muestra de aceite',
    store,
    deps: { evaluarAceiteNorma, resolverLimitesVibracionEquipo }
  });

  assert.equal(res.ok, true);
  assert.equal(res.especialista, 'lubricacion');
  assert.equal(res.propuestasCreadas.length, 0);
  assert.equal(res.borradoresSugeridos.length, 1);
  assert.equal(Object.keys(store.raw.moncon_hallazgos_v4).length, 0);
  assert.equal(store.raw.pancha_propuestas, undefined);
});

test('FASE 5 seguridad: Nivel 0..2 y lista negra NO pueden escribir en nodos de produccion ni SAP', async () => {
  const store = createMemoryStore({
    moncon_control_sap_v1: { OM1: { estadoSAP: 'PENDIENTE' } },
    roles: { u1: { rol: 'usuario' } }
  });

  // Lista negra permanente
  for (const forbidden of ['borrar_registro', 'cerrar_semana_sap', 'importar_excel', 'cambiar_usuario_rol', 'reconocer_alarma', 'escribir_control_sap']) {
    const p = validarPermisoHerramienta({ toolName: forbidden, nivelMaximoPermitido: 4, autonomiaActiva: true });
    assert.equal(p.ok, false, `${forbidden} debe estar bloqueada siempre`);
  }

  // Intento de proponer cambio directo sobre Control SAP o roles -> bloqueado
  const sapAttempt = await ejecutarHerramientaMcp('proponerCambio', {
    nodoDestino: 'moncon_control_sap_v1',
    clave: 'OM1',
    motivo: 'Intento no permitido'
  }, { store, autonomiaActiva: true, nivelMaximo: 2 });
  assert.equal(sapAttempt.ok, false);
  assert.equal(sapAttempt.blocked, true);

  // Interruptor general apagado bloquea Nivel 2 pero permite Nivel 0
  const killAttempt = await ejecutarHerramientaMcp('crearBorradorHallazgo', {
    mh: 'MH9001',
    descripcion: 'No deberia guardarse'
  }, { store, autonomiaActiva: false, nivelMaximo: 2 });
  assert.equal(killAttempt.ok, false);
  assert.equal(killAttempt.blocked, true);

  const readOk = await ejecutarHerramientaMcp('leerEquipo', { mh: 'MH9001' }, { store, autonomiaActiva: false, nivelMaximo: 0 });
  assert.equal(readOk.ok, true);
});

test('FASE 5 Nivel 3 + Deshacer + Cron matinal: escritura atomica con rollback exacto', async () => {
  const store = createMemoryStore({
    moncon_hallazgos_v4: {},
    pancha_propuestas: {
      prop_1: {
        id: 'prop_1',
        tipo: 'crearBorradorHallazgo',
        mh: 'MH9001',
        nodoDestino: 'moncon_hallazgos_v4',
        claveDestino: 'HALL_9001',
        antes: null,
        despues: { equipo: 'MH9001', criticidad: 'ALERTA', descripcion: 'Hallazgo aprobado' },
        motivo: 'Vibracion Zona C',
        norma: 'ISO 20816-3',
        estado: 'PENDIENTE',
        solicitadoPor: 'pancha-agente'
      }
    }
  });

  const applied = await aprobarYAplicarPropuesta({
    propuestaId: 'prop_1',
    aprobadoPor: 'Ana Analista',
    rolAprobador: 'analista',
    autonomiaActiva: true,
    store
  });
  assert.equal(applied.ok, true);
  assert.equal(store.raw.moncon_hallazgos_v4.HALL_9001.equipo, 'MH9001');
  assert.equal(store.raw.pancha_propuestas.prop_1.estado, 'APLICADA');

  // Deshacer restaura exactamente el estado anterior (null = eliminado)
  const undone = await deshacerAccionPancha({
    accionId: applied.accion.id,
    ejecutadoPor: 'Ana Analista',
    rolEjecutor: 'analista',
    store
  });
  assert.equal(undone.ok, true);
  assert.equal(store.raw.moncon_hallazgos_v4.HALL_9001, undefined);
  assert.equal(store.raw.pancha_acciones[applied.accion.id].estado, 'DESHECHA');

  // Resumen matinal proactivo (Cron)
  const resumen = await generarResumenMatinal({
    fechaISO: '2026-12-17',
    semanaPms: 'PMS51-2026',
    store,
    deps: { cruzarCiclosSap }
  });
  assert.equal(resumen.fecha, '2026-12-17');
  assert.ok(store.raw.pancha_resumen_diario['2026-12-17']);
});
