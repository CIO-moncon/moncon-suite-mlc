// Módulo «Seguimientos»: modelo, reglas (motivo obligatorio, próximo control con
// la regla de Hallazgos), historial solo para agregar, KPI, filtros, cruce con
// la semana PMS/OM, frecuencia para Ciclos, bitácora del día y sugerencias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/seguimientos-core.js';
import { siguienteControl } from '../js/hallazgos-seguimiento.js';
import { textoSeguimientosWa, textoControlSapWa } from '../js/reportes-wa.js';
import { problemasReporte } from './validar-reporte.mjs';

const HOY = '2027-01-05';
const ctx = (extra = {}) => ({ hoy: HOY, por: 'F. Leiva', ahora: Date.parse('2027-01-05T12:00:00Z'), azar: 0.5, ...extra });
const nuevo = (extra = {}) => S.crearSeguimiento({ mh: 'mh-2704', area: 'AREA 52', titulo: 'Rodamiento LA motor', motivo: 'Vibración al alza', origen: { tipo: 'aviso_tag', detalle: 'A1 7,8 mm/s H LA' }, puntos: ['1H', { nombre: '1V', tecnica: 'vibracion' }, ''], frecuenciaDias: 14, ...extra }, ctx());
const aplicar = (seg, parche) => {
  const s = structuredClone(seg);
  for (const [ruta, v] of Object.entries(parche)) {
    const p = ruta.split('/').slice(2);
    let o = s; p.slice(0, -1).forEach((k) => { o[k] = o[k] || {}; o = o[k]; });
    o[p.at(-1)] = v;
  }
  return s;
};

test('ruta del módulo sin tocar reglas: moncon_fichas_equipo_v1/seguimientos', () => {
  assert.equal(S.rutaSeguimientos({ fichasEquipo: 'moncon_fichas_equipo_v1' }), 'moncon_fichas_equipo_v1/seguimientos');
  assert.equal(S.rutaSeguimientos({ seguimientos: 'x/y' }), 'x/y');
  assert.equal(S.rutaSeguimientos(null), 'moncon_fichas_equipo_v1/seguimientos');
});

test('MH se valida con el patrón de las reglas', () => {
  assert.equal(S.mhValido(' mh-2704 '), 'MH2704');
  assert.equal(S.mhValido('MH27204A'), 'MH27204A');
  assert.equal(S.mhValido('MH27'), '');
  assert.equal(S.mhValido('XX2704'), '');
  assert.equal(S.llaveSegura('a.b#c$d[e]/f'), 'a_b_c_d_e_f');
  assert.equal(S.idHallazgo('-Nab.c'), 'HAL_-Nab_c');
  assert.match(S.nuevoIdSeguimiento(HOY, 0.5), /^SEG_20270105_[0-9a-z]{6}$/);
});

test('crear: próximo control con la regla de Hallazgos, semana PMS, evento CREADO', () => {
  const { seg, errores } = nuevo();
  assert.deepEqual(errores, []);
  assert.equal(seg.mh, 'MH2704');
  assert.equal(seg.proximoControl, '2027-01-19');
  assert.equal(seg.semanaPmsProximo, 'PMS03-2027');
  assert.deepEqual(seg.puntos.map((p) => p.nombre), ['1H', '1V']);
  const ev = Object.values(seg.eventos);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].tipo, 'CREADO');
  assert.equal(seg.origen.fechaOrigen, HOY);
  const mal = S.crearSeguimiento({ mh: 'XX', titulo: '', origen: { tipo: 'raro' } }, ctx());
  assert.ok(mal.errores.some((e) => /Equipo inválido/.test(e)));
  assert.ok(mal.errores.some((e) => /título/.test(e)));
  assert.ok(mal.errores.some((e) => /Origen/.test(e)));
  const conFechas = S.crearSeguimiento({ mh: 'MH2704', titulo: 't', origen: { tipo: 'manual' }, frecuenciaDias: 7, fechas: ['2027-01-08'] }, ctx());
  assert.equal(conFechas.seg.proximoControl, '2027-01-08');
});

