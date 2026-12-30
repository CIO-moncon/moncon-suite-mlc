// ============================================================================
// hallazgos-cloudinary.mjs — Panel liviano: con originales en Cloudinary, las
// listas y tarjetas de Hallazgos y Seguridad piden la miniatura w_400 (q_auto,
// f_auto) y el visor pide w_1600; nunca el archivo original completo.
// res.cloudinary.com simulado (sirve un JPEG chico); nada real se descarga.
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
const hoy = new Date().toISOString().slice(0, 10);
const CLD = (n) => `https://res.cloudinary.com/bdxmtmit/image/upload/v1798624633/cpf_terreno_hallazgos/foto${n}.jpg`;
const adj = (n) => ({ id: 'a' + n, tipo: 'image', url: CLD(n), thumbUrl: CLD(n), mimeType: 'image/jpeg' });
const datos = {
  ...DATOS_PRUEBA,
  moncon_hallazgos_v4: { 'H-CLD': { id: 'H-CLD', equipo: 'MH2704', area: 'AREA 52', componente: 'Motor', tecnica: 'VIBRACION', severidad: 'ALTA', criticidad: 'ALERTA', estado: 'ACTIVO', fecha: hoy, fechaDeteccion: hoy, descripcion: 'foto en Cloudinary', foto: CLD(1), adjuntos: [adj(1), adj(2)], media: [adj(1), adj(2)] } },
  moncon_seguridad_v1: { 'S-CLD': { id: 'S-CLD', tipoReporte: 'SEGURIDAD', riesgo: 'ALTO', tipoCondicion: 'Baranda suelta', area: 'AREA 52', fecha: hoy, estado: 'ABIERTO', descripcion: 'x', foto: CLD(3), adjuntos: [adj(3)], media: [adj(3)] } }
};
// JPEG 8×8 gris (válido) para responder a res.cloudinary.com
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAAIAAgBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const nav = await chromium.launch();
const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
await ctx.addInitScript((d) => { globalThis.__monconDatos = d; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch { /* sin localStorage */ } }, datos);
const estado = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');
await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
  const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
  const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
  route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
});
const pedidos = [];
await ctx.route(/^https:\/\/res\.cloudinary\.com\//, (route) => { pedidos.push(route.request().url()); route.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'Access-Control-Allow-Origin': '*' }, body: JPEG }); });
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)(?!res\.cloudinary\.com)/, (r) => r.abort());
const page = await ctx.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e)));
await page.goto(BASE + 'hallazgos.html', { waitUntil: 'load' });
await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 20000 }).catch(() => {});
await page.waitForFunction(() => typeof window.openPhotoViewer === 'function', null, { timeout: 20000 });
await page.waitForTimeout(2500);
// todas las vistas con imágenes: se fuerzan visibles para que el navegador pida cada <img>
const imgs = await page.evaluate(() => {
  document.querySelectorAll('.hidden').forEach((el) => { if (!el.closest('[role="dialog"], .fixed')) el.classList.remove('hidden'); });
  document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
  return [...document.querySelectorAll('img')].map((i) => i.getAttribute('src') || '').filter((s) => s.includes('res.cloudinary.com'));
});
await page.waitForTimeout(800);
const enListas = pedidos.slice();
await page.evaluate(() => window.openPhotoViewer('H-CLD'));
await page.waitForTimeout(800);
const visor = pedidos.slice(enListas.length);
const visorSrc = await page.evaluate(() => [...document.querySelectorAll('img')].map((i) => i.currentSrc || i.src).filter((s) => s.includes('w_1600')));
await nav.close(); srv.close();

console.log(JSON.stringify({ imgs, enListas, visor, visorSrc }, null, 1));
const fallas = [];
const MINI = '/upload/w_400,c_limit,q_auto,f_auto/';
if (!imgs.some((s) => s.includes('foto1') || s.includes('foto2'))) fallas.push('la lista de Hallazgos no muestra la foto de Cloudinary');
if (!imgs.some((s) => s.includes('foto3'))) fallas.push('la bandeja de Seguridad no muestra la foto de Cloudinary');
for (const s of imgs) if (!s.includes(MINI)) fallas.push(`<img> sin miniatura w_400: ${s}`);
for (const u of enListas) if (!u.includes(MINI)) fallas.push(`la lista pidió algo que no es la miniatura: ${u}`);
if (!enListas.length) fallas.push('no se pidió ninguna miniatura a Cloudinary');
if (!visor.length || !visor.every((u) => u.includes('/upload/w_1600,c_limit,q_auto/'))) fallas.push(`el visor no pidió w_1600: ${visor.join(' ')}`);
if (errores.length) fallas.push('errores de página: ' + errores.join(' | '));
for (const f of fallas) console.log('✗', f);
if (fallas.length) process.exit(1);
console.log(`OK: ${imgs.length} miniatura(s) w_400 en listas/tarjetas (${enListas.length} pedidos) y visor w_1600 (${visor.length}); ningún original completo.`);
