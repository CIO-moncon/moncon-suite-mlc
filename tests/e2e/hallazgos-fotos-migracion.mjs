// ============================================================================
// hallazgos-fotos-migracion.mjs — «Revisar fotos» de hallazgos.html con el
// Firebase falso y Cloudinary simulado (NUNCA contra la base ni la nube reales).
// ----------------------------------------------------------------------------
// Datos: la copia de la exportación real de moncon_hallazgos_v4 si se pasa
// EXPORT=/ruta/moncon_hallazgos_v4.json (8,35 MB, 52 hallazgos, 113 imágenes en
// Base64); si no, una réplica sintética con la misma forma (Terreno con media =
// adjuntos y foto = miniatura; Hallazgos web con foto + adjuntos).
//   - El analista no ve el botón; el administrador sí.
//   - «Revisar fotos» (dry-run) lista hallazgos/campos/MB y NO escribe; «Cancelar»
//     y la primera pulsación de «Migrar» tampoco.
//   - «Confirmar»: descarga el respaldo JSON ANTES de escribir, sube cada imagen
//     una vez con el preset sin firma (sin api_key, firma ni public_id) y escribe
//     solo update() por hallazgo (moncon_hallazgos_v4/{id}); ninguna escritura
//     lleva data:image. Resultado: 0 bytes de Base64 y el nodo < 0,5 MB.
//   - Idempotente: la segunda revisión no encuentra nada y no escribe.
//   - Reanudable: con Cloudinary cayéndose a mitad, la segunda pasada termina y
//     no vuelve a subir lo ya subido.
//   - 390 px: la ventana sin desborde y axe (WCAG 2 A/AA) sin violaciones.
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';
import { rutasBase64, bytesJson, migrarFotos } from '../../js/fotos-rtdb-core.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..', process.env.SITIO || '.');
const FALSO = path.resolve(AQUI, 'firebase-falso');
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const NODO = 'moncon_hallazgos_v4';

// Réplica sintética de la forma real (bytes aleatorios: no comprime, como una foto).
function sintetico() {
  const b64 = (kb) => 'data:image/jpeg;base64,' + crypto.randomBytes(Math.round(kb * 768)).toString('base64');
  const n = {};
  for (let i = 0; i < 4; i++) {
    const fotos = [b64(110), b64(100), b64(95)];
    const lista = fotos.map((u, k) => ({ id: `img-${i}-${k}`, tipo: 'image', etiqueta: '', mimeType: 'image/jpeg', sizeBytes: 150000, url: u, thumbUrl: u }));
    const id = `TER-17980443${i}-MH2720${i}`;
    n[id] = { id, equipo: `MH2720${i}`, area: 'AREA 82', origen: 'pwa_terreno', estado: 'ACTIVO', criticidad: 'ALERTA', fecha: '23-12-26', fechaDeteccion: '23-12-26', descripcion: 'Fuga de aceite', foto: fotos[0], media: lista, adjuntos: JSON.parse(JSON.stringify(lista)) };
  }
  for (let i = 0; i < 26; i++) {
    const f = b64(i % 3 ? 45 : 90);
    const id = `H-17963${i}`;
    n[id] = { id, equipo: `MH24${String(i).padStart(2, '0')}`, area: 'AREA 49', origen: 'TERRENO', estado: i % 2 ? 'ACTIVO' : 'RESUELTO', severidad: 'ALTA', fechaDeteccion: '2026-12-10', descripcion: 'Holgura en base', foto: f, adjuntos: [{ id: `a${i}`, tipo: 'image', url: f, thumbUrl: i % 2 ? b64(18) : '' }] };
  }
  for (let i = 0; i < 20; i++) {
    const id = `H-CLD-${i}`;
    const u = `https://res.cloudinary.com/bdxmtmit/image/upload/v1797${i}/cpf_terreno_hallazgos/x${i}.jpg`;
    n[id] = { id, equipo: `MH25${String(i).padStart(2, '0')}`, area: 'AREA 51', estado: 'ACTIVO', severidad: 'MEDIA', fechaDeteccion: '2026-12-20', descripcion: 'Ya en Cloudinary', foto: u, adjuntos: [{ id: `c${i}`, tipo: 'image', url: u, thumbUrl: u }] };
  }
  return n;
}
const ORIGEN = process.env.EXPORT ? JSON.parse(fs.readFileSync(process.env.EXPORT, 'utf8')) : sintetico();
const B64_ANTES = rutasBase64(ORIGEN).reduce((a, r) => a + r.bytes, 0);
const BYTES_ANTES = bytesJson(ORIGEN);
const UNICAS = new Set(rutasBase64(ORIGEN).map((r) => r.ruta.split('/').reduce((o, k) => o[k], ORIGEN))).size;
// Subidas esperadas: el mismo núcleo con un Cloudinary de mentira (una miniatura en Base64 junto a
// una foto que se sube no se sube aparte: pasa a la miniatura w_400 de esa URL).
const ESPERADAS = await (async () => {
  const copia = JSON.parse(JSON.stringify(ORIGEN)); let n = 0;
  await migrarFotos({ ids: Object.keys(copia), leer: async (id) => copia[id], escribir: async () => {}, subir: async () => `https://res.cloudinary.com/x/image/upload/v1/c/${++n}.jpg` });
  return n;
})();
console.log(`Datos: ${process.env.EXPORT ? 'exportación real ' + process.env.EXPORT : 'réplica sintética'} · ${Object.keys(ORIGEN).length} hallazgos · ${(BYTES_ANTES / 1048576).toFixed(2)} MB · Base64 ${(B64_ANTES / 1048576).toFixed(2)} MB · ${UNICAS} imágenes distintas · ${ESPERADAS} subidas esperadas`);

