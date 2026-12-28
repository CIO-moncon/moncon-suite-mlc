// ============================================================================
// tests/lote9-hallazgos-paradas-confiabilidad.test.mjs
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
import {
  calcularPrioridadRiesgo,
  construirAlcanceParada,
  resumirEstadoParada
} from '../js/paradas-core.js';
import {
  clasificarFamiliaEquipo,
  inferirModoFallaIso14224,
  calcularBadActors,
  calcularMtbfPorFamilia,
  calcularRoiFallasEvitadas,
  calcularSaludTribologica
} from '../js/confiabilidad-core.js';
import { CONFIG_PLANTA } from '../js/config-planta.js';

test('Paradas core: matriz de riesgo real A/B/C × severidad y consolidación de alcance', () => {
  assert.equal(calcularPrioridadRiesgo('CRITICA', 'A').codigo, 'P1');
  assert.equal(calcularPrioridadRiesgo('ALTA', 'A').codigo, 'P1');
  assert.equal(calcularPrioridadRiesgo('ALTA', 'B').codigo, 'P2');
  assert.equal(calcularPrioridadRiesgo('ALTA', 'C').codigo, 'P3');

  const items = construirAlcanceParada({
    hallazgos: [
      { id: 'H1', equipo: 'MH2709', area: 'AREA 52', severidad: 'CRITICA', criticidadProceso: 'A', modoFalla: 'Rodamiento / Descanso', estado: 'ACTIVO', ventanaParada: 'Parada Enero' },
      { id: 'H2', equipo: 'MH1001', area: 'AREA 51', severidad: 'MEDIA', criticidadProceso: 'C', estado: 'RESUELTO' }
    ],
    predictivos: {
      MH2710: { rulDias: 6, rulUnidad: 'dias', rulTendenciaFirme: true }
    },
    sapOrdenes: [
      { tagEquipo: 'MH2712', area: 'AREA 53', claseOrden: 'A2', estadoSAP: 'ABIE', orden: '9001', descripcion: 'Falla urgente acople' }
    ],
    certificaciones: {
      H1: { estado: 'CONFORME_AB', zonaIso: 'A', asFound: '11.2 mm/s', asLeft: '1.8 mm/s' }
    }
  });

  assert.equal(items.length, 3);
  assert.equal(items[0].mh, 'MH2709');
  assert.equal(items[0].riesgo.codigo, 'P1');
  assert.equal(items[0].certificacionEstado, 'CONFORME_AB');
  assert.ok(items.some((i) => i.mh === 'MH2710' && i.origen === 'RUL'));
  assert.ok(items.some((i) => i.mh === 'MH2712' && i.origen === 'SAP'));

  const resumen = resumirEstadoParada(items);
  assert.equal(resumen.total, 3);
  assert.equal(resumen.certificados, 1);
  assert.equal(resumen.conformes, 1);
  assert.equal(resumen.tasaConformidadPct, 100);
});

