// WhatsApp: nunca "undefined" ni "*undefined*" cuando falta área, componente, fecha u OM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { limpio, b, cerrar } from '../js/wa-texto.js';

test('wa-texto: valores vacíos usan el respaldo, nunca "undefined"', () => {
  assert.equal(limpio(undefined, 'sin área'), 'sin área');
  assert.equal(limpio(null), '—');
  assert.equal(limpio(NaN, 's/i'), 's/i');
  assert.equal(limpio('undefined', 'x'), 'x');
  assert.equal(limpio('  Chancado \n Primario '), 'Chancado Primario');
  assert.equal(b(undefined), '—');
  assert.equal(b(undefined, 'sin fecha'), 'sin fecha');
  assert.equal(b('Reductor Falk '), '*Reductor Falk*');
  assert.equal(b('*OM 3*'), '*OM 3*');
  assert.equal(cerrar(['a', null, '', '', '', 'b  ', false]), 'a\n\nb');
});

// Cuerpo de una función del módulo (hasta la siguiente declaración de nivel superior).
function cuerpo(src, nombre) {
  const i = src.indexOf(`function ${nombre}(`);
  assert.ok(i >= 0, `no existe ${nombre}`);
  const j = src.slice(i + 10).search(/\r?\n(async )?function |\r?\nexport /);
  return src.slice(i, j < 0 ? undefined : i + 10 + j);
}

test('WhatsApp de Hallazgos, Ciclos y Control SAP no interpolan campos opcionales sin respaldo', () => {
  const hal = fs.readFileSync('js/hallazgos.js', 'utf8');
  const cic = fs.readFileSync('js/ciclos.js', 'utf8');
  const sap = fs.readFileSync('js/control-sap.js', 'utf8');
  const malos = [];
  for (const [f, src, fns] of [['hallazgos', hal, ['openWhatsappReport', 'openAnalysisWhatsappReport']], ['ciclos', cic, ['openWhatsappModal']], ['control-sap', sap, ['buildWhatsappDailyMessage']]]) {
    for (const fn of fns) {
      const c = cuerpo(src, fn);
      for (const re of [/\$\{[a-z]\.area\}/, /\*\$\{[a-z]\.componente\}\*/, /\*\$\{[a-z]\.proximoSeg\}\*/, /OM \$\{[a-z]\.numeroOrden\}/, /\$\{[a-z]\.projectedPms\}/]) {
        if (re.test(c)) malos.push(`${f}.${fn}: ${re}`);
      }
    }
  }
  assert.deepEqual(malos, []);
});
