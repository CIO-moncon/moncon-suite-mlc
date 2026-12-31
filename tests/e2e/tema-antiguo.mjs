// ============================================================================
// tema-antiguo.mjs — Un navegador que traía la apariencia anterior guardada
// (moncon_skin_v2='hark', moncon_skin, moncon_tema_modo, moncon_theme) abre cada
// una de las 21 páginas en Tremor y esas claves se borran al cargar.
// ----------------------------------------------------------------------------
// Dos pasadas por página: (1) sistema claro y sin elección Tremor → claro, aunque
// moncon_theme diga 'dark'; (2) elección Tremor 'dark' con moncon_theme='light' →
// oscuro. En ambas: <html data-ui="tremor">, sin data-skin, css/tremor.css
// aplicado (--mp-header-bg), ninguna hoja antigua, sin #themeToggle ni botón de
// skins, #tremorTemaToggle presente, las 4 claves antiguas borradas y las demás
// claves (portal, ajenas) intactas, MonconUI.toggleTheme() pasa por tema-tremor.js
// y sin errores de página.
// Vista Mandante (retirada 2026-12-31): la pestaña trae además
// sessionStorage.moncon_mandante_view_v1='1'; al cargar no hay #mandanteViewToggle
// ni clase mandante-view, la clave se borra, ningún elemento lleva
// data-mandante-hide y en el portal la sección de módulos se ve.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', process.env.SITIO || '.');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FALSO = path.join(REPO, 'tests/e2e/firebase-falso');
const PAGINAS = (process.env.PAGS || fs.readdirSync(RAIZ).filter((f) => f.endsWith('.html')).sort().join(',')).split(',');
const ANTIGUAS = ['moncon_skin_v2', 'moncon_skin', 'moncon_tema_modo', 'moncon_theme'];
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const base = p.startsWith('/tests/') ? REPO : RAIZ;
  const f = path.join(base, p === '/' ? 'index.html' : p);
  if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const nav = await chromium.launch();
