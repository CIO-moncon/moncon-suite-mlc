// ============================================================================
// tests/mediciones-tag-graficos.test.mjs
// Pruebas exhaustivas del motor puro de gráficos de Mediciones por TAG
// (js/mediciones-tag-graficos-core.js) cubriendo todos los casos reales donde
// equipos con datos (ej. MH2714) no graficaban o perdían puntos.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aListaSeguro,
  parseNumTag,
  clasificarTipoColumnaTag,
  inferirTipoColumnaEfectivo,
  normalizarSeccionesRegistro,
  claveTituloSeccion,
  identidadFilaTagVisible,
  contarValoresNumericosRegistro,
  elegirMetricaConDatos,
  listarOpcionesPuntoGrafico,
  construirDatosGraficoTag
} from '../js/mediciones-tag-graficos-core.js';

test('1. Cabecera 3 filas de pulleys: separa L/D y L/I y filtra solo la métrica activa', () => {
  const rec = (id, fecha, vibLD, vibLI, cfLD, tempLD) => ({
    id,
    fecha,
    sections: [{
      id: 'sec-0',
      title: 'Registro vibraciones y temperaturas — pulleys',
      columns: [
        { key: 'c0', group: '', label: 'N°', type: 'text' },
        { key: 'c1', group: '', label: 'Elemento', type: 'text' },
        { key: 'c2', group: 'VIBRACIONES (mm/s)', label: 'L/D', type: 'vib' },
        { key: 'c3', group: 'VIBRACIONES (mm/s)', label: 'L/I', type: 'vib' },
        { key: 'c4', group: 'CF+', label: 'L/D', type: 'cf' },
        { key: 'c5', group: 'TEMPERATURA (°C)', label: 'L/D', type: 'temp' }
      ],
      rows: [
        { c0: '1', c1: 'Motriz', c2: vibLD, c3: vibLI, c4: cfLD, c5: tempLD }
      ]
    }]
  });

  const h = [
    rec('r1', '2026-10-01', '2.1', '1.8', '4', '42'),
    rec('r2', '2026-11-01', '3.4', '2.9', '7', '48')
  ];

  const opsVib = listarOpcionesPuntoGrafico({ historyList: h, activeRecord: h[1], metric: 'vib' });
  assert.equal(opsVib.length, 2);
  assert.match(opsVib[0].label, /L\/D/);
  assert.match(opsVib[1].label, /L\/I/);

  const gVib = construirDatosGraficoTag({ historyList: h, activeRecord: h[1], selectedKey: '__changed__', metric: 'vib' });
  assert.equal(gVib.tieneDatos, true);
  assert.equal(gVib.series.length, 2);
  assert.deepEqual(gVib.series.find((s) => s.label.includes('L/D')).data, [2.1, 3.4]);
  assert.deepEqual(gVib.series.find((s) => s.label.includes('L/I')).data, [1.8, 2.9]);

  // Graficar solo L/I
  const opLI = opsVib.find((o) => o.label.includes('L/I'));
  const gLI = construirDatosGraficoTag({ historyList: h, activeRecord: h[1], selectedKey: opLI.key, metric: 'vib' });
  assert.equal(gLI.tieneDatos, true);
  assert.deepEqual(gLI.series[0].data, [1.8, 2.9]);

  // No deben aparecer columnas de CF+ o Temperatura al listar 'vib'
  assert.ok(opsVib.every((o) => o.metric === 'vib' && !/CF\+|TEMPERATURA/i.test(o.label)));
});

