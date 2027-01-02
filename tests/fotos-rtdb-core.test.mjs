// Fotos de hallazgos sin Base64 en la RTDB (js/fotos-rtdb-core.js): guardia antes de
// escribir, adjunto subido/pendiente y migración (vista previa → migrar) idempotente y reanudable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  esBase64, rutasBase64, contieneBase64, sinBase64, miniaturaDe, adjuntoSubido, adjuntoPendiente,
  fotosPendientes, huella, planFotos, parcheMigracion, migrarFotos, bytesJson
} from '../js/fotos-rtdb-core.js';

const leer = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const B64 = (n, c = 'A') => 'data:image/jpeg;base64,' + c.repeat(n);
const CLD = 'https://res.cloudinary.com/bdxmtmit/image/upload/v1/cpf_terreno_hallazgos/x.jpg';

// Cloudinary falso: devuelve una secure_url por contenido; puede fallar en la n-ésima subida.
function cloudinaryFalso({ fallarEn = -1 } = {}) {
  const subidas = [];
  const subir = async (dataUrl, nombre, tipo) => {
    if (!dataUrl.startsWith('data:image/')) throw new Error('debe subir una dataURL');
    if (subidas.length === fallarEn) { fallarEn = -1; throw new Error('Error Cloudinary (503)'); }
    subidas.push({ nombre, tipo, bytes: dataUrl.length });
    return `https://res.cloudinary.com/bdxmtmit/${tipo}/upload/v1798${subidas.length}/cpf_terreno_hallazgos/${huella(dataUrl)}.jpg`;
  };
  return { subir, subidas };
}

// Nodo con la forma real de moncon_hallazgos_v4 (Terreno: media = adjuntos y foto = miniatura).
function nodoEjemplo() {
  const f1 = B64(200000, 'A'); const f2 = B64(180000, 'B');
  return {
    'TER-1-MH27207': {
      id: 'TER-1-MH27207', equipo: 'MH27207', origen: 'pwa_terreno', estado: 'ACTIVO',
      foto: f1,
      media: [{ id: 'i1', tipo: 'image', url: f1, thumbUrl: f1 }, { id: 'i2', tipo: 'image', url: f2, thumbUrl: f2 }],
      adjuntos: [{ id: 'i1', tipo: 'image', url: f1, thumbUrl: f1 }, { id: 'i2', tipo: 'image', url: f2, thumbUrl: f2 }]
    },
    'H-2': { id: 'H-2', equipo: 'MH2421', foto: B64(90000, 'C'), adjuntos: [{ id: 'a', tipo: 'image', url: CLD, thumbUrl: B64(20000, 'D') }] },
    'H-3': { id: 'H-3', equipo: 'MH2000', foto: CLD, adjuntos: [{ id: 'z', tipo: 'image', url: CLD, thumbUrl: miniaturaDe(CLD) }] }
  };
}

test('detecta Base64 con y sin prefijo, y no confunde URLs ni textos', () => {
  assert.equal(esBase64('data:image/png;base64,AAAA'), true);
  assert.equal(esBase64('A'.repeat(2048)), true, 'Base64 largo sin prefijo');
  assert.equal(esBase64(CLD), false);
  assert.equal(esBase64('Fuga de aceite '.repeat(200)), false);
  assert.equal(esBase64(''), false);
  assert.deepEqual(rutasBase64({ a: { b: [{ url: B64(3) }] }, c: 'x' }).map((r) => r.ruta), ['a/b/0/url']);
});

test('guardia antes de escribir: quita todo Base64 y dice dónde', () => {
  const { valor, quitadas } = sinBase64({ foto: B64(10), adjuntos: [{ url: CLD, thumbUrl: B64(5) }], n: 3 });
  assert.deepEqual(quitadas.sort(), ['adjuntos/0/thumbUrl', 'foto']);
  assert.equal(contieneBase64(valor), false);
  assert.equal(valor.adjuntos[0].url, CLD);
  assert.equal(valor.n, 3);
  assert.ok(Array.isArray(valor.adjuntos));
});

