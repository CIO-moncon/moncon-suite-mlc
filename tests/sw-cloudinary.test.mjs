// El Service Worker no precarga ni guarda en Cache Storage nada de Cloudinary.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const lista = (nombre) => {
  const m = sw.match(new RegExp(`const ${nombre} = \\[([\\s\\S]*?)\\];`));
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
};

test('Cloudinary va directo a la red (BYPASS_HOSTS), no a la caché de CDN', () => {
  const bypass = lista('BYPASS_HOSTS');
  assert.ok(bypass.includes('api.cloudinary.com'));
  assert.ok(bypass.includes('res.cloudinary.com'));
  assert.ok(!lista('CACHEABLE_CDN_HOSTS').some((h) => /cloudinary/.test(h)));
});

test('la precarga no incluye URLs de Cloudinary pero sí el módulo de subida', () => {
  const shell = lista('APP_SHELL_URLS');
  assert.ok(!shell.some((u) => /cloudinary\.com/.test(u)));
  assert.ok(shell.some((u) => u.startsWith('./js/cloudinary-core.js?v=')));
});

test('sin Content-Security-Policy en la suite (si se agrega, debe permitir Cloudinary)', () => {
  const htmls = fs.readdirSync(new URL('..', import.meta.url)).filter((f) => f.endsWith('.html'));
  for (const f of htmls) {
    const h = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const csp = h.match(/http-equiv=["']Content-Security-Policy["'][^>]*content=["']([^"']+)/i);
    if (!csp) continue;
    assert.match(csp[1], /connect-src[^;]*https:\/\/api\.cloudinary\.com/, `${f}: connect-src sin api.cloudinary.com`);
    assert.match(csp[1], /img-src[^;]*https:\/\/res\.cloudinary\.com/, `${f}: img-src sin res.cloudinary.com`);
  }
  assert.ok(!fs.existsSync(new URL('../_headers', import.meta.url)) || /cloudinary/.test(fs.readFileSync(new URL('../_headers', import.meta.url), 'utf8')));
});
