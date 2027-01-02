// Base64 fuera de la RTDB: en Plan Spark solo va una miniatura ≤ 30 KB; el original
// queda en IndexedDB. Registros antiguos con Base64 completo se leen igual.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  LIMITE_MINIATURA_RTDB, PASOS_MINIATURA, miniaturaBajoLimite, adjuntoMiniaturaLocal,
  esOriginalLocal, srcVistaCompleta, bytesRtdb, parcheOriginalSubido
} from '../js/terreno-media-core.js';
import { fotosDeHallazgo as fotosPdfDeHallazgo } from '../js/hallazgos-pdf-core.js';

const leer = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
// "Compresor" falso: el tamaño de la dataURL crece con lado² × calidad, como un JPEG.
const comprimirFalso = (llamadas) => async (blob, max, calidad) => { llamadas.push([max, calidad]); return { max, calidad, size: Math.round(max * max * calidad * 0.35) }; };
const aDataUrlFalso = async (b) => 'data:image/jpeg;base64,' + 'A'.repeat(Math.ceil(b.size * 4 / 3));

test('la miniatura queda bajo 30 KB comprimiendo en pasos', async () => {
  const llamadas = [];
  const url = await miniaturaBajoLimite({ size: 4_000_000 }, { comprimir: comprimirFalso(llamadas), aDataUrl: aDataUrlFalso });
  assert.ok(url.startsWith('data:image/jpeg;base64,'));
  assert.ok(url.length <= LIMITE_MINIATURA_RTDB, `largo ${url.length}`);
  assert.ok(llamadas.length > 1, 'debió reintentar con un paso más chico');
  assert.deepEqual(llamadas[0], PASOS_MINIATURA[0]);
  // cada paso es más chico que el anterior
  for (let i = 1; i < PASOS_MINIATURA.length; i++) assert.ok(PASOS_MINIATURA[i][0] < PASOS_MINIATURA[i - 1][0]);
});

test('si el primer paso ya cabe no se recomprime; si ninguno cabe devuelve vacío', async () => {
  const l1 = [];
  const chica = await miniaturaBajoLimite({ size: 10 }, { comprimir: async (_b, max) => { l1.push(max); return { size: 1000 }; }, aDataUrl: aDataUrlFalso });
  assert.equal(l1.length, 1);
  assert.ok(chica.length < 2000);
  const nunca = await miniaturaBajoLimite({ size: 10 }, { comprimir: async () => ({ size: 1e6 }), aDataUrl: aDataUrlFalso });
  assert.equal(nunca, '');
  const conErrores = await miniaturaBajoLimite({ size: 10 }, { comprimir: async (b, max) => { if (max > 200) throw new Error('canvas'); return { size: 500 }; }, aDataUrl: aDataUrlFalso });
  assert.ok(conErrores.length > 0 && conErrores.length <= LIMITE_MINIATURA_RTDB);
  assert.equal(await miniaturaBajoLimite(null, { comprimir: async () => ({}), aDataUrl: async () => '' }), '');
});

test('adjunto de foto con original local: solo miniatura, sin thumb duplicada', () => {
  const mini = 'data:image/jpeg;base64,' + 'B'.repeat(20000);
  const a = adjuntoMiniaturaLocal({ id: 'm1', tipo: 'image', etiqueta: 'Placa', mimeType: 'image/jpeg', sizeBytes: 2_500_000, blob: { size: 2_500_000 } }, mini);
  assert.equal(a.tipo, 'image');
  assert.equal(a.tipoOriginal, 'image');
  assert.equal(a.url, mini);
  assert.equal(a.thumbUrl, '');
  assert.equal(a.originalLocal, true);
  assert.equal(a.sizeBytes, 2_500_000);
  assert.ok(bytesRtdb(a) < LIMITE_MINIATURA_RTDB + 600, `ocupa ${bytesRtdb(a)} B`);
  assert.ok(esOriginalLocal(a));
});

test('video con original local: se guarda la portada como imagen y se marca el tipo original', () => {
  const a = adjuntoMiniaturaLocal({ id: 'v1', tipo: 'video', mimeType: 'video/mp4', sizeBytes: 2_000_000, durationSec: 9 }, 'data:image/jpeg;base64,AAAA');
  assert.equal(a.tipo, 'image');
  assert.equal(a.tipoOriginal, 'video');
  assert.equal(a.mimeOriginal, 'video/mp4');
  assert.equal(a.durationSec, 9);
  assert.match(a.etiqueta, /teléfono/);
  // sin portada: queda sin url (los lectores lo filtran) pero el original sigue local
  const sinPortada = adjuntoMiniaturaLocal({ id: 'v2', tipo: 'video' }, '');
  assert.equal(sinPortada.url, '');
  assert.ok(esOriginalLocal(sinPortada));
});