test('adjunto subido: miniatura por transformación de Cloudinary (w_400), video con portada', () => {
  const a = adjuntoSubido({ id: 'f', tipo: 'image', mimeType: 'image/jpeg' }, CLD);
  assert.equal(a.url, CLD);
  assert.equal(a.thumbUrl, 'https://res.cloudinary.com/bdxmtmit/image/upload/w_400,c_limit,q_auto,f_auto/v1/cpf_terreno_hallazgos/x.jpg');
  const v = adjuntoSubido({ id: 'v', tipo: 'video' }, 'https://res.cloudinary.com/b/video/upload/v1/c/v.mp4');
  assert.equal(v.thumbUrl, 'https://res.cloudinary.com/b/video/upload/so_0,w_400,c_limit,q_auto/v1/c/v.jpg');
  assert.equal(miniaturaDe('data:image/jpeg;base64,AA'), '', 'una dataURL nunca es miniatura');
});

test('adjunto pendiente: sin URL ni Base64; el archivo queda en IndexedDB', () => {
  const p = adjuntoPendiente({ id: 'f1', tipo: 'image', mimeType: 'image/jpeg', blob: { size: 123456 } });
  assert.equal(p.url, ''); assert.equal(p.thumbUrl, '');
  assert.equal(p.pendiente, true); assert.equal(p.originalLocal, true); assert.equal(p.sizeBytes, 123456);
  assert.equal(contieneBase64(p), false);
  assert.equal(fotosPendientes({ adjuntos: [p, { url: CLD }] }), 1);
});

test('vista previa: registros, campos, imágenes distintas y MB que se dejan de bajar; no escribe', () => {
  const nodo = nodoEjemplo();
  const antes = JSON.stringify(nodo);
  const { items, resumen } = planFotos(nodo);
  assert.equal(JSON.stringify(nodo), antes);
  assert.deepEqual(items.map((i) => i.id), ['TER-1-MH27207', 'H-2']);
  assert.equal(items[0].campos.length, 9);
  assert.equal(resumen.imagenes, 4, 'f1, f2, foto de H-2 y su miniatura');
  assert.ok(resumen.bytesDespues < 5000, `quedan ${resumen.bytesDespues} B`);
});