function datos(rol = 'administrador') {
  const d = JSON.parse(JSON.stringify(DATOS_PRUEBA));
  d.roles['u-prueba'] = { rol };
  d[NODO] = JSON.parse(JSON.stringify(ORIGEN));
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

async function contexto(d, { ancho = 1366, caerEn = -1 } = {}) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, reducedMotion: 'reduce', acceptDownloads: true });
  await ctx.addInitScript((x) => { globalThis.__monconDatos = x; globalThis.__monconEscrituras = []; try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); sessionStorage.setItem('moncon_edit_mode_v1', '1'); } catch { /* sin storage */ } }, d);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  const cld = { subidas: [], caidas: 0, caerEn };
  await ctx.route(/^https:\/\/api\.cloudinary\.com\//, (route) => {
    const req = route.request();
    const cuerpo = (req.postDataBuffer() || Buffer.alloc(0)).toString('latin1');
    const campo = (n) => { const m = cuerpo.match(new RegExp(`name="${n}"\\r\\n\\r\\n([^\\r]*)`)); return m ? m[1] : null; };
    const s = { url: req.url(), preset: campo('upload_preset'), folder: campo('folder'), publicId: campo('public_id'), apiKey: campo('api_key'), firma: campo('signature'), bytes: cuerpo.length };
    if (cld.subidas.length === cld.caerEn) { cld.caerEn = -1; cld.caidas += 1; return route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' }); }
    cld.subidas.push(s);
    const k = cld.subidas.length;
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ secure_url: s.url.endsWith('/video/upload') ? `https://res.cloudinary.com/bdxmtmit/video/upload/v1799${k}/cpf_terreno_hallazgos/mig${k}.webm` : `https://res.cloudinary.com/bdxmtmit/image/upload/v1799${k}/cpf_terreno_hallazgos/mig${k}.jpg` }) });
  });
  // Nada sale de la máquina: ni la base real ni la nube real.
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)(?!api\.cloudinary\.com)/, (r) => r.abort());
  return { ctx, cld };
}
const fallas = [];
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); };