test('cambiar frecuencia exige motivo; OTRO exige texto; evento de → a', () => {
  const { seg } = nuevo();
  assert.deepEqual(S.cambiarFrecuencia(seg, 7, ctx()).errores, ['Elige el motivo.']);
  assert.deepEqual(S.cambiarFrecuencia(seg, 7, ctx({ motivoCodigo: 'OTRO' })).errores, ['Escribe el motivo (elegiste «Otro»).']);
  assert.deepEqual(S.cambiarFrecuencia(seg, 14, ctx({ motivoCodigo: 'CRUZA_A1' })).errores, ['La frecuencia es la misma.']);
  assert.deepEqual(S.cambiarFrecuencia(seg, 21, ctx({ motivoCodigo: 'CRUZA_A1' })).errores, ['Elige el motivo.'], 'CRUZA_A1 no es motivo para extender');
  const r = S.cambiarFrecuencia(seg, 7, ctx({ motivoCodigo: 'CRUZA_A1' }));
  assert.deepEqual(r.errores, []);
  assert.equal(r.evento.tipo, 'FRECUENCIA_ACORTADA');
  assert.equal(r.evento.de, 14);
  assert.equal(r.evento.a, 7);
  const s2 = aplicar(seg, r.parche);
  assert.equal(s2.proximoControl, '2027-01-12');
  assert.equal(s2.plan.frecuenciaDias, 7);
  assert.equal(S.cambioFrecuenciaReciente(s2, HOY), 'acortada');
  assert.deepEqual(S.parcheSoloAgrega({ MH2704: { [seg.id]: seg } }, r.parche), []);
});

test('registrar control: próximo con siguienteControl; ACORTAR con motivo; CERRAR cierra', () => {
  const { seg } = nuevo();
  const vacio = S.registrarControl(seg, { fecha: HOY }, ctx());
  assert.deepEqual(vacio.errores, ['Anota al menos un valor o una observación.']);
  const mal = S.registrarControl(seg, { fecha: HOY, nota: 'x', decision: 'ACORTAR', nuevaFrecuencia: 21 }, ctx());
  assert.ok(mal.errores.some((e) => /menor que 14/.test(e)));
  assert.ok(mal.errores.some((e) => /motivo/.test(e)));
  const r = S.registrarControl(seg, { fecha: HOY, resultados: [{ punto: '1H', valor: '7,83', unidad: 'mm/s', nivel: 'A1' }, { punto: '1V', valor: '' }], tendencia: 'EMPEORA', decision: 'ACORTAR', nuevaFrecuencia: 7, motivoCodigo: 'TENDENCIA_AL_ALZA', nota: 'Sube 1H.\nSe revisa anclaje.' }, ctx());
  assert.deepEqual(r.errores, []);
  assert.equal(r.control.resultados[0].valor, 7.83);
  assert.equal(r.control.resultados[1].nivel, 'SIN_DATO');
  const s2 = aplicar(seg, r.parche);
  assert.equal(s2.proximoControl, siguienteControl({ frecuencia: 7 }, HOY));
  assert.equal(Object.values(s2.eventos).filter((e) => e.tipo === 'FRECUENCIA_ACORTADA').length, 1);
  assert.equal(Object.values(s2.eventos).filter((e) => e.tipo === 'CONTROL').length, 1);
  assert.deepEqual(S.parcheSoloAgrega({ MH2704: { [seg.id]: seg } }, r.parche), []);
  // cierre desde el control
  const c = S.registrarControl(s2, { fecha: '2027-01-12', nota: 'Normal', decision: 'CERRAR', resultado: 'RESUELTO' }, ctx({ ahora: Date.parse('2027-01-12T12:00:00Z') }));
  assert.ok(c.errores.some((e) => /motivo del cierre/.test(e)));
  const c2 = S.registrarControl(s2, { fecha: '2027-01-12', nota: 'Normal', decision: 'CERRAR', resultado: 'RESUELTO', motivoTexto: 'Vibración normal tras alinear.' }, ctx({ ahora: Date.parse('2027-01-12T12:00:00Z') }));
  assert.deepEqual(c2.errores, []);
  const s3 = aplicar(s2, c2.parche);
  assert.equal(s3.estado, 'CERRADO');
  assert.equal(s3.cierre.resultado, 'RESUELTO');
  assert.equal(S.estadoDerivado(s3, HOY), 'cerrado');
  assert.deepEqual(S.registrarControl(s3, { fecha: HOY, nota: 'x' }, ctx()).errores, ['El seguimiento está cerrado.']);
});

