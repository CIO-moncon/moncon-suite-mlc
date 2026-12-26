// Faena y empresa salen de CONFIG_PLANTA: ni el motor PDF ni las llamadas las escriben a mano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { subtituloPdf, identidadPdf } from '../js/pdf-report.js';
import { CONFIG_PLANTA } from '../js/config-planta.js';

test('PDF: subtítulo y pie desde CONFIG_PLANTA.identidad', () => {
  const id = identidadPdf();
  assert.equal(id.planta, CONFIG_PLANTA.identidad.planta);
  assert.equal(subtituloPdf('Respaldo técnico SAP', '', null), `${CONFIG_PLANTA.identidad.organizacion} · ${CONFIG_PLANTA.identidad.planta} · Respaldo técnico SAP`);
});

test('PDF: sin nombre de faena ni empresa escritos a mano en el motor ni en las llamadas', () => {
  const malos = [];
  const motor = fs.readFileSync('js/pdf-report.js', 'utf8');
  if (/CPF Ingeniería|Mina Los Colorados/.test(motor.replace(/^\s*\/\/.*$/gm, ''))) malos.push('pdf-report.js');
  for (const f of fs.readdirSync('js').filter((x) => x.endsWith('.js')).map((x) => `js/${x}`).concat('index.html')) {
    const src = fs.readFileSync(f, 'utf8');
    let i = 0;
    while ((i = src.indexOf('generateCorporatePdf({', i)) !== -1) {
      const bloque = src.slice(i, i + 1200);
      if (/'CPF Ingeniería Ltda'|'Mina Los Colorados'/.test(bloque)) malos.push(f);
      i += 20;
    }
  }
  assert.deepEqual(malos, []);
});
