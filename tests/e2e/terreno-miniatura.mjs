// ============================================================================
// terreno-miniatura.mjs — Sin nube (Cloudinary inalcanzable) Terreno NO guarda
// Base64 en la RTDB: cada adjunto va «pendiente» (sin URL) y el original queda
// en IndexedDB hasta que vuelva la conexión (antes iba una miniatura ≤ 30 KB).
// ----------------------------------------------------------------------------
// Abre terreno.html con el Firebase falso, guarda en la cola un reporte con una
// foto grande (ruido, ~1-2 MB) y un video con portada, lo sincroniza y revisa:
// ninguna escritura lleva data:image, el original sigue en el teléfono
// (conservado) y la vista completa lo encuentra (blob:).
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
const nav = await chromium.launch();
const ctx = await nav.newContext({ serviceWorkers: 'block' });
await ctx.addInitScript((d) => { globalThis.__monconDatos = d; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); } catch { /* sin localStorage */ } }, DATOS_PRUEBA);
const estado = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');
await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
  const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
  const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
  route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
});
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)/, (r) => r.abort());
const page = await ctx.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e)));
await page.goto(BASE + 'terreno.html', { waitUntil: 'load' });
await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 20000 }).catch(() => {});
const html = fs.readFileSync(path.join(RAIZ, 'js/terreno.js'), 'utf8');
const vDb = html.match(/terreno-db\.js\?v=([\w-]+)/)[1];
const vSync = html.match(/terreno-sync\.js\?v=([\w-]+)/)[1];
const r = await page.evaluate(async ({ vDb, vSync }) => {
  const db = await import(`./js/terreno-db.js?v=${vDb}`);
  const sync = await import(`./js/terreno-sync.js?v=${vSync}`);
  // foto grande con ruido (no comprime fácil) y portada de video
  const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const img = x.createImageData(w, h); for (let i = 0; i < img.data.length; i++) img.data[i] = (Math.random() * 255) | 0; x.putImageData(img, 0, 0); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92)); };
  const foto = await lienzo(2000, 1500);
  const portada = await lienzo(640, 360);
  const video = new Blob([new Uint8Array(900 * 1024).map(() => (Math.random() * 255) | 0)], { type: 'video/mp4' });
  const id = 'T-miniatura-' + Date.now();
  await db.saveReportWithMedia({ id, status: 'offline', createdAt: Date.now(), equipo: 'MH2704', area: 'AREA 49', fecha: '2026-12-30', criticidad: 'ALERTA', descripcion: 'prueba miniatura' }, [
    { id: id + '-f', tipo: 'image', mimeType: 'image/jpeg', fileName: 'f.jpg', sizeBytes: foto.size, blob: foto },
    { id: id + '-v', tipo: 'video', mimeType: 'video/mp4', fileName: 'v.mp4', sizeBytes: video.size, durationSec: 8, blob: video, thumbBlob: portada }
  ]);
  const ok = await sync.syncSingleReport(id);
  const esc = (globalThis.__monconEscrituras || []).find((e) => e.op === 'set' && String(e.path).startsWith('moncon_hallazgos_v4/'));
  const rep = await db.getReport(id);
  const locales = await db.getMediaByReport(id);
  return {
    ok, fotoBytes: foto.size,
    payloadBytes: esc ? new TextEncoder().encode(JSON.stringify(esc.valor)).length : -1,
    adjuntos: esc ? esc.valor.adjuntos.map((a) => ({ id: a.id, tipo: a.tipo, tipoOriginal: a.tipoOriginal, largo: (a.url || '').length, thumb: (a.thumbUrl || '').length, local: a.originalLocal, pendiente: a.pendiente })) : [],
    conBase64: (globalThis.__monconEscrituras || []).filter((e) => /data:image|;base64,/.test(JSON.stringify(e.valor || null))).map((e) => e.op + ' ' + e.path),
    foto: esc ? (esc.valor.foto || '').length : -1,
    status: rep && rep.status, originalesLocales: rep && rep.originalesLocales,
    locales: locales.map((m) => ({ id: m.id, conservado: m.conservado, nodo: m.nodo, bytes: m.blob && m.blob.size }))
  };
}, { vDb, vSync });
// vista completa: el original local se encuentra por id
const vOrig = fs.readFileSync(path.join(RAIZ, 'js/hallazgos.js'), 'utf8').match(/terreno-originales\.js\?v=([\w-]+)/)[1];
const vista = await page.evaluate(async ({ vOrig, ids }) => {
  const m = await import(`./js/terreno-originales.js?v=${vOrig}`);
  const urls = [];
  for (const id of ids) urls.push(await m.urlOriginalLocal({ id, originalLocal: true }));
  const otro = await m.srcCompleto({ id: 'no-existe', originalLocal: true, url: 'data:image/jpeg;base64,MINI' });
  return { urls: urls.map((u) => u.slice(0, 5)), otro };
}, { vOrig, ids: r.adjuntos.map((a) => a.id) });
await nav.close(); srv.close();

console.log(JSON.stringify(r, null, 1));
console.log('vista completa', JSON.stringify(vista));
const fallas = [];
if (!r.ok || r.status !== 'sent') fallas.push('el reporte no quedó enviado');
if (r.adjuntos.length !== 2) fallas.push(`se esperaban 2 adjuntos, hay ${r.adjuntos.length}`);
for (const a of r.adjuntos) {
  if (a.largo || a.thumb) fallas.push(`${a.id}: sin nube no debe llevar url/thumbUrl (lleva ${a.largo}/${a.thumb} B)`);
  if (a.local !== true || a.pendiente !== true) fallas.push(`${a.id}: sin marca originalLocal/pendiente`);
}
if (r.foto) fallas.push(`portada de ${r.foto} B (debe quedar vacía)`);
for (const e of r.conBase64) fallas.push('escritura con Base64: ' + e);
if (r.payloadBytes > 2500) fallas.push(`el registro pesa ${r.payloadBytes} B`);
if (r.originalesLocales !== 2 || r.locales.length !== 2 || !r.locales.every((m) => m.conservado && m.nodo === 'moncon_hallazgos_v4' && m.bytes > 0)) fallas.push('los originales no quedaron en IndexedDB');
if (!vista.urls.every((u) => u === 'blob:')) fallas.push('la vista completa no encontró el original local');
if (vista.otro !== 'data:image/jpeg;base64,MINI') fallas.push('sin original local debe quedar la miniatura');
if (errores.length) fallas.push('errores de página: ' + errores.join(' | '));
for (const f of fallas) console.log('✗', f);
if (fallas.length) process.exit(1);
console.log(`OK: foto de ${Math.round(r.fotoBytes / 1024)} KB → registro RTDB de ${r.payloadBytes} B sin Base64; originales en el teléfono hasta que vuelva la conexión.`);
