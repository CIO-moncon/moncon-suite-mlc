// centro-360-core.js: los cálculos del Centro 360° salen de un módulo puro que
// usan la página y PanchItA, así el chat da las mismas cifras que la pantalla.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCrossSeries, evaluarEquipo360, ensamblarDatosEquipo360, maximosUltimaMedicion,
  evaluarAceite360, limiteDefectoSerie, rulDeSerie, puntosOrdenados,
  VENTANA_DEFECTO_CENTRO, fechaCortePresetVentana, filtrarPuntosSerieCentro,
  aplicarCortesIntervencionDatos360, saludActivoDe360
} from '../js/centro-360-core.js';
import { calcularRul, dictaminarEquipo } from '../js/decision-rul.js';
import { calcularIndiceSaludEquipo } from '../js/indice-salud.js';
import { limitesVibracionEquipo } from '../js/umbrales-norma.js';

const DIA = 86400000;
const ahora = Date.UTC(2026, 11, 26, 15);
const iso = (d) => new Date(ahora - d * DIA).toISOString().slice(0, 10);

export function fixtureEquipo() {
  const vibRaw = {};
  [60, 45, 30, 15, 2].forEach((d, i) => {
    vibRaw[`r${i}`] = { fecha: iso(d), points: [
      { componente: 'Motor', punto: 'LA', vib: 3 + i * 0.6, temp: 40 + i },
      { componente: 'Motor', punto: 'LOA', vib: 2 + i * 0.3 }
    ] };
  });
  return {
    activos: { MH2709: { area: 'CHANCADO', descripcion: 'Correa transportadora CV-01' } },
    cicloCfg: { cycleDays: 28, ultimoCiclo: { fecha: iso(2) } },
    vibRaw,
    oilRaw: { REDUCTOR: { id: 'RED', variables: [{ key: 'fe', name: 'Fierro (Fe)', limit: 100 }], samples: [
      { fecha: iso(40), values: { fe: 40 } }, { fecha: iso(10), values: { fe: 85 } }
    ] } },
    hallazgosTodos: [
      { id: 'h1', equipo: 'MH2709', estado: 'ACTIVO', severidad: 'ALERTA', descripcion: 'Holgura' },
      { id: 'h2', equipo: 'MH-2709', estado: 'CERRADO', severidad: 'CRITICO' },
      { id: 'h3', equipo: 'MH2710', estado: 'ACTIVO', severidad: 'CRITICO' }
    ],
    sapTodas: [{ tagEquipo: 'MH2709', estadoSAP: 'PENDIENTE' }, { tagEquipo: 'MH2709', estadoSAP: 'NOTI', tieneAdjunto: false }],
    detencionesRaw: {}
  };
}

test('ensamblarDatosEquipo360 filtra hallazgos y SAP por MH normalizado, como loadEquipo360', () => {
  const d = ensamblarDatosEquipo360('MH2709', fixtureEquipo(), { ahora });
  assert.equal(d.hallazgos.length, 2);
  assert.equal(d.sapOrders.length, 2);
  assert.equal(d.vibRecords.length, 5);
  assert.equal(d.diasSinMedir, 2);
  assert.equal(d.asset.area, 'CHANCADO');
});

test('evaluarEquipo360: RUL, salud y dictamen iguales a las funciones compartidas', () => {
  const d = ensamblarDatosEquipo360('MH2709', fixtureEquipo(), { ahora });
  const ev = evaluarEquipo360(d, { ahora });
  const lim = limitesVibracionEquipo(d.asset, { grupo: 'auto', soporte: 'auto' });
  assert.deepEqual(ev.limites, lim);
  // Máximo global por fecha contra la frontera C/D ISO del equipo (igual que la tarjeta).
  const g = buildCrossSeries(d.vibRecords, d.oilComponents).find((s) => s.id === 'VIB::__GLOBAL_MAX__');
  const pts = puntosOrdenados(g.points).map((p) => ({ ms: p.ms, val: p.val }));
  const r = calcularRul({ pts, umbral: lim.cd, ahora });
  assert.equal(ev.rul.vibracion.lastVal, r.ultimo.val);
  assert.equal(ev.rul.vibracion.dias, r.superado || r.yaCruzo ? 0 : (Number.isFinite(r.dias) ? r.dias : null));
  // Última medición: 5,4 mm/s y 44 °C.
  const m = maximosUltimaMedicion(d.vibRecords);
  assert.equal(m.maxVib, 5.4);
  assert.equal(ev.vibracion.maxVib, 5.4);
  // Aceite: Fe 85 de 100 → ALERTA (≥ 70 %).
  assert.equal(ev.aceite.nivel, 'ALERTA');
  const salud = calcularIndiceSaludEquipo({
    nivelVibracion: ev.vibracion.nivel, nivelAceite: 'ALERTA',
    hallazgosAbiertos: ev.hallazgos.activos, diasSinMedir: 2, detencionesRecientes: []
  });
  // Índice v2 (salud-activo-core): sin fuentes nuevas con señal, los mismos puntos que el índice de siempre.
  assert.equal(ev.salud.score, salud.score);
  assert.equal(ev.salud.banda, salud.banda);
  assert.deepEqual(ev.salud.factores.map((f) => [f.clave, f.puntos]), salud.factores.map((f) => [f.clave, f.puntos]));
  assert.ok(ev.salud.factores.every((f) => /\?mh=MH2709/.test(f.enlace)));
  assert.deepEqual(ev.salud, saludActivoDe360(aplicarCortesIntervencionDatos360(d), { ahora }));
  const dic = dictaminarEquipo({
    vibPts: pts, limites: lim,
    aceite: { label: 'Fierro (Fe)', lastVal: 85, limite: 100, dias: ev.rul.aceite.dias === null ? Infinity : (ev.rul.aceite.superado ? 0 : ev.rul.aceite.dias), superado: false, degradando: !ev.rul.aceite.estable },
    hallazgosActivos: [{ nivel: 'ALERTA' }], detenciones: [], cf: null, ahora
  });
  assert.equal(ev.decision.codigo, dic.codigo);
});

