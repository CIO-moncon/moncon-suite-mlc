// El mismo índice de salud v2 por los tres caminos: la página Centro 360°
// (saludActivoDe360 sobre los datos recortados por intervención), evaluarEquipo360
// (lo que usa PanchItA) y el resumen mensual del portal (nodos completos).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ensamblarDatosEquipo360, aplicarCortesIntervencionDatos360, evaluarEquipo360, saludActivoDe360 } from '../js/centro-360-core.js';
import { construirResumenMensual } from '../js/informe-mensual.js';

const DIA = 86400000;
const AHORA = Date.parse('2027-01-01T12:00:00-03:00');
const iso = (d) => new Date(AHORA - d * DIA).toISOString().slice(0, 10);
const MH = 'MH2704';

function nodosPlanta() {
  const vib = {};
  [70, 50, 35, 20, 6].forEach((d, i) => {
    vib[`r${i}`] = { fecha: iso(d), points: [{ componente: 'Motor', punto: 'LA', vib: 2.2 + i * 0.9, temp: 41 + i }, { componente: 'Motor', punto: 'LOA', vib: 1.8 + i * 0.3 }] };
  });
  return {
    activos: {
      [MH]: { area: 'CHANCADO', descripcion: 'Chancador secundario' },
      MH2705: { area: 'CHANCADO', descripcion: 'Correa CV-02' }
    },
    hallazgos: {
      h1: { id: 'h1', equipo: 'MH-2704', estado: 'ACTIVO', severidad: 'ALTA', componente: 'Rodamiento LA', fechaDeteccion: iso(12) },
      h2: { id: 'h2', equipo: MH, estado: 'ATENDIDO', severidad: 'CRITICA', fechaDeteccion: iso(40) },
      h3: { id: 'h3', equipo: 'MH2705', estado: 'ACTIVO', severidad: 'MEDIA', fechaDeteccion: iso(3) }
    },
    nodos: {
      ciclosConfig: { [MH]: { cycleDays: 28, ultimoCiclo: { fecha: iso(40) } }, MH2705: { ultimoCiclo: { fecha: iso(5) } } },
      medicionesTag: { [MH]: vib },
      aceite: { [MH]: { REDUCTOR: { id: 'RED', variables: [{ key: 'fe', name: 'Fierro (Fe)', limit: 100 }], samples: [{ fecha: iso(60), values: { fe: 30 } }, { fecha: iso(15), values: { fe: 45 } }] } } },
      sapOrdenes: {
        o1: { numeroOrden: '400111', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS50-2026', tipoOrden: 'PMS' },
        o2: { numeroOrden: '400112', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS52-2026', tipoOrden: 'PMS' },
        o3: { numeroOrden: '400200', tagEquipo: 'MH2705', estadoSAP: 'CTEC', semanaPlanificada: 'PMS51-2026', tipoOrden: 'PMS', fechaNotificacion: iso(10) }
      },
      detenciones: { d1: { mh: MH, fecha: iso(9), tipo: 'IMPREVISTA', duracionHoras: 3 } },
      predictivos: { [MH]: { rulUnidad: 'dias', actualizadoEn: new Date(AHORA - 6 * 3600000).toISOString(), rulP10: 30, rulP50: 55, rulP90: 80, probZonaD30d: 0.2, rulModelo: 'lineal', anomaliaDesde: iso(4), anomaliaScore: 4.1, anomaliaVariables: ['rms'], anomaliaDetalle: { cruzaIsoBC: false } } },
      intervenciones: {},
      seguimientos: { [MH]: { S1: { estado: 'ACTIVO', titulo: 'Vibración LA', plan: { frecuenciaDias: 14 }, proximoControl: iso(5) } } },
      informes: { i1: { mh: MH, om: '400050', fechaInspeccion: iso(50), criticidadGlobal: 'ALERTA' } },
      sensoresDynamox: {},
      dynamoxLecturas: {}
    }
  };
}

/** Datos del equipo como los arma la página (consultas por MH) y PanchItA. */
function datosPorMh(p) {
  const n = p.nodos;
  const sapMh = Object.fromEntries(Object.entries(n.sapOrdenes).filter(([, o]) => o.tagEquipo === MH));
  const infMh = Object.fromEntries(Object.entries(n.informes).filter(([, r]) => r.mh === MH));
  return ensamblarDatosEquipo360(MH, {
    activos: p.activos, cicloCfg: n.ciclosConfig[MH], vibRaw: n.medicionesTag[MH], dynRaw: {}, oilRaw: n.aceite[MH],
    sapV2Raw: sapMh, sensoresRaw: {}, hallazgosTodos: Object.values(p.hallazgos), detencionesRaw: n.detenciones,
    predRaw: n.predictivos[MH], intervRaw: n.intervenciones[MH] || null, seguimientosRaw: n.seguimientos[MH], informesRaw: infMh
  }, { ahora: AHORA });
}

test('página, evaluarEquipo360 (PanchItA) y resumen mensual dan el mismo índice y los mismos factores', () => {
  const p = nodosPlanta();
  const d = datosPorMh(p);
  const pagina = saludActivoDe360(aplicarCortesIntervencionDatos360({ ...d }), { ahora: AHORA });
  const pancha = evaluarEquipo360(d, { ahora: AHORA }).salud;
  const mensual = construirResumenMensual({ activos: p.activos, hallazgos: p.hallazgos, nodos: p.nodos, ahora: AHORA });
  const filaMensual = mensual.top10Riesgo.find((x) => x.mh === MH);
  assert.equal(pancha.score, pagina.score);
  assert.deepEqual(pancha.factores, pagina.factores);
  assert.equal(filaMensual.indiceSalud, pagina.score);
  assert.equal(filaMensual.banda, pagina.banda);
  // Varias fuentes a la vez: vibración, hallazgo, detención, ciclo, seguimiento, OM, RUL y anomalía.
  const claves = pagina.factores.map((f) => f.clave);
  for (const c of ['vibracion', 'hallazgos', 'detenciones', 'ciclo', 'seguimientos', 'omVencidas', 'rul', 'anomalia']) assert.ok(claves.includes(c), `${c} en ${claves}`);
  assert.equal(mensual.top10Riesgo[0].mh, MH, 'el equipo con más señales encabeza el Top 10');
  assert.match(filaMensual.factorPrincipal, /−/);
});

test('con una intervención que reinicia la vibración, los tres caminos recortan igual', () => {
  const p = nodosPlanta();
  p.nodos.intervenciones = { [MH]: { i1: { fecha: iso(10), tipo: 'cambio_rodamiento', componente: 'Motor' } } };
  const d = datosPorMh(p);
  const cortado = aplicarCortesIntervencionDatos360({ ...d });
  assert.ok(cortado.cortesReinicio.vibraciones, 'la intervención corta la vibración');
  const pagina = saludActivoDe360(cortado, { ahora: AHORA });
  assert.equal(evaluarEquipo360(d, { ahora: AHORA }).salud.score, pagina.score);
  assert.equal(construirResumenMensual({ activos: p.activos, hallazgos: p.hallazgos, nodos: p.nodos, ahora: AHORA }).top10Riesgo.find((x) => x.mh === MH).indiceSalud, pagina.score);
});

test('la página y el portal llaman al mismo cálculo (sin índices propios)', () => {
  const centro = fs.readFileSync(new URL('../js/centro-operaciones.js', import.meta.url), 'utf8');
  assert.match(centro, /saludActivoDe360\(/);
  assert.doesNotMatch(centro, /calcularIndiceSaludEquipo\(/);
  const mensual = fs.readFileSync(new URL('../js/informe-mensual.js', import.meta.url), 'utf8');
  assert.match(mensual, /saludActivoDe360\(/);
  assert.doesNotMatch(mensual, /criticidad \|\| 'NORMAL'/);
  const portal = fs.readFileSync(new URL('../js/portal-controlador.js', import.meta.url), 'utf8');
  assert.match(portal, /top10Riesgo/);
  assert.doesNotMatch(portal, /resumen\.topRiesgo|resumen\.totalEquipos/);
});
