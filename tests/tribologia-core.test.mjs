// ============================================================================
// tribologia-core.test.mjs — Pruebas exhaustivas del motor tribológico
// determinista (ISO 4406, ASTM D7720, ISO 18436-4, ISO 3448).
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseLectura,
  parsearGradoIsoVg,
  resolverLimiteVariable,
  evaluarVariableTribologia,
  evaluarMuestraTribologia
} from '../js/tribologia-core.js';

function crearCompBase(overrides = {}) {
  return {
    id: 'RE2705',
    meta: { lubricante: 'Mobilgear 600 XP 320', litros: '120' },
    variables: [
      { key: 'fe', group: 'Desgaste PPM', name: 'Fierro (Fe) ppm', limit: '100' },
      { key: 'cr', group: 'Desgaste PPM', name: 'Cromo (Cr) ppm', limit: '15' },
      { key: 'ni', group: 'Desgaste PPM', name: 'Níquel (Ni) ppm', limit: '15' },
      { key: 'cu', group: 'Desgaste PPM', name: 'Cobre (Cu) ppm', limit: '50' },
      { key: 'pb', group: 'Desgaste PPM', name: 'Plomo (Pb) ppm', limit: '20' },
      { key: 'sn', group: 'Desgaste PPM', name: 'Estaño (Sn) ppm', limit: '20' },
      { key: 'al', group: 'Desgaste PPM', name: 'Aluminio (Al) ppm', limit: '25' },
      { key: 'si', group: 'Contaminación PPM', name: 'Silicio (Si) ppm', limit: '35' },
      { key: 'na', group: 'Contaminación PPM', name: 'Sodio (Na) ppm', limit: '30' },
      { key: 'k', group: 'Contaminación PPM', name: 'Potasio (K) ppm', limit: '30' },
      { key: 'agua', group: 'Contaminación PPM', name: 'Libre de agua (ppm)', limit: '500' },
      { key: 'pq', group: 'Ferrocheck', name: 'Ferrocheck ppm', limit: '500' },
      { key: 'v40', group: 'Viscosidad', name: 'Viscosidad 40 °C (cSt)', limit: '' },
      { key: 'v100', group: 'Viscosidad', name: 'Viscosidad 100 °C (cSt)', limit: '' },
      { key: 'i4', group: 'ISO 4406', name: '>4', limit: '24' },
      { key: 'i6', group: 'ISO 4406', name: '>6', limit: '21' },
      { key: 'i14', group: 'ISO 4406', name: '>14', limit: '17' },
      { key: 'zn', group: 'Aditivos PPM', name: 'Zinc (Zn) ppm', limit: '', base: '500' },
      { key: 'ca', group: 'Aditivos PPM', name: 'Calcio (Ca) ppm', limit: '', base: '1000' },
      { key: 'tan', group: 'Propiedades', name: 'TAN (mg KOH/g)', limit: '2.5' }
    ],
    samples: [],
    ...overrides
  };
}

const valoresNormales = () => ({
  fe: '18', cr: '1', ni: '1', cu: '5', pb: '2', sn: '1', al: '3',
  si: '8', na: '3', k: '2', agua: '40', pq: '25',
  v40: '315', v100: '24', i4: '19', i6: '17', i14: '14',
  zn: '490', ca: '980', tan: '0.6'
});

test('1. Muestra 100% normal → normal + SIN AVISO, 0 críticos/alerta', () => {
  const comp = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: valoresNormales() },
      { fecha: '2026-11-01', values: { ...valoresNormales(), fe: '20' } }
    ]
  });
  const rep = evaluarMuestraTribologia(comp, 1);
  assert.equal(rep.autoState, 'normal');
  assert.equal(rep.tipoAvisoSugerido, 'SIN AVISO');
  assert.equal(rep.critCount, 0);
  assert.equal(rep.warnCount, 0);
  assert.match(rep.analysisText, /NORMAL — SIN AVISO/);
});

