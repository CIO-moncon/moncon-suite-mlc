// ============================================================================
// Regresiones de la auditoría general del 26-12-2026 (hallazgos A1–B6)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const PAGINAS = fs.readdirSync('.').filter((f) => f.endsWith('.html'));
const leer = (f) => fs.readFileSync(f, 'utf8');
const swUrls = () => new Set([...leer('sw.js').matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]));

test('B5: el logo se pide con la misma ?v= que precarga el SW (también en terreno)', () => {
  const pre = [...swUrls()].find((u) => u.startsWith('assets/logo-cpf.png'));
  assert.ok(pre, 'sw.js debe precargar el logo');
  for (const p of PAGINAS) {
    for (const m of leer(p).matchAll(/["'](?:\.\/)?(assets\/logo-cpf\.png[^"']*)["']/g)) {
      assert.equal(m[1], pre, `${p} pide ${m[1]}`);
    }
  }
});

test('A2: el SW precarga todo el grafo de terreno.html (offline tras un deploy)', async () => {
  const { grafoPagina, precargaSw } = await import('./grafo-paginas.mjs');
  const pre = new Set(precargaSw());
  const faltan = grafoPagina('terreno.html').filter((u) => !pre.has(u));
  assert.deepEqual(faltan, [], `Agrega a APP_SHELL_URLS de sw.js: ${faltan.join(', ')}`);
});

test('M6: terreno escapa datos del catálogo y de la cola antes de innerHTML', () => {
  const src = leer('js/terreno.js');
  const linea = src.match(/^const esc = .*$/m);
  assert.ok(linea, 'terreno.js debe definir esc()');
  const esc = new Function(`${linea[0]}; return esc;`)();
  assert.equal(esc('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(esc(`"a'&`), '&quot;a&#39;&amp;');
  assert.equal(esc(undefined), '');
  // Ninguna de estas interpolaciones puede quedar sin esc()
  const crudas = [/\$\{tipo \|\|/, /\$\{area \|\|/, /\$\{act\.area/, /\$\{mh\}/, /\$\{mh \|\|/, /\$\{rep\.(equipo|area|fecha|hora|criticidad|descripcion|lastError)\b/, /\$\{m\.etiqueta/];
  // Solo importan las plantillas con HTML (innerHTML, bindPopup y las piezas que se insertan en ellas).
  const plantillas = [...src.matchAll(/(?:innerHTML\s*=|bindPopup\(|\?)\s*`([^`]*)`/g)].map((m) => m[1]).filter((t) => t.includes('<')).join('\n');
  assert.ok(plantillas.length > 1000);
  for (const re of crudas) assert.doesNotMatch(plantillas, re, `interpolación sin escapar: ${re}`);
});

test('M2: vite.config.js compila todas las páginas HTML de la raíz (y la prueba de humo las abre)', () => {
  const vite = leer('vite.config.js');
  const humo = leer('tests/e2e/humo.mjs');
  for (const p of PAGINAS) {
    assert.ok(vite.includes(`'${p}'`), `vite.config.js no incluye ${p} en rollupOptions.input`);
    assert.ok(humo.includes(`'${p}`), `tests/e2e/humo.mjs no abre ${p}`);
  }
});

test('M3: los botones solo-ícono del HTML tienen nombre accesible (también en modales ocultos)', () => {
  const sinNombre = [];
  for (const p of PAGINAS) {
    for (const m of leer(p).matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const attrs = m[1];
      const texto = m[2].replace(/<i\b[^>]*><\/i>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim();
      if (!texto && !/\baria-label(ledby)?=|\btitle=/.test(attrs)) sinNombre.push(`${p}: <button${attrs.slice(0, 60)}…`);
    }
  }
  assert.deepEqual(sinNombre, []);
});
