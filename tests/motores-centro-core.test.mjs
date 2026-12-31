// ============================================================================
// motores-centro-core.test.mjs — viscosidad como banda en el Centro 360°,
// tarjetas con rango o «Datos insuficientes», chips y ventana crítica.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { evaluarAceiteCentro, esSerieBanda, evaluarMotoresEquipo, ventanaCriticaMotores } from '../js/motores-centro-core.js';
import { evaluarAceite360, buildCrossSeries } from '../js/centro-360-core.js';
import { componenteAceite, serieVibracion, T0, DIA } from './fixtures/motores-sinteticos.mjs';

const LIM = { ab: 1.4, bc: 2.8, cd: 4.5 };
const VISC = { id: 'RE', meta: { lubricante: 'Mobilgear 600 XP 320' }, variables: [{ key: 'v', name: 'Viscosidad 40 °C (cSt)', limit: '288 - 352' }, { key: 'f', name: 'Fierro (Fe) ppm', limit: '100' }], samples: [{ fecha: '2026-12-01', values: { v: '324', f: '12' } }] };

test('esSerieBanda reconoce viscosidad y no el índice de viscosidad', () => {
  assert.equal(esSerieBanda('[ACEITE RE] Viscosidad 40 °C (cSt)'), true);
  assert.equal(esSerieBanda({ label: 'Visc 100' }), true);
  assert.equal(esSerieBanda('Índice de viscosidad'), false);
  assert.equal(esSerieBanda('Fierro (Fe) ppm'), false);
});

test('una viscosidad sana ya no deja el aceite «crítico» (antes sí, contra 100)', () => {
  // centro-360-core (PanchItA, dictamen, amenazas-pptx) usa la misma banda: ya no sale crítico
  assert.equal(evaluarAceite360({ RE: VISC }).oilCrit, false);
  assert.equal(evaluarAceite360({ RE: VISC }).oilWarn, false);
  const r = evaluarAceiteCentro({ RE: VISC });
  assert.equal(r.oilCrit, false);
  assert.equal(r.oilWarn, false);
  const alta = evaluarAceiteCentro({ RE: { ...VISC, samples: [{ fecha: '2026-12-01', values: { v: '380', f: '12' } }] } });
  assert.equal(alta.oilCrit, true);
  assert.match(alta.oilSummaryParts.join(' '), /Viscosidad.*\+1[89] %/);
  const baja = evaluarAceiteCentro({ RE: { ...VISC, samples: [{ fecha: '2026-12-01', values: { v: '284', f: '12' } }] } });
  assert.equal(baja.oilWarn, true);
  assert.equal(evaluarAceiteCentro({ RE: { ...VISC, samples: [{ fecha: '2026-12-01', values: { v: '324', f: '120' } }] } }).oilCrit, true);
});

function seriesVib(pts, etiqueta) {
  return { id: `VIB::[VIB] ${etiqueta} (mm/s)`, label: `[VIB] ${etiqueta} (mm/s)`, unit: 'mm/s', source: 'vib', points: pts.map((p) => ({ fecha: new Date(p.ms).toISOString().slice(0, 10), val: p.val })) };
}

test('equipo con falla de aceite sin registrar: chip de cambio detectado y RUL del ciclo vigente', () => {
  const g = componenteAceite({ semilla: 12, falla: true, ciclos: 3, pRegistro: 0, cadenciaDias: 21, factorFalla: 2.2, pRelleno: 0 });
  while (Number(g.comp.samples.at(-1).values.fe) > 92) g.comp.samples.pop();
  const ahora = Date.parse(`${g.comp.samples.at(-1).fecha}T00:00:00Z`) + 3 * DIA;
  const m = evaluarMotoresEquipo({ series: [], oilComponents: { RE: g.comp }, limites: LIM, ahora });
  assert.ok(m.chips.some((c) => /Cambio de aceite detectado/.test(c.texto)), JSON.stringify(m.chips));
  assert.match(m.tarjetaOil.sub, /Fierro/);
  assert.ok(['ok', 'superado', 'insuficiente', 'estable'].includes(m.aceite.rul.estado));
  assert.equal(m.vibracion.puntos.length, 0);
});

test('vibración por punto: intervención detectada, alerta confirmada y tarjeta con rango', () => {
  const motor = serieVibracion({ semilla: 7, base: 1.2, reparacionDia: 300, dias: 470 });
  const red = serieVibracion({ semilla: 8, base: 1.1, fallaDia: 520, inicioDegradacion: 190, dias: 470 });
  const series = [seriesVib(motor, 'Motor M1H'), seriesVib(red, 'Reductor R1V')];
  const m = evaluarMotoresEquipo({ series, limites: LIM, ahora: T0 + 470 * DIA });
  assert.equal(m.vibracion.puntos.length, 2);
  assert.ok(m.chips.some((c) => /Intervención detectada · Motor M1H/.test(c.texto)), JSON.stringify(m.chips.map((c) => c.texto)));
  assert.ok(m.chips.some((c) => /Reductor R1V/.test(c.texto)));
  assert.match(m.tarjetaVib.valor, /P10–P90|Superado|Datos insuficientes|Estable/);
  const vc = ventanaCriticaMotores(m);
  assert.equal(vc.insuficiente, false);
  assert.equal(vc.fuente, 'vib');
});