test('historial solo para agregar: no se cambia ni se borra lo existente', () => {
  const { seg } = nuevo();
  const ex = { MH2704: { [seg.id]: seg } };
  const evId = Object.keys(seg.eventos)[0];
  assert.ok(S.parcheSoloAgrega(ex, { [`MH2704/${seg.id}/eventos/${evId}`]: { tipo: 'X' } })[0].includes('no se cambia historial'));
  assert.ok(S.parcheSoloAgrega(ex, { [`MH2704/${seg.id}/eventos/${evId}`]: null }).some((p) => p.includes('no se borra')));
  assert.ok(S.parcheSoloAgrega(ex, { [`MH2704/${seg.id}/eventos`]: {} })[0].includes('completo'));
  assert.ok(S.parcheSoloAgrega(ex, { [`MH2704/${seg.id}/eventos/${evId}/tipo`]: 'X' }).some((p) => p.includes('dentro de un evento')));
  assert.ok(S.parcheSoloAgrega(ex, { [`MH2704/${seg.id}`]: seg })[0].includes('no se reemplaza'));
  assert.ok(S.parcheSoloAgrega(ex, { 'XX1/abc': {} })[0].includes('MH inválido'));
  assert.deepEqual(S.parcheSoloAgrega({}, S.parcheAlta(seg)), []);
});

test('cerrar, pausar, reanudar y puntos con motivo', () => {
  const { seg } = nuevo();
  assert.deepEqual(S.cerrarSeguimiento(seg, { resultado: 'X', motivo: '' }, ctx()).errores, ['Elige el resultado del cierre.', 'Escribe el motivo del cierre.']);
  assert.deepEqual(S.cerrarSeguimiento(seg, { resultado: 'DERIVADO_OM', motivo: 'Cambio de rodamiento', om: '4001' }, ctx()).errores, []);
  assert.deepEqual(S.pausarReanudar(seg, true, ctx()).errores, ['Escribe el motivo.']);
  const p = S.pausarReanudar(seg, true, ctx({ motivoTexto: 'Equipo detenido' }));
  const s2 = aplicar(seg, p.parche);
  assert.equal(s2.estado, 'PAUSADO');
  assert.equal(S.estadoDerivado(s2, '2027-02-01'), 'pausado', 'pausado no vence');
  const r = S.pausarReanudar(s2, false, ctx({ motivoTexto: 'Vuelve a operar', hoy: '2027-01-20' }));
  assert.equal(aplicar(s2, r.parche).proximoControl, '2027-02-03');
  const pc = S.cambiarPuntos(seg, ['1H', '2H'], ctx());
  assert.equal(Object.values(pc.parche).find((v) => v && v.tipo === 'PUNTOS_CAMBIADOS').a, '1H, 2H');
});

