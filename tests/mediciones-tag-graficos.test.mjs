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
  construirDatosGraficoTag,
  extraerFechaDeTexto,
  ANIO_2D_MES_MAX,
  seriesTodosLosPuntosTag,
  extraerFechaYEtiquetaRegistro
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

test('10. MH2714: 1 registro fechado (23-12-26) + 15 sin fecha muestra 10 puntos y deja 23-12-26 al final', () => {
  const mk = (id, fecha, val) => ({
    id,
    fecha,
    sections: [{
      title: 'Registro por Puntos',
      columns: [
        { key: 'c', group: '', label: 'Componente', type: 'text' },
        { key: 'p', group: '', label: 'Punto', type: 'text' },
        { key: 'v', group: '', label: 'Valor Global mm/s', type: 'vib' }
      ],
      rows: [{ c: 'Reductor', p: 'G1V', v: val }]
    }]
  });

  const recFechado = mk('r_reciente', '2026-12-23', '3.9');
  const sinFecha = Array.from({ length: 15 }, (_, i) => mk(`sf_${i}`, '', String((1 + i * 0.1).toFixed(1))));
  const hist = [recFechado, ...sinFecha];

  const g10 = construirDatosGraficoTag({
    historyList: hist,
    activeRecord: recFechado,
    selectedKey: '__changed__',
    metric: 'vib',
    rangeLimit: 10,
    formatFecha: (f) => `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(2, 4)}`
  });
  assert.equal(g10.tieneDatos, true);
  assert.equal(g10.totalFechas, 10);
  assert.equal(g10.labels[9], '23-12-26');
  assert.equal(g10.series[0].data[9], 3.9);

  const gAll = construirDatosGraficoTag({
    historyList: hist,
    activeRecord: recFechado,
    selectedKey: '__changed__',
    metric: 'vib',
    rangeLimit: 0,
    formatFecha: (f) => `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(2, 4)}`
  });
  assert.equal(gAll.totalFechas, 16);
  assert.equal(gAll.labels[15], '23-12-26');
});

test('11. Columna Punto/Componente bajo grupo "VIBRACIONES" sigue siendo text y se une entre fechas', () => {
  assert.equal(clasificarTipoColumnaTag('VIBRACIONES', 'Punto'), 'text');
  assert.equal(clasificarTipoColumnaTag('VIBRACIONES (mm/s)', 'Componente'), 'text');
  assert.equal(clasificarTipoColumnaTag('Vibraciones', 'Elemento'), 'text');

  // Incluso si en RTDB venía mal guardada como 'vib' con valores texto
  const rows = [
    { c: 'Reductor', p: 'G1V', v: '3.9' },
    { c: 'Motor', p: 'M2V', v: '4.2' }
  ];
  assert.equal(inferirTipoColumnaEfectivo({ key: 'p', group: 'VIBRACIONES', label: 'Punto', type: 'vib' }, rows), 'text');
  assert.equal(inferirTipoColumnaEfectivo({ key: 'c', group: 'VIBRACIONES', label: 'Componente', type: 'vib' }, rows), 'text');

  const r1 = {
    id: 'h1',
    fecha: '2026-11-23',
    sections: [{
      title: 'Registro por Puntos',
      columns: [
        { key: 'c', group: '', label: 'Componente', type: 'text' },
        { key: 'p', group: '', label: 'Punto', type: 'text' },
        { key: 'v', group: '', label: 'Valor Global mm/s', type: 'vib' }
      ],
      rows: [
        { c: 'Reductor', p: 'G1V', v: '1.2' },
        { c: 'Motor', p: 'M2V', v: '1.8' }
      ]
    }]
  };
  const r2 = {
    id: 'h2',
    fecha: '2026-12-23',
    sections: [{
      title: 'Registro por Puntos',
      columns: [
        { key: 'c', group: 'VIBRACIONES', label: 'Componente', type: 'vib' },
        { key: 'p', group: 'VIBRACIONES', label: 'Punto', type: 'vib' },
        { key: 'v', group: 'VIBRACIONES', label: 'Valor Global mm/s', type: 'vib' }
      ],
      rows: [
        { c: 'Reductor', p: 'G1V', v: '3.9' },
        { c: 'Motor', p: 'M2V', v: '4.2' }
      ]
    }]
  };

  const g = construirDatosGraficoTag({ historyList: [r2, r1], activeRecord: r2, selectedKey: '__changed__', metric: 'vib' });
  assert.equal(g.tieneDatos, true);
  assert.equal(g.totalFechas, 2);
  assert.deepEqual(g.series.find((s) => s.label.includes('G1V')).data, [1.2, 3.9]);
  assert.deepEqual(g.series.find((s) => s.label.includes('M2V')).data, [1.8, 4.2]);
});

