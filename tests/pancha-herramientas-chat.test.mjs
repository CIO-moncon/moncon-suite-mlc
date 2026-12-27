// Herramientas de lectura del chat de PanchItA: cada una devuelve las MISMAS
// cifras que la función del módulo correspondiente, y nunca escribe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearHerramientasLectura, HERRAMIENTAS_LECTURA, normalizarMhPancha } from '../js/pancha-herramientas-chat.js';
import { ensamblarDatosEquipo360, evaluarEquipo360 } from '../js/centro-360-core.js';
import { leerFuentesCiclos, calcularFueraDeCiclo, calcularDynamox } from '../js/kpis-compartidos-core.js';
import { cruzarCiclosSap } from '../js/cruce-ciclos-sap.js';
import { semanaPmsActiva } from '../js/semana-pms.js';
import { resumirDetenciones } from '../js/paradas-core.js';
import { calcularBadActors } from '../js/confiabilidad-core.js';
import { esHallazgoAbierto } from '../js/umbrales-norma.js';
import { listaDetenciones } from '../js/detenciones-equipo.js';
import { frecuenciasRodamiento } from '../js/fichas-equipo-core.js';
import { RODAMIENTOS } from '../js/biblioteca-rodamientos-datos.js';

const DIA = 86400000;
const AHORA = Date.UTC(2026, 11, 26, 15);
const iso = (d) => new Date(AHORA - d * DIA).toISOString().slice(0, 10);

export function baseDemo() {
  const vib = {};
  [60, 45, 30, 15, 2].forEach((d, i) => { vib[`r${i}`] = { fecha: iso(d), points: [{ componente: 'Motor', punto: 'LA', vib: 3 + i * 0.7, temp: 40 + i }] }; });
  return {
    activos_criticos: {
      MH2709: { area: 'CHANCADO', descripcion: 'Correa CV-01', ultimoDiagnosticoIa: { fecha: iso(5), fallaDetectada: 'Desalineamiento' } },
      MH2710: { area: 'CHANCADO', descripcion: 'Harnero' },
      MH3001: { area: 'MOLIENDA', descripcion: 'Bomba' }
    },
    moncon_ciclos_config_v3: { MH2709: { cycleDays: 28, ultimoCiclo: { fecha: iso(2) } } },
    moncon_mediciones_tag_v1: { MH2709: vib },
    moncon_analisis_aceite_v1: { MH2709: { RED: { id: 'RED', variables: [{ key: 'fe', name: 'Fierro (Fe)', limit: 100 }, { key: 'si', name: 'Silicio (Si)' }], samples: [{ fecha: iso(30), values: { fe: 50, si: 10 } }, { fecha: iso(5), values: { fe: 92, si: 30 } }] } } },
    moncon_hallazgos_v4: {
      h1: { id: 'h1', equipo: 'MH2709', area: 'CHANCADO', estado: 'ACTIVO', severidad: 'CRITICA', fechaDeteccion: iso(20), proximoSeg: iso(1), descripcion: 'Fisura en polea' },
      h2: { id: 'h2', equipo: 'MH2710', area: 'CHANCADO', estado: 'ACTIVO', severidad: 'ALTA', fechaDeteccion: iso(10), proximoSeg: iso(-5), descripcion: 'Holgura' },
      h3: { id: 'h3', equipo: 'MH3001', area: 'MOLIENDA', estado: 'RESUELTO', severidad: 'CRITICA', fechaDeteccion: iso(40) }
    },
    ciclos_registros_v2: {
      c1: { equipo: 'MH2709', fechaIso: iso(2), area: 'CHANCADO', pms: semanaPmsActiva(new Date(AHORA)) },
      c2: { equipo: 'MH2710', fechaIso: iso(50), area: 'CHANCADO' },
      c3: { equipo: 'MH3001', fechaIso: iso(10), area: 'MOLIENDA' }
    },
    sap_ordenes_v2: { o1: { numeroOrden: '400100', tagEquipo: 'MH2709', estadoSAP: 'NOTI', semanaPlanificada: semanaPmsActiva(new Date(AHORA)) } },
    moncon_sensores_dynamox_v1: { S1: { idSensor: 'S1', tagEquipo: 'MH2709', fechaUltimaDescarga: iso(40), estadoConexion: 'ONLINE' }, S2: { idSensor: 'S2', tagEquipo: 'MH3001', fechaUltimaDescarga: iso(1) } },
    moncon_paradas_v1: { detenciones: { d1: { mh: 'MH2710', fecha: iso(15), tipo: 'IMPREVISTA', horas: 6, causa: 'Rodamiento' }, d2: { mh: 'MH3001', fecha: iso(30), tipo: 'PLANIFICADA', horas: 12 } } },
    moncon_fichas_equipo_v1: { MH2709: { motor: { marca: 'WEG', rpm: 1480, potenciaKw: 75 }, rodamientos: [{ punto: 'LA', codigo: '6316' }] } },
    resultados_predictivos_v1: { MH2710: { rulUnidad: 'dias', rulDias: 5, rulTendenciaFirme: true, rulSuperado: false } },
    kpis_portal_v1: { fueraDeCiclo: 1, calculadoEn: AHORA }
  };
}

