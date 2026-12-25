import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const leer = (f) => fs.readFileSync(f, 'utf8');

test('mapa de calor: Leaflet.heat (BSD-2) bajo demanda, con SRI, y pesos por criticidad', () => {
  const vl = leer('js/vendor-loader.js');
  assert.match(vl, /leaflet\.heat@1\.0\.1\/dist\/leaflet-heat-global\.js/);
  assert.match(vl, /listo: \(\) => !!\(window\.L && window\.L\.heatLayer\)/);
  const mp = leer('js/mapa-planta.js');
  assert.match(mp, /const PESO_CALOR = \{ CRITICO: 1, ALERTA: 0\.6, NORMAL: 0\.15, DETENIDO: 0\.05 \}/);
  assert.match(mp, /renderHeatmap\(onThisLevel\)/);
  assert.match(leer('mapa-planta.html'), /id="btnHeatmap" type="button" aria-pressed="false"/);
});

test('visor de fotos: PhotoSwipe (MIT) bajo demanda con SRI y respaldo al visor anterior', () => {
  const vl = leer('js/vendor-loader.js');
  assert.match(vl, /photoswipe@5\.4\.4\/dist\/umd\/photoswipe\.umd\.min\.js/);
  const visor = leer('js/visor-fotos.js');
  assert.match(visor, /loadVendor\('photoswipe'\)/);
  assert.match(visor, /return false;/);
  const h = leer('js/hallazgos.js');
  assert.match(h, /if \(await abrirVisorFotos\(fotos, inicio\)\) return;/);
  assert.doesNotMatch(h, /target="_blank" rel="noopener" class="block">\s*<img src="\$\{escapeHtml\(a\.url/);
  assert.match(leer('js/hallazgos-terreno-bridge.js'), /original\(id, \.\.\.resto\)/);
});
