// ============================================================================
// tests/tema-contraste.test.mjs — Tema único Tremor: sin tema del día ni tarjetas
// antiguas, vistas densas en zona neutra. El contraste real (claro y oscuro) lo
// miden en Chromium tests/e2e/contraste-claro.mjs, axe-login y axe en vivo.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { esPaginaTremor, marcadoPagina } from './marcado-paginas.mjs';

test('todas las páginas son Tremor y ninguna enlaza el tema del día ni la biblioteca de tarjetas', () => {
  const paginas = fs.readdirSync('.').filter((f) => f.endsWith('.html'));
  for (const pag of paginas) {
    const html = fs.readFileSync(pag, 'utf8');
    assert.ok(esPaginaTremor(pag), `${pag} debe estar en Tremor`);
    assert.ok(!html.includes('tema-dia') && !html.includes('tarjetas.js'), `${pag} no debe cargar el tema del día ni las tarjetas antiguas`);
    assert.ok(html.includes('./js/tema-tremor.js') && html.includes('./css/tremor.css'), `${pag} debe cargar el tema Tremor`);
  }
  for (const f of ['js/tema-dia.js', 'css/tema-dia.css', 'js/tarjetas.js']) assert.ok(!fs.existsSync(f), `${f} ya no existe`);
});

test('ningún módulo de js/ ni src/ lee el tema del día', () => {
  const fuentes = [
    ...fs.readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
    ...fs.readdirSync('src', { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `src/${f}`)
  ];
  for (const f of fuentes) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /MonconTemaDia|moncon-tema-dia-change|diaModoSelect|montarSelectorModo/, `${f} aún usa el tema del día`);
  }
});

test('vistas densas usan zona neutra (<main data-zona-datos="neutra">)', () => {
  for (const pag of ['ciclos.html', 'control-sap.html', 'sensores-dynamox.html', 'centro-operaciones.html', 'mapa-planta.html']) {
    const html = marcadoPagina(pag);
    assert.ok(/<main[^>]*data-zona-datos="neutra"/.test(html), `${pag} debe marcar <main data-zona-datos="neutra"> según punto 48`);
  }
});
