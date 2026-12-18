import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ejecutarHerramientaMcp,
  NODOS_PRODUCCION_PROTEGIDOS
} from '../worker-pancha/src/agentes/herramientas-mcp.js';
import { ejecutarFlujoAgente } from '../worker-pancha/src/agentes/orquestador.js';

test('FASE 5: ninguna herramienta nivel 0..2 puede escribir en nodos de producción (incluyendo *_v2)', async () => {
  const writes = [];
  const store = {
    read: async () => null,
    write: async (path, val) => { writes.push({ path, val }); }
  };

  for (const nodo of ['activos_criticos', 'ciclos_registros_v2', 'sap_ordenes_v2', 'alarmas_estado_v2', 'fmea_modos_falla_v1']) {
    assert.ok(NODOS_PRODUCCION_PROTEGIDOS.has(nodo), `${nodo} debe estar protegido`);
    const res = await ejecutarHerramientaMcp('crearBorradorHallazgo', { mh: 'MH2712', descripcion: 'test' }, {
      store,
      nivelMaximo: 2,
      autonomiaActiva: true
    });
    assert.equal(res.ok, true);
    assert.ok(writes.every((w) => w.path.startsWith('pancha_propuestas/')), 'Solo puede escribir en pancha_propuestas/');
  }

  // Acción prohibida permanente bloqueada incluso en nivel 4
  const forbidden = await ejecutarHerramientaMcp('cerrar_semana_sap', {}, { store, nivelMaximo: 4, autonomiaActiva: true });
  assert.equal(forbidden.ok, false);
});

test('FASE 5: modosFallaEquipo consulta tabla FMEA ISO 14224 según tipo de equipo', async () => {
  const store = {
    read: async (path) => {
      if (path === 'activos_criticos/MH2712') return { area: 'AR52', descripcion: 'Reductor Correa Principal' };
      return null;
    },
    write: async () => {}
  };
  const res = await ejecutarHerramientaMcp('modosFallaEquipo', { mh: 'MH2712' }, { store });
  assert.equal(res.ok, true);
  assert.equal(res.data.categoria, 'reductor');
  assert.ok(res.data.modosFalla.axial_alta);
  assert.equal(res.citas[0].norma, 'ISO 14224');
});

test('FASE 5: orquestador cita norma, FMEA y dice cuando no tiene datos suficientes', async () => {
  const store = {
    read: async () => null,
    write: async () => {}
  };
  const out = await ejecutarFlujoAgente({
    prompt: 'Analizar vibraciones MH2999',
    modulo: 'centro-operaciones',
    mh: 'MH2999',
    store
  });
  assert.equal(out.especialista, 'vibraciones');
  assert.ok(out.observaciones.join(' ').includes('sin datos suficientes'));
});
