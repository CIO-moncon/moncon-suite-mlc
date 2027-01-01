// Integración del módulo «Seguimientos» con Hallazgos (D2, un solo sentido),
// los botones «Crear seguimiento» y la bitácora diaria SAP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../js/seguimientos-integracion-core.js';
import * as S from '../js/seguimientos-core.js';

const HOY = '2027-01-05';
const ctx = (extra = {}) => ({ hoy: HOY, por: 'F. Leiva', ahora: Date.parse('2027-01-05T12:00:00Z'), azar: 0.5, ...extra });
const H = (extra = {}) => ({ id: 'H-1700000000000', equipo: 'MH2704', area: 'AREA 52', componente: 'Rodamiento LA motor', descripcion: 'Vibración 7,8 mm/s en H LA\nrevisar lubricación', severidad: 'ALTA', tecnica: 'VIBRACION', aviso: '10456789', fechaDeteccion: '2027-01-02', freqDias: 14, proximoSeg: '2027-01-16', enSeguimiento: true, estado: 'ACTIVO', ...extra });
const aplicar = (seg, parche) => {
  const s = structuredClone(seg);
  for (const [ruta, v] of Object.entries(parche)) {
    const p = ruta.split('/').slice(2);
    if (!p.length) return structuredClone(v);
    let o = s; p.slice(0, -1).forEach((k) => { o[k] = o[k] || {}; o = o[k]; });
    if (v === null) delete o[p.at(-1)]; else o[p.at(-1)] = v;
  }
  return s;
};

test('hallazgo en seguimiento sin registro: crea HAL_<id> con plan, próximo control y origen', () => {
  const { parche, errores, accion } = I.parcheDesdeHallazgo(H(), null, ctx());
  assert.deepEqual(errores, []);
  assert.equal(accion, 'crear');
  assert.deepEqual(Object.keys(parche), ['MH2704/HAL_H-1700000000000']);
  const s = parche['MH2704/HAL_H-1700000000000'];
  assert.equal(s.id, 'HAL_H-1700000000000');
  assert.equal(s.titulo, 'Rodamiento LA motor');
  assert.equal(s.motivo, 'Vibración 7,8 mm/s en H LA\nrevisar lubricación');
  assert.equal(s.plan.frecuenciaDias, 14);
  assert.equal(s.plan.inicio, '2027-01-02');
  assert.equal(s.proximoControl, '2027-01-16');
  assert.equal(s.semanaPmsProximo, S.semanaPmsDe('2027-01-16'));
  assert.equal(s.severidad, 'ALTA');
  assert.deepEqual({ ...s.origen }, { tipo: 'hallazgo', hallazgoId: 'H-1700000000000', detalle: 'Severidad Alta · VIBRACION', aviso: '10456789', fechaOrigen: '2027-01-02' });
  assert.deepEqual(s.puntos.map((p) => p.nombre), ['Rodamiento LA motor']);
  assert.equal(Object.values(s.eventos)[0].tipo, 'CREADO');
  assert.deepEqual(S.parcheSoloAgrega({}, parche), []);
});

test('la llave es HAL_<id> (igual en migración y en vivo) y es idempotente', () => {
  assert.equal(S.idHallazgo('H-1.2'), 'HAL_H-1_2');
  const p1 = I.parcheDesdeHallazgo(H(), null, ctx()).parche;
  const seg = p1['MH2704/HAL_H-1700000000000'];
  const p2 = I.parcheDesdeHallazgo(H(), seg, ctx({ ahora: ctx().ahora + 5000 }));
  assert.equal(p2.accion, 'nada');
  assert.deepEqual(p2.parche, {});
});

test('cambio de frecuencia en Hallazgos: evento con de → a y motivo fijo, sin tocar el historial', () => {
  const seg = I.parcheDesdeHallazgo(H(), null, ctx()).parche['MH2704/HAL_H-1700000000000'];
  const { parche, accion } = I.parcheDesdeHallazgo(H({ freqDias: 7, proximoSeg: '2027-01-09' }), seg, ctx({ ahora: ctx().ahora + 1000 }));
  assert.equal(accion, 'actualizar');
  assert.equal(parche['MH2704/HAL_H-1700000000000/plan/frecuenciaDias'], 7);
  assert.equal(parche['MH2704/HAL_H-1700000000000/proximoControl'], '2027-01-09');
  const ev = Object.entries(parche).filter(([k]) => k.includes('/eventos/')).map(([, v]) => v);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].tipo, 'FRECUENCIA_ACORTADA');
  assert.equal(ev[0].de, 14); assert.equal(ev[0].a, 7);
  assert.equal(ev[0].motivoCodigo, 'OTRO'); assert.equal(ev[0].motivoTexto, I.MOTIVO_DESDE_HALLAZGOS);
  assert.deepEqual(S.parcheSoloAgrega({ MH2704: { [seg.id]: seg } }, parche), []);
  const despues = aplicar(seg, parche);
  assert.equal(S.cambioFrecuenciaReciente(despues, HOY, 30), 'acortada');
});

