// ============================================================================
// humo.mjs — Prueba de humo en navegador real (Playwright, Apache-2.0)
// ----------------------------------------------------------------------------
// Abre cada módulo con un Firebase falso y datos de prueba, y falla si:
//  - la página lanza un error de JavaScript,
//  - la sesión no se abre (queda la puerta de login),
//  - algo intenta escribir en la base al solo abrir la página.
// No toca la base real: las llamadas a Firebase se responden en el navegador.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA as DATOS_BASE } from './datos-prueba.mjs';
// MEDIR=1 usa datos de tamaño planta (datos-grandes.mjs) y muestra el tiempo bloqueado por página.
const MEDIR = process.env.MEDIR === '1';
const DATOS_PRUEBA = MEDIR ? (await import('./datos-grandes.mjs')).DATOS_GRANDES : DATOS_BASE;

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FALSO = path.join(RAIZ, 'tests/e2e/firebase-falso');
const PAGINAS = (process.env.PAGINAS || [
  'index.html', 'ciclos.html', 'hallazgos.html', 'terreno.html', 'sensores-dynamox.html', 'control-sap.html',
  'informes-om.html', 'mediciones-tag.html', 'analisis-aceite.html', 'centro-operaciones.html?mh=MH2704',
  'espectros-ia.html', 'mapa-planta.html', 'biblioteca.html', 'fichas-equipo.html', 'usuarios.html', 'importar.html', 'activos.html', 'orbitas.html', 'dynamox-prueba.html',
  'paradas.html', 'confiabilidad.html', 'seguimientos.html'
].join(',')).split(',');
// Escrituras normales al abrir: presencia en línea y bitácora de auditoría.
const ESCRITURA_PERMITIDA = /^(moncon_presencia_v1|moncon_auditoria_v1|historial_visitas|moncon_visitas)/;
// Ruido del entorno de prueba, no de la suite.
const RUIDO = /Failed to load resource|ERR_|net::|favicon|Service ?Worker|serviceWorker|CORS policy|cdnjs|fonts\.g|open-meteo/i;

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const servidor = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // SITIO=dist prueba la versión compilada; el Firebase falso sigue en tests/.
  const raizSitio = process.env.SITIO && !p.startsWith('/tests/') ? path.join(RAIZ, process.env.SITIO) : RAIZ;
  const f = path.join(raizSitio, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) && !f.startsWith(raizSitio)) { res.writeHead(404); res.end(); return; }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { if (process.env.SITIO) console.log('  404', p); res.writeHead(404); res.end(); return; }
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${servidor.address().port}/`;

const navegador = await chromium.launch();
const fallas = [];

for (const pagina of PAGINAS) {
  const ctx = await navegador.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => {
    globalThis.__largas = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) globalThis.__largas.push(e.duration); }).observe({ type: 'longtask', buffered: true }); } catch (_) {}
  });
  await ctx.addInitScript((datos) => {
    globalThis.__monconDatos = datos;
    globalThis.__monconEscrituras = [];
    try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch (_) {}
  }, DATOS_PRUEBA);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const nombre = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(FALSO, `${nombre}.js`), 'utf8').replace(/from '\.\/estado\.js'/g, `from '${BASE}tests/e2e/firebase-falso/estado.js'`) });
  });
  await ctx.route(/firebaseio\.com|googleapis\.com\/identitytoolkit|workers\.dev/, (route) => route.abort());
  await ctx.route(/api\.github\.com/, (route) => route.fulfill({ contentType: 'application/json', body: '[]' }));

  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(`error JS: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !RUIDO.test(m.text())) errores.push(`consola: ${m.text().slice(0, 200)}`); });

  const t0 = Date.now();
  try {
    await page.goto(BASE + pagina, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 15000 })
      .catch(() => errores.push('la sesión no se abrió (sigue la puerta de login)'));
    await page.waitForTimeout(2500);
    if (pagina.startsWith('ciclos.html')) {
      // Informe de gestión: abre, lee el mes y muestra los indicadores.
      await page.evaluate(() => window.abrirInformeGestion && window.abrirInformeGestion());
      await page.waitForSelector('#informeGestionCuerpo .grid, #informeGestionCuerpo p', { timeout: 5000 })
        .catch(() => errores.push('el informe de gestión no se abrió'));
    }
    if (pagina === 'index.html') {
      // Fallas evitadas: el portal lee los hallazgos (365 d) y pinta un número, no "—".
      await page.waitForFunction(() => /^\d+$/.test(document.getElementById('proAvoidedCount')?.textContent || ''), null, { timeout: 5000 })
        .catch(() => errores.push('"Fallas evitadas" no calculó (sigue en —)'));
    }
  } catch (e) {
    errores.push(`no cargó: ${e.message.split('\n')[0]}`);
  }
  const escrituras = await page.evaluate(() => globalThis.__monconEscrituras || []).catch(() => []);
  const indebidas = escrituras.filter((w) => !ESCRITURA_PERMITIDA.test(w.path));
  for (const w of indebidas) errores.push(`escribió en la base al abrir: ${w.op} ${w.path}`);
  const ms = Date.now() - t0;
  if (MEDIR) {
    const largas = await page.evaluate(() => globalThis.__largas || []).catch(() => []);
    const bloqueo = Math.round(largas.reduce((a, d) => a + Math.max(0, d - 50), 0));
    console.log(`  · ${pagina}: bloqueo ${bloqueo} ms, tarea más larga ${Math.round(Math.max(0, ...largas))} ms`);
  }
  console.log(`${errores.length ? '✗' : '✓'} ${pagina} (${ms} ms)`);
  for (const e of errores) console.log(`    ${e}`);
  if (errores.length) fallas.push({ pagina, errores });
  await ctx.close();
}

await navegador.close();
servidor.close();
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Prueba de humo en navegador\n${PAGINAS.length - fallas.length} de ${PAGINAS.length} módulos OK\n\n` +
    fallas.map((f) => `- **${f.pagina}**: ${f.errores.join('; ')}`).join('\n') + '\n');
}
console.log(`\n${PAGINAS.length - fallas.length} de ${PAGINAS.length} módulos abrieron sin errores.`);
process.exit(fallas.length ? 1 : 0);