test('2. Desgaste severo ferroso (Fe + Ferrocheck) → CRITICO + AVISO A2 (>5 µm)', () => {
  const comp = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: valoresNormales() },
      { fecha: '2026-11-01', values: { ...valoresNormales(), fe: '145', pq: '620' } }
    ]
  });
  const rep = evaluarMuestraTribologia(comp, 1);
  assert.equal(rep.autoState, 'critico');
  assert.equal(rep.tipoAvisoSugerido, 'AVISO A2');
  assert.match(rep.analysisText, />5 µm/);
  assert.match(rep.recommendationText, /tapón magnético|filtros/i);
});

test('3. Desgaste fino/corrosivo (Fe crítico en tendencia + PQ normal) → distingue <5 µm', () => {
  const comp = crearCompBase({
    samples: [
      { fecha: '2026-08-01', values: { ...valoresNormales(), fe: '70', pq: '30' } },
      { fecha: '2026-09-01', values: { ...valoresNormales(), fe: '95', pq: '35' } },
      { fecha: '2026-10-01', values: { ...valoresNormales(), fe: '120', pq: '40' } }
    ]
  });
  const rep = evaluarMuestraTribologia(comp, 2);
  assert.equal(rep.autoState, 'critico');
  assert.equal(rep.tipoAvisoSugerido, 'AVISO A2');
  assert.match(rep.analysisText, /fino \(<5 µm\)/i);
});

test('4. Aceros duros (Fe+Cr+Ni) y aleaciones de bronce/bimetales (Cu+Pb+Sn)', () => {
  const comp = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: valoresNormales() },
      { fecha: '2026-11-01', values: { ...valoresNormales(), fe: '115', cr: '18', ni: '16', cu: '60', pb: '25', sn: '22' } }
    ]
  });
  const rep = evaluarMuestraTribologia(comp, 1);
  assert.equal(rep.autoState, 'critico');
  assert.match(rep.analysisText, /aceros endurecidos/i);
  assert.match(rep.analysisText, /bronce\/bimetales/i);
});

test('5. Polvo abrasivo (Si+Al+Fe) → CRITICO vs Silicona aislada (Si solo) → NO polvo abrasivo', () => {
  const compPolvo = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: valoresNormales() },
      { fecha: '2026-11-01', values: { ...valoresNormales(), si: '55', al: '22', fe: '95' } }
    ]
  });
  const repPolvo = evaluarMuestraTribologia(compPolvo, 1);
  assert.equal(repPolvo.autoState, 'critico');
  assert.match(repPolvo.analysisText, /polvo mineral abrasivo confirmado/i);

  const compSil = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: { ...valoresNormales(), si: '32' } },
      { fecha: '2026-11-01', values: { ...valoresNormales(), si: '45' } }
    ]
  });
  const repSil = evaluarMuestraTribologia(compSil, 1);
  assert.equal(repSil.autoState, 'alerta');
  assert.match(repSil.analysisText, /Silicio aislado/i);
  assert.match(repSil.analysisText, /NO corresponde a polvo abrasivo/i);
});

test('6. Agua en ppm y agua en % → ambas CRITICO + CAMBIO DE ACEITE con equivalencia', () => {
  const compPpm = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: valoresNormales() },
      { fecha: '2026-11-01', values: { ...valoresNormales(), agua: '650' } }
    ]
  });
  const repPpm = evaluarMuestraTribologia(compPpm, 1);
  assert.equal(repPpm.autoState, 'critico');
  assert.equal(repPpm.tipoAvisoSugerido, 'CAMBIO DE ACEITE');
  assert.match(repPpm.analysisText, /650 ppm \(0,065%\)/);

  const compPct = crearCompBase({
    variables: crearCompBase().variables.map((v) => v.key === 'agua'
      ? { key: 'agua', group: 'Contaminación PPM', name: 'Agua (%)', limit: '0.05' }
      : v),
    samples: [
      { fecha: '2026-10-01', values: { ...valoresNormales(), agua: '0.005' } },
      { fecha: '2026-11-01', values: { ...valoresNormales(), agua: '0.12' } }
    ]
  });
  const repPct = evaluarMuestraTribologia(compPct, 1);
  assert.equal(repPct.autoState, 'critico');
  assert.equal(repPct.tipoAvisoSugerido, 'CAMBIO DE ACEITE');
  assert.match(repPct.analysisText, /1200 ppm \(0,12%\)/);
  assert.equal(repPct.hechosNormativos.agua_ppm, 1200);
});

