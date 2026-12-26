// Nombres de archivo y referencias con un formato común; títulos en estilo oración.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nombreArchivoPdf, referenciaPdf, slugArchivo } from '../js/formato-cl.js';

test('nombreArchivoPdf: MONCON_<Modulo>_<detalle>_<aaaa-mm-dd>.pdf sin espacios ni tildes', () => {
  assert.equal(nombreArchivoPdf('Informe-Gestion', '26 noviembre a 25 diciembre 2026', '2026-12-26'), 'MONCON_Informe-Gestion_26-noviembre-a-25-diciembre-2026_2026-12-26.pdf');
  assert.equal(nombreArchivoPdf('Aceite', ['MH-2210', 'reductor'], '24-12-26'), 'MONCON_Aceite_MH-2210_reductor_2026-12-24.pdf');
  assert.equal(nombreArchivoPdf('Órbitas'), `MONCON_Orbitas_${new Date().getFullYear()}-` + nombreArchivoPdf('Órbitas').slice(-9));
  assert.equal(slugArchivo('Centro 360° · MH 2210'), 'Centro-360-MH-2210');
});

test('referenciaPdf: PREFIJO-aaaammdd[-detalle]', () => {
  assert.equal(referenciaPdf('CIC-', '2026-12-26'), 'CIC-20261226');
  assert.equal(referenciaPdf('ORB', '2026-12-26', 'mh 2210'), 'ORB-20261226-MH-2210');
});

test('PDF: todas las llamadas nombran el archivo con nombreArchivoPdf y sin títulos en mayúscula por palabra', () => {
  const malos = [];
  for (const f of fs.readdirSync('js').filter((x) => x.endsWith('.js')).map((x) => `js/${x}`)) {
    const src = fs.readFileSync(f, 'utf8');
    let i = 0;
    while ((i = src.indexOf('generateCorporatePdf({', i)) !== -1) {
      let k = src.indexOf('{', i); let depth = 0;
      for (; k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}' && --depth === 0) break; }
      const bloque = src.slice(i, k);
      for (const m of bloque.matchAll(/fileName: ([^,\n]+)/g)) {
        if (!/nombreArchivoPdf\(|^fileName$/.test(m[1])) malos.push(`${f}: ${m[1]}`);
      }
      i = k;
    }
    for (const m of src.matchAll(/^\s*title: [`'](Informe|Análisis|Lista|Ficha|Centro) ([A-ZÁÉÍÓÚ]\w+)/gm)) {
      if (!/^(OM|IA|SAP|MONCON)$/.test(m[2])) malos.push(`${f}: título "${m[0].trim()}"`);
    }
  }
  const om = fs.readFileSync('js/informes-om.js', 'utf8');
  assert.match(om, /const fileName = nombreArchivoPdf\('Informe-OM'/);
  assert.deepEqual(malos, []);
});
