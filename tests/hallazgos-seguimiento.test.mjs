// Pruebas de js/hallazgos-seguimiento.js: «En seguimiento» marcado a mano, frecuencia,
// cálculo del próximo control y compatibilidad con registros antiguos (solo al leer).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FRECUENCIAS_RAPIDAS, isoValido, sumarDias, normalizarFrecuencia, textoFrecuencia, normalizarFechasPlan,
  estaEnSeguimiento, planDeHallazgo, proximoAlMarcar, siguienteControl, proximosControles, estadoControl,
  resumenSeguimiento, estadoFormulario, aplicarEstadoFormulario, MAX_FECHAS_PLAN
} from '../js/hallazgos-seguimiento.js';
import { resumenKpis, pasaFiltroKpi, ordenarHallazgos } from '../js/hallazgos-orden.js';

const HOY = '2026-12-31';
const H = (id, o = {}) => ({ id, equipo: 'MH2704', area: 'AREA 52', estado: 'ACTIVO', severidad: 'ALTA', fechaDeteccion: '2026-12-10', ...o });

test('fechas: validación y suma de días sin horario de verano', () => {
  assert.equal(isoValido('2026-02-30'), '');
  assert.equal(isoValido('2026-12-31T10:00:00'), '2026-12-31');
  assert.equal(isoValido(''), '');
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDias('2026-04-04', 1), '2026-04-05'); // cambio de hora en Chile
  assert.equal(sumarDias('2026-09-05', 28), '2026-10-03');
  assert.equal(sumarDias('x', 3), '');
});

test('frecuencia: botones rápidos, valor libre y límites', () => {
  assert.deepEqual([...FRECUENCIAS_RAPIDAS], [1, 3, 7, 14, 28]);
  assert.equal(normalizarFrecuencia(14), 14);
  assert.equal(normalizarFrecuencia('10'), 10);
  assert.equal(normalizarFrecuencia(0), 7);
  assert.equal(normalizarFrecuencia(-3), 7);
  assert.equal(normalizarFrecuencia('abc'), 7);
  assert.equal(normalizarFrecuencia(999), 365);
  assert.equal(normalizarFrecuencia(2.6), 3);
  assert.equal(textoFrecuencia(7), 'cada 7 d');
  assert.equal(textoFrecuencia(undefined), 'cada 7 d');
});

test('fechas puntuales: sin repetir, ordenadas, objeto de la RTDB y tope', () => {
  assert.deepEqual(normalizarFechasPlan(['2027-01-10', '2027-01-03', 'malo', '2027-01-03']), ['2027-01-03', '2027-01-10']);
  assert.deepEqual(normalizarFechasPlan({ 0: '2027-01-05', 2: '2027-01-02' }), ['2027-01-02', '2027-01-05']);
  assert.deepEqual(normalizarFechasPlan(null), []);
  const muchas = Array.from({ length: 40 }, (_, i) => sumarDias('2027-01-01', i));
  assert.equal(normalizarFechasPlan(muchas).length, MAX_FECHAS_PLAN);
});

test('estado: «En seguimiento» solo marcado a mano; antiguos EN_SEGUIMIENTO se respetan', () => {
  assert.equal(estaEnSeguimiento(H('a', { enSeguimiento: true })), true);
  assert.equal(estaEnSeguimiento(H('b', { seguimientos: [{ fecha: '2026-12-20', nota: 'manual' }] })), false, 'antes se derivaba; ahora es Abierto');
  assert.equal(estaEnSeguimiento(H('c', { estado: 'EN_SEGUIMIENTO' })), true, 'legado');
  assert.equal(estaEnSeguimiento(H('d', { estado: 'En seguimiento' })), true, 'legado con espacio');
  assert.equal(estaEnSeguimiento(H('e', { enSeguimiento: true, estado: 'RESUELTO' })), false, 'cerrado manda');
  assert.equal(estaEnSeguimiento(H('f', { enSeguimiento: 'true' })), false, 'solo el booleano true');
  assert.equal(estadoFormulario(null), 'abierto');
  assert.equal(estadoFormulario(H('g', { estado: 'EN_SEGUIMIENTO' })), 'seguimiento');
  assert.equal(estadoFormulario(H('h', { estado: 'RESUELTO' })), 'cerrado');
});