test('7. Refrigerante (Na + K críticos) → CRITICO + CAMBIO DE ACEITE', () => {
  const comp = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: valoresNormales() },
      { fecha: '2026-11-01', values: { ...valoresNormales(), na: '45', k: '38' } }
    ]
  });
  const rep = evaluarMuestraTribologia(comp, 1);
  assert.equal(rep.autoState, 'critico');
  assert.equal(rep.tipoAvisoSugerido, 'CAMBIO DE ACEITE');
  assert.match(rep.analysisText, /refrigerante/i);
});

test('8. Viscosidad bidireccional con grado ISO VG 320 (40 °C) sin confundir 100 °C', () => {
  assert.equal(parsearGradoIsoVg('Mobilgear 600 XP 320'), 320);
  assert.equal(parsearGradoIsoVg('Omala S4 GX 220'), 220);
  assert.equal(parsearGradoIsoVg('Mobil SHC 634'), 460);

  const meta = { lubricante: 'Mobilgear 600 XP 320' };
  const v40 = { key: 'v40', group: 'Viscosidad', name: 'Viscosidad 40 °C (cSt)', limit: '' };
  const v100 = { key: 'v100', group: 'Viscosidad', name: 'Viscosidad 100 °C (cSt)', limit: '' };

  assert.equal(resolverLimiteVariable(v100, { meta }), null); // No usa 320 cSt para 100 °C
  assert.equal(evaluarVariableTribologia(v40, '315', { meta }).level, 1);
  assert.equal(evaluarVariableTribologia(v40, '280', { meta }).level, 2);
  assert.equal(evaluarVariableTribologia(v40, '280', { meta }).direction, 'bajo');
  assert.equal(evaluarVariableTribologia(v40, '255', { meta }).level, 3);
  assert.equal(evaluarVariableTribologia(v40, '255', { meta }).direction, 'bajo');
  assert.equal(evaluarVariableTribologia(v40, '380', { meta }).level, 3);
  assert.equal(evaluarVariableTribologia(v40, '380', { meta }).direction, 'alto');

  const compBaja = crearCompBase({
    samples: [{ fecha: '2026-11-01', values: { ...valoresNormales(), v40: '255' } }]
  });
  const repBaja = evaluarMuestraTribologia(compBaja, 0);
  assert.equal(repBaja.autoState, 'critico');
  assert.equal(repBaja.tipoAvisoSugerido, 'CAMBIO DE ACEITE');
  assert.match(repBaja.analysisText, /Baja viscosidad/);

  const compAlta = crearCompBase({
    samples: [{ fecha: '2026-11-01', values: { ...valoresNormales(), v40: '380' } }]
  });
  const repAlta = evaluarMuestraTribologia(compAlta, 0);
  assert.equal(repAlta.autoState, 'critico');
  assert.equal(repAlta.tipoAvisoSugerido, 'CAMBIO DE ACEITE');
  assert.match(repAlta.analysisText, /Alta viscosidad/);
});

