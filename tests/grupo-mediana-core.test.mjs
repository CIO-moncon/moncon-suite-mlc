// tests/grupo-mediana-core.test.mjs — «Fuera de su grupo» (js/grupo-mediana-core.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PARAMETROS_GRUPO,
  seriesVibracionEquipo,
  configuracionEquipo,
  familiaEquipo,
  valorCercano,
  evaluarValorContraGrupo,
  prepararEquipo,
  evaluarEquipoContraGrupo,
  familiaCatalogo,
  puedeSerDelGrupo,
  lineaAvisoGrupo,
  notaAvisoGrupo
} from '../js/grupo-mediana-core.js';

/** Registro con la forma que guarda Mediciones TAG (poleas L/A–L/B + puntos). */
function registro(fecha, { poleas = [['1', 'Cabeza', 0.9, 0.8], ['2', 'Cola', 0.7, 0.6]], puntos = [['Motor', 'M2A', 1.4], ['Reductor', 'G3V', 0.8]] } = {}) {
  return {
    id: `r-${fecha}`,
    fecha,
    sections: [
      {
        id: 'sec-pulleys',
        title: 'Registro vibraciones y temperaturas — pulleys / descansos',
        columns: [
          { key: 'item', group: '', label: 'N°', type: 'text' },
          { key: 'elemento', group: '', label: 'Elemento', type: 'text' },
          { key: 'laVib', group: 'L/A (Der)', label: 'mm/s', type: 'vib' },
          { key: 'lbVib', group: 'L/B (Izq)', label: 'mm/s', type: 'vib' },
          { key: 'aviso', group: '', label: 'Aviso SAP', type: 'aviso' }
        ],
        rows: poleas.map(([item, elemento, la, lb]) => ({ item, elemento, laVib: la, lbVib: lb, aviso: '' }))
      },
      {
        id: 'sec-points',
        title: 'Registro por puntos — motor y reductor',
        columns: [
          { key: 'componente', group: '', label: 'Componente', type: 'text' },
          { key: 'punto', group: '', label: 'Punto', type: 'text' },
          { key: 'vib', group: '', label: 'Valor global (mm/s)', type: 'vib' }
        ],
        rows: puntos.map(([componente, punto, vib]) => ({ componente, punto, vib }))
      }
    ]
  };
}

const GRUPO = ['MH27401', 'MH27403', 'MH27404', 'MH27405', 'MH27406', 'MH27408'];
const activo = { descripcion: 'Correa transportadora' };

function equipos(valorM2A = {}, fecha = '2025-11-11') {
  return GRUPO.map((mh, i) => prepararEquipo({
    mh,
    activo,
    historyList: [
      registro('2025-10-06', { puntos: [['Motor', 'M2A', 1.4 + i * 0.02], ['Reductor', 'G3V', 0.8]] }),
      registro(fecha, { puntos: [['Motor', 'M2A', valorM2A[mh] ?? 1.4 + i * 0.02], ['Reductor', 'G3V', 0.8]] })
    ]
  }));
}

test('parámetros por defecto: 21 d, ≥5 puntos, ±15 %, >1,0 mm/s y >1,75×', () => {
  assert.deepEqual({ ...PARAMETROS_GRUPO }, { ventanaDias: 21, minPuntos: 5, maxDispersion: 0.15, minValor: 1, minRazon: 1.75 });
  assert.ok(Object.isFrozen(PARAMETROS_GRUPO));
});

test('lee los puntos con el núcleo de Mediciones TAG: poleas por lado y puntos M/G', () => {
  const s = seriesVibracionEquipo([registro('2025-10-06'), registro('2025-11-11')]);
  const etiquetas = s.map((x) => x.etiqueta);
  assert.ok(etiquetas.some((e) => /Cabeza — L\/A/.test(e)));
  assert.ok(etiquetas.some((e) => /Cola — L\/B/.test(e)));
  assert.ok(etiquetas.some((e) => /Motor — M2A/.test(e)));
  const m2a = s.find((x) => /M2A/.test(x.etiqueta));
  assert.deepEqual(m2a.serie, [{ fecha: '2025-10-06', valor: 1.4 }, { fecha: '2025-11-11', valor: 1.4 }]);
  assert.equal(m2a.esPolea, false);
  assert.equal(s.find((x) => /Cabeza — L\/A/.test(x.etiqueta)).esPolea, true);
});

test('lado L/D ↔ L/A: la misma polea de dos planillas distintas es el mismo punto', () => {
  const a = registro('2025-10-06');
  const b = registro('2025-11-11');
  b.sections[0].columns[2] = { key: 'laVib', group: 'L/D', label: 'mm/s', type: 'vib' };
  const s = seriesVibracionEquipo([a, b]);
  const cabLA = s.filter((x) => /cabeza/.test(x.fila) && x.lado === 'LA');
  assert.equal(cabLA.length, 1);
  assert.equal(cabLA[0].serie.length, 2);
});

