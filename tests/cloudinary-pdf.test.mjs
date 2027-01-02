// PDF de hallazgos con originales en Cloudinary: URL transformada (nítida y liviana)
// y original local del teléfono cuando el adjunto quedó en Plan Spark.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fotosDeHallazgo, planFotos, prepararLaminasHallazgosVisual } from '../js/hallazgos-pdf-core.js';

const ORIG = 'https://res.cloudinary.com/bdxmtmit/image/upload/v1798624633/cpf_terreno_hallazgos/a.jpg';
const PDF = 'https://res.cloudinary.com/bdxmtmit/image/upload/w_1024,c_limit,q_auto:good,f_jpg/v1798624633/cpf_terreno_hallazgos/a.jpg';
const CHICA = 'https://res.cloudinary.com/bdxmtmit/image/upload/w_400,c_limit,q_auto:good,f_jpg/v1798624633/cpf_terreno_hallazgos/a.jpg';
const hz = (extra = {}) => ({ id: 'H1', equipo: 'MH2704', area: 'AREA 49', componente: 'Motor', severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: '2026-12-30', descripcion: 'x', ...extra });

test('foto en Cloudinary: grande = original con w_1024 JPEG, chica = w_400', () => {
  const f = hz({ adjuntos: [{ id: 'a1', tipo: 'image', url: ORIG, thumbUrl: ORIG }] });
  assert.deepEqual(fotosDeHallazgo(f), [{ grande: PDF, chica: CHICA }]);
  assert.equal(planFotos([f]).items[0].fuente, PDF);
  // con muchos hallazgos (4 por fila) va la chica
  const muchos = Array.from({ length: 12 }, (_, i) => hz({ id: 'H' + i, adjuntos: [{ id: 'a' + i, tipo: 'image', url: ORIG, thumbUrl: ORIG }] }));
  assert.equal(planFotos(muchos).items[0].fuente, CHICA);
  // portada antigua en Cloudinary también se transforma
  assert.deepEqual(fotosDeHallazgo(hz({ foto: ORIG })), [{ grande: PDF, chica: CHICA }]);
});

test('presentación 16:9: la tarjeta usa el derivado del PDF', () => {
  const deck = prepararLaminasHallazgosVisual([hz({ adjuntos: [{ id: 'a1', tipo: 'image', url: ORIG, thumbUrl: ORIG }] })], { hoy: '2026-12-30', sel: { periodo: 'todo' } });
  const t = deck.laminas[0].tarjetas[0];
  assert.equal(t.fotoUrl, PDF);
  assert.equal(t.fotoLocalId, '');
});

test('original solo en el teléfono: URL remota + localId para usar el original si está aquí; pendiente sin URL no va', () => {
  const mini = 'https://firebasestorage.googleapis.com/v0/b/x/o/mini.jpg?alt=media';
  const f = hz({ adjuntos: [{ id: 'loc1', tipo: 'image', tipoOriginal: 'image', url: mini, thumbUrl: '', originalLocal: true }, { id: 'p1', tipo: 'image', url: '', thumbUrl: '', originalLocal: true, pendiente: true }] });
  assert.deepEqual(fotosDeHallazgo(f), [{ grande: mini, chica: mini, localId: 'loc1' }]);
  assert.deepEqual(fotosDeHallazgo(hz({ adjuntos: [{ id: 'b', tipo: 'image', url: 'data:image/jpeg;base64,MINI', originalLocal: true }] })), [], 'Base64 nunca va al PDF');
  const it = planFotos([f]).items[0];
  assert.equal(it.fuente, mini);
  assert.equal(it.localId, 'loc1');
  const deck = prepararLaminasHallazgosVisual([f], { hoy: '2026-12-30', sel: { periodo: 'todo' } });
  assert.equal(deck.laminas[0].tarjetas[0].fotoLocalId, 'loc1');
});

test('Storage queda igual; una miniatura en Base64 se reemplaza por la URL remota', () => {
  const st = 'https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg?alt=media';
  assert.deepEqual(fotosDeHallazgo(hz({ adjuntos: [{ id: 's', tipo: 'image', url: st, thumbUrl: 'data:image/jpeg;base64,T' }] })), [{ grande: st, chica: st }]);
});

test('hallazgos.js: el PDF busca el original local antes de descargar las fotos', () => {
  const src = fs.readFileSync(new URL('../js/hallazgos.js', import.meta.url), 'utf8');
  assert.match(src, /await usarOriginalesLocalesPdf\(plan\.items, 'fuente', 'localId'\)/);
  assert.match(src, /await usarOriginalesLocalesPdf\(tarjetasConFoto, 'fotoUrl', 'fotoLocalId'\)/);
  // la descarga (CORS → canvas → dataURL) vive en pdf-fotos.js, compartida con Seguridad
  assert.match(src, /from '\.\/pdf-fotos\.js\?v=/);
  const fotos = fs.readFileSync(new URL('../js/pdf-fotos.js', import.meta.url), 'utf8');
  assert.match(fotos, /fetch\(src, \{ signal: ctrl\.signal, mode: 'cors' \}\)/);
});
