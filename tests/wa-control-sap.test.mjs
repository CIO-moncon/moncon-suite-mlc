// Textos de WhatsApp (Ciclos, Hallazgos, Control SAP, Centro 360°, Decisión RUL):
// legibles línea por línea, sin undefined, sin fechas ISO ni decimales con punto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoCiclosWa, textoHallazgosWa, textoControlSapWa, textoCentro360Wa, ordenarHallazgosWa, separarUnidad } from '../js/reportes-wa.js';
import { dictaminarEquipo, textoJefatura } from '../js/decision-rul.js';
import { problemasReporte } from './validar-reporte.mjs';

const P = 'Mina Los Colorados';
const sinProblemas = (t) => assert.deepEqual(problemasReporte(t, { whatsapp: true, lineasLargas: true }), [], t);

const kpis = { pmsTotal: 47, pmsExec: 41, adherenciaPct: 87.234, consolidadoPct: 91.333, emergentesExec: 6, notifiedTotal: 39, adjuntosPct: 76.05, withAttachment: 30, withoutAttachment: 9, ctecTotal: 22, emergentesTotal: 6, reprogTotal: 3 };

test('Control SAP: concordancia correcta, sin asterisco suelto ni compromiso fijo', () => {
  const una = textoControlSapWa({
    planta: P, fecha: '2026-12-26', semana: '2026-S52', alcanceHallazgos: 'DAY', kpis,
    ordenes: [{ tagEquipo: 'MH-1450', estadoSAP: 'PENDIENTE', tieneAdjunto: false }, { tagEquipo: 'MH-3105', area: 'Molienda', numeroOrden: '400', estadoSAP: 'NOTI', tieneAdjunto: true }],
    hallazgos: []
  });
  sinProblemas(una);
  assert.match(una, /Queda 1 equipo pendiente de notificación en SAP\./);
  assert.match(una, /✅ \*Notificadas con anexo: 1\*/);
  assert.match(una, /• \*MH-1450\* · Sin área\n   OM: sin número/);
  assert.match(una, /Adherencia programa: \*87,2%\* \(41 de 47\)/);
  assert.doesNotMatch(una, /sin falta|mañana se subirá/i);
  assert.doesNotMatch(una, /OM 3\*/);
  assert.doesNotMatch(una, /los siguientes equipo /);
  const dos = textoControlSapWa({ planta: P, fecha: '2026-12-26', kpis, ordenes: [{ estadoSAP: 'PENDIENTE' }, { estadoSAP: 'CTEC' }], compromiso: 'Se regulariza el lunes.' });
  sinProblemas(dos);
  assert.match(dos, /Quedan 2 equipos pendientes de notificación y\/o anexo en SAP\./);
  assert.match(dos, /Se regulariza el lunes\./);
  const vacio = textoControlSapWa({ planta: P, fecha: '2026-12-26', kpis: {}, ordenes: [] });
  sinProblemas(vacio);
});
