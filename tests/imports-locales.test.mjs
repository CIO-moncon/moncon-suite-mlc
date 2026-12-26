// Cada función exportada por un módulo de js/ que otro módulo llama debe estar importada
// (un rebase perdió imports y la pantalla fallaba con ReferenceError solo al tener datos).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const DIR = new URL('../js/', import.meta.url);
const archivos = fs.readdirSync(DIR).filter((f) => f.endsWith('.js'));
const leer = (f) => fs.readFileSync(new URL(f, DIR), 'utf8');
const limpiar = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/[^\n]*/g, '')
  .replace(/`(?:\\.|[^`\\])*`/g, '``')
  .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''");

const duenos = new Map();
for (const f of archivos) {
  for (const m of leer(f).matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/g)) {
    if (m[1].length < 4) continue;
    if (!duenos.has(m[1])) duenos.set(m[1], new Set());
    duenos.get(m[1]).add(f);
  }
}

test('ningún módulo llama una función de otro módulo sin importarla', () => {
  const faltan = [];
  for (const f of archivos) {
    const crudo = leer(f);
    // Los imports se leen del texto crudo (las rutas van entre comillas).
    const importados = new Set();
    for (const m of crudo.matchAll(/import\s*\{([^}]*)\}/g)) {
      for (const x of m[1].split(',')) { const n = x.trim().split(/\s+as\s+/).pop(); if (n) importados.add(n); }
    }
    for (const m of crudo.matchAll(/import\s+(?:\*\s+as\s+)?([\w$]+)\s+from/g)) importados.add(m[1]);
    const s = limpiar(crudo);
    const declarados = new Set([...s.matchAll(/(?:function\*?|const|let|var|class)\s+([\w$]+)/g)].map((m) => m[1]));
    for (const m of s.matchAll(/(?:const|let|var)\s*[{[]([^=]*)[}\]]\s*=/g)) for (const n of m[1].match(/[\w$]+/g) || []) declarados.add(n);
    for (const [n, fs2] of duenos) {
      if (fs2.has(f) || importados.has(n) || declarados.has(n)) continue;
      if (new RegExp(`(?<![\\w$.])${n.replace(/\$/g, '\\$')}\\s*\\(`).test(s)) faltan.push(`${f}: ${n}() (de ${[...fs2].join(', ')})`);
    }
  }
  assert.deepEqual(faltan, []);
});