test('12. extraerFechaYEtiquetaRegistro recupera fechas de sec.title, id y formatos con _, y etiqueta eje X', () => {
  assert.equal(extraerFechaDeTexto('Registro por Puntos (15-08-25)'), '2025-08-15');
  assert.equal(extraerFechaDeTexto('Registro por Puntos (15_08_2025)'), '2025-08-15');
  assert.equal(extraerFechaDeTexto('Registro por Puntos (AGO 25)'), '2025-08-01');
  assert.equal(extraerFechaDeTexto('IMP_MH2714_2025-08-15_31730'), '2025-08-15');
  assert.equal(extraerFechaDeTexto('IMP_MH2714_45884_abc'), '2025-08-15');

  assert.deepEqual(
    extraerFechaYEtiquetaRegistro({ id: 'x1', fecha: '', sections: [{ title: 'Registro por Puntos (15-08-25)' }] }),
    { fechaIso: '2025-08-15', etiquetaSinFecha: '' }
  );
  assert.deepEqual(
    extraerFechaYEtiquetaRegistro({ id: 'IMP_MH2714_2025-08-15_abc', fecha: '' }),
    { fechaIso: '2025-08-15', etiquetaSinFecha: '' }
  );
  assert.deepEqual(
    extraerFechaYEtiquetaRegistro({ id: 'x2', fecha: '', programa: '42' }),
    { fechaIso: '', etiquetaSinFecha: 'PMS 42' }
  );
  assert.deepEqual(
    extraerFechaYEtiquetaRegistro({ id: 'x3', fecha: '', om: '31737680' }),
    { fechaIso: '', etiquetaSinFecha: 'OM 31737680' }
  );
  assert.deepEqual(
    extraerFechaYEtiquetaRegistro({ id: 'x4', fecha: '', sections: [{ title: 'Registro (Hoja B)' }] }),
    { fechaIso: '', etiquetaSinFecha: 'Hoja B' }
  );
});

test('13. Date.toString() y "April 27, 2025" nunca se leen como 2027/2029/2030', () => {
  assert.equal(extraerFechaDeTexto('Tue Apr 30 2024 00:00:00 GMT-0400 (Chile Standard Time)'), '2024-04-30');
  assert.equal(extraerFechaDeTexto('Thu Aug 29 2024 00:00:00 GMT-0400'), '2024-08-29');
  assert.equal(extraerFechaDeTexto('Mon Jan 26 2026 00:00:00 GMT-0300'), '2026-01-26');
  assert.equal(extraerFechaDeTexto('April 27, 2025'), '2025-04-27');
  assert.equal(extraerFechaDeTexto('Wednesday, December 29, 2025'), '2025-12-29');
  assert.equal(extraerFechaDeTexto('Abr 29 2025'), '2025-04-29');

  // Días sin año nunca se convierten en años 2027/2029/2030
  assert.equal(extraerFechaDeTexto('Abr 27'), '');
  assert.equal(extraerFechaDeTexto('Ago 29'), '');
  assert.equal(extraerFechaDeTexto('Abr 30'), '');
  assert.equal(extraerFechaDeTexto('Ene 05'), '');
});

