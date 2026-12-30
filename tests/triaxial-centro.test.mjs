// Tendencia triaxial X/Y/Z en el Centro 360° (roadmap fase 4): las lecturas
// diarias Dynamox con ejeX/ejeY/ejeZ arman una serie por punto y métrica; sin
// ejes no hay gráfico.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seriesTriaxiales, ensamblarDatosEquipo360 } from '../js/centro-360-core.js';
import { marcadoPagina } from './marcado-paginas.mjs';

const lect = (dia, x, y, z, extra = {}) => ({ idSensor: 'DY1', tagEquipo: 'MH2709', puntoMedicion: 'Motor LA', fechaHoraDescarga: dia, metrica: 'velocidad', unidad: 'mm/s', ejeX: x, ejeY: y, ejeZ: z, ...extra });

test('seriesTriaxiales: una serie por punto y métrica, ordenada por fecha y sin días detenidos', () => {
  const s = seriesTriaxiales([
    lect('2026-12-20', 1.2, 2.5, 1.0),
    lect('2026-12-18', 1.0, 2.0, 0.9),
    lect('2026-12-19', 0.01, 0.02, 0.01, { equipoDetenido: true }),
    lect('2026-12-20', 1.4, null, null), // segundo archivo del mismo día: máximo por eje
    lect('2026-12-20', 0.3, 0.4, 0.2, { metrica: 'aceleracion', unidad: 'g' }),
    { idSensor: 'DY2', fechaHoraDescarga: '2026-12-20', rms: 3 } // sin ejes: no entra
  ]);
  assert.deepEqual(s.map((x) => x.id), ['Motor LA::velocidad', 'Motor LA::aceleracion']);
  assert.deepEqual(s[0].puntos, [
    { fecha: '2026-12-18', x: 1.0, y: 2.0, z: 0.9 },
    { fecha: '2026-12-20', x: 1.4, y: 2.5, z: 1.0 }
  ]);
  assert.equal(s[0].unidad, 'mm/s');
  assert.equal(s[1].unidad, 'g');
  assert.deepEqual(seriesTriaxiales([{ rms: 2, fechaHoraDescarga: '2026-12-01' }]), []);
});

test('ensamblarDatosEquipo360 deja la tendencia triaxial en dynamox.triaxial', () => {
  const d = ensamblarDatosEquipo360('MH2709', { dynRaw: { a: lect('2026-12-18', 1, 2, 3), b: lect('2026-12-19', 1.1, 2.1, 3.1) } });
  assert.equal(d.dynamox.triaxial.length, 1);
  assert.equal(d.dynamox.triaxial[0].puntos.length, 2);
  assert.deepEqual(ensamblarDatosEquipo360('MH2709', {}).dynamox.triaxial, []);
});

test('Centro 360° muestra la sección triaxial solo con ejes y respeta la ventana de tiempo', () => {
  const js = readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const html = marcadoPagina('centro-operaciones.html');
  assert.match(html, /id="coTriaxialSection" class="hidden/);
  assert.match(js, /sec\.classList\.toggle\('hidden', !lista\.length\)/);
  assert.match(js, /const pts = filterSeriesPointsByGlobalRange\(serie\.puntos, \{ source: 'vib' \}\)/);
  assert.match(js, /renderCrossChart\(\);\n    try \{ renderTriaxial\(\); \}/);
});
