// Fotos de placa de Terreno → ficha técnica del equipo (js/fichas-fotos-core.js).
// Solo administrador/analista; al sincronizar el reporte; idempotente; sin duplicar
// la subida/compresión de la ficha (js/fichas-fotos.js la comparten ambos módulos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NODO_FICHAS, LIMITE_RTDB_BYTES, COMPRESION, ETIQUETAS_PLACA, mhFichaValido, puedeEscribirFicha, esFotoPlaca,
  idFotoTerreno, metaFoto, contarFotos, cambiosFotoFicha, planPlacasTerreno, copiarPlacasAFicha,
  avisoPlacasTerreno, origenFotoFicha
} from '../js/fichas-fotos-core.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => readFileSync(path.join(RAIZ, f), 'utf8');

const MEDIA = [
  { id: 'img-3', tipo: 'image', etiqueta: '', blob: 'b3' },
  { id: 'img-1', tipo: 'image', etiqueta: 'Placa Motor', blob: 'b1' },
  { id: 'vid-9', tipo: 'video', etiqueta: '', blob: 'v9' },
  { id: 'img-2', tipo: 'image', etiqueta: 'Placa Reductor', blob: 'b2' }
];
const REP = 'TER-1766000000000-MH5101';

test('constantes iguales a las de la ficha y las etiquetas de terreno.js', () => {
  assert.equal(NODO_FICHAS, 'moncon_fichas_equipo_v1');
  assert.equal(LIMITE_RTDB_BYTES, 350 * 1024);
  assert.deepEqual(COMPRESION.normal, { max: 1600, calidad: 0.82 });
  assert.deepEqual(COMPRESION.rtdb, { max: 1280, calidad: 0.7 });
  const terreno = leer('js/terreno.js');
  ETIQUETAS_PLACA.forEach((e) => assert.ok(terreno.includes(`'${e}'`), e));
});

test('MH y rol: mismo criterio que canWrite() y la regla de RTDB', () => {
  assert.ok(mhFichaValido('MH5101'));
  assert.ok(mhFichaValido('MH510A'));
  assert.ok(!mhFichaValido('mh5101'));
  assert.ok(!mhFichaValido('MH51'));
  assert.ok(!mhFichaValido('XX5101'));
  assert.ok(puedeEscribirFicha('administrador'));
  assert.ok(puedeEscribirFicha('Analista'));
  ['tecnico', 'supervisor', 'mandante', '', null, undefined].forEach((r) => assert.ok(!puedeEscribirFicha(r), String(r)));
  assert.ok(esFotoPlaca({ tipo: 'image', etiqueta: 'Placa Caja Rodam.' }));
  assert.ok(!esFotoPlaca({ tipo: 'image', etiqueta: '' }));
  assert.ok(!esFotoPlaca({ tipo: 'video', etiqueta: 'Placa Motor' }));
});

test('id determinista por reporte + posición, válido como llave RTDB', () => {
  assert.equal(idFotoTerreno(REP, 1), idFotoTerreno(REP, 1));
  assert.notEqual(idFotoTerreno(REP, 1), idFotoTerreno(REP, 2));
  assert.notEqual(idFotoTerreno(REP, 1), idFotoTerreno('TER-1-MH5102', 1));
  assert.doesNotMatch(idFotoTerreno('a.b#c$d[e]/f', 0), /[.#$[\]/]/);
});

test('plan: guarda solo placas, ordenadas por id local; el orden de llegada no cambia los ids', () => {
  const p = planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: MEDIA, rol: 'analista' });
  assert.equal(p.estado, 'guardar');
  assert.deepEqual(p.fotos.map((f) => [f.etiqueta, f.indice]), [['Placa Motor', 0], ['Placa Reductor', 1]]);
  const p2 = planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: [...MEDIA].reverse(), rol: 'analista' });
  assert.deepEqual(p2.fotos.map((f) => f.id), p.fotos.map((f) => f.id));
});

test('plan: técnico → sin_permiso; MH inválido → sin_mh; sin placas → nada', () => {
  assert.equal(planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: MEDIA, rol: 'tecnico' }).estado, 'sin_permiso');
  assert.equal(planPlacasTerreno({ reporteId: REP, mh: 'BOMBA-1', media: MEDIA, rol: 'administrador' }).estado, 'sin_mh');
  assert.equal(planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: [MEDIA[0]], rol: 'administrador' }).estado, 'sin_placas');
  assert.equal(avisoPlacasTerreno({ estado: 'sin_placas' }), null);
  assert.match(avisoPlacasTerreno({ estado: 'sin_permiso', total: 1 }).mensaje, /No se agregó a la ficha técnica: solo administrador o analista/);
  assert.match(avisoPlacasTerreno({ estado: 'sin_mh', total: 2 }).mensaje, /código MH válido/);
});