test('vista completa: original local si está; si no, miniatura; registros antiguos igual', () => {
  const nuevo = { id: 'm1', url: 'data:image/jpeg;base64,MINI', originalLocal: true };
  assert.equal(srcVistaCompleta(nuevo, 'blob:http://x/1'), 'blob:http://x/1');
  assert.equal(srcVistaCompleta(nuevo, ''), 'data:image/jpeg;base64,MINI');
  const antiguo = { id: 'a', tipo: 'image', url: 'data:image/jpeg;base64,' + 'C'.repeat(300000), thumbUrl: 'data:image/jpeg;base64,T' };
  assert.equal(esOriginalLocal(antiguo), false);
  assert.equal(srcVistaCompleta(antiguo, ''), antiguo.url);
  assert.equal(srcVistaCompleta({ thumbUrl: 'https://x/t.jpg' }, ''), 'https://x/t.jpg');
  // el PDF usa solo URLs remotas: Base64 antiguo y adjuntos pendientes no van (los migra «Revisar fotos»)
  const remoto = { id: 'r1', url: 'https://res.cloudinary.com/b/image/upload/v1/c/r.jpg', originalLocal: true };
  const fotos = fotosPdfDeHallazgo({ adjuntos: [antiguo, nuevo, remoto, { id: 'p', url: '', pendiente: true, originalLocal: true }] });
  assert.equal(fotos.length, 1);
  assert.match(fotos[0].grande, /^https:\/\/res\.cloudinary\.com\/b\/image\/upload\/w_1024/);
  assert.equal(fotos[0].localId, 'r1');
});

test('parche al subir el original: cambia url en adjuntos y media por id, quita la marca local', () => {
  const reg = {
    adjuntos: [{ id: 'x', url: 'https://ya' }, { id: 'v1', tipo: 'image', tipoOriginal: 'video', url: 'data:image/jpeg;base64,P', mimeOriginal: 'video/mp4', originalLocal: true }],
    media: { 0: { id: 'x' }, 1: { id: 'v1', tipo: 'image', tipoOriginal: 'video', url: 'data:image/jpeg;base64,P', mimeOriginal: 'video/mp4', originalLocal: true } }
  };
  const p = parcheOriginalSubido(reg, 'v1', 'https://res.cloudinary.com/v.mp4');
  assert.deepEqual(p, {
    'adjuntos/1/url': 'https://res.cloudinary.com/v.mp4', 'adjuntos/1/thumbUrl': 'data:image/jpeg;base64,P', 'adjuntos/1/tipo': 'video', 'adjuntos/1/mimeType': 'video/mp4', 'adjuntos/1/originalLocal': null,
    'media/1/url': 'https://res.cloudinary.com/v.mp4', 'media/1/thumbUrl': 'data:image/jpeg;base64,P', 'media/1/tipo': 'video', 'media/1/mimeType': 'video/mp4', 'media/1/originalLocal': null
  });
  assert.equal(parcheOriginalSubido(reg, 'x', 'https://otra'), null, 'un adjunto que ya estaba en la nube no se toca');
  assert.equal(parcheOriginalSubido(reg, 'v1', 'data:image/jpeg;base64,NO'), null, 'nunca se escribe Base64 como original');
  assert.equal(parcheOriginalSubido(reg, 'nada', 'https://x'), null);
});

test('parche al subir el original: la portada (foto) en Base64 pasa a la URL remota', () => {
  const mini = 'data:image/jpeg;base64,MINI';
  const foto = { id: 'f1', tipo: 'image', tipoOriginal: 'image', url: mini, mimeOriginal: 'image/jpeg', originalLocal: true };
  const url = 'https://res.cloudinary.com/bdxmtmit/image/upload/v1/cpf_terreno_hallazgos/a.jpg';
  const p = parcheOriginalSubido({ foto: mini, adjuntos: [foto], media: [foto] }, 'f1', url);
  assert.equal(p.foto, url);
  assert.equal(p['adjuntos/0/thumbUrl'], url);
  // video con portada de Cloudinary: la portada del registro pasa a esa portada
  const vid = { id: 'v1', tipo: 'image', tipoOriginal: 'video', url: mini, mimeOriginal: 'video/mp4', originalLocal: true };
  const pv = parcheOriginalSubido({ foto: mini, adjuntos: [vid] }, 'v1', 'https://res.cloudinary.com/b/video/upload/v1/c/x.mp4', 'https://res.cloudinary.com/b/video/upload/so_0,w_400,c_limit,q_auto/v1/c/x.jpg');
  assert.equal(pv.foto, 'https://res.cloudinary.com/b/video/upload/so_0,w_400,c_limit,q_auto/v1/c/x.jpg');
  assert.equal(pv['adjuntos/0/thumbUrl'], pv.foto);
  // portada de otro adjunto: no se toca
  assert.equal(parcheOriginalSubido({ foto: 'https://otra', adjuntos: [foto] }, 'f1', url).foto, undefined);
});

test('terreno-sync: Plan Spark ya no guarda la foto ni el video completos en la RTDB', () => {
  const sync = leer('js/terreno-sync.js');
  assert.doesNotMatch(sync, /LIMITE_FOTO_RTDB_BYTES|maxVideoRtdbMB|blobToDataUrl\(m\.blob\)|blobToDataUrl\(blobFinal\)/);
  // sin nube ya no va ni la miniatura en Base64: adjunto pendiente (url vacía) y guardia antes del set
  assert.doesNotMatch(sync, /miniaturaBajoLimite|readAsDataURL|toDataURL|adjuntoMiniaturaLocal/);
  assert.match(sync, /return adjuntoPendiente\(m\)/);
  assert.equal((sync.match(/registroSinBase64\((findingPayload|safetyPayload), cleanId\)/g) || []).length, 2);
  // los originales sin nube se conservan en IndexedDB (no se borran al enviar)
  assert.match(sync, /conservarMediaLocal\(report\.id, locales/);
  assert.equal((sync.match(/liberarMediaEnviada\(report, uploadedMedia, NODE_(HALLAZGOS|SEGURIDAD), cleanId\)/g) || []).length, 2);
  assert.match(sync, /export async function subirOriginalesPendientes/);
  const db = leer('js/terreno-db.js');
  assert.match(db, /export async function conservarMediaLocal/);
  assert.match(db, /export async function getMediaById/);
});
