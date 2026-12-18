import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularIndiceSaludEquipo, evaluarAlarmaEstadistica3Sigma } from '../js/indice-salud.js';
import { calcularFrecuenciasRodamiento, calcularEngraneBandas, generarMarcadoresEspectro } from '../js/espectros-frecuencias.js';
import { construirResumenMensual } from '../js/informe-mensual.js';

test('FASE 6: índice de salud 0..100 penaliza vibración, aceite, hallazgos y días sin medir', () => {
  const sano = calcularIndiceSaludEquipo({ nivelVibracion: 'NORMAL', diasSinMedir: 10 });
  assert.equal(sano.score, 100);
  assert.equal(sano.banda, 'SALUDABLE');

  const critico = calcularIndiceSaludEquipo({
    nivelVibracion: 'CRITICO',
    nivelAceite: 'ALERTA',
    hallazgosAbiertos: [{ estado: 'ACTIVO', severidad: 'CRITICA' }],
    diasSinMedir: 38
  });
  assert.equal(critico.score, 100 - 35 - 15 - 10 - 10); // 30
  assert.equal(critico.banda, 'CRITICO');
});

test('FASE 6: alarma estadística media + 3 sigma detecta salto anómalo', () => {
  const hist = [1.2, 1.3, 1.1, 1.25, 1.15, 1.2];
  const normal = evaluarAlarmaEstadistica3Sigma(1.28, hist);
  assert.equal(normal.activa, false);
  const pico = evaluarAlarmaEstadistica3Sigma(3.5, hist);
  assert.equal(pico.activa, true);
});

test('FASE 6: espectros calcula 1X, 2X, 3X, GMF y BPFO/BPFI/BSF/FTF', () => {
  const rod = calcularFrecuenciasRodamiento({ rpm: 1500, nBolillos: 10, bd: 15, pd: 75 });
  assert.equal(rod.f1X, 25);
  assert.equal(rod.f2X, 50);
  assert.equal(rod.f3X, 75);
  assert.ok(rod.bpfo > 0 && rod.bpfi > rod.bpfo && rod.bsf > 0 && rod.ftf > 0);

  const eng = calcularEngraneBandas({ rpm: 1500, zDientes: 20 });
  assert.equal(eng.gmf, 500);
  assert.deepEqual(eng.bandasLaterales, [475, 525]);

  const markers = generarMarcadoresEspectro({ rpm: 1500, nBolillos: 10, bd: 15, pd: 75, zDientes: 20 });
  assert.ok(markers.some((m) => m.label === 'BPFO') && markers.some((m) => m.label === 'GMF+1X'));
});

test('FASE 6: resumen mensual calcula fallas evitadas y top 10 equipos en riesgo', () => {
  const resumen = construirResumenMensual({
    activos: { MH2712: { area: 'AR52', criticidad: 'CRITICO' }, MH2713: { area: 'AR52', criticidad: 'NORMAL' } },
    hallazgos: {
      h1: { equipo: 'MH2712', estado: 'RESUELTO' },
      h2: { equipo: 'MH2712', estado: 'ACTIVO', severidad: 'CRITICA' }
    },
    sapOrdenes: { o1: { tipoOrden: 'PMS_PROGRAMADO', estadoSAP: 'CTEC' } }
  });
  assert.equal(resumen.fallasEvitadas, 1);
  assert.equal(resumen.valorEstimadoEvitadoUsd, 15000);
  assert.equal(resumen.top10Riesgo[0].mh, 'MH2712');
});
