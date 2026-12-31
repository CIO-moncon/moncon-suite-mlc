// ============================================================================
// aceite-tendencias-core.test.mjs — cambios de aceite (registro, horas,
// metales, aditivos, viscosidad), rellenos, filtración, ciclos, límites
// ASTM D7720, velocidad, modo, compartimentos mezclados y unidades.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarComponente, detectarCambiosAceite, ciclosDeAceite, limitesD7720, velocidadCambio,
  incrementosNormalizados, compartimentosMezclados, evaluarComponenteAceite, evaluarAceiteEquipo,
  cambiosRegistrados, viscosidadNominal, pistasCausa, clasificarModo, MIN_MUESTRAS_ESTADISTICA
} from '../js/aceite-tendencias-core.js';
import { componenteAceite } from './fixtures/motores-sinteticos.mjs';

const VARS = [
  { key: 'fe', group: 'Desgaste PPM', name: 'Fierro (Fe) ppm', limit: '100' },
  { key: 'cu', group: 'Desgaste PPM', name: 'Cobre (Cu) ppm', limit: '50' },
  { key: 'cr', group: 'Desgaste PPM', name: 'Cromo (Cr) ppm', limit: '15' },
  { key: 'si', group: 'Contaminación PPM', name: 'Silicio (Si) ppm', limit: '35' },
  { key: 'al', group: 'Desgaste PPM', name: 'Aluminio (Al) ppm', limit: '25' },
  { key: 'agua', group: 'Contaminación', name: 'Agua (%)', limit: '0,05' },
  { key: 'zn', group: 'Aditivos PPM', name: 'Zinc (Zn) ppm' },
  { key: 'p', group: 'Aditivos PPM', name: 'Fósforo (P) ppm' },
  { key: 'visc', group: 'Viscosidad', name: 'Viscosidad 40 °C (cSt)' },
  { key: 'tan', group: 'Degradación', name: 'TAN (mg KOH/g)' }
];
const comp = (samples, extra = {}) => ({ id: 'RED', sheetName: 'REDUCTOR', meta: { lubricante: 'Mobilgear 600 XP 320' }, variables: VARS, samples, ...extra });
const m = (fecha, values, extra = {}) => ({ fecha, values, ...extra });

test('normaliza: orden por fecha, agua % → ppm, <LD y celdas vacías', () => {
  const { muestras } = normalizarComponente(comp([
    m('2026-03-01', { fe: '12', agua: '0,02' }),
    m('2026-01-01', { fe: '<5', agua: '' }),
    m('', { fe: '99' }),
    m('15-02-2026', { fe: 'SINREG', agua: '0.01' })
  ]));
  assert.deepEqual(muestras.map((x) => x.fecha), ['2026-01-01', '2026-02-15', '2026-03-01']);
  assert.equal(muestras[0].ld.fe, true);
  assert.equal(muestras[1].v.fe, null);
  assert.equal(muestras[2].v.agua, 200);
  assert.equal(muestras[1].v.agua, 100);
});

test('viscosidad nominal desde el grado ISO VG; sin grado, mediana histórica', () => {
  const c = comp([m('2026-01-01', { visc: '318' })]);
  assert.equal(viscosidadNominal(c, normalizarComponente(c).muestras).valor, 320);
  const c2 = { ...c, meta: {} , samples: [m('2026-01-01', { visc: '210' }), m('2026-02-01', { visc: '230' })] };
  assert.equal(viscosidadNominal(c2, normalizarComponente(c2).muestras).valor, 220);
});