export function lectorMemoria(db, registro = []) {
  const nav = (ruta) => String(ruta).split('/').filter(Boolean).reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), db) ?? null;
  return {
    async get(ruta) { registro.push(['get', ruta]); return structuredClone(nav(ruta)); },
    async queryEq(nodo, campo, valor) {
      registro.push(['queryEq', nodo]);
      return Object.fromEntries(Object.entries(nav(nodo) || {}).filter(([, v]) => v && v[campo] === valor));
    },
    async queryRange(ruta, { orderBy = '$key', startAt, limitToLast } = {}) {
      registro.push(['queryRange', ruta]);
      let e = Object.entries(nav(ruta) || {});
      if (orderBy !== '$key') { e = e.filter(([, v]) => v && (startAt === undefined || String(v[orderBy] || '') >= startAt)); e.sort((a, b) => String(a[1][orderBy]).localeCompare(String(b[1][orderBy]))); } else e.sort((a, b) => a[0].localeCompare(b[0]));
      if (limitToLast) e = e.slice(-limitToLast);
      return Object.fromEntries(e);
    },
    set() { throw new Error('PROHIBIDO_ESCRIBIR'); },
    update() { throw new Error('PROHIBIDO_ESCRIBIR'); }
  };
}

const crear = (db = baseDemo(), registro = []) => crearHerramientasLectura(lectorMemoria(db, registro), { ahora: () => AHORA, cargarRodamientos: async () => RODAMIENTOS });

test('catálogo: 13 herramientas de lectura en formato OpenAI, nombres únicos', () => {
  const nombres = HERRAMIENTAS_LECTURA.map((t) => t.function.name);
  assert.equal(new Set(nombres).size, nombres.length);
  assert.ok(nombres.includes('resumenEquipo') && nombres.includes('pendientesHoy'));
  HERRAMIENTAS_LECTURA.forEach((t) => { assert.equal(t.type, 'function'); assert.equal(t.function.parameters.type, 'object'); });
  assert.equal(normalizarMhPancha('mh-2709'), 'MH2709');
  assert.equal(normalizarMhPancha('hola'), '');
});

test('resumenEquipo = Centro 360° (RUL, salud, dictamen, límites ISO)', async () => {
  const db = baseDemo();
  const r = await crear(db).ejecutar('resumenEquipo', { mh: 'mh 2709' });
  const d = ensamblarDatosEquipo360('MH2709', {
    activos: { MH2709: db.activos_criticos.MH2709 }, cicloCfg: db.moncon_ciclos_config_v3.MH2709, vibRaw: db.moncon_mediciones_tag_v1.MH2709,
    oilRaw: db.moncon_analisis_aceite_v1.MH2709, sensoresRaw: db.moncon_sensores_dynamox_v1, hallazgosTodos: Object.values(db.moncon_hallazgos_v4),
    sapV2Raw: { o1: db.sap_ordenes_v2.o1 }, detencionesRaw: db.moncon_paradas_v1.detenciones
  }, { ahora: AHORA });
  const ev = evaluarEquipo360(d, { ahora: AHORA });
  assert.equal(r.mh, 'MH2709');
  assert.equal(r.encontrado, true);
  assert.equal(r.indiceSalud.valor, ev.salud.indice);
  assert.equal(r.dictamen.codigo, ev.decision.codigo);
  assert.equal(r.rul.vibracion.dias, ev.rul.vibracion.superado ? 0 : ev.rul.vibracion.dias);
  assert.equal(r.vibracion.maxMmS, ev.vibracion.maxVib);
  assert.equal(r.vibracion.limites.cd, ev.limites.cd);
  assert.equal(r.aceite.nivel, ev.aceite.nivel);
  assert.equal(r.hallazgosActivos.total, 1);
  assert.equal(r.ultimoDiagnosticoEspectral.fallaDetectada, 'Desalineamiento');
  assert.equal(r.enlace, 'centro-operaciones.html?mh=MH2709');
});

test('aceiteEquipo ordena variables por % del límite', async () => {
  const r = await crear().ejecutar('aceiteEquipo', { mh: 'MH2709' });
  const v = r.componentes[0].variables;
  assert.equal(v[0].variable, 'Fierro (Fe)');
  assert.equal(v[0].pctLimite, 92);
  assert.equal(v[1].limite, 35); // Silicio sin límite real → catálogo del Centro 360°
});

