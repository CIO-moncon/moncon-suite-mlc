import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarMhLlave,
  normalizarFechaIso,
  calcularHuellaRegistro,
  calcularSha256Hex,
  llaveCiclos,
  llaveSap,
  llaveDynamox,
  llaveAceite,
  compararRegistrosIncrementales,
  partirEnLotes
} from '../js/import-incremental-core.js';

test('Normaliza MH escrito distinto al mismo código canónico', () => {
  assert.equal(normalizarMhLlave('mh 2712'), 'MH2712');
  assert.equal(normalizarMhLlave('MH-2712'), 'MH2712');
  assert.equal(normalizarMhLlave('MH02712'), 'MH2712');
  assert.equal(normalizarMhLlave('mh_2712a'), 'MH2712A');
});

test('Llave de Ciclos es idéntica aunque cambie el formato de fecha o MH', () => {
  const k1 = llaveCiclos({ e: 'mh-2712', fe: '17/12/2026', om: '40001234', ac: 'Inspección Vibración' });
  const k2 = llaveCiclos({ e: 'MH2712', fe: '2026-12-17', om: '40001234', ac: 'Inspección   Vibración' });
  assert.equal(k1, k2);
  assert.equal(k1, 'MH2712_2026-12-17_40001234_INSPECCION_VIBRACION');
});

test('Llaves de SAP, Dynamox y Aceite se calculan de sus datos', () => {
  assert.equal(llaveSap({ numeroOrden: '40009911', operacion: '0010' }), '40009911_0010');
  assert.equal(llaveDynamox({ dyid: 'DY-001/A', lastCollection: '2026-12-17T14:30:00' }), 'DY-001-A_2026-12-17T143000');
  assert.equal(llaveAceite({ idMuestra: 'LAB.2026#99' }), 'LAB-2026-99');
});

test('Huella ignora orden de propiedades, espacios extra y coma decimal', async () => {
  const h1 = await calcularHuellaRegistro({ e: 'MH2712', rms: '4,50', nota: '  OK   motor  ' });
  const h2 = await calcularHuellaRegistro({ nota: 'OK motor', rms: 4.5, e: 'MH2712' });
  assert.equal(h1, h2);
});

test('Comparador: solo la llave inexistente es nueva; las existentes se omiten aunque cambien', async () => {
  const base = { e: 'MH2712', fe: '2026-12-17', om: '40001234', ac: 'Vib', r: 1, m: '' };
  const hBase = await calcularHuellaRegistro(base);
  const kBase = llaveCiclos(base);

  const mod = { e: 'MH2713', fe: '2026-12-17', om: '40001235', ac: 'Vib', r: 0, m: 'Detenido' };
  const kMod = llaveCiclos(mod);
  const hModOld = await calcularHuellaRegistro({ ...mod, r: 1, m: '' });

  const nueva = { e: 'MH2714', fe: '2026-12-17', om: '40001236', ac: 'Vib', r: 1, m: '' };
  const kNueva = llaveCiclos(nueva);

  const huellasExistentes = {
    [kMod]: hModOld,
    [kBase]: hBase
  };

  // Filas en orden inverso al de la base
  const diff = await compararRegistrosIncrementales([
    { llave: kNueva, registro: nueva },
    { llave: kMod, registro: mod },
    { llave: kBase, registro: base }
  ], huellasExistentes);

  assert.equal(diff.nuevas.length, 1);
  assert.equal(diff.nuevas[0].llave, kNueva);
  assert.deepEqual(diff.modificadas.map((x) => x.llave), [kMod], 'la llave con otros valores queda para revisar campo por campo');
  assert.deepEqual(diff.yaExistian.map((x) => x.llave), [kBase]);
});

test('Mismo archivo dos veces produce mismo SHA-256 y cero escrituras', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5]);
  const s1 = await calcularSha256Hex(bytes);
  const s2 = await calcularSha256Hex(bytes);
  assert.equal(s1, s2);

  const rec = { e: 'MH2712', fe: '2026-12-17', om: '40001234', ac: 'Vib', r: 1 };
  const k = llaveCiclos(rec);
  const h = await calcularHuellaRegistro(rec);
  const diff = await compararRegistrosIncrementales([{ llave: k, registro: rec }], { [k]: h });
  assert.equal(diff.nuevas.length, 0);
  assert.equal(diff.modificadas.length, 0);
  assert.equal(diff.yaExistian.length, 1);
});

test('partirEnLotes respeta el máximo de 500 rutas por lote', () => {
  const entries = Array.from({ length: 1205 }, (_, i) => [`k_${i}`, i]);
  const lotes = partirEnLotes(entries, 500);
  assert.equal(lotes.length, 3);
  assert.equal(Object.keys(lotes[0]).length, 500);
  assert.equal(Object.keys(lotes[1]).length, 500);
  assert.equal(Object.keys(lotes[2]).length, 205);
});

test('construirResumenEquipoPatch conserva area y critico', async () => {
  const { construirResumenEquipoPatch } = await import('../js/import-incremental-core.js');
  const r = construirResumenEquipoPatch('MH3471', { area: ' Chancado ', critico: 1, ultimaMedicion: '2026-12-20' });
  assert.equal(r.area, 'Chancado');
  assert.equal(r.critico, true);
  const sinArea = construirResumenEquipoPatch('MH3471', { area: '' }, { area: 'Molienda' });
  assert.equal(sinArea.area, 'Molienda');
});