test('cambio de aceite detectado por química (metales caen, aditivos y viscosidad vuelven)', () => {
  const c = comp([
    m('2026-01-01', { fe: '20', cu: '4', cr: '1', zn: '400', p: '350', visc: '322', tan: '0.4' }),
    m('2026-02-01', { fe: '45', cu: '8', cr: '2', zn: '330', p: '300', visc: '345', tan: '0.9' }),
    m('2026-03-01', { fe: '70', cu: '12', cr: '3', zn: '290', p: '270', visc: '352', tan: '1.3' }),
    m('2026-04-01', { fe: '6', cu: '1.5', cr: '0.5', zn: '405', p: '352', visc: '321', tan: '0.4' })
  ]);
  const { muestras } = normalizarComponente(c);
  const cambios = detectarCambiosAceite(muestras, { nominalVisc: 320 });
  assert.equal(cambios.length, 1);
  assert.equal(cambios[0].tipo, 'cambio');
  assert.equal(cambios[0].origen, 'detectado');
  assert.equal(cambios[0].fecha, '2026-04-01');
  assert.ok(cambios[0].confianza >= 0.8, `confianza ${cambios[0].confianza}`);
  assert.ok(cambios[0].evidencias.some((e) => /metales/.test(e)));
  assert.ok(cambios[0].evidencias.some((e) => /aditivos/.test(e)));
  assert.ok(cambios[0].evidencias.some((e) => /viscosidad/.test(e)));
});

test('horas de aceite que vuelven a cero son evidencia fuerte', () => {
  const c = comp([
    m('2026-01-01', { fe: '40', cu: '6' }, { horasAceite: '1800' }),
    m('2026-02-01', { fe: '12', cu: '2' }, { horasAceite: '150' })
  ]);
  const ch = detectarCambiosAceite(normalizarComponente(c).muestras);
  assert.equal(ch.length, 1);
  assert.ok(ch[0].confianza >= 0.85);
  assert.ok(ch[0].evidencias[0].includes('horas'));
});

test('registro (evento del componente o intervención) tiene confianza 1 aunque la química no sea clara', () => {
  const c = comp([m('2026-01-01', { fe: '30' }), m('2026-02-10', { fe: '28' })], { eventos: [{ id: 'e1', tipo: 'cambio_aceite', fecha: '2026-02-01' }] });
  const reg = cambiosRegistrados(c);
  assert.deepEqual(reg, [{ fecha: '2026-02-01', tipo: 'cambio' }]);
  const ch = detectarCambiosAceite(normalizarComponente(c).muestras, { registrados: reg });
  assert.equal(ch[0].origen, 'registro');
  assert.equal(ch[0].confianza, 1);
  const porInt = cambiosRegistrados({ ...c, eventos: [] }, [{ tipo: 'cambio_aceite', fecha: '2026-02-01', componente: 'reductor' }, { tipo: 'cambio_aceite', fecha: '2026-02-02', componente: 'motor' }]);
  assert.equal(porInt.length, 1);
});

test('muestra marcada como línea base = cambio registrado', () => {
  const c = comp([m('2026-01-01', { fe: '30' }), m('2026-02-01', { fe: '31' }, { esLineaBase: true })]);
  const ch = detectarCambiosAceite(normalizarComponente(c).muestras);
  assert.equal(ch[0].origen, 'registro');
});

test('relleno (dilución parcial con aditivos arriba) no reinicia el ciclo', () => {
  const c = comp([
    m('2026-01-01', { fe: '20', cu: '4', cr: '2', zn: '380', p: '340' }),
    m('2026-02-01', { fe: '40', cu: '8', cr: '3', zn: '350', p: '320' }),
    m('2026-03-01', { fe: '29', cu: '6', cr: '2.3', zn: '410', p: '345' })
  ]);
  const ch = detectarCambiosAceite(normalizarComponente(c).muestras);
  assert.equal(ch.length, 1);
  assert.equal(ch[0].tipo, 'relleno');
  assert.equal(ciclosDeAceite(normalizarComponente(c).muestras, ch).length, 1);
});

