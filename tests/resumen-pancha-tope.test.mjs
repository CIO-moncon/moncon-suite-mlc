// PanchItA: resumenEquipo no se corta a ciegas en el tope de 2.400 caracteres
// (roadmap fase 4). Con muchas razones y hallazgos se recorta lo menos
// importante y se conservan RUL, ISO, dictamen, anomalía y el «por qué».
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearHerramientasLectura, compactarResumenEquipo, TOPE_RESUMEN_EQUIPO } from '../js/pancha-herramientas-chat.js';
import { MAX_CARACTERES_RESULTADO } from '../js/pancha-agente-chat.js';
import { baseDemo, lectorMemoria } from './pancha-herramientas-chat.test.mjs';

const DIA = 864e5;
const AHORA = Date.UTC(2026, 11, 26, 15);
const iso = (d) => new Date(AHORA - d * DIA).toISOString().slice(0, 10);

function equipoPesado() {
  const db = baseDemo();
  for (let i = 0; i < 14; i++) {
    db.moncon_hallazgos_v4[`hx${i}`] = {
      id: `hx${i}`, equipo: 'MH2709', area: 'CHANCADO', estado: 'ACTIVO', severidad: i % 3 ? 'ALTA' : 'CRITICA', fechaDeteccion: iso(30 - i), proximoSeg: iso(2),
      componente: `Reductor eje ${i}`, tecnica: 'VIBRACION',
      descripcion: `Hallazgo ${i}: espectro con BPFO y bandas laterales alrededor de la GMF, holgura, recomendación de cambio de rodamiento y alineamiento láser. `.repeat(3)
    };
  }
  db.moncon_analisis_aceite_v1.MH2709.RED.samples.push({ fecha: iso(1), values: { fe: 160, si: 60 } });
  db.activos_criticos.MH2709.ultimoDiagnosticoIa = { fecha: iso(3), fallaDetectada: 'Desalineamiento angular severo con soltura estructural', recomendacion: 'Revisar '.repeat(80), severidad: 'CRITICO' };
  db.activos_criticos.MH2709.bitacora = Array.from({ length: 8 }, (_, i) => ({ fecha: iso(i), texto: 'Nota de bitácora espectral '.repeat(8) }));
  db.moncon_paradas_v1.detenciones = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`dz${i}`, { mh: 'MH2709', fecha: iso(10 + i * 5), tipo: 'IMPREVISTA', horas: 4, causa: 'Rodamiento' }]));
  db.resultados_predictivos_v1.MH2709 = {
    mh: 'MH2709', actualizadoEn: new Date(AHORA - 3 * 3600000).toISOString().replace(/\.\d+Z$/, 'Z'), rulUnidad: 'dias', rulDias: 20, rulTendenciaFirme: true,
    rulP10: 18, rulP50: 26, rulP90: 40, rulModelo: 'exponencial', rulConfianza: 'media', probZonaD30d: 0.8,
    anomaliaScore: 16.46, anomaliaDesde: '2026-12-24', anomaliaVariables: ['rms', 'temperatura'], anomaliaDetalle: { cruzaIsoBC: false, limiteBC: 4.5 }
  };
  return db;
}

const resumen = (db) => crearHerramientasLectura(lectorMemoria(db), { ahora: () => AHORA }).ejecutar('resumenEquipo', { mh: 'MH2709' });

test('el tope del resumen es el mismo del agente', () => {
  assert.equal(TOPE_RESUMEN_EQUIPO, MAX_CARACTERES_RESULTADO);
});

test('equipo con muchas razones y hallazgos: cabe en 2.400 y conserva lo que manda', async () => {
  const r = await resumen(equipoPesado());
  const txt = JSON.stringify(r);
  assert.ok(txt.length <= MAX_CARACTERES_RESULTADO, `resumen de ${txt.length} caracteres`);
  // RUL (con rango nocturno), ISO, dictamen, anomalía y «por qué» intactos
  assert.equal(r.rul.diasMinimo, 0);
  assert.equal(r.rul.rangoZonaD.texto, 'P50 26 días, entre 18 y 40; 80% de llegar a zona D antes de 30 días');
  assert.equal(r.rul.vibracion.umbral, 4.5);
  assert.equal(r.vibracion.zonaIso, 'Zona D');
  assert.deepEqual([r.vibracion.limites.bc, r.vibracion.limites.cd], [2.8, 4.5]);
  assert.equal(r.dictamen.codigo, 'INTERVENIR');
  assert.ok(r.dictamen.frase.length > 10);
  assert.ok(r.dictamen.factoresRiesgo.length >= 3);
  assert.match(r.comportamientoAnomalo.texto, /^Comportamiento anómalo desde 24-12-2026/);
  assert.ok(r.indiceSalud.factores.length >= 3);
  assert.ok(r.indiceSalud.factores.some((t) => t.startsWith('Hallazgos abiertos -25')));
  // Lo menos importante se fue primero y queda anotado
  assert.equal(r.bitacoraEspectral, undefined);
  assert.ok(!r.hallazgosActivos.lista || r.hallazgosActivos.lista.length <= 3);
  assert.equal(r.hallazgosActivos.total, 15);
  assert.match(r.recortado, /bitácora/);
  // El agente no tiene que cortarlo (no aparece «…(recortado)» al final)
  assert.ok(!txt.endsWith('…(recortado)'));
});

test('equipo liviano: sin recortes', async () => {
  const r = await resumen(baseDemo());
  assert.equal(r.recortado, undefined);
  assert.ok(Array.isArray(r.bitacoraEspectral));
  assert.ok(Array.isArray(r.hallazgosActivos.lista));
  assert.ok(Array.isArray(r.dictamen.razones));
});

test('textos patológicos: el último recurso deja solo lo que manda, bajo el tope', () => {
  const enorme = 'x'.repeat(3000);
  const r = compactarResumenEquipo({
    mh: 'MH2709', encontrado: true, descripcion: enorme,
    rul: { diasMinimo: 12, rangoZonaD: { texto: 'P50 12 días' } },
    vibracion: { zonaIso: 'Zona C', nivel: 'ALERTA', limites: { ab: 1.4, bc: 2.8, cd: 4.5, norma: 'ISO' } },
    dictamen: { codigo: 'SEGUIMIENTO', frase: enorme, factoresRiesgo: [enorme, enorme] },
    comportamientoAnomalo: { texto: enorme },
    indiceSalud: { valor: 60, banda: 'ALERTA', factores: [enorme] },
    enlace: 'centro-operaciones.html?mh=MH2709'
  });
  assert.ok(JSON.stringify(r).length <= TOPE_RESUMEN_EQUIPO);
  assert.equal(r.rul.diasMinimo, 12);
  assert.equal(r.vibracion.limites.cd, 4.5);
  assert.equal(r.dictamen.codigo, 'SEGUIMIENTO');
  assert.ok(r.indiceSalud.factores.length === 1);
});
