// ============================================================================
// contraste-claro.mjs — Textos clave ≥ 4,5:1 en tema claro (skins Hark e Industrial)
// ----------------------------------------------------------------------------
// Regresión de la auditoría del 26-12-2026 (M4/M5): mide en Chromium el color
// calculado de cada texto contra el fondo sólido de sus ancestros y falla si
// queda bajo AA. Los casos son los que estaban rotos: héroe y franja del portal
// en Hark, pestañas activas de la biblioteca, "Salir" del encabezado y grises
// secundarios de Tailwind en Industrial.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';
import { DATOS_RESULTADOS, servirChartLocal, prepararResultados } from './resultados-vista.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FALSO = path.join(RAIZ, 'tests/e2e/firebase-falso');
// [página, skin, selector CSS o texto exacto ("txt:…"), modo]
// modo 'resultados' (roadmap fase 4): datos con resultados a la vista y la
// página preparada (forma de onda sintética; «por qué», anomalía y triaxial).
const CASOS = [
  ['index.html', 'hark', '#sapKpiPeriodLabel'],
  ['index.html', 'hark', 'txt:Panel de control ejecutivo'],
  ['index.html', 'hark', '#portalTriageBar > span'],
  ['index.html', 'hark', '#triageCriticos'],
  ['index.html', 'hark', '#triageSap'],
  ['index.html', 'hark', 'txt:Fallas evitadas:'],
  ['biblioteca.html', 'hark', '.tab-btn.active'],
  ['biblioteca.html', 'hark', '.filter-btn.active'],
  ['biblioteca.html', 'industrial', '.tab-btn.active'],
  ['biblioteca.html', 'industrial', '#authLogout'],
  ['biblioteca.html', 'industrial', 'txt:Volver al portal principal'],
  ['ciclos.html', 'industrial', 'txt:Últimas 10 semanas'],
  ['mediciones-tag.html', 'industrial', 'txt:Marcar como nueva línea base (reinicia comparación Δ vs. anterior)'],
  ['index.html', 'industrial', 'txt:Fallas evitadas:'],
  ['centro-operaciones.html?mh=MH2704', 'hark', '#coSaludFactores li span.text-slate-600', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'hark', '#coDecisionFactores li span:last-child', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'hark', '#coAnomaliaText', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'hark', '#coSaludFactores li span.mono', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'hark', '#coDecisionFactores .mp-chip', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'industrial', '#coDecisionFactores .mp-chip', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'hark', '#coDecisionFactores .mp-chip--warn', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'industrial', '#coDecisionFactores .mp-chip--warn', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'hark', '#coTriaxialResumen', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'industrial', '#coSaludFactores li span.text-slate-600', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'industrial', '#coAnomaliaText', 'resultados'],
  ['centro-operaciones.html?mh=MH2704', 'industrial', '#coTriaxialResumen', 'resultados'],
  ['espectros-ia.html', 'hark', '#foMetricas dt', 'resultados'],
  ['espectros-ia.html', 'hark', '#foBandaInfo', 'resultados'],
  ['espectros-ia.html', 'hark', '#foDiagnostico p', 'resultados'],
  ['espectros-ia.html', 'hark', '#foRendimiento', 'resultados'],
  ['espectros-ia.html', 'industrial', '#foBandaInfo', 'resultados'],
  ['espectros-ia.html', 'industrial', '#foRendimiento', 'resultados']
];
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
const grupos = new Map();
for (const c of CASOS) { const k = `${c[0]}|${c[1]}|${c[3] || ''}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(c[2]); }
for (const [k, objetivos] of grupos) {
  const [pagina, skin, modo] = k.split('|');
  const conResultados = modo === 'resultados';
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([datos, s]) => {
    globalThis.__monconDatos = datos; globalThis.__monconEscrituras = [];
    try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tema_modo', 'claro'); localStorage.setItem('moncon_skin_v2', s); } catch (_) {}
  }, [conResultados ? DATOS_RESULTADOS : DATOS_PRUEBA, skin]);
  if (conResultados) await servirChartLocal(ctx);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8').replace(/from '\.\/estado\.js'/g, `from '${BASE}tests/e2e/firebase-falso/estado.js'`) });
  });
  await ctx.route(/firebaseio\.com|googleapis\.com\/identitytoolkit|workers\.dev|api\.github\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(BASE + pagina, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const previos = conResultados ? await prepararResultados(page, pagina) : [];
  for (const p of previos) { console.log(`✗ ${pagina} [${skin}] ${p}`); fallas.push(p); }
  const res = await page.evaluate((objs) => {
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const mezcla = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
    const fondo = (el) => {
      const capas = []; let e = el;
      while (e) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { capas.push(c); if (c.a >= 0.99) break; } e = e.parentElement; }
      let base = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = capas.length - 1; i >= 0; i--) base = mezcla(capas[i], base);
      return base;
    };
    const buscar = (o) => {
      if (!o.startsWith('txt:')) return document.querySelector(o);
      const t = o.slice(4);
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) if (w.currentNode.textContent.trim() === t) return w.currentNode.parentElement;
      return null;
    };
    return objs.map((o) => {
      const el = buscar(o);
      if (!el) return { o, error: 'no encontrado' };
      const cs = getComputedStyle(el);
      const bg = fondo(el);
      const fg = mezcla({ ...parse(cs.color), a: parse(cs.color).a * Number(cs.opacity) }, bg);
      const L1 = lum(fg), L2 = lum(bg);
      return { o, ratio: Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100, color: cs.color };
    });
  }, objetivos);
  for (const r of res) {
    const ok = !r.error && r.ratio >= 4.5;
    console.log(`${ok ? '✓' : '✗'} ${pagina} [${skin}] ${r.o}: ${r.error || `${r.ratio}:1 (${r.color})`}`);
    if (!ok) fallas.push(r.o);
  }
  await ctx.close();
}
await nav.close();
srv.close();
console.log(`\n${Math.max(0, CASOS.length - fallas.length)} de ${CASOS.length} textos con contraste AA en tema claro.`);
process.exit(fallas.length ? 1 : 0);