test('9. ISO 4406 escala logarítmica base 2 sobre objetivo permisible; limpieza sola → FILTRACIÓN', () => {
  const iso14 = { key: 'i14', group: 'ISO 4406', name: '>14', limit: '17' };
  assert.equal(resolverLimiteVariable(iso14).nominal, 17);
  assert.equal(resolverLimiteVariable(iso14).warn, 18);
  assert.equal(resolverLimiteVariable(iso14).crit, 19);
  assert.equal(resolverLimiteVariable(iso14).texto, '18 / 19 (obj. 17)');
  assert.equal(evaluarVariableTribologia(iso14, '17').level, 1);
  assert.equal(evaluarVariableTribologia(iso14, '18').level, 2);
  assert.equal(evaluarVariableTribologia(iso14, '19').level, 3);

  const triple = { key: 'iso', group: 'ISO 4406', name: 'ISO 4406', limit: '22/20/17' };
  assert.equal(evaluarVariableTribologia(triple, '22/20/17').level, 1);
  assert.equal(evaluarVariableTribologia(triple, '23/21/18').level, 2);
  assert.equal(evaluarVariableTribologia(triple, '24/22/19').level, 3);

  const compSoloIso = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: { ...valoresNormales(), i14: '18' } },
      { fecha: '2026-11-01', values: { ...valoresNormales(), i14: '19' } }
    ]
  });
  const rep = evaluarMuestraTribologia(compSoloIso, 1);
  assert.equal(rep.autoState, 'alerta');
  assert.equal(rep.tipoAvisoSugerido, 'FILTRACIÓN');
});

test('10. Aditivos bidireccionales vs L.Base; sin base no genera falsas alarmas', () => {
  const comp = crearCompBase({
    samples: [
      { fecha: '2026-11-01', values: { ...valoresNormales(), zn: '300', ca: '1600' } }
    ]
  });
  const rep = evaluarMuestraTribologia(comp, 0);
  assert.equal(rep.autoState, 'critico');
  assert.equal(rep.tipoAvisoSugerido, 'CAMBIO DE ACEITE');
  assert.match(rep.analysisText, /Agotamiento de paquete de aditivos/);
  assert.match(rep.analysisText, /Exceso de aditivos/);

  const sinBase = { key: 'zn', group: 'Aditivos PPM', name: 'Zinc (Zn) ppm', limit: '' };
  assert.equal(resolverLimiteVariable(sinBase, {}), null);
});

test('11. Salto aislado ≥3× → ALERTA · CONTRAMUESTRA; seguridad inmediata NO se degrada', () => {
  const compSalto = crearCompBase({
    samples: [
      { fecha: '2026-09-01', values: { ...valoresNormales(), cu: '5' } },
      { fecha: '2026-10-01', values: { ...valoresNormales(), cu: '5' } },
      { fecha: '2026-11-01', values: { ...valoresNormales(), cu: '60' } }
    ]
  });
  const repSalto = evaluarMuestraTribologia(compSalto, 2);
  assert.equal(repSalto.autoState, 'alerta');
  assert.equal(repSalto.tipoAvisoSugerido, 'CONTRAMUESTRA');
  assert.equal(repSalto.hechosNormativos.salto_aislado_contramuestra, true);

  const compAguaAlta = crearCompBase({
    samples: [
      { fecha: '2026-10-01', values: { ...valoresNormales(), agua: '50' } },
      { fecha: '2026-11-01', values: { ...valoresNormales(), agua: '1500' } }
    ]
  });
  const repAgua = evaluarMuestraTribologia(compAguaAlta, 1);
  assert.equal(repAgua.autoState, 'critico');
  assert.equal(repAgua.tipoAvisoSugerido, 'CAMBIO DE ACEITE');
  assert.equal(repAgua.hechosNormativos.salto_aislado_contramuestra, false);
});

test('12. <LD no genera falsas alzas porcentuales y esLineaBase corta historial', () => {
  const l = parseLectura('<1');
  assert.equal(l.value, 1);
  assert.equal(l.belowDetection, true);

  const comp = crearCompBase({
    samples: [
      { fecha: '2026-09-01', values: { ...valoresNormales(), pb: '<1', fe: '80' } },
      { fecha: '2026-10-01', values: { ...valoresNormales(), pb: '<1', fe: '18' }, esLineaBase: true },
      { fecha: '2026-11-01', values: { ...valoresNormales(), pb: '1', fe: '19' } }
    ]
  });
  const repBase = evaluarMuestraTribologia(comp, 1);
  assert.match(repBase.analysisText, /LÍNEA BASE/);
  assert.equal(repBase.autoState, 'normal');

  const repPost = evaluarMuestraTribologia(comp, 2);
  assert.equal(repPost.autoState, 'normal');
  assert.doesNotMatch(repPost.findingsPlain.join(' '), /\+100%/);
});