test('13b. «MES YY» no depende del reloj: con el reloj fijo en 2026, 2027 y 2028 «Abr 27» nunca es 2027', (t) => {
  for (const ahora of ['2026-12-31T12:00:00-03:00', '2027-01-01T03:00:00-03:00', '2027-06-15T12:00:00-04:00', '2028-03-01T12:00:00-03:00']) {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(ahora).getTime() });
    try {
      assert.equal(new Date().toISOString().slice(0, 4), ahora.slice(0, 4), `reloj simulado ${ahora}`);
      assert.equal(extraerFechaDeTexto('Abr 27'), '', `Abr 27 con reloj ${ahora}`);
      assert.equal(extraerFechaDeTexto('Abr 28'), '', `Abr 28 con reloj ${ahora}`);
      assert.equal(extraerFechaDeTexto('Ago 29'), '', `Ago 29 con reloj ${ahora}`);
      assert.equal(extraerFechaDeTexto('Abr 30'), '', `Abr 30 con reloj ${ahora}`);
      assert.equal(extraerFechaDeTexto('Ene 05'), '', `Ene 05 con reloj ${ahora}`);
      // El formato histórico «MES YY» (2018–2026) se sigue leyendo igual
      assert.equal(extraerFechaDeTexto('Registro por Puntos (AGO 25)'), '2025-08-01', `AGO 25 con reloj ${ahora}`);
      assert.equal(extraerFechaDeTexto('Registro por Puntos (DIC 26)'), '2026-12-01', `DIC 26 con reloj ${ahora}`);
      // Con año de 4 dígitos o con día, las fechas ya vividas se leen
      assert.equal(extraerFechaDeTexto('Abr 27 2026'), '2026-04-27', `Abr 27 2026 con reloj ${ahora}`);
      assert.equal(extraerFechaDeTexto('April 27, 2025'), '2025-04-27', `April 27, 2025 con reloj ${ahora}`);
    } finally {
      t.mock.timers.reset();
    }
  }
  assert.equal(ANIO_2D_MES_MAX, 26);
});

test('14. Deduplicación canónica unifica L/B ↔ L/I y Reductor G4V entre hojas con distinto nombre', () => {
  const r1 = {
    id: 'a1',
    fecha: '2026-10-01',
    sections: [
      {
        title: 'Descansos',
        columns: [
          { key: 'n', group: '', label: 'N°', type: 'text' },
          { key: 'el', group: '', label: 'Elemento', type: 'text' },
          { key: 'lb', group: 'L/B', label: 'mm/s (RMS)', type: 'vib' }
        ],
        rows: [{ n: '4', el: 'Tensora', lb: '1.5' }]
      },
      {
        title: 'Motor y Reductor (Oct)',
        columns: [
          { key: 'c', group: '', label: 'Componente', type: 'text' },
          { key: 'p', group: '', label: 'Punto', type: 'text' },
          { key: 'v', group: '', label: 'Valor Global mm/s', type: 'vib' }
        ],
        rows: [{ c: 'Reductor', p: 'G4V', v: '0.8' }]
      }
    ]
  };
  const r2 = {
    id: 'a2',
    fecha: '2026-11-01',
    sections: [
      {
        title: 'Pulleys',
        columns: [
          { key: 'n', group: '', label: 'N°', type: 'text' },
          { key: 'el', group: '', label: 'Elemento', type: 'text' },
          { key: 'li', group: 'L/I', label: 'mm/s (RMS)', type: 'vib' }
        ],
        rows: [{ n: '4', el: 'Tensora', li: '4.17' }]
      },
      {
        title: 'Registro por Puntos',
        columns: [
          { key: 'c', group: '', label: 'Componente', type: 'text' },
          { key: 'p', group: '', label: 'Punto', type: 'text' },
          { key: 'v', group: '', label: 'mm/s', type: 'vib' }
        ],
        rows: [{ c: 'Reductor', p: 'G4V', v: '0.3' }]
      }
    ]
  };

  const g = construirDatosGraficoTag({ historyList: [r2, r1], activeRecord: r2, selectedKey: '__changed__', metric: 'vib' });
  assert.equal(g.tieneDatos, true);
  assert.equal(g.series.length, 2);
  assert.deepEqual(g.series.find((s) => s.label.includes('Tensora')).data, [1.5, 4.17]);
  assert.deepEqual(g.series.find((s) => s.label.includes('G4V')).data, [0.8, 0.3]);
});