test('próximo control al marcar: frecuencia, primer control y fechas puntuales', () => {
  assert.equal(proximoAlMarcar({ frecuencia: 7 }, HOY), '2027-01-07');
  assert.equal(proximoAlMarcar({ frecuencia: 1 }, HOY), '2027-01-01');
  assert.equal(proximoAlMarcar({ frecuencia: 7, inicio: '2027-01-02' }, HOY), '2027-01-02');
  assert.equal(proximoAlMarcar({ frecuencia: 7, inicio: '2026-12-29' }, HOY), '2026-12-29', 'un inicio pasado queda (se verá vencido)');
  assert.equal(proximoAlMarcar({ frecuencia: 7, fechas: ['2027-01-04', '2026-12-20'] }, HOY), '2027-01-04', 'ignora puntuales pasadas');
  assert.equal(proximoAlMarcar({ frecuencia: 7, inicio: '2027-01-09', fechas: ['2027-01-04'] }, HOY), '2027-01-04');
  assert.equal(proximoAlMarcar({ frecuencia: 7 }, ''), '');
});

test('registrar un control: el próximo avanza según la frecuencia o la siguiente fecha puntual', () => {
  assert.equal(siguienteControl({ frecuencia: 7 }, '2027-01-07'), '2027-01-14');
  assert.equal(siguienteControl({ frecuencia: 3 }, '2027-01-02'), '2027-01-05', 'control adelantado: cuenta desde el día real');
  assert.equal(siguienteControl({ frecuencia: 14, fechas: ['2027-01-05', '2027-01-20'] }, '2027-01-02'), '2027-01-05');
  assert.equal(siguienteControl({ frecuencia: 14, fechas: ['2027-01-05'] }, '2027-01-05'), '2027-01-19', 'sin puntuales pendientes vuelve a la frecuencia');
  assert.equal(siguienteControl({ frecuencia: 7 }, ''), '');
});

test('próximos 3 controles', () => {
  assert.deepEqual(proximosControles({ frecuencia: 7 }, '2027-01-07'), ['2027-01-07', '2027-01-14', '2027-01-21']);
  assert.deepEqual(proximosControles({ frecuencia: 28, fechas: ['2027-01-10'] }, '2027-01-03'), ['2027-01-03', '2027-01-10', '2027-02-07']);
  assert.deepEqual(proximosControles({ frecuencia: 7 }, ''), []);
  assert.deepEqual(proximosControles({ frecuencia: 1 }, '2026-12-31', 2), ['2026-12-31', '2027-01-01']);
});

test('control vencido / hoy / al día', () => {
  assert.equal(estadoControl('2026-12-30', HOY), 'vencido');
  assert.equal(estadoControl('2026-12-31', HOY), 'hoy');
  assert.equal(estadoControl('2027-01-01', HOY), 'al-dia');
  assert.equal(estadoControl('', HOY), '');
});

test('resumen para tarjeta, detalle y PDF', () => {
  const r = resumenSeguimiento(H('a', { enSeguimiento: true, freqDias: 14, proximoSeg: '2026-12-28' }), HOY);
  assert.equal(r.activo, true);
  assert.equal(r.frecuenciaTexto, 'cada 14 d');
  assert.equal(r.control, 'vencido');
  assert.deepEqual(r.proximos, ['2026-12-28', '2027-01-11', '2027-01-25']);
  const abierto = resumenSeguimiento(H('b', { freqDias: 7, proximoSeg: '2026-12-28' }), HOY);
  assert.equal(abierto.activo, false);
  assert.deepEqual(abierto.proximos, []);
  assert.equal(abierto.control, '');
});

