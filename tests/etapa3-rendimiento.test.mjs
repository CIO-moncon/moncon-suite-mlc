// ============================================================================
// etapa3-rendimiento.test.mjs — Pruebas Etapa 3 (carga rápida < 3 s)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Etapa 3: páginas críticas incluyen modulepreload de Firebase SDK', () => {
  for (const page of ['index.html', 'ciclos.html', 'control-sap.html', 'centro-operaciones.html']) {
    const html = fs.readFileSync(page, 'utf8');
    assert.ok(html.includes('rel="modulepreload"') && html.includes('firebase-app.js'), `${page} falta modulepreload firebase-app.js`);
    assert.ok(html.includes('firebase-auth.js'), `${page} falta modulepreload firebase-auth.js`);
    assert.ok(html.includes('firebase-database.js'), `${page} falta modulepreload firebase-database.js`);
  }
});

test('Etapa 3: ciclos.js consulta ventana PMS indexada y usa caché Dexie con marca de tiempo', () => {
  const src = fs.readFileSync('js/ciclos.js', 'utf8');
  assert.ok(src.includes("orderByChild('fechaIso')"), 'ciclos.js debe usar orderByChild(fechaIso)');
  assert.ok(src.includes('limitToLast('), 'ciclos.js debe usar limitToLast');
  assert.ok(src.includes('getUltimaActualizacion'), 'ciclos.js debe mostrar antigüedad de caché Dexie');
});

test('Etapa 3: sw.js cubre la suite completa y nunca cachea firebaseio.com', () => {
  const sw = fs.readFileSync('sw.js', 'utf8');
  assert.ok(sw.includes("'./index.html'") && sw.includes("'./ciclos.html'"));
  assert.ok(sw.includes("'firebaseio.com'"));
});

test('Etapa 3: lighthouserc.json exige LCP <= 3000 ms y JS <= 300 KB', () => {
  const lh = JSON.parse(fs.readFileSync('lighthouserc.json', 'utf8'));
  const assertions = lh.ci.assert.assertions;
  assert.equal(assertions['largest-contentful-paint'][1].maxNumericValue, 3000);
  assert.equal(assertions['resource-summary:script:size'][1].maxNumericValue, 307200);
});