test('migrar: sube cada imagen una vez, parcha por registro con update y queda 0 Base64', async () => {
  const nodo = nodoEjemplo();
  const { subir, subidas } = cloudinaryFalso();
  const escrituras = [];
  let respaldo = null;
  const res = await migrarFotos({
    ids: Object.keys(nodo),
    leer: async (id) => JSON.parse(JSON.stringify(nodo[id])),
    escribir: async (id, parche) => {
      escrituras.push({ id, parche });
      for (const [ruta, v] of Object.entries(parche)) { const p = ruta.split('/'); let o = nodo[id]; for (const k of p.slice(0, -1)) o = o[k]; o[p[p.length - 1]] = v; }
    },
    subir, respaldo: (r) => { respaldo = JSON.parse(JSON.stringify(r)); }
  });
  assert.equal(contieneBase64(nodo), false);
  assert.equal(subidas.length, 3, 'f1, f2 y la foto de H-2 (la miniatura junto a una URL remota no se sube)');
  assert.deepEqual(escrituras.map((e) => e.id), ['TER-1-MH27207', 'H-2']);
  for (const e of escrituras) for (const k of Object.keys(e.parche)) assert.ok(!k.includes('..') && k.split('/').length <= 3, `ruta por campo ${k}`);
  const t = nodo['TER-1-MH27207'];
  assert.equal(t.media[0].url, t.adjuntos[0].url);
  assert.match(t.adjuntos[0].thumbUrl, /\/upload\/w_400,c_limit,q_auto,f_auto\//);
  assert.match(t.foto, /\/upload\/w_400,c_limit,q_auto,f_auto\//);
  assert.equal(nodo['H-2'].adjuntos[0].thumbUrl, miniaturaDe(CLD));
  assert.ok(respaldo && respaldo.registros['TER-1-MH27207'] && esBase64(respaldo.registros['TER-1-MH27207'].foto), 'respaldo con el valor original');
  assert.equal(respaldo.registros['H-3'], undefined, 'el respaldo lleva solo lo que se cambia');
  assert.equal(res.registros, 2);
  assert.ok(res.bytesDespues < 4000);
  // idempotente: otra pasada no sube ni escribe
  const n = escrituras.length;
  const res2 = await migrarFotos({ ids: Object.keys(nodo), leer: async (id) => nodo[id], escribir: async () => { throw new Error('no debe escribir'); }, subir });
  assert.equal(res2.registros, 0); assert.equal(escrituras.length, n); assert.equal(subidas.length, 3);
});

test('reanudable: si una subida falla sigue con el resto y la próxima pasada reutiliza la caché', async () => {
  const nodo = nodoEjemplo();
  const { subir, subidas } = cloudinaryFalso({ fallarEn: 1 });
  const cache = {};
  const guardadas = [];
  const op = {
    ids: Object.keys(nodo), cache, guardarCache: (c) => guardadas.push(Object.keys(c).length),
    leer: async (id) => JSON.parse(JSON.stringify(nodo[id])),
    escribir: async (id, parche) => { for (const [ruta, v] of Object.entries(parche)) { const p = ruta.split('/'); let o = nodo[id]; for (const k of p.slice(0, -1)) o = o[k]; o[p[p.length - 1]] = v; } },
    subir
  };
  const r1 = await migrarFotos(op);
  assert.ok(r1.errores.length > 0, 'hubo un error');
  assert.equal(contieneBase64(nodo), true, 'queda lo que falló');
  assert.ok(guardadas.length >= 2, 'la caché se guarda tras cada subida');
  const antes = subidas.length;
  const r2 = await migrarFotos(op);
  assert.equal(r2.errores.length, 0);
  assert.equal(contieneBase64(nodo), false);
  assert.ok(subidas.length - antes <= 1, 'no vuelve a subir lo ya subido');
  assert.ok(r2.reutilizadas >= 1, 'usa la caché hash → secure_url');
});

test('parche: nunca Base64 y una subida que no devuelve https se trata como error', async () => {
  const r = await parcheMigracion({ foto: B64(50) }, { subir: async () => 'data:image/jpeg;base64,NO' });
  assert.deepEqual(r.parche, {});
  assert.equal(r.errores.length, 1);
});

test('bytes: la forma real (3 fotos de ~200 KB en media y adjuntos) baja de cientos de KB a < 2 KB', async () => {
  const reg = nodoEjemplo()['TER-1-MH27207'];
  const antes = bytesJson(reg);
  const { parche } = await parcheMigracion(reg, cloudinaryFalso());
  const despues = JSON.parse(JSON.stringify(reg));
  for (const [ruta, v] of Object.entries(parche)) { const p = ruta.split('/'); let o = despues; for (const k of p.slice(0, -1)) o = o[k]; o[p[p.length - 1]] = v; }
  assert.ok(antes > 700000);
  assert.ok(bytesJson(despues) < 2500, `${bytesJson(despues)} B`);
});

test('escritores: Terreno, Hallazgos web e importación pasan por la guardia y no generan dataURL para la RTDB', () => {
  const sync = leer('js/terreno-sync.js');
  assert.doesNotMatch(sync, /readAsDataURL|toDataURL|miniaturaBajoLimite/);
  assert.match(sync, /registroSinBase64\(findingPayload, cleanId\)/);
  assert.match(sync, /miniaturaDe\(url, m\.tipo\)/);
  const h = leer('js/hallazgos.js');
  assert.doesNotMatch(h, /adjuntoSoloMiniatura|miniaturaBajoLimite/);
  assert.match(h, /limpiarCambiosBase64\(f, prevObj\)/);
  assert.match(h, /adjuntos\.push\(adjuntoPendiente\(m\)\)/);
  assert.match(h, /await subirBase64Importados\(nuevosJson\)/);
  // la portada solo acepta https
  assert.match(h, /const coverPhoto = \/\^https:\\\/\\\/\/i\.test\(rawCover\) \? rawCover : '';/);
  // la migración solo usa el preset sin firma (sin API secret) y update() por registro
  const mig = leer('js/hallazgos-fotos-migracion.js');
  assert.doesNotMatch(mig, /api_secret|apiSecret|api_key|\bset\(/);
  assert.match(mig, /update\(ref\(db, `\$\{NODO\}\/\$\{id\}`\), parche\)/);
});
