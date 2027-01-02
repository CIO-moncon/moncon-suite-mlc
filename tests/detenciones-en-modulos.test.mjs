// ============================================================================
// detenciones-en-modulos.test.mjs — #7 auditoría RUL/fallas 2026-12-26.
// Una falla registrada en Paradas (moncon_paradas_v1/detenciones) llega a la
// línea de tiempo, al índice de salud, al dictamen, a Bad Actors y a
// Confiabilidad (MTBF por familia y MTBF/MTTR/disponibilidad de planta).
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
import { listaDetenciones, detencionesDeEquipo, imprevistasRecientes, resumenImprevistasPorMh, restarDiasIso } from '../js/detenciones-equipo.js';
import { construirLineaTiempo } from '../js/linea-tiempo-equipo.js';
import { calcularIndiceSaludEquipo } from '../js/indice-salud.js';
import { dictaminarEquipo, DECISIONES } from '../js/decision-rul.js';
import { calcularBadActors, calcularMtbfPorFamilia } from '../js/confiabilidad-core.js';

const RAW = {
  d1: { fecha: '2026-12-20', mh: 'mh 2783', horas: 6, tipo: 'IMPREVISTA', catastrofica: true, nota: 'Rodamiento lado acople' },
  d2: { fecha: '2026-12-10', mh: 'MH2783', horas: 2.5, tipo: 'IMPREVISTA' },
  d3: { fecha: '2026-12-05', mh: 'MH2783', horas: 8, tipo: 'PLANIFICADA' },
  d4: { fecha: '2026-06-01', mh: 'MH1001', horas: 1, tipo: 'IMPREVISTA' },
  malo: { fecha: 'ayer', mh: 'MH1001' },
  sinMh: { fecha: '2026-12-01', mh: 'BOMBA 3' }
};

test('lector compartido: MH normalizado, fechas válidas, imprevista/catastrófica', () => {
  const l = listaDetenciones(RAW);
  assert.deepEqual(l.map((d) => d.id), ['d1', 'd2', 'd3', 'd4']);
  assert.equal(l[0].mh, 'MH2783');
  assert.equal(l[0].catastrofica, true);
  assert.equal(l[2].imprevista, false);
  assert.equal(detencionesDeEquipo(RAW, 'MH 2783').length, 3);
  assert.equal(imprevistasRecientes(RAW, 'MH2783', '2026-12-26', 90).length, 2);
  assert.equal(imprevistasRecientes(RAW, 'MH2783', '2026-12-26', 10).length, 1);
  const r = resumenImprevistasPorMh(RAW, { desde: restarDiasIso('2026-12-26', 90), hasta: '2026-12-26' });
  assert.deepEqual(r.get('MH2783'), { imprevistas: 2, catastroficas: 1, horas: 8.5, ultima: '2026-12-20' });
  assert.equal(r.has('MH1001'), false, 'fuera de la ventana');
});

test('línea de tiempo: evento "Detención" con nivel según tipo', () => {
  const ev = construirLineaTiempo({ detenciones: detencionesDeEquipo(RAW, 'MH2783') });
  const det = ev.filter((e) => e.tipo === 'Detención');
  assert.equal(det.length, 3);
  assert.equal(det[0].titulo, 'Detención catastrófica, 6 h');
  assert.equal(det[0].nivel, 'CRITICO');
  assert.equal(det[0].detalle, 'Rodamiento lado acople');
  assert.equal(det[1].titulo, 'Detención imprevista, 2,5 h');
  assert.equal(det[1].nivel, 'ALERTA');
  assert.equal(det[2].nivel, 'SIN_DATO', 'una planificada no es una alarma');
  // Mismo día que un hallazgo: la detención va primero
  const mismoDia = construirLineaTiempo({ detenciones: [{ fecha: '2026-12-20', tipo: 'IMPREVISTA' }], hallazgos: [{ fecha: '2026-12-20', criticidad: 'ALTA' }] });
  assert.deepEqual(mismoDia.map((e) => e.tipo), ['Detención', 'Hallazgo']);
});

test('índice de salud: detenciones imprevistas recientes penalizan y ponen tope', () => {
  const base = { nivelVibracion: 'NORMAL', nivelAceite: 'NORMAL' };
  assert.equal(calcularIndiceSaludEquipo(base).score, 100);
  const imp = calcularIndiceSaludEquipo({ ...base, detencionesRecientes: [{ tipo: 'IMPREVISTA' }] });
  assert.equal(imp.score, 89);
  assert.equal(imp.banda, 'PRECAUCION');
  assert.equal(imp.limitante, 'Detención imprevista');
  assert.equal(imp.desglose.detenciones, -5);
  const cat = calcularIndiceSaludEquipo({ ...base, detencionesRecientes: [{ imprevista: true, catastrofica: true }] });
  assert.equal(cat.score, 74);
  assert.equal(cat.banda, 'ALERTA');
  const plan = calcularIndiceSaludEquipo({ ...base, detencionesRecientes: [{ tipo: 'PLANIFICADA' }] });
  assert.equal(plan.score, 100, 'las planificadas no cuentan');
  const muchas = calcularIndiceSaludEquipo({ ...base, detencionesRecientes: Array(5).fill({ imprevista: true, catastrofica: true }) });
  assert.equal(muchas.desglose.detenciones, -15, 'máximo -15');
});

