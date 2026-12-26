// ============================================================================
// axe-check.mjs — Verificación WCAG 2.2 AA con axe-core (MPL 2.0) en CI
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const { JSDOM } = await import('jsdom');
const axe = (await import('axe-core')).default;

// Todas las páginas de la raíz (antes eran 11 de 21 y las demás acumulaban violaciones)
const PAGES = fs.readdirSync('.').filter((f) => f.endsWith('.html')).sort();
assert.ok(PAGES.length >= 21, `se esperaban al menos 21 páginas, hay ${PAGES.length}`);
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

// Panel de chat de PanchItA (se monta tras el login, por eso se inyecta abierto en el portal)
{
  const { construirPanelChatHtml } = await import('../js/pancha-chat-core.js');
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'http://127.0.0.1:8765/index.html' });
  const doc = dom.window.document;
  const host = doc.createElement('div');
  host.innerHTML = construirPanelChatHtml('');
  doc.body.appendChild(host);
  doc.getElementById('panchaPanel').classList.remove('hidden');
  const log = doc.getElementById('panchaChatLog');
  ['usuario', 'pancha'].forEach((autor) => {
    const p = doc.createElement('p');
    p.textContent = autor === 'usuario' ? '¿Cuántos equipos están fuera de ciclo?' : 'Equipos fuera de ciclo: 1 de 8 equipos.';
    log.appendChild(p);
  });
  const results = await axe.run(host, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false } }
  });
  const critical = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  if (critical.length > 0) {
    console.error(`[axe-core] chat PanchItA: ${critical.length} violación(es) grave(s):`, critical.map((v) => v.id));
    totalViolations += critical.length;
  } else {
    console.log('[axe-core] chat PanchItA: OK (0 violaciones críticas/serias)');
  }
}

assert.equal(totalViolations, 0, `Se encontraron ${totalViolations} violaciones WCAG críticas/serias.`);
