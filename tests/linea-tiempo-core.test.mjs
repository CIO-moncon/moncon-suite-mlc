// linea-tiempo-core: línea de tiempo completa del equipo (etapa 3), puro.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  construirLineaTiempoEquipo, filtrarLineaTiempo, contarPorFuente, fechaLinea, fechaClLinea,
  desdeRangoLinea, FUENTES_LINEA, TANDA_LINEA, TEXTO_LOCAL
} from '../js/linea-tiempo-core.js';

const AHORA = Date.parse('2027-01-10T15:00:00Z');
const MH = 'MH2704';

function datos() {
  return {
    mh: MH,
    asset: { mh: MH },
    vibRecords: [
      { fecha: '2026-12-31', points: [{ vib: 1.2 }, { vib: 4.2 }] },
      { fecha: '2026-12-31', points: [{ vib: 2.0 }] },
      { fecha: '05-01-27', origen: 'dynamox', points: [{ vib: 0.9 }] },
      { fecha: '', points: [{ vib: 1.0 }] }
    ],
    oilComponents: { REDUCTOR: { id: 'REDUCTOR', samples: [{ fecha: '20/12/2026', estado: 'Alerta' }, { fecha: '20/12/2026', estado: 'Normal' }] } },
    hallazgos: [
      { id: 'H1', equipo: MH, severidad: 'CRITICO', estado: 'ACTIVO', fechaDeteccion: '2027-01-03', descripcion: 'Holgura base' },
      { id: 'H2', equipo: MH, severidad: 'ALERTA', estado: 'ATENDIDO', fechaDeteccion: '2026-11-01', fechaResuelto: '2026-11-15', descripcion: 'Desalineamiento' }
    ],
    seguimientos: {
      S1: {
        estado: 'ACTIVO', titulo: 'Vibración Motor LA', plan: { frecuenciaDias: 7 }, proximoControl: '2027-01-05',
        eventos: { E1: { fecha: '2026-12-01', tipo: 'CREADO', a: 14 }, E2: { fecha: '2026-12-15', tipo: 'CONTROL', controlId: 'C1' }, E3: { fecha: '2026-12-15', tipo: 'FRECUENCIA_ACORTADA', de: 14, a: 7 } },
        controles: { C1: { fecha: '2026-12-15', decision: 'ACORTAR', tendencia: 'EMPEORA', resultados: [{}, {}] } }
      }
    },
    sapOrders: [
      { numeroOrden: '400100', tagEquipo: MH, estadoSAP: 'CTEC', fechaNotificacion: '2026-12-02', fechaCierre: '2026-12-04', descripcionTrabajo: 'Medición' },
      { numeroOrden: '400200', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS48-2026', descripcionTrabajo: 'Vencida' },
      { numeroOrden: '400300', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS04-2027', descripcionTrabajo: 'En plazo' },
      { numeroOrden: '400400', tagEquipo: MH, estadoSAP: 'LIBERADA', descripcionTrabajo: 'Sin fecha' },
      { numeroOrden: '999999', tagEquipo: 'MH2501', estadoSAP: 'CTEC', fechaCierre: '2026-12-04' }
    ],
    informesOm: { i1: { mh: 'MH-2704', om: '400700', fechaInspeccion: '2026-10-10', criticidadGlobal: 'ALERTA' }, i2: { mh: 'MH2501', om: '1', fechaInspeccion: '2026-10-10' } },
    detenciones: [{ fecha: '2026-12-21', tipo: 'IMPREVISTA', horas: 5.25 }, { fecha: '2026-12-22', tipo: 'PLANIFICADA', catastrofica: true }],
    prediccion: { actualizadoEn: '2027-01-10T06:00:00Z', rulUnidad: 'dias', rulP10: 10, rulP50: 20, rulP90: 40, rulModelo: 'lineal', probZonaD30d: 0.6, anomaliaDesde: '2027-01-02', anomaliaVariables: ['rms'], anomaliaScore: 3, anomaliaDetalle: { cruzaIsoBC: true } },
    intervenciones: { I1: { fecha: '2026-12-10', tipo: 'CAMBIO_RODAMIENTO', componente: 'Motor', otSap: '500' } },
    cicloCfg: { ultimoCiclo: { fecha: '2026-12-31' } }
  };
}

test('fechas: ISO, dd-mm-aa (2026/2027), dd/mm/aaaa, serial Excel, marca de tiempo; inválidas → ""', () => {
  assert.equal(fechaLinea('2027-01-01T10:00:00Z'), '2027-01-01');
  assert.equal(fechaLinea('31-12-26'), '2026-12-31');
  assert.equal(fechaLinea('01-01-27'), '2027-01-01');
  assert.equal(fechaLinea('5/1/2027'), '2027-01-05');
  assert.equal(fechaLinea(46388), '2027-01-01');
  assert.equal(fechaLinea(Date.parse('2027-01-01T12:00:00Z')), '2027-01-01');
  assert.equal(fechaLinea('1798804800'), '2027-01-01');
  for (const x of ['', null, undefined, '31-02-2027', 'ayer', 0]) assert.equal(fechaLinea(x), '');
  assert.equal(fechaClLinea('2027-01-05'), '05-01-2027');
  assert.equal(fechaClLinea(''), 'sin fecha');
});

test('cada fuente entra con fecha, texto corto y enlace al módulo con ?mh=/?id=/?om=', () => {
  const ev = construirLineaTiempoEquipo(datos(), { ahora: AHORA, hitos: [{ fecha: '2026-12-11', nota: 'Cambio correa' }] });
  const de = (f) => ev.filter((e) => e.fuente === f);
  const tag = de('tag').find((e) => e.fecha === '2026-12-31');
  assert.match(tag.titulo, /máximo 4,20 mm\/s/, 'un evento por fecha con el máximo de los registros del día');
  assert.match(tag.detalle, /Zona C/);
  assert.equal(tag.nivel, 'ALERTA');
  assert.equal(tag.enlace, './mediciones-tag.html?mh=MH2704');
  assert.equal(de('dynamox')[0].fecha, '2027-01-05');
  assert.equal(de('dynamox')[0].enlace, './sensores-dynamox.html?mh=MH2704');
  assert.equal(de('aceite').length, 1, 'una muestra por componente y fecha');
  assert.equal(de('aceite')[0].nivel, 'ALERTA');
  const h = de('hallazgo');
  assert.ok(h.some((e) => e.titulo === 'Hallazgo crítico abierto' && e.nivel === 'CRITICO' && e.enlace === './hallazgos.html?mh=MH2704&id=H1'));
  assert.ok(h.some((e) => e.fecha === '2026-11-15' && /cerrado \(atendido\)/.test(e.titulo)), 'ATENDIDO es cerrado (lista única de estados cerrados)');
  const s = de('seguimiento');
  assert.ok(s.some((e) => e.titulo === 'Seguimiento creado, cada 14 d'));
  assert.ok(s.some((e) => e.titulo === 'Frecuencia acortada de 14 a 7 d'));
  assert.ok(s.some((e) => /Control de seguimiento: acortar/.test(e.titulo) && /2 punto/.test(e.detalle)));
  assert.equal(s.filter((e) => /Control de seguimiento:/.test(e.titulo)).length, 1, 'el evento CONTROL no se duplica con su control');
  assert.ok(s.some((e) => e.titulo === 'Control de seguimiento vencido' && e.fecha === '2027-01-05' && e.nivel === 'ALERTA'));
  const sap = de('sap');
  assert.ok(sap.some((e) => /400100 ejecutada/.test(e.titulo) && e.enlace === './control-sap.html?mh=MH2704&om=400100'));
  assert.ok(sap.some((e) => /400100 cerrada \(CTEC\)/.test(e.titulo) && /PMS49-2026/.test(e.detalle)));
  assert.ok(sap.some((e) => /400200 vencida \(PMS48-2026\)/.test(e.titulo) && e.nivel === 'ALERTA'));
  assert.ok(sap.some((e) => /400300 programada \(PMS04-2027\)/.test(e.titulo) && e.fecha.startsWith('2027-01')));
  assert.ok(sap.some((e) => /400400 liberada/.test(e.titulo) && e.fecha === ''), 'OM sin fecha: «sin fecha»');
  assert.ok(!sap.some((e) => /999999/.test(e.titulo)), 'OM de otro equipo fuera');
  assert.deepEqual(de('informe').map((e) => [e.titulo, e.enlace]), [['Informe OM 400700, Alerta', './informes-om.html?mh=MH2704&om=400700']]);
  assert.deepEqual(de('detencion').map((e) => e.titulo), ['Detención planificada', 'Detención imprevista, 5,3 h']);
  assert.ok(de('rul')[0].titulo === 'RUL P50 20 d (P10 10 d)' && de('rul')[0].nivel === 'CRITICO' && /60 %/.test(de('rul')[0].detalle));
  assert.ok(de('anomalia')[0].fecha === '2027-01-02' && /cruza ISO B\/C/.test(de('anomalia')[0].titulo));
  const it = de('intervencion');
  assert.ok(it.some((e) => !e.local && e.fecha === '2026-12-10'));
  const hito = it.find((e) => e.local);
  assert.ok(hito && hito.detalle === TEXTO_LOCAL && hito.titulo === 'Hito: Cambio correa', 'hito local marcado «solo en este equipo/navegador»');
  assert.equal(de('ciclo')[0].enlace, './ciclos.html?mh=MH2704');
  assert.ok(ev.every((e) => /\?mh=MH2704/.test(e.enlace)), 'todos con ?mh=');
  assert.equal(new Set(ev.map((e) => e.id)).size, ev.length, 'ids únicos');
});

test('orden: más nuevo primero, mismo día por fuente, sin fecha al final', () => {
  const ev = construirLineaTiempoEquipo(datos(), { ahora: AHORA, hitos: [{ nota: 'Sin fecha' }] });
  const conFecha = ev.filter((e) => e.fecha);
  const sin = ev.filter((e) => !e.fecha);
  assert.ok(sin.length >= 3, 'TAG, OM e hito sin fecha');
  assert.deepEqual(ev.slice(-sin.length), sin, 'los sin fecha van al final');
  for (let i = 1; i < conFecha.length; i++) assert.ok(conFecha[i - 1].fecha >= conFecha[i].fecha, 'descendente');
  const d31 = ev.filter((e) => e.fecha === '2026-12-31').map((e) => e.fuente);
  assert.deepEqual(d31, ['tag', 'ciclo'], 'mismo día: orden de FUENTES_LINEA');
  assert.equal(ev[0].fecha, conFecha.map((e) => e.fecha).sort().pop());
});

test('filtros por fuente y rango; contar por fuente; tanda de 40', () => {
  const ev = construirLineaTiempoEquipo(datos(), { ahora: AHORA });
  const c = contarPorFuente(ev);
  assert.equal(Object.values(c).reduce((a, b) => a + b, 0), ev.length);
  assert.ok(filtrarLineaTiempo(ev, { fuentes: ['sap'], hoy: '2027-01-10' }).every((e) => e.fuente === 'sap'));
  assert.equal(filtrarLineaTiempo(ev, { fuentes: ['sap', 'hallazgo'], hoy: '2027-01-10' }).length, c.sap + c.hallazgo);
  assert.equal(desdeRangoLinea('30d', '2027-01-10'), '2026-12-11');
  assert.equal(desdeRangoLinea('todo', '2027-01-10'), '');
  const r30 = filtrarLineaTiempo(ev, { rango: '30d', hoy: '2027-01-10' });
  assert.ok(r30.length && r30.every((e) => e.fecha >= '2026-12-11'), 'con rango los sin fecha quedan fuera');
  assert.ok(filtrarLineaTiempo(ev, { hoy: '2027-01-10' }).some((e) => !e.fecha), 'con «Todo» sí aparecen');
  assert.equal(TANDA_LINEA, 40);
  assert.equal(FUENTES_LINEA.length, 12);
});

test('vacío y tolerante: sin datos → []; sin MH no revienta', () => {
  assert.deepEqual(construirLineaTiempoEquipo({}, { ahora: AHORA }), []);
  assert.deepEqual(construirLineaTiempoEquipo(null, { ahora: AHORA }), []);
  assert.ok(Array.isArray(construirLineaTiempoEquipo({ mh: 'x', hallazgos: [null, 3], sapOrders: {}, seguimientos: [null] }, { ahora: AHORA })));
});

test('volumen: 3.000 eventos en menos de 300 ms', () => {
  const d = datos();
  d.vibRecords = Array.from({ length: 3000 }, (_, i) => ({ fecha: new Date(Date.UTC(2020, 0, 1) + i * 86400000).toISOString().slice(0, 10), points: [{ vib: 1 + (i % 5) }] }));
  const t = performance.now();
  const ev = construirLineaTiempoEquipo(d, { ahora: AHORA });
  assert.ok(ev.length > 3000);
  assert.ok(performance.now() - t < 300, `${Math.round(performance.now() - t)} ms`);
});

test('puro y de solo lectura: sin Firebase, DOM ni escrituras; la página lo usa con lo ya cargado', () => {
  const src = fs.readFileSync('js/linea-tiempo-core.js', 'utf8');
  assert.ok(!/firebase|document\.|window\.|localStorage|\b(set|update|push|remove)\(ref/.test(src));
  assert.match(src, /from '\.\/enlaces-equipo-core\.js\?v=/);
  assert.match(src, /normalizarMh/);
  assert.match(src, /calcularSemanaPms/);
  assert.match(src, /esHallazgoAbierto/);
  const co = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.match(co, /construirLineaTiempoEquipo\(currentData, \{ hitos: getEquipoHitos\(currentData\.mh\)/);
  assert.match(co, /lista\.slice\(0, timelineLimite\)/, 'pinta por tandas');
});
