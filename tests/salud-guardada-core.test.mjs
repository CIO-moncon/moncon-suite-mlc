// Etapa 4: índice de salud guardado por equipo (salud-guardada-core).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planGuardadoSalud, aplicarPlanSalud, resumenSaludActual, serieSalud, eventosCambioSalud,
  rutaSaludEquipo, rutaHistorialSalud, corteHistorialSalud, textoTendenciaSalud, DIAS_HISTORIAL_SALUD, MAX_DESCUENTOS_GUARDADOS,
  historialConActual
} from '../js/salud-guardada-core.js';
import { SALUD_GUARDADA } from '../js/salud-guardada-config.js';
import { construirLineaTiempoEquipo, FUENTES_LINEA } from '../js/linea-tiempo-core.js';

// 2027-01-01 12:00 en Chile (UTC-3)
const AHORA = Date.parse('2027-01-01T15:00:00Z');
const SALUD = {
  version: 2, score: 72, banda: 'ALERTA',
  factores: [
    { clave: 'vibracion', fuente: 'Mediciones TAG', factor: 'Vibraciones', puntos: -20 },
    { clave: 'hallazgos', factor: 'Hallazgos abiertos', puntos: -5 },
    { clave: 'x1', factor: 'A', puntos: -1 }, { clave: 'x2', factor: 'B', puntos: -2 },
    { clave: 'x3', factor: 'C', puntos: -3 }, { clave: 'x4', factor: 'D', puntos: -4 }
  ]
};
const op = (extra = {}) => ({ ahora: AHORA, habilitado: true, ...extra });

test('interruptor: la escritura viene apagada en el repositorio', () => {
  assert.equal(SALUD_GUARDADA.escribirSaludGuardada, false);
  assert.ok(Object.isFrozen(SALUD_GUARDADA));
});

test('flag apagado (o ausente) = sin parche, aunque haya índice', () => {
  assert.equal(planGuardadoSalud('MH2704', SALUD, null, { ahora: AHORA }), null);
  assert.equal(planGuardadoSalud('MH2704', SALUD, null, { ahora: AHORA, habilitado: false }), null);
  assert.equal(planGuardadoSalud('MH2704', SALUD, null, { ahora: AHORA, habilitado: 'true' }), null);
});

test('snapshot: rutas exactas (actual en el resumen, historial fuera), actual compacto y día de Chile', () => {
  const p = planGuardadoSalud('mh-02704', SALUD, null, op());
  assert.equal(p.rutaActual, 'equipos_resumen_v1/MH2704/salud');
  assert.equal(p.rutaHistorial, 'moncon_fichas_equipo_v1/saludHistorial/MH2704');
  assert.equal(p.dia, '2027-01-01');
  assert.deepEqual(p.historial, { '2027-01-01': { indice: 72, banda: 'ALERTA' } });
  const a = p.actual;
  assert.equal(a.indice, 72); assert.equal(a.banda, 'ALERTA'); assert.equal(a.version, 2); assert.equal(a.calculadoEn, AHORA);
  assert.equal(a.descuentos.length, MAX_DESCUENTOS_GUARDADOS);
  assert.deepEqual(a.descuentos[0], { clave: 'vibracion', puntos: -20 });
  assert.ok(JSON.stringify(a).length < 200, `actual chico (${JSON.stringify(a).length} B)`);
  // 01:00 UTC del 2 de enero sigue siendo 1 de enero en Chile.
  assert.equal(planGuardadoSalud('MH2704', SALUD, null, op({ ahora: Date.parse('2027-01-02T01:00:00Z') })).dia, '2027-01-01');
  assert.equal(rutaSaludEquipo('xx'), '');
  assert.equal(rutaHistorialSalud('xx'), '');
  assert.equal(planGuardadoSalud('xx', SALUD, null, op()), null);
  assert.equal(planGuardadoSalud('MH2704', { score: NaN, banda: 'ALERTA' }, null, op()), null);
  assert.equal(planGuardadoSalud('MH2704', { score: 80, banda: 'RARA' }, null, op()), null);
});