test('2. Clasificación y corrección de tipos guardados erróneamente en RTDB', () => {
  // Unidad explícita mm/s gana sobre group "Rodamiento"
  assert.equal(clasificarTipoColumnaTag('Rodamiento', 'mm/s'), 'vib');
  assert.equal(inferirTipoColumnaEfectivo({ key: 'c2', group: 'Rodamiento', label: 'mm/s', type: 'cf' }, [{ c2: '3,1' }]), 'vib');

  // Columna "Rodamiento" con nombres de texto no es CF+
  assert.equal(
    inferirTipoColumnaEfectivo({ key: 'c1', group: '', label: 'Rodamiento', type: 'cf' }, [{ c1: '6312' }, { c1: '22218 E' }]),
    'text'
  );

  // Ordinal masculino ºC y T° / Tº
  assert.equal(clasificarTipoColumnaTag('', 'ºC'), 'temp');
  assert.equal(clasificarTipoColumnaTag('', 'T°'), 'temp');
  assert.equal(clasificarTipoColumnaTag('', 'Tº'), 'temp');
  assert.equal(clasificarTipoColumnaTag('', 'mm/seg'), 'vib');

  // Ejes sin \b entre dígito y letra
  assert.equal(clasificarTipoColumnaTag('', '1H'), 'vib');
  assert.equal(clasificarTipoColumnaTag('', '1V'), 'vib');
  assert.equal(clasificarTipoColumnaTag('', '1A'), 'vib');

  // Columnas numéricas de lado guardadas como 'text' se recuperan como 'vib'
  const rowsLado = [
    { item: '1', ladoA: '2,4', ladoB: '1,9' },
    { item: '2', ladoA: '3,1', ladoB: '2,2' }
  ];
  assert.equal(inferirTipoColumnaEfectivo({ key: 'item', group: '', label: 'N°', type: 'text' }, rowsLado), 'text');
  assert.equal(inferirTipoColumnaEfectivo({ key: 'ladoA', group: '', label: 'L/A', type: 'text' }, rowsLado), 'vib');
  assert.equal(inferirTipoColumnaEfectivo({ key: 'ladoB', group: '', label: 'L/B', type: 'text' }, rowsLado), 'vib');
});

test('3. Secciones con nombres de hoja distintos + columnas redundantes + tildes se emparejan', () => {
  const r1 = {
    id: 'm1',
    fecha: '2025-03-12',
    sections: [{
      title: 'Registro por Puntos (12-03-2025)',
      columns: [
        { key: 'a', group: '', label: 'Área', type: 'text' },
        { key: 'e', group: '', label: 'Equipo', type: 'text' },
        { key: 'p', group: '', label: 'Elemento', type: 'text' },
        { key: 'v', group: '', label: 'Valor Global (mm/s)', type: 'vib' }
      ],
      rows: [{ a: 'AR52', e: 'MH2714', p: 'Polea Motríz', v: '1.9' }]
    }]
  };
  const r2 = {
    id: 'm2',
    fecha: '2025-04-20',
    sections: [{
      title: 'Registro por Puntos (20-04-2025)',
      columns: [
        { key: 'p', group: '', label: 'Elemento', type: 'text' },
        { key: 'v', group: '', label: 'mm/s', type: 'vib' }
      ],
      rows: [{ p: 'Polea Motriz', v: '3.2' }]
    }]
  };

  assert.equal(claveTituloSeccion(r1.sections[0].title), claveTituloSeccion(r2.sections[0].title));
  assert.equal(
    identidadFilaTagVisible(r1.sections[0], r1.sections[0].rows[0], 0).claveExacta,
    identidadFilaTagVisible(r2.sections[0], r2.sections[0].rows[0], 0).claveExacta
  );

  const g = construirDatosGraficoTag({ historyList: [r2, r1], activeRecord: r2, selectedKey: '__changed__', metric: 'vib' });
  assert.equal(g.tieneDatos, true);
  assert.equal(g.totalFechas, 2);
  assert.deepEqual(g.series[0].data, [1.9, 3.2]);
});

