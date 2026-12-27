// ============================================================================
// css-compilado.mjs — El Tailwind comiteado debe coincidir con las clases usadas
// ----------------------------------------------------------------------------
// Pages publica la raíz de la rama, así que css/tailwind.min.css se sirve tal
// cual está en git. Si alguien usa una clase nueva y no corre `npm run build:css`,
// la clase no existe en producción (pasó con h-64, md:grid-cols-6, etc.).
// Este chequeo compila en memoria y falla si difiere del comiteado.
// Uso: node tests/css-compilado.mjs   (requiere `npm ci` en la raíz)
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!fs.existsSync(path.join(RAIZ, 'node_modules/@tailwindcss/cli/dist/index.mjs'))) {
  console.error('Falta @tailwindcss/cli: corre `npm ci` en la raíz antes de este chequeo.');
  process.exit(2);
}
// Mismo proceso que `npm run build:css` (Tailwind v4 + opacidades en rgb + Lightning CSS).
const { compilarTailwind } = await import('../scripts/compilar-tailwind.mjs');

const comiteado = fs.readFileSync(path.join(RAIZ, 'css/tailwind.min.css'), 'utf8');
const compilado = await compilarTailwind();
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
