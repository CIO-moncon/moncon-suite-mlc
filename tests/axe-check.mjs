// ============================================================================
// axe-check.mjs — Verificación WCAG 2.2 AA con axe-core (MPL 2.0) en CI
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const { JSDOM } = await import('jsdom');
const axe = (await import('axe-core')).default;

const PAGES = ['index.html', 'terreno.html', 'hallazgos.html', 'ciclos.html', 'control-sap.html', 'usuarios.html'];
let totalViolations = 0;

for (const page of PAGES) {
  const html = fs.readFileSync(path.resolve(page), 'utf8');
  const dom = new JSDOM(html, { url: `http://127.0.0.1:8765/${page}` });
  const results = await axe.run(dom.window.document.documentElement, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa'] },
    rules: {
      'color-contrast': { enabled: false } // CSS externo se valida en tests/fase3-wcag-contrast.test.mjs
    }
  });
  const critical = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  if (critical.length > 0) {
    console.error(`[axe-core] ${page}: ${critical.length} violación(es) grave(s):`, critical.map((v) => v.id));
    totalViolations += critical.length;
  } else {
    console.log(`[axe-core] ${page}: OK (0 violaciones críticas/serias)`);
  }
}

assert.equal(totalViolations, 0, `Se encontraron ${totalViolations} violaciones WCAG críticas/serias.`);