test('ignora ceros, vacíos y «S/M»; tolera coma decimal', () => {
  const s = seriesVibracionEquipo([
    registro('2025-10-06', { puntos: [['Motor', 'M2A', 'S/M']] }),
    registro('2025-11-11', { puntos: [['Motor', 'M2A', '0']] }),
    registro('2025-12-03', { puntos: [['Motor', 'M2A', '1,7']] })
  ]);
  assert.deepEqual(s.find((x) => /M2A/.test(x.etiqueta)).serie, [{ fecha: '2025-12-03', valor: 1.7 }]);
});

test('configuración = poleas de la última medición; sin poleas, componentes', () => {
  const s = seriesVibracionEquipo([registro('2025-10-06', { poleas: [['1', 'Motriz', 1, 1]] }), registro('2025-11-11')]);
  assert.equal(configuracionEquipo(s), 'poleas: cabeza, cola');
  const s2 = seriesVibracionEquipo([registro('2025-11-11', { poleas: [] })]);
  assert.equal(configuracionEquipo(s2), 'sin poleas: GM');
  assert.equal(configuracionEquipo([]), '');
});

test('familia por descripción del catálogo o, sin ella, por configuración', () => {
  assert.equal(familiaEquipo({ descripcion: 'Chancador primario' }, 'poleas: cola'), 'Chancadores');
  assert.equal(familiaEquipo(null, 'poleas: cabeza, cola'), 'Correas / Alimentadores');
  assert.equal(familiaEquipo({ descripcion: 'Equipo 123' }, 'poleas: cola'), 'Correas / Alimentadores');
  assert.equal(familiaEquipo(null, 'sin poleas: GM'), 'Otros');
});

test('valorCercano: el más próximo dentro de ±21 d; fuera de la ventana, nada', () => {
  const serie = [{ fecha: '2025-10-01', valor: 1 }, { fecha: '2025-11-05', valor: 2 }, { fecha: '2025-11-20', valor: 3 }];
  assert.equal(valorCercano(serie, '2025-11-11', 21).valor, 2);
  assert.equal(valorCercano(serie, '2025-12-30', 21), null);
  assert.equal(valorCercano(serie, '2025-10-15', 21).valor, 1);
});

test('marca alto: > 1,0 mm/s y > 1,75× la mediana de los demás', () => {
  const r = evaluarValorContraGrupo({ valor: 3.1, pares: [1.4, 1.45, 1.5, 1.45, 1.4] });
  assert.equal(r.aplica, true);
  assert.equal(r.fuera, true);
  assert.equal(r.n, 6);
  assert.equal(r.mediana, 1.45);
  assert.equal(r.razon, 2.14);
  assert.match(r.motivo, /2,14× la mediana de su grupo \(1,45 mm\/s, 6 equipos en ±21 d\)/);
});

test('nunca marca bajos ni valores ≤ 1,0 mm/s aunque la razón sea grande', () => {
  const bajo = evaluarValorContraGrupo({ valor: 0.3, pares: [1.4, 1.45, 1.5, 1.45, 1.4] });
  assert.equal(bajo.fuera, false);
  assert.equal(bajo.aplica, true);
  const chico = evaluarValorContraGrupo({ valor: 0.9, pares: [0.3, 0.3, 0.3, 0.3, 0.3] });
  assert.equal(chico.fuera, false);
  assert.match(chico.motivo, /no supera 1 mm\/s/);
  const justo = evaluarValorContraGrupo({ valor: 1.75, pares: [1, 1, 1, 1, 1] });
  assert.equal(justo.fuera, false, '1,75× exacto no supera 1,75×');
  assert.match(justo.motivo, /no supera 1,75×/);
  const antes = evaluarValorContraGrupo({ valor: 1.6, pares: [1, 1, 1, 1, 1] });
  assert.equal(antes.fuera, false, '1,6× ya no marca (con 1,5× sí marcaba)');
  const sobre = evaluarValorContraGrupo({ valor: 1.8, pares: [1, 1, 1, 1, 1] });
  assert.equal(sobre.fuera, true, '1,8× > 1,75× marca');
});

test('menos de 5 puntos en la ventana: no aplica', () => {
  const r = evaluarValorContraGrupo({ valor: 3, pares: [1, 1, 1] });
  assert.equal(r.aplica, false);
  assert.equal(r.fuera, false);
  assert.equal(r.n, 4);
  assert.match(r.motivo, /4 punto\(s\).*5/);
});

test('grupo disperso (MAD/mediana > 15 %): no aplica aunque el valor sea alto', () => {
  const r = evaluarValorContraGrupo({ valor: 5, pares: [0.6, 1, 1.4, 1.8, 2.2] });
  assert.equal(r.aplica, false);
  assert.equal(r.fuera, false);
  assert.ok(r.dispersion > 0.15);
  assert.match(r.motivo, /Grupo disperso/);
  // Justo en el límite (MAD/mediana = 0,15) sí aplica
  const lim = evaluarValorContraGrupo({ valor: 3, pares: [0.85, 1, 1, 1.15, 1.2] });
  assert.equal(lim.dispersion, 0.15);
  assert.equal(lim.aplica, true);
  assert.equal(lim.fuera, true);
});