test('filtración: limpieza ISO mejora sin caída de metales', () => {
  const vars = [...VARS, { key: 'i4', group: 'ISO 4406', name: '>4' }, { key: 'i6', group: 'ISO 4406', name: '>6' }, { key: 'i14', group: 'ISO 4406', name: '>14' }];
  const c = { ...comp([]), variables: vars, samples: [m('2026-01-01', { fe: '30', i4: '22', i6: '20', i14: '17' }), m('2026-02-01', { fe: '31', i4: '19', i6: '17', i14: '14' })] };
  const ch = detectarCambiosAceite(normalizarComponente(c).muestras);
  assert.equal(ch[0].tipo, 'filtracion');
});

test('ciclos: el cambio reinicia y conserva la historia anterior', () => {
  const g = componenteAceite({ semilla: 4, ciclos: 3 });
  const ev = evaluarComponenteAceite(g.comp, { ahora: Date.parse(g.comp.samples.at(-1).fecha) });
  assert.equal(ev.ciclos.length, 3);
  assert.deepEqual(ev.cambios.filter((c) => c.tipo === 'cambio').map((c) => c.idx), g.cambiosReales);
  assert.equal(ev.cicloVigente.n, 3);
  assert.equal(ev.muestras, g.comp.samples.length); // nada se descarta
  assert.ok(ev.ultimoCambio);
});

test('límites D7720: estadístico con ≥ 8 muestras, acotado por el absoluto, y absoluto con pocas', () => {
  const vals = [8, 9, 7.5, 8.2, 8.8, 7.9, 8.4, 8.1, 30];
  const l = limitesD7720(vals, { warn: 25, crit: 35 });
  assert.equal(l.origen, 'estadistico');
  assert.ok(l.precaucion < 12 && l.critico < 14, JSON.stringify(l)); // el 30 queda fuera por Hampel
  const pocos = limitesD7720([8, 9, 10], { warn: 25, crit: 35 });
  assert.equal(pocos.origen, 'absoluto');
  assert.equal(pocos.critico, 35);
  const sucio = limitesD7720([30, 32, 34, 31, 33, 35, 30, 34, 33], { warn: 25, crit: 35 });
  assert.equal(sucio.origen, 'estadistico+absoluto');
  assert.ok(sucio.critico <= 35 && sucio.precaucion <= 25);
  assert.equal(MIN_MUESTRAS_ESTADISTICA, 8);
});

test('velocidad por 100 h con horas, por 30 d sin horas; incrementos por ciclo', () => {
  const conH = normalizarComponente(comp([
    m('2026-01-01', { fe: '10' }, { horasAceite: '100' }), m('2026-02-01', { fe: '20' }, { horasAceite: '600' }), m('2026-03-01', { fe: '30' }, { horasAceite: '1100' })
  ])).muestras;
  assert.deepEqual(velocidadCambio(conH, 'fe'), { valor: 2, unidad: 'por 100 h', n: 3 });
  const sinH = normalizarComponente(comp([m('2026-01-01', { fe: '10' }), m('2026-01-31', { fe: '20' }), m('2026-03-02', { fe: '30' })])).muestras;
  assert.equal(velocidadCambio(sinH, 'fe').unidad, 'por 30 d');
  assert.ok(Math.abs(velocidadCambio(sinH, 'fe').valor - 10) < 0.01);
  const inc = incrementosNormalizados(conH, [{ ini: 0, fin: 3, n: 1 }], 'fe');
  assert.deepEqual(inc.map((x) => x.valor), [2, 2]);
});

test('compartimentos mezclados: dos grupos de viscosidad que se alternan', () => {
  const mk = (vs) => normalizarComponente(comp(vs.map((v, i) => m(`2026-0${i + 1}-01`, { visc: String(v) })))).muestras;
  assert.equal(compartimentosMezclados(mk([320, 100, 318, 98, 322, 101])), true);
  assert.equal(compartimentosMezclados(mk([320, 318, 325, 330, 335, 340])), false);
  const ev = evaluarComponenteAceite(comp([320, 100, 318, 98, 322].map((v, i) => m(`2026-0${i + 1}-01`, { visc: String(v) }))));
  assert.ok(ev.avisos.length === 1);
});