test('15. rec.id con OM de 5 dígitos (IMP_MH2714_SIN-FECHA_48500_abc) no se confunde con serial Excel', () => {
  assert.deepEqual(
    extraerFechaYEtiquetaRegistro({ id: 'IMP_MH2714_SIN-FECHA_48500_abc', fecha: '', om: '48500' }),
    { fechaIso: '', etiquetaSinFecha: 'OM 48500' }
  );
  assert.deepEqual(
    extraerFechaYEtiquetaRegistro({ id: 'MED_MH2714_OM48500', fecha: '', om: '48500' }),
    { fechaIso: '', etiquetaSinFecha: 'OM 48500' }
  );
});

test('15. seriesTodosLosPuntosTag = construirDatosGraficoTag punto por punto (una sola pasada)', () => {
  const vibSec = (fecha, la, m2a, extra = {}) => ({
    id: `r-${fecha || 'x'}`,
    fecha,
    evento: extra.evento || '',
    esLineaBase: Boolean(extra.base),
    sections: [
      {
        id: 'sec-pulleys',
        title: 'Registro vibraciones y temperaturas — pulleys / descansos',
        columns: [
          { key: 'item', group: '', label: 'N°', type: 'text' },
          { key: 'elemento', group: '', label: 'Elemento', type: 'text' },
          { key: 'laVib', group: 'L/A (Der)', label: 'mm/s', type: 'vib' },
          { key: 'lbVib', group: 'L/B (Izq)', label: 'mm/s', type: 'vib' }
        ],
        rows: [{ item: '1', elemento: 'Cabeza', laVib: la, lbVib: '' }, { item: '2', elemento: 'Cola', laVib: 0.5, lbVib: 0.4 }]
      },
      {
        id: 'sec-points',
        title: `Registro por puntos (${fecha || 'Hoja B'})`,
        columns: [
          { key: 'componente', group: '', label: 'Componente', type: 'text' },
          { key: 'punto', group: '', label: 'Punto', type: 'text' },
          { key: 'vib', group: '', label: 'Valor global (mm/s)', type: 'vib' },
          { key: 'temp', group: '', label: 'Temp °C', type: 'temp' }
        ],
        rows: [{ componente: 'Motor', punto: 'M2A', vib: m2a, temp: 40 }, { componente: 'Reductor', punto: 'G3V', vib: '', temp: 38 }]
      }
    ]
  });
  const historyList = [
    vibSec('2025-11-11', 1.2, '3,1', { evento: 'Post lubricación' }),
    vibSec('2025-10-06', 0.9, 1.4, { base: true }),
    vibSec('', 0.7, 1.1),
    vibSec('2025-12-02', '', 1.7),
    { id: 'vacio', fecha: '2025-12-20', sections: [] }
  ];
  const todas = seriesTodosLosPuntosTag({ historyList, metric: 'vib' });
  assert.deepEqual(todas.fechas, ['2025-10-06', '2025-11-11', '2025-12-02'], 'solo fechas ISO, en orden');
  const opciones = construirDatosGraficoTag({ historyList, metric: 'vib' }).opciones;
  assert.ok(opciones.length >= 4);
  for (const opt of opciones) {
    const g = construirDatosGraficoTag({ historyList, selectedKey: opt.key, metric: 'vib', formatFecha: (f) => f });
    const uno = todas.series.find((x) => x.opcion.key === opt.key);
    if (!g.series.length) { assert.equal(uno, undefined, opt.key); continue; }
    const esperado = g.labels.map((lab, i) => ({ lab, v: g.series[0].data[i] })).filter((x) => /\d{4}-\d{2}-\d{2}/.test(x.lab));
    assert.deepEqual(uno.data, esperado.map((x) => x.v), opt.key);
    assert.equal(uno.opcion.label, opt.label);
  }
});