test('hallazgo reabierto en seguimiento: reabre el registro cerrado (REABIERTO) y borra el cierre', () => {
  const seg0 = I.parcheDesdeHallazgo(H(), null, ctx()).parche['MH2704/HAL_H-1700000000000'];
  const cerrado = aplicar(seg0, S.cerrarSeguimiento(seg0, { resultado: 'RESUELTO', motivo: 'ok' }, ctx()).parche);
  assert.equal(cerrado.estado, 'CERRADO');
  const { parche, accion } = I.parcheDesdeHallazgo(H(), cerrado, ctx({ ahora: ctx().ahora + 9000 }));
  assert.equal(accion, 'reabrir');
  assert.equal(parche['MH2704/HAL_H-1700000000000/estado'], 'ACTIVO');
  assert.equal(parche['MH2704/HAL_H-1700000000000/cierre'], null);
  assert.ok(Object.entries(parche).some(([k, v]) => k.includes('/eventos/') && v.tipo === 'REABIERTO'));
  assert.deepEqual(S.parcheSoloAgrega({ MH2704: { [cerrado.id]: cerrado } }, parche), []);
});

test('hallazgo sin MH válido o sin id: no escribe nada', () => {
  assert.equal(I.parcheDesdeHallazgo(H({ equipo: 'PLANTA' }), null, ctx()).accion, 'nada');
  assert.equal(I.parcheDesdeHallazgo(H({ id: '' }), null, ctx()).accion, 'nada');
});

test('título: componente, o el inicio de la descripción si el componente es «General»', () => {
  assert.equal(I.tituloDeHallazgo({ componente: 'General', descripcion: 'Polea cola con ruido' }), 'Polea cola con ruido');
  assert.equal(I.tituloDeHallazgo({ componente: '', descripcion: 'x'.repeat(120) }).length, 80);
  assert.equal(I.tituloDeHallazgo({}), 'Hallazgo');
});

test('cerrar el seguimiento de un hallazgo cerrado: RESUELTO con la nota de cierre', () => {
  const seg = I.parcheDesdeHallazgo(H(), null, ctx()).parche['MH2704/HAL_H-1700000000000'];
  const { parche, errores } = I.parcheCierreDesdeHallazgo(seg, H({ estado: 'RESUELTO', notaCierre: 'Cambio de rodamiento', fechaResuelto: '2027-01-04' }), ctx());
  assert.deepEqual(errores, []);
  const c = parche['MH2704/HAL_H-1700000000000/cierre'];
  assert.equal(c.resultado, 'RESUELTO');
  assert.equal(c.fecha, '2027-01-04');
  assert.equal(c.motivo, 'Hallazgo cerrado en Hallazgos: Cambio de rodamiento');
  assert.ok(I.parcheCierreDesdeHallazgo({ ...seg, estado: 'CERRADO' }, H(), ctx()).errores.length);
});

test('hallazgo de «En seguimiento» a «Abierto» sin cerrar: el seguimiento se cierra RESUELTO con su motivo, solo si se pide', () => {
  const seg = I.parcheDesdeHallazgo(H(), null, ctx()).parche['MH2704/HAL_H-1700000000000'];
  const { parche, errores } = I.parcheFinSeguimientoDesdeHallazgo(seg, '  Queda para la próxima parada ', ctx());
  assert.deepEqual(errores, []);
  const c = parche['MH2704/HAL_H-1700000000000/cierre'];
  assert.equal(c.resultado, 'RESUELTO');
  assert.equal(c.fecha, HOY);
  assert.equal(c.motivo, 'Hallazgo vuelve a «Abierto» en Hallazgos (sin seguimiento): Queda para la próxima parada');
  assert.equal(parche['MH2704/HAL_H-1700000000000/estado'], 'CERRADO');
  assert.deepEqual(S.parcheSoloAgrega({ MH2704: { 'HAL_H-1700000000000': seg } }, parche), []);
  assert.equal(I.parcheFinSeguimientoDesdeHallazgo(seg, '', ctx()).parche['MH2704/HAL_H-1700000000000/cierre'].motivo, 'Hallazgo vuelve a «Abierto» en Hallazgos (sin seguimiento)');
  assert.ok(I.parcheFinSeguimientoDesdeHallazgo({ ...seg, estado: 'CERRADO' }, 'x', ctx()).errores.length);
});