test('dictamen: una detención imprevista reciente pide seguimiento y aparece en las razones', () => {
  const ahora = Date.parse('2026-12-26T12:00:00Z');
  const sinDet = dictaminarEquipo({ vibPts: [{ ms: ahora - 20 * 864e5, val: 1.2 }, { ms: ahora - 5 * 864e5, val: 1.2 }], ahora });
  assert.equal(sinDet.codigo, DECISIONES.MONITOREO.codigo);
  const conDet = dictaminarEquipo({
    vibPts: [{ ms: ahora - 20 * 864e5, val: 1.2 }, { ms: ahora - 5 * 864e5, val: 1.2 }],
    detenciones: imprevistasRecientes(RAW, 'MH2783', '2026-12-26', 90),
    ahora
  });
  assert.equal(conDet.codigo, DECISIONES.SEGUIMIENTO.codigo);
  assert.ok(conDet.razones.some((r) => /Paradas: 2 detenciones imprevistas en 90 días \(1 catastrófica\), la última el/.test(r)), conDet.razones.join(' | '));
  assert.ok(conDet.motivos.some((m) => /fallas repetidas/.test(m)));
  const soloPlan = dictaminarEquipo({ vibPts: [{ ms: ahora - 20 * 864e5, val: 1.2 }, { ms: ahora - 5 * 864e5, val: 1.2 }], detenciones: [{ fecha: '2026-12-20', tipo: 'PLANIFICADA' }], ahora });
  assert.equal(soloPlan.codigo, DECISIONES.MONITOREO.codigo);
});

test('Bad Actors y MTBF por familia cuentan las detenciones imprevistas', () => {
  const activos = { MH2783: { area: 'MOLIENDA', descripcion: 'Bomba' }, MH1001: { area: 'MOLIENDA', descripcion: 'Bomba' } };
  const hallazgos = [{ equipo: 'MH1001', severidad: 'MEDIA', fechaDeteccion: '2026-12-01', estado: 'ACTIVO' }];
  const dets = listaDetenciones(RAW, { desde: '2026-09-01' });
  const ba = calcularBadActors(hallazgos, activos, { detenciones: dets });
  assert.equal(ba.topEquipos[0].mh, 'MH2783', 'el equipo con 2 detenciones imprevistas encabeza');
  assert.equal(ba.topEquipos[0].detImprevistas, 2);
  assert.equal(ba.topEquipos[0].modoPrincipal, 'Detención imprevista (Paradas)');
  assert.equal(calcularBadActors(hallazgos, activos).topEquipos.length, 1, 'sin detenciones, como antes');
  const mtbf = calcularMtbfPorFamilia([], activos, 90, { detenciones: dets, hoy: '2026-12-26' });
  assert.equal(mtbf.reduce((s, f) => s + f.eventos, 0), 2, 'dos imprevistas en días distintos; la planificada no cuenta');
});

test('cableado: Centro 360° y Confiabilidad leen moncon_paradas_v1/detenciones (solo lectura)', () => {
  const co = fs.readFileSync('js/centro-operaciones.js', 'utf8') + fs.readFileSync('js/centro-360-core.js', 'utf8');
  assert.match(co, /from '\.\/detenciones-equipo\.js\?v=/);
  assert.match(co, /clave: 'rtdb_paradas_detenciones'[\s\S]*?\/detenciones`\)/);
  // Índice de salud v2 (saludActivoDe360, centro-360-core): detenciones imprevistas de los últimos 30 d.
  assert.match(co, /detenciones: detencionesDesdeDias\(data\.detenciones, DIAS_DETENCION_SALUD, new Date\(ahora\)\)/);
  assert.match(co, /detenciones: detencionesDesde\(currentData && currentData\.detenciones, DIAS_DETENCION_RECIENTE\)/);
  assert.match(co, /detenciones: detencionesDeEquipo\(detencionesRaw \|\| \{\}, mh\)[\s\S]*detencionesRaw: allDetenciones|detencionesRaw: allDetenciones[\s\S]*detenciones: detencionesDeEquipo\(detencionesRaw \|\| \{\}, mh\)/);
  assert.match(co, /resumenImprevistasPorMh\(allDetenciones/);
  // Línea de tiempo (etapa 3): las detenciones son una de sus fuentes.
  assert.match(co, /construirLineaTiempoEquipo\(currentData/);
  assert.match(fs.readFileSync('js/linea-tiempo-core.js', 'utf8'), /clave: 'detencion', etiqueta: 'Paradas'/);
  const cf = fs.readFileSync('js/confiabilidad.js', 'utf8');
  assert.match(cf, /calcularBadActors\(filtrados, state\.activos, \{ detenciones \}\)/);
  assert.match(cf, /calcularMtbfPorFamilia\(.*detenciones, hoy: hoyChile\(\) \}\)/);
  assert.match(cf, /confiabilidadDetenciones\(detenciones/);
  for (const src of [co, cf]) assert.ok(!/(set|update|push|remove)\(ref\(db, `\$\{COL\.paradasPlanta/.test(src), 'no escribe en Paradas');
  const html = marcadoPagina('confiabilidad.html');
  assert.match(html, /id="confDetPlanta"/);
  assert.match(html, /Det\. imprev\./);
});