test('formulario → registro: marcar, desmarcar y cerrar sin campos que las reglas rechacen', () => {
  const base = H('a', { freqDias: 7, proximoSeg: '2026-12-17', seguimientos: [] });
  const seg = aplicarEstadoFormulario(base, { estado: 'seguimiento', frecuencia: 3, fechas: ['2027-01-02', 'x'] }, HOY);
  assert.equal(seg.estado, 'ACTIVO', 'sigue ACTIVO: la página lee en vivo por estado = ACTIVO');
  assert.equal(seg.enSeguimiento, true);
  assert.equal(seg.freqDias, 3);
  assert.deepEqual(seg.seguimientoFechas, ['2027-01-02']);
  assert.equal(seg.proximoSeg, '2027-01-02');
  assert.equal('seguimientoInicio' in seg, false, 'sin inicio no se escribe la clave');
  assert.ok(seg.estado.length <= 30 && /^MH\d{3,6}[A-Z]?$/.test(seg.equipo), 'cumple .validate de moncon_hallazgos_v4');
  // con el próximo control que eligió la persona
  assert.equal(aplicarEstadoFormulario(base, { estado: 'seguimiento', frecuencia: 7, proximo: '2027-01-05' }, HOY).proximoSeg, '2027-01-05');
  // desmarcar: vuelve a Abierto y se borran marca y plan
  const ab = aplicarEstadoFormulario(seg, { estado: 'abierto', frecuencia: 3 }, HOY);
  assert.equal(ab.estado, 'ACTIVO');
  assert.equal('enSeguimiento' in ab, false);
  assert.equal('seguimientoFechas' in ab, false);
  assert.equal(ab.proximoSeg, '2027-01-02');
  // legado EN_SEGUIMIENTO guardado otra vez: pasa a ACTIVO + enSeguimiento (vuelve a la lectura en vivo)
  const leg = aplicarEstadoFormulario(H('l', { estado: 'EN_SEGUIMIENTO', freqDias: 7, proximoSeg: '2027-01-03' }), { estado: estadoFormulario(H('l', { estado: 'EN_SEGUIMIENTO' })), frecuencia: 7, proximo: '2027-01-03' }, HOY);
  assert.deepEqual([leg.estado, leg.enSeguimiento, leg.proximoSeg], ['ACTIVO', true, '2027-01-03']);
  // cerrar
  const ce = aplicarEstadoFormulario(seg, { estado: 'cerrado', fechaCierre: '2026-12-30', notaCierre: 'ok' }, HOY);
  assert.deepEqual([ce.estado, ce.fechaResuelto, ce.notaCierre, 'enSeguimiento' in ce], ['RESUELTO', '2026-12-30', 'ok', false]);
  // reabrir desde el formulario limpia el cierre
  const re = aplicarEstadoFormulario(ce, { estado: 'abierto' }, HOY);
  assert.deepEqual([re.estado, re.fechaResuelto, re.notaCierre], ['ACTIVO', '', '']);
  // no toca el original
  assert.equal(base.enSeguimiento, undefined);
});

test('KPI «En seguimiento», filtro y orden con la marca manual', () => {
  const lista = [
    H('der', { severidad: 'CRITICA', seguimientos: [{ nota: 'antes contaba', fecha: '2026-12-20' }] }),
    H('man', { severidad: 'MEDIA', enSeguimiento: true, fechaDeteccion: '2026-12-01' }),
    H('leg', { severidad: 'ALTA', estado: 'EN_SEGUIMIENTO', fechaDeteccion: '2026-11-01' }),
    H('cer', { estado: 'RESUELTO', enSeguimiento: true, fechaResuelto: '2026-12-20' })
  ];
  assert.equal(resumenKpis(lista, HOY).enSeguimiento, 2);
  assert.deepEqual(lista.filter((f) => pasaFiltroKpi(f, 'SEGUIMIENTO', HOY)).map((f) => f.id), ['man', 'leg']);
  // la regla de orden no cambia: abiertos (incluye en seguimiento) por criticidad y antigüedad
  assert.deepEqual(ordenarHallazgos(lista).map((f) => f.id), ['der', 'leg', 'man', 'cer']);
});

test('reglas: los campos nuevos caben en la validación actual (sin tocar firebase-rules.json)', () => {
  const r = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8').replace(/^\uFEFF/, ''));
  const nodo = r.rules.moncon_hallazgos_v4.$findingId;
  assert.ok(!Object.keys(nodo).some((k) => k.startsWith('$') || ['enSeguimiento', 'seguimientoInicio', 'seguimientoFechas', '$other'].includes(k)), 'sin reglas por hijo que rechacen campos nuevos');
  assert.doesNotMatch(nodo['.validate'], /enSeguimiento|seguimientoFechas|\$other/);
});
