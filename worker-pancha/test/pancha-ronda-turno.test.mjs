// Ronda programada de Panchita: turno, brief con cambios, sin propuestas
// repetidas, avisos solo al inicio de turno o con crítico nuevo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ejecutarRondaProgramada,
  enTurno,
  esInicioDeTurno,
  horaSantiago,
  clavesPendientes,
  cambiosDesdeAnterior
} from '../src/agentes/ronda-turno.js';
import { createPanchaWorkerHandler } from '../src/index.js';

// 2026-12-22 en Chile (UTC-3): 10:00 UTC = 07:00, 15:00 UTC = 12:00, 05:00 UTC = 02:00
const INICIO = new Date('2026-12-22T10:00:00Z');
const MEDIODIA = new Date('2026-12-22T15:00:00Z');
const MADRUGADA = new Date('2026-12-22T05:00:00Z');

function baseFalsa(extra = {}) {
  const datos = {
    'activos_criticos': {
      MH2702: { area: 'AREA 52', criticidad: 'CRITICO' },
      MH2703: { area: 'AREA 52', criticidad: 'NORMAL' }
    },
    'resultados_predictivos_v1': {
      MH2703: { rulDias: 10, anomalia: { anomalia: true, score: 3.2 } }
    },
    ...extra
  };
  const escritos = {};
  return {
    escritos,
    store: {
      read: async (p) => (p in escritos ? escritos[p] : (datos[p] ?? null)),
      write: async (p, v) => { escritos[p] = v; },
      queryByChild: async (p) => {
        const todo = { ...(datos[p] || {}) };
        Object.entries(escritos).filter(([k]) => k.startsWith(`${p}/`)).forEach(([k, v]) => { todo[k.split('/')[1]] = v; });
        return Object.fromEntries(Object.entries(todo).filter(([, v]) => v && v.estado === 'PENDIENTE'));
      },
      queryRange: async () => null
    }
  };
}

test('hora y turno en America/Santiago', () => {
  assert.equal(horaSantiago(INICIO), 7);
  assert.ok(enTurno(MEDIODIA));
  assert.ok(!enTurno(MADRUGADA));
  assert.ok(esInicioDeTurno(INICIO));
  assert.ok(!esInicioDeTurno(MEDIODIA));
});

test('fuera de turno no hace nada', async () => {
  const { store, escritos } = baseFalsa();
  const r = await ejecutarRondaProgramada({ store, ahora: MADRUGADA });
  assert.equal(r.omitida, true);
  assert.equal(Object.keys(escritos).length, 0);
});

test('sin base dice que no pudo leer, no inventa 0 de 0', async () => {
  const r = await ejecutarRondaProgramada({ store: { read: async () => null, write: async () => {} }, ahora: MEDIODIA });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'NO_PUDE_LEER_LA_BASE');
});

test('ronda: brief con cambios, propuesta una sola vez, aviso solo al inicio de turno', async () => {
  const { store, escritos } = baseFalsa();
  const avisos = [];
  const memoria = [];
  const notificar = async (m) => { avisos.push(m); return { sent: true }; };
  const memorizar = async (m) => { memoria.push(m); };

  const r1 = await ejecutarRondaProgramada({ store, ahora: INICIO, notificar, memorizar });
  assert.ok(r1.ok);
  const brief = escritos['pancha_resumen_diario/2026-12-22'];
  assert.ok(brief.brief.includes('Primera ronda del día'));
  assert.equal(brief.rondas, 1);
  assert.deepEqual(brief.estado.criticos, ['MH2702']);
  const props1 = Object.keys(escritos).filter((k) => k.startsWith('pancha_propuestas/'));
  assert.equal(props1.length, 1, 'propone remedición para MH2703');
  assert.equal(avisos.length, 1, 'avisa al inicio de turno');
  assert.equal(memoria.length, 1);

  const r2 = await ejecutarRondaProgramada({ store, ahora: MEDIODIA, notificar, memorizar });
  assert.ok(r2.ok);
  const props2 = Object.keys(escritos).filter((k) => k.startsWith('pancha_propuestas/'));
  assert.equal(props2.length, 1, 'no repite la propuesta pendiente');
  assert.equal(avisos.length, 1, 'a mediodía sin cambios no avisa');
  assert.ok(escritos['pancha_resumen_diario/2026-12-22'].brief.includes('Sin cambios'));
  assert.equal(escritos['pancha_resumen_diario/2026-12-22'].rondas, 2);
});

test('crítico nuevo avisa aunque no sea inicio de turno', async () => {
  const { store, escritos } = baseFalsa();
  escritos['pancha_resumen_diario/2026-12-22'] = { rondas: 3, estado: { criticos: [], fueraCiclo: 0, dynamoxCriticos: 0 } };
  const avisos = [];
  const r = await ejecutarRondaProgramada({ store, ahora: MEDIODIA, notificar: async (m) => { avisos.push(m); } });
  assert.ok(r.ok);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].titulo, /MH2702/);
});

test('Kill Switch apagado: no decide ni escribe', async () => {
  const { store, escritos } = baseFalsa({ 'configuracion_ia/pancha/autonomia': { autonomiaActiva: false } });
  const r = await ejecutarRondaProgramada({ store, ahora: MEDIODIA });
  assert.equal(r.ok, false);
  assert.equal(Object.keys(escritos).length, 0);
});

test('utilidades: pendientes y cambios', () => {
  const s = clavesPendientes({ a: { estado: 'PENDIENTE', tipo: 'pedir_remedicion', mh: 'mh1' }, b: { estado: 'APROBADA', tipo: 'x', mh: 'MH2' } });
  assert.deepEqual([...s], ['pedir_remedicion:MH1']);
  const c = cambiosDesdeAnterior({ estado: { criticos: ['MH1'], fueraCiclo: 5, dynamoxCriticos: 2 } }, { criticos: ['MH2'], fueraCiclo: 7, dynamoxCriticos: 2 });
  assert.deepEqual(c.criticosNuevos, ['MH2']);
  assert.ok(c.lineas.some((l) => l.includes('Dejaron de estar críticos: MH1')));
  assert.ok(c.lineas.some((l) => l.includes('+2')));
});

test('el handler expone la ronda programada para la cron', () => {
  const h = createPanchaWorkerHandler();
  assert.equal(typeof h.rondaProgramada, 'function');
});
