// ============================================================================
// lubricante-grado-core.test.mjs — grado ISO VG / SAE desde el nombre del
// lubricante del informe del laboratorio (nombres comerciales reales).
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { gradoLubricante, textoLubricanteComponente, BANDAS_SAE_100 } from '../js/lubricante-grado-core.js';
import { parsearGradoIsoVg } from '../js/tribologia-core.js';

const VG = [
  // VG explícito
  ['VG 320', 320, 'vg'], ['ISO VG320', 320, 'vg'], ['ISO VG 68', 68, 'vg'], ['iso vg-46', 46, 'vg'], ['VG:220', 220, 'vg'],
  ['ISO 220', 220, 'vg'], ['Aceite hidráulico ISO 46', 46, 'vg'], ['Engranajes ISO VG 680 EP', 680, 'vg'], ['VG 10', 10, 'vg'],
  ['Shell Omala S2 GX ISO VG 150', 150, 'vg'],
  // número de la serie
  ['Mobilgear 600 XP 320', 320, 'serie'], ['Mobilgear 600 XP 220', 220, 'serie'], ['Omala S2 GX 220', 220, 'serie'],
  ['Shell Omala S4 WE 460', 460, 'serie'], ['Shell Tellus S2 MX 46', 46, 'serie'], ['Tellus S2 M 68', 68, 'serie'],
  ['Mobil SHC 630', 220, 'serie'], ['Mobil SHC 634', 460, 'serie'], ['MOBIL SHC 632', 320, 'serie'], ['Mobilgear 627', 100, 'serie'],
  ['Mobil SHC 525', 46, 'serie'], ['Mobil DTE 25', 46, 'serie'], ['MOBIL DTE 26', 68, 'serie'], ['Mobil DTE 732', 32, 'serie'],
  ['Mobil DTE Oil Heavy Medium', 68, 'serie'], ['Mobil DTE 10 Excel 46', 46, 'serie'], ['Mobilgear SHC XMP 320', 320, 'serie'],
  ['Castrol Alpha SP 320', 320, 'serie'], ['Castrol Hyspin AWS 68', 68, 'serie'], ['Castrol Optigear Synthetic X 320', 320, 'serie'],
  ['Texaco Meropa 220', 220, 'serie'], ['Chevron Rando HD 68', 68, 'serie'], ['Total Carter EP 680', 680, 'serie'],
  ['Klüber GEM 1-460 N', 460, 'serie'], ['Spartan EP 220', 220, 'serie'], ['Mobil Glygoyle 460', 460, 'serie'],
  ['Shell Morlina S2 BL 10', null, ''], ['Tellus S2 MX 46 (20 L)', 46, 'serie'], ['Mobil Gear 600 XP 150 balde 208 L', 150, 'serie']
];

test('ISO VG: explícito > serie del producto (tablas y número final)', () => {
  VG.forEach(([t, g, tipo]) => {
    const r = gradoLubricante(t);
    assert.equal(r.vg, g, t);
    assert.equal(r.tipo, tipo, t);
    if (g) assert.equal(r.etiqueta, `VG ${g}`);
  });
});

test('SAE: no inventa VG; banda a 100 °C (J300 motor y J306 engranajes)', () => {
  const casos = [
    ['SAE 15W-40', '15W-40', [12.5, 16.3]], ['Shell Rimula R4 X 15W-40', '15W-40', [12.5, 16.3]], ['SAE 50', '50', [16.3, 21.9]],
    ['Mobil Delvac 1300 Super 15W40', '15W-40', [12.5, 16.3]], ['SAE 30', '30', [9.3, 12.5]], ['Mobilube HD 80W-90', '80W-90', [13.5, 18.5]],
    ['SAE 85W-140', '85W-140', [24.0, 32.5]], ['SAE 10W', '10W', [4.1, null]], ['Mobil 1 0W-20', '0W-20', [6.9, 9.3]],
    ['SAE 10W-30 TO-4', '10W-30', [9.3, 12.5]], ['Spirax S2 A 80W-90', '80W-90', [13.5, 18.5]]
  ];
  casos.forEach(([t, sae, banda]) => {
    const r = gradoLubricante(t);
    assert.equal(r.tipo, 'sae', t);
    assert.equal(r.vg, null, t);
    assert.equal(r.sae, sae, t);
    assert.deepEqual(r.banda100, banda, t);
    assert.equal(r.etiqueta, `SAE ${sae}`);
  });
  assert.deepEqual(BANDAS_SAE_100[40], [12.5, 16.3]);
});

test('ATF, grasa y vacíos: no aplica', () => {
  ['ATF Dexron III', 'Mobil ATF 220', 'Dexron VI', 'Allison TES-295'].forEach((t) => {
    assert.equal(gradoLubricante(t).tipo, 'atf', t);
    assert.equal(gradoLubricante(t).vg, null, t);
  });
  ['Grasa EP2', 'GRASA LITIO NLGI 2', 'Mobilux EP 2', 'Shell Gadus S2 V220 2', 'Mobilith SHC 460', 'SKF LGEP 2'].forEach((t) => {
    assert.equal(gradoLubricante(t).tipo, 'grasa', t);
    assert.equal(gradoLubricante(t).vg, null, t);
  });
  ['', '—', 'SINREG', 'N/A', null, undefined, 'Aceite reductor', 'ISO 4406'].forEach((t) => assert.equal(gradoLubricante(t).vg, null, String(t)));
});

test('parsearGradoIsoVg (tribologia-core) usa el mismo lector', () => {
  assert.equal(parsearGradoIsoVg('Mobilgear 600 XP 320'), 320);
  assert.equal(parsearGradoIsoVg('Mobil SHC 634'), 460);
  assert.equal(parsearGradoIsoVg('Mobil DTE 25'), 46);
  assert.equal(parsearGradoIsoVg('SAE 15W-40'), null);
  assert.equal(parsearGradoIsoVg('Grasa EP2'), null);
});

test('texto del lubricante: ficha (lubricante / producto / aceite) o la muestra más nueva', () => {
  assert.equal(textoLubricanteComponente({ meta: { lubricante: 'Omala S2 GX 220' } }), 'Omala S2 GX 220');
  assert.equal(textoLubricanteComponente({ meta: { lubricante: '', producto: 'Tellus S2 MX 46' } }), 'Tellus S2 MX 46');
  assert.equal(textoLubricanteComponente({ meta: {}, samples: [{ lubricante: 'VG 150' }, { producto: 'VG 220' }] }), 'VG 220');
  assert.equal(textoLubricanteComponente({ meta: { lubricante: '—' } }), '');
  assert.equal(textoLubricanteComponente(null), '');
});
