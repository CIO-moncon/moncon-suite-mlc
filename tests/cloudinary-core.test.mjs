// Cloudinary: subida sin firma con fetch/XHR simulados y URLs transformadas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  subirACloudinary, camposSubida, urlSubida, esUrlCloudinary, transformarCloudinary,
  miniaturaCloudinary, visorCloudinary, portadaVideoCloudinary, cloudinaryConfigurado,
  TRANSF_PDF, TRANSF_MINIATURA, TRANSF_VISOR
} from '../js/cloudinary-core.js';
import { CONFIG_PLANTA } from '../js/config-planta.js';

const CFG = { cloudName: 'bdxmtmit', uploadPreset: 'moncon-terreno', carpeta: 'cpf_terreno_hallazgos' };
const URL_OK = 'https://res.cloudinary.com/bdxmtmit/image/upload/v1798624633/cpf_terreno_hallazgos/du1efwclqmumlone1i9o.jpg';

class FormDataFalso {
  constructor() { this.campos = []; }
  append(k, v, nombre) { this.campos.push([k, v, nombre]); }
  get(k) { const c = this.campos.find((x) => x[0] === k); return c ? c[1] : undefined; }
  has(k) { return this.campos.some((x) => x[0] === k); }
}

test('config de Terreno: cuenta bdxmtmit, preset con guion y originales 1024 px a 0,70', () => {
  const t = CONFIG_PLANTA.terreno;
  assert.equal(t.cloudinary.cloudName, 'bdxmtmit');
  assert.equal(t.cloudinary.uploadPreset, 'moncon-terreno');
  assert.equal(t.cloudinary.carpeta, 'cpf_terreno_hallazgos');
  assert.equal(t.maxFotoPx, 1024);
  assert.equal(t.fotoCalidad, 0.70);
  assert.ok(cloudinaryConfigurado(t.cloudinary));
  assert.ok(!cloudinaryConfigurado({ cloudName: 'x', uploadPreset: '' }));
});

test('campos de subida: preset y carpeta, nunca public_id ni api_key', () => {
  const c = camposSubida(CFG);
  assert.deepEqual(c, { upload_preset: 'moncon-terreno', folder: 'cpf_terreno_hallazgos' });
  assert.equal(urlSubida(CFG, 'image'), 'https://api.cloudinary.com/v1_1/bdxmtmit/image/upload');
  assert.equal(urlSubida(CFG, 'video'), 'https://api.cloudinary.com/v1_1/bdxmtmit/video/upload');
});

test('subida con fetch simulado devuelve secure_url', async () => {
  const llamadas = [];
  const fetchFalso = async (url, init) => {
    llamadas.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ secure_url: URL_OK, url: URL_OK.replace('https', 'http') }) };
  };
  const url = await subirACloudinary({ size: 10 }, 'f.jpg', 'image', { cfg: CFG, fetch: fetchFalso, FormData: FormDataFalso, XHR: null });
  assert.equal(url, URL_OK);
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].url, 'https://api.cloudinary.com/v1_1/bdxmtmit/image/upload');
  const form = llamadas[0].init.body;
  assert.equal(llamadas[0].init.method, 'POST');
  assert.equal(form.get('upload_preset'), 'moncon-terreno');
  assert.equal(form.get('folder'), 'cpf_terreno_hallazgos');
  assert.equal(form.has('public_id'), false);
  assert.equal(form.has('api_key'), false);
  assert.equal(form.campos[0][2], 'f.jpg');
});

test('errores: HTTP 400, red caída, respuesta sin secure_url y sin configurar', async () => {
  const op = (f) => ({ cfg: CFG, fetch: f, FormData: FormDataFalso, XHR: null });
  await assert.rejects(subirACloudinary({}, 'a', 'image', op(async () => ({ ok: false, status: 400 }))), /Error Cloudinary \(400\)/);
  await assert.rejects(subirACloudinary({}, 'a', 'image', op(async () => { throw new TypeError('Failed to fetch'); })), /Error de red/);
  await assert.rejects(subirACloudinary({}, 'a', 'image', op(async () => ({ ok: true, json: async () => ({ url: 'http://x' }) }))), /Respuesta inválida/);
  await assert.rejects(subirACloudinary({}, 'a', 'image', { cfg: { cloudName: 'x' } }), /CLOUDINARY_NOT_CONFIGURED/);
});

test('con onProgress usa XHR y reporta avance', async () => {
  const avances = [];
  class XhrFalso {
    constructor() { this.upload = {}; }
    open(m, u) { this.m = m; this.u = u; }
    send(form) {
      this.form = form;
      this.upload.onprogress({ lengthComputable: true, loaded: 50, total: 100 });
      this.status = 200; this.responseText = JSON.stringify({ secure_url: URL_OK });
      this.onload();
    }
  }
  const url = await subirACloudinary({}, 'v.mp4', 'video', { cfg: CFG, onProgress: (p) => avances.push(p), XHR: XhrFalso, FormData: FormDataFalso });
  assert.equal(url, URL_OK);
  assert.deepEqual(avances, [50]);
});

