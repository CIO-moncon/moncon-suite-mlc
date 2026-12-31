// ============================================================================
// motores-backtest.test.mjs — El backtest sintético (semillas fijas) debe
// mostrar que los motores nuevos mejoran a los anteriores. Si un cambio
// futuro empeora alguna métrica, esta prueba falla. Cifras de referencia en
// docs/motores-analisis.md.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { backtestVibracion, backtestAceite, backtestSap } from './motores-backtest.mjs';

const vib = backtestVibracion();
const oil = backtestAceite();
const sap = backtestSap();

test('vibración: el RUL nuevo se equivoca menos que calcularRul (MAE en días)', () => {
  assert.ok(vib.rulMaeDespues < vib.rulMaeAntes * 0.5, JSON.stringify(vib));
  assert.ok(vib.rulMaeDespues <= 40);
});

test('vibración: el rango P10–P90 cubre al menos 75 % de las fallas reales', () => {
  assert.ok(vib.coberturaP10P90 >= 75, `${vib.coberturaP10P90} %`);
});

test('vibración: no da plazos en equipos sanos y sigue dando número en la mayoría de las fallas', () => {
  assert.equal(vib.numerosFalsosSanosDespues, 0);
  assert.ok(vib.numerosFalsosSanosAntes > 0);
  assert.ok(vib.rulConNumeroDespues >= 75);
});

test('vibración: menos falsas alarmas, aviso temprano y detección antes de la falla', () => {
  assert.ok(vib.falsasAlarmasDespues <= vib.falsasAlarmasAntes);
  assert.ok(vib.falsasAlarmasDespues <= 1);
  assert.ok(vib.avisoTempranoDespues >= 90 && vib.avisoTempranoDespues > vib.avisoTempranoAntes);
  assert.ok(vib.deteccionUltimos30dDespues >= vib.deteccionUltimos30dAntes);
});

test('aceite: detecta ≥ 95 % de los cambios de aceite sin inventar cambios ni confundir rellenos', () => {
  assert.ok(oil.deteccionCambiosDespues >= 95, JSON.stringify(oil));
  assert.ok(oil.deteccionCambiosDespues > oil.deteccionCambiosAntes);
  assert.equal(oil.cambiosFalsosDespues, 0);
  assert.match(oil.rellenosConfundidosConCambio, /^0 de /);
});

test('aceite: menos falsas alarmas en componentes sanos y aviso antes del crítico', () => {
  assert.ok(oil.falsasAlarmasDespues <= oil.falsasAlarmasAntesSinViscosidad, JSON.stringify(oil));
  assert.ok(oil.falsasAlarmasDespues < oil.falsasAlarmasAntes);
  assert.equal(oil.avisoAntesDelCriticoDespues, 100);
});

test('aceite: el RUL por ciclo vigente se equivoca mucho menos que la regresión sobre toda la historia', () => {
  assert.ok(oil.rulMaeDespues < oil.rulMaeAntes * 0.3, JSON.stringify(oil));
  assert.ok(oil.rulConNumeroDespues >= oil.rulConNumeroAntes);
});

test('Control SAP: las OM de cambio de aceite (cierre 0–10 días tarde) confirman ≥ 95 % de los cambios; el ruido (relleno, muestra, fuga, filtro, otro compartimento, pendientes) no inventa ninguno', () => {
  assert.ok(sap.confirmadosPorOm >= 95, JSON.stringify(sap));
  assert.equal(sap.cambiosFalsosPorOm, 0);
  assert.ok(sap.omDeRuido >= 100 && sap.omPendientes > 0);
});
