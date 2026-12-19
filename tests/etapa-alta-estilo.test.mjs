// ============================================================================
// etapa-alta-estilo.test.mjs — Etapa ALTA del estilo Hark (fuentes, vidrio,
// píldoras de 44 px y encabezado oscuro flotante).
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const leer = (p) => fs.readFileSync(path.resolve(p), 'utf8');
const paginas = fs.readdirSync('.').filter((f) => f.endsWith('.html'));
const skin = leer('css/skin-hark.css');

test('#4 Geist y Geist Mono autoalojadas con @font-face relativo y swap', () => {
  assert.ok(!/@import\s+['"]@fontsource/.test(skin), 'skin-hark.css no debe importar paquetes npm sin build');
  for (const [familia, archivo] of [['Geist', 'Geist-Variable.woff2'], ['Geist Mono', 'GeistMono-Variable.woff2']]) {
    const bloque = skin.split('@font-face').find((b) => b.includes(`'${familia}'`) && b.includes(archivo));
    assert.ok(bloque, `Falta @font-face de ${familia}`);
    assert.match(bloque, /url\('\.\/fonts\//, `${familia} debe cargarse por ruta relativa`);
    assert.match(bloque, /font-display:\s*swap/, `${familia} debe usar font-display: swap`);
    const bin = fs.readFileSync(path.resolve('css/fonts', archivo));
    assert.equal(bin.subarray(0, 4).toString('latin1'), 'wOF2', `${archivo} debe ser woff2 real`);
  }
  assert.ok(fs.existsSync('css/fonts/OFL-Geist.txt'), 'Falta la licencia OFL de Geist');
});

test('#4 ninguna página enlaza Inter ni JetBrains Mono de Google Fonts', () => {
  for (const p of paginas) {
    const html = leer(p);
    assert.ok(!/fonts\.googleapis\.com\/css2\?family=(Inter|JetBrains)/.test(html), `${p} aún carga Inter/JetBrains`);
  }
});

test('#5 vidrio blur(50px) saturate(1.6) en el encabezado y no en zonas de datos', () => {
  const theme = leer('css/theme.css').replace(/\r\n/g, '\n');
  const header = theme.match(/html \.glass-header \{[^}]*\}/);
  assert.ok(header, 'Falta la regla html .glass-header');
  assert.match(header[0], /-webkit-backdrop-filter:\s*blur\(50px\) saturate\(1\.6\)/);
  assert.match(header[0], /[^-]backdrop-filter:\s*blur\(50px\) saturate\(1\.6\)/);
  const tvNone = theme.match(/html\.tv-mode \.glass-card,[\s\S]*?\{\s*backdrop-filter: none !important;/);
  assert.ok(tvNone && !tvNone[0].includes('.glass-header'), 'El modo TV no debe quitar el vidrio al encabezado');
  assert.ok(tvNone[0].includes('.mp-card'), 'Las tarjetas .mp-card (datos) siguen sin vidrio en TV');
  const datos = skin.match(/html\[data-skin="hark"\] \.module-card \{[^}]*\}/);
  assert.ok(datos && /backdrop-filter:\s*none/.test(datos[0]) && /--hark-data-bg/.test(datos[0]), 'Tarjetas de datos deben ser casi sólidas y sin vidrio');
  assert.match(skin, /--hark-data-bg: rgba\(255, 255, 255, 0\.9\d\)/, 'Fondo de datos claro casi sólido (≥0.90)');
});

test('#6 .mp-btn, .quick-pill y botones Tailwind: píldora 999px y 44 px de alto fuera de tablas', () => {
  const bloque = skin.slice(skin.lastIndexOf('/*', skin.indexOf('#6 BOTONES')), skin.indexOf('/* ---------- PANCHA COMO CHAT'));
  assert.ok(bloque.length > 0, 'Falta el bloque #6 en skin-hark.css');
  for (const sel of ['.mp-btn', '.quick-pill', '.rounded-lg']) assert.ok(bloque.includes(sel), `Falta ${sel}`);
  assert.match(bloque, /border-radius:\s*999px/);
  assert.match(bloque, /min-height:\s*44px/);
  assert.match(bloque, /:not\(:where\(table/, 'Las tablas densas deben quedar excluidas del alto de 44 px');
  assert.ok(!/\.mp-chip/.test(bloque.replace(/\/\*[\s\S]*?\*\//g, '')), 'Los chips de estado ISA no deben cambiar de tamaño');
});

test('#7 encabezado: píldora oscura flotante fija con texto #f5f5f7 en ambos temas', () => {
  const i = skin.indexOf('#7 ENCABEZADO');
  assert.ok(i > 0, 'Falta el bloque #7');
  const b = skin.slice(i);
  assert.match(b, /--hark-chrome-bg: rgba\(29, 29, 31, 0\.8\d\)/, 'Fondo grafito en tema claro');
  assert.match(b, /\[data-theme="dark"\][\s\S]*?--hark-chrome-bg: rgba\(22, 22, 24, 0\.8\d\)/, 'Fondo grafito en tema oscuro');
  assert.match(b, /--hark-chrome-text: #f5f5f7/);
  assert.match(b, /position: sticky !important;[\s\S]*?top: 8px/);
  assert.match(b, /backdrop-filter: blur\(50px\) saturate\(1\.6\)/);
  assert.ok(!/body:has\(\.mp-hero\) header\.glass-header \{\s*background: transparent/.test(skin), 'El portal no debe dejar el encabezado transparente');
  // Contraste AA del texto sobre el peor caso: grafito 86 % sobre el fondo del día más claro (#f6efdf)
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = ([r, g, bb]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bb);
  const mezcla = [29, 29, 31].map((c, k) => c * 0.86 + [246, 239, 223][k] * 0.14);
  const ratio = (fg) => (L(fg) + 0.05) / (L(mezcla) + 0.05);
  assert.ok(ratio([245, 245, 247]) >= 7, 'Texto principal del encabezado bajo AAA/AA');
  assert.ok(ratio([199, 199, 204]) >= 4.5, 'Texto secundario del encabezado bajo AA');
});

test('Tokens --hark-* reemplazan colores sueltos sin tocar los colores ISA-18.2', () => {
  const b = skin.slice(skin.lastIndexOf('/*', skin.indexOf('TOKENS --hark-* EN LUGAR')));
  assert.match(b, /--mp-text: var\(--hark-text\)/);
  assert.match(b, /--mp-text-muted: var\(--hark-text-muted\)/);
  assert.match(b, /--mp-header-bg: var\(--hark-chrome-bg\)/);
  const codigo = b.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/--status-/.test(codigo), 'No se deben redefinir los --status-* (ISA-18.2)');
  assert.ok(!/(rose|amber|emerald|orange|red)-\d/.test(codigo), 'No se deben recolorear utilidades de alarma');
});