test('urlNuevoSeguimiento: ?nuevo=1 con MH, origen válido, detalle, puntos y frecuencia', () => {
  const u = I.urlNuevoSeguimiento({ mh: 'mh 2704', origen: 'aviso_tag', detalle: 'A1  7,8 mm/s\nH LA', puntos: ['M1H', { nombre: 'M2H' }, 'M1H', 'a,b'], frecuencia: 7, titulo: '' });
  const p = new URL(u, 'http://x/').searchParams;
  assert.ok(u.startsWith('./seguimientos.html?nuevo=1'));
  assert.equal(p.get('mh'), 'MH2704');
  assert.equal(p.get('origen'), 'aviso_tag');
  assert.equal(p.get('detalle'), 'A1 7,8 mm/s H LA');
  assert.equal(p.get('puntos'), 'M1H,M2H,a b');
  assert.equal(p.get('frecuencia'), '7');
  assert.equal(p.get('titulo'), null);
  assert.equal(new URL(I.urlNuevoSeguimiento({ origen: 'raro' }), 'http://x/').searchParams.get('origen'), 'manual');
  assert.equal(new URL(I.urlNuevoSeguimiento({ mh: 'XX', frecuencia: 900 }), 'http://x/').searchParams.get('mh'), null);
});

test('bitácora: quita el eco del hallazgo sin valores y deja los controles medidos del módulo', () => {
  const deHall = [{ mh: 'MH2704', hallazgoId: 'H-1', nota: 'Control en terreno' }];
  const delMod = [
    { mh: 'MH2704', hallazgoId: 'H-1', decision: 'ACORTAR', resultados: [] },
    { mh: 'MH2704', hallazgoId: 'H-1', resultados: [{ punto: 'M1H', valor: 7.9, nivel: 'A1' }] },
    { mh: 'MH2501', hallazgoId: 'H-9', nota: 'Seguimiento abierto.' },
    { mh: 'MH3101', nota: 'manual' },
    { mh: 'MH3102', hallazgoId: 'H-5', nota: 'Seguimiento abierto.' }
  ];
  const r = I.unirSeguimientosBitacora(deHall, delMod, ['H-9']);
  assert.deepEqual(r.map((s) => `${s.mh}:${s.hallazgoId || ''}:${(s.resultados || []).length}`), ['MH2704:H-1:0', 'MH2704:H-1:1', 'MH3101::0', 'MH3102:H-5:0']);
});

test('resumen de la semana: activos con próximo control en la semana y sin OM', () => {
  const sem = S.semanaPmsDe('2027-01-06');
  const segs = [
    { mh: 'MH2704', estado: 'ACTIVO', proximoControl: '2027-01-06' },
    { mh: 'MH2501', estado: 'ACTIVO', semanaPmsProximo: sem },
    { mh: 'MH3101', estado: 'PAUSADO', proximoControl: '2027-01-06' },
    { mh: 'MH3102', estado: 'ACTIVO', proximoControl: '2027-02-06' }
  ];
  const ordenes = [{ tagEquipo: 'MH2704', semanaPlanificada: sem, numeroOrden: '400' }];
  assert.deepEqual(I.resumenSemanaModulo(segs, sem, ordenes), { total: 2, sinOm: 1 });
  assert.deepEqual(I.resumenSemanaModulo([], sem, []), { total: 0, sinOm: 0 });
});

test('enlace «Crear seguimiento»: solo admin/analista, URL escapada, compacto con nombre accesible', () => {
  const h = I.enlaceCrearSeguimientoHtml({ mh: 'MH2704', origen: 'aceite', detalle: 'Fe "alto" <80>' }, { id: 'x' });
  assert.match(h, /^<a id="x" href="\.\/seguimientos\.html\?nuevo=1&amp;mh=MH2704&amp;origen=aceite&amp;detalle=Fe\+%22alto%22\+%3C80%3E"/);
  assert.match(h, /data-roles="administrador,analista"/);
  assert.match(h, /<span>Crear seguimiento<\/span><\/a>$/);
  const c = I.enlaceCrearSeguimientoHtml({ mh: 'MH2704' }, { compacto: true });
  assert.match(c, /aria-label="Crear seguimiento de MH2704"/);
  assert.doesNotMatch(c, /<span>/);
});