test('el propio valor alto no infla la mediana ni la dispersión (se compara con los demás)', () => {
  const r = evaluarValorContraGrupo({ valor: 10, pares: [1, 1, 1.1, 1, 1] });
  assert.equal(r.mediana, 1);
  assert.equal(r.dispersion, 0);
  assert.equal(r.fuera, true);
});

test('sin valor: no aplica', () => {
  for (const v of [null, undefined, 0, -1, Number.NaN]) {
    const r = evaluarValorContraGrupo({ valor: v, pares: [1, 1, 1, 1, 1] });
    assert.equal(r.aplica, false);
    assert.equal(r.fuera, false);
  }
});

test('equipo completo: MH27401 M2A = 3,1 mm/s queda fuera de su grupo; el resto no', () => {
  const eqs = equipos({ MH27401: 3.1 });
  const r = evaluarEquipoContraGrupo({ equipo: eqs[0], pares: eqs });
  assert.equal(r.fecha, '2025-11-11');
  assert.equal(r.miembros, 6);
  assert.equal(r.firma, 'Correas / Alimentadores · poleas: cabeza, cola');
  assert.equal(r.fuera.length, 1);
  assert.match(r.fuera[0].etiqueta, /M2A/);
  assert.equal(r.fuera[0].n, 6);
  // G3V 0,8 mm/s: aplica pero no marca (bajo 1,0)
  const g3v = r.puntos.find((p) => /G3V/.test(p.etiqueta));
  assert.equal(g3v.aplica, true);
  assert.equal(g3v.fuera, false);
  // Los otros cinco no quedan fuera
  for (const e of eqs.slice(1)) assert.equal(evaluarEquipoContraGrupo({ equipo: e, pares: eqs }).fuera.length, 0);
});

test('solo compara con equipos de la misma firma (otra configuración no cuenta)', () => {
  const eqs = equipos({ MH27401: 3.1 });
  const otro = prepararEquipo({ mh: 'MH27402', activo, historyList: [registro('2025-11-11', { poleas: [['1', 'Motriz', 1, 1]], puntos: [['Motor', 'M2A', 3.1]] })] });
  const r = evaluarEquipoContraGrupo({ equipo: otro, pares: [...eqs, otro] });
  assert.equal(r.miembros, 1);
  assert.equal(r.fuera.length, 0);
  assert.ok(r.puntos.every((p) => !p.aplica));
});

test('fecha explícita: evalúa esa medición y usa la ventana de ±21 d', () => {
  const eqs = equipos({ MH27401: 3.1 });
  const r = evaluarEquipoContraGrupo({ equipo: eqs[0], pares: eqs, fecha: '2025-10-06' });
  assert.equal(r.fuera.length, 0);
  const lejos = evaluarEquipoContraGrupo({ equipo: eqs[0], pares: eqs, fecha: '2025-11-11', parametros: { ventanaDias: 0 } });
  assert.equal(lejos.fuera.length, 1, 'mismas fechas: cabe en ventana 0');
  const nada = evaluarEquipoContraGrupo({ equipo: eqs[0], pares: eqs, fecha: '2026-01-01' });
  assert.equal(nada.puntos.length, 0);
});

test('sin pares o sin historial: lista vacía, sin errores', () => {
  const solo = prepararEquipo({ mh: 'MH1', historyList: [] });
  assert.deepEqual(evaluarEquipoContraGrupo({ equipo: solo, pares: [] }).puntos, []);
  const eqs = equipos();
  const r = evaluarEquipoContraGrupo({ equipo: eqs[0], pares: [] });
  assert.ok(r.puntos.length > 0);
  assert.ok(r.puntos.every((p) => !p.aplica && !p.fuera));
});

test('aviso: familia del catálogo, pares posibles y textos con coma decimal', () => {
  assert.equal(familiaCatalogo({ descripcion: 'Correa transportadora' }), familiaEquipo({ descripcion: 'Correa transportadora' }, ''));
  assert.equal(familiaCatalogo({ descripcion: '' }), '');
  assert.equal(familiaCatalogo(null), '');
  const f = familiaCatalogo({ descripcion: 'Correa transportadora' });
  assert.ok(f);
  assert.equal(puedeSerDelGrupo(f, { descripcion: 'Correa transportadora 2' }), true);
  assert.equal(puedeSerDelGrupo(f, null), true, 'sin catálogo decide la configuración');
  assert.equal(puedeSerDelGrupo(f, { descripcion: 'Bomba centrífuga de pulpa' }), false, 'otra familia en el catálogo');
  assert.equal(
    lineaAvisoGrupo({ etiqueta: 'Reductor — G3V', valor: 1.9, mediana: 0.75, n: 7, razon: 2.53 }),
    'Reductor — G3V: 1,9 mm/s, 2,53× la mediana del grupo (0,75 mm/s · n = 7)'
  );
  const nota = notaAvisoGrupo({ firma: 'Correas / Alimentadores · poleas: cabeza, cola', miembros: 7 });
  assert.match(nota, /±21 días/);
  assert.match(nota, /1,75× la mediana/);
  assert.match(nota, /no cambia el estado ISO/);
});
