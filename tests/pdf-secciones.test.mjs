// Las secciones del PDF deben llegar como { heading, table: { headers, rows } }.
// Antes Confiabilidad, Paradas y el Informe mensual del portal mandaban
// { title, columns, rows } y el motor las descartaba: el PDF salía sin tablas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizarSeccionPdf } from '../js/pdf-report.js';

test('PDF: el motor acepta el formato antiguo { title, columns, rows } y avisa', () => {
  const avisos = [];
  const s = normalizarSeccionPdf({ title: 'Top 10', columns: ['Equipo', 'Área'], rows: [['MH-2210', 'Chancado']] }, (m) => avisos.push(m));
  assert.equal(s.heading, 'Top 10');
  assert.deepEqual(s.table, { headers: ['Equipo', 'Área'], rows: [['MH-2210', 'Chancado']] });
  assert.equal(s.title, undefined);
  assert.equal(s.columns, undefined);
  assert.ok(avisos.some((m) => /formato antiguo/.test(m)));
});

test('PDF: filas sin encabezados no se pierden (encabezados vacíos + aviso)', () => {
  const avisos = [];
  const s = normalizarSeccionPdf({ title: 'Riesgo', rows: [['MH-1', 'A', '40/100']] }, (m) => avisos.push(m));
  assert.equal(s.table.headers.length, 3);
  assert.equal(s.table.rows.length, 1);
  assert.ok(avisos.some((m) => /sin encabezados/.test(m)));
});

test('PDF: el formato correcto pasa sin avisos y una sección vacía avisa', () => {
  const avisos = [];
  const ok = { heading: 'X', table: { headers: ['A'], rows: [['1']] } };
  assert.deepEqual(normalizarSeccionPdf(ok, (m) => avisos.push(m)), ok);
  assert.equal(avisos.length, 0);
  normalizarSeccionPdf({ heading: 'Nada' }, (m) => avisos.push(m));
  assert.ok(avisos.some((m) => /no trae contenido/.test(m)));
});

// Bloques de cada llamada a generateCorporatePdf({...}) en js/*.js e index.html.
function llamadas(src) {
  const out = [];
  let i = 0;
  while ((i = src.indexOf('generateCorporatePdf({', i)) !== -1) {
    let j = src.indexOf('{', i);
    let depth = 0;
    let k = j;
    for (; k < src.length; k++) {
      if (src[k] === '{') depth++;
      else if (src[k] === '}') { depth--; if (depth === 0) break; }
    }
    out.push(src.slice(j, k + 1));
    i = k;
  }
  return out;
}

test('PDF: ningún módulo arma secciones con title/columns (formato que el motor no dibuja)', () => {
  const archivos = fs.readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => `js/${f}`).concat('index.html');
  const malos = [];
  for (const f of archivos) {
    for (const bloque of llamadas(fs.readFileSync(f, 'utf8'))) {
      const secs = bloque.slice(bloque.indexOf('sections:') + 1 || bloque.length);
      if (bloque.includes('sections:') && (/columns\s*:\s*\[/.test(secs) || /\{\s*title\s*:/.test(secs))) malos.push(f);
    }
  }
  assert.deepEqual(malos, []);
});
