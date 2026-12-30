// Textos de WhatsApp (Ciclos, Hallazgos, Control SAP, Centro 360°, Decisión RUL):
// legibles línea por línea, sin undefined, sin fechas ISO ni decimales con punto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoCiclosWa, textoHallazgosWa, textoControlSapWa, textoCentro360Wa, ordenarHallazgosWa, separarUnidad } from '../js/reportes-wa.js';
import { dictaminarEquipo, textoJefatura } from '../js/decision-rul.js';
import { problemasReporte } from './validar-reporte.mjs';

const P = 'Mina Los Colorados';
const sinProblemas = (t) => assert.deepEqual(problemasReporte(t, { whatsapp: true }), [], t);

test('Centro 360°: sin &amp;, unidades después del número y coma decimal', () => {
  const t = textoCentro360Wa({
    mh: 'MH-2210', area: 'Chancado Primario', salud: 40, estado: 'CRÍTICO', cicloDias: 14, hallazgosActivos: 2, sapPendientes: 1, sapTotal: 3,
    vibracion: 7.83, temperatura: 78.4, aceite: [{ ...separarUnidad('REDUCTOR Fierro (Fe) ppm'), valor: 142 }],
    decision: { titulo: 'Intervenir', confianza: 'MEDIA' }, recomendaciones: ['Inspeccionar sellos &amp; retenes.', 'Emitir <strong>Aviso A2</strong>.']
  });
  sinProblemas(t);
  assert.match(t, /• Vibración máx\.: 7,83 mm\/s\n• Temperatura máx\.: 78,4 °C/);
  assert.match(t, /• Aceite: REDUCTOR Fierro \(Fe\) 142 ppm/);
  assert.match(t, /2\. Emitir Aviso A2\./);
  assert.match(t, /sellos & retenes/);
  sinProblemas(textoCentro360Wa({ mh: 'MH-1' }));

  const conCabecera = textoCentro360Wa({ planta: P, fecha: '2026-12-30', mh: 'MH-2210', area: 'Chancado Primario' });
  sinProblemas(conCabecera);
  assert.match(conCabecera, /^\*Resumen 360° · MH-2210 · Mina Los Colorados\*\n📅 30-12-2026\n/);
});
