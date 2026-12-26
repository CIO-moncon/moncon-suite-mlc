// ============================================================================
// css-compilado.mjs — El Tailwind comiteado debe coincidir con las clases usadas
// ----------------------------------------------------------------------------
// Pages publica la raíz de la rama, así que css/tailwind.min.css se sirve tal
// cual está en git. Si alguien usa una clase nueva y no corre `npm run build:css`,
// la clase no existe en producción (pasó con h-64, md:grid-cols-6, etc.).
// Este chequeo compila a un archivo temporal y falla si difiere del comiteado.
// Uso: node tests/css-compilado.mjs   (requiere `npm ci` en la raíz)
// ============================================================================
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(RAIZ, 'node_modules/tailwindcss/lib/cli.js');
if (!fs.existsSync(CLI)) {
  console.error('Falta tailwindcss: corre `npm ci` en la raíz antes de este chequeo.');
  process.exit(2);
}
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tw-')), 'tailwind.min.css');
execFileSync(process.execPath, [CLI, '-i', './css/tailwind-input.css', '-o', tmp, '--minify'], { cwd: RAIZ, stdio: 'pipe' });

const comiteado = fs.readFileSync(path.join(RAIZ, 'css/tailwind.min.css'), 'utf8');
const compilado = fs.readFileSync(tmp, 'utf8');
if (comiteado === compilado) {
  console.log('[css] css/tailwind.min.css coincide con las clases usadas.');
  process.exit(0);
}
// Muestra qué selectores faltan o sobran para que el arreglo sea obvio.
const selectores = (css) => new Set((css.match(/\.[^{}\s,]+(?=[^{}]*\{)/g) || []).map((s) => s.replace(/\\/g, '')));
const a = selectores(comiteado);
const b = selectores(compilado);
const faltan = [...b].filter((s) => !a.has(s));
const sobran = [...a].filter((s) => !b.has(s));
console.error('[css] css/tailwind.min.css está desactualizado. Corre `npm run build:css` y comitea el resultado.');
if (faltan.length) console.error(`  Faltan ${faltan.length}: ${faltan.slice(0, 40).join(' ')}`);
if (sobran.length) console.error(`  Sobran ${sobran.length}: ${sobran.slice(0, 40).join(' ')}`);
process.exit(1);