test('4. Múltiples registros en la misma fecha se fusionan en un solo punto X y no mezclan secciones', () => {
  const recPulleys = (id, fecha, val) => ({
    id,
    fecha,
    sections: [{
      title: 'Pulleys',
      columns: [
        { key: 'el', group: '', label: 'Elemento', type: 'text' },
        { key: 'v', group: '', label: 'mm/s', type: 'vib' }
      ],
      rows: [{ el: 'Motriz', v: val }]
    }]
  });
  const recMotor = (id, fecha, val) => ({
    id,
    fecha,
    sections: [{
      title: 'Motor y Reductor',
      columns: [
        { key: 'el', group: '', label: 'Componente', type: 'text' },
        { key: 'v', group: '', label: 'mm/s', type: 'vib' }
      ],
      rows: [{ el: 'Motor', v: val }]
    }]
  });

  const hist = [
    recPulleys('p1', '2026-01-10', '2.0'),
    recMotor('m1', '2026-01-10', '1.1'),
    recPulleys('p2', '2026-02-10', '2.5'),
    recMotor('m2', '2026-02-10', '1.4'),
    recPulleys('p3', '2026-03-10', '3.0'),
    recMotor('m3', '2026-03-10', '1.9')
  ];

  const g = construirDatosGraficoTag({
    historyList: hist,
    activeRecord: hist[4],
    selectedKey: '__changed__',
    metric: 'vib',
    rangeLimit: 3
  });
  assert.equal(g.totalFechas, 3);
  assert.deepEqual(g.series.find((s) => s.label.includes('Motriz')).data, [2.0, 2.5, 3.0]);
  assert.deepEqual(g.series.find((s) => s.label.includes('Motor')).data, [1.1, 1.4, 1.9]);
});

test('5. Fechas no-ISO (serial Excel, DD-MM-AAAA, DD/MM/AAAA) se ordenan y filtran bien', () => {
  const mk = (id, fecha, val) => ({
    id,
    fecha,
    sections: [{
      title: 'Tabla',
      columns: [{ key: 'p', group: '', label: 'Punto', type: 'text' }, { key: 'v', group: '', label: 'mm/s', type: 'vib' }],
      rows: [{ p: 'M1H', v: val }]
    }]
  });

  const h = [
    mk('b', '15-05-2025', '2.0'),
    mk('a', '45503', '1.0'),        // 2024-07-30
    mk('c', '02/06/2025', '3.0')
  ];

  const g = construirDatosGraficoTag({ historyList: h, activeRecord: h[0], selectedKey: '__changed__', metric: 'vib', rangeLimit: 10 });
  assert.equal(g.totalFechas, 3);
  assert.deepEqual(g.series[0].data, [1.0, 2.0, 3.0]);

  const gFiltro = construirDatosGraficoTag({
    historyList: h,
    activeRecord: h[0],
    selectedKey: '__changed__',
    metric: 'vib',
    chartFrom: '2025-05-01',
    chartTo: '2025-06-30'
  });
  assert.equal(gFiltro.totalFechas, 2);
  assert.deepEqual(gFiltro.series[0].data, [2.0, 3.0]);
});

test('6. activeRecord con S/M en vib no deja el gráfico vacío; elegirMetricaConDatos selecciona temp/cf', () => {
  const old = {
    id: 'old',
    fecha: '2026-01-01',
    sections: [{
      title: 'Tabla',
      columns: [
        { key: 'p', group: '', label: 'Punto', type: 'text' },
        { key: 'v', group: '', label: 'mm/s', type: 'vib' },
        { key: 't', group: '', label: '°C', type: 'temp' }
      ],
      rows: [{ p: 'M1', v: '2.7', t: '41' }]
    }]
  };
  const activeSm = {
    id: 'new',
    fecha: '2026-02-01',
    sections: [{
      title: 'Tabla',
      columns: [
        { key: 'p', group: '', label: 'Punto', type: 'text' },
        { key: 'v', group: '', label: 'mm/s', type: 'vib' },
        { key: 't', group: '', label: '°C', type: 'temp' }
      ],
      rows: [{ p: 'M1', v: 'S/M', t: '49' }]
    }]
  };

  const gVib = construirDatosGraficoTag({ historyList: [activeSm, old], activeRecord: activeSm, selectedKey: '__changed__', metric: 'vib' });
  assert.equal(gVib.tieneDatos, true);
  assert.deepEqual(gVib.series[0].data, [2.7, null]);

  const soloTemp = [{
    id: 't1',
    fecha: '2026-02-01',
    sections: [{
      title: 'Tabla',
      columns: [{ key: 'p', group: '', label: 'Punto', type: 'text' }, { key: 't', group: '', label: '°C', type: 'temp' }],
      rows: [{ p: 'M1', t: '52' }]
    }]
  }];
  assert.equal(elegirMetricaConDatos(soloTemp, soloTemp[0], 'vib'), 'temp');
});