test('Confiabilidad core: Bad Actors, ISO 14224, MTBF, ROI y Salud Tribológica', () => {
  assert.equal(clasificarFamiliaEquipo('HPGR Terciario', 'Rodillo', 'AREA 52'), 'Molinos / HPGR');
  assert.equal(clasificarFamiliaEquipo('Correa transportadora P5', '', 'AREA 49'), 'Correas / Alimentadores');
  assert.equal(inferirModoFallaIso14224({ descripcion: 'Pico BPFO en rodamiento lado acople' }), 'Rodamiento / Descanso');
  assert.equal(inferirModoFallaIso14224({ descripcion: 'Punto caliente en empalme de tablero' }), 'Sobrecalentamiento eléctrico');

  const hallazgos = [
    { id: '1', equipo: 'MH2709', area: 'AREA 52', severidad: 'CRITICA', estado: 'RESUELTO', fechaDeteccion: '2026-11-01', fechaResuelto: '2026-11-11', descripcion: 'Rodamiento dañado', fallaEvitada: true, horasEvitadas: 10 },
    { id: '2', equipo: 'MH2709', area: 'AREA 52', severidad: 'ALTA', estado: 'RESUELTO', fechaDeteccion: '2026-10-01', fechaResuelto: '2026-10-06', descripcion: 'Desalineación en acople' },
    { id: '3', equipo: 'MH2709', area: 'AREA 52', severidad: 'ALTA', estado: 'ACTIVO', descripcion: 'Desalineación leve' },
    { id: '4', equipo: 'MH1001', area: 'AREA 51', severidad: 'CRITICA', estado: 'RESUELTO', fechaDeteccion: '2026-09-01', fechaResuelto: '2026-09-05', resultadoIntervencion: 'falsa_alarma' }
  ];
  const activos = {
    MH2709: { area: 'AREA 52', descripcion: 'Correa P5' },
    MH1001: { area: 'AREA 51', descripcion: 'Chancador primario' }
  };

  const ba = calcularBadActors(hallazgos, activos);
  assert.equal(ba.topEquipos[0].mh, 'MH2709');
  assert.equal(ba.topEquipos[0].total, 3);
  assert.equal(ba.paretoModosFalla[0].modo, 'Desalineación');

  const mtbf = calcularMtbfPorFamilia(hallazgos, activos, 365);
  assert.ok(mtbf.length >= 2);
  // Sin fallas confirmadas (MH1001 solo tiene una falsa alarma) no hay MTBF: null, no 365 d.
  assert.ok(mtbf.every((m) => m.mtbfDias === null || m.mtbfDias > 0));
  assert.equal(mtbf.find((m) => m.familia === 'Chancadores').mtbfDias, null);

  const roi = calcularRoiFallasEvitadas(hallazgos);
  assert.equal(roi.totalCasos, 2); // excluye falsa_alarma
  assert.equal(roi.totalHoras, 14); // 10 + 4
  assert.equal(roi.totalUsd, 14 * 8500);
  assert.equal(roi.leadTimePromedioDias, 7.5); // (10 + 5) / 2

  const trib = calcularSaludTribologica({
    // Forma real de Análisis de Aceite: valores en values.vN, nombres en variables[].
    MH2709: { RED: {
      variables: [{ key: 'v0', name: 'Fierro (Fe) ppm', limit: '' }, { key: 'v1', name: 'Silicio (Si) ppm', limit: '' }],
      samples: [{ fecha: '2026-12-01', condicion: '', iso4406: '22/19/16', values: { v0: '120', v1: '35' } }]
    } }
  }, activos);
  assert.equal(trib.length, 1);
  assert.equal(trib[0].area, 'AREA 52');
  assert.equal(trib[0].criticos, 1);
});

test('Integración: Hallazgos mejorado, Paradas y Confiabilidad registrados en config, sw.js y firebase-rules', () => {
  const navIds = CONFIG_PLANTA.navegacion.map((n) => n.id);
  assert.ok(navIds.includes('paradas'));
  assert.ok(navIds.includes('confiabilidad'));
  assert.ok(Array.isArray(CONFIG_PLANTA.modosFallaIso14224) && CONFIG_PLANTA.modosFallaIso14224.length >= 8);

  const hallHtml = marcadoPagina('hallazgos.html');
  for (const id of ['fModoFalla', 'fCriticidadProceso', 'fVentanaParada', 'fCondicionOp', 'fValorAntes', 'rValorAntes', 'rValorDespues', 'rResultadoDiag', 'rFallaEvitada', 'rHorasEvitadas']) {
    assert.ok(hallHtml.includes(`id="${id}"`), `hallazgos.html falta #${id}`);
  }
  const hallJs = fs.readFileSync('js/hallazgos.js', 'utf8');
  assert.match(hallJs, /calcularPrioridadRiesgo/);
  assert.match(hallJs, /copiarResumenMandanteHallazgo/);

  assert.ok(fs.existsSync('paradas.html') && fs.existsSync('js/paradas.js'));
  assert.ok(fs.existsSync('confiabilidad.html') && fs.existsSync('js/confiabilidad.js'));

  const sw = fs.readFileSync('sw.js', 'utf8');
  assert.ok(sw.includes("'./paradas.html'") && sw.includes("'./confiabilidad.html'"));

  const rules = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8')).rules;
  assert.ok(rules.moncon_paradas_v1 && rules.moncon_roi_config_v1);
});