test('falla de desgaste: nivel crítico, modo desgaste, RUL superado y pistas de causa', () => {
  const g = componenteAceite({ semilla: 2, falla: true });
  const ev = evaluarComponenteAceite(g.comp, { ahora: Date.parse(g.comp.samples.at(-1).fecha) });
  assert.equal(ev.nivel, 'CRITICO');
  assert.equal(ev.modo, 'desgaste');
  assert.ok(ev.razones.some((r) => /Fierro/.test(r)));
  assert.equal(ev.rul.canon, 'fe');
  assert.equal(ev.rul.rul.estado, 'superado');
  assert.ok(pistasCausa(ev).some((t) => /Fierro/.test(t)));
});

test('componente sano: sin alarmas en la última muestra y RUL del fierro con rango', () => {
  const g = componenteAceite({ semilla: 1, falla: false });
  const ev = evaluarComponenteAceite(g.comp, { ahora: Date.parse(g.comp.samples.at(-1).fecha) });
  assert.ok(['NORMAL', 'PRECAUCION'].includes(ev.nivel), `${ev.nivel}: ${ev.razones.join(' | ')}`);
  assert.ok(ev.rul);
  if (ev.rul.rul.estado === 'ok') assert.ok(ev.rul.rul.p10 <= ev.rul.rul.dias);
});

test('contaminación por polvo: silicio con aluminio en proporción típica', () => {
  const base = Array.from({ length: 9 }, (_, i) => m(`2026-0${(i % 9) + 1}-01`, { si: String(8 + (i % 3) * 0.5), al: '3', fe: '10' }));
  base.push(m('2026-10-01', { si: '42', al: '12', fe: '12' }));
  const ev = evaluarComponenteAceite(comp(base));
  assert.equal(ev.nivel, 'CRITICO');
  assert.equal(ev.modo, 'contaminacion');
  assert.ok(pistasCausa(ev).some((t) => /polvo/.test(t)));
});

test('degradación: viscosidad fuera de banda y aditivo agotado', () => {
  const ev = evaluarComponenteAceite(comp([
    m('2026-01-01', { visc: '320', zn: '400' }), m('2026-02-01', { visc: '340', zn: '320' }), m('2026-03-01', { visc: '372', zn: '240' })
  ]));
  assert.equal(ev.modo, 'degradacion');
  assert.ok(ev.razones.some((r) => /Viscosidad/.test(r)));
  assert.ok(ev.razones.some((r) => /Zinc cae/.test(r)));
});

test('clasificarModo mixto y vacío', () => {
  assert.equal(clasificarModo([], null), '');
  assert.equal(clasificarModo([{ categoria: 'desgaste', nivel: 'ALERTA' }, { categoria: 'contaminacion', nivel: 'ALERTA' }], null), 'mixto');
});

test('equipo: peor componente y cambios detectados con su componente', () => {
  const a = componenteAceite({ semilla: 2, falla: true, nombre: 'REDUCTOR' });
  const b = componenteAceite({ semilla: 3, falla: false, nombre: 'MOTOR' });
  const r = evaluarAceiteEquipo({ red: a.comp, mot: b.comp });
  assert.equal(r.nivel, 'CRITICO');
  assert.equal(r.peor.componente, 'REDUCTOR');
  assert.ok(r.cambiosDetectados.every((c) => c.componente));
  assert.equal(r.rul.estado, 'superado');
  assert.equal(evaluarAceiteEquipo({}).nivel, 'SIN_DATO');
});

test('componente vacío no rompe', () => {
  const ev = evaluarComponenteAceite({ id: 'X', variables: VARS, samples: [] });
  assert.equal(ev.nivel, 'SIN_DATO');
  assert.equal(ev.rul, null);
});