test('idempotente: el mismo día con el mismo índice no escribe; con otro índice pisa el día', () => {
  const p1 = planGuardadoSalud('MH2704', SALUD, null, op());
  const nodo = aplicarPlanSalud(null, p1);
  assert.equal(planGuardadoSalud('MH2704', SALUD, nodo, op({ ahora: AHORA + 3600000 })), null);
  const p2 = planGuardadoSalud('MH2704', { ...SALUD, score: 60 }, nodo, op({ ahora: AHORA + 3600000 }));
  assert.deepEqual(Object.keys(p2.historial), ['2027-01-01']);
  const nodo2 = aplicarPlanSalud(nodo, p2);
  assert.deepEqual(Object.keys(nodo2.historial), ['2027-01-01']);
  assert.equal(nodo2.historial['2027-01-01'].indice, 60);
  assert.equal(nodo2.actual.indice, 60);
  // Otro día agrega una llave nueva.
  const p3 = planGuardadoSalud('MH2704', SALUD, nodo2, op({ ahora: AHORA + 86400000 }));
  assert.ok(p3.historial['2027-01-02']);
});

test('recorte: llaves anteriores al corte de 400 días (leídas o «viejos» de la consulta) van en null', () => {
  assert.equal(corteHistorialSalud(AHORA), '2025-11-28');
  const historial = {};
  for (let i = 1; i <= 420; i++) historial[new Date(AHORA - i * 86400000).toISOString().slice(0, 10)] = { indice: 90, banda: 'SALUDABLE' };
  historial['no-fecha'] = { indice: 1, banda: 'CRITICO' };
  const p = planGuardadoSalud('MH2704', SALUD, { historial }, op());
  const borrados = Object.entries(p.historial).filter(([, v]) => v === null).map(([k]) => k).sort();
  assert.equal(borrados.length, 21);
  assert.equal(borrados[borrados.length - 1], '2025-11-27');
  const nodo = aplicarPlanSalud({ historial }, p);
  assert.equal(Object.keys(nodo.historial).filter((k) => /^\d{4}/.test(k)).length, DIAS_HISTORIAL_SALUD);
  assert.ok(nodo.historial['no-fecha'], 'no borra llaves que no son fechas');
  // Con la lectura acotada (solo 90 días en memoria) el recorte sale de «viejos».
  const sinCambios = aplicarPlanSalud(null, planGuardadoSalud('MH2704', SALUD, null, op()));
  assert.equal(planGuardadoSalud('MH2704', SALUD, sinCambios, op()), null);
  const pv = planGuardadoSalud('MH2704', SALUD, { ...sinCambios, viejos: ['2024-01-01', '2025-11-27'] }, op());
  assert.equal(pv.historial['2024-01-01'], null);
  assert.equal(pv.historial['2025-11-27'], null);
  // Con un límite chico: fuera de la ventana se borra y, si sobran (llave futura por reloj), la más vieja.
  const p2 = planGuardadoSalud('MH2704', SALUD, { historial: { '2026-12-30': { indice: 1, banda: 'CRITICO' }, '2026-12-31': { indice: 2, banda: 'CRITICO' }, '2027-01-02': { indice: 3, banda: 'CRITICO' } } }, op({ dias: 2 }));
  assert.equal(p2.historial['2026-12-30'], null);
  assert.equal(p2.historial['2026-12-31'], null);
  assert.equal(p2.historial['2027-01-02'], undefined);
  const p3 = planGuardadoSalud('MH2704', SALUD, { historial: { '2026-12-31': { indice: 2, banda: 'CRITICO' } } }, op({ dias: 3 }));
  assert.equal(p3.historial['2026-12-31'], undefined);
});

test('serie 30/90 días y texto de la tendencia; sin historial = «Sin historial aún»', () => {
  const h = { '2026-09-01': { indice: 95, banda: 'SALUDABLE' }, '2026-12-10': { indice: 88, banda: 'PRECAUCION' }, '2027-01-01': { indice: 72, banda: 'ALERTA' }, malo: { indice: 'x' } };
  assert.equal(serieSalud(h, { dias: 30, hoy: '2027-01-01' }).length, 2);
  assert.equal(serieSalud(h, { dias: 90, hoy: '2027-01-01' }).length, 2);
  assert.equal(serieSalud(h, { dias: 0, hoy: '2027-01-01' }).length, 3);
  assert.equal(serieSalud(null).length, 0);
  assert.equal(textoTendenciaSalud([]), 'Sin historial aún');
  assert.match(textoTendenciaSalud(serieSalud(h, { dias: 30, hoy: '2027-01-01' })), /Último 72 \(Alerta\) el 01-01-2027 · desde el 10-12-2026: 88 · −16 puntos/);
});