const PASADAS = [
  { nombre: 'sistema-claro', esperado: 'light', semilla: { moncon_skin_v2: 'hark', moncon_skin: 'hark', moncon_tema_modo: 'oscuro', moncon_theme: 'dark' } },
  { nombre: 'eleccion-oscuro', esperado: 'dark', semilla: { moncon_skin_v2: 'industrial', moncon_skin: 'industrial', moncon_tema_modo: 'claro', moncon_theme: 'light', moncon_tremor_tema: 'dark' } }
];
const fallas = [];
let casos = 0;
for (const pasada of PASADAS) {
  for (const pagina of PAGINAS) {
    casos++;
    const ctx = await nav.newContext({ serviceWorkers: 'block', colorScheme: 'light', viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(([datos, semilla]) => {
      globalThis.__monconDatos = datos; globalThis.__monconEscrituras = [];
      try {
        // Solo en la primera carga del contexto: así se ve si tema-tremor.js las borró.
        if (!sessionStorage.getItem('__sembrado')) {
          sessionStorage.setItem('__sembrado', '1');
          localStorage.setItem('moncon_recorrido_portal_v1', '1');
          localStorage.setItem('moncon_prueba_ajena', 'queda');
          for (const [k, v] of Object.entries(semilla)) localStorage.setItem(k, v);
          sessionStorage.setItem('moncon_mandante_view_v1', '1');
        }
      } catch (_) {}
    }, [DATOS_PRUEBA, pasada.semilla]);
    await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
      const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
      route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8').replace(/from '\.\/estado\.js'/g, `from '${BASE}tests/e2e/firebase-falso/estado.js'`) });
    });
    await ctx.route(/firebaseio\.com|googleapis\.com\/identitytoolkit|workers\.dev|api\.github\.com/, (r) => r.abort());
    const page = await ctx.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 160)));
    await page.goto(BASE + pagina, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const r = await page.evaluate((antiguas) => {
      const html = document.documentElement;
      const hojas = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.getAttribute('href') || '');
      return {
        ui: html.getAttribute('data-ui'),
        skin: html.hasAttribute('data-skin'),
        dark: html.classList.contains('dark'),
        dataTheme: html.getAttribute('data-theme'),
        headerBg: getComputedStyle(html).getPropertyValue('--mp-header-bg').trim(),
        tremorCss: hojas.some((h) => h.includes('css/tremor.css') || /assets\/.*\.css/.test(h)),
        hojasViejas: hojas.filter((h) => /theme\.css|skin|tema-dia|vendor\/hark|tarjetas/.test(h)),
        viejos: ['#themeToggle', '.moncon-modules-skin-toggle', '#diaModoSelect'].filter((s) => document.querySelector(s)),
        toggle: Boolean(document.getElementById('tremorTemaToggle')),
        restantes: antiguas.filter((k) => localStorage.getItem(k) !== null),
        portal: localStorage.getItem('moncon_recorrido_portal_v1'),
        ajena: localStorage.getItem('moncon_prueba_ajena'),
        tremor: localStorage.getItem('moncon_tremor_tema'),
        mandante: {
          boton: Boolean(document.getElementById('mandanteViewToggle')),
          clase: html.classList.contains('mandante-view'),
          clave: sessionStorage.getItem('moncon_mandante_view_v1'),
          atributos: document.querySelectorAll('[data-mandante-hide]').length,
          modulos: (() => { const m = document.querySelector('section[aria-labelledby="trModulosTitulo"]'); return m ? m.getClientRects().length > 0 && getComputedStyle(m).visibility !== 'hidden' : null; })()
        }
      };
    }, ANTIGUAS);
    const mal = [];
    if (r.ui !== 'tremor') mal.push(`data-ui=${r.ui}`);
    if (r.skin) mal.push('queda data-skin');
    if (r.dark !== (pasada.esperado === 'dark') || r.dataTheme !== pasada.esperado) mal.push(`tema ${r.dataTheme}/${r.dark ? 'dark' : 'light'} ≠ ${pasada.esperado}`);
    if (!r.headerBg || !r.tremorCss) mal.push('css/tremor.css sin aplicar');
    if (r.hojasViejas.length) mal.push(`hojas antiguas: ${r.hojasViejas.join(', ')}`);
    if (r.viejos.length) mal.push(`selectores antiguos en el DOM: ${r.viejos.join(', ')}`);
    if (!r.toggle) mal.push('falta #tremorTemaToggle');
    if (r.restantes.length) mal.push(`claves antiguas sin borrar: ${r.restantes.join(', ')}`);
    if (r.portal !== '1' || r.ajena !== 'queda') mal.push('se borró una clave que no era de la apariencia anterior');
    if (pasada.esperado === 'dark' && r.tremor !== 'dark') mal.push('se perdió la elección Tremor');
    if (r.mandante.boton || r.mandante.clase) mal.push('queda la Vista Mandante (botón o clase mandante-view)');
    if (r.mandante.clave !== null) mal.push('no se borró moncon_mandante_view_v1');
    if (r.mandante.atributos) mal.push(`${r.mandante.atributos} elemento(s) con data-mandante-hide`);
    if (pagina === 'index.html' && r.mandante.modulos !== true) mal.push('la sección de módulos del portal no se ve');
    // MonconUI.toggleTheme() (ui.js) delega en tema-tremor.js: cambia .dark, guarda moncon_tremor_tema y no escribe moncon_theme.
    const t = await page.evaluate(() => {
      if (!window.MonconUI || typeof window.MonconUI.toggleTheme !== 'function') return null;
      const antes = document.documentElement.classList.contains('dark');
      const valor = window.MonconUI.toggleTheme();
      return { antes, despues: document.documentElement.classList.contains('dark'), valor, guardado: localStorage.getItem('moncon_tremor_tema'), viejo: localStorage.getItem('moncon_theme') };
    });
    if (t && (t.despues === t.antes || t.valor !== (t.despues ? 'dark' : 'light') || t.guardado !== t.valor || t.viejo !== null)) mal.push(`MonconUI.toggleTheme: ${JSON.stringify(t)}`);
    if (errores.length) mal.push(`errores de página: ${errores.join(' | ')}`);
    console.log(`${mal.length ? '✗' : '✓'} ${pagina} [${pasada.nombre}]${mal.length ? ' ' + mal.join('; ') : ''}`);
    if (mal.length) fallas.push(`${pagina} [${pasada.nombre}]`);
    await ctx.close();
  }
}
await nav.close();
srv.close();
console.log(`\n${casos - fallas.length} de ${casos} cargas en Tremor con las claves antiguas borradas.`);
process.exit(fallas.length ? 1 : 0);