test('el Centro 360° usa centro-360-core (sin copias locales de las series ni del aceite)', () => {
  const src = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.match(src, /from '\.\/centro-360-core\.js\?v=/);
  assert.doesNotMatch(src, /function buildCrossSeries\(/);
  assert.doesNotMatch(src, /function parseNum\(/);
  assert.match(src, /maximosUltimaMedicion\(vibRecords\)/);
  // Desde 2026-12-31 el Centro pasa por evaluarAceiteCentro (motores-centro-core), que llama a
  // evaluarAceite360 sin la viscosidad y evalúa la viscosidad como banda.
  assert.match(src, /evaluarAceiteCentro\(oilComponents, getDefaultLimitForSeries\)/);
  assert.match(fs.readFileSync('js/motores-centro-core.js', 'utf8'), /evaluarAceite360\(sinVisc/);
  assert.match(src, /ensamblarDatosEquipo360\(mh,/);
  assert.match(src, /rulDeSerie\(seriesObj, threshold, \{ ahora: ahoraRul, filtrar: filterPointsByRulRange \}\)/);
});

test('limiteDefectoSerie y evaluarAceite360 mantienen los límites de catálogo', () => {
  assert.equal(limiteDefectoSerie({ source: 'vib', unit: 'mm/s' }, 4.5), 4.5);
  assert.equal(limiteDefectoSerie({ source: 'oil', label: 'Silicio (Si)' }, 4.5), 35);
  const r = evaluarAceite360({ A: { id: 'A', variables: [{ key: 'w', name: 'Agua ppm' }], samples: [{ fecha: '2026-12-01', values: { w: 600 } }] } });
  assert.equal(r.oilCrit, true);
  assert.equal(rulDeSerie(null, 1), null);
});

test('evaluarEquipo360 reinicia automáticamente series y RUL tras cambio de rodamiento, aceite o componente', () => {
  const base = fixtureEquipo();
  // Agregar rango nocturno histórico que debe anularse cuando hay cambio mecánico
  base.predRaw = {
    mh: 'MH2709', actualizadoEn: new Date(ahora).toISOString(), rulUnidad: 'dias',
    rulDias: 3, rulP10: 1, rulP50: 3, rulP90: 6, rulModelo: 'lineal', rulConfianza: 'alta', probZonaD30d: 0.99
  };
  // 1. Solo cambio_rodamiento en iso(20): corta vibración desde iso(20), NO toca aceite
  const dRod = ensamblarDatosEquipo360('MH2709', {
    ...base,
    intervRaw: { i1: { id: 'i1', mh: 'MH2709', fecha: iso(20), tipo: 'cambio_rodamiento', componente: 'Motor' } }
  }, { ahora });
  const evRod = evaluarEquipo360(dRod, { ahora });
  assert.equal(evRod.cortesReinicio.vibraciones.fecha, iso(20));
  assert.equal(evRod.cortesReinicio.aceite, null);
  assert.equal(evRod.rul.rango, null); // rango nocturno previo descartado
  assert.equal(evRod.rul.vibracion.pts.length, 2); // solo iso(15) y iso(2)
  assert.equal(evRod.rul.aceite.pts.length, 2); // iso(40) e iso(10) siguen intactos

  // 2. Solo cambio_aceite en iso(20): corta aceite desde iso(20), NO toca vibración
  const dOil = ensamblarDatosEquipo360('MH2709', {
    ...base,
    intervRaw: { i2: { id: 'i2', mh: 'MH2709', fecha: iso(20), tipo: 'cambio_aceite', componente: 'Reductor' } }
  }, { ahora });
  const evOil = evaluarEquipo360(dOil, { ahora });
  assert.equal(evOil.cortesReinicio.vibraciones, null);
  assert.equal(evOil.cortesReinicio.aceite.fecha, iso(20));
  assert.ok(evOil.rul.rango !== null); // vibración sigue con su rango
  assert.equal(evOil.rul.vibracion.pts.length, 5);
  assert.equal(evOil.rul.aceite, null); // solo queda 1 muestra post-cambio (< 2)

  // 3. cambio_componente en iso(20): corta AMBAS técnicas
  const dComp = ensamblarDatosEquipo360('MH2709', {
    ...base,
    intervRaw: { i3: { id: 'i3', mh: 'MH2709', fecha: iso(20), tipo: 'cambio_componente', componente: 'Reductor' } }
  }, { ahora });
  const evComp = evaluarEquipo360(dComp, { ahora });
  assert.equal(evComp.cortesReinicio.vibraciones.fecha, iso(20));
  assert.equal(evComp.cortesReinicio.aceite.fecha, iso(20));
  assert.equal(evComp.rul.rango, null);
  assert.equal(evComp.rul.vibracion.pts.length, 2);
  assert.equal(evComp.rul.aceite, null);
});

test('Centro 360°: ventana por defecto 6m anclada a hoy y corte estricto post-intervención (sin volver al historial viejo)', () => {
  assert.equal(VENTANA_DEFECTO_CENTRO, '6m');
  assert.equal(fechaCortePresetVentana('6m', '2026-12-30'), '2026-06-30');
  assert.equal(fechaCortePresetVentana('1m', '2026-03-31'), '2026-02-28');
  assert.equal(fechaCortePresetVentana('all', '2026-12-30'), '');

  // Puntos antiguos de 2025: en '6m' anclado a 2026-12-30 deben quedar fuera
  const ptsAntiguos = [
    { fecha: '2025-10-01', val: 4.1 },
    { fecha: '2025-11-01', val: 6.8 }
  ];
  assert.equal(filtrarPuntosSerieCentro(ptsAntiguos, { preset: '6m', hoyIso: '2026-12-30' }).length, 0);
  assert.equal(filtrarPuntosSerieCentro(ptsAntiguos, { preset: 'all', hoyIso: '2026-12-30' }).length, 2);

  // Corte post-intervención con 0 mediciones posteriores: devuelve [] (NO vuelve a puntos pre-cambio)
  const ptsPre = [
    { fecha: '2026-10-01', val: 7.5 },
    { fecha: '2026-11-15', val: 9.2 }
  ];
  assert.equal(
    filtrarPuntosSerieCentro(ptsPre, { preset: '6m', corteAuto: { fecha: '2026-12-01' }, hoyIso: '2026-12-30' }).length,
    0
  );
  // Con 'all' sin 'from' manual, sigue aplicando el corte post-intervención
  assert.equal(
    filtrarPuntosSerieCentro(ptsPre, { preset: 'all', corteAuto: { fecha: '2026-12-01' }, hoyIso: '2026-12-30' }).length,
    0
  );
  // Con 'from' manual explícito, permite ver el historial previo al cambio
  assert.equal(
    filtrarPuntosSerieCentro(ptsPre, { from: '2026-09-01', preset: '6m', corteAuto: { fecha: '2026-12-01' }, hoyIso: '2026-12-30' }).length,
    2
  );

  // aplicarCortesIntervencionDatos360 con desdeVentanaIso + hitos locales
  const datos = {
    vibRecords: [{ fecha: '2026-04-01' }, { fecha: '2026-09-10' }, { fecha: '2026-11-01' }],
    oilComponents: {
      RED: { id: 'RED', variables: [], samples: [{ fecha: '2026-05-01' }, { fecha: '2026-10-15' }] }
    },
    prediccion: null,
    intervenciones: {}
  };
  const cortados = aplicarCortesIntervencionDatos360(datos, {
    desdeVentanaIso: '2026-06-30',
    hitos: [{ fecha: '2026-12-01', nota: 'Cambio de rodamiento motor' }]
  });
  assert.equal(cortados.vibRecords.length, 0); // 0 lecturas vib post-cambio
  assert.equal(cortados.oilComponents.RED.samples.length, 1); // aceite solo filtró por 6m (2026-10-15)

  // Integración estática en centro-operaciones.js y vista Tremor
  const js = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  const tsx = fs.readFileSync('src/paginas/centro-operaciones-secciones.tsx', 'utf8');
  assert.match(js, /filterSeriesPointsByGlobalRange\(s1\.points, s1\)/);
  assert.match(js, /filterSeriesPointsByGlobalRange\(s2\.points, s2\)/);
  assert.match(js, /filterSeriesPointsByGlobalRange\(ser\.points, ser\)/);
  assert.match(js, /filtrarPuntosSerieCentro\(/);
  assert.match(tsx, /id="coGlobalPreset" type="hidden" defaultValue="6m"/);
  assert.match(tsx, /Ventana: últimos 6 meses/);
});
