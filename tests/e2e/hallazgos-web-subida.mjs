// ============================================================================
// hallazgos-web-subida.mjs — Hallazgo creado desde la web (hallazgos.html):
// 1) con Cloudinary → la RTDB guarda la secure_url, sin Base64;
// 2) Cloudinary caído y Storage sin respuesta → solo miniatura ≤ 30 KB (antes
//    se guardaba la foto completa en Base64, ~140 KB).
// api.cloudinary.com simulado; nada real se sube.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..', process.env.SITIO || '.');
const FALSO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firebase-falso');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(RAIZ, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const FOTO = fs.readFileSync(path.join(RAIZ, 'assets/login-industrial.jpg'));
const estado = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');
const nav = await chromium.launch();

async function crearHallazgo(caido) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript((d) => { globalThis.__monconDatos = d; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch { /* sin localStorage */ } }, DATOS_PRUEBA);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  const subidas = [];
  await ctx.route(/^https:\/\/api\.cloudinary\.com\//, (route) => {
    const cuerpo = (route.request().postDataBuffer() || Buffer.alloc(0)).toString('latin1');
    subidas.push({ url: route.request().url(), preset: /name="upload_preset"\r\n\r\nmoncon-terreno\r\n/.test(cuerpo), publicId: /name="public_id"/.test(cuerpo) });
    if (caido) return route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ secure_url: 'https://res.cloudinary.com/bdxmtmit/image/upload/v1/cpf_terreno_hallazgos/web1.jpg' }) });
  });
  await ctx.route(/^https:\/\/res\.cloudinary\.com\//, (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'Access-Control-Allow-Origin': '*' }, body: FOTO }));
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)(?!api\.cloudinary\.com)(?!res\.cloudinary\.com)/, (r) => r.abort());
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(BASE + 'hallazgos.html', { waitUntil: 'load' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => typeof window.saveFinding === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { if (window.MonconUI) window.MonconUI.isEditMode = () => true; window.openNewFindingModal(); });
  await page.setInputFiles('#fPhotoInput', { name: 'planta.jpg', mimeType: 'image/jpeg', buffer: FOTO });
  await page.waitForFunction(() => document.querySelectorAll('#fMediaPreviewList img, #fMediaPreview img, [id^="fMedia"] img').length > 0, null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.fill('#fEquipo', 'MH2704');
  await page.fill('#fDescripcion', caido ? 'prueba web sin nube' : 'prueba web cloudinary');
  await page.evaluate(() => window.saveFinding());
  await page.waitForFunction(() => (globalThis.__monconEscrituras || []).some((e) => e.op === 'update' && e.path === 'moncon_hallazgos_v4' && Object.values(e.valor || {}).some((v) => v && /prueba web/.test(v.descripcion || ''))), null, { timeout: 40000 }).catch(() => {});
  const r = await page.evaluate(() => {
    const e = (globalThis.__monconEscrituras || []).filter((x) => x.op === 'update' && x.path === 'moncon_hallazgos_v4').pop();
    const reg = e ? Object.values(e.valor).find((v) => v && /prueba web/.test(v.descripcion || '')) : null;
    if (!reg) return null;
    return { foto: (reg.foto || '').slice(0, 60), fotoLargo: (reg.foto || '').length, adjuntos: (reg.adjuntos || []).map((a) => ({ url: (a.url || '').slice(0, 90), largo: (a.url || '').length, thumb: (a.thumbUrl || '').slice(0, 90), thumbLargo: (a.thumbUrl || '').length, soloMiniatura: a.soloMiniatura === true })), bytes: new TextEncoder().encode(JSON.stringify(reg)).length };
  });
  await ctx.close();
  return { r, subidas, errores };
}

const ok = await crearHallazgo(false);
const caido = await crearHallazgo(true);
await nav.close(); srv.close();
console.log(JSON.stringify({ ok, caido }, null, 1));
const fallas = [];
const a1 = ok.r && ok.r.adjuntos[0];
if (!a1 || !a1.url.startsWith('https://res.cloudinary.com/bdxmtmit/') || a1.thumb !== a1.url) fallas.push('1: el adjunto no quedó con la secure_url de Cloudinary');
if (!ok.r || !ok.r.foto.startsWith('https://res.cloudinary.com')) fallas.push('1: la portada no es la URL de Cloudinary');
if (!ok.r || ok.r.bytes > 3000) fallas.push(`1: el registro pesa ${ok.r && ok.r.bytes} B (¿Base64?)`);
if (!ok.subidas.length || !ok.subidas.every((s) => s.preset && !s.publicId)) fallas.push('1: subida sin preset o con public_id');
const a2 = caido.r && caido.r.adjuntos[0];
if (!a2 || !a2.soloMiniatura || a2.largo > 30 * 1024 || !a2.url.startsWith('data:image/jpeg;base64,') || a2.thumbLargo) fallas.push('2: sin nube no quedó solo una miniatura ≤ 30 KB');
if (!caido.r || caido.r.fotoLargo > 30 * 1024) fallas.push('2: portada > 30 KB');
for (const e of [...ok.errores, ...caido.errores]) fallas.push('error de página: ' + e);
for (const f of fallas) console.log('✗', f);
if (fallas.length) process.exit(1);
console.log(`OK: web con Cloudinary → registro de ${ok.r.bytes} B (solo URL); sin nube → miniatura de ${Math.round(a2.largo / 1024)} KB (antes Base64 completo).`);