test('7. Mapas-objeto RTDB, pulleys/points legados y registros planos sin id', () => {
  const recMapa = {
    fecha: '2026-03-01',
    sections: {
      '0': {
        title: 'Mediciones',
        columns: {
          '0': { key: 'p', group: '', label: 'Punto', type: 'text' },
          '1': { key: 'v', group: '', label: 'mm/s', type: 'vib' }
        },
        rows: {
          '0': { p: 'Descanso 1', v: '2,3' }
        }
      }
    }
  };
  assert.equal(aListaSeguro({ '1': 'b', '0': 'a' })[0], 'a');
  assert.equal(contarValoresNumericosRegistro(recMapa, 'vib'), 1);

  const recPulleys = { fecha: '2026-03-02', pulleys: { '0': { item: 1, elemento: 'Motriz', laVib: '1.5', lbVib: '2.1' } } };
  assert.equal(normalizarSeccionesRegistro(recPulleys).length, 1);
  assert.equal(contarValoresNumericosRegistro(recPulleys, 'vib'), 2);

  const recPlano = { fecha: '2026-03-03', componente: 'Motor', punto: 'LA', vib: '3.3', temp: '55' };
  assert.equal(contarValoresNumericosRegistro(recPlano, 'vib'), 1);
  assert.equal(contarValoresNumericosRegistro(recPlano, 'temp'), 1);

  // Equipo detenido ignora rms
  const recDetenido = { fecha: '2026-03-04', equipoDetenido: true, rms: '0.1' };
  assert.equal(contarValoresNumericosRegistro(recDetenido, 'vib'), 0);
});

test('8. corteFecha de intervención no vacía el gráfico si no hay datos de la métrica después', () => {
  const r1 = {
    id: 'r1',
    fecha: '2026-01-10',
    sections: [{
      title: 'Tabla',
      columns: [{ key: 'p', group: '', label: 'Punto', type: 'text' }, { key: 'v', group: '', label: 'mm/s', type: 'vib' }],
      rows: [{ p: 'M1', v: '3.1' }]
    }]
  };
  const r2PostSinVib = {
    id: 'r2',
    fecha: '2026-05-10',
    sections: [{
      title: 'Tabla',
      columns: [
        { key: 'p', group: '', label: 'Punto', type: 'text' },
        { key: 'v', group: '', label: 'mm/s', type: 'vib' },
        { key: 't', group: '', label: '°C', type: 'temp' }
      ],
      rows: [{ p: 'M1', v: 'S/M', t: '46' }]
    }]
  };

  const g = construirDatosGraficoTag({
    historyList: [r2PostSinVib, r1],
    activeRecord: r2PostSinVib,
    selectedKey: '__changed__',
    metric: 'vib',
    corteFecha: '2026-04-01'
  });
  assert.equal(g.tieneDatos, true);
  assert.equal(g.totalFechas, 2);
  assert.deepEqual(g.series[0].data, [3.1, null]);
});

test('9. parseNumTag limpia ºC, mm/s RMS, mm/seg, comas chilenas y NBSP', () => {
  assert.equal(parseNumTag('48,5\u00a0ºC'), 48.5);
  assert.equal(parseNumTag('4,2 mm/s RMS'), 4.2);
  assert.equal(parseNumTag('3.75 mm/seg'), 3.75);
  assert.equal(parseNumTag('1.234,5'), 1234.5);
  assert.equal(parseNumTag('1,234.5'), 1234.5);
  assert.equal(parseNumTag('S/M'), null);
  assert.equal(parseNumTag('—'), null);
  assert.equal(parseNumTag(''), null);
});