test('sin base: «Datos insuficientes» en la ventana crítica (no un número inventado)', () => {
  const pocos = seriesVib([{ ms: T0, val: 2 }, { ms: T0 + 14 * DIA, val: 2.6 }, { ms: T0 + 28 * DIA, val: 3.1 }], 'Motor M1H');
  const m = evaluarMotoresEquipo({ series: [pocos], limites: LIM, ahora: T0 + 30 * DIA });
  const vc = ventanaCriticaMotores(m);
  assert.equal(vc.valor, 'Datos insuficientes');
  assert.equal(vc.insuficiente, true);
  assert.match(vc.sub, /mínimas/);
  assert.equal(m.tarjetaVib.valor, 'Datos insuficientes');
});

test('el rango nocturno manda en la vibración de la ventana crítica', () => {
  const m = evaluarMotoresEquipo({ series: [], limites: LIM, ahora: T0 });
  const vc = ventanaCriticaMotores(m, { p50: 40, p10: 25, p90: 70, superado: false });
  assert.equal(vc.dias, 40);
  assert.match(vc.sub, /nocturno/);
});

test('las series del Centro (buildCrossSeries) entran sin el máximo global', () => {
  const rec = (fecha, a, b) => ({ fecha, points: [{ componente: 'Motor', punto: 'M1H', vib: a }, { componente: 'Reductor', punto: 'R1V', vib: b }] });
  const s = buildCrossSeries([rec('2026-10-01', '1,2', '2'), rec('2026-11-01', '1,3', '2,1'), rec('2026-12-01', '1,2', '2,2')], {});
  const m = evaluarMotoresEquipo({ series: s, limites: LIM, ahora: Date.parse('2026-12-05T00:00:00Z') });
  assert.equal(m.vibracion.puntos.length, 2);
});

test('el Centro 360° usa los motores y muestra la sección con textContent (sin innerHTML)', () => {
  const src = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.match(src, /from '\.\/motores-centro-core\.js\?v=/);
  assert.match(src, /evaluarMotoresEquipo\(\{/);
  assert.match(src, /ventanaCriticaMotores\(motores, rangoVib\)/);
  const fn = src.slice(src.indexOf('function renderMotores'), src.indexOf('function renderSaludPorQue'));
  assert.doesNotMatch(fn, /innerHTML/);
  const tsx = fs.readFileSync('src/paginas/centro-operaciones-secciones.tsx', 'utf8');
  for (const id of ['coMotoresBox', 'coMotoresEstado', 'coMotoresChips', 'coMotoresRazones']) assert.match(tsx, new RegExp(`id="${id}"`));
});

test('OM de Control SAP «cambio de aceite» (cierre 3 días tarde): chip «confirmado (OM …)»; relleno no cuenta', () => {
  const g = componenteAceite({ semilla: 12, falla: true, ciclos: 3, pRegistro: 0, cadenciaDias: 21, factorFalla: 2.2, pRelleno: 0, nombre: 'RE2704' });
  while (Number(g.comp.samples.at(-1).values.fe) > 92) g.comp.samples.pop();
  const ahora = Date.parse(`${g.comp.samples.at(-1).fecha}T00:00:00Z`) + 3 * DIA;
  const fNuevo = g.comp.samples[g.cambiosReales.at(-1)].fecha;
  const tarde = new Date(Date.parse(`${fNuevo}T00:00:00Z`) + 3 * DIA).toISOString().slice(0, 10);
  const sapOrders = [
    { numeroOrden: '31710101', tagEquipo: 'MH2704', estadoSAP: 'CTEC', descripcionTrabajo: 'CAMBIO DE ACEITE REDUCTOR', fechaCierre: tarde },
    { numeroOrden: '31710102', tagEquipo: 'MH2704', estadoSAP: 'CTEC', descripcionTrabajo: 'RELLENO ACEITE REDUCTOR', fechaCierre: tarde }
  ];
  const m = evaluarMotoresEquipo({ series: [], oilComponents: { RE: g.comp }, limites: LIM, ahora, sapOrders, mh: 'MH2704' });
  assert.equal(m.cambiosSap.length, 1);
  const chip = m.chips.find((c) => /Cambio de aceite confirmado \(OM 31710101\)/.test(c.texto));
  assert.ok(chip, JSON.stringify(m.chips));
  assert.equal(chip.tono, 'ok');
  assert.match(chip.titulo, /química también/);
  assert.ok(!m.chips.some((c) => /Cambio de aceite detectado/.test(c.texto)));
  const src = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.match(src, /sapOrders: \(currentData && currentData\.sapOrders\) \|\| \[\]/);
});
