// Textos de WhatsApp (Ciclos, Hallazgos, Control SAP, Centro 360°, Decisión RUL):
// legibles línea por línea, sin undefined, sin fechas ISO ni decimales con punto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoCiclosWa, textoHallazgosWa, textoSeguridadWa, textoControlSapWa, textoCentro360Wa, ordenarHallazgosWa, separarUnidad } from '../js/reportes-wa.js';
import { dictaminarEquipo, textoJefatura } from '../js/decision-rul.js';
import { problemasReporte } from './validar-reporte.mjs';

const P = 'Mina Los Colorados';
const sinProblemas = (t) => assert.deepEqual(problemasReporte(t, { whatsapp: true }), [], t);

test('Hallazgos: formato unificado Título / Análisis / Recomendación sin próximo seguimiento interno', () => {
  const hall = [
    { equipo: 'MH-3105', area: 'Molienda', componente: 'Reductor Falk ', severidad: 'ALTA', estado: 'ACTIVO', descripcion: 'Fe 142 ppm.\nISO 4406 21/19/16', accion: 'Programar filtración', proximoSeg: '2026-12-30' },
    { equipo: 'MH-2210', area: 'Chancado Primario', componente: 'Rodamiento', severidad: 'CRITICA', estado: 'ACTIVO', descripcion: 'Velocidad 7.8 mm/s', aviso: '10458812', proximoSeg: '2026-12-24' },
    { equipo: 'MH-1450', severidad: 'MEDIA', estado: 'ACTIVO' },
    { equipo: 'MH-9', severidad: 'CRITICA', estado: 'RESUELTO' }
  ];
  const t = textoHallazgosWa({ planta: P, hoy: '2026-12-26', hallazgos: hall });
  sinProblemas(t);
  assert.deepEqual(ordenarHallazgosWa(hall.slice(0, 3)).map((h) => h.equipo), ['MH-2210', 'MH-3105', 'MH-1450']);
  assert.ok(t.indexOf('MH-2210') < t.indexOf('MH-3105'));
  assert.doesNotMatch(t, /MH-9/);
  assert.doesNotMatch(t, /Próximo seguimiento/);
  assert.match(t, /Título: Reductor Falk\n/);
  assert.match(t, /Análisis: Fe 142 ppm\. ISO 4406 21\/19\/16/);
  assert.match(t, /Recomendación: Programar filtración/);
  assert.match(t, /Velocidad 7,8 mm\/s/);
  assert.match(t, /📅 26-12-2026 · 3 activos \(1 crítico\)/);
});

test('Seguridad: usa encabezado común, fecha dd-mm-aaaa y campos unificados', () => {
  const t = textoSeguridadWa({
    riesgo: 'ALTO', fecha: '2026-12-29', hora: '09:30', area: 'AREA 52', lugar: 'Pasarela norte',
    equipo: 'MH2704', tipoCondicion: 'Baranda suelta', descripcion: 'Fijación 2.5 cm desplazada',
    accionInmediata: 'Segregar sector y reparar'
  }, P);
  sinProblemas(t);
  assert.match(t, /^\*Reporte de seguridad · Mina Los Colorados\*\n📅 29-12-2026 09:30 · 🔴 Riesgo ALTO/);
  assert.match(t, /• Título \/ condición: Baranda suelta/);
  assert.match(t, /• Análisis: Fijación 2,5 cm desplazada/);
  assert.match(t, /• Recomendación \/ acción inmediata: Segregar sector y reparar/);
});