test('URLs transformadas: miniatura, visor, PDF; ajenas sin cambios', () => {
  assert.ok(esUrlCloudinary(URL_OK));
  assert.ok(!esUrlCloudinary('https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg'));
  assert.ok(!esUrlCloudinary('data:image/jpeg;base64,AAAA'));
  assert.equal(miniaturaCloudinary(URL_OK), URL_OK.replace('/upload/', `/upload/${TRANSF_MINIATURA}/`));
  assert.equal(visorCloudinary(URL_OK), URL_OK.replace('/upload/', `/upload/${TRANSF_VISOR}/`));
  // no encadena: una URL ya transformada se re-transforma, no se apila
  assert.equal(transformarCloudinary(miniaturaCloudinary(URL_OK), TRANSF_PDF), URL_OK.replace('/upload/', `/upload/${TRANSF_PDF}/`));
  // sin versión: la carpeta no se confunde con una transformación
  const sinV = 'https://res.cloudinary.com/bdxmtmit/image/upload/cpf_terreno_hallazgos/a.jpg';
  assert.equal(miniaturaCloudinary(sinV), 'https://res.cloudinary.com/bdxmtmit/image/upload/w_400,c_limit,q_auto,f_auto/cpf_terreno_hallazgos/a.jpg');
  assert.equal(miniaturaCloudinary('data:image/jpeg;base64,AAAA'), 'data:image/jpeg;base64,AAAA');
  assert.equal(miniaturaCloudinary(''), '');
  assert.match(TRANSF_PDF, /w_1024/);
  assert.match(TRANSF_PDF, /f_jpg/);
});

test('videos: la URL no se transforma; portada JPEG derivada', () => {
  const v = 'https://res.cloudinary.com/bdxmtmit/video/upload/v1/cpf_terreno_hallazgos/x.mp4';
  assert.equal(miniaturaCloudinary(v), v);
  assert.equal(portadaVideoCloudinary(v), 'https://res.cloudinary.com/bdxmtmit/video/upload/so_0,w_400,c_limit,q_auto/v1/cpf_terreno_hallazgos/x.jpg');
  assert.equal(portadaVideoCloudinary(URL_OK), '');
});

test('terreno-sync usa el módulo compartido, sin public_id y con portada de video', () => {
  const src = fs.readFileSync(new URL('../js/terreno-sync.js', import.meta.url), 'utf8');
  assert.match(src, /from '\.\/cloudinary-core\.js\?v=/);
  assert.doesNotMatch(src, /append\(['"]public_id/);
  assert.doesNotMatch(src, /new XMLHttpRequest/);
  // miniatura/portada por transformación de Cloudinary (fotos-rtdb-core.miniaturaDe → portadaVideoCloudinary)
  assert.match(src, /miniaturaDe\(url, m\.tipo\)/);
  assert.match(fs.readFileSync(new URL('../js/fotos-rtdb-core.js', import.meta.url), 'utf8'), /return portadaVideoCloudinary\(u\)/);
});

test('panel liviano: listas con miniatura w_400 y visor w_1600 en Hallazgos, Seguridad y detalle de Terreno', () => {
  const leer = (f) => fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
  const h = leer('hallazgos.js');
  assert.equal((h.match(/src="\$\{escapeHtml\(miniaturaCloudinary\(/g) || []).length, 4, 'las 4 miniaturas de hallazgos.js');
  // la tarjeta (js/hallazgos-vista.js) recibe miniaturaCloudinary y la aplica a su <img>
  assert.match(h, /miniatura: miniaturaCloudinary/);
  assert.match(leer('hallazgos-vista.js'), /<img src="\$\{esc\(mini\(fotos\[0\]\.src\)\)\}"/);
  assert.match(h, /for \(const f of fotos\) f\.src = visorCloudinary\(f\.src\);/);
  assert.doesNotMatch(h, /<img src="\$\{escapeHtml\(f\.foto\)\}"/);
  const s = leer('hallazgos-seguridad.js');
  assert.match(s, /miniaturaCloudinary\(f\.thumb\)/);
  assert.match(s, /abrirFoto\(visorCloudinary\(f\.full\)/);
  const b = leer('hallazgos-terreno-bridge.js');
  assert.match(b, /visorCloudinary\(p\.url\)/);
  // el enlace "abrir en pestaña nueva" sigue apuntando al original
  assert.match(b, /<a href="\$\{escapeHtml\(p\.url\)\}"/);
});
