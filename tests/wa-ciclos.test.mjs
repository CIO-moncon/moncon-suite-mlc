// Textos de WhatsApp (Ciclos, Hallazgos, Control SAP, Centro 360°, Decisión RUL):
// legibles línea por línea, sin undefined, sin fechas ISO ni decimales con punto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoCiclosWa, textoHallazgosWa, textoControlSapWa, textoCentro360Wa, ordenarHallazgosWa, separarUnidad } from '../js/reportes-wa.js';
import { dictaminarEquipo, textoJefatura } from '../js/decision-rul.js';
import { problemasReporte } from './validar-reporte.mjs';

const P = 'Mina Los Colorados';
const sinProblemas = (t) => assert.deepEqual(problemasReporte(t, { whatsapp: true }), [], t);

test('Ciclos: un dato por línea, fechas dd-mm-aaaa y sin undefined con campos vacíos', () => {
  const t = textoCiclosWa({
    planta: P, fechaCorte: '2026-12-26', total: 7, medidos: 1,
    areasResumen: [{ area: 'Chancado Primario', pctCumplimiento: 50, medidos: 1, pendientes: 1, noMedidos: 0 }],
    seguimientos: [{ equipo: 'MH-2001', cycleDays: 7, note: 'Rodamiento LA con BPFO' }],
    proximos: [{ equipo: 'MH-2215', area: 'Chancado Primario', critico: true, diasRestantes: 3, nextDateStr: '2026-12-29', projectedPms: '2026-S01' }],
    vencidos: [{ equipo: 'MH-1450', diasRestantes: -4 }],
    standBy: Array.from({ length: 12 }, (_, i) => ({ equipo: `MH-40${i}` }))
  });
  sinProblemas(t);
  assert.match(t, /^\*Control de ciclos · Mina Los Colorados\*\n📅 Corte: 26-12-2026/);
  assert.match(t, /• \*MH-2001\* · Sin área\n   Ciclo 7 días · Última medición: sin fecha/);
  assert.match(t, /Vence en 3 días \(29-12-2026\) · Semana 2026-S01/);
  assert.match(t, /… y 2 más/);
  assert.doesNotMatch(t, /\|/);
  assert.doesNotMatch(t, /[✓⊘]/);
});
