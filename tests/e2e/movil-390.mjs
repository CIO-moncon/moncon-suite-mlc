// ============================================================================
// movil-390.mjs — Ningún módulo se desborda a lo ancho en un celular de 390 px
// ----------------------------------------------------------------------------
// Abre cada página a 390 px (skin por defecto, tema claro) con el Firebase
// falso y falla si el documento es más ancho que la pantalla o si el botón
// "Salir" (#authLogout) queda fuera de la vista. El body tiene overflow-x
// oculto, así que lo que se sale no se puede alcanzar desplazando.
// Además (roadmap fase 4) abre páginas «con resultados a la vista»: el panel
// de forma de onda con una señal sintética y el Centro 360° con el «por qué»,
// la anomalía y la tendencia triaxial (tests/e2e/resultados-vista.mjs).
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';
import { DATOS_RESULTADOS, PAGINAS_RESULTADOS, servirChartLocal, prepararResultados } from './resultados-vista.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FALSO = path.join(RAIZ, 'tests/e2e/firebase-falso');
const ANCHO = 390;
const PAGINAS = (process.env.PAGINAS || fs.readdirSync(RAIZ).filter((f) => f.endsWith('.html')).map((f) => (f === 'centro-operaciones.html' ? `${f}?mh=MH2704` : f)).join(',')).split(',').concat(process.env.PAGINAS ? [] : PAGINAS_RESULTADOS);
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(RAIZ, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const nav = await chromium.launch();
const fallas = [];
for (const pagina of PAGINAS) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ANCHO, height: 844 } });
  const conResultados = PAGINAS_RESULTADOS.includes(pagina);
  await ctx.addInitScript((datos) => {
    globalThis.__monconDatos = datos; globalThis.__monconEscrituras = [];
    try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tema_modo', 'claro'); } catch (_) {}
  }, conResultados ? DATOS_RESULTADOS : DATOS_PRUEBA);
  if (conResultados) await servirChartLocal(ctx);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8').replace(/from '\.\/estado\.js'/g, `from '${BASE}tests/e2e/firebase-falso/estado.js'`) });
  });
  await ctx.route(/firebaseio\.com|googleapis\.com\/identitytoolkit|workers\.dev|api\.github\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  const problemas = [];
  try {
    await page.goto(BASE + pagina, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2000);
    if (conResultados) problemas.push(...await prepararResultados(page, pagina));
    const m = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const salir = document.getElementById('authLogout');
      const b = salir && salir.offsetParent ? salir.getBoundingClientRect() : null;
      const anchos = [];
      for (const el of document.body.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (!r.width || r.right <= vw + 2 || r.left >= vw || getComputedStyle(el).position === 'fixed') continue;
        let p = el.parentElement, recortado = false;
        while (p && p !== document.body) { if (/(auto|hidden|scroll|clip)/.test(getComputedStyle(p).overflowX)) { recortado = true; break; } p = p.parentElement; }
        if (!recortado) anchos.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} hasta x=${Math.round(r.right)}`);
      }
      return { vw, sw: document.documentElement.scrollWidth, salir: b ? Math.round(b.right) : null, anchos: anchos.slice(-3) };
    });
    if (m.sw > m.vw + 1) problemas.push(`documento de ${m.sw} px en pantalla de ${m.vw}`);
    if (m.salir !== null && m.salir > m.vw) problemas.push(`"Salir" termina en x=${m.salir}`);
    if (m.anchos.length) problemas.push(`se salen: ${m.anchos.join(', ')}`);
    // El cajón "Menú" debe caber en la pantalla y poder desplazarse hasta el último módulo.
    const btnMenu = await page.$('#monconMobileNavBtn');
    if (btnMenu && await btnMenu.isVisible()) {
      await btnMenu.click();
      await page.waitForTimeout(300);
      const mm = await page.evaluate(() => {
        const p = document.getElementById('monconModulesDropdown');
        if (!p || p.hidden) return null;
        const r = p.getBoundingClientRect();
        const items = p.querySelectorAll('[role="menuitem"]');
        const ultimo = items[items.length - 1];
        p.scrollTop = p.scrollHeight;
        const ru = ultimo ? ultimo.getBoundingClientRect() : null;
        return { abajo: Math.round(r.bottom), vh: window.innerHeight, ultimoAbajo: ru ? Math.round(ru.bottom) : 0 };
      });
      if (mm && mm.abajo > mm.vh + 1) problemas.push(`el menú termina en y=${mm.abajo} con pantalla de ${mm.vh}`);
      if (mm && mm.ultimoAbajo > mm.vh + 1) problemas.push(`el último módulo del menú no se alcanza (y=${mm.ultimoAbajo})`);
      await page.keyboard.press('Escape');
    }
  } catch (e) { problemas.push(`no cargó: ${e.message.split('\n')[0]}`); }
  console.log(`${problemas.length ? '✗' : '✓'} ${pagina}`);
  for (const p of problemas) console.log(`    ${p}`);
  if (problemas.length) fallas.push(pagina);
  await ctx.close();
}
await nav.close();
srv.close();
console.log(`\n${PAGINAS.length - fallas.length} de ${PAGINAS.length} páginas caben en ${ANCHO} px.`);
process.exit(fallas.length ? 1 : 0);
