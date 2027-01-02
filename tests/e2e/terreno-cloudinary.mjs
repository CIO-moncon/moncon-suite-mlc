// ============================================================================
// terreno-cloudinary.mjs — Con Cloudinary configurado, Terreno sube el original
// y la RTDB guarda solo la URL (sin Base64); los originales que quedaron en el
// teléfono suben después y se parcha el registro.
// ----------------------------------------------------------------------------
// Cloudinary simulado (api.cloudinary.com interceptado; nada real se sube):
// 1) reporte con foto + video → adjuntos con secure_url, portada https, campos
//    upload_preset/folder sin public_id, IndexedDB liberado;
// 2) Cloudinary caído → miniatura ≤ 30 KB + original local; vuelve → se sube,
//    se parcha url/thumbUrl/foto y se borra la copia local;
// 3) mide cuánto pesa una foto de planta (assets/login-industrial.jpg) con la
//    compresión real de Terreno (1024 px, 0,70).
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
const subidas = [];
let cloudinaryCaido = false;
await ctx.route(/^https:\/\/api\.cloudinary\.com\//, async (route) => {
  const req = route.request();
  const cuerpo = req.postDataBuffer() ? req.postDataBuffer().toString('latin1') : '';
  const campo = (n) => { const m = cuerpo.match(new RegExp(`name="${n}"\\r\\n\\r\\n([^\\r]*)`)); return m ? m[1] : null; };
  const tipo = req.url().endsWith('/video/upload') ? 'video' : 'image';
  subidas.push({ url: req.url(), preset: campo('upload_preset'), folder: campo('folder'), publicId: campo('public_id'), apiKey: campo('api_key'), bytes: cuerpo.length, caido: cloudinaryCaido });
  if (cloudinaryCaido) return route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"error":{"message":"caido"}}' });
  const n = subidas.length;
  const ext = tipo === 'video' ? 'mp4' : 'jpg';
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ secure_url: `https://res.cloudinary.com/bdxmtmit/${tipo}/upload/v17986${n}/cpf_terreno_hallazgos/prueba${n}.${ext}`, asset_folder: 'cpf_terreno_hallazgos' }) });
});
await ctx.exposeFunction('__cloudinaryCaido', (v) => { cloudinaryCaido = Boolean(v); });
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)(?!api\.cloudinary\.com)/, (r) => r.abort());
const page = await ctx.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e)));
await page.goto(BASE + 'terreno.html', { waitUntil: 'load' });
await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending'), null, { timeout: 20000 }).catch(() => {});
const jsTerreno = fs.readFileSync(path.join(RAIZ, 'js/terreno.js'), 'utf8');
const vDb = jsTerreno.match(/terreno-db\.js\?v=([\w-]+)/)[1];
const vSync = jsTerreno.match(/terreno-sync\.js\?v=([\w-]+)/)[1];
const vMedia = jsTerreno.match(/terreno-media\.js\?v=([\w-]+)/)[1];
const r = await page.evaluate(async ({ vDb, vSync, vMedia }) => {
  const db = await import(`./js/terreno-db.js?v=${vDb}`);
  const sync = await import(`./js/terreno-sync.js?v=${vSync}`);
  const media = await import(`./js/terreno-media.js?v=${vMedia}`);
  const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const img = x.createImageData(w, h); for (let i = 0; i < img.data.length; i++) img.data[i] = (Math.random() * 255) | 0; x.putImageData(img, 0, 0); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92)); };
  // copia profunda: el Firebase falso parcha en el mismo objeto que registró
  const escrituras = () => JSON.parse(JSON.stringify(globalThis.__monconEscrituras || []));
  const resumen = (v) => (v.adjuntos || []).map((a) => ({ id: a.id, tipo: a.tipo, url: a.url, thumbUrl: a.thumbUrl, local: a.originalLocal === true, largo: (a.url || '').length }));
  // 1) Cloudinary disponible
  const foto = await lienzo(1024, 768);
  const portada = await lienzo(640, 360);
  const video = new Blob([new Uint8Array(300 * 1024).map(() => (Math.random() * 255) | 0)], { type: 'video/mp4' });
  const id1 = 'T-cld-' + Date.now();
  await db.saveReportWithMedia({ id: id1, status: 'offline', createdAt: Date.now(), equipo: 'MH2704', area: 'AREA 49', fecha: '2026-12-30', criticidad: 'ALERTA', descripcion: 'prueba cloudinary' }, [
    { id: id1 + '-f', tipo: 'image', mimeType: 'image/jpeg', fileName: 'f.jpg', sizeBytes: foto.size, blob: foto },
    { id: id1 + '-v', tipo: 'video', mimeType: 'video/mp4', fileName: 'v.mp4', sizeBytes: video.size, durationSec: 8, blob: video, thumbBlob: portada }
  ]);
  const ok1 = await sync.syncSingleReport(id1);
  const e1 = escrituras().find((e) => e.op === 'set' && e.path === `moncon_hallazgos_v4/${id1}`);
  const rep1 = await db.getReport(id1);
  const loc1 = await db.getMediaByReport(id1);
  // 2) Cloudinary caído → miniatura + original local; luego vuelve
  await globalThis.__cloudinaryCaido(true);
  const id2 = 'T-cld2-' + Date.now();
  const foto2 = await lienzo(1024, 768);
  await db.saveReportWithMedia({ id: id2, status: 'offline', createdAt: Date.now(), equipo: 'MH2704', area: 'AREA 49', fecha: '2026-12-30', criticidad: 'ALERTA', descripcion: 'prueba caida' }, [
    { id: id2 + '-f', tipo: 'image', mimeType: 'image/jpeg', fileName: 'f2.jpg', sizeBytes: foto2.size, blob: foto2 }
  ]);
  const ok2 = await sync.syncSingleReport(id2);
  const e2 = escrituras().find((e) => e.op === 'set' && e.path === `moncon_hallazgos_v4/${id2}`);
  const rep2 = await db.getReport(id2);
  await globalThis.__cloudinaryCaido(false);
  const subidos = await sync.subirOriginalesPendientes();
  const parche = escrituras().filter((e) => e.op === 'update' && e.path === `moncon_hallazgos_v4/${id2}`).pop();
  const rep2b = await db.getReport(id2);
  const loc2 = await db.getMediaByReport(id2);
  // 3) foto de planta real con la compresión de Terreno
  const real = await (await fetch('./assets/login-industrial.jpg')).blob();
  const p = await media.processImageFile(new File([real], 'planta.jpg', { type: 'image/jpeg' }));
  const dim = await createImageBitmap(p.blob);
  return {
    ok1, status1: rep1 && rep1.status, adj1: e1 ? resumen(e1.valor) : [], foto1: e1 ? e1.valor.foto : null,
    bytes1: e1 ? new TextEncoder().encode(JSON.stringify(e1.valor)).length : -1, locales1: loc1.length,
    ok2, adj2: e2 ? resumen(e2.valor) : [], foto2: e2 ? (e2.valor.foto || '').slice(0, 23) : null, orig2: rep2 && rep2.originalesLocales,
    subidos, parche: parche ? parche.valor : null, orig2b: rep2b && rep2b.originalesLocales, locales2: loc2.length,
    medida: { kb: Math.round(p.blob.size / 102.4) / 10, ancho: dim.width, alto: dim.height, original: Math.round(real.size / 1024) },
    conBase64: escrituras().filter((e) => /data:image|;base64,/.test(JSON.stringify(e.valor || null))).map((e) => e.op + ' ' + e.path)
  };
}, { vDb, vSync, vMedia });
await nav.close(); srv.close();

