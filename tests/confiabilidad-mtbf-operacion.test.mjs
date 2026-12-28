// ============================================================================
// confiabilidad-mtbf-operacion.test.mjs — cierre auditoría 2026-12-26 (#7).
// MTBF por familia: con datos de Paradas, tiempo de operación (calendario −
// horas detenidas) como columna principal y calendario como secundaria.
// Sin Paradas, queda solo calendario.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
import { calcularMtbfPorFamilia } from '../js/confiabilidad-core.js';

const activos = {
  MH2701: { area: 'AREA 52', descripcion: 'Bomba 1' },
  MH2702: { area: 'AREA 52', descripcion: 'Bomba 2' },
  MH5101: { area: 'AREA 51', descripcion: 'Chancador primario' }
};
const fam = (r, f) => r.find((x) => x.familia === f);
const HALL = [{ equipo: 'MH2701', severidad: 'CRITICA', fechaDeteccion: '2026-06-01' }];

test('sin Paradas: solo calendario (mtbfOperacionDias null, conParadas false)', () => {
  const b = fam(calcularMtbfPorFamilia(HALL, activos, 365), 'Bombas');
  assert.equal(b.mtbfDias, 730);
  assert.equal(b.conParadas, false);
  assert.equal(b.mtbfOperacionDias, null);
});

test('con Paradas: operación = (equipos × días × 24 − horas detenidas) / 24 / fallas', () => {
  const det = [
    { mh: 'MH2701', fecha: '2026-05-01', tipo: 'IMPREVISTA', horas: 24 },
    { mh: 'MH2702', fecha: '2026-05-10', tipo: 'PLANIFICADA', horas: 48 }
  ];
  const b = fam(calcularMtbfPorFamilia(HALL, activos, 365, { detenciones: det }), 'Bombas');
  assert.equal(b.eventos, 2, 'hallazgo + detención imprevista');
  assert.equal(b.mtbfDias, 365, 'calendario: 2 × 365 / 2');
  assert.equal(b.conParadas, true);
  assert.equal(b.horasDetenidas, 72, 'la planificada también resta tiempo de operación');
  assert.equal(b.mtbfOperacionDias, 363.5, '(2 × 365 × 24 − 72) / 24 / 2');
  assert.ok(b.mtbfOperacionDias < b.mtbfDias);
  // Familia sin fallas: no hay MTBF de operación.
  const c = fam(calcularMtbfPorFamilia(HALL, activos, 365, { detenciones: det }), 'Chancadores');
  assert.equal(c.mtbfOperacionDias, null);
});

test('las horas detenidas de un equipo no pasan de la ventana y el área filtra Paradas', () => {
  const det = [{ mh: 'MH2701', fecha: '2026-05-01', tipo: 'IMPREVISTA', horas: 99999 }];
  const b = fam(calcularMtbfPorFamilia([], activos, 10, { detenciones: det }), 'Bombas');
  assert.equal(b.horasDetenidas, 240);
  assert.equal(b.mtbfOperacionDias, 10, '(2 × 240 − 240) / 24 / 1');
  const soloA51 = calcularMtbfPorFamilia(HALL, activos, 365, { area: 'AREA 51', detenciones: det });
  assert.ok(soloA51.every((m) => m.conParadas === false), 'detención de otra área no cuenta como dato de Paradas');
});

test('la tabla: con Paradas 5 columnas (operación principal + calendario rotulado), sin Paradas 4', async () => {
  const src = fs.readFileSync('js/confiabilidad.js', 'utf8').replace(/\r\n/g, '\n');
  const ini = src.indexOf('const TH_CALENDARIO');
  const fin = src.indexOf('\n}\n', src.indexOf('export function encabezadoMtbf')) + 2;
  const encabezadoMtbf = new Function(`${src.slice(ini, fin).replace('export function', 'function')}; return encabezadoMtbf;`)();
  const con = encabezadoMtbf(true);
  const sin = encabezadoMtbf(false);
  assert.equal((con.match(/<th /g) || []).length, 5);
  assert.equal((sin.match(/<th /g) || []).length, 4);
  assert.ok(con.indexOf('MTBF operación (días)') < con.indexOf('Calendario (días)'), 'operación primero');
  assert.match(con, /title="Intervalo en tiempo calendario[^"]*"/);
  assert.ok(!/operación \(días\)/.test(sin));
  assert.match(sin, /Intervalo \(días\)/);
  const render = src.slice(src.indexOf('const conParadas = mtbf.some'), src.indexOf("const detEl = document.getElementById('confDetPlanta')"));
  assert.match(render, /mtbfHead\.innerHTML = encabezadoMtbf\(conParadas\)/);
  assert.match(render, /text-\[var\(--mp-text-muted\)\]">\$\{cal\(m\)\}/, 'calendario como columna secundaria');
  assert.match(marcadoPagina('confiabilidad.html'), /<thead id="mtbfHead">/);
});
