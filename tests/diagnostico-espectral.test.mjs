import test from 'node:test';
import assert from 'node:assert/strict';
import { leerEspectro, evaluarRodamiento, verificarVelocidad, patronesEje, osCfarUmbral, osCfarProbabilidad } from '../js/diagnostico-espectral.js';

// Ruido exponencial reproducible (LCG) + líneas
function espectro(lineas, { df = 0.25, fmax = 500, semilla = 7 } = {}) {
  let x = semilla;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const freqs = [];
  const mags = [];
  for (let f = 0; f <= fmax; f += df) {
    freqs.push(Math.round(f * 1000) / 1000);
    mags.push(0.02 * Math.sqrt(-Math.log(1 - rnd() * 0.999)));
  }
  for (const [hz, amp] of lineas) {
    const i = Math.round(hz / df);
    mags[i] += amp;
    if (mags[i - 1] != null) mags[i - 1] += amp * 0.3;
    if (mags[i + 1] != null) mags[i + 1] += amp * 0.3;
  }
  return { freqs, mags, df };
}

test('OS-CFAR: el umbral cumple la probabilidad pedida', () => {
  const t = osCfarUmbral(80, 40, 10, 0.01);
  assert.ok(Math.abs(osCfarProbabilidad(t, 80, 40) * 10 - 0.01) < 1e-9);
});

test('leerEspectro: CSV con encabezado, coma decimal y punto y coma', () => {
  const txt = 'Frecuencia;Amplitud\n' + Array.from({ length: 20 }, (_, i) => `${(i * 0.5).toFixed(1).replace('.', ',')};${(i % 3) / 10}`.replace(/(\d)\.(\d)/, '$1,$2')).join('\n');
  const e = leerEspectro(txt);
  assert.equal(e.freqs.length, 20);
  assert.equal(e.df, 0.5);
});

test('rodamiento: BPFO con armónicos queda respaldado', () => {
  const eje = 24.67;
  const bpfo = 3.57 * eje; // 88.07 Hz
  const e = espectro([[bpfo, 0.6], [2 * bpfo, 0.35], [3 * bpfo, 0.2]]);
  const r = evaluarRodamiento(e, { bpfo, bpfi: 5.43 * eje, bsf: 2.32 * eje, ftf: 0.397 * eje }, { ejeHz: eje });
  assert.equal(r.resultado, 'indicada');
  assert.equal(r.candidatos[0].clave, 'bpfo');
  assert.equal(r.chequeos.find((c) => c.clave === 'bpfi').estado, 'ausente');
});

test('rodamiento: ruido solo, sin indicación', () => {
  const eje = 24.67;
  const r = evaluarRodamiento(espectro([]), { bpfo: 3.57 * eje, bpfi: 5.43 * eje, bsf: 2.32 * eje, ftf: 0.397 * eje }, { ejeHz: eje });
  assert.equal(r.resultado, 'sin_indicacion');
});

test('rodamiento: línea sola sin familia queda sin confirmar', () => {
  const eje = 24.67;
  const bpfi = 5.43 * eje;
  const r = evaluarRodamiento(espectro([[bpfi, 0.6]]), { bpfi }, { ejeHz: eje });
  assert.equal(r.chequeos[0].estado, 'sin_confirmar');
  assert.equal(r.resultado, 'inconclusa');
});

test('velocidad: estima giro real y lo marca desviado', () => {
  const real = 1440 / 60;
  const e = espectro([[real, 1], [2 * real, 0.4], [3 * real, 0.2]]);
  const v = verificarVelocidad(e, 1480);
  assert.equal(v.estado, 'desviada');
  assert.ok(Math.abs(v.rpmEstimada - 1440) <= 15);
});

test('eje: desbalance y desalineación', () => {
  const eje = 24.75;
  assert.ok(patronesEje(espectro([[eje, 3]]), eje).some((p) => p.patron === 'Desbalance'));
  assert.ok(patronesEje(espectro([[eje, 0.5], [2 * eje, 0.8]]), eje).some((p) => p.patron === 'Desalineación'));
  assert.ok(patronesEje(espectro([[eje, 0.5], [0.5 * eje, 0.3], [1.5 * eje, 0.3]]), eje).some((p) => p.patron.startsWith('Soltura')));
});