async function abrir(ctx) {
  const page = await ctx.newPage();
  const errores = [];
  const red = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('request', (r) => { if (/firebaseio\.com|firebasedatabase\.app/.test(r.url())) red.push(r.url()); });
  await page.goto(`${BASE}hallazgos.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('auth-pending') && typeof window.abrirRevisionFotos === 'function', null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelectorAll('#panchaAutoPrompt').forEach((e) => e.remove()));
  return { page, errores, red };
}
const BOTON = 'button[aria-label="Revisar fotos"]';
const escrHall = (page) => page.evaluate((n) => globalThis.__monconEscrituras.filter((w) => String(w.path).startsWith(n)).map((w) => ({ op: w.op, path: w.path, claves: w.valor && typeof w.valor === 'object' ? Object.keys(w.valor) : [], base64: /data:image|;base64,/.test(JSON.stringify(w.valor ?? null)) })), NODO);
const esperarVista = (page) => page.waitForFunction(() => /hallazgo\(s\) con fotos|nada que migrar/.test(document.getElementById('fotosResumen')?.textContent || ''), null, { timeout: 30000 });
const nodoFinal = async (page) => JSON.parse(await page.evaluate((n) => JSON.stringify(globalThis.__monconDatos[n]), NODO));
const esperarFin = (page) => page.waitForFunction(() => /Listo:|Se detuvo/.test(document.getElementById('fotosLog')?.textContent || '') && !document.getElementById('fotosResumen').textContent.startsWith('Leyendo'), null, { timeout: 90000 });

// 1) Analista: no ve el botón
{
  const { ctx } = await contexto(datos('analista'));
  const { page } = await abrir(ctx);
  ok(!(await page.isVisible(BOTON)), 'analista: no ve «Revisar fotos»');
  await ctx.close();
}

// 2) Administrador: dry-run → migrar → idempotente
{
  const { ctx, cld } = await contexto(datos());
  const { page, errores, red } = await abrir(ctx);
  ok(await page.isVisible(BOTON), 'administrador: ve «Revisar fotos»');
  await page.click(BOTON);
  await esperarVista(page);
  const vista = await page.evaluate(() => ({ resumen: document.getElementById('fotosResumen').textContent.replace(/\s+/g, ' '), items: [...document.querySelectorAll('#fotosLista [data-fotos-id]')].map((li) => li.dataset.fotosId), migrar: !document.getElementById('fotosMigrar').disabled }));
  const conB64 = Object.entries(ORIGEN).filter(([, v]) => rutasBase64(v).length).map(([k]) => k);
  ok(vista.items.length === conB64.length && vista.items.every((id) => conB64.includes(id)), `dry-run: lista los ${conB64.length} hallazgos con Base64 (${vista.items.length})`);
  ok(new RegExp(`${UNICAS} imagen\\(es\\) distintas`).test(vista.resumen) && /MB en Base64/.test(vista.resumen), `dry-run: resumen con imágenes y MB (${vista.resumen.slice(0, 160)})`);
  ok(vista.migrar, 'dry-run: «Migrar» habilitado');
  ok((await escrHall(page)).length === 0, 'dry-run: no escribe nada');
  await page.click('#fotosCancelar');
  ok(await page.evaluate(() => document.getElementById('fotosModal').classList.contains('hidden')) && (await escrHall(page)).length === 0, '«Cancelar» cierra sin escribir');
  await page.click(BOTON);
  await esperarVista(page);
  await page.click('#fotosMigrar');
  const conf = await page.evaluate(() => ({ boton: document.getElementById('fotosMigrar').textContent.trim(), aviso: document.getElementById('fotosResumen').textContent }));
  ok(conf.boton.startsWith('Confirmar: migrar') && /Presiona «Confirmar»/.test(conf.aviso), `«Migrar» pide confirmar (${conf.boton})`);
  ok((await escrHall(page)).length === 0 && cld.subidas.length === 0, 'pedir confirmación no sube ni escribe');
  // registra cuántas escrituras había cuando apareció el respaldo (antes de la primera escritura)
  await page.evaluate(() => { const b = document.getElementById('fotosRespaldoBtn'); new MutationObserver(() => { if (!b.classList.contains('hidden') && globalThis.__escAlRespaldo === undefined) globalThis.__escAlRespaldo = globalThis.__monconEscrituras.filter((x) => String(x.path).startsWith('moncon_hallazgos_v4')).length; }).observe(b, { attributes: true }); });
  const descarga = page.waitForEvent('download', { timeout: 30000 });
  await page.click('#fotosMigrar');
  const dl = await descarga;
  const respaldo = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  await esperarFin(page);
  const w = await escrHall(page);
  ok(/^respaldo-fotos-hallazgos-\d{8}-\d{4}\.json$/.test(dl.suggestedFilename()) && respaldo.tipo === 'respaldo_fotos_base64' && Object.keys(respaldo.registros).length === conB64.length, `respaldo JSON descargado con los ${conB64.length} hallazgos (${dl.suggestedFilename()})`);
  ok(conB64.every((k) => JSON.stringify(respaldo.registros[k]) === JSON.stringify(ORIGEN[k])), 'el respaldo guarda los valores originales tal cual (Base64 incluido)');
  ok(await page.evaluate(() => globalThis.__escAlRespaldo === 0), 'el respaldo se descarga antes de la primera escritura');
  ok(w.length > 0 && w.every((x) => x.op === 'update' && /^moncon_hallazgos_v4\/[^/]+$/.test(x.path)), `solo update() por hallazgo, nunca el nodo ni set (${w.length} escrituras: ${[...new Set(w.map((x) => x.op + ' ' + x.path.split('/').length))].join(', ')})`);
  ok(w.every((x) => !x.base64), 'ninguna escritura lleva data:image');
  ok(new Set(w.map((x) => x.path)).size === w.length, 'una escritura por hallazgo');
  ok(cld.subidas.length === ESPERADAS, `cada imagen se sube una vez (${cld.subidas.length} subidas, esperadas ${ESPERADAS} de ${UNICAS} Base64 distintos)`);
  { const malas = cld.subidas.filter((s) => !(s.preset === 'moncon-terreno' && s.folder === 'cpf_terreno_hallazgos' && s.publicId === null && s.apiKey === null && s.firma === null && /\/(image|video)\/upload$/.test(s.url))); ok(!malas.length, `subida sin firma: preset moncon-terreno, sin api_key, firma ni public_id ${JSON.stringify(malas.slice(0, 2))}`); }
  const videosB64 = new Set(rutasBase64(ORIGEN).map((x) => x.ruta.split('/').reduce((o, k) => o[k], ORIGEN)).filter((v) => v.startsWith('data:video/'))).size;
  ok(cld.subidas.filter((x) => x.url.endsWith('/video/upload')).length === videosB64, `videos en Base64 van al endpoint de video (${videosB64})`);
  const fin = await nodoFinal(page);
  const b64Fin = rutasBase64(fin).reduce((a, r) => a + r.bytes, 0);
  const bytesFin = bytesJson(fin);
  ok(b64Fin === 0, `0 bytes de Base64 tras migrar (${b64Fin})`);
  ok(bytesFin < 0.5 * 1048576, `el nodo baja de ${(BYTES_ANTES / 1048576).toFixed(2)} MB a ${(bytesFin / 1048576).toFixed(3)} MB (< 0,5 MB)`);
  const ter = Object.values(fin).find((v) => v && Array.isArray(v.media) && v.media.length);
  if (ter) ok(ter.media.every((m) => !m.url || m.url.startsWith('https://res.cloudinary.com/')) && ter.adjuntos.every((m) => !m.thumbUrl || /\/upload\/w_400,c_limit,q_auto,f_auto\//.test(m.thumbUrl) || m.thumbUrl.startsWith('https://')), 'Terreno: media/adjuntos con secure_url y miniatura w_400 por URL');
  const intactos = Object.keys(ORIGEN).filter((k) => !conB64.includes(k));
  ok(intactos.every((k) => JSON.stringify(fin[k]) === JSON.stringify(ORIGEN[k])), `los ${intactos.length} hallazgos sin Base64 quedan iguales`);
  ok(conB64.every((k) => ['equipo', 'descripcion', 'estado', 'fechaDeteccion'].every((c) => JSON.stringify(fin[k][c]) === JSON.stringify(ORIGEN[k][c]))), 'los demás campos de cada hallazgo no cambian');
  const log = await page.evaluate(() => document.getElementById('fotosLog').textContent);
  ok(/Respaldo local de \d+ registro/.test(log) && /Listo: \d+ registro/.test(log), 'bitácora en pantalla (respaldo, cada hallazgo y total)');
  const despues = await page.evaluate(() => document.getElementById('fotosResumen').textContent);
  ok(/nada que migrar/.test(despues) && await page.evaluate(() => document.getElementById('fotosMigrar').disabled), 'al terminar la vista previa queda en 0 y «Migrar» deshabilitado');
  // idempotente: otra revisión no escribe ni sube
  const n = (await escrHall(page)).length; const s = cld.subidas.length;
  await page.click('#fotosCancelar');
  await page.click(BOTON);
  await esperarVista(page);
  ok((await escrHall(page)).length === n && cld.subidas.length === s && /nada que migrar/.test(await page.evaluate(() => document.getElementById('fotosResumen').textContent)), 'idempotente: la segunda revisión no encuentra nada ni escribe');
  const audit = await page.evaluate(() => globalThis.__monconEscrituras.filter((x) => String(x.path).startsWith('moncon_auditoria_v1/')).map((x) => JSON.stringify(x.valor)));
  ok(audit.some((a) => /migracion_fotos/.test(a)), 'queda la línea de auditoría de la migración');
  ok(red.length === 0, `ninguna petición a la base real (${red.length})`);
  ok(errores.length === 0, `sin errores de página ${errores.join(' | ').slice(0, 300)}`);
  console.log(`Resultado: ${(BYTES_ANTES / 1048576).toFixed(2)} MB → ${(bytesFin / 1048576).toFixed(3)} MB; ${cld.subidas.length} subidas; ${w.length} update()`);
  await ctx.close();
}

// 3) Reanudable: Cloudinary se cae en la 5.ª subida; la segunda pasada termina sin resubir
{
  const { ctx, cld } = await contexto(datos(), { caerEn: 4 });
  const { page, errores } = await abrir(ctx);
  await page.click(BOTON);
  await esperarVista(page);
  await page.click('#fotosMigrar'); await page.click('#fotosMigrar');
  await esperarFin(page);
  const parcial = rutasBase64(await nodoFinal(page)).length;
  ok(cld.caidas === 1 && parcial > 0, `con la caída queda Base64 por migrar (${parcial} campos)`);
  ok(/Migrar/.test(await page.evaluate(() => document.getElementById('fotosMigrar').textContent)) && !(await page.evaluate(() => document.getElementById('fotosMigrar').disabled)), 'se puede volver a presionar «Migrar»');
  await page.click('#fotosMigrar'); await page.click('#fotosMigrar');
  await esperarFin(page);
  const fin = await nodoFinal(page);
  ok(rutasBase64(fin).length === 0, 'la segunda pasada termina: 0 Base64');
  ok(cld.subidas.length === ESPERADAS, `sin resubir lo ya subido (${cld.subidas.length}/${ESPERADAS} subidas)`);
  ok((await escrHall(page)).every((x) => !x.base64 && x.op === 'update'), 'también aquí solo update() sin Base64');
  ok(errores.length === 0, `sin errores de página ${errores.join(' | ').slice(0, 300)}`);
  await ctx.close();
}

// 4) 390 px claro y oscuro: sin desborde, axe sin violaciones
for (const tema of ['light', 'dark']) {
  const { ctx } = await contexto(datos(), { ancho: 390 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('moncon_tremor_tema', t); } catch { /* sin storage */ } }, tema);
  const { page } = await abrir(ctx);
  await page.evaluate(() => window.abrirRevisionFotos());
  await esperarVista(page);
  const d = await page.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const fuera = [...document.querySelectorAll('#fotosModal *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.height && !el.closest('.hidden, .overflow-y-auto, .overflow-x-auto') && r.right > ancho + 1; }).map((el) => el.tagName + '#' + el.id);
    return { ancho, doc: document.documentElement.scrollWidth, fuera };
  });
  ok(d.doc <= d.ancho + 1 && !d.fuera.length, `390 px ${tema}: la ventana sin desborde ${JSON.stringify(d)}`);
  await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async () => (await globalThis.axe.run('#fotosModal', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })).violations.map((x) => `${x.id}(${x.nodes.length})`));
  ok(v.length === 0, `390 px ${tema}: axe sin violaciones ${v.join(' | ')}`);
  await ctx.close();
}

await nav.close(); srv.close();
console.log(fallas.length ? `hallazgos-fotos-migracion: ${fallas.length} falla(s)` : 'hallazgos-fotos-migracion: todo OK');
process.exit(fallas.length ? 1 : 0);