test('lista, estados derivados, KPI, filtros y orden', () => {
  const a = nuevo().seg;
  const b = S.crearSeguimiento({ mh: 'MH3101', area: 'AREA 31', titulo: 'Polea cola', origen: { tipo: 'hallazgo', hallazgoId: 'h2' }, frecuenciaDias: 7, proximoControl: '2027-01-02' }, ctx({ azar: 0.1 })).seg;
  const c = S.crearSeguimiento({ mh: 'MH1520', area: 'AREA 15', titulo: 'Reductor', origen: { tipo: 'aceite' }, frecuenciaDias: 7, proximoControl: '2027-01-07' }, ctx({ azar: 0.2 })).seg;
  const raw = { MH2704: { [a.id]: a }, MH3101: { [b.id]: b }, MH1520: { [c.id]: c }, BASURA: { x: {} }, MH9999: { roto: null } };
  const segs = S.listaSeguimientos(raw);
  assert.equal(segs.length, 3);
  assert.equal(S.estadoDerivado(b, HOY), 'vencido');
  assert.equal(S.estadoDerivado(c, HOY), 'vence-pronto');
  assert.equal(S.estadoDerivado(a, HOY), 'al-dia');
  assert.equal(S.diasAtraso(b, HOY), 3);
  const k = S.kpisSeguimientos(segs, HOY, 'PMS01-2027');
  assert.deepEqual(k, { activos: 3, pausados: 0, vencidos: 1, semana: 1, acortados30: 0, cerradosMes: 0 });
  assert.deepEqual(S.ordenarSeguimientos(segs, HOY).map((s) => s.mh), ['MH3101', 'MH1520', 'MH2704']);
  assert.deepEqual(S.filtrarSeguimientos(segs, { origen: 'aceite' }, HOY).map((s) => s.mh), ['MH1520']);
  assert.deepEqual(S.filtrarSeguimientos(segs, { estado: 'VENCIDO' }, HOY).map((s) => s.mh), ['MH3101']);
  assert.deepEqual(S.filtrarSeguimientos(segs, { texto: 'polea' }, HOY).map((s) => s.mh), ['MH3101']);
  const ordenes = [{ tagEquipo: 'MH1520', semanaPlanificada: 'PMS01-2027', numeroOrden: '300' }];
  assert.deepEqual(S.filtrarSeguimientos(segs, { semana: 'PMS01-2027', sinOm: true }, HOY, ordenes).map((s) => s.mh), []);
  assert.deepEqual(S.omDeSemana(ordenes, 'mh-1520', 'pms01-2027').map((o) => o.numeroOrden), ['300']);
  assert.deepEqual(S.frecuenciaCicloPorEquipo(segs).MH3101, { dias: 7, n: 1, titulo: 'Polea cola' });
  assert.deepEqual(S.historialEquipo(segs, 'MH2704').map((s) => s.id), [a.id]);
  const filas = S.filasCsvSeguimientos(segs, HOY);
  assert.equal(filas.length, 4);
  assert.equal(filas[0][0], 'MH');
});

test('bitácora del día: controles y cambios del módulo con texto completo', () => {
  const { seg } = nuevo();
  const largo = 'texto largo '.repeat(40).trim();
  const r = S.registrarControl(seg, { fecha: HOY, resultados: [{ punto: '1H', valor: 7.8, unidad: 'mm/s', nivel: 'A1' }], decision: 'ACORTAR', nuevaFrecuencia: 7, motivoCodigo: 'OTRO', motivoTexto: 'Pedido de jefatura', nota: `${largo}\nSegunda línea` }, ctx());
  const s2 = aplicar(seg, r.parche);
  const items = S.seguimientosModuloDelDia([s2], HOY);
  assert.equal(items.length, 2, 'el control y el CREADO del día');
  const ctrl = items.find((i) => i.decision === 'ACORTAR');
  assert.equal(ctrl.motivo, 'Pedido de jefatura');
  assert.equal(ctrl.frecuenciaDe, 14);
  assert.equal(ctrl.frecuenciaA, 7);
  assert.equal(ctrl.nota, `${largo}\nSegunda línea`);
  const t = textoControlSapWa({ planta: 'MLC', fecha: HOY, kpis: {}, ordenes: [], seguimientos: items, resumenSemanaSeg: { total: 3, sinOm: 1 } });
  assert.ok(t.includes(largo));
  assert.match(t, /Decisión: Acortar frecuencia: 14 → 7 días\n   Motivo: Pedido de jefatura/);
  assert.match(t, /Seguimientos de la semana: 3 · sin OM: 1/);
  assert.deepEqual(problemasReporte(t, { whatsapp: true, lineasLargas: true }), []);
  assert.equal(S.seguimientosModuloDelDia([s2], '2027-01-06').length, 0);
});