test('equiposFueraDeCiclo = Control de Ciclos (calcularFueraDeCiclo)', async () => {
  const db = baseDemo();
  const r = await crear(db).ejecutar('equiposFueraDeCiclo', {});
  const lect = lectorMemoria(db);
  const fuentes = await leerFuentesCiclos({ read: (p) => lect.get(p), queryRange: (p, o) => lect.queryRange(p, o) }, { ahoraMs: AHORA });
  const ref = calcularFueraDeCiclo(fuentes, { fecha: r.fechaReferencia });
  assert.equal(r.fueraDeCiclo, ref.totalFueraDeCiclo);
  assert.equal(r.totalUniverso, ref.totalUniverso);
  assert.deepEqual(r.equipos.map((e) => e.mh), ref.equipos.slice(0, 15).map((e) => e.mh));
});

test('hallazgosAbiertos usa esHallazgoAbierto y ordena por severidad', async () => {
  const db = baseDemo();
  const r = await crear(db).ejecutar('hallazgosAbiertos', {});
  assert.equal(r.total, Object.values(db.moncon_hallazgos_v4).filter(esHallazgoAbierto).length);
  assert.equal(r.lista[0].severidad, 'CRITICO');
  assert.equal(r.seguimientoVencido, 1);
  const soloAlerta = await crear(db).ejecutar('hallazgosAbiertos', { severidad: 'alta' });
  assert.equal(soloAlerta.total, 1);
});

test('controlSap = cruzarCiclosSap de la semana actual', async () => {
  const db = baseDemo();
  const r = await crear(db).ejecutar('controlSap', {});
  const ref = cruzarCiclosSap(Object.values(db.ciclos_registros_v2), Object.values(db.sap_ordenes_v2), semanaPmsActiva(new Date(AHORA)), { activosCriticos: db.activos_criticos, cicloDiasDefecto: 28 });
  assert.deepEqual(r.conteos, ref.conteos);
  assert.equal(r.semana, ref.semana);
});

test('dynamox, paradas y confiabilidad = funciones de sus módulos', async () => {
  const db = baseDemo();
  const h = crear(db);
  const dy = await h.ejecutar('dynamox', {});
  assert.equal(dy.sensores, calcularDynamox(db.moncon_sensores_dynamox_v1, { ahora: new Date(AHORA) }).sensores);
  const dyMh = await h.ejecutar('dynamox', { mh: 'MH2709' });
  assert.equal(dyMh.lista[0].id, 'S1');
  const pa = await h.ejecutar('paradas', { desde: iso(90) });
  const refPa = resumirDetenciones(db.moncon_paradas_v1.detenciones, { desde: iso(90), hasta: '9999-12-31', hallazgos: Object.values(db.moncon_hallazgos_v4) });
  assert.equal(pa.imprevistas, refPa.imprevistas);
  assert.equal(pa.total, refPa.total);
  const co = await h.ejecutar('confiabilidad', { dias: 365 });
  assert.ok(Array.isArray(co.badActors) && co.badActors.length >= 1);
  const det = listaDetenciones(db.moncon_paradas_v1.detenciones, { desde: co.desde || iso(365), hasta: '9999-12-31' });
  const refBad = calcularBadActors(Object.values(db.moncon_hallazgos_v4), db.activos_criticos, { detenciones: det });
  assert.deepEqual(co.badActors.map((b) => [b.mh, b.total, b.detImprevistas]), refBad.topEquipos.map((b) => [b.mh, b.total, b.detImprevistas]));
});

test('fichaTecnica y frecuenciasRodamiento usan la base NTN de la Biblioteca', async () => {
  const h = crear();
  const f = await h.ejecutar('frecuenciasRodamiento', { codigo: '6316', rpm: 1480 });
  assert.deepEqual(f.hz, frecuenciasRodamiento('6316', 1480, RODAMIENTOS).hz);
  const fi = await h.ejecutar('fichaTecnica', { mh: 'MH2709' });
  assert.equal(fi.encontrada, true);
  assert.deepEqual(fi.rodamientos[0].frecuencias.hz, frecuenciasRodamiento('6316', 1480, RODAMIENTOS).hz);
});

test('pendientesHoy prioriza seguimientos críticos vencidos y RUL corto', async () => {
  const r = await crear().ejecutar('pendientesHoy', {});
  assert.equal(r.seguimientosVencidos.total, 1);
  assert.equal(r.rondaSugerida[0].mh, 'MH2709');
  assert.ok(r.rondaSugerida.some((e) => e.mh === 'MH2710' && e.motivos.some((m) => /RUL 5 d/.test(m))));
  assert.equal(r.rulCorto[0].mh, 'MH2710');
});

test('solo lectura: ninguna herramienta escribe, y los errores no rompen el chat', async () => {
  const registro = [];
  const h = crear(baseDemo(), registro);
  for (const n of h.nombres) await h.ejecutar(n, { mh: 'MH2709', codigo: '6316', rpm: 1480, texto: 'correa' });
  assert.ok(registro.length > 0);
  assert.ok(registro.every(([op]) => ['get', 'queryEq', 'queryRange'].includes(op)));
  const err = await h.ejecutar('noExiste', {});
  assert.match(err.error, /desconocida/);
  const inval = await h.ejecutar('resumenEquipo', { mh: 'xx' });
  assert.match(inval.error, /MH/);
});
