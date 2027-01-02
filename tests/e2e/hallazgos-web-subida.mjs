// ============================================================================
// hallazgos-web-subida.mjs — Hallazgo creado desde la web (hallazgos.html):
// 1) con Cloudinary → la RTDB guarda la secure_url, sin Base64;
// 2) Cloudinary caído y Storage sin respuesta → adjunto «pendiente» sin URL ni
//    Base64 (antes miniatura ≤ 30 KB y, más atrás, la foto completa ~140 KB); la
//    foto queda en IndexedDB y, al volver la conexión, se sube y se parcha solo la URL.
// Ninguna escritura a moncon_hallazgos_v4 puede llevar data:image.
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

async function crearHallazgo(caidoInicial) {
  let caido = caidoInicial;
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
    return { id: reg.id, foto: (reg.foto || '').slice(0, 90), fotoLargo: (reg.foto || '').length, adjuntos: (reg.adjuntos || []).map((a) => ({ id: a.id, url: (a.url || '').slice(0, 120), largo: (a.url || '').length, thumb: (a.thumbUrl || '').slice(0, 120), thumbLargo: (a.thumbUrl || '').length, pendiente: a.pendiente === true, local: a.originalLocal === true })), bytes: new TextEncoder().encode(JSON.stringify(reg)).length };
  });
  let cola = null;
  let parche = null;
  if (caidoInicial && r) {
    // la foto quedó en IndexedDB (cola WEB-<id>); vuelve la conexión → se sube y se parcha la URL
    cola = await page.evaluate(async (id) => {
      const src = [...document.querySelectorAll('script[type=module]')].map((x) => x.src).find((u) => /hallazgos\.js\?v=/.test(u));
      const h = await (await fetch(src)).text();
      const v = h.match(/terreno-db\.js\?v=([\w-]+)/)[1];
      const tdb = await import(`./js/terreno-db.js?v=${v}`);
      const rep = await tdb.getReport('WEB-' + id);
      const media = await tdb.getMediaByReport('WEB-' + id);
      return { rep: rep && { status: rep.status, originalesLocales: rep.originalesLocales, origen: rep.origen }, media: media.map((m) => ({ id: m.id, conservado: m.conservado, nodo: m.nodo, registroId: m.registroId, bytes: m.blob && m.blob.size })) };
    }, r.id);
    caido = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction((id) => (globalThis.__monconEscrituras || []).some((e) => e.op === 'update' && e.path === 'moncon_hallazgos_v4/' + id), r.id, { timeout: 30000 }).catch(() => {});
    parche = await page.evaluate((id) => { const e = (globalThis.__monconEscrituras || []).filter((x) => x.op === 'update' && x.path === 'moncon_hallazgos_v4/' + id).pop(); return e ? JSON.parse(JSON.stringify(e.valor)) : null; }, r.id);
  }
  // Ninguna escritura a hallazgos lleva Base64
  const conBase64 = await page.evaluate(() => (globalThis.__monconEscrituras || []).filter((e) => String(e.path).startsWith('moncon_hallazgos_v4') && /data:image|;base64,/.test(JSON.stringify(e.valor || null))).map((e) => e.op + ' ' + e.path));
  await ctx.close();
  return { r, subidas, errores, cola, parche, conBase64 };
}

const ok = await crearHallazgo(false);
const caido = await crearHallazgo(true);
await nav.close(); srv.close();
console.log(JSON.stringify({ ok, caido }, null, 1));
const fallas = [];
const a1 = ok.r && ok.r.adjuntos[0];
const W400 = /^https:\/\/res\.cloudinary\.com\/bdxmtmit\/image\/upload\/w_400,c_limit,q_auto,f_auto\//;
if (!a1 || !a1.url.startsWith('https://res.cloudinary.com/bdxmtmit/') || !W400.test(a1.thumb)) fallas.push('1: el adjunto no quedó con la secure_url de Cloudinary y su miniatura w_400');
if (!ok.r || !W400.test(ok.r.foto)) fallas.push('1: la portada no es la miniatura de Cloudinary');
if (!ok.r || ok.r.bytes > 3000) fallas.push(`1: el registro pesa ${ok.r && ok.r.bytes} B (¿Base64?)`);
if (!ok.subidas.length || !ok.subidas.every((s) => s.preset && !s.publicId)) fallas.push('1: subida sin preset o con public_id');
const a2 = caido.r && caido.r.adjuntos[0];
if (!a2 || !a2.pendiente || !a2.local || a2.largo || a2.thumbLargo) fallas.push('2: sin nube el adjunto no quedó «pendiente» sin URL');
if (!caido.r || caido.r.fotoLargo) fallas.push('2: sin nube la portada debe quedar vacía (nunca Base64)');
const c = caido.cola || {};
if (!c.rep || c.rep.origen !== 'web_hallazgos' || c.rep.originalesLocales !== 1 || !(c.media || []).every((m) => m.conservado && m.nodo === 'moncon_hallazgos_v4' && m.registroId === caido.r.id && m.bytes > 0)) fallas.push('2: la foto no quedó en la cola local (IndexedDB)');
const pa = caido.parche || {};
if (!String(pa['adjuntos/0/url'] || '').startsWith('https://res.cloudinary.com/') || !W400.test(pa['adjuntos/0/thumbUrl'] || '') || pa['adjuntos/0/pendiente'] !== null || pa['adjuntos/0/originalLocal'] !== null || !W400.test(pa.foto || '')) fallas.push('3: al volver la conexión no se subió ni se parchó url/thumbUrl/foto');
for (const x of [ok, caido]) for (const e of x.conBase64) fallas.push('escritura con Base64: ' + e);
for (const e of [...ok.errores, ...caido.errores]) fallas.push('error de página: ' + e);
for (const f of fallas) console.log('✗', f);
if (fallas.length) process.exit(1);
console.log(`OK: web con Cloudinary → registro de ${ok.r.bytes} B (solo URL); sin nube → pendiente en IndexedDB (registro de ${caido.r.bytes} B) y al volver la conexión se parcha la URL; 0 escrituras con Base64.`);