test('13. Consistencia en analisis-aceite.js: sin auto-sobreescritura PanchItA y PDF alineado', () => {
  const src = fs.readFileSync('js/analisis-aceite.js', 'utf8');
  assert.match(src, /evaluarMuestraTribologia/);
  assert.doesNotMatch(src, /autoRunPanchaAceite\(/);
  assert.match(src, /const evAnt = evalVariable\(v, val\)/);
  assert.match(src, /const repPdf = buildTribologyReport\(comp, activeSampleIdx\)/);
  assert.match(src, /hechosNormativos:\s*rep\.hechosNormativos/);
});

test('14. Libre de Agua (ppm) y lecturas en 0 nunca se marcan como Crítico ni 0 / 0 ppm', () => {
  const vCero = { name: 'Libre de Agua (ppm)', group: 'Contaminación PPM', limit: '0' };
  const limCero = resolverLimiteVariable(vCero);
  assert.equal(limCero.warn, 200);
  assert.equal(limCero.crit, 500);
  assert.equal(limCero.texto, '200 / 500 ppm');
  assert.equal(evaluarVariableTribologia(vCero, '0').state, 'Normal');
  assert.equal(evaluarVariableTribologia(vCero, '0').level, 1);

  const vPctSinSimbolo = { name: 'Libre de Agua (ppm)', group: 'Contaminación PPM', limit: '0.05' };
  const limPctSinSimbolo = resolverLimiteVariable(vPctSinSimbolo);
  assert.equal(limPctSinSimbolo.warn, 200);
  assert.equal(limPctSinSimbolo.crit, 500);
  assert.equal(evaluarVariableTribologia(vPctSinSimbolo, '0').state, 'Normal');

  const vFraccionCruda = { name: 'Libre de Agua (ppm)', group: 'Contaminación PPM', limit: '0.0005' };
  const limFraccionCruda = resolverLimiteVariable(vFraccionCruda);
  assert.equal(limFraccionCruda.warn, 200);
  assert.equal(limFraccionCruda.crit, 500);
  assert.equal(evaluarVariableTribologia(vFraccionCruda, '0').state, 'Normal');

  const vCienPorMil = { name: 'Libre de Agua (ppm)', group: 'Contaminación PPM', limit: '0.1' };
  const limCienPorMil = resolverLimiteVariable(vCienPorMil);
  assert.equal(limCienPorMil.warn, 750);
  assert.equal(limCienPorMil.crit, 1000);
  assert.equal(evaluarVariableTribologia(vCienPorMil, '0').state, 'Normal');

  const vSiCero = { name: 'Silicio (Si) ppm', group: 'Contaminación PPM', limit: '0' };
  assert.equal(evaluarVariableTribologia(vSiCero, '0').state, 'Normal');

  const vFeCero = { name: 'Fierro (Fe) ppm', group: 'Desgaste PPM', limit: '0' };
  assert.equal(evaluarVariableTribologia(vFeCero, '0').state, 'Normal');

  const compSiBajo = crearCompBase({
    variables: [
      { key: 'si', name: 'Silicio (Si) ppm', group: 'Contaminación PPM', limit: '35' },
      { key: 'agua', name: 'Libre de Agua (ppm)', group: 'Contaminación PPM', limit: '0.05' }
    ],
    samples: [
      { fecha: '2026-10-01', values: { si: '2', agua: '0' } },
      { fecha: '2026-11-01', values: { si: '4', agua: '0' } }
    ]
  });
  const repSiBajo = evaluarMuestraTribologia(compSiBajo, 1);
  assert.equal(repSiBajo.autoState, 'normal');
  assert.equal(repSiBajo.critCount, 0);
  assert.equal(repSiBajo.warnCount, 0);
  assert.doesNotMatch(repSiBajo.analysisText, /Silicio aislado|polvo mineral/i);
});

test('15. Aditivos traza (< 20 ppm en línea base) no generan banda degenerada ni falso Crítico', () => {
  const vMo = { name: 'Molibdeno (Mo) ppm', group: 'Aditivos PPM', base: '1' };
  assert.equal(resolverLimiteVariable(vMo), null);
  assert.equal(evaluarVariableTribologia(vMo, '0').state, 'Normal');
  assert.equal(evaluarVariableTribologia(vMo, '1').state, 'Normal');

  const vMoBajo = { name: 'Molibdeno (Mo) ppm', group: 'Aditivos PPM', base: '10' };
  assert.equal(resolverLimiteVariable(vMoBajo), null);
  assert.equal(evaluarVariableTribologia(vMoBajo, '2').state, 'Normal');

  const vP = { name: 'Fosforo (P)', group: 'Aditivos PPM', base: '287' };
  const limP = resolverLimiteVariable(vP);
  assert.ok(limP);
  assert.equal(limP.warnLow, 230);
  assert.equal(limP.warnHigh, 387);
  assert.equal(limP.texto, '230–387 ppm (base 287)');
  assert.equal(evaluarVariableTribologia(vP, '233').state, 'Normal');
});

test('16. ISO 4406 afinado: objetivo permisible es Normal y solo limpieza sin p/ml ni desgaste no escala a Crítico', () => {
  const compCaptura = crearCompBase({
    variables: [
      { key: 'i4', name: '>4', group: 'ISO 4406', limit: '' },
      { key: 'i6', name: '>6', group: 'ISO 4406', limit: '18' },
      { key: 'i14', name: '>14', group: 'ISO 4406', limit: '15' },
      { key: 'pw', name: 'Desgaste severo', group: 'Partículas (p/ml)', limit: '' },
      { key: 'fe', name: 'Fierro (Fe) ppm', group: 'Desgaste PPM', limit: '100' }
    ],
    samples: [
      { fecha: '2026-10-24', values: { i4: '20', i6: '18', i14: '15', pw: '40', fe: '10' } },
      { fecha: '2026-12-26', values: { i4: '23', i6: '21', i14: '15', pw: '50', fe: '12' } }
    ]
  });

  // Límite Excel 18 y 15 son objetivos permisibles: <= obj es Normal
  assert.equal(evaluarVariableTribologia(compCaptura.variables[1], '18').state, 'Normal');
  assert.equal(evaluarVariableTribologia(compCaptura.variables[2], '15').state, 'Normal');
  assert.equal(evaluarVariableTribologia(compCaptura.variables[2], '16').state, 'Alerta');
  assert.equal(evaluarVariableTribologia(compCaptura.variables[0], '23').state, 'Alerta');
  assert.equal(evaluarVariableTribologia(compCaptura.variables[1], '21').state, 'Crítico');

  const rep = evaluarMuestraTribologia(compCaptura, 1);
  assert.equal(rep.autoState, 'alerta');
  assert.equal(rep.tipoAvisoSugerido, 'FILTRACIÓN');
  assert.match(rep.analysisText, /particulado fino en suspensión/i);

  // Con >14 a +3 sobre objetivo (18 vs 15) o con desgaste real / partículas altas, sí escala a Crítico
  const compIsoGrueso = crearCompBase({
    variables: compCaptura.variables,
    samples: [
      { fecha: '2026-12-26', values: { i4: '23', i6: '21', i14: '18', pw: '50', fe: '12' } }
    ]
  });
  assert.equal(evaluarMuestraTribologia(compIsoGrueso, 0).autoState, 'critico');

  const compConPart = crearCompBase({
    variables: compCaptura.variables,
    samples: [
      { fecha: '2026-12-26', values: { i4: '23', i6: '21', i14: '15', pw: '180', fe: '12' } }
    ]
  });
  assert.equal(evaluarMuestraTribologia(compConPart, 0).autoState, 'critico');
});