test('meta y cambios: mismo formato que subirFoto de la ficha, en una sola escritura', () => {
  const meta = metaFoto({ url: '', path: 'x', kb: 120.4, subidoEn: 5, subidoPor: 'ana@x', etiqueta: 'Placa Motor', origen: 'terreno', reporteId: REP });
  assert.deepEqual(meta, { url: '', path: '', tipo: 'placa', kb: 120, subidoEn: 5, subidoPor: 'ana@x', etiqueta: 'Placa Motor', origen: 'terreno', reporteId: REP });
  assert.deepEqual(metaFoto({ url: 'https://s/x.jpg', path: 'fichas_equipo/MH5101/fotos/f1.jpg', kb: 1, subidoEn: 1, subidoPor: '' }),
    { url: 'https://s/x.jpg', path: 'fichas_equipo/MH5101/fotos/f1.jpg', tipo: 'placa', kb: 1, subidoEn: 1, subidoPor: '' });
  const c = cambiosFotoFicha({ mh: 'MH5101', id: 't1', meta, data: 'data:image/jpeg;base64,AA', nFotos: 3 });
  assert.deepEqual(Object.keys(c).sort(), [
    'moncon_fichas_equipo_v1/archivos/MH5101/t1',
    'moncon_fichas_equipo_v1/fichas/MH5101/fotos/t1',
    'moncon_fichas_equipo_v1/indice/MH5101/nFotos'
  ]);
  assert.deepEqual(c['moncon_fichas_equipo_v1/archivos/MH5101/t1'], { data: 'data:image/jpeg;base64,AA' });
  assert.ok(!('moncon_fichas_equipo_v1/archivos/MH5101/t1' in cambiosFotoFicha({ mh: 'MH5101', id: 't1', meta, nFotos: 1 })));
  assert.equal(contarFotos({ a: 1, b: 1 }, ['b']), 2);
  assert.equal(contarFotos({ a: 1 }, ['c']), 2);
});

function falsoRtdb(inicial = {}) {
  const fotos = { ...inicial };
  const escrituras = [];
  let nFotos = Object.keys(fotos).length;
  return {
    fotos, escrituras, get nFotos() { return nFotos; },
    leerFotos: async () => ({ ...fotos }),
    escribir: async (cambios) => {
      escrituras.push(cambios);
      for (const [k, v] of Object.entries(cambios)) {
        const m = k.match(/fichas\/MH5101\/fotos\/(.+)$/);
        if (m) fotos[m[1]] = v;
        if (k.endsWith('/nFotos')) nFotos = v;
      }
    }
  };
}

test('copia: una escritura atómica por foto con origen terreno y reporteId', async () => {
  const db = falsoRtdb({ f1: { tipo: 'placa' } });
  const plan = planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: MEDIA, rol: 'administrador' });
  const r = await copiarPlacasAFicha({
    plan, reporteId: REP, subidoPor: 'ana', ahora: () => 7,
    leerFotos: db.leerFotos, escribir: db.escribir,
    preparar: async () => ({ url: '', path: '', data: 'data:image/jpeg;base64,AA', kb: 100 })
  });
  assert.deepEqual([r.guardadas, r.yaEstaban, r.fallidas], [2, 0, 0]);
  assert.equal(db.escrituras.length, 2);
  assert.equal(db.nFotos, 3);
  const meta = db.fotos[idFotoTerreno(REP, 0)];
  assert.equal(meta.origen, 'terreno');
  assert.equal(meta.reporteId, REP);
  assert.equal(meta.etiqueta, 'Placa Motor');
  assert.equal(meta.tipo, 'placa');
  assert.match(avisoPlacasTerreno(r).mensaje, /2 fotos de placa agregadas a la ficha técnica de MH5101/);
});

test('copia idempotente: un reintento de la sincronización no duplica ni recuenta', async () => {
  const db = falsoRtdb();
  const plan = planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: MEDIA, rol: 'analista' });
  let subidas = 0;
  const args = { plan, reporteId: REP, leerFotos: db.leerFotos, escribir: db.escribir, preparar: async () => { subidas += 1; return { url: 'https://s/x.jpg', path: 'p', kb: 1 }; } };
  await copiarPlacasAFicha(args);
  const r2 = await copiarPlacasAFicha(args);
  assert.deepEqual([r2.guardadas, r2.yaEstaban], [0, 2]);
  assert.equal(subidas, 2);
  assert.equal(Object.keys(db.fotos).length, 2);
  assert.equal(db.nFotos, 2);
  assert.equal(avisoPlacasTerreno(r2), null);
});

test('copia: una foto que falla no detiene a la otra y se avisa', async () => {
  const db = falsoRtdb();
  const plan = planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: MEDIA, rol: 'analista' });
  const r = await copiarPlacasAFicha({
    plan, reporteId: REP, leerFotos: db.leerFotos, escribir: db.escribir,
    preparar: async (f) => { if (f.etiqueta === 'Placa Motor') throw new Error('imagen dañada'); return { url: '', data: 'data:image/jpeg;base64,AA', kb: 1 }; }
  });
  assert.deepEqual([r.guardadas, r.fallidas], [1, 1]);
  assert.match(r.errores[0], /Placa Motor: imagen dañada/);
  assert.match(avisoPlacasTerreno(r).mensaje, /una foto de placa no se pudo agregar a la ficha técnica de MH5101/);
});

