// ============================================================================
// version-unica-modulos.test.mjs — B2 auditoría 2026-12-26: cada módulo JS/CSS
// se pide con un solo ?v= en todo el sitio (HTML, imports y precache del SW).
// Dos ?v= distintos crean dos instancias del mismo módulo ES (estado duplicado)
// o sirven una copia vieja desde la caché. Caso real: dynamox-core.js con
// ?v=2026-12-21u en 8 archivos y ?v=2026-12-23i en dynamox.js.
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const archivos = [
  ...fs.readdirSync('.').filter((f) => f.endsWith('.html')),
  ...fs.readdirSync('terreno').filter((f) => f.endsWith('.html')).map((f) => path.join('terreno', f).replace(/\\/g, '/')),
  ...fs.readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => path.join('js', f).replace(/\\/g, '/')),
  'sw.js',
];

function versionesPorModulo() {
  const v = new Map();
  for (const f of archivos) {
    const txt = fs.readFileSync(f, 'utf8');
    for (const m of txt.matchAll(/([\w.-]+\.(?:js|css))\?v=([0-9A-Za-z-]+)/g)) {
      if (!v.has(m[1])) v.set(m[1], new Map());
      const porV = v.get(m[1]);
      if (!porV.has(m[2])) porV.set(m[2], []);
      porV.get(m[2]).push(f);
    }
  }
  return v;
}

test('dynamox-core.js se importa con una sola versión en todo el sitio', () => {
  const v = versionesPorModulo().get('dynamox-core.js');
  assert.ok(v && v.size >= 1, 'dynamox-core.js debe tener ?v=');
  assert.equal(v.size, 1, `Versiones distintas: ${[...v].map(([k, fs_]) => `${k} (${fs_.join(', ')})`).join(' | ')}`);
  // la versión del precache del SW es la misma que importan los módulos
  const [[, quienes]] = [...v];
  assert.ok(quienes.includes('sw.js'), 'sw.js debe precachear dynamox-core.js con la misma versión');
  assert.ok(quienes.includes('js/dynamox.js') && quienes.includes('js/portal-controlador.js'));
});

test('ningún módulo JS/CSS tiene dos ?v= distintos', () => {
  const malos = [...versionesPorModulo()]
    .filter(([, porV]) => porV.size > 1)
    .map(([mod, porV]) => `${mod}: ${[...porV.keys()].join(' / ')}`);
  assert.deepEqual(malos, []);
});
