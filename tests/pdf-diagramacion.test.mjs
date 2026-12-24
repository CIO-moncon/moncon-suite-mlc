import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { claveFechaPdf, ordenarCronologico, ESCALAS_UNA_HOJA } from '../js/pdf-report.js';

test('PDF: línea cronológica ordena de la fecha más antigua a la más reciente, con cualquier formato', () => {
  const items = [
    { fecha: '20-11-2026', titulo: 'Cambio de aceite' },
    { fecha: 's/f', titulo: 'Sin fecha' },
    { fecha: '2025-04-02', titulo: 'Cambio de reductor' },
    { fecha: '15-07-26', titulo: 'Filtración' },
    { fecha: '3/1/2026', titulo: 'Cambio de rodamiento' }
  ];
  assert.deepEqual(ordenarCronologico(items).map((i) => i.titulo),
    ['Cambio de reductor', 'Cambio de rodamiento', 'Filtración', 'Cambio de aceite', 'Sin fecha']);
  assert.equal(claveFechaPdf('2026-1-5'), '2026-01-05');
  assert.equal(claveFechaPdf('05.01.2026'), '2026-01-05');
});

test('PDF: informes de un equipo piden caber en una hoja sin bajar de 72%', () => {
  assert.equal(ESCALAS_UNA_HOJA[0], 1);
  assert.ok(Math.min(...ESCALAS_UNA_HOJA) >= 0.72);
  for (const f of ['analisis-aceite', 'mediciones-tag', 'informes-om', 'centro-operaciones', 'espectros-ia', 'orbitas']) {
    assert.match(fs.readFileSync(`js/${f}.js`, 'utf8'), /unaHoja: true/, `${f}.js debe pedir unaHoja`);
  }
});

test('PDF: cambios de aceite, componentes e hitos salen como línea cronológica', () => {
  assert.match(fs.readFileSync('js/analisis-aceite.js', 'utf8'), /heading: 'Historial de intervenciones[^']*',\s*timeline:/);
  assert.match(fs.readFileSync('js/informes-om.js', 'utf8'), /heading: 'Componentes reemplazados \(nueva línea base\)',\s*timeline:/);
  assert.match(fs.readFileSync('js/centro-operaciones.js', 'utf8'), /heading: 'Hitos y cambios del equipo',\s*timeline:/);
});

test('PDF: etiquetas y encabezados nunca invaden la tarjeta o columna vecina', () => {
  const src = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.match(src, /caps\(kpi\.label, .*w - 7\);/);
  assert.match(src, /caps\(item\.label, .*w - 7\);/);
  assert.match(src, /para que ninguna palabra se parta a la mitad/);
});