test('sugerencias: A2 antes que A1, sin los que ya tienen seguimiento', () => {
  const { seg } = nuevo();
  const sug = S.sugerenciasSeguimiento([
    { mh: 'MH2704', fuente: 'aviso_tag', nivel: 'A2' },
    { mh: 'MH1', fuente: 'aviso_tag', nivel: 'A1' },
    { mh: 'MH3101', fuente: 'aceite', nivel: 'A1' },
    { mh: 'MH3101', fuente: 'aviso_tag', nivel: 'A2', detalle: '11 mm/s' },
    { mh: 'MH1520', fuente: 'dynamox', detalle: 'anomalía 0,91' }
  ], [seg]);
  assert.deepEqual(sug.map((x) => [x.mh, x.nivel || '']), [['MH3101', 'A2'], ['MH1520', '']]);
});

test('WhatsApp de seguimientos: semana PMS, OM, vencidos, cambios y cerrados', () => {
  const t = textoSeguimientosWa({
    planta: 'Mina Los Colorados', corte: HOY, semana: S.semanaConFechas('PMS01-2027'),
    kpis: { activos: 14, vencidos: 1, semana: 2, conOm: 1, sinOm: 1 },
    vencidos: [{ mh: 'MH2704', area: 'AREA 52', titulo: 'Rodamiento LA', frecuenciaDias: 7, diasAtraso: 3, ultimoControl: '2026-12-26', ultimoDetalle: '1H 7.8 mm/s (A1)\nTendencia al alza' }],
    semanaItems: [{ mh: 'MH27204', area: 'AREA 52', titulo: 'Reductor', proximoControl: '2027-01-07', oms: [{ numeroOrden: '4001234567', tipoOrden: 'PROGRAMADA', estadoSAP: 'NOTI' }] }, { mh: 'MH3101', area: 'AREA 31', titulo: 'Polea cola', proximoControl: '2027-01-08', oms: [] }],
    cambios: [{ mh: 'MH2704', de: 14, a: 7, motivo: 'Cruza A1' }],
    cerrados: [{ mh: 'MH0911', resultado: 'Resuelto', om: '4001229876', motivo: 'Cambio de rodamiento' }]
  });
  assert.deepEqual(problemasReporte(t, { whatsapp: true, lineasLargas: true }), [], t);
  assert.match(t, /^\*Seguimientos · Mina Los Colorados\*\n📅 Semana PMS01-2027 \(04-01-2027 al 10-01-2027\) · corte 05-01-2027/);
  assert.match(t, /   Último resultado:\n      1H 7,8 mm\/s \(A1\)\n      Tendencia al alza/);
  assert.match(t, /   OM 4001234567 \(PROGRAMADA · NOTI\)/);
  assert.match(t, /⚠ Sin OM en la semana/);
  assert.match(t, /• \*MH2704\* · 14 → 7 días\n   Motivo: Cruza A1/);
  assert.match(t, /• \*MH0911\* · Resuelto · OM 4001229876/);
  const vacio = textoSeguimientosWa({ planta: 'X', corte: HOY, semana: { codigo: 'PMS01-2027' } });
  assert.deepEqual(problemasReporte(vacio, { whatsapp: true }), []);
});
