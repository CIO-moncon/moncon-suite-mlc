// PDF de Seguridad (Condiciones Inseguras): la galería debe llegar a jsPDF como dataURL.
// Antes pasaba { src } y pdf-report.js solo dibuja { dataUrl }: todas las fotos salían
// "Foto no disponible". Ahora usa la misma regla y la misma descarga que Hallazgos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planFotosSeguridad, MAX_FOTOS_SEGURIDAD } from '../js/hallazgos-pdf-core.js';

const ORIG = 'https://res.cloudinary.com/bdxmtmit/image/upload/v1798624633/cpf_terreno_seguridad/s.jpg';
const PDF = 'https://res.cloudinary.com/bdxmtmit/image/upload/w_1024,c_limit,q_auto:good,f_jpg/v1798624633/cpf_terreno_seguridad/s.jpg';
const CHICA = 'https://res.cloudinary.com/bdxmtmit/image/upload/w_400,c_limit,q_auto:good,f_jpg/v1798624633/cpf_terreno_seguridad/s.jpg';
const rep = (extra = {}) => ({ id: 'S1', area: 'AREA 49', lugar: 'Correa 3', fecha: '30/12/26', riesgo: 'ALTO', estado: 'ABIERTO', ...extra });

test('Cloudinary: 2 por fila → derivado w_1024 JPEG; 4 por fila → w_400', () => {
  const r = rep({ adjuntos: { '-Nk1': { id: 'a1', tipo: 'image', url: ORIG, thumbUrl: ORIG } } });
  const plan = planFotosSeguridad([r]);
  assert.equal(plan.columnas, 2);
  assert.deepEqual(plan.items, [{ id: 'S1', fuente: PDF, caption: 'AREA 49 · Correa 3 (30/12/26) — ALTO' }]);
  assert.equal(planFotosSeguridad([r], { columnas: 4 }).items[0].fuente, CHICA);
});

test('original solo en el teléfono → URL + localId; Storage tal cual; sin Base64 ni videos', () => {
  const mini = 'https://firebasestorage.googleapis.com/v0/b/x/o/mini.jpg?alt=media';
  const st = 'https://firebasestorage.googleapis.com/v0/b/x/o/s.jpg?alt=media';
  const r = rep({ adjuntos: [
    { id: 'loc1', tipo: 'image', url: mini, thumbUrl: '', originalLocal: true },
    { id: 'v1', tipo: 'video', url: 'https://res.cloudinary.com/bdxmtmit/video/upload/v1/x.mp4' },
    { id: 's1', tipo: 'image', url: st, thumbUrl: 'data:image/jpeg;base64,T' },
    { id: 'b1', tipo: 'image', url: 'data:image/jpeg;base64,' + 'B'.repeat(2000) }
  ] });
  const it = planFotosSeguridad([r]).items;
  assert.deepEqual(it.map((x) => [x.fuente, x.localId]), [[mini, 'loc1'], [st, undefined]]);
  // portada antigua sin adjuntos
  assert.equal(planFotosSeguridad([rep({ foto: ORIG })]).items[0].fuente, PDF);
});

test('tope: 2 fotos por reporte y 24 en total', () => {
  const muchos = Array.from({ length: 20 }, (_, i) => rep({ id: 'S' + i, adjuntos: [1, 2, 3].map((k) => ({ id: `a${i}${k}`, tipo: 'image', url: ORIG })) }));
  const items = planFotosSeguridad(muchos).items;
  assert.equal(items.length, MAX_FOTOS_SEGURIDAD);
  assert.equal(items.filter((x) => x.id === 'S0').length, 2);
});

test('hallazgos-seguridad.js entrega dataURL a la galería (no { src })', () => {
  const s = fs.readFileSync(new URL('../js/hallazgos-seguridad.js', import.meta.url), 'utf8');
  const fn = s.slice(s.indexOf('async function exportarPdfSeguridad'), s.indexOf('function enlazarEventos'));
  assert.doesNotMatch(fn, /\bsrc:\s/);
  assert.match(fn, /planFotosSeguridad\(visibles\)/);
  assert.match(fn, /await usarOriginalesLocalesPdf\(plan\.items, 'fuente', 'localId'\)/);
  assert.match(fn, /await cargarFotosPdf\(plan\.items, /);
  assert.match(s, /from '\.\/pdf-fotos\.js\?v=/);
});
