// Textos de WhatsApp (Ciclos, Hallazgos, Control SAP, Centro 360°, Decisión RUL):
// legibles línea por línea, sin undefined, sin fechas ISO ni decimales con punto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoCiclosWa, textoHallazgosWa, textoControlSapWa, textoCentro360Wa, ordenarHallazgosWa, separarUnidad } from '../js/reportes-wa.js';
import { dictaminarEquipo, textoJefatura } from '../js/decision-rul.js';
import { problemasReporte } from './validar-reporte.mjs';

const P = 'Mina Los Colorados';
const sinProblemas = (t) => assert.deepEqual(problemasReporte(t, { whatsapp: true }), [], t);

test('Decisión para jefatura: viñetas, coma decimal y fechas dd-mm-aaaa', () => {
  const DIA = 86400000;
  const ahora = Date.UTC(2026, 11, 26, 15);
  const pts = [5.2, 5.5, 5.8, 6.0, 6.15].map((v, i) => ({ ms: ahora - (4 - i) * 6 * DIA - 2 * DIA, val: v }));
  const r = dictaminarEquipo({ vibPts: pts, limites: { ab: 2.3, bc: 4.5, cd: 7.1 }, cf: 12.4, ahora });
  const t = textoJefatura('MH-2210', r, 'Chancado Primario');
  sinProblemas(t);
  assert.match(t, /^\*MH-2210 · Chancado Primario\*\nDecisión: \*/);
  assert.match(t, /\n\*Base\*\n• Vibración: 6,15 mm\/s/);
  assert.match(t, /\n\*Acción\*\n/);
});