test('línea de tiempo: cambio de banda o salto ≥ 10 puntos son eventos; cambios chicos no', () => {
  const h = {
    '2026-12-01': { indice: 95, banda: 'SALUDABLE' },
    '2026-12-02': { indice: 91, banda: 'SALUDABLE' }, // −4: nada
    '2026-12-03': { indice: 89, banda: 'PRECAUCION' }, // cambio de banda
    '2026-12-04': { indice: 85, banda: 'PRECAUCION' }, // −4: nada
    '2026-12-05': { indice: 75, banda: 'PRECAUCION' }, // −10: salto
    '2026-12-06': { indice: 74, banda: 'ALERTA' } // banda
  };
  const ev = eventosCambioSalud(h, { mh: 'MH2704' });
  assert.deepEqual(ev.map((e) => e.fecha), ['2026-12-03', '2026-12-05', '2026-12-06']);
  assert.equal(ev[0].titulo, 'Índice 91 → 89 · Saludable → Precaución');
  assert.equal(ev[1].detalle, 'Baja 10 puntos respecto del 04-12-2026');
  assert.equal(ev[2].nivel, 'ALERTA');
  assert.match(ev[0].enlace, /centro-operaciones\.html\?mh=MH2704#coSaludTendencia/);
  assert.deepEqual(eventosCambioSalud({}, { mh: 'MH2704' }), []);
  const linea = construirLineaTiempoEquipo({ mh: 'MH2704', saludGuardada: { historial: h } }, { ahora: AHORA });
  const sal = linea.filter((e) => e.fuente === 'salud');
  assert.equal(sal.length, 3);
  assert.equal(sal[0].fecha, '2026-12-06');
  assert.ok(FUENTES_LINEA.some((f) => f.clave === 'salud'));
  assert.equal(construirLineaTiempoEquipo({ mh: 'MH2704' }, { ahora: AHORA }).filter((e) => e.fuente === 'salud').length, 0);
});

test('resumenSaludActual: null sin índice', () => {
  assert.equal(resumenSaludActual(null), null);
  assert.equal(resumenSaludActual({ score: 100, banda: 'SALUDABLE', factores: [] }).descuentos.length, 0);
});

test('historialConActual: copia local de ayer + «actual» de hoy = hoy ya guardado (no reescribe el día)', () => {
  const ayer = { '2026-12-31': { indice: 80, banda: 'PRECAUCION' } };
  const actual = { indice: 78, banda: 'PRECAUCION', descuentos: [], version: 2, calculadoEn: AHORA - 60 * 60 * 1000 };
  const h = historialConActual(ayer, actual, AHORA);
  assert.deepEqual(h['2027-01-01'], { indice: 78, banda: 'PRECAUCION' });
  assert.deepEqual(ayer, { '2026-12-31': { indice: 80, banda: 'PRECAUCION' } }, 'no muta la copia');
  // «actual» de otro día: no inventa punto de hoy; un punto de hoy ya presente no se pisa.
  assert.equal(historialConActual(ayer, { ...actual, calculadoEn: AHORA - 2 * 86400000 }, AHORA)['2027-01-01'], undefined);
  const conHoy = { '2027-01-01': { indice: 90, banda: 'SALUDABLE' } };
  assert.deepEqual(historialConActual(conHoy, actual, AHORA), conHoy);
  assert.deepEqual(historialConActual(null, null, AHORA), {});
  // Con el día completado, el plan no vuelve a escribir lo mismo.
  const salud = { score: 78, banda: 'PRECAUCION', factores: [] };
  const act = resumenSaludActual(salud, { ahora: AHORA - 60 * 60 * 1000 });
  const op = { ahora: AHORA, habilitado: true };
  assert.equal(planGuardadoSalud('MH2704', salud, { actual: act, historial: historialConActual(ayer, act, AHORA) }, op), null);
  assert.ok(planGuardadoSalud('MH2704', salud, { actual: act, historial: ayer }, op), 'sin completar, la copia vieja haría reescribir el día');
});