test('copia sin permiso no lee ni escribe nada', async () => {
  const plan = planPlacasTerreno({ reporteId: REP, mh: 'MH5101', media: MEDIA, rol: 'tecnico' });
  const nada = async () => { throw new Error('no debía llamarse'); };
  const r = await copiarPlacasAFicha({ plan, reporteId: REP, leerFotos: nada, escribir: nada, preparar: nada });
  assert.equal(r.estado, 'sin_permiso');
  assert.equal(r.guardadas, 0);
});

test('origen en la ficha: «Terreno · etiqueta» y enlace al hallazgo', () => {
  assert.equal(origenFotoFicha({ tipo: 'placa' }), null);
  assert.deepEqual(origenFotoFicha({ origen: 'terreno', etiqueta: 'Placa Motor', reporteId: REP }),
    { texto: 'Terreno · Placa Motor', enlace: `./hallazgos.html?id=${REP}` });
  assert.equal(origenFotoFicha({ origen: 'terreno' }).enlace, '');
});

test('cableado: terreno-sync copia tras escribir el hallazgo y antes de borrar los blobs, sin romper el envío', () => {
  const sync = leer('js/terreno-sync.js');
  const iSet = sync.indexOf('await set(ref(db, `${NODE_HALLAZGOS}/${cleanId}`)');
  const iCopia = sync.indexOf('await copiarPlacasAFichaSinBloquear(report, cleanId, mediaRecords)');
  // Plan Spark: liberarMediaEnviada borra lo subido a la nube y conserva los originales locales
  const iBorra = sync.indexOf('await liberarMediaEnviada(report, uploadedMedia, NODE_HALLAZGOS, cleanId)');
  assert.ok(iSet > 0 && iCopia > iSet && iBorra > iCopia, 'orden set → copia → borrar blobs');
  const fn = sync.slice(sync.indexOf('async function copiarPlacasAFichaSinBloquear'), sync.indexOf('export async function syncSingleReport'));
  assert.match(fn, /try \{[\s\S]*guardarPlacasTerreno[\s\S]*\} catch \(err\) \{[\s\S]*return null;/);
  assert.match(fn, /rol: auth\.role/);
  assert.match(leer('js/terreno.js'), /ev\.type === 'ficha' && ev\.mensaje/);
});

test('una sola implementación de subida/compresión: la ficha usa js/fichas-fotos.js', () => {
  const ficha = leer('js/fichas-equipo.js');
  assert.doesNotMatch(ficha, /function comprimir\(|async function subirConRespaldo|const blobADataUrl|cargarStorage/);
  assert.match(ficha, /from '\.\/fichas-fotos\.js\?v=/);
  assert.match(ficha, /origenFotoFicha\(f\)/);
  assert.match(ficha, /data-ocr=/, 'el botón «Leer placa» sigue en todas las fotos');
  const comp = leer('js/fichas-fotos.js');
  assert.match(comp, /LIMITE_RTDB_BYTES/);
  assert.match(comp, /COMPRESION\.rtdb\.max, COMPRESION\.rtdb\.calidad/);
  assert.match(comp, /archivos|copiarPlacasAFicha/);
});

test('terreno-sync: Plan Spark no bloquea reportes con STORAGE_NO_DISPONIBLE y sincroniza adjuntos/fechaDeteccion', () => {
  const sync = leer('js/terreno-sync.js');
  assert.doesNotMatch(sync, /throw err;[\s\S]*STORAGE_NO_DISPONIBLE|code = 'STORAGE_NO_DISPONIBLE'/);
  assert.match(sync, /async function prepararAdjuntoRtdb/);
  assert.match(sync, /adjuntoPendiente\(m\)/);
  assert.match(sync, /adjuntos: uploadedMedia/);
  assert.match(sync, /fechaDeteccion: report\.fecha/);
  assert.match(sync, /severidad,/);
  assert.match(leer('js/hallazgos.js'), /data:image\\\/\(jpeg\|png\|webp\);base64,/);
});

test('reglas de Firebase sin cambios para el nodo de fichas (escritura solo admin/analista)', () => {
  const reglas = JSON.parse(leer('firebase-rules.json')).rules.moncon_fichas_equipo_v1;
  assert.match(reglas['.write'], /'administrador'/);
  assert.match(reglas['.write'], /'analista'/);
  assert.doesNotMatch(reglas['.write'], /tecnico/);
});

test('hallazgos.html abre el detalle con ?id= (enlace «Ver reporte» de la ficha)', () => {
  const h = leer('js/hallazgos.js');
  assert.match(h, /function abrirHallazgoDeUrl\(\)/);
  assert.match(h, /get\('id'\)/);
  assert.match(h, /renderAll\(\);\r?\n  abrirHallazgoDeUrl\(\);/);
});