console.log(JSON.stringify({ r, subidas }, null, 1));
const fallas = [];
const CLD = /^https:\/\/res\.cloudinary\.com\/bdxmtmit\//;
if (!r.ok1 || r.status1 !== 'sent') fallas.push('1: el reporte no quedó enviado');
if (r.adj1.length !== 2) fallas.push(`1: se esperaban 2 adjuntos, hay ${r.adj1.length}`);
const [f1, v1] = r.adj1;
const W400 = /^https:\/\/res\.cloudinary\.com\/bdxmtmit\/image\/upload\/w_400,c_limit,q_auto,f_auto\//;
if (!f1 || !CLD.test(f1.url) || !W400.test(f1.thumbUrl || '') || f1.thumbUrl.replace('w_400,c_limit,q_auto,f_auto/', '') !== f1.url || f1.local) fallas.push('1: la foto no quedó con la secure_url de Cloudinary y su miniatura w_400 por URL');
if (!v1 || !/\/video\/upload\/.+\.mp4$/.test(v1.url) || !/\/video\/upload\/so_0,w_400,c_limit,q_auto\/.+\.jpg$/.test(v1.thumbUrl || '')) fallas.push('1: el video no quedó con su URL y portada de Cloudinary');
if (!W400.test(r.foto1 || '')) fallas.push('1: la portada del hallazgo no es la miniatura w_400 de Cloudinary');
if (r.bytes1 > 4096 || /data:/.test(JSON.stringify(r.adj1))) fallas.push(`1: el registro RTDB pesa ${r.bytes1} B o lleva Base64`);
if (r.locales1 !== 0) fallas.push('1: la copia local no se liberó tras subir a la nube');
const reales = subidas.filter((s) => !s.caido);
if (!subidas.length || subidas.some((s) => s.preset !== 'moncon-terreno' || s.folder !== 'cpf_terreno_hallazgos' || s.publicId !== null || s.apiKey !== null)) fallas.push('campos de subida: preset/carpeta mal o se envió public_id/api_key');
if (!reales.some((s) => s.url.endsWith('/video/upload')) || !reales.some((s) => s.url.endsWith('/image/upload'))) fallas.push('no se usaron los endpoints image y video');
if (!r.ok2 || r.adj2.length !== 1 || !r.adj2[0].local || r.adj2[0].largo !== 0 || r.foto2 !== '' || r.orig2 !== 1) fallas.push('2: con Cloudinary caído no quedó el adjunto pendiente (sin URL ni Base64) + original local');
const pa = r.parche || {};
if (r.subidos !== 1 || !CLD.test(pa['adjuntos/0/url'] || '') || !W400.test(pa['adjuntos/0/thumbUrl'] || '') || pa.foto !== pa['adjuntos/0/thumbUrl'] || pa['adjuntos/0/originalLocal'] !== null || pa['adjuntos/0/pendiente'] !== null) fallas.push('2: el original pendiente no se subió ni se parchó url/thumbUrl/foto');
for (const e of r.conBase64 || []) fallas.push('escritura con Base64: ' + e);
if (r.orig2b !== 0 || r.locales2 !== 0) fallas.push('2: la copia local del original no se borró tras subirla');
if (Math.max(r.medida.ancho, r.medida.alto) !== 1024) fallas.push(`3: la foto comprimida mide ${r.medida.ancho}×${r.medida.alto} (esperado lado mayor 1024)`);
if (errores.length) fallas.push('errores de página: ' + errores.join(' | '));
for (const f of fallas) console.log('✗', f);
if (fallas.length) process.exit(1);
console.log(`OK: con Cloudinary la RTDB guarda ${r.bytes1} B por hallazgo (solo URLs); foto de planta ${r.medida.original} KB → ${r.medida.kb} KB a ${r.medida.ancho}×${r.medida.alto}.`);
