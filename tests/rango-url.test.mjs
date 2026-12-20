import test from 'node:test';
import assert from 'node:assert/strict';
import { leerRangoDeUrl, escribirRangoEnUrl, diasDePreset, etiquetaDePreset, valorUrlDePreset } from '../js/rango-url.js';

test('leerRangoDeUrl: presets conocidos', () => {
  assert.deepEqual(leerRangoDeUrl('?rango=7d'), { preset: '7d', from: '', to: '' });
  assert.deepEqual(leerRangoDeUrl('rango=30d'), { preset: '1m', from: '', to: '' });
  assert.deepEqual(leerRangoDeUrl('?mh=MH-123&rango=90D'), { preset: '3m', from: '', to: '' });
  assert.equal(leerRangoDeUrl('?rango=5y'), null);
  assert.equal(leerRangoDeUrl(''), null);
});

test('leerRangoDeUrl: personalizado gana, valida e invierte', () => {
  assert.deepEqual(leerRangoDeUrl('?rango=7d&desde=2026-11-01&hasta=2026-12-01'), { preset: 'all', from: '2026-11-01', to: '2026-12-01' });
  assert.deepEqual(leerRangoDeUrl('?desde=2026-12-01&hasta=2026-11-01'), { preset: 'all', from: '2026-11-01', to: '2026-12-01' });
  assert.deepEqual(leerRangoDeUrl('?desde=2026-02-30'), null);
  assert.deepEqual(leerRangoDeUrl('?hasta=2026-12-20'), { preset: 'all', from: '', to: '2026-12-20' });
});

test('escribirRangoEnUrl: conserva otros parámetros y limpia en "todo"', () => {
  assert.equal(escribirRangoEnUrl('?mh=MH-1', { preset: '7d' }), '?mh=MH-1&rango=7d');
  assert.equal(escribirRangoEnUrl('?mh=MH-1&rango=7d', { preset: 'all' }), '?mh=MH-1');
  assert.equal(escribirRangoEnUrl('?rango=7d', { preset: 'all', from: '2026-11-01', to: '' }), '?desde=2026-11-01');
  assert.equal(escribirRangoEnUrl('', { preset: 'all' }), '');
  const ida = escribirRangoEnUrl('', { preset: '1m' });
  assert.deepEqual(leerRangoDeUrl(ida), { preset: '1m', from: '', to: '' });
});

test('diasDePreset y etiquetas', () => {
  assert.equal(diasDePreset('24h'), 1);
  assert.equal(diasDePreset('7d'), 7);
  assert.equal(diasDePreset('3m'), 92);
  assert.equal(diasDePreset('last6'), null);
  assert.equal(diasDePreset('all'), null);
  assert.equal(valorUrlDePreset('12m'), '12m');
  assert.equal(etiquetaDePreset('xx'), 'Todo el historial');
});
