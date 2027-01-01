// ============================================================================
// fuera-grupo.mjs — Aviso informativo «Fuera de su grupo» en Mediciones TAG,
// en el navegador con el Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// 7 correas iguales (poleas cabeza/cola). MH9401 mide Motor M2A 3,1 mm/s con el
// grupo en ~1,4 → aviso con mediana, n y razón. MH9402 (normal) y MH9408 (bomba,
// sin grupo) → nada. El veredicto y el estado no cambian con o sin aviso; la
// página no escribe nada; a 390 px el aviso no desborda. Claro y oscuro con axe
// (contraste) sobre el aviso. Capturas en $CAPTURAS (si se define).
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..', process.env.SITIO || '.');
const FALSO = path.resolve(AQUI, 'firebase-falso');
const CAPTURAS = process.env.CAPTURAS || '';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

function registro(fecha, m2a, g3v = 0.8) {
  return {
    id: `r-${fecha}`,
    fecha,
    grupoIso: 'G2',
    sections: [
      {
        id: 'sec-pulleys',
        title: 'Registro vibraciones y temperaturas — pulleys / descansos',
        columns: [
          { key: 'item', group: '', label: 'N°', type: 'text' },
          { key: 'elemento', group: '', label: 'Elemento', type: 'text' },
          { key: 'laVib', group: 'L/A (Der)', label: 'mm/s', type: 'vib' },
          { key: 'lbVib', group: 'L/B (Izq)', label: 'mm/s', type: 'vib' },
          { key: 'aviso', group: '', label: 'Aviso SAP', type: 'aviso' }
        ],
        rows: [
          { item: '1', elemento: 'Cabeza', laVib: '0.9', lbVib: '0.8', aviso: '' },
          { item: '2', elemento: 'Cola', laVib: '0.7', lbVib: '0.6', aviso: '' }
        ]
      },
      {
        id: 'sec-points',
        title: 'Registro por puntos — motor y reductor',
        columns: [
          { key: 'componente', group: '', label: 'Componente', type: 'text' },
          { key: 'punto', group: '', label: 'Punto', type: 'text' },
          { key: 'vib', group: '', label: 'Valor global (mm/s)', type: 'vib' },
          { key: 'aviso', group: '', label: 'Aviso SAP', type: 'aviso' }
        ],
        rows: [
          { componente: 'Motor', punto: 'M2A', vib: String(m2a), aviso: '' },
          { componente: 'Reductor', punto: 'G3V', vib: String(g3v), aviso: '' }
        ]
      }
    ]
  };
}

const GRUPO = ['MH9401', 'MH9402', 'MH9403', 'MH9404', 'MH9405', 'MH9406', 'MH9407'];
function datos({ soloMh = '' } = {}) {
  const d = JSON.parse(JSON.stringify(DATOS_PRUEBA));
  d.activos_criticos = { ...d.activos_criticos };
  const tag = {};
  GRUPO.forEach((mh, i) => {
    d.activos_criticos[mh] = { mh, area: 'AREA 52', descripcion: `Correa transportadora ${mh.slice(2)}`, criticidad: 'NORMAL' };
    const base = 1.36 + i * 0.02;
    tag[mh] = { 'r-2025-10-06': registro('2025-10-06', base), 'r-2025-11-11': registro('2025-11-11', mh === 'MH9401' ? 3.1 : base) };
  });
  d.activos_criticos.MH9408 = { mh: 'MH9408', area: 'AREA 52', descripcion: 'Bomba centrífuga de pulpa 9408', criticidad: 'NORMAL' };
  tag.MH9408 = { 'r-2025-11-11': registro('2025-11-11', 3.4) };
  d.moncon_mediciones_tag_v1 = soloMh ? { [soloMh]: tag[soloMh] } : tag;
  return d;
}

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
const estado = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');

async function contexto(d, { ancho = 1366, tema = 'light' } = {}) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(([x, t]) => { globalThis.__monconDatos = x; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', t); } catch { /* sin storage */ } }, [d, tema]);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)/, (r) => r.abort());
  return ctx;
}
const fallas = [];
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); };

async function abrir(ctx, mh) {
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(`${BASE}mediciones-tag.html?mh=${mh}`, { waitUntil: 'load' });
  await page.waitForFunction((m) => document.getElementById('mtEquipoInput')?.value === m && /2025-11-11/.test(document.getElementById('mtFecha')?.value || ''), mh, { timeout: 25000 });
  return { page, errores };
}
const veredicto = (page) => page.evaluate(() => ['mtVerdictTitle', 'mtVerdictSub', 'mtVerdictBadge'].map((id) => (document.getElementById(id)?.textContent || '').trim()).join(' | '));
const avisoVisible = (page) => page.evaluate(() => { const el = document.getElementById('mtGrupoAviso'); return !!el && !el.classList.contains('hidden') && el.getBoundingClientRect().height > 0; });

// ---------------------------------------------------------------- 1) MH9401 marcado
let veredictoConGrupo = '';
for (const [ancho, tema] of [[1366, 'light'], [390, 'light'], [390, 'dark']]) {
  const ctx = await contexto(datos(), { ancho, tema });
  const { page, errores } = await abrir(ctx, 'MH9401');
  await page.waitForFunction(() => /Fuera de su grupo/.test(document.getElementById('mtGrupoAviso')?.textContent || ''), null, { timeout: 20000 }).catch(() => {});
  const txt = ((await page.textContent('#mtGrupoAviso').catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  const et = `${ancho} px ${tema}`;
  ok(await avisoVisible(page), `${et}: MH9401 muestra el aviso «Fuera de su grupo»`);
  ok(/Motor — M2A: 3,1 mm\/s, 2,17× la mediana del grupo \(1,43 mm\/s · n = 7\)/.test(txt), `${et}: punto, valor, razón, mediana y n (${txt.slice(0, 160)})`);
  ok(/Informativo/.test(txt) && /no cambia el estado ISO/.test(txt), `${et}: dice que es informativo`);
  ok(!/G3V|Cabeza|Cola/.test(txt.split('Comparado')[0]), `${et}: solo el punto fuera de su grupo`);
  if (ancho === 1366) veredictoConGrupo = await veredicto(page);
  if (ancho === 390) {
    const desborde = await page.evaluate(() => {
      const el = document.getElementById('mtGrupoAviso');
      const r = el.getBoundingClientRect();
      const hijos = [...el.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX === 'visible');
      return { derecha: r.right, ancho: document.documentElement.clientWidth, doc: document.documentElement.scrollWidth, hijos: hijos.length };
    });
    ok(desborde.derecha <= desborde.ancho + 0.5 && desborde.doc <= desborde.ancho + 1 && desborde.hijos === 0, `${et}: el aviso no desborda (${JSON.stringify(desborde)})`);
    await page.addScriptTag({ content: AXE });
    const axe = await page.evaluate(async () => {
      const r = await globalThis.axe.run('#mtGrupoAviso', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
      return r.violations.map((v) => `${v.id}(${v.nodes.length})`);
    });
    ok(axe.length === 0, `${et}: axe sin violaciones en el aviso ${axe.join(', ')}`);
    if (CAPTURAS) {
      fs.mkdirSync(CAPTURAS, { recursive: true });
      await page.locator('#mtGrupoAviso').scrollIntoViewIfNeeded();
      await page.locator('#mtGrupoAviso').screenshot({ path: path.join(CAPTURAS, `fuera-grupo-MH9401-390-${tema}.png`) });
    }
  }
  const escrituras = await page.evaluate(() => globalThis.__monconEscrituras.map((w) => `${w.op} ${w.path}`));
  ok(!escrituras.some((w) => /moncon_mediciones_tag_v1|activos_criticos/.test(w)), `${et}: no escribe mediciones ni catálogo (${escrituras.join(', ') || 'sin escrituras'})`);
  ok(errores.length === 0, `${et}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 2) mismo veredicto sin grupo
{
  const ctx = await contexto(datos({ soloMh: 'MH9401' }));
  const { page, errores } = await abrir(ctx, 'MH9401');
  await page.waitForTimeout(1500);
  ok(!(await avisoVisible(page)), 'sin equipos iguales cargados: no hay aviso');
  const sinGrupo = await veredicto(page);
  ok(sinGrupo === veredictoConGrupo && sinGrupo.length > 0, `el veredicto no cambia con el aviso («${sinGrupo}»)`);
  ok(errores.length === 0, `sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 3) normal y sin grupo válido
for (const mh of ['MH9402', 'MH9408']) {
  const ctx = await contexto(datos());
  const { page, errores } = await abrir(ctx, mh);
  await page.waitForTimeout(1500);
  ok(!(await avisoVisible(page)), `${mh}: no muestra aviso (${mh === 'MH9402' ? 'dentro de su grupo' : 'sin grupo válido'})`);
  ok(errores.length === 0, `${mh}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nfuera-grupo: todo OK');
